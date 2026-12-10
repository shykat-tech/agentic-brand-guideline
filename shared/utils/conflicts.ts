/**
 * Setup conflicts: values that disagree (guideline PDF vs Figma) or are missing, each with a decision
 * by the lead designer. Stored in setup/conflicts.json; setup/conflicts.md is rendered from it.
 *
 * Built from the values as extracted from the PDF, never from the kit after decisions, so a decision
 * can be changed later. Decisions are kept by id when the kit is generated again.
 */
import { colorKey, hexDistance, sameHex, type FigmaValues } from "./figma.ts";
import { LOGO_TAGS, type KitState } from "./slots.ts";
import type { SetupQuestion } from "./questions.ts";

/** The parts of visual-system.json conflicts look at. */
export interface VisualLike {
  colors: { name: string; role: string; hex: string; rgb: string | null; cmyk: string | null; pantone: string | null; usage: string; pages: number[] }[];
  typography: {
    fonts: { family: string; role: string; weights: string[]; fallback: string | null; pages: number[] }[];
    scale: { name: string; size: string | null; lineHeight: string | null; weight: string | null; usage: string }[];
  };
  logo: { variants: { name: string; usage: string }[] };
  issues: { topic: string; detail: string; pages: number[] }[];
}

export type ConflictApply =
  | { type: "color-hex"; color: string }
  | { type: "print"; field: "cmyk" | "pantone" }
  | { type: "add-color"; name: string; hex: string }
  | { type: "add-font"; family: string }
  | { type: "type-scale" };

export interface ConflictOption {
  value: string;
  label: string;
  /** Where the value comes from, e.g. "Guideline p. 17" or "Figma style Brand/Green". */
  source: string;
  /** A color to show as a swatch. */
  swatch?: string;
}

export interface Decision {
  /** The option picked, or null when only values or a note were given. */
  choice: string | null;
  /** Typed values, e.g. { cmyk: "81, 49, 87, 62" }. */
  values: Record<string, string>;
  note: string;
  by: string;
  on: string;
}

export interface Conflict {
  id: string;
  topic: "Colors" | "Print values" | "Fonts" | "Type sizes" | "Logo" | "Guideline" | "Setup question";
  item: string;
  problem: string;
  options: ConflictOption[];
  inputs: { key: string; label: string; placeholder: string }[];
  apply: ConflictApply | null;
  decision: Decision | null;
}

export const isDecided = (c: Conflict) =>
  !!c.decision && (!!c.decision.choice || Object.values(c.decision.values).some((v) => v.trim()) || !!c.decision.note.trim());

