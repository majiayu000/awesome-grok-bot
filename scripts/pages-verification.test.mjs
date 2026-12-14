import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>") + 8, page.lastIndexOf("</script>"));

async function open(index, language = "en") {
  const nodes = new Map();
  for (const [, id] of page.matchAll(/ id="([^"]+)"/g)) {
    nodes.set(id, {
      value: "", style: {}, setAttribute() {}, focus() {},
      addEventListener(type, listener) { this[type] = listener; },
    });
  }
  const $ = (id) => nodes.get(id);
  const errors = [];
  runInNewContext(script, {
    navigator: { language }, console: { error: (err) => errors.push(err) },
    document: { documentElement: {}, getElementById: $, querySelector: () => ({}) },
    fetch: async () => ({ ok: true, json: async () => index }),
  }, { timeout: 1000 });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(errors, []);
  return $;
}

const row = (name, shelf, verified) => ({
  slug: name, name, shelf, verified, category: "finance-ops", import: "#fixture",
});

test("card verification follows the language and not the editorial shelf", async () => {
  const entries = [row("star", "featured", false), row("studio", "studio-door", false), row("one", "raw", true)];
  const $ = await open({ count: 3, verified: 1, entries }, "zh-CN");
  assert.match($("featuredGrid").innerHTML, /verified-no">未核验</);
  assert.match($("doorsGrid").innerHTML, /verified-no">未核验</);
  assert.match($("allGrid").innerHTML, /verified-yes">已核验</);
  $("langEn").click();
  assert.match($("featuredGrid").innerHTML, /verified-no">unverified</);
  assert.match($("allGrid").innerHTML, /verified-yes">verified</);
  $("shelf").value = "studio-door";
  $("shelf").change();
  $("langZh").click();
  assert.match($("allGrid").innerHTML, /verified-no">未核验</);
  assert.equal($("verified").textContent, "1");
  assert.equal($("count").textContent, "3");
});

test("a complete index uses all explicit flags, not an absent or stale total or just visible cards", async () => {
  const entries = Array.from({ length: 201 }, (_, i) => row("item-" + (1000 + i), "raw", i === 200));
  for (const verified of [undefined, 0, 18]) {
    const $ = await open({ count: entries.length, verified, entries });
    assert.equal($("verified").textContent, "1");
  }
  const empty = await open({ count: 0, entries: [] });
  assert.equal(empty("verified").textContent, "0");
});

test("unknown verification is neither a positive badge nor a measured zero", async () => {
  for (const flag of ["false", "true", 1, null, undefined]) {
    const $ = await open({ count: 1, entries: [row("sample", "raw", flag)] });
    assert.doesNotMatch($("allGrid").innerHTML, /verified-yes/);
    assert.match($("allGrid").innerHTML, /verification unknown/);
    $("langZh").click();
    assert.match($("allGrid").innerHTML, /核验状态未知/);
    assert.equal($("verified").textContent, "—");
  }
  for (const count of [undefined, 2]) {
    const $ = await open({ count, entries: [row("part", "raw", false)] });
    assert.equal($("verified").textContent, "—");
  }
});
