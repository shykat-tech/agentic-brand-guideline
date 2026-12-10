/** The conflict list for the conflicts page, plus what was read from Figma. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 409, statusMessage: "Generate the kit first." });
  // Built on first visit for older kits, and rebuilt when the files, Figma or setup answers changed.
  const conflicts = await currentConflicts(slug);
  const figma = await loadFigma(slug);
  return {
    name: state.name,
    conflicts,
    figma: {
      configured: figmaConfigured(),
      url: state.figmaUrl,
      values: figma && { fileName: figma.fileName, fetchedAt: figma.fetchedAt, sources: figma.sources, colors: figma.colors.length, text: figma.text.length, numbers: figma.numbers.length },
    },
  };
});
