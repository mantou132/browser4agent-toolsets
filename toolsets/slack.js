/**
 * @module Slack Web Tools
 * @description Find Slack conversations, read or wait for messages, draft and send authorized text in the main channel or DM
 * @icon 💬
 * @author Browser for AI Agent
 */

function slackContext() {
  const [, client, team, channel] = location.pathname.split('/');
  const avatar = document.querySelector('.p-ia__nav__user img')?.src;
  const user = avatar?.match(/\/(?:[TE][A-Z0-9]+)-([UW][A-Z0-9]+)-/)?.[1];
  if (client !== 'client' || !/^T[A-Z0-9]+$/.test(team) || !user) {
    throw new Error('Open a signed-in Slack workspace and wait for your account avatar to load.');
  }
  return { prefix: 'slack:' + team + ':' + user + ':', user, channel };
}

function target(chatId) {
  const context = slackContext();
  const channel = String(chatId).slice(context.prefix.length);
  if (context.prefix + channel !== chatId || !/^[CDG][A-Z0-9]+$/.test(channel)) {
    throw new Error('Workspace, account or conversation changed. Select a Slack chat again.');
  }
  return { ...context, selected: channel };
}

function sidebar() {
  return [...document.querySelectorAll('[data-qa="channel-sidebar-channel"][data-qa-channel-sidebar-channel-id]')];
}

function checkLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Use an integer limit from 1 to 50.');
}

/**
 * List loaded sidebar DMs and channels in this workspace. Returns account-scoped IDs, names, types and active status. Expand or scroll the sidebar for more.
 * @pattern https://app.slack.com/client/*
 * @param {{query?: string, limit?: number}} options
 * @param {string} [options.query] - Name substring
 * @param {number} [options.limit=10] - Maximum matches (1–50)
 */
export function list_chats({ query = '', limit = 10 } = {}) {
  checkLimit(limit);
  const { prefix, channel } = slackContext();
  const chats = new Map();
  for (const row of sidebar()) {
    const id = row.dataset.qaChannelSidebarChannelId;
    const name = row.querySelector('.p-channel_sidebar__name, [data-qa^="channel_sidebar_name_"]')?.textContent.trim();
    if (!/^[CDG][A-Z0-9]+$/.test(id) || !name || !name.toLowerCase().includes(query.trim().toLowerCase())) continue;
    chats.set(id, { id: prefix + id, name, type: row.dataset.qaChannelSidebarChannelType, active: channel === id });
  }
  return [...chats.values()].slice(0, limit);
}

function activePane(chatId) {
  const { channel, selected, user } = target(chatId);
  const pane = document.querySelector('[data-qa="message_pane"]');
  const editor = document.querySelector('[data-qa="message_input_container"] [data-view-context="Channel"][data-channel-id] .ql-editor');
  if (selected !== channel || !pane || editor?.closest('[data-channel-id]')?.dataset.channelId !== selected ||
      pane.querySelector('[data-msg-channel-id]:not([data-msg-channel-id="' + channel + '"])')) {
    throw new Error('Open the requested Slack conversation in the main pane and wait for it to load.');
  }
  return { channel, pane, editor, user };
}

/**
 * Open a loaded Slack sidebar conversation. May mark it read. Returns the verified chat ID.
 * @pattern https://app.slack.com/client/*
 * @param {{chat_id: string}} options
 * @param {string} options.chat_id - Exact ID from list_chats
 */
export async function open_chat({ chat_id } = {}) {
  const { selected, channel } = target(chat_id);
  if (channel !== selected) {
    const row = sidebar().find(e => e.dataset.qaChannelSidebarChannelId === selected);
    if (!row) throw new Error('Chat not in sidebar. Expand the section and list chats again.');
    row.click();
  }
  for (let i = 0; i < 60; i++) {
    try {
      activePane(chat_id);
      return { chat_id };
    } catch (error) {
      if (i === 59) throw error;
      await new Promise(resolve => setTimeout(resolve, 125));
    }
  }
}

