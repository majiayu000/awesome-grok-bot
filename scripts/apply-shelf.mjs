#!/usr/bin/env node
/**
 * Re-runnable shelf stratification for catalog.json.
 * Defaults raw, then studio-door heuristics, optional solid, featured seed, aka for name dupes.
 * Featured always wins. Template and pack entries are never demoted by name.
 * Syncs templates entry.json when present.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeMarkdownSummary } from "./summary-markdown.mjs";
import { outsideFenceLines } from "./markdown-fences.mjs";
import { parseUniqueJson } from "./json-members.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = join(root, "catalog.json");
const templatesDir = join(root, "templates");
const packsDir = join(root, "packs");

/** Seed order for featured (import URL path ids). Featured wins over other auto marks. */
const FEATURED_IMPORT_IDS = [
  "z7xup0Ax1SBl2K84PELqF",
  "4VEl6mp1QrsvvjTFR-qE_",
  "ES3LVns98INeXAoYwef_f",
  "XJCoBm6z7qjAnt9ScG8i7",
  "ScOhH1qaoq4XdoYhisagg",
  "WFW6_5N596TQpWCRjRZ5w",
  "WW-UbmTKXn79q0yXapvJE",
  "W0LrVwNwsRHhFY4PG7586",
  "fePZGiWiTZP9n4BoKIlMY",
  "JZAccYtlRFvDSU2CnMnkZ",
  "k_7pPRlHeZc2cku1zvVqr",
  "MzuJZpvaIK2KpexUVY-V0",
  "gCWYD009F66A3XDEYdZgf",
  "4Kert6xnfaArPgZmyJi5M",
  "cp_nk3ftrAgaKbYONW6fa",
  "hbzAWQX-CBMF2uAa00jEs",
  "E_j1gMmT7KLW4HWbMV2nK",
  "ljzXIgAQcGOV0QxYjHH8I",
  "sCd3BcjAeQrr77Qrg1waM",
  "Ed8OwTpWaFfZdJHEAoT4t",
];

const STUDIO_DOOR_RE =
  /chief[\s-]*of[\s-]*staff|(?:runs|routes|coordinates)\s+(?:a\s+)?specialist\s+(?:bot\s+)?team|\bcreates\s+and\s+ships\b[^.\n]*\bwith\s+a\s+grok\s+bot\s+team\b|\bdashboard\b[^.\n]*\bgrok\s+bot\s+fleet\b|ground\s*control|\bstudio\s+door\b|orchestrat|installer|crew\s+of\s+bots|mesa\s+de\s+entrada|ontology\s+stack|switchboard|bot\s*ops|bot\s*father|front\s*desk|intake\s*desk|dispatcher/i;

// Use the English guide's order, not the machine's locale. Even ASCII
// slugs like "chief-of-staff" and "https-3" can change places in Czech.
const compareShelfText = new Intl.Collator("en").compare;

const SHELF_RANK = {
  featured: 0,
  solid: 1,
  "studio-door": 2,
  raw: 3,
  aka: 4,
};

function importId(url) {
  const m = String(url).match(/\/bot\/([A-Za-z0-9_-]+)$/);
  return m ? m[1] : "";
}

function nameKey(name) {
  return String(name).normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

function escapeMarkdownLinkLabel(label) {
  return String(label).replace(/([\\\]])/g, "\\$1");
}

function punctuate(text) {
  return /[.!?。！？]$/.test(text) ? text : `${text}.`;
}

// Validate member identity before a refresh can overwrite ambiguous source text.
let catalog;
try {
  catalog = parseUniqueJson(readFileSync(catalogPath, "utf8"));
} catch (error) {
  throw new Error("catalog.json: " + error.message);
}
if (!Array.isArray(catalog.entries)) {
  console.error("catalog.json: entries must be an array");
  process.exit(1);
}

const templateSlugs = new Set(
  existsSync(templatesDir)
    ? readdirSync(templatesDir).filter((name) => statSync(join(templatesDir, name)).isDirectory())
    : []
);
const packImports = new Set(
  (existsSync(packsDir) ? readdirSync(packsDir) : [])
    .filter((name) => name.endsWith(".md"))
    .flatMap((name) => outsideFenceLines(readFileSync(join(packsDir, name), "utf8"))
      .flatMap((line) => line.match(/https:\/\/x\.ai\/bot\/[A-Za-z0-9_-]+/g) || []))
);

const featuredSet = new Set(FEATURED_IMPORT_IDS);
const missingFeatured = FEATURED_IMPORT_IDS.filter(
  (id) => !catalog.entries.some((e) => importId(e.import) === id)
);
if (missingFeatured.length) {
  console.warn("warn: featured seed ids not in catalog:", missingFeatured.join(", "));
}

// 1) default raw
for (const entry of catalog.entries) {
  entry.shelf = "raw";
}

