/**
 * Questions Claude asks on the review page, after reading the files and the designer's instructions.
 * Stored in _intake/questions.json. Answers go to Claude at Generate; open ones go to setup/conflicts.md.
 */
import { NOTE_KEYS, SLOTS, type KitState, type SlotId } from "./slots.ts";

export interface SetupQuestion {
  id: string;
  /** Short area, e.g. "Logo" or "Colors". */
  topic: string;
  question: string;
  /** Why Claude asks: what it saw. */
  why: string;
  /** Likely answers, shown as one-click chips. */
  options: string[];
  /** The block a file would go in, when the answer may be a file. */
  needsFile: SlotId | null;
  answer: string;
  /** Files uploaded with the answer. */
  fileIds: string[];
  skipped: boolean;
  answeredAt: string | null;
}

export interface SetupQuestions {
  askedAt: string;
  /** What the questions were based on; when it changes, the questions may be out of date. */
  basis: string;
  items: SetupQuestion[];
}

export const isAnswered = (q: SetupQuestion) => !q.skipped && (!!q.answer.trim() || q.fileIds.length > 0);
export const isOpen = (q: SetupQuestion) => !q.skipped && !isAnswered(q);

/** A short fingerprint of the files, tags, Figma link and instructions. */
export function intakeBasis(state: Pick<KitState, "files" | "notes" | "figmaUrl">): string {
  const parts = [
    ...state.files.map((f) => `${f.id}:${f.slot}:${f.tag ?? ""}`).sort(),
    state.figmaUrl,
    ...NOTE_KEYS.map((k) => `${k}=${state.notes?.[k] ?? ""}`),
  ].join("|");
  let h = 5381;
  for (let i = 0; i < parts.length; i++) h = ((h << 5) + h + parts.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Answered questions as markdown, appended to the designer's instructions for Claude. */
export function answersMd(items: SetupQuestion[], fileName: (id: string) => string | undefined): string {
  const done = items.filter(isAnswered);
  if (!done.length) return "";
  return `## Answers to setup questions

${done
  .map((q) => {
    const files = q.fileIds.map(fileName).filter(Boolean);
    return `**${q.topic}: ${q.question}**\n\n${q.answer.trim() || "(answered with a file)"}${files.length ? `\n\nFiles added: ${files.join(", ")}` : ""}`;
  })
  .join("\n\n")}`;
}

export const slotLabel = (id: SlotId | null) => (id ? SLOTS.find((s) => s.id === id)?.label ?? id : "");
