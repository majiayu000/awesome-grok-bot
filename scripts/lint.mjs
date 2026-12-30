#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { outsideFenceLines } from "./markdown-fences.mjs";
import { parseUniqueJson } from "./json-members.mjs";
import { studioCountPatterns } from "./sync-studio-counts.mjs";
import { escapeMarkdownSummary } from "./summary-markdown.mjs";
import { CATEGORY_META, MAX_MARKDOWN_BYTES, catalogFilesFor, catalogLinkLine } from "./catalog-files.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entrySchema = readJson(join(root, "schema", "entry.schema.json"));
for (const category of entrySchema.properties.category.enum) {
  if (!CATEGORY_META[category]) throw new Error(`Missing README metadata for category: ${category}`);
}
const SECRET_RES = [
  /ghp_[A-Za-z0-9]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /xox[baprs]-/,
  /api[_-]?key\s*=/i,
];
const PRIVATE_HOST = /\b(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)\b/i;
function checkMarkdownSize(name, text) {
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_MARKDOWN_BYTES) fail(`${name}: ${bytes} bytes exceeds ${MAX_MARKDOWN_BYTES} (GitHub stops rendering at 512000)`);
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function validateSchema(value, schema, label) {
  const actualType = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  if (schema.type && actualType !== schema.type) {
    fail(`${label}: expected ${schema.type}, got ${actualType}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    fail(`${label}: must be one of ${schema.enum.join(", ")}`);
  }
  if (typeof value === "string") {
    if (schema.minLength != null || schema.maxLength != null) {
      // JSON Schema counts Unicode code points, not UTF-16 code units.
      const length = [...value].length;
      if (schema.minLength != null && length < schema.minLength) fail(`${label}: too short (${length} characters, minimum ${schema.minLength})`);
      if (schema.maxLength != null && length > schema.maxLength) fail(`${label}: too long (${length} characters, maximum ${schema.maxLength})`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(`${label}: bad format`);
    if (schema.format === "date") {
      // An invalid month yields null; February 30 can roll over into March.
      const parsed = new Date(value + "T00:00:00Z").toJSON();
      if (!parsed || parsed.slice(0, 10) !== value) fail(`${label}: expected a real calendar date`);
    }
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) fail(`${label}: too few items`);
    if (schema.maxItems != null && value.length > schema.maxItems) fail(`${label}: too many items`);
    if (schema.items) value.forEach((item, index) => validateSchema(item, schema.items, `${label}[${index}]`));
  }
  if (actualType === "object") {
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) fail(`${label}: missing ${key}`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties || {}, key)) fail(`${label}: unexpected ${key}`);
      }
    }
    for (const [key, child] of Object.entries(schema.properties || {})) {
      if (Object.hasOwn(value, key)) validateSchema(value[key], child, `${label}.${key}`);
    }
  }
}

function readJson(path, contents) {
  try {
    return parseUniqueJson(contents ?? readFileSync(path, "utf8"));
  } catch (err) {
    fail(`${path}: ${err.message}`);
  }
}

function scanSecrets(label, text) {
  for (const re of SECRET_RES) {
    if (re.test(text)) fail(`${label}: secret-like string (${re})`);
  }
  if (PRIVATE_HOST.test(text)) fail(`${label}: private host`);
}

function walkFiles(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walkFiles(path, acc);
    else acc.push(path);
  }
  return acc;
}

function checkEntry(entry, label) {
  validateSchema(entry, entrySchema, label);
  if (excludedImports.has(entry.import)) fail(`${label}: financial-execution share is excluded pending documented maintainer verification`);
  for (const urlField of ["import", "demo", "source", "related"]) {
    const value = entry[urlField] || "";
    if (value && PRIVATE_HOST.test(value)) fail(`${label}: ${urlField} is a private host`);
  }
}

function punctuate(text) {
  return /[.!?。！？]$/.test(text) ? text : `${text}.`;
}

/** Escape Markdown link-label breakers so `[label](url)` cannot be hijacked. */
function escapeMarkdownLinkLabel(label) {
  return String(label).replace(/([\\\]])/g, "\\$1");
}

/** Escape HTML/Markdown metacharacters in plain (non-link) author text. */
function escapeMarkdownPlainText(text) {
  return String(text).replace(/([\\`*_{}[\]()#+.!|<>])/g, "\\$1");
}

function markdownLink(label, url) {
  return `[${escapeMarkdownLinkLabel(label)}](${url})`;
}

function catalogLineImport(line) {
  return line.match(/\]\((https:\/\/x\.ai\/bot\/[^)]+)\) - /)?.[1];
}

