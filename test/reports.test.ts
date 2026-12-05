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
