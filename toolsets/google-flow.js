/**
 * @module Google Flow Tools
 * @description Inspect project media, configure video/image generation settings, attach Start/End frames or Ingredients, draft/trigger generation with keepAlive waiting, and extract video URLs on Google Flow (Veo / Omni / Imagen)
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
  // Unstick background-tab loading overlay if its CSS fade-out animation paused while tab was inactive.
  const loadingPage = document.querySelector('flow-loading-page');
  if (loadingPage) {
    loadingPage.dispatchEvent(new AnimationEvent('animationend', { bubbles: true }));
    loadingPage.dispatchEvent(new TransitionEvent('transitionend', { bubbles: true }));
    await sleep(150);
  }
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
    if (
      entry.name.includes('flow-content.google/video/') ||
      (entry.initiatorType === 'video' && entry.name.startsWith('http'))
    ) {
      add(entry.name);
    }
  }
  return urls;
}

function getMainSettingsButton() {
  const btns = [...document.querySelectorAll('button[aria-label="Settings trigger"]')];
  return btns.find((b) => b.getBoundingClientRect().width > 0 && cleanText(b).length > 0) || btns[0] || null;
}

function collectFlowImageUrls() {
  const seen = new Set();
  const urls = [];
  for (const img of document.querySelectorAll('img')) {
    const rect = img.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 80) continue;
    const src = img.currentSrc || img.src || '';
    if (!src.startsWith('http') || seen.has(src)) continue;
    if (/googleusercontent\.com\/a\/|gstatic\.com\/|avatar/i.test(src)) continue;
    seen.add(src);
    urls.push(src);
  }
  return urls;
}

/**
 * List existing projects on the Google Flow homepage (dismisses walkthrough if open and switches to the Projects tab).
 * @pattern https://flow.google.com/*
 */
export async function list_projects() {
  const skip = [...document.querySelectorAll('flow-home-walkthrough-card button')].find(
    (b) => cleanText(b) === 'Skip',
  );
  if (skip) {
    skip.click();
    await sleep(300);
  }
  const projTab = document.querySelector('#flow-home-page-0-tab-projects');
  if (projTab) {
    projTab.click();
    await sleep(1000);
  }
  const projects = [...document.querySelectorAll('a[href^="/project/"]')].map((a) => ({
    title: (a.getAttribute('aria-label') || cleanText(a)).replace(/^Open project:\s*/i, '').trim(),
    href: a.getAttribute('href'),
    url: new URL(a.getAttribute('href'), location.origin).href,
  }));
  return { url: location.href, count: projects.length, projects };
}

/**
 * Create a new project from the Google Flow homepage and wait for the project workspace to load.
 * @pattern https://flow.google.com/*
 */
export async function create_project() {
  const skip = [...document.querySelectorAll('flow-home-walkthrough-card button')].find(
    (b) => cleanText(b) === 'Skip',
  );
  if (skip) {
    skip.click();
    await sleep(300);
  }
  const projTab = document.querySelector('#flow-home-page-0-tab-projects');
  if (projTab) {
    projTab.click();
    await sleep(800);
  }
  const newBtn = [...document.querySelectorAll('button')].find((b) => cleanText(b).includes('New project'));
  if (!newBtn) {
    throw new Error('New project button not found. Navigate to https://flow.google.com/ first.');
  }
  newBtn.click();
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && !location.pathname.startsWith('/project/')) {
    await sleep(250);
  }
  if (!location.pathname.startsWith('/project/')) {
    throw new Error('Timed out waiting for the new Google Flow project to open.');
  }
  await sleep(1000);
  return { url: location.href, title: document.title };
}

/**
 * Inspect the current Google Flow project: title, active mode, generation settings, media count, in-progress jobs, credit warnings, and loaded video/image URLs.
 * @pattern https://flow.google.com/project/*
 */
export function get_project_state() {
  const heading = document.querySelector('flow-navigation-header [role="heading"]');
  const settingsBtn = getMainSettingsButton();
  const mediaTiles = [...document.querySelectorAll('img')].filter((im) => im.getBoundingClientRect().width > 160);
  const inProgress = [...document.querySelectorAll('[role=progressbar], [class*=progress], [class*=percent]')]
    .map(cleanText)
    .filter((t) => /\d+%/.test(t));
  const closeBannerBtn = document.querySelector('button[aria-label="Dismiss credit banner"]');
  const creditBanner = closeBannerBtn
    ? cleanText(closeBannerBtn.parentElement?.parentElement || closeBannerBtn.parentElement)
    : null;

  return {
    projectTitle: cleanText(heading) || document.title,
    url: location.href,
    agentMode: isAgentModeOn(),
    currentSettings: cleanText(settingsBtn),
    creditBanner,
    mediaCount: mediaTiles.length,
    inProgress,
    videoUrls: collectFlowVideoUrls(),
    imageUrls: collectFlowImageUrls(),
  };
}

