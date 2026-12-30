import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { outsideFenceLines } from "./markdown-fences.mjs";
import { escapeMarkdownSummary } from "./summary-markdown.mjs";

const file = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(file(name), "utf8");

// Only the first column of the guide's table identifies a share. Never use a
// name match, an example URL in a task, or text elsewhere in the document.
function guideRows(markdown, heading, known) {
  // A sibling H2 or a new top-level section ends the task guide. Tables
  // below it belong to that section, even if there was no table above.
  const sections = [];
  let current;
  for (const line of outsideFenceLines(markdown)) {
    const boundary = /^ {0,3}(#{1,2})(?:[ \t]+(.*)|$)/.exec(line);
    if (boundary) {
      const title = (boundary[2] || "").replace(/[ \t]+#+[ \t]*$/, "").trim();
      current = boundary[1] === "##" && title === heading ? [] : null;
      if (current) sections.push(current);
    } else if (current) {
      // A pipe table can start with up to three spaces without becoming an indented code block.
      current.push(line.replace(/^ {1,3}(?=\|)/, ""));
    }
  }
  if (sections.length !== 1) throw new Error(`Expected one section: ${heading}`);
  const [lines] = sections;
  // GFM does not require a leading border on data rows. Inside the guide
  // table, a first-column share link still identifies a row without it.
  let inTable = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inTable && /^ {0,3}\[/.test(line) && /(?<!\\)\|/.test(line)) {
      lines[i] = "| " + line.trimStart();
    }
    inTable = lines[i].startsWith("|");
  }
  const rows = lines.filter((line) => line.startsWith("|"));
  if (rows.length < 3 || !/^\|(?:\s*:?-+:?\s*\|){2}\s*:?-+:?\s*\|?[ \t]*$/.test(rows[1])) {
    throw new Error(`Expected a task table: ${heading}`);
  }
  // GFM treats the entire block as prose if the header and delimiter widths differ.
  const header = rows[0].trimEnd().split(/(?<!\\)\|/).slice(1);
  if (header.at(-1) === "") header.pop(); // optional closing pipe
  if (header.length !== 3) throw new Error(`Expected a three-column task header: ${heading}`);
  // A break ends the Markdown table; later pipe rows have no row number in it.
  const start = lines.indexOf(rows[0]);
  if (rows.some((row, i) => lines[start + i] !== row)) {
    throw new Error(`Non-contiguous task table: ${heading}`);
  }
  const byShare = new Map();
  for (const row of rows.slice(2)) {
    const cells = row.split(/(?<!\\)\|/).map((cell) => cell.trim());
    if (cells.at(-1) === "") cells.pop(); // optional closing pipe, as in the header
    if (cells.length !== 4 || cells[0] || !cells[2] || !cells[3]) {
      throw new Error(`Malformed task row: ${heading}`);
    }
    const url = cells[1].match(/^\[(?:\\[^\r\n]|[^\[\]\\\r\n])+\]\((https:\/\/x\.ai\/bot\/[A-Za-z0-9_-]+)\)$/)?.[1];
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