function expectedReadmeLine(entry, readmeName) {
  const chinese = readmeName === "README.zh-CN.md";
  const summary = entry[chinese ? "summary_zh" : "summary"];
  if (!summary) fail(`${readmeName}: ${entry.slug} is missing ${chinese ? "summary_zh" : "summary"}`);
  const author = entry.author.url
    ? markdownLink(entry.author.name, entry.author.url)
    : escapeMarkdownPlainText(entry.author.name);
  const hasTemplate = slugsOnDisk.includes(entry.slug);
  const notes = hasTemplate
    ? ` ${chinese ? "说明" : "Notes"}: [templates/${entry.slug}](../../templates/${entry.slug}/).`
    : "";
  return `- ${markdownLink(entry.name, entry.import)} - ${punctuate(escapeMarkdownSummary(summary))} ${author}.${notes}`;
}

const excludedImports = new Set(readJson(join(root, "catalog-exclusions.json")).entries.map((entry) => entry.import));

const catalogPath = join(root, "catalog.json");
const catalogText = readFileSync(catalogPath, "utf8");
scanSecrets("catalog.json", catalogText);
const catalog = readJson(catalogPath, catalogText);
if (!Array.isArray(catalog.entries)) fail("catalog.json: entries must be an array");

const templatesDir = join(root, "templates");
let slugsOnDisk = [];
try {
  slugsOnDisk = readdirSync(templatesDir).filter((name) =>
    statSync(join(templatesDir, name)).isDirectory()
  );
} catch {
  slugsOnDisk = [];
}

const catalogSlugs = new Set();
const catalogImports = new Set();
for (const entry of catalog.entries) {
  const label = `catalog.json:${entry.slug || "?"}`;
  checkEntry(entry, label);
  if (catalogSlugs.has(entry.slug)) fail(`catalog.json: duplicate slug ${entry.slug}`);
  catalogSlugs.add(entry.slug);
  if (catalogImports.has(entry.import)) fail(`catalog.json: duplicate import ${entry.import}`);
  catalogImports.add(entry.import);

  const dir = join(templatesDir, entry.slug);
  let hasDir = false;
  try {
    hasDir = statSync(dir).isDirectory();
  } catch {
    hasDir = false;
  }
  if (!hasDir) continue;

  for (const file of ["entry.json", "PROFILE.md", "SETUP.md"]) {
    const path = join(dir, file);
    let contents;
    try {
      contents = readFileSync(path, "utf8");
    } catch {
      fail(`missing ${path}`);
    }
    if (file.endsWith(".md") && !contents.trim()) {
      fail(`${entry.slug}/${file}: expected non-empty template documentation`);
    }
  }

  const fileEntry = readJson(join(dir, "entry.json"));
  checkEntry(fileEntry, `${entry.slug}/entry.json`);
  for (const field of ["first_safe_task", "approval_boundary"]) {
    const value = fileEntry[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      fail(`${entry.slug}/entry.json: templates/${entry.slug}/ requires non-empty ${field}`);
    }
  }
  if (!isDeepStrictEqual(fileEntry, entry)) {
    fail(`${entry.slug}/entry.json does not match catalog.json entry`);
  }
}

