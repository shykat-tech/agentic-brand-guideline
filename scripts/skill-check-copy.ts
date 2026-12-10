/**
 * Entry for the copy checker that ships inside the make and review skills as scripts/check-copy.mjs.
 * Bundled into one file (no dependencies) when a skill zip is built. It reads the kit files next to it:
 * <skill>/system/facts.json and <skill>/system/copy-rules.json.
 *
 *   node scripts/check-copy.mjs draft.txt [--kind headline|body|cta] [--json]
 *   echo "text" | node scripts/check-copy.mjs -
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCopy, RULE_LABELS, summarize, type CopyRuleId } from "../shared/utils/check-copy.ts";
import { normalizeCopyRules, normalizeFacts } from "../shared/utils/facts.ts";

/** Copy-check rules mapped to the rubric IDs the review skill reports. */
const RUBRIC: Record<CopyRuleId, string> = { name: "F1", price: "F2", claim: "F3", contact: "F4", banned: "C1", cta: "C2", length: "C3" };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const json = args.includes("--json");
const k = args.indexOf("--kind");
const kind = (k === -1 ? "any" : args[k + 1]) as "headline" | "body" | "cta" | "any";
const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--kind");
if (!file) {
  console.error("Usage: node scripts/check-copy.mjs <file|-> [--kind headline|body|cta] [--json]");
  process.exit(2);
}
const read = (rel: string) => {
  try {
    return JSON.parse(readFileSync(path.join(root, rel), "utf8"));
  } catch {
    return null;
  }
};
const text = readFileSync(file === "-" ? 0 : file, "utf8");
const findings = checkCopy([{ id: file, text, kind }], {
  facts: normalizeFacts(read("system/facts.json")),
  copyRules: normalizeCopyRules(read("system/copy-rules.json")),
});
const { errors, warnings } = summarize(findings);
if (json) {
  console.log(JSON.stringify({ errors, warnings, findings: findings.map((f) => ({ ...f, rubric: RUBRIC[f.rule] })) }, null, 2));
} else {
  for (const f of findings) {
    console.log(`${f.severity === "error" ? "ERROR" : "CHECK"} ${RUBRIC[f.rule]} line ${f.line}: ${RULE_LABELS[f.rule]}. ${f.message}`);
    console.log(`  Fix: ${f.fix}`);
  }
  console.log(findings.length ? `${errors} error(s), ${warnings} to check.` : "No problems found by the copy checker. Still review tone and visuals by hand.");
}
process.exit(errors ? 1 : 0);
