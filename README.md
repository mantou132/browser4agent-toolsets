# browser4agent toolsets

Community page tools for [Browser for AI Agent](https://github.com/mantou132/browser4agent) — think userscripts, but for AI agents.

A toolset gives agents (Claude Code, Codex, Cursor, …) site-specific tools that run inside your real, logged-in browser tab. Instead of screenshotting and clicking through a page, the agent calls `get_transcript` on YouTube or `get_thread` on Hacker News and gets clean, structured data back.

Every toolset here is reviewed in a public pull request before it reaches the market.

## Toolsets

| Toolset | Tools | Sites |
| --- | --- | --- |
| [Hacker News Tools](toolsets/hackernews.js) | `list_stories`, `get_thread` | news.ycombinator.com |
| [YouTube Tools](toolsets/youtube.js) | `get_transcript`, `draft_upload_details` | youtube.com, studio.youtube.com |
| [Google Docs Tools](toolsets/google-docs.js) | `get_doc_markdown` | docs.google.com/document |
| [Google Sheets Tools](toolsets/google-sheets.js) | `read_sheet` | docs.google.com/spreadsheets |
| [Google Flow Tools](toolsets/google-flow.js) | `get_project_state`, `configure_generation`, `upload_reference_image`, `attach_reference`, `draft_prompt`, `get_media_urls` | flow.google.com |
| [Gemini Task Tools](toolsets/gemini-task.js) | `start_task`, `read_task`, `send_message` | gemini.google.com |
| [LinkedIn Tools](toolsets/linkedin.js) | `list_people_results`, `get_profile`, `draft_invitation` | linkedin.com |
| [Wellfound Tools](toolsets/wellfound.js) | `list_jobs`, `get_job`, `list_applications`, `draft_application` | wellfound.com |
| [V2EX Tools](toolsets/v2ex.js) | `list_topics`, `get_topic`, `list_notifications`, `draft_reply`, `draft_topic` | v2ex.com |
| [Spotify Tools](toolsets/spotify.js) | `get_now_playing`, `get_lyrics`, `list_tracks`, `control_playback` | open.spotify.com |
| [BOSS Zhipin Tools](toolsets/zhipin.js) | `search_jobs`, `get_job`, `get_commute`, `list_chats`, `get_chat`, `draft_message` | zhipin.com |
| [X Tools](toolsets/x.js) | `list_tweets`, `get_thread`, `get_profile`, `draft_post` | x.com |
| [GitHub Tools](toolsets/github.js) | `get_issue`, `get_pull_request`, `list_issues`, `get_workflow_run`, `get_commit`, `read_file`, `draft_comment` | github.com |
| [Upwork Tools](toolsets/upwork.js) | `get_job`, `draft_proposal` | upwork.com |
| [Bilibili Tools](toolsets/bilibili.js) | `get_upload_form`, `draft_upload` | member.bilibili.com |
| [Zhihu Tools](toolsets/zhihu.js) | `search_zhihu`, `get_question`, `get_article`, `draft_answer`, `draft_comment` | zhihu.com, zhuanlan.zhihu.com |
| [QQ Mail Tools](toolsets/qqmail.js) | `list_emails`, `search_emails`, `get_email`, `draft_email` | wx.mail.qq.com |

## Use

Install the extension, open its **Toolset Market** page and subscribe. Tools show up for your agent automatically on matching pages.

Merged changes are published to the market automatically; subscribers get them with **Update** on the Toolset Market page.

## Contribute

Add or edit a file in [`toolsets/`](toolsets) and open a pull request. CI validates it with the same parser the market uses.

A toolset is one JavaScript (or TypeScript) file. Each exported function is a tool; JSDoc describes it:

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
- The `@module` name is the toolset's identity in the market. Renaming it publishes a new toolset and removes the old one (losing its install and like counts); deleting the file removes it from the market.

### Guidelines

Reviews check for these:

- **Write descriptions in English** and say what the tool returns; agents choose tools by their descriptions.
- **Stop before irreversible actions.** A tool may fill in a form or a draft, but sending, submitting, purchasing and deleting are left to the user.
- **Talk only to the site itself.** No requests to third-party servers, no tracking, no obfuscated or minified code.
- **Return compact, structured data** with sensible limits; agents pay for every token.
- **Fail with a clear error** when the page isn't in the expected state.

### Test locally

In the extension's options page, choose **Subscribe Toolset** and paste the raw URL of your file (for example `https://raw.githubusercontent.com/<you>/browser4agent-toolsets/<branch>/toolsets/<file>.js`). Then ask your agent to use the tool on a matching page.

To run the same validation as CI:

```bash
node scripts/publish.mjs
```

## License

MIT