function historyWindow(chatId, since, limit) {
  const { pane, user } = activePane(chatId);
  const scroll = pane.querySelector('.c-scrollbar__hider');
  if (!scroll || scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 12) {
    throw new Error('Jump to the latest Slack messages first.');
  }
  const messages = [];
  let sender;
  for (const row of pane.querySelectorAll('[data-qa="message_container"][data-msg-ts]')) {
    if (row.matches('[data-qa-pending="true"], [data-qa-failed="true"]') ||
        row.querySelector('.c-message_kit__background--pending, .c-message_kit__background--failed, [data-qa="message_failed"], [data-qa="message_pending"]')) continue;
    if (row.dataset.qaPlaceholder === 'true' || row.dataset.qaUnprocessed === 'true') continue;
    const id = row.dataset.msgTs.replace('.', '');
    if (!/^\d{16}$/.test(id)) continue;
    // Consecutive Slack messages omit the sender after the first row.
    // Do not infer across an unloaded boundary or a system message.
    if (!row.querySelector('[data-qa="message-text"]')) sender = undefined;
    const label = row.querySelector('[data-message-sender]');
    if (label) sender = { id: label.dataset.messageSender, name: label.textContent.trim() };
    const body = row.querySelector('[data-qa="message-text"]');
    messages.push({ id, me: sender ? sender.id === user : null, sender: sender?.name, t: body?.innerText.trim() || '' });
  }
  const index = since == null ? -1 : messages.findIndex(m => m.id === since);
  const batch = messages.slice(index + 1);
  return {
    messages: batch.slice(-limit), latestId: messages.at(-1)?.id ?? null,
    gap: since != null && (index < 0 || batch.length > limit),
  };
}

/**
 * Read the latest rendered main-pane messages oldest first or wait for changes. IDs are microseconds. A gap means missing history, me=null means unknown sender. Switching chats stops a wait.
 * @pattern https://app.slack.com/client/*
 * @param {{chat_id: string, since_id?: string, limit?: number, wait_seconds?: number, listener_id?: string}} options
 * @param {string} options.chat_id - Active ID from list_chats
 * @param {string} [options.since_id] - Last processed ID (exclusive)
 * @param {number} [options.limit=10] - Window size (1–50)
 * @param {number} [options.wait_seconds=0] - Maximum wait (0–900 seconds)
 * @param {string} [options.listener_id] - Session key shared with send_message to suppress its receipt
 */
export async function get_messages({ chat_id, since_id, limit = 10, wait_seconds = 0, listener_id } = {}, { keepAlive } = {}) {
  checkLimit(limit);
  if (!Number.isInteger(wait_seconds) || wait_seconds < 0 || wait_seconds > 900) throw new Error('Use 0–900 seconds.');
  const { pane } = activePane(chat_id);
  const deadline = Date.now() + wait_seconds * 1000;
  const receipts = new Set();
  let sendingUntil = 0;
  let wake;
  const receipt = ({ detail }) => {
    if (detail?.chat_id !== chat_id || detail.listener_id !== listener_id) return;
    sendingUntil = detail.pending ? Date.now() + 15000 : 0;
    if (detail.id) receipts.add(detail.id);
    wake?.();
  };
  if (listener_id) window.addEventListener('b4a-slack-receipt', receipt);
  try {
    while (true) {
      if (!pane.isConnected || location.pathname.split('/')[3] !== chat_id.split(':')[3]) return { stopped: true, messages: [] };
      // Wait for this session's DOM receipt before consuming its outgoing row.
      if (Date.now() >= sendingUntil) {
        const result = historyWindow(chat_id, since_id, limit);
        if (!result.gap && receipts.size) {
          result.messages = result.messages.filter(m => !m.me || !receipts.delete(m.id));
          if (!result.messages.length && result.latestId) since_id = result.latestId;
        }
        if (result.gap || result.messages.length || Date.now() >= deadline) return result;
      }
      keepAlive?.();
      await new Promise(resolve => {
        const observer = new MutationObserver(() => wake());
        const timer = setTimeout(() => wake(), Math.min(5000, Math.max(deadline, sendingUntil) - Date.now()));
        wake = () => {
          observer.disconnect();
          clearTimeout(timer);
          resolve();
        };
        observer.observe(pane, { subtree: true, childList: true, characterData: true, attributes: true,
          attributeFilter: ['data-msg-ts', 'data-qa-unprocessed', 'data-qa-placeholder', 'data-qa-pending'] });
      });
    }
  } finally {
    if (listener_id) window.removeEventListener('b4a-slack-receipt', receipt);
  }
}

