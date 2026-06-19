# Xwift — XML Viewer & Formatter

Open an XML file (or the XML page you're on) and actually *read* it: a
collapsible, syntax-highlighted tree, a one-click pretty/minify source view, and
— when the XML is broken — a list of exactly **where** and **why**, instead of a
blank page or raw text.

- **Zero dependencies.** The XML parser, the formatter, and the
  well-formedness checks are all hand-written and bundled — no DOMParser quirks,
  no library. The whole extension is a handful of small files.
- **Zero data collection.** Everything runs locally in your browser. No network
  requests, no account, no telemetry. Files you open never leave your machine.
- **Minimal permissions.** `activeTab` + `scripting` + `contextMenus` +
  `storage`. No `<all_urls>`, no host permissions, no tab snooping. It reads a
  page only the moment *you* ask it to.
- **Doesn't choke.** Parsing runs in a Web Worker so the tab never freezes, and
  the tree expands lazily — large documents stay responsive where the
  load-everything-into-the-DOM viewers stall.
- **Cross-browser.** One MV3 codebase ships to Chrome, Edge, and Firefox.

## What it does

| | |
| --- | --- |
| **Tree view** | Collapsible, color-coded elements, attributes, text, CDATA, comments, and processing instructions. Expand/collapse all. |
| **Source view** | Re-indented (2/4/tab) or minified, with line numbers and one-click copy. |
| **Validation** | Tolerant parser that keeps going on broken input and reports each well-formedness issue with line:column — mismatched tags, unclosed elements, duplicate attributes, unbound namespace prefixes, stray content, and more. Click an error to jump to it. |
| **Namespaces** | `xmlns`/`xmlns:` scopes are tracked and unbound prefixes are flagged. |

## Three ways in

| Action | How |
| --- | --- |
| **Open a file** | Click the toolbar icon → *Open or paste a file…* → drop or pick any `.xml` (read locally; big files welcome). |
| **Format the page** | On an XML page, click the icon → *Format this page* (or right-click → *Open in Xwift*). |
| **Paste** | Open the viewer and paste XML into the box. |

## Install (development)

1. Clone this repo.
2. **Chrome / Edge:** open `chrome://extensions`, enable *Developer mode*, click
   *Load unpacked*, and select this folder.
3. **Firefox:** open `about:debugging#/runtime/this-firefox`, click *Load
   Temporary Add-on*, and select `manifest.firefox.json`.

## Build store packages

```sh
npm run build
```

Produces `dist/xwift-chrome-<version>.zip` (Chrome Web Store + Edge Add-ons) and
`dist/xwift-firefox-<version>.zip` (Firefox AMO).

## Test

```sh
npm test
```

Runs the parser/formatter suite (Node's built-in test runner, no dependencies).

## License

MIT
