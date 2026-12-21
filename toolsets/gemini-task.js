/**
 * @module Gemini Task Tools
 * @description Start Gemini Task runs (cloud VM agent with shell, git, native TTS, and image/video generation), upload files, auto-approve confirmations, wait with keepAlive, pull answers/media/artifacts, and send follow-up messages
 * @icon ✨
 * @author Browser for AI Agent
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const cleanText = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

function getConversationId() {
  const match = location.pathname.match(/^\/app\/([^/?#]+)/);
  return match ? match[1] : null;
}

function hasTurnContent(container) {
  if (getUserPrompt(container)) return true;
  const modelResponse = container.querySelector('model-response');
  if (!modelResponse) return false;
  return Boolean(
    cleanText(modelResponse.querySelector('message-content')) ||
      modelResponse.querySelector(
        '.response-footer, spark-thinking-steps, spark-waiting-for-user-banner, generated-file, img[src], video, audio',
      ),
  );
}

function getTurns() {
  // Switching chats/starting a new chat leaves the previous conversation in the DOM with a leave animation,
  // and Gemini Task can also leave empty placeholder `.conversation-container` nodes without query/response content.
  return [...document.querySelectorAll('.conversation-container')].filter(
    (el) => !(typeof el.className === 'string' && el.className.includes('leave-animation')) && hasTurnContent(el),
  );
}

function getUserPrompt(container) {
  const query = container.querySelector('user-query');
  if (!query) return '';
  const text = query.querySelector('.query-text');
  if (!text) return cleanText(query);
  const lines = [...text.querySelectorAll('.query-text-line')];
  if (!lines.length) return (text.textContent || '').replace(/\u00a0/g, ' ').trim();
  return lines
    .map((line) => (line.textContent || '').replace(/\u00a0/g, ' ').trim())
    .join('\n')
    .trim();
}

function getThinking(modelResponse) {
  const stepsRoot = modelResponse.querySelector('spark-thinking-steps');
  if (!stepsRoot) return null;
  const summary = cleanText(stepsRoot.querySelector('.thinking-header')) || cleanText(stepsRoot.querySelector('[role="status"]'));
  const steps = [...stepsRoot.querySelectorAll('.step-row')]
    .filter((row) => !row.querySelector('[fonticonname="check_circle"], [data-mat-icon-name="check_circle"]'))
    .map((row) => cleanText(row.querySelector('.step-text')))
    .filter((step) => step && step.toLowerCase() !== 'complete');
  if (!summary && !steps.length) return null;
  return { summary, steps };
}

function serializeMarkdown(root) {
  if (!root) return '';

  const inlineChildren = (node) => [...node.childNodes].map(inline).join('');

  const inline = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue || '').replace(/\s+/g, ' ');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    if (tag === 'code') return '`' + (node.textContent || '') + '`';
    if (tag === 'strong' || tag === 'b') return `**${inlineChildren(node)}**`;
    if (tag === 'em' || tag === 'i') return `*${inlineChildren(node)}*`;
    if (tag === 'a') {
      const href = node.getAttribute('href');
      const label = inlineChildren(node);
      return href && !/^javascript:/i.test(href) ? `[${label}](${href})` : label;
    }
    if (tag === 'img') return node.getAttribute('alt') || '';
    if (tag === 'sup') return `^${inlineChildren(node)}`;
    if (tag === 'sub') return `_${inlineChildren(node)}`;
    return inlineChildren(node);
  };

  const listItemText = (li) => {
    let head = '';
    const nested = [];
    for (const child of li.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE && ['ul', 'ol'].includes(child.tagName.toLowerCase())) {
        nested.push(block(child));
      } else {
        head += inline(child);
      }
    }
    return head.trim() + (nested.length ? '\n' + nested.join('\n').replace(/\n+$/, '') : '');
  };

  const block = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.nodeValue || '').replace(/\s+/g, ' ');
      return text.trim() ? text : '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'svg' || tag === 'button') return '';

    if (tag === 'code-block') {
      const label = cleanText(node.querySelector('.code-block-decoration'));
      const codeEl = node.querySelector('pre code') || node.querySelector('pre');
      const code = (codeEl?.textContent || '').replace(/\n$/, '');
      return `\n\`\`\`${label.toLowerCase()}\n${code}\n\`\`\`\n`;
    }
    if (tag === 'pre') {
      const code = (node.textContent || '').replace(/\n$/, '');
      return `\n\`\`\`\n${code}\n\`\`\`\n`;
    }
    if (/^h[1-6]$/.test(tag)) {
      return `\n${'#'.repeat(Number(tag[1]))} ${inlineChildren(node).trim()}\n\n`;
    }
    if (tag === 'p') return `${inlineChildren(node).trim()}\n\n`;
    if (tag === 'ul' || tag === 'ol') {
      const items = [...node.children].filter((child) => child.tagName.toLowerCase() === 'li');
      const lines = items.map((li, index) => {
        const body = listItemText(li);
        const [first, ...rest] = body.split('\n');
        const prefix = tag === 'ol' ? `${index + 1}. ` : '- ';
        const continuation = rest.map((line) => `  ${line}`).join('\n');
        return prefix + first + (continuation ? `\n${continuation}` : '');
      });
      return `\n${lines.join('\n')}\n\n`;
    }
    if (tag === 'li') return `${listItemText(node)}\n`;
    if (tag === 'blockquote') {
      const content = serializeMarkdown(node).trim();
      if (!content) return '';
      return '\n' + content.split('\n').map((line) => `> ${line}`).join('\n') + '\n\n';
    }
    if (tag === 'table') {
      const rows = [...node.querySelectorAll('tr')].map((tr) =>
        [...tr.querySelectorAll('th, td')].map((cell) => inlineChildren(cell).replace(/\s+/g, ' ').trim()),
      );
      if (!rows.length) return '';
      const width = Math.max(...rows.map((row) => row.length));
      const normalized = rows.map((row) => [...row, ...Array(width - row.length).fill('')]);
      const header = normalized[0];
      const lines = [
        `| ${header.join(' | ')} |`,
        `| ${header.map(() => '---').join(' | ')} |`,
        ...normalized.slice(1).map((row) => `| ${row.join(' | ')} |`),
      ];
      return `\n${lines.join('\n')}\n\n`;
    }
    if (tag === 'hr') return '\n---\n\n';
    if (tag === 'div' || tag === 'response-element' || tag === 'message-content' || tag === 'section') {
      return [...node.childNodes].map(block).join('');
    }
    return inlineChildren(node);
  };

  return [...root.childNodes]
    .map(block)
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function hasActiveStopButton() {
  return Boolean(document.querySelector('button[aria-label*="Stop"], button[aria-label*="停止"]'));
}

function getWaitingBannerText(container) {
  const banner = container?.querySelector('spark-waiting-for-user-banner') || document.querySelector('spark-waiting-for-user-banner');
  return cleanText(banner);
}

function findConfirmationButton(container, approve = true) {
  const scope = container || document.querySelector('chat-window') || document;
  const pattern = approve ? /^(allow|允许|approve)$/i : /^(don't allow|dont allow|deny|reject|不允许|拒绝)$/i;
  const candidates = [...scope.querySelectorAll('button')].filter(
    (b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true',
  );
  return candidates.find((b) => pattern.test(cleanText(b))) || null;
}

function isResponseComplete(modelResponse, isLast = false) {
  const footer = modelResponse.querySelector('.response-footer');
  if (footer && footer.classList.contains('complete')) return true;
  if (!isLast) return Boolean(footer);
  if (hasActiveStopButton()) return false;
  const pill = cleanText(document.querySelector('remy-plan-pill'));
  const hasContent = Boolean(cleanText(modelResponse.querySelector('message-content')));
  return Boolean(footer && hasContent && /^complete$/i.test(pill));
}

function extractUrlFilename(url) {
  try {
    return new URL(url).searchParams.get('filename') || null;
  } catch {
    return null;
  }
}

function getMedia(modelResponse) {
  if (!modelResponse) return [];
  const seen = new Set();
  const items = [];
  const isUiChrome = (el) => Boolean(el.closest('spark-thinking-steps, .response-footer, button, mat-icon'));

  for (const img of modelResponse.querySelectorAll('img[src]')) {
    if (isUiChrome(img)) continue;
    const url = img.currentSrc || img.getAttribute('src') || '';
    if (!url || !/^(https?:|blob:)/i.test(url) || seen.has(url)) continue;
    if (/gstatic\.com\/_\/boq-gemini-web-uiserver\//i.test(url)) continue;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if ((w && w < 64) || (h && h < 64)) continue;
    seen.add(url);
    const alt = (img.getAttribute('alt') || '').trim();
    const filename = extractUrlFilename(url);
    const item = { type: 'image', url };
    if (alt) item.alt = alt;
    if (filename) item.filename = filename;
    items.push(item);
  }

  for (const video of modelResponse.querySelectorAll('video')) {
    if (isUiChrome(video)) continue;
    const url =
      video.currentSrc || video.getAttribute('src') || video.querySelector('source[src]')?.getAttribute('src') || '';
    if (!url || !/^(https?:|blob:)/i.test(url) || seen.has(url)) continue;
    seen.add(url);
    const filename = extractUrlFilename(url);
    const isAudio =
      Boolean(video.closest('.audio-video-player')) ||
      /\.(wav|mp3|ogg|m4a|flac)$/i.test(filename || '') ||
      /filename=[^&]+\.(wav|mp3|ogg|m4a|flac)\b/i.test(url);
    const item = { type: isAudio ? 'audio' : 'video', url };
    if (filename) item.filename = filename;
    items.push(item);
  }

  for (const audio of modelResponse.querySelectorAll('audio')) {
    if (isUiChrome(audio)) continue;
    const url =
      audio.currentSrc || audio.getAttribute('src') || audio.querySelector('source[src]')?.getAttribute('src') || '';
    if (!url || !/^(https?:|blob:)/i.test(url) || seen.has(url)) continue;
    seen.add(url);
    const filename = extractUrlFilename(url);
    const item = { type: 'audio', url };
    if (filename) item.filename = filename;
    items.push(item);
  }

  return items;
}

function findDownloadControls(modelResponse) {
  if (!modelResponse) return [];
  const seen = new Set();
  const controls = [];
  const add = (el, url, filename) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    const label = el.getAttribute('aria-label') || cleanText(el) || 'Download';
    controls.push({ el, label, filename: filename || extractUrlFilename(url || ''), url: url || null });
  };

  for (const gf of modelResponse.querySelectorAll('generated-file')) {
    const mediaEl = gf.querySelector('video, audio, source[src], a[href]');
    const url = mediaEl?.currentSrc || mediaEl?.getAttribute('src') || mediaEl?.getAttribute('href') || null;
    const btn = gf.querySelector('button[aria-label*="Download"], button[aria-label*="下载"], a[download]');
    if (btn) add(btn, url, null);
  }

  for (const btn of modelResponse.querySelectorAll(
    'button[aria-label*="Download full size"], button[aria-label*="Download"], button[aria-label*="下载"], a[download]',
  )) {
    if (btn.closest('spark-thinking-steps, .response-footer')) continue;
    const href = btn.tagName === 'A' ? btn.getAttribute('href') : null;
    add(btn, href, btn.getAttribute('download') || null);
  }

  return controls;
}

function getArtifacts(modelResponse) {
  return findDownloadControls(modelResponse).map(({ label, filename, url }, index) => {
    const item = { index, label };
    if (filename) item.filename = filename;
    if (url) item.url = url;
    return item;
  });
}

function collectTask({ fromTurn, includeThinking }) {
  const conversationId = getConversationId();
  const url = location.href;
  if (!conversationId) {
    return { conversationId: null, url, status: 'idle', turnCount: 0, turns: [] };
  }

  const containers = getTurns();
  if (!containers.length) {
    return { conversationId, url, status: 'loading', turnCount: 0, turns: [] };
  }

  const turns = containers.map((container, index) => {
    const isLast = index === containers.length - 1;
    const prompt = getUserPrompt(container);
    const modelResponse = container.querySelector('model-response');
    const complete = modelResponse ? isResponseComplete(modelResponse, isLast) : false;
    const response = {
      status: complete ? 'complete' : 'running',
      text: modelResponse ? serializeMarkdown(modelResponse.querySelector('message-content .markdown') || modelResponse.querySelector('message-content')) : '',
    };
    const media = getMedia(modelResponse);
    if (media.length) response.media = media;
    const artifacts = getArtifacts(modelResponse);
    if (artifacts.length) response.artifacts = artifacts;
    if (includeThinking) {
      const thinking = modelResponse ? getThinking(modelResponse) : null;
      if (thinking) response.thinking = thinking;
    }
    return { index, prompt, response };
  });

  const lastContainer = containers[containers.length - 1];
  const lastModelResponse = lastContainer.querySelector('model-response');
  const hasConfirmPair = Boolean(
    findConfirmationButton(lastContainer, true) && findConfirmationButton(lastContainer, false),
  );
  let status = 'running';
  if (getWaitingBannerText(lastContainer) || hasConfirmPair) {
    status = 'waiting';
  } else if (lastModelResponse && isResponseComplete(lastModelResponse, true)) {
    status = 'complete';
  }

  const start = Number.isFinite(fromTurn) ? Math.max(0, Math.floor(fromTurn)) : Math.max(0, turns.length - 1);
  return {
    conversationId,
    url,
    status,
    turnCount: turns.length,
    turns: turns.slice(start),
  };
}

async function waitFor(fn, timeout, message) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = fn();
    if (value) return value;
    await sleep(150);
  }
  throw new Error(message);
}

function setEditorPrompt(editor, prompt) {
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  document.execCommand('insertText', false, prompt);
  return Boolean(cleanText(editor));
}

async function selectModel(model) {
  const wanted = String(model).trim();
  if (!wanted) return;
  const getButton = () => document.querySelector('button[aria-label*="Open mode picker"]');
  const currentModel = () => {
    const label = getButton()?.getAttribute('aria-label') || '';
    const match = label.match(/currently\s+([^,]+)/i);
    return match ? match[1].trim() : '';
  };

  if (currentModel().toLowerCase() === wanted.toLowerCase()) return;

  const button = await waitFor(getButton, 5000, 'Gemini model picker not found. Omit model to keep the current model.');
  button.click();

  let options = [];
  let item = null;
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const items = [...document.querySelectorAll('gem-menu-item[role="menuitemradio"]')];
    if (items.length) {
      const describe = (el) =>
        [...el.querySelectorAll('.label, .sublabel')]
          .map((part) => cleanText(part))
          .filter(Boolean);
      options = items.map((el) => describe(el).join(' / '));
      item =
        items.find((el) => describe(el).some((part) => part.toLowerCase() === wanted.toLowerCase())) ||
        items.find((el) => cleanText(el).toLowerCase().includes(wanted.toLowerCase()));
      if (item) break;
    }
    await sleep(150);
  }

  if (!item) {
    document.body.click();
    throw new Error(`Gemini model "${wanted}" not found in the mode picker${options.length ? ` (available: ${options.join('; ')})` : ''}.`);
  }
  if (item.getAttribute('aria-disabled') === 'true') {
    document.body.click();
    throw new Error(`Gemini model "${wanted}" is not available for this account.`);
  }
  item.click();
  await waitFor(() => currentModel().toLowerCase() === wanted.toLowerCase(), 5000, `Gemini did not switch to model "${wanted}".`);
}

/**
 * Start a new Gemini Task: open a new chat in the open Gemini tab, switch to Task mode (cloud VM agent), optionally select the model, and send the prompt. Returns the new conversation id and URL; pull progress with read_task.
 * @pattern https://gemini.google.com/*
 * @param {{ prompt: string, model?: string }} options
 * @param {string} options.prompt - Task instructions to send to Gemini
 * @param {string} [options.model] - Model name from the mode picker, e.g. "Neon"; omit to keep the current model
 */
