import { z } from "zod";
// Imported, not auto-imported: the schemas are built when the module loads.
import { MAX_NOTE_CHARS } from "#shared/utils/slots";
import { NOTE_BLOCKS, type NoteBlock } from "#shared/utils/facts";

const P = z.boolean().describe("True only if the notes stress this item: bold text, or words like 'most important' or 'always'");

/** What each block's notes turn into. Fields match the workshop rows. */
const ROWS: Record<Exclude<NoteBlock, "limits">, z.ZodType> = {
  names: z.object({ official: z.string(), short: z.string().describe("Allowed short form, or empty"), wrong: z.array(z.string()).describe("Forms that must never be written"), note: z.string(), priority: P }),
  addresses: z.object({ label: z.string().describe("e.g. Head office, Phone, Email, Website, Facebook"), value: z.string(), priority: P }),
  prices: z.object({
    item: z.string(),
    price: z.string().describe("Exactly as written, with currency, e.g. BDT 1,250"),
    conditions: z.string(),
    validUntil: z.string().describe("YYYY-MM-DD, or empty if no end date is given"),
    priority: P,
  }),
  claims: z.object({ claim: z.string().describe("The approved wording, exactly as given"), proof: z.string().describe("What backs it up, or empty"), priority: P }),
  banned: z.object({ phrase: z.string(), instead: z.string().describe("What to write instead, or empty"), priority: P }),
  ctas: z.object({ text: z.string(), use: z.string().describe("Where it's used, or empty"), priority: P }),
  lines: z.object({ text: z.string().describe("The line exactly as given"), priority: P }),
};
const LIMITS = z.object({
  headline: z.number().int().nullable(),
  body: z.number().int().nullable(),
  cta: z.number().int().nullable(),
});

const WHAT: Record<NoteBlock, string> = {
  names: "names: company, brand, product and team names, each with an allowed short form and wrong forms to avoid",
  addresses: "addresses and contact details: offices, phone numbers, emails, website, social handles; one row per detail",
  prices: "prices that may be published, with conditions and end dates",
  claims: "claims (e.g. largest, first, 40 years) in their exact approved wording, with what backs each up",
  banned: "words or phrases to avoid, with what to write instead",
  ctas: "approved calls to action (button and sign-off wording), with where each is used",
  lines: "approved taglines and headlines people can reuse",
  limits: "length limits in characters for headlines, body text and calls to action",
};

const Body = z.object({ block: z.enum(NOTE_BLOCKS as [NoteBlock, ...NoteBlock[]]), text: z.string().min(1).max(MAX_NOTE_CHARS) });

/** Turns one block's plain-text notes into rows. Nothing is saved: the page adds the rows for review. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  const { block, text } = Body.parse(await readBody(event));
  const schema =
    block === "limits"
      ? z.object({ limits: LIMITS, leftover: z.string() })
      : z.object({ rows: z.array(ROWS[block]), leftover: z.string() });

  return structuredCall({
    slug,
    task: "workshop-parse",
    label: `Turn notes into rows: ${block}`,
    system: `You turn workshop notes for ${state.name}'s brand kit into structured rows. The rows become the only facts and wording AI tools may use, so copy exactly.
Rules:
- Use only what the notes say. Never add, guess, complete or improve a value. Keep wording, spelling, numbers and currency exactly as written.
- One row per item. Leave a field empty when the notes don't give it.
- Bold (**like this**) marks what the client stressed most: set priority to true for those items, and for items the notes call most important. Otherwise false.
- Dates: write YYYY-MM-DD. Today is ${new Date().toISOString().slice(0, 10)}; a date without a year means the next one to come.
- leftover: one short sentence naming anything in the notes that isn't ${block === "limits" ? "a length limit" : "a row of this kind"}, or that was too unclear to turn into a row. Empty if nothing.`,
    content: [{ type: "text", text: `Turn these notes into ${WHAT[block]}.\n\n<notes>\n${text}\n</notes>` }],
    schema,
    effort: "low",
    maxTokens: 8000,
  });
});
