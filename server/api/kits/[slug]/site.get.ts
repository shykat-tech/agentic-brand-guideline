import path from "node:path";
import { marked } from "marked";
import type { VisualSystem } from "../../../utils/extract";

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Markdown comes from model output; raw HTML inside it is shown as text, not rendered.
marked.use({ renderer: { html: ({ text }) => escapeHtml(text) } });

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  if (!state.generatedAt) throw createError({ statusCode: 404, statusMessage: "This kit hasn't been generated yet." });
  const dir = kitDir(slug);
  const md = async (rel: string) => {
    const text = await readText(path.join(dir, rel));
    return text ? await marked.parse(text) : null;
  };
  const visual = await readJson<VisualSystem | null>(path.join(dir, "system/visual-system.json"), null);
  const files = (await listFiles(dir)).filter((f) => !f.startsWith("_intake/"));
  const plan = await readJson<{ files: PlanItem[] }>(path.join(dir, "setup/sources.json"), { files: [] });
  const facts = normalizeFacts(await readJson(path.join(dir, "system/facts.json"), null));
  const copyRules = normalizeCopyRules(await readJson(path.join(dir, "system/copy-rules.json"), null));

  return {
    name: state.name,
    generatedAt: state.generatedAt,
    visual,
    html: {
      core: await md("brand/core.md"),
      visual: await md("brand/visual.md"),
      voice: await md("brand/voice.md"),
      facts: await md("brand/facts.md"),
      conflicts: await md("setup/conflicts.md"),
      changelog: await md("CHANGELOG.md"),
      agents: await md("AGENTS.md"),
    },
    logos: plan.files.filter((f) => f.slot === "logo").map((f) => ({ path: f.target, tag: f.tag })),
    fonts: files.filter((f) => f.startsWith("assets/fonts/")),
    images: files.filter((f) => f.startsWith("assets/images/") && /\.(jpe?g|png|webp)$/i.test(f)),
    copyRules,
    facts,
    skills: await Promise.all(SKILL_KINDS.map(async (kind) => ({ kind, name: skillName(slug, kind), text: await skillText(slug, state.name, kind) }))),
    templates: files.filter((f) => f.startsWith("templates/")),
    downloads: files.filter((f) => f.startsWith("assets/") || f.startsWith("build/")),
  };
});
