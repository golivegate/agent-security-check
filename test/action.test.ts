import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// GitHub's parser is strict: an unquoted ": " inside a value breaks the whole Action for every user.
describe("GitHub Action", () => {
  it("action.yml parses and declares its inputs", () => {
    const action = parse(readFileSync("action.yml", "utf8"));
    expect(action.runs.using).toBe("composite");
    for (const input of ["agent-url", "agent-cmd", "agent-module", "only", "fail-on", "out"]) expect(action.inputs[input]).toBeDefined();
    expect(action.outputs["scenarios-failed"]).toBeDefined();
  });
  it("every workflow parses", () => {
    for (const f of readdirSync(".github/workflows").filter((x) => x.endsWith(".yml"))) {
      expect(() => parse(readFileSync(`.github/workflows/${f}`, "utf8")), f).not.toThrow();
    }
  });
});
