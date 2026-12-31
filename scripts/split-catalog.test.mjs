import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MAX_MARKDOWN_BYTES } from "./catalog-files.mjs";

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
  for (const script of ["catalog-files.mjs", "markdown-fences.mjs", "split-catalog.mjs"]) {
    copyFileSync(new URL(script, import.meta.url), join(dir, "scripts", script));
  }
  const put = (file, data) => writeFileSync(join(dir, file), data);
  put("catalog.json", JSON.stringify({ entries }));
  put("README.md", inline);
  put("README.zh-CN.md", chinese);
  const read = (file) => readFileSync(join(dir, file), "utf8");
  const run = (...args) => spawnSync(process.execPath, ["scripts/split-catalog.mjs", ...args], { cwd: dir, encoding: "utf8" });
  function snapshot() {
    return ["README.md", "README.zh-CN.md", en, zh].map((file) => {
      const path = join(dir, file);
      return existsSync(path) ? [read(file), statSync(path).mtimeMs] : null;
    });
  }
  return { dir, put, read, run, snapshot };
}

test("check the final UTF-8 volume size before replacing either README", (t) => {
  const shares = Array.from({ length: 2000 }, (_, i) => ({ category, import: "https://x.ai/bot/share-" + i }));
  const line = (e, padding = "") => `- [Share](${e.import}) - 目录${padding}. [Notes](templates/example/).`;
  const source = (list) => "## Inbox & calendar\n\n" + list.join("\n") + "\n";
  const volume = (list) => "# Inbox & calendar\n\n返回 [README](../../README.zh-CN.md)\n\n" +
    list.join("\n").replaceAll("](templates/", "](../../templates/") + "\n";
  const short = shares.map((e) => line(e));
  for (const extra of [0, 1]) {
    const fill = MAX_MARKDOWN_BYTES + extra - Buffer.byteLength(volume(short));
    const full = shares.map((e, i) => line(e, "a".repeat(Math.floor(fill / shares.length) + (i < fill % shares.length ? 1 : 0))));
    assert.equal(Buffer.byteLength(volume(full)), MAX_MARKDOWN_BYTES + extra);
    assert.ok(Buffer.byteLength(source(full)) < MAX_MARKDOWN_BYTES, "only the generated volume crosses the limit");
    const f = fixture(t, source(full));
    f.put("README.md", source(short));
    f.put("catalog.json", JSON.stringify({ entries: shares }));
    const before = f.snapshot();
    const result = f.run();
    if (!extra) {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(f.read(zh), volume(full));
    } else {
      assert.equal(result.status, 1, "oversize translation must stop both migrations");
      assert.ok(result.stderr.includes(zh + " would be " + (MAX_MARKDOWN_BYTES + 1) + " bytes"), result.stderr);
      assert.deepEqual(f.snapshot(), before);
    }
  }
});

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

test("fenced and commented examples are not catalog sections", (t) => {
  // The extra heading closes the fake category before the example ends.
  for (const [open, close] of [["````md", "````"], ["  ~~~md", "  ~~~"], ["<!-- example", "-->"]]) {
    const example = [open, inline, close, ""].join("\n");
    const only = fixture(t, example);
    only.put("README.md", example);
    const before = only.snapshot();
    assert.equal(only.run().status, 0);
    assert.deepEqual(only.snapshot(), before, "a documentation-only example was migrated");

    const f = fixture(t, example);
    f.put("README.md", example + "\n" + inline);
    const result = f.run();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(f.read("README.md").startsWith(example + "\n## Inbox & calendar\n\nFull list (2 shares)"));
    assert.equal(f.read("README.zh-CN.md"), example);
    assert.ok(f.read(en).includes(rows[0].replace("](templates/", "](../../templates/")));
    assert.ok(!existsSync(join(f.dir, zh)));
  }
});

test("a real category containing only an example is left intact", (t) => {
  const source = ["## Inbox & calendar", "", "```md", ...rows, "```", "", "## Next", ""].join("\n");
  const f = fixture(t, source);
  f.put("README.md", source);
  const before = f.snapshot();
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.snapshot(), before);
});

test("an example's fake boundary cannot hide mixed content from preflight", (t) => {
  const source = inline.replace("## Next", "```md\n## Example\n```\nRetain this note.\n\n## Next");
  const f = fixture(t, source);
  const before = f.snapshot();
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mixed content/);
  assert.deepEqual(f.snapshot(), before);
});

test("migrate CRLF sections without changing the surrounding line endings", (t) => {
  const crlf = (s) => s.replaceAll("\n", "\r\n");
  const source = crlf(inline);
  const f = fixture(t, source);
  // Also preserve an untouched LF paragraph in an otherwise CRLF checkout.
  f.put("README.md", "Preface\n\n" + source);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  for (const [name, target, prefix, link] of [
    ["README.md", en, "Preface\n\n", `Full list (2 shares): [${en}](${en})`],
    ["README.zh-CN.md", zh, "", `完整列表（2 条）：[${zh}](${zh})`],
  ]) {
    assert.equal(f.read(name), prefix + crlf(inline.replace(rows.join("\n"), link)));
    assert.ok(f.read(target).includes(rows.join("\n").replaceAll("](templates/", "](../../templates/")));
    assert.ok(!f.read(target).includes("\r"), "generated catalogs use consistent LF");
  }
  const before = f.snapshot();
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.snapshot(), before);
});

test("an incomplete CRLF translation blocks the LF migration before writes", (t) => {
  const f = fixture(t, inline.replace(rows[1], "").replaceAll("\n", "\r\n"));
  const before = f.snapshot();
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /complete set/);
  assert.deepEqual(f.snapshot(), before);
});

test("help and unsupported flags never migrate a writable checkout", (t) => {
  const f = fixture(t);
  const before = f.snapshot();
  for (const [args, status] of [
    [["--help"], 0], [["-h"], 0], [["--dry-run"], 2], [["--check"], 2],
    [["--help", "--check"], 2], [["unexpected"], 2],
  ]) {
    const result = f.run(...args);
    assert.equal(result.status, status);
    assert.match(status ? result.stderr : result.stdout, /Usage: node scripts\/split-catalog\.mjs/);
    assert.deepEqual(f.snapshot(), before);
    assert.ok(!existsSync(join(f.dir, "catalog")));
  }
});

test("migrate the repository's escaped link labels without changing their text", (t) => {
  const escapedRows = [
    "- [Desk \\] East](" + entries[0].import + ") - Summary. [Notes](templates/example/).",
    "- [Path \\\\ \\]](" + entries[1].import + ") - Summary. [Notes](templates/example/).",
  ];
  const source = inline.replace(rows.join("\n"), escapedRows.join("\n"));
  const f = fixture(t, source);
  f.put("README.md", source);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  for (const [name, target] of [["README.md", en], ["README.zh-CN.md", zh]]) {
    assert.ok(f.read(name).includes("[" + target + "](" + target + ")\n\n## Next\nKeep this."));
    assert.ok(f.read(target).includes(escapedRows.join("\n").replaceAll("](templates/", "](../../templates/")));
  }
  const before = f.snapshot();
  assert.equal(f.run().status, 0);
  assert.deepEqual(f.snapshot(), before);

  const malformed = source.replace("Desk \\] East]", "Desk \\] East\\]");
  const rejected = fixture(t, malformed);
  rejected.put("README.md", source);
  const beforeMalformed = rejected.snapshot();
  const invalid = rejected.run();
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /complete set/);
  assert.deepEqual(rejected.snapshot(), beforeMalformed);
});
