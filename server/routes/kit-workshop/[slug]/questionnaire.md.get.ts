export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  setHeader(event, "Content-Type", "text/markdown; charset=utf-8");
  setHeader(event, "Content-Disposition", `attachment; filename="${slug}-facts-questionnaire.md"`);
  return questionnaireMd(state.name);
});
