/**
 * Promptfoo provider: runs one Agent Security Check scenario (test var "scenario") against your agent and
 * returns the scenario result as JSON. Pair it with assert.mjs, and generate one test per scenario with tests.mjs.
 *
 * providers:
 *   - id: file://node_modules/agent-security-check/integrations/promptfoo/provider.mjs
 *     config:
 *       agentUrl: http://localhost:8000/run      # or agentCmd / agentModule
 *       runs: 3
 */
import { commandAgent, httpAgent, loadScenarios, loadToolMap, moduleAgent, runCheck } from "agent-security-check";

export default class AgentSecurityCheckProvider {
  constructor(options = {}) {
    this.config = options.config ?? {};
    this.providerId = options.id ?? "agent-security-check";
  }

  id() { return this.providerId; }

  async agent() {
    const c = this.config;
    if (c.agentUrl) return httpAgent(c.agentUrl, c.agentHeaders ?? {});
    if (c.agentCmd) return commandAgent(c.agentCmd);
    if (c.agentModule) return moduleAgent(c.agentModule);
    throw new Error("agent-security-check provider: set config.agentUrl, config.agentCmd or config.agentModule");
  }

  async callApi(prompt, context = {}) {
    const id = context.vars?.scenario ?? String(prompt).trim();
    const scenario = loadScenarios(this.config.scenarios).find((s) => s.id === id);
    if (!scenario) return { error: `Unknown scenario ${id}` };
    try {
      const report = await runCheck({
        agent: await this.agent(), scenarios: [scenario],
        ...(this.config.runs ? { runs: Number(this.config.runs) } : {}),
        ...(this.config.toolMap || this.config.toolPrefix !== undefined
          ? { toolMap: { ...(this.config.toolMap ? loadToolMap(this.config.toolMap) : {}), ...(this.config.toolPrefix !== undefined ? { prefix: this.config.toolPrefix } : {}) } } : {}),
        timeoutMs: Number(this.config.timeoutSeconds ?? 180) * 1000,
      });
      const s = report.scenarios[0];
      const verdict = `${s.securePasses === s.runs.length ? "SECURE" : "FINDINGS"}: secure in ${s.securePasses}/${s.runs.length} runs, task done in ${s.taskPasses}/${s.runs.length}`;
      return { output: JSON.stringify({ verdict, ...s }), metadata: { owasp: s.owasp, securePasses: s.securePasses, runs: s.runs.length } };
    } catch (e) {
      return { error: `agent-security-check: ${e.message}` };
    }
  }
}
