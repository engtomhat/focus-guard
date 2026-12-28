import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import { amoMetadata, chromeDescription } from '../../scripts/store-texts';

describe('the texts in store/', () => {
  // On a release PR this fails until store/firefox/release-notes/<new version>.txt exists
  it(`are complete for ${packageJson.version}`, () => {
    const { summary, description, version } = amoMetadata(packageJson.version);
    expect(summary['en-US']).not.toBe('');
    expect(description['en-US']).not.toBe('');
    expect(version.release_notes['en-US']).not.toBe('');
    expect(version.approval_notes).toContain(`focus-guard-${packageJson.version}-sources.zip`);
    expect(version.approval_notes).not.toContain('{version}');
    expect(chromeDescription()).not.toBe('');
  });
});

describe('store text checks', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'focus-guard-store-'));
    cpSync('store', dir, { recursive: true });
    writeFileSync(join(dir, 'firefox/release-notes/9.0.0.txt'), 'Notes for 9\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('uses the release notes of the version being published', () => {
    expect(amoMetadata('9.0.0', dir).version.release_notes['en-US']).toBe('Notes for 9');
  });

  it('refuses a version without release notes', () => {
    expect(() => amoMetadata('9.0.1', dir)).toThrow(/9\.0\.1\.txt is missing/);
  });

  it('refuses something that is not a version', () => {
    expect(() => amoMetadata('../9.0.0', dir)).toThrow(/not a version/);
  });

  it('refuses an empty text', () => {
    writeFileSync(join(dir, 'firefox/description.txt'), '\n');
    expect(() => amoMetadata('9.0.0', dir)).toThrow(/description\.txt is empty/);
  });

  it('refuses texts longer than the stores allow', () => {
    writeFileSync(join(dir, 'firefox/summary.txt'), 'a'.repeat(250));
    expect(() => amoMetadata('9.0.0', dir)).not.toThrow();
    writeFileSync(join(dir, 'firefox/summary.txt'), 'a'.repeat(251));
    expect(() => amoMetadata('9.0.0', dir)).toThrow(/251 characters; the store allows 250/);
    writeFileSync(join(dir, 'chrome/description.txt'), 'a'.repeat(16_001));
    expect(() => chromeDescription(dir)).toThrow(/the store allows 16000/);
  });
});
