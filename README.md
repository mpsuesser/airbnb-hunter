<p align="center">
  <img src="branding/logo.svg" width="96" height="96" alt="">
</p>

<h1 align="center">
  Hunter for Airbnb
  <br>
  <a href="https://chromewebstore.google.com/detail/hunter-for-airbnb/hijhmbkjldenciegbdajejmhbhddkejo"><img src="branding/chrome-web-store-badge.png" height="82" alt="Available in the Chrome Web Store"></a> <a href="https://addons.mozilla.org/firefox/addon/hunter-for-airbnb/"><img src="branding/firefox-add-ons-badge.png" height="82" alt="Get the add-on for Firefox"></a>
</h1>

Hunter for Airbnb is a browser extension. It hides the Airbnb listings that don’t fit what you want and puts the best matches at the top.

https://github.com/user-attachments/assets/bb55d656-bcb1-442b-8817-2aa682829f0d

---

## What it does

### Hunter for Airbnb hides homes that don’t fit

Set a range of bedrooms, bathrooms and beds. Hunter for Airbnb removes listings outside that range from the results and from the map. You can also hide listings that show no room counts, such as hotels.

### Hunter for Airbnb finds the listings you want on every page

List the words you want, such as `loft` or `vaulted ceiling`. Hunter for Airbnb reads the name and full description of every listing on every results page. Listings that mention your words appear in a **Hunter for Airbnb picks** panel above the results, and the ones that mention the most words come first. Each pick shows the page it came from.

Words to avoid, such as `guesthouse`, hide any listing that mentions them.

### Hunter for Airbnb hides listings outside the places you choose

Set limits such as “Nothing south of Richmond, VA” and “Nothing east of Quincy, MA”. You can also rule out whole places. “Nothing in Las Vegas, NV” uses the city’s boundary from OpenStreetMap. Hunter for Airbnb hides a listing when it sits inside the place or when Airbnb names the place in the listing’s location.

### You can still see what Hunter for Airbnb hid

A pill at the bottom of the page shows how many listings Hunter for Airbnb is hiding. Click **Show them** to see the hidden listings dimmed in place.

### Hunter for Airbnb keeps its requests to Airbnb slow

Hunter for Airbnb loads at most two pages at a time and waits between requests. When Airbnb answers that it is getting too many requests, it waits longer before it tries again.

## Install

You need [Bun](https://bun.sh).

```sh
bun install
bun run build
```

### Chrome, Arc, Brave and Edge

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.

After a rebuild, click the reload icon on the extension’s card, then reload your open Airbnb tabs.

### Firefox

```sh
bun run build:firefox
```

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and select `.output/firefox-mv2/manifest.json`.

## Use it

1. On an Airbnb search, click the **Hunter** pill next to Airbnb’s Filters pill and set your rooms, words and places. It saves your changes automatically.
2. Search on [airbnb.com](https://www.airbnb.com) as usual. Hunter for Airbnb filters each page as it loads and reads the rest of the search in the background.
3. Click **Expand** on Hunter for Airbnb picks to see the matches from every page. Click **Rescan** to read the search again from the first page.

To start over, click **Reset all** at the bottom of the Hunter panel.

## Privacy

Hunter for Airbnb has no server and collects no data. It makes requests to two sites:

- **airbnb.com**, to load the other pages of the search you have open, the same way your browser loads them.
- **nominatim.openstreetmap.org**, when you add a place or a limit, to look up its boundary or coordinate.

Hunter for Airbnb keeps your settings in your browser’s extension storage, which syncs with your browser profile. Place boundaries are too large to sync, so they stay on this device.

## Development

```sh
bun run dev           # Chrome with hot reload, in a fresh profile
bun run dev:firefox
bun test              # unit tests for parsing, filters, ranking and geometry
bun run typecheck
bun run zip           # packaged .zip in .output/
bun run release       # submit to both stores (see Releasing)
```

| Path | Contents |
| --- | --- |
| `wxt.config.ts` | Manifest: name, permissions and host permissions |
| `entrypoints/content/menu.ts`, `settings.ts` | The Hunter pill in Airbnb’s filter bar and the panel with every setting |
| `entrypoints/content/index.ts` | The script on Airbnb pages that hides, dims and reorders listings and shows the pill |
| `entrypoints/content/hunt.ts` | Loads every results page and the listing descriptions |
| `entrypoints/content/panel.ts` | The Hunter for Airbnb picks panel |
| `utils/` | Logic without a browser: Airbnb page parsing, filters, keywords, ranking, places and request pacing |
| `branding/logo.svg` | The logo source; `public/icon/` holds the rendered sizes |
| `docs/` | The demo video |
| `scripts/release.ts` | Submits a version to both stores |
| `PRIVACY.md` | The privacy policy both store listings link to |
| `SOURCES.md` | How Mozilla's reviewers rebuild the add-on from the sources archive |

## Releasing

Hunter for Airbnb is on the Chrome Web Store as item `hijhmbkjldenciegbdajejmhbhddkejo` and on addons.mozilla.org as `hunter-for-airbnb@mpsuesser`. To release a new version:

1. Raise `version` in `package.json`. Both stores reject a version that isn't higher than their current one.
2. Run `bun run release`. It refuses while other tracked files have uncommitted changes. Then it runs the typecheck and tests, builds the Chrome and Firefox packages and the Firefox sources archive, and submits all three for review. Each store publishes the version to everyone once review approves it.
3. Commit `package.json`.

`bun run release --dry-run` builds the packages and checks both stores' credentials without uploading anything. `bun run release --status` shows the Chrome Web Store's published version and any version still in review. Firefox shows its versions at https://addons.mozilla.org/developers/addon/hunter-for-airbnb/versions.

The script reads its credentials from `.env.submit`, which git ignores:

- **Chrome Web Store:** `CHROME_PUBLISHER_ID`, the ID in the developer dashboard's URL, and `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` and `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`, from the JSON key of a Google Cloud service account listed on the dashboard's Account page.
- **addons.mozilla.org:** `FIREFOX_JWT_ISSUER` and `FIREFOX_JWT_SECRET`, from the Developer Hub's Manage API Keys page.

The stores' APIs upload packages only. Change the listing text, screenshots and privacy answers in each store's dashboard. If a new version adds a permission, update the Chrome privacy answers and `PRIVACY.md` before releasing it.

Hunter for Airbnb is built with [WXT](https://wxt.dev) and [Bun](https://bun.sh).
