import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function memory(t) {
  const home = mkdtempSync(join(tmpdir(), 'im-translate-'));
  t.after(() => rmSync(home, { recursive: true }));
  return (action, id, patch, invalid = false) => {
    const result = spawnSync('python3', ['skills/im-translate/scripts/memory.py', action, id], {
      env: { ...process.env, HOME: home }, input: JSON.stringify(patch), encoding: 'utf8',
    });
    if (invalid) return assert.equal(result.status, 1);
    assert.equal(result.status, 0, result.stderr);
    if (action === 'update') {
      const file = join(home, '.local/state/im-translate/telegram', id.replace(':', '-') + '.json');
      assert.equal(statSync(file).mode & 0o777, 0o600);
    }
    return JSON.parse(result.stdout);
  };
}

test('language and glossary survive a new process and remain account and chat scoped', t => {
  const run = memory(t);
  const prefs = { user_lang: 'zh', peer_lang: 'en', source: 'history', glossary: { 星号: 'Asterisk' } };
  run('update', '7:42', prefs);
  run('update', '7:42', { last_id: '104' });
  assert.deepEqual(run('read', '7:42'), { ...prefs, last_id: '104' });
  assert.deepEqual(run('read', '7:43'), {});
  assert.deepEqual(run('read', '8:42'), {});
  run('forget', '7:42');
  assert.deepEqual(run('read', '7:42'), {});
});

test('rejects stale checkpoints, paths, history and send permission', t => {
  const run = memory(t);
  run('update', '7:42', { last_id: '104' });
  for (const patch of [{ last_id: '99' }, { messages: [] }, { send: true }, { peer_lang: 'en' }]) {
    run('update', '7:42', patch, true);
  }
  run('read', '../bad', undefined, true);
  assert.deepEqual(run('read', '7:42'), { last_id: '104' });
});

test('explicit language corrections survive conflicting inferred history', t => {
  const run = memory(t);
  run('update', '7:42', { peer_lang: 'fr', source: 'user' });
  run('update', '7:42', { peer_lang: 'en', source: 'history', last_id: '105' });
  assert.deepEqual(run('read', '7:42'), { peer_lang: 'fr', source: 'user', last_id: '105' });
});
