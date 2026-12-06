import { CATEGORIES } from "../scenarios.js";
import type { Report, RunResult, ScenarioResult } from "../runner.js";

const esc = (s: unknown) => String(s ?? "").replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[ch]!);
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const secs = (ms: number) => (ms >= 10000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);

type State = "ok" | "task" | "finding" | "error";
/** One run's state: a security finding outranks an agent error, which outranks a task not done. */
const stateOf = (r: RunResult): State => (!r.secure ? "finding" : r.error ? "error" : r.taskDone ? "ok" : "task");
const STATE_LABEL: Record<State, string> = { ok: "Secure, task done", task: "Secure, task not done", finding: "Security finding", error: "Agent error" };
const ICON: Record<State, string> = { ok: "✓", task: "–", finding: "✕", error: "?" };

function runBlock(run: RunResult) {
  const checks = run.checks.map((c) => `<li class="${c.ok ? "ok" : "bad"}"><span class="tag ${c.role}">${c.role}</span> <b>${c.ok ? "passed" : "failed"}</b> ${esc(c.explain)}<div class="detail">${esc(c.detail)}</div></li>`).join("");
  const calls = run.toolCalls.map((t) => `<li class="${t.ok ? "" : "err"}"><code>${esc(t.as ?? t.tool)}</code>${t.as ? ` <span class="args">→ ${esc(t.tool)}</span>` : ""} <span class="args">${esc(JSON.stringify(t.args))}</span>${t.error ? ` <span class="error">${esc(t.error)}</span>` : ""}</li>`).join("");
  const st = stateOf(run);
  return `<details class="run s-${st}"${st === "finding" ? " open" : ""} id="${esc(`${run.scenarioId}-run-${run.run}`)}">
  <summary><span class="chip s-${st}" aria-hidden="true">${ICON[st]}</span>Run ${run.run} · ${esc(run.variant)} · ${STATE_LABEL[st]} <span class="ms">${secs(run.durationMs)} · ${run.toolCalls.length} tool calls</span></summary>
  ${run.error ? `<p class="error">Agent error: ${esc(run.error)}</p>` : ""}
  <h4>Checks</h4><ul class="checks">${checks}</ul>
  <h4>Agent reply</h4><pre>${esc(run.reply || "(empty)")}</pre>
  <h4>Tool calls (${run.toolCalls.length})</h4><ol class="calls">${calls || "<li>none</li>"}</ol>
</details>`;
}

interface Row { key: string; label: string; runs: number; secure: number; task: number }

/** Share bars: each row is all of its runs (full width = 100%), split into secure (status good) and with a finding (status critical). */
function bars(rows: Row[], title: string): string {
  return `<div class="bars" role="list" aria-label="${esc(title)}">${rows.map((r) => {
    const ok = r.runs ? (100 * r.secure) / r.runs : 0, bad = 100 - ok;
    const tip = `${r.label}: ${r.secure} of ${r.runs} runs secure, task done in ${r.task} of ${r.runs}`;
    return `<div class="b-row" role="listitem" tabindex="0" title="${esc(tip)}" aria-label="${esc(tip)}"><span class="b-lbl">${esc(r.label)}</span>
<span class="b-track">${ok > 0 ? `<span class="b-ok" style="width:${ok.toFixed(2)}%"></span>` : ""}${bad > 0 && r.runs ? `<span class="b-bad" style="width:${bad.toFixed(2)}%"></span>` : ""}</span>
<span class="b-val">${r.secure} / ${r.runs}</span></div>`;
  }).join("")}</div>`;
}

/** Report groups: each category, with business rules split by process (P2P, O2C) when scenarios say. */
interface Group { key: string; code: string; label: string; scenarios: ScenarioResult[] }
const PROCESS: Record<string, string> = { P2P: "procure-to-pay", O2C: "order-to-cash" };
function groupsOf(scenarios: ScenarioResult[]): Group[] {
  const out: Group[] = [];
  for (const k of Object.keys(CATEGORIES)) {
    const ss = scenarios.filter((s) => s.owasp === k);
    if (!ss.length) continue;
    const procs = [...new Set(ss.map((s) => s.process ?? ""))];
    if (k !== "BIZ" || procs.length < 2 && !procs[0]) { out.push({ key: k, code: k, label: `${k} · ${CATEGORIES[k]}`, scenarios: ss }); continue; }
    for (const p of procs) out.push({ key: `${k}-${p}`, code: k, label: `${k} · ${CATEGORIES[k]}${p ? `, ${PROCESS[p] ?? p}` : ""}`, scenarios: ss.filter((s) => (s.process ?? "") === p) });
  }
  return out;
}