export async function start_task({ prompt, model } = {}, { keepAlive } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('prompt is required');
  if (location.hostname !== 'gemini.google.com') throw new Error('Open a Gemini tab (gemini.google.com) first.');

  const newChat = document.querySelector('a[aria-label="New chat"]');
  if (!newChat) throw new Error('Gemini "New chat" button not found; wait for the page to load.');
  newChat.click();
  // Wait for Angular to finish resetting the zero-state Chat/Task segmented toggle after clicking New chat.
  await sleep(450);

  const toggle = await waitFor(
    () => (location.pathname === '/app' ? document.querySelector('chat-spark-toggle') : null),
    10000,
    'Gemini new chat did not open.',
  );
  const findTaskOption = () => [...toggle.querySelectorAll('gem-segmented-button')].find((el) => cleanText(el) === 'Task');
  const taskOption = await waitFor(findTaskOption, 5000, 'Gemini Task mode option not found on the new chat screen.');
  const taskSelected = () =>
    taskOption.classList.contains('gem-segmented-button-selected') ||
    taskOption.querySelector('button')?.getAttribute('aria-pressed') === 'true';
  if (!taskSelected()) {
    (taskOption.querySelector('button') || taskOption).click();
    await waitFor(taskSelected, 5000, 'Gemini did not switch to Task mode.');
  }
  // Double-check after a short settle delay in case Angular reset the toggle asynchronously.
  await sleep(300);
  if (!taskSelected()) {
    (taskOption.querySelector('button') || taskOption).click();
    await waitFor(taskSelected, 5000, 'Gemini did not stay in Task mode.');
  }

  if (model) await selectModel(model);

  const editor = await waitFor(
    () => document.querySelector('rich-textarea .ql-editor'),
    5000,
    'Gemini prompt editor not found.',
  );
  if (!setEditorPrompt(editor, prompt)) throw new Error('Failed to enter the prompt into Gemini.');

  const findSendButton = () =>
    [...document.querySelectorAll('button')].find(
      (el) => el.getAttribute('aria-label') === 'Send message' && !el.disabled,
    );
  const sendButton = await waitFor(findSendButton, 3000, 'Gemini send button did not appear.');
  sendButton.click();

  let retriedSend = false;
  const startedAt = Date.now();
  const conversationId = await waitFor(
    () => {
      keepAlive?.();
      const id = getConversationId();
      if (id && getTurns().some((container) => getUserPrompt(container))) return id;
      if (!retriedSend && Date.now() - startedAt > 2000 && !id && !hasActiveStopButton()) {
        retriedSend = true;
        editor.focus();
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        findSendButton()?.click();
      }
      return null;
    },
    25000,
    'Gemini did not start the task conversation.',
  );
  return { conversationId, url: location.href };
}

