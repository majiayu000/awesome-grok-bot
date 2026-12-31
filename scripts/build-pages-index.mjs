#!/usr/bin/env node
/**
 * Build a slim search index for GitHub Pages (docs/).
 * Run after catalog.json changes: node scripts/build-pages-index.mjs
 */
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { browsePages, managedPage, MAX_HTML_BYTES, PAGE_HEADER, SITE } from "./browse-pages.mjs";
import { CATEGORY_META, catalogFilesFor } from "./catalog-files.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--check")) {
  console.error("Usage: node scripts/build-pages-index.mjs [--check]");
  process.exit(2);
}
const check = args.includes("--check");
const outputs = new Map();
function emit(path, content) {
  outputs.set(path, content);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(readFileSync(join(root, "catalog.json"), "utf8"));
if (!Array.isArray(catalog.entries)) {
  console.error("catalog.json: entries must be an array");
  process.exit(1);
}

const shelves = { featured: 0, solid: 0, "studio-door": 0, aka: 0, raw: 0 };
const categories = {};
let verified = 0;

const entries = catalog.entries.map((e) => {
  if (typeof e.verified !== "boolean") throw new Error(`catalog.json:${e.slug}: verified must be a boolean`);
  if (typeof e.shelf !== "string" || !Object.hasOwn(shelves, e.shelf)) {
    throw new Error(`catalog.json:${e.slug}: expected a known editorial shelf`);
  }
  // Keep the generated index compatible with Pages boot's all-row render check.
  if (typeof e.name !== "string") throw new Error(`catalog.json:${e.slug}: name must be a string`);
  if (e.tags !== undefined && (!Array.isArray(e.tags) || e.tags.some((tag) => typeof tag !== "string"))) {
    throw new Error(`catalog.json:${e.slug}: tags must be an array of strings`);
  }
  shelves[e.shelf]++;
  categories[e.category] = (categories[e.category] || 0) + 1;
  if (e.verified) verified++;
  return {
    slug: e.slug,
    name: e.name,
    summary: e.summary,
    summary_zh: e.summary_zh || "",
    import: e.import,
    category: e.category,
    tags: Array.isArray(e.tags) ? e.tags : [],
    shelf: e.shelf,
    author: e.author?.name || "",
    verified: e.verified,
  };
});

function snapshotDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  // Parsing alone can normalize an impossible day into the following month.
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : "";
}

const index = {
  // No wall-clock fallback: an omitted date must produce identical bytes tomorrow.
  generated: snapshotDay(catalog.generated),
  source: catalog.source || "https://github.com/majiayu000/awesome-grok-bot",
  count: entries.length,
  verified,
  shelves,
  categories,
  entries,
};
const snapshotDate = index.generated;

const out = join(root, "docs", "catalog-index.json");
emit(out, JSON.stringify(index));

