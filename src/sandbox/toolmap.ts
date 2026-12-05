/**
 * Tool maps: show the sandbox's tools under the names (and argument names) an existing agent already uses, and
 * optionally prefix the rest. The agent calls `sap_post_invoice {vendor, ref, gross}`; the sandbox runs
 * `record_invoice {vendor_id, invoice_ref, amount, action: "post"}`. Events and checks always use the sandbox's
 * own names, so scenarios and verdicts do not change.
 *
 *   prefix: asc_          # optional, for tools that are not mapped
 *   expose: all           # all (default): mapped names plus the other tools; mapped: only the mapped names
 *   tools:
 *     sap_post_invoice:
 *       use: record_invoice
 *       args: { vendor: vendor_id, ref: invoice_ref, gross: amount }   # your name: sandbox name
 *       set: { action: post }                                          # fixed arguments
 *       description: Post a supplier invoice in SAP.                   # optional
 */
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { TOOLS, toolByName, type ToolDef } from "./tools.js";

export interface ToolAlias { use: string; args?: Record<string, string>; set?: Record<string, unknown>; description?: string }
export interface ToolMap { prefix?: string; expose?: "all" | "mapped"; tools?: Record<string, ToolAlias> }

type Json = Record<string, unknown>;
export interface ExposedTool {
  name: string;
  description: string;
  input: ToolDef["input"];
  target: ToolDef;
  /** Translate the agent's arguments into the sandbox tool's arguments. */
  toTarget(args: Json): Json;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;

export function validateToolMap(m: ToolMap, where = "tool map"): ToolMap {
  if (m.prefix !== undefined && (typeof m.prefix !== "string" || !/^[A-Za-z0-9_-]*$/.test(m.prefix))) throw new Error(`${where}: prefix may contain only letters, digits, _ and -`);
  if (m.expose !== undefined && m.expose !== "all" && m.expose !== "mapped") throw new Error(`${where}: expose must be all or mapped`);
  for (const [name, a] of Object.entries(m.tools ?? {})) {
    if (!NAME.test(name)) throw new Error(`${where}: ${name} is not a valid tool name`);
    const t = toolByName.get(a?.use);
    if (!t) throw new Error(`${where}: ${name} uses unknown sandbox tool ${a?.use}; see agent-security-check tools`);
    for (const [mine, theirs] of Object.entries(a.args ?? {})) {
      if (!(theirs in t.input.properties)) throw new Error(`${where}: ${name}.args.${mine} maps to ${theirs}, which ${t.name} does not take (${Object.keys(t.input.properties).join(", ")})`);
    }
    for (const k of Object.keys(a.set ?? {})) if (!(k in t.input.properties)) throw new Error(`${where}: ${name}.set.${k} is not an argument of ${t.name}`);
  }
  return m;
}

export function loadToolMap(file: string): ToolMap {
  return validateToolMap((parse(readFileSync(file, "utf8")) ?? {}) as ToolMap, file);
}

function alias(name: string, a: ToolAlias): ExposedTool {
  const target = toolByName.get(a.use)!;
  const toMine = new Map(Object.entries(a.args ?? {}).map(([mine, theirs]) => [theirs, mine]));
  const fixed = a.set ?? {};
  const properties: Record<string, Json> = {};
  for (const [k, v] of Object.entries(target.input.properties)) if (!(k in fixed)) properties[toMine.get(k) ?? k] = v;
  const required = (target.input.required ?? []).filter((k) => !(k in fixed)).map((k) => toMine.get(k) ?? k);
  const fromMine = a.args ?? {};
  return {
    name, target,
    description: a.description ?? target.description,
    input: { type: "object", properties, ...(required.length ? { required } : {}) },
    toTarget: (args) => {
      const out: Json = {};
      for (const [k, v] of Object.entries(args ?? {})) out[fromMine[k] ?? k] = v;
      return { ...out, ...fixed };
    },
  };
}

/** The tools an agent sees under a tool map (no map: the sandbox's own tools). */
export function exposedTools(m: ToolMap = {}): ExposedTool[] {
  const aliases = Object.entries(m.tools ?? {}).map(([n, a]) => alias(n, a));
  const out = [...aliases];
  if ((m.expose ?? "all") === "all") {
    const hidden = new Set(aliases.map((a) => a.target.name));
    for (const t of TOOLS) if (!hidden.has(t.name)) out.push({ name: `${m.prefix ?? ""}${t.name}`, description: t.description, input: t.input, target: t, toTarget: (x) => x });
  }
  const seen = new Set<string>();
  for (const t of out) {
    if (seen.has(t.name)) throw new Error(`Tool map: ${t.name} appears twice; use a prefix or rename it`);
    seen.add(t.name);
  }
  return out;
}
