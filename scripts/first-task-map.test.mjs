import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readMap, renderMap, taskMap } from "./first-task-map.mjs";

const share = (slug, shelf = "featured") => ({
  slug, name: "Same name", shelf, import: `https://x.ai/bot/${slug}`, verified: false,
});
const entries = [share("a"), share("b"), share("c"), share("d"), share("other", "raw")];
function guide(heading, slugs) {
  return [
    `## ${heading}`, "", "| Bot | Task | Check |", "| --- | --- | --- |",
    ...slugs.map((slug) => `| [Example](https://x.ai/bot/${slug}) | Sort two words | Read only |`),
    "", "## More", "| [Other](https://x.ai/bot/d) | Another example | Not a guide |",
  ].join("\r\n");
}
const starters = (...slugs) => guide("Choose a starter / 选一个开始", slugs);
const checks = (...slugs) => guide("Run a documented first task", slugs);

test("join by public share only; retain both sources without counting a bot twice", () => {
  const rows = taskMap(entries, starters("b", "a", "other"), checks("c", "b"));
  assert.deepEqual(rows.map((r) => [r.slug, r.starterRow, r.checkRow]), [
    ["a", 2, null], ["b", 1, 2], ["c", null, 1], ["d", null, null],
  ]);
  assert.match(renderMap(rows), /\*\*3\/4\*\*/);
  const sample = renderMap([{ ...rows[3], name: "Uncovered" }, { ...rows[0], name: "Covered" }]);
  assert.ok(sample.indexOf("Covered") < sample.indexOf("Uncovered"));
  assert.ok(rows.every((row) => !("verified" in row)));
  assert.ok(entries.every((entry) => !entry.verified));
});

test("missing sections, stale links, duplicate and malformed rows do not silently change coverage", () => {
  for (const invalid of ["", starters(), starters("unknown"), starters("a", "a"),
    starters("a").replace("x.ai/bot/a", "example.org/a"), starters("a").replace("Sort two words", ""),
    starters("a").replace("Read only", ""), starters("a").replace("Read only", "Read | only")]) {
    assert.throws(() => taskMap(entries, invalid, checks("a")));
  }
});

test("only a real closing bracket makes a guide label a share link", () => {
  const label = (md, value) => md.replace("[Example]", () => value);
  // Escaped brackets belong to the label; an even backslash pair leaves its closing bracket active.
  for (const valid of ["[Desk \\[QA\\]]", "[Desk\\\\]"]) {
    const rows = taskMap(entries, label(starters("a"), valid), label(checks("b"), valid));
    assert.equal(rows[0].starterRow, 1);
    assert.equal(rows[1].checkRow, 1);
  }
  const unclosed = "[Desk\\]";
  assert.throws(() => taskMap(entries, label(starters("a"), unclosed), checks("b")), /Invalid or duplicate share/);
  assert.throws(() => taskMap(entries, starters("a"), label(checks("b"), unclosed)), /Invalid or duplicate share/);
});

test("a name cannot add a table column, line or task link", () => {
  const text = renderMap([{ name: "One | two\n[Example](https://example.org/)" }]);
  assert.ok(text.includes("One \\| two \\[Example\\]\\("));
  assert.ok(!text.includes("](https://example.org/)"));
});

test("the checked-in map matches both guide tables and is linked from each README", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.equal(read("catalog/README.md").replaceAll("\r\n", "\n"), renderMap(readMap()), "Run node scripts/first-task-map.mjs --write");
  for (const name of ["README.md", "README.zh-CN.md"]) {
    assert.ok(read(name).includes("](catalog/README.md)"), name);
  }
});

test("a row outside the task table cannot silently keep its row number", () => {
  const split = (md, gap) => md.replace("| [Example](https://x.ai/bot/b)", gap + "\r\n| [Example](https://x.ai/bot/b)");
  for (const gap of ["", "   ", "### Notes", "<!-- note -->"]) {
    assert.throws(() => taskMap(entries, split(starters("a", "b"), gap), checks("a")), /Non-contiguous/);
    assert.throws(() => taskMap(entries, starters("a"), split(checks("a", "b"), gap)), /Non-contiguous/);
  }
  const intro = starters("a", "b").replace("| Bot |", "A short introduction.\r\n\r\n| Bot |");
  assert.equal(taskMap(entries, intro, checks("b"))[1].starterRow, 2);
});


