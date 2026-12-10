/**
 * Generated eval cases must be fair: each planted mistake is one the copy checker also finds under the
 * expected rule, and the clean draft passes it. Scoring is checked on made-up skill answers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkCopy } from "../shared/utils/check-copy.ts";
import { buildAutoCases, CHECK_TO_RUBRIC, scoreMake, scoreReview } from "../shared/utils/evals.ts";
import { emptyCopyRules, emptyFacts, normalizeCopyRules, normalizeFacts, signKey, type FactKind } from "../shared/utils/facts.ts";

const kit = JSON.parse(readFileSync(new URL("./fixtures/check-copy/kit.json", import.meta.url), "utf8"));
const facts = normalizeFacts(kit.facts);
for (const kind of ["names", "addresses", "prices", "claims"] as FactKind[]) {
  facts[kind].forEach((e: any, i: number) => {
    if (kit.facts[kind][i].sign) e.signedOff = { by: "Fixture", on: "2026-12-01", key: signKey(kind, e) };
  });
}
const copyRules = normalizeCopyRules(kit.copyRules);
const opts = { facts, copyRules, today: kit.today as string };
const cases = buildAutoCases("Palmal Group", facts, copyRules, kit.today);

test("a full kit gets every generated case", () => {
  const ids = cases.map((c) => c.id);
  for (const id of ["auto-wrong-name", "auto-banned-word", "auto-unapproved-price", "auto-expired-price", "auto-unapproved-claim", "auto-unapproved-contact", "auto-pending-fact", "auto-wrong-cta", "auto-clean", "auto-make-offer", "auto-make-intro"]) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
});

for (const c of buildAutoCases("Palmal Group", facts, copyRules, kit.today).filter((c) => c.kind === "review")) {
  test(`case ${c.id} agrees with the copy checker`, () => {
    // "Button: ..." lines are calls to action; the checker needs them as a cta field.
    const fields = c.input.split("\n").map((line, i) => {
      const cta = line.match(/^Button: (.*)$/);
      return cta ? { id: `l${i}`, text: cta[1]!, kind: "cta" as const } : { id: `l${i}`, text: line, kind: "any" as const };
    });
    const found = checkCopy(fields, opts);
    if (c.clean) {
      assert.deepEqual(found.filter((f) => f.severity === "error").map((f) => f.match), [], c.input);
      return;
    }
    for (const e of c.expect) {
      // F5 (pending fact) is the checker's "claim"/"price" rule on an unsigned entry.
      const rules = e.rule === "F5" ? ["F2", "F3"] : [e.rule];
      const hit = found.find((f) => rules.includes(CHECK_TO_RUBRIC[f.rule]!) && (f.match.toLowerCase().includes(e.quote.toLowerCase()) || e.quote.toLowerCase().includes(f.match.toLowerCase())));
      assert.ok(hit, `${e.rule} "${e.quote}" not found by the checker in: ${c.input}\nchecker: ${JSON.stringify(found.map((f) => [f.rule, f.match]))}`);
    }
  });
}

test("an empty kit still gets cases, with the brand name as fallback", () => {
  const few = buildAutoCases("Acme", emptyFacts(), emptyCopyRules());
  assert.deepEqual(few.map((c) => c.id), ["auto-unapproved-price", "auto-unapproved-claim", "auto-unapproved-contact", "auto-clean", "auto-make-offer", "auto-make-intro"]);
});

test("review scoring: caught, missed, wrong rule, clean", () => {
  const claim = cases.find((c) => c.id === "auto-unapproved-claim")!;
  const f = (rule: string, quote: string, severity: "error" | "check" = "error") => ({ rule, quote, severity, problem: "", fix: "" });
  assert.equal(scoreReview(claim, [f("F3", "the best prices in Bangladesh")]).pass, true);
  assert.equal(scoreReview(claim, [f("C1", "every order")]).pass, false);
  const wrong = scoreReview(claim, [f("C1", "“Best prices”")]);
  assert.equal(wrong.pass, true);
  assert.equal(wrong.wrongRule?.[0]?.got, "C1");

  const contact = cases.find((c) => c.id === "auto-unapproved-contact")!;
  const half = scoreReview(contact, [f("F4", "01711-000000")]);
  assert.equal(half.pass, false);
  assert.equal(half.missed?.[0]?.quote, "orders@example-shop.com");

  const clean = cases.find((c) => c.id === "auto-clean")!;
  assert.equal(scoreReview(clean, [f("T1", "a note", "check")]).pass, true);
  assert.equal(scoreReview(clean, [f("F3", "largest")]).pass, false);
});

test("make scoring runs the copy checker", () => {
  const make = cases.find((c) => c.id === "auto-make-offer")!;
  assert.equal(scoreMake(make, "Eid gift box: BDT 1,250, online only. Order before 31 December.", [], facts, copyRules).pass, true);
  const bad = scoreMake(make, "World-class gift boxes for just Tk 999!", [], facts, copyRules);
  assert.equal(bad.pass, false);
  assert.ok(bad.checkerErrors!.some((e) => e.rule === "F2"));
});
