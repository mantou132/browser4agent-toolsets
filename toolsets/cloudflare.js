/**
 * @module Cloudflare Dashboard Tools
 * @description Inspect the visible cache rules and prepare an unsaved cache rule in the logged-in Cloudflare Dashboard. No API token or CLI login is required; review and deploy manually.
 * @icon ☁️
 * @author Browser for AI Agent
 */

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const compact = (value) => String(value || '').replace(/\s+/g, ' ').trim();

function visible(el) {
  return Boolean(el?.getClientRects().length && !el.closest('[hidden],[aria-hidden="true"]'));
}

function targetZone() {
  const match = location.pathname.match(/^\/[a-f0-9]{32}\/([^/]+)\/caching\/rules(?:\/|$)/i);
  if (location.origin !== 'https://dash.cloudflare.com' || !match) {
    throw new Error("Open a zone's Cache Rules page in the Cloudflare Dashboard first");
  }
  return decodeURIComponent(match[1]);
}

function pageRoot() {
  const root = document.querySelector('main, [role="main"]');
  if (!root || !visible(root)) throw new Error('The Dashboard page has not loaded');
  return root;
}

function heading(root, pattern) {
  return [...root.querySelectorAll('h1,h2,h3,[role="heading"]')].some(
    (el) => visible(el) && pattern.test(compact(el.innerText || el.textContent)),
  );
}

function oneVisible(root, selector, predicate, description) {
  const matches = [...root.querySelectorAll(selector)].filter((el) => visible(el) && predicate(el));
  if (matches.length !== 1) {
    throw new Error(`Cannot unambiguously identify ${description}; inspect the form manually`);
  }
  return matches[0];
}

function labelText(el) {
  const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
  return compact(
    el.getAttribute('aria-label') ||
      labelledBy.map((id) => document.getElementById(id)?.textContent || '').join(' ') ||
      [...(el.labels || [])].map((label) => label.textContent || '').join(' '),
  );
}

function ruleNameField(root) {
  return oneVisible(
    root,
    'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"])',
    (el) => /^rule name(?:\s*\(required\)|\s*\*)?$/i.test(labelText(el)) && !el.disabled && !el.readOnly,
    'Rule name',
  );
}

function textEditor(root) {
  return oneVisible(
    root,
    'textarea',
    (el) => /^(?:filter |rule )?expression(?:\s*\(required\)|\s*\*)?$/i.test(labelText(el)) &&
      !el.disabled && !el.readOnly,
    'a labeled expression textarea',
  );
}

async function waitForElement(get, description) {
  const until = performance.now() + 2000;
  while (performance.now() < until) {
    try {
      return get();
    } catch {}
    await pause(100);
  }
  throw new Error(`${description} did not appear; inspect the form manually`);
}

function exactControl(root, text) {
  return oneVisible(
    root,
    'button,[role="button"]',
    (el) => !(el.matches('button') && el.form && el.type === 'submit') &&
      compact(el.getAttribute('aria-label') || el.innerText || el.textContent).toLowerCase() === text.toLowerCase(),
    text,
  );
}

function radioOption(root, text) {
  const matches = [...root.querySelectorAll('input[type="radio"],[role="radio"]')].filter(
    (el) => (visible(el) || [...(el.labels || [])].some(visible)) &&
      compact(labelText(el) || el.innerText || el.textContent).toLowerCase() === text.toLowerCase(),
  );
  if (matches.length !== 1) throw new Error(`Cannot unambiguously identify ${text}; inspect the form manually`);
  return matches[0];
}

function radioChecked(el) {
  return el.matches('input[type="radio"]') ? el.checked : el.getAttribute('aria-checked') === 'true';
}

function selectRadio(root, text) {
  const el = radioOption(root, text);
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') throw new Error(`${text} is disabled`);
  if (radioChecked(el)) return;
  // Some radio inputs are visually concealed but have a visible label.
  if (el.matches('input[type="radio"]')) {
    const label = [...(el.labels || [])].find(visible);
    (label || el).click();
  } else {
    el.click();
  }
}

