import path from "node:path";

/** Eval cases, the last run and any run in progress, for the AI skills page. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 404, statusMessage: "This kit hasn't been generated yet." });
  // Kits generated before the skills existed get them on first visit.
  if (!(await readText(path.join(kitDir(slug), "skills/review/SKILL.md")))) await writeSkillsAndEvals(slug, state.name);
  const { cases, invalid } = await readCases(slug);
  return {
    name: state.name,
    skills: await Promise.all(SKILL_KINDS.map(async (kind) => ({ kind, name: skillName(slug, kind), text: await skillText(slug, state.name, kind) }))),
    rules: await kitRubric(slug),
    cases,
    invalid,
    latest: await latestRun(slug),
    job: evalJobs.get(slug) ?? null,
    estimateUsd: Number((await estimateCost(slug, cases)).toFixed(2)),
  };
});
