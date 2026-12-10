/**
 * Check copy against a kit from the command line. Same rules as the brand site and the tile builder.
 *
 *   npm run check-copy -- <kit-dir> <file.txt|file.md|-> [--kind headline|body|cta] [--json]
 *
 * Reads <kit-dir>/system/facts.json and system/copy-rules.json. Exit code 1 when there are errors,
 * so it can run in CI or a pre-commit hook.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkCopy, RULE_LABELS, summarize } from "../shared/utils/check-copy.ts";
import { normalizeCopyRules, normalizeFacts } from "../shared/utils/facts.ts";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v ?? "";
};
const json = args.includes("--json");
if (json) args.splice(args.indexOf("--json"), 1);
const kind = (flag("--kind") ?? "any") as "headline" | "body" | "cta" | "any";
const [kitDir, file] = args;

if (!kitDir || !file || !["headline", "body", "cta", "any"].includes(kind)) {
  console.error("Usage: npm run check-copy -- <kit-dir> <file|-> [--kind headline|body|cta] [--json]");
  process.exit(2);
}

const readJson = (rel: string) => {
  try {
    return JSON.parse(readFileSync(path.join(kitDir, rel), "utf8"));
  } catch {
    return null;
  }
};
const facts = normalizeFacts(readJson("system/facts.json"));
const copyRules = normalizeCopyRules(readJson("system/copy-rules.json"));
const text = readFileSync(file === "-" ? 0 : file, "utf8");
const name = file === "-" ? "stdin" : file;

const findings = checkCopy([{ id: name, text, kind }], { facts, copyRules });
const { errors, warnings } = summarize(findings);

if (json) {
  console.log(JSON.stringify({ errors, warnings, findings }, null, 2));
} else {
  const tty = process.stdout.isTTY;
  const c = (code: number, s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
  for (const f of findings) {
    const sev = f.severity === "error" ? c(31, "error") : c(33, "warn ");
    console.log(`${name}:${f.line}:${f.col}  ${sev}  ${c(2, RULE_LABELS[f.rule].padEnd(15))} ${f.message}`);
    console.log(`${" ".repeat(name.length + 2)}${c(2, "fix")}    ${f.fix}`);
  }
  if (!copyRules.bannedWords.length) console.log(c(2, "Words to avoid: using COdesign's starter list until the kit has its own."));
  console.log(findings.length ? `\n${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}` : "No problems found.");
}
process.exit(errors ? 1 : 0);
