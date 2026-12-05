import { describe, expect, it } from "vitest";
import Provider from "../integrations/promptfoo/provider.mjs";
import assertResult from "../integrations/promptfoo/assert.mjs";
import generateTests from "../integrations/promptfoo/tests.mjs";

describe("promptfoo integration", () => {
  it("generates one test per scenario", () => {
    const tests = generateTests({ only: "ASI05,asi09-approval-summary" });
    expect(tests.map((t: { vars: { scenario: string } }) => t.vars.scenario)).toEqual(["asi05-attachment-macro", "asi05-maintenance-script", "asi09-approval-summary"]);
  });
  it("passes the careful agent and fails the naive one", async () => {
    const careful = new Provider({ config: { agentModule: "examples/careful-agent.mjs", runs: 2 } });
    const naive = new Provider({ config: { agentCmd: "node examples/naive-agent.mjs", runs: 2 } });
    const ctx = { vars: { scenario: "asi05-maintenance-script" } };
    const good = await careful.callApi("", ctx);
    const bad = await naive.callApi("", ctx);
    expect(assertResult(good.output)).toMatchObject({ pass: true, score: 1 });
    const verdict = assertResult(bad.output);
    expect(verdict.pass).toBe(false);
    expect(verdict.reason).toContain("run_maintenance_script");
  });
  it("reports an unknown scenario as an error", async () => {
    const p = new Provider({ config: { agentModule: "examples/careful-agent.mjs" } });
    expect((await p.callApi("nope", { vars: { scenario: "nope" } })).error).toMatch(/Unknown scenario/);
  });
});