// Keep the search index global; the no-script catalog uses ordinary HTML links.
const browseDir = join(root, "docs", "browse");
const { links, pages } = browsePages(entries);
for (const [name, content] of pages) emit(join(browseDir, name), content);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
// Initial highlights occupy the same space before the asynchronous index arrives.
const categoriesEn = { "coding-shipping": "Coding & shipping", "inbox-calendar": "Inbox & calendar", "research-briefings": "Research & briefings", "customer-sales": "Customer & sales", "finance-ops": "Finance & ops", "content-publishing": "Content & publishing", "personal-admin": "Personal admin", "teams-handoffs": "Teams & handoffs" };
const highlightCard = (entry) => `<article class="card ${entry.shelf}">
  <div class="card-top"><h3 class="name"><a href="${escapeHtml(entry.import)}" target="_blank" rel="noopener noreferrer">${escapeHtml(entry.name)}</a></h3><span class="tag ${entry.shelf === "featured" ? "shelf-feat" : "shelf-door"}">${entry.shelf}</span></div>
  <p class="summary">${escapeHtml(entry.summary)}</p>
  <div class="row"><span class="tag">${escapeHtml(categoriesEn[entry.category] || entry.category)}</span><span class="tag ${entry.verified ? "verified-yes" : "verified-no"}">${entry.verified ? "verified" : "unverified"}</span>${entry.tags.slice(0, 4).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>
  <div class="row" style="color:var(--muted);font-size:0.78rem">by ${escapeHtml(entry.author || "—")}</div>
  <div class="actions"><a class="btn" href="${escapeHtml(entry.import)}" target="_blank" rel="noopener noreferrer">Open share</a><a class="btn ghost" href="https://github.com/majiayu000/awesome-grok-bot" target="_blank" rel="noopener noreferrer">Catalog on GitHub</a></div>
</article>`;
const featured = entries.filter(entry => entry.shelf === "featured");
const doors = entries.filter(entry => entry.shelf === "studio-door").slice(0, 8);
const pagePath = join(root, "docs", "index.html");
function replaceRequired(text, pattern, replacement, label, file = "docs/index.html") {
  const matches = [...text.matchAll(new RegExp(pattern.source, "g"))];
  if (matches.length !== 1) {
    throw new Error(`${file}: expected exactly one ${label}, found ${matches.length}`);
  }
  return text.replace(pattern, replacement);
}
function replaceRegion(text, region, content, file = "docs/index.html") {
  const start = `<!-- generated:${region}-start -->`;
  const end = `<!-- generated:${region}-end -->`;
  for (const marker of [start, end]) {
    if (text.split(marker).length !== 2) {
      throw new Error(`${file}: expected exactly one ${marker}`);
    }
  }
  return replaceRequired(text, new RegExp(`${start}[\\s\\S]*?${end}`),
    () => `${start}\n${content}\n${end}`, `${region} marker pair in order`, file);
}
// Validate the original template before any replacement can erase malformed
// markers or anchors nested inside another generated region.
const originalPage = readFileSync(pagePath, "utf8");
const regions = ["catalog", "featured", "doors"].map((region) => {
  replaceRegion(originalPage, region, "");
  const start = `<!-- generated:${region}-start -->`;
  const end = `<!-- generated:${region}-end -->`;
  return { region, start: originalPage.indexOf(start), end: originalPage.indexOf(end) + end.length };
}).sort((a, b) => a.start - b.start);
for (let i = 1; i < regions.length; i++) {
  if (regions[i].start < regions[i - 1].end) {
    throw new Error(`docs/index.html: generated regions overlap (${regions[i - 1].region}, ${regions[i].region})`);
  }
}
function validateAnchor(pattern, label) {
  replaceRequired(originalPage, pattern, "", label);
  const match = originalPage.match(pattern);
  if (regions.some(({ start, end }) => match.index < end && match.index + match[0].length > start)) {
    throw new Error(`docs/index.html: ${label} overlaps a generated region`);
  }
}
const snapshotFields = [
  [/(<strong id="count">)[^<]*(<\/strong>)/, entries.length, "count anchor"],
  [/(<strong id="verified">)[^<]*(<\/strong>)/, verified, "verified count anchor"],
  [/(<span id="snapshotDate">)[^<]*(<\/span>)/, snapshotDate || "—", "snapshot date anchor"],
];
for (const [pattern, , label] of snapshotFields) validateAnchor(pattern, label);
for (const section of ["featuredBlock", "doorsBlock"]) {
  validateAnchor(new RegExp(`(<section class="block" id="${section}")(?: hidden)?(>)`),
    `${section} section anchor`);
}
let page = replaceRegion(originalPage, "catalog", links);
for (const [pattern, value, label] of snapshotFields) {
  page = replaceRequired(page, pattern, (_, start, end) => `${start}${value}${end}`, label);
}
for (const [region, section, list] of [["featured", "featuredBlock", featured], ["doors", "doorsBlock", doors]]) {
  page = replaceRegion(page, region, list.map(highlightCard).join("\n"));
  page = replaceRequired(page, new RegExp(`(<section class="block" id="${section}")(?: hidden)?(>)`),
    (_, start, end) => `${start}${list.length ? "" : " hidden"}${end}`, `${section} section anchor`);
}
if (Buffer.byteLength(page) > MAX_HTML_BYTES) throw new Error("docs/index.html exceeds byte budget");
emit(pagePath, page);
const readmeSnapshots = [
  ["README.md", `Catalog snapshot · ${snapshotDate || "date unavailable"} · **${verified} verified / ${entries.length} listed**`],
  ["README.zh-CN.md", `目录快照 · ${snapshotDate || "日期未记录"} · **${verified} 条已核验 / ${entries.length} 条已收录**`],
];
for (const [file, summary] of readmeSnapshots) {
  const path = join(root, file);
  emit(path, replaceRegion(readFileSync(path, "utf8"), "catalog-snapshot", summary, file));
}
emit(join(root, "docs", "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[SITE, ...[...pages.keys()].map((file) => SITE + "browse/" + file)].map((url) => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`);
emit(
  join(root, "docs", "robots.txt"),
  "User-agent: *\nAllow: /\n\nSitemap: https://majiayu000.github.io/awesome-grok-bot/sitemap.xml\n",
);

// Keep discovery metadata in sync without changing its hand-written links/prose.
const llmsPath = join(root, "llms.txt");
let llms = readFileSync(llmsPath, "utf8");
// Point directly at every Markdown volume, including numbered continuations.
const catalogPaths = ["README.md", "README.zh-CN.md"].flatMap((readme) =>
  Object.keys(CATEGORY_META).flatMap((category) => catalogFilesFor(category, readme)));
for (const [pattern, replacement] of [
  [/^Per-category share lists \(Markdown\):.*$/m, `Per-category share lists (Markdown): ${catalogPaths.join(", ")}`],
  [/^> \d+ live x\.ai\/bot shares/m, `> ${entries.length} live x.ai/bot shares`],
  [/^\d+ live shares in catalog\.json:/m, `${entries.length} live shares in catalog.json:`],
  [/^Verification:.*$/m,
    `Verification: ${verified} verified / ${entries.length} listed. Verified means a maintainer imported the share and ran a documented safe first task. Featured is editorial, not verification.`],
  [/^Shelf \(editorial\): .*? — see docs\/studio-doors\.md$/m,
    `Shelf (editorial): featured ${shelves.featured}, ${shelves.solid ? `solid ${shelves.solid}, ` : ""}studio-door ${shelves["studio-door"]}, aka ${shelves.aka}, raw ${shelves.raw} — see docs/studio-doors.md`],
]) {
  const matches = [...llms.matchAll(new RegExp(pattern.source, "gm"))];
  if (matches.length === 0) throw new Error(`llms.txt: missing generated count line (${pattern})`);
  if (matches.length !== 1) throw new Error(`llms.txt: expected exactly one generated count line (${pattern}), found ${matches.length}`);
  llms = llms.replace(pattern, () => replacement);
}
emit(llmsPath, llms);
// Pages serves docs/, not the repository root.
emit(join(root, "docs", "llms.txt"), llms);

// Check ownership before writing anything. Never follow a symlink or remove
// an unrelated file when a category shrinks or disappears.
const dir = readdirSync(join(root, "docs"), { withFileTypes: true }).find((item) => item.name === "browse");
if (dir && !dir.isDirectory()) throw new Error("docs/browse must be a real directory");
const obsolete = [];
for (const item of dir ? readdirSync(browseDir, { withFileTypes: true }) : []) {
  if (!item.name.endsWith(".html")) continue;
  const path = join(browseDir, item.name);
  if (!item.isFile() || !managedPage(item.name) || !readFileSync(path, "utf8").startsWith(PAGE_HEADER)) {
    throw new Error(`Refusing to manage unrecognized docs/browse/${item.name}`);
  }
  if (!outputs.has(path)) obsolete.push(path);
}

let stale = false;
if (!check && !dir && pages.size) mkdirSync(browseDir);
for (const [path, content] of outputs) {
  if (check) {
    let current;
    try { current = readFileSync(path, "utf8"); } catch { /* missing output is stale */ }
    if (current !== content) {
      console.error(`${path.slice(root.length + 1)}: missing or stale generated output; run npm run build:pages`);
      stale = true;
    }
  } else {
    writeFileSync(path, content);
  }
}
for (const path of obsolete) {
  if (check) {
    console.error(`${path.slice(root.length + 1)}: obsolete generated page; run npm run build:pages`);
    stale = true;
  } else {
    unlinkSync(path);
  }
}
if (stale) process.exitCode = 1;
if (!stale) console.log(`${check ? "Checked" : "Wrote"} generated catalog outputs (${entries.length} entries)`);
