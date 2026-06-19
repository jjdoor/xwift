'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { parseXml, formatXml, serializeDocument, decodeEntities, splitQName } = require('../src/xmlcore.js');

const fmt = (xml, opt) => formatXml(xml, opt).output;
const errs = (xml) => parseXml(xml).errors.map((e) => e.message);
const ok = (xml) => assert.deepStrictEqual(errs(xml), [], 'expected no errors for: ' + xml);

// ---------------------------------------------------------------------------
// Parsing — structure
// ---------------------------------------------------------------------------

test('parses a single element with text', () => {
  const { document } = parseXml('<a>hi</a>');
  const root = document.children[0];
  assert.strictEqual(root.type, 'element');
  assert.strictEqual(root.name, 'a');
  assert.strictEqual(root.children[0].type, 'text');
  assert.strictEqual(root.children[0].value, 'hi');
});

test('parses nested elements', () => {
  const { document } = parseXml('<a><b><c/></b></a>');
  const a = document.children[0];
  assert.strictEqual(a.children[0].name, 'b');
  assert.strictEqual(a.children[0].children[0].name, 'c');
  assert.strictEqual(a.children[0].children[0].selfClosed, true);
});

test('parses attributes (double and single quoted)', () => {
  const { document } = parseXml(`<a id="1" data-x='two' flag="t"/>`);
  const a = document.children[0];
  assert.deepStrictEqual(a.attrs.map((x) => [x.name, x.value]), [
    ['id', '1'], ['data-x', 'two'], ['flag', 't'],
  ]);
});

test('attribute values may contain the other quote and angle-ish chars', () => {
  const { document } = parseXml(`<a t="it's > fine"/>`);
  assert.strictEqual(document.children[0].attrs[0].value, "it's > fine");
});

test('records source line/col on elements', () => {
  const { document } = parseXml('<a>\n  <b/>\n</a>');
  const b = document.children[0].children.find((c) => c.type === 'element');
  assert.strictEqual(b.line, 2);
  assert.strictEqual(b.col, 3);
});

// ---------------------------------------------------------------------------
// Parsing — special nodes
// ---------------------------------------------------------------------------

test('xml declaration', () => {
  const { document, errors } = parseXml('<?xml version="1.0" encoding="UTF-8"?><a/>');
  assert.strictEqual(document.children[0].type, 'decl');
  assert.deepStrictEqual(errors, []);
});

test('declaration not at start is an error', () => {
  assert.ok(errs('<a/><?xml version="1.0"?>').some((m) => /must be the very first/.test(m)));
});

test('processing instruction', () => {
  const { document } = parseXml('<?xml-stylesheet href="a.xsl"?><a/>');
  assert.strictEqual(document.children[0].type, 'pi');
  assert.strictEqual(document.children[0].target, 'xml-stylesheet');
});

test('comment, cdata, doctype', () => {
  const cm = parseXml('<!-- hi --><a/>').document.children[0];
  assert.strictEqual(cm.type, 'comment');
  assert.strictEqual(cm.value, ' hi ');
  const cd = parseXml('<a><![CDATA[ <not-a-tag> & ]]></a>').document.children[0].children[0];
  assert.strictEqual(cd.type, 'cdata');
  assert.strictEqual(cd.value, ' <not-a-tag> & ');
  const dt = parseXml('<!DOCTYPE note SYSTEM "Note.dtd"><note/>').document.children[0];
  assert.strictEqual(dt.type, 'doctype');
});

test('doctype with internal subset (brackets contain >)', () => {
  const xml = '<!DOCTYPE a [ <!ELEMENT a (#PCDATA)> ]><a/>';
  const { document, errors } = parseXml(xml);
  assert.strictEqual(document.children[0].type, 'doctype');
  assert.strictEqual(document.children[1].name, 'a');
  assert.deepStrictEqual(errors, []);
});

// ---------------------------------------------------------------------------
// Namespaces
// ---------------------------------------------------------------------------

test('bound namespaces are accepted', () => {
  ok('<root xmlns:ns="urn:x"><ns:child ns:attr="v"/></root>');
  ok('<root xmlns="urn:default"><child/></root>');
});

test('the implicit xml: prefix is always bound', () => {
  ok('<a xml:lang="en"/>');
});

