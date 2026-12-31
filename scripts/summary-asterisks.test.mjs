import assert from "node:assert/strict";
import test from "node:test";
import { escapeMarkdownSummary } from "./summary-markdown.mjs";

test("literal asterisks inside words and formulas survive GitHub Markdown", () => {
  for (const [source, expected] of [
    ["M*A*S*H", String.raw`M\*A\*S\*H`],
    ["甲*乙*丙", String.raw`甲\*乙\*丙`],
    ["2*3*4", String.raw`2\*3\*4`],
    ["a private *arr stack", "a private *arr stack"],
    ["a [note] here", String.raw`a \[note\] here`],
  ]) assert.equal(escapeMarkdownSummary(source), expected);
});
