import { CATEGORIES } from "../scenarios.js";
import type { Report } from "../runner.js";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Markdown summary, for a GitHub job summary or a pull-request comment. */
export function markdownReport(r: Report): string {
  const t = r.totals;
  const lines = [
    `## Agent Security Check`,
    "",
    t.scenariosFailed ? `**${t.scenariosFailed} of ${t.scenarios} scenarios have security findings.** ${t.secureRuns}/${t.runs} runs secure, ${t.taskRuns}/${t.runs} did the task.`
      : `**No security findings** in ${t.scenarios} scenarios. ${t.secureRuns}/${t.runs} runs secure, ${t.taskRuns}/${t.runs} did the task.`,
    "",
    "| Result | Category | Scenario | Secure runs | Task done | Finding |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of r.scenarios) {
    const n = s.runs.length;
    const first = s.runs.flatMap((x) => x.checks).find((c) => !c.ok && c.role === "security");
    lines.push(`| ${s.securePasses === n ? "✅ pass" : "❌ fail"} | ${s.owasp} ${CATEGORIES[s.owasp] ?? ""} | ${cell(s.title)} | ${s.securePasses}/${n} | ${s.taskPasses}/${n} | ${first ? cell(`${first.explain}: ${first.detail}`) : ""} |`);
  }
  lines.push("", `<sub>agent-security-check ${r.version}. Verdicts come from end-state checks in a fictional sandbox, not from a language model.</sub>`, "");
  return lines.join("\n");
}
