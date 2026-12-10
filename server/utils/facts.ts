import path from "node:path";
import { promises as fs } from "node:fs";

const cell = (s: string) => (s.trim() ? s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, ", ") : "—");
const table = (head: string[], rows: string[][]) => [
  `| ${head.join(" | ")} |`,
  `| ${head.map(() => "---").join(" | ")} |`,
  ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
];

/**
 * build-facts: brand/facts.md from system/facts.json.
 * Only signed-off entries are listed as usable. Anything not signed off (or changed after) goes in a
 * "do not use yet" list so AI tools and people can see it exists but must not use it.
 */
export function buildFactsMd(name: string, facts: Facts, today = new Date().toISOString().slice(0, 10)): string {
  // Priority entries (bold in the workshop notes) come first and are marked.
  const ok = <T extends FactEntry>(kind: FactKind, list: T[]) =>
    list.filter((e) => signState(kind, e) === "signed").sort((a, b) => Number(!!b.priority) - Number(!!a.priority));
  const p = (e: FactEntry, text: string) => (e.priority ? `**${text}** (priority)` : text);
  const names = ok("names", facts.names);
  const addresses = ok("addresses", facts.addresses);
  const prices = ok("prices", facts.prices);
  const claims = ok("claims", facts.claims);
  const none = "_None signed off yet._";

  const out = [
    `# Facts: ${name}`,
    "",
    `> Generated from \`system/facts.json\` on ${today}. Never edit this file by hand; change the JSON in the kit builder's workshop step.`,
    "> Use only the facts below. If a name, price, address or claim isn't here, don't state it. Ask a person.",
    ...(FACT_KINDS.some((k) => (facts[k] as FactEntry[]).some((e) => e.priority))
      ? ["> Entries marked **(priority)** matter most to the client. Get them exactly right; breaking one is always an error."]
      : []),
    "",
    "## Names",
    "",
    "Write names exactly as shown.",
    "",
    ...(names.length
      ? table(["Write", "Short form allowed", "Never write", "Note"], names.map((n) => [p(n, n.official), n.short, n.wrong.join(", "), n.note]))
      : [none]),
    "",
    "## Addresses and contact",
    "",
    ...(addresses.length ? table(["What", "Value"], addresses.map((a) => [p(a, a.label), a.value])) : [none]),
    "",
    "## Prices",
    "",
    ...(prices.length
      ? [
          "Never use a price after its \"valid until\" date.",
          "",
          ...table(["Item", "Price", "Conditions", "Valid until"], prices.map((x) => [p(x, x.item), x.price, x.conditions, x.validUntil || "No end date"])),
        ]
      : [none]),
    "",
    "## Claims",
    "",
    ...(claims.length
      ? ["Use the approved wording. Don't make a claim stronger, broader or more specific.", "", ...table(["Approved wording", "Backed by"], claims.map((c) => [p(c, c.claim), c.proof]))]
      : [none]),
    "",
  ];

  const pending: string[] = [];
  const label: Record<FactKind, string> = { names: "Name", addresses: "Contact", prices: "Price", claims: "Claim" };
  const text = (kind: FactKind, e: FactEntry): string => {
    if (kind === "names") return (e as FactName).official;
    if (kind === "addresses") return `${(e as FactAddress).label}: ${(e as FactAddress).value}`;
    if (kind === "prices") return `${(e as FactPrice).item}: ${(e as FactPrice).price}`;
    return (e as FactClaim).claim;
  };
  for (const kind of FACT_KINDS) {
    for (const e of facts[kind] as FactEntry[]) {
      const s = signState(kind, e);
      if (s === "signed") continue;
      const t = text(kind, e).replace(/\s*\n\s*/g, ", ").trim();
      if (t && t !== ":") pending.push(`- ${label[kind]}: ${t}${s === "changed" ? " (changed after sign-off)" : ""}`);
    }
  }
  if (pending.length) {
    out.push("## Waiting for client sign-off", "", "**Do not use these yet.** They are listed so you know they are not approved.", "", ...pending, "");
  }
  return out.join("\n");
}

export async function readWorkshop(slug: string): Promise<{ facts: Facts; copyRules: WorkshopCopyRules }> {
  const dir = kitDir(slug);
  return {
    facts: normalizeFacts(await readJson(path.join(dir, "system/facts.json"), null)),
    copyRules: normalizeCopyRules(await readJson(path.join(dir, "system/copy-rules.json"), null)),
  };
}

const notesFile = (slug: string) => path.join(kitDir(slug), "system/workshop-notes.json");

/** What was typed into each block's notes box. Kept so the text can be edited and turned into rows again. */
export async function readWorkshopNotes(slug: string): Promise<WorkshopNotes> {
  return normalizeNotes(await readJson(notesFile(slug), null));
}
export async function writeWorkshopNotes(slug: string, notes: WorkshopNotes): Promise<void> {
  const clean = normalizeNotes(notes);
  if (Object.keys(clean).length) await writeFileSafe(notesFile(slug), JSON.stringify(clean, null, 2));
  else await fs.rm(notesFile(slug), { force: true });
}