test('unbound element prefix is flagged', () => {
  assert.ok(errs('<ns:a/>').some((m) => /prefix "ns" is not bound/.test(m)));
});

test('unbound attribute prefix is flagged', () => {
  assert.ok(errs('<a foo:bar="x"/>').some((m) => /prefix "foo" is not bound/.test(m)));
});

test('child cannot see a prefix declared on a sibling', () => {
  const messages = errs('<root><a xmlns:p="urn:x"/><p:b/></root>');
  assert.ok(messages.some((m) => /prefix "p" is not bound/.test(m)));
});

// ---------------------------------------------------------------------------
// Well-formedness errors (the wedge: tolerant + precise)
// ---------------------------------------------------------------------------

test('mismatched end tag', () => {
  assert.ok(errs('<a><b></a>').some((m) => /does not match start tag <b>/.test(m)));
});

test('stray end tag', () => {
  assert.ok(errs('<a></a></b>').some((m) => /<\/b> has no matching start tag/.test(m)));
});

test('unclosed element', () => {
  assert.ok(errs('<a><b></a>').some((m) => /never closed|does not match/.test(m)));
  assert.ok(errs('<a>').some((m) => /<a> is never closed/.test(m)));
});

test('duplicate attribute', () => {
  assert.ok(errs('<a x="1" x="2"/>').some((m) => /duplicate attribute "x"/.test(m)));
});

test('multiple root elements', () => {
  assert.ok(errs('<a/><b/>').some((m) => /more than one root element/.test(m)));
});

test('text outside the root element', () => {
  assert.ok(errs('hello <a/>').some((m) => /not allowed outside the root/.test(m)));
});

test('no root element at all', () => {
  assert.ok(errs('<!-- only a comment -->').some((m) => /no root element/.test(m)));
});

test('unterminated comment / cdata / tag are reported, not thrown', () => {
  assert.ok(errs('<a><!-- oops').some((m) => /unterminated comment/.test(m)));
  assert.ok(errs('<a><![CDATA[ oops').some((m) => /unterminated CDATA/.test(m)));
  assert.ok(errs('<a').some((m) => /unterminated start tag/.test(m)));
});

test('tolerant: still builds a tree from broken input', () => {
  const { document } = parseXml('<a><b>text</a>');
  assert.strictEqual(document.children[0].name, 'a');
  // the <b> is recovered even though it was closed by </a>
  assert.strictEqual(document.children[0].children[0].name, 'b');
});

test('well-formed documents produce zero errors', () => {
  ok('<?xml version="1.0"?>\n<catalog>\n  <book id="1"><title>X</title></book>\n</catalog>');
});

// ---------------------------------------------------------------------------
// Formatting — pretty
// ---------------------------------------------------------------------------

test('pretty: indents nested elements', () => {
  assert.strictEqual(
    fmt('<a><b><c>x</c></b></a>'),
    '<a>\n  <b>\n    <c>x</c>\n  </b>\n</a>'
  );
});

test('pretty: collapses insignificant whitespace between elements', () => {
  assert.strictEqual(
    fmt('<a>\n\n   <b/>   \n</a>'),
    '<a>\n  <b/>\n</a>'
  );
});

test('pretty: empty element becomes self-closing', () => {
  assert.strictEqual(fmt('<a></a>'), '<a/>');
  assert.strictEqual(fmt('<a>   </a>'), '<a/>');
});

test('pretty: text-only element stays inline', () => {
  assert.strictEqual(fmt('<a>\n  hello\n</a>'), '<a>hello</a>');
});

test('pretty: custom indent size', () => {
  assert.strictEqual(fmt('<a><b/></a>', { indentSize: 4 }), '<a>\n    <b/>\n</a>');
});

test('pretty: preserves declaration, comment, cdata, pi', () => {
  const xml = '<?xml version="1.0"?><!--c--><a><![CDATA[<x>]]></a>';
  assert.strictEqual(
    fmt(xml),
    '<?xml version="1.0"?>\n<!--c-->\n<a><![CDATA[<x>]]></a>'
  );
});

