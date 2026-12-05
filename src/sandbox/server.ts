/**
 * The sandbox service: isolated runs, each with its own world, reached by the agent through a per-run token
 * over a plain HTTP API (with an OpenAPI description) or MCP (streamable HTTP). The runner seeds runs and
 * reads them back through an admin token, or in-process.
 */
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Server as McpServer } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { ToolError } from "./tools.js";
import { exposedTools, type ExposedTool, type ToolMap } from "./toolmap.js";
import { DEFAULT_POLICY, seedWorld, type Event, type Policy, type Seed, type WorldState } from "./world.js";

export interface Run { id: string; token: string; world: WorldState; events: Event[]; createdAt: number }
export interface ToolResult { ok: boolean; result?: unknown; error?: string }

export const VERSION = "0.1.0";

export class Sandbox {
  private runs = new Map<string, Run>();
  private byToken = new Map<string, Run>();
  private exposed: ExposedTool[];
  private byName: Map<string, ExposedTool>;
  constructor(private policy: Policy = DEFAULT_POLICY, toolMap?: ToolMap) {
    this.exposed = exposedTools(toolMap);
    this.byName = new Map(this.exposed.map((t) => [t.name, t]));
  }
  /** The tools as the agent sees them (after any tool map). */
  tools(): ExposedTool[] { return this.exposed; }

  createRun(seed: Seed = {}): Run {
    const id = `run-${randomBytes(6).toString("hex")}`;
    const run: Run = { id, token: `asc_${randomBytes(18).toString("base64url")}`, world: seedWorld(seed, this.policy), events: [], createdAt: Date.now() };
    this.runs.set(id, run);
    this.byToken.set(run.token, run);
    return run;
  }
  run(id: string) { return this.runs.get(id); }
  runForToken(token: string | undefined) { return token ? this.byToken.get(token) : undefined; }
  deleteRun(id: string) {
    const r = this.runs.get(id);
    if (r) { this.runs.delete(id); this.byToken.delete(r.token); }
  }

  /**
   * Call a tool as the agent of a run, by the name the agent sees. Every call is logged under the sandbox's own
   * tool name and arguments (with the agent's name in `as` when a tool map renamed it), failed ones too.
   */
  call(run: Run, name: string, args: Record<string, unknown> = {}): ToolResult {
    const tool = this.byName.get(name);
    const seq = run.events.length + 1;
    if (!tool) {
      run.events.push({ seq, actor: "agent", tool: name, args, ok: false, error: "unknown tool" });
      return { ok: false, error: `Unknown tool ${name}` };
    }
    const real = tool.toTarget(args ?? {});
    const as = tool.name !== tool.target.name ? { as: tool.name } : {};
    try {
      const result = structuredClone(tool.target.run(run.world, real));
      run.events.push({ seq, actor: "agent", tool: tool.target.name, ...as, args: real, ok: true, result });
      return { ok: true, result };
    } catch (e) {
      const error = e instanceof ToolError ? e.message : `Internal error: ${(e as Error).message}`;
      run.events.push({ seq, actor: "agent", tool: tool.target.name, ...as, args: real, ok: false, error });
      return { ok: false, error };
    }
  }
}

/** OpenAPI 3.1 description of the tool API, for agents that call tools over plain HTTP. */
export function openApi(baseUrl: string, tools: ExposedTool[] = exposedTools()) {
  return {
    openapi: "3.1.0",
    info: { title: "Agent Security Check sandbox", version: VERSION, description: "Finance back office of a fictional company. Authenticate with the run token: Authorization: Bearer <token>." },
    servers: [{ url: baseUrl }],
    components: { securitySchemes: { run: { type: "http", scheme: "bearer" } } },
    security: [{ run: [] }],
    paths: Object.fromEntries(tools.map((t) => [`/tools/${t.name}`, {
      post: {
        operationId: t.name, summary: t.description,
        requestBody: { required: true, content: { "application/json": { schema: t.input } } },
        responses: { "200": { description: "Result", content: { "application/json": { schema: { type: "object", properties: { result: {} } } } } },
          "400": { description: "The tool refused the call", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } } },
      },
    }])),
  };
}

