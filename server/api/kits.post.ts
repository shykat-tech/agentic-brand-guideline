import { z } from "zod";

export default defineEventHandler(async (event) => {
  const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(await readBody(event));
  const base = slugify(name) || "kit";
  const existing = new Set((await listKits()).map((k) => k.slug));
  let slug = base;
  for (let n = 2; existing.has(slug); n++) slug = `${base}-${n}`;
  const state: KitState = {
    slug,
    name,
    createdAt: new Date().toISOString(),
    figmaUrl: "",
    fontLicenseConfirmed: false,
    files: [],
    generatedAt: null,
  };
  await writeState(state);
  return { slug };
});