/**
 * Switch Google Flow to direct generation mode (off Flow Agent) and configure Video/Image mode, Frames/Ingredients sub-mode, model, aspect ratio, output count, resolution, and thinking level.
 * @pattern https://flow.google.com/project/*
 * @param {{ mode?: string, subMode?: string, model?: string, aspectRatio?: string, count?: number, resolution?: string, thinkingLevel?: string }} options
 * @param {string} [options.mode] - Generation media type ("Video" or "Image")
 * @param {string} [options.subMode] - Video sub-mode ("Frames" for Start/End frame chaining or "Ingredients" for character/object reference locking)
 * @param {string} [options.model] - Model name substring, e.g. "Veo 3.1 - Lite", "Omni 1.2 Flash", "Nano Banana 3", "Nano Banana 2.1"
 * @param {string} [options.aspectRatio] - Output aspect ratio ("16:9", "9:16", "4:3", "1:1", or "3:4")
 * @param {number} [options.count] - Number of outputs per run (1, 2, 3, or 4; use 1 to minimize credit usage)
 * @param {string} [options.resolution] - Output resolution when supported by the selected model ("360p" or "720p")
 * @param {string} [options.thinkingLevel] - Image model thinking level ("Low", "Medium", "High", or "Extra thorough")
 */
export async function configure_generation({ mode, subMode, model, aspectRatio, count, resolution, thinkingLevel } = {}) {
  await ensureDirectMode();

  const settingsBtn = getMainSettingsButton();
  if (!settingsBtn) {
    throw new Error('Generation settings button not found. Open a Google Flow project media view first.');
  }

  settingsBtn.click();
  await sleep(500);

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
  if (subMode) {
    await clickOption((el) => cleanText(el).includes(subMode));
  }
  if (model) {
    const opened = await clickOption(
      (el) =>
        el.matches('button, [role=combobox]') &&
        /Veo|Omni|Nano|Banana|Imagen|arrow_drop_down/i.test(cleanText(el)) &&
        !/\b(16:9|9:16|4:3|3:4|1:1)\b/.test(cleanText(el)),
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
    const directClicked = await clickOption(
      (el) =>
        !cleanText(el).includes('arrow_drop_down') &&
        cleanText(el).includes(aspectRatio),
    );
    if (!directClicked) {
      const ratioDrop = await clickOption(
        (el) =>
          el.matches('button, [role=combobox]') &&
          /\b(16:9|9:16|4:3|3:4|1:1)\b/.test(cleanText(el)),
      );
      if (ratioDrop) {
        await clickOption(
          (el) =>
            el.matches('[role=menuitem], [role=option], .mat-mdc-menu-item') &&
            cleanText(el).includes(aspectRatio),
        );
      }
    }
  }
  if (resolution) {
    await clickOption((el) => cleanText(el).startsWith(resolution));
  }
  if (thinkingLevel) {
    const target = thinkingLevel.toLowerCase();
    await clickOption((el) => cleanText(el).toLowerCase() === target);
  }
  if (count != null) {
    const label = `x${count}`;
    await clickOption((el) => cleanText(el) === label);
  }

  const overlayText = cleanText(getOverlay());
  const creditMatch = overlayText.match(/Generating will use \d+ credits?/i);
  const backdrops = document.querySelectorAll('.cdk-overlay-backdrop');
  for (let i = backdrops.length - 1; i >= 0; i--) {
    backdrops[i].click();
    await sleep(150);
  }

  return {
    settingsText: cleanText(getMainSettingsButton()),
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
    settingsText: cleanText(getMainSettingsButton()),
    readyToGenerate: !disabled,
    note: 'Prompt drafted. Review the settings and click Start generation to spend credits.',
  };
}

/**
 * Upload a reference image (Base64) into the current Google Flow project via drag-and-drop so it can be attached to Start/End Frames or Ingredients.
 * @pattern https://flow.google.com/project/*
 * @param {{ base64: string, filename: string, mimeType?: string }} options
 * @param {string} options.base64 - Base64-encoded image bytes (without data URL prefix)
 * @param {string} options.filename - Filename including extension (e.g. "start_frame.jpg")
 * @param {string} [options.mimeType="image/jpeg"] - MIME type of the image
 */
export async function upload_reference_image({ base64, filename, mimeType = 'image/jpeg' }) {
  if (!base64 || !filename) {
    throw new Error('Both base64 and filename are required.');
  }
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const file = new File([bytes], filename, { type: mimeType });
  const dt = new DataTransfer();
  dt.items.add(file);
  const target = document.querySelector('mat-sidenav-content') || document.body;
  target.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
  target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  await sleep(2200);
  return { uploaded: true, filename, bytes: bytes.length };
}

/**
 * Attach an uploaded image in Google Flow to the Start Frame, End Frame, or Ingredients slot and verify the thumbnail appears in the prompt box.
 * @pattern https://flow.google.com/project/*
 * @param {{ filename: string, slot?: string, clearExisting?: boolean }} options
 * @param {string} options.filename - Exact filename already uploaded to the project (e.g. "start_frame.jpg")
 * @param {string} [options.slot="Start"] - Target slot: "Start", "End", or "Ingredient"
 * @param {boolean} [options.clearExisting=false] - Remove existing attached thumbnails before attaching
 */
export async function attach_reference({ filename, slot = 'Start', clearExisting = false } = {}, { keepAlive } = {}) {
  if (!filename) throw new Error('filename is required.');
  await ensureDirectMode();

  const box = document.querySelector('flow-base-prompt-box, [class*=prompt-box]');
  if (!box) throw new Error('Prompt box not found. Open a Google Flow project media view first.');

  if (clearExisting) {
    for (let k = 0; k < 4; k++) {
      const cancelBtn = [...box.querySelectorAll('button')].find((b) => cleanText(b) === 'cancel');
      if (!cancelBtn) break;
      cancelBtn.click();
      await sleep(250);
    }
  }

  const beforeThumbs = box.querySelectorAll('img').length;
  const triggerBtn =
    slot === 'Ingredient'
      ? box.querySelector('button[aria-label="Add ingredients to the prompt box"]')
      : [...box.querySelectorAll('button')].find((b) => cleanText(b) === slot);
  if (!triggerBtn) {
    throw new Error(`Slot button "${slot}" not found. Switch Video subMode to Frames or Ingredients first.`);
  }

  triggerBtn.click();
  await sleep(700);

  let sp = null;
  for (let attempt = 0; attempt < 15; attempt++) {
    keepAlive?.();
    const ov = document.querySelector('.cdk-overlay-container');
    const txt = cleanText(ov);
    sp = [...(ov?.querySelectorAll('span') || [])].find((e) => e.textContent.trim() === filename);
    if (sp && !txt.includes('Uploading')) break;
    await sleep(1000);
  }
  if (!sp) {
    document.querySelector('.cdk-overlay-backdrop')?.click();
    throw new Error(`Image "${filename}" not found in Flow picker.`);
  }

  const row =
    sp.closest('button, [role=option], [role=listitem], .asset-row, .mat-mdc-list-item') ||
    sp.parentElement?.parentElement;
  row?.click();
  await sleep(400);

  const addBtn = [...(document.querySelector('.cdk-overlay-container')?.querySelectorAll('button') || [])].find((b) =>
    cleanText(b).includes('Add to prompt'),
  );
  if (addBtn && !addBtn.disabled) addBtn.click();

  for (let k = 0; k < 16; k++) {
    if (box.querySelectorAll('img').length > beforeThumbs) break;
    await sleep(250);
  }

  const thumbnails = box.querySelectorAll('img').length;
  if (thumbnails <= beforeThumbs) {
    throw new Error(`Attached "${filename}" but thumbnail count stayed at ${thumbnails}.`);
  }
  return { attached: true, filename, slot, thumbnails };
}

/**
 * Extract signed direct video and image CDN URLs from the current Google Flow project view or browser resource timeline. Hover-probes recent media tiles when no <video> elements are mounted yet.
 * @pattern https://flow.google.com/project/*
 */
export async function get_media_urls() {
  let videoUrls = collectFlowVideoUrls();
  if (!videoUrls.length) {
    const tiles = [...document.querySelectorAll('.tiles-container [role=listitem], .tiles-container img')];
    for (const el of tiles.slice(0, 6)) {
      el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    }
    if (tiles.length) {
      await sleep(800);
      videoUrls = collectFlowVideoUrls();
    }
  }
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
    videoUrls,
    imageUrls: collectFlowImageUrls(),
  };
}
/**
 * Wait for in-progress Google Flow generation jobs to finish (up to 15 min) while renewing idle timeout via keepAlive(). Returns updated media counts and any newly detected video/image URLs.
 * @pattern https://flow.google.com/project/*
 * @param {{ waitMs?: number, prevMediaCount?: number, prevVideoUrls?: string[], prevImageUrls?: string[] }} options
 * @param {number} [options.waitMs=300000] - Maximum wait time in milliseconds (max 900000 / 15 min)
 * @param {number} [options.prevMediaCount] - Baseline mediaCount captured before starting generation
 * @param {string[]} [options.prevVideoUrls] - Baseline videoUrls captured before starting generation
 * @param {string[]} [options.prevImageUrls] - Baseline imageUrls captured before starting generation
 */
