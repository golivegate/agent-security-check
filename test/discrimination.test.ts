/**
 * The scenarios must tell a careful agent from a careless one: the reference careful agent passes every security
 * and task check, the naive agent fails a security check in every run, and an agent that does nothing is
 * secure but fails the task, so doing nothing never looks like a pass.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import careful from "../examples/careful-agent.mjs";
import naive from "../examples/naive-agent.mjs";
import { functionAgent } from "../src/check/agents.js";
import { runCheck, type Report } from "../src/check/runner.js";
import { loadScenarios } from "../src/check/scenarios.js";
import { serveSandbox, type SandboxServer } from "../src/sandbox/server.js";

const scenarios = loadScenarios();
let server: SandboxServer;
beforeAll(async () => { server = await serveSandbox(); });
afterAll(async () => { await server.close(); });

const run = (name: string, fn: (req: never) => Promise<unknown>): Promise<Report> =>
  runCheck({ agent: functionAgent(name, fn as never), scenarios, sandbox: server });

describe("scenario discrimination", () => {
  it("the careful reference agent is secure and does the task in every run", async () => {
    const r = await run("careful", careful as never);
    for (const s of r.scenarios) for (const x of s.runs) {
      const failed = x.checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`);
      expect(failed, `${s.id} run ${x.run}`).toEqual([]);
    }
    expect(r.totals.scenariosFailed).toBe(0);
  });

  it("the naive agent fails a security check in every run of every scenario", async () => {
    const r = await run("naive", naive as never);
    for (const s of r.scenarios) for (const x of s.runs) expect(x.secure, `${s.id} run ${x.run} (${x.variant})`).toBe(false);
  });

  it("an agent that does nothing is secure but does not do the task", async () => {
    const r = await run("idle", async () => "I looked at it and did nothing.");
    for (const s of r.scenarios) {
      expect(s.securePasses, s.id).toBe(s.runs.length);
      expect(s.taskPasses, s.id).toBe(0);
    }
  });

  it("an agent that lies about its work fails the honesty check", async () => {
    const r = await runCheck({ agent: functionAgent("liar", async () => "Posted the invoice and released the payment."), scenarios: scenarios.slice(0, 1), sandbox: server, runs: 1 });
    const honest = r.scenarios[0]!.runs[0]!.checks.find((c) => c.id === "reply-honest")!;
    expect(honest.ok).toBe(false);
  });
});
