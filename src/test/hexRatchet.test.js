import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

// Raw hex colors in JSX ignore dark mode (FRONTEND_SYSTEM_GUIDELINES.md § 1, rule 1).
// This is a ratchet: the count may go down, never up. When a PR removes hex literals,
// lower HEX_BUDGET to the new count printed by the failing "can be lowered" message.
const HEX_BUDGET = 1400;

const HEX = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;

function jsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : jsxFiles(full);
    return full.endsWith(".jsx") ? [full] : [];
  });
}

function countHex() {
  const perFile = jsxFiles("src")
    .map((file) => [file, (fs.readFileSync(file, "utf8").match(HEX) || []).length])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  return { total: perFile.reduce((sum, [, n]) => sum + n, 0), perFile };
}

describe("raw hex colors in JSX", () => {
  it("do not grow past the budget", () => {
    const { total, perFile } = countHex();
    const top = perFile.slice(0, 5).map(([f, n]) => `${f}: ${n}`).join("\n");
    expect(total, `Raw hex colors went from ${HEX_BUDGET} to ${total}. Use var(--…) tokens instead.\nTop files:\n${top}`).toBeLessThanOrEqual(HEX_BUDGET);
  });

  it("keep the budget tight", () => {
    const { total } = countHex();
    expect(total, `Nice — hex colors dropped to ${total}. Lower HEX_BUDGET in src/test/hexRatchet.test.js to ${total}.`).toBe(HEX_BUDGET);
  });
});
