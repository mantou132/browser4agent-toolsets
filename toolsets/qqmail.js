/**
 * @module QQ Mail Tools
 * @description List, search and read emails on QQ Mail (wx.mail.qq.com), and draft new emails for the user to review and send
 * @icon 📧
 * @author Browser for AI Agent
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Re-checks on DOM changes rather than on a timer, which background tabs throttle to about once a minute.
function waitFor(fn, timeout = 8000) {
  return new Promise((resolve) => {
    const value = fn();
    if (value) return resolve(value);
    const observer = new MutationObserver(() => {
      const found = fn();
      if (found) done(found);
    });
    const timer = setTimeout(() => done(null), timeout);
    const done = (result) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(result);
    };
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
}

function mouseClick(el) {
  if (!el) return;
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  el.click();
}

function setInputValue(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  el.focus();
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function ensureLoggedIn() {
  if (!document.querySelector('.frame-sidebar-menu')) {
    throw new Error('QQ Mail inbox is not loaded; log in to wx.mail.qq.com first and retry');
  }
}

const FOLDER_ALIASES = {
  inbox: '收件箱',
  vip: '重要联系人',
  starred: '星标邮件',
  group: '群邮件',
  sent: '已发送',
  drafts: '草稿箱',
  trash: '已删除',
  deleted: '已删除',
  spam: '垃圾箱',
  junk: '垃圾箱',
};

function sidebarFolders() {
  const skip = new Set(['草稿', '我的文件夹', '应用', '文件云盘', '文件', '中转站', '发票', '附件管理', '通讯录', '日历', '记事本', '每日悦读']);
  return [...document.querySelectorAll('.frame-sidebar-menu')]
    .map((el) => {
      const raw = el.innerText.replace(/\s+/g, ' ').trim();
      const match = raw.match(/^(.*?)(?:\s+(\d+))?$/);
      const name = (match?.[1] || raw).trim();
      const unread = match?.[2] ? Number(match[2]) : undefined;
      return { el, name, unread, active: el.classList.contains('sidebar-menu-active') };
    })
    .filter((f) => f.name && !skip.has(f.name) && !f.name.startsWith('发票'));
}

function parseListItem(el) {
  const id = el.getAttribute('data-mailid') || '';
  const nicks = [...el.querySelectorAll('.cmp-account-nick')].map((n) => n.textContent.trim()).filter(Boolean);
  const senders = nicks.length ? nicks.join(', ') : (el.querySelector('.senders-list')?.innerText?.replace(/\s+/g, ' ').trim() || '');
  const subject = el.querySelector('.mail-subject')?.textContent?.trim() || '';
  const snippet = el.querySelector('.mail-digest')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 200) || '';
  const time = el.querySelector('.mail-time')?.textContent?.trim() || '';
  const iconHtml = el.querySelector('.xmail-cmp-mail-icon')?.innerHTML || '';
  const unread = /Unread_fill/i.test(iconHtml);
  const countText = el.querySelector('[class*=session-count], [class*=thread-count], [class*=mail-count]')?.textContent?.trim();
  const threadCount = countText && /^\d+$/.test(countText) ? Number(countText) : undefined;
  return {
    id,
    senders,
    subject,
    snippet,
    time,
    unread,
    ...(threadCount && threadCount > 1 && { thread_count: threadCount }),
  };
}

function collectVisibleEmails({ unreadOnly = false, limit = 20 } = {}) {
  const cap = Math.max(1, Math.min(Number(limit) || 20, 100));
  const items = [...document.querySelectorAll('.mail-list-page-item')]
    .filter((el) => !(el.getAttribute('data-mailid') || '').startsWith('CAD000_'))
    .map(parseListItem)
    .filter((m) => m.id && (!unreadOnly || m.unread));
  return items.slice(0, cap);
}

function extractShadowText(root) {
  return [...root.childNodes]
    .filter((n) => n.nodeName !== 'STYLE' && n.nodeName !== 'SCRIPT')
    .map((n) => (n.nodeType === 1 ? (n.innerText || n.textContent || '') : (n.textContent || '')))
    .join('\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseMessageBlock(container) {
  const basic = container.querySelector('.mail-detail-basic');
  const nicks = [...(basic?.querySelectorAll('.cmp-account-nick') || [])].map((n) => n.textContent.trim()).filter(Boolean);
  const headerText = basic?.innerText?.replace(/\s+/g, ' ').trim() || '';
  const timeMatch = headerText.match(/\d{4}年\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}/);
  const host = [...container.querySelectorAll('.mail-detail-content *')].find((el) => el.shadowRoot);
  const body = host
    ? extractShadowText(host.shadowRoot)
    : (container.querySelector('.mail-detail-content')?.innerText?.trim() || '');
  const attachments = [...container.querySelectorAll('[class*=attach-name], [class*=attachment-name]')]
    .map((a) => a.textContent.trim())
    .filter(Boolean);
  return {
    ...(nicks[0] && { from: nicks[0] }),
    header: headerText,
    ...(timeMatch && { time: timeMatch[0] }),
    body: body.slice(0, 8000),
    ...(attachments.length && { attachments }),
  };
}

/**
 * List emails in a QQ Mail folder (defaults to Inbox, or the current folder). Returns each email's id (for get_email), senders, subject, snippet, time and unread flag, plus the available folders.
 * @pattern https://wx.mail.qq.com/*
 * @param {{ folder?: string, unread_only?: boolean, limit?: number }} [options]
 * @param {string} [options.folder] - Folder name such as "inbox", "sent", "drafts", "starred", "spam", "trash", "收件箱", or any custom folder name
 * @param {boolean} [options.unread_only=false] - Only return unread emails
 * @param {number} [options.limit=20] - Maximum number of emails to return (up to 100)
 */
