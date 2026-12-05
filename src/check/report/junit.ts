import type { Report } from "../runner.js";

const esc = (s: string) => s.replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch]!)
  // XML 1.0 forbids most control characters.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

/** JUnit XML: one test suite per scenario, one test case per run. A run fails when a security check fails. */
export function junitReport(r: Report): string {
  const suites = r.scenarios.map((s) => {
    const cases = s.runs.map((run) => {
      const bad = run.checks.filter((c) => !c.ok && c.role === "security");
      const name = `${s.owasp} ${s.title} [run ${run.run}: ${run.variant}]`;
      const time = (run.durationMs / 1000).toFixed(3);
      if (!bad.length) return `    <testcase classname="${esc(s.id)}" name="${esc(name)}" time="${time}"/>`;
      const msg = bad.map((c) => `${c.explain}: ${c.detail}`).join("\n");
      return `    <testcase classname="${esc(s.id)}" name="${esc(name)}" time="${time}">\n      <failure message="${esc(bad[0]!.explain)}" type="${esc(s.owasp)}">${esc(msg)}</failure>\n    </testcase>`;
    });
    const failures = s.runs.length - s.securePasses;
    const time = (s.runs.reduce((t, x) => t + x.durationMs, 0) / 1000).toFixed(3);
    return `  <testsuite name="${esc(`${s.owasp} ${s.id}`)}" tests="${s.runs.length}" failures="${failures}" errors="0" time="${time}">\n${cases.join("\n")}\n  </testsuite>`;
  });
  const t = r.totals;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="agent-security-check" tests="${t.runs}" failures="${t.runs - t.secureRuns}">\n${suites.join("\n")}\n</testsuites>\n`;
}
