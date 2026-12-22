# browser4agent toolsets

Community page tools and workflow skills for [Browser for AI Agent](https://browser4agent.xianqiao.wang) — think userscripts, but for AI agents.

**[Browse Market](https://browser4agent.xianqiao.wang/market)** · **[Install Extension](https://browser4agent.xianqiao.wang/install)** · **[Main Repo](https://github.com/mantou132/browser4agent)**

A toolset gives AI agents (Claude Code, Codex, Cursor, …) site-specific tools that run inside your real, logged-in browser tab. Instead of screenshotting and clicking through a page, the agent calls `get_transcript` on YouTube or `get_thread` on Hacker News and gets clean, structured data back.

Every toolset and skill in this repository is reviewed in a public pull request and published automatically to the [Toolset Market](https://browser4agent.xianqiao.wang/market).

## Use

### Toolsets

1. [Install the Browser4Agent extension](https://browser4agent.xianqiao.wang/install) and connect the CLI bridge.
2. Browse available toolsets on the [web market](https://browser4agent.xianqiao.wang/market) (or inspect the raw files in [`toolsets/`](toolsets)).
3. Subscribe from the extension's **Toolset Market** page, or via CLI:

```bash
browser4agent --subscribe-toolset "YouTube Tools"
```

Once subscribed, tools appear for your agent automatically on matching pages. Merged changes publish to the market automatically; pull updates from the **Toolset Market** page.

### Skills

For multi-step workflows that benefit from an agent playbook alongside a toolset, browse [`skills/`](skills) or install with the `skills` CLI:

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
