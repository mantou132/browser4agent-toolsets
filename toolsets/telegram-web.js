/**
 * @module Telegram Web Tools
 * @description List loaded direct chats, read or wait for messages, draft replies and relay user messages in Telegram Web K
 * @icon ✈️
 * @author Browser for AI Agent
 */

function currentAccount() {
  const id = window.rootScope?.myId;
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Sign in to Telegram Web K and wait for chats to load.');
  return String(id);
}

function peerFor(chatId) {
  const [account, peer, ...rest] = String(chatId).split(':');
  if (account !== currentAccount() || !/^[1-9]\d*$/.test(peer) || !Number.isSafeInteger(Number(peer)) || rest.length) {
    throw new Error('Invalid chat or account changed. Select a direct chat from list_chats again.');
  }
  return Number(peer);
}

function boundedLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Use an integer limit from 1 to 50.');
  return limit;
}

/**
 * List loaded direct chats (including bots) and Saved Messages. Returns account-scoped IDs, names, unread badge text and short previews. Scroll the chat list to load more.
 * @pattern https://web.telegram.org/k/*
 * @param {{ query?: string, limit?: number }} options
 * @param {string} [options.query] - Filter names by substring
 * @param {number} [options.limit=10] - Maximum results (1–50)
 */
export function list_chats({ query = '', limit = 10 } = {}) {
  const account = currentAccount();
  const chats = new Map();
  for (const row of document.querySelectorAll('.chatlist-chat[data-peer-id]')) {
    const peer = row.dataset.peerId;
    const name = row.querySelector('.dialog-title .peer-title')?.textContent.trim();
    if (!/^[1-9]\d*$/.test(peer) || !name) continue;
    chats.set(peer, {
      id: account + ':' + peer, name,
      unread: row.querySelector('.dialog-subtitle-badge-unread')?.textContent.trim() || '',
      preview: row.querySelector('.dialog-subtitle-span-last')?.textContent.trim().slice(0, 80) || '',
    });
  }
  chats.set(account, { id: account + ':' + account, name: 'Saved Messages' });
  return [...chats.values()].filter(chat => chat.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, boundedLimit(limit));
}

async function readWindow({ chat_id, since_id, limit = 10 }) {
  const peer = peerFor(chat_id);
  const manager = window.rootScope.managers.appMessagesManager;
  const result = await manager.getHistory({ peerId: peer, limit: boundedLimit(limit) + 1 });
  if (!Array.isArray(result?.history)) throw new Error('Telegram history unavailable. Retry after loading the chat.');
  // Local pending messages have temporary IDs. Never checkpoint one.
  const ids = result.history.filter(mid => Number.isSafeInteger(mid) && mid > 0);
  const index = since_id == null ? -1 : ids.findIndex(mid => String(mid) === since_id);
  const batch = ids.slice(0, index < 0 ? limit : Math.min(index, limit)).reverse();
  const messages = await Promise.all(batch.map(async mid => {
    const msg = await manager.getMessageByPeer(peer, mid);
    if (Number(msg?.peerId) !== peer || msg.mid !== mid || msg.deleted) {
      throw new Error('Message unavailable or chat changed. Reload history.');
    }
    return {
      id: String(mid),
      me: !!msg.pFlags?.out || String(msg.fromId) === currentAccount(),
      t: msg.message || '',
      ...(msg.fwd_from && { forwarded: true }),
      ...(msg.media && { media: msg.media._ }),
      ...(msg.reply_to?.reply_to_msg_id && { reply_to: String(msg.reply_to.reply_to_msg_id) }),
    };
  }));
  peerFor(chat_id);
  return { messages, latestId: messages.at(-1)?.id ?? since_id ?? null, gap: since_id != null && index < 0 };
}

/**
 * Read recent direct messages oldest first. A gap means the cursor was not found. Live waits with listener_id stop on chat switch and skip only their own confirmed sends.
 * @pattern https://web.telegram.org/k/*
 * @param {{ chat_id: string, since_id?: string, limit?: number, wait_seconds?: number, listener_id?: string }} options
 * @param {string} options.chat_id - Account-scoped ID from list_chats
 * @param {string} [options.since_id] - Last processed message ID (exclusive). Omit for recent history.
 * @param {number} [options.limit=10] - Recent window size (1–50)
 * @param {number} [options.wait_seconds=0] - Maximum wait for new messages (0–900)
 * @param {string} [options.listener_id] - Unique live session key shared with send_message in this tab. Requires the active chat.
 */
