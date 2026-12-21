/**
 * @module Hunyuan 3D Tools
 * @description Inspect Tencent Hunyuan 3D Studio workspace state, configure high-poly or low-poly generation settings, open the multi-view uploader, draft text-to-3D prompts, and extract generated GLB/PLY model URLs on 3d.hunyuan.tencent.com
 * @icon 🧊
 * @author Browser for AI Agent
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanText(el) {
  return (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function findLeafByText(text, { exact = true } = {}) {
  const els = [...document.body.querySelectorAll('*')];
  return (
    els.find((el) => {
      if (el.children.length > 0) return false;
      const t = cleanText(el);
      return exact ? t === text : t.includes(text);
    }) || null
  );
}

function clickText(text, { exact = true, clickParent = false } = {}) {
  const el = findLeafByText(text, { exact });
  if (!el) return false;
  const target = clickParent && el.parentElement ? el.parentElement : el;
  target.click();
  return true;
}

function collectModelUrls() {
  const seen = new Set();
  const urls = [];
  const add = (url) => {
    if (!url || !url.startsWith('http') || seen.has(url)) return;
    if (/\.(glb|gltf|ply|obj|fbx|usdz)(\?|$)/i.test(url)) {
      seen.add(url);
      urls.push(url);
    }
  };
  for (const entry of performance.getEntriesByType('resource')) {
    add(entry.name);
  }
  for (const a of document.querySelectorAll('a[href]')) {
    add(a.href);
  }
  return urls;
}

function parseCredits() {
  const m = cleanText(document.body).match(/今日免费生成次数[：:]\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

function parseGeneratingStatus() {
  const nodes = [...document.body.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && /生成中|即将完成|排队中/.test(cleanText(el)),
  );
  if (nodes.length === 0) return { generating: false, statusText: null };
  const texts = [...new Set(nodes.map((n) => cleanText(n)))];
  return { generating: true, statusText: texts.join(' ') };
}

function parseMeshStats() {
  const bodyText = cleanText(document.body);
  const facesMatch = bodyText.match(/模型面数\s*([\d,]{4,})/);
  const vertsMatch = bodyText.match(/顶点数\s*([\d,]+)/);
  return {
    faces: facesMatch ? Number(facesMatch[1].replace(/,/g, '')) : null,
    vertices: vertsMatch ? Number(vertsMatch[1].replace(/,/g, '')) : null,
  };
}

/**
 * Inspect the current Tencent Hunyuan 3D Studio workspace state, including remaining daily free credits, generation status, mesh stats, and loaded 3D model URLs.
 * @pattern https://3d.hunyuan.tencent.com/*
 */
export function get_studio_state() {
  const loggedOut = Boolean(findLeafByText('登录后开启3D创作之旅', { exact: false }));
  const { generating, statusText } = parseGeneratingStatus();
  const modelUrls = collectModelUrls();
  const fileInputs = [...document.body.querySelectorAll('input[type="file"]')].map((input, index) => ({
    index,
    accept: input.accept || '',
    label: cleanText(input.closest('div'))?.slice(0, 40) || '',
  }));

  return {
    url: location.href,
    title: document.title,
    loggedIn: !loggedOut,
    remainingFreeCredits: parseCredits(),
    generating,
    statusText,
    meshStats: parseMeshStats(),
    fileInputCount: fileInputs.length,
    modelUrls,
  };
}

/**
 * Navigate from the Hunyuan 3D homepage or sidebar into a specific creation workspace (high-poly, low-poly, component split, UV unwrap, or texture painting).
 * @pattern https://3d.hunyuan.tencent.com/*
 * @param {{ workspace?: string }} options
 * @param {string} [options.workspace='high'] - Target workspace: 'high' (高模生成), 'low' (低模生成/低模拓扑), 'split' (组件拆分), 'uv' (UV展开/语义UV), or 'texture' (纹理绘制)
 */
export async function open_workspace({ workspace = 'high' } = {}) {
  const labels = {
    high: ['高模生成', '模型生成'],
    low: ['低模生成', '图生低模', '低模拓扑'],
    split: ['组件拆分'],
    uv: ['UV展开', '语义UV'],
    texture: ['纹理绘制'],
  };
  const candidates = labels[workspace];
  if (!candidates) {
    throw new Error(`Unknown workspace "${workspace}". Expected one of: ${Object.keys(labels).join(', ')}`);
  }

  let clickedLabel = null;
  for (const label of candidates) {
    if (clickText(label, { exact: true })) {
      clickedLabel = label;
      break;
    }
  }
  if (!clickedLabel) {
    throw new Error(`Could not find workspace button for "${workspace}" (${candidates.join(' / ')}) on current page.`);
  }

  await sleep(1200);
  return {
    workspace,
    clickedLabel,
    url: location.href,
  };
}

/**
 * Configure 3D model generation options on the Hunyuan 3D Studio creation panel (input mode, view mode, model version, face count, and PBR texture toggle) without starting generation.
 * @pattern https://3d.hunyuan.tencent.com/studio/*
 * @param {{ inputMode?: string, viewMode?: string, model?: string, faceCount?: string, texture?: boolean }} options
 * @param {string} [options.inputMode] - 'image' (图生3D) or 'text' (文生3D)
 * @param {string} [options.viewMode] - 'single' (单图) or 'multiview' (多视图) when inputMode is 'image'
 * @param {string} [options.model] - 'V3.6' or 'V3.6 flash'
 * @param {string} [options.faceCount] - '2M', '1.5M', '1M', '500k', or '50k'
 * @param {boolean} [options.texture] - Enable or disable PBR texture generation (纹理生成)
 */
