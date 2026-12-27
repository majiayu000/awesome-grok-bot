import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Exercise the actual filter and render functions, without booting the page,
// fetching the catalog or loading any third-party links.
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>"));
const start = script.indexOf("function filterEntries()");
const end = script.indexOf("function wire()");
assert.ok(start >= 0 && end > start, "expected the catalog rendering functions");
const code = script.slice(start, end);
const entry = (slug, shelf, category = "personal-admin") => ({ slug, name: slug, shelf, category });

function display(entries) {
  const fields = {};
  const $ = (id) => fields[id] ??= {};
  const t = () => ({ showing: (n, total) => n + "/" + total, truncated: (s) => " " + s });
  const render = runInNewContext(code + "\nrender", {
    data: {}, entries, $, t, STATUS_BY_LABEL: new Map(), SHELF_BY_LABEL: new Map(), CATEGORY_BY_LABEL: new Map(), SHELF_RANK: {}, cardHTML: (e) => e.slug + "\n",
  });
  return (shelf = "", category = "", q = "") => {
    $("shelf").value = shelf;
    $("category").value = category;
    $("q").value = q;
    render();
    const grid = (name) => $(name + "Grid").innerHTML.split("\n").filter(Boolean);
    assert.equal($("featuredBlock").hidden, !grid("featured").length);
    assert.equal($("doorsBlock").hidden, !grid("doors").length);
    const cards = [...grid("featured"), ...grid("doors"), ...grid("all")];
    assert.equal(new Set(cards).size, cards.length, "a share appears in multiple grids");
    return { featured: grid("featured"), doors: grid("doors"), all: grid("all"), stats: $("stats").textContent };
  };
}

test("catalog card titles and actions can reflow while keeping existing links", () => {
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  assert.match(css, /\.card\s*\{[^}]*min-inline-size:\s*0\s*;/);
  assert.match(css, /\.card\s*\{[^}]*overflow-wrap:\s*anywhere\s*;/);
  assert.match(css, /\.card-top\s*\{[^}]*flex-wrap:\s*wrap\s*;/);
  assert.match(css, /\.actions\s*\{[^}]*flex-wrap:\s*wrap\s*;/);
  const first = page.slice(page.indexOf('<!-- generated:featured-start -->'), page.indexOf('<!-- generated:featured-end -->'));
  if (first.includes("<article")) {
    assert.match(first, /<article class="card featured">/);
    assert.match(first, /<div class="card-top">/);
    assert.match(first, /<div class="actions">/);
  }
  assert.match(script, /<h3 class="name" dir="auto"><a href=/);
  assert.match(script, /<div class="actions">/);
});

test("selecting Featured shows each share once; clearing restores both highlights", () => {
  const view = display([entry("beta", "featured"), entry("alpha", "featured", "finance-ops"),
    entry("desk", "studio-door"), entry("extra", "raw")]);
  const start = view();
  assert.deepEqual(start, { featured: ["beta", "alpha"], doors: ["desk"], all: ["extra"], stats: "4/4" });
  assert.deepEqual(view("featured"), { featured: [], doors: [], all: ["alpha", "beta"], stats: "2/4" });
  assert.deepEqual(view("featured", "finance-ops").all, ["alpha"]);
  assert.deepEqual(view("featured", "", " BETA ").all, ["beta"]);
  assert.deepEqual(view("studio-door").all, ["desk"]);
  assert.deepEqual(view("", "", "  "), start);
});

test("a selected shelf respects the result cap and reports the hidden remainder", () => {
  const view = display(Array.from({ length: 201 }, (_, i) => entry("pick-" + i, "featured")));
  const filtered = view("featured");
  assert.equal(filtered.all.length, 200);
  assert.match(filtered.stats, /featured 200\/201/);
  assert.equal(view().featured.length, 201);
});
