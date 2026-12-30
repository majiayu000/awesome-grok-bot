import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { outsideFenceLines } from "./markdown-fences.mjs";

export const studioCountPatterns = {
  "README.md": /^(Studio doors \(orchestrators, installers, front desks\): \*\*)\d+(\*\* listed in \[docs\/studio-doors\.md\]\(docs\/studio-doors\.md\)\.)$/,
  "README.zh-CN.md": /^(工作室门（调度、安装器、前台）共 \*\*)\d+(\*\* 条，见 \[docs\/studio-doors\.md\]\(docs\/studio-doors\.md\)。)$/,
};

export function updatedStudioCounts(read, count) {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid studio-door count");
  const updates = new Map();
  for (const [name, pattern] of Object.entries(studioCountPatterns)) {
    const original = read(name);
    const matches = outsideFenceLines(original).flatMap((line, i) => pattern.test(line) ? [i] : []);
    if (matches.length !== 1) throw new Error(name + ": expected one visible Studio doors count");
    const lines = original.split("\n");
    const i = matches[0];
    const cr = lines[i].endsWith("\r") ? "\r" : "";
    lines[i] = lines[i].replace(/\r$/, "").replace(pattern, (_, left, right) => left + count + right) + cr;
    const updated = lines.join("\n");
    if (updated !== original) updates.set(name, updated);
  }
  return updates;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const path = (name) => new URL("../" + name, import.meta.url);
  const read = (name) => readFileSync(path(name), "utf8");
  const count = JSON.parse(read("catalog.json")).entries.filter((e) => e.shelf === "studio-door").length;
  for (const [name, text] of updatedStudioCounts(read, count)) writeFileSync(path(name), text);
}
