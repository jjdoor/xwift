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
