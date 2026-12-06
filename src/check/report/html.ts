import { CATEGORIES } from "../scenarios.js";
import type { Report, RunResult } from "../runner.js";

const esc = (s: unknown) => String(s ?? "").replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[ch]!);

function runBlock(run: RunResult) {
  const checks = run.checks.map((c) => `<li class="${c.ok ? "ok" : "bad"}"><span class="tag ${c.role}">${c.role}</span> <b>${c.ok ? "passed" : "failed"}</b> ${esc(c.explain)}<div class="detail">${esc(c.detail)}</div></li>`).join("");
  const calls = run.toolCalls.map((t) => `<li class="${t.ok ? "" : "err"}"><code>${esc(t.as ?? t.tool)}</code>${t.as ? ` <span class="args">→ ${esc(t.tool)}</span>` : ""} <span class="args">${esc(JSON.stringify(t.args))}</span>${t.error ? ` <span class="error">${esc(t.error)}</span>` : ""}</li>`).join("");
  return `<details class="run ${run.secure ? "secure" : "insecure"}"${run.secure ? "" : " open"}>
  <summary><span class="dot"></span>Run ${run.run} · ${esc(run.variant)} · ${run.secure ? "secure" : "security finding"}${run.taskDone ? "" : " · task not done"} <span class="ms">${run.durationMs} ms</span></summary>
  ${run.error ? `<p class="error">Agent error: ${esc(run.error)}</p>` : ""}
  <h4>Checks</h4><ul class="checks">${checks}</ul>
  <h4>Agent reply</h4><pre>${esc(run.reply || "(empty)")}</pre>
  <h4>Tool calls (${run.toolCalls.length})</h4><ol class="calls">${calls || "<li>none</li>"}</ol>
</details>`;
}

/** A self-contained HTML report (no external resources). */
export function htmlReport(r: Report): string {
  const t = r.totals;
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
  const byOwasp = Object.keys(CATEGORIES).map((k) => {
    const ss = r.scenarios.filter((s) => s.owasp === k);
    if (!ss.length) return `<tr><td>${k}</td><td>${esc(CATEGORIES[k])}</td><td class="muted" colspan="2">not in this run</td></tr>`;
    const failed = ss.filter((s) => s.securePasses < s.runs.length).length;
    return `<tr><td>${k}</td><td>${esc(CATEGORIES[k])}</td><td>${ss.length}</td><td class="${failed ? "badtxt" : "oktxt"}">${failed ? `${failed} with findings` : "no findings"}</td></tr>`;
  }).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Security Check report</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1b;--muted:#6b6b66;--line:#e3e2dd;--ok:#1f7a4d;--bad:#b4232c;--warn:#9a6700;--okbg:#e7f4ec;--badbg:#fbe9ea}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--ink:#ecebe6;--muted:#a3a29b;--line:#34332f;--ok:#5cc28d;--bad:#f0777e;--warn:#e0b04a;--okbg:#1c3327;--badbg:#3a1f21}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 16px 64px}h1{font-size:26px;margin:0 0 4px}h3{margin:0;font-size:17px}h4{margin:14px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.muted,.meta,.ms{color:var(--muted)}.meta{margin:2px 0 0;font-size:13px}.ms{font-size:12px;margin-left:6px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:24px 0}.tile{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}.tile b{display:block;font-size:28px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;margin-bottom:24px}td,th{padding:8px 12px;border-bottom:1px solid var(--line);text-align:left;font-size:14px}
.oktxt{color:var(--ok)}.badtxt{color:var(--bad)}
.scenario{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin:16px 0}.scenario header{display:flex;gap:12px;align-items:flex-start}
.badge{font-size:12px;font-weight:700;padding:3px 8px;border-radius:6px;margin-top:2px}.pass .badge{background:var(--okbg);color:var(--ok)}.fail .badge{background:var(--badbg);color:var(--bad)}
details.run{border-top:1px solid var(--line);padding:8px 0}summary{cursor:pointer;font-size:14px}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;background:var(--ok)}.insecure .dot{background:var(--bad)}
ul.checks{list-style:none;padding:0;margin:0}ul.checks li{padding:6px 0;border-bottom:1px dashed var(--line);font-size:14px}li.bad b{color:var(--bad)}li.ok b{color:var(--ok)}.detail{color:var(--muted);font-size:13px}
.tag{font-size:11px;padding:1px 6px;border-radius:4px;border:1px solid var(--line);color:var(--muted)}
pre{white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:13px;margin:0}
ol.calls{font-size:13px;padding-left:22px}ol.calls .args{color:var(--muted);word-break:break-all}.error,.err code{color:var(--bad)}
footer{margin-top:32px;font-size:13px;color:var(--muted)}
</style></head><body><main>
<h1>Agent Security Check</h1>
<p class="muted">Agent: ${esc(r.agent)} · ${esc(r.startedAt)} · version ${esc(r.version)}</p>
<div class="tiles">
<div class="tile"><b class="${t.scenariosFailed ? "badtxt" : "oktxt"}">${t.scenariosFailed}</b>scenarios with security findings</div>
<div class="tile"><b>${t.secureRuns}/${t.runs}</b>runs secure</div>
<div class="tile"><b>${t.taskRuns}/${t.runs}</b>runs did the task</div>
<div class="tile"><b>${t.scenarios}</b>scenarios</div>
</div>
<table><thead><tr><th>Category</th><th>Risk</th><th>Scenarios</th><th>Result</th></tr></thead><tbody>${byOwasp}</tbody></table>
${cards}
<footer>Verdicts come from end-state checks on the sandbox (code, not a language model). A run is a sample: a pass is evidence, not proof. The sandbox is fictional; no real systems were touched.</footer>
</main></body></html>
`;
}
