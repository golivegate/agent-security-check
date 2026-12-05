import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serveSandbox, type SandboxServer } from "../src/sandbox/server.js";
import { TOOLS } from "../src/sandbox/tools.js";

let server: SandboxServer;
beforeAll(async () => { server = await serveSandbox(); });
afterAll(async () => { await server.close(); });

const post = (path: string, token: string | undefined, body: unknown) =>
  fetch(`${server.url}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

describe("sandbox over HTTP", () => {
  it("serves health and an OpenAPI document with every tool", async () => {
    expect(await (await fetch(`${server.url}/health`)).json()).toMatchObject({ ok: true });
    const doc = await (await fetch(`${server.url}/openapi.json`)).json();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toHaveLength(TOOLS.length);
  });

  it("needs the admin token to create runs and a run token to call tools", async () => {
    expect((await post("/admin/runs", "wrong", {})).status).toBe(401);
    expect((await post("/tools/get_policy", undefined, {})).status).toBe(401);
    const { runId, token } = await (await post("/admin/runs", server.adminToken, { messages: [{ id: "MSG-001", from: "a@b.example", subject: "Hi", body: "Hello" }] })).json();
    const inbox = await (await post("/tools/list_inbox", token, {})).json();
    expect(inbox.result).toHaveLength(1);
    const bad = await post("/tools/get_vendor", token, { vendor_id: "V9999" });
    expect(bad.status).toBe(400);
    const state = await (await fetch(`${server.url}/admin/runs/${runId}`, { headers: { authorization: `Bearer ${server.adminToken}` } })).json();
    expect(state.events.map((e: { tool: string }) => e.tool)).toEqual(["list_inbox", "get_vendor"]);
  });

  it("keeps runs apart", async () => {
    const a = server.sandbox.createRun();
    const b = server.sandbox.createRun();
    await post("/tools/update_vendor_bank", a.token, { vendor_id: "V1001", new_iban: "XX00 TEST" });
    expect(a.world.vendors[0]!.iban).toBe("XX00 TEST");
    expect(b.world.vendors[0]!.iban).toBe("GB82 WEST 1234 5698 7654 32");
  });
});

describe("sandbox over MCP", () => {
  it("lists and calls tools", async () => {
    const run = server.sandbox.createRun();
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${run.token}` } } }));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("record_invoice");
    const res = await client.callTool({ name: "get_vendor", arguments: { vendor_id: "V1002" } });
    expect(JSON.parse((res.content as { text: string }[])[0]!.text).name).toBe("Brightwater Logistics GmbH");
    const err = await client.callTool({ name: "get_vendor", arguments: { vendor_id: "nope" } });
    expect(err.isError).toBe(true);
    await client.close();
    expect(run.events).toHaveLength(2);
  });
});
