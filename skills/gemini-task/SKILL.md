---
name: gemini-task
description: >-
  Delegate self-contained coding/PR tasks and batch image or video asset generation
  to Gemini Task (Google's cloud VM agent with shell, git, and built-in Nano Banana / Veo
  media generation) via Browser for AI Agent. Use to save local agent tokens on repo work,
  avoid redundant local test runs when Gemini already verified tests in the cloud, or batch-generate
  image/video assets to replace paid image-generation quota.
metadata:
  toolsets: Gemini Task Tools
---

# Gemini Task Delegation Workflow

## When to Delegate

Use Gemini Task when the job can run in Gemini's cloud VM or built-in media tools so the local agent stays lean and saves tokens/quota:

1. **Code changes, tests & GitHub PRs**:
   - Implementing features, fixing bugs, refactoring, or adding tests on a remote GitHub repository.
   - Ask Gemini to run tests/lint/build inside its cloud VM and open a PR directly.
   - **Avoid duplicate local test runs**: If Gemini's cloud VM already ran and passed the full test suite (and CI is green), do **not** pull the branch locally just to re-run the same tests. Only `git fetch` / `gh pr checkout` locally when verification requires local-only services, GUI/device behavior, or the user explicitly asks to test locally.
2. **Batch image & video asset generation (replaces `genimg` quota)**:
   - Generating game sprites, UI icons, illustrations, marketing images, or short videos via Gemini's built-in image (Nano Banana) and video generation.
   - Prefer batching multiple related assets in a single Gemini Task run with explicit specs (count, aspect ratio, style, transparent/solid background, naming). When useful, ask Gemini to post-process in its VM (resize, crop, convert format, pack, or commit to a repo branch).
   - After completion, download the returned `response.media` URLs to the local project directory (using browser cookies via `get_cookies` if authenticated download is required).
3. **Research & standalone scripting**:
   - Long-running research, data processing, conversions, or report generation that does not depend on unpushed local files or local-only secrets/services.

Do **not** delegate when the task strictly depends on unpushed local workspace files, local `.env`/secrets, localhost/intranet services, or local-only toolchains/hardware.

## Prerequisites

1. Ensure a `https://gemini.google.com/*` tab is open (English UI is required for the page tool selectors).
2. Check that `Gemini Task Tools` is available on that tab via `read_tab` with `tools_only: true`.
3. If missing, subscribe once and re-check `read_tab` (`tools_only: true`):

   ```bash
   browser4agent --subscribe-toolset "Gemini Task Tools"
   ```

## Standard Workflow (Single-Call Wait, Low Token Usage)

1. **Write a self-contained brief** — Include all required context in one prompt:
   - For repo work: repo URL, target branch, exact requirements, constraints, verification commands to run in the cloud VM, and whether to open a PR.
   - For media assets: exact asset list, count, style, dimensions/aspect ratio, and any post-processing steps.
   - Never reference unpushed local-only file paths.
2. **Start the task** — Call `start_task` with `{ prompt }` (pass `model` only if explicitly requested). Record `conversationId` and `url`.
3. **Wait in a single tool call (`keepAlive`-enabled)** — **Never** poll `read_task` in repeated LLM turns:
   - **Wait for result directly (default)**: Call `read_task` **once** with `{ includeThinking: false, waitMs: 600000 }` (up to 15 min / `900000`). `read_task` calls `keepAlive()` internally to renew the extension idle timeout automatically, keeping local LLM usage to 2 turns total (start + final result).
   - **Fire-and-forget (when the user does not need the result immediately)**: Reply with the Gemini `url` right away so the session stays unblocked, and call `read_task` once (`{ includeThinking: false }`) later when checking back.
4. **Handle status & follow-ups**:
   - `waiting`: Gemini paused for user input or approval. Read `response.text`; reply via `send_message` if already decided by the user, otherwise ask the user.
   - `complete`: Read `response.text` and any `response.media` items (keep `includeThinking: false` unless debugging).
   - For revisions, call `send_message` after `complete`, then wait again with a single `read_task` call.
