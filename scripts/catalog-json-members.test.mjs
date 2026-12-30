import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { parseUniqueJson } from "./json-members.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "catalog-json-members-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "schema", "templates", "docs", "catalog"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  for (const name of ["catalog.json", "catalog-exclusions.json", "README.md", "README.zh-CN.md"]) {
    copyFileSync(join(root, name), join(dir, name));
  }
  return {
    read: (name) => readFileSync(join(dir, name), "utf8"),
    write: (name, text) => writeFileSync(join(dir, name), text),
    lint: () => spawnSync(process.execPath, [join(dir, "scripts/lint.mjs")], { encoding: "utf8" }),
  };
}

test("lint must not select the last of contradictory catalog verification members", (t) => {
  const f = fixture(t);
  const catalog = JSON.parse(f.read("catalog.json"));
  const entry = catalog.entries.find((item) => item.slug === "mission-control");
  assert.equal(entry?.verified, false);
  const original = JSON.stringify(entry);
  const duplicate = original.replace('"verified":false', '"\\u0076erified":true,"verified":false');
  assert.notEqual(duplicate, original);
  f.write("catalog.json", JSON.stringify(catalog).replace(original, duplicate));
  const result = f.lint();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /catalog\.json: Duplicate JSON member "verified"/);
});

test("lint must not collapse contradictory nested template metadata before comparison", (t) => {
  const f = fixture(t);
  const file = "templates/work/entry.json";
  const template = JSON.parse(f.read(file));
  const author = JSON.stringify(template.author);
  const duplicate = author.replace('{"name":', '{"name":"fixture earlier author","name":');
  assert.notEqual(duplicate, author);
  f.write(file, JSON.stringify(template).replace(author, duplicate));
  const result = f.lint();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /templates[/\\]work[/\\]entry\.json: Duplicate JSON member "name"/);
});

test("JSON member identity is scoped to each object and uses decoded key names", () => {
  const valid = '{"first":{"x":1},"items":[{"x":2},{"x":3}],"text":"{\\"x\\": \\"x\\"}, comma","__proto__":"ordinary"}';
  assert.deepEqual(parseUniqueJson(valid), JSON.parse(valid));
  assert.deepEqual(parseUniqueJson('[1, true, null, {"x":2}, {"x":3}]'), [1, true, null, { x: 2 }, { x: 3 }]);
  for (const text of [
    '{"x":1,"x":2}',
    '{"outer":{"x":1,"\\u0078":2}}',
    '[{"x":1,"x":2}]',
    '{"x":[],"x":[]}',
  ]) {
    assert.throws(() => parseUniqueJson(text), /Duplicate JSON member "x"/);
  }
  assert.throws(() => parseUniqueJson('{"x":1,}'), SyntaxError);
});
