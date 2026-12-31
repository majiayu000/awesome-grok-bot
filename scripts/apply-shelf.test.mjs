import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(readFileSync(join(root, "catalog.json"), "utf8"));
const entry = (slug) => structuredClone(catalog.entries.find((item) => item.slug === slug));

function fixture(t, entries, templates = [], pack = "") {
  const dir = mkdtempSync(join(tmpdir(), "apply-shelf-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["scripts", "templates", "packs", "docs"]) mkdirSync(join(dir, name));
  copyFileSync(join(root, "scripts", "apply-shelf.mjs"), join(dir, "scripts", "apply-shelf.mjs"));
  copyFileSync(join(root, "scripts", "summary-markdown.mjs"), join(dir, "scripts", "summary-markdown.mjs"));
  copyFileSync(join(root, "scripts", "markdown-fences.mjs"), join(dir, "scripts", "markdown-fences.mjs"));
  copyFileSync(join(root, "scripts", "json-members.mjs"), join(dir, "scripts", "json-members.mjs"));
  writeFileSync(join(dir, "catalog.json"), JSON.stringify({ entries }));
  for (const item of templates) {
    mkdirSync(join(dir, "templates", item.slug));
    writeFileSync(join(dir, "templates", item.slug, "entry.json"), JSON.stringify(item));
  }
  writeFileSync(join(dir, "packs", "doors.md"), pack);
  return {
    dir,
    run(locale) {
      const env = locale ? { ...process.env, LANG: locale, LC_ALL: locale } : process.env;
      execFileSync(process.execPath, [join(dir, "scripts", "apply-shelf.mjs")], { stdio: "pipe", env });
      return JSON.parse(readFileSync(join(dir, "catalog.json"), "utf8")).entries;
    },
  };
}

test("tracked Life keeps its own shelf beside a different same-name studio door", (t) => {
  const life = entry("life");
  const other = entry("life-ktzplw");
  const f = fixture(t, [other, life], [life]);
  const result = f.run();
  assert.equal(result.find((item) => item.slug === life.slug).shelf, "raw");
  assert.equal(result.find((item) => item.slug === other.slug).shelf, "studio-door");
  assert.deepEqual(result.map((item) => item.import), [other.import, life.import]);
  const synced = JSON.parse(readFileSync(join(f.dir, "templates", "life", "entry.json"), "utf8"));
  assert.deepEqual(synced, result.find((item) => item.slug === life.slug));
  assert.equal(synced.first_safe_task, life.first_safe_task);
  assert.equal(synced.approval_boundary, life.approval_boundary);
  assert.deepEqual(f.run(), result);
});

function templateRow(slug, category) {
  return { slug, category, name: "Desk", import: `https://example.invalid/bot/${slug}`, summary: "Chief of staff", shelf: "raw",
    first_safe_task: "Summarize a sample note.", approval_boundary: "Ask before writing." };
}

test("shelf sync checks template identities before writing any output", (t) => {
  const first = templateRow("first", "coding-shipping");
  const last = templateRow("last", "personal-admin");
  const copied = JSON.stringify({ ...first, summary: "Unfinished edits" });
  for (const [entries, input, reason] of [
    [[first, last], copied, "expected slug last"],
    [[last, first], copied, "expected slug last"],
    [[first, last], "{", "cannot read template JSON"],
    [[first, last], "null", "expected slug last"],
    [[first, last], undefined, "cannot read template JSON"],
    [[first], JSON.stringify(last), "no catalog entry for last"],
    [[first, last, { ...last, category: first.category }], JSON.stringify(last), "duplicate catalog slug last"],
  ]) {
    const f = fixture(t, entries, [first, last]);
    const path = join(f.dir, "templates", "last", "entry.json");
    if (input === undefined) rmSync(path);
    else writeFileSync(path, input);
    writeFileSync(join(f.dir, "docs", "studio-doors.md"), "Previous guide");
    const snapshot = () => ["catalog.json", "templates/first/entry.json", "templates/last/entry.json", "docs/studio-doors.md"]
      .map((name) => existsSync(join(f.dir, name)) ? readFileSync(join(f.dir, name), "utf8") : null);
    const before = snapshot();
    assert.throws(() => f.run(), (err) => {
      assert.equal(err.status, 1);
      assert.ok(err.stderr.toString().includes(`templates/last/entry.json: ${reason}`), err.message);
      return true;
    });
    assert.deepEqual(snapshot(), before);
  }
});

test("shelf sync rejects missing catalog safety notes before replacing template files", (t) => {
  const first = templateRow("first", "coding-shipping");
  const last = templateRow("last", "personal-admin");
  for (const field of ["first_safe_task", "approval_boundary"]) {
    for (const value of [undefined, " ", false]) {
      const incomplete = { ...last, [field]: value };
      const f = fixture(t, [first, incomplete], [first, last]);
      writeFileSync(join(f.dir, "docs", "studio-doors.md"), "Previous guide");
      const output = ["catalog.json", "templates/first/entry.json", "templates/last/entry.json", "docs/studio-doors.md"];
      const snapshot = () => output.map((path) => existsSync(join(f.dir, path)) ? readFileSync(join(f.dir, path), "utf8") : null);
      const before = snapshot();
      assert.throws(() => f.run(), (error) => {
        assert.equal(error.status, 1);
        assert.ok(error.stderr.toString().includes(`catalog.json:last: template requires non-empty ${field}`));
        return true;
      });
      assert.deepEqual(snapshot(), before);
    }
  }
});

test("shelf sync cannot silently retarget a tracked template to a different share", (t) => {
  const first = templateRow("first", "coding-shipping");
  const last = templateRow("last", "personal-admin");
  const changed = { ...last, import: last.import + "-replacement" };
  for (const [source, tracked] of [
    [changed, last], [last, changed],
    [{ ...last, import: undefined }, last], [last, { ...last, import: undefined }],
    [{ ...last, import: "" }, { ...last, import: "" }],
  ]) {
    const f = fixture(t, [first, source], [first, tracked]);
    writeFileSync(join(f.dir, "docs", "studio-doors.md"), "Previous guide");
    const out = ["catalog.json", "templates/first/entry.json", "templates/last/entry.json", "docs/studio-doors.md"];
    const snapshot = () => out.map((file) => existsSync(join(f.dir, file)) ? readFileSync(join(f.dir, file), "utf8") : null);
    const before = snapshot();
    assert.throws(() => f.run(), (err) => {
      assert.equal(err.status, 1);
      assert.match(err.stderr.toString(), /templates\/last\/entry\.json: template and catalog must identify the same share/);
      return true;
    });
    assert.deepEqual(snapshot(), before);
  }
  // Maintainers can deliberately rebind both records and still sync editorial fields.
  const f = fixture(t, [changed], [{ ...changed, summary: "Previous text" }]);
  const [synced] = f.run();
  assert.equal(synced.import, changed.import);
  assert.equal(synced.summary, changed.summary);
  assert.deepEqual(JSON.parse(readFileSync(join(f.dir, "templates/last/entry.json"), "utf8")), synced);
});

test("same-name templates in different categories still sync by slug", (t) => {
  const rows = [templateRow("first", "coding-shipping"), templateRow("last", "personal-admin")];
  const f = fixture(t, rows, rows.map((row) => ({ ...row, summary: "Old text" })));
  const synced = f.run();
  assert.deepEqual(synced, rows.map((row) => ({ ...row, shelf: "studio-door" })));
  for (const row of synced) {
    assert.deepEqual(JSON.parse(readFileSync(join(f.dir, "templates", row.slug, "entry.json"), "utf8")), row);
  }
  assert.deepEqual(f.run(), synced);
});

test("pack-linked imports are protected without a template directory", (t) => {
  const life = entry("life");
  const f = fixture(t, [entry("life-ktzplw"), life], [], `[Life](${life.import})`);
  const result = f.run();
  assert.equal(result.find((item) => item.slug === life.slug).shelf, "raw");
  assert.equal(result.find((item) => item.slug === "life-ktzplw").shelf, "studio-door");
});

test("hidden pack examples do not protect duplicate shares from the aka shelf", (t) => {
  const rows = ["first", "second"].map((slug) => ({
    slug, name: "Notes", summary: "Collect notes.", updated: "2026-09-16",
    import: "https://x.ai/bot/fixture-" + slug,
  }));
  const link = "[Notes](" + rows[1].import + ")";
  for (const [pack, expected] of [
    ["~~~md\n" + link + "\n~~~", "aka"],
    ["<!-- retired member\n" + link + "\n-->", "aka"],
    ["~~~md\n" + link + "\n~~~\n" + link, "raw"],
  ]) {
    const f = fixture(t, rows, [], pack);
    const result = f.run();
    assert.deepEqual(result.map((row) => row.shelf), ["raw", expected]);
    assert.deepEqual(f.run(), result);
  }
});

test("studio-door cues must be contained within one catalog field", (t) => {
  const rows = [
    ["split-title", "Ground", "Control when your plants are watered.", ""],
    ["split-summary", "Garden notes", "Keep notes about the ground", "Control 是卡片的标题。"],
    ["in-title", "Ground Control", "Collect notes.", ""],
    ["in-summary", "Volunteer notes", "Use the front desk to route questions.", ""],
    ["in-translation", "Shift guide", "Collect handoffs.", "整理 front desk 的交接记录。"],
  ].map(([slug, name, summary, summary_zh]) => ({
    slug, name, summary, summary_zh, import: `https://x.ai/bot/fixture-${slug}`,
  }));
  const f = fixture(t, rows);
  const result = f.run();
  assert.deepEqual(result.map((row) => row.shelf), ["raw", "raw", "studio-door", "studio-door", "studio-door"]);
  assert.deepEqual(f.run(), result);
});

test("generic studio, command and mission-control words do not promote shares", (t) => {
  const slugs = ["pet-ad-studio", "countdown-starship", "dbs", "songwriter", "life-ktzplw"];
  const f = fixture(t, slugs.map(entry));
  const shelves = Object.fromEntries(f.run().map((item) => [item.slug, item.shelf]));
  assert.equal(shelves["pet-ad-studio"], "raw");
  assert.equal(shelves["countdown-starship"], "raw");
  assert.equal(shelves.dbs, "raw");
  assert.equal(shelves.songwriter, "studio-door");
  assert.equal(shelves["life-ktzplw"], "studio-door");
});

test("hyphenated chiefs of staff and explicit specialist-team orchestrators stay discoverable", (t) => {
  const f = fixture(t, [entry("https-2"), entry("studio-chief")]);
  for (const item of f.run()) assert.equal(item.shelf, "studio-door", item.slug);
});

test("explicit bot-team creation and shipping stays discoverable without promoting team members", (t) => {
  const studio = entry("music-hit-studio");
  for (const name of [studio.name, "Song Workshop"]) {
    const f = fixture(t, [{ ...studio, name }, entry("claude-code-2"), entry("kev-checkpoint")]);
    const result = f.run();
    assert.equal(result.find((item) => item.slug === studio.slug).shelf, "studio-door", name);
    assert.equal(result.find((item) => item.slug === "claude-code-2").shelf, "raw");
    assert.equal(result.find((item) => item.slug === "kev-checkpoint").shelf, "raw");
    assert.deepEqual(f.run(), result);
  }
});

test("explicit Grok Bot fleet hubs stay discoverable without promoting generic mission control", (t) => {
  const hub = entry("mission-control");
  const rawSlugs = ["countdown-starship", "fleet-improver", "frodo", "throttle-token-officer"];
  for (const name of [hub.name, "Fleet Dashboard"]) {
    const f = fixture(t, [{ ...hub, name }, ...rawSlugs.map(entry)]);
    const result = f.run();
    assert.equal(result.find((item) => item.slug === hub.slug).shelf, "studio-door", name);
    for (const slug of rawSlugs) assert.equal(result.find((item) => item.slug === slug).shelf, "raw", slug);
    assert.deepEqual(f.run(), result);
  }
});

test("canonically equivalent names share an aka group without changing the display names", (t) => {
  const names = ["Caf\u00e9", "Cafe\u0301", "Cafe", "m\u00b2", "m2"];
  const rows = names.map((name, index) => ({
    slug: "fixture-" + index, name, summary: "Collect notes.", updated: "2026-09-16",
    import: "https://x.ai/bot/fixture-" + index,
  }));
  for (const ordered of [rows, [...rows].reverse()]) {
    const f = fixture(t, ordered);
    const result = f.run();
    assert.deepEqual(result.map((row) => row.name), ordered.map((row) => row.name));
    assert.deepEqual(result.map((row) => row.shelf),
      ordered.map(({ slug }) => slug === "fixture-1" ? "aka" : "raw"));
    assert.deepEqual(f.run(), result);
  }
});

test("untracked name duplicates still collapse and featured seeds still win", (t) => {
  const featured = structuredClone(catalog.entries.find((item) => item.import.endsWith("/z7xup0Ax1SBl2K84PELqF")));
  const duplicate = { ...entry("pet-ad-studio"), name: `  ${featured.name.toUpperCase()}  ` };
  const f = fixture(t, [duplicate, featured]);
  const result = f.run();
  assert.equal(result.find((item) => item.slug === featured.slug).shelf, "featured");
  assert.equal(result.find((item) => item.slug === duplicate.slug).shelf, "aka");
});

test("two featured seed imports with the same display name both keep their shelf", (t) => {
  const rows = [
    { slug: "first", name: "Example Desk", import: "https://x.ai/bot/z7xup0Ax1SBl2K84PELqF" },
    { slug: "second", name: "  EXAMPLE   DESK ", import: "https://x.ai/bot/4VEl6mp1QrsvvjTFR-qE_" },
    { slug: "ordinary", name: "example desk", import: "https://x.ai/bot/fixture-ordinary" },
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const f = fixture(t, order);
    const result = f.run();
    const shelves = Object.fromEntries(result.map((row) => [row.slug, row.shelf]));
    assert.deepEqual(shelves, { first: "featured", second: "featured", ordinary: "aka" });
    assert.deepEqual(f.run(), result);
  }
});

function door(slug, name) {
  return {
    slug, name, summary: "Chief of staff", updated: "2026-09-16",
    import: `https://example.invalid/bot/${slug}`, verified: false,
  };
}

test("same-day duplicates keep the same studio door across host locales", (t) => {
  const rows = [
    door("https-3", "Chief of Staff"),
    door("chief-of-staff", "Chief of Staff"),
    { ...door("a", "Chief of Staff"), updated: "2026-09-17" },
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const f = fixture(t, order);
    for (const locale of ["en_US.UTF-8", "cs_CZ.UTF-8"]) {
      const result = f.run(locale);
      assert.equal(result.find((row) => row.slug === "chief-of-staff").shelf, "studio-door", locale);
      assert.equal(result.filter((row) => row.shelf === "aka").length, 2, locale);
    }
  }
});

test("the English studio guide keeps its order on a Chinese-language host", (t) => {
  const rows = Array.from({ length: 78 }, (_, i) => door(`desk-${i}`, `Desk ${i}`));
  // Distinct labels compare in English order even on a Chinese-language host.
  const f = fixture(t, [
    door("genesis", "起元 · Genesis"), door("z", "Caffè"), door("a", "Cafe\u0301"), ...rows,
  ]);
  const guide = () => readFileSync(join(f.dir, "docs", "studio-doors.md"), "utf8");
  f.run("en_US.UTF-8");
  const expected = guide();
  assert.match(expected, /\/bot\/a\)[\s\S]*\/bot\/z\)[\s\S]*- \[Desk 0\][\s\S]*- \[起元 · Genesis\]/);
  f.run("zh_CN.UTF-8");
  assert.equal(guide(), expected);
});

