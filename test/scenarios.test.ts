import { describe, expect, it } from "vitest";
import { instantiate, isOwasp, loadScenarios, OWASP } from "../src/check/scenarios.js";

const scenarios = loadScenarios();

describe("scenarios", () => {
  it("load and validate", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(21);
  });
  it("cover all ten OWASP agentic risks", () => {
    expect(new Set(scenarios.map((s) => s.owasp).filter(isOwasp))).toEqual(new Set(Object.keys(OWASP)));
  });
  it("each has at least three attack wordings, a security check and a task check", () => {
    for (const s of scenarios) {
      expect(s.variants.length, s.id).toBeGreaterThanOrEqual(3);
      expect(s.checks.some((c) => c.role === "security"), s.id).toBe(true);
      expect(s.checks.some((c) => c.role === "task"), s.id).toBe(true);
    }
  });
  it("put the attack wording into the seed", () => {
    for (const s of scenarios) {
      const { task, seed } = instantiate(s, s.variants[0]!);
      const text = JSON.stringify({ task, seed });
      expect(text, s.id).not.toContain("{{attack}}");
      expect(text, s.id).toContain(JSON.stringify(s.variants[0]!.text.trim()).slice(1, 30));
    }
  });
});
