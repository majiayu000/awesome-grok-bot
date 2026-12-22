import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import test from "node:test";
import { CATEGORY_META, catalogFilesFor } from "./catalog-files.mjs";

// Match the catalog's dedicated navigation line, never links inside a listing.
function checkNavigation(markdown, path, readme, neighbors) {
  const lines = markdown.split(/\r?\n/);
  const firstRow = lines.findIndex((line) => line.startsWith("- ["));
  const header = lines.slice(0, firstRow < 0 ? undefined : firstRow);
  const [title, nav = ""] = header.filter((line) => line.trim());
  assert.match(title ?? "", /^# /, path);
  assert.ok(nav.startsWith(readme === "README.md" ? "Back to [README](" : "返回 [README]("), path);
  const links = Array.from(nav.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g), (match) => match.slice(1));
  assert.deepEqual(links, [
    ["README", `../../${readme}`],
    ...neighbors.map((name) => [name, name]),
  ], path);
}

test("each catalog volume links back to its language and to adjacent parts", () => {
  for (const readme of ["README.md", "README.zh-CN.md"]) {
    for (const category of Object.keys(CATEGORY_META)) {
      const files = catalogFilesFor(category, readme);
      for (const [i, path] of files.entries()) {
        const neighbors = [files[i - 1], files[i + 1]].filter(Boolean).map((file) => basename(file));
        checkNavigation(readFileSync(new URL("../" + path, import.meta.url), "utf8"), path, readme, neighbors);
      }
    }
  }
});