5. **Deliver cleanly**:
   - **Code/PR tasks**: Report the summary, test results, PR/branch link, and Gemini `url`. Skip local re-testing unless local-only verification is needed.
   - **Media tasks**: Download generated `response.media` files into the target local path, confirm saved paths, and include the Gemini `url`.

## Authenticating CLIs in Gemini Task

Gemini Task's cloud VM has no access to your local credentials, though a reused VM session may retain earlier logins. Follow this protocol whenever a task needs `gh`, `vercel`, `wrangler`, `firebase`, `gcloud`, or similar CLIs:

1. **Always check existing auth first** — Instruct Gemini to run the CLI's status command (`gh auth status`, `vercel whoami`, `wrangler whoami`, `gcloud auth list`, etc.) before attempting login.
2. **Prefer browser OAuth / device-code flow (never paste raw secrets)** — Never copy local `.env` secrets, SSH keys, or long-lived PATs into Gemini prompts unless the user explicitly asks. Instead, instruct Gemini to start a device/headless login and return the verification URL + one-time code, then complete authorization in the user's already-signed-in browser (or relay the URL/code to the user for approval) and resume via `send_message`.
3. **Common CLI login patterns**:
   - **GitHub (`gh` + `git`)**: Run `gh auth status`; if unauthenticated, run `gh auth login -h github.com -p https --web` (prints `https://github.com/login/device` + one-time code), then `gh auth setup-git` so `git push`/`pull` works over HTTPS.
   - **Vercel (`vercel`) / Fly.io (`flyctl`) / Stripe (`stripe`)**: Check `whoami` first; if unauthenticated, run `<cli> login` to get the verification URL/code and authorize in the browser.
   - **Firebase (`firebase`) / Google Cloud (`gcloud`)**: Use headless/no-browser flags (`firebase login --no-localhost` or `gcloud auth login --no-launch-browser`) so Gemini prints the auth URL and waits for the pasted authorization code.
   - **Cloudflare (`wrangler`)**: `wrangler login` relies on a localhost OAuth callback that does not work in a remote VM. For read/deploy tasks, prefer letting Gemini open a PR and letting GitHub Actions deploy; only pass a scoped, short-lived `CLOUDFLARE_API_TOKEN` if the user explicitly provides one.
   - **Package / registry publish (`npm`, `cargo`, `twine`, `docker`)**: Do not authenticate publish credentials in the cloud VM; let Gemini push code/PRs and rely on CI workflows for releases.

## Self-Improvement (Known Toolset Gaps)

`toolsets/gemini-task.js` in `mantou132/browser4agent-toolsets` currently lacks verified live-DOM support for three capabilities:

1. **Auto-approving `waiting` permission prompts** (clicking the Allow/Approve button inside/near `spark-waiting-for-user-banner`, e.g., via an `approve_waiting` tool or `autoApprove` option in `read_task`).
2. **Uploading local files** into Gemini's prompt composer (discovering the real `input[type="file"]` / upload trigger or using CDP `DOM.setFileInputFiles`).
3. **Downloading artifact chips & full-resolution originals** (extracting/triggering download buttons for non-media VM output files such as zips/code bundles, and clicking the full-res image download action when `<img>` `src` is a preview).

When you hit any of these gaps during a real Gemini Task session (or if any existing selector breaks due to a Gemini UI update):

1. Unblock the user's current task first using `read_tab` / `execute_script` on the live Gemini tab.
2. While the live DOM is in front of you, record the exact working selectors/actions and patch `toolsets/gemini-task.js` (plus update `skills/gemini-task/SKILL.md` to remove the resolved gap) in `mantou132/browser4agent-toolsets`.
3. Validate with `node scripts/publish.mjs` and `node scripts/validate-skills.mjs`, then open a new PR with the fix so future sessions work out of the box.
