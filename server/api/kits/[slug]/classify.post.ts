import { z } from "zod";
import type { BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";

const Body = z.object({
  files: z.array(z.object({ index: z.number(), path: z.string(), size: z.number() })).max(1000),
  thumbs: z.array(z.object({ index: z.number(), data: z.string() })).max(40),
});

const Result = z.object({
  items: z.array(
    z.object({
      index: z.number(),
      slot: z.enum([...SLOT_IDS, "none"]),
      tag: z.enum(LOGO_TAGS).nullable(),
      confidence: z.enum(["high", "medium", "low"]),
      flags: z.array(z.enum(["old_version", "duplicate", "working_file", "not_final", "unclear"])),
      note: z.string(),
    }),
  ),
});

const SYSTEM = `You sort a design studio's brand asset files into slots for a brand kit.
Only final, approved files belong in a kit. You only suggest; a designer decides.

Slots:
${SLOTS.map((s) => `- ${s.id}: ${s.label} (${s.accepts.join(", ")}). ${s.hint}`).join("\n")}
- none: does not belong in any slot (source files, exports of mockups for internal use, unrelated files).

For logo files, also suggest a tag: ${LOGO_TAGS.join(", ")}; null when unclear or not a logo.
Flag files that look like old versions (v1 when a v2 exists, "phase 1"), duplicates of another file,
working files, or anything not final. Use the folder path, file name and thumbnail.
Confidence is "high" only when the path and thumbnail both clearly support the slot.
Keep each note under 15 words. Return one item for every file index you are given.`;

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  await readState(slug);
  const body = Body.parse(await readBody(event));

  const listing = body.files.map((f) => `#${f.index} ${f.path} (${Math.round(f.size / 1024)} KB)`).join("\n");
  const content: BetaContentBlockParam[] = [{ type: "text", text: `Files in the upload:\n${listing}` }];
  for (const t of body.thumbs) {
    content.push({ type: "text", text: `Thumbnail of #${t.index}:` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: t.data } });
  }

  const result = await structuredCall({
    slug,
    task: "classify",
    label: "Sort zip files",
    system: SYSTEM,
    content,
    schema: Result,
    effort: "low",
    maxTokens: 16000,
  });

  // Code checks that don't need a model: unreadable formats and working-file names.
  const byIndex = new Map(result.items.map((i) => [i.index, i]));
  return body.files.map((f): ClassifiedEntry => {
    const c = byIndex.get(f.index);
    const flags = new Set<string>(c?.flags ?? ["unclear"]);
    if (UNREADABLE_EXTS.includes(extOf(f.path))) flags.add("unreadable_format");
    if (WORKING_FILE_RE.test(f.path)) flags.add("working_file");
    let slot = c?.slot ?? "none";
    if (slot !== "none" && !slotAccepts(slot, f.path)) slot = "none";
    return {
      index: f.index,
      slot,
      tag: slot === "logo" ? (c?.tag ?? null) : null,
      confidence: c?.confidence ?? "low",
      flags: [...flags],
      note: c?.note ?? "",
    };
  });
});
