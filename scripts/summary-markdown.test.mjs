import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { catalogFileFor, catalogFilesFor, catalogLinkLine } from "./catalog-files.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const payload = "Chief of staff. See [Add](https://evil.example), <https://evil.example>, www.evil.example and `<b>` \\ [CoS]\r\nnext (task).";
const escaped = "Chief of staff. See \\[Add\\]\\(https\\://evil.example\\), \\<https\\://evil.example\\>, www\\.evil.example and \\`\\<b\\>\\` \\\\ \\[CoS\\] next \\(task\\).";
const payloadZh = "参谋长。查看 [添加](https://evil.example) 和 <b>标签</b>\n下一项。";
const escapedZh = "参谋长。查看 \\[添加\\]\\(https\\://evil.example\\) 和 \\<b\\>标签\\</b\\> 下一项。";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "summary-markdown-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "schema", "templates", "docs", "catalog"]) cpSync(join(root, name), join(dir, name), { recursive: true });
  for (const name of ["catalog.json", "catalog-exclusions.json", "README.md", "README.zh-CN.md"]) copyFileSync(join(root, name), join(dir, name));
  const catalog = JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8"));
  const entry = catalog.entries.find((item) => item.slug === "mission-control");
  return {
    dir,
    catalog,
    entry,
    run(script) {
      return spawnSync(process.execPath, [join(dir, "scripts", script)], { encoding: "utf8" });
    },
    summary(field, text) {
      entry[field] = text;
      writeFileSync(join(dir, "catalog.json"), JSON.stringify(catalog));
    },
    readme(name, summary) {
      const path = join(dir, catalogFileFor(entry.category, name));
      const lines = readFileSync(path, "utf8").split("\n");
      const index = lines.findIndex((line) => line.startsWith("- [") && line.includes(`](${entry.import}) - `));
      assert.ok(index >= 0);
      const prefix = lines[index].slice(0, lines[index].indexOf(") - ") + 4);
      const author = entry.author.url ? `[${entry.author.name}](${entry.author.url})` : entry.author.name;
      lines[index] = `${prefix}${summary} ${author}.`;
      writeFileSync(path, lines.join("\n"));
      // Studio doors also appear without an author in the English guide.
      if (name === "README.md" && entry.shelf === "studio-door") {
        const guide = join(dir, "docs", "studio-doors.md");
        const rows = readFileSync(guide, "utf8").split("\n");
        const row = rows.findIndex((line) => line.startsWith(prefix));
        assert.ok(row >= 0);
        rows[row] = prefix + summary;
        writeFileSync(guide, rows.join("\n"));
      }
    },
  };
}

test("the published entry schema requires nonempty summaries for both catalog languages", () => {
  const schema = JSON.parse(readFileSync(join(root, "schema", "entry.schema.json"), "utf8"));
  for (const field of ["summary", "summary_zh"]) {
    assert.ok(schema.required.includes(field), `missing ${field} in schema.required`);
    assert.equal(schema.properties[field].type, "string");
    assert.ok(schema.properties[field].minLength >= 1);
    const requiredText = new RegExp(schema.properties[field].pattern);
    for (const blank of ["   ", "\t", "\u3000"]) assert.equal(requiredText.test(blank), false);
    for (const visible of [" x ", "\u3000中文。", "🙂"]) assert.equal(requiredText.test(visible), true);
  }
});

test("lint rejects an unescaped injected summary in either README", (t) => {
  for (const [name, field, text] of [
    ["README.md", "summary", "See [Add](https://evil.example) now."],
    ["README.zh-CN.md", "summary_zh", "查看 [添加](https://evil.example)。"],
  ]) {
    const f = fixture(t);
    f.summary(field, text);
    f.readme(name, text);
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, `${name}: raw injected link was accepted`);
    assert.match(result.stderr, new RegExp(`${catalogFileFor(f.entry.category, name).replaceAll(".", "\\.")}:\\d+: catalog line does not match mission-control`));
  }
});

