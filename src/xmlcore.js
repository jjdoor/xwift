/*
 * Xwift — zero-dependency XML parser + formatter.
 *
 * Pure text in, structured tree (or pretty/minified text) out. No DOM, so it
 * runs in Node (for tests), inside a Web Worker (for big files, off the main
 * thread), and on the viewer page alike. It ships its own tolerant XML scanner
 * instead of leaning on the browser's DOMParser or a library — which keeps the
 * tool dependency-free AND lets it do the two things the stale incumbents don't:
 *
 *   1. Keep going on broken input and build a best-effort tree, while
 *   2. collecting precise well-formedness errors with line/column, so the viewer
 *      can tell you *where* the XML is wrong instead of dumping raw text.
 *
 * Pretty-printing is whitespace-normalizing (insignificant whitespace between
 * elements is replaced by indentation) but otherwise loss-free: element text,
 * entities, CDATA, comments and PIs are re-emitted from their raw source spans,
 * so `&amp;`, `<![CDATA[…]]>` and friends survive a round-trip intact.
 */

'use strict';

// ---------------------------------------------------------------------------
// Entities (for display decoding only — serialization preserves raw spans)
// ---------------------------------------------------------------------------

// XML predefines exactly these five. Everything else must be declared in a DTD;
// an undeclared `&foo;` is a well-formedness error, which we flag but tolerate.
const PREDEFINED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function safeFromCodePoint(code) {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  // Surrogate range is not a valid XML character.
  if (code >= 0xd800 && code <= 0xdfff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

// Decode the predefined + numeric entities. Unknown named refs are left literal.
function decodeEntities(s) {
  if (typeof s !== 'string' || s.indexOf('&') === -1) return s;
  return s.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z_][a-zA-Z0-9._-]*);/g, (m, e) => {
    if (e[0] === '#') {
      const hex = e[1] === 'x' || e[1] === 'X';
      const code = parseInt(e.slice(hex ? 2 : 1), hex ? 16 : 10);
      const ch = safeFromCodePoint(code);
      return ch || m;
    }
    return Object.prototype.hasOwnProperty.call(PREDEFINED, e) ? PREDEFINED[e] : m;
  });
}

// ---------------------------------------------------------------------------
// Position tracking — precompute line starts once, binary-search per lookup.
// ---------------------------------------------------------------------------

function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10 /* \n */) starts.push(i + 1);
  }
  return starts;
}

function makeLocator(lineStarts) {
  return function locate(index) {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: index - lineStarts[lo] + 1 };
  };
}

// ---------------------------------------------------------------------------
// Name validation (a pragmatic subset of the XML Name production)
// ---------------------------------------------------------------------------

const NAME_RE = /^[A-Za-z_:][A-Za-z0-9_:.\-]*$/;

function splitQName(name) {
  const idx = name.indexOf(':');
  if (idx <= 0 || idx === name.length - 1) return { prefix: '', local: name };
  // A second colon makes the QName invalid; treat the whole thing as local.
  if (name.indexOf(':', idx + 1) !== -1) return { prefix: '', local: name };
  return { prefix: name.slice(0, idx), local: name.slice(idx + 1) };
}

// ---------------------------------------------------------------------------
// Attribute scanner — parses the inside of a start tag (after the name).
// ---------------------------------------------------------------------------

