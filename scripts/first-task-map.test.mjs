import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