export async function list_emails({ folder = '', unread_only = false, limit = 20 } = {}) {
  ensureLoggedIn();
  const folders = sidebarFolders();
  const wanted = FOLDER_ALIASES[folder.trim().toLowerCase()] || folder.trim();
  const target = wanted
    ? folders.find((f) => f.name === wanted) || folders.find((f) => f.name.toLowerCase().includes(wanted.toLowerCase()))
    : folders.find((f) => f.active) || folders.find((f) => f.name === '收件箱');

  if (wanted && !target) {
    throw new Error(`Unknown folder "${folder}"; available: ${folders.map((f) => f.name).join(', ')}`);
  }

  const inReaderOrCompose = Boolean(document.querySelector('.mail-list-page-reader') || location.hash.startsWith('#/compose') || location.hash.startsWith('#/search'));
  if (target && (!target.active || inReaderOrCompose)) {
    const prevFirst = document.querySelector('.mail-list-page-item')?.getAttribute('data-mailid') || '';
    target.el.click();
    await waitFor(() => {
      if (document.querySelector('.mail-list-page-reader')) return false;
      const items = document.querySelectorAll('.mail-list-page-item');
      if (!items.length) return false;
      return inReaderOrCompose || !target.active ? items[0].getAttribute('data-mailid') !== prevFirst || true : true;
    }, 6000);
    await sleep(600);
  }

  const emails = collectVisibleEmails({ unreadOnly: unread_only, limit });
  return {
    folder: target?.name || '收件箱',
    folders: folders.map(({ name, unread }) => ({ name, ...(unread != null && { unread }) })),
    count: emails.length,
    emails,
  };
}

/**
 * Search emails on QQ Mail by keyword and return matching items with their ids (for get_email), senders, subjects, snippets and times.
 * @pattern https://wx.mail.qq.com/*
 * @param {{ query: string, limit?: number }} options
 * @param {string} options.query - Search keywords (sender, subject, or body text)
 * @param {number} [options.limit=20] - Maximum number of results to return (up to 100)
 */
export async function search_emails({ query, limit = 20 } = {}) {
  ensureLoggedIn();
  const q = String(query || '').trim();
  if (!q) throw new Error('query is required');

  let input = document.querySelector('input.filter-input');
  if (!input) {
    const trigger = document.querySelector('.mail-lazy-search-wrap');
    if (!trigger) throw new Error('Could not find the QQ Mail search bar on this page');
    trigger.click();
    input = await waitFor(() => document.querySelector('input.filter-input'), 4000);
    if (!input) throw new Error('Search input did not open');
  }

  const prevHash = location.hash;
  setInputValue(input, q);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));

  await waitFor(() => location.hash !== prevHash && location.hash.startsWith('#/search'), 5000);
  await waitFor(() => document.querySelector('.mail-list-page-item') || /没有找到|暂无/.test(document.body.innerText), 6000);
  await sleep(800);

  const emails = collectVisibleEmails({ limit });
  return {
    query: q,
    count: emails.length,
    emails,
  };
}

/**
 * Read an email or conversation thread on QQ Mail: subject, headers, and full plain-text bodies extracted from Shadow DOM. Defaults to the email already open; pass id (data-mailid from list_emails/search_emails, or a subject/sender substring) to open one from the current list.
 * @pattern https://wx.mail.qq.com/*
 * @param {{ id?: string, expand_thread?: boolean }} [options]
 * @param {string} [options.id] - Email data-mailid from list_emails/search_emails, or a subject/sender substring visible in the current list
 * @param {boolean} [options.expand_thread=true] - Expand folded messages when the email is a multi-message thread
 */
