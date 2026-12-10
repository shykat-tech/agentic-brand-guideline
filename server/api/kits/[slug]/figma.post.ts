/** Reads the Figma file, then rebuilds the conflict list against it. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 409, statusMessage: "Generate the kit first." });
  const values = await fetchFigma(slug);
  const before = (await readConflicts(slug)).length;
  const conflicts = await resolveKit(slug);
  await writeSkillsAndEvals(slug, state.name);
  await addChangelog(slug, `Read the Figma file "${values.fileName}": ${values.colors.length} colors and ${values.text.length} text styles compared with the guideline.`);
  return { conflicts, added: conflicts.length - before };
});
