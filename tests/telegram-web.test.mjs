import assert from 'node:assert/strict';
import test from 'node:test';
import { draft_message, get_messages, list_chats, send_message } from '../toolsets/telegram-web.js';

function setup(history) {
  const appMessagesManager = {
    getHistory: async ({ peerId, limit }) => {
      assert.equal(peerId, 42);
      return { history: history.slice(0, limit) };
    },
    getMessageByPeer: async (peerId, mid) => ({
      peerId, mid, message: String(mid), pFlags: { out: mid === 102 },
    }),
  };
  globalThis.window = { rootScope: { myId: 7, managers: { appMessagesManager } } };
  return appMessagesManager;
}

const chat_id = '7:42';

test('includes incoming messages between the cursor and a reply from another device', async () => {
  setup([102, 101, 100]);
  const result = await get_messages({ chat_id, since_id: '100', limit: 2 });
  assert.deepEqual(result, {
    messages: [{ id: '101', me: false, t: '101' }, { id: '102', me: true, t: '102' }],
    latestId: '102', gap: false,
  });
  assert.deepEqual(await get_messages({ chat_id, since_id: '102' }),
    { messages: [], latestId: '102', gap: false });
});

test('reports a missing cursor and caps the window', async () => {
  setup([104, 103, 102, 101]);
  const result = await get_messages({ chat_id, since_id: '100', limit: 2 });
  assert.equal(result.gap, true);
  assert.deepEqual(result.messages.map(m => m.id), ['103', '104']);
  await assert.rejects(get_messages({ chat_id, limit: 0 }), /limit/);
});

test('blocks stale account and mismatched history', async () => {
  const manager = setup([1]);
  await assert.rejects(draft_message({ chat_id: '8:42', text: 'test' }), /account changed/);
  manager.getMessageByPeer = async () => ({ peerId: 43, mid: 1 });
  await assert.rejects(get_messages({ chat_id }), /chat changed/);
});

test('finds Saved Messages even when the sidebar is empty', () => {
  setup([]);
  globalThis.document = { querySelectorAll: () => [] };
  assert.deepEqual(list_chats({ query: 'saved' }), [{ id: '7:7', name: 'Saved Messages' }]);
});

test('does not fill a draft after focus switches the active chat', async () => {
  setup([]);
  const im = window.appImManager = { chat: { peerId: 42 } };
  const input = {
    dataset: { peerId: '42' }, isConnected: true, textContent: '',
    querySelector: () => null, focus: () => { im.chat.peerId = 43; },
  };
  const chat = { matches: () => true, querySelector: () => input };
  globalThis.document = { querySelector: () => chat, execCommand: () => assert.fail('unexpected edit') };
  await assert.rejects(draft_message({ chat_id, text: 'test' }), /target not ready/);
});

test('refuses an unapproved or stale send before touching the composer', async () => {
  setup([102, 101]);
  const options = { chat_id, expected_last_id: '101', text: 'test' };
  await assert.rejects(send_message(options), /authorization/);
  await assert.rejects(send_message({ ...options, confirm: true }), /History changed/);
});

test('wait handles new history and removes listeners on completion', async () => {
  const history = [100];
  setup(history);
  const events = new Map();
  Object.assign(window.rootScope, {
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: name => events.delete(name),
  });
  const result = await get_messages({ chat_id, since_id: '100', wait_seconds: 1 }, {
    keepAlive() {
      history.unshift(101);
      events.get('history_multiappend')({ peerId: 42 });
    },
  });
  assert.equal(result.latestId, '101');
  assert.equal(events.size, 0);
  await assert.rejects(get_messages({ chat_id, wait_seconds: 901 }), /wait_seconds/);
});
