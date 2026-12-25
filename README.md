# browser4agent toolsets

Community page tools and workflow skills for [Browser for AI Agent](https://browser4agent.xianqiao.wang) — think userscripts, but for AI agents.

**[Browse Market](https://browser4agent.xianqiao.wang/market)** · **[Install Extension](https://browser4agent.xianqiao.wang/install)** · **[Main Repo](https://github.com/mantou132/browser4agent)**

A toolset gives AI agents (Claude Code, Codex, Cursor, …) site-specific tools that run inside your real, logged-in browser tab. Instead of screenshotting and clicking through a page, the agent calls `get_transcript` on YouTube or `get_thread` on Hacker News and gets clean, structured data back.

Contributions are reviewed in public pull requests. **Toolsets** are automatically synced to the [Toolset Market](https://browser4agent.xianqiao.wang/market) after their pull request is merged. **Companion Skills** stay in this repository and are installed separately with the Skills CLI; they are not published to the Toolset Market.

## Use

### Toolsets

1. [Install the Browser4Agent extension](https://browser4agent.xianqiao.wang/install) and connect the CLI bridge to your agent.
2. Browse available toolsets on the [web market](https://browser4agent.xianqiao.wang/market) (or inspect the raw files in [`toolsets/`](toolsets)).
3. Subscribe from the extension's **Toolset Market** page, or via CLI:

```bash
browser4agent --subscribe-toolset "YouTube Tools"
```

Once subscribed, tools are discovered automatically on matching pages. Open a page covered by the tool's `@pattern`, then ask your agent to use the relevant tool. To update a subscription after a market release, use **Update** in the extension's Toolset Market page.

### Skills

For multi-step workflows that benefit from an agent playbook alongside a toolset, browse [`skills/`](skills) or install with the Skills CLI:

```bash
# Browse and install skills interactively
npx skills add mantou132/browser4agent-toolsets

# Install a specific skill
npx skills add mantou132/browser4agent-toolsets --skill google-flow
```

Each skill can declare its required toolset(s) in its frontmatter and instruct the agent to subscribe to a missing toolset with `browser4agent --subscribe-toolset "<Toolset Name>"`.

## Contribute

You can contribute a new site integration, improve an existing toolset, or add a companion Skill. Toolsets and Skills are reviewed together in pull requests, but only files under `toolsets/` are published to the Toolset Market.

### 1. Create a toolset

Add a `.js` or `.ts` file under [`toolsets/`](toolsets). A toolset is a single module. Each tool must be an exported, named function declaration with JSDoc metadata:

- The file-level `@module` tag gives the toolset its market name. It is the toolset's identity: changing it creates a new market entry.
- Each exported function needs a description and an `@pattern` URLPattern. The tool is exposed only on matching pages.
- Use `@param` tags to describe the function's options. Supported schema types are `string`, `number`, `boolean`, `object`, and `array`.

```js
/**
 * @module Example Tools
 * @description Read useful information from example.com
 * @icon 🧪
 * @author Your Name <you@example.com>
 */

/**
 * Read the page headline and return it as structured data.
 * @pattern https://example.com/*
 * @param {{ uppercase?: boolean }} options
 * @param {boolean} [options.uppercase=false] - Return the headline in upper case
 */
export function get_headline({ uppercase = false } = {}) {
  const heading = document.querySelector('h1');
  if (!heading) throw new Error('Page headline not found');

  const text = heading.textContent?.trim() || '';
  return { headline: uppercase ? text.toUpperCase() : text };
}
```

Tools run in the page's main world. Top-level helper functions referenced by a tool are bundled into it. See existing files in [`toolsets/`](toolsets) for more examples.

### 2. Install and test locally

You do not need to publish a file or open a pull request to test it. With Browser4Agent and its browser extension running, install the local file:

```bash
browser4agent --install-toolset ./toolsets/example.js
```

Run the same command again after editing the file to update the local copy. You can also open Extension Options and choose **Import Local File** to import a `.js`, `.ts`, or `.json` file.

Then open a page whose URL matches the tool's `@pattern` and ask your agent to call the exported tool. Verify that it works on the expected page state, handles missing elements with a clear error, and returns compact structured data.

### 3. Validate and open a pull request

Before opening a PR, run the same checks used by CI from the repository root:

```bash
node scripts/publish.mjs
node scripts/validate-skills.mjs
```

Then fork this repository, commit your change, and open a pull request. CI uses the same parser as the market to validate changed toolsets and checks that each Skill's metadata refers to an existing toolset.

After the PR is merged, changed toolsets are automatically created or updated in the Toolset Market. Removing a toolset file also removes its market entry. No market credentials or manual publishing step are needed from contributors.

### Companion Skills (optional)

Add a Skill only when a site needs multi-step orchestration or domain guardrails beyond self-describing page tools. Place it at `skills/<skill-name>/SKILL.md` with YAML frontmatter matching the directory name and declaring its required `@module` toolset(s) under `metadata.toolsets`:

```yaml
---
name: example-workflow
description: What this workflow does and when the agent should trigger it.
metadata:
  toolsets: Example Tools
---
```

Skills are validated in CI and installed separately through the Skills CLI; they do not appear in the Toolset Market.

### Guidelines

Reviews check for these:

- **Write descriptions in English** and state what the tool returns; agents choose tools by their descriptions.
- **Stop before irreversible actions.** A tool may fill in a form or draft, but sending, submitting, purchasing, and deleting are left to the user.
- **Talk only to the site itself.** No requests to third-party servers, no tracking, no obfuscated or minified code.
- **Return compact, structured data** with sensible limits; agents pay for every token.
- **Fail with a clear error** when the page is not in the expected state.

## License

MIT
