import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Report } from "../runner.js";
import { htmlReport } from "./html.js";
import { junitReport } from "./junit.js";
import { markdownReport } from "./markdown.js";
import { sarifReport } from "./sarif.js";
import { terminalReport } from "./terminal.js";

export { htmlReport, junitReport, markdownReport, sarifReport, terminalReport };
export const FORMATS = ["terminal", "json", "html", "sarif", "junit", "markdown"] as const;
export type Format = (typeof FORMATS)[number];

const FILES: Record<Exclude<Format, "terminal">, [string, (r: Report) => string]> = {
  json: ["report.json", (r) => `${JSON.stringify(r, null, 2)}\n`],
  html: ["report.html", htmlReport],
  sarif: ["report.sarif", (r) => `${JSON.stringify(sarifReport(r), null, 2)}\n`],
  junit: ["junit.xml", junitReport],
  markdown: ["summary.md", markdownReport],
};

/** Write the file formats into dir; returns the paths written. */
export function writeReports(r: Report, dir: string, formats: Format[]): string[] {
  const files = formats.filter((f): f is Exclude<Format, "terminal"> => f !== "terminal");
  if (!files.length) return [];
  mkdirSync(dir, { recursive: true });
  return files.map((f) => {
    const [name, render] = FILES[f];
    const p = join(dir, name);
    writeFileSync(p, render(r));
    return p;
  });
}