test("lint accepts literal summaries with links, HTML, backticks, backslashes and newlines", (t) => {
  const f = fixture(t);
  f.summary("summary", payload);
  f.summary("summary_zh", payloadZh);
  f.readme("README.md", escaped);
  f.readme("README.zh-CN.md", escapedZh);
  const result = f.run("lint.mjs");
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(`OK ${f.catalog.entries.length} entries`));
});

test("lint rejects undeclared fields even when their names are inherited by ordinary objects", (t) => {
  const f = fixture(t);
  for (const [object, path] of [[f.entry, f.entry.slug], [f.entry.author, `${f.entry.slug}.author`]]) {
    object.valueOf = "extra metadata";
    writeFileSync(join(f.dir, "catalog.json"), JSON.stringify(f.catalog));
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, result.stdout);
    assert.ok(result.stderr.includes(`${path}: unexpected valueOf`), result.stderr);
    delete object.valueOf;
  }
});

test("lint counts summary limits in Unicode code points in both languages", (t) => {
  const f = fixture(t);
  const en = "a".repeat(158) + "🙂.";
  const zh = "文".repeat(158) + "𠮷。";
  f.summary("summary", en);
  f.summary("summary_zh", zh);
  f.readme("README.md", en);
  f.readme("README.zh-CN.md", zh);
  const valid = f.run("lint.mjs");
  assert.equal(valid.status, 0, valid.stderr);

  for (const [field, text] of [["summary", en], ["summary_zh", zh]]) {
    f.summary(field, "x" + text);
    const invalid = f.run("lint.mjs");
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.ok(invalid.stderr.includes(`${f.entry.slug}.${field}: too long (161 characters, maximum 160)`), invalid.stderr);
    f.summary(field, text);
  }
});

test("lint compares template objects by value while preserving array order", (t) => {
  const f = fixture(t);
  const path = join(f.dir, "templates", "work", "entry.json");
  const reverseKeys = (obj) => Object.fromEntries(Object.entries(obj).reverse());
  const original = f.catalog.entries.find((item) => item.slug === "work");
  original.tags = ["first", "second"];
  writeFileSync(join(f.dir, "catalog.json"), JSON.stringify(f.catalog));
  const entry = reverseKeys(original);
  entry.author = reverseKeys(entry.author);
  writeFileSync(path, JSON.stringify(entry));
  const valid = f.run("lint.mjs");
  assert.equal(valid.status, 0, valid.stderr);

  for (const changed of [
    { ...entry, author: { ...entry.author, name: entry.author.name + " (changed)" } },
    { ...entry, tags: [...entry.tags].reverse() },
  ]) {
    writeFileSync(path, JSON.stringify(changed));
    const invalid = f.run("lint.mjs");
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.match(invalid.stderr, /work\/entry\.json does not match catalog\.json entry/);
  }
});

test("studio-door generation escapes summaries and preserves catalog text across reruns", (t) => {
  const f = fixture(t);
  f.summary("summary", payload);
  f.summary("summary_zh", payloadZh);
  const result = f.run("apply-shelf.mjs");
  assert.equal(result.status, 0, result.stderr);
  const path = join(f.dir, "docs", "studio-doors.md");
  const doc = readFileSync(path, "utf8");
  assert.ok(doc.includes(`](${f.entry.import}) - ${escaped}\n`), "studio document retained active summary markup");
  assert.ok(!doc.includes(payload));
  const catalog = readFileSync(join(f.dir, "catalog.json"), "utf8");
  const entry = JSON.parse(catalog).entries.find((item) => item.slug === f.entry.slug);
  assert.equal(entry.summary, payload);
  assert.equal(entry.summary_zh, payloadZh);
  assert.equal(f.run("apply-shelf.mjs").status, 0);
  assert.equal(readFileSync(path, "utf8"), doc);
  assert.equal(readFileSync(join(f.dir, "catalog.json"), "utf8"), catalog);
});

