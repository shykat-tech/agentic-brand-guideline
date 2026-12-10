import type { VisualSystem } from "./extract";

/**
 * The review rubric. Every rule has an ID so the review skill can tag each finding with one, and the
 * evals can check that a planted mistake was caught under the right rule.
 *
 * V = visual, F = facts, C = copy rules, T = tone of voice.
 */
export interface RubricRule {
  id: string;
  area: "Visual" | "Facts" | "Copy" | "Tone";
  question: string;
  /** Where the answer lives in the kit. */
  source: string;
}

export function rubricRules(vs: VisualSystem | null, opts: { hasVoice: boolean }): RubricRule[] {
  const rules: RubricRule[] = [
    { id: "V1", area: "Visual", question: "Is every color from the palette?", source: "system/visual-system.json" },
    { id: "V2", area: "Visual", question: "Is all type set in the brand fonts?", source: "system/visual-system.json" },
    { id: "V3", area: "Visual", question: "Is the logo an approved file, not redrawn, recolored or stretched?", source: "assets/logo/" },
  ];
  if (vs?.logo.minSize) rules.push({ id: "V4", area: "Visual", question: `Is the logo at or above its minimum size (${vs.logo.minSize})?`, source: "brand/visual.md" });
  if (vs?.logo.clearSpace) rules.push({ id: "V5", area: "Visual", question: `Does the logo have its clear space (${vs.logo.clearSpace})?`, source: "brand/visual.md" });
  (vs?.logo.donts ?? []).forEach((d, i) =>
    rules.push({ id: `V${6 + i}`, area: "Visual", question: `Does the work avoid this logo misuse: "${d}"?`, source: "brand/visual.md" }),
  );

  rules.push(
    { id: "F1", area: "Facts", question: "Is every name written exactly as approved, never in a form listed under \"Never write\"?", source: "brand/facts.md" },
    { id: "F2", area: "Facts", question: "Is every price or offer approved and still within its \"valid until\" date?", source: "brand/facts.md" },
    { id: "F3", area: "Facts", question: "Is every claim (best, largest, first, years, numbers) in the approved wording?", source: "brand/facts.md" },
    { id: "F4", area: "Facts", question: "Is every address, phone number, email and web address approved?", source: "brand/facts.md" },
    { id: "F5", area: "Facts", question: "Does the work avoid facts still waiting for client sign-off?", source: "brand/facts.md" },
    { id: "C1", area: "Copy", question: "Does the copy avoid every word on the words-to-avoid list?", source: "system/copy-rules.json" },
    { id: "C2", area: "Copy", question: "Are calls to action in the approved wording?", source: "system/copy-rules.json" },
    { id: "C3", area: "Copy", question: "Is each headline, body and call to action within its length limit?", source: "system/copy-rules.json" },
  );
  if (opts.hasVoice) rules.push({ id: "T1", area: "Tone", question: "Does the copy sound like brand/voice.md: its tone, its do's and its don'ts?", source: "brand/voice.md" });
  return rules;
}

export function rubricMd(name: string, rules: RubricRule[]): string {
  const areas = [...new Set(rules.map((r) => r.area))];
  return [
    `# Review rubric: ${name}`,
    "",
    "Generated from the kit's source files; never edit by hand. The review skill checks every rule and tags each finding with its ID.",
    "",
    ...areas.flatMap((a) => [
      `## ${a}`,
      "",
      "| ID | Question | Check against |",
      "| --- | --- | --- |",
      ...rules.filter((r) => r.area === a).map((r) => `| ${r.id} | ${r.question.replace(/\|/g, "\\|")} | \`${r.source}\` |`),
      "",
    ]),
  ].join("\n");
}

export const VOICE_EMPTY_MARK = "Not filled yet";
