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
    entries: pool, STATUS_BY_LABEL: new Map(), SHELF_BY_LABEL: new Map(), CATEGORY_BY_LABEL: new Map(), $: (id) => ({ value: fields[id] }),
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

test("a pasted Markdown link accepts escaped brackets inside its label", () => {
  const link = entries[0].import;
  for (const label of [String.raw`Brief \] notes`, String.raw`Queue \[west\]`, String.raw`Path \\ and \]`]) {
    const markdown = "[" + label + "](" + link + ")";
    assert.deepEqual(search(markdown), ["first"]);
    assert.deepEqual(search("**" + markdown + "**"), ["first"]);
    assert.deepEqual(search(markdown, "coding-shipping"), []);
    assert.deepEqual(search(markdown, "", "raw"), []);
    assert.deepEqual(search(markdown.replace(link, entries[1].import)), ["second"]);
    assert.deepEqual(search(markdown + " " + markdown), []);
  }
  assert.deepEqual(search("[unescaped] note](" + link + ")"), []);
  assert.deepEqual(search("[outer [inner]](" + link + ")"), []);
  assert.deepEqual(search("[first\\\nsecond](" + link + ")"), []);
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

test("exact tags can be searched together regardless of order without losing literal hits", () => {
  const rows = [
    { slug: "both", tags: ["Calendar", "updates", "email", "ops"], category: "inbox-calendar", shelf: "raw" },
    { slug: "phrase", name: "Calendar email digest", category: "personal-admin", shelf: "featured" },
    { slug: "partial", tags: ["calendar", "emailing"] },
    { slug: "single", tags: ["email"] },
    { slug: "missing" },
  ];
  const find = (q, category, shelf) => search(q, category, shelf, rows);
  assert.deepEqual(find("calendar email"), ["both", "phrase", "partial"]);
  assert.deepEqual(find("  EMAIL  calendar "), ["both"]);
  assert.deepEqual(find("email ops calendar"), ["both"]);
  assert.deepEqual(find("ops updates calendar email"), ["both"]);
  assert.deepEqual(find("email calend"), []);
  assert.deepEqual(find("email email"), []);
  assert.deepEqual(find("email calendar", "personal-admin"), []);
  assert.deepEqual(find("email calendar", "inbox-calendar", "featured"), []);
  assert.deepEqual(find("email calendar", "inbox-calendar", "raw"), ["both"]);
  assert.deepEqual(find("calendar email", "", "featured"), ["phrase"]);
});

test("combine whole compound tags with other tags in either order", () => {
  const rows = [
    { slug: "both", tags: ["Knowledge-Base", "ops", "agent-team", "productivity"], category: "research-briefings", shelf: "raw" },
    { slug: "literal", name: "Knowledge base productivity tracker", category: "personal-admin", shelf: "featured" },
    { slug: "partial", tags: ["knowledge-base-guide", "productivity"] },
    { slug: "prefix", tags: ["knowledge", "knowledge-base", "productivity"] },
    { slug: "repeat", tags: ["knowledge-base", "Knowledge-Base"] },
    { slug: "missing" },
  ];
  const find = (q, category, shelf) => search(q, category, shelf, rows);
  assert.deepEqual(find("knowledge base productivity"), ["both", "literal", "prefix"]);
  assert.deepEqual(find(" PRODUCTIVITY   Knowledge BASE "), ["both", "prefix"]);
  assert.deepEqual(find("productivity knowledge base", "research-briefings", "raw"), ["both"]);
  assert.deepEqual(find("productivity knowledge base", "", "featured"), []);
  assert.deepEqual(find("knowledge base productivity", "personal-admin"), ["literal"]);
  assert.deepEqual(find("agent team knowledge base"), ["both"]);
  assert.deepEqual(find("agent-team knowledge base"), ["both"]);
  assert.deepEqual(find("agent team productivity ops knowledge base"), ["both"]);
  assert.deepEqual(find("knowledge base knowledge base"), []);
  assert.deepEqual(find("base knowledge productivity"), []);
  assert.deepEqual(find("knowledge ba productivity"), []);
  assert.deepEqual(find("knowledge base productivity ops agent team extra"), []);
});

test("ordinary search remains case-insensitive across existing fields", () => {
  assert.deepEqual(search("  BRIEFING "), ["first"]);
  assert.deepEqual(search("摘要"), ["first"]);
  assert.deepEqual(search("news"), ["first"]);
  assert.deepEqual(search("kim"), ["second"]);
  assert.deepEqual(search("  "), ["first", "second"]);
});

test("ordinary and nonbreaking hyphens find the same shares", () => {
  const rows = [
    { ...entries[0], summary: "Home networking: Wi\u2011Fi." },
    { ...entries[1], summary_zh: "Wi-Fi 网络。" },
  ];
  for (const q of ["Wi-Fi", "Wi\u2010Fi", "Wi\u2011Fi"]) {
    assert.deepEqual(search(q, "", "", rows), ["first", "second"]);
    assert.deepEqual(search(q, "coding-shipping", "", rows), ["second"]);
  }
  assert.deepEqual(search("Wi\u2212Fi", "", "", rows), []); // mathematical minus
  assert.deepEqual(search(entries[0].import.replace("-7", "\u20117"), "", "", rows), []);
});

test("typographic and plain punctuation match each other within titles and summaries", () => {
  const pool = [
    { ...entries[0], name: "Editor's Desk — Planning" },
    { ...entries[1], name: "Other", summary: "Editor’s Desk - Planning" },
  ];
  const find = (q, category, shelf) => search(q, category, shelf, pool);
  assert.deepEqual(find("Editor’s Desk - Planning"), ["first", "second"]);
  assert.deepEqual(find("  EDITOR’S DESK – PLANNING  "), ["first", "second"]);
  assert.deepEqual(find("Editor’s Desk - Planning", "coding-shipping"), ["second"]);
  assert.deepEqual(find("Editor’s Desk - Planning", "", "featured"), ["first"]);
  assert.deepEqual(find("Editor’s Desk"), ["first", "second"]);
  assert.deepEqual(find("editor's desk"), ["first", "second"]);
  assert.deepEqual(find("Editor's Desk-Planning"), []);
  assert.deepEqual(find("Editors Desk - Planning"), []);
  assert.deepEqual(find("Editor's Desk — Planning"), ["first", "second"]);
  assert.deepEqual(find(entries[1].import + "?ref=Editor’s"), ["second"]);
});
