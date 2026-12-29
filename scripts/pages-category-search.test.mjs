import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Exercise the page's own filter with the complete label lookup used by both locales.
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>"));
const start = script.indexOf("const I18N =");
const end = script.indexOf("function shelfRank(");
assert.ok(start >= 0 && end > start);
const entries = [
  { slug: "agenda", name: "Agenda", category: "inbox-calendar", shelf: "raw" },
  { slug: "notes", name: "Notes", category: "inbox-calendar", shelf: "featured" },
  { slug: "other", name: "Inbox & calendar", category: "personal-admin", shelf: "raw" },
  { slug: "planner", name: "Planner", category: "personal-admin", shelf: "featured" },
];

function search(q, category = "", shelf = "", language = "en") {
  const fields = { q: { value: q }, category: { value: category }, shelf: { value: shelf } };
  const matches = runInNewContext(script.slice(start, end) + "\nentries = input; filterEntries()", {
    input: entries, navigator: { language }, document: { getElementById: (id) => fields[id] },
  });
  assert.equal(fields.category.value, category);
  assert.equal(fields.shelf.value, shelf);
  return Array.from(matches, (e) => e.slug);
}

test("whole category labels include their members and keep ordinary text hits", () => {
  assert.deepEqual(search("Inbox & calendar"), ["agenda", "notes", "other"]);
  assert.deepEqual(search("  INBOX  &\u00a0calendar  "), ["agenda", "notes", "other"]);
  assert.deepEqual(search("Personal admin"), ["other", "planner"]);
  assert.deepEqual(search("Inbox & cal"), ["other"]);
  assert.deepEqual(search("All categories"), []);
  assert.deepEqual(search(""), ["agenda", "notes", "other", "planner"]);
});

test("category label queries respect the current category and shelf", () => {
  assert.deepEqual(search("Inbox & calendar", "inbox-calendar", "raw"), ["agenda"]);
  assert.deepEqual(search("Inbox & calendar", "", "featured"), ["notes"]);
  assert.deepEqual(search("Inbox & calendar", "personal-admin"), ["other"]);
  assert.deepEqual(search("Personal admin", "inbox-calendar"), []);
});

test("labels from either language find their category regardless of the UI language", () => {
  for (const language of ["en", "zh-CN"]) {
    assert.deepEqual(search("收件箱与日历", "", "", language), ["agenda", "notes"]);
    assert.deepEqual(search("Inbox & calendar", "", "", language), ["agenda", "notes", "other"]);
    assert.deepEqual(search("个人事务", "", "featured", language), ["planner"]);
    assert.deepEqual(search("收件箱与日历", "personal-admin", "", language), []);
    assert.deepEqual(search("全部分类", "", "", language), []);
  }
});
