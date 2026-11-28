/**
 * @module Zhihu Tools
 * @description Search Zhihu questions and articles, read questions, answers and Zhuanlan articles as structured data, and draft answers and comments for the user to publish
 * @icon 知
 * @author Browser for AI Agent
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Re-checks on DOM mutations so waiting works reliably even in throttled background tabs.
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

function text(el) {
  return (el?.textContent || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCount(raw) {
  const m = String(raw || '')
    .replace(/,/g, '')
    .match(/(\d+(?:\.\d+)?)\s*(万)?/);
  if (!m) return 0;
  return Math.round(Number(m[1]) * (m[2] ? 10000 : 1));
}

// Zhihu embeds raw <img> markup inside <noscript> elements within .RichText; strip them before reading text.
function richText(el) {
  if (!el) return '';
  const clone = el.cloneNode(true);
  clone.querySelectorAll('noscript, script, style').forEach((n) => n.remove());
  for (const br of clone.querySelectorAll('br')) br.replaceWith('\n');
  for (const block of clone.querySelectorAll('p, li, h1, h2, h3, h4, blockquote, pre')) {
    block.append('\n');
  }
  return (clone.textContent || '')
    .replace(/\u200b/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inlineMarkdown(s) {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  out = out.replace(/\*([^*]+)\*/g, '<i>$1</i>');
  return out;
}

// Converts common Markdown blocks to clean HTML that Zhihu's Draft.js editor maps to native blocks.
function markdownToHtml(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trim().startsWith('```')) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      html.push(`<pre>${escapeHtml(code.join('\n'))}</pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length === 1 ? 2 : heading[1].length;
      html.push(`<h${level}>${inlineMarkdown(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^\s*[-*]\s+/, '').trim())}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, '').trim())}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(inlineMarkdown(lines[i].replace(/^\s*>\s?/, '').trim()));
        i++;
      }
      html.push(`<blockquote>${quote.join('<br/>')}</blockquote>`);
      continue;
    }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i])
    ) {
      para.push(inlineMarkdown(lines[i].trim()));
      i++;
    }
    html.push(`<p>${para.join('<br/>')}</p>`);
  }
  return html.join('');
}

function questionIdFromPath() {
  return location.pathname.match(/\/question\/(\d+)/)?.[1] || '';
}

function parseAnswerItem(item, qid, maxChars) {
  let zop = {};
  try {
    zop = JSON.parse(item.getAttribute('data-zop') || '{}');
  } catch {}
  const metaUrl = item.querySelector('meta[itemprop="url"]')?.getAttribute('content') || '';
  const id = String(zop.itemId || metaUrl.match(/\/answer\/(\d+)/)?.[1] || '');
  const full = richText(item.querySelector('.RichContent-inner .RichText, .RichText'));
  const truncated = maxChars > 0 && full.length > maxChars;
  const commentBtn = [...item.querySelectorAll('button')].find((b) => /评论/.test(b.textContent));
  return {
    id,
    url: id && qid ? `${location.origin}/question/${qid}/answer/${id}` : metaUrl,
    author: zop.authorName || text(item.querySelector('.AuthorInfo-name')),
    headline: text(item.querySelector('.AuthorInfo-badgeText')),
    votes: parseCount(text(item.querySelector('.VoteButton--up'))),
    comments: parseCount(text(commentBtn)),
    time: text(item.querySelector('.ContentItem-time')),
    text: truncated ? full.slice(0, maxChars) : full,
    ...(truncated && { truncated: true }),
  };
}

/**
 * Search Zhihu for questions and articles using the logged-in session. Returns deduplicated results with type, id, title, url, excerpt, author, vote count and comment count
 * @pattern https://www.zhihu.com/*
 * @param {{ query: string, type?: string, limit?: number }} options
 * @param {string} options.query - Search keywords
 * @param {string} [options.type='all'] - Filter results to 'question', 'article', or 'all'
 * @param {number} [options.limit=10] - Maximum number of results to return (up to 20)
 */
