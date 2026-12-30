/**
 * @module Discord Web Tools
 * @description Find rendered Discord conversations, read or wait for messages and prepare or explicitly send plain text in the selected channel
 * @icon 🎮
 * @author Browser for AI Agent
 */

function accountId() {
  const avatar = document.querySelector('[class*="panels_"] [class*="accountPopoutButtonWrapper_"] img[class*="avatar_"]');
  const id = avatar?.src.match(/\/avatars\/(\d+)\//)?.[1];
  if (!id) throw new Error('Sign in to Discord. A visible account avatar with a user ID is required.');
  return id;
}

function checkLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Use an integer limit from 1 to 50.');
  return limit;
}

function chatLinks() {
  return [...document.querySelectorAll('a[data-list-item-id][href^="/channels/"], #channels a[href^="/channels/"]')]
    .filter(a => /^\/channels\/(?:@me|\d+)\/\d+$/.test(a.pathname));
}

function targetFor(chatId) {
  const match = /^discord:(\d+):(@me|\d+):(\d+)$/.exec(chatId);
  if (!match || match[1] !== accountId()) throw new Error('Invalid chat or account changed. Run list_chats again.');
  return { account: match[1], channel: match[3], path: '/channels/' + match[2] + '/' + match[3] };
}

function messageList(target) {
  if (location.pathname !== target.path || accountId() !== target.account) return null;
  const list = document.querySelector(':is(main, [role="main"]) [data-list-id="chat-messages"]');
  if (!list || list.querySelector('li[id^="chat-messages-"]:not([id^="chat-messages-' + target.channel + '-"])')) return null;
  return list;
}

/**
 * List currently rendered DMs or server channels. Switch to Direct Messages or the desired server and scroll its sidebar to load more.
 * @pattern https://discord.com/channels/*
 * @param {{ query?: string, limit?: number }} options
 * @param {string} [options.query] - Filter by conversation name
 * @param {number} [options.limit=10] - Maximum results (1–50)
 */
export function list_chats({ query = '', limit = 10 } = {}) {
  const account = accountId();
  const chats = new Map();
  for (const link of chatLinks()) {
    const [, , guild, channel] = link.pathname.split('/');
    const name = (link.querySelector('[class*="name_"], [class*="channelName_"]')?.textContent || link.getAttribute('aria-label'))?.trim();
    if (!name || !name.toLowerCase().includes(query.trim().toLowerCase())) continue;
    const id = ['discord', account, guild, channel].join(':');
    chats.set(id, { id, name, kind: guild === '@me' ? 'dm' : 'channel', active: location.pathname === link.pathname });
  }
  return [...chats.values()].slice(0, checkLimit(limit));
}

/**
 * Open a sidebar conversation by exact ID. May mark it read. Returns the verified ID.
 * @pattern https://discord.com/channels/*
 * @param {{ chat_id: string }} options
 * @param {string} options.chat_id - Account-scoped ID from list_chats
 */