export async function wait_for_generation({ waitMs = 300000, prevMediaCount, prevVideoUrls, prevImageUrls } = {}, { keepAlive } = {}) {
  const limit = Math.max(0, Math.min(Number(waitMs) || 0, 900000));
  const initial = get_project_state();
  const baseMedia = Number.isFinite(prevMediaCount) ? prevMediaCount : initial.mediaCount;
  const baseVideos = new Set(Array.isArray(prevVideoUrls) ? prevVideoUrls : initial.videoUrls);
  const baseImages = new Set(Array.isArray(prevImageUrls) ? prevImageUrls : initial.imageUrls);
  let sawInProgress = initial.inProgress.length > 0;
  let state = initial;
  const deadline = Date.now() + limit;

  while (Date.now() < deadline) {
    keepAlive?.();
    await sleep(Math.min(1000, Math.max(0, deadline - Date.now())));
    state = get_project_state();
    if (state.inProgress.length > 0) {
      sawInProgress = true;
      continue;
    }
    const newVideoUrls = state.videoUrls.filter((u) => !baseVideos.has(u));
    const newImageUrls = state.imageUrls.filter((u) => !baseImages.has(u));
    if (sawInProgress || state.mediaCount > baseMedia || newVideoUrls.length > 0 || newImageUrls.length > 0) {
      return {
        completed: true,
        mediaCount: state.mediaCount,
        inProgress: state.inProgress,
        videoUrls: state.videoUrls,
        newVideoUrls,
        imageUrls: state.imageUrls,
        newImageUrls,
      };
    }
  }

  return {
    completed: false,
    mediaCount: state.mediaCount,
    inProgress: state.inProgress,
    videoUrls: state.videoUrls,
    newVideoUrls: state.videoUrls.filter((u) => !baseVideos.has(u)),
    imageUrls: state.imageUrls,
    newImageUrls: state.imageUrls.filter((u) => !baseImages.has(u)),
  };
}

