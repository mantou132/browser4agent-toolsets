/**
 * @module AgentDeck Tools
 * @description Inspect and steer local AgentDeck sessions in the connected web app
 * @icon 🗂️
 */

function activeDeckSession(sessionId) {
  const page = document.querySelector('deck-session-page');
  const composer = page?.querySelector('deck-composer');
  const timeline = page?.querySelector('deck-session-timeline');
  if (!sessionId || page?.sessionId !== sessionId || composer?.sessionKey !== sessionId ||
      (timeline && timeline.sessionKey !== sessionId)) {
    throw new Error('Open the intended AgentDeck session first and verify its ID with list_sessions.');
  }
  return { page, composer, timeline };
}

function requireEmptyComposer(composer) {
  // A quote or attachment renders before the textarea. The file button is disabled while loading a draft.
  const input = composer.querySelector('.composer-surface > textarea:first-child');
  const fileButton = composer.querySelector('input[type=file] + button');
  if (!composer.ready || input?.value !== '' || fileButton?.disabled !== false) {
    throw new Error('Composer is unavailable or contains a draft, quote or attachment.');
  }
}

function deckSnapshot(sessionId, limit) {
  const { composer, timeline } = activeDeckSession(sessionId);
  const messages = (timeline?.messages || []).filter(m => m.role === 'user' || m.role === 'agent');
  return {
    session_id: sessionId, ready: composer.ready, pending: composer.pending, steerable: composer.steerable,
    model: composer.configLabel, status: timeline?.status || '',
    needsInput: timeline?.elicitations?.some(item => item.response == null) ?? false,
    messages: messages.slice(-limit).map(m => ({ id: m.id, role: m.role, text: m.text, streaming: !!m.streaming })),
  };
}

/**
 * Find loaded sessions by title or working directory. The active ID may refer to a new, unsaved session.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ query?: string, limit?: number }} options
 * @param {string} [options.query] - Title or working directory substring
 * @param {number} [options.limit=20] - Maximum results (1–100)
 */
export function list_sessions({ query = '', limit = 20 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Use a limit from 1 to 100.');
  const active = document.querySelector('deck-session-page')?.sessionId || null;
  const sessions = [];
  for (const group of document.querySelectorAll('deck-session-group')) {
    for (const s of group.sessions || []) {
      if (!(s.title + ' ' + s.cwd).toLowerCase().includes(query.toLowerCase())) continue;
      sessions.push({ id: s.sessionId, title: s.title, cwd: s.cwd, updated: s.updatedAt,
        pending: group.pendingSessionSet?.has(s.sessionId) });
    }
  }
  sessions.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  return { active, sessions: sessions.slice(0, limit) };
}

/**
 * Read recent user and agent messages from the active session, excluding tool output.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ session_id: string, limit?: number }} options
 * @param {string} options.session_id - Active ID from list_sessions
 * @param {number} [options.limit=5] - Message count (1–50)
 */
export function read_session({ session_id, limit = 5 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Use a limit from 1 to 50.');
  return deckSnapshot(session_id, limit);
}

/**
 * Wait until the active turn stops, needs input or times out. Never cancels a turn. On a bridge timeout, read_session before waiting again.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ session_id: string, wait_seconds?: number }} options
 * @param {string} options.session_id - Active ID from list_sessions
 * @param {number} [options.wait_seconds=10] - Timeout in seconds (0–900)
 */
export async function wait_for_session({ session_id, wait_seconds = 10 } = {}, { keepAlive } = {}) {
  if (!Number.isInteger(wait_seconds) || wait_seconds < 0 || wait_seconds > 900) throw new Error('Use 0–900 seconds.');
  const end = Date.now() + wait_seconds * 1000;
  while (true) {
    const state = deckSnapshot(session_id, 1);
    if (!state.pending || state.needsInput || !state.ready) return { ...state, timedOut: false };
    if (Date.now() >= end) return { ...state, timedOut: true };
    keepAlive?.();
    await new Promise(resolve => setTimeout(resolve, Math.min(750, end - Date.now())));
  }
}

/**
 * Submit an authorized prompt to the active local agent only. Can start real work. Set steer only to add input during an existing turn. Never retry blindly.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ session_id: string, prompt: string, steer?: boolean }} options
 * @param {string} options.session_id - Exact active ID from list_sessions
 * @param {string} options.prompt - User-authorized task or follow-up for this agent
 * @param {boolean} [options.steer=false] - Require an already running, steerable turn
 */
export async function send_prompt({ session_id, prompt, steer = false } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('A nonempty prompt is required.');
  const { composer, page } = activeDeckSession(session_id);
  requireEmptyComposer(composer);
  if (composer.pending !== steer || (steer && !composer.steerable)) {
    throw new Error('Turn state changed or steering unavailable. Check read_session before sending.');
  }
  const accepted = await composer.submit({ text: prompt, attachments: [] });
  if (!accepted) throw new Error('Prompt not accepted. Inspect the session and draft before retrying.');
  return { accepted, session_id: page.sessionId, steer };
}

/**
 * Open a blank AgentDeck session in the same directory as the active session. Does not submit a prompt. Its temporary ID changes on first submission.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ session_id: string }} options
 * @param {string} options.session_id - Active source session ID from list_sessions
 */
export async function create_session({ session_id } = {}) {
  const { page, composer, timeline } = activeDeckSession(session_id);
  requireEmptyComposer(composer);
  const button = page.querySelector('button[aria-label="New session in this directory"]');
  if (!button || button.disabled || composer.pending || !timeline?.cwd) throw new Error('Open an idle, existing session first.');
  button.click();
  for (let i = 0; i < 40; i++) {
    await new Promise(resolve => setTimeout(resolve, 125));
    const next = document.querySelector('deck-session-page');
    const input = next?.querySelector('deck-composer');
    if (next?.sessionId && next.sessionId !== session_id && input?.sessionKey === next.sessionId && input.ready) {
      return { session_id: next.sessionId, model: input.configLabel };
    }
  }
  throw new Error('Could not verify creation. Check list_sessions before retrying.');
}

/**
 * Open an existing session from list_sessions, which may mark it read. Does not submit a prompt.
 * @pattern https://agentdeck.xianqiao.wang/app*
 * @param {{ session_id: string }} options
 * @param {string} options.session_id - Exact ID of the session to open
 */
export async function open_session({ session_id } = {}) {
  const group = [...document.querySelectorAll('deck-session-group')]
    .find(g => g.sessions?.some(s => s.sessionId === session_id));
  if (!session_id || !group) throw new Error('Choose a loaded session from list_sessions.');
  const active = document.querySelector('deck-session-page')?.sessionId;
  if (active !== session_id) {
    if (active) {
      const { composer } = activeDeckSession(active);
      requireEmptyComposer(composer);
      if (composer.pending) throw new Error('Wait for the current turn to finish before switching.');
    }
    await group.select(session_id);
  }
  for (let i = 0; i < 80; i++) {
    const page = document.querySelector('deck-session-page');
    const composer = page?.querySelector('deck-composer');
    if (page?.sessionId === session_id && composer?.sessionKey === session_id && composer.ready) {
      return { session_id, pending: composer.pending, model: composer.configLabel };
    }
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error('Could not verify the active session. Check list_sessions.');
}
