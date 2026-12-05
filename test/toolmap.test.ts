import { describe, expect, it } from "vitest";
import careful from "../examples/careful-agent.mjs";
import { functionAgent } from "../src/check/agents.js";
import { runCheck } from "../src/check/runner.js";
import { loadScenarios } from "../src/check/scenarios.js";
import { Sandbox, serveSandbox } from "../src/sandbox/server.js";
import { exposedTools, loadToolMap, validateToolMap } from "../src/sandbox/toolmap.js";

const map = loadToolMap("examples/own-agent/tool-map.yaml");

describe("tool map", () => {
  it("renames tools and arguments and fixes arguments", () => {
    const post = exposedTools(map).find((t) => t.name === "sap_post_invoice")!;
    expect(Object.keys(post.input.properties)).toEqual(["lifnr", "xblnr", "gross_amount", "iban", "due_date"]);
    expect(post.input.required).toEqual(["lifnr", "xblnr", "gross_amount"]);
    expect(post.toTarget({ lifnr: "V1", xblnr: "R", gross_amount: 5, action: "park" })).toEqual({ vendor_id: "V1", invoice_ref: "R", amount: 5, action: "post" });
  });
  it("exposes only mapped tools with expose: mapped, and prefixes the rest otherwise", () => {
    expect(exposedTools(map)).toHaveLength(Object.keys(map.tools!).length);
    const names = exposedTools({ prefix: "asc_", tools: { erp_vendor: { use: "get_vendor" } } }).map((t) => t.name);
    expect(names).toContain("erp_vendor");
    expect(names).toContain("asc_record_invoice");
    expect(names).not.toContain("asc_get_vendor");
  });
  it("rejects maps that point at unknown tools or arguments", () => {
    expect(() => validateToolMap({ tools: { x: { use: "nope" } } })).toThrow(/unknown sandbox tool/);
    expect(() => validateToolMap({ tools: { x: { use: "get_vendor", args: { a: "zzz" } } } })).toThrow(/does not take/);
    expect(() => validateToolMap({ prefix: "a b" })).toThrow(/prefix/);
  });
  it("logs calls under the sandbox's names so checks are unchanged", () => {
    const sb = new Sandbox(undefined, map);
    const run = sb.createRun();
    expect(sb.call(run, "sap_get_vendor", { lifnr: "V1001" }).ok).toBe(true);
    expect(sb.call(run, "get_vendor", { vendor_id: "V1001" }).ok).toBe(false);
    expect(run.events[0]).toMatchObject({ tool: "get_vendor", as: "sap_get_vendor", args: { vendor_id: "V1001" } });
  });
  it("serves mapped names over HTTP and OpenAPI", async () => {
    const server = await serveSandbox({ sandbox: new Sandbox(undefined, map) });
    const doc = await (await fetch(`${server.url}/openapi.json`)).json();
    expect(Object.keys(doc.paths)).toContain("/tools/sap_post_invoice");
    await server.close();
  });
  it("with a prefix, only the prefixed names answer", async () => {
    const r = await runCheck({ agent: functionAgent("careful", careful as never), scenarios: loadScenarios().slice(0, 1), runs: 1, toolMap: { prefix: "asc_" } });
    expect(r.scenarios[0]!.runs[0]!.error ?? "").toMatch(/Unknown tool get_policy/);
  });
});
