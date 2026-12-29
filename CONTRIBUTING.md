# Contributing

This repo is a catalog of public Grok Bot share pages that were reachable when added, plus field cases, official docs, gotchas, and community GitHub tools. A reachable page is not a behavior verification. Prompt dumps belong elsewhere. Meetup and Luma calendars do not belong here.

Chinese or English PRs are both fine.

Recipe field checklist for featured / PROFILE / SETUP entries: [docs/entry-spec.md](docs/entry-spec.md).
Official guides: [Templates for Grok Bot](https://x.ai/bot/guides/templates-for-grok-bot) (recipe, not meal) · [Grok Bot for Engineering](https://x.ai/bot/guides/grok-bot-for-engineering) · [Guides index](https://x.ai/bot/guides).

## Recipe, not clone

A share is a **recipe**, not a 1:1 clone of the author's running bot.

- **Ships:** name, skills (when the export includes them), routines, relevant workflow memories that contain no personal or internal details, first-party marketplace plugins by plugin id.
- **Does not ship:** computer, files, logins, API keys, custom MCP / scripts, personal / internal memories.
- Inspect the template details to confirm what is included. After Add, the importer reconnects plugins and supplies their own keys.
- Skills can fail to travel (preview shows them, export ships `skills: []`).

For featured / PROFILE / SETUP style entries (and as a strong recommend for solid), document:

| Norm | Where |
| --- | --- |
| Recipe framing (what ships vs reconnect) | SETUP.md (+ short note in PROFILE) |
| Plugins to reconnect after Add | SETUP.md; optional `connectors` / `plugins_needed` |
| Secrets (env **names** only, never values) | SETUP.md; optional `secrets_needed` |
| `first_safe_task` | catalog + `templates/<slug>/entry.json` (required when a template dir exists) |
| `approval_boundary` | same |
| Acceptance / proof of done (coding bots) | SETUP.md; optional `acceptance` (CI green, screenshot, table) |

Raw catalog rows may stay link + summary only. Do not mass-edit all entries to add optional fields.

## Add a bot

PR a live `https://x.ai/bot/…` URL, a category, and one sentence in each language.

1. Fork the repo.
2. In `catalog.json`, append to `entries` with both `summary` (English) and `summary_zh` (Chinese). Leave `shelf` as `raw` and `verified` as `false`. Set the top-level `generated` field to the source snapshot date (`YYYY-MM-DD`).
3. Follow the category's **last** full-list link in each README. Append the matching row in that language. Personal admin currently ends in [English part 2](catalog/en/personal-admin-2.md) and [Chinese part 2](catalog/zh-CN/personal-admin-2.md). Lint caps each file at 480,000 bytes.
4. In each README, update the category’s table row and its `Full list (N shares)` / `完整列表（N 条）` line to match that category’s count. Set the table’s grand total (`Total` / `合计`) to the length of `catalog.json`’s `entries` array. The build updates the snapshot banners separately.
5. PROFILE.md / SETUP.md only if you have extra setup notes (featured style). Then also add `templates/<kebab-slug>/entry.json` that deep-equals the catalog object. Template dirs must include non-empty `first_safe_task` and `approval_boundary`. Follow [docs/entry-spec.md](docs/entry-spec.md).
6. Run `npm run build:pages` **before** `npm test`. The build refreshes both README snapshots and the other [generated files](#categories). It does not split Markdown files or update the three hand-written counts in step 4. The test command runs the same checks as CI, including catalog lint and the generated-file check.
7. Review the diff, commit the catalog changes and generated files together, then open a PR.

PR title format: Add BotName. Do not start the title with Add Awesome.

Do not submit unpublished bots. `import` must be a live share link. Do not invent URLs. Do not leave `import` empty.

## Safety

- No secrets, tokens, or private hosts (localhost, 10.x, 192.168.) in catalog or template files.
- Never put API keys in SETUP. Importers reconnect their own plugins. `secrets_needed` is names only.
- See SECURITY.md for what we reject.
- Do not submit unverified bots that place financial trades, prepare live brokerage orders, move cryptocurrency, or set up funded wallets. Budgeting, read-only research, and paper-only simulations are allowed.
- `catalog-exclusions.json` records shares held out of the catalog after review. Lint rejects their import URLs even if the bot is renamed or a submitter sets `verified: true`. Restoration requires a maintainer to document verification and remove the exclusion. This URL check does not replace review of new shares.

## verified

`verified: true` only after a maintainer imported the share and ran a documented safe first task. Submitters leave it false.

## shelf

`shelf` is editorial navigation (`featured`, `solid`, `studio-door`, `aka`, `raw`). Submitters leave it `raw`. After bulk ingest, maintainers run `npm run refresh:shelves` to update shelf assignments, the Studio doors guide and its displayed count in both READMEs, the Featured first-task index, and the Pages snapshots. Review the resulting shelf changes before committing. Reachable is not the same as safe; `verified` stays separate.

Skills can fail to travel (preview shows them, export ships `skills: []`).

## Categories

Use one of: coding-shipping, inbox-calendar, research-briefings, customer-sales, finance-ops, content-publishing, personal-admin, teams-handoffs.

The lint command is: `node scripts/lint.mjs`

After catalog changes, set `catalog.generated` to the source snapshot date and
run `node scripts/build-pages-index.mjs`. Commit the generated README snapshot
lines, search index, static homepage catalog, sitemap, robots.txt, and both
`llms.txt` files together. Edit the root copy; the generator updates its counts
and mirrors it to `docs/llms.txt` for Pages. Run `npm test` before opening the PR
to check that the generated outputs are current.
`node scripts/build-pages-index.mjs --check` checks them
without writing files. The generator requires each generation marker and
anchor exactly once. Generated regions must not overlap each other or contain
count/section anchors; every generated llms.txt count line must occur exactly once.
Restore missing markers before publishing. If `catalog.generated` is omitted,
the index keeps an empty date and the published views mark it as unavailable.

If a Featured name or shelf membership changes, or you edit either first-task guide table,
regenerate the separate [Featured first-task index](catalog/README.md) with
`node scripts/first-task-map.mjs --write` before `npm test`. The Pages build
does not update this index.

Commit generated `docs/browse/` pages and deletions with the homepage and
sitemap. Keep hand-written files out of this directory. See the [Pages
checklist](docs/seo.md#github-pages-maintainers) for the static page budgets.

## Packs and official starters

A share installs one bot. Rosters that need several bots live in `packs/` as markdown recipes, not as fake import URLs.

Official use-case roles (Sales Outbound, Expense Manager, Bug Reproduction, Chief of Staff, …) are starters for a **new** bot. They go in `docs/official-starters.md`, not in `catalog.json`, until someone publishes a live `https://x.ai/bot/…` share.

## Add a field case or a GitHub tool

Field cases go under `## Field cases` / `## 真人案例` (use Rosters, Computer-use jobs, or Gotchas). Skills go under `## Skills and tools` / `## 技能和工具` (Linux laptop app, local and study, factory, CLIs, bridges, playbooks, indexes, OSS alts). Same URL and one sentence in both READMEs. Hyphen, not em dash. Chinese descriptions: no colon except inside URLs or code. Do not add them to `catalog.json`.

A field case is a public writeup of a **real run** (X, blog, forum). Screenshots, a concrete job, or a share already in this catalog help. "I installed it" does not.

The Bot computer is already Linux. Official desktop apps are macOS, Windows, and iOS. Do not PR a stack of unofficial Linux laptop ports; one line pointing at falser101/grok-bot-linux is enough.

A GitHub tool is a repo someone can clone, paste, or install today (skill pack, client, CLI, playbook, bridge). Empty, joke, or unmaintained repos do not belong unless they are the only useful thing in a class (for example the only WeChat bridge).

Canonical `docs.x.ai/grok-bot` and `cursor.com/help/grok-bot` pages belong in Official docs. Do not PR App Store or Play Store listings. Do not PR meetup, Luma, or meeting-calendar links. Do not invent `https://x.ai/bot/…` URLs.

PR title format: Add field case Name, or Add tool RepoName.

## Daily ingest

Maintainers sweep X, GitHub, grokbot.dev, and public writeups daily and fold in new live shares, field cases, official docs, gotchas, and tools. A human or agent does that sweep. There is no Action that posts. The lint workflow runs `npm test` on pushes to `main` and PRs targeting `main`.
