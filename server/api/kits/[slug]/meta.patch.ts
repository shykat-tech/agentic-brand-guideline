import { z } from "zod";
// Imported, not auto-imported: the schema is built when the module loads.
import { MAX_NOTE_CHARS, NOTE_KEYS, type NoteKey } from "#shared/utils/slots";

const Body = z.object({
  figmaUrl: z.string().trim().max(500).optional(),
  fontLicenseConfirmed: z.boolean().optional(),
  note: z.object({ key: z.enum(NOTE_KEYS as [NoteKey, ...NoteKey[]]), text: z.string().max(MAX_NOTE_CHARS) }).optional(),
});

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  const body = Body.parse(await readBody(event));
  if (body.figmaUrl !== undefined) {
    if (body.figmaUrl && !/^https:\/\/(www\.)?figma\.com\//.test(body.figmaUrl)) {
      throw createError({ statusCode: 400, statusMessage: "That doesn't look like a figma.com link." });
    }
    state.figmaUrl = body.figmaUrl;
  }
  if (body.fontLicenseConfirmed !== undefined) state.fontLicenseConfirmed = body.fontLicenseConfirmed;
  if (body.note) {
    state.notes ??= {};
    if (body.note.text.trim()) state.notes[body.note.key] = body.note.text.trim();
    else delete state.notes[body.note.key];
  }
  await writeState(state);
  return state;
});
