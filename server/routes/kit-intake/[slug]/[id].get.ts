import path from "node:path";
import { promises as fs } from "node:fs";

/** Preview of an uploaded intake image, for thumbnails on the intake screen. Images only. */
const TYPES: Record<string, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const id = getRouterParam(event, "id");
  const state = await readState(slug);
  const file = state.files.find((f) => f.id === id);
  const type = file && TYPES[extOf(file.storedAs)];
  if (!file || !type) throw createError({ statusCode: 404 });
  setHeader(event, "Content-Type", type);
  setHeader(event, "Cache-Control", "private, max-age=3600");
  if (type === "image/svg+xml") setHeader(event, "Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  return fs.readFile(safeJoin(path.join(intakeDir(slug), "files"), file.storedAs));
});