export async function open_chat({ chat_id } = {}) {
  const target = targetFor(chat_id);
  if (location.pathname !== target.path) {
    const link = chatLinks().find(a => a.pathname === target.path);
    if (!link) throw new Error('Conversation is not in the rendered sidebar. Run list_chats again.');
    link.click();
  }
  for (let i = 0; i < 40; i++) {
    if (messageList(target)) return { chat_id };
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error('Discord did not open a supported text conversation. Check the active channel.');
}

function atBottom(list) {
  const scroller = list.parentElement?.closest('[class*="scroller_"]');
  return !!scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 8 &&
    !list.closest('main, [role="main"]').querySelector('[class*="jumpToPresentBar_"]');
}

function pendingMessage(row) {
  const selector = '[class*="sending_"],[class*="failed_"],[class*="isSending_"],[class*="isFailed_"]';
  return row.matches(selector) || !!row.querySelector(selector);
}

function snapshot(list, target, since, limit) {
  const rows = list.querySelectorAll('li[id^="chat-messages-' + target.channel + '-"]');
  let author, userId;
  const messages = [];
  for (const row of rows) {
    const id = row.id.split('-').at(-1);
    if (!/^\d+$/.test(id)) continue;
    const header = row.querySelector('[id="message-username-' + id + '"]');
    if (!header && row.querySelector('h3, [class*="groupStart_"]')) {
      author = userId = undefined;
    }
    if (header) {
      author = header.querySelector('[class*="username_"]')?.textContent.trim() || header.textContent.trim();
      const avatar = row.querySelector('img[class*="avatar_"]');
      userId = header.dataset.userId || header.querySelector('[data-user-id]')?.dataset.userId || avatar?.src.match(/\/(?:avatars|users)\/(\d+)\//)?.[1];
    }
    if (pendingMessage(row)) continue;
    const content = row.querySelector('[id="message-content-' + id + '"]');
    if (!content && !row.querySelector('[id="message-accessories-' + id + '"]')) continue;
    const copy = content?.cloneNode(true);
    copy?.querySelectorAll('img[alt]').forEach(img => img.replaceWith(img.alt));
    copy?.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    copy?.querySelectorAll('[class*="edited_"]').forEach(el => el.remove());
    const t = copy?.textContent || '';
    messages.push({ id, me: userId ? userId === target.account : null, author, t, ...(!t && { media: true }) });
  }
  const index = since == null ? -1 : messages.findIndex(m => m.id === since);
  const gap = since != null && (index < 0 || messages.length - index - 1 > limit);
  return { messages: messages.slice(Math.max(index + 1, messages.length - limit)), latestId: messages.at(-1)?.id ?? null, gap };
}

/**
 * Read the active channel's rendered messages oldest first. Scroll to the bottom before listening. me=null means identity unknown. gap signals a missing cursor or truncated batch.
 * @pattern https://discord.com/channels/*
 * @param {{ chat_id: string, since_id?: string, limit?: number, wait_seconds?: number, listener_id?: string }} options
 * @param {string} options.chat_id - Exact ID from list_chats
 * @param {string} [options.since_id] - Last processed message ID, exclusive
 * @param {number} [options.limit=10] - Recent window size (1–50)
 * @param {number} [options.wait_seconds=0] - Wait up to 900 seconds for a new message
 * @param {string} [options.listener_id] - Unique key shared with sends in this tab to suppress only confirmed local echoes
 */
export async function get_messages({ chat_id, since_id, limit = 10, wait_seconds = 0, listener_id } = {}, { keepAlive } = {}) {
  const target = targetFor(chat_id);
  checkLimit(limit);
  if (!Number.isInteger(wait_seconds) || wait_seconds < 0 || wait_seconds > 900) throw new Error('Use 0–900 whole seconds.');
  const list = messageList(target);
  if (!list) throw new Error('Open the exact Discord chat before reading.');
  if (wait_seconds && !atBottom(list)) throw new Error('Scroll to the latest message before listening.');
  const end = Date.now() + wait_seconds * 1000;
  let wake, pending = false;
  const receipts = new Set();
  const onSend = ({ detail }) => {
    if (!listener_id || detail?.listener_id !== listener_id || detail.chat_id !== chat_id) return;
    pending = detail.pending;
    if (detail.id) receipts.add(detail.id);
    wake?.();
  };
  const changes = new MutationObserver(() => wake?.());
  if (wait_seconds) {
    changes.observe(list, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'id'] });
    window.addEventListener('b4a-discord-send', onSend);
  }
  try {
    while (true) {
      if (!list.isConnected || messageList(target) !== list || (wait_seconds && !atBottom(list))) return { stopped: true, messages: [] };
      const result = snapshot(list, target, since_id, limit);
      if (!result.gap && receipts.size) {
        result.messages = result.messages.filter(m => !m.me || !receipts.delete(m.id));
        if (!result.messages.length) since_id = result.latestId;
      }
      const remaining = end - Date.now();
      if (remaining <= 0 || (!pending && (result.gap || result.messages.length))) return result;
      keepAlive?.();
      await new Promise(resolve => {
        const timer = setTimeout(resolve, Math.min(remaining, 2000));
        wake = () => { clearTimeout(timer); resolve(); };
      });
    }
  } finally {
    changes.disconnect();
    window.removeEventListener('b4a-discord-send', onSend);
  }
}

function editorFor(target) {
  const list = messageList(target);
  const main = list?.closest('main, [role="main"]');
  const editors = main?.querySelectorAll('form [data-slate-editor="true"][contenteditable="true"]');
  if (editors?.length !== 1 || document.querySelector('[role="dialog"]')) throw new Error('Verify the active Discord composer.');
  const editor = editors[0];
  const form = editor.closest('form');
  if (form.querySelector('[class*="replyBar_"],[class*="upload_"],[class*="channelAttachmentArea_"] li,[class*="autocomplete_"]')) {
    throw new Error('Clear any reply, attachment or autocomplete selection first.');
  }
  return editor;
}

