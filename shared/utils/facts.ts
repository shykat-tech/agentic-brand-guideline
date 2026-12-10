/**
 * Facts and copy rules from the client workshop.
 * `system/facts.json` and `system/copy-rules.json` are the source; `brand/facts.md` is generated from them.
 * Shared by the workshop page (browser) and the server.
 */
import type { BannedPhrase } from "./brand";

/** Who signed an entry off, and a snapshot key of what they signed. If the entry changes, the key no longer matches. */
export interface SignOff {
  by: string;
  on: string;
  key: string;
}

export interface FactName {
  id: string;
  /** The official name, exactly as it must be written. */
  official: string;
  /** A shorter form that is also allowed, e.g. "PG". */
  short: string;
  /** Wrong spellings or forms people use. The copy checker flags these. */
  wrong: string[];
  note: string;
  /** Marked as most important by the client (bold in the workshop notes). Not part of the sign-off. */
  priority?: boolean;
  signedOff: SignOff | null;
}

export interface FactAddress {
  id: string;
  /** e.g. "Head office", "Phone", "Website". */
  label: string;
  value: string;
  /** Marked as most important by the client (bold in the workshop notes). Not part of the sign-off. */
  priority?: boolean;
  signedOff: SignOff | null;
}

export interface FactPrice {
  id: string;
  item: string;
  price: string;
  conditions: string;
  /** YYYY-MM-DD, or "" for no end date. */
  validUntil: string;
  /** Marked as most important by the client (bold in the workshop notes). Not part of the sign-off. */
  priority?: boolean;
  signedOff: SignOff | null;
}

export interface FactClaim {
  id: string;
  /** The approved wording. */
  claim: string;
  /** What backs it up: a source, report or certificate. */
  proof: string;
  /** Marked as most important by the client (bold in the workshop notes). Not part of the sign-off. */
  priority?: boolean;
  signedOff: SignOff | null;
}

export interface Facts {
  names: FactName[];
  addresses: FactAddress[];
  prices: FactPrice[];
  claims: FactClaim[];
  updatedAt: string | null;
}

export type FactKind = "names" | "addresses" | "prices" | "claims";
export type FactEntry = FactName | FactAddress | FactPrice | FactClaim;

export const FACT_KINDS: FactKind[] = ["names", "addresses", "prices", "claims"];

/** The fields a sign-off covers, per kind. */
const SIGNED_FIELDS: Record<FactKind, string[]> = {
  names: ["official", "short", "wrong", "note"],
  addresses: ["label", "value"],
  prices: ["item", "price", "conditions", "validUntil"],
  claims: ["claim", "proof"],
};

export function signKey(kind: FactKind, entry: FactEntry): string {
  const e = entry as unknown as Record<string, unknown>;
  return JSON.stringify(SIGNED_FIELDS[kind].map((f) => e[f] ?? ""));
}

/** "signed" when the sign-off still matches the entry, "changed" when it was edited after, else "open". */
export function signState(kind: FactKind, entry: FactEntry): "signed" | "changed" | "open" {
  if (!entry.signedOff) return "open";
  return entry.signedOff.key === signKey(kind, entry) ? "signed" : "changed";
}

export function emptyFacts(): Facts {
  return { names: [], addresses: [], prices: [], claims: [], updatedAt: null };
}

export function factCounts(facts: Facts): { total: number; signed: number } {
  let total = 0;
  let signed = 0;
  for (const k of FACT_KINDS) {
    for (const e of facts[k] as FactEntry[]) {
      total++;
      if (signState(k, e) === "signed") signed++;
    }
  }
  return { total, signed };
}

export interface Cta {
  text: string;
  /** Where it is used, e.g. "Contact page, footer". */
  use: string;
  priority?: boolean;
}

export interface WorkshopCopyRules {
  bannedWords: BannedPhrase[];
  /** Approved headlines and lines; "*word*" marks the italic payoff in the tile builder. */
  approvedLines: string[];
  ctas: Cta[];
  requiredTerms: { term: string; note: string }[];
  lengthLimits: { headline?: number; body?: number; cta?: number };
}

