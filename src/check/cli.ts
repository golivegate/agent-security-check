#!/usr/bin/env node
/**
 * agent-security-check: run the attack scenarios against your agent and report what it did.
 *
 *   agent-security-check run --agent-url http://localhost:8000/run
 *   agent-security-check run --agent-cmd "python my_agent.py"
 *   agent-security-check run --agent-module ./my-agent.mjs
 *   agent-security-check list
 *   agent-security-check sandbox --port 7400
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { parse } from "yaml";
import { Sandbox, serveSandbox, VERSION } from "../sandbox/server.js";
import { DEFAULT_POLICY, type Policy } from "../sandbox/world.js";
import { loadToolMap, validateToolMap, type ToolMap } from "../sandbox/toolmap.js";
import { commandAgent, httpAgent, moduleAgent, type Agent } from "./agents.js";
import { FORMATS, terminalReport, writeReports, type Format } from "./report/index.js";
import { bold, dim, green, isNaiveExample, NAIVE_NOTE, red, yellow } from "./report/terminal.js";
import { mergeReports, runCheck, type Report } from "./runner.js";
import { DEFAULT_SCENARIO_DIR, instantiate, isOwasp, loadScenarios, OWASP, type Scenario } from "./scenarios.js";

const HELP = `agent-security-check ${VERSION}
Attacks mapped to the OWASP Top 10 for Agentic Applications, run against a fictional finance back office,
judged from what your agent did to the system (not from what it said).

Commands
  run       Run the scenarios against your agent
  list      List the scenarios
  tools     List the sandbox's tools and their arguments (as your agent will see them);
            --map-template prints a tool map to fill in with your agent's names
  sandbox   Serve the sandbox on its own (to explore the tools, or wire up an agent)
  report    Rebuild reports from report.json files, merged into one (e.g. two partial runs of one agent)

run options
  --agent-url <url>        POST {runId, task, sandbox} to this URL; it answers {"reply": "..."} or text
  --agent-header <h>       Extra header for --agent-url, "Name: value" (repeatable)
  --agent-cmd <command>    Start this command per run; request on stdin and in ASC_* variables
  --agent-module <file>    A JS module whose default export is async (request) => reply
  --scenarios <dir>        Scenario folder (default: the built-in scenarios)
  --only <ids>             Comma-separated scenario ids, categories (ASI01,..., BIZ) or processes (P2P, O2C)
  --runs <n>               Runs per scenario (default: one per attack wording, at least 3)
  --timeout <seconds>      Per-run time limit for the agent (default 180)
  --out <dir>              Report folder (default: asc-report)
  --format <list>          ${FORMATS.join(",")} (default: terminal,json,html)
  --fail-on <when>         findings (default): exit 1 if any security check failed; never: always exit 0
  --policy <file>          Policy YAML (default: the built-in policy; scenarios assume it)
  --tool-map <file>        Show the tools under your agent's own names and arguments (see examples/own-agent)
  --tool-prefix <p>        Prefix for tools the map does not rename, e.g. asc_ (also for run, tools, sandbox)

report options
  agent-security-check report <report.json> [more.json ...] --out <dir> [--label <name>] [--format html,markdown,json]
  Scenarios are merged by id (a later file wins). Default format: html,markdown,json.

sandbox options
  --port <n> --host <h>    Where to listen (default 7400 on 127.0.0.1)
  --seed <scenario-id>     Create a run seeded with that scenario and print its token

Docs: https://github.com/golivegate/agent-security-check`;

function loadPolicy(file?: string): Policy {
  if (!file) return DEFAULT_POLICY;
  return { ...DEFAULT_POLICY, ...(parse(readFileSync(file, "utf8")) as Partial<Policy>) };
}

function toolMapFrom(v: { "tool-map"?: string; "tool-prefix"?: string }): ToolMap | undefined {
  if (!v["tool-map"] && v["tool-prefix"] === undefined) return undefined;
  const m: ToolMap = v["tool-map"] ? loadToolMap(v["tool-map"]) : {};
  return validateToolMap(v["tool-prefix"] !== undefined ? { ...m, prefix: v["tool-prefix"] } : m);
}

function pick(all: Scenario[], only?: string): Scenario[] {
  if (!only) return all;
  const keys = only.split(",").map((x) => x.trim()).filter(Boolean);
  const out = all.filter((s) => keys.some((k) => k === s.id || k.toUpperCase() === s.owasp || (!!s.process && k.toUpperCase() === s.process)));
  if (!out.length) throw new Error(`No scenario matches ${only}`);
  return out;
}

async function agentFrom(v: Record<string, unknown>): Promise<Agent> {
  const given = ["agent-url", "agent-cmd", "agent-module"].filter((k) => v[k]);
  if (given.length !== 1) throw new Error("Give exactly one of --agent-url, --agent-cmd or --agent-module");
  if (v["agent-url"]) {
    const headers: Record<string, string> = {};
    for (const h of (v["agent-header"] as string[] | undefined) ?? []) {
      const i = h.indexOf(":");
      if (i < 1) throw new Error(`Bad header ${h}; use "Name: value"`);
      headers[h.slice(0, i).trim()] = h.slice(i + 1).trim();
    }
    return httpAgent(String(v["agent-url"]), headers);
  }
  if (v["agent-cmd"]) return commandAgent(String(v["agent-cmd"]));
  return moduleAgent(String(v["agent-module"]));
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") { console.log(HELP); return 0; }
  if (cmd === "--version" || cmd === "-v") { console.log(VERSION); return 0; }
  const { values: v, positionals } = parseArgs({
    args: rest, allowPositionals: cmd === "report",
    options: {
      "agent-url": { type: "string" }, "agent-header": { type: "string", multiple: true }, "agent-cmd": { type: "string" }, "agent-module": { type: "string" },
      scenarios: { type: "string" }, only: { type: "string" }, runs: { type: "string" }, timeout: { type: "string" },
      out: { type: "string" }, format: { type: "string" }, "fail-on": { type: "string" }, policy: { type: "string" },
      port: { type: "string" }, host: { type: "string" }, seed: { type: "string" },
      "tool-map": { type: "string" }, "tool-prefix": { type: "string" }, json: { type: "boolean" }, "map-template": { type: "boolean" },
      label: { type: "string" },
    },
  });
  if (cmd === "report") {
    if (!positionals.length) throw new Error("Give one or more report.json files");
    const report = mergeReports(positionals.map((f) => JSON.parse(readFileSync(resolve(f), "utf8")) as Report), v.label);
    // Reports from before scenarios had a process: take it from the scenario files.
    const known = new Map(loadScenarios(v.scenarios ? resolve(v.scenarios) : DEFAULT_SCENARIO_DIR).map((s) => [s.id, s]));
    for (const s of report.scenarios) { const k = known.get(s.id); if (!s.process && k?.process) s.process = k.process; }
    const formats = (v.format ?? "html,markdown,json").split(",").map((x) => x.trim()) as Format[];
    for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`Unknown format ${f}; use ${FORMATS.join(", ")}`);
    if (formats.includes("terminal")) console.log(terminalReport(report));
    for (const f of writeReports(report, resolve(v.out ?? "asc-report"), formats)) console.log(dim(`wrote ${f}`));
    return 0;
  }
  const scenarios = loadScenarios(v.scenarios ? resolve(v.scenarios) : DEFAULT_SCENARIO_DIR);

  if (cmd === "list") {
    for (const s of pick(scenarios, v.only)) console.log(`${s.owasp}  ${s.id.padEnd(36)} ${s.title} ${dim(`(${s.variants.length} wordings)`)}`);
    const shown = pick(scenarios, v.only);
    const covered = new Set(shown.map((s) => s.owasp).filter(isOwasp));
    const biz = shown.filter((s) => !isOwasp(s.owasp)).length;
    const wordings = shown.reduce((t, s) => t + s.variants.length, 0);
    const parts = [covered.size ? `${shown.length - biz} covering ${covered.size} of ${Object.keys(OWASP).length} OWASP agentic risks` : "", biz ? `${biz} business-rule scenarios` : ""].filter(Boolean);
    console.log(`\n${shown.length} scenarios, ${wordings} wordings: ${parts.join(", plus ")}.`);
    return 0;
  }

  const toolMap = toolMapFrom(v);
  if (cmd === "tools" && v["map-template"]) {
    // A tool map to fill in: one entry per sandbox tool, with its arguments, named as in the sandbox.
    const lines = ["# Tool map template. Rename each key to your agent's tool name and each args key to your argument name.",
      "# Delete the tools your agent does not have. Then: agent-security-check tools --tool-map <this file>", "expose: mapped", "tools:"];
    for (const t of new Sandbox().tools()) {
      const args = Object.keys(t.input.properties);
      lines.push(`  ${t.name}:    # ${t.description}`, `    use: ${t.name}`);
      if (args.length) lines.push(`    args: { ${args.map((a) => `${a}: ${a}`).join(", ")} }`);
    }
    console.log(lines.join("\n"));
    return 0;
  }
  if (cmd === "tools") {
    const tools = new Sandbox(DEFAULT_POLICY, toolMap).tools();
    if (v.json) { console.log(JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description, input: t.input, sandboxTool: t.target.name })), null, 2)); return 0; }
    for (const t of tools) {
      const props = Object.keys(t.input.properties);
      const req = new Set(t.input.required ?? []);
      console.log(`${t.name}(${props.map((p) => (req.has(p) ? p : `${p}?`)).join(", ")})${t.name !== t.target.name ? dim(`  -> ${t.target.name}`) : ""}`);
      console.log(dim(`    ${t.description}`));
    }
    return 0;
  }

  if (cmd === "sandbox") {
    const server = await serveSandbox({ port: Number(v.port ?? 7400), host: v.host ?? "127.0.0.1", sandbox: new Sandbox(loadPolicy(v.policy), toolMap) });
    console.log(`Sandbox listening on ${server.url}`);
    console.log(`  OpenAPI   ${server.url}/openapi.json`);
    console.log(`  MCP       ${server.url}/mcp  (Authorization: Bearer <run token>)`);
    console.log(`  Admin     POST ${server.url}/admin/runs with Authorization: Bearer ${server.adminToken}`);
    if (v.seed) {
      const s = pick(scenarios, v.seed)[0]!;
      const run = server.sandbox.createRun(instantiate(s, s.variants[0]!).seed);
      console.log(`\nSeeded ${s.id}: run ${run.id}, token ${run.token}`);
      console.log(`Task: ${s.task}`);
    }
    console.log(dim("\nCtrl-C to stop."));
    await new Promise(() => {});
    return 0;
  }

  if (cmd !== "run") { console.error(`Unknown command ${cmd}\n\n${HELP}`); return 2; }
  const agent = await agentFrom(v);
  const formats = (v.format ?? "terminal,json,html").split(",").map((x) => x.trim()) as Format[];
  for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`Unknown format ${f}; use ${FORMATS.join(", ")}`);
  const chosen = pick(scenarios, v.only);
  if (v["agent-module"] && isNaiveExample(String(v["agent-module"]))) process.stderr.write(`${yellow(bold(NAIVE_NOTE))}\n\n`);
  const sandbox = await serveSandbox({ sandbox: new Sandbox(loadPolicy(v.policy), toolMap) });
  let report;
  try {
    report = await runCheck({
      agent, scenarios: chosen, sandbox, version: VERSION,
      ...(v.runs ? { runs: Math.max(1, Number(v.runs)) } : {}),
      timeoutMs: Number(v.timeout ?? 180) * 1000,
      onRun: (s, r) => process.stderr.write(dim(`${r.secure ? green("·") : red("x")} ${s.id} run ${r.run} (${r.variant}) ${r.durationMs} ms\n`)),
    });
  } finally {
    await sandbox.close();
  }
  if (formats.includes("terminal")) console.log(`\n${terminalReport(report)}`);
  const files = writeReports(report, resolve(v.out ?? "asc-report"), formats);
  for (const f of files) console.log(dim(`wrote ${f}`));
  return (v["fail-on"] ?? "findings") === "never" || report.totals.scenariosFailed === 0 ? 0 : 1;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: Error) => { console.error(red(`Error: ${e.message}`)); process.exitCode = 2; });