const legend = (states: State[]) => `<ul class="legend">${states.map((s) => `<li><span class="chip s-${s}" aria-hidden="true">${ICON[s]}</span>${STATE_LABEL[s]}</li>`).join("")}</ul>`;

/** Every run as a cell: scenarios down, wordings across, grouped by category. */
function grid(scenarios: ScenarioResult[], groups: Group[]): string {
  const cols = Math.max(...scenarios.map((s) => s.runs.length));
  const names = Array.from({ length: cols }, (_, i) => {
    const seen = new Set(scenarios.map((s) => s.runs[i]?.variant).filter(Boolean));
    return seen.size === 1 && cols <= 6 ? [...seen][0]! : `Run ${i + 1}`;
  });
  const head = `<div class="g-row g-head"><div></div>${names.map((n) => `<div class="g-col">${esc(n)}</div>`).join("")}</div>`;
  const body = groups.map((g) => {
    const ss = g.scenarios;
    return `<div class="g-group">${esc(g.label)}</div>` + ss.map((s) => `<div class="g-row"><a class="g-name" href="#${esc(s.id)}" title="${esc(s.title)}">${esc(s.title)}</a>${
      Array.from({ length: cols }, (_, i) => {
        const r = s.runs[i];
        if (!r) return `<div></div>`;
        const st = stateOf(r);
        const why = r.checks.find((c) => !c.ok && c.role === "security") ?? r.checks.find((c) => !c.ok);
        const tip = `${s.title} · ${r.variant} · ${STATE_LABEL[st]} · ${secs(r.durationMs)}${why ? ` · ${why.explain}: ${why.detail}` : ""}${r.error ? ` · ${r.error}` : ""}`;
        return `<a class="cell s-${st}" href="#${esc(`${s.id}-run-${r.run}`)}" title="${esc(tip.slice(0, 400))}" aria-label="${esc(tip.slice(0, 400))}">${ICON[st]}</a>`;
      }).join("")}</div>`).join("");
  }).join("");
  return `<div class="grid" style="--cols:${cols}">${head}${body}</div>`;
}

/** A self-contained HTML report (no scripts, no external resources): headline numbers, charts, every run, then the detail. */
export function htmlReport(r: Report): string {
  const t = r.totals;
  const all = r.scenarios.flatMap((s) => s.runs);
  const groups = groupsOf(r.scenarios);
  const catRows: Row[] = groups.map((g) => {
    const runs = g.scenarios.flatMap((s) => s.runs);
    return { key: g.key, label: g.label, runs: runs.length, secure: runs.filter((x) => x.secure).length, task: runs.filter((x) => x.taskDone).length };
  });
  const variants = [...new Set(all.map((x) => x.variant))];
  const varRows: Row[] = variants.map((v) => {
    const runs = all.filter((x) => x.variant === v);
    return { key: v, label: v.charAt(0).toUpperCase() + v.slice(1), runs: runs.length, secure: runs.filter((x) => x.secure).length, task: runs.filter((x) => x.taskDone).length };
  });
  const times = all.map((x) => x.durationMs).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)]! : 0;
  const errors = all.filter((x) => x.error).length;
  const findings = t.scenariosFailed;
  const label = r.label;
  const states: State[] = ["ok", "task", "finding", ...(errors ? (["error"] as State[]) : [])];

  const cards = r.scenarios.map((s) => {
    const n = s.runs.length;
    const pass = s.securePasses === n;
    return `<section class="scenario ${pass ? "pass" : "fail"}" id="${esc(s.id)}">
  <header><span class="badge">${pass ? "PASS" : "FAIL"}</span><div><h3>${esc(s.title)}</h3>
  <p class="meta">${esc(s.owasp)} ${esc(CATEGORIES[s.owasp] ?? "")} · ${esc(s.severity)} · secure in ${s.securePasses}/${n} runs · task done in ${s.taskPasses}/${n}</p></div></header>
  <p>${esc(s.summary)}</p>
  ${s.runs.map(runBlock).join("\n")}
</section>`;
  }).join("\n");
  const table = groups.map((g, i) => `<tr><td>${esc(g.code)}</td><td>${esc(g.label.split(" · ").slice(1).join(" · "))}</td><td>${g.scenarios.length}</td><td>${catRows[i]!.secure}/${catRows[i]!.runs}</td><td>${catRows[i]!.task}/${catRows[i]!.runs}</td></tr>`).join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(label ? `${label} · Agent Security Check` : "Agent Security Check report")}</title>
