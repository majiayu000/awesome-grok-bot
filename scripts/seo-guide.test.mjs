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

test("the catalog-growth checklist rebuilds snapshots before requiring lint or tests", () => {
  const routine = guide.split("**Routine when catalog grows**")[1]?.split("**Enable / homepage")[0];
  assert.ok(routine, "expected the Pages maintainer checklist");
  const commands = [...routine.matchAll(/`(npm run build:pages|node scripts\/lint\.mjs|npm run lint|npm test)`/g)]
    .map((match) => match[1]);
  assert.equal(commands[0], "npm run build:pages", "lint needs the regenerated README counts");
  assert.ok(commands.includes("npm test"), "check the regenerated outputs before committing");
});
