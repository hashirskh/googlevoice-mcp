# Google Voice MCP setup prompt

Replace the email placeholder and paste the complete prompt below into your local AI agent. The agent detects your operating system and MCP client. Complete Google sign-in and any required operating-system approval directly.

```text
Set up Google Voice MCP on my computer and verify it without sending a text.

My Google Voice email
[ENTER YOUR GOOGLE VOICE EMAIL]

Repository
https://github.com/hashirskh/googlevoice-mcp

I authorize downloading the project, installing missing prerequisites and dependencies from official sources, building it, and configuring a local MCP connection. Start the work now using your available tools.

1. Detect my operating system and AI application. Check for Node.js with npm and Google Chrome. Install missing prerequisites using the operating system's trusted package manager or official vendor installers. Use a supported Node.js LTS release. Git is optional if downloading the repository as a ZIP. Let me handle administrator prompts directly. Use absolute executable paths if PATH has not refreshed.

2. Check https://github.com/hashirskh/googlevoice-mcp/pull/1. While it is open, use single-recipient-sms. After it is merged, use main. Preserve existing local modifications before updating. Download the selected branch, then run npm ci --ignore-scripts, npm run build, and npm test. Use the committed fixes instead of recreating preview scripts or broadly rewriting the server.

3. Register a local stdio MCP server named googlevoice using absolute paths to Node and dist/server.js. Configure these environment variables:
GOOGLEVOICE_EXPECTED_ACCOUNT = my supplied email
GOOGLEVOICE_STATE_DIR = a private absolute directory outside the repository
GOOGLEVOICE_DEBUG_PORT = an available localhost port
GOOGLEVOICE_ALLOW_WRITES = 0
GOOGLEVOICE_LIVE_CHIPS_VERIFIED = 0

Keep the browser debugging connection restricted to localhost. Keep account state, profiles, cookies, credentials, and campaign records private. Reconnect the client once if needed to load the built server and its tools.

4. Call gv_login and let me sign in directly in the dedicated Chrome window. Never ask for passwords, verification codes, cookies, or my browser profile. If the email is blank or a placeholder, ask for it. Verify the selected Google Voice account matches that email.

5. Verify the installed gv_send_sms schema requires exactly one phone_number string and full text, rejects arrays, and rejects additional recipient arguments. Run gv_preview_sms once with phone_number "+12025550123" and text "Setup preview\n\nSecond line." This fictional number is for a no-send check. The tool uses the real composer checks and must return previewVerified=true, composerCleared=true, and sendClicked=false. Keep writes disabled. A preview never clears or creates a send-stopped lock.

6. Once the build, tests, schema, and no-send preview pass, report setup ready. Reuse those results while the installation and browser state remain valid. Ask for recipient phone numbers and the exact message template together, including personalization values and line breaks. Normalize US numbers to +1, deduplicate in order, resolve ambiguous numbers or missing values, and show the unique count and final template.

7. If I only provide inputs, wait for explicit authorization. If I already authorized the exact recipients and text, proceed using that authorization. Use a temporary MCP process with both write flags set to 1 for the authorized run, keeping the same expected account, state directory, and port. Leave the persistent client configuration's write flags at 0. Close the temporary process when finished.

8. Call gv_send_sms once per unique recipient with one phone_number string and the full message. Wait for each call. The MCP must verify exactly one matching recipient, empty additional-recipient input, and complete text immediately before clicking Send once. After confirmed submission, refresh Messages and wait 3–5 seconds before the next recipient.

9. Stop the whole list at the first stale draft, extra or mismatched recipient, text mismatch, Google Voice error, or uncertain result. Never bypass a safeguard, use a group conversation, or automatically retry an uncertain send. A Google Voice message-limit error stops sending.

10. If send-stopped exists, inspect its specific attempt and logs. A structured lock with sendClickMayHaveOccurred=false identifies a pre-send abort. After fixing and reviewing that abort and verifying an empty composer, existing explicit authorization can cover archiving that matching lock and making the authorized send. Do not ask for the same authorization again. A true flag or legacy text lock needs outcome review; never infer that an uncertain send failed or clear its lock merely to force a retry. Preserve the review record.

Report confirmed submissions, the stopping number, and every unattempted number. Claim delivery only when independently confirmed. Explain concrete new blockers instead of repeating completed setup steps. If your environment cannot access my local computer or install a prerequisite, state the exact limitation and remaining action.
```
