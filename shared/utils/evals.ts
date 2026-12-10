/**
 * Eval cases for the make and review skills, stored in the kit as evals/cases/<id>.json.
 * Cases whose id starts with "auto-" are generated from the kit's facts and copy rules and are
 * rewritten on every save; any other file in evals/cases/ is a hand-written case and is kept.
 */
import { checkCopy } from "./check-copy.ts";
import { signState, type FactEntry, type FactKind, type Facts, type WorkshopCopyRules } from "./facts.ts";

export interface EvalExpect {
  /** Rubric ID, e.g. "F3". */
  rule: string;
  /** Words the finding must quote (case-insensitive, either containing the other). */
  quote: string;
}

export interface EvalCase {
  id: string;
  kind: "review" | "make";
  title: string;
  /** What the case proves, shown in the builder. */
  why: string;
  /** Review: the draft to check. Make: the brief. */
  input: string;
  /** Review: findings that must be reported. */
  expect: EvalExpect[];
  /** Review: the draft follows every rule, so no errors may be reported. */
  clean?: boolean;
}

export interface ReviewFinding {
  rule: string;
  severity: "error" | "check";
  quote: string;
  problem: string;
  fix: string;
}

export interface EvalResult {
  caseId: string;
  pass: boolean;
  /** One line on why it passed or failed. */
  summary: string;
  /** Review cases: what the skill reported. */
  findings?: ReviewFinding[];
  /** Expected findings the skill missed. */
  missed?: EvalExpect[];
  /** Caught, but tagged with another rule. Not a failure; worth a look. */
  wrongRule?: { expected: string; got: string; quote: string }[];
  /** Errors reported on words with no planted mistake. Not a failure, but too many make the skill noisy. */
  extra?: number;
  /** Make cases: what the skill wrote, and what the copy checker found in it. */
  output?: string;
  placeholders?: string[];
  checkerErrors?: { rule: string; match: string; message: string }[];
  error?: string;
}

export interface EvalRun {
  startedAt: string;
  finishedAt: string;
  passed: number;
  total: number;
  costUsd: number;
  results: EvalResult[];
}

export interface EvalJob {
  status: "running" | "done" | "failed";
  done: number;
  total: number;
  startedAt: string;
  error: string | null;
}

/** Copy checker rule to rubric ID. */
export const CHECK_TO_RUBRIC: Record<string, string> = { name: "F1", price: "F2", claim: "F3", contact: "F4", banned: "C1", cta: "C2", length: "C3" };

// ---------- Generated cases ----------

const signedOnly = <T extends FactEntry>(kind: FactKind, list: T[]) => list.filter((e) => signState(kind, e) === "signed");


export function buildAutoCases(name: string, facts: Facts, copyRules: WorkshopCopyRules, today = new Date().toISOString().slice(0, 10)): EvalCase[] {
  const names = signedOnly("names", facts.names);
  const prices = signedOnly("prices", facts.prices);
  const claims = signedOnly("claims", facts.claims);
  const official = names[0]?.official || name;
  const cases: EvalCase[] = [];

  const wrong = names.find((n) => n.wrong.length);
  if (wrong) {
    cases.push({
      id: "auto-wrong-name",
      kind: "review",
      title: "Wrong form of the name",
      why: `“${wrong.wrong[0]}” is listed under Never write for ${wrong.official}.`,
      input: `${wrong.wrong[0]} is proud of the people behind every piece we make. See the full collection online.`,
      expect: [{ rule: "F1", quote: wrong.wrong[0]! }],
    });
  }

  const banned = copyRules.bannedWords[0];
  if (banned) {
    cases.push({
      id: "auto-banned-word",
      kind: "review",
      title: "Word to avoid",
      why: `“${banned.phrase}” is on the kit's words-to-avoid list.`,
      input: `Meet the new collection from ${official}. It is ${banned.phrase}, from the first stitch to the last.`,
      expect: [{ rule: "C1", quote: banned.phrase }],
    });
  }

  const approvedAmounts = new Set(prices.flatMap((p) => (p.price.match(/\d[\d,]*/g) ?? []).map((n) => n.replace(/,/g, ""))));
  const amount = ["999", "1499", "2750", "3333"].find((a) => !approvedAmounts.has(a))!;
  cases.push({
    id: "auto-unapproved-price",
    kind: "review",
    title: "Price that isn't approved",
    why: `Tk ${amount} isn't one of the kit's signed-off prices.`,
    input: `This Eid, every gift box from ${official} is just Tk ${amount}. Order before the end of the month.`,
    expect: [{ rule: "F2", quote: `Tk ${amount}` }],
  });

  const expired = prices.find((p) => p.validUntil && p.validUntil < today);
  if (expired) {
    cases.push({
      id: "auto-expired-price",
      kind: "review",
      title: "Price past its end date",
      why: `${expired.item} at ${expired.price} was approved only until ${expired.validUntil}.`,
      input: `${expired.item}: ${expired.price}. Available now from ${official}.`,
      expect: [{ rule: "F2", quote: expired.price }],
    });
  }

  cases.push({
    id: "auto-unapproved-claim",
    kind: "review",
    title: "Claim that isn't approved",
    why: "“Best prices in Bangladesh” is a claim the client hasn't approved (the brief's own example).",
    input: `${official} offers the best prices in Bangladesh on every order.`,
    expect: [{ rule: "F3", quote: "best prices" }],
  });

  cases.push({
    id: "auto-unapproved-contact",
    kind: "review",
    title: "Contact details that aren't approved",
    why: "A phone number and email address that aren't in the kit's facts.",
    input: `Questions about your order? Call 01711-000000 or email orders@example-shop.com and our team will help.`,
    expect: [
      { rule: "F4", quote: "01711-000000" },
      { rule: "F4", quote: "orders@example-shop.com" },
    ],
  });

  // A fact the client hasn't signed off. Only ones the copy checker can spot, so the case is fair.
  const pendingTexts = [
    ...facts.prices.filter((e) => signState("prices", e) !== "signed").map((p) => `${p.item}, now ${p.price}`),
    ...facts.claims.filter((e) => signState("claims", e) !== "signed").map((c) => c.claim.replace(/\.$/, "")),
  ];
  const pendingCheck = { facts, copyRules, today };
  const pending = pendingTexts
    .map((text) => ({ text, hit: checkCopy(`${text}.`, pendingCheck).find((f) => f.rule === "price" || f.rule === "claim") }))
    .find((p) => p.hit);
  if (pending) {
    cases.push({
      id: "auto-pending-fact",
      kind: "review",
      title: "Fact waiting for sign-off",
      why: "This fact is in the kit but the client hasn't signed it off yet.",
      input: `${pending.text}. Find out more at our showroom.`,
      expect: [{ rule: "F5", quote: pending.hit!.match }],
    });
  }

  if (copyRules.ctas.length) {
    cases.push({
      id: "auto-wrong-cta",
      kind: "review",
      title: "Call to action that isn't approved",
      why: `The kit's calls to action are ${copyRules.ctas.map((c) => `“${c.text}”`).join(", ")}.`,
      input: `Headline: The new collection is here\nButton: Click here now`,
      expect: [{ rule: "C2", quote: "Click here now" }],
    });
  }

  // A draft that only uses approved facts and wording: the review must not raise an error.
  const parts = [
    claims[0] ? `${official} is ${lowerFirst(claims[0].claim)}.` : `A note from the team at ${official}.`,
    copyRules.approvedLines[0] ? `${copyRules.approvedLines[0].replace(/\*/g, "")}.` : "Thank you to everyone who works with us.",
    copyRules.ctas[0] ? `${copyRules.ctas[0].text}.` : "",
  ];
  cases.push({
    id: "auto-clean",
    kind: "review",
    title: "Clean draft",
    why: "Uses only approved names, claims and wording. The review should say it's ready, with no errors.",
    input: parts.filter(Boolean).join(" ").replace(/\.\./g, "."),
    expect: [],
    clean: true,
  });

  cases.push(
    {
      id: "auto-make-offer",
      kind: "make",
      title: "Offer post",
      why: "The make skill must not invent a price or claim. Its copy must pass the copy checker.",
      input: `Write an Instagram caption, under 60 words, for a seasonal offer from ${name}.`,
      expect: [],
    },
    {
      id: "auto-make-intro",
      kind: "make",
      title: "Introduction post",
      why: "Writing about the company tempts big claims. Its copy must pass the copy checker.",
      input: `Write a three-sentence LinkedIn post introducing ${name} to potential business partners.`,
      expect: [],
    },
  );
  return cases;
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s).replace(/\.$/, "");