export async function get_messages({ chat_id, since_id, limit = 10, wait_seconds = 0, listener_id } = {}, { keepAlive } = {}) {
  if (!Number.isInteger(wait_seconds) || wait_seconds < 0 || wait_seconds > 900) {
    throw new Error('wait_seconds must be an integer from 0 to 900.');
  }
  const options = { chat_id, since_id, limit };
  if (!wait_seconds) return readWindow(options);
  const peer = peerFor(chat_id);
  const scope = window.rootScope;
  const deadline = Date.now() + wait_seconds * 1000;
  const receipts = new Set();
  let wake;
  let stopped = false;
  const changed = event => {
    if (Number(event?.message?.peerId ?? event?.peerId) === peer) wake?.();
  };
  const checkPeer = () => {
    if (listener_id && window.appImManager?.chat?.peerId !== peer) {
      stopped = true;
      wake?.();
    }
    return stopped;
  };
  const receipt = ({ detail }) => {
    if (detail?.chat_id === chat_id && detail.listener_id === listener_id) {
      receipts.add(detail.id);
      wake?.();
    }
  };
  const events = ['history_multiappend', 'message_sent'];
  try {
    if (listener_id) {
      window.addEventListener('b4a-telegram-receipt', receipt);
      window.addEventListener('hashchange', checkPeer);
      scope.addEventListener('peer_changed', checkPeer);
    }
    for (const name of events) scope.addEventListener(name, changed);
    while (true) {
      // Arm before reading so an update during getHistory cannot be missed.
      const update = new Promise(resolve => { wake = resolve; });
      if (checkPeer()) return { stopped: true, messages: [] };
      const result = await readWindow(options);
      if (checkPeer()) return { stopped: true, messages: [] };
      // Advance only through the contiguous window we actually inspected.
      // Other devices and intervening incoming messages must still surface.
      if (receipts.size && !result.gap) {
        result.messages = result.messages.filter(m => !m.me || !receipts.delete(m.id));
        if (!result.messages.length && result.latestId) options.since_id = result.latestId;
      }
      const remaining = deadline - Date.now();
      if (result.gap || result.messages.length || remaining <= 0) return result;
      keepAlive?.();
      const timer = setTimeout(wake, Math.min(10000, remaining));
      await update;
      clearTimeout(timer);
    }
  } finally {
    if (listener_id) {
      window.removeEventListener('b4a-telegram-receipt', receipt);
      window.removeEventListener('hashchange', checkPeer);
      scope.removeEventListener('peer_changed', checkPeer);
    }
    for (const name of events) scope.removeEventListener(name, changed);
  }
}

/**
 * Open the selected direct chat for a conversation. May mark messages read. Returns the verified account-scoped chat ID without editing or sending.
 * @pattern https://web.telegram.org/k/*
 * @param {{ chat_id: string }} options
 * @param {string} options.chat_id - Exact ID selected from list_chats
 */
