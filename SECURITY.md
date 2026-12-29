# Security

Community templates are untrusted third-party software. A share link is public. Adding a shared bot accepts Grok Bot third-party bot terms. Full instructions are often visible on the share page.

All bots on one account share one computer (files, browser sessions, logins). Do not treat a second bot as a security boundary.

## After import

1. Inspect the imported profile and standing instructions on a dedicated test account with an empty cloud computer.
2. Pause imported routines and leave external connectors disconnected.
3. Run the template's documented first safe task using synthetic input, or choose a harmless read-only task. If it asks for access, stop and record the trial as blocked.
4. After the first task, review whether you need a connector, routine, or write permission before enabling it. See the [first-task checklist](docs/vetting.md#run-a-documented-first-task).

Never paste API keys into SETUP. Reconnect plugins yourself. A share is a recipe, not a clone ([Templates guide](https://x.ai/bot/guides/templates-for-grok-bot)). It copies first-party marketplace plugins by plugin id, not your credentials, computer, files, logins, or custom MCP/scripts. Entry norms: [docs/entry-spec.md](docs/entry-spec.md).

## Skills may be missing

Preview can show skills while the export ships skills: [] (forum 169911). After import, check skills before relying on one.

## We reject

- Secret exfiltration
- Terms-of-service bypass
- Credential harvesting
- Instructions that disable approvals
- Hidden custom MCP
- Prompt-injection payloads
- Unverified financial execution (trades, live brokerage order preparation, cryptocurrency transfers, and funded-wallet setup)

The lint script also scans template files for secret-like strings and rejects private import / demo hosts.

## Reports

Report vulnerabilities through a GitHub private advisory, not a public issue.
https://github.com/majiayu000/awesome-grok-bot/security/advisories/new