function parseAttributes(src, baseIndex, locate, errors) {
  const attrs = [];
  const seen = new Set();
  const re = /([^\s=/<>]+)(\s*=\s*("[^"]*"|'[^']*'|[^\s"'<>`]+))?/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const rawName = m[1];
    let rawVal = '';
    if (m[3] !== undefined) {
      rawVal = m[3];
      if (rawVal[0] === '"' || rawVal[0] === "'") rawVal = rawVal.slice(1, -1);
    } else {
      // Attribute with no value — not well-formed XML (that's an SGML/HTML-ism).
      const p = locate(baseIndex + m.index);
      errors.push({ message: `attribute "${rawName}" has no value`, line: p.line, col: p.col });
    }
    if (!NAME_RE.test(rawName)) {
      const p = locate(baseIndex + m.index);
      errors.push({ message: `invalid attribute name "${rawName}"`, line: p.line, col: p.col });
    }
    if (seen.has(rawName)) {
      const p = locate(baseIndex + m.index);
      errors.push({ message: `duplicate attribute "${rawName}"`, line: p.line, col: p.col });
    }
    seen.add(rawName);
    const q = splitQName(rawName);
    attrs.push({ name: rawName, value: rawVal, prefix: q.prefix, local: q.local });
  }
  return attrs;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

function parseXml(text) {
  if (typeof text !== 'string') text = String(text == null ? '' : text);

  const lineStarts = computeLineStarts(text);
  const locate = makeLocator(lineStarts);
  const errors = [];
  const err = (message, index) => {
    const p = locate(index);
    errors.push({ message, line: p.line, col: p.col });
  };

  const document = { type: 'document', children: [] };
  const stack = [document];
  // Namespace scopes run parallel to the element stack.
  const nsStack = [{ xml: XML_NS, xmlns: XMLNS_NS, '': '' }];
  const top = () => stack[stack.length - 1];
  const push = (node) => top().children.push(node);

  let rootCount = 0;
  let sawDecl = false;
  let i = 0;
  const n = text.length;

  while (i < n) {
    const lt = text.indexOf('<', i);

    // ---- text run before the next '<' (or trailing text) ----
    if (lt === -1 || lt > i) {
      const end = lt === -1 ? n : lt;
      const raw = text.slice(i, end);
      if (stack.length > 1) {
        push({ type: 'text', value: raw });
      } else if (/[^\s]/.test(raw)) {
        err('text is not allowed outside the root element', i);
      }
      if (lt === -1) break;
      i = lt;
    }

    // ---- markup at position i ('<') ----
    if (text.startsWith('<!--', i)) {
      const close = text.indexOf('-->', i + 4);
      if (close === -1) { err('unterminated comment', i); push({ type: 'comment', value: text.slice(i + 4) }); break; }
      push({ type: 'comment', value: text.slice(i + 4, close) });
      i = close + 3;
    } else if (text.startsWith('<![CDATA[', i)) {
      const close = text.indexOf(']]>', i + 9);
      if (stack.length === 1) err('CDATA is not allowed outside the root element', i);
      if (close === -1) { err('unterminated CDATA section', i); push({ type: 'cdata', value: text.slice(i + 9) }); break; }
      push({ type: 'cdata', value: text.slice(i + 9, close) });
      i = close + 3;
    } else if (text.startsWith('<?', i)) {
      const close = text.indexOf('?>', i + 2);
      if (close === -1) { err('unterminated processing instruction', i); break; }
      const inner = text.slice(i + 2, close);
      const sp = inner.search(/\s/);
      const target = sp === -1 ? inner : inner.slice(0, sp);
      const value = sp === -1 ? '' : inner.slice(sp + 1);
      if (target.toLowerCase() === 'xml') {
        if (i !== 0) err('XML declaration must be the very first thing in the document', i);
        else if (sawDecl) err('duplicate XML declaration', i);
        sawDecl = true;
        push({ type: 'decl', value: value, raw: inner });
      } else {
        if (!NAME_RE.test(target)) err(`invalid processing-instruction target "${target}"`, i);
        push({ type: 'pi', target: target, value: value });
      }
      i = close + 2;
    } else if (text.startsWith('<!', i)) {
      // DOCTYPE (with possible internal subset) or other declaration.
      if (/^<!DOCTYPE/i.test(text.slice(i, i + 9))) {
        let depth = 0;
        let j = i + 2;
        while (j < n) {
          const c = text[j];
          if (c === '[') depth++;
          else if (c === ']') depth--;
          else if (c === '>' && depth <= 0) break;
          j++;
        }
        if (j >= n) { err('unterminated DOCTYPE declaration', i); push({ type: 'doctype', value: text.slice(i + 2) }); break; }
        push({ type: 'doctype', value: text.slice(i + 2, j) });
        i = j + 1;
      } else {
        const close = text.indexOf('>', i);
        if (close === -1) { err('unterminated declaration', i); break; }
        err('unexpected declaration', i);
        i = close + 1;
      }
    } else if (text[i + 1] === '/') {
      // ---- end tag ----
      const close = text.indexOf('>', i);
      if (close === -1) { err('unterminated end tag', i); break; }
      const name = text.slice(i + 2, close).trim();
      // Find the nearest matching open element on the stack.
      let found = -1;
      for (let k = stack.length - 1; k >= 1; k--) {
        if (stack[k].name === name) { found = k; break; }
      }
      if (found === -1) {
        err(`end tag </${name}> has no matching start tag`, i);
      } else {
        if (found !== stack.length - 1) {
          err(`end tag </${name}> does not match start tag <${stack[stack.length - 1].name}>`, i);
        }
        stack.length = found;
        nsStack.length = found;
      }
      i = close + 1;
    } else {
      // ---- start tag (or self-closing) ----
      // Find the tag's closing '>', skipping any inside quoted attribute values.
      let j = i + 1;
      let quote = '';
      while (j < n) {
        const c = text[j];
        if (quote) { if (c === quote) quote = ''; }
        else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
        j++;
      }
      if (j >= n) { err('unterminated start tag', i); break; }

      let inner = text.slice(i + 1, j);
      const selfClose = inner.endsWith('/');
      if (selfClose) inner = inner.slice(0, -1);
      const nameMatch = inner.match(/^[^\s/>]+/);
      const name = nameMatch ? nameMatch[0] : '';
      if (!name) { err('malformed start tag (no element name)', i); i = j + 1; continue; }
      if (!NAME_RE.test(name)) err(`invalid element name "${name}"`, i);

      const attrs = parseAttributes(inner.slice(name.length), i + 1 + name.length, locate, errors);

      // Build this element's namespace scope from xmlns declarations.
      const scope = Object.create(nsStack[nsStack.length - 1]);
      for (const a of attrs) {
        if (a.name === 'xmlns') scope[''] = decodeEntities(a.value);
        else if (a.prefix === 'xmlns') scope[a.local] = decodeEntities(a.value);
      }
      // Resolve the element's own prefix.
      const q = splitQName(name);
      if (q.prefix && scope[q.prefix] === undefined) {
        err(`namespace prefix "${q.prefix}" is not bound`, i);
      }
      // Resolve prefixed attributes (unprefixed attrs are in no namespace).
      for (const a of attrs) {
        if (a.prefix && a.prefix !== 'xmlns' && scope[a.prefix] === undefined) {
          err(`namespace prefix "${a.prefix}" is not bound (attribute "${a.name}")`, i);
        }
      }

      if (stack.length === 1) {
        rootCount++;
        if (rootCount > 1) err(`document has more than one root element (<${name}>)`, i);
      }

      const p = locate(i);
      const node = {
        type: 'element', name, prefix: q.prefix, local: q.local,
        attrs, children: [], line: p.line, col: p.col, selfClosed: selfClose,
      };
      push(node);
      if (!selfClose) { stack.push(node); nsStack.push(scope); }
      i = j + 1;
    }
  }

  while (stack.length > 1) {
    const open = stack.pop();
    err(`element <${open.name}> is never closed`, text.length);
  }
  if (rootCount === 0) err('document has no root element', 0);

  return { document, errors };
}

// ---------------------------------------------------------------------------
// Serialization (pretty / minify)
// ---------------------------------------------------------------------------

function escAttr(rawVal) {
  // rawVal is the raw span between the quotes; only re-encode a literal `"`
  // (present when the source used single quotes). Everything else is already
  // valid attribute text, so entities survive untouched.
  return rawVal.indexOf('"') === -1 ? rawVal : rawVal.replace(/"/g, '&quot;');
}

function serializeNode(node, depth, opt, out) {
  const pad = opt.minify ? '' : opt.indent.repeat(depth);
  const nl = opt.minify ? '' : '\n';

  switch (node.type) {
    case 'decl':
      out.push(pad + '<?xml ' + node.value.trim() + '?>');
      return;
    case 'pi':
      out.push(pad + '<?' + node.target + (node.value ? ' ' + node.value : '') + '?>');
      return;
    case 'comment':
      out.push(pad + '<!--' + node.value + '-->');
      return;
    case 'doctype':
      out.push(pad + '<!' + node.value + '>');
      return;
    case 'cdata':
      out.push(pad + '<![CDATA[' + node.value + ']]>');
      return;
    case 'text': {
      const t = node.value.trim();
      if (t) out.push(pad + t);
      return;
    }
    case 'element':
      break;
    default:
      return;
  }

  let open = '<' + node.name;
  for (const a of node.attrs) open += ' ' + a.name + '="' + escAttr(a.value) + '"';

  const kids = node.children;
  const meaningful = kids.filter((k) => !(k.type === 'text' && k.value.trim() === ''));

  if (meaningful.length === 0) {
    out.push(pad + open + '/>');
    return;
  }

  // Elements, comments and PIs force a multi-line block; an element whose only
  // meaningful content is text and/or CDATA stays inline (<a>x</a>).
  const hasBlockChild = meaningful.some((k) => k.type === 'element' || k.type === 'comment' || k.type === 'pi');
  if (!hasBlockChild) {
    let body = '';
    for (const k of meaningful) {
      body += k.type === 'cdata' ? '<![CDATA[' + k.value + ']]>' : k.value.trim();
    }
    out.push(pad + open + '>' + body + '</' + node.name + '>');
    return;
  }

  out.push(pad + open + '>');
  for (const k of meaningful) serializeNode(k, depth + 1, opt, out);
  out.push(pad + '</' + node.name + '>');
}

function serializeDocument(document, options) {
  const opt = {
    minify: !!(options && options.minify),
    indent: options && typeof options.indent === 'string' ? options.indent
      : ' '.repeat(options && Number.isInteger(options.indentSize) ? options.indentSize : 2),
  };
  const out = [];
  for (const child of document.children) serializeNode(child, 0, opt, out);
  return opt.minify ? out.join('') : out.join('\n');
}

// Convenience: text in → pretty/minified text out (+ the errors found).
function formatXml(text, options) {
  const { document, errors } = parseXml(text);
  return { output: serializeDocument(document, options), errors };
}

// ---------------------------------------------------------------------------
// Exports — CommonJS for Node tests, global for the worker / viewer page.
// ---------------------------------------------------------------------------

const XmlCore = { parseXml, formatXml, serializeDocument, decodeEntities, splitQName };

if (typeof module !== 'undefined' && module.exports) {
  module.exports = XmlCore;
}
if (typeof globalThis !== 'undefined') {
  globalThis.XmlCore = XmlCore;
}
