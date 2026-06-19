# Xwift Privacy Policy

_Last updated: 2026-06-19_

**Xwift does not collect, store on any server, transmit, or share any data. Full
stop.**

Xwift runs entirely on your device. It parses and formats XML locally and shows
it to you. Nothing you open, paste, or view ever leaves your browser.

Specifically, Xwift:

- **Makes no network requests** with your content. There is no server, no API,
  no analytics, no telemetry. (The one `fetch` it can make is to re-read the XML
  of the page *you* asked it to format, from that same page — it goes nowhere
  else.)
- **Has no account and no identifiers.** There is nothing to sign in to.
- **Reads a page only when you ask.** It uses `activeTab`, so it can read a
  tab's content only on the tab where you actively invoke it, only then.
- **Reads files locally.** Files you open or drop are read in your browser with
  the standard file API and are never uploaded.

## Local storage

Xwift uses the `storage` permission for two purely local things, both on your
machine only:

- **Your preferences** (indent size, last view) via `storage.local`.
- **A momentary hand-off** of a page's XML from the extension to its viewer tab
  via `storage.session` (in-memory, cleared when the session ends, and deleted
  immediately after the viewer reads it).

Neither is ever transmitted anywhere.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Read the current tab's XML — only when you invoke Xwift. |
| `scripting` | Read the page's XML source to hand to the viewer. |
| `contextMenus` | Add the "Open in Xwift" right-click item. |
| `storage` | Remember your view preferences and hand a page's XML to the viewer tab, locally. |

No host permissions are requested. No remote code is loaded or executed.

## Contact

Questions or concerns: open an issue at
<https://github.com/jjdoor/xwift/issues>.
