/** Starts an eval run in the background. Poll GET /evals for progress. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 404, statusMessage: "This kit hasn't been generated yet." });
  if (evalJobs.get(slug)?.status === "running") throw createError({ statusCode: 409, statusMessage: "Evals are already running." });
  const job: EvalJob = { status: "running", done: 0, total: 0, startedAt: new Date().toISOString(), error: null };
  evalJobs.set(slug, job);
  runEvals(slug, state.name, job)
    .then(() => (job.status = "done"))
    .catch((e) => {
      job.status = "failed";
      job.error = e?.statusMessage || e?.message || String(e);
    });
  return job;
});
