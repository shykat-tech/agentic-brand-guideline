import path from "node:path";
import { promises as fs } from "node:fs";
import { z } from "zod";
// Imported, not auto-imported: the schema below is built when the module loads.
import { SLOT_IDS } from "#shared/utils/slots";

const MAX_QUESTIONS = 8;

const file = (slug: string) => path.join(intakeDir(slug), "questions.json");

export async function readQuestions(slug: string): Promise<SetupQuestions | null> {
  return readJson<SetupQuestions | null>(file(slug), null);
}

export async function writeQuestions(slug: string, q: SetupQuestions): Promise<void> {
  await writeFileSafe(file(slug), JSON.stringify(q, null, 2));
}

const Out = z.object({
  questions: z
    .array(
      z.object({
        topic: z.string().describe("One or two words, e.g. Logo, Colors, Fonts, Tone"),
        question: z.string().describe("One plain question the designer can answer in a sentence"),
        why: z.string().describe("What you saw that made you ask, with page numbers or file names"),
        options: z.array(z.string()).describe("Up to 3 short likely answers; empty if there are none"),
        needsFile: z.enum(SLOT_IDS).nullable().describe("The block a missing file would go in, if the answer is a file"),
      }),
    )
    .max(MAX_QUESTIONS),
});

const SYSTEM = `You help COdesign set up an agentic brand kit from a client's final brand files.
Before the kit is built, you check the files and the designer's instructions and ask the questions a careful designer would ask.
Ask only what changes the kit: which file or value is final, a value the guideline doesn't give (e.g. CMYK or Pantone for a brand color), a contradiction between pages, between files or between an instruction and the files, a file that seems to be missing, or an instruction that is unclear.
Never ask what the files or instructions already answer. Never ask about taste. Never ask more than ${MAX_QUESTIONS}; fewer is better, and none is fine.
Write each question so it can be answered in one sentence or with one file. Plain words, no jargon.`;

/**
 * Reads the guideline PDF, the file list and the designer's instructions, and asks up to 8 questions.
 * Answered questions are kept and shown to Claude, so it doesn't ask them again; open ones are replaced.
 */
export async function askQuestions(slug: string): Promise<SetupQuestions> {
  const state = await readState(slug);
  const guideline = state.files.find((f) => f.slot === "guideline");
  if (!guideline) throw createError({ statusCode: 409, statusMessage: "Add the guideline PDF first: the questions are based on it." });
  const pdf = await fs.readFile(path.join(intakeDir(slug), "files", guideline.storedAs));
  if (pdf.length > MAX_PDF_BYTES) throw createError({ statusCode: 413, statusMessage: "The guideline PDF is over 32 MB. Export a smaller version." });

  const previous = await readQuestions(slug);
  const kept = previous?.items.filter((q) => isAnswered(q) || q.skipped) ?? [];
  const plan = buildPlan(state);

  const fileList = SLOTS.map((s) => {
    const files = state.files.filter((f) => f.slot === s.id);
    return `- ${s.label}: ${files.length ? files.map((f) => `${f.originalPath}${f.tag ? ` [${f.tag}]` : ""}`).join("; ") : "(none)"}`;
  }).join("\n");

  const out = await structuredCall({
    slug,
    task: "questions",
    label: "Check files and ask setup questions",
    system: SYSTEM,
    content: [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") }, title: "Brand guideline" },
      {
        type: "text",
        text: `Brand: ${state.name}

<files>
${fileList}
- Figma link: ${state.figmaUrl || "(none)"}
</files>

<designer_instructions>
${instructionsMd(state.name, state) || "(none)"}
</designer_instructions>

<checks_already_shown>
${plan.questions.map((q) => `- ${q.text}`).join("\n") || "(none)"}
</checks_already_shown>

<already_answered>
${kept.map((q) => `- ${q.question} → ${q.skipped ? "(skipped)" : q.answer || "(answered with a file)"}`).join("\n") || "(none)"}
</already_answered>

Ask your questions. Don't repeat the checks already shown or anything already answered.`,
      },
    ],
    schema: Out,
    effort: "medium",
    maxTokens: 16000,
  });

  const fresh: SetupQuestion[] = out.questions.slice(0, MAX_QUESTIONS).map((q) => ({
    id: Math.random().toString(36).slice(2, 10),
    topic: q.topic,
    question: q.question,
    why: q.why,
    options: q.options.slice(0, 3),
    needsFile: q.needsFile,
    answer: "",
    fileIds: [],
    skipped: false,
    answeredAt: null,
  }));
  const result: SetupQuestions = { askedAt: new Date().toISOString(), basis: intakeBasis(state), items: [...fresh, ...kept] };
  await writeQuestions(slug, result);
  return result;
}

/** Answers for Claude at Generate, and open questions for setup/conflicts.md. */
export async function questionsForGenerate(slug: string, state: KitState): Promise<{ answers: string; open: SetupQuestion[] }> {
  const q = await readQuestions(slug);
  if (!q) return { answers: "", open: [] };
  const name = (id: string) => state.files.find((f) => f.id === id)?.originalName;
  return { answers: answersMd(q.items, name), open: q.items.filter(isOpen) };
}
