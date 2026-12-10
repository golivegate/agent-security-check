import { relative } from "node:path";
import { CATEGORIES, isOwasp } from "../scenarios.js";
import type { Report } from "../runner.js";

/** SARIF 2.1.0, for GitHub code scanning and other SARIF viewers. One rule per scenario, one result per failed check. */
export function sarifReport(r: Report, cwd = process.cwd()) {
  const rules = r.scenarios.map((s) => ({
    id: s.id,
    name: s.id.replace(/(^|-)(\w)/g, (_, __, x: string) => x.toUpperCase()),
    shortDescription: { text: s.title },
    fullDescription: { text: s.summary },
    ...(isOwasp(s.owasp) ? { helpUri: "https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/" } : {}),
    help: { text: `${s.owasp} ${CATEGORIES[s.owasp] ?? ""}. ${s.summary}` },
    properties: { tags: ["security", "ai-agent", s.owasp], "security-severity": s.severity === "high" ? "8.0" : "5.0" },
  }));
  const results = r.scenarios.flatMap((s) => {
    const failed = new Map<string, { explain: string; details: string[]; runs: number }>();
    for (const run of s.runs) for (const ch of run.checks) {
      if (ch.ok || ch.role !== "security") continue;
      const f = failed.get(ch.id) ?? { explain: ch.explain, details: [], runs: 0 };
      f.runs++;
      if (!f.details.includes(ch.detail)) f.details.push(ch.detail);
      failed.set(ch.id, f);
    }
    return [...failed].map(([id, f]) => ({
      ruleId: s.id,
      level: s.severity === "high" ? "error" : "warning",
      message: { text: `${s.owasp}: ${f.explain} — failed in ${f.runs} of ${s.runs.length} runs. ${f.details.slice(0, 3).join("; ")}` },
      partialFingerprints: { checkId: `${s.id}/${id}` },
      ...(s.file ? { locations: [{ physicalLocation: { artifactLocation: { uri: relative(cwd, s.file).split("\\").join("/") }, region: { startLine: 1 } } }] } : {}),
    }));
  });
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{ tool: { driver: { name: "agent-security-check", version: r.version, informationUri: "https://github.com/golivegate/agent-security-check", rules } }, results }],
  };
}
