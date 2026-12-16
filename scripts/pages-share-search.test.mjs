import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Test the actual local search, without booting the page or opening a share.
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>"));
const start = script.indexOf("function filterEntries()");
const end = script.indexOf("function shelfRank(");
assert.ok(start >= 0 && end > start, "expected the catalog filter");
const entries = [
  { slug: "first", name: "Briefing", summary_zh: "每日摘要", tags: ["News"],
    import: "https://x.ai/bot/Fixture_X-7", category: "research-briefings", shelf: "featured" },
  { slug: "second", name: "Tools", author: "Kim",
    import: "https://x.ai/bot/fixture_X-7", category: "coding-shipping", shelf: "raw" },
];

function search(q, category = "", shelf = "", pool = entries) {
  const fields = { q, category, shelf };
  const matches = runInNewContext(script.slice(start, end) + "\nfilterEntries()", {
    entries: pool, $: (id) => ({ value: fields[id] }),
  });
  return Array.from(matches, (e) => e.slug);
}

test("find a pasted share locally and keep case-sensitive IDs distinct", () => {
  const link = entries[0].import;
  assert.deepEqual(search(link), ["first"]);
  assert.deepEqual(search("  " + link + "/?ref=source#preview  "), ["first"]);
  assert.deepEqual(search("x.ai/bot/Fixture_X-7#preview"), ["first"]);
  assert.deepEqual(search(entries[1].import), ["second"]);
  assert.deepEqual(search(link + "-extra"), []);
  assert.deepEqual(search("https://example.org/bot/Fixture_X-7"), []);
});

test("bare share IDs and URLs respect both dropdown filters", () => {
  assert.deepEqual(search("Fixture_X-7", "research-briefings", "featured"), ["first"]);
  assert.deepEqual(search("fixture_X-7"), ["second"]);
  assert.deepEqual(search("Fixture_X-7", "coding-shipping"), []);
  assert.deepEqual(search(entries[0].import, "", "raw"), []);
  assert.deepEqual(search(entries[1].import, "research-briefings"), []);
});

test("smart punctuation matches complete titles, preserving literal hits and filters", () => {
  const pool = [
    { ...entries[0], name: "Editor's Desk — Planning" },
    { ...entries[1], name: "Other", summary: "Editor’s Desk - Planning" },
  ];
  const find = (q, category, shelf) => search(q, category, shelf, pool);
  assert.deepEqual(find("Editor’s Desk - Planning"), ["first", "second"]);
  assert.deepEqual(find("  EDITOR’S DESK – PLANNING  "), ["first"]);
  assert.deepEqual(find("Editor’s Desk - Planning", "coding-shipping"), ["second"]);
  assert.deepEqual(find("Editor’s Desk - Planning", "", "featured"), ["first"]);
  assert.deepEqual(find("Editor’s Desk"), ["second"]);
  assert.deepEqual(find("Editor's Desk-Planning"), []);
  assert.deepEqual(find("Editors Desk - Planning"), []);
  assert.deepEqual(find("Editor's Desk — Planning"), ["first"]);
  assert.deepEqual(find(entries[1].import + "?ref=Editor’s"), ["second"]);
});

test("ordinary search remains case-insensitive across existing fields", () => {
  assert.deepEqual(search("  BRIEFING "), ["first"]);
  assert.deepEqual(search("摘要"), ["first"]);
  assert.deepEqual(search("news"), ["first"]);
  assert.deepEqual(search("kim"), ["second"]);
  assert.deepEqual(search("  "), ["first", "second"]);
});
