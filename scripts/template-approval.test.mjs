import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { outsideFenceLines } from "./markdown-fences.mjs";

const templates = new URL("../templates/", import.meta.url);
for (const dir of readdirSync(templates, { withFileTypes: true }).filter((dir) => dir.isDirectory())) {
  test(dir.name + ": setup shows the catalog approval boundary before optional connections", () => {
    const read = (file) => readFileSync(new URL(dir.name + "/" + file, templates), "utf8");
    const { approval_boundary } = JSON.parse(read("entry.json"));
    const lines = outsideFenceLines(read("SETUP.md"));
    const setup = lines.indexOf("## Optional setup after the trial");
    assert.ok(setup >= 0, "missing optional setup section");
    assert.ok(lines.slice(0, setup).includes(approval_boundary),
      "show the ongoing approval boundary before suggesting connections");
  });
}