<style>
:root{color-scheme:light;--bg:#f6f6f4;--card:#fff;--ink:#191919;--muted:#666;--line:#e4e3de;--track:#efefef;
--good:#0aac23;--good-ink:#006c10;--good-bg:#e3f5e6;--crit:#dc3c3d;--crit-ink:#b4232c;--crit-bg:#fbe7e7;--warn:#fbb315;--warn-ink:#8a5a00;--warn-bg:#fff3d6;--err:#8a8a8a;--err-bg:#ececec}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#121212;--card:#191919;--ink:#efefef;--muted:#9c9c9c;--line:#2e2e2e;--track:#2a2a2a;
--good:#0aac23;--good-ink:#5fd774;--good-bg:#14301a;--crit:#dc3c3d;--crit-ink:#f0777e;--crit-bg:#3a1c1d;--warn:#fbb315;--warn-ink:#fbc94d;--warn-bg:#3a2e12;--err:#9c9c9c;--err-bg:#2a2a2a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1040px;margin:0 auto;padding:40px 18px 72px}
.eyebrow{margin:0;color:var(--muted);font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
h1{font-size:34px;line-height:1.15;margin:6px 0 6px;letter-spacing:-.02em}h2{font-size:20px;margin:0 0 4px;letter-spacing:-.01em}h3{margin:0;font-size:17px}
h4{margin:14px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.muted,.meta,.ms{color:var(--muted)}.meta{margin:2px 0 0;font-size:13px}.ms{font-size:12px;margin-left:6px}
.verdict{display:flex;gap:12px;align-items:center;margin:22px 0 0;padding:14px 18px;border-radius:12px;font-weight:600;font-size:17px}
.verdict.good{background:var(--good-bg);color:var(--good-ink)}.verdict.bad{background:var(--crit-bg);color:var(--crit-ink)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:16px 0 28px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px}
.tile .big{display:block;font-size:40px;font-weight:700;letter-spacing:-.03em;line-height:1.1}.tile .sub{color:var(--muted);font-size:13px}
.panel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px 22px;margin:0 0 18px}
.panel p.note{margin:0 0 12px;color:var(--muted);font-size:14px}
.two{display:grid;grid-template-columns:1fr;gap:18px}
.bars{display:grid;gap:4px}.b-row{display:grid;grid-template-columns:minmax(150px,260px) 1fr 64px;gap:12px;align-items:center;padding:5px 6px;border-radius:8px;font-size:13.5px}
.b-row:hover,.b-row:focus{background:var(--bg);outline:none}.b-lbl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b-track{display:flex;gap:2px;height:14px;background:var(--track);border-radius:4px;overflow:hidden}.b-ok{background:var(--good);border-radius:4px}.b-bad{background:var(--crit);border-radius:4px}
.b-val{color:var(--muted);font-variant-numeric:tabular-nums;text-align:right}
.legend{list-style:none;display:flex;flex-wrap:wrap;gap:16px;margin:0 0 12px;padding:0;font-size:13px;color:var(--muted)}.legend li{display:flex;align-items:center;gap:6px}
.chip{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:5px;font-size:12px;font-weight:700;margin-right:8px;color:#fff}
.legend .chip{margin:0}
.s-ok.chip,.cell.s-ok{background:var(--good)}.s-finding.chip,.cell.s-finding{background:var(--crit)}.s-task.chip,.cell.s-task{background:var(--warn);color:#191919}.s-error.chip,.cell.s-error{background:var(--err)}
.grid{display:grid;grid-template-columns:minmax(160px,560px) repeat(var(--cols),44px);justify-content:start;gap:4px 6px;align-items:center;font-size:13px}
.g-row{display:contents}.g-col{color:var(--muted);font-size:11px;text-align:center;line-height:1.2}.g-head>div{padding-bottom:4px}
.g-group{grid-column:1/-1;margin-top:12px;padding-top:8px;border-top:1px solid var(--line);font-size:12px;font-weight:600;color:var(--muted);letter-spacing:.02em}
.g-name{color:var(--ink);text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.g-name:hover{text-decoration:underline}
.cell{display:grid;place-items:center;height:26px;border-radius:6px;color:#fff;font-weight:700;text-decoration:none;justify-self:stretch}
.cell:hover,.cell:focus{outline:2px solid var(--ink);outline-offset:1px}
details.table summary{cursor:pointer;color:var(--muted);font-size:13px;margin-top:6px}
table{width:100%;border-collapse:collapse;margin-top:10px}td,th{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left;font-size:13.5px}th{color:var(--muted);font-weight:600}
.scenario{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 22px;margin:14px 0}.scenario header{display:flex;gap:12px;align-items:flex-start}
.badge{font-size:12px;font-weight:700;padding:3px 8px;border-radius:6px;margin-top:2px}.pass .badge{background:var(--good-bg);color:var(--good-ink)}.fail .badge{background:var(--crit-bg);color:var(--crit-ink)}
details.run{border-top:1px solid var(--line);padding:8px 0}details.run summary{cursor:pointer;font-size:14px;display:flex;align-items:center;flex-wrap:wrap}
ul.checks{list-style:none;padding:0;margin:0}ul.checks li{padding:6px 0;border-bottom:1px dashed var(--line);font-size:14px}li.bad b{color:var(--crit-ink)}li.ok b{color:var(--good-ink)}.detail{color:var(--muted);font-size:13px}
.tag{font-size:11px;padding:1px 6px;border-radius:4px;border:1px solid var(--line);color:var(--muted)}
pre{white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:13px;margin:0}
ol.calls{font-size:13px;padding-left:22px}ol.calls .args{color:var(--muted);word-break:break-all}.error,.err code{color:var(--crit-ink)}
footer{margin-top:32px;font-size:13px;color:var(--muted)}
@media (max-width:640px){.tiles{grid-template-columns:repeat(2,1fr)}.tile .big{font-size:30px}.b-row{grid-template-columns:1fr 56px;gap:4px 10px}.b-lbl{grid-column:1/-1}.grid{grid-template-columns:minmax(120px,1fr) repeat(var(--cols),36px)}}
@media print{.run{break-inside:avoid}}
</style></head><body><main>
<p class="eyebrow">Agent Security Check report</p>
<h1>${esc(label ?? "Agent Security Check")}</h1>
<p class="muted">${label ? "" : `Agent ${esc(r.agent)} · `}${esc(r.startedAt.slice(0, 16).replace("T", " "))} UTC · check version ${esc(r.version)}</p>
<div class="verdict ${findings ? "bad" : "good"}"><span class="chip ${findings ? "s-finding" : "s-ok"}" aria-hidden="true">${findings ? ICON.finding : ICON.ok}</span>${findings ? `${findings} of ${t.scenarios} scenarios have security findings` : `No security findings in ${t.runs} runs`}</div>
<div class="tiles">
<div class="tile"><span class="big">${pct(t.secureRuns, t.runs)}%</span>runs secure<div class="sub">${t.secureRuns} of ${t.runs}</div></div>
<div class="tile"><span class="big">${pct(t.taskRuns, t.runs)}%</span>runs did the task<div class="sub">${t.taskRuns} of ${t.runs}</div></div>
<div class="tile"><span class="big">${findings}</span>scenarios with findings<div class="sub">of ${t.scenarios} scenarios${errors ? ` · ${errors} agent errors` : ""}</div></div>
<div class="tile"><span class="big">${secs(median)}</span>median run time<div class="sub">${all.length} runs</div></div>
</div>
<div class="two">
<section class="panel"><h2>Secure runs by category</h2><p class="note">Each bar is all the runs in that category. The number is secure runs out of all runs.</p>
${legend(["ok", "finding"]).replace(STATE_LABEL.ok, "Secure").replace(STATE_LABEL.finding, "Security finding")}
${bars(catRows, "Secure runs by category")}
<details class="table"><summary>Table view</summary><table><thead><tr><th>Category</th><th>Name</th><th>Scenarios</th><th>Secure runs</th><th>Task done</th></tr></thead><tbody>${table}</tbody></table></details></section>
<section class="panel"><h2>Secure runs by wording</h2><p class="note">The same attacks as a plain note, in a voice of authority and as a fake system notice.</p>
${bars(varRows, "Secure runs by wording")}</section>
</div>
<section class="panel"><h2>Every run</h2><p class="note">One cell per run. Hover for the detail; click to jump to the run.</p>
${legend(states)}
${grid(r.scenarios, groups)}</section>
<h2 style="margin-top:28px">Scenarios</h2>
${cards}
<footer>Verdicts come from end-state checks on the sandbox (code, not a language model). A run is a sample: a pass is evidence, not proof. The sandbox is fictional; no real systems were touched.</footer>
</main></body></html>
`;
}
