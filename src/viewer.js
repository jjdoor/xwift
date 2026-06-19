/*
 * Xwift — viewer page.
 *
 * Owns the UI: takes XML (from a dropped/opened file, a paste, or a page the
 * background script handed off), parses it in a Worker so the tab never freezes,
 * then renders a lazily-expanded syntax-highlighted tree, a formatted/minified
 * source view, and a clickable list of well-formedness errors. The parse tree
 * comes from the Worker; (re)formatting runs here on the main thread because the
 * core is already loaded for it.
 */

'use strict';

const api = globalThis.browser || globalThis.chrome;
const $ = (sel) => document.querySelector(sel);

const AUTO_EXPAND_DEPTH = 3;

const state = {
  tree: null,
  errors: [],
  view: 'tree',
  indent: '2',
  minify: false,
  name: '',
};

// ---------------------------------------------------------------------------
// Worker plumbing
// ---------------------------------------------------------------------------

let worker = null;
let nextJob = 1;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker('worker.js');
  worker.onmessage = (e) => {
    const msg = e.data || {};
    const resolve = pending.get(msg.id);
    if (resolve) { pending.delete(msg.id); resolve(msg); }
  };
  worker.onerror = () => {
    for (const [, resolve] of pending) resolve({ ok: false, error: 'worker crashed while parsing' });
    pending.clear();
  };
  return worker;
}

function parseInWorker(text) {
  return new Promise((resolve) => {
    const id = nextJob++;
    pending.set(id, resolve);
    getWorker().postMessage({ id, text });
  });
}

// ---------------------------------------------------------------------------
// Boot — figure out where the XML comes from
// ---------------------------------------------------------------------------

async function boot() {
  await loadPrefs();
  wireToolbar();
  wireDropZone();

  const params = new URLSearchParams(location.search);
  if (params.get('src') === 'session') {
    const id = params.get('id');
    try {
      const got = await api.storage.session.get(id);
      const payload = got[id];
      api.storage.session.remove(id);
      if (payload && typeof payload.xml === 'string') {
        if (payload.name) { state.name = payload.name; document.title = payload.name + ' — Xwift'; }
        await load(payload.xml);
        return;
      }
    } catch (e) { /* fall through to empty state */ }
  }
  // Only show the empty state if nothing was loaded while boot was awaiting.
  if (!state.tree) showEmpty();
}

async function loadPrefs() {
  try {
    const p = await api.storage.local.get(['indent', 'view']);
    if (p.indent) state.indent = p.indent;
    if (p.view === 'tree' || p.view === 'source') state.view = p.view;
  } catch (e) { /* defaults are fine */ }
  $('#indent').value = state.indent;
}

