# Google Voice MCP

An unofficial MCP server for Google Voice SMS. It provides tools to check login, list and read conversations, preview and submit separate texts, and mark conversations read. The server operates the Google Voice website through system Chrome and Playwright's Chrome DevTools Protocol connection. Google can change or restrict this behavior at any time.

This repository includes Windows Chrome discovery, localhost-only debugging, a write guard, and checks around multiline composition and visible send errors. See [LICENSE](LICENSE) for the applicable license.

## Set up with an AI agent

Copy the [setup prompt](SETUP-PROMPT.md), replace the Google Voice email, and paste it into your local agent. It asks the agent to install missing prerequisites, download and build this repository, configure the MCP, open sign-in, and verify a no-send preview. The operating system and MCP client are detected automatically.

Each colleague uses their own Google Voice account and private dedicated Chrome profile. Google sign-in and required operating-system approval happen directly on that colleague's computer.

## Requirements

- Node.js 18 or newer
- System Google Chrome or Chromium
- On Linux headless servers, Xvfb

Playwright is used as an automation library; the server runs your installed Chrome. Its browser profile contains your Google session and must stay private.

## Install from this repository

```sh
git clone https://github.com/hashirskh/googlevoice-mcp.git
cd googlevoice-mcp
npm ci --ignore-scripts
npm run build
npm test
```

`npm ci --ignore-scripts` avoids downloading Playwright's bundled browser. Install Chrome separately. To start the MCP server locally, run `node dist/server.js` from the repository directory. It communicates over stdio.

While [PR #1](https://github.com/hashirskh/googlevoice-mcp/pull/1) is open, check out `single-recipient-sms` before installing. Once merged, use `main`. Inspect and preserve local modifications before updating an existing installation.

Set these environment variables in your MCP client:

| Name | Purpose |
| --- | --- |
| `GOOGLEVOICE_STATE_DIR` | Absolute path to a **private** local directory for the browser profile. Keep it outside the repository. |
| `GOOGLEVOICE_DEBUG_PORT` | A free localhost port, for example `19223`. |
| `GOOGLEVOICE_EXPECTED_ACCOUNT` | Your confirmed Google Voice account email. Set this locally before using account tools. |
| `GOOGLEVOICE_ALLOW_WRITES` | Leave unset or `0` during setup. Set to `1` when you intend to allow writes. |
| `GOOGLEVOICE_LIVE_CHIPS_VERIFIED` | Leave unset until you have checked a single matching recipient chip in the live composer without sending. Set to `1` after that check to allow SMS when writes are enabled. |

Register the server in your MCP client with the absolute path to `node` and the absolute path to `dist/server.js`. For Codex, configure a local stdio MCP server named `googlevoice`; then restart the client or start a new chat. The npm package name is not unique to this Git repository, so `npx mcp-googlevoice` may run a different published package. Use the locally built server path when you want this version.

## Sign in

Call `gv_login`, then sign in to the intended Google account **directly in the dedicated Chrome window** and complete any Google verification there. Open `https://voice.google.com/u/0/messages` in that same browser profile and call `gv_check_login`. If several Google accounts are in the profile, verify which account Google Voice selected. Never paste passwords, verification codes, cookies, or your browser profile into an agent chat or Git repository.

On a remote Linux server, interactive login may require a localhost SSH tunnel and `chrome://inspect`. The remote debugging port must stay private; do not publish or forward it to an untrusted network.

## Tools

| Tool | Action |
| --- | --- |
| `gv_login` | Open system Chrome for interactive Google login |
| `gv_check_login` | Check whether the Google Voice inbox is accessible |
| `gv_inspect_setup` | Inspect recipient chips and composer state |
| `gv_preview_sms` | Verify one recipient and the full message using the send composer, then clear the preview without clicking Send |
| `gv_list_sms` | List conversations |
| `gv_read_sms` | Read a conversation |
| `gv_send_sms` | Send a separate SMS to one phone number |
| `gv_reply_sms` | Disabled pending equivalent single-recipient safeguards |
| `gv_mark_read` | Mark a conversation read |

Opening a conversation can itself change its read status. Before using `gv_list_sms` for unread messages, inspect whether the current Google Voice interface still preserves unread state during listing.

## Verify setup once

Keep both write flags at `0`. After sign-in, call `gv_preview_sms` with one fictional US number such as `+12025550123` and a short multiline setup message. The tool checks the configured account, waits for the recipient label, verifies the full text and Send button, and clears its draft. A successful result contains `previewVerified: true`, `composerCleared: true`, and `sendClicked: false`. The preview creates no persistent send lock and preserves any existing lock.

The preview and real sends share the same composer implementation. It supports the current “Text message” and “Anyone else?” labels, earlier labels, and Google's invisible direction marks. Parsing imported helpers happens in the MCP process; browser evaluation reads labels and performs self-contained DOM checks.

After setup passes, reuse the working installation. For an explicitly authorized send, enable both write flags in a temporary MCP server process using the same account, state directory, and port. Leave the persistent client settings at `0`. Close the temporary process after the run. Changes to environment variables affect newly started server processes.

On Windows, quoted and unquoted Chrome profile arguments are accepted while profile and port identity remain strictly checked. Browser connection failures are reported as errors so they can be distinguished from an actual sign-in requirement.

## Review a stopped attempt

A `send-stopped` file blocks another real send. New locks record `createdAt`, `outcome`, and `sendClickMayHaveOccurred`. A false flag identifies an abort before Send. A true flag is written before the sole click attempt and is conservative across connection failures and process crashes. Older plain-text locks remain valid and require reviewing the associated logs.

After reviewing a confirmed pre-send abort, fixing its cause, and verifying cleanup, an already authorized send can proceed after archiving that specific lock. Preserve the review evidence. Existing authorization can cover this recovery; another approval is needed only for a new material decision. An uncertain send requires outcome review and must never be retried automatically. Preview checks can run while a lock exists and leave it unchanged.

Google Voice errors, including delayed message-limit failures, stop the run. They are checked again if conversation or outgoing-message confirmation times out. A message-limit error must be resolved before another authorized run.

## Tests

Run `npm run build` followed by `npm test`. Tests cover single-recipient schemas, draft and text checks, preview cleanup, persistent-stop behavior, Windows profile quoting, and real browser serialization against local HTML fixtures. Browser fixture tests use an isolated headless Chrome instance with every request fulfilled locally. They never submit real SMS. Set `GOOGLEVOICE_TEST_CHROME_PATH` if Chrome is installed outside the standard locations; browser tests are skipped when no browser is available.

## Sending behavior and limits

Use the [shareable separate SMS prompt](SEPARATE-SMS-PROMPT.md) to collect recipient numbers and a message template.

The local changes fill the complete message without Enter keystrokes, verify the composed text before clicking Send once, and check visible Google Voice send errors. `gv_send_sms` requires exactly one phone number per call and rejects recipient arrays. For multiple recipients, make one call at a time and stop on the first error or uncertain result. A successful tool response means submission to the Google Voice interface, **not confirmed delivery**. Google Voice can reject, delay, or limit messages. Verify receipt or the conversation's status, and never automatically retry an uncertain send.

Do not commit `node_modules`, `dist`, state directories, browser profiles, cookies, or credentials. The included `.gitignore` excludes common local artifacts, but always review `git status` before publishing changes.
