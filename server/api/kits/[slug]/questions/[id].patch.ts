import { z } from "zod";

const Body = z.object({
  answer: z.string().max(MAX_NOTE_CHARS).optional(),
  addFile: z.string().optional(),
  removeFile: z.string().optional(),
  skipped: z.boolean().optional(),
});

/** Saves an answer, links an uploaded file to the question, or skips it. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const id = getRouterParam(event, "id");
  const body = Body.parse(await readBody(event));
  const all = await readQuestions(slug);
  const q = all?.items.find((x) => x.id === id);
  if (!all || !q) throw createError({ statusCode: 404, statusMessage: "Question not found" });
  if (body.answer !== undefined) q.answer = body.answer.trim();
  if (body.addFile) {
    const state = await readState(slug);
    if (!state.files.some((f) => f.id === body.addFile)) throw createError({ statusCode: 400, statusMessage: "File not found" });
    if (!q.fileIds.includes(body.addFile)) q.fileIds.push(body.addFile);
  }
  if (body.removeFile) q.fileIds = q.fileIds.filter((f) => f !== body.removeFile);
  if (body.skipped !== undefined) q.skipped = body.skipped;
  q.answeredAt = isAnswered(q) ? new Date().toISOString() : null;
  await writeQuestions(slug, all);
  return q;
});
