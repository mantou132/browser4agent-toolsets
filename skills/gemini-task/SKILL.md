---
name: gemini-task
description: >-
  Delegate self-contained coding, scripting, git/GitHub repo work, and research tasks
  to Gemini Task (Google's cloud VM agent with shell and git) via Browser for AI Agent.
  Use when a task can be completed purely through writing code, running scripts, or
  working on remote repositories without needing unpushed local files or local-only services,
  or when the user asks to offload work to Gemini Task.
metadata:
  toolsets: Gemini Task Tools
---

# Gemini Task Delegation Workflow

## When to Delegate

Use Gemini Task when the job is self-contained and executable in a cloud VM with shell, Python/Node, and git:

- Writing code, implementing features, fixing bugs, refactoring, or adding tests on a remote GitHub repository (including opening PRs if Gemini has access).
- Writing and running scripts for data processing, conversions, analysis, prototyping, or generating standalone files/reports.
- Long-running research + scripting tasks you want to offload from the local agent.

Do **not** delegate when the task depends on unpushed local workspace files, local `.env`/secrets, localhost/intranet services, or local-only toolchains/hardware — handle those locally instead.

## Prerequisites

1. Ensure a `https://gemini.google.com/*` tab is open (English UI is required for the page tool selectors).
2. Verify `Gemini Task Tools` is available on that tab by calling `read_tab` with `tools_only: true`.
3. If the tools are missing, subscribe to the matching toolset once:

   ```bash
   browser4agent --subscribe-toolset "Gemini Task Tools"
   ```

   Then re-run `read_tab` (`tools_only: true`) to confirm the `toolsetId`.

## Standard Workflow

1. **Write a self-contained brief** — Because Gemini Task runs in an isolated cloud VM, include all required context in the prompt: target repo URL/branch, exact requirements, constraints, verification commands, and expected output. Never reference local-only file paths.
2. **Start the task** — Call `start_task` with `{ prompt }` (pass `model` only if the user explicitly requested one). Record the returned `conversationId` and `url`.
3. **Wait and read progress** — Call `read_task` with `{ waitMs: 30000 }` (up to `60000`) to long-poll cleanly:
   - `running` / `loading`: call `read_task` again until status changes.
   - `waiting`: Gemini is paused waiting for input or approval; inspect the latest `response.text`, answer via `send_message` if already decided by the user, or relay the question to the user.
   - `complete`: inspect the latest turn's `response.text` (use `includeThinking: false` to save tokens, or `fromTurn: 0` if you need earlier turns).
4. **Iterate if needed** — Once `status` is `complete`, call `send_message` with follow-up instructions (e.g. review feedback or fixes), then poll `read_task` again.
5. **Report back** — Deliver the final result along with the Gemini conversation `url` and any generated PR/branch links so the user can inspect or pull changes locally.
