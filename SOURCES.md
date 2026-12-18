# Rebuilding Hunter for Airbnb

This archive holds the source of the Hunter for Airbnb Firefox add-on. The
add-on is TypeScript, bundled and minified by [WXT](https://wxt.dev) (Vite).
Following these steps rebuilds the uploaded add-on package file for file.

## Requirements

- macOS or Linux, on x64 or arm64.
- [Bun](https://bun.com) 1.4.5, the version `package.json` names in
  `packageManager`. Install exactly that version with
  `curl -fsSL https://bun.com/install | bash -s "bun-v1.4.5"`. Node.js is not
  needed.
- Access to the npm registry, which `bun install` downloads the dependencies
  from at the versions `bun.lock` pins.

## Build

Run these from the directory the archive was unpacked into:

```sh
bun install --frozen-lockfile --ignore-scripts
bun --bun run build:firefox
```

The add-on is written to `.output/firefox-mv2/`. Its files are the contents of
the uploaded package.

- `--ignore-scripts` skips `wxt prepare`, which only generates editor types;
  the build runs it again itself.
- `--bun` runs WXT on Bun rather than on a Node.js that may be installed.

## Where the code is

- `entrypoints/content/menu.ts` and `settings.ts`: the Hunter pill in Airbnb's filter bar and the panel with every setting.
- `entrypoints/content/`: the script on airbnb.com that hides, dims and
  reorders listings, the picks panel, and the pill.
- `entrypoints/background.ts`: an empty background script.
- `utils/`: parsing, filters, keywords, ranking, places and request pacing.
- `wxt.config.ts`: the manifest.

Every value inserted with `innerHTML` passes through `esc()` first, which
escapes `& < > " '`; the rest of each template is fixed markup.
