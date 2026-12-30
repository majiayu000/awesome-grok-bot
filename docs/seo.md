# SEO notes (maintainers)

Short checklist for GitHub discovery. Product is **live `x.ai/bot` shares**, not prompt dumps. Do not claim `verified` until the flag is true in `catalog.json`. Do not auto-post to X or submit directories unless a human asks.

**Audit snapshot (2026-10-03, Asia/Shanghai):** catalog **3109** (featured 20 / studio-door 148 / aka 205 / raw 2736); `verified` **0**; stars **55**; Homepage **set** to Pages; Topics include `grokbot`, `ai-agents`, `directory`, `cursor`, `llm`; Pages live with title/meta/OG/sitemap; `llms.txt` aligned; `robots.txt` added under `docs/`.

---

## Already shipped (do not redo)

- README first screen: count + live `x.ai/bot` + bilingual + Try these first / 先试这几个 + Pages link.
- GitHub About: count + live shares + not prompt dumps + Searchable Pages.
- Homepage → https://majiayu000.github.io/awesome-grok-bot/
- Topics: agents, awesome, awesome-list, grok, grok-bot, templates, catalog, xai, ai-agents, bot-templates, cursor, directory, grokbot, llm.
- Pages: `docs/index.html` + `catalog-index.json` + `sitemap.xml` + `robots.txt`.
- `llms.txt` count/shelf aligned with `catalog.json`.
- Try these first labeled `shelf=featured`; Contents → CONTRIBUTING; light “This week / 本周新进” hook to commits + Pages.

## Still open (discovery, not README rewrite)

1. Stars still thin vs catalog depth (~55 vs 3109 shares) — content is fine; discovery is the bottleneck.
2. Weekly “新进 N” with a concrete delta (optional Discussion or short README fill-in) — hook exists; numbers need a human or routine to refresh.
3. Submit to sindresorhus/awesome when ready.
4. Pin the repo on the maintainer profile.
5. Occasional featured rotation.

Do **not** invent verified, rewrite the link wall, or point readers at competitors as share sources.

---

## GitHub About (keep)

- Description: count + `live x.ai/bot` + bilingual + catalog (not prompts).
- Topics: keep `grok-bot`, `grokbot`, `xai`, `awesome-list`, `directory`, `ai-agents`, `cursor`, `llm`, `catalog`, `templates`.
- Homepage: only set when a real Pages/product URL exists.
- Social preview: `docs/screenshots/social-preview.png` (1280×640).

## README first screen (keep)

- H1 stays `Awesome Grok Bot`.
- Lead must include **Grok Bot**, **live**, **`x.ai/bot`**, and current entry count.
- EN / 中文 parity; Contents links to featured, studio-doors, this file.

## Machines

