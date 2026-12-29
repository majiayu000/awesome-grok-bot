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

function checkRoster(markdown, catalog) {
  const roster = markdown.split(/^## Recommended bot pack\b[^\n]*/m)[1]?.split(/^## /m)[0];
  assert.ok(roster, "expected the recommended bot pack");
  const lines = roster.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\|\s*Role\s*\|\s*Share\s*\|\s*Job\s*\|?\s*$/.test(line));
  assert.ok(start >= 0, "expected the roster table");
  assert.match(lines[start + 1] ?? "", /^\|(?:\s*:?-{3,}:?\s*\|){2}\s*:?-{3,}:?\s*\|?\s*$/);
  let count = 0;
  for (const line of lines.slice(start + 2)) {
    if (!line.trim()) break;
    const [, role, share] = line.trim().split("|");
    const url = share?.trim() || "";
    assert.ok(role?.trim() && catalog.has(url), `Unknown catalog share: ${url || "(empty)"}`);
    count++;
  }
  assert.ok(count > 0, "expected at least one roster share");
}

test("the SEO roster points only to shares in the checked-in catalog", () => {
  checkRoster(guide, new Set(JSON.parse(read("catalog.json")).entries.map((row) => row.import)));
});

test("one recognized URL cannot mask a broken sibling share cell", () => {
  const valid = "https://x.ai/bot/fixture";
  const catalog = new Set([valid]);
  const table = ["## Recommended bot pack", "| Role | Share | Job |", "| --- | --- | --- |",
    `| First | ${valid} | Draft |`];
  for (const share of ["", "TBD", "https://example.invalid/bot/fixture", valid + "-unknown"]) {
    assert.throws(() => checkRoster([...table, `| Second | ${share} | Review |`].join("\n"), catalog),
      /Unknown catalog share/);
  }
});

test("the catalog-growth checklist rebuilds snapshots before requiring lint or tests", () => {
  const routine = guide.split("**Routine when catalog grows**")[1]?.split("**Enable / homepage")[0];
  assert.ok(routine, "expected the Pages maintainer checklist");
  const commands = [...routine.matchAll(/`(npm run build:pages|node scripts\/lint\.mjs|npm run lint|npm test)`/g)]
    .map((match) => match[1]);
  assert.equal(commands[0], "npm run build:pages", "lint needs the regenerated README counts");
  assert.ok(commands.includes("npm test"), "check the regenerated outputs before committing");
});