function draftText(editor) {
  return Array.from(editor.querySelectorAll('[data-slate-node="element"]'))
    .filter(el => !el.parentElement.closest('[data-slate-node="element"]'))
    .map(el => el.textContent.replace(/\uFEFF/g, '')).join('\n');
}

async function fillDraft(target, text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new Error('Provide 1–2000 characters of plain text.');
  const editor = editorFor(target);
  editor.focus();
  if (editorFor(target) !== editor || editor.textContent.replace(/\uFEFF/g, '') || editor.querySelector('img,[data-slate-void]')) {
    throw new Error('Composer busy or existing draft present.');
  }
  const data = new DataTransfer();
  data.setData('text/plain', text);
  editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  await new Promise(resolve => setTimeout(resolve, 150));
  if (editorFor(target) !== editor || draftText(editor) !== text) {
    throw new Error('Draft could not be verified. Review Discord before retrying.');
  }
  return editor;
}

/**
 * Paste text into an empty active Discord composer without sending. Returns draft status.
 * @pattern https://discord.com/channels/*
 * @param {{ chat_id: string, text: string }} options
 * @param {string} options.chat_id - Exact active ID from list_chats
 * @param {string} options.text - Plain text to draft
 */
export async function draft_message({ chat_id, text } = {}) {
  await fillDraft(targetFor(chat_id), text);
  return { chat_id, drafted: true, sent: false };
}

/**
 * Send one user-directed plain-text message in the active channel and verify its rendered receipt. Never retry an uncertain send automatically.
 * @pattern https://discord.com/channels/*
 * @param {{ chat_id: string, text: string, expected_last_id: string, confirm: boolean, listener_id?: string }} options
 * @param {string} options.chat_id - Active ID from list_chats
 * @param {string} options.text - Exact outgoing text
 * @param {string} options.expected_last_id - Latest reviewed message ID or "empty"
 * @param {boolean} options.confirm - Must be true to send the supplied text to this chat.
 * @param {string} [options.listener_id] - Live get_messages key in this tab
 */
export async function send_message({ chat_id, text, expected_last_id, confirm, listener_id } = {}, { keepAlive } = {}) {
  if (confirm !== true) throw new Error('Intentional send required (confirm=true).');
  if (/^\s*\/|@(?:everyone|here)\b|<@[!&]?\d+>/i.test(text)) throw new Error('Use Discord directly for commands and pings.');
  const target = targetFor(chat_id);
  const list = messageList(target);
  const verify = () => {
    if (!list || messageList(target) !== list) throw new Error('Discord target changed. Stop the relay.');
    if (!atBottom(list) || [...list.querySelectorAll('li[id^="chat-messages-"]')].some(pendingMessage)) {
      throw new Error('Scroll to the latest message and sync before sending.');
    }
    if ((snapshot(list, target, null, 1).latestId ?? 'empty') !== expected_last_id) {
      throw new Error('SYNC_REQUIRED: History changed. Nothing sent.');
    }
  };
  verify();
  const editor = await fillDraft(target, text);
  try {
    verify();
  } catch (error) {
    if (error.message.startsWith('SYNC_REQUIRED') && draftText(editor) === text) clearInsertedDraft(editor);
    throw error;
  }
  if (document.activeElement !== editor) throw new Error('Composer lost focus. Review the draft.');
  const notify = (pending, id) => {
    if (listener_id) window.dispatchEvent(new CustomEvent('b4a-discord-send', { detail: { listener_id, chat_id, pending, id } }));
  };
  let receipt;
  notify(true);
  try {
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && messageList(target) === list) {
      keepAlive?.();
      const batch = snapshot(list, target, expected_last_id === 'empty' ? null : expected_last_id, 10);
      const sent = batch.messages.find(m => m.me && m.t === text);
      if (sent && !batch.gap && !draftText(editor)) {
        const row = document.getElementById('chat-messages-' + target.channel + '-' + sent.id);
        if (row && !pendingMessage(row)) {
          receipt = sent.id;
          return { id: sent.id, timestamp: row.querySelector('time')?.dateTime };
        }
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error('Send status unknown. Inspect the channel before retrying.');
  } finally {
    notify(false, receipt);
  }
}

// Remove only the just-inserted text when history changed during composition.
function clearInsertedDraft(editor) {
  if (!editor.isConnected || document.activeElement !== editor || !editor.isContentEditable) return;
  const range = document.createRange();
  range.selectNodeContents(editor);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  document.execCommand('delete', false);
}
