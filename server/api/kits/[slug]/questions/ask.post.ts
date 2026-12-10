/** Claude reads the files and instructions and asks its setup questions. Takes about 20 to 60 seconds. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  return askQuestions(slug);
});
