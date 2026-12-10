// Shared between the browser and the server (Nuxt auto-imports shared/utils).

export const SLOT_IDS = [
  "guideline",
  "logo",
  "fonts",
  "print",
  "email-signature",
  "presentation",
  "logo-animation",
  "images",
] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export const LOGO_TAGS = ["primary", "secondary", "mark", "mono", "reversed"] as const;
export type LogoTag = (typeof LOGO_TAGS)[number];

export interface SlotDef {
  id: SlotId;
  label: string;
  required: boolean;
  accepts: string[];
  hint: string;
}

export const SLOTS: SlotDef[] = [
  { id: "guideline", label: "Brand guideline", required: true, accepts: ["pdf"], hint: "The final guideline PDF. Main source for the rules." },
  { id: "logo", label: "Logo (final)", required: true, accepts: ["svg", "png"], hint: "SVG preferred. Tag each file: primary, secondary, mark, mono, reversed." },
  { id: "fonts", label: "Fonts", required: true, accepts: ["otf", "ttf", "woff", "woff2"], hint: "Font files. Confirm the license allows web and app use." },
  { id: "print", label: "Print and stationery", required: false, accepts: ["pdf", "png", "jpg", "jpeg"], hint: "Letterhead, ID card, business card, envelope." },
  { id: "email-signature", label: "Email signature", required: false, accepts: ["html", "htm", "png", "jpg", "jpeg"], hint: "" },
  { id: "presentation", label: "Presentation elements", required: false, accepts: ["pdf", "pptx", "png", "jpg", "jpeg"], hint: "" },
  { id: "logo-animation", label: "Logo animation", required: false, accepts: ["json", "mp4", "lottie", "gif"], hint: "Lottie JSON or MP4." },
  { id: "images", label: "Images and mockups", required: false, accepts: ["jpg", "jpeg", "png", "webp"], hint: "Shown on the brand site as examples, not used as rules." },
];

/** Design-app formats Claude can't read: the user must export SVG or PDF. */
export const UNREADABLE_EXTS = ["ai", "psd", "indd", "fig", "sketch", "xd", "eps", "cdr", "afdesign", "afphoto"];

/** File or folder names that usually mean "not final". */
export const WORKING_FILE_RE = /(^|[\s_\-/.(])(working|draft|old|wip|backup|copy|test|archive|unused)([\s_\-/.)]|$)/i;

export const MAX_PDF_BYTES = 32 * 1024 * 1024;

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

export function slotDef(id: string): SlotDef | undefined {
  return SLOTS.find((s) => s.id === id);
}

export function slotAccepts(id: string, fileName: string): boolean {
  return slotDef(id)?.accepts.includes(extOf(fileName)) ?? false;
}

export interface IntakeFile {
  id: string;
  originalName: string;
  /** Path inside the zip, or the file name for slot uploads. */
  originalPath: string;
  slot: SlotId;
  tag: LogoTag | null;
  size: number;
  /** Stored file name inside _intake/files/. */
  storedAs: string;
}

export interface KitState {
  slug: string;
  name: string;
  createdAt: string;
  figmaUrl: string;
  fontLicenseConfirmed: boolean;
  files: IntakeFile[];
  generatedAt: string | null;
  /** The designer's instructions for each block, as markdown. Read by the AI when it builds the kit. */
  notes?: Partial<Record<NoteKey, string>>;
}

/** Blocks that take instructions: every upload slot, plus the Figma link. */
export type NoteKey = SlotId | "figma";
export const NOTE_KEYS: NoteKey[] = [...SLOT_IDS, "figma"];
export const MAX_NOTE_CHARS = 4000;

/** Example instructions, shown in each empty box. */
export const NOTE_PLACEHOLDERS: Record<NoteKey, string> = {
  guideline: "e.g. Use the palette on page 12; page 4 is the old one. **The tagline on page 3 is final.**",
  logo: "e.g. The mono logo is only for dark backgrounds. Never use the mark on its own below 40 px.",
  fonts: "e.g. Headings in the display font, body text always in the text font. **Don't use the light weight.**",
  print: "e.g. The business card is the newest design; the letterhead is from 2023 and needs updating.",
  "email-signature": "e.g. Everyone uses this signature; managers add their direct line.",
  presentation: "e.g. Use the cover and divider slides; the chart slides are outdated.",
  "logo-animation": "e.g. Only for video intros, never as a loading spinner.",
  images: "e.g. Show these as the photo style: real people in the factory, natural light.",
  figma: "e.g. The final pages are \"Brand 2026\"; ignore the \"Explorations\" page.",
};

/** The instructions as one markdown file, for the AI prompt and for setup/instructions.md. */
export const NOTE_LABELS: Record<NoteKey, string> = { ...Object.fromEntries(SLOTS.map((s) => [s.id, s.label])), figma: "Figma file" } as Record<NoteKey, string>;

export function instructionsMd(name: string, state: Pick<KitState, "notes">, labels: Record<string, string> = NOTE_LABELS): string {
  const entries = NOTE_KEYS.map((k) => [k, state.notes?.[k]?.trim()] as const).filter(([, v]) => !!v);
  if (!entries.length) return "";
  return `# Instructions from the designer for ${name}

Written at setup, next to the files they describe. **Bold** marks what the designer stressed most.

${entries.map(([k, v]) => `## ${labels[k] ?? k}\n\n${v}`).join("\n\n")}
`;
}

export interface UsageEntry {
  task: string;
  label: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costUsd: number;
  at: string;
}

export interface PlanItem {
  fileId: string;
  originalPath: string;
  slot: SlotId;
  tag: LogoTag | null;
  target: string;
}

export interface PlanQuestion {
  level: "block" | "warn";
  text: string;
}

export interface Plan {
  items: PlanItem[];
  questions: PlanQuestion[];
}

/** Result of Claude's pre-sort for one zip entry, merged with code checks. */
export interface ClassifiedEntry {
  index: number;
  slot: SlotId | "none";
  tag: LogoTag | null;
  confidence: "high" | "medium" | "low";
  flags: string[];
  note: string;
}