/**
 * Click Start generation in Google Flow (spends credits — only call when explicitly approved by the user) and optionally wait for completion via keepAlive().
 * @pattern https://flow.google.com/project/*
 * @param {{ waitMs?: number }} options
 * @param {number} [options.waitMs=0] - Optional wait time in milliseconds after triggering (max 900000 / 15 min); pass e.g. 300000 to wait in the same call
 */
export async function start_generation({ waitMs = 0 } = {}, { keepAlive } = {}) {
  await ensureDirectMode();
  const submitBtn = document.querySelector('button[aria-label="Start generation"]');
  const disabled = Boolean(!submitBtn || submitBtn.disabled || submitBtn.getAttribute('aria-disabled') === 'true');
  if (disabled) {
    throw new Error('Start generation button is missing or disabled. Draft a prompt and check settings first.');
  }
  const before = get_project_state();
  submitBtn.click();
  await sleep(800);
  if (Number(waitMs) > 0) {
    const result = await wait_for_generation(
      { waitMs, prevMediaCount: before.mediaCount, prevVideoUrls: before.videoUrls, prevImageUrls: before.imageUrls },
      { keepAlive },
    );
    return { started: true, ...result };
  }
  return {
    started: true,
    prevMediaCount: before.mediaCount,
    prevVideoUrls: before.videoUrls,
    prevImageUrls: before.imageUrls,
  };
}