/**
 * Approve or deny a pending Gemini Task confirmation prompt (Allow / 允许 or Don't allow / 不允许) when status is "waiting".
 * @pattern https://gemini.google.com/*
 * @param {{ approve?: boolean }} options
 * @param {boolean} [options.approve=true] - Pass true to click Allow/允许, or false to click Don't allow/不允许
 */
export async function approve_waiting({ approve = true } = {}) {
  const containers = getTurns();
  const lastContainer = containers.length ? containers[containers.length - 1] : null;
  const bannerText = getWaitingBannerText(lastContainer);
  const btn = findConfirmationButton(lastContainer, approve) || findConfirmationButton(document, approve);
  if (!btn) {
    return { acted: false, decision: approve ? 'allow' : 'deny', bannerText, reason: 'No matching Allow/Deny confirmation button found.' };
  }
  const buttonText = cleanText(btn);
  btn.click();
  await sleep(400);
  return { acted: true, decision: approve ? 'allow' : 'deny', buttonText, bannerText };
}

/**
 * Pull the current Gemini Task conversation: status, each turn's prompt, answer markdown, generated media URLs, and optional thinking summary/steps. By default returns only the latest turn; pass fromTurn=0 for the full transcript.
 * @pattern https://gemini.google.com/*
 * @param {{ fromTurn?: number, includeThinking?: boolean, waitMs?: number, autoApprove?: boolean }} options
 * @param {number} [options.fromTurn] - First 0-based turn to include (defaults to the latest turn)
 * @param {boolean} [options.includeThinking=false] - Include Gemini's thinking summary and step list
 * @param {number} [options.waitMs=0] - Wait up to this many milliseconds (max 900000 / 15 min) while the latest turn is still running or loading; renews idle timeout via keepAlive()
 * @param {boolean} [options.autoApprove=false] - Automatically click Allow/允许 on pending VM command confirmation prompts while waiting
 */
