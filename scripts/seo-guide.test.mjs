import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const guide = read("docs/seo.md");

test("public SEO instructions and copyable tasks do not depend on private workspace files", () => {
  // Check the prose and fenced tasks: an absolute path in either is unusable by a reader.
  const workspacePaths = guide.match(/(?:^|[\s`(（])\/workspace\/[^\s`)）]+/gm) || [];
  assert.deepEqual(workspacePaths.map((path) => path.replace(/^[\s`(（]+/, "")), []);
});

test("the SEO roster points only to shares in the checked-in catalog", () => {
  const catalog = new Set(JSON.parse(read("catalog.json")).entries.map((row) => row.import));
  const urls = [...guide.matchAll(/^\|[^\n|]+\|\s*(https:\/\/x\.ai\/bot\/[^\s|]+)\s*\|/gm)].map((m) => m[1]);
  assert.ok(urls.length > 0, "expected share links in the SEO roster");
  for (const url of urls) assert.ok(catalog.has(url), `Unknown catalog share: ${url}`);
});
