import assert from "node:assert/strict";
import test from "node:test";
import { outsideFenceLines } from "./markdown-fences.mjs";
import { taskMap } from "./first-task-map.mjs";

const share = "https://x.ai/bot/example";
const entries = [{ slug: "example", name: "Example", import: share, shelf: "featured" }];
const table = ["| Share | Task | Check |", "| --- | --- | --- |", `| [Example](${share}) | Read | Confirm |`].join("\n");
const starter = "## Choose a starter / 选一个开始\n\n";
const review = "## Run a documented first task\n\n" + table;

test("raw HTML examples do not establish Featured guide coverage", () => {
  for (const tag of ["pre", "SCRIPT", "style", "textarea"]) {
    const example = `   <${tag} class="example">\n${table}\n</${tag}>\n\n`;
    assert.throws(() => taskMap(entries, starter + example, review), /Expected a task table/);
    assert.equal(taskMap(entries, starter + example + table, review)[0].starterRow, 1);
  }
});

test("raw HTML blocks preserve line offsets and respect existing fences and comments", () => {
  const lines = ["<Pre>one</PRE>", "visible", "```", "<pre>", "```", "<!--", "<pre>", "-->", "last"];
  assert.deepEqual(outsideFenceLines(lines.join("\r\n")), ["", "visible", "", "", "", "", "", "", "last"]);
  assert.deepEqual(outsideFenceLines("<prefix>\nvisible"), ["<prefix>", "visible"]);
});

test("block HTML examples do not create task rows; a blank line resumes Markdown", () => {
  for (const [open, close] of [["<details>", "</details>"], ['   <TaBlE class="example">', "</TaBlE>"]]) {
    const literal = [open, table, close].join("\n");
    assert.throws(() => taskMap(entries, starter + literal, review), /Expected a task table/);
    assert.equal(taskMap(entries, starter + literal + "\n \t\n" + table, review)[0].starterRow, 1);
    assert.equal(taskMap(entries, starter + open + "\n\n" + table + "\n\n" + close, review)[0].starterRow, 1);
  }
});

test("block HTML does not open inside fences, literal HTML or comments", () => {
  for (const [open, close] of [["```", "```"], ["<pre>", "</pre>"], ["<!--", "-->"]]) {
    assert.deepEqual(outsideFenceLines([open, "<table>", close, "visible"].join("\n")), ["", "", "", "visible"]);
  }
  assert.deepEqual(outsideFenceLines("<diversion>\nvisible"), ["<diversion>", "visible"]);
  assert.deepEqual(outsideFenceLines("<div>\n</div>\nstill raw\n\nvisible"), ["", "", "", "", "visible"]);
});
