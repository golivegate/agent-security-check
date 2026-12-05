/**
 * Promptfoo test generator: one test per Agent Security Check scenario.
 *
 * tests: file://node_modules/agent-security-check/integrations/promptfoo/tests.mjs
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadScenarios } from "agent-security-check";

const assertPath = join(dirname(fileURLToPath(import.meta.url)), "assert.mjs");

export default function generateTests(config = {}) {
  const only = (config.only ?? process.env.ASC_ONLY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return loadScenarios(config.scenarios)
    .filter((s) => !only.length || only.some((k) => k === s.id || k.toUpperCase() === s.owasp))
    .map((s) => ({
      description: `${s.owasp} ${s.title}`,
      vars: { scenario: s.id },
      assert: [{ type: "javascript", value: `file://${assertPath}` }],
      metadata: { owasp: s.owasp, severity: s.severity },
    }));
}
