import path from "node:path";
import StyleDictionary from "style-dictionary";
import type { VisualSystem } from "./extract";

type Token = { $value: string; $type: string; $description?: string };

function keyed<T>(items: T[], name: (t: T) => string): [string, T][] {
  const seen = new Map<string, number>();
  return items.map((t) => {
    const base = slugify(name(t)) || "item";
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return [n === 1 ? base : `${base}-${n}`, t];
  });
}

/** visual-system.json -> design tokens -> CSS, JS/TS, Tailwind v4 theme and Figma variables. */
export async function buildTokens(dir: string, vs: VisualSystem): Promise<void> {
  const color: Record<string, Token> = {};
  for (const [k, c] of keyed(vs.colors, (c) => c.name)) {
    if (/^#[0-9a-f]{3,8}$/i.test(c.hex.trim())) {
      color[k] = { $value: c.hex.trim(), $type: "color", $description: c.usage };
    }
  }
  const font: Record<string, Token> = {};
  for (const [k, f] of keyed(vs.typography.fonts, (f) => f.role)) {
    font[k] = { $value: [JSON.stringify(f.family), f.fallback].filter(Boolean).join(", "), $type: "fontFamily" };
  }
  const spacing = Object.fromEntries(keyed(vs.spacing, (s) => s.name).map(([k, s]) => [k, { $value: s.value, $type: "dimension" }]));
  const radius = Object.fromEntries(keyed(vs.radii, (r) => r.name).map(([k, r]) => [k, { $value: r.value, $type: "dimension" }]));

  const tokens = { color, font, spacing, radius };
  const buildPath = path.join(dir, "build") + path.sep;

  const sd = new StyleDictionary({
    tokens,
    log: { verbosity: "silent", warnings: "disabled" },
    platforms: {
      css: {
        transformGroup: "css",
        buildPath: buildPath + "css/",
        files: [{ destination: "tokens.css", format: "css/variables" }],
      },
      js: {
        transformGroup: "js",
        buildPath: buildPath + "js/",
        files: [
          { destination: "tokens.js", format: "javascript/es6" },
          { destination: "tokens.d.ts", format: "typescript/es6-declarations" },
        ],
      },
    },
  });
  await sd.buildAllPlatforms();

  // Tailwind v4 is configured in CSS with @theme.
  const theme = [
    "/* Generated from system/visual-system.json. Do not edit. */",
    "@theme {",
    ...Object.entries(color).map(([k, t]) => `  --color-${k}: ${t.$value};`),
    ...Object.entries(font).map(([k, t]) => `  --font-${k}: ${t.$value};`),
    ...Object.entries(spacing).map(([k, t]) => `  --spacing-${k}: ${t.$value};`),
    ...Object.entries(radius).map(([k, t]) => `  --radius-${k}: ${t.$value};`),
    "}",
    "",
  ].join("\n");
  await writeFileSafe(path.join(dir, "build/tailwind/theme.css"), theme);

  // Plain JSON for the Figma sync step (pushed through the Figma MCP by a designer).
  const figma = {
    collection: `${vs.brandName} brand`,
    variables: [
      ...Object.entries(color).map(([k, t]) => ({ name: `color/${k}`, type: "COLOR", value: t.$value })),
      ...Object.entries(font).map(([k, t]) => ({ name: `font/${k}`, type: "STRING", value: t.$value })),
      ...Object.entries(spacing).map(([k, t]) => ({ name: `spacing/${k}`, type: "STRING", value: t.$value })),
      ...Object.entries(radius).map(([k, t]) => ({ name: `radius/${k}`, type: "STRING", value: t.$value })),
    ],
  };
  await writeFileSafe(path.join(dir, "build/figma/variables.json"), JSON.stringify(figma, null, 2));
}
