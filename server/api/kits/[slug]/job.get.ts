export default defineEventHandler((event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  return jobs.get(slug) ?? null;
});