- Keep [llms.txt](../llms.txt) counts aligned with `catalog.json`.
- After catalog edits, rebuild the snapshots before checking their counts. See the [contributor checklist](../CONTRIBUTING.md#add-a-bot).

---

## Recommended bot pack (Add these)

This is a manual roster. Each link below opens one share; there is no pack installer.

1. Pick the role for the job you want to try. In the public share preview, read its instructions, skills and routines before deciding whether to add it.
2. If you add it, leave connectors disconnected and pause any routines. Start with one of the read-only prompts below. If it asks for more access, stop the trial and note what it requested.
3. Review the answer before passing a short brief to another role. You do not need to add every bot. See the [first-task checklist](https://github.com/majiayu000/awesome-grok-bot/blob/main/docs/vetting.md) for how to record a trial.

| Role | Share | Job |
| --- | --- | --- |
| **SEO & AEO Desk** | https://x.ai/bot/0IhyZWxwbf2cFmsmroZQL | Keywords → content ideas + writer briefs (search + AI answers) |
| **OpenSEO** | https://x.ai/bot/8yZv2AeUvBcOFoFRVZfhU | Keywords, audits, local SEO, content briefs |
| **Site Audit** | https://x.ai/bot/s6JVFYDIDMsCQMBeTcznW | One-pass tech audit (SEO, speed, a11y, CRO, schema) |
| Optional: **SERP Watch Team** | https://x.ai/bot/iN9VkE6H4f4CLidzMaNaZ | Brand visibility in SERP + AI answers |

**Handoff:** Desk scopes keywords/gaps for *this* repo → OpenSEO turns that into an actionable brief → Site Audit checks tech/on-page once a public URL (Pages) exists. Pages is live; Site Audit can include the Pages URL (read-only).

### 中文可复制「首次安全任务」（只读，不发帖、不改仓、不提交目录）

**SEO & AEO Desk**

```
只读查看公开仓库 https://github.com/majiayu000/awesome-grok-bot 的 README.md、README.zh-CN.md 和 llms.txt。
目标：为「Grok Bot / x.ai/bot live shares / awesome Grok Bot catalog」列 10 个 EN+中文意图词，根据读到的页面指出尚未回答的读者问题，并给 5 条可写的落地页/README 小节标题。
禁止：声称 verified、发 X、提交任何目录站、改文件。输出中文清单即可。
```

**OpenSEO**

```
基于 awesome-grok-bot 的公开 README / docs/seo.md / llms.txt，写一份 OpenSEO 风格简报：主词、内链建议、About/Topics 是否需改、相对「可搜 Pages」缺什么。
范围仅此仓；只读；不要发帖或提交外部站点。用中文输出「本周可改文件清单」（文件级）。
```

**Site Audit**

```
只读检查本仓发现面（含已上线 Pages）：README 首屏 H1/关键词、docs/seo.md、llms.txt 计数、GitHub About、Topics、social preview、Pages 的 title/meta/OG/sitemap。检查 robots 时查看站点根路径 `/robots.txt`，不要把项目子目录的同名文件当成爬虫规则。
输出 P0/P1 技术项；不要改生产、不要提交目录。中文条目列表。
```

---

## GitHub Pages (maintainers)

**URL:** https://majiayu000.github.io/awesome-grok-bot/

**What ships**

- `docs/index.html` — global search (EN/中文), curated previews, and permanent category links. Search uses `catalog-index.json`; following categories does not need JavaScript.
- `docs/browse/` — generated category pages, 200 shares per page in catalog order. Each page has its own canonical URL, ordinary page links and a sitemap entry. The generator limits the directory to 128 pages and each HTML document, including home, to 384,000 UTF-8 bytes.
- `docs/catalog-index.json` — slim index generated from root `catalog.json` (name, summaries, tags, category, shelf, import, author, verified).
- `docs/.nojekyll` — serve as plain static files from the `/docs` folder on `main`.
- `docs/robots.txt` is generated at `/awesome-grok-bot/robots.txt`. Its `Allow` and `Sitemap` lines are not the crawl configuration for this project URL. Crawlers look for the [origin’s robots.txt](https://majiayu000.github.io/robots.txt), even when visiting a project subdirectory ([RFC 9309 §2.3](https://www.rfc-editor.org/rfc/rfc9309.html#section-2.3)).
- To advertise the [project sitemap](https://majiayu000.github.io/awesome-grok-bot/sitemap.xml), its owner can submit that URL in Google Search Console. Alternatively, the host owner can add the sitemap URL to the origin’s existing robots rules. A generated file alone does not show that a crawler fetched or indexed the URLs.

**Honesty (do not drift)**

- Product is **live `x.ai/bot` shares**, not prompt dumps.
- Reachable ≠ safe; `verified` stays separate (still 0 until maintainers flip flags).
- Do not point readers at third-party directories as the share source.
- Social preview reuses `docs/screenshots/social-preview.png` (no per-share screenshots).

**Routine when catalog grows**

1. Update the source row, the matching English and Chinese catalog volumes, and the hand-written counts in both READMEs. Follow [Add a bot](../CONTRIBUTING.md#add-a-bot) for the exact fields and counts.
2. Run `npm run build:pages`. This refreshes both README snapshot banners and the Pages outputs, including obsolete page deletions. Keep manual files out of `docs/browse/`.
3. Run `npm test` before committing. It runs the regression tests, catalog lint (look for `OK N entries`), and the read-only generated-file check. Running lint before the build compares the new catalog size with the old README banners.
4. Review and commit the source and generated changes together: both README snapshots, both copies of `llms.txt`, and the changed Pages files, including deletions. Pages publishes from `/docs` on `main`.

**Enable / homepage (one-time)**

Choose the method before running: keep `PUT` to update an existing Pages site, or change it to `POST` to enable Pages for the first time. The homepage is set only if the Pages request succeeds.

```bash
pages_method=PUT
gh api -X "$pages_method" repos/majiayu000/awesome-grok-bot/pages \
  -f build_type=legacy -f 'source[branch]=main' -f 'source[path]=/docs' &&
  gh repo edit majiayu000/awesome-grok-bot --homepage https://majiayu000.github.io/awesome-grok-bot/
```

---

## Concrete next edits (prioritized)

### P0 — done or keep green

- [x] About description + Topics expanded
- [x] README / README.zh-CN lead keywords + Contents → seo / studio-doors / featured
- [x] llms.txt counts = 3109 / shelf split
- [x] This `docs/seo.md` refreshed with audit + bot pack
- [ ] After any catalog bump: re-sync llms.txt + lint

### P1 — still open (highest leverage)

- [x] **GitHub Pages** searchable UI from `catalog.json` (filter shelf/category); Homepage set
- [ ] Weekly「新进 N」README/Discussions blurb (manual; no auto-X)
- [ ] Label「先试这几个」explicitly as `shelf=featured`
- [ ] Contents → CONTRIBUTING one-liner
- [ ] Consider sindresorhus/awesome submission (human PR)

### P2

- [ ] Extra field-case covers; raise `verified` via real safe first tasks
- [ ] Optional independent domain after Pages proves traffic

---

## Optional next (product)

- Pages live: `https://majiayu000.github.io/awesome-grok-bot/` (optional custom domain later).
- Weekly discovery note, posted manually.