export async function configure_generation({ inputMode, viewMode, model, faceCount, texture } = {}) {
  const applied = {};

  if (inputMode) {
    const label = inputMode === 'text' ? '文生3D' : inputMode === 'image' ? '图生3D' : null;
    if (!label) throw new Error('inputMode must be "image" or "text".');
    if (clickText(label, { exact: true })) {
      applied.inputMode = inputMode;
      await sleep(300);
    }
  }

  if (viewMode) {
    const label = viewMode === 'single' ? '单图' : viewMode === 'multiview' ? '多视图' : null;
    if (!label) throw new Error('viewMode must be "single" or "multiview".');
    if (clickText(label, { exact: true })) {
      applied.viewMode = viewMode;
      await sleep(300);
    }
  }

  if (model) {
    const exactMatch = model === 'V3.6' ? 'V3.6' : model === 'V3.6 flash' ? 'V3.6 flash' : null;
    if (!exactMatch) throw new Error('model must be "V3.6" or "V3.6 flash".');
    if (clickText(exactMatch, { exact: false, clickParent: true })) {
      applied.model = model;
      await sleep(250);
    }
  }

  if (faceCount) {
    const allowed = ['2M', '1.5M', '1M', '500k', '50k'];
    if (!allowed.includes(faceCount)) {
      throw new Error(`faceCount must be one of: ${allowed.join(', ')}`);
    }
    if (clickText(faceCount, { exact: true })) {
      applied.faceCount = faceCount;
      await sleep(250);
    }
  }

  if (typeof texture === 'boolean') {
    const labelEl = findLeafByText('纹理生成', { exact: false });
    const row = labelEl?.closest('div');
    const toggle =
      row?.querySelector('button[role="switch"], input[type="checkbox"], [role="switch"]') ||
      row?.parentElement?.querySelector('button[role="switch"], input[type="checkbox"], [role="switch"]');
    if (toggle) {
      const current =
        toggle.getAttribute('aria-checked') === 'true' ||
        toggle.checked === true ||
        toggle.className?.includes('checked');
      if (current !== texture) {
        toggle.click();
        await sleep(250);
      }
      applied.texture = texture;
    }
  }

  return { url: location.href, applied };
}

/**
 * Switch to Image-to-3D Multi-View mode, open the multi-view upload modal (添加多视图), and return the ordered file input slots (front, back, left, right, top, bottom, left45, right45) for attaching local images.
 * @pattern https://3d.hunyuan.tencent.com/studio/*
 */
export async function open_multiview_uploader() {
  clickText('图生3D', { exact: true });
  await sleep(300);
  clickText('多视图', { exact: true });
  await sleep(400);

  let inputs = [...document.body.querySelectorAll('input[type="file"]')];
  if (inputs.length < 2) {
    const opened = clickText('添加多视图', { exact: false, clickParent: true });
    if (!opened) {
      throw new Error('Could not find the "添加多视图" button on the current Hunyuan 3D Studio page.');
    }
    await sleep(800);
    inputs = [...document.body.querySelectorAll('input[type="file"]')];
  }

  const slots = inputs.map((input, index) => ({
    index,
    label: cleanText(input.closest('div'))?.slice(0, 40) || '',
    accept: input.accept || '',
  }));

  return {
    slotCount: slots.length,
    slots,
    hint: 'Use CDP DOM.querySelectorAll("input[type=file]") and DOM.setFileInputFiles to attach images to the matching slot indices.',
  };
}

/**
 * Switch to Text-to-3D mode and draft a prompt into the prompt textarea without clicking Generate.
 * @pattern https://3d.hunyuan.tencent.com/studio/*
 * @param {{ prompt: string }} options
 * @param {string} options.prompt - The 3D generation text prompt to draft
 */
export async function draft_text_prompt({ prompt } = {}) {
  if (!prompt || typeof prompt !== 'string') {
    throw new Error('prompt is required and must be a non-empty string.');
  }
  clickText('文生3D', { exact: true });
  await sleep(400);

  const textarea = document.body.querySelector('textarea');
  if (!textarea) {
    throw new Error('Could not find the Text-to-3D prompt textarea.');
  }

  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  textarea.focus();
  if (setter) {
    setter.call(textarea, prompt);
  } else {
    textarea.value = prompt;
  }
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.dispatchEvent(new Event('change', { bubbles: true }));

  return { drafted: true, length: prompt.length, value: textarea.value };
}

/**
 * Return all generated 3D model URLs (.glb, .ply, .obj, .fbx) loaded in the current Hunyuan 3D Studio session along with current generation status and mesh statistics.
 * @pattern https://3d.hunyuan.tencent.com/studio/*
 */
export function get_generated_models() {
  const { generating, statusText } = parseGeneratingStatus();
  const urls = collectModelUrls();
  const glbUrls = urls.filter((u) => /\.glb(\?|$)/i.test(u));
  const plyUrls = urls.filter((u) => /\.ply(\?|$)/i.test(u));

  return {
    generating,
    statusText,
    meshStats: parseMeshStats(),
    latestGlbUrl: glbUrls.at(-1) || null,
    glbUrls,
    plyUrls,
    allModelUrls: urls,
  };
}
