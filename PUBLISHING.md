# Publishing & automation

The shipped extension stays **zero runtime dependencies** — `publish-browser-extension`
and `web-ext` are **devDependencies**, used only to push releases. `npm run build`
bundles just `src/` + `icons/`, never `node_modules/`.

## What automation can and can't do

| | Chrome | Edge | Firefox |
| --- | --- | --- | --- |
| **First listing** (name, description, screenshots, privacy form) | ❌ by hand in the dashboard, once | ❌ by hand, once | ✅ `npm run submit:firefox` (web-ext + AMO API v5) |
| **Every later version** (bump `version`, push) | ✅ `npm run submit` | ✅ `npm run submit` | ✅ `npm run submit` |

Google and Microsoft require the first listing to be created in their dashboard;
the API only takes over for version updates. Firefox is the exception — web-ext can
create the listing too.

## One-time setup

```sh
cp .env.submit.example .env.submit     # then fill it in (it is gitignored)
npm run submit:init                    # optional interactive walkthrough
```

### Chrome Web Store credentials
1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. Enable the **Chrome Web Store API** for it.
3. Configure the **OAuth consent screen** (User type: External; add your own Google
   account as a test user).
4. Create an **OAuth client ID** (type: Desktop app). Copy the **Client ID** and
   **Client secret** → `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`.
5. Generate a **refresh token** for the scope
   `https://www.googleapis.com/auth/chromewebstore` (the `submit:init` walkthrough
   or Google's [Using the API](https://developer.chrome.com/docs/webstore/using-api)
   guide walks this) → `CHROME_REFRESH_TOKEN`.
6. After the first listing exists, copy its ID from the dashboard URL → `CHROME_EXTENSION_ID`.

### Firefox AMO credentials
1. Go to <https://addons.mozilla.org/developers/addon/api/key/>.
2. Generate credentials. The **JWT issuer** and **JWT secret** go into BOTH:
   - `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET` (used by `submit:firefox`), and
   - `FIREFOX_JWT_ISSUER` / `FIREFOX_JWT_SECRET` (used by `submit` for updates).
   They are the same two values.

### Edge Add-ons credentials
1. Submit the first version by hand in [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge).
   The item's **Product ID** appears in its dashboard URL → `EDGE_PRODUCT_ID`.
2. Under **Publish API**, generate API credentials (v1.1): **Client ID** and **API key**
   → `EDGE_CLIENT_ID`, `EDGE_API_KEY`.

## Running it

```sh
# First Firefox listing (creates the AMO listing from store-assets/amo-metadata.json):
npm run submit:firefox

# Verify all configured store credentials without uploading anything:
npm run build && npm run submit -- --dry-run

# Push the current build to every store that has credentials in .env.submit:
npm run build && npm run submit
```

`publish-extension` submits to whichever stores are filled in and skips the rest.
Stores without an existing item (no extension/product ID) must get their first
listing by hand first.

> The `amo-metadata.json` follows the AMO API v5 schema. If web-ext rejects a field
> on the first run, adjust per the error — `summary`, `categories`, and `license`
> are the required ones.
