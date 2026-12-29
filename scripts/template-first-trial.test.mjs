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