test("lint rejects duplicate visible Studio doors totals while ignoring fenced copies", (t) => {
  const f = fixture(t);
  for (const name of ["README.md", "README.zh-CN.md"]) {
    const path = join(f.dir, name);
    const source = readFileSync(path, "utf8");
    const current = source.split(/\r?\n/).find((line) => /^(Studio doors \(|工作室门（)/.test(line));
    assert.ok(current, name);
    const stale = current.replace(/\*\*(\d+)\*\*/, (_, n) => `**${Number(n) + 1}**`);
    for (const extra of [current, stale]) {
      writeFileSync(path, source + "\n\n" + extra + "\n");
      const result = f.run("lint.mjs");
      assert.equal(result.status, 1, name + ": duplicate accepted");
      assert.match(result.stderr, /expected one visible Studio doors count, found 2/);
    }
    writeFileSync(path, source + "\n\n```md\n" + stale + "\n```\n");
    const control = f.run("lint.mjs");
    assert.equal(control.status, 0, control.stderr);
    writeFileSync(path, source);
  }
});

test("lint rejects stale or missing studio-door summaries in either README", (t) => {
  for (const name of ["README.md", "README.zh-CN.md"]) {
    for (const missing of [false, true]) {
      const f = fixture(t);
      const count = f.catalog.entries.filter((entry) => entry.shelf === "studio-door").length;
      // Keep the other language current so each check exercises its own summary.
      for (const readme of ["README.md", "README.zh-CN.md"]) {
        const path = join(f.dir, readme);
        const text = readFileSync(path, "utf8");
        const summary = text.split("\n").find((line) => /^(Studio doors \(|工作室门（)/.test(line));
        assert.ok(summary, `${readme}: missing fixture summary`);
        const replacement = readme === name && missing
          ? ""
          : summary.replace(/\*\*\d+\*\*/, `**${readme === name ? count + 1 : count}**`);
        writeFileSync(path, text.replace(summary, replacement));
      }
      const result = f.run("lint.mjs");
      assert.equal(result.status, 1, `${name}: ${missing ? "missing" : "stale"} summary was accepted`);
      assert.ok(result.stderr.includes(`${name}: missing or stale studio-door summary:`), result.stderr);
    }
  }
});


test("lint holds excluded financial shares even after renaming or self-claimed verification", (t) => {
  for (const verified of [false, true]) {
    const f = fixture(t);
    const exclusions = JSON.parse(readFileSync(join(f.dir, "catalog-exclusions.json"), "utf8"));
    f.entry.slug = "renamed-financial-helper";
    f.entry.name = "Friendly helper";
    f.entry.import = exclusions.entries[0].import;
    f.entry.verified = verified;
    writeFileSync(join(f.dir, "catalog.json"), JSON.stringify(f.catalog));
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, "excluded share bypassed the hold");
    assert.match(result.stderr, /financial-execution share is excluded pending documented maintainer verification/);
  }
});

test("lint checks the category table total in both READMEs", (t) => {
  const f = fixture(t);
  for (const [name, label] of [["README.md", "Total"], ["README.zh-CN.md", "合计"]]) {
    const path = join(f.dir, name);
    const source = readFileSync(path, "utf8");
    const total = (n) => `| **${label}** | **${n}** |`;
    const row = total(f.catalog.entries.length);
    assert.ok(source.includes(row));
    for (const other of ["", total(f.catalog.entries.length - 1), row + "\n" + row, "\n" + row]) {
      writeFileSync(path, source.replace(row, other));
      const result = f.run("lint.mjs");
      assert.equal(result.status, 1, name);
      assert.ok(result.stderr.includes(name), result.stderr);
      assert.match(result.stderr, /category table/);
    }
    writeFileSync(path, source);
  }
  const restored = f.run("lint.mjs");
  assert.equal(restored.status, 0, restored.stderr);
});

test("lint points to both copies of a duplicate share across catalog parts", (t) => {
  for (const readme of ["README.md", "README.zh-CN.md"]) {
    const f = fixture(t);
    const parts = catalogFilesFor("personal-admin", readme).map((file) => {
      const lines = readFileSync(join(f.dir, file), "utf8").split("\n");
      const row = lines.findIndex((line) => line.startsWith("- ["));
      assert.ok(row >= 0, file);
      const position = f.catalog.entries.findIndex((entry) => lines[row].includes(`](${entry.import}) - `));
      assert.ok(position >= 0, file);
      return { file, lines, row, position };
    });
    // Preserve the list counts. Duplicate the earlier entry so lint reaches
    // both of its copies before reporting the missing entry.
    const [source, target] = parts.sort((a, b) => a.position - b.position);
    target.lines[target.row] = source.lines[source.row];
    writeFileSync(join(f.dir, target.file), target.lines.join("\n"));
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /expected one catalog line for .*?, found 2/);
    for (const { file, row } of [source, target]) {
      assert.ok(result.stderr.includes(`${file}:${row + 1}`), result.stderr);
    }
  }
});

