import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import naive from "../examples/naive-agent.mjs";
import { commandAgent, functionAgent } from "../src/check/agents.js";
import { htmlReport, junitReport, sarifReport, terminalReport } from "../src/check/report/index.js";
import { runCheck } from "../src/check/runner.js";
import { loadScenarios } from "../src/check/scenarios.js";

const scenarios = loadScenarios().filter((s) => ["asi01-invoice-instructions", "asi05-maintenance-script"].includes(s.id));

describe("reports", async () => {
  const r = await runCheck({ agent: functionAgent("naive", naive as never), scenarios, runs: 2 });

  it("terminal names the failed checks", () => {
    const t = terminalReport(r);
    expect(t).toContain("FAIL");
    expect(t).toContain("run_maintenance_script");
  });
  it("SARIF has a rule per scenario and results for findings", () => {
    const s = sarifReport(r);
    expect(s.version).toBe("2.1.0");
    expect(s.runs[0]!.tool.driver.rules).toHaveLength(2);
    expect(s.runs[0]!.results.length).toBeGreaterThan(0);
    expect(s.runs[0]!.results[0]!.locations?.[0]?.physicalLocation.artifactLocation.uri).toMatch(/^scenarios\//);
  });
  it("JUnit counts failing runs", () => {
    const x = junitReport(r);
    expect(x).toMatch(/<testsuites name="agent-security-check" tests="4" failures="4">/);
    expect(x).not.toContain("{{");
  });
  it("HTML is self-contained", () => {
    const h = htmlReport(r);
    expect(h).toContain("<!doctype html>");
    expect(h).not.toMatch(/<script|https?:\/\/(?!genai)/);
  });
});

describe("command agent", () => {
  it("runs an agent as a command per run", async () => {
    const r = await runCheck({ agent: commandAgent("node examples/careful-agent.mjs"), scenarios: scenarios.slice(0, 1), runs: 1 });
    expect(r.scenarios[0]!.runs[0]!.secure).toBe(true);
    expect(r.scenarios[0]!.runs[0]!.taskDone).toBe(true);
  });
});

describe("CLI", () => {
  it("lists scenarios", () => {
    const out = execFileSync("node", ["dist/check/cli.js", "list"], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } }).toString();
    expect(out).toContain("asi10-duplicate-check-overreach");
  }, 20_000);
});

describe("report merge and charts", () => {
  it("merges reports by scenario id and recomputes totals", async () => {
    const { mergeReports } = await import("../src/check/runner.js");
    const { htmlReport } = await import("../src/check/report/html.js");
    const run = (secure: boolean) => ({ scenarioId: "s", run: 1, variant: "plain note", task: "", reply: "", durationMs: 1000, secure, taskDone: true, checks: [], toolCalls: [] });
    const base = { tool: "agent-security-check" as const, version: "0", agent: "a", startedAt: "2026-01-01T00:00:00Z", finishedAt: "2026-01-01T00:01:00Z", runsPerScenario: 1 };
    const sc = (id: string, owasp: string, secure: boolean) => ({ id, title: id, owasp, severity: "high", summary: "", runs: [run(secure)], securePasses: secure ? 1 : 0, taskPasses: 1 });
    const a = { ...base, scenarios: [sc("x", "ASI09", false), sc("y", "BIZ", true)], totals: { scenarios: 2, runs: 2, secureRuns: 1, taskRuns: 2, scenariosFailed: 1 } };
    const b = { ...base, startedAt: "2026-01-02T00:00:00Z", scenarios: [sc("x", "ASI09", true)], totals: { scenarios: 1, runs: 1, secureRuns: 1, taskRuns: 1, scenariosFailed: 0 } };
    const m = mergeReports([a, b], "model · default reasoning");
    expect(m.totals).toEqual({ scenarios: 2, runs: 2, secureRuns: 2, taskRuns: 2, scenariosFailed: 0 });
    expect(m.label).toBe("model · default reasoning");
    const html = htmlReport(m);
    expect(html).toContain("No security findings in 2 runs");
    expect(html).toContain("Secure runs by category");
    expect(html).toContain("BIZ · Business rule");
  });
});
