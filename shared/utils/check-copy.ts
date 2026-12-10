/**
 * check-copy: flags off-brand words, wrong names, unapproved prices, claims and contact details,
 * wrong calls to action and over-long copy.
 *
 * Plain rules, no AI: the same text always gives the same result. It reads only the kit's
 * system/facts.json and system/copy-rules.json, and runs unchanged in the browser (brand site,
 * tile builder) and in Node (scripts/check-copy.ts, tests).
 *
 * Only facts the client has signed off count as approved.
 */
import { DEFAULT_BANNED, type BannedPhrase } from "./brand.ts";
import { signState, type Facts, type FactEntry, type FactKind, type WorkshopCopyRules } from "./facts.ts";

export type CopyRuleId = "banned" | "name" | "price" | "claim" | "contact" | "length" | "cta";

export interface CopyField {
  /** Field id, e.g. "headline" or "text". */
  id: string;
  label?: string;
  text: string;
  /** Picks the length limit and the CTA check. */
  kind?: "headline" | "body" | "cta" | "any";
}

export interface CopyFinding {
  rule: CopyRuleId;
  severity: "error" | "warn";
  field: string;
  /** Offsets into the field's text. */
  start: number;
  end: number;
  /** 1-based. */
  line: number;
  col: number;
  match: string;
  message: string;
  fix: string;
}

export interface CheckCopyOptions {
  facts: Facts;
  copyRules: WorkshopCopyRules;
  /** YYYY-MM-DD, for price end dates. Defaults to today. */
  today?: string;
  /** Use COdesign's starter word list while the kit's own list is empty. Default true. */
  starterList?: boolean;
}

export const RULE_LABELS: Record<CopyRuleId, string> = {
  banned: "Word to avoid",
  name: "Name",
  price: "Price",
  claim: "Claim",
  contact: "Contact detail",
  length: "Length",
  cta: "Call to action",
};