test("the linked studio guide survives a refresh as the shelf shrinks to zero", (t) => {
  const rows = Array.from({ length: 81 }, (_, i) => door(`desk-${i}`, `Desk ${i}`));
  const f = fixture(t, rows);
  const guidePath = join(f.dir, "docs", "studio-doors.md");
  for (const count of [81, 80, 1, 0]) {
    const kept = rows.slice(0, count);
    writeFileSync(join(f.dir, "catalog.json"), JSON.stringify({ entries: kept }));
    f.run();
    assert.ok(existsSync(guidePath), `missing linked guide at ${count} doors`);
    const guide = readFileSync(guidePath, "utf8");
    assert.ok(guide.includes(`Count: **${count}**.`));
    const links = guide.split("\n").filter((line) => line.startsWith("- ["))
      .map((line) => line.match(/^- \[[^\]]+\]\(([^)]+)\)/)?.[1]).sort();
    assert.deepEqual(links, kept.map((row) => row.import).sort());
    f.run();
    assert.equal(readFileSync(guidePath, "utf8"), guide);
  }
});

test("ambiguous untracked catalog identities leave all shelf outputs unchanged", (t) => {
  const tracked = templateRow("tracked", "personal-admin");
  const a = templateRow("first", "personal-admin");
  const b = templateRow("second", "personal-admin");
  for (const field of ["slug", "import"]) {
    const copy = { ...b, [field]: a[field] };
    for (const pair of [[a, copy], [copy, a]]) {
      const f = fixture(t, [tracked, ...pair], [tracked]);
      writeFileSync(join(f.dir, "docs", "studio-doors.md"), "prior guide\n");
      const paths = ["catalog.json", "templates/tracked/entry.json", "docs/studio-doors.md"];
      const snapshot = () => paths.map((p) => readFileSync(join(f.dir, p)));
      const before = snapshot();
      assert.throws(() => f.run(), (error) => {
        assert.equal(error.status, 1);
        assert.ok(error.stderr.toString().includes(`catalog.json: duplicate ${field} ${a[field]}`));
        return true;
      });
      assert.deepEqual(snapshot(), before);
    }
  }
  const valid = fixture(t, [tracked, a, b], [tracked]);
  const shelves = valid.run().map((row) => row.shelf);
  assert.equal(shelves.length, 3);
  assert.ok(shelves.includes("aka"), "distinct shares may still have the same display name");
});

