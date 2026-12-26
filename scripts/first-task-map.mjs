import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { escapeMarkdownSummary } from "./summary-markdown.mjs";

const file = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(file(name), "utf8");

// Fenced examples are not rendered guide headings or table rows. Keep a
// blank line in their place so the existing contiguous-table check still works.
function visibleGuide(markdown) {
  let fence = "";
  return markdown.replaceAll("\r\n", "\n").split("\n").map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && /^[ \t]*$/.test(marker[2])) fence = "";
      return "";
    }
    if (marker && (marker[1][0] === "~" || !marker[2].includes("`"))) {
      fence = marker[1];
      return "";
    }
    return line;
  }).join("\n");
}

// Only the first column of the guide's table identifies a share. Never use a
// name match, an example URL in a task, or text elsewhere in the document.
function guideRows(markdown, heading, known) {
  const sections = visibleGuide(markdown).split(/^## /m).slice(1).filter((s) => s.startsWith(`${heading}\n`));
  if (sections.length !== 1) throw new Error(`Expected one section: ${heading}`);
  const lines = sections[0].split("\n");
  const rows = lines.filter((line) => line.startsWith("|"));
  if (rows.length < 3 || !/^\|(?:\s*:?-+:?\s*\|){3}$/.test(rows[1])) {
    throw new Error(`Expected a task table: ${heading}`);
  }
  // A break ends the Markdown table; later pipe rows have no row number in it.
  const start = lines.indexOf(rows[0]);
  if (rows.some((row, i) => lines[start + i] !== row)) {
    throw new Error(`Non-contiguous task table: ${heading}`);
  }
  const byShare = new Map();
  for (const row of rows.slice(2)) {
    const cells = row.split(/(?<!\\)\|/).map((cell) => cell.trim());
    if (cells.length !== 5 || cells[0] || cells[4] || !cells[2] || !cells[3]) {
      throw new Error(`Malformed task row: ${heading}`);
    }
    const url = cells[1].match(/^\[[^\]]+\]\((https:\/\/x\.ai\/bot\/[A-Za-z0-9_-]+)\)$/)?.[1];
    if (!url || !known.has(url) || byShare.has(url)) throw new Error(`Invalid or duplicate share: ${heading}`);
    byShare.set(url, byShare.size + 1);
  }
  return byShare;
}

export function taskMap(entries, starters, checks) {
  const known = new Set(entries.map((entry) => entry.import));
  const first = guideRows(starters, "Choose a starter / 选一个开始", known);
  const review = guideRows(checks, "Run a documented first task", known);
  return entries.filter((entry) => entry.shelf === "featured").map((entry) => ({
    slug: entry.slug, name: entry.name, share: entry.import,
    starterRow: first.get(entry.import) ?? null,
    checkRow: review.get(entry.import) ?? null,
  }));
}

export function readMap() {
  return taskMap(JSON.parse(read("catalog.json")).entries, read("docs/first-ten-bots.md"), read("docs/vetting.md"));
}

export function renderMap(rows) {
  const hasGuide = (row) => row.starterRow || row.checkRow;
  const documented = rows.filter(hasGuide);
  const missing = rows.filter((row) => !hasGuide(row));
  const covered = documented.length;
  const link = (row, path) => row ? `[Row ${row} / 第 ${row} 行](../docs/${path})` : "—";
  return [
    "# First tasks for Featured bots / 精选 Bot 首测索引",
    "",
    `**${covered}/${rows.length}** Featured bots have an example in at least one guide. Read the numbered data row, excluding the header. A dash means that guide has no example for the share.`,
    "",
    `**${rows.length}** 条精选中有 **${covered}** 条附有试用示例。行号从表头下第一行算起，横线表示该指南未覆盖。`,
    "",
    "These are proposed tasks, not run results. / 以下是试用方案，不是实测结果。[Verification criteria / 核验标准](../docs/vetting.md#verified)",
    "",
    "| Featured Bot / 精选 | Starter task / 入门任务 | What to check / 验收要点 |",
    "| --- | --- | --- |",
    ...[...documented, ...missing].map((row) => {
      const name = escapeMarkdownSummary(row.name).replace(/([|*_~!&])/g, "\\$1");
      return `| ${name} | ${link(row.starterRow, "first-ten-bots.md")} | ${link(row.checkRow, "vetting.md#run-a-documented-first-task")} |`;
    }),
    "",
    "<!-- Regenerate: node scripts/first-task-map.mjs --write -->",
    "",
  ].join("\n");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rows = readMap();
  if (process.argv.includes("--write")) writeFileSync(file("catalog/README.md"), renderMap(rows));
  else console.log(JSON.stringify(rows, null, 2));
}
