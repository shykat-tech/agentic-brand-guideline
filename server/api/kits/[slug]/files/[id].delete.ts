import { promises as fs } from "node:fs";
import path from "node:path";

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const id = getRouterParam(event, "id");
  const state = await readState(slug);
  const file = state.files.find((f) => f.id === id);
  if (!file) throw createError({ statusCode: 404, statusMessage: "File not found" });
  await fs.rm(path.join(intakeDir(slug), "files", file.storedAs), { force: true });
  state.files = state.files.filter((f) => f.id !== id);
  await writeState(state);
  // A file attached to an answer goes with it.
  const questions = await readQuestions(slug);
  if (questions?.items.some((q) => q.fileIds.includes(file.id))) {
    for (const q of questions.items) q.fileIds = q.fileIds.filter((f) => f !== file.id);
    await writeQuestions(slug, questions);
  }
  return { ok: true };
});
