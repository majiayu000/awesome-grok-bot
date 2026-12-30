import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { catalogFilesFor } from "./catalog-files.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the published author URL pattern requires an HTTPS authority", () => {
  const schema = JSON.parse(readFileSync(join(root, "schema/entry.schema.json"), "utf8"));
  const pattern = new RegExp(schema.properties.author.properties.url.pattern);
  for (const value of ["https://#profile", "https://?author=fixture", "https://:443", "https:///"]) {
    assert.throws(() => new URL(value));
    assert.equal(pattern.test(value), false, value);
  }
  for (const value of [
    "https://example.invalid",
    "https://example.invalid./profile",
    "https://example.invalid:8443/profile?tab=about#contact",
    "https://example.invalid/profile%20name",
  ]) {
    assert.doesNotThrow(() => new URL(value));
    assert.equal(pattern.test(value), true, value);
  }
});

test("catalog lint rejects an author URL without a host even when both Markdown rows match", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "author-url-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "schema", "templates", "docs", "catalog"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  for (const name of ["catalog.json", "catalog-exclusions.json", "README.md", "README.zh-CN.md"]) {
    copyFileSync(join(root, name), join(dir, name));
  }
  const catalogPath = join(dir, "catalog.json");
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  const entry = catalog.entries.find((item) => item.slug === "mission-control");
  assert.ok(entry?.author.url);
  const run = () => spawnSync(process.execPath, [join(dir, "scripts/lint.mjs")], { encoding: "utf8" });
  function setAuthor(url) {
    const old = entry.author.url;
    for (const readme of ["README.md", "README.zh-CN.md"]) {
      let updated = 0;
      for (const rel of catalogFilesFor(entry.category, readme)) {
        const path = join(dir, rel);
        const lines = readFileSync(path, "utf8").split("\n");
        const index = lines.findIndex((line) => line.startsWith("- [") && line.includes("](" + entry.import + ") - "));
        if (index < 0) continue;
        assert.ok(lines[index].includes("](" + old + ")"));
        lines[index] = lines[index].replace("](" + old + ")", "](" + url + ")");
        writeFileSync(path, lines.join("\n"));
        updated++;
      }
      assert.equal(updated, 1);
    }
    entry.author.url = url;
    writeFileSync(catalogPath, JSON.stringify(catalog));
  }
  setAuthor("https://#profile");
  const invalid = run();
  assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
  assert.match(invalid.stderr, /catalog\.json:mission-control\.author\.url: bad format/);

  setAuthor("https://example.invalid:8443/profile?tab=about#contact");
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
});
