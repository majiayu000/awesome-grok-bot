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
  assert.deepEqual(outsideFenceLines("<prefix\nvisible"), ["<prefix", "visible"]);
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
  assert.deepEqual(outsideFenceLines("<diversion\nvisible"), ["<diversion", "visible"]);
  assert.deepEqual(outsideFenceLines("<div>\n</div>\nstill raw\n\nvisible"), ["", "", "", "", "visible"]);
});

test("terminated HTML examples cannot supply a first-task row in either guide", () => {
  for (const [open, close] of [["   <?example", "?>"], ["<!DOCTYPE example", ">"], ["<![CDATA[", "]]>"]]) {
    const hidden = [open, "", table, close, ""].join("\n");
    for (const [first, check] of [[starter + hidden, review], [starter + table, review.replace(table, hidden)]]) {
      assert.throws(() => taskMap(entries, first, check), /Expected a task table/);
    }
    const rows = taskMap(entries, starter + hidden + table, review.replace(table, hidden + table));
    assert.deepEqual([rows[0].starterRow, rows[0].checkRow], [1, 1]);
  }
});

test("terminated HTML uses its own delimiter and does not open inside other literal blocks", () => {
  const scan = (...lines) => outsideFenceLines(lines.join("\r\n"));
  assert.deepEqual(scan("<?example", ">", "", "?>", "next"), ["", "", "", "", "next"]);
  assert.deepEqual(scan("<![CDATA[", "?>", "]]>", "next"), ["", "", "", "next"]);
  for (const line of ["<?x?>", "<!doctype html>", "<![CDATA[x]]>"]) {
    assert.deepEqual(scan(line, "next"), ["", "next"]);
  }
  for (const opener of ["<?x", "<!DOCTYPE x", "<![CDATA["]) {
    for (const [first, last] of [["~~~", "~~~"], ["<!--", "-->"], ["<pre>", "</pre>"], ["<div>", ""]]) {
      assert.deepEqual(scan(first, opener, last, "next"), ["", "", "", "next"]);
    }
  }
  assert.deepEqual(scan("    <?x", "<![cdata[", "<!2", "next"), ["    <?x", "<![cdata[", "<!2", "next"]);
});

test("standalone HTML tags cannot establish visible first-task coverage", () => {
  for (const tag of [
    '<span class="example">', "   <a href='example'>", "<Warning>", "</ins>",
    '<custom-box data-label="a > b" hidden />',
  ]) {
    const hidden = [tag, table, ""].join("\n");
    for (const [first, check] of [[starter + hidden, review], [starter + table, review.replace(table, hidden)]]) {
      assert.throws(() => taskMap(entries, first, check), /Expected a task table/);
    }
    const rows = taskMap(entries, starter + hidden + "\n" + table, review.replace(table, hidden + "\n" + table));
    assert.deepEqual([rows[0].starterRow, rows[0].checkRow], [1, 1]);
  }
});

test("standalone tags use blank-line block boundaries without interrupting prose", () => {
  const scan = (...lines) => outsideFenceLines(lines.join("\r\n"));
  assert.deepEqual(scan("<prefix>", "raw", "", "visible"), ["", "", "", "visible"]);
  assert.deepEqual(scan("## Heading", "<span>", "raw", "", "visible"), ["## Heading", "", "", "", "visible"]);
  assert.deepEqual(scan("```", "```", "<span>", "raw", "", "visible"), ["", "", "", "", "", "visible"]);
  assert.deepEqual(scan("<!-- closed -->", "<span>", "raw", "", "visible"), ["", "", "", "", "visible"]);
  assert.deepEqual(scan("paragraph", "<span>", "visible"), ["paragraph", "<span>", "visible"]);
  for (const line of ["<prefix", "<span> inline", "<span></span>", "    <span>", "<https://example.invalid>"]) {
    assert.deepEqual(scan(line, "visible"), [line, "visible"]);
  }
});

test("thematic breaks end a paragraph before a standalone HTML example", () => {
  for (const boundary of [
    "***", "---", "___", "_ _ _", "- - -", "   * * *", "   _\t_ _",
    "Heading\n---", "paragraph\n***",
  ]) {
    const literal = [boundary, "<span>", table, "</span>", ""].join("\n");
    for (const [first, check] of [[starter + literal, review], [starter + table, review.replace(table, literal)]]) {
      assert.throws(() => taskMap(entries, first, check), /Expected a task table/);
    }
    const rows = taskMap(entries, starter + literal + "\n" + table,
      review.replace(table, literal + "\n" + table));
    assert.deepEqual([rows[0].starterRow, rows[0].checkRow], [1, 1]);
  }
  assert.deepEqual(outsideFenceLines("paragraph\n***\n<span>\nraw\n\nvisible"),
    ["paragraph", "***", "", "", "", "visible"]);
  // A standalone equals line, a short/mixed break and four-space indentation
  // inside prose do not end that paragraph.
  for (const boundary of ["===", "paragraph\n**", "paragraph\n    ***", "paragraph\n*-*"]) {
    assert.deepEqual(outsideFenceLines(boundary + "\n<span>\nvisible"),
      [...boundary.split("\n"), "<span>", "visible"]);
  }
});