export async function search_zhihu({ query, type = 'all', limit = 10 } = {}) {
  if (!query || !String(query).trim()) throw new Error('query is required');
  const max = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const url = `/api/v4/search_v3?t=general&q=${encodeURIComponent(query)}&correction=1&offset=0&limit=20`;
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`Zhihu search failed: ${res.status}`);
  const data = await res.json();

  const seen = new Set();
  const results = [];
  for (const entry of data.data || []) {
    const obj = entry.object;
    if (!obj) continue;
    const isArticle = obj.type === 'article';
    const qObj = obj.question || (obj.type === 'question' ? obj : null);
    if (!isArticle && !qObj) continue;

    const itemType = isArticle ? 'article' : 'question';
    if (type !== 'all' && itemType !== type) continue;

    const id = String(isArticle ? obj.id : qObj.id);
    const key = `${itemType}:${id}`;
    if (!id || seen.has(key)) continue;
    seen.add(key);

    results.push({
      type: itemType,
      id,
      title: stripTags(isArticle ? obj.title : qObj.name || qObj.title),
      url: isArticle ? `https://zhuanlan.zhihu.com/p/${id}` : `https://www.zhihu.com/question/${id}`,
      excerpt: stripTags(obj.excerpt || obj.content || '').slice(0, 220),
      author: obj.author?.name || '',
      votes: Number(obj.voteup_count) || 0,
      comments: Number(obj.comment_count) || 0,
    });
    if (results.length >= max) break;
  }
  return { query, count: results.length, results };
}

/**
 * Read the current Zhihu question page: title, detail, topics, follower/answer counts, and rendered answers with clean text (stripped of raw noscript image tags), author, votes, comments and timestamps
 * @pattern https://www.zhihu.com/question/*
 * @param {{ limit?: number, max_chars?: number }} options
 * @param {number} [options.limit=10] - Maximum number of rendered answers to return
 * @param {number} [options.max_chars=1500] - Maximum characters per answer text (0 for full text)
 */
export function get_question({ limit = 10, max_chars = 1500 } = {}) {
  const qid = questionIdFromPath();
  if (!qid) throw new Error('Not a Zhihu question page; open https://www.zhihu.com/question/<id>');

  const root = document.querySelector('.QuestionPage') || document;
  const meta = (prop) =>
    (root.querySelector(`:scope > meta[itemprop="${prop}"]`) || root.querySelector(`meta[itemprop="${prop}"]`))?.getAttribute('content') || '';
  const title = meta('name') || text(document.querySelector('h1.QuestionHeader-title, h1'));
  if (!title) throw new Error('Could not find question title on this page');

  const keywords = meta('keywords');
  const topics = keywords
    ? keywords.split(',').map((s) => s.trim()).filter(Boolean)
    : [...document.querySelectorAll('a[href*="/topic/"]')].map(text).filter(Boolean);
  const answerCount = Number(meta('answerCount')) || parseCount(text(document.querySelector('.List-headerText')));
  const followerCount = Number(meta('zhihu:followerCount')) || 0;
  const detail = richText(document.querySelector('.QuestionRichText--expandable, .QuestionRichText')).replace(/显示全部\s*$/, '').trim();

  const max = Math.max(Number(limit) || 10, 0);
  const items = [...document.querySelectorAll('.AnswerItem')].slice(0, max);
  const answers = items.map((item) => parseAnswerItem(item, qid, Number(max_chars) || 0));

  return {
    question_id: qid,
    title,
    url: `${location.origin}/question/${qid}`,
    detail: detail.slice(0, 600),
    topics,
    answer_count: answerCount,
    follower_count: followerCount,
    count: answers.length,
    answers,
  };
}

/**
 * Read the current Zhihu Zhuanlan (专栏) article: title, author, publish time, vote/comment counts and clean text body
 * @pattern https://zhuanlan.zhihu.com/p/*
 * @param {{ max_chars?: number }} options
 * @param {number} [options.max_chars=12000] - Maximum characters of article body to return (0 for full text)
 */
export function get_article({ max_chars = 12000 } = {}) {
  const id = location.pathname.match(/\/p\/(\d+)/)?.[1] || '';
  if (!id) throw new Error('Not a Zhihu Zhuanlan article page; open https://zhuanlan.zhihu.com/p/<id>');

  const title = text(document.querySelector('h1.Post-Title, h1'));
  if (!title) throw new Error('Could not find article title on this page');

  const full = richText(document.querySelector('.Post-RichText, .RichText'));
  const limit = Number(max_chars) || 0;
  const truncated = limit > 0 && full.length > limit;
  const commentBtn = [...document.querySelectorAll('button')].find((b) => /评论/.test(b.textContent));

  return {
    article_id: id,
    title,
    url: `${location.origin}/p/${id}`,
    author: text(document.querySelector('.AuthorInfo-name')),
    time: text(document.querySelector('.ContentItem-time')),
    votes: parseCount(text(document.querySelector('.VoteButton--up'))),
    comments: parseCount(text(commentBtn)),
    text: truncated ? full.slice(0, limit) : full,
    ...(truncated && { truncated: true }),
  };
}

