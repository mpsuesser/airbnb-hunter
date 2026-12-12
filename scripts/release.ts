/**
 * Releases the version in package.json to the Chrome Web Store and
 * addons.mozilla.org: checks, builds both store archives and the Firefox
 * sources archive, uploads them, and submits them for review. Each store
 * publishes the version to everyone once review approves it.
 *
 *   bun run release             release the version in package.json
 *   bun run release --dry-run   build and check the credentials; upload nothing
 *   bun run release --status    the Chrome Web Store's published and pending versions
 *
 * Credentials live in the ignored .env.submit, which `wxt submit` reads:
 * CHROME_PUBLISHER_ID, CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL,
 * CHROME_SERVICE_ACCOUNT_PRIVATE_KEY, FIREFOX_JWT_ISSUER and FIREFOX_JWT_SECRET.
 */
import { $ } from 'bun';
import { FIREFOX_ADD_ON_ID } from '../wxt.config';

/** The Chrome Web Store item's ID, from its dashboard URL. */
const CHROME_EXTENSION_ID = 'hijhmbkjldenciegbdajejmhbhddkejo';

const FIREFOX_APPROVAL_NOTES =
  'SOURCES.md in the sources archive lists the tools and commands that rebuild this version from it. Every value the add-on inserts with innerHTML passes through esc() first.';

const root = `${import.meta.dir}/..`;
const dryRun = process.argv.includes('--dry-run');
$.cwd(root);

function fail(message: string): never {
  console.error(`\n${message}`);
  process.exit(1);
}

if (!(await Bun.file(`${root}/.env.submit`).exists()))
  fail('.env.submit is missing, so neither store can be reached. See the header of scripts/release.ts for what it holds.');
if (!CHROME_EXTENSION_ID) fail('Set CHROME_EXTENSION_ID in scripts/release.ts to the Chrome Web Store item ID.');

const chromeItem = ['--chrome-api-version', 'v2', '--chrome-extension-id', CHROME_EXTENSION_ID];

if (process.argv.includes('--status')) {
  await $`bunx wxt submit status ${chromeItem}`;
  console.log('Firefox versions and their review state: https://addons.mozilla.org/developers/addons');
  process.exit(0);
}

const { name, version } = await Bun.file(`${root}/package.json`).json();

if (!dryRun) {
  // Only the version bump may be uncommitted: anything else would ship unreviewed.
  const changed = (await $`git status --porcelain --untracked-files=no`.text())
    .split('\n')
    .filter((line) => line && !line.endsWith(' package.json'));
  if (changed.length)
    fail(`${version} was not released because these files have uncommitted changes:\n${changed.join('\n')}\nCommit or stash them, then release again.`);
}

await $`bun run typecheck`;
await $`bun test`;
await $`bun run zip`;
await $`bun run zip:firefox`;

const archive = (kind: string) => `${root}/.output/${name}-${version}-${kind}.zip`;
for (const kind of ['chrome', 'firefox', 'sources'])
  if (!(await Bun.file(archive(kind)).exists())) fail(`The build did not produce ${archive(kind)}.`);

const metadata = `${root}/.output/amo-metadata.json`;
await Bun.write(metadata, JSON.stringify({ version: { approval_notes: FIREFOX_APPROVAL_NOTES } }));

try {
  await $`bunx wxt submit ${chromeItem} \
    --chrome-zip ${archive('chrome')} \
    --chrome-publish-type DEFAULT_PUBLISH \
    --chrome-deploy-percentage 100 \
    --firefox-extension-id ${FIREFOX_ADD_ON_ID} \
    --firefox-zip ${archive('firefox')} \
    --firefox-sources-zip ${archive('sources')} \
    --firefox-amo-metadata-file ${metadata} \
    --firefox-channel listed \
    ${dryRun ? ['--dry-run'] : []}`;
} catch {
  fail(
    dryRun
      ? 'Nothing was uploaded. Check the credentials in .env.submit.'
      : `Either store may have accepted ${version} before the failure. Run \`bun run release --status\` and check https://addons.mozilla.org/developers/addons before releasing ${version} again.`,
  );
}

console.log(
  dryRun
    ? `\nBoth stores accepted the credentials and ${version}'s archives build. Nothing was uploaded.`
    : `\n${version} is submitted to the Chrome Web Store and addons.mozilla.org; each publishes it once review approves it. Commit package.json.`,
);