const pages = (p: number[]) => (p.length ? `Guideline p. ${p.join(", ")}` : "Guideline");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Builds the conflict list. `previous` decisions are carried over by id. */
export function buildConflicts(
  vs: VisualLike,
  state: Pick<KitState, "files">,
  figma: FigmaValues | null,
  openQuestions: SetupQuestion[],
  previous: Conflict[] = [],
): Conflict[] {
  const out: Conflict[] = [];
  const add = (c: Omit<Conflict, "decision" | "inputs" | "apply"> & Partial<Pick<Conflict, "inputs" | "apply">>) =>
    out.push({ inputs: [], apply: null, ...c, decision: null });

  // ---------- Figma vs the guideline ----------
  if (figma) {
    const used = new Set<string>();
    // Name matches first, so a Figma color matched by name isn't reused as "nearest" for another.
    const pairs = new Map<string, { f: FigmaValues["colors"][number]; byName: boolean }>();
    for (const c of vs.colors) {
      const f = figma.colors.find((x) => colorKey(x.name) === colorKey(c.name) && !used.has(x.name));
      if (f) (pairs.set(c.name, { f, byName: true }), used.add(f.name));
    }
    for (const c of vs.colors) {
      if (pairs.has(c.name)) continue;
      const free = figma.colors.filter((x) => !used.has(x.name));
      const f = free.find((x) => sameHex(x.hex, c.hex)) ?? free.filter((x) => hexDistance(x.hex, c.hex) < 25).sort((a, b) => hexDistance(a.hex, c.hex) - hexDistance(b.hex, c.hex))[0];
      if (f) (pairs.set(c.name, { f, byName: false }), used.add(f.name));
    }
    for (const c of vs.colors) {
      const pair = pairs.get(c.name);
      if (!pair || sameHex(pair.f.hex, c.hex)) continue;
      const { f, byName } = pair;
      add({
        id: `color-hex:${colorKey(c.name)}`,
        topic: "Colors",
        item: c.name,
        problem: byName
          ? `The guideline gives ${c.hex}; Figma's ${f.from} "${f.name}" is ${f.hex}.`
          : `No Figma color has this name, but Figma's ${f.from} "${f.name}" (${f.hex}) is very close to the guideline's ${c.hex}. Probably the same color, drifted.`,
        options: [
          { value: c.hex.toUpperCase(), label: `Guideline ${c.hex.toUpperCase()}`, source: pages(c.pages), swatch: c.hex },
          { value: f.hex.slice(0, 7), label: `Figma ${f.hex.slice(0, 7)}`, source: `Figma ${f.from} "${f.name}"`, swatch: f.hex.slice(0, 7) },
        ],
        apply: { type: "color-hex", color: c.name },
      });
    }
    const extra = figma.colors.filter(
      (f) => !used.has(f.name) && !vs.colors.some((c) => sameHex(c.hex, f.hex)) && !/^#(FFFFFF|000000)/i.test(f.hex) && f.hex.length === 7,
    );
    for (const f of extra.slice(0, 12)) {
      add({
        id: `figma-color:${colorKey(f.name)}:${f.hex}`,
        topic: "Colors",
        item: f.name,
        problem: `Figma has the ${f.from} "${f.name}" (${f.hex}), but the guideline doesn't list this color.`,
        options: [
          { value: "add", label: "Add it to the kit", source: `Figma ${f.from}`, swatch: f.hex },
          { value: "ignore", label: "Leave it out", source: "Not a brand color" },
        ],
        apply: { type: "add-color", name: f.name.split("/").pop()!.trim(), hex: f.hex },
      });
    }

    const families = [...new Set(figma.text.map((t) => t.family).filter(Boolean))];
    for (const fam of families) {
      if (vs.typography.fonts.some((f) => norm(f.family) === norm(fam))) continue;
      const styles = figma.text.filter((t) => t.family === fam).map((t) => t.name);
      add({
        id: `figma-font:${norm(fam)}`,
        topic: "Fonts",
        item: fam,
        problem: `Figma text styles use ${fam} (${styles.slice(0, 3).join(", ")}${styles.length > 3 ? "…" : ""}), but the guideline doesn't list it.`,
        options: [
          { value: "add", label: "Add it to the kit's fonts", source: "Figma text styles" },
          { value: "ignore", label: "It's a mistake in Figma", source: "Use the guideline's fonts" },
        ],
        apply: { type: "add-font", family: fam },
      });
    }

    const sized = figma.text.filter((t) => t.size);
    if (sized.length && !vs.typography.scale.some((s) => s.size)) {
      add({
        id: "type-scale",
        topic: "Type sizes",
        item: "Type scale",
        problem: `The guideline names text levels but gives no sizes. Figma has ${sized.length} text ${sized.length === 1 ? "style" : "styles"} with sizes (e.g. ${sized
          .slice(0, 2)
          .map((t) => `${t.name}: ${t.family} ${t.size}px`)
          .join("; ")}).`,
        options: [
          { value: "figma", label: `Use Figma's ${sized.length} text styles`, source: "Figma text styles" },
          { value: "keep", label: "Leave sizes out", source: "Guideline" },
        ],
        apply: { type: "type-scale" },
      });
    }
  }

  // ---------- Missing print values: one item per kind, a field per color ----------
  for (const field of ["pantone", "cmyk"] as const) {
    const missing = vs.colors.filter((c) => !c[field]);
    if (!missing.length) continue;
    const label = field === "cmyk" ? "CMYK" : "Pantone";
    add({
      id: `print:${field}`,
      topic: "Print values",
      item: `${label} values`,
      problem: `The guideline gives no ${label} value for ${missing.length === vs.colors.length ? `any of the ${missing.length} colors` : `${missing.length} of the ${vs.colors.length} colors`}. Print values are never converted from HEX: fill in the approved ones, or mark them not needed.`,
      options: [{ value: "none", label: "Not needed", source: field === "pantone" ? "Print in CMYK" : "Screen only" }],
      inputs: missing.map((c) => ({ key: colorKey(c.name), label: `${c.name} ${c.hex}`, placeholder: field === "cmyk" ? "e.g. 81, 49, 87, 62" : "e.g. 5535 C" })),
      apply: { type: "print", field },
    });
  }

  // ---------- Files ----------
  const files = state.files.filter((f) => f.slot === "fonts").map((f) => norm(f.originalName));
  for (const f of vs.typography.fonts) {
    if (files.length && !files.some((n) => n.includes(norm(f.family)))) {
      add({
        id: `font-file:${norm(f.family)}`,
        topic: "Fonts",
        item: f.family,
        problem: "Named in the guideline, but no uploaded font file matches the name.",
        options: [
          { value: "upload", label: "I'll upload it", source: "Add files page" },
          { value: "system", label: "It's a system font", source: "No file needed" },
          { value: "unused", label: "Not used", source: "" },
        ],
      });
    }
  }
  const tags = new Set(state.files.filter((f) => f.slot === "logo").map((f) => f.tag));
  for (const v of vs.logo.variants) {
    const t = LOGO_TAGS.find((tag) => v.name.toLowerCase().includes(tag));
    if (t && !tags.has(t)) {
      add({
        id: `logo:${t}`,
        topic: "Logo",
        item: v.name,
        problem: `Described in the guideline, but no logo file is tagged "${t}".`,
        options: [
          { value: "upload", label: "I'll upload it", source: "Add files page" },
          { value: "unused", label: "Not used", source: "" },
        ],
      });
    }
  }

  // ---------- The guideline itself, and open questions ----------
  for (const i of vs.issues) {
    add({
      id: `issue:${norm(i.topic)}:${norm(i.detail).slice(0, 40)}`,
      topic: "Guideline",
      item: i.topic,
      problem: `${i.detail}${i.pages.length ? ` (p. ${i.pages.join(", ")})` : ""}`,
      options: [],
    });
  }
  for (const q of openQuestions) {
    add({ id: `question:${q.id}`, topic: "Setup question", item: q.topic, problem: q.question, options: q.options.map((o) => ({ value: o, label: o, source: "" })) });
  }

  const prev = new Map(previous.map((c) => [c.id, c.decision]));
  return out.map((c) => ({ ...c, decision: prev.get(c.id) ?? null }));
}