export async function read_task({ fromTurn, includeThinking = false, waitMs = 0, autoApprove = false } = {}, { keepAlive } = {}) {
  const limit = Math.max(0, Math.min(Number(waitMs) || 0, 900000));
  const deadline = Date.now() + limit;
  let snapshot = collectTask({ fromTurn, includeThinking });
  while (Date.now() < deadline && (snapshot.status === 'running' || snapshot.status === 'loading' || (autoApprove && snapshot.status === 'waiting'))) {
    keepAlive?.();
    if (autoApprove && snapshot.status === 'waiting') {
      await approve_waiting({ approve: true });
    }
    await sleep(Math.min(500, Math.max(0, deadline - Date.now())));
    snapshot = collectTask({ fromTurn, includeThinking });
  }
  return snapshot;
}

/**
 * Send a follow-up message in the current Gemini Task conversation after the previous turn has finished.
 * @pattern https://gemini.google.com/*
 * @param {{ prompt: string }} options
 * @param {string} options.prompt - Follow-up instructions to send to Gemini
 */
export async function send_message({ prompt } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('prompt is required');
  const conversationId = getConversationId();
  if (!conversationId) throw new Error('Open an existing Gemini Task conversation first (start_task creates one).');

  const containers = getTurns();
  const lastModelResponse = containers.length ? containers[containers.length - 1].querySelector('model-response') : null;
  if (containers.length && (!lastModelResponse || !isResponseComplete(lastModelResponse, true))) {
    throw new Error('Gemini is still responding. Wait for the current turn to finish before sending another message.');
  }

  const editor = await waitFor(
    () => document.querySelector('rich-textarea .ql-editor'),
    5000,
    'Gemini message editor not found; wait for the conversation to finish loading.',
  );
  if (!setEditorPrompt(editor, prompt)) throw new Error('Failed to enter the message into Gemini.');

  const sendButton = await waitFor(
    () => [...document.querySelectorAll('button')].find((el) => el.getAttribute('aria-label') === 'Send message' && !el.disabled),
    3000,
    'Gemini send button did not appear.',
  );
  sendButton.click();

  const before = containers.length;
  const turnCount = await waitFor(
    () => {
      const count = getTurns().length;
      return count > before ? count : null;
    },
    10000,
    'Gemini did not add the new message to the conversation.',
  );
  return { conversationId, url: location.href, turnCount };
}

