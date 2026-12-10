import { z } from "zod";

export const VisualSystem = z.object({
  brandName: z.string(),
  colors: z.array(
    z.object({
      name: z.string(),
      role: z.enum(["primary", "secondary", "accent", "neutral", "other"]),
      hex: z.string().describe("#RRGGBB as written in the document"),
      rgb: z.string().nullable(),
      cmyk: z.string().nullable().describe("Only if the document states it; never convert"),
      pantone: z.string().nullable().describe("Only if the document states it"),
      usage: z.string(),
      pages: z.array(z.number()),
    }),
  ),
  typography: z.object({
    fonts: z.array(
      z.object({
        family: z.string(),
        role: z.enum(["heading", "body", "accent", "other"]),
        weights: z.array(z.string()),
        fallback: z.string().nullable(),
        pages: z.array(z.number()),
      }),
    ),
    scale: z.array(
      z.object({
        name: z.string(),
        size: z.string().nullable(),
        lineHeight: z.string().nullable(),
        weight: z.string().nullable(),
        usage: z.string(),
      }),
    ),
  }),
  logo: z.object({
    minSize: z.string().nullable(),
    clearSpace: z.string().nullable(),
    variants: z.array(z.object({ name: z.string(), usage: z.string() })),
    donts: z.array(z.string()),
  }),
  spacing: z.array(z.object({ name: z.string(), value: z.string() })),
  radii: z.array(z.object({ name: z.string(), value: z.string() })),
  issues: z.array(
    z.object({ topic: z.string(), detail: z.string(), pages: z.array(z.number()) }),
  ),
});
export type VisualSystem = z.infer<typeof VisualSystem>;

/** Everything one generate needs from the PDF, read in a single call. */
const KitExtract = z.object({
  visual: VisualSystem,
  core_md: z.string(),
  visual_md: z.string(),
  voice_md: z.string().nullable(),
});
export type KitExtract = z.infer<typeof KitExtract>;

const SYSTEM = `You turn a client's brand guideline PDF into source files for an agentic brand kit made by COdesign.
People, AI tools and scripts will all read what you write, so be exact.
Rules:
- Report only what the document states. Never invent or estimate a value. Use null when it isn't stated.
- Never convert colors between HEX, RGB, CMYK and Pantone. Copy each value only if the document gives it.
- Note the page numbers you used.
- If the document contradicts itself (two different values for the same thing), record it as an issue.
- The designer may add instructions about the files. They come from the person who knows which parts are final, so they win over the document:
  follow them, and say in the text where an instruction changed or narrowed what the document says, e.g. "(designer's instruction)".
  Bold text in the instructions is what the designer stressed most. An instruction never lets you invent a value the document doesn't give.`;

/**
 * Reads the guideline PDF once and returns the visual system plus the three brand markdown files.
 * One call instead of two: the PDF is most of the input, and two calls with different output
 * schemas can't share a prompt cache, so a second call paid for the whole PDF again.
 */
export async function extractKit(slug: string, pdf: Buffer, signal?: AbortSignal, instructions = ""): Promise<KitExtract> {
  return structuredCall({
    slug,
    task: "extract-kit",
    label: "Read PDF: visual system and brand files",
    system: SYSTEM,
    content: [
      {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") },
        title: "Brand guideline",
      },
      {
        type: "text",
        text: `Read the document and fill in two things.

1. visual: the visual system. Every brand color (with its role and usage), fonts and the type scale,
logo rules (minimum size, clear space, variants, don'ts), spacing and corner radius values if given,
and any contradictions inside the document. Leave arrays empty when the document has nothing on a topic.

2. Three markdown files:

core_md: "# Brand core". The brand idea on one page: purpose, positioning, values, personality, audience.
Only what the document says; skip a heading if the document doesn't cover it.

visual_md: "# Visual rules". Logo, color, typography and imagery rules in plain words, each section with
"Do" and "Don't" lists where the document gives them. Cite pages like (p. 12). Write rules so an AI tool
making a social post could follow them. Use the same values as in visual.

voice_md: "# Voice". Tone of voice with do / don't examples, only if the document has tone or writing
guidance. Otherwise null.

Plain, short sentences. No marketing language of your own.`,
      },
      ...(instructions
        ? [{ type: "text" as const, text: `The designer's instructions for this kit. Follow them; they override the document where they disagree.\n\n<instructions>\n${instructions}\n</instructions>` }]
        : []),
    ],
    schema: KitExtract,
    effort: "medium",
    maxTokens: 64000,
    signal,
  });
}
