# Changelog

## 0.1.0

Initial release.

- Hand-written, dependency-free XML parser + formatter (pretty / minify).
- Collapsible, syntax-highlighted tree view; expand/collapse all.
- Source view with 2/4/tab indent, minify, line numbers, and copy.
- Tolerant well-formedness validation with line:column errors (mismatched/
  unclosed tags, duplicate attributes, unbound namespace prefixes, stray
  content, unterminated comment/CDATA/PI, multiple roots, …); click to jump.
- Parsing runs in a Web Worker; the tree expands lazily to stay responsive on
  large files.
- Open via file picker / drag-and-drop / paste, or format the current XML page.
- Zero data collection, minimal permissions; ships to Chrome, Edge, Firefox.
- Hardened by an adversarial pre-ship audit: mixed-content and text-adjacent-to-
  CDATA whitespace is preserved (pretty + minify); `xml:space="preserve"` is
  honored; DOCTYPE quoted `]`/`>` parsed correctly; serialization is iterative
  (no stack overflow on deeply-nested documents); namespace validation can't be
  fooled by prefixes named like `toString`/`__proto__`; illegal char refs, a
  leading BOM, lone-CR line counting, bare `&`, stray `/`, and literal `]]>` in
  content are all handled. 57 unit tests + real Chrome/Firefox E2E.