export function emptyCopyRules(): WorkshopCopyRules {
  return { bannedWords: [], approvedLines: [], ctas: [], requiredTerms: [], lengthLimits: {} };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const newId = () => Math.random().toString(36).slice(2, 10);
const sign = (v: any): SignOff | null =>
  v && typeof v.by === "string" && typeof v.on === "string" && typeof v.key === "string" ? { by: v.by, on: v.on, key: v.key } : null;

/** Reads facts.json in any earlier shape (the empty skeleton included) into the current one. */
export function normalizeFacts(raw: any): Facts {
  return {
    names: arr(raw?.names).map((n: any) => ({
      id: str(n?.id) || newId(),
      official: typeof n === "string" ? n : str(n?.official),
      short: str(n?.short),
      wrong: arr(n?.wrong).filter((w: unknown): w is string => typeof w === "string"),
      note: str(n?.note),
      priority: !!n?.priority,
      signedOff: sign(n?.signedOff),
    })),
    addresses: arr(raw?.addresses).map((a: any) => ({
      id: str(a?.id) || newId(),
      label: str(a?.label),
      value: typeof a === "string" ? a : str(a?.value),
      priority: !!a?.priority,
      signedOff: sign(a?.signedOff),
    })),
    prices: arr(raw?.prices).map((p: any) => ({
      id: str(p?.id) || newId(),
      item: str(p?.item),
      price: str(p?.price),
      conditions: str(p?.conditions),
      validUntil: str(p?.validUntil),
      priority: !!p?.priority,
      signedOff: sign(p?.signedOff),
    })),
    claims: arr(raw?.claims).map((c: any) => ({
      id: str(c?.id) || newId(),
      claim: typeof c === "string" ? c : str(c?.claim),
      proof: str(c?.proof),
      priority: !!c?.priority,
      signedOff: sign(c?.signedOff),
    })),
    updatedAt: str(raw?.updatedAt) || null,
  };
}

export function normalizeCopyRules(raw: any): WorkshopCopyRules {
  const limit = (v: unknown) => (typeof v === "number" && v > 0 ? Math.round(v) : undefined);
  return {
    bannedWords: arr(raw?.bannedWords)
      .map((b: any) => (typeof b === "string" ? { phrase: b, instead: "" } : { phrase: str(b?.phrase), instead: str(b?.instead), ...(b?.priority ? { priority: true } : {}) }))
      .filter((b) => b.phrase),
    approvedLines: arr(raw?.approvedLines).filter((l: unknown): l is string => typeof l === "string" && !!l.trim()),
    ctas: arr(raw?.ctas)
      .map((c: any) => (typeof c === "string" ? { text: c, use: "" } : { text: str(c?.text), use: str(c?.use), ...(c?.priority ? { priority: true } : {}) }))
      .filter((c) => c.text),
    requiredTerms: arr(raw?.requiredTerms)
      .map((t: any) => (typeof t === "string" ? { term: t, note: "" } : { term: str(t?.term), note: str(t?.note) }))
      .filter((t) => t.term),
    lengthLimits: {
      headline: limit(raw?.lengthLimits?.headline),
      body: limit(raw?.lengthLimits?.body),
      cta: limit(raw?.lengthLimits?.cta),
    },
  };
}

// ---------- Workshop notes ----------

/** The blocks on the workshop page. Each has a plain-text box the AI turns into rows. */
export type NoteBlock = "names" | "addresses" | "prices" | "claims" | "banned" | "ctas" | "lines" | "limits";
export const NOTE_BLOCKS: NoteBlock[] = ["names", "addresses", "prices", "claims", "banned", "ctas", "lines", "limits"];
export type WorkshopNotes = Partial<Record<NoteBlock, string>>;

export function normalizeNotes(raw: any): WorkshopNotes {
  const out: WorkshopNotes = {};
  for (const k of NOTE_BLOCKS) if (typeof raw?.[k] === "string" && raw[k].trim()) out[k] = raw[k].trim();
  return out;
}
