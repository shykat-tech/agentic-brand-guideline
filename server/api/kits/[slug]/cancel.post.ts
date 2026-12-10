/** Stops a running generation while Claude is still reading. The current kit output is left as it was. */
export default defineEventHandler((event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const job = jobs.get(slug);
  const abort = jobAborts.get(slug);
  if (!job || job.status !== "running" || !abort) {
    throw createError({ statusCode: 409, statusMessage: "Nothing is being generated for this kit." });
  }
  if (!job.cancellable) {
    throw createError({ statusCode: 409, statusMessage: "Too late to cancel: the kit files are being written. It will finish in a few seconds." });
  }
  abort.abort();
  job.step = "Cancelling";
  return job;
});
