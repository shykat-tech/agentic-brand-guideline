import path from "node:path";

/**
 * Reads brand values from the client's Figma file through the REST API, with FIGMA_TOKEN from .env
 * (a personal access token with file read access). Saved to _intake/figma.json; nothing in the kit
 * changes until the designer decides the conflicts.
 */
const API = "https://api.figma.com/v1";
const file = (slug: string) => path.join(intakeDir(slug), "figma.json");

export const figmaConfigured = () => !!process.env.FIGMA_TOKEN?.trim();

export async function loadFigma(slug: string): Promise<FigmaValues | null> {
  return readJson<FigmaValues | null>(file(slug), null);
}

async function get(pathname: string): Promise<{ status: number; json: any }> {
  const res = await fetch(`${API}${pathname}`, { headers: { "X-Figma-Token": process.env.FIGMA_TOKEN!.trim() }, signal: AbortSignal.timeout(120_000) });
  return { status: res.status, json: res.ok ? await res.json() : await res.json().catch(() => null) };
}

export async function fetchFigma(slug: string): Promise<FigmaValues> {
  if (!figmaConfigured()) {
    throw createError({ statusCode: 400, statusMessage: "No Figma token. Add FIGMA_TOKEN to kit-builder/.env (Figma → Settings → Security → Personal access tokens, with file read access) and restart the app." });
  }
  const state = await readState(slug);
  const key = figmaFileKey(state.figmaUrl ?? "");
  if (!key) throw createError({ statusCode: 400, statusMessage: "Add the Figma link on the Add files page first." });

  const doc = await get(`/files/${key}`);
  if (doc.status === 403) throw createError({ statusCode: 403, statusMessage: "The Figma token can't open this file. Check the token has file read access and the file is shared with its owner." });
  if (doc.status === 404) throw createError({ statusCode: 404, statusMessage: "Figma couldn't find this file. Check the link on the Add files page." });
  if (doc.status !== 200) throw createError({ statusCode: 502, statusMessage: `Figma answered ${doc.status}: ${doc.json?.err ?? doc.json?.message ?? "unknown error"}` });
  const styles = valuesFromFile(doc.json);

  // Variables need an Enterprise plan; a 403 here is expected and not an error.
  const vars = await get(`/files/${key}/variables/local`);
  const fromVars = vars.status === 200 ? valuesFromVariables(vars.json) : { colors: [], numbers: [] };

  const seen = new Set<string>();
  const colors = [...fromVars.colors, ...styles.colors].filter((c) => {
    const k = `${colorKey(c.name)}|${c.hex}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
  const values: FigmaValues = {
    fileKey: key,
    fileName: styles.name,
    fetchedAt: new Date().toISOString(),
    sources: [...(vars.status === 200 ? (["variables"] as const) : []), "styles"],
    colors,
    text: styles.text,
    numbers: fromVars.numbers,
  };
  await writeFileSafe(file(slug), JSON.stringify(values, null, 2));
  return values;
}
