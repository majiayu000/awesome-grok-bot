import assert from "node:assert/strict";
import test from "node:test";
import { updatedStudioCounts } from "./sync-studio-counts.mjs";

const en = "Studio doors (orchestrators, installers, front desks): **3** listed in [docs/studio-doors.md](docs/studio-doors.md).";
const zh = "工作室门（调度、安装器、前台）共 **3** 条，见 [docs/studio-doors.md](docs/studio-doors.md)。";

test("sync both visible counts without rewriting examples or line endings", () => {
  const docs = { "README.md": ["```md", en, "```", en, ""].join("\r\n"), "README.zh-CN.md": zh + "\n" };
  const read = (name) => docs[name];
  const changed = updatedStudioCounts(read, 0);
  assert.equal(changed.get("README.md"), ["```md", en, "```", en.replace("**3**", "**0**"), ""].join("\r\n"));
  assert.equal(changed.get("README.zh-CN.md"), zh.replace("**3**", "**0**") + "\n");
  Object.assign(docs, Object.fromEntries(changed));
  assert.equal(updatedStudioCounts(read, 0).size, 0);
});

test("both guides need one visible target before any updates are returned", () => {
  for (const bad of ["", zh + "\n" + zh, ["```", zh, "```"].join("\n")]) {
    const docs = { "README.md": en, "README.zh-CN.md": bad };
    assert.throws(() => updatedStudioCounts((name) => docs[name], 4), /README\.zh-CN\.md: expected one/);
    assert.equal(docs["README.md"], en);
  }
});
