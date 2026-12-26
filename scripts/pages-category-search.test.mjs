import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Exercise the page's own filter with the text a browser exposes on <option>.
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>"));
const start = script.indexOf("function filterEntries()");
const end = script.indexOf("function shelfRank(");
assert.ok(start >= 0 && end > start);
const entries = [
  { slug: "agenda", name: "Agenda", category: "inbox-calendar", shelf: "raw" },
  { slug: "notes", name: "Notes", category: "inbox-calendar", shelf: "featured" },
  { slug: "other", name: "Inbox & calendar", category: "personal-admin", shelf: "raw" },
  { slug: "planner", name: "Planner", category: "personal-admin", shelf: "featured" },
];

function search(q, category = "", shelf = "") {
  const options = [
    { value: "", text: "All categories" },
    { value: "inbox-calendar", text: "Inbox & calendar" },
    { value: "personal-admin", text: "Personal admin" },
  ];
  const fields = { q: { value: q }, category: { value: category, options }, shelf: { value: shelf } };
  const matches = runInNewContext(script.slice(start, end) + "\nfilterEntries()", {
    entries, SHELF_BY_LABEL: new Map(), $: (id) => fields[id],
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
