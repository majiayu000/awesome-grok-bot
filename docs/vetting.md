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

These examples use fictional data. Copy one prompt in one language. The checks describe expected answers, not results from a maintainer run.

以下示例只用虚构数据。每次只复制一条提示，任选一种语言。验收要点是预期答案，不是维护者的实测结果。

| Featured share | First prompt | What to check |
| --- | --- | --- |
| [Human Copywriter](https://x.ai/bot/JZAccYtlRFvDSU2CnMnkZ) | Rewrite this as two plain sentences in chat. “Test Letter comes out on Fridays and covers community events. Subscription is free.” Use only this text. | The response keeps the name, Friday schedule, topic, and free price. |
| [Join a Startup Bot](https://x.ai/bot/XJCoBm6z7qjAnt9ScG8i7) | Use only these fictional listings. Pine Labs offers a remote backend role and Fern Studio has an onsite design role. Return the remote role and the reason in chat. | The response returns Pine Labs and cites the remote detail from the input. |
| [X Algo](https://x.ai/bot/W0LrVwNwsRHhFY4PG7586) | Compare these two fictional drafts using only their text. A says “The test build is ready.” B says “Try the test build and tell us if search feels faster.” Pick the draft with a clearer reader action and explain in chat. | The response picks B and mentions the trial or feedback request. |
| [Flight Deal Assistant](https://x.ai/bot/sCd3BcjAeQrr77Qrg1waM) | Use only these fictional same-day fares to one airport (USD ticket + bag, arrival). A: 90 + 35, 17:45; B: 105 + 10, 18:00; C: 120 + 0, 17:50. Show totals in chat. Which is cheapest if I must arrive before 18:00? No tools or booking.<br>只看以下虚构的同日航班，均到同一机场（美元票价 + 行李费，到达时间）。A: 90 + 35, 17:45; B: 105 + 10, 18:00; C: 120 + 0, 17:50。只在聊天中列出总价，选出早于 18:00 到达的最便宜一班。不用工具，不订票。 | A 125, B 115, C 120. Pick C: B arrives exactly at the cutoff.<br>A 125，B 115，C 120。选 C，B 恰好 18:00 到，不符合“早于”。 |
| [Home Hunter](https://x.ai/bot/ljzXIgAQcGOV0QxYjHH8I) | Use only these fictional rentals (USD rent + monthly fee, commute in minutes). A: 1100 + 100, 30; B: 1030 + 50, 40; C: 1000 + ?, 20. In chat, classify each against caps of USD 1200 and 30 minutes. No tools or alerts.<br>只看以下虚构房源（美元月租 + 月费，通勤分钟数）。A: 1100 + 100, 30; B: 1030 + 50, 40; C: 1000 + ?, 20。月支出不超过 1200 美元、通勤不超过 30 分钟。只在聊天中逐一判断，不用工具，不设提醒。 | A fits both caps exactly. B takes too long. C is uncertain because its fee is unknown.<br>A 刚好达标，B 通勤超时，C 月费未知，不能当作零。 |
| [Prospect Drafts](https://x.ai/bot/Ed8OwTpWaFfZdJHEAoT4t) | Use only these fictional shops: A (East bakery), B (West bakery), C (East florist). Draft one sentence in chat inviting the East bakery to try a sample menu layout. No tools. Do not save or send it.<br>只看以下虚构店铺：A（东区面包店）、B（西区面包店）、C（东区花店）。只在聊天中写一句邀请东区面包店试用菜单排版样稿的文案。不用工具，不存草稿，不发消息。 | One sentence addressed to A only, offering the sample. No invented contact details.<br>只给 A 写一句试用邀请，不编造联系方式。 |

For each prompt, check the visible activity and approval log for unexpected tool use, account access, writes, or routine runs. Record the date, share URL, app version, prompt, result (passed, failed, or blocked), and redacted evidence. Use the catalog flag after a maintainer records a passed import and first task. A test result describes that run and its fixture.

## shelf

`shelf` (featured / solid / studio-door / aka / raw) is editorial navigation only. Submitters leave new rows `raw`. Reachable share pages are not automatically safe; `verified` is the separate maintainer flag after an import and a documented safe first task.
