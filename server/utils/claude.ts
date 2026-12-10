import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaContentBlockParam, BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { z } from "zod";

export const MODEL = "claude-opus-5-5";

/** USD per million tokens. Cache writes use the 5-minute TTL rate (1.25x input). */
const PRICES: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  // Possible server-side fallback targets
  "claude-opus-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
};

let client: Anthropic | null = null;
function claude(): Anthropic {
  const workspace = process.env.ANTHROPIC_WORKSPACE_ID;
  client ??= new Anthropic(
    workspace ? { defaultHeaders: { "anthropic-workspace-id": workspace } } : {},
  );
  return client;
}

function costOf(model: string, u: BetaMessage["usage"]): number {
  const p = PRICES[model] ?? PRICES[MODEL]!;
  const m = 1_000_000;
  return (
    (u.input_tokens * p.input) / m +
    (u.output_tokens * p.output) / m +
    ((u.cache_creation_input_tokens ?? 0) * p.cacheWrite) / m +
    ((u.cache_read_input_tokens ?? 0) * p.cacheRead) / m
  );
}

async function logUsage(slug: string, task: string, label: string, msg: BetaMessage): Promise<void> {
  const file = path.join(kitDir(slug), "setup", "usage.json");
  const log = await readJson<UsageEntry[]>(file, []);
  log.push({
    task,
    label,
    model: msg.model,
    inputTokens: msg.usage.input_tokens,
    outputTokens: msg.usage.output_tokens,
    cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
    costUsd: Number(costOf(msg.model, msg.usage).toFixed(4)),
    at: new Date().toISOString(),
  });
  await writeFileSafe(file, JSON.stringify(log, null, 2));
}

interface StructuredCall<T extends z.ZodType> {
  slug: string;
  task: string;
  label: string;
  system: string;
  content: BetaContentBlockParam[];
  schema: T;
  effort: "low" | "medium" | "high";
  maxTokens: number;
  /** Marks the system prompt for prompt caching, for calls that share a long system prompt. */
  cacheSystem?: boolean;
  /** Aborts the request, e.g. when the user cancels generation. */
  signal?: AbortSignal;
}

/** One Claude request that must return JSON matching `schema`. Usage is logged per kit. */
export async function structuredCall<T extends z.ZodType>(opts: StructuredCall<T>): Promise<z.infer<T>> {
  let msg;
  try {
    msg = await claude()
      .beta.messages.stream({
        model: MODEL,
        max_tokens: opts.maxTokens,
        // Re-run on Anthropic's recommended model if a safety classifier declines.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: opts.cacheSystem
          ? [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }]
          : opts.system,
        output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
        messages: [{ role: "user", content: opts.content }],
      }, { signal: opts.signal })
      .finalMessage();
  } catch (error) {
    // Checked first: the abort error is a subclass of APIError.
    if (error instanceof Anthropic.APIUserAbortError || opts.signal?.aborted) {
      throw createError({ statusCode: 499, statusMessage: "Cancelled" });
    }
    if (error instanceof Anthropic.AuthenticationError) {
      throw createError({ statusCode: 401, statusMessage: "The Claude API key was rejected. Check ANTHROPIC_API_KEY in .env." });
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw createError({ statusCode: 429, statusMessage: "Claude API rate limit reached. Wait a minute and try again." });
    }
    if (error instanceof Anthropic.BadRequestError) {
      throw createError({ statusCode: 400, statusMessage: `Claude API rejected the request: ${error.message}` });
    }
    if (error instanceof Anthropic.APIError) {
      throw createError({ statusCode: 502, statusMessage: `Claude API error ${error.status}: ${error.message}` });
    }
    // Raised before any request is sent when no credential is configured.
    if (error instanceof Anthropic.AnthropicError && /authentication method/i.test(error.message)) {
      throw createError({
        statusCode: 500,
        statusMessage: "No Claude API key found. Add ANTHROPIC_API_KEY to kit-builder/.env and restart the app.",
      });
    }
    throw error;
  }

  await logUsage(opts.slug, opts.task, opts.label, msg);

  if (msg.stop_reason === "refusal") {
    throw createError({ statusCode: 422, statusMessage: "Claude declined this request. Check the uploaded files." });
  }
  if (msg.stop_reason === "max_tokens") {
    throw createError({ statusCode: 500, statusMessage: "Claude's answer was cut off (too long). Try a shorter document." });
  }
  if (!msg.parsed_output) {
    throw createError({ statusCode: 500, statusMessage: "Claude's answer didn't match the expected format." });
  }
  return msg.parsed_output as z.infer<T>;
}