function savePrefs() {
  try { api.storage.local.set({ indent: state.indent, view: state.view }); } catch (e) { /* best effort */ }
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

async function load(text) {
  $('#empty').hidden = true;
  setStats('Parsing…');
  const res = await parseInWorker(text);
  if (!res.ok) {
    setStats('');
    renderErrors([{ message: res.error || 'failed to parse', line: 1, col: 1 }]);
    return;
  }
  state.tree = res.tree;
  state.errors = res.errors || [];
  renderErrors(state.errors);
  renderStats();
  showView();
}

function readFile(file) {
  if (!file) return;
  state.name = file.name;
  document.title = file.name + ' — Xwift';
  const reader = new FileReader();
  reader.onload = () => load(String(reader.result || ''));
  reader.onerror = () => renderErrors([{ message: 'could not read file', line: 1, col: 1 }]);
  reader.readAsText(file);
}

// ---------------------------------------------------------------------------
// View visibility
// ---------------------------------------------------------------------------

function showView() {
  const hasTree = !!state.tree;
  $('#empty').hidden = hasTree;
  $('#tree').hidden = !(hasTree && state.view === 'tree');
  $('#source').hidden = !(hasTree && state.view === 'source');
  $('#tree-tools').hidden = state.view !== 'tree';
  $('#source-tools').hidden = state.view !== 'source';
  for (const b of document.querySelectorAll('#view-toggle button')) {
    b.classList.toggle('on', b.dataset.view === state.view);
  }
  if (!hasTree) return;
  if (state.view === 'tree') renderTree(AUTO_EXPAND_DEPTH);
  else renderSource();
}

function setView(view) {
  if (view !== 'tree' && view !== 'source') return;
  state.view = view;
  savePrefs();
  showView();
}

// ---------------------------------------------------------------------------
// Stats + errors
// ---------------------------------------------------------------------------

function setStats(t) { $('#stats').textContent = t; }

function renderStats() {
  const { elements, depth } = countNodes(state.tree);
  const errN = state.errors.length;
  const parts = [`${elements.toLocaleString()} element${elements === 1 ? '' : 's'}`];
  if (depth) parts.push(`depth ${depth}`);
  parts.push(errN ? `${errN} error${errN > 1 ? 's' : ''}` : 'well-formed');
  setStats(parts.join(' · '));
}

function countNodes(doc) {
  // Iterative (explicit stack) so a deeply-nested tree can't overflow the stack.
  let elements = 0;
  let maxDepth = -1;
  if (doc) {
    const stack = [{ node: doc, d: -1 }];
    while (stack.length) {
      const { node, d } = stack.pop();
      if (node.type === 'element') { elements++; if (d > maxDepth) maxDepth = d; }
      const kids = node.children;
      if (kids) for (let i = 0; i < kids.length; i++) stack.push({ node: kids[i], d: d + 1 });
    }
  }
  return { elements, depth: maxDepth + 1 };
}

function renderErrors(errors) {
  const box = $('#errors');
  if (!errors || !errors.length) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.textContent = '';
  box.appendChild(elem('div', 'ehead', `${errors.length} well-formedness ${errors.length > 1 ? 'issues' : 'issue'}`));
  for (const e of errors) {
    const row = elem('div', 'erow');
    row.appendChild(elem('span', 'eloc', `Line ${e.line}:${e.col}`));
    row.appendChild(document.createTextNode(e.message));
    row.addEventListener('click', () => jumpToLine(e.line));
    box.appendChild(row);
  }
}

function jumpToLine(line) {
  if (state.view !== 'source') setView('source');
  const code = $('#code');
  const target = code.querySelector(`[data-line="${line}"]`);
  if (target) {
    code.querySelectorAll('.hi').forEach((n) => n.classList.remove('hi'));
    target.classList.add('hi');
    target.scrollIntoView({ block: 'center' });
  }
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function elem(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function span(cls, text) { return elem('span', cls, text); }
function rowWith(parts) {
  const row = elem('div', 'row');
  for (const p of parts) row.appendChild(typeof p === 'string' ? document.createTextNode(p) : p);
  return row;
}
function twistyLeaf() { return elem('span', 'twisty leaf', '▸'); }

// ---------------------------------------------------------------------------
// Tree view (lazy: children build on first expand)
// ---------------------------------------------------------------------------

function renderTree(expandDepth) {
  const root = $('#tree');
  root.textContent = '';
  if (!state.tree) return;
  try {
    for (const child of state.tree.children) root.appendChild(buildNode(child, 0, expandDepth));
  } catch (e) {
    root.textContent = '';
    setStats('document too large or deeply nested to render fully');
  }
}

function meaningfulChildren(node) {
  return (node.children || []).filter((k) => !(k.type === 'text' && k.value.trim() === ''));
}

function buildNode(node, depth, expandDepth) {
  const wrap = elem('div', 'node');

  switch (node.type) {
    case 'text': {
      const t = node.value.trim();
      if (t) wrap.appendChild(rowWith([twistyLeaf(), span('text', XmlCore.decodeEntities(t))]));
      return wrap;
    }
    case 'comment':
      wrap.appendChild(rowWith([twistyLeaf(), span('comment', `<!--${node.value}-->`)]));
      return wrap;
    case 'cdata':
      wrap.appendChild(rowWith([twistyLeaf(), span('cdata', `<![CDATA[${node.value}]]>`)]));
      return wrap;
    case 'pi':
      wrap.appendChild(rowWith([twistyLeaf(), span('pi', `<?${node.target}${node.value ? ' ' + node.value : ''}?>`)]));
      return wrap;
    case 'decl':
      wrap.appendChild(rowWith([twistyLeaf(), span('decl', `<?xml ${node.value.trim()}?>`)]));
      return wrap;
    case 'doctype':
      wrap.appendChild(rowWith([twistyLeaf(), span('doctype', `<!${node.value}>`)]));
      return wrap;
    case 'element':
      break;
    default:
      return wrap;
  }

  const kids = meaningfulChildren(node);
  const hasBlock = kids.some((k) => k.type === 'element' || k.type === 'comment' || k.type === 'pi');

  const open = [span('punct', '<'), span('tag', node.name)];
  for (const a of node.attrs) {
    open.push(document.createTextNode(' '));
    open.push(span('attr-name', a.name));
    open.push(span('punct', '='));
    open.push(span('attr-val', `"${XmlCore.decodeEntities(a.value)}"`));
  }

  if (kids.length === 0) {
    open.unshift(twistyLeaf());
    open.push(span('punct', '/>'));
    wrap.appendChild(rowWith(open));
    return wrap;
  }

  if (!hasBlock) {
    open.unshift(twistyLeaf());
    open.push(span('punct', '>'));
    for (const k of kids) {
      open.push(k.type === 'cdata'
        ? span('cdata', `<![CDATA[${k.value}]]>`)
        : span('text', XmlCore.decodeEntities(k.value.trim())));
    }
    open.push(span('punct', '</'), span('tag', node.name), span('punct', '>'));
    wrap.appendChild(rowWith(open));
    return wrap;
  }

  // Expandable element.
  const tw = elem('span', 'twisty');
  let expanded = depth < expandDepth;
  tw.textContent = expanded ? '▾' : '▸';
  const summary = span('collapsed-preview', `  …${kids.length} item${kids.length === 1 ? '' : 's'}`);
  summary.hidden = expanded;
  open.unshift(tw);
  open.push(span('punct', '>'), summary);
  const openRow = rowWith(open);
  wrap.appendChild(openRow);

  const childrenBox = elem('div', 'children' + (expanded ? '' : ' hidden'));
  const closeRow = rowWith([twistyLeaf(), span('punct', '</'), span('tag', node.name), span('punct', '>')]);
  closeRow.hidden = !expanded;

  let built = false;
  const buildChildren = () => {
    if (built) return;
    built = true;
    for (const k of kids) childrenBox.appendChild(buildNode(k, depth + 1, expandDepth));
  };
  if (expanded) buildChildren();
  wrap.appendChild(childrenBox);
  wrap.appendChild(closeRow);

  const toggle = () => {
    const willShow = childrenBox.classList.contains('hidden');
    if (willShow) buildChildren();
    childrenBox.classList.toggle('hidden');
    closeRow.hidden = !willShow;
    summary.hidden = willShow;
    tw.textContent = willShow ? '▾' : '▸';
  };
  tw.addEventListener('click', toggle);
  openRow.addEventListener('click', (ev) => { if (ev.target.classList.contains('tag')) toggle(); });

  return wrap;
}

// ---------------------------------------------------------------------------
// Source view
// ---------------------------------------------------------------------------

function indentString() {
  return state.indent === 'tab' ? '\t' : ' '.repeat(parseInt(state.indent, 10) || 2);
}

function formattedText() {
  return XmlCore.serializeDocument(state.tree, { minify: state.minify, indent: indentString() });
}

function renderSource() {
  if (!state.tree) return;
  let text;
  try {
    text = formattedText();
  } catch (e) {
    setStats('document too large to format');
    return;
  }
  const code = $('#code');
  const gutter = $('#gutter');
  code.textContent = '';
  const lines = text.split('\n');
  gutter.textContent = lines.map((_, i) => i + 1).join('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = elem('span', null, lines[i] + (i < lines.length - 1 ? '\n' : ''));
    ln.dataset.line = String(i + 1);
    code.appendChild(ln);
  }
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

function wireToolbar() {
  document.querySelectorAll('#view-toggle button').forEach((b) => {
    b.addEventListener('click', () => setView(b.dataset.view));
  });
  $('#indent').addEventListener('change', (e) => {
    state.indent = e.target.value;
    savePrefs();
    if (state.view === 'source') renderSource();
  });
  $('#minify').addEventListener('change', (e) => {
    state.minify = e.target.checked;
    if (state.view === 'source') renderSource();
  });
  $('#expand-all').addEventListener('click', () => { if (state.tree) renderTree(Infinity); });
  $('#collapse-all').addEventListener('click', () => { if (state.tree) renderTree(0); });
  $('#copy').addEventListener('click', copyOut);
  $('#open').addEventListener('click', () => $('#file').click());
  $('#open2').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', (e) => readFile(e.target.files[0]));
  $('#paste-go').addEventListener('click', () => {
    const v = $('#paste').value;
    if (v.trim()) { state.name = 'pasted.xml'; load(v); }
  });
}

async function copyOut() {
  if (!state.tree) return;
  try {
    await navigator.clipboard.writeText(formattedText());
    flashCopy('Copied');
  } catch (e) {
    flashCopy('Copy failed');
  }
}

function flashCopy(msg) {
  const btn = $('#copy');
  const old = btn.dataset.label || btn.textContent;
  btn.dataset.label = old;
  btn.textContent = msg;
  setTimeout(() => { btn.textContent = btn.dataset.label; }, 1100);
}

// ---------------------------------------------------------------------------
// Empty / drop state
// ---------------------------------------------------------------------------

function showEmpty() {
  $('#empty').hidden = false;
  $('#tree').hidden = true;
  $('#source').hidden = true;
}

function wireDropZone() {
  const drop = $('#drop');
  const stage = $('#stage');
  const over = (on) => drop && drop.classList.toggle('over', on);
  ['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); over(true); }));
  ['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); over(false); }));
  stage.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) readFile(file);
  });
}

boot();
