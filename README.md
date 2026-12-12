# Airbnb Hunter

Personal Airbnb hunting sidekick: a browser extension built with [WXT](https://wxt.dev) and Bun.

## Setup

```sh
bun install
```

## Build and install

### Chrome / Chromium (Arc, Brave, Edge, …)

```sh
bun run build
```

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick `.output/chrome-mv3`.

After a rebuild, hit the reload icon on the extension card.

### Firefox

```sh
bun run build:firefox
```

Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick `.output/firefox-mv2/manifest.json`.

## Dev mode

```sh
bun run dev          # Chrome, with hot reload in a fresh browser profile
bun run dev:firefox
```

## Layout

| Path | What it is |
| --- | --- |
| `wxt.config.ts` | Manifest settings (name, permissions, host permissions) |
| `entrypoints/background.ts` | Service worker |
| `entrypoints/content.ts` | Runs on `*.airbnb.com` pages |
| `entrypoints/popup/` | Toolbar popup |
| `public/icon/` | Extension icons (16–128px) |
| `branding/` | Full-size logo sources |

## Other scripts

```sh
bun run typecheck
bun run zip          # packaged .zip in .output/
```
