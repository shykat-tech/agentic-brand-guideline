import { promises as fs } from "node:fs";
import path from "node:path";

// evals/ is kept: it holds hand-written cases and past results. Generated cases are rewritten below.
const OUTPUT_DIRS = ["assets", "templates", "brand", "system", "build", "skills"];

export default defineEventHandler(async (event) => {
  const slug = assertSlug(getRouterParam(event, "slug"));
  const state = await readState(slug);
  const plan = buildPlan(state);
  const blocking = plan.questions.filter((q) => q.level === "block");
  if (blocking.length) {
    throw createError({ statusCode: 409, statusMessage: `Answer the open questions first: ${blocking[0]!.text}` });
  }
  if (jobs.get(slug)?.status === "running") {
    throw createError({ statusCode: 409, statusMessage: "This kit is already being generated." });
  }
  const job: Job = { status: "running", step: "Starting", error: null, startedAt: new Date().toISOString(), cancellable: true };
  const abort = new AbortController();
  jobs.set(slug, job);
  jobAborts.set(slug, abort);
  // Runs in the background; the page polls /api/kits/:slug/job.
  generate(slug, state, plan, job, abort.signal)
    .then(() => Object.assign(job, { status: "done", step: "Done", cancellable: false }))
    .catch((e: any) =>
      abort.signal.aborted
        ? Object.assign(job, { status: "cancelled", step: "Cancelled", cancellable: false })
        : Object.assign(job, { status: "failed", error: e?.statusMessage || e?.message || String(e), cancellable: false }),
    )
    .finally(() => jobAborts.delete(slug));
  return job;
});

async function generate(slug: string, state: KitState, plan: Plan, job: Job, signal: AbortSignal): Promise<void> {
  const dir = kitDir(slug);
  const filesDir = path.join(intakeDir(slug), "files");
  const guideline = state.files.find((f) => f.slot === "guideline")!;
  const pdf = await fs.readFile(path.join(filesDir, guideline.storedAs));
  if (pdf.length > MAX_PDF_BYTES) {
    throw createError({ statusCode: 413, statusMessage: "The guideline PDF is over 32 MB. Export a smaller version." });
  }

  // 1. Read the guideline: one Claude call for the visual system and the brand files.
  job.step = "Claude is reading the PDF and writing the brand files";
  const setup = await questionsForGenerate(slug, state);
  const instructions = [instructionsMd(state.name, state) || (setup.answers ? `# Instructions from the designer for ${state.name}\n` : ""), setup.answers].filter(Boolean).join("\n");
  const { visual, ...brand } = await extractKit(slug, pdf, signal, instructions);
  signal.throwIfAborted();
  // From here on the old output is replaced, so cancelling is no longer allowed.
  job.cancellable = false;
  job.step = "Writing the kit and building tokens";

  // 2. Keep the workshop's facts and copy rules: they come from the client, not the PDF.
  const workshop = await readWorkshop(slug);

  // Clear old output (keeps _intake and setup/usage.json), then copy files to their kit paths.
  for (const d of OUTPUT_DIRS) await fs.rm(path.join(dir, d), { recursive: true, force: true });
  for (const item of plan.items) {
    const file = state.files.find((f) => f.id === item.fileId)!;
    const target = safeJoin(dir, item.target);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(filesDir, file.storedAs), target);
  }

  // 3. Source files
  const now = new Date().toISOString();
  // The extract as read from the PDF; designer decisions are applied on top of it by resolveKit.
  await saveRawExtract(slug, { visual, visual_md: brand.visual_md });
  await writeFileSafe(path.join(dir, "brand/core.md"), brand.core_md);
  await writeFileSafe(path.join(dir, "brand/voice.md"), brand.voice_md ?? VOICE_PLACEHOLDER);
  await writeFileSafe(path.join(dir, "AGENTS.md"), agentsMd(state.name));
  await writeFileSafe(path.join(dir, "README.md"), readmeMd(state.name));
  // Visual system, visual.md, tokens and conflicts, with the designer's earlier decisions re-applied.
  await resolveKit(slug);
  // Last: the skills and rubric read the brand files written above.
  await writeWorkshop(slug, state.name, workshop.facts, workshop.copyRules);
  // A record of what the designer asked for, next to the conflicts it may have settled.
  if (instructions) await writeFileSafe(path.join(dir, "setup/instructions.md"), instructions);
  else await fs.rm(path.join(dir, "setup/instructions.md"), { force: true });
  await writeFileSafe(
    path.join(dir, "setup/sources.json"),
    JSON.stringify({ figmaUrl: state.figmaUrl || null, files: plan.items, generatedAt: now }, null, 2),
  );

  // 5. Changelog
  const changelogPath = path.join(dir, "CHANGELOG.md");
  const prev = (await readText(changelogPath)) ?? "# Changelog\n";
  const entry = `\n## ${now.slice(0, 10)}\n\n- ${state.generatedAt ? "Regenerated" : "Generated"} the kit from ${plan.items.length} approved files and the guideline PDF.\n`;
  await writeFileSafe(changelogPath, prev.replace(/^# Changelog\n/, `# Changelog\n${entry}`));

  // Re-read in case the intake changed while Claude was working.
  const latest = await readState(slug);
  latest.generatedAt = now;
  await writeState(latest);
}
