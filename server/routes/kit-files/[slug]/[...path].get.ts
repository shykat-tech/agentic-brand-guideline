import { promises as fs } from "node:fs";

const TYPES: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", json: "application/json", css: "text/css", js: "text/javascript", ts: "text/plain",
  md: "text/markdown; charset=utf-8", html: "text/plain; charset=utf-8", htm: "text/plain; charset=utf-8",
  otf: "font/otf", ttf: "font/ttf", woff: "font/woff", woff2: "font/woff2", mp4: "video/mp4",
};

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const rel = decodeURIComponent(getRouterParam(event, "path") ?? "");
  if (!rel || rel.startsWith("_intake")) throw createError({ statusCode: 404 });
  const file = safeJoin(kitDir(slug), rel);
  let data: Buffer;
  try {
    data = await fs.readFile(file);
  } catch {
    throw createError({ statusCode: 404 });
  }
  const ext = extOf(rel);
  setHeader(event, "Content-Type", TYPES[ext] ?? "application/octet-stream");
  // Uploaded SVGs must not run scripts when opened directly.
  if (ext === "svg") setHeader(event, "Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  if (getQuery(event).download) setHeader(event, "Content-Disposition", `attachment; filename="${rel.split("/").pop()}"`);
  return data;
});