const rgbOf = (hex: string) => {
  const s = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)).join(", ");
};

/** The visual system with every decision applied, and the HEX swaps for the markdown. */
export function applyDecisions<T extends VisualLike>(
  raw: T,
  conflicts: Conflict[],
  figma: FigmaValues | null,
): { vs: T; hexChanges: { from: string; to: string; rgbFrom: string | null; rgbTo: string }[] } {
  const vs: T = JSON.parse(JSON.stringify(raw));
  const hexChanges: { from: string; to: string; rgbFrom: string | null; rgbTo: string }[] = [];
  for (const c of conflicts) {
    const d = c.decision;
    if (!d || !c.apply) continue;
    const a = c.apply;
    if (a.type === "color-hex" && d.choice) {
      const color = vs.colors.find((x) => x.name === a.color);
      if (color && !sameHex(color.hex, d.choice)) {
        hexChanges.push({ from: color.hex, to: d.choice, rgbFrom: color.rgb, rgbTo: rgbOf(d.choice) });
        color.hex = d.choice;
        color.rgb = rgbOf(d.choice);
        color.usage = `${color.usage} HEX set by designer decision (setup/conflicts.md).`.trim();
      }
    } else if (a.type === "print") {
      for (const color of vs.colors) {
        const v = d.values[colorKey(color.name)]?.trim();
        if (v && !color[a.field]) color[a.field] = v;
      }
    } else if (a.type === "add-color" && d.choice === "add") {
      if (!vs.colors.some((x) => sameHex(x.hex, a.hex))) {
        vs.colors.push({ name: a.name, role: "other", hex: a.hex, rgb: rgbOf(a.hex), cmyk: null, pantone: null, usage: "From the Figma file, added by designer decision.", pages: [] });
      }
    } else if (a.type === "add-font" && d.choice === "add") {
      if (!vs.typography.fonts.some((f) => norm(f.family) === norm(a.family))) {
        const weights = [...new Set((figma?.text ?? []).filter((t) => t.family === a.family && t.weight).map((t) => String(t.weight)))];
        vs.typography.fonts.push({ family: a.family, role: "other", weights, fallback: null, pages: [] });
      }
    } else if (a.type === "type-scale" && d.choice === "figma" && figma) {
      vs.typography.scale = figma.text
        .filter((t) => t.size)
        .map((t) => ({
          name: t.name,
          size: `${t.size}px`,
          lineHeight: t.lineHeight ? `${t.lineHeight}px` : null,
          weight: t.weight ? String(t.weight) : null,
          usage: `${t.family}. From the Figma text style, by designer decision.`,
        }));
    }
  }
  return { vs, hexChanges };
}

const cell = (s: string) => (s.trim() ? s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ") : "—");

/** What the decision says, in words. */
export function decisionText(c: Conflict): string {
  const d = c.decision;
  if (!d) return "";
  const parts: string[] = [];
  const opt = c.options.find((o) => o.value === d.choice);
  if (d.choice) parts.push(opt ? opt.label : d.choice);
  for (const [k, v] of Object.entries(d.values)) if (v.trim()) parts.push(`${c.inputs.find((i) => i.key === k)?.label ?? k}: ${v.trim()}`);
  if (d.note.trim()) parts.push(d.note.trim());
  return parts.join(". ");
}

export function conflictsMarkdown(name: string, conflicts: Conflict[]): string {
  const open = conflicts.filter((c) => !isDecided(c));
  const done = conflicts.filter(isDecided);
  const row = (c: Conflict) => `| ${cell(c.topic)} | ${cell(c.item)} | ${cell(c.problem)} | ${c.decision && isDecided(c) ? `${cell(decisionText(c))} (${cell(c.decision.by)}, ${c.decision.on})` : "**Open**"} |`;
  const head = ["| Topic | Item | Problem | Decision |", "| --- | --- | --- | --- |"];
  return [
    `# Setup conflicts: ${name}`,
    "",
    "Values that disagree (guideline vs Figma) or are missing, and the lead designer's decision on each.",
    "AI tools: **ask before using anything in Open**. Decided rows are already applied to the kit.",
    "",
    `## Open (${open.length})`,
    "",
    ...(open.length ? [...head, ...open.map(row)] : ["None."]),
    "",
    `## Decided (${done.length})`,
    "",
    ...(done.length ? [...head, ...done.map(row)] : ["None yet."]),
    "",
  ].join("\n");
}