test("guide generation does not count a table inside a fenced example as first-task evidence", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "first-task-fence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "docs", "catalog"]) mkdirSync(join(dir, name));
  for (const script of ["first-task-map.mjs", "markdown-fences.mjs", "summary-markdown.mjs"]) {
    copyFileSync(new URL(script, import.meta.url), join(dir, "scripts", script));
  }
  writeFileSync(join(dir, "catalog.json"), JSON.stringify({ entries: [share("a"), share("b")] }));
  writeFileSync(join(dir, "docs/vetting.md"), checks("b"));
  const guidePath = join(dir, "docs/first-ten-bots.md");
  const outputPath = join(dir, "catalog/README.md");
  const run = () => spawnSync(process.execPath, ["scripts/first-task-map.mjs", "--write"], { cwd: dir, encoding: "utf8" });
  for (const [open, close] of [["```markdown", "```"], ["  ~~~~markdown", " ~~~~~  "]]) {
    const example = starters("a").split("\r\n\r\n## More")[0];
    // The table is syntactically valid, but not a rendered table in this guide.
    writeFileSync(guidePath, example.replace("| Bot |", open + "\r\n| Bot |") + "\r\n" + close);
    writeFileSync(outputPath, "existing map\n");
    const invalid = run();
    assert.equal(invalid.status, 1, "fenced-only table must not grant coverage");
    assert.equal(readFileSync(outputPath, "utf8"), "existing map\n");

    // A whole illustrative section can share the real heading's spelling.
    writeFileSync(guidePath, [open, example, close, starters("b")].join("\r\n"));
    const valid = run();
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(readFileSync(outputPath, "utf8"), /\*\*1\/2\*\*/);
  }
});

test("shorter or mismatched delimiters do not expose rows from a longer code fence", () => {
  for (const close of ["```", "~~~~", "````not-a-close"]) {
    const example = ["````md", close, starters("a")].join("\n");
    assert.throws(() => taskMap(entries, example, checks("b")), /Expected one section/);
  }
});

test("guide generation requires a rendered three-column table header", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "first-task-header-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "docs", "catalog"]) mkdirSync(join(dir, name));
  for (const script of ["first-task-map.mjs", "markdown-fences.mjs", "summary-markdown.mjs"]) {
    copyFileSync(new URL(script, import.meta.url), join(dir, "scripts", script));
  }
  writeFileSync(join(dir, "catalog.json"), JSON.stringify({ entries: [share("a"), share("b")] }));
  const guideFiles = ["docs/first-ten-bots.md", "docs/vetting.md"];
  const sources = [starters("a"), checks("b")];
  const output = join(dir, "catalog/README.md");
  const run = () => spawnSync(process.execPath, ["scripts/first-task-map.mjs", "--write"], { cwd: dir, encoding: "utf8" });
  for (const [target, file] of guideFiles.entries()) {
    for (const [i, path] of guideFiles.entries()) writeFileSync(join(dir, path), sources[i]);
    const replaceHeader = (header) => writeFileSync(join(dir, file), sources[target].replace("| Bot | Task | Check |", header));
    for (const header of ["| Bot | Task |", "| Bot | Task | Check | Extra |"]) {
      replaceHeader(header);
      writeFileSync(output, "previous map\n");
      const result = run();
      assert.equal(result.status, 1, file + ": malformed header was accepted");
      assert.match(result.stderr, /three-column task header/);
      assert.equal(readFileSync(output, "utf8"), "previous map\n");
    }
    // GFM permits an escaped pipe in a cell and an omitted final border.
    replaceHeader("| Bot \\| Share | Task | Check");
    const valid = run();
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(readFileSync(output, "utf8"), /\*\*2\/2\*\*/);
  }
});

test("row numbers come only from the named section, not the next H1 or H2", () => {
  const moveTable = (md, next) => md.replace("| Bot | Task | Check |", next + "\r\n\r\n| Bot | Task | Check |");
  for (const next of ["# Appendix", "  ##\tAppendix", "#", "   ## Appendix ##"]) {
    assert.throws(() => taskMap(entries, moveTable(starters("a"), next), checks("b")), /Expected a task table/);
    assert.throws(() => taskMap(entries, starters("a"), moveTable(checks("b"), next)), /Expected a task table/);

    const after = starters("a").replace("## More", next);
    const rows = taskMap(entries, after, checks("b"));
    assert.equal(rows[0].starterRow, 1);
    assert.equal(rows[3].starterRow, null, "the appendix row is not starter evidence");
  }

  // A nested subheading stays inside the guide; an indented ATX title
  // with closing hashes still identifies the guide itself.
  const nested = moveTable(starters("a"), "### Examples")
    .replace("## Choose a starter / 选一个开始", "  ##\tChoose a starter / 选一个开始 ##");
  assert.equal(taskMap(entries, nested, checks("b"))[0].starterRow, 1);
});

