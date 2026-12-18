---
name: gemini-task
description: >-
  Delegate self-contained coding, scripting, git/GitHub repo work, and research tasks
  to Gemini Task (Google's cloud VM agent with shell and git) via Browser for AI Agent.
  Use when a task can be completed purely through writing code, running scripts, or
  working on remote repositories without needing unpushed local files or local-only services,
  or when the user asks to offload work to Gemini Task to save local agent tokens.
metadata:
  toolsets: Gemini Task Tools
---

# Gemini Task Delegation Workflow

## When to Delegate

Use Gemini Task when the job is self-contained and executable in a cloud VM with shell, Python/Node, and git:

- Writing code, implementing features, fixing bugs, refactoring, or adding tests on a remote GitHub repository (including opening PRs if Gemini has access).
- Writing and running scripts for data processing, conversions, analysis, prototyping, or generating standalone files/reports.
- Long-running research + scripting tasks you want to offload to save local agent tokens.

Do **not** delegate when the task depends on unpushed local workspace files, local `.env`/secrets, localhost/intranet services, or local-only toolchains/hardware — handle those locally instead.

## Prerequisites

1. Ensure a `https://gemini.google.com/*` tab is open (English UI is required for the page tool selectors).
2. Verify `Gemini Task Tools` is available on that tab by calling `read_tab` with `tools_only: true`.
3. If the tools are missing, subscribe to the matching toolset once:

   ```bash
   browser4agent --subscribe-toolset "Gemini Task Tools"
   ```

   Then re-run `read_tab` (`tools_only: true`) to confirm the `toolsetId`.

## Standard Workflow (Token-Saving)

1. **Write a self-contained brief** — Because Gemini Task runs in an isolated cloud VM, include all required context in the prompt: target repo URL/branch, exact requirements, constraints, verification commands, and expected output. Never reference local-only file paths.
2. **Start the task** — Call `start_task` with `{ prompt }` (pass `model` only if the user explicitly requested one). Record the returned `conversationId` and `url`.
3. **Wait without burning LLM turns** — **Never** poll `read_task` repeatedly in an LLM tool-call loop (each turn re-sends full context) and keep any `waitMs` **<= 20000** (the extension RPC timeout is 30s). Choose one of two modes:
   - **Fire-and-forget (preferred for long tasks or when the user does not need the result immediately)**: Reply immediately with the Gemini conversation `url` so the local session stays unblocked. When the user asks to check back, call `read_task` once with `{ includeThinking: false }`.
   - **Wait in a single shell command (when the local agent needs the result right away)**: Run one shell loop calling `browser4agent --tool execute_tab_tool` with `read_task` (`includeThinking: false`, `waitMs: 15000`), staying silent while `status` is `running` or `loading` and printing **only** the final JSON once `status` becomes `complete` or `waiting`. This keeps local LLM usage to 2 turns total (start + final result).
4. **Handle status & follow-ups** —
   - `waiting`: Gemini is paused for user input/approval. Read the latest `response.text`, answer via `send_message` if already decided by the user, or relay the question to the user.
   - `complete`: Read the latest turn's `response.text` (default `includeThinking: false`; only enable `includeThinking: true` or `fromTurn: 0` when debugging).
   - For revisions, call `send_message` after `complete`, then wait with the same single-command or fire-and-forget pattern.
5. **Report back** — Deliver the final result along with the Gemini conversation `url` and any generated PR/branch links so the user can inspect or pull changes locally.
