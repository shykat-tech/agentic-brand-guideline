import path from "node:path";
import { promises as fs } from "node:fs";
import JSZip from "jszip";
import type { VisualSystem } from "./extract";

/**
 * The two AI skills from the brief: make (new on-brand work) and review (a fix list for a draft).
 * Both are written into the kit at skills/<kind>/SKILL.md and packed as Claude skill zips with the
 * kit files they need and the copy checker as scripts/check-copy.mjs.
 */
export type SkillKind = "make" | "review";
export const SKILL_KINDS: SkillKind[] = ["make", "review"];

export const skillName = (slug: string, kind: SkillKind) => `${slug}-brand-${kind}`;

/** Kit files that go into both skill zips. No fonts, PDFs or intake files. */
const INCLUDE = [/^brand\/.+\.md$/, /^system\/.+\.json$/, /^setup\/(conflicts|instructions)\.md$/, /^assets\/logo\/.+\.(svg|png|jpe?g|webp|pdf)$/i, /^build\/css\//, /^evals\/rubric\.md$/];

const READ_ORDER = `1. \`brand/core.md\`: the brand idea
2. \`brand/voice.md\`: how the brand sounds
3. \`brand/facts.md\`: the only names, prices, addresses and claims you may use
4. \`system/copy-rules.json\`: words to avoid (with what to say instead), approved lines, calls to action, length limits
5. \`brand/visual.md\` and \`system/visual-system.json\`: logo, color and type rules and exact values
6. \`setup/conflicts.md\`: values that aren't confirmed yet; ask before using them
7. \`evals/rubric.md\`: every rule, with an ID`;

const HARD_RULES = `- Never state a name, price, address, phone number, web address or claim that isn't in \`brand/facts.md\`. Entries under "Waiting for client sign-off" are not approved.
- Write names exactly as \`brand/facts.md\` shows them.
- Never use a phrase from \`bannedWords\` in \`system/copy-rules.json\`.
- Use calls to action from \`ctas\` in \`system/copy-rules.json\` when the kit has them.
- Use only colors and fonts from \`system/visual-system.json\` and logo files from \`assets/logo/\`. Never redraw, recolor or stretch a logo.
- Entries marked **(priority)** in \`brand/facts.md\`, and entries with \`"priority": true\` in \`system/copy-rules.json\`, matter most to the client. Get them exactly right first.`;

export function makeSkillMd(slug: string, name: string): string {
  return `---
name: ${skillName(slug, "make")}
description: Makes new on-brand work for ${name}. Use whenever you write or design anything for ${name}: social posts, captions, emails, web pages, landing sections, slides, ads or product copy. Uses only approved facts, wording, colors, fonts and logos.
---

# ${name}: make on-brand work

## Read first

${READ_ORDER}

## Hard rules

${HARD_RULES}

## How to work

1. **Pin down the brief.** Channel, audience, goal and length. If the channel or a fact the piece depends on is missing, ask one short question first.
2. **Collect the facts.** Take every name, price, date, address and claim from \`brand/facts.md\`. If the piece needs a fact that isn't there, write \`[NEEDS FACT: what is missing]\` in its place. Never fill the gap with a likely-sounding value.
3. **Write in the voice.** Follow \`brand/voice.md\`. Reuse approved lines and calls to action where they fit. Keep within the length limits.
4. **Design with the kit.** Use the tokens in \`build/css/tokens.css\` and the logo files in \`assets/logo/\`. Respect minimum size and clear space from \`brand/visual.md\`.
5. **Check before handing over.** If you can run code, save the copy to a file and run \`node scripts/check-copy.mjs <file>\`. Fix every ERROR and look at every CHECK. If you can't run code, go through the Facts and Copy rules in \`evals/rubric.md\` yourself.
6. **Hand over.** Give the work, then a short note: the facts you used, any \`[NEEDS FACT]\` placeholders, and anything a person should confirm.
`;
}

export function reviewSkillMd(slug: string, name: string, rules: RubricRule[]): string {
  return `---
name: ${skillName(slug, "review")}
description: Reviews drafts for ${name} against the brand rules and lists what to fix. Use whenever someone asks to check, review, proof, approve or sign off copy or a design for ${name}, or asks whether something is on-brand.
---

# ${name}: review a draft

## Read first

${READ_ORDER}

## How to review

1. **Run the copy checker** if you can run code: save the draft to a file and run \`node scripts/check-copy.mjs <file>\`. Every line it prints is already tagged with a rubric ID. Include its findings; don't argue with them.
2. **Check every rule** in the table below, in order. Quote the exact words or describe the exact spot for each problem.
3. **Priority entries first.** Anything marked priority in \`brand/facts.md\` or \`system/copy-rules.json\` matters most to the client: check those before anything else, and breaking one is always an error.
4. **Only flag real problems.** Don't flag anything that follows the rules, and don't flag personal taste.
5. **Suggest the fix** in the kit's own words: the approved name, price, claim or call to action from \`brand/facts.md\` and \`system/copy-rules.json\`. If no approved wording exists, say what's needed: remove it, or get it signed off.

## Rules

| ID | Check |
| --- | --- |
${rules.map((r) => `| ${r.id} | ${r.question.replace(/\|/g, "\\|")} |`).join("\n")}

## Report

Start with one line: **Ready to publish** (no errors) or **Fix before publishing** (one or more errors).

Then a table, one row per problem:

| # | Rule | Where | Problem | Fix |
| --- | --- | --- | --- | --- |
| 1 | F3 | "Best prices in Bangladesh" | Claim isn't approved | Use: "One of Bangladesh's largest knitwear exporters" |

- **Rule** is the rubric ID. Mark judgement calls (tone, layout) as "check" rather than errors.
- **Where** quotes the exact words, or names the element for visual work.

If there are no problems, say **Ready to publish** and list the rule groups you checked. Offer a corrected version only after the table.
`;
}

// ---------- Kit files ----------

async function readVisual(dir: string): Promise<VisualSystem | null> {
  return readJson<VisualSystem | null>(path.join(dir, "system/visual-system.json"), null);
}

export async function hasVoice(dir: string): Promise<boolean> {
  const voice = await readText(path.join(dir, "brand/voice.md"));
  return !!voice && !voice.includes(VOICE_EMPTY_MARK);
}

export async function kitRubric(slug: string): Promise<RubricRule[]> {
  const dir = kitDir(slug);
  return rubricRules(await readVisual(dir), { hasVoice: await hasVoice(dir) });
}

/**
 * Writes everything derived from the source files for AI use: the rubric, both SKILL.md files and the
 * generated eval cases. Runs after every generate and every workshop save.
 */
export async function writeSkillsAndEvals(slug: string, name: string): Promise<void> {
  const dir = kitDir(slug);
  const rules = await kitRubric(slug);
  await writeFileSafe(path.join(dir, "evals/rubric.md"), rubricMd(name, rules));
  await writeFileSafe(path.join(dir, "skills/make/SKILL.md"), makeSkillMd(slug, name));
  await writeFileSafe(path.join(dir, "skills/review/SKILL.md"), reviewSkillMd(slug, name, rules));
  const { facts, copyRules } = await readWorkshop(slug);
  await writeAutoCases(slug, buildAutoCases(name, facts, copyRules));
}

// ---------- The copy checker, bundled for the skills ----------

let checkerScript: Promise<string> | null = null;

/** scripts/check-copy.mjs: the same checker as the brand site, as one dependency-free file. */
export function checkerMjs(): Promise<string> {
  checkerScript ??= (async () => {
    const { build } = await import("esbuild");
    const out = await build({
      entryPoints: [path.resolve(process.cwd(), "scripts/skill-check-copy.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node18",
      write: false,
      banner: { js: "// Copy checker for this brand kit. Generated by COdesign Kit Builder; do not edit.\n" },
    });
    return out.outputFiles[0]!.text;
  })().catch((e) => {
    checkerScript = null;
    throw e;
  });
  return checkerScript;
}

export async function skillText(slug: string, name: string, kind: SkillKind): Promise<string> {
  const saved = await readText(path.join(kitDir(slug), `skills/${kind}/SKILL.md`));
  return saved ?? (kind === "make" ? makeSkillMd(slug, name) : reviewSkillMd(slug, name, await kitRubric(slug)));
}

export async function skillZip(slug: string, name: string, kind: SkillKind): Promise<Buffer> {
  const dir = kitDir(slug);
  const root = skillName(slug, kind);
  const zip = new JSZip();
  zip.file(`${root}/SKILL.md`, await skillText(slug, name, kind));
  zip.file(`${root}/scripts/check-copy.mjs`, await checkerMjs());
  for (const rel of await listFiles(dir)) {
    if (!INCLUDE.some((re) => re.test(rel))) continue;
    zip.file(`${root}/${rel}`, await fs.readFile(path.join(dir, rel)));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