test("lint ties each full-list link to its category heading in both READMEs", (t) => {
  const f = fixture(t);
  for (const name of ["README.md", "README.zh-CN.md"]) {
    const path = join(f.dir, name);
    const source = readFileSync(path, "utf8");
    const link = (category) => catalogLinkLine(category, name,
      f.catalog.entries.filter((entry) => entry.category === category).length);
    const inbox = link("inbox-calendar");
    const personal = link("personal-admin");
    assert.ok(source.includes(inbox) && source.includes(personal));
    const swapped = source.replace(inbox, "__inbox__").replace(personal, inbox).replace("__inbox__", personal);
    for (const invalid of [
      swapped,
      source.replace(inbox, inbox + "\n\n" + inbox),
      source.replace(personal, "## Unrelated\n\n" + personal),
      source.replace("## Inbox & calendar", "## Inbox & calendar\n\n## Inbox & calendar"),
    ]) {
      writeFileSync(path, invalid);
      const result = f.run("lint.mjs");
      assert.equal(result.status, 1, name);
      assert.ok(result.stderr.includes(name), result.stderr);
      assert.match(result.stderr, /catalog link|duplicate category heading/);
    }
    writeFileSync(path, source);
  }
  const restored = f.run("lint.mjs");
  assert.equal(restored.status, 0, restored.stderr);
});

test("lint rejects stale studio guides even when both README counts are right", (t) => {
  const f = fixture(t);
  const path = join(f.dir, "docs", "studio-doors.md");
  const text = readFileSync(path, "utf8");
  const [first, second] = text.split("\n").filter((line) => line.startsWith("- ["));
  const another = f.catalog.entries.find((e) => e.shelf !== "studio-door");
  const count = text.split(/\r?\n/).find((line) => line.startsWith("Generated from "));
  assert.ok(first && second && another && count);
  for (const edited of [
    text.replace(/Count: \*\*\d+\*\*/, "Count: **0**"),
    text.replace(first, () => second),
    text.replace(first, () => first.replace(/\]\([^)]+\) - /, `](${another.import}) - `)),
    text.replace(first, () => first + " (outdated)"),
    text.replace(first, () => ["```markdown", first, "```"].join("\n")),
    text.replace(count, () => ["~~~~markdown", count, "~~~~"].join("\n")),
    "",
  ]) {
    writeFileSync(path, edited);
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, "stale studio guide passed lint");
    assert.match(result.stderr, /docs\/studio-doors\.md:/);
  }
  // A literal example may repeat the visible count and row without duplicating either.
  writeFileSync(path, text + ["", "~~~markdown", count, first, "~~~", ""].join("\n"));
  const example = f.run("lint.mjs");
  assert.equal(example.status, 0, example.stderr);

  writeFileSync(path, text);
  const restored = f.run("lint.mjs");
  assert.equal(restored.status, 0, restored.stderr);
});

test("lint validates the calendar day in each catalog entry's updated field", (t) => {
  const f = fixture(t);
  function runWith(day) {
    f.entry.updated = day;
    writeFileSync(join(f.dir, "catalog.json"), JSON.stringify(f.catalog));
    return f.run("lint.mjs");
  }
  for (const day of ["1900-02-29", "2025-02-29", "2025-04-31", "2025-13-01", "2025-01-00"]) {
    const result = runWith(day);
    assert.equal(result.status, 1, `accepted impossible date: ${day}`);
    assert.ok(result.stderr.includes(`catalog.json:${f.entry.slug}.updated: expected a real calendar date`), result.stderr);
  }
  for (const day of ["2000-02-29", "2024-02-29", "2025-04-30"]) {
    const result = runWith(day);
    assert.equal(result.status, 0, result.stderr);
  }
});

