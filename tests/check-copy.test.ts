/**
 * Copy checker fixtures: every case lists exactly the findings it must return, as [rule, match, severity?].
 * Run with `npm test`. A rule change that adds, drops or moves a finding fails here.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkCopy } from "../shared/utils/check-copy.ts";
import { normalizeCopyRules, normalizeFacts, signKey, type FactKind } from "../shared/utils/facts.ts";

const dir = new URL("./fixtures/check-copy/", import.meta.url);
const kit = JSON.parse(readFileSync(new URL("kit.json", dir), "utf8"));
const cases = JSON.parse(readFileSync(new URL("cases.json", dir), "utf8")) as {
  name: string;
  text: string;
  kind?: "headline" | "body" | "cta" | "any";
  expect: [string, string, ("error" | "warn")?][];
  fixIncludes?: string;
}[];

// "sign": true in the fixture becomes a real sign-off.
const facts = normalizeFacts(kit.facts);
for (const kind of ["names", "addresses", "prices", "claims"] as FactKind[]) {
  facts[kind].forEach((e: any, i: number) => {
    if (kit.facts[kind][i].sign) e.signedOff = { by: "Fixture", on: "2026-12-01", key: signKey(kind, e) };
  });
}
const opts = { facts, copyRules: normalizeCopyRules(kit.copyRules), today: kit.today as string };

for (const c of cases) {
  test(c.name, () => {
    const found = checkCopy([{ id: "text", text: c.text, kind: c.kind ?? "any" }], opts);
    const got = found.map((f) => [f.rule, f.match, f.severity]);
    const want = c.expect.map(([rule, match, severity]) => [rule, match, severity ?? "error"]);
    assert.deepEqual(got, want, `\n${c.text}\n${found.map((f) => `  ${f.severity} ${f.rule} “${f.match}”: ${f.message}`).join("\n")}`);
    if (c.fixIncludes) assert.ok(found.some((f) => f.fix.includes(c.fixIncludes!)), `fix should mention “${c.fixIncludes}”: ${found.map((f) => f.fix).join(" | ")}`);
  });
}

test("a fact edited after sign-off is no longer approved", () => {
  const edited = structuredClone(facts);
  edited.prices[0]!.price = "BDT 1,500";
  const found = checkCopy("Eid gift box, BDT 1,500.", { ...opts, facts: edited });
  assert.deepEqual(found.map((f) => f.rule), ["price"]);
  assert.match(found[0]!.message, /not signed off/);
});

test("starter word list applies until the kit has its own", () => {
  const empty = { ...opts, copyRules: normalizeCopyRules({}) };
  assert.deepEqual(checkCopy("A game-changer.", empty).map((f) => f.rule), ["banned"]);
  assert.deepEqual(checkCopy("A game-changer.", { ...empty, starterList: false }), []);
});

test("line and column are 1-based", () => {
  const [f] = checkCopy("Hello.\nWe have synergy.", opts);
  assert.equal(f!.line, 2);
  assert.equal(f!.col, 9);
});