/**
 * Open the answer editor on the current Zhihu question page and fill in a draft answer (converting Markdown to rich blocks by default). Stops before publishing; the user reviews the draft and clicks "发布回答"
 * @pattern https://www.zhihu.com/question/*
 * @param {{ content: string, format?: string, clear?: boolean }} options
 * @param {string} options.content - Answer body in Markdown (default), HTML, or plain text
 * @param {string} [options.format='markdown'] - Input format: 'markdown', 'html', or 'text'
 * @param {boolean} [options.clear=false] - Replace any existing text in the editor instead of appending
 */
export async function draft_answer({ content, format = 'markdown', clear = false } = {}) {
  const qid = questionIdFromPath();
  if (!qid) throw new Error('Not a Zhihu question page; open https://www.zhihu.com/question/<id>');
  if (!content || !String(content).trim()) throw new Error('content is required');

  const findEditor = () =>
    document.querySelector('.AnswerForm .public-DraftEditor-content, .AnswerForm [contenteditable="true"]');

  let editor = findEditor();
  if (!editor) {
    const writeBtn = [...document.querySelectorAll('button')].find((b) => /写回答/.test(b.textContent));
    if (!writeBtn) {
      throw new Error('No "写回答" button found; log in to Zhihu, or check if you already answered this question');
    }
    writeBtn.click();
    editor = await waitFor(findEditor, 8000);
    if (!editor) throw new Error('Answer editor did not open');
  }

  editor.click();
  editor.focus();
  if (clear && editor.textContent.trim()) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('delete');
    await sleep(150);
  }

  const dt = new DataTransfer();
  if (format === 'html') {
    dt.setData('text/html', content);
    dt.setData('text/plain', stripTags(content));
  } else if (format === 'text') {
    dt.setData('text/plain', content);
  } else {
    dt.setData('text/html', markdownToHtml(content));
    dt.setData('text/plain', content);
  }
  editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await sleep(400);

  // Sync Draft.js internal dirty state so Zhihu enables the "发布回答" button even in background tabs.
  const endRange = document.createRange();
  endRange.selectNodeContents(editor);
  endRange.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(endRange);
  document.execCommand('insertText', false, ' ');
  await sleep(300);

  editor.scrollIntoView({ block: 'center' });
  const pubBtn = [...document.querySelectorAll('button')].find((b) => /发布回答/.test(b.textContent));
  const blocks = editor.querySelectorAll('[data-block="true"]').length;
  return {
    status: 'ready_to_publish',
    question_id: qid,
    block_count: blocks,
    content_chars: text(editor).length,
    publish_enabled: pubBtn ? !pubBtn.disabled : false,
  };
}

/**
 * Open the comment box for an answer on the current Zhihu question page and fill in a draft comment. Stops before posting; the user reviews the text and clicks "发布"
 * @pattern https://www.zhihu.com/question/*
 * @param {{ content: string, answer_id?: string }} options
 * @param {string} options.content - Comment text (plain text; URLs are auto-linked by Zhihu)
 * @param {string} [options.answer_id] - Target answer ID; defaults to the first answer shown on the page
 */
export async function draft_comment({ content, answer_id } = {}) {
  if (!content || !String(content).trim()) throw new Error('content is required');

  const items = [...document.querySelectorAll('.AnswerItem')];
  if (!items.length) throw new Error('No answer found on this page');

  const item = answer_id
    ? items.find((el) => {
        try {
          return String(JSON.parse(el.getAttribute('data-zop') || '{}').itemId) === String(answer_id);
        } catch {
          return false;
        }
      })
    : items[0];
  if (!item) throw new Error(`Answer ${answer_id} is not rendered on this page`);

  let resolvedId = String(answer_id || '');
  if (!resolvedId) {
    try {
      resolvedId = String(JSON.parse(item.getAttribute('data-zop') || '{}').itemId || '');
    } catch {}
  }

  const findCommentEditor = () =>
    document.querySelector(
      '.Comments-container [contenteditable="true"], .CommentEditorV2 [contenteditable="true"], [role="dialog"] [contenteditable="true"]',
    );

  let editor = findCommentEditor();
  if (!editor) {
    const commentBtn = [...item.querySelectorAll('button')].find((b) => /评论/.test(b.textContent));
    if (!commentBtn) throw new Error('Could not find comment button on target answer');
    commentBtn.click();
    editor = await waitFor(findCommentEditor, 8000);
    if (!editor) throw new Error('Comment editor did not open; are you logged in to Zhihu?');
  }

  editor.click();
  editor.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', content);
  editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await sleep(300);
  editor.scrollIntoView({ block: 'center' });

  return {
    status: 'ready_to_post',
    answer_id: resolvedId,
    content: text(editor),
  };
}