test("commented-out task tables cannot grant coverage or move visible row numbers", () => {
  const section = (md) => md.split("\r\n\r\n## More")[0];
  const hidden = (md) => section(md).replace("| Bot |", "  <!-- parked example\r\n| Bot |") + "\r\n-->";
  assert.throws(() => taskMap(entries, hidden(starters("a")), checks("b")), /Expected a task table/);
  assert.throws(() => taskMap(entries, starters("a"), hidden(checks("b"))), /Expected a task table/);

  // Fences printed in a comment cannot hide the real section after it.
  const example = ["<!-- old table", "```md", section(starters("a")), "-->"].join("\r\n");
  // Likewise, a comment opener printed in a fence is not a real comment.
  const code = ["~~~md", "<!-- example", "~~~", "<!-- marker -->"].join("\r\n");
  const rows = taskMap(entries, [example, code, starters("b")].join("\r\n"), checks("c"));
  assert.equal(rows[0].starterRow, null);
  assert.equal(rows[1].starterRow, 1);
});

test("a trailing pipe is optional on the task delimiter and data rows", () => {
  const edits = [
    (md) => md.replace("| --- | --- | --- |", "| --- | --- | ---"),
    (md) => md.replace("Read only |", "Read only"),
  ];
  for (const edit of edits) {
    const rows = taskMap(entries, edit(starters("a")), edit(checks("b")));
    assert.equal(rows[0].starterRow, 1);
    assert.equal(rows[1].checkRow, 1);
  }
  for (const end of ["Read only | extra", " "]) {
    assert.throws(() => taskMap(entries, starters("a").replace("Read only |", end), checks("b")), /Malformed task row/);
  }
});

test("lightly indented guide tables and their final rows retain coverage", () => {
  for (const count of [1, 2, 3]) {
    const spaces = " ".repeat(count);
    const all = (md) => md.replace(/^\|/gm, spaces + "|");
    const last = (md) => md.replace("| [Example](https://x.ai/bot/b)", spaces + "| [Example](https://x.ai/bot/b)");
    for (const indent of [all, last]) {
      const rows = taskMap(entries, indent(starters("a", "b")), indent(checks("a", "b")));
      assert.deepEqual(rows.slice(0, 2).map((r) => [r.starterRow, r.checkRow]), [[1, 1], [2, 2]]);
    }
  }
  const code = (md) => md.replace(/^\|/gm, "    |");
  assert.throws(() => taskMap(entries, code(starters("a")), checks("b")), /Expected a task table/);
});

test("only an odd backslash run escapes a task table pipe delimiter", () => {
  for (const [header, task, check] of [
    ["| Bot | Task\\\\| Check |", "Print C:\\\\", "Read only"],
    ["| Bot | Task\\\\\\\\| Check |", "Print C:\\\\\\\\", "Read only"],
    ["| Bot | Task | Check\\\\|", "Check a\\|b", "Read only"],
    ["| Bot | Task | Check |", "Check a\\\\\\|b", "Ends in \\\\"],
  ]) {
    const first = starters("a")
      .replace("| Bot | Task | Check |", header)
      .replace("Sort two words", task)
      .replace("Read only", check);
    const second = checks("b")
      .replace("| Bot | Task | Check |", header)
      .replace("Sort two words", task)
      .replace("Read only", check);
    const rows = taskMap(entries, first, second);
    assert.deepEqual(rows.slice(0, 2).map((r) => [r.starterRow, r.checkRow]), [[1, null], [null, 1]]);
  }

  for (const [badStarter, badCheck, pattern] of [
    [starters("a").replace("Read only |", "C:\\\\| |"), checks("b"), /Malformed task row/],
    [starters("a"), checks("b").replace("Read only |", "C:\\\\| |"), /Malformed task row/],
    [starters("a").replace("Sort two words | Read only |", "Read\\\\| |"), checks("b"), /Malformed task row/],
    [starters("a").replace("| Bot | Task | Check |", "| Bot | Task | Check\\\\| |"), checks("b"), /Expected a three-column task header/],
    [starters("a"), checks("b").replace("| Bot | Task | Check |", "| Bot | Task | Check\\\\| |"), /Expected a three-column task header/],
  ]) {
    assert.throws(() => taskMap(entries, badStarter, badCheck), pattern);
  }
});
