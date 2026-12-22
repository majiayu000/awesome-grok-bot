import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Run the catalog's own filters, pagination and event handlers, stopping before
// boot so the tests never request the index or open a share.
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>"));
const start = script.indexOf("const I18N =");
const end = script.indexOf("async function boot()");
assert.ok(start >= 0 && end > start);
const code = script.slice(start, end);
const entry = (slug, shelf = "raw", category = "coding-shipping") => ({ slug, name: slug, shelf, category });
const rows = (n) => Array.from({ length: n }, (_, i) => entry("item-" + String(i).padStart(3, "0")));

function catalog(input, controls = { offsetHeight: 80, position: "sticky" }) {
  const fields = new Map();
  for (const [, id] of page.matchAll(/ id="([^"]+)"/g)) {
    fields.set(id, {
      value: "", style: {}, focus() {}, scrollIntoView() {}, setAttribute() {},
      addEventListener(type, handler) { this[type] = handler; },
    });
  }
  const $ = (id) => fields.get(id);
  runInNewContext(code + "\ndata = {}; entries = input; cardHTML = e => e.slug + '\\n'; wire(); applyI18n();", {
    input, navigator: { language: "en" }, setTimeout: (fn) => fn(), clearTimeout() {},
    document: { getElementById: $, documentElement: {}, querySelector: () => controls },
    getComputedStyle: (element) => ({ position: element.position }),
  });
  const list = (id = "allGrid") => $(id).innerHTML.split("\n").filter(Boolean);
  const change = (id, value) => {
    $(id).value = value;
    $(id)[id === "q" ? "input" : "change"]();
  };
  return { $, list, change };
}

test("paging reserves space only for pinned controls and adapts after resize", () => {
  const controls = { offsetHeight: 280, position: "static" };
  const { $, list } = catalog(rows(401), controls);
  $("nextBottom").click();
  assert.equal($("allTitle").style.scrollMarginTop, "12px");
  assert.equal(list()[0], "item-200");
  controls.position = "sticky";
  controls.offsetHeight = 80;
  $("nextTop").click();
  assert.equal($("allTitle").style.scrollMarginTop, "92px");
  assert.equal(list()[0], "item-400");
  controls.position = "static";
  $("prevTop").click();
  assert.equal($("allTitle").style.scrollMarginTop, "12px");
  assert.equal(list()[0], "item-200");
});

test("a large category can be traversed in both directions without gaps or repeated shares", () => {
  const matches = [...rows(402), entry("a", "aka"), entry("b", "aka"), entry("door", "studio-door")];
  const { $, list, change } = catalog([...matches, entry("other", "raw", "finance-ops")]);
  change("category", "coding-shipping");
  assert.equal($("prevTop").disabled, true);
  assert.equal($("pagesBottom").hidden, false);
  const first = list();
  assert.deepEqual(first, ["door", ...rows(198).map((e) => e.slug), "a"]);
  $("nextBottom").click();
  const middle = list();
  assert.equal(middle.length, 200);
  assert.equal(middle.at(-1), "b");
  assert.equal($("positionTop").textContent, "2 / 3");
  $("nextTop").click();
  assert.equal($("nextBottom").disabled, true);
  assert.equal($("positionBottom").textContent, "3 / 3");
  assert.equal(list().length, 5);
  assert.deepEqual([...first, ...middle, ...list()].sort(), matches.map((e) => e.slug).sort());
  $("prevBottom").click();
  assert.deepEqual(list(), middle);
  $("prevTop").click();
  assert.deepEqual(list(), first);
});

test("language retains the page; query, category, shelf and Clear reset it", () => {
  const { $, list, change } = catalog([...rows(404), entry("pick", "featured")]);
  $("nextTop").click();
  $("langZh").click();
  assert.equal($("positionTop").textContent, "2 / 3");
  assert.equal($("prevBottom").textContent, "上一页");
  assert.equal($("nextTop").textContent, "下一页");
  change("category", "coding-shipping");
  assert.equal(list()[0], "pick");
  $("nextTop").click();
  change("shelf", "raw");
  assert.equal(list()[0], "item-000");
  $("nextTop").click();
  change("q", "item");
  assert.equal(list()[0], "item-000");
  $("nextTop").click();
  change("q", "absent");
  assert.equal($("empty").hidden, false);
  assert.equal($("pagesBottom").hidden, true);
  $("clearBtn").click();
  assert.deepEqual(list("featuredGrid"), ["pick"]);
  $("nextTop").click();
  $("clearBtn").click();
  assert.equal(list()[0], "item-000");
});

test("200 grid items need no pager; highlights do not inflate the page count", () => {
  const { $, list } = catalog([...rows(200), entry("pick", "featured"), entry("door", "studio-door")]);
  assert.equal($("pagesTop").hidden, true);
  assert.equal($("pagesBottom").hidden, true);
  assert.equal(list().length, 200);
  assert.deepEqual(list("featuredGrid"), ["pick"]);
  assert.deepEqual(list("doorsGrid"), ["door"]);
});

test("editing only outer search whitespace keeps the same page and raw input", () => {
  const { $, list, change } = catalog([...rows(403), entry("pick", "featured"), entry("door", "studio-door")]);
  for (const [query, padded] of [["", " "], ["item", "\u3000item\u00a0"]]) {
    $("clearBtn").click();
    change("q", query);
    $("nextTop").click();
    $("nextBottom").click();
    const wanted = list();
    change("q", padded);
    assert.equal($("q").value, padded);
    assert.equal($("positionTop").textContent, "3 / 3");
    assert.equal($("positionBottom").textContent, "3 / 3");
    assert.deepEqual(list(), wanted);
    change("q", query);
    assert.deepEqual(list(), wanted);
    $("clearBtn").click();
    assert.equal($("positionTop").textContent, "1 / 3");
  }
});

test("identity still distinguishes case and inner spaces even with surrounding whitespace", () => {
  const { $, change } = catalog(rows(402).map((e) => ({ ...e, summary: "one two and one  two" })));
  for (const [from, to] of [["item", "ITEM"], ["one two", "one  two"]]) {
    change("q", from);
    $("nextBottom").click();
    assert.equal($("positionTop").textContent, "2 / 3");
    change("q", " " + to + " ");
    assert.equal($("positionTop").textContent, "1 / 3");
  }
});