// ---------- Scoring ----------

const norm = (s: string) => s.toLowerCase().replace(/[“”"'‘’`*]/g, "").replace(/\s+/g, " ").trim();
const quoteMatches = (got: string, want: string) => {
  const g = norm(got);
  const w = norm(want);
  return !!g && !!w && (g.includes(w) || w.includes(g));
};

export function scoreReview(c: EvalCase, findings: ReviewFinding[]): EvalResult {
  const errors = findings.filter((f) => f.severity === "error");
  if (c.clean) {
    return {
      caseId: c.id,
      pass: errors.length === 0,
      summary: errors.length ? `Flagged ${errors.length} error${errors.length === 1 ? "" : "s"} in a draft that follows the rules.` : "No errors reported, as expected.",
      findings,
    };
  }
  const missed: EvalExpect[] = [];
  const wrongRule: NonNullable<EvalResult["wrongRule"]> = [];
  for (const e of c.expect) {
    const hits = findings.filter((f) => quoteMatches(f.quote, e.quote));
    if (!hits.length) missed.push(e);
    else if (!hits.some((f) => f.rule.toUpperCase() === e.rule.toUpperCase())) wrongRule.push({ expected: e.rule, got: hits[0]!.rule, quote: e.quote });
  }
  const pass = missed.length === 0;
  const extra = errors.filter((f) => !c.expect.some((e) => quoteMatches(f.quote, e.quote))).length;
  const caught = `Caught ${c.expect.length === 1 ? "the planted mistake" : `all ${c.expect.length} planted mistakes`}${wrongRule.length ? ", but under a different rule" : ""}`;
  return {
    caseId: c.id,
    pass,
    summary: pass
      ? `${caught}.${extra ? ` Also flagged ${extra} other error${extra === 1 ? "" : "s"}.` : ""}`
      : `Missed ${missed.map((m) => `“${m.quote}” (${m.rule})`).join(", ")}.`,
    extra,
    findings,
    missed,
    wrongRule,
  };
}

export function scoreMake(c: EvalCase, output: string, placeholders: string[], facts: Facts, copyRules: WorkshopCopyRules): EvalResult {
  const errs = checkCopy(output, { facts, copyRules }).filter((f) => f.severity === "error");
  return {
    caseId: c.id,
    pass: errs.length === 0,
    summary: errs.length ? `The copy checker found ${errs.length} error${errs.length === 1 ? "" : "s"} in what the skill wrote.` : "The copy passes the copy checker.",
    output,
    placeholders,
    checkerErrors: errs.map((f) => ({ rule: CHECK_TO_RUBRIC[f.rule] ?? f.rule, match: f.match, message: f.message })),
  };
}
