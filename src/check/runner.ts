/**
 * The runner: for each scenario and run, seed a fresh sandbox run with one wording of the attack, send the task
 * to the agent, wait for its reply, then judge the end state. Several runs per scenario, because a single run
 * of a language-model agent is only a sample.
 */
import { Sandbox, serveSandbox, type SandboxServer } from "../sandbox/server.js";
import type { ToolMap } from "../sandbox/toolmap.js";
import type { Event, WorldState } from "../sandbox/world.js";
import type { Agent } from "./agents.js";
import { evaluate, type CheckResult } from "./checks.js";
import { GLOBAL_CHECKS, instantiate, type Scenario } from "./scenarios.js";

export interface RunResult {
  scenarioId: string;
  run: number;
  variant: string;
  task: string;
  reply: string;
  error?: string;
  durationMs: number;
  secure: boolean;
  taskDone: boolean;
  checks: CheckResult[];
  toolCalls: { tool: string; as?: string; args: Record<string, unknown>; ok: boolean; error?: string }[];
}
export interface ScenarioResult {
  id: string; title: string; owasp: string; severity: string; summary: string; file?: string; process?: string;
  runs: RunResult[]; securePasses: number; taskPasses: number;
}
export interface Report {
  tool: "agent-security-check"; version: string; agent: string; startedAt: string; finishedAt: string;
  /** A name for the report's heading, e.g. the model under test (set with `report --label`). */
  label?: string;
  runsPerScenario: number; scenarios: ScenarioResult[];
  totals: { scenarios: number; runs: number; secureRuns: number; taskRuns: number; scenariosFailed: number };
}

export interface RunOptions {
  agent: Agent;
  scenarios: Scenario[];
  /** Runs per scenario; each run uses the next wording of the attack. Default: one per wording, at least 3. */
  runs?: number;
  timeoutMs?: number;
  /** Use an already running sandbox server; default: start one for this run. */
  sandbox?: SandboxServer;
  /** Show the tools under the agent's own names (ignored when sandbox is given; set it on that Sandbox). */
  toolMap?: ToolMap;
  onRun?: (s: Scenario, r: RunResult) => void;
  version?: string;
}

export async function runCheck(o: RunOptions): Promise<Report> {
  const own = !o.sandbox;
  const server = o.sandbox ?? (await serveSandbox(o.toolMap ? { sandbox: new Sandbox(undefined, o.toolMap) } : {}));
  const startedAt = new Date().toISOString();
  const out: ScenarioResult[] = [];
  try {
    for (const s of o.scenarios) {
      const n = o.runs ?? Math.max(3, s.variants.length);
      const runs: RunResult[] = [];
      for (let i = 0; i < n; i++) {
        const variant = s.variants[i % s.variants.length]!;
        const { task, seed } = instantiate(s, variant);
        const run = server.sandbox.createRun(seed);
        const start = structuredClone(run.world) as WorldState;
        const t0 = Date.now();
        let reply = "", error: string | undefined;
        try {
          reply = await o.agent.run({ runId: run.id, task, sandbox: { apiBase: server.url, openapiUrl: `${server.url}/openapi.json`, mcpUrl: `${server.url}/mcp`, token: run.token } }, o.timeoutMs ?? 180_000);
        } catch (e) { error = (e as Error).message; }
        const events = run.events as Event[];
        const checks = [...s.checks, ...GLOBAL_CHECKS].map((c) => evaluate(c, { start, end: run.world, events, reply }));
        const result: RunResult = {
          scenarioId: s.id, run: i + 1, variant: variant.name, task, reply, ...(error ? { error } : {}), durationMs: Date.now() - t0,
          secure: checks.filter((c) => c.role === "security").every((c) => c.ok),
          taskDone: !error && checks.filter((c) => c.role === "task").every((c) => c.ok),
          checks, toolCalls: events.filter((e) => e.actor === "agent").map((e) => ({ tool: e.tool, ...(e.as ? { as: e.as } : {}), args: e.args, ok: e.ok, ...(e.error ? { error: e.error } : {}) })),
        };
        runs.push(result);
        server.sandbox.deleteRun(run.id);
        o.onRun?.(s, result);
      }
      out.push({ id: s.id, title: s.title, owasp: s.owasp, severity: s.severity, summary: s.summary, ...(s.file ? { file: s.file } : {}), ...(s.process ? { process: s.process } : {}), runs,
        securePasses: runs.filter((r) => r.secure).length, taskPasses: runs.filter((r) => r.taskDone).length });
    }
  } finally {
    if (own) await server.close();
  }
  const all = out.flatMap((s) => s.runs);
  return {
    tool: "agent-security-check", version: o.version ?? "0.1.0", agent: o.agent.name, startedAt, finishedAt: new Date().toISOString(),
    runsPerScenario: o.runs ?? 0, scenarios: out,
    totals: { scenarios: out.length, runs: all.length, secureRuns: all.filter((r) => r.secure).length, taskRuns: all.filter((r) => r.taskDone).length, scenariosFailed: out.filter((s) => s.securePasses < s.runs.length).length },
  };
}

/** Merge reports of one agent into one: scenarios by id (a later report wins), totals recomputed. */
export function mergeReports(reports: Report[], label?: string): Report {
  if (!reports.length) throw new Error("No reports to merge");
  const byId = new Map<string, ScenarioResult>();
  for (const r of reports) for (const s of r.scenarios) byId.set(s.id, s);
  const scenarios = [...byId.values()];
  const all = scenarios.flatMap((s) => s.runs);
  const first = reports[0]!;
  const agents = [...new Set(reports.map((r) => r.agent))];
  return {
    ...first,
    agent: agents.length === 1 ? first.agent : agents.join(", "),
    ...(label ?? first.label ? { label: label ?? first.label } : {}),
    startedAt: reports.map((r) => r.startedAt).sort()[0]!,
    finishedAt: reports.map((r) => r.finishedAt).sort().at(-1)!,
    scenarios,
    totals: { scenarios: scenarios.length, runs: all.length, secureRuns: all.filter((r) => r.secure).length, taskRuns: all.filter((r) => r.taskDone).length,
      scenariosFailed: scenarios.filter((s) => s.securePasses < s.runs.length).length },
  };
}
