import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import test from "node:test";
import { outsideFenceLines } from "./markdown-fences.mjs";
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

function galleryLinkResolves(markdown, contentsTitle, galleryTitle) {
  const sections = outsideFenceLines(markdown).join("\n").split(/^## /m).slice(1);
  const contents = sections.find((section) => section.startsWith(contentsTitle + "\n"));
  // Both target headings are one plain word; no general GitHub slug parser is needed.
  const target = galleryTitle.toLowerCase();
  return !!contents?.split("\n").some((line) => /^- \[[^\]]+\]\(#[^)]+\)$/.test(line) &&
    line.endsWith(`](#${target})`)) && sections.some((section) => section.startsWith(galleryTitle + "\n"));
}

test("each README can reach its community galleries from Contents", () => {
  for (const [file, contents, gallery] of [["README.md", "Contents", "Related"], ["README.zh-CN.md", "目录", "相关"]]) {
    const markdown = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    assert.ok(galleryLinkResolves(markdown, contents, gallery), file + ": missing gallery navigation");
  }
});

test("a gallery link outside Contents or a heading in a code example does not count", () => {
  const contents = "## Contents\n- [Gallery](#related)\n";
  const heading = "## Related\n";
  assert.equal(galleryLinkResolves(contents + "```md\n" + heading + "```\n", "Contents", "Related"), false);
  assert.equal(galleryLinkResolves("## Contents\n## Notes\n- [Gallery](#related)\n" + heading, "Contents", "Related"), false);
});
