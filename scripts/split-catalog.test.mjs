import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const category = "inbox-calendar";
const entries = ["A", "B"].map((id) => ({ category, import: `https://x.ai/bot/${id}` }));
const rows = entries.map((e) => `- [Share](${e.import}) - Summary. [Notes](templates/example/).`);
const inline = `## Inbox & calendar\n\n${rows.join("\n")}\n\n## Next\nKeep this.\n`;
const en = "catalog/en/inbox-calendar.md";
const zh = "catalog/zh-CN/inbox-calendar.md";

function fixture(t, chinese = inline) {
  const dir = mkdtempSync(join(tmpdir(), "split-catalog-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "scripts"));
  for (const script of ["catalog-files.mjs", "split-catalog.mjs"]) {
    copyFileSync(new URL(script, import.meta.url), join(dir, "scripts", script));
  }
  const put = (file, data) => writeFileSync(join(dir, file), data);
  put("catalog.json", JSON.stringify({ entries }));
  put("README.md", inline);
  put("README.zh-CN.md", chinese);
  const read = (file) => readFileSync(join(dir, file), "utf8");
  const run = () => spawnSync(process.execPath, ["scripts/split-catalog.mjs"], { cwd: dir, encoding: "utf8" });
  function snapshot() {
    return ["README.md", "README.zh-CN.md", en, zh].map((file) => {
      const path = join(dir, file);
      return existsSync(path) ? [read(file), statSync(path).mtimeMs] : null;
    });
  }
  return { dir, put, read, run, snapshot };
}

test("migrate complete lists once and leave linked sections untouched on rerun", (t) => {
  const f = fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  for (const [name, target] of [["README.md", en], ["README.zh-CN.md", zh]]) {
    assert.ok(f.read(name).includes(`[${target}](${target})\n\n## Next\nKeep this.`));
    assert.ok(f.read(target).includes(rows.join("\n").replaceAll("](templates/", "](../../templates/")));
    utimesSync(join(f.dir, name), 1, 1);
  }
  const before = f.snapshot();
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.snapshot(), before);
});

test("a stray row in an already-linked section cannot overwrite the catalog or migrate the other language", (t) => {
  const f = fixture(t, `## Inbox & calendar\n\n完整列表（2 条）：[${zh}](${zh})\n\n${rows[0]}\n`);
  mkdirSync(join(f.dir, "catalog/zh-CN"), { recursive: true });
  f.put(zh, rows.join("\n"));
  const before = f.snapshot();
  const result = f.run();
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(`refusing to overwrite ${zh}`), result.stderr);
  assert.deepEqual(f.snapshot(), before);
});

test("ambiguous input in either language stops migration before writes", (t) => {
  for (const [source, error] of [
    [inline.replace(rows[1], "Editorial note"), /mixed content/],
    [inline.replace(rows[1], ""), /complete set/],
    [inline.replace(rows[1], rows[0]), /complete set/],
    [inline.replace(rows[1], "- [Guide](guide.md)"), /complete set/],
    [inline + inline, /refusing to overwrite/],
    [inline.replace("Inbox & calendar", "Personal admin"), /multi-part/],
  ]) {
    const f = fixture(t, source);
    const before = f.snapshot();
    const result = f.run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
    assert.deepEqual(f.snapshot(), before);
    assert.ok(!existsSync(join(f.dir, "catalog")));
  }
});