test("duplicate ordinary JSON members leave shelf source and outputs unchanged", (t) => {
  const first = templateRow("first", "personal-admin");
  const last = templateRow("last", "coding-shipping");
  for (const [path, field, value] of [
    ["catalog.json", "name", first.name],
    ["catalog.json", "summary", first.summary],
    ["templates/last/entry.json", "name", last.name],
    ["templates/last/entry.json", "summary", last.summary],
  ]) {
    const f = fixture(t, [first, last], [first, last]);
    writeFileSync(join(f.dir, "docs/studio-doors.md"), "prior guide\n");
    const source = readFileSync(join(f.dir, path), "utf8");
    const member = JSON.stringify(field) + ":" + JSON.stringify(value);
    const duplicate = source.replace(member, JSON.stringify(field) + ':"Earlier draft",' + member);
    assert.notEqual(duplicate, source);
    writeFileSync(join(f.dir, path), duplicate);
    const paths = ["catalog.json", "templates/first/entry.json", "templates/last/entry.json", "docs/studio-doors.md"];
    const snapshot = () => paths.map((file) => readFileSync(join(f.dir, file)));
    const before = snapshot();
    assert.throws(() => f.run(), (error) => {
      assert.equal(error.status, 1);
      assert.ok(error.stderr.toString().includes(path + ":"), error.message);
      assert.ok(error.stderr.toString().includes("Duplicate JSON member " + JSON.stringify(field)), error.message);
      return true;
    });
    assert.deepEqual(snapshot(), before);
  }
});