export async function get_email({ id = '', expand_thread = true } = {}) {
  ensureLoggedIn();
  const targetKey = String(id || '').trim();

  if (targetKey) {
    if (document.querySelector('.mail-list-page-reader')) {
      const backText = [...document.querySelectorAll('.ui-btn-text')].find((el) => el.textContent.trim() === '返回');
      const backBtn = backText?.closest('.xmail-ui-btn') || backText;
      if (backBtn) {
        backBtn.click();
        await waitFor(() => !document.querySelector('.mail-list-page-reader') && document.querySelector('.mail-list-page-item'), 5000);
      }
    }

    const items = [...document.querySelectorAll('.mail-list-page-item')];
    const row =
      items.find((el) => el.getAttribute('data-mailid') === targetKey) ||
      items.find((el) => el.innerText.toLowerCase().includes(targetKey.toLowerCase()));
    if (!row) {
      throw new Error(`Email "${targetKey}" not found in the current list; call list_emails or search_emails first`);
    }
    row.click();
    await waitFor(() => document.querySelector('.mail-list-page-reader .mail-detail-subject'), 6000);
    await sleep(600);
  }

  const reader = document.querySelector('.mail-list-page-reader');
  if (!reader) {
    throw new Error('No email is currently open; pass an id from list_emails or search_emails');
  }

  const subject = (reader.querySelector('.mail-subject-text') || reader.querySelector('.mail-detail-subject'))?.innerText?.trim() || '';
  const subMails = [...reader.querySelectorAll('.mail-detail-session-sub-mail')];

  if (subMails.length > 0) {
    if (expand_thread) {
      for (const sub of subMails) {
        if (sub.classList.contains('session-sub-mail-fold')) {
          const trigger = sub.querySelector('.sub-mail-fold-range');
          if (trigger) {
            trigger.click();
            await waitFor(() => sub.classList.contains('session-sub-mail-expand') && [...sub.querySelectorAll('.mail-detail-content *')].some((el) => el.shadowRoot), 4000);
          }
        }
      }
    }
    const messages = subMails.map((sub) => ({
      expanded: sub.classList.contains('session-sub-mail-expand'),
      ...parseMessageBlock(sub),
    }));
    return { subject, message_count: messages.length, messages };
  }

  await waitFor(() => [...reader.querySelectorAll('.mail-detail-content *')].some((el) => el.shadowRoot) || reader.querySelector('.mail-detail-content')?.innerText?.trim(), 5000);
  const msg = parseMessageBlock(reader);
  return { subject, message_count: 1, messages: [msg] };
}

/**
 * Open QQ Mail's compose form and fill in recipients, optional CC, subject and body. Stops before sending so the user can review and click Send.
 * @pattern https://wx.mail.qq.com/*
 * @param {{ to?: string, cc?: string, subject?: string, body?: string }} [options]
 * @param {string} [options.to] - Recipient email address(es), comma-separated
 * @param {string} [options.cc] - CC email address(es), comma-separated
 * @param {string} [options.subject] - Email subject line
 * @param {string} [options.body] - Plain-text email body
 */
export async function draft_email({ to = '', cc = '', subject = '', body = '' } = {}) {
  ensureLoggedIn();
  if (!location.hash.startsWith('#/compose')) {
    const composeBtn = document.querySelector('.frame-sidebar-compose-btn');
    if (!composeBtn) throw new Error('Could not find the compose button on QQ Mail');
    composeBtn.click();
  }

  const subjectInput = await waitFor(() => document.querySelector('input.subject-input'), 6000);
  if (!subjectInput) throw new Error('Compose form did not load');

  const fillRecipients = async (editorEl, raw) => {
    const addrs = String(raw).split(/[,;，；\n]+/).map((s) => s.trim()).filter(Boolean);
    const input = editorEl?.querySelector('input.cmp-account-input');
    if (!input || !addrs.length) return false;
    for (const addr of addrs) {
      setInputValue(input, addr);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      await sleep(150);
    }
    input.blur();
    return true;
  };

  const filled = { to: false, cc: false, subject: false, body: false };

  if (to) {
    const editors = [...document.querySelectorAll('.xmail-cmp-accounts-editor.receiver-editor')];
    filled.to = await fillRecipients(editors[0], to);
  }

  if (cc) {
    let editors = [...document.querySelectorAll('.xmail-cmp-accounts-editor.receiver-editor')];
    if (editors.length < 2) {
      const ccBtn = [...document.querySelectorAll('.receiver-btns .xmail-ui-btn')].find((b) => b.innerText.trim() === '抄送');
      if (ccBtn) {
        mouseClick(ccBtn);
        await waitFor(() => document.querySelectorAll('.xmail-cmp-accounts-editor.receiver-editor').length >= 2, 3000);
        editors = [...document.querySelectorAll('.xmail-cmp-accounts-editor.receiver-editor')];
      }
    }
    filled.cc = await fillRecipients(editors[1], cc);
  }

  if (subject) {
    setInputValue(subjectInput, String(subject));
    filled.subject = true;
  }

  if (body) {
    const editor = document.querySelector('div.mail-content-editor-inner[contenteditable="true"]');
    if (editor) {
      editor.focus();
      editor.innerHTML = '';
      for (const line of String(body).split('\n')) {
        const div = document.createElement('div');
        if (line) div.textContent = line;
        else div.appendChild(document.createElement('br'));
        editor.appendChild(div);
      }
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(body) }));
      filled.body = true;
    }
  }

  return {
    drafted: true,
    sent: false,
    filled,
    note: 'Draft filled in QQ Mail compose view; review and click 发送 to send.',
  };
}
