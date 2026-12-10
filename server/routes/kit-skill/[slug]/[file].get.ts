/** /kit-skill/<slug>/make.zip and review.zip. skill.zip is the old single skill: it now serves make. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const file = getRouterParam(event, "file") ?? "";
  const kind = ({ "make.zip": "make", "review.zip": "review", "skill.zip": "make" } as const)[file];
  if (!kind) throw createError({ statusCode: 404, statusMessage: "No such skill." });
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 404, statusMessage: "This kit hasn't been generated yet." });
  setHeader(event, "Content-Type", "application/zip");
  setHeader(event, "Content-Disposition", `attachment; filename="${skillName(slug, kind)}.zip"`);
  return skillZip(slug, state.name, kind);
});
