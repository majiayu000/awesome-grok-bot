import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the six published setup guides lead with a disconnected first task", () => {
  for (const slug of ["dr-eggbot", "fixer", "home-robots", "life", "webby", "work"]) {
    const read = (file) => readFileSync(new URL("../templates/" + slug + "/" + file, import.meta.url), "utf8");
    const setup = read("SETUP.md").replaceAll("\r\n", "\n");
    const { first_safe_task: task } = JSON.parse(read("entry.json"));
    const trial = setup.indexOf("## First safe task\n");
    const later = setup.indexOf("## Optional setup after the trial\n");
    assert.ok(trial >= 0 && later > trial, slug + ": keep optional connections after the trial");
    assert.match(setup.slice(0, trial), /\]\(\.\.\/\.\.\/docs\/vetting\.md#checklist\)/, slug);
    assert.doesNotMatch(setup.slice(0, later), /^(?:\d+\.\s+)?Reconnect\b/im, slug);
    assert.ok(setup.slice(trial, later).includes(task), slug + ": use the catalog first task");
  }
});

test("the Work + Life pack presents both catalog tasks before optional connections", () => {
  const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const pack = read("packs/two-door-work-life.md");
  const end = pack.indexOf("\n## Optional setup after both trials\n");
  assert.ok(end > 0, "missing boundary between the trials and optional setup");
  const trial = pack.slice(0, end);
  assert.doesNotMatch(trial, /\breconnect\b/i);
  for (const door of ["work", "life"]) {
    const { first_safe_task } = JSON.parse(read(`templates/${door}/entry.json`));
    assert.ok(trial.includes(first_safe_task), door + ": missing catalog first task");
  }
});
