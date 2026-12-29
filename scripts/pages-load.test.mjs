import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { browsePages } from "./browse-pages.mjs";

const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const start = page.lastIndexOf("<script>");
const end = page.lastIndexOf("</script>");
assert.ok(start >= 0 && end > start);
const script = page.slice(start + "<script>".length, end);
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Exercise the actual boot, language buttons and filters without opening a share.
function openPage(language = "en", clock = {}) {
  const elements = new Map();
  const document = { documentElement: {}, activeElement: null, getElementById: (id) => elements.get(id), querySelector: () => controls };
  for (const [, id, rest] of page.matchAll(/ id="([^"]+)"([^>]*)>/g)) {
    const events = new Map();
    elements.set(id, {
      value: "", hidden: /\bhidden\b/.test(rest), style: {}, attributes: {}, setAttribute(k, v) { this.attributes[k] = v; }, focus() { document.activeElement = this; },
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
  const controls = {
    hidden: true,
    reserved: /<div class="controls"[^>]*\bdata-reserve\b/.test(page),
    removeAttribute(name) { if (name === "data-reserve") this.reserved = false; },
  };
  $("allGrid").innerHTML = "static catalog";
  const requests = [];
  const errors = [];
  runInNewContext(script, {
    navigator: { language }, console: { error: (err) => errors.push(err) },
    document,
    fetch: (url, options) => new Promise((resolve, reject) => {
      requests.push({ url, options, resolve, reject });
    }),
    getComputedStyle: () => ({ position: "sticky" }),
    clearTimeout() {}, setTimeout(fn) { fn(); }, ...clock,
  }, { timeout: 1000 });
  return { $, requests, controls, errors, document };
}

test("a match in the other language stays visible without duplicating ordinary results", async () => {
  const { $, requests } = openPage();
  const entries = [{
    name: "Planner", slug: "planner", category: "finance-ops", shelf: "raw", verified: false,
    summary: "Compare <receipts> & invoices", summary_zh: "核对<收据>与发票 Planner",
  }];
  requests[0].resolve({ ok: true, json: async () => ({ count: 1, entries }) });
  await tick();
  const grid = () => $("allGrid").innerHTML;
  const search = (value) => { $("q").value = value; $("q").fire("input"); };
  assert.doesNotMatch(grid(), /matched-summary/);
  search(" 收据 ");
  assert.match(grid(), /Compare &lt;receipts&gt; &amp; invoices/);
  assert.match(grid(), /matched-summary" dir="auto" lang="zh-CN">核对&lt;收据&gt;与发票 Planner/);
  $("langZh").fire();
  assert.doesNotMatch(grid(), /matched-summary/);
  search("RECEIPTS");
  assert.match(grid(), /matched-summary" dir="auto" lang="en">Compare &lt;receipts&gt; &amp; invoices/);
  assert.match(grid(), /核对&lt;收据&gt;与发票 Planner/);
  $("langEn").fire();
  search("planner");
  assert.doesNotMatch(grid(), /matched-summary/);
  $("clearBtn").fire();
  assert.doesNotMatch(grid(), /matched-summary/);
  assert.equal(requests.length, 1);
});

for (const phase of ["headers", "body"]) {
  test("a stalled catalog request (" + phase + ") exposes Retry without replacing the static catalog", async () => {
    const deadlines = [];
    const { $, controls, requests } = openPage("en", {
      AbortSignal: { timeout(ms) {
        const controller = new AbortController();
        deadlines.push({ ms, controller });
        return controller.signal;
      } },
    });
    const first = requests[0];
    let reject = first.reject;
    if (phase === "body") {
      first.resolve({ ok: true, json: () => new Promise((_, fail) => { reject = fail; }) });
      await tick();
    }
    // Model Fetch rejecting the outstanding headers or body read on abort.
    const signal = first.options.signal;
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    deadlines[0]?.controller.abort();
    await tick();
    assert.equal($("retryBtn").hidden, false, phase);
    assert.equal(controls.hidden, true);
    assert.equal($("allGrid").innerHTML, "static catalog");
    assert.equal(deadlines[0].ms, 120_000);
    $("retryBtn").fire();
    $("retryBtn").fire();
    assert.equal(requests.length, 2);
    assert.notEqual(requests[1].options.signal, signal);
    requests[1].resolve({ ok: true, json: async () => ({ count: 0, entries: [] }) });
    await tick();
    assert.equal(controls.hidden, false);
    assert.equal($("retryBtn").hidden, true);
  });
}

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

test("the search header never displays an impossible snapshot day", async () => {
  for (const [generated, shown] of [
    ["2026-02-29", "—"], ["2026-04-31", "—"], ["2026-13-01", "—"],
    [["2000-02-29"], "—"], ["2000-02-29", "2000-02-29"],
  ]) {
    const { $, requests, controls } = openPage("zh-CN");
    requests[0].resolve({ ok: true, json: async () => ({ generated, count: 0, entries: [] }) });
    await tick();
    assert.equal(controls.hidden, false);
    assert.equal($("snapshotDate").textContent, shown);
    $("langEn").fire();
    assert.equal($("snapshotDate").textContent, shown);
  }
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

test("an impossible listed count preserves the snapshot until a valid retry", async () => {
  const entries = ["Alpha", "Beta"].map((name) => ({ name, slug: name, shelf: "raw", category: "personal-admin" }));
  for (const count of [-1, 1, 2.5, "2", false, {}, Number.MAX_SAFE_INTEGER + 1]) {
    const { $, requests, controls } = openPage();
    $("count").textContent = "47";
    requests[0].resolve({ ok: true, json: async () => ({ count, entries }) });
    await tick();
    assert.equal($("count").textContent, "47", String(count));
    assert.equal($("allGrid").innerHTML, "static catalog");
    assert.equal(controls.hidden, true);
    assert.equal($("retryBtn").hidden, false);
    $("retryBtn").fire();
    requests[1].resolve({ ok: true, json: async () => ({ count: 3, entries }) });
    await tick();
    assert.equal(controls.hidden, false);
    assert.equal($("count").textContent, "3");
    assert.match($("stats").textContent, /Searched 2 of 3/);
  }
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

test("a complete hyphenated tag can be searched as a phrase without rewriting names or links", async () => {
  const { $, requests, errors } = openPage();
  const entries = [
    ["first", "Patch helper", ["Code-Review"], "raw"],
    ["second", "Code Review Guide", [], "featured"],
    ["third", "Code-Review Sidebar", ["code-reviewer"], "raw"],
    ["fourth", "Staff helper", ["chief-of-staff"], "raw"],
    ["fifth", "Ignore", ["code-review-guide"], "raw"],
  ].map(([slug, name, tags, shelf]) => ({
    slug, name, tags, shelf, category: "coding-shipping", import: "https://x.ai/bot/" + slug,
    verified: false,
  }));
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (query) => {
    $("q").value = query;
    $("q").fire("input");
    return $("allGrid").textContent;
  };
  const phrase = search("code review");
  assert.match(phrase, /Patch helper/);
  assert.match(phrase, /Code Review Guide/);
  assert.doesNotMatch(phrase, /Sidebar|Ignore/);
  assert.match(search("  CODE   ReView "), /Patch helper/);
  assert.match(search("CHIEF OF STAFF"), /Staff helper/);
  assert.equal(search("chief of"), "");
  assert.equal(search("review code"), "");
  assert.match(search("code-review"), /Patch helper/);
  assert.equal(search("https://x.ai/bot/FIRST"), "");
  assert.match(search("https://x.ai/bot/first"), /Patch helper/);
  $("langZh").fire();
  $("shelf").value = "featured";
  $("shelf").fire("change");
  const filtered = search("code review");
  assert.match(filtered, /Code Review Guide/);
  assert.doesNotMatch(filtered, /Patch helper/);
  $("category").value = "personal-admin";
  $("category").fire("change");
  assert.equal($("allGrid").textContent, "");
  assert.equal(errors.length, 0);
  assert.equal(requests.length, 1);
});

test("a search phrase cannot be assembled across unrelated catalog fields", async () => {
  const { $, requests, errors } = openPage();
  const entries = [
    { slug: "noise", name: "Kitchen Notes", summary: "Collect recipes", tags: ["video", "tips"] },
    { slug: "actual", name: "Raw content guide", summary: "Publishing video in a hurry" },
    { slug: "extra", name: "Toolbox", summary_zh: "厨房笔记", author: "Alice" },
  ].map((row) => ({
    ...row, shelf: "raw", category: "content-publishing", verified: false,
    import: "https://x.ai/bot/" + row.slug,
  }));
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (query) => {
    $("q").value = query;
    $("q").fire("input");
    return $("allGrid").textContent;
  };
  const raw = search("RAW content");
  assert.match(raw, /Raw content guide/);
  assert.doesNotMatch(raw, /Kitchen Notes|Toolbox/);
  assert.doesNotMatch(search("publishing video"), /Kitchen Notes/);
  assert.match(search("publishing video"), /Raw content guide/);
  assert.equal(search("notes collect"), "");
  assert.equal(search("alice extra"), "");
  assert.match(search("video tips"), /Kitchen Notes/);
  $("langZh").fire();
  assert.equal(search("笔记 Alice"), "");
  assert.match(search("厨房笔记"), /Toolbox/);
  assert.match(search("content-publishing"), /Kitchen Notes/);
  assert.match(search("https://x.ai/bot/actual"), /Raw content guide/);
  $("shelf").value = "featured";
  assert.equal(search("raw content"), "");
  assert.equal(errors.length, 0);
  assert.equal(requests.length, 1);
});

test("keyboard X finds the 𝕏 mark in any searched text without relaxing share IDs", async () => {
  const { $, requests, errors } = openPage();
  const entries = [
    ["first", "𝕏 Lookalikes", "raw"], ["second", "X Lookalikes", "featured"],
    ["third", "Reel to 𝕏", "raw"], ["fourth", "Deepa𝕏", "raw"], ["fifth", "𝕏-Caliber", "raw"],
  ].map(([slug, name, shelf]) => ({
    slug, name, shelf, category: "personal-admin", import: "https://x.ai/bot/" + slug,
    author: "𝕏 Writers", tags: [], verified: false,
  }));
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (query) => {
    $("q").value = query;
    $("q").fire("input");
    return $("allGrid").textContent;
  };
  const both = search("  X LOOKALI  ");
  assert.match(both, /𝕏 Lookalikes/);
  assert.match(both, /X Lookalikes/);
  $("langZh").fire();
  $("shelf").value = "raw";
  $("shelf").fire("change");
  assert.match($("allGrid").textContent, /𝕏 Lookalikes/);
  assert.doesNotMatch($("allGrid").textContent, /X Lookalikes/);
  assert.match(search("reel to x"), /Reel to 𝕏/);
  assert.match(search("X-Caliber"), /𝕏-Caliber/);
  assert.match(search("DeepaX"), /Deepa𝕏/);
  assert.match(search("X Writers"), /Deepa𝕏/);
  assert.match(search("𝕏-caliber"), /𝕏-Caliber/);
  assert.equal(search("https://x.ai/bot/FIRST"), "");
  assert.match(search("https://x.ai/bot/first"), /𝕏 Lookalikes/);
  assert.equal(errors.length, 0);
  assert.equal(requests.length, 1);
});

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

test("category links survive a failed load, retry and paginated search results", async () => {
  const { $, requests, controls } = openPage();
  const home = page.slice(0, start);
  const links = (html) => [...html.matchAll(/href="(browse\/[^"]+)"/g)].map((m) => m[1]);
  const expected = links(home);
  assert.ok(expected.length > 0);
  // Seed the mock with the real fallback so moving links into allGrid fails on render.
  const grid = home.match(/<div class="grid" id="allGrid">([\s\S]*?)<\/div>/);
  assert.ok(grid);
  $("allGrid").innerHTML = grid[1];
  const nav = home.match(/<nav\b[^>]*aria-labelledby="browseTitle"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
  const checkLinks = () => assert.deepEqual(links(nav + $("allGrid").innerHTML), expected);
  requests[0].resolve({ ok: false, status: 503 });
  await tick();
  checkLinks();
  $("retryBtn").fire();
  const entries = Array.from({ length: 201 }, (_, i) => ({
    name: "Item " + i, slug: "item-" + i, shelf: "raw", category: "finance-ops", verified: false,
  }));
  requests[1].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  assert.equal(controls.hidden, false);
  checkLinks();
  $("langZh").fire();
  checkLinks();
  controls.offsetHeight = 0;
  $("allTitle").scrollIntoView = () => {};
  $("nextTop").fire();
  assert.equal($("positionTop").textContent, "2 / 2");
  checkLinks();
  $("q").value = "no such item";
  $("q").fire("input");
  assert.equal($("empty").hidden, false);
  checkLinks();
  assert.equal(requests.length, 2);
});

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

test("the footer keeps source links and localizes the community disclosure before and after loading", async () => {
  const footer = page.match(/<footer id="footer">([\s\S]*?)<\/footer>/)[1];
  assert.match(footer, /Not affiliated with or endorsed by xAI/);
  assert.deepEqual([...footer.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), [
    "https://github.com/majiayu000/awesome-grok-bot",
    "https://github.com/majiayu000/awesome-grok-bot/blob/main/docs/seo.md", "sitemap.xml",
  ]);
  const { $, requests } = openPage("zh-CN");
  assert.match($("footerDisclosure").textContent, /非官方.*与 xAI 无关联.*商标/);
  assert.match($("footerCatalog").textContent, /CC0/);
  assert.equal($("footerSitemap").textContent, "站点地图");
  requests[0].resolve({ ok: false, status: 503 });
  await tick();
  $("langEn").fire();
  assert.match($("footerDisclosure").textContent, /Not affiliated with or endorsed by xAI/);
  assert.equal($("footerSitemap").textContent, "Sitemap");
  $("retryBtn").fire();
  requests[1].resolve({ ok: true, json: async () => ({ count: 0, entries: [] }) });
  await tick();
  $("langZh").fire();
  assert.match($("footerDisclosure").textContent, /非官方.*与 xAI 无关联.*商标/);
  assert.equal($("footerSource").textContent, "来源：");
  assert.equal(requests.length, 2);
});

test("a failed load frees the initial search space through language changes and retries", async () => {
  const { $, requests, controls } = openPage();
  const reservesSpace = () => controls.hidden && (
    /\.js \.controls\[hidden\]\s*\{\s*display:\s*grid/.test(page) ||
    (controls.reserved && /\.js \.controls\[hidden\]\[data-reserve\]\s*\{\s*display:\s*grid/.test(page))
  );
  assert.match(page, /\.controls\[hidden\]\s*\{\s*display:\s*none/);
  assert.equal(reservesSpace(), true);
  requests[0].reject(new Error("offline"));
  await tick();
  assert.equal(controls.hidden, true);
  assert.equal(reservesSpace(), false);
  $("langZh").fire();
  $("retryBtn").fire();
  assert.equal(reservesSpace(), false);
  requests[1].resolve({ ok: false, status: 503 });
  await tick();
  assert.equal(reservesSpace(), false);
  assert.equal($("allGrid").innerHTML, "static catalog");
  $("retryBtn").fire();
  requests[2].resolve({ ok: true, json: async () => ({ entries: [] }) });
  await tick();
  assert.equal(controls.hidden, false);
  assert.equal($("retryBtn").hidden, true);
});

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

test("catalog search matches canonical Unicode spellings without folding accents or share IDs", async () => {
  const { $, requests, errors } = openPage();
  const entries = [
    { slug: "first", name: "Código.Gamer", summary_zh: "ボット整備", tags: ["résumé-guide", "équipe"] },
    { slug: "second", name: "Cafe\u0301 Desk", summary: "떡이" },
    { slug: "third", name: "Cafe Desk" },
  ].map((row) => ({
    ...row, shelf: "raw", category: "personal-admin", verified: false, import: "https://x.ai/bot/" + row.slug,
  }));
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (q) => {
    $("q").value = q;
    $("q").fire("input");
    return $("allGrid").innerHTML;
  };
  assert.match(search("CÓDIGO.GAMER".normalize("NFD")), /Código\.Gamer/);
  assert.match(search("ボット整備".normalize("NFD")), /matched-summary[^>]*>ボット整備/);
  assert.match(search("떡이".normalize("NFD")), /Cafe\u0301 Desk/);
  assert.doesNotMatch(search("Café Desk"), /third/);
  assert.match(search("Café Desk"), /Cafe\u0301 Desk/);
  assert.doesNotMatch(search("Cafe Desk"), /second/);
  assert.match(search("résumé guide".normalize("NFD")), /Código\.Gamer/);
  assert.match(search("équipe résumé guide".normalize("NFD")), /Código\.Gamer/);
  assert.equal(search("https://x.ai/bot/FIRST"), "");
  assert.match(search("https://x.ai/bot/first"), /Código\.Gamer/);
  assert.deepEqual(errors, []);
  assert.equal(requests.length, 1);
});

test("an unusable row preserves the whole static snapshot until a valid retry", async () => {
  const { $, requests, controls } = openPage();
  const row = (i) => ({
    name: "Desk " + String(i).padStart(3, "0"), slug: "desk-" + i, tags: [],
    category: "personal-admin", shelf: "raw", verified: false,
  });
  const rows = Array.from({ length: 201 }, (_, i) => row(i));
  for (const id of ["count", "verified", "snapshotDate"]) $(id).textContent = "static " + id;
  for (const id of ["featuredGrid", "doorsGrid"]) $(id).innerHTML = "static " + id;
  for (const id of ["featuredBlock", "doorsBlock"]) $(id).hidden = false;

  // A broken first card used to replace counts and remove both highlights
  // before throwing. A broken card beyond page one could survive boot.
  for (const [i, bad] of [[0, { tags: "notes" }], [200, { tags: "notes" }], [200, { tags: ["notes", 2] }], [0, { name: 7 }]]) {
    const entries = rows.map((entry, n) => n === i ? { ...entry, ...bad } : entry);
    requests.at(-1).resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
    await tick();
    assert.equal(controls.hidden, true);
    assert.match($("stats").textContent, /Failed/);
    for (const id of ["count", "verified", "snapshotDate"]) assert.equal($(id).textContent, "static " + id);
    for (const id of ["featuredGrid", "doorsGrid"]) assert.equal($(id).innerHTML, "static " + id);
    for (const id of ["featuredBlock", "doorsBlock"]) assert.equal($(id).hidden, false);
    assert.equal($("allGrid").innerHTML, "static catalog");
    assert.equal($("retryBtn").hidden, false);
    $("retryBtn").fire();
  }

  requests.at(-1).resolve({ ok: true, json: async () => ({ count: 1, entries: [row(1)] }) });
  await tick();
  assert.equal(controls.hidden, false);
  assert.equal($("retryBtn").hidden, true);
  assert.equal($("count").textContent, "1");
  assert.match($("allGrid").textContent, /Desk 001/);
});

test("searching a bilingual shelf badge finds the shelf in either language and keeps text hits", async () => {
  const { $, requests, errors } = openPage("zh-CN");
  const entries = [
    { name: "Pinned pick", slug: "pick", shelf: "featured", category: "coding-shipping" },
    { name: "Studio desk", slug: "door", shelf: "studio-door", category: "personal-admin" },
    { name: "精选专栏", slug: "column", shelf: "raw", category: "personal-admin" },
  ];
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const badge = (grid) => $(grid).innerHTML.match(/<span class="tag shelf-[^"]+">([^<]+)<\/span>/)[1];
  const [featured, studio] = [badge("featuredGrid"), badge("doorsGrid")];
  const search = (q) => {
    $("q").value = q;
    $("q").fire("input");
    return $("allGrid").textContent;
  };
  assert.match(search(featured), /Pinned pick/);
  assert.match(search(studio), /Studio desk/);
  assert.match(search("工作室门"), /Studio desk/);
  $("langEn").fire();
  assert.match($("allGrid").textContent, /Studio desk/);
  assert.match(search("  FEATURED   精选 "), /Pinned pick/);
  const picks = search("精选");
  assert.match(picks, /Pinned pick/);
  assert.match(picks, /精选专栏/);
  assert.doesNotMatch(picks, /Studio desk/);
  assert.doesNotMatch(search("工作室"), /Studio desk/);
  $("category").value = "personal-admin";
  $("category").fire("change");
  assert.doesNotMatch(search(featured), /Pinned pick/);
  $("shelf").value = "raw";
  $("shelf").fire("change");
  assert.equal(search(studio), "");
  assert.deepEqual(errors, []);
  assert.equal(requests.length, 1);
});

test("keyboard retry restores focus to the next useful control without taking it back from the reader", async () => {
  const { $, requests, document } = openPage();
  const fail = () => requests.at(-1).resolve({ ok: false, status: 503 });
  const succeed = () => requests.at(-1).resolve({ ok: true, json: async () => ({ count: 0, entries: [] }) });
  const retry = $("retryBtn");
  const search = $("q");
  const status = $("stats");

  $("langEn").focus();
  fail();
  await tick();
  assert.equal(document.activeElement, $("langEn"), "initial load must not move focus");

  retry.focus();
  retry.fire();
  assert.equal(document.activeElement, status, "move off Retry before hiding it");
  fail();
  await tick();
  assert.equal(document.activeElement, retry, "failed retry offers the same action again");

  retry.fire();
  $("langZh").focus();
  fail();
  await tick();
  assert.equal(document.activeElement, $("langZh"), "do not steal focus after a failed request");

  retry.focus();
  retry.fire();
  succeed();
  await tick();
  assert.equal(document.activeElement, search, "successful retry returns the reader to the search field");

  const other = openPage();
  other.requests[0].resolve({ ok: false });
  await tick();
  other.$("retryBtn").focus();
  other.$("retryBtn").fire();
  other.$("langEn").focus();
  other.requests[1].resolve({ ok: true, json: async () => ({ entries: [] }) });
  await tick();
  assert.equal(other.document.activeElement, other.$("langEn"), "do not steal focus after a successful request");
});

test("the category names on the static browse links work in either search language", async () => {
  const { $, requests } = openPage("zh-CN");
  const entries = [
    { name: "Handoff desk", slug: "desk", category: "teams-handoffs", shelf: "featured" },
    { name: "团队与交接指南", slug: "guide", category: "personal-admin", shelf: "raw" },
    { name: "Unrelated", slug: "other", category: "personal-admin", shelf: "raw" },
  ];
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const options = () => $("category").options.filter(o => o.value);
  // Use the names a visitor sees in the generated category navigation.
  const { links } = browsePages(options().map(({ value }) => ({
    category: value, import: "https://x.ai/bot/" + value, name: "Fixture",
  })));
  const listed = new Map(Array.from(links.matchAll(/href="browse\/([a-z-]+)\.html">[^<]+ \/ ([^<]+) \(\d+\)<\/a>/g),
    ([, id, label]) => [id, label]));
  assert.equal(listed.size, 8);
  const zh = listed.get("teams-handoffs");
  const grid = () => $("allGrid").textContent;
  const search = (value) => { $("q").value = value; $("q").fire("input"); };
  search(zh);
  assert.match(grid(), /Handoff desk/);
  assert.match(grid(), /团队与交接指南/); // keep literal matches outside the category
  assert.doesNotMatch(grid(), /Unrelated/);
  assert.deepEqual(options().map(o => o.text), options().map(o => listed.get(o.value)));
  assert.match($("allGrid").innerHTML, /class="tag">团队与交接</);
  $("langEn").fire();
  assert.match(grid(), /Handoff desk/);
  assert.match($("allGrid").innerHTML, /class="tag">Teams &amp; handoffs</);
  search("  TEAMS   & HANDOFFS  ");
  assert.match(grid(), /Handoff desk/);
  $("langZh").fire();
  assert.match(grid(), /Handoff desk/);
  search("团队与");
  assert.doesNotMatch(grid(), /Handoff desk/);
  assert.match(grid(), /团队与交接指南/);
  search(zh);
  $("shelf").value = "raw";
  $("shelf").fire("change");
  assert.doesNotMatch(grid(), /Handoff desk/);
  assert.match(grid(), /团队与交接指南/);
  $("shelf").value = "";
  $("category").value = "personal-admin";
  $("category").fire("change");
  assert.doesNotMatch(grid(), /Handoff desk/);
  assert.match(grid(), /团队与交接指南/);
  assert.equal(requests.length, 1);
});

test("whole verification labels search explicit flags in either language, never claims in the copy", async () => {
  const { $, requests } = openPage();
  const row = (name, verified, category = "personal-admin", shelf = "raw") => ({
    name, slug: name, category, shelf, verified, import: "https://x.ai/bot/" + name,
  });
  const entries = [
    { ...row("notes", false), summary: "Verified sources. 已核验来源。" },
    row("planner", true, "coding-shipping", "featured"),
    row("unknown", "true"), row("missing", undefined),
  ];
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (query) => {
    $("q").value = query;
    $("q").fire("input");
    return Array.from($("allGrid").innerHTML.matchAll(/<h3[^>]*><a[^>]*>([^<]+)<\/a>/g), (m) => m[1]);
  };
  for (const locale of ["langEn", "langZh"]) {
    $(locale).fire();
    for (const query of [" VERIFIED  ", "已核验"]) assert.deepEqual(search(query), ["planner"]);
    for (const query of ["unverified", "未核验"]) assert.deepEqual(search(query), ["notes"]);
    for (const query of ["verification   unknown", "核验状态未知"]) assert.deepEqual(search(query), ["missing", "unknown"]);
    assert.deepEqual(search("verified sources"), ["notes"]);
    assert.deepEqual(search("已核验来源"), ["notes"]);
  }
  $("category").value = "personal-admin";
  $("category").fire("change");
  assert.deepEqual(search("verified"), []);
  $("category").value = "";
  $("shelf").value = "featured";
  $("shelf").fire("change");
  assert.deepEqual(search("未核验"), []);
  assert.deepEqual(search("已核验"), ["planner"]);
  assert.equal(requests.length, 1);
});

test("partial search distinguishes missing rows from an actual catalog-wide miss", async () => {
  const row = { slug: "agenda", name: "Agenda", category: "inbox-calendar", shelf: "raw", verified: false };
  for (const entries of [[row], []]) {
    const { $, requests, controls } = openPage();
    requests[0].resolve({ ok: true, json: async () => ({ count: 3, entries }) });
    await tick();
    assert.equal(controls.hidden, false);
    assert.match($("stats").textContent, new RegExp(`Searched ${entries.length} of 3`));
    if (entries.length) assert.match($("allGrid").textContent, /Agenda/);
    $("q").value = "not in subset";
    $("q").fire("input");
    assert.equal($("empty").hidden, false);
    assert.match($("stats").textContent, /Matches: 0\./);
    assert.match($("empty").textContent, /No matches among the loaded shares/);
    $("langZh").fire();
    assert.match($("stats").textContent, new RegExp(`仅搜索了已加载的 ${entries.length} 条，共 3 条`));
    assert.match($("empty").textContent, /已加载的分享中没有匹配/);
    $("clearBtn").fire();
    assert.equal($("empty").hidden, entries.length > 0);
    assert.equal(requests.length, 1);
  }

  for (const entries of [[row], []]) {
    const { $, requests } = openPage();
    requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
    await tick();
    $("q").value = "not in catalog";
    $("q").fire("input");
    assert.equal($("stats").textContent, `Matches: 0 / ${entries.length}`);
    assert.equal($("empty").textContent, "No matches. Try another query or clear filters.");
  }
});

test("the static language choices work as links until the interactive switches are wired", async () => {
  const header = page.match(/<header>([\s\S]*?)<\/header>/)[1];
  const fallback = header.match(/<span id="langFallback"([^>]*)>([\s\S]*?)<\/span>/);
  assert.ok(fallback, "the static header needs working catalog links");
  assert.doesNotMatch(fallback[1], /\bhidden\b/);
  const links = [...fallback[2].matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  const base = "https://github.com/majiayu000/awesome-grok-bot/blob/main/";
  assert.deepEqual(links.map(([, href, label]) => [href, label]), [
    [base + "README.md", "English catalog"], [base + "README.zh-CN.md", "中文目录"],
  ]);
  for (const id of ["langEn", "langZh"]) {
    assert.match(header.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'))[0], /\bhidden\b/);
  }

  const { $, requests, document } = openPage();
  assert.equal($("langFallback").hidden, true);
  assert.equal($("langEn").hidden, false);
  assert.equal($("langZh").hidden, false);
  $("langZh").fire();
  assert.equal(document.documentElement.lang, "zh-CN");
  requests[0].reject(new Error("offline"));
  await tick();
  $("langEn").fire();
  assert.equal(document.documentElement.lang, "en");
  assert.equal($("langFallback").hidden, true);
  assert.equal(requests.length, 1);
});

test("search accepts both keyboard widths for catalog text but preserves share IDs and display text", async () => {
  const { $, requests } = openPage();
  const row = (slug, name, summary_zh, id, category = "personal-admin") => ({
    slug, name, summary: "Sample notes", summary_zh, category, shelf: "raw",
    import: "https://x.ai/bot/" + id, verified: false,
  });
  const entries = [
    row("east", "East desk", "每周报告（QA）：第２期", "Mixed_F7"),
    row("west", "West desk", "每周报告(QA):第2期", "mixed_F7", "coding-shipping"),
    row("units", "Area in m²", "面积单位", "Units"),
  ];
  requests[0].resolve({ ok: true, json: async () => ({ count: entries.length, entries }) });
  await tick();
  const search = (q) => {
    $("q").value = q;
    $("q").fire("input");
    return Array.from($("allGrid").innerHTML.matchAll(/<h3[^>]*><a[^>]*>([^<]+)<\/a>/g), m => m[1]);
  };
  for (const locale of ["langEn", "langZh"]) {
    $(locale).fire();
    for (const phrase of ["每周报告(QA):第2期", "每周报告（ｑａ）：第２期"]) {
      assert.deepEqual(search(phrase), ["East desk", "West desk"]);
      assert.match($("allGrid").innerHTML, /每周报告（QA）：第２期/);
    }
    $("category").value = "coding-shipping";
    $("category").fire("change");
    assert.deepEqual(search("每周报告（QA）"), ["West desk"]);
    $("category").value = "";
    $("category").fire("change");
    assert.deepEqual(search("Ｅａｓｔ　ｄｅｓｋ"), ["East desk"]);
    assert.deepEqual(search("m2"), [], "keep distinct units and other compatibility characters");
    assert.deepEqual(search("https://x.ai/bot/Mixed_F7"), ["East desk"]);
    assert.deepEqual(search("https://x.ai/bot/mixed_F7"), ["West desk"]);
    assert.deepEqual(search("https://x.ai/bot/Ｍixed_F7"), []);
    assert.deepEqual(search("Ｍixed_F7"), []);
  }
  assert.equal(requests.length, 1);
});