test('pretty: entities in text and attributes survive round-trip', () => {
  assert.strictEqual(fmt('<a t="x &amp; y">a &lt; b</a>'), '<a t="x &amp; y">a &lt; b</a>');
});

test('pretty: single-quoted attr with a literal double-quote is re-encoded', () => {
  assert.strictEqual(fmt(`<a t='say "hi"'/>`), '<a t="say &quot;hi&quot;"/>');
});

// ---------------------------------------------------------------------------
// Formatting — minify
// ---------------------------------------------------------------------------

test('minify: strips inter-element whitespace and newlines', () => {
  assert.strictEqual(
    fmt('<a>\n  <b>x</b>\n  <c/>\n</a>', { minify: true }),
    '<a><b>x</b><c/></a>'
  );
});

test('minify is idempotent with pretty (round trips structure)', () => {
  const xml = '<r><a id="1">one</a><b><c/></b></r>';
  const pretty = fmt(xml);
  const minified = fmt(pretty, { minify: true });
  assert.strictEqual(minified, '<r><a id="1">one</a><b><c/></b></r>');
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

test('decodeEntities: predefined + numeric, leaves unknown literal', () => {
  assert.strictEqual(decodeEntities('a &amp; b &lt; c &gt; &#65; &#x42;'), 'a & b < c > A B');
  assert.strictEqual(decodeEntities('&unknown;'), '&unknown;');
  assert.strictEqual(decodeEntities('no entities here'), 'no entities here');
});

test('decodeEntities: rejects out-of-range / surrogate code points', () => {
  assert.strictEqual(decodeEntities('&#xD800;'), '&#xD800;');
  assert.strictEqual(decodeEntities('&#x110000;'), '&#x110000;');
});

test('splitQName', () => {
  assert.deepStrictEqual(splitQName('ns:a'), { prefix: 'ns', local: 'a' });
  assert.deepStrictEqual(splitQName('a'), { prefix: '', local: 'a' });
  assert.deepStrictEqual(splitQName(':a'), { prefix: '', local: ':a' });
  assert.deepStrictEqual(splitQName('a:b:c'), { prefix: '', local: 'a:b:c' });
});

test('non-string input does not throw', () => {
  assert.doesNotThrow(() => parseXml(null));
  assert.doesNotThrow(() => parseXml(undefined));
  assert.doesNotThrow(() => parseXml(123));
});

// ---------------------------------------------------------------------------
// Regression: significant whitespace in mixed content (audit FMT-01/02, PS-3)
// ---------------------------------------------------------------------------

test('mixed content preserves significant whitespace (pretty + minify)', () => {
  const xml = '<p>Hello <b>world</b> and <i>more</i>!</p>';
  assert.strictEqual(fmt(xml), xml);
  assert.strictEqual(fmt(xml, { minify: true }), xml);
});

test('mixed content with no separating spaces is not fused', () => {
  assert.strictEqual(fmt('<p>file<b>name</b>.txt</p>', { minify: true }), '<p>file<b>name</b>.txt</p>');
});

test('text adjacent to CDATA keeps boundary whitespace', () => {
  const xml = '<a>pre <![CDATA[mid]]> post</a>';
  assert.strictEqual(fmt(xml), xml);
  assert.strictEqual(fmt(xml, { minify: true }), xml);
});

test('lone text child is still trimmed (existing convention)', () => {
  assert.strictEqual(fmt('<a>  hello  </a>'), '<a>hello</a>');
});

// ---------------------------------------------------------------------------
// Regression: xml:space="preserve" (audit FMT-03)
// ---------------------------------------------------------------------------

test('xml:space=preserve keeps leading/trailing whitespace', () => {
  assert.strictEqual(fmt('<pre xml:space="preserve">  a  </pre>'), '<pre xml:space="preserve">  a  </pre>');
});

test('xml:space=preserve does not collapse a whitespace-only element', () => {
  assert.strictEqual(fmt('<pre xml:space="preserve">   </pre>'), '<pre xml:space="preserve">   </pre>');
});

test('xml:space=preserve is inherited by descendants', () => {
  const xml = '<r xml:space="preserve"><c>  x  </c></r>';
  assert.strictEqual(fmt(xml), xml);
});

// ---------------------------------------------------------------------------
// Regression: DOCTYPE quote handling (audit PS-1)
// ---------------------------------------------------------------------------

test('DOCTYPE with a quoted ] in the internal subset round-trips', () => {
  const xml = '<!DOCTYPE r [ <!ENTITY x "a ] b"> ]><r/>';
  const { document, errors } = parseXml(xml);
  assert.deepStrictEqual(errors, []);
  assert.ok(serializeDocument(document).startsWith('<!DOCTYPE r [ <!ENTITY x "a ] b"> ]>'));
});

test('DOCTYPE with a quoted > in a SYSTEM literal round-trips', () => {
  ok('<!DOCTYPE r SYSTEM "u>x"><r/>');
});

// ---------------------------------------------------------------------------
// Regression: deep nesting does not overflow the serializer (audit PS-2)
// ---------------------------------------------------------------------------

test('serializing deeply nested elements does not throw', () => {
  const D = 8000;
  const xml = '<a>'.repeat(D) + 'x' + '</a>'.repeat(D);
  const { document, errors } = parseXml(xml);
  assert.deepStrictEqual(errors, []);
  assert.doesNotThrow(() => serializeDocument(document));
});

// ---------------------------------------------------------------------------
// Regression: namespace prefix vs Object.prototype member names (audit NS-1)
// ---------------------------------------------------------------------------

test('unbound prefix named like an Object.prototype member is still flagged', () => {
  for (const p of ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__']) {
    assert.ok(errs(`<${p}:bar/>`).some((m) => new RegExp(`prefix "${p}" is not bound`).test(m)),
      `expected unbound error for prefix ${p}`);
  }
  assert.ok(errs('<r toString:a="1"/>').some((m) => /prefix "toString" is not bound/.test(m)));
});

test('a declared prototype-named prefix binds correctly', () => {
  ok('<r xmlns:toString="urn:x"><toString:c/></r>');
  ok('<r xmlns:__proto__="urn:x"><__proto__:c/></r>');
});

// ---------------------------------------------------------------------------
// Regression: entity / encoding edge cases (audit PEE-1..4)
// ---------------------------------------------------------------------------

test('numeric refs to illegal XML control chars are left literal', () => {
  assert.strictEqual(decodeEntities('&#0;'), '&#0;');
  assert.strictEqual(decodeEntities('&#x1;'), '&#x1;');
  assert.strictEqual(decodeEntities('&#xC;'), '&#xC;');
  assert.strictEqual(decodeEntities('&#xFFFF;'), '&#xFFFF;');
  // legal characters still decode
  assert.strictEqual(decodeEntities('&#65;'), 'A');
  assert.strictEqual(decodeEntities('&#x9;'), '\t');
  assert.strictEqual(decodeEntities('&#xE000;'), '');
});

test('leading BOM before the XML declaration is not an error', () => {
  assert.deepStrictEqual(parseXml('﻿<?xml version="1.0"?><a/>').errors, []);
});

test('lone CR is counted as a line break for error positions', () => {
  const e = parseXml('<root>\r</bad>').errors.find((x) => /no matching start tag/.test(x.message));
  assert.strictEqual(e.line, 2);
});

test('bare & is flagged; valid references and undeclared named entities are not', () => {
  assert.ok(errs('<a>AT&T</a>').some((m) => /unescaped '&'/.test(m)));
  assert.ok(errs('<a t="x & y"/>').some((m) => /unescaped '&'/.test(m)));
  assert.deepStrictEqual(parseXml('<a>a &amp; b &#65; c</a>').errors, []);
  assert.deepStrictEqual(parseXml('<a>&foo;</a>').errors, []); // undeclared: left literal, not flagged
});

// ---------------------------------------------------------------------------
// Regression: malformed-markup diagnostics (audit PS-4, PS-5)
// ---------------------------------------------------------------------------

test('stray / in a start tag is flagged but recovered', () => {
  assert.ok(errs('<a x="1"/y="2">t</a>').some((m) => /unexpected '\/' in start tag/.test(m)));
  ok('<a href="http://example.com/path"/>'); // a / inside a quoted value is fine
});

test("literal ]]> in content is flagged", () => {
  assert.ok(errs('<root>foo ]]> bar</root>').some((m) => /not allowed in content/.test(m)));
});
