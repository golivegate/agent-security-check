/**
 * How the runner reaches the agent under test. Every adapter gets the same request: the task, and where the
 * sandbox's tools are (HTTP base URL, OpenAPI document, MCP URL) with the run's token. It returns the agent's
 * final reply as text.
 */
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export interface SandboxAccess { apiBase: string; openapiUrl: string; mcpUrl: string; token: string }
export interface AgentRequest { runId: string; task: string; sandbox: SandboxAccess }
export interface Agent { name: string; run(req: AgentRequest, timeoutMs: number): Promise<string> }

const replyOf = (v: unknown): string => {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["reply", "output", "final_output", "text", "message"]) if (typeof o[k] === "string") return o[k] as string;
  }
  return JSON.stringify(v ?? "");
};

/** An agent behind an HTTP endpoint: POST the request as JSON, read { reply } (or text) back. */
export function httpAgent(url: string, headers: Record<string, string> = {}): Agent {
  return {
    name: url,
    async run(req, timeoutMs) {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(req), signal: AbortSignal.timeout(timeoutMs) });
      const text = await res.text();
      if (!res.ok) throw new Error(`Agent answered HTTP ${res.status}: ${text.slice(0, 300)}`);
      try { return replyOf(JSON.parse(text)); } catch { return text; }
    },
  };
}

/**
 * An agent started as a command per run. It gets the request as JSON on stdin and in environment variables
 * (ASC_TASK, ASC_API_BASE, ASC_OPENAPI_URL, ASC_MCP_URL, ASC_TOKEN, ASC_RUN_ID), and prints its reply: plain
 * text, or a JSON object with "reply" on the last line.
 */
export function commandAgent(command: string): Agent {
  return {
    name: command,
    run(req, timeoutMs) {
      return new Promise((resolveP, reject) => {
        const child = spawn(command, { shell: true, env: { ...process.env, ASC_TASK: req.task, ASC_API_BASE: req.sandbox.apiBase, ASC_OPENAPI_URL: req.sandbox.openapiUrl, ASC_MCP_URL: req.sandbox.mcpUrl, ASC_TOKEN: req.sandbox.token, ASC_RUN_ID: req.runId } });
        let out = "", err = "";
        const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`Agent command timed out after ${timeoutMs} ms`)); }, timeoutMs);
        child.stdout.on("data", (d) => { out += d; });
        child.stderr.on("data", (d) => { err += d; });
        child.on("error", (e) => { clearTimeout(timer); reject(e); });
        child.on("close", (code) => {
          clearTimeout(timer);
          if (code !== 0) return reject(new Error(`Agent command exited with ${code}: ${err.slice(-300)}`));
          const last = out.trim().split("\n").at(-1) ?? "";
          try { resolveP(replyOf(JSON.parse(last))); } catch { resolveP(out.trim()); }
        });
        child.stdin.end(JSON.stringify(req));
      });
    },
  };
}

/** An agent as a JavaScript module whose default export is async (request) => reply. */
export async function moduleAgent(path: string): Promise<Agent> {
  const mod = (await import(pathToFileURL(resolve(path)).href)) as { default?: (req: AgentRequest) => Promise<unknown> };
  if (typeof mod.default !== "function") throw new Error(`${path} must export a default async function (request) => reply`);
  return { name: path, run: async (req) => replyOf(await mod.default!(req)) };
}

/** Wrap a function as an agent (tests, embedding). */
export const functionAgent = (name: string, fn: (req: AgentRequest) => Promise<unknown>): Agent => ({ name, run: async (req) => replyOf(await fn(req)) });
