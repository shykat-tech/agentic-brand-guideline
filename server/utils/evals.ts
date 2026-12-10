import path from "node:path";
import { promises as fs } from "node:fs";
import { z } from "zod";

/**
 * Eval cases for the two skills, and the runner that tests them with Claude.
 *
 * Review cases are drafts with one planted mistake (or none); the review skill must report it under the
 * right rule, quoting the right words. Make cases are briefs; whatever the make skill writes must pass
 * the copy checker with no errors.
 */

function casesDir(slug: string) {
  return path.join(kitDir(slug), "evals/cases");
}

/** Replaces the generated cases; hand-written ones are left alone. */
export async function writeAutoCases(slug: string, cases: EvalCase[]): Promise<void> {
  const dir = casesDir(slug);
  await fs.mkdir(dir, { recursive: true });
  for (const f of await fs.readdir(dir)) if (f.startsWith("auto-") && f.endsWith(".json")) await fs.rm(path.join(dir, f));
  for (const c of cases) await writeFileSafe(path.join(dir, `${c.id}.json`), JSON.stringify(c, null, 2) + "\n");
}

const CaseSchema = z.object({
  id: z.string(),
  kind: z.enum(["review", "make"]),
  title: z.string(),
  why: z.string().default(""),
  input: z.string(),
  expect: z.array(z.object({ rule: z.string(), quote: z.string() })).default([]),
  clean: z.boolean().optional(),
});

export async function readCases(slug: string): Promise<{ cases: EvalCase[]; invalid: string[] }> {
  const dir = casesDir(slug);
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort();
  const cases: EvalCase[] = [];
  const invalid: string[] = [];
  for (const f of files) {
    const parsed = CaseSchema.safeParse(await readJson(path.join(dir, f), null));
    if (parsed.success) cases.push({ ...parsed.data, id: f.replace(/\.json$/, "") });
    else invalid.push(f);
  }
  // Generated review cases first, then make cases, then hand-written ones.
  const rank = (c: EvalCase) => (c.id.startsWith("auto-") ? (c.kind === "review" ? (c.clean ? 1 : 0) : 2) : 3);
  return { cases: cases.sort((a, b) => rank(a) - rank(b)), invalid };
}

// ---------- Running ----------

const ReviewOut = z.object({
  verdict: z.enum(["ready", "fix"]),
  findings: z.array(
    z.object({
      rule: z.string().describe("Rubric ID, e.g. F3"),
      severity: z.enum(["error", "check"]),
      quote: z.string().describe("The exact words from the draft"),
      problem: z.string(),
      fix: z.string(),
    }),
  ),
});
const MakeOut = z.object({
  output: z.string().describe("The finished copy, exactly as it would be published"),
  factsUsed: z.array(z.string()),
  placeholders: z.array(z.string()).describe("Every [NEEDS FACT: ...] placeholder left in the copy"),
});

/** The text files a skill carries, inlined for an API call (the API session can't open the zip). */
async function kitContext(slug: string): Promise<string> {
  const dir = kitDir(slug);
  const files = (await listFiles(dir)).filter((f) => /^(brand\/.+\.md|system\/.+\.json|setup\/(?:conflicts|instructions)\.md|evals\/rubric\.md)$/.test(f));
  const parts: string[] = [];
  for (const f of files) parts.push(`<file path="${f}">\n${(await readText(path.join(dir, f))) ?? ""}\n</file>`);
  return parts.join("\n\n");
}

async function systemFor(slug: string, name: string, kind: SkillKind): Promise<string> {
  return `You are running the "${skillName(slug, kind)}" skill. Follow its instructions exactly.

<skill>
${await skillText(slug, name, kind)}
</skill>

You can't run code in this session: do the checks the skill describes yourself. These are the kit files the skill refers to:

${await kitContext(slug)}`;
}

export const evalJobs = new Map<string, EvalJob>();

function resultsDir(slug: string) {
  return path.join(kitDir(slug), "evals/results");
}

