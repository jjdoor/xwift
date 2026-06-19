# Xwift — store listing copy

Paste these fields into each store's dashboard. Screenshots and tiles are in this
folder. Privacy policy URL (all stores): https://github.com/jjdoor/xwift/blob/main/PRIVACY.md

## Name
Xwift — XML Viewer & Formatter

## Summary / short description (≤132 chars)
View, format & validate XML fast — even big files. Collapsible tree, jumps to errors. Zero data collection, no account.

## Category
Developer Tools

## Detailed description

Open an XML file — or the XML page you're already on — and actually read it.

Xwift turns raw XML into a clean, collapsible, syntax-highlighted tree, with a
one-click pretty-print / minify source view. And when the XML is broken, it tells
you exactly where and why — line and column — instead of dumping plain text or a
blank page.

• Tree view — color-coded elements, attributes, text, CDATA, comments and
  processing instructions; expand or collapse everything in one click.
• Source view — re-indent (2 / 4 / tab) or minify, with line numbers and copy.
• Real validation — a tolerant parser that keeps going on broken input and lists
  every well-formedness problem with its line:column: mismatched and unclosed
  tags, duplicate attributes, unbound namespace prefixes, stray content, an
  unescaped &, a literal ]]>, and more. Click an error to jump to it.
• Handles big files — parsing runs off the main thread so the tab stays
  responsive where "load it all into the DOM" viewers stall.
• Namespaces done right — xmlns scopes are tracked and unbound prefixes flagged.

Built to respect you:
• Zero data collection. Everything runs locally. No network requests with your
  content, no account, no telemetry. Files you open never leave your browser.
• Minimal permissions. No host permissions, no <all_urls>, no tab snooping. It
  reads a page only the moment you ask it to.
• Zero dependencies, open source. The XML engine is hand-written — audit it at
  https://github.com/jjdoor/xwift

## Single purpose (Chrome & Edge "single purpose" field)
Xwift has one purpose: to view, format, and validate XML. It pretty-prints or
minifies XML, displays it as a collapsible tree, and reports well-formedness
errors with line numbers — for files you open and for XML pages you're viewing.

## Permission justifications (Chrome & Edge "Privacy practices")
- activeTab — Reads the XML of the current tab ONLY when you invoke Xwift (the
  popup's "Format this page" button or the right-click "Open in Xwift" item).
  Never automatically, never in the background.
- scripting — On that same click, injects a one-shot function into the active tab
  to read its raw XML so the viewer can format it. No persistent or auto-running
  content scripts.
- contextMenus — Adds the single "Open in Xwift" right-click menu item.
- storage — Saves your view preferences (indent size, last view) locally, and
  briefly hands the current page's XML to the viewer tab via in-memory session
  storage. Nothing is ever transmitted.

## Remote code
No — the extension contains and runs only its own bundled code. No remote scripts, no eval.

## Data usage (Chrome & Edge disclosure form)
Do NOT check any data-collection category (Xwift collects none). Check all three
certifications: (1) not selling/transferring data to third parties outside
approved use cases, (2) not using/transferring data for purposes unrelated to the
item's single purpose, (3) not using/transferring data to determine
creditworthiness or for lending.

## Per-store extra fields
- Website: https://github.com/jjdoor/xwift
- Support URL: https://github.com/jjdoor/xwift/issues
- Mature content: No
- Edge: upload the Chrome zip (Chromium-compatible). Small promotional tile =
  promo-tile.png (440×280); Screenshots = screenshot-*.png (1280×800). Store
  logo = icon300.png (300×300).
- Firefox AMO: first listing via `npm run submit:firefox` (uses amo-metadata.json);
  add screenshots + long description on the AMO developer page afterward.
