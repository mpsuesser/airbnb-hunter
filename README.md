<p align="center">
  <img src="branding/logo.svg" width="96" height="96" alt="">
</p>

<h1 align="center">Hunter for Airbnb</h1>

<p align="center"><b>What are you actually looking for?</b><br>
Hunter for Airbnb is a browser extension. It hides the Airbnb listings that don’t fit what you want and puts the best matches at the top.</p>

<p align="center">
  <a href="docs/demo.mp4"><img src="docs/demo-poster.jpg" width="720" alt="An Airbnb search with a dimmed “Guest suite in Brooklyn” listing and a label that reads “Guest suite” is on your avoid list. Select to watch the demo video."></a><br>
  <sub><a href="docs/demo.mp4">Watch the demo (2 min 3 s)</a></sub>
</p>

---

## What it does

### Hunter for Airbnb hides homes that don’t fit

Set a range of bedrooms, bathrooms and beds. Hunter for Airbnb removes listings outside that range from the results and from the map. You can also hide listings that show no room counts, such as hotels.

### Hunter for Airbnb finds the listings you want on every page

List the words you want, such as `loft` or `vaulted ceiling`. Hunter for Airbnb reads the name and full description of every listing on every results page. Listings that mention your words appear in an **Hunter for Airbnb picks** panel above the results, and the ones that mention the most words come first. Each pick shows the page it came from.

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

1. Click the Hunter for Airbnb icon in the toolbar and set your rooms, words and places. It saves your changes automatically.
2. Search on [airbnb.com](https://www.airbnb.com) as usual. Hunter for Airbnb filters each page as it loads and reads the rest of the search in the background.
3. Click **Expand** on Hunter for Airbnb picks to see the matches from every page. Click **Rescan** to read the search again from the first page.

To start over, click **Reset all to defaults** at the bottom of the popup.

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
```

| Path | Contents |
| --- | --- |
| `wxt.config.ts` | Manifest: name, permissions and host permissions |
| `entrypoints/popup/` | The toolbar popup with every setting |
| `entrypoints/content/index.ts` | The script on Airbnb pages that hides, dims and reorders listings and shows the pill |
| `entrypoints/content/hunt.ts` | Loads every results page and the listing descriptions |
| `entrypoints/content/panel.ts` | The Hunter for Airbnb picks panel |
| `utils/` | Logic without a browser: Airbnb page parsing, filters, keywords, ranking, places and request pacing |
| `branding/logo.svg` | The logo source; `public/icon/` holds the rendered sizes |
| `docs/` | The demo video and its poster |

Hunter for Airbnb is built with [WXT](https://wxt.dev) and [Bun](https://bun.sh).
