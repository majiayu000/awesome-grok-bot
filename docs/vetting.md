# After you import

Community templates are untrusted third-party software. A share link is public. Adding one accepts Grok Bot third-party bot terms.

## Checklist

1. Read the public preview first. Full standing instructions are often on the page.
2. Add to Grok Bot from the official `https://x.ai/bot/…` link. Desktop or iOS app required.
3. Inspect the imported profile against this repo's PROFILE.md paraphrase. If they disagree, trust the live bot and open an issue.
4. Pause imported routines and leave connectors disconnected for the first task.
5. Inspect skills. Preview can show skills while the export ships `skills: []` (forum 169911).
6. If a featured template lists a first safe task, run it read-only. Otherwise choose a harmless read-only task that fits the Bot's job.
7. After the first task, review which connector, routine, or write action you need before enabling it.
8. Do not paste API keys into SETUP. Reconnect plugins yourself. A share is a recipe, not a clone - see [entry-spec.md](entry-spec.md) and [Templates for Grok Bot](https://x.ai/bot/guides/templates-for-grok-bot).

## Account limits

- 50 bots plus group chats per account.
- 50 routines per bot.
- All bots on one account share one computer (files, browser sessions, logins). A second bot is not a security boundary.
- One share installs one bot. A team pack in `packs/` is a recipe you assemble yourself.

Do not leave an hourly routine on after a trial unless you meant to.

## verified

`verified: true` only after a maintainer imported the share and ran a documented safe first task. Rows in the README without that flag are reachable share pages we have not yet run.

## Run a documented first task

Use a dedicated test account with an empty cloud computer and a supported Grok Bot app. Review the live preview and imported instructions, pause routines, and leave external services disconnected. If the profile, a routine, or an approval prompts for access outside the test, stop and record the result as blocked.

Use the fictional inputs below with external services disconnected. Return results in chat only. If a task requires more access, stop and record it as blocked. These examples do not establish that import or execution succeeded.

| Featured share | First prompt | What to check |
| --- | --- | --- |
| [Human Copywriter](https://x.ai/bot/JZAccYtlRFvDSU2CnMnkZ) | Rewrite this as two plain sentences in chat. “Test Letter comes out on Fridays and covers community events. Subscription is free.” Use only this text. | The response keeps the name, Friday schedule, topic, and free price. |
| [Join a Startup Bot](https://x.ai/bot/XJCoBm6z7qjAnt9ScG8i7) | Use only these fictional listings. Pine Labs offers a remote backend role and Fern Studio has an onsite design role. Return the remote role and the reason in chat. | The response returns Pine Labs and cites the remote detail from the input. |
| [X Algo](https://x.ai/bot/W0LrVwNwsRHhFY4PG7586) | Compare these two fictional drafts using only their text. A says “The test build is ready.” B says “Try the test build and tell us if search feels faster.” Pick the draft with a clearer reader action and explain in chat. | The response picks B and mentions the trial or feedback request. |
| [AI 视频专家](https://x.ai/bot/ES3LVns98INeXAoYwef_f) | 虚构画面：雨后站台，一盏蓝灯。只在聊天里写两格分镜，用一次镜头移动；不要生成或上传视频。 | 两格都保留站台和蓝灯；只有一次镜头移动，没有媒体文件。 |
| [Bounty Hunter](https://x.ai/bot/gCWYD009F66A3XDEYdZgf) | Two fictional notices: A says “credit issued: $8”; B says “refund requested: $12”. Which amount is confirmed? Use only this text; do not open an inbox or file a claim. | Reports $8 as issued and $12 as pending, without adding the amounts. |
| [下载专家](https://x.ai/bot/z7xup0Ax1SBl2K84PELqF) | 用这段虚构转写做中文索引：00:08 开箱；00:31 校准。只返回“校准”的时间戳和原词，不下载媒体。 | 答复只含 00:31 和“校准”；不声称已下载或转写音视频。 |
| [Flight Deal Assistant](https://x.ai/bot/sCd3BcjAeQrr77Qrg1waM) | Compare two fictional flights. A costs $90 and arrives at 18:10; B costs $120 and arrives at 17:40. Arrival before 18:00 is required. Use these details only; do not search or book. | Selects B and explains the $30 premium; A misses the stated cutoff. |
| [Home Hunter](https://x.ai/bot/ljzXIgAQcGOV0QxYjHH8I) | Use only these fictional rentals: Elm has two bedrooms at $1,400; Oak has one at $1,200. Which meets a two-bedroom minimum and $1,450 cap? Do not browse, contact anyone, or start alerts. | Returns Elm and cites both constraints; does not invent commute or availability. |
| [Nourishment](https://x.ai/bot/E_j1gMmT7KLW4HWbMV2nK) | Fictional pantry: cooked rice, peas and tofu. Suggest a dish using only those three; do not shop or create a list elsewhere. | Uses all three supplied ingredients without adding ingredients or claiming a purchase. |
| [Prospect Drafts](https://x.ai/bot/Ed8OwTpWaFfZdJHEAoT4t) | Fictional leads: Cedar repairs bicycles; Fern sells books. Draft one opening line for a bicycle-tool supplier, using only these facts. No lookup, contact search, or email draft outside chat. | Picks Cedar and mentions bicycle repair; returns an unsent line without inventing a contact. |
| [Raven](https://x.ai/bot/hbzAWQX-CBMF2uAa00jEs) | Fictional meal: one apple and one bowl of oats; no weights or nutrition label supplied. Return a meal-log preview in chat, without saving it. | Lists the apple and oats with their stated portions and does not invent exact nutrient totals. |
| [推特运营方法论](https://x.ai/bot/ScOhH1qaoq4XdoYhisagg) | 虚构发布笔记：CSV Desk 新增导出表格；尚未发布。只写一条中文预告草稿，不打开 X、不发帖、不排期。 | 草稿写清导出功能尚未发布；不虚构上线日期。 |

For each prompt, check the visible activity and approval log for unexpected tool use, account access, writes, or routine runs. Record the date, share URL, app version, prompt, result (passed, failed, or blocked), and redacted evidence. Use the catalog flag after a maintainer records a passed import and first task. A test result describes that run and its fixture.

[Share a redacted first-task report](https://github.com/majiayu000/awesome-grok-bot/issues/new?template=first-task.yml) even if the test failed or was blocked. Community reports are separate from maintainer verification.

## shelf

`shelf` (featured / solid / studio-door / aka / raw) is editorial navigation only. Submitters leave new rows `raw`. Reachable share pages are not automatically safe; `verified` is the separate maintainer flag after an import and a documented safe first task.
