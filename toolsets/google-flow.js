/**
 * @module Google Flow Tools
 * @description Inspect project media, configure video/image generation settings, and draft prompts on Google Flow (Veo / Omni / Imagen)
 * @icon 🎬
 * @author Browser for AI Agent
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanText(el) {
  return (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function getAgentSwitch() {
  return document.querySelector('button[aria-label="Flow Agent"]');
}

function isAgentModeOn() {
  const sw = getAgentSwitch();
  return Boolean(sw && (sw.classList.contains('checked') || sw.getAttribute('aria-checked') === 'true'));
}

async function ensureDirectMode() {
  // Close the right-hand agent side panel if it is open so the bottom direct prompt bar is visible.
  const closePanel = document.querySelector('flow-agent-panel button[aria-label="Close"]');
  if (closePanel) {
    closePanel.click();
    await sleep(400);
  }
  const sw = getAgentSwitch();
  if (sw && isAgentModeOn()) {
    sw.click();
    await sleep(450);
  }
}

function collectFlowVideoUrls() {
  const seen = new Set();
  const urls = [];
  const add = (u) => {
    if (!u || seen.has(u)) return;
    seen.add(u);
    urls.push(u);
  };
  for (const v of document.querySelectorAll('video')) {
    const src = v.currentSrc || v.src || v.querySelector('source')?.src || '';
    if (src.startsWith('http')) add(src);
  }
  for (const entry of performance.getEntriesByType('resource')) {
    if (entry.name.includes('flow-content.google/video/')) {
      add(entry.name);
    }
  }
  return urls;
}

/**
 * Inspect the current Google Flow project: title, active mode, generation settings, media count, in-progress jobs, and loaded video URLs.
 * @pattern https://flow.google.com/project/*
 */
export function get_project_state() {
  const heading = document.querySelector('flow-navigation-header [role="heading"]');
  const settingsBtn = document.querySelector('button[aria-label="Settings trigger"]');
  const mediaTiles = [...document.querySelectorAll('img')].filter((im) => im.getBoundingClientRect().width > 160);
  const inProgress = [...document.querySelectorAll('[role=progressbar], [class*=progress], [class*=percent]')]
    .map(cleanText)
    .filter((t) => /\d+%/.test(t));

  return {
    projectTitle: cleanText(heading) || document.title,
    url: location.href,
    agentMode: isAgentModeOn(),
    currentSettings: cleanText(settingsBtn),
    mediaCount: mediaTiles.length,
    inProgress,
    videoUrls: collectFlowVideoUrls(),
  };
}

/**
 * Switch Google Flow to direct generation mode (off Flow Agent) and configure Video/Image mode, model, aspect ratio, output count, and resolution.
 * @pattern https://flow.google.com/project/*
 * @param {{ mode?: string, model?: string, aspectRatio?: string, count?: number, resolution?: string }} options
 * @param {string} [options.mode] - Generation media type ("Video" or "Image")
 * @param {string} [options.model] - Model name substring, e.g. "Veo 3.1 - Fast", "Veo 3.1 - Quality", "Omni 1.2 Flash"
 * @param {string} [options.aspectRatio] - Output aspect ratio ("16:9", "9:16", "4:3", "1:1", or "3:4")
 * @param {number} [options.count] - Number of outputs per run (1, 2, 3, or 4; use 1 to minimize credit usage)
 * @param {string} [options.resolution] - Output resolution when supported by the selected model ("360p" or "720p")
 */
export async function configure_generation({ mode, model, aspectRatio, count, resolution } = {}) {
  await ensureDirectMode();

  const settingsBtn = document.querySelector('button[aria-label="Settings trigger"]');
  if (!settingsBtn) {
    throw new Error('Generation settings button not found. Open a Google Flow project media view first.');
  }

  settingsBtn.click();
  await sleep(400);

  const getOverlay = () => document.querySelector('.cdk-overlay-container');
  const clickOption = async (predicate) => {
    const overlay = getOverlay();
    if (!overlay) return false;
    const el = [...overlay.querySelectorAll('button, [role=tab], [role=radio], [role=menuitem], [role=option]')].find(
      predicate,
    );
    if (!el) return false;
    el.click();
    await sleep(300);
    return true;
  };

  if (mode) {
    await clickOption((el) => cleanText(el).includes(mode));
  }
  if (model) {
    const opened = await clickOption(
      (el) =>
        el.matches('button, [role=combobox]') &&
        /Veo|Omni|Nano|Imagen|arrow_drop_down/i.test(cleanText(el)) &&
        !cleanText(el).includes('16:9'),
    );
    if (opened) {
      const target = model.toLowerCase();
      await clickOption(
        (el) =>
          el.matches('[role=menuitem], [role=option], .mat-mdc-menu-item') &&
          cleanText(el).toLowerCase().includes(target),
      );
    }
  }
  if (aspectRatio) {
    await clickOption((el) => cleanText(el).includes(aspectRatio));
  }
  if (resolution) {
    await clickOption((el) => cleanText(el) === resolution);
  }
  if (count != null) {
    const label = `x${count}`;
    await clickOption((el) => cleanText(el) === label);
  }

  const overlayText = cleanText(getOverlay());
  const creditMatch = overlayText.match(/Generating will use \d+ credits?/i);
  document.querySelector('.cdk-overlay-backdrop')?.click();
  await sleep(250);

  return {
    settingsText: cleanText(document.querySelector('button[aria-label="Settings trigger"]')),
    creditEstimate: creditMatch ? creditMatch[0] : null,
  };
}

/**
 * Fill a prompt into Google Flow's direct generation prompt box without spending credits. The user reviews and clicks Start generation.
 * @pattern https://flow.google.com/project/*
 * @param {{ prompt: string }} options
 * @param {string} options.prompt - Full video or image generation prompt to draft
 */
export async function draft_prompt({ prompt }) {
  if (!prompt || typeof prompt !== 'string') {
    throw new Error('A non-empty prompt string is required.');
  }

  await ensureDirectMode();

  const textbox = document.querySelector('[role=textbox]');
  if (!textbox || textbox.getAttribute('contenteditable') === 'false') {
    throw new Error('Editable prompt box not found. Navigate to the main project media view in Google Flow.');
  }

  textbox.focus();
  document.execCommand('selectAll', false, null);
  document.execCommand('delete', false, null);
  document.execCommand('insertText', false, prompt);
  await sleep(250);

  const submitBtn = document.querySelector('button[aria-label="Start generation"]');
  const disabled = Boolean(!submitBtn || submitBtn.disabled || submitBtn.getAttribute('aria-disabled') === 'true');

  return {
    drafted: true,
    length: prompt.length,
    settingsText: cleanText(document.querySelector('button[aria-label="Settings trigger"]')),
    readyToGenerate: !disabled,
    note: 'Prompt drafted. Review the settings and click Start generation to spend credits.',
  };
}

/**
 * Extract signed direct video CDN URLs from the current Google Flow edit view or browser resource timeline.
 * @pattern https://flow.google.com/project/*
 */
export function get_media_urls() {
  const video = document.querySelector('video');
  return {
    currentVideo: video
      ? {
          src: video.currentSrc || video.src || '',
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          duration: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : null,
        }
      : null,
    videoUrls: collectFlowVideoUrls(),
  };
}