function composer(chatId) {
  const { editor } = activePane(chatId);
  const box = editor.closest('[data-qa="message_input_container"]');
  const button = box.querySelector('button[data-qa="texty_send_button"]');
  if (!button || !editor.isContentEditable || !editor.getClientRects().length ||
      box.querySelector('[data-qa*="file_preview"], [data-qa*="attachment_preview"], [data-qa*="upload_preview"]')) {
    throw new Error('Check the main Slack composer for attachments or unavailable controls.');
  }
  return { editor, button };
}

/**
 * Fill the empty active Slack composer with plain text without sending. Returns draft status.
 * @pattern https://app.slack.com/client/*
 * @param {{chat_id: string, text: string}} options
 * @param {string} options.chat_id - Active chat ID
 * @param {string} options.text - Exact reply to draft
 */
export async function draft_message({ chat_id, text } = {}) {
  if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('Use 1–4000 characters.');
  const { editor } = composer(chat_id);
  function check() {
    const current = composer(chat_id);
    if (current.editor !== editor || editor.textContent || editor.querySelector('img') ||
        current.button.getAttribute('aria-disabled') !== 'true') throw new Error('Composer changed or already contains a draft.');
  }
  check();
  editor.focus();
  check();
  if (document.activeElement !== editor || !document.execCommand('insertText', false, text)) throw new Error('Cannot fill Slack composer.');
  await new Promise(resolve => setTimeout(resolve, 250));
  if (composer(chat_id).editor !== editor || editor.innerText !== text) throw new Error('Draft changed. Review Slack before retrying.');
  return { chat_id, drafted: true, sent: false };
}

/**
 * Send one user-directed plain-text reply to the active Slack chat. Returns a matching rendered message ID. Never retry an uncertain send automatically.
 * @pattern https://app.slack.com/client/*
 * @param {{chat_id: string, text: string, expected_last_id: string, confirm: boolean, listener_id?: string}} options
 * @param {string} options.chat_id - Active chat ID
 * @param {string} options.text - Exact outgoing text
 * @param {string} options.expected_last_id - Last reviewed ID or "empty"
 * @param {boolean} options.confirm - Must be true to send the supplied text to this chat.
 * @param {string} [options.listener_id] - Session key of the outstanding get_messages
 */
export async function send_message({ chat_id, text, expected_last_id, confirm, listener_id } = {}) {
  if (confirm !== true || /^\s*\//.test(text)) throw new Error('Use confirm=true and plain text without commands.');
  const check = () => {
    if ((historyWindow(chat_id, null, 1).latestId ?? 'empty') !== expected_last_id) throw new Error('SYNC_REQUIRED: History changed. Nothing sent.');
  };
  check();
  await draft_message({ chat_id, text });
  const { button, editor } = composer(chat_id);
  try {
    check();
  } catch (error) {
    if (error.message.startsWith('SYNC_REQUIRED') && editor.innerText === text) clearInsertedDraft(editor);
    throw error;
  }
  if (editor.innerText !== text || button.disabled || button.getAttribute('aria-disabled') === 'true') throw new Error('Review Slack draft.');
  const notify = detail => {
    if (listener_id) window.dispatchEvent(new CustomEvent('b4a-slack-receipt', { detail: { chat_id, listener_id, ...detail } }));
  };
  let id;
  notify({ pending: true });
  try {
    button.click();
    const deadline = Date.now() + 12000;
    let candidate;
    do {
      await new Promise(resolve => setTimeout(resolve, 150));
      const result = historyWindow(chat_id, expected_last_id === 'empty' ? undefined : expected_last_id, 10);
      const sent = !result.gap && result.messages.find(m => m.me && m.t === text.trim());
      if (sent && candidate === sent.id && !editor.textContent.trim()) {
        id = sent.id;
        return { id, timestamp: Math.floor(Number(id) / 1000000) };
      }
      candidate = sent?.id;
    } while (Date.now() < deadline);
  } catch {
    // Navigation or a missing pane after the click leaves the outcome unknown.
  } finally {
    notify({ id });
  }
  throw new Error('Send status unknown. Check history before any retry.');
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