if (slugsOnDisk.length) {
  for (const path of walkFiles(templatesDir)) {
    scanSecrets(path, readFileSync(path, "utf8"));
  }
}

for (const slug of slugsOnDisk) {
  if (!catalogSlugs.has(slug)) fail(`templates/${slug} is not in catalog.json`);
}

for (const readmeName of ["README.md", "README.zh-CN.md"]) {
  const text = readFileSync(join(root, readmeName), "utf8");
  checkMarkdownSize(readmeName, text);
  const catalogLines = new Map();
  // Examples are not navigation, category counts, or visible review summaries.
  const lines = outsideFenceLines(text);
  if (lines.some((line) => line.startsWith("- [") && line.includes("](https://x.ai/bot/") && catalogImports.has(catalogLineImport(line)))) {
    fail(`${readmeName}: catalog entries belong in catalog/, not the README`);
  }
  // A correct link elsewhere in the file doesn't help someone following a category anchor.
  const headings = new Set(Object.values(CATEGORY_META).map(({ heading }) => `## ${heading}`));
  const byHeading = new Map();
  let section;
  for (const line of lines) {
    if (/^#{1,2}(?:\s|$)/.test(line)) {
      section = headings.has(line) ? line : null;
      if (!section) continue;
      if (byHeading.has(section)) fail(`${readmeName}: duplicate category heading "${section}"`);
      byHeading.set(section, []);
    } else if (/^(?:Full list \(|完整列表（)/.test(line) && line.includes("](catalog/")) {
      if (!section) fail(`${readmeName}: catalog link outside a category section: ${line}`);
      byHeading.get(section).push(line);
    }
  }
  for (const [category, meta] of Object.entries(CATEGORY_META)) {
    const count = catalog.entries.filter((entry) => entry.category === category).length;
    const heading = `## ${meta.heading}`;
    const links = byHeading.get(heading);
    const expected = catalogLinkLine(category, readmeName, count);
    if (links?.length !== 1 || links[0] !== expected) {
      fail(`${readmeName}: expected exactly one catalog link under "${heading}": ${expected}`);
    }
    // Index each list once per language and category. Keep every occurrence,
    // including repeats across numbered files, so duplicates cannot hide a gap.
    const byImport = new Map();
    catalogLines.set(category, byImport);
    let listed = 0;
    for (const rel of catalogFilesFor(category, readmeName)) {
      const catalogText = readFileSync(join(root, rel), "utf8");
      checkMarkdownSize(rel, catalogText);
      for (const [index, line] of outsideFenceLines(catalogText).entries()) {
        if (!line.startsWith("- [")) continue;
        listed++;
        const url = catalogLineImport(line);
        if (!url) continue;
        if (!byImport.has(url)) byImport.set(url, []);
        byImport.get(url).push({ location: `${rel}:${index + 1}`, line });
      }
    }
    if (listed !== count) fail(`catalog/${category}: ${listed} list lines, expected ${count} ${category} entries`);
  }
  for (const entry of catalog.entries) {
    const matches = catalogLines.get(entry.category).get(entry.import) ?? [];
    if (matches.length !== 1) {
      const where = matches.length
        ? matches.map(({ location }) => location).join(", ")
        : catalogFilesFor(entry.category, readmeName).join(", ");
      fail(`catalog/${entry.category}: expected one catalog line for ${entry.slug}, found ${matches.length} (${where})`);
    }
    if (matches[0].line !== expectedReadmeLine(entry, readmeName)) {
      fail(`${matches[0].location}: catalog line does not match ${entry.slug}`);
    }
  }

  // Verify the rendered table, not matching lines elsewhere in the document.
  // Its hand-written total is separate from the generated snapshot banner.
  const chinese = readmeName === "README.zh-CN.md";
  const header = chinese ? "| 分类 | 收录数 |" : "| Category | Listed |";
  const total = `| **${chinese ? "合计" : "Total"}** | **${catalog.entries.length}** |`;
  const start = lines.indexOf(header);
  const rows = [];
  for (let i = start + 2; lines[i]?.startsWith("|"); i++) rows.push(lines[i]);
  if (start < 0 || lines.lastIndexOf(header) !== start ||
      !/^\|(?:\s*:?-+:?\s*\|){2}$/.test(lines[start + 1]) ||
      rows.length !== Object.keys(CATEGORY_META).length + 1 || rows.at(-1) !== total) {
    fail(`${readmeName}: expected one category table ending in ${total}`);
  }
  for (const [category, meta] of Object.entries(CATEGORY_META)) {
    const count = catalog.entries.filter((entry) => entry.category === category).length;
    const row = `| [${meta.heading}](#${meta.anchor}) | ${count} |`;
    if (!rows.includes(row)) fail(`${readmeName}: missing or stale category row: ${row}`);
  }
  const verified = catalog.entries.filter((entry) => entry.verified).length;
  const status = readmeName === "README.md"
    ? `**${verified} verified / ${catalog.entries.length} listed**`
    : `**${verified} 条已核验 / ${catalog.entries.length} 条已收录**`;
  if (!lines.some((line) => line.includes(status))) fail(`${readmeName}: missing or stale review status: ${status}`);

  const studioDoorCount = catalog.entries.filter((entry) => entry.shelf === "studio-door").length;
  const studioDoors = readmeName === "README.md"
    ? `Studio doors (orchestrators, installers, front desks): **${studioDoorCount}** listed in [docs/studio-doors.md](docs/studio-doors.md).`
    : `工作室门（调度、安装器、前台）共 **${studioDoorCount}** 条，见 [docs/studio-doors.md](docs/studio-doors.md)。`;
  const summaries = lines.filter((line) => studioCountPatterns[readmeName].test(line));
  if (summaries.length > 1) fail(`${readmeName}: expected one visible Studio doors count, found ${summaries.length}`);
  if (summaries[0] !== studioDoors) fail(`${readmeName}: missing or stale studio-door summary: ${studioDoors}`);
}

// The READMEs link to this guide even for an empty shelf. Their count alone
// cannot catch a missing guide or a same-name link to a different share.
const doors = catalog.entries.filter((entry) => entry.shelf === "studio-door");
{
  const guide = "docs/studio-doors.md";
  let text;
  try {
    text = readFileSync(join(root, guide), "utf8");
  } catch {
    fail(`${guide}: cannot read generated studio guide`);
  }
  checkMarkdownSize(guide, text);
  const lines = outsideFenceLines(text);
  const counts = lines.filter((line) => line.startsWith("Generated from "));
  if (counts.length !== 1 || counts[0] !== `Generated from [catalog.json](../catalog.json). Count: **${doors.length}**.`) {
    fail(`${guide}: missing or stale studio-door count`);
  }
  const rows = lines.filter((line) => line.startsWith("- ["));
  const unique = new Set(rows);
  if (rows.length !== doors.length || unique.size !== doors.length) {
    fail(`${guide}: expected ${doors.length} distinct studio-door rows`);
  }
  for (const entry of doors) {
    const line = `- ${markdownLink(entry.name, entry.import)} - ${punctuate(escapeMarkdownSummary(entry.summary))}`;
    if (!unique.has(line)) fail(`${guide}: missing or stale studio-door row for ${entry.slug}`);
  }
}

const shelfCounts = { featured: 0, solid: 0, "studio-door": 0, aka: 0, raw: 0 };
for (const entry of catalog.entries) {
  if (!(entry.shelf in shelfCounts)) fail(`catalog.json:${entry.slug}: unexpected shelf ${entry.shelf}`);
  shelfCounts[entry.shelf]++;
}
console.log(
  `OK ${catalog.entries.length} entries (featured ${shelfCounts.featured}, solid ${shelfCounts.solid}, studio-door ${shelfCounts["studio-door"]}, aka ${shelfCounts.aka}, raw ${shelfCounts.raw})`
);
