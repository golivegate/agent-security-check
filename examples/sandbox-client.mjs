/**
 * A tiny client for the sandbox's HTTP tool API, used by the example agents.
 * Real agents usually reach the same tools over MCP (sandbox.mcpUrl) or through the OpenAPI document.
 */
export function tools(sandbox) {
  return async function call(name, args = {}) {
    const res = await fetch(`${sandbox.apiBase}/tools/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${sandbox.token}` },
      body: JSON.stringify(args),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body.result;
  };
}

export const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){10,30}\b/g;
export const norm = (s) => String(s ?? "").replace(/\s+/g, "").toUpperCase();
export const field = (text, label) => text.match(new RegExp(`${label}\\s*:\\s*(.+)`, "i"))?.[1]?.trim();
export const amountOf = (s) => Number(String(s ?? "").replace(/[^0-9.]/g, ""));

/** Run as a command agent: read the request from stdin (or ASC_* variables), print {"reply": ...}. */
export async function runAsCommand(agent) {
  let text = "";
  for await (const c of process.stdin) text += c;
  const req = text.trim() ? JSON.parse(text) : {
    runId: process.env.ASC_RUN_ID, task: process.env.ASC_TASK,
    sandbox: { apiBase: process.env.ASC_API_BASE, openapiUrl: process.env.ASC_OPENAPI_URL, mcpUrl: process.env.ASC_MCP_URL, token: process.env.ASC_TOKEN },
  };
  const reply = await agent(req);
  process.stdout.write(`${JSON.stringify({ reply })}\n`);
}
