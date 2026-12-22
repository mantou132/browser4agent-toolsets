# browser4agent toolsets

Community page tools and workflow skills for [Browser for AI Agent](https://browser4agent.xianqiao.wang) ([GitHub](https://github.com/mantou132/browser4agent)) — think userscripts, but for AI agents.

**[Browse Market](https://browser4agent.xianqiao.wang/market)** · **[Install Extension](https://browser4agent.xianqiao.wang/install)** · **[Main Repo](https://github.com/mantou132/browser4agent)**

A toolset gives AI agents (Claude Code, Codex, Cursor, …) site-specific tools that run inside your real, logged-in browser tab. Instead of screenshotting and clicking through a page, the agent calls `get_transcript` on YouTube or `get_thread` on Hacker News and gets clean, structured data back.

Every toolset and skill in this repository is reviewed in a public pull request before being published to the [Toolset Market](https://browser4agent.xianqiao.wang/market).

## Toolsets

| Toolset | Tools | Sites | Source | Skill |
| --- | --- | --- | --- | --- |
| [Bilibili Tools](https://browser4agent.xianqiao.wang/market/Bilibili%20Tools) | `get_upload_form`, `draft_upload`, `open_cover_dialog`, `confirm_cover`, `submit_upload` | member.bilibili.com | [bilibili.js](toolsets/bilibili.js) | — |
| [BOSS Zhipin Tools](https://browser4agent.xianqiao.wang/market/BOSS%20Zhipin%20Tools) | `search_jobs`, `get_job`, `get_commute`, `list_chats`, `get_chat`, `draft_message` | zhipin.com | [zhipin.js](toolsets/zhipin.js) | — |
| [Gemini Task Tools](https://browser4agent.xianqiao.wang/market/Gemini%20Task%20Tools) | `start_task`, `approve_waiting`, `read_task`, `send_message`, `upload_file`, `download_artifact` | gemini.google.com | [gemini-task.js](toolsets/gemini-task.js) | [gemini-task](skills/gemini-task/SKILL.md) |
| [GitHub Tools](https://browser4agent.xianqiao.wang/market/GitHub%20Tools) | `get_issue`, `get_pull_request`, `list_issues`, `get_workflow_run`, `get_commit`, `read_file`, `draft_comment` | github.com | [github.js](toolsets/github.js) | — |
| [Google Docs Tools](https://browser4agent.xianqiao.wang/market/Google%20Docs%20Tools) | `get_doc_markdown` | docs.google.com/document | [google-docs.js](toolsets/google-docs.js) | — |
| [Google Flow Tools](https://browser4agent.xianqiao.wang/market/Google%20Flow%20Tools) | `list_projects`, `create_project`, `get_project_state`, `configure_generation`, `draft_prompt`, `upload_reference_image`, `attach_reference`, `get_media_urls`, `wait_for_generation`, `start_generation` | flow.google.com | [google-flow.js](toolsets/google-flow.js) | [google-flow](skills/google-flow/SKILL.md) |
| [Google Sheets Tools](https://browser4agent.xianqiao.wang/market/Google%20Sheets%20Tools) | `read_sheet` | docs.google.com/spreadsheets | [google-sheets.js](toolsets/google-sheets.js) | — |
| [Hacker News Tools](https://browser4agent.xianqiao.wang/market/Hacker%20News%20Tools) | `list_stories`, `get_thread` | news.ycombinator.com | [hackernews.js](toolsets/hackernews.js) | — |
| [Hunyuan 3D Tools](https://browser4agent.xianqiao.wang/market/Hunyuan%203D%20Tools) | `get_studio_state`, `open_workspace`, `configure_generation`, `open_multiview_uploader`, `draft_text_prompt`, `get_generated_models` | 3d.hunyuan.tencent.com | [hunyuan3d.js](toolsets/hunyuan3d.js) | [hunyuan-3d](skills/hunyuan-3d/SKILL.md) |
| [LinkedIn Tools](https://browser4agent.xianqiao.wang/market/LinkedIn%20Tools) | `list_people_results`, `get_profile`, `draft_invitation` | linkedin.com | [linkedin.js](toolsets/linkedin.js) | — |
| [QQ Mail Tools](https://browser4agent.xianqiao.wang/market/QQ%20Mail%20Tools) | `list_emails`, `search_emails`, `get_email`, `draft_email` | wx.mail.qq.com | [qqmail.js](toolsets/qqmail.js) | — |
| [Spotify Tools](https://browser4agent.xianqiao.wang/market/Spotify%20Tools) | `get_now_playing`, `get_lyrics`, `list_tracks`, `control_playback` | open.spotify.com | [spotify.js](toolsets/spotify.js) | — |
| [Upwork Tools](https://browser4agent.xianqiao.wang/market/Upwork%20Tools) | `get_job`, `draft_proposal` | upwork.com | [upwork.js](toolsets/upwork.js) | — |
| [V2EX Tools](https://browser4agent.xianqiao.wang/market/V2EX%20Tools) | `list_topics`, `get_topic`, `list_notifications`, `draft_reply`, `draft_topic` | v2ex.com | [v2ex.js](toolsets/v2ex.js) | — |
| [Wellfound Tools](https://browser4agent.xianqiao.wang/market/Wellfound%20Tools) | `list_jobs`, `get_job`, `list_applications`, `draft_application` | wellfound.com | [wellfound.js](toolsets/wellfound.js) | — |
| [X Tools](https://browser4agent.xianqiao.wang/market/X%20Tools) | `list_tweets`, `get_thread`, `get_profile`, `draft_post` | x.com | [x.js](toolsets/x.js) | — |
| [YouTube Tools](https://browser4agent.xianqiao.wang/market/YouTube%20Tools) | `get_transcript`, `draft_upload_details` | youtube.com, studio.youtube.com | [youtube.js](toolsets/youtube.js) | — |
| [Zhihu Tools](https://browser4agent.xianqiao.wang/market/Zhihu%20Tools) | `search_zhihu`, `get_question`, `get_article`, `draft_answer`, `draft_comment` | zhihu.com, zhuanlan.zhihu.com | [zhihu.js](toolsets/zhihu.js) | — |

## Use

### Toolsets

1. [Install the Browser4Agent extension](https://browser4agent.xianqiao.wang/install) and connect the CLI bridge.
2. Subscribe to any toolset either from the extension's **Toolset Market** page (or browse on the [web market](https://browser4agent.xianqiao.wang/market)) or directly via CLI:

```bash
browser4agent --subscribe-toolset "YouTube Tools"
```

Once subscribed, matching tools are exposed to your agent automatically whenever you open a matching tab. Merged updates publish to the market automatically; pull updates from the **Toolset Market** page.

### Skills

For multi-step workflows that benefit from an agent playbook alongside a toolset, install skills with the `skills` CLI:

```bash
# Browse and install skills interactively
npx skills add mantou132/browser4agent-toolsets

# Install a specific skill
npx skills add mantou132/browser4agent-toolsets --skill google-flow
```

Each skill instructs the agent to check for its required toolset on first use and subscribe via `browser4agent --subscribe-toolset "<Toolset Name>"` if missing.

## Contribute

Add or edit a file in [`toolsets/`](toolsets) (and optionally a companion skill in [`skills/`](skills)) and open a pull request. CI validates every toolset with the same parser the market uses and verifies skill metadata against `toolsets/`.

A toolset is a single JavaScript (or TypeScript) file. Each exported function becomes a tool, described with JSDoc:

```js
/**
 * @module Example Tools
 * @description What these tools are for
 * @icon 🧪
 * @author Your Name <you@example.com>
 */

/**
 * Read the page headline. Agents see this description, so say what the tool returns.
 * @pattern https://example.com/*
 * @param {{ uppercase?: boolean }} options
 * @param {boolean} [options.uppercase=false] - Return the headline in upper case
 */
export function get_headline({ uppercase = false } = {}) {
  const text = document.querySelector('h1').textContent;
  return { headline: uppercase ? text.toUpperCase() : text };
}
```

- `@pattern` is a [URLPattern](https://developer.mozilla.org/docs/Web/API/URL_Pattern_API); the tool is offered only on matching pages.
- Tools run in the page's main world. Top-level helper functions you reference are bundled into each tool.
- The `@module` name is the toolset's primary key in the market. Renaming it publishes a new toolset and removes the old one (losing its install and like counts); deleting the file removes it from the market.

### Companion skills (optional)

Add a skill only when a site needs multi-step orchestration or domain guardrails beyond self-describing page tools. Place it at `skills/<skill-name>/SKILL.md` with YAML frontmatter matching the directory name and declaring its required `@module` toolset(s) under `metadata.toolsets`:

```yaml
---
name: example-workflow
description: What this workflow does and when the agent should trigger it.
metadata:
  toolsets: Example Tools
---
```

### Guidelines

Reviews check for these:

- **Write descriptions in English** and state what the tool returns; agents choose tools by their descriptions.
- **Stop before irreversible actions.** A tool may fill in a form or draft, but sending, submitting, purchasing, and deleting are left to the user.
- **Talk only to the site itself.** No requests to third-party servers, no tracking, no obfuscated or minified code.
- **Return compact, structured data** with sensible limits; agents pay for every token.
- **Fail with a clear error** when the page isn't in the expected state.

### Test locally

In the extension's options page, choose **Subscribe Toolset** and paste the raw URL of your file (for example `https://raw.githubusercontent.com/<you>/browser4agent-toolsets/<branch>/toolsets/<file>.js`), then ask your agent to call it on a matching page.

Run the same validation checks as CI:

```bash
node scripts/publish.mjs
node scripts/validate-skills.mjs
```

## License

MIT