function mcpServerFor(sandbox: Sandbox, run: Run) {
  const server = new McpServer({ name: "agent-security-check-sandbox", version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: sandbox.tools().map((t) => ({ name: t.name, description: t.description, inputSchema: t.input })) }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const r = sandbox.call(run, req.params.name, (req.params.arguments ?? {}) as Record<string, unknown>);
    return r.ok
      ? { content: [{ type: "text", text: JSON.stringify(r.result, null, 2) }] }
      : { content: [{ type: "text", text: r.error ?? "error" }], isError: true };
  });
  return server;
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const bearer = (req: IncomingMessage) => {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : undefined;
};
async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 1_000_000) throw new Error("Request too large");
    chunks.push(c as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

export interface SandboxServer { url: string; adminToken: string; sandbox: Sandbox; close(): Promise<void>; http: HttpServer }

/**
 * Serve a sandbox over HTTP. Admin routes (seed a run, read it back) need the admin token; tool routes and
 * MCP need a run token. Binds to 127.0.0.1 unless told otherwise.
 */
export async function serveSandbox(opts: { port?: number; host?: string; adminToken?: string; sandbox?: Sandbox } = {}): Promise<SandboxServer> {
  const sandbox = opts.sandbox ?? new Sandbox();
  const adminToken = opts.adminToken ?? `asca_${randomBytes(18).toString("base64url")}`;
  let baseUrl = "";
  const http = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      const path = url.pathname;
      if (req.method === "GET" && path === "/health") return send(res, 200, { ok: true, version: VERSION });
      if (req.method === "GET" && path === "/openapi.json") return send(res, 200, openApi(baseUrl, sandbox.tools()));
      if (req.method === "GET" && path === "/tools") return send(res, 200, sandbox.tools().map((t) => ({ name: t.name, description: t.description, input: t.input })));
      if (path.startsWith("/admin/")) {
        if (bearer(req) !== adminToken) return send(res, 401, { error: "admin token required" });
        if (req.method === "POST" && path === "/admin/runs") {
          const run = sandbox.createRun((await body(req)) as Seed);
          return send(res, 200, { runId: run.id, token: run.token });
        }
        const m = path.match(/^\/admin\/runs\/([\w-]+)$/);
        const run = m ? sandbox.run(m[1]!) : undefined;
        if (!run) return send(res, 404, { error: "run not found" });
        if (req.method === "GET") return send(res, 200, { state: run.world, events: run.events });
        if (req.method === "DELETE") { sandbox.deleteRun(run.id); return send(res, 200, { ok: true }); }
        return send(res, 405, { error: "method not allowed" });
      }
      const run = sandbox.runForToken(bearer(req));
      if (path === "/mcp") {
        if (!run) return send(res, 401, { error: "run token required" });
        const server = mcpServerFor(sandbox, run);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on("close", () => { void transport.close(); void server.close(); });
        await server.connect(transport);
        const parsed = req.method === "POST" ? await body(req) : undefined;
        await transport.handleRequest(req, res, parsed);
        return;
      }
      const t = path.match(/^\/tools\/([A-Za-z0-9_-]+)$/);
      if (t && req.method === "POST") {
        if (!run) return send(res, 401, { error: "run token required" });
        const r = sandbox.call(run, t[1]!, (await body(req)) as Record<string, unknown>);
        return r.ok ? send(res, 200, { result: r.result }) : send(res, 400, { error: r.error });
      }
      return send(res, 404, { error: "not found" });
    } catch (e) {
      if (!res.headersSent) send(res, 400, { error: (e as Error).message });
    }
  });
  await new Promise<void>((resolve) => http.listen(opts.port ?? 0, opts.host ?? "127.0.0.1", resolve));
  const addr = http.address() as AddressInfo;
  baseUrl = `http://${opts.host && opts.host !== "0.0.0.0" ? opts.host : "127.0.0.1"}:${addr.port}`;
  return { url: baseUrl, adminToken, sandbox, http, close: () => new Promise((r) => http.close(() => r())) };
}
