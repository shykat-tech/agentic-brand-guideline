/**
 * Figma parsing (on trimmed-down REST responses in the documented shapes) and the conflict list:
 * what gets flagged, how decisions carry over, and what applying them changes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { figmaFileKey, figmaHex, valuesFromFile, valuesFromVariables, type FigmaValues } from "../shared/utils/figma.ts";
import { applyDecisions, buildConflicts, conflictsMarkdown, isDecided, type VisualLike } from "../shared/utils/conflicts.ts";

test("file keys from every kind of Figma link", () => {
  assert.equal(figmaFileKey("https://www.figma.com/design/HQcboym2Oi58HAw1vBiYwb/Palmal-Group?node-id=1-2"), "HQcboym2Oi58HAw1vBiYwb");
  assert.equal(figmaFileKey("https://figma.com/file/abc123/Name"), "abc123");
  assert.equal(figmaFileKey("https://www.figma.com/design/abc123/Name/branch/br456/Name"), "br456");
  assert.equal(figmaFileKey("https://example.com/design/abc"), null);
});

test("Figma colors to HEX, with opacity", () => {
  assert.equal(figmaHex({ r: 23 / 255, g: 56 / 255, b: 30 / 255, a: 1 }), "#17381E");
  assert.equal(figmaHex({ r: 1, g: 1, b: 1 }, 0.5), "#FFFFFF80");
});

const fileJson = {
  name: "Palmal Brand 2026",
  styles: {
    "S:1": { name: "Brand/Ever Green", styleType: "FILL" },
    "S:2": { name: "Brand/Accent Teal", styleType: "FILL" },
    "S:3": { name: "Heading/H1", styleType: "TEXT" },
    "S:4": { name: "Body/Regular", styleType: "TEXT" },
  },
  document: {
    children: [
      {
        children: [
          { styles: { fill: "S:1" }, fills: [{ type: "SOLID", color: { r: 24 / 255, g: 57 / 255, b: 30 / 255, a: 1 } }] },
          { styles: { fill: "S:1" }, fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0, a: 1 } }] }, // second use: ignored
          { styles: { fill: "S:2" }, fills: [{ type: "SOLID", color: { r: 0, g: 0.5, b: 0.5, a: 1 } }] },
          { styles: { text: "S:3" }, style: { fontFamily: "Helvetica Neue", fontWeight: 500, fontSize: 48, lineHeightPx: 52.8, letterSpacing: -0.96 } },
          { styles: { text: "S:4" }, style: { fontFamily: "Inter", fontWeight: 400, fontSize: 16, lineHeightPx: 24 } },
        ],
      },
    ],
  },
};

test("styles are read from the first layer that uses them", () => {
  const v = valuesFromFile(fileJson);
  assert.equal(v.name, "Palmal Brand 2026");
  assert.deepEqual(v.colors.map((c) => [c.name, c.hex]), [["Brand/Ever Green", "#18391E"], ["Brand/Accent Teal", "#008080"]]);
  assert.deepEqual(v.text.map((t) => [t.name, t.family, t.size, t.lineHeight]), [["Heading/H1", "Helvetica Neue", 48, 52.8], ["Body/Regular", "Inter", 16, 24]]);
});

test("variables: default mode, aliases resolved, spacing and radius by name", () => {
  const v = valuesFromVariables({
    meta: {
      variableCollections: { C1: { defaultModeId: "m1" } },
      variables: {
        a: { name: "base/green", resolvedType: "COLOR", variableCollectionId: "C1", valuesByMode: { m1: { r: 0, g: 1, b: 0, a: 1 }, m2: { r: 1, g: 0, b: 0, a: 1 } } },
        b: { name: "brand/primary", resolvedType: "COLOR", variableCollectionId: "C1", valuesByMode: { m1: { type: "VARIABLE_ALIAS", id: "a" } } },
        c: { name: "space/md", resolvedType: "FLOAT", variableCollectionId: "C1", valuesByMode: { m1: 16 } },
        d: { name: "radius/sm", resolvedType: "FLOAT", variableCollectionId: "C1", valuesByMode: { m1: 4 } },
        e: { name: "opacity", resolvedType: "FLOAT", variableCollectionId: "C1", valuesByMode: { m1: 0.5 } },
        f: { name: "lib/red", resolvedType: "COLOR", remote: true, variableCollectionId: "C1", valuesByMode: { m1: { r: 1, g: 0, b: 0, a: 1 } } },
      },
    },
  });
  assert.deepEqual(v.colors.map((c) => [c.name, c.hex]), [["base/green", "#00FF00"], ["brand/primary", "#00FF00"]]);
  assert.deepEqual(v.numbers, [{ name: "space/md", value: 16, kind: "spacing" }, { name: "radius/sm", value: 4, kind: "radius" }]);
});

const vs: VisualLike = {
  colors: [
    { name: "Ever Green", role: "other", hex: "#17381E", rgb: "23, 56, 30", cmyk: "81, 49, 87, 62", pantone: null, usage: "Lead colour.", pages: [17] },
    { name: "Antique Gold", role: "other", hex: "#B08D57", rgb: null, cmyk: "30, 40, 75, 10", pantone: "872 C", usage: "", pages: [17] },
  ],
  typography: { fonts: [{ family: "Helvetica Neue", role: "other", weights: [], fallback: null, pages: [20] }], scale: [{ name: "Heading", size: null, lineHeight: null, weight: null, usage: "" }] },
  logo: { variants: [{ name: "Mono logo", usage: "" }] },
  issues: [{ topic: "Colour roles undefined", detail: "No primary is named.", pages: [17] }],
};
const files = [
  { id: "f1", originalName: "HelveticaNeue.otf", originalPath: "", slot: "fonts" as const, tag: null, size: 1, storedAs: "" },
  { id: "l1", originalName: "logo.svg", originalPath: "", slot: "logo" as const, tag: "primary" as const, size: 1, storedAs: "" },
];
const parsed = valuesFromFile(fileJson);
const figma: FigmaValues = { fileKey: "k", fileName: "f", fetchedAt: "", sources: ["styles"], colors: parsed.colors, text: parsed.text, numbers: [] };

test("the conflict list: Figma differences, gaps and the guideline's own issues", () => {
  const list = buildConflicts(vs, { files }, figma, []);
  const ids = list.map((c) => c.id);
  assert.deepEqual(ids, ["color-hex:evergreen", "figma-color:accentteal:#008080", "figma-font:inter", "type-scale", "print:pantone", "logo:mono", "issue:colourrolesundefined:noprimaryisnamed"]);
  const hex = list[0]!;
  assert.deepEqual(hex.options.map((o) => o.value), ["#17381E", "#18391E"]);
  assert.deepEqual(list.find((c) => c.id === "print:pantone")!.inputs.map((i) => i.key), ["evergreen"]);
});

test("without Figma there are no Figma conflicts", () => {
  assert.ok(buildConflicts(vs, { files }, null, []).every((c) => !c.id.startsWith("color-hex") && !c.id.startsWith("figma-")));
});

test("decisions carry over by id and are applied", () => {
  const first = buildConflicts(vs, { files }, figma, []);
  const decide = (id: string, d: Partial<NonNullable<(typeof first)[0]["decision"]>>) =>
    (first.find((c) => c.id === id)!.decision = { choice: null, values: {}, note: "", by: "Lead designer", on: "2026-12-10", ...d });
  decide("color-hex:evergreen", { choice: "#18391E" });
  decide("figma-color:accentteal:#008080", { choice: "add" });
  decide("type-scale", { choice: "figma" });
  decide("print:pantone", { values: { evergreen: "5535 C" } });
  decide("figma-font:inter", { choice: "ignore" });

  const again = buildConflicts(vs, { files }, figma, [], first);
  assert.equal(again.filter(isDecided).length, 5);

  const { vs: out, hexChanges } = applyDecisions(vs, again, figma);
  assert.equal(out.colors[0]!.hex, "#18391E");
  assert.equal(out.colors[0]!.rgb, "24, 57, 30");
  assert.equal(out.colors[0]!.pantone, "5535 C");
  assert.deepEqual(hexChanges, [{ from: "#17381E", to: "#18391E", rgbFrom: "23, 56, 30", rgbTo: "24, 57, 30" }]);
  assert.ok(out.colors.some((c) => c.name === "Accent Teal" && c.hex === "#008080"));
  assert.ok(!out.typography.fonts.some((f) => f.family === "Inter"));
  assert.deepEqual(out.typography.scale.map((s) => [s.name, s.size]), [["Heading/H1", "48px"], ["Body/Regular", "16px"]]);
  assert.equal(vs.colors[0]!.hex, "#17381E", "the raw extract is not changed");

  const md = conflictsMarkdown("Palmal", again);
  assert.match(md, /## Open \(2\)/);
  assert.match(md, /## Decided \(5\)/);
  assert.match(md, /Figma #18391E \(Lead designer, 2026-12-10\)/);
});

test("a Figma color matched by name isn't reused as the nearest match for another color", () => {
  const two: VisualLike = { ...vs, colors: [vs.colors[0]!, { ...vs.colors[0]!, name: "Ever Green Deep", hex: "#16371D" }] };
  const list = buildConflicts(two, { files }, figma, []);
  assert.ok(list.some((c) => c.id === "color-hex:evergreen"));
  assert.ok(!list.some((c) => c.id === "color-hex:evergreendeep"));
});
