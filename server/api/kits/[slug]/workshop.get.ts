export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 409, statusMessage: "Generate the kit first." });
  return { name: state.name, ...(await readWorkshop(slug)), notes: await readWorkshopNotes(slug) };
});
