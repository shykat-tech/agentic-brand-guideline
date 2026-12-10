import path from "node:path";

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  const usage = await readJson<UsageEntry[]>(path.join(kitDir(slug), "setup", "usage.json"), []);
  const questions = await readQuestions(slug);
  return { state, plan: buildPlan(state), usage, questions, questionsStale: !!questions && questions.basis !== intakeBasis(state) };
});
