// Prepares the texts that go to the stores with a release, from the files in store/.
//
// Firefox Add-ons takes them through its API, as one JSON file. The Chrome Web Store API
// has no way to change a listing, so store/chrome/ is pasted into its dashboard by hand.
//
// usage: node --experimental-strip-types scripts/store-texts.ts <version> <output amo-metadata.json>

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The stores' own limits, in characters */
const MAX_FIREFOX_SUMMARY = 250;
const MAX_CHROME_DESCRIPTION = 16_000;

const LOCALE = 'en-US';

type Translated = Record<typeof LOCALE, string>;

/** https://mozilla.github.io/addons-server/topics/api/addons.html (add-on edit, version create) */
export interface AmoMetadata {
  summary: Translated;
  description: Translated;
  version: { release_notes: Translated; approval_notes: string };
}

function readText(path: string): string {
  if (!existsSync(path)) throw new Error(`${path} is missing`);
  const text = readFileSync(path, 'utf8').trim();
  if (!text) throw new Error(`${path} is empty`);
  return text;
}

function readLimited(path: string, max: number): string {
  const text = readText(path);
  if (text.length > max) throw new Error(`${path} has ${text.length} characters; the store allows ${max}`);
  return text;
}

/** What Firefox Add-ons gets with a version. Throws if a text is missing, empty or too long. */
export function amoMetadata(version: string, storeDir = 'store'): AmoMetadata {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" is not a version like 3.1.0`);
  const firefox = join(storeDir, 'firefox');
  return {
    summary: { [LOCALE]: readLimited(join(firefox, 'summary.txt'), MAX_FIREFOX_SUMMARY) },
    description: { [LOCALE]: readText(join(firefox, 'description.txt')) },
    version: {
      // One file per version, so an old version's notes can never be sent with a new one
      release_notes: { [LOCALE]: readText(join(firefox, 'release-notes', `${version}.txt`)) },
      approval_notes: readText(join(firefox, 'reviewer-notes.txt')).replaceAll('{version}', version),
    },
  };
}

export function chromeDescription(storeDir = 'store'): string {
  return readLimited(join(storeDir, 'chrome', 'description.txt'), MAX_CHROME_DESCRIPTION);
}

function main([version, output]: string[]): void {
  if (!version || !output) {
    console.error('usage: store-texts.ts <version> <output amo-metadata.json>');
    process.exit(2);
  }
  try {
    chromeDescription();
    writeFileSync(output, `${JSON.stringify(amoMetadata(version), null, 2)}\n`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
  console.log(`Store texts for ${version} are complete; wrote ${output}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
