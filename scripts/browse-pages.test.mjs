import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { browsePages, MAX_HTML_BYTES } from "./browse-pages.mjs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const site = "https://majiayu000.github.io/awesome-grok-bot/";
const links = (html) => [...html.matchAll(/<a\b[^>]* href="([^"]+)"/g)].map((m) => m[1]);
const canonical = (html) => [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);

test("following ordinary links from home recovers each category in catalog order without JavaScript", () => {
  const entries = JSON.parse(read("catalog.json")).entries;
  const home = read("docs/index.html");
  assert.deepEqual(canonical(home), [site]);
  assert.ok(Buffer.byteLength(home) <= MAX_HTML_BYTES);
  assert.ok(home.includes("fetch('catalog-index.json'"), "keep the global search index");
  const starts = links(home.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")).filter((url) => url.startsWith("browse/"));
  const categories = [...new Set(entries.map((e) => e.category))];
  assert.deepEqual(starts.slice().sort(), categories.map((id) => "browse/" + id + ".html").sort());
  const visited = new Set([site]);
  const found = new Set();
  for (const start of starts) {
    const category = start.slice(7, -5);
    const expected = entries.filter((e) => e.category === category).map((e) => e.import);
    let previous;
    let current = start.slice(7);
    const actual = [];
    while (current) {
      assert.match(current, /^[a-z0-9-]+\.html$/);
      const url = site + "browse/" + current;
      assert.ok(!visited.has(url), "loop or duplicate page: " + current);
      visited.add(url);
      const page = read("docs/browse/" + current);
      assert.ok(Buffer.byteLength(page) <= MAX_HTML_BYTES);
      assert.doesNotMatch(page, /<script\b/i);
      assert.deepEqual(canonical(page), [url]);
      const next = page.match(/<a href="([^"]+)" rel="next"/)?.[1];
      assert.equal(page.match(/<a href="([^"]+)" rel="prev"/)?.[1], previous);
      const hrefs = links(page);
      assert.ok(hrefs.includes("../"));
      const shares = hrefs.filter((href) => href.startsWith("https://x.ai/bot/"));
      assert.ok(shares.length > 0 && shares.length <= 200);
      for (const href of hrefs) assert.ok(shares.includes(href) || [previous, next, "../"].includes(href));
      for (const share of shares) {
        assert.ok(!found.has(share), "duplicate share: " + share);
        found.add(share);
        actual.push(share);
      }
      previous = current;
      current = next;
    }
    assert.deepEqual(actual, expected);
  }
  assert.equal(found.size, entries.length);
  const urls = [...read("docs/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls.sort(), [...visited].sort());
});

test("static pages escape catalog text and keep editorial shelves separate from verification", () => {
  const entry = { category: "inbox-calendar", shelf: "featured", verified: false,
    import: "https://x.ai/bot/Test_Id", name: "A & B", summary: "<b>hello</b>", summary_zh: "早上好" };
  const { pages } = browsePages([entry]);
  const html = pages.get("inbox-calendar.html");
  assert.match(html, /A &amp; B/);
  assert.match(html, /&lt;b&gt;hello&lt;\/b&gt;/);
  assert.match(html, /早上好/);
  assert.match(html, /featured · unverified/);
  assert.doesNotMatch(html, /rel="(?:next|prev)"/);
  assert.throws(() => browsePages([entry, entry]), /duplicate/);
  assert.throws(() => browsePages([{ ...entry, category: ".." }]), /category/);
  assert.throws(() => browsePages([{ ...entry, import: "https:\/\/example.org" }]), /Invalid/);
  assert.throws(() => browsePages([{ ...entry, name: "猫".repeat(130_000) }]), /byte budget/);
  const tooMany = Array.from({ length: 25_601 }, (_, n) => ({ ...entry, import: entry.import + n }));
  assert.throws(() => browsePages(tooMany), /count exceeds budget/);
});

test("static browse pages reject array-valued share URLs before coercion", () => {
  const entry = { category: "inbox-calendar", import: "https://x.ai/bot/Test_Id", name: "Example" };
  for (const value of [[entry.import], [[entry.import]]]) {
    assert.throws(() => browsePages([{ ...entry, import: value }]), /Invalid/);
    assert.throws(() => browsePages([entry, { ...entry, import: value }]), /Invalid|duplicate/);
  }
  assert.ok(browsePages([entry]).pages.has("inbox-calendar.html"));
});
