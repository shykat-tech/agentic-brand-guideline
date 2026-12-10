import { z } from "zod";

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const id = getRouterParam(event, "id");
  const { tag } = z.object({ tag: z.enum(LOGO_TAGS).nullable() }).parse(await readBody(event));
  const state = await readState(slug);
  const file = state.files.find((f) => f.id === id);
  if (!file) throw createError({ statusCode: 404, statusMessage: "File not found" });
  if (file.slot !== "logo") throw createError({ statusCode: 400, statusMessage: "Only logo files have tags" });
  file.tag = tag;
  await writeState(state);
  return file;
});