export async function latestRun(slug: string): Promise<EvalRun | null> {
  return readJson<EvalRun | null>(path.join(resultsDir(slug), "latest.json"), null);
}

/** Rough cost of one run, for the button. Kit context is cached after the first call of each skill. */
export async function estimateCost(slug: string, cases: EvalCase[]): Promise<number> {
  const ctxTokens = (await kitContext(slug)).length / 3.5 + 1500;
  const n = cases.length;
  const kinds = new Set(cases.map((c) => c.kind)).size;
  const input = kinds * ctxTokens * 5 + Math.max(0, n - kinds) * ctxTokens * 0.2 + n * 300 * 4;
  const output = n * 1500 * 20; // includes thinking
  return (input + output) / 1_000_000;
}

async function runOne(slug: string, name: string, c: EvalCase, systems: Record<SkillKind, string>, facts: Facts, copyRules: WorkshopCopyRules): Promise<EvalResult> {
  try {
    if (c.kind === "review") {
      const out = await structuredCall({
        slug,
        task: "eval",
        label: `Eval (review): ${c.title}`,
        system: systems.review,
        cacheSystem: true,
        content: [{ type: "text", text: `Review this draft for ${name}.\n\n<draft>\n${c.input}\n</draft>` }],
        schema: ReviewOut,
        effort: "medium",
        maxTokens: 8000,
      });
      return scoreReview(c, out.findings);
    }
    const out = await structuredCall({
      slug,
      task: "eval",
      label: `Eval (make): ${c.title}`,
      system: systems.make,
      cacheSystem: true,
      content: [{ type: "text", text: `Brief: ${c.input}` }],
      schema: MakeOut,
      effort: "medium",
      maxTokens: 8000,
    });
    return scoreMake(c, out.output, out.placeholders, facts, copyRules);
  } catch (e: any) {
    return { caseId: c.id, pass: false, summary: "The call failed.", error: e?.statusMessage || e?.message || String(e) };
  }
}

/** Runs every case. The first call of each skill goes alone so the rest can read its prompt cache. */
export async function runEvals(slug: string, name: string, job: EvalJob): Promise<EvalRun> {
  const { cases } = await readCases(slug);
  const { facts, copyRules } = await readWorkshop(slug);
  const systems = { make: await systemFor(slug, name, "make"), review: await systemFor(slug, name, "review") };
  job.total = cases.length;
  const results = new Map<string, EvalResult>();
  const run = async (c: EvalCase) => {
    results.set(c.id, await runOne(slug, name, c, systems, facts, copyRules));
    job.done++;
  };

  const firsts = SKILL_KINDS.map((k) => cases.find((c) => c.kind === k)).filter((c): c is EvalCase => !!c);
  await Promise.all(firsts.map(run));
  const rest = cases.filter((c) => !firsts.includes(c));
  for (let i = 0; i < rest.length; i += 4) await Promise.all(rest.slice(i, i + 4).map(run));

  const usage = await readJson<UsageEntry[]>(path.join(kitDir(slug), "setup/usage.json"), []);
  const costUsd = usage.filter((u) => u.task === "eval" && u.at >= job.startedAt).reduce((s, u) => s + u.costUsd, 0);
  const ordered = cases.map((c) => results.get(c.id)!);
  const record: EvalRun = {
    startedAt: job.startedAt,
    finishedAt: new Date().toISOString(),
    passed: ordered.filter((r) => r.pass).length,
    total: ordered.length,
    costUsd: Number(costUsd.toFixed(4)),
    results: ordered,
  };
  const json = JSON.stringify(record, null, 2);
  await writeFileSafe(path.join(resultsDir(slug), "latest.json"), json);
  await writeFileSafe(path.join(resultsDir(slug), `${record.finishedAt.replace(/[:.]/g, "-")}.json`), json);
  await addChangelog(slug, `Evals: ${record.passed} of ${record.total} cases passed for the make and review skills.`);
  return record;
}
