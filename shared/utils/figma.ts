/**
 * Reading brand values out of Figma REST API responses. Pure functions, so they can be tested on
 * saved responses; server/utils/figma.ts does the fetching.
 *
 * Two sources:
 * - Variables (GET /v1/files/:key/variables/local): exact, but only on Figma Enterprise plans.
 * - Styles, read from the file (GET /v1/files/:key): every plan. A style's value is taken from the
 *   first layer that uses it.
 */

export interface FigmaColor {
  name: string;
  hex: string;
  /** "variable" or "style". */
  from: "variable" | "style";
}

export interface FigmaTextStyle {
  name: string;
  family: string;
  weight: number | null;
  size: number | null;
  lineHeight: number | null;
  letterSpacing: number | null;
}

export interface FigmaNumber {
  name: string;
  value: number;
  kind: "spacing" | "radius";
}

export interface FigmaValues {
  fileKey: string;
  fileName: string;
  fetchedAt: string;
  /** What could be read: Enterprise files give variables too. */
  sources: ("variables" | "styles")[];
  colors: FigmaColor[];
  text: FigmaTextStyle[];
  numbers: FigmaNumber[];
}

/** The file key from any figma.com link: design, file, proto, board, or a branch. */
export function figmaFileKey(url: string): string | null {
  const m = url.match(/figma\.com\/(?:design|file|proto|board)\/([A-Za-z0-9]+)(?:\/[^/?#]*)?(?:\/branch\/([A-Za-z0-9]+))?/);
  return m ? (m[2] ?? m[1]!) : null;
}

const hex2 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, "0");
/** Figma 0–1 RGBA to #RRGGBB, or #RRGGBBAA when not fully opaque. */
export function figmaHex(c: { r: number; g: number; b: number; a?: number }, opacity = 1): string {
  const a = (c.a ?? 1) * opacity;
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${a < 0.999 ? hex2(a) : ""}`.toUpperCase();
}

/** GET /v1/files/:key/variables/local → colors, spacing and radius numbers (default mode). */
export function valuesFromVariables(json: any): { colors: FigmaColor[]; numbers: FigmaNumber[] } {
  const vars: Record<string, any> = json?.meta?.variables ?? {};
  const collections: Record<string, any> = json?.meta?.variableCollections ?? {};
  const resolve = (v: any, depth = 0): any => {
    const mode = collections[v.variableCollectionId]?.defaultModeId;
    const value = v.valuesByMode?.[mode] ?? Object.values(v.valuesByMode ?? {})[0];
    if (value?.type === "VARIABLE_ALIAS" && depth < 8) {
      const target = vars[value.id];
      return target ? resolve(target, depth + 1) : null;
    }
    return value;
  };
  const colors: FigmaColor[] = [];
  const numbers: FigmaNumber[] = [];
  for (const v of Object.values(vars)) {
    if (v.remote || v.deletedButReferenced) continue;
    const value = resolve(v);
    if (v.resolvedType === "COLOR" && value && typeof value.r === "number") {
      colors.push({ name: v.name, hex: figmaHex(value), from: "variable" });
    } else if (v.resolvedType === "FLOAT" && typeof value === "number") {
      const n = String(v.name).toLowerCase();
      const scopes: string[] = v.scopes ?? [];
      if (/radius|corner|round/.test(n) || scopes.includes("CORNER_RADIUS")) numbers.push({ name: v.name, value, kind: "radius" });
      else if (/spac|gap|padding|margin|space/.test(n) || scopes.includes("GAP")) numbers.push({ name: v.name, value, kind: "spacing" });
    }
  }
  return { colors, numbers };
}

/** GET /v1/files/:key → the file's color and text styles, valued from the first layer using each. */
export function valuesFromFile(json: any): { colors: FigmaColor[]; text: FigmaTextStyle[]; name: string } {
  const meta: Record<string, { name: string; styleType: string; remote?: boolean }> = json?.styles ?? {};
  const colors = new Map<string, FigmaColor>();
  const text = new Map<string, FigmaTextStyle>();
  const visit = (node: any) => {
    const fillId = node?.styles?.fill;
    if (fillId && meta[fillId]?.styleType === "FILL" && !colors.has(fillId)) {
      const paint = (node.fills ?? []).find((f: any) => f.visible !== false && f.type === "SOLID" && f.color);
      if (paint) colors.set(fillId, { name: meta[fillId]!.name, hex: figmaHex(paint.color, paint.opacity ?? 1), from: "style" });
    }
    const textId = node?.styles?.text;
    if (textId && meta[textId]?.styleType === "TEXT" && !text.has(textId) && node.style) {
      const s = node.style;
      text.set(textId, {
        name: meta[textId]!.name,
        family: s.fontFamily ?? "",
        weight: typeof s.fontWeight === "number" ? s.fontWeight : null,
        size: typeof s.fontSize === "number" ? s.fontSize : null,
        lineHeight: typeof s.lineHeightPx === "number" ? Math.round(s.lineHeightPx * 100) / 100 : null,
        letterSpacing: typeof s.letterSpacing === "number" ? Math.round(s.letterSpacing * 100) / 100 : null,
      });
    }
    for (const c of node?.children ?? []) visit(c);
  };
  visit(json?.document);
  return { colors: [...colors.values()], text: [...text.values()], name: json?.name ?? "" };
}

/** Comparable color names: "Brand / Ever Green 500" and "ever-green" both become "evergreen500" / "evergreen". */
export function colorKey(name: string): string {
  const last = name.split("/").pop() ?? name;
  return last.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Distance between two #RRGGBB colors, 0–441. Under ~12 looks the same to most people. */
export function hexDistance(a: string, b: string): number {
  const p = (h: string) => {
    const s = h.replace("#", "").slice(0, 6);
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  };
  const [x, y] = [p(a), p(b)];
  return Math.sqrt(x.reduce((sum, v, i) => sum + (v - y[i]!) ** 2, 0));
}

export const sameHex = (a: string, b: string) => a.replace("#", "").slice(0, 6).toUpperCase() === b.replace("#", "").slice(0, 6).toUpperCase();