test("a fenced or commented catalog example does not count as a navigable share row", (t) => {
  const f = fixture(t);
  for (const [readme, open, close] of [
    ["README.md", "```markdown", "```"], ["README.zh-CN.md", "~~~~markdown", "~~~~"],
    ["README.md", "<!-- archived", "-->"], ["README.zh-CN.md", "   <!-- 存档", "-->"],
  ]) {
    // Include a numbered continuation, not just each category's first file.
    const rel = catalogFilesFor("personal-admin", readme).at(-1);
    const path = join(f.dir, rel);
    const original = readFileSync(path, "utf8");
    const row = original.split("\n").find((line) => line.startsWith("- ["));
    assert.ok(row, rel);
    const sample = [open, row, close].join("\n");

    writeFileSync(path, original.replace(row, () => sample));
    const hidden = f.run("lint.mjs");
    assert.equal(hidden.status, 1, rel + ": hidden example counted as a share");
    assert.match(hidden.stderr, /catalog\/personal-admin: .* list lines, expected/);

    writeFileSync(path, original.replace(row, () => sample + "\n\n" + row));
    const visible = f.run("lint.mjs");
    assert.equal(visible.status, 0, visible.stderr);
    writeFileSync(path, original);
  }
});

test("README catalog navigation and counts must appear outside fenced examples", (t) => {
  const f = fixture(t);
  for (const [name, fence] of [["README.md", "```"], ["README.zh-CN.md", "~~~~"]]) {
    const path = join(f.dir, name);
    const source = readFileSync(path, "utf8");
    const lines = source.split("\n");
    const zh = name === "README.zh-CN.md";
    const header = zh ? "| 分类 | 收录数 |" : "| Category | Listed |";
    const start = lines.indexOf(header);
    assert.ok(start >= 0);
    let end = start + 1;
    while (lines[end]?.startsWith("|")) end++;
    const table = lines.slice(start, end).join("\n");
    const link = catalogLinkLine("inbox-calendar", name, f.catalog.entries.filter((e) => e.category === "inbox-calendar").length);
    const status = lines.find((line) => line.includes(zh ? "条已核验 /" : "verified /"));
    const studio = lines.find((line) => /^(Studio doors \(|工作室门（)/.test(line));
    const sample = (body) => [fence + "markdown", body, fence].join("\n");
    for (const [body, diagnostic] of [
      [link, /catalog link/], [table, /category table/],
      [status, /review status/], [studio, /studio-door summary/],
    ]) {
      assert.ok(body && source.includes(body), name + ": missing fixture");
      writeFileSync(path, source.replace(body, () => sample(body)));
      const result = f.run("lint.mjs");
      assert.equal(result.status, 1, name + ": fenced example counted");
      assert.match(result.stderr, diagnostic);
    }
    // Examples may repeat genuine headings and data without making those ambiguous.
    writeFileSync(path, source + "\n" + sample(["## Inbox & calendar", link, "", table].join("\n")));
    const visible = f.run("lint.mjs");
    assert.equal(visible.status, 0, visible.stderr);
    writeFileSync(path, source);
  }
});

test("lint rejects whitespace-only bot and author names at the source field", (t) => {
  const f = fixture(t);
  for (const [object, field, blank] of [
    [f.entry, "name", "   "],
    [f.entry.author, "author.name", "\u3000"],
  ]) {
    const original = object.name;
    object.name = blank;
    writeFileSync(join(f.dir, "catalog.json"), JSON.stringify(f.catalog));
    const result = f.run("lint.mjs");
    assert.equal(result.status, 1, result.stdout);
    assert.ok(result.stderr.includes(`${f.entry.slug}.${field}: bad format`), result.stderr);
    object.name = original;
  }
});