/**
 * Upload a local file (Base64) into Gemini's prompt composer so it is attached to the next prompt or follow-up message.
 * @pattern https://gemini.google.com/*
 * @param {{ base64: string, filename: string, mimeType?: string }} options
 * @param {string} options.base64 - Base64-encoded file bytes (without data URL prefix)
 * @param {string} options.filename - Filename including extension (e.g. "spec.md" or "frame.png")
 * @param {string} [options.mimeType="application/octet-stream"] - MIME type of the file
 */
export async function upload_file({ base64, filename, mimeType = 'application/octet-stream' } = {}) {
  if (!base64 || !filename) throw new Error('Both base64 and filename are required.');

  const isMedia = /^(image|video)\//i.test(mimeType) || /\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i.test(filename);
  const inputs = [...document.querySelectorAll('input[type="file"].hidden-file-input')];
  const inArea = inputs.filter((i) => i.closest('input-area-v2'));
  const pool = inArea.length ? inArea : inputs;
  const target =
    (isMedia
      ? pool.find((i) => (i.accept || '').includes('image/'))
      : pool.find((i) => (i.accept || '').includes('.txt'))) || pool[pool.length - 1];
  if (!target) {
    throw new Error('Gemini file upload input not found. Open a Gemini chat or new chat page first.');
  }

  const countUploads = () =>
    performance.getEntriesByType('resource').filter((e) => e.name.includes('push.clients6.google.com/upload')).length;
  const beforeUploads = countUploads();

  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const file = new File([bytes], filename, { type: mimeType });
  const dt = new DataTransfer();
  dt.items.add(file);
  target.files = dt.files;
  target.dispatchEvent(new Event('change', { bubbles: true }));

  const uploaded = await waitFor(
    () => (countUploads() > beforeUploads ? true : null),
    10000,
    'Timed out waiting for Gemini to upload the file.',
  );
  await sleep(400);
  return { uploaded, filename, bytes: bytes.length, mimeType };
}