// 2) studio-door heuristics on name + summaries
for (const entry of catalog.entries) {
  // A cue must occur in one field; the end of a title is not the start of a summary.
  if ([entry.name, entry.summary, entry.summary_zh].some((field) =>
    typeof field === "string" && STUDIO_DOOR_RE.test(field)
  )) entry.shelf = "studio-door";
}

// 3) optional light solid — skipped (leave raw unless clearly safe elsewhere)

// 4) featured seed wins
for (const entry of catalog.entries) {
  if (featuredSet.has(importId(entry.import))) entry.shelf = "featured";
}

// 5) aka for duplicate names; featured seeds, tracked templates and pack imports keep their own shelf
const byName = new Map();
for (const entry of catalog.entries) {
  const key = nameKey(entry.name);
  if (!byName.has(key)) byName.set(key, []);
  byName.get(key).push(entry);
}

for (const group of byName.values()) {
  if (group.length < 2) continue;
  group.sort((a, b) => {
    const ra = SHELF_RANK[a.shelf] ?? 99;
    const rb = SHELF_RANK[b.shelf] ?? 99;
    if (ra !== rb) return ra - rb;
    return compareShelfText(a.updated, b.updated) || compareShelfText(a.slug, b.slug);
  });
  for (let i = 1; i < group.length; i++) {
    if (group[i].shelf === "featured" || templateSlugs.has(group[i].slug) || packImports.has(group[i].import)) continue;
    group[i].shelf = "aka";
  }
}

// Match by directory slug, not whichever row happens to come first when
// someone copies a template. Validate every target before the first write.
const templates = new Map();
for (const row of catalog.entries) {
  if (!templateSlugs.has(row.slug)) continue;
  const file = `templates/${row.slug}/entry.json`;
  if (templates.has(file)) throw new Error(`${file}: duplicate catalog slug ${row.slug}`);
  templates.set(file, row);
}
for (const slug of templateSlugs) {
  const file = `templates/${slug}/entry.json`;
  if (!templates.has(file)) throw new Error(`${file}: no catalog entry for ${slug}`);
  let entry;
  try {
    entry = parseUniqueJson(readFileSync(join(root, file), "utf8"));
  } catch (error) {
    throw new Error(file + ": cannot read template JSON: " + error.message);
  }
  if (entry?.slug !== slug) throw new Error(`${file}: expected slug ${slug}`);
  const row = templates.get(file);
  // The slug locates the directory; the import identifies the share its notes describe.
  if (typeof row.import !== "string" || !row.import.trim() || entry.import !== row.import) {
    throw new Error(`${file}: template and catalog must identify the same share before shelf sync`);
  }
  for (const field of ["first_safe_task", "approval_boundary"]) {
    if (typeof row[field] !== "string" || !row[field].trim()) {
      throw new Error(`catalog.json:${slug}: template requires non-empty ${field}`);
    }
  }
}

// Lint requires unique slugs and shares across the whole catalog, not only templates.
// Reject ambiguous bulk imports before rewriting the catalog, templates, or guide.
for (const field of ["slug", "import"]) {
  const seen = new Set();
  for (const row of catalog.entries) {
    if (seen.has(row[field])) throw new Error(`catalog.json: duplicate ${field} ${row[field]}`);
    seen.add(row[field]);
  }
}

writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n");
for (const [file, entry] of templates) {
  writeFileSync(join(root, file), JSON.stringify(entry, null, 2) + "\n");
}

const counts = { featured: 0, solid: 0, "studio-door": 0, aka: 0, raw: 0 };
for (const entry of catalog.entries) {
  counts[entry.shelf] = (counts[entry.shelf] || 0) + 1;
}

const studioPath = join(root, "docs", "studio-doors.md");
const studioEntries = catalog.entries
  .filter((e) => e.shelf === "studio-door")
  .sort((a, b) => compareShelfText(a.name, b.name) || compareShelfText(a.slug, b.slug));

// Both READMEs and discovery metadata link to this guide at every shelf size.
const lines = [
  "# Studio doors",
  "",
  "Editorial `shelf: studio-door` shares — orchestrators, installers, front desks, and crew hubs.",
  "Reachable is not the same as safe. `verified` is a separate maintainer flag.",
  "",
  `Generated from [catalog.json](../catalog.json). Count: **${studioEntries.length}**.`,
  "",
];
for (const e of studioEntries) {
  lines.push(
    `- [${escapeMarkdownLinkLabel(e.name)}](${e.import}) - ${punctuate(escapeMarkdownSummary(e.summary))}`
  );
}
lines.push("");
writeFileSync(studioPath, lines.join("\n"));

console.log(
  JSON.stringify(
    {
      total: catalog.entries.length,
      counts,
      templatesSynced: templates.size,
      studioDoorsDoc: true,
      missingFeatured,
    },
    null,
    2
  )
);
