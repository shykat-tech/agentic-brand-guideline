import path from "node:path";
import type { VisualSystem } from "./extract";

/**
 * The guideline as Claude extracted it (visual system and visual.md), before any decision.
 * Kept in _intake/ so decisions can be changed and re-applied at any time.
 */
interface RawExtract {
  visual: VisualSystem;
  visual_md: string;
}
const rawFile = (slug: string) => path.join(intakeDir(slug), "extract.json");
const conflictsFile = (slug: string) => path.join(kitDir(slug), "setup/conflicts.json");

export async function saveRawExtract(slug: string, raw: RawExtract): Promise<void> {
  await writeFileSafe(rawFile(slug), JSON.stringify(raw, null, 2));
}

/** Kits generated before decisions existed: their current files are the raw extract. */
async function loadRawExtract(slug: string): Promise<RawExtract | null> {
  const raw = await readJson<RawExtract | null>(rawFile(slug), null);
  if (raw) return raw;
  const dir = kitDir(slug);
  const visual = await readJson<VisualSystem | null>(path.join(dir, "system/visual-system.json"), null);
  if (!visual) return null;
  const made = { visual, visual_md: (await readText(path.join(dir, "brand/visual.md"))) ?? "" };
  await saveRawExtract(slug, made);
  return made;
}

export async function readConflicts(slug: string): Promise<Conflict[]> {
  return readJson<Conflict[]>(conflictsFile(slug), []);
}

/** The saved list, rebuilt (and the kit rewritten) only if the files, Figma or the rules changed what's in it. */
export async function currentConflicts(slug: string): Promise<Conflict[]> {
  const saved = await readConflicts(slug);
  const raw = await loadRawExtract(slug);
  if (!raw) return saved;
  const state = await readState(slug);
  const { open } = await questionsForGenerate(slug, state);
  const fresh = buildConflicts(raw.visual, state, await loadFigma(slug), open, saved);
  const same = fresh.length === saved.length && fresh.every((c, i) => c.id === saved[i]!.id && c.problem === saved[i]!.problem);
  return same ? saved : resolveKit(slug);
}

/** visual.md with decided HEX swaps, and a list of decisions at the end. */
function visualMdWith(md: string, conflicts: Conflict[], hexChanges: { from: string; to: string; rgbFrom: string | null; rgbTo: string }[]): string {
  let out = md;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const h of hexChanges) {
    out = out.replace(new RegExp(h.from.replace("#", "#?"), "gi"), h.to);
    // The RGB written next to it, in the same spacing style ("23, 56, 30" or "23,56,30").
    if (h.rgbFrom) out = out.replace(new RegExp(esc(h.rgbFrom).replace(/,\\? ?/g, ",\\s*"), "g"), h.rgbTo);
  }
  const decided = conflicts.filter((c) => isDecided(c) && c.apply);
  if (!decided.length) return out;
  return `${out.trimEnd()}\n\n## Decisions at setup\n\nWhere the guideline and Figma disagreed, or a value was missing, the lead designer decided:\n\n${decided
    .map((c) => `- **${c.item}**: ${decisionText(c).replace(/\.?$/, ".")}`)
    .join("\n")}\n`;
}

/**
 * Rebuilds the conflict list (keeping decisions), applies the decisions and rewrites everything that
 * depends on the visual system: visual-system.json, visual.md, tokens, conflicts files, skills and rubric.
 */
export async function resolveKit(slug: string): Promise<Conflict[]> {
  const state = await readState(slug);
  const raw = await loadRawExtract(slug);
  if (!raw) throw createError({ statusCode: 409, statusMessage: "Generate the kit first." });
  const dir = kitDir(slug);
  const figma = await loadFigma(slug);
  const { open } = await questionsForGenerate(slug, state);
  const conflicts = buildConflicts(raw.visual, state, figma, open, await readConflicts(slug));
  const { vs, hexChanges } = applyDecisions(raw.visual, conflicts, figma);

  await writeFileSafe(conflictsFile(slug), JSON.stringify(conflicts, null, 2));
  await writeFileSafe(path.join(dir, "setup/conflicts.md"), conflictsMarkdown(state.name, conflicts));
  await writeFileSafe(path.join(dir, "system/visual-system.json"), JSON.stringify(vs, null, 2));
  await writeFileSafe(path.join(dir, "brand/visual.md"), visualMdWith(raw.visual_md, conflicts, hexChanges));
  await buildTokens(dir, vs);
  return conflicts;
}