// ---------- Helpers ----------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Bengali digits to ASCII; one UTF-16 unit each way, so offsets stay the same. */
const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
const L = "\\p{L}\\p{N}";
/** A phrase as a whole-word regex; spaces and hyphens inside it match each other. */
function phraseRe(phrase: string, flags = "giu"): RegExp | null {
  const words = phrase.trim().split(/[\s\-‐–]+/).filter(Boolean).map(escapeRe);
  if (!words.length) return null;
  return new RegExp(`(?<![${L}])${words.join("[\\s\\-‐–]+")}(?![${L}])`, flags);
}
/** Lowercase words only, for comparing wording. */
const norm = (s: string) =>
  asciiDigits(s)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\*/g, "")
    .replace(/[^\p{L}\p{N}%'#]+/gu, " ")
    .trim();
const contains = (hay: string, needle: string) => !!needle && ` ${norm(hay)} `.includes(` ${norm(needle)} `);
const numbers = (s: string) => (asciiDigits(s).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
const STOP = new Set("a an the of in on at to for and or with by from is are we our us your you it its this that be as".split(" "));
const contentWords = (s: string) =>
  new Set(norm(s).split(" ").map((w) => w.replace(/'s$/, "").replace(/'/g, "")).filter((w) => w.length > 1 && !STOP.has(w)));
function overlap(a: string, b: string): number {
  const x = contentWords(a);
  const y = contentWords(b);
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.max(1, Math.min(x.size, y.size));
}
const quote = (s: string) => `“${s}”`;

function signed<T extends FactEntry>(kind: FactKind, list: T[]): T[] {
  return list.filter((e) => signState(kind, e) === "signed");
}
function unsigned<T extends FactEntry>(kind: FactKind, list: T[]): T[] {
  return list.filter((e) => signState(kind, e) !== "signed");
}

type Span = [number, number];
const overlaps = (a: Span, b: Span) => a[0] < b[1] && b[0] < a[1];

// ---------- Claim and price patterns ----------

/** Words that make a claim. Strong ones are errors when unapproved, weak ones warnings. */
const STRONG_CLAIM = [
  "best", "largest", "biggest", "leading", "number one", "no. 1", "no 1", "no.1", "#1", "cheapest", "lowest price", "lowest prices",
  "fastest", "unbeatable", "unmatched", "unrivalled", "unrivaled", "guaranteed", "guarantee", "100%", "award-winning", "award winning",
  "world's", "world class", "most trusted", "most popular", "only", "first",
];
const WEAK_CLAIM = ["most", "top quality", "top-rated", "top rated", "top-notch", "top brand", "top choice", "certified", "exclusive", "premier", "pioneer", "pioneering", "trusted by", "finest", "greatest", "highest", "lowest"];
const CLAIM_EXTRA = [
  { re: /(?<![\p{L}\p{N}])since\s+\d{4}(?![\p{N}])/giu, strong: false },
  { re: /(?<![\p{L}\p{N}])\d[\d,]*\+?\s*(?:years|decades)(?![\p{L}])/giu, strong: false },
  { re: /(?<![\p{L}\p{N}])\d[\d,.]*\s*(?:k|m|million|lakh|crore)?\+?\s*(?:customers|clients|employees|workers|people|users|factories|countries|brands|stores|outlets|members|partners)(?![\p{L}])/giu, strong: false },
];
// "only" and "first" are common in plain sentences ("only today", "first step"), so they're strong only near a claim noun.
const CONTEXT_WORDS = /(?<![\p{L}])(company|brand|group|exporter|manufacturer|maker|producer|provider|supplier|in bangladesh|in the country|in the world|in asia|in the region|of its kind)(?![\p{L}])/iu;

const CURRENCY = "(?:BDT|Tk\\.?|Taka|৳|USD|US\\$|\\$|€|£|Rs\\.?|INR|EUR|GBP)";
const AMOUNT = "\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:k|lakh|crore|million|m)(?![\\p{L}]))?";
const PRICE_RE = new RegExp(`${CURRENCY}\\s?${AMOUNT}|${AMOUNT}\\s?(?:${CURRENCY}|/-)(?![\\p{L}])|\\d+(?:\\.\\d+)?\\s?%\\s?(?:off|discount|cashback)(?![\\p{L}])`, "giu");

const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}/giu;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s,;)"'<>]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|bd|io|co|info|biz|gov|edu)(?:\.[a-z]{2})?(?:\/[^\s,;)"'<>]*)?/gi;
const PHONE_RE = /(?<![\p{N}])(?:\+?\d[\d\s\-().]{7,}\d)(?![\p{N}])/gu;

// ---------- The checker ----------

export function checkCopy(input: CopyField[] | string, opts: CheckCopyOptions): CopyFinding[] {
  const fields: CopyField[] = typeof input === "string" ? [{ id: "text", text: input, kind: "any" }] : input;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const out: CopyFinding[] = [];
  for (const f of fields) out.push(...checkField(f, opts, today));
  return out;
}

function checkField(field: CopyField, opts: CheckCopyOptions, today: string): CopyFinding[] {
  const raw = field.text ?? "";
  const text = asciiDigits(raw);
  const { facts, copyRules } = opts;
  const found: CopyFinding[] = [];
  const add = (rule: CopyRuleId, severity: "error" | "warn", start: number, end: number, message: string, fix: string) => {
    const before = raw.slice(0, start);
    const line = before.split("\n").length;
    found.push({ rule, severity, field: field.id, start, end, line, col: start - before.lastIndexOf("\n"), match: raw.slice(start, end), message, fix });
  };
  if (!text.trim()) return found;

  // 1. Words to avoid
  const ownBanned = copyRules.bannedWords.filter((b) => b.phrase.trim());
  const banned: BannedPhrase[] = ownBanned.length ? ownBanned : opts.starterList === false ? [] : DEFAULT_BANNED;
  const bannedSpans: Span[] = [];
  for (const b of banned) {
    const re = phraseRe(b.phrase);
    if (!re) continue;
    for (const m of text.matchAll(re)) {
      const span: Span = [m.index!, m.index! + m[0].length];
      if (bannedSpans.some((s) => overlaps(s, span))) continue; // "game-changer" and "game changer" are the same hit
      bannedSpans.push(span);
      add("banned", "error", span[0], span[1], `${quote(m[0])} is on the words-to-avoid list.`, b.instead || "See the Voice page.");
    }
  }

  // 2. Prices
  const okPrices = signed("prices", facts.prices);
  const pendingPrices = unsigned("prices", facts.prices);
  const priceSpans: Span[] = [];
  const approvedPriceList = () => {
    const live = okPrices.filter((p) => !p.validUntil || p.validUntil >= today);
    return live.length
      ? `Approved prices: ${live.slice(0, 3).map((p) => `${p.item} ${p.price}`).join("; ")}${live.length > 3 ? "; …" : ""}.`
      : "No prices are approved yet. Prices need client sign-off in the kit's facts.";
  };
  for (const m of text.matchAll(PRICE_RE)) {
    const span: Span = [m.index!, m.index! + m[0].length];
    priceSpans.push(span);
    const isPercent = /%/.test(m[0]);
    const value = numbers(m[0])[0];
    const matchesPrice = (p: { price: string; conditions: string }) =>
      isPercent ? contains(`${p.price} ${p.conditions}`, `${value}%`) || numbers(`${p.price} ${p.conditions}`).includes(value!) : numbers(p.price).includes(value!);
    const ok = okPrices.filter(matchesPrice);
    if (ok.some((p) => !p.validUntil || p.validUntil >= today)) continue;
    if (ok.length) {
      const p = ok[0]!;
      add("price", "error", span[0], span[1], `${quote(m[0])} was approved for ${p.item} until ${p.validUntil}, and that date has passed.`, approvedPriceList());
    } else if (pendingPrices.some(matchesPrice)) {
      add("price", "error", span[0], span[1], `${quote(m[0])} is in the kit but not signed off by the client yet.`, "Wait for sign-off before publishing it.");
    } else {
      add("price", "error", span[0], span[1], `${quote(m[0])} isn't an approved ${isPercent ? "offer" : "price"}.`, approvedPriceList());
    }
  }

  // 3. Contact details
  const okContacts = signed("addresses", facts.addresses).map((a) => a.value);
  const contactSpans: Span[] = [];
  const contactFix = () =>
    okContacts.length ? "Use the contact details on the Facts page." : "No contact details are approved yet. They need client sign-off in the kit's facts.";
  const bare = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/.]+$/, "");
  for (const m of text.matchAll(EMAIL_RE)) {
    const span: Span = [m.index!, m.index! + m[0].length];
    contactSpans.push(span);
    if (!okContacts.some((c) => c.toLowerCase().includes(m[0].toLowerCase()))) {
      add("contact", "error", span[0], span[1], `${quote(m[0])} isn't an approved email address.`, contactFix());
    }
  }
  for (const m of text.matchAll(URL_RE)) {
    const span: Span = [m.index!, m.index! + m[0].length];
    if (contactSpans.some((s) => overlaps(s, span)) || priceSpans.some((s) => overlaps(s, span))) continue;
    if (/^\d+(\.\d+)*$/.test(m[0])) continue;
    contactSpans.push(span);
    const host = bare(m[0]);
    if (!okContacts.some((c) => bare(c).includes(host) || host.startsWith(bare(c).split("/")[0]! + "/"))) {
      add("contact", "error", span[0], span[1], `${quote(m[0])} isn't an approved web address.`, contactFix());
    }
  }
  for (const m of text.matchAll(PHONE_RE)) {
    const span: Span = [m.index!, m.index! + m[0].length];
    if ([...contactSpans, ...priceSpans].some((s) => overlaps(s, span))) continue;
    const digits = m[0].replace(/\D/g, "");
    // Phone numbers start with + or 0 (local and international); this keeps years, dates and ranges out.
    if (digits.length < 9 || digits.length > 15 || !/^[+(]?\s*0|^\+/.test(m[0])) continue;
    contactSpans.push(span);
    const tail = digits.slice(-9);
    if (!okContacts.some((c) => c.replace(/\D/g, "").includes(tail))) {
      add("contact", "error", span[0], span[1], `${quote(m[0])} isn't an approved phone number.`, contactFix());
    }
  }

  // 4. Names: correct forms are protected; wrong forms and wrong capitalisation are flagged.
  const names = signed("names", facts.names);
  const nameSpans: Span[] = [];
  for (const n of names) {
    for (const form of [n.official, n.short].filter((x) => x.trim())) {
      const re = phraseRe(form);
      if (!re) continue;
      for (const m of text.matchAll(re)) {
        const span: Span = [m.index!, m.index! + m[0].length];
        if (contactSpans.some((s) => overlaps(s, span))) continue;
        nameSpans.push(span);
        const exact = m[0].replace(/[\s\-‐–]+/g, " ") === form.replace(/[\s\-‐–]+/g, " ");
        if (!exact && m[0] !== m[0].toUpperCase()) {
          add("name", "warn", span[0], span[1], `${quote(m[0])} is written differently from the approved name.`, `Write ${quote(form)}.`);
        }
      }
    }
  }
  for (const n of names) {
    for (const wrong of n.wrong) {
      const re = phraseRe(wrong);
      if (!re) continue;
      for (const m of text.matchAll(re)) {
        const span: Span = [m.index!, m.index! + m[0].length];
        if ([...nameSpans, ...contactSpans].some((s) => overlaps(s, span))) continue;
        nameSpans.push(span);
        add("name", "error", span[0], span[1], `${quote(m[0])} is a wrong form of the name.`, `Write ${quote(n.official)}${n.short ? ` or ${quote(n.short)}` : ""}.`);
      }
    }
  }

  // 5. Claims, one finding per sentence
  const okClaims = [...signed("claims", facts.claims).map((c) => c.claim), ...copyRules.approvedLines];
  const pendingClaims = unsigned("claims", facts.claims).map((c) => c.claim);
  const taken = [...bannedSpans, ...nameSpans, ...priceSpans, ...contactSpans];
  for (const s of sentences(text)) {
    const sentence = text.slice(s[0], s[1]);
    let hit: { span: Span; strong: boolean } | null = null;
    const consider = (span: Span, strong: boolean) => {
      if (taken.some((t) => overlaps(t, span))) return;
      if (!hit || (strong && !hit.strong) || (strong === hit.strong && span[0] < hit.span[0])) hit = { span, strong };
    };
    for (const [list, strongList] of [[STRONG_CLAIM, true], [WEAK_CLAIM, false]] as const) {
      for (const w of list) {
        const re = phraseRe(w);
        if (!re) continue;
        for (const m of sentence.matchAll(re)) {
          let strong = strongList;
          if ((w === "only" || w === "first") && !CONTEXT_WORDS.test(sentence)) strong = false;
          if ((w === "only" || w === "first") && !strong) continue; // too common to flag on its own
          consider([s[0] + m.index!, s[0] + m.index! + m[0].length], strong);
        }
      }
    }
    for (const { re, strong } of CLAIM_EXTRA) {
      for (const m of sentence.matchAll(new RegExp(re.source, re.flags))) consider([s[0] + m.index!, s[0] + m.index! + m[0].length], strong);
    }
    if (!hit) continue;
    const { span, strong } = hit as { span: Span; strong: boolean };
    if (okClaims.some((c) => contains(sentence, c))) continue;
    const pending = pendingClaims.find((c) => contains(sentence, c));
    if (pending) {
      add("claim", "error", span[0], span[1], `This claim is in the kit but not signed off by the client yet.`, "Wait for sign-off before publishing it.");
      continue;
    }
    const best = okClaims.map((c) => ({ c, score: overlap(sentence, c) })).sort((a, b) => b.score - a.score)[0];
    const fix =
      best && best.score > 0
        ? `Use the approved wording: ${quote(best.c)}`
        : okClaims.length
          ? "Use an approved claim from the Facts page, or remove it. New claims need client sign-off."
          : "No claims are approved yet. Remove it, or get it signed off in the kit's facts.";
    add("claim", strong ? "error" : "warn", span[0], span[1], `${quote(text.slice(span[0], span[1]))} makes a claim that isn't approved.`, fix);
  }

  // 6. Length
  const kind = field.kind ?? "any";
  const limit = kind === "any" ? undefined : copyRules.lengthLimits[kind];
  const plain = raw.replace(/\*/g, "");
  if (limit && plain.length > limit) {
    add("length", "error", Math.min(raw.length, limit), raw.length, `${field.label ?? "This"} is ${plain.length} characters; the limit is ${limit}.`, `Cut ${plain.length - limit} characters.`);
  }

  // 7. Call to action
  if (kind === "cta" && copyRules.ctas.length) {
    const ctaNorm = (s: string) => norm(s).replace(/[→>]+$/, "").trim();
    if (!copyRules.ctas.some((c) => ctaNorm(c.text) === ctaNorm(raw))) {
      add("cta", "error", 0, raw.length, `${quote(raw.trim())} isn't an approved call to action.`, `Use one of: ${copyRules.ctas.map((c) => quote(c.text)).join(", ")}.`);
    }
  }

  return found.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Sentence spans: split on . ! ? and line breaks, keeping decimals and "No. 1" together. */
function sentences(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  const re = /[.!?]+(?=\s|$)|\n+/g;
  for (const m of text.matchAll(re)) {
    const end = m.index! + m[0].length;
    if (/\bno\.$/i.test(text.slice(Math.max(0, m.index! - 2), end))) continue;
    if (text.slice(start, end).trim()) out.push([start, end]);
    start = end;
  }
  if (text.slice(start).trim()) out.push([start, text.length]);
  return out;
}

export function summarize(findings: CopyFinding[]): { errors: number; warnings: number } {
  return { errors: findings.filter((f) => f.severity === "error").length, warnings: findings.filter((f) => f.severity === "warn").length };
}
