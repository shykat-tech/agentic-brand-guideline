import { promises as fs } from "node:fs";
import path from "node:path";

export function kitsRoot(): string {
  return path.resolve(process.env.KITS_DIR || "kits");
}

export function assertSlug(slug: string | undefined): string {
  if (!slug || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid kit name" });
  }
  return slug;
}

export function kitDir(slug: string): string {
  return path.join(kitsRoot(), assertSlug(slug));
}

export function intakeDir(slug: string): string {
  return path.join(kitDir(slug), "_intake");
}

/** Resolve a relative path inside base, refusing anything that escapes it. */
export function safeJoin(base: string, rel: string): string {
  const resolved = path.resolve(base, rel);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid path" });
  }
  return resolved;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function sanitizeFileName(name: string): string {
  const ext = extOf(name);
  const base = slugify(ext ? name.slice(0, -(ext.length + 1)) : name) || "file";
  return ext ? `${base}.${ext}` : base;
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function writeFileSafe(file: string, data: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
}

export async function readState(slug: string): Promise<KitState> {
  const file = path.join(intakeDir(slug), "state.json");
  const state = await readJson<KitState | null>(file, null);
  if (!state) throw createError({ statusCode: 404, statusMessage: "Kit not found" });
  return state;
}

export async function writeState(state: KitState): Promise<void> {
  await writeFileSafe(path.join(intakeDir(state.slug), "state.json"), JSON.stringify(state, null, 2));
}

export async function listKits(): Promise<KitState[]> {
  const root = kitsRoot();
  let names: string[] = [];
  try {
    names = await fs.readdir(root);
  } catch {
    return [];
  }
  const states = await Promise.all(
    names.map((n) => readJson<KitState | null>(path.join(root, n, "_intake", "state.json"), null)),
  );
  return states.filter((s): s is KitState => !!s).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readText(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

/** List files under dir (relative paths), or [] if it doesn't exist. */
export async function listFiles(dir: string, rel = ""): Promise<string[]> {
  let entries: import("node:fs").Dirent[] = [];
  try {
    entries = await fs.readdir(path.join(dir, rel), { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listFiles(dir, r)));
    else out.push(r);
  }
  return out.sort();
}
