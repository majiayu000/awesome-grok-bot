import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("template lint rejects empty profile and setup guides", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "template-docs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "schema", "templates", "catalog"]) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  for (const name of ["catalog.json", "catalog-exclusions.json", "README.md", "README.zh-CN.md"]) {
    copyFileSync(join(root, name), join(dir, name));
  }
  mkdirSync(join(dir, "docs"));
  copyFileSync(join(root, "docs", "studio-doors.md"), join(dir, "docs", "studio-doors.md"));
  const lint = () => spawnSync(process.execPath, [join(dir, "scripts", "lint.mjs")], { encoding: "utf8" });
  for (const [file, blank] of [["PROFILE.md", ""], ["SETUP.md", " \t\n\u3000"]]) {
    const path = join(dir, "templates", "work", file);
    const original = readFileSync(path);
    writeFileSync(path, blank);
    const result = lint();
    assert.equal(result.status, 1, `accepted blank ${file}`);
    assert.ok(result.stderr.includes(`work/${file}: expected non-empty template documentation`), result.stderr);
    writeFileSync(path, original);
  }
  const restored = lint();
  assert.equal(restored.status, 0, restored.stderr);
});
