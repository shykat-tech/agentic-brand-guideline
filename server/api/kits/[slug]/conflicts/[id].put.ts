import path from "node:path";
import { z } from "zod";

const Body = z.object({
  decision: z
    .object({
      choice: z.string().max(200).nullable(),
      values: z.record(z.string(), z.string().max(200)),
      note: z.string().max(2000),
      by: z.string().trim().min(1, "Say who decided").max(120),
    })
    .nullable(),
});

/** Records (or clears) the designer's decision on one conflict and applies it to the kit. */
export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const id = decodeURIComponent(getRouterParam(event, "id") ?? "");
  const state = await readState(slug);
  const parsed = Body.safeParse(await readBody(event));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? "Check the decision" });
  const list = await readConflicts(slug);
  const c = list.find((x) => x.id === id);
  if (!c) throw createError({ statusCode: 404, statusMessage: "Conflict not found. Reload the page." });
  const d = parsed.data.decision;
  c.decision = d ? { ...d, note: d.note.trim(), on: new Date().toISOString().slice(0, 10) } : null;
  await writeFileSafe(path.join(kitDir(slug), "setup/conflicts.json"), JSON.stringify(list, null, 2));

  const conflicts = await resolveKit(slug);
  await writeSkillsAndEvals(slug, state.name);
  const now = conflicts.find((x) => x.id === id)!;
  await addChangelog(slug, d && isDecided(now) ? `Decided "${now.item}" (${now.topic.toLowerCase()}): ${decisionText(now)}.` : `Reopened "${now.item}" (${now.topic.toLowerCase()}).`);
  return { conflicts };
});
