import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { outsideFenceLines } from "./markdown-fences.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("starter guide displays the searchable catalog name for each linked share", () => {
  const names = new Map(JSON.parse(read("docs/catalog-index.json")).entries.map((e) => [e.import, e.name]));
  const lines = outsideFenceLines(read("docs/first-ten-bots.md"));
  const start = lines.findIndex((line) => line.trim() === "## Choose a starter / 选一个开始");
  assert.notEqual(start, -1);
  let count = 0;
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,3}#{1,2}(?:\s|$)/.test(line)) break;
    const match = /^ {0,3}\|\s*\[((?:\\.|[^\[\]\\])+)\]\((https:\/\/x\.ai\/bot\/[\w-]+)\)\s*\|/.exec(line);
    if (!match) continue;
    const [, label, share] = match;
    assert.equal(label.replace(/\\([\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e])/g, "$1"), names.get(share), share);
    count++;
  }
  assert.ok(count > 0, "missing starter rows");
});
