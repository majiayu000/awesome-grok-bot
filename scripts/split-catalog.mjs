#!/usr/bin/env node
// Move per-category catalog lines out of README.md / README.zh-CN.md into
// catalog/<lang>/<category>.md so each README stays under GitHub's 512,000-byte
// render cap. One-time migration: only complete, inline, single-file lists.
// Preflight both languages before writing; leave already-split sections alone.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORY_META, MAX_MARKDOWN_BYTES, catalogFilesFor, catalogLinkLine } from "./catalog-files.mjs";
import { outsideFenceLines } from "./markdown-fences.mjs";

// This is a writable migration, so never ignore a read-only-looking option.
if (process.argv.length > 2) {
  const help = process.argv.length === 3 && ["--help", "-h"].includes(process.argv[2]);
  const usage = "Usage: node scripts/split-catalog.mjs\nWith no arguments, rewrites inline catalog sections in both READMEs.";
  if (help) console.log(usage);
  else console.error("Unsupported migration arguments. " + usage);
  process.exit(help ? 0 : 2);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(readFileSync(join(root, "catalog.json"), "utf8"));
const headings = new Map(Object.entries(CATEGORY_META).map(([cat, meta]) => [`## ${meta.heading}`, cat]));

const files = new Map();
const readmes = new Map();
for (const readmeName of ["README.md", "README.zh-CN.md"]) {
  const zh = readmeName === "README.zh-CN.md";
  const original = readFileSync(join(root, readmeName), "utf8");
  const lines = original.split("\n");
  // Use rendered lines for discovery, but preserve the original README text.
  const visible = outsideFenceLines(original);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const category = headings.get(visible[i]);
    if (!category) continue;
    let j = i + 1;
    while (j < lines.length && !visible[j].startsWith("## ")) j++;
    const body = lines.slice(i + 1, j);
    const entries = body.filter((_, offset) => visible[i + 1 + offset].startsWith("- ["))
      .map((line) => line.replace(/\r$/, ""));
    if (entries.length === 0) continue; // no visible inline list
    const heading = CATEGORY_META[category].heading;
    const label = `${readmeName}: ${heading}`;
    const [rel, ...parts] = catalogFilesFor(category, readmeName);
    if (parts.length) throw new Error(`${label}: cannot migrate a multi-part category`);
    if (files.has(rel) || existsSync(join(root, rel))) {
      throw new Error(`${label}: refusing to overwrite ${rel}`);
    }
    if (body.some((line) => line.trim() && !line.startsWith("- ["))) {
      throw new Error(`${label}: cannot replace mixed content with a catalog link`);
    }
    const members = catalog.entries.filter((e) => e.category === category);
    // Catalog labels can contain escaped closing brackets and backslashes.
    const links = new Set(entries.map((line) => line.match(/^- \[(?:\\.|[^\\\]])+\]\((https:\/\/x\.ai\/bot\/[\w-]+)\) - /)?.[1]));
    if (entries.length !== members.length || links.size !== members.length || !members.every((e) => links.has(e.import))) {
      throw new Error(`${label}: expected the complete set of catalog shares`);
    }
    const back = zh ? "返回 [README](../../README.zh-CN.md)" : "Back to [README](../../README.md)";
    const content = `# ${heading}\n\n${back}\n\n${entries.join("\n").replaceAll("](templates/", "](../../templates/")}\n`;
    const bytes = Buffer.byteLength(content);
    if (bytes > MAX_MARKDOWN_BYTES) throw new Error(`${label}: ${rel} would be ${bytes} bytes (limit ${MAX_MARKDOWN_BYTES})`);
    files.set(rel, content);
    const link = catalogLinkLine(category, readmeName, members.length);
    // Retain the source heading’s line ending without normalizing untouched text.
    const cr = lines[i].endsWith("\r") ? "\r" : "";
    out.push(cr, link + cr, cr);
    i = j - 1;
  }
  const updated = out.join("\n");
  if (updated !== original) readmes.set(readmeName, updated);
}

for (const [rel, content] of files) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, { flag: "wx" });
}
for (const [name, content] of readmes) writeFileSync(join(root, name), content);
