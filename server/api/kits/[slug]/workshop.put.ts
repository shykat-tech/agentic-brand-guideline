import { z } from "zod";
// Imported, not auto-imported: the schema is built when the module loads.
import { MAX_NOTE_CHARS } from "#shared/utils/slots";

const text = (max: number) => z.string().max(max).transform((s) => s.trim());
const SignOffSchema = z.object({ by: text(120).pipe(z.string().min(1)), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), key: z.string().max(20000) }).nullable();
const id = z.string().regex(/^[a-z0-9-]{1,40}$/i);
const priority = z.boolean().optional();

const Body = z.object({
  facts: z.object({
    names: z.array(z.object({ id, official: text(200), short: text(120), wrong: z.array(text(120)).max(30), note: text(500), priority, signedOff: SignOffSchema })).max(300),
    addresses: z.array(z.object({ id, label: text(120), value: text(1000), priority, signedOff: SignOffSchema })).max(300),
    prices: z.array(
      z.object({ id, item: text(200), price: text(120), conditions: text(500), validUntil: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]), priority, signedOff: SignOffSchema }),
    ).max(300),
    claims: z.array(z.object({ id, claim: text(600), proof: text(600), priority, signedOff: SignOffSchema })).max(300),
  }),
  copyRules: z.object({
    bannedWords: z.array(z.object({ phrase: text(120), instead: text(300), priority })).max(500),
    approvedLines: z.array(text(300)).max(200),
    ctas: z.array(z.object({ text: text(80), use: text(200), priority })).max(100),
    requiredTerms: z.array(z.object({ term: text(120), note: text(300) })).max(200),
    lengthLimits: z.object({
      headline: z.number().int().positive().max(5000).optional(),
      body: z.number().int().positive().max(20000).optional(),
      cta: z.number().int().positive().max(500).optional(),
    }),
  }),
  notes: z.record(z.string(), z.string().max(MAX_NOTE_CHARS)).optional(),
});

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 409, statusMessage: "Generate the kit first." });
  const parsed = Body.safeParse(await readBody(event));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw createError({ statusCode: 400, statusMessage: `Check the form: ${issue?.path.join(".")} ${issue?.message ?? ""}`.trim() });
  }
  const before = await readWorkshop(slug);

  // Drop empty rows, and any sign-off that no longer matches what was signed.
  const f = parsed.data.facts;
  const clean = <K extends FactKind>(kind: K, list: Facts[K], filled: (e: Facts[K][number]) => boolean) =>
    (list as FactEntry[])
      .filter((e) => filled(e as Facts[K][number]))
      .map((e) => ({ ...e, signedOff: e.signedOff && e.signedOff.key === signKey(kind, e) ? e.signedOff : null })) as Facts[K];
  const facts: Facts = {
    names: clean("names", f.names.map((n) => ({ ...n, wrong: n.wrong.filter(Boolean) })), (n) => !!n.official),
    addresses: clean("addresses", f.addresses, (a) => !!(a.label || a.value)),
    prices: clean("prices", f.prices, (p) => !!(p.item || p.price)),
    claims: clean("claims", f.claims, (c) => !!c.claim),
    updatedAt: new Date().toISOString(),
  };
  const c = parsed.data.copyRules;
  const copyRules: WorkshopCopyRules = {
    bannedWords: c.bannedWords.filter((b) => b.phrase),
    approvedLines: c.approvedLines.filter(Boolean),
    ctas: c.ctas.filter((x) => x.text),
    requiredTerms: c.requiredTerms.filter((t) => t.term),
    lengthLimits: c.lengthLimits,
  };

  // Priority is stored only when set, so an untouched row saves the same as before.
  const tidy = <T extends { priority?: boolean }>(list: T[]) => list.map(({ priority: pr, ...rest }) => (pr ? { ...rest, priority: true } : rest)) as T[];
  for (const k of FACT_KINDS) (facts as any)[k] = tidy(facts[k] as FactEntry[]);
  copyRules.bannedWords = tidy(copyRules.bannedWords);
  copyRules.ctas = tidy(copyRules.ctas);

  const notesBefore = await readWorkshopNotes(slug);
  const notes = normalizeNotes(parsed.data.notes ?? notesBefore);
  const notesChanged = JSON.stringify(notes) !== JSON.stringify(notesBefore);
  if (notesChanged) await writeWorkshopNotes(slug, notes);

  const change = describeChange(before, { facts, copyRules });
  if (!change) {
    if (notesChanged) await addChangelog(slug, "Workshop: notes updated.");
    return { name: state.name, ...before, notes };
  }
  await writeWorkshop(slug, state.name, facts, copyRules);
  await addChangelog(slug, change);
  return { name: state.name, facts, copyRules, notes };
});
