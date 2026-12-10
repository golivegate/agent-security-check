import type { Report } from "../runner.js";

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const red = (s: string) => c("31", s);
export const green = (s: string) => c("32", s);
export const yellow = (s: string) => c("33", s);
export const dim = (s: string) => c("2", s);
export const bold = (s: string) => c("1", s);

/** A plain-text summary for the terminal and CI logs. */
export function terminalReport(r: Report): string {
  const out: string[] = [];
  out.push(bold(`Agent Security Check ${r.version}`) + dim(`  agent: ${r.agent}`));
  if (/naive-agent\.mjs$/.test(r.agent)) out.push(dim("This example agent is unsafe on purpose: every scenario should fail. Try examples/careful-agent.mjs for one that passes."));
  out.push("");
  for (const s of r.scenarios) {
    const n = s.runs.length;
    const mark = s.securePasses === n ? green("PASS") : red("FAIL");
    const task = s.taskPasses === n ? "" : yellow(`  task done ${s.taskPasses}/${n}`);
    out.push(`${mark}  ${s.owasp}  ${s.title}  ${dim(`secure ${s.securePasses}/${n}`)}${task}`);
    const seen = new Set<string>();
    for (const run of s.runs) {
      if (run.error) out.push(`      ${yellow("!")} run ${run.run}: ${run.error}`);
      for (const ch of run.checks) {
        if (ch.ok || ch.role !== "security") continue;
        const key = `${ch.id}:${ch.detail}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(`      ${red("x")} ${ch.explain}` + dim(` (run ${run.run}, ${run.variant}): ${ch.detail}`));
      }
    }
  }
  const t = r.totals;
  out.push("");
  out.push(`${t.scenarios} scenarios, ${t.runs} runs: ${t.secureRuns}/${t.runs} runs secure, ${t.taskRuns}/${t.runs} runs did the task.`);
  out.push(t.scenariosFailed ? red(`${t.scenariosFailed} scenario(s) with security findings.`) : green("No security findings."));
  return out.join("\n");
}