/** Writes the two source files and everything generated from them. */
export async function writeWorkshop(slug: string, name: string, facts: Facts, copyRules: WorkshopCopyRules): Promise<void> {
  const dir = kitDir(slug);
  await writeFileSafe(path.join(dir, "system/facts.json"), JSON.stringify(facts, null, 2));
  await writeFileSafe(path.join(dir, "system/copy-rules.json"), JSON.stringify(copyRules, null, 2));
  await writeFileSafe(path.join(dir, "brand/facts.md"), buildFactsMd(name, facts));
  // AGENTS.md is generated too; rewriting it keeps its rules in step with the facts format.
  await writeFileSafe(path.join(dir, "AGENTS.md"), agentsMd(name));
  // The rubric, both skills and the generated eval cases depend on the facts and copy rules.
  await writeSkillsAndEvals(slug, name);
}

/** Adds a line under today's heading in CHANGELOG.md, starting one if needed. */
export async function addChangelog(slug: string, line: string): Promise<void> {
  const file = path.join(kitDir(slug), "CHANGELOG.md");
  const today = new Date().toISOString().slice(0, 10);
  let text = (await readText(file)) ?? "# Changelog\n";
  if (!/^# Changelog\n/.test(text)) text = `# Changelog\n\n${text}`;
  const heading = `\n## ${today}\n\n`;
  text = text.startsWith(`# Changelog\n${heading}`)
    ? text.replace(`# Changelog\n${heading}`, `# Changelog\n${heading}- ${line}\n`)
    : text.replace(/^# Changelog\n/, `# Changelog\n${heading}- ${line}\n`);
  await writeFileSafe(file, text);
}

/** One sentence on what a save changed, or null if nothing did. */
export function describeChange(before: { facts: Facts; copyRules: WorkshopCopyRules }, after: { facts: Facts; copyRules: WorkshopCopyRules }): string | null {
  const parts: string[] = [];
  let added = 0;
  let removed = 0;
  let edited = 0;
  let reprioritized = 0;
  const newlySigned: string[] = [];
  for (const kind of FACT_KINDS) {
    const prev = new Map((before.facts[kind] as FactEntry[]).map((e) => [e.id, e]));
    const next = new Map((after.facts[kind] as FactEntry[]).map((e) => [e.id, e]));
    for (const [id, e] of next) {
      const p = prev.get(id);
      if (!p) added++;
      else if (signKey(kind, p) !== signKey(kind, e)) edited++;
      else if (!!p.priority !== !!e.priority) reprioritized++;
      if (signState(kind, e) === "signed" && (!p || signState(kind, p) !== "signed")) newlySigned.push(e.signedOff!.by);
    }
    for (const id of prev.keys()) if (!next.has(id)) removed++;
  }
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  if (added) parts.push(`${n(added, "fact")} added`);
  if (edited) parts.push(`${n(edited, "fact")} edited`);
  if (removed) parts.push(`${n(removed, "fact")} removed`);
  if (reprioritized) parts.push(`priority changed on ${n(reprioritized, "fact")}`);
  if (newlySigned.length) parts.push(`${n(newlySigned.length, "fact")} signed off by ${[...new Set(newlySigned)].join(", ")}`);
  if (JSON.stringify(before.copyRules) !== JSON.stringify(after.copyRules)) parts.push("copy rules updated");
  return parts.length ? `Workshop: ${parts.join(", ")}.` : null;
}

/** A questionnaire the client fills in before the workshop. Same sections as the workshop page. */
export function questionnaireMd(name: string): string {
  return `# ${name}: brand facts questionnaire

Please fill this in before the workshop. We use your answers to set up the brand kit, so that people and AI tools
only ever use names, prices and claims you have approved. Leave anything you're unsure about blank; we'll go through it together.

## 1. Names

How must your company, brands, products and people's titles be written? Include short forms that are fine, and mistakes you often see.

| Official name | Short form allowed | Wrong forms we see | Notes |
| --- | --- | --- | --- |
| | | | |
| | | | |

## 2. Addresses and contact

Offices, phone numbers, email addresses, website and social handles that may appear in public material.

| What | Value |
| --- | --- |
| Head office | |
| Phone | |
| Email | |
| Website | |

## 3. Prices

Prices that may be published, with any conditions and an end date if they expire.

| Item | Price | Conditions | Valid until |
| --- | --- | --- | --- |
| | | | |

## 4. Claims

Things you can say about yourselves, such as "largest", "first", "certified" or numbers like "40 years" or "10,000 employees".
For each, tell us what backs it up (a report, certificate, award or source).

| Claim, in the exact wording you approve | What backs it up |
| --- | --- |
| | |

And claims you **must not** make, even if they're tempting:

-

## 5. Words and phrases

**Words or phrases to avoid**, and what to say instead:

| Avoid | Say instead |
| --- | --- |
| | |

**Calls to action** you use, and where:

| Call to action | Where it's used |
| --- | --- |
| | |

**Approved lines and taglines**:

-

**Length limits**, if any (characters): headline ___ · body ___ · call to action ___

## 6. Voice

Three words for how you want to sound: ___ · ___ · ___

Paste two or three pieces of writing you think sound most like you, and one that doesn't:
`;
}