export async function open_chat({ chat_id } = {}) {
  const peer = peerFor(chat_id);
  const im = window.appImManager;
  if (im.chat?.peerId !== peer) await im.setInnerPeer({ peerId: peer });
  for (let i = 0; i < 30; i++) {
    if (peerFor(chat_id) !== im.chat?.peerId) break;
    const active = document.querySelector('.chat.active');
    if (active?.querySelector('.topbar .peer-title')?.dataset.peerId === String(peer) &&
        active.querySelector('.input-message-input[contenteditable=true]')?.dataset.peerId === String(peer)) {
      return { chat_id };
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Chat target not ready. Verify the open conversation before continuing.');
}

/**
 * Fill an empty direct chat composer with plain text. Opens the chat (may mark it read). Never presses Send. Returns the target and draft status.
 * @pattern https://web.telegram.org/k/*
 * @param {{ chat_id: string, text: string }} options
 * @param {string} options.chat_id - Account-scoped ID from list_chats
 * @param {string} options.text - Exact draft text
 */
export async function draft_message({ chat_id, text } = {}) {
  const peer = peerFor(chat_id);
  if (typeof text !== 'string' || !text.trim() || text.length > 4096) throw new Error('Provide 1–4096 characters of text.');
  const im = window.appImManager;
  await open_chat({ chat_id });
  const chat = document.querySelector('.chat.active');
  const input = chat?.querySelector('.input-message-input[contenteditable=true]');
  function checkTarget() {
    if (peerFor(chat_id) !== im.chat?.peerId || !chat?.matches('.chat.active') || !input?.isConnected ||
        input.dataset.peerId !== String(peer) || chat.querySelector('.topbar .peer-title')?.dataset.peerId !== String(peer)) {
      throw new Error('Chat target not ready. Verify the open conversation and retry.');
    }
    if (input.textContent.trim() || input.querySelector('img') || !chat.querySelector('.btn-send.record')) {
      throw new Error('Composer busy or draft already present. Check Telegram before continuing.');
    }
  }
  checkTarget();
  input.focus();
  checkTarget();
  if (!document.execCommand('insertText', false, text) || input.innerText.trim() !== text.trim()) {
    throw new Error('Could not verify the draft. Inspect Telegram before retrying.');
  }
  return { chat_id, drafted: true, sent: false };
}

/**
 * Send exactly one user-directed plain-text message in the already open direct chat. Requires a fresh history check and empty composer. Returns a Telegram receipt. Never retry an uncertain send automatically.
 * @pattern https://web.telegram.org/k/*
 * @param {{ chat_id: string, text: string, expected_last_id: string, confirm: boolean, listener_id?: string }} options
 * @param {string} options.chat_id - Active account and chat ID from list_chats
 * @param {string} options.text - Exact outgoing text
 * @param {string} options.expected_last_id - Last displayed ID or send receipt, or "empty" for no history
 * @param {string} [options.listener_id] - Match the live get_messages key to keep its wait open after this send
 * @param {boolean} options.confirm - Must be true to send the supplied text to this chat.
 */
export async function send_message({ chat_id, text, expected_last_id, confirm, listener_id } = {}) {
  if (confirm !== true) throw new Error('Intentional send required (confirm=true).');
  const peer = peerFor(chat_id);
  const scope = window.rootScope;
  const checkHistory = async () => {
    const { latestId } = await readWindow({ chat_id, limit: 1 });
    if ((latestId ?? 'empty') !== expected_last_id) throw new Error('SYNC_REQUIRED: History changed. Nothing sent.');
  };
  await checkHistory();
  if (window.appImManager.chat?.peerId !== peer) throw new Error('Open the intended chat first.');
  await draft_message({ chat_id, text });
  const editor = document.activeElement;
  try {
    await checkHistory();
  } catch (error) {
    if (error.message.startsWith('SYNC_REQUIRED') && editor?.matches('.chat.active .input-message-input') &&
        editor.dataset.peerId === String(peer) && editor.innerText === text) clearInsertedDraft(editor);
    throw error;
  }
  const chat = document.querySelector('.chat.active');
  const input = chat?.querySelector('.input-message-input[contenteditable=true]');
  const button = chat?.querySelector('.btn-send.send');
  if (!button || peerFor(chat_id) !== window.appImManager.chat?.peerId ||
      chat.querySelector('.topbar .peer-title')?.dataset.peerId !== String(peer) ||
      input?.dataset.peerId !== String(peer) || input.innerText !== text) {
    throw new Error('Target or draft changed. Review Telegram before sending.');
  }
  return new Promise((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer);
      scope.removeEventListener('message_sent', onSent);
    }
    function onSent({ mid, message }) {
      if (message?.peerId !== peer || message.message !== text || !mid) return;
      cleanup();
      const id = String(mid);
      if (listener_id) {
        window.dispatchEvent(new CustomEvent('b4a-telegram-receipt', { detail: { chat_id, listener_id, id } }));
      }
      resolve({ id, timestamp: message.date });
    }
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Send status unknown. Inspect history before any retry.'));
    }, 15000);
    scope.addEventListener('message_sent', onSent);
    try {
      button.click();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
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
