/**
 * Brand helpers shared by the brand site and the social tile tool:
 * color math, tile themes, font faces from the kit's font files, and copy checks.
 * Everything here works on kit data only; nothing calls Claude.
 */

// ---------- Color ----------

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB | null {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (c: RGB) => "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase();

export function luminance([r, g, b]: RGB): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export const colorDistance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** HSL saturation, 0 to 1. */
function saturation([r, g, b]: RGB): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  if (max === min) return 0;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

/** Black or white, whichever reads better on the color. For UI chrome only, never for brand output. */
export function onColor(hex: string): string {
  const c = hexToRgb(hex);
  return c && luminance(c) > 0.4 ? "#000" : "#fff";
}

// ---------- Tile themes ----------

export interface BrandColor {
  name: string;
  hex: string;
}

export interface TileTheme {
  id: string;
  /** Named after the background color, e.g. "Ever Green". */
  name: string;
  bg: string;
  text: string;
  accent: string;
  dark: boolean;
  textContrast: number;
}

const isPure = (c: RGB) => (c[0] === 0 && c[1] === 0 && c[2] === 0) || (c[0] === 255 && c[1] === 255 && c[2] === 255);

/**
 * Up to four background/text/accent sets, all from the kit palette.
 * Palette order is treated as the brand's priority order. `preferBgs` (e.g. the background of a logo file
 * that isn't transparent) come first, so there is always a theme the logo can sit on.
 */
export function deriveThemes(colors: BrandColor[], preferBgs: string[] = []): TileTheme[] {
  const palette = colors
    .map((c) => ({ ...c, rgb: hexToRgb(c.hex) }))
    .filter((c): c is BrandColor & { rgb: RGB } => !!c.rgb);
  if (!palette.length) return [];

  const build = (bg: (typeof palette)[number]): TileTheme | null => {
    const others = palette.filter((c) => c !== bg);
    const strong = others.filter((c) => contrast(c.rgb, bg.rgb) >= 7);
    const text =
      strong.find((c) => !isPure(c.rgb)) ??
      strong[0] ??
      others.reduce<(typeof palette)[number] | null>((best, c) => (!best || contrast(c.rgb, bg.rgb) > contrast(best.rgb, bg.rgb) ? c : best), null);
    if (!text || contrast(text.rgb, bg.rgb) < 4.5) return null;
    const accent =
      others.find((c) => c !== text && contrast(c.rgb, bg.rgb) >= 3 && saturation(c.rgb) >= 0.25 && !isPure(c.rgb)) ?? text;
    return {
      id: bg.hex.toLowerCase(),
      name: bg.name,
      bg: bg.hex.toUpperCase(),
      text: text.hex.toUpperCase(),
      accent: accent.hex.toUpperCase(),
      dark: luminance(bg.rgb) < 0.18,
      textContrast: Math.round(contrast(text.rgb, bg.rgb) * 10) / 10,
    };
  };

  const chosen: (typeof palette)[number][] = [];
  const tooClose = (c: (typeof palette)[number]) => chosen.some((x) => colorDistance(x.rgb, c.rgb) < 45);
  const take = (c: (typeof palette)[number]) => {
    if (chosen.length < 4 && !chosen.includes(c) && !tooClose(c) && build(c)) chosen.push(c);
  };

  for (const hex of preferBgs) {
    const want = hexToRgb(hex);
    const match = want && palette.find((c) => colorDistance(c.rgb, want) < 12);
    if (match) take(match);
  }
  const darks = palette.filter((c) => luminance(c.rgb) < 0.18 && !isPure(c.rgb));
  const lights = palette.filter((c) => luminance(c.rgb) > 0.6 && !isPure(c.rgb));
  const count = (dark: boolean) => chosen.filter((c) => (luminance(c.rgb) < 0.18) === dark).length;
  for (const c of darks) if (count(true) < 2) take(c);
  for (const c of lights) if (count(false) < 2) take(c);
  // Plain black and white only when the palette has nothing else.
  for (const c of palette) take(c);

  return chosen.map(build).filter((t): t is TileTheme => !!t);
}

// ---------- Fonts ----------

export interface KitFontFace {
  /** CSS family name used on the page, e.g. "kit-helveticaneue". */
  cssFamily: string;
  /** The family as named in the guideline, when the file matches one. */
  family: string;
  weight: string;
  style: "normal" | "italic";
  stretch: "normal" | "condensed";
  path: string;
}

const WEIGHTS: [RegExp, number][] = [
  [/(ultra|extra)light|hairline/, 200],
  [/thin/, 100],
  [/semibold|demibold|demi/, 600],
  [/(extra|ultra)bold|heavy/, 800],
  [/black/, 900],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Reads weight, style and family from each font file name. */
export function fontFacesFromFiles(paths: string[], families: string[]): KitFontFace[] {
  return paths
    .filter((p) => /\.(woff2?|ttf|otf)$/i.test(p))
    .map((p) => {
      const base = p.split("/").pop()!.replace(/\.[^.]+$/, "");
      const flat = norm(base);
      const family = families.find((f) => flat.startsWith(norm(f))) ?? base.split(/[-_]/)[0]!;
      const rest = flat.slice(norm(family).length);
      const variable = /variable|vf/.test(rest);
      return {
        cssFamily: `kit-${norm(family)}`,
        family,
        weight: variable ? "100 900" : String(WEIGHTS.find(([re]) => re.test(rest))?.[1] ?? 400),
        style: /italic|oblique/.test(rest) ? ("italic" as const) : ("normal" as const),
        stretch: /condensed|cond/.test(rest) ? ("condensed" as const) : ("normal" as const),
        path: p,
      };
    });
}

const SERIF_HINT = /baskerv|times|garamond|georgia|caslon|playfair|merriweather|lora|bodoni|didot|minion|serif(?!.*sans)|tiempos|freight|canela/i;

export function isSerifFamily(family: string): boolean {
  return SERIF_HINT.test(family) && !/sans/i.test(family);
}

// ---------- Headline ----------

export interface HeadlinePart {
  text: string;
  italic: boolean;
}

/** Splits "*word*" into an italic part. Only the first pair counts; `extra` says how many more were ignored. */
export function parseHeadline(src: string): { parts: HeadlinePart[]; payoff: string | null; extra: number } {
  const re = /\*([^*]+)\*/g;
  const matches = [...src.matchAll(re)];
  if (!matches.length) return { parts: [{ text: src.replace(/\*/g, ""), italic: false }], payoff: null, extra: 0 };
  const m = matches[0]!;
  const strip = (s: string) => s.replace(/\*/g, "");
  const parts = [
    { text: strip(src.slice(0, m.index)), italic: false },
    { text: m[1]!, italic: true },
    { text: strip(src.slice(m.index! + m[0].length)), italic: false },
  ].filter((p) => p.text);
  return { parts, payoff: m[1]!, extra: matches.length - 1 };
}

/** The headline as plain text, for checks and length counts. */
export const plainHeadline = (src: string) => src.replace(/\*/g, "");

// ---------- Copy rules ----------

export interface BannedPhrase {
  phrase: string;
  instead: string;
  /** Marked as most important in the workshop. */
  priority?: boolean;
}

/** Used until the client's own list is agreed in the voice workshop. */
export const DEFAULT_BANNED: BannedPhrase[] = [
  { phrase: "thrilled to announce", instead: "Lead with the news." },
  { phrase: "excited to announce", instead: "Lead with the news." },
  { phrase: "proud to announce", instead: "Lead with the news." },
  { phrase: "game-changer", instead: "Say what changes, and for whom." },
  { phrase: "game changer", instead: "Say what changes, and for whom." },
  { phrase: "revolutionary", instead: "Name the specific improvement." },
  { phrase: "cutting-edge", instead: "Name the technology or the result." },
  { phrase: "world-class", instead: "Show the proof: a number, an award or a client." },
  { phrase: "best-in-class", instead: "Show the proof: a number, an award or a client." },
  { phrase: "synergy", instead: "Say who works together and what they make." },
  { phrase: "leverage", instead: "Use \"use\"." },
  { phrase: "seamless", instead: "Say what got easier." },
  { phrase: "innovative solutions", instead: "Name the product." },
  { phrase: "one-stop", instead: "List what you offer." },
  { phrase: "unlock", instead: "Say what the reader can now do." },
];

export interface CopyRules {
  bannedWords?: (string | BannedPhrase)[];
  approvedLines?: string[];
}

/** The kit's banned list, or the default one while the kit's list is empty. */
export function bannedList(rules: CopyRules | null): { list: BannedPhrase[]; isDefault: boolean } {
  const own = (rules?.bannedWords ?? []).map((b) => (typeof b === "string" ? { phrase: b, instead: "See brand/voice.md." } : { phrase: b.phrase, instead: b.instead || "See brand/voice.md." }));
  return own.length ? { list: own, isDefault: false } : { list: DEFAULT_BANNED, isDefault: true };
}

export function findBanned(text: string, list: BannedPhrase[]): BannedPhrase[] {
  const lower = text.toLowerCase();
  return list.filter((b) => {
    const esc = b.phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(lower);
  });
}
