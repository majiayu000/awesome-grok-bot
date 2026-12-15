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
function openPage(language = "en", clock = {}) {
  const elements = new Map();
  for (const [, id, rest] of page.matchAll(/ id="([^"]+)"([^>]*)>/g)) {
    const events = new Map();
    elements.set(id, {
      value: "", hidden: /\bhidden\b/.test(rest), style: {}, attributes: {}, setAttribute(k, v) { this.attributes[k] = v; }, focus() {},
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
    clearTimeout() {}, setTimeout(fn) { fn(); }, ...clock,
  }, { timeout: 1000 });
  return { $, requests, controls, errors };
}

test("the filter group can bypass the guide and focus the latest result count", async () => {
  const controlsHtml = page.slice(page.indexOf('class="controls"'), page.indexOf('id="getting-started"'));
  assert.match(controlsHtml, /<button type="button"[^>]*id="jumpResults" aria-controls="stats">/);
  assert.match(controlsHtml, /<div class="filter-actions">\s*<button[^>]+id="clearBtn">Clear<\/button>\s*<button[^>]+id="jumpResults"/);
  assert.match(page, /\.filter-actions\s*\{[^}]*flex-wrap:\s*wrap/);
  let callback = null;
  const { $, requests, controls } = openPage("en", {
    setTimeout(fn) { callback = fn; return 1; },
    clearTimeout(id) { if (id === 1) callback = null; },
  });
  assert.equal($("stats").attributes.tabindex, "-1");
  const events = [];
  controls.offsetHeight = 90;
  $("stats").focus = (options) => events.push(["focus", options.preventScroll, $("stats").textContent]);
  $("stats").scrollIntoView = (options) => events.push(["scroll", options.block]);
  $("jumpResults").fire();
  assert.equal(controls.hidden, true);
  assert.deepEqual(events, []);
  const entries = ["alpha", "beta"].map((name) => ({ name, slug: name, shelf: "raw", category: "finance-ops" }));
  requests[0].resolve({ ok: true, json: async () => ({ count: 2, entries }) });
  await tick();
  assert.equal($("jumpResults").textContent, "Jump to results");
  $("q").value = "beta";
  $("q").fire("input");
  assert.equal(typeof callback, "function");
  assert.deepEqual(events, []);
  $("jumpResults").fire();
  assert.equal(callback, null);
  assert.deepEqual(events, [["focus", true, "Matches: 1 / 2"], ["scroll", "start"]]);
  assert.equal($("stats").style.scrollMarginTop, "102px");
  assert.match($("allGrid").innerHTML, /beta/);
  assert.doesNotMatch($("allGrid").innerHTML, /alpha/);
  $("langZh").fire();
  assert.equal($("jumpResults").textContent, "跳到结果");
  $("q").value = "not found";
  $("q").fire("input");
  callback();
  controls.offsetHeight = 210;
  $("jumpResults").fire();
  assert.equal($("empty").hidden, false);
  assert.deepEqual(events.slice(2), [["focus", true, "匹配 0 / 2"], ["scroll", "start"]]);
  assert.equal($("stats").style.scrollMarginTop, "222px");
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