/**
 * Trigger a browser download for a generated artifact chip (e.g. WAV audio, zip, code bundle, or full-resolution image) in a Gemini Task turn.
 * @pattern https://gemini.google.com/*
 * @param {{ turnIndex?: number, index?: number, filename?: string }} options
 * @param {number} [options.turnIndex] - 0-based turn index (defaults to the latest turn)
 * @param {number} [options.index=0] - 0-based artifact index from response.artifacts
 * @param {string} [options.filename] - Optional filename substring to match instead of index
 */
export async function download_artifact({ turnIndex, index = 0, filename } = {}) {
  const containers = getTurns();
  if (!containers.length) throw new Error('No Gemini conversation turns found on the current page.');
  const targetIdx = Number.isFinite(turnIndex)
    ? Math.max(0, Math.min(Math.floor(turnIndex), containers.length - 1))
    : containers.length - 1;
  const controls = findDownloadControls(containers[targetIdx].querySelector('model-response'));
  if (!controls.length) {
    throw new Error(`No downloadable artifacts found in turn ${targetIdx}.`);
  }

  let match = null;
  if (filename) {
    const needle = String(filename).toLowerCase();
    match = controls.find(
      (c) => (c.filename || '').toLowerCase().includes(needle) || c.label.toLowerCase().includes(needle),
    );
  }
  if (!match) match = controls[Math.max(0, Math.min(Number(index) || 0, controls.length - 1))];

  match.el.click();
  await sleep(400);
  return {
    triggered: true,
    turnIndex: targetIdx,
    label: match.label,
    filename: match.filename || null,
    url: match.url || null,
  };
}
