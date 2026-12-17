import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const start = page.lastIndexOf("<script>");
const end = page.lastIndexOf("</script>");
assert.ok(start >= 0 && end > start);
const script = page.slice(start + "<script>".length, end);
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Exercise the actual boot, language buttons and filters without opening a share.
function openPage(language = "en") {
  const elements = new Map();
  for (const [, id, rest] of page.matchAll(/ id="([^"]+)"([^>]*)>/g)) {
    const events = new Map();
    elements.set(id, {
      value: "", hidden: /\bhidden\b/.test(rest), style: {}, setAttribute() {}, focus() {},
      set innerHTML(value) { this.markup = value; this.textContent = value.replace(/<[^>]+>/g, ""); },
      get innerHTML() { return this.markup; },
      addEventListener(type, listener) {
        assert.ok(!events.has(type), "duplicate listener on " + id);
        events.set(type, listener);
      },
      fire(type = "click") { events.get(type)(); },
    });
  }
  const $ = (id) => elements.get(id);
  const controls = { hidden: true };
  $("allGrid").innerHTML = "static catalog";
  const requests = [];
  const errors = [];
  runInNewContext(script, {
    navigator: { language }, console: { error: (err) => errors.push(err) },
    document: { documentElement: {}, getElementById: $, querySelector: () => controls },
    fetch: (url, options) => new Promise((resolve, reject) => {
      requests.push({ url, options, resolve, reject });
    }),
    clearTimeout() {}, setTimeout(fn) { fn(); },
  }, { timeout: 1000 });
  return { $, requests, controls, errors };
}

test("catalog text chooses its direction independently of the interface and byline", async () => {
  const { $, requests, errors } = openPage();
  const entries = [{
    name: "راصد", slug: "rased", summary: "מציאון (מחיר + משלוח).", summary_zh: "按真实到手成本比价。",
    author: "דניאל & Co", shelf: "raw", category: "finance-ops", verified: false,
    import: "https://example.invalid/demo",
  }];
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const markup = () => $("allGrid").innerHTML;
  assert.match(markup(), /<h3 class="name" dir="auto"><a [^>]+>راصد<\/a><\/h3>/);
  assert.match(markup(), /<p class="summary" dir="auto">מציאון \(מחיר \+ משלוח\)\.<\/p>/);
  assert.match(markup(), /by <bdi dir="auto">דניאל &amp; Co<\/bdi>/);
  $("langZh").fire();
  assert.match(markup(), /<p class="summary" dir="auto">按真实到手成本比价。<\/p>/);
  assert.match(markup(), /作者 <bdi dir="auto">דניאל &amp; Co<\/bdi>/);
  $("q").value = "דניאל";
  $("q").fire("input");
  assert.match(markup(), />راصد<\/a>/);
  assert.equal(errors.length, 0);
  assert.equal(requests.length, 1);
});

test("a failed request stays failed in both languages and preserves the static catalog", async () => {
  const { $, requests, controls } = openPage();
  requests[0].resolve({ ok: false, status: 503 });
  await tick();
  assert.match($("stats").textContent, /Failed/);
  $("langZh").fire();
  assert.match($("stats").textContent, /无法加载/);
  $("langEn").fire();
  assert.match($("stats").textContent, /Failed/);
  assert.equal(controls.hidden, true);
  assert.equal($("allGrid").innerHTML, "static catalog");
  assert.equal(requests.length, 1);
});

test("retry is explicit, single-flight and restores filtering without re-binding listeners", async () => {
  const { $, requests, controls, errors } = openPage("zh-CN");
  requests[0].reject(new Error("offline"));
  await tick();
  assert.equal($("retryBtn").hidden, false);
  assert.match($("retryBtn").textContent, /重试/);
  $("retryBtn").fire();
  $("retryBtn").fire();
  $("langEn").fire();
  assert.equal(requests.length, 2);
  assert.equal($("retryBtn").hidden, true);
  assert.match($("stats").textContent, /Loading/);
  assert.equal(requests[1].url, "catalog-index.json");
  assert.equal(requests[1].options.cache, "no-cache");
  requests[1].resolve({ ok: true, json: async () => { throw new SyntaxError("invalid JSON"); } });
  await tick();
  assert.equal($("retryBtn").hidden, false);
  assert.match($("retryBtn").textContent, /Retry/);
  assert.equal($("allGrid").innerHTML, "static catalog");
  $("retryBtn").fire();
  const entries = ["alpha", "beta"].map((name) => ({ name, slug: name, shelf: "raw", category: "finance-ops" }));
  requests[2].resolve({ ok: true, json: async () => ({ entries }) });
  await tick();
  assert.equal(errors.length, 2);
  assert.equal(controls.hidden, false);
  assert.equal($("retryBtn").hidden, true);
  assert.equal($("count").textContent, "2");
  $("q").value = "beta";
  $("q").fire("input");
  assert.match($("allGrid").innerHTML, /beta/);
  assert.doesNotMatch($("allGrid").innerHTML, /alpha/);
  assert.equal(requests.length, 3);
});

test("invalid entries cannot erase the static fallback; a valid empty array can", async () => {
  const { $, requests, controls } = openPage();
  for (const invalid of [{}, { entries: {} }]) {
    requests.at(-1).resolve({ ok: true, json: async () => invalid });
    await tick();
    assert.equal($("allGrid").innerHTML, "static catalog");
    assert.equal(controls.hidden, true);
    $("langZh").fire();
    assert.match($("stats").textContent, /无法加载/);
    $("retryBtn").fire();
  }
  requests[2].resolve({ ok: true, json: async () => ({ entries: [] }) });
  await tick();
  assert.equal(controls.hidden, false);
  assert.equal($("empty").hidden, false);
  assert.equal($("retryBtn").hidden, true);
  assert.equal($("allGrid").innerHTML, "");
});

test("same name and byline keep distinct catalog IDs across filtering and language changes", async () => {
  const { $, requests, errors } = openPage();
  const base = { name: "Studio", author: "Alex", category: "finance-ops", shelf: "raw",
    summary: "Weekly digest", summary_zh: "每周摘要", verified: false };
  const entries = [
    { ...base, slug: "studio", import: "#one" },
    { ...base, slug: "studio-2", import: "#two" },
    { ...base, slug: "studio-3", import: "#three", author: "Robin" },
    { ...base, slug: "notes", import: "#four", name: "Notes" },
  ];
  requests[0].resolve({ ok: true, json: async () => ({ count: 4, entries }) });
  await tick();
  assert.deepEqual(errors, []);
  const grid = () => $("allGrid").innerHTML;
  assert.equal(grid().match(/Catalog ID:/g)?.length, 2);
  assert.match(grid(), /Catalog ID: <code dir="ltr">studio<\/code>/);
  assert.match(grid(), /Catalog ID: <code dir="ltr">studio-2<\/code>/);
  assert.doesNotMatch(grid(), /<code dir="ltr">(?:studio-3|notes)<\/code>/);
  $("q").value = "studio-2";
  $("q").fire("input");
  assert.equal(grid().match(/<article/g)?.length, 1);
  assert.match(grid(), /href="#two"/);
  assert.match(grid(), /Catalog ID: <code dir="ltr">studio-2<\/code>/);
  $("langZh").fire();
  assert.match(grid(), /目录标识: <code dir="ltr">studio-2<\/code>/);
  assert.doesNotMatch(grid(), /Catalog ID:/);
  $("clearBtn").fire();
  assert.equal(grid().match(/目录标识:/g)?.length, 2);
  assert.equal(requests.length, 1);
});
