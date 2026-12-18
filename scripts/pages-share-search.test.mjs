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

function search(q, category = "", shelf = "") {
  const fields = { q, category, shelf };
  const matches = runInNewContext(script.slice(start, end) + "\nfilterEntries()", {
    entries, $: (id) => ({ value: fields[id] }),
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

test("find one complete README Markdown share without relaxing filters or ID case", () => {
  const link = entries[0].import;
  const plain = "[每日摘要](" + link + ")";
  const bold = "**" + plain + "**";
  assert.deepEqual(search(plain), ["first"]);
  assert.deepEqual(search("  " + bold + "  "), ["first"]);
  assert.deepEqual(search("[Briefing](" + entries[1].import + "/?ref=a#b)"), ["second"]);
  assert.deepEqual(search(bold, "coding-shipping"), []);
  assert.deepEqual(search(plain, "", "raw"), []);
  assert.deepEqual(search("[Briefing](https://example.org/bot/Fixture_X-7)"), []);
  assert.deepEqual(search("see " + plain), []);
  assert.deepEqual(search(plain + " " + plain), []);
  assert.deepEqual(search("**" + plain), []);
});

test("tracking suffixes cannot turn multiple pasted tokens into a single share", () => {
  const first = entries[0].import;
  const second = entries[1].import;
  assert.deepEqual(search(first + "?utm_source=chat " + second), []);
  assert.deepEqual(search(first + "#preview\t" + second), []);
  assert.deepEqual(search(first + "?source=chat\u00a0extra"), []);
  assert.deepEqual(search(first + "#preview extra", "research-briefings", "featured"), []);
  assert.deepEqual(search(" " + first + "?label=two%20words#page\t"), ["first"]);
  assert.deepEqual(search(first + "?utm_source=chat"), ["first"]);
  assert.deepEqual(search(first + "#preview"), ["first"]);
  assert.deepEqual(search(first + "/?next=https%3A%2F%2Fexample.org#preview"), ["first"]);
  assert.deepEqual(search(second + "?"), ["second"]);
  assert.deepEqual(search(second + "#"), ["second"]);
  assert.deepEqual(search(second + "#preview", "", "featured"), []);
  assert.deepEqual(search("x.ai/bot/Fixture_X-7?ref=encoded%09tab"), ["first"]);
});

test("bare share IDs and URLs respect both dropdown filters", () => {
  assert.deepEqual(search("Fixture_X-7", "research-briefings", "featured"), ["first"]);
  assert.deepEqual(search("fixture_X-7"), ["second"]);
  assert.deepEqual(search("Fixture_X-7", "coding-shipping"), []);
  assert.deepEqual(search(entries[0].import, "", "raw"), []);
  assert.deepEqual(search(entries[1].import, "research-briefings"), []);
});

test("ordinary search remains case-insensitive across existing fields", () => {
  assert.deepEqual(search("  BRIEFING "), ["first"]);
  assert.deepEqual(search("摘要"), ["first"]);
  assert.deepEqual(search("news"), ["first"]);
  assert.deepEqual(search("kim"), ["second"]);
  assert.deepEqual(search("  "), ["first", "second"]);
});
