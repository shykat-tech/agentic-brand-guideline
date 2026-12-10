import path from "node:path";

/** Everything the kits list shows: status, a logo thumbnail and the palette. */
export default defineEventHandler(async () => {
  const kits = await listKits();
  return Promise.all(
    kits.map(async (k) => {
      const logos = k.files.filter((f) => f.slot === "logo");
      const logo = logos.find((f) => f.tag === "primary") ?? logos[0] ?? null;
      const visual = k.generatedAt
        ? await readJson<{ colors?: { hex?: string; name?: string }[] }>(path.join(kitDir(k.slug), "system/visual-system.json"), {})
        : {};
      const colors = (visual.colors ?? [])
        .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c.hex ?? ""))
        .slice(0, 6)
        .map((c) => ({ hex: c.hex!, name: c.name ?? "" }));
      const essentials = SLOTS.filter((s) => s.required).map((s) => ({
        id: s.id,
        done: k.files.some((f) => f.slot === s.id) && (s.id !== "fonts" || k.fontLicenseConfirmed),
      }));
      return {
        slug: k.slug,
        name: k.name,
        createdAt: k.createdAt,
        generatedAt: k.generatedAt,
        files: k.files.length,
        logoId: logo && /\.(svg|png|jpe?g|webp)$/i.test(logo.originalName) ? logo.id : null,
        colors,
        essentials,
      };
    }),
  );
});
