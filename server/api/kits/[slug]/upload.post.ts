import { randomUUID } from "node:crypto";
import path from "node:path";

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  const parts = (await readMultipartFormData(event)) ?? [];
  const field = (name: string) => parts.find((p) => p.name === name && !p.filename)?.data.toString("utf8") ?? "";

  const file = parts.find((p) => p.name === "file" && p.filename);
  if (!file?.filename) throw createError({ statusCode: 400, statusMessage: "No file in upload" });

  const slot = field("slot");
  if (!SLOT_IDS.includes(slot as SlotId)) throw createError({ statusCode: 400, statusMessage: "Unknown slot" });
  const ext = extOf(file.filename);
  if (UNREADABLE_EXTS.includes(ext)) {
    throw createError({ statusCode: 400, statusMessage: `.${ext} files can't be read. Export SVG or PDF instead.` });
  }
  if (!slotAccepts(slot, file.filename)) {
    throw createError({ statusCode: 400, statusMessage: `"${slotDef(slot)!.label}" doesn't accept .${ext} files.` });
  }
  const tagRaw = field("tag");
  const tag = slot === "logo" && LOGO_TAGS.includes(tagRaw as LogoTag) ? (tagRaw as LogoTag) : null;

  const id = randomUUID().slice(0, 8);
  const storedAs = `${id}-${sanitizeFileName(file.filename)}`;
  await writeFileSafe(path.join(intakeDir(slug), "files", storedAs), file.data);

  const entry: IntakeFile = {
    id,
    originalName: path.basename(file.filename),
    originalPath: field("originalPath") || file.filename,
    slot: slot as SlotId,
    tag,
    size: file.data.length,
    storedAs,
  };
  state.files.push(entry);
  await writeState(state);
  return entry;
});