function setText(el, value) {
  const prototype = el.matches('textarea') ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (!set) throw new Error('Unsupported form input');
  set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Read the currently visible cache rules table in the selected zone. This is a view of the current page, not all rules across pagination. Does not read cookies, credentials, or any private browser state.
 * @pattern https://dash.cloudflare.com/:account/:zone/caching/rules*
 * @param {{ limit?: number }} options
 * @param {number} [options.limit=25] - Maximum visible rows, from 1 to 100
 */
export function read_cache_rules({ limit = 25 } = {}) {
  const zone = targetZone();
  const root = pageRoot();
  if (!heading(root, /^cache rules$/i)) throw new Error('Open the Cache Rules overview first');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be 1 to 100');
  const tables = [...root.querySelectorAll('table,[role="table"],[role="grid"]')].filter(visible);
  const matchingTables = tables.filter((el) => {
    const headers = [...el.querySelectorAll('th,[role="columnheader"]')].map((h) => compact(h.innerText || h.textContent));
    return headers.some((h) => /^(?:rule )?name$/i.test(h)) && headers.some((h) => /^(?:status|enabled|active)$/i.test(h));
  });
  if (matchingTables.length !== 1) throw new Error('No unambiguous cache rules table; inspect the Dashboard or use ordinary browser tools');
  const [table] = matchingTables;
  const headers = [...table.querySelectorAll('th,[role="columnheader"]')].filter(visible).map((el) => compact(el.innerText || el.textContent));
  const rows = [...table.querySelectorAll('tr,[role="row"]')].filter(
    (el) => visible(el) && el.querySelector('td,[role="cell"],[role="gridcell"]'),
  );
  return {
    zone,
    columns: headers,
    rows: rows.slice(0, limit).map((row) =>
      [...row.querySelectorAll('td,[role="cell"],[role="gridcell"]')]
        .filter(visible)
        .map((cell) => compact(cell.innerText || cell.textContent).slice(0, 500)),
    ),
    visibleRows: rows.length,
    truncated: rows.length > limit,
  };
}

/**
 * Fill a NEW Cloudflare Cache Rule form for human review. Open Cache Rules > Create rule first. This only edits the visible unsaved form: it never clicks Deploy, Save as Draft, or any save/delete control. If any expected label is missing, stop and inspect the page; partial form edits may remain.
 * @pattern https://dash.cloudflare.com/:account/:zone/caching/rules*
 * @param {{ zone: string, name: string, expression: string, cache: string }} options
 * @param {string} options.zone - Exact intended zone name, which must match the current Dashboard URL
 * @param {string} options.name - Descriptive new rule name
 * @param {string} options.expression - Explicit Cloudflare custom filter expression, not an all-traffic rule
 * @param {string} options.cache - Use eligible to attempt caching or bypass to bypass caching for matching traffic
 */
export async function prepare_cache_rule({ zone, name, expression, cache } = {}) {
  const currentZone = targetZone();
  if (typeof zone !== 'string' || zone !== currentZone) throw new Error('Zone does not match the current Dashboard URL');
  if (typeof name !== 'string' || !name.trim() || name.length > 128) throw new Error('Enter a rule name of 1 to 128 characters');
  if (
    typeof expression !== 'string' || !expression.trim() || expression.length > 4096 ||
    /^(?:true|\(\s*true\s*\))$/i.test(expression.trim())
  ) throw new Error('Enter an explicit filter expression of 1 to 4096 characters');
  if (cache !== 'eligible' && cache !== 'bypass') throw new Error('cache must be eligible or bypass');

  const root = pageRoot();
  if (!heading(root, /^create (?:a |new )?(?:cache )?rule$/i)) {
    throw new Error('Open Cache Rules > Create rule first. Existing rules are not edited by this tool.');
  }
  ruleNameField(root);
  radioOption(root, 'Custom filter expression');
  radioOption(root, cache === 'eligible' ? 'Eligible for cache' : 'Bypass cache');

  selectRadio(root, 'Custom filter expression');
  await waitForElement(
    () => {
      const radio = radioOption(root, 'Custom filter expression');
      if (!radioChecked(radio)) throw new Error('Not selected');
      return radio;
    },
    'Custom filter expression',
  );
  try {
    textEditor(root);
  } catch {
    exactControl(root, 'Edit expression').click();
  }
  const editor = await waitForElement(() => textEditor(root), 'Labeled expression textarea');
  setText(ruleNameField(root), name.trim());
  setText(editor, expression);
  selectRadio(root, cache === 'eligible' ? 'Eligible for cache' : 'Bypass cache');

  // React may re-render after a radio change. Verify the current form rather than
  // trusting stale element references. Never press Enter or click a submit control.
  await pause(100);
  if (
    ruleNameField(root).value !== name.trim() || textEditor(root).value !== expression ||
    !radioChecked(radioOption(root, 'Custom filter expression')) ||
    !radioChecked(radioOption(root, cache === 'eligible' ? 'Eligible for cache' : 'Bypass cache'))
  ) throw new Error('The visible form did not retain the requested settings; review manually');
  return { zone: currentZone, name: name.trim(), expression, cache, saved: false, next: 'Review the form and choose Deploy or Save as Draft yourself.' };
}
