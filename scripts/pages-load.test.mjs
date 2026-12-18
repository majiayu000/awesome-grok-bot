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
      set innerHTML(value) {
        this.markup = value;
        this.textContent = value.replace(/<[^>]+>/g, "");
        if (id === "category" || id === "shelf") {
          this.options = Array.from(value.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g),
            ([, value, text]) => ({ value, text: text.replaceAll("&amp;", "&"), disabled: false }));
        }
      },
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

test("category and shelf choices exclude empty combinations, not failed text searches", async () => {
  const rows = [
    { slug: "bill", name: "Bill", category: "finance-ops", shelf: "featured" },
    { slug: "code", name: "Code", category: "coding-shipping", shelf: "raw" },
  ];
  const { $, requests } = openPage();
  const disabled = (id, value) => $(id).options.find(o => o.value === value).disabled;
  requests[0].resolve({ ok: true, json: async () => ({ count: rows.length, entries: rows }) });
  await tick();
  assert.equal(disabled("shelf", "solid"), true);
  assert.equal(disabled("shelf", "featured"), false);
  $("category").value = "coding-shipping";
  $("category").fire("change");
  assert.equal(disabled("shelf", "featured"), true);
  assert.equal(disabled("shelf", "raw"), false);
  $("langZh").fire();
  assert.equal($("category").value, "coding-shipping");
  assert.equal(disabled("shelf", "featured"), true);
  $("clearBtn").fire();
  assert.equal(disabled("shelf", "featured"), false);
  $("shelf").value = "featured";
  $("shelf").fire("change");
  assert.equal(disabled("category", "coding-shipping"), true);
  assert.equal(disabled("category", "finance-ops"), false);
  $("q").value = "not in either record";
  $("q").fire("input");
  assert.equal($("empty").hidden, false);
  assert.equal(disabled("category", "finance-ops"), false);
  for (const id of ["category", "shelf"]) assert.equal(disabled(id, ""), false);
  $("clearBtn").fire();
  assert.equal(disabled("category", "coding-shipping"), false);
});

test("a partial index cannot establish that a choice is empty", async () => {
  const { $, requests } = openPage();
  requests[0].resolve({ ok: true, json: async () => ({
    count: 2, entries: [{ slug: "one", name: "One", category: "finance-ops", shelf: "raw" }],
  }) });
  await tick();
  for (const id of ["category", "shelf"]) {
    assert.ok($(id).options.length > 1);
    assert.ok($(id).options.every(o => !o.disabled));
  }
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
