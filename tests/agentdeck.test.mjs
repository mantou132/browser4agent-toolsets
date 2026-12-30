import assert from 'node:assert/strict';
import test from 'node:test';
import { open_session, read_session, send_prompt, wait_for_session } from '../toolsets/agentdeck.js';

const session_id = 'sample';
const input = { session_id, prompt: 'Hello' };

function mount() {
  const submitted = [];
  const textarea = { value: '' };
  const fileButton = { disabled: false };
  const composer = {
    ready: true, sessionKey: session_id, pending: false, steerable: true,
    querySelector: selector => selector.includes('textarea') ? textarea : fileButton,
    submit: async data => { submitted.push(data); return true; },
  };
  const timeline = { sessionKey: session_id, messages: [
    { id: '1', role: 'agent', text: 'Hello' }, { id: '2', type: 'tool', data: {} },
  ] };
  const page = {
    sessionId: session_id,
    querySelector: selector => selector === 'deck-composer' ? composer : timeline,
  };
  globalThis.document = { querySelector: () => page };
  return { submitted, composer, textarea, fileButton, timeline };
}

test('rejects stale session IDs, transitioning timelines and occupied composers', async () => {
  const { submitted, textarea, fileButton, timeline } = mount();
  await assert.rejects(send_prompt({ ...input, session_id: 'other' }), /intended/);
  timeline.sessionKey = 'other';
  await assert.rejects(send_prompt(input), /intended/);
  timeline.sessionKey = session_id;
  textarea.value = 'draft';
  await assert.rejects(send_prompt(input), /draft/);
  textarea.value = '';
  fileButton.disabled = true;
  await assert.rejects(send_prompt(input), /unavailable/);
  assert.equal(submitted.length, 0);
});

test('steering is opt-in and cannot fall through to a new turn', async () => {
  const { submitted, composer } = mount();
  const steer = { ...input, steer: true };
  await assert.rejects(send_prompt(steer), /Turn state/);
  composer.pending = true;
  await assert.rejects(send_prompt(input), /Turn state/);
  composer.steerable = false;
  await assert.rejects(send_prompt(steer), /Turn state/);
  composer.steerable = true;
  assert.equal((await send_prompt(steer)).accepted, true);
  assert.deepEqual(submitted, [{ text: input.prompt, attachments: [] }]);
});

test('wait distinguishes a timeout from a turn needing input and excludes tools', async () => {
  const { composer, timeline } = mount();
  composer.pending = true;
  assert.deepEqual(read_session({ session_id }).messages.map(m => m.id), ['1']);
  assert.equal((await wait_for_session({ session_id, wait_seconds: 0 })).timedOut, true);
  timeline.elicitations = [{}];
  assert.equal((await wait_for_session({ session_id })).needsInput, true);
});

test('opening a session verifies the destination and preserves drafts', async () => {
  const { textarea, composer, timeline } = mount();
  const page = document.querySelector();
  const target = 'other';
  document.querySelectorAll = () => [{
    sessions: [{ sessionId: target }],
    select(id) { page.sessionId = composer.sessionKey = timeline.sessionKey = id; },
  }];
  await assert.rejects(open_session({ session_id: 'unknown' }), /loaded session/);
  textarea.value = 'hello';
  await assert.rejects(open_session({ session_id: target }), /draft/);
  assert.equal(page.sessionId, session_id);
  textarea.value = '';
  assert.equal((await open_session({ session_id: target })).session_id, target);
});
