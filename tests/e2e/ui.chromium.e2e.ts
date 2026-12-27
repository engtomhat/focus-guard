// End-to-end: popup, options page and blocked page behaviour in Chromium
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { launchChromium, type ChromiumExtension } from './support/chromium';
import { PROFILES } from './support/fixtures';
import { chromeBuild } from './support/paths';
import { sleep, startSite, type TestSite } from './support/site';
import { BACKUP_FILE, chooseGeneratedImage, chooseTextFile, profilesByName, storedImageInfo } from './support/ui';

let site: TestSite;
let ext: ChromiumExtension;

beforeAll(async () => {
  site = await startSite();
  ext = await launchChromium(chromeBuild(), site);
});

afterAll(async () => {
  await ext?.close();
  await site?.close();
});

beforeEach(async () => {
  await ext.seed(PROFILES, 'default');
});

async function openOptions(): Promise<Page> {
  const page = await ext.context.newPage();
  await page.goto(`${ext.origin}/options.html`);
  await page.waitForSelector('#profileSelector option', { state: 'attached' });
  return page;
}

describe('Chromium UI', () => {
  it('blocked page: copying never replaces the URL, and the feedback clears', async () => {
    const page = await ext.context.newPage();
    const url = 'https://blocked.test/some/page?x=1';
    await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent(url)}&profile=Default`);
    await page.click('#copyUrlBtn');
    await page.click('#copyUrlBtn');
    expect(await page.textContent('#originalUrl')).toBe(url);
    expect(await page.textContent('#copyStatus')).not.toBe('');
    await expect.poll(() => page.textContent('#copyStatus'), { timeout: 3000 }).toBe('');
    expect(await page.textContent('#originalUrl')).toBe(url);
    await page.close();
  });

  it('blocked page: names the site and profile, and fits a phone even with a very long address', async () => {
    const page = await ext.context.newPage();
    await page.setViewportSize({ width: 360, height: 640 });
    const host = `${'a-very-long-subdomain-name'.repeat(2)}.blocked.test`;
    await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent(`https://${host}/${'path/'.repeat(40)}`)}&profile=Work`);
    expect(await page.textContent('h1')).toBe(`${host} is blocked`);
    expect(await page.textContent('#profileName')).toBe('Work');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    expect((await page.locator('#copyUrlBtn').boundingBox())?.width).toBe(48);
    // An ordinary long address wraps, so all of it can be read on a phone
    const clipped = () => page.evaluate(() => { const code = document.getElementById('originalUrl')!; return code.scrollHeight > code.clientHeight; });
    expect(await clipped()).toBe(true);
    await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent(`https://blocked.test/${'path/'.repeat(18)}`)}&profile=Work`);
    expect(await clipped()).toBe(false);
    // The heading leaves out "www."; the address below it is always complete
    await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent('https://www.blocked.test/')}&profile=Work`);
    expect(await page.textContent('h1')).toBe('blocked.test is blocked');
    expect(await page.textContent('#originalUrl')).toBe('https://www.blocked.test/');
    // ...unless "www" is the site's own name
    await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent('https://www.test/')}&profile=Work`);
    expect(await page.textContent('h1')).toBe('www.test is blocked');
    // Without a readable address the heading still makes sense
    await page.goto(`${ext.origin}/blocked.html`);
    expect(await page.textContent('h1')).toBe('This site is blocked');
    await page.close();
  });

  it('options: tabs work with the keyboard and show the right panel', async () => {
    const page = await openOptions();
    await page.focus('#tab-domains');
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('tab-appearance');
    expect(await page.getAttribute('#tab-appearance', 'aria-selected')).toBe('true');
    expect(await page.isVisible('#appearance-tab')).toBe(true);
    expect(await page.isVisible('#domains-tab')).toBe(false);
    await page.keyboard.press('End');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('tab-settings');
    await page.close();
  });

  it('options: a large transparent image is kept as PNG within the size limits', async () => {
    const page = await openOptions();
    await page.evaluate(chooseGeneratedImage, { inputId: 'imageUpload', width: 3000, height: 2000, transparent: true });
    await expect.poll(() => page.textContent('#imageStatus'), { timeout: 15000 }).toBe('Picture saved');
    const image = await page.evaluate(storedImageInfo);
    expect(image?.type).toBe('image/png');
    expect(Math.max(image!.width, image!.height)).toBeLessThanOrEqual(1920);
    expect(image!.bytes).toBeLessThanOrEqual(2 * 1024 * 1024);
    await page.close();
  });

  it('options: a large photo is scaled to 1920px, stored as JPEG and previewed', async () => {
    const page = await openOptions();
    await page.evaluate(chooseGeneratedImage, { inputId: 'imageUpload', width: 4000, height: 3000, transparent: false });
    await expect.poll(() => page.textContent('#imageStatus'), { timeout: 15000 }).toBe('Picture saved');
    expect(await page.evaluate(storedImageInfo)).toMatchObject({ type: 'image/jpeg', width: 1920, height: 1440 });
    expect(await page.getAttribute('#imagePreview', 'src')).toMatch(/^data:image\/jpeg/);
    await page.close();
  });

  it('options: a non-image file is refused with a message', async () => {
    const page = await openOptions();
    await page.evaluate(chooseTextFile, { inputId: 'imageUpload', name: 'notes.txt', type: 'text/plain', content: 'hello' });
    await expect.poll(() => page.textContent('#imageStatus')).toMatch(/Choose an image/);
    expect(await page.getAttribute('#imageStatus', 'class')).toContain('error');
    await page.close();
  });

  it('options: importing a backup merges profiles and skips invalid entries', async () => {
    const page = await openOptions();
    page.once('dialog', dialog => dialog.accept());
    await page.evaluate(chooseTextFile, { inputId: 'importFile', name: 'backup.json', type: 'application/json', content: BACKUP_FILE });
    await expect.poll(() => page.textContent('#backupStatus'))
      .toBe('Imported 1 new profile and 3 new sites (skipped 1 invalid entry)');
    expect(await page.evaluate(profilesByName)).toEqual({ Default: ['blocked.test', 'a.test', 'b.test'], Work: ['other.test'], Evening: ['tv.test'] });
    expect(await page.$$eval('#profileSelector option', options => options.map(o => o.textContent))).toContain('Evening');
    await page.close();
  });

  it('options: export downloads a backup with every profile', async () => {
    const page = await openOptions();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#tab-settings').then(() => page.click('#exportBackup'))]);
    expect(download.suggestedFilename()).toMatch(/^focus-guard-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const backup = JSON.parse(readFileSync(await download.path(), 'utf8'));
    expect(backup.format).toBe('focus-guard-backup');
    expect(Object.values(backup.profiles).map(p => (p as { name: string }).name).sort()).toEqual(['Default', 'Work']);
    await page.close();
  });

  it('options: Reset All asks first; cancelling keeps everything', async () => {
    const page = await openOptions();
    await page.click('#tab-settings');
    let message = '';
    page.once('dialog', dialog => { message = dialog.message(); dialog.dismiss(); });
    await page.click('#resetSettings');
    await sleep(300);
    expect(message).toMatch(/Reset everything/);
    expect(Object.keys(await page.evaluate(profilesByName)).sort()).toEqual(['Default', 'Work']);

    page.once('dialog', dialog => dialog.accept());
    await page.click('#resetSettings');
    await expect.poll(() => page.evaluate(profilesByName)).toEqual({ Default: [] });
    await page.close();
  });

  it('options: the badge and the delete button follow the active profile, and everything fits a small phone', async () => {
    const long = `${'a'.repeat(60)}.${'b'.repeat(60)}.test`;
    await ext.seed({ default: { name: 'Default', domains: [long] }, work: { name: 'W'.repeat(40), domains: [] } }, 'default');
    const page = await openOptions();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect.poll(() => page.textContent('#profileName')).toBe('Default');
    expect(await page.textContent('#siteCount')).toBe('1 site');
    expect(await page.isDisabled('#deleteProfile')).toBe(true);
    await page.selectOption('#profileSelector', 'work');
    await expect.poll(() => page.textContent('#profileName')).toBe('W'.repeat(40));
    expect(await page.textContent('#deleteProfile')).toBe(`Delete ${'W'.repeat(40)} profile`);
    expect(await page.isDisabled('#deleteProfile')).toBe(false);
    // 270 and 205: an ordinary phone with the text size at 1.5x and 2x
    for (const width of [320, 270, 205]) {
      await page.setViewportSize({ width, height: 640 });
      for (const profile of ['work', 'default']) {
        await page.selectOption('#profileSelector', profile);
        for (const tab of ['#tab-domains', '#tab-appearance', '#tab-settings']) {
          await page.click(tab);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} ${profile} ${tab}`).toBeLessThanOrEqual(width);
        }
      }
    }
    await page.close();
  });

  it('popup and blocked page: fit an Android phone with large text', async () => {
    const page = await ext.context.newPage();
    for (const width of [270, 205]) {
      await page.setViewportSize({ width, height: 560 });
      await page.goto(`${ext.origin}/popup.html`);
      await page.evaluate(() => document.body.classList.add('android'));
      await expect.poll(() => page.isVisible('#profileSelectorContainer')).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `popup ${width}`).toBeLessThanOrEqual(width);
      await page.goto(`${ext.origin}/blocked.html?url=${encodeURIComponent('https://blocked.test/')}&profile=Work`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `blocked ${width}`).toBeLessThanOrEqual(width);
    }
    await page.close();
  });

  it('options: a duplicate profile name is explained under the field', async () => {
    const page = await openOptions();
    await page.click('#tab-settings');
    await page.fill('#profileNameInput', 'work');
    await page.click('#addProfile');
    await expect.poll(() => page.isVisible('#profileNameInput-error')).toBe(true);
    expect(await page.textContent('#profileNameInput-error')).toBe('A profile named "work" already exists');
    await page.close();
  });

  it('follows the system dark mode setting', async () => {
    const page = await openOptions();
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(20, 25, 27)');
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(250, 251, 251)');
    await page.close();
  });

  it('popup: long addresses keep their remove button, and focus stays in the list', async () => {
    const popup = await ext.context.newPage();
    await popup.setViewportSize({ width: 360, height: 640 });
    await popup.goto(`${ext.origin}/popup.html`);
    const long = `${'a'.repeat(60)}.${'b'.repeat(60)}.test`;
    for (const domain of [long, 'last.test']) {
      await popup.fill('#domainInput', domain);
      await popup.press('#domainInput', 'Enter');
      await expect.poll(() => popup.inputValue('#domainInput')).toBe('');
    }
    const sites = await popup.locator('#domainList li').count();
    expect(await popup.textContent('#siteCount')).toBe(`${sites} sites`);
    const box = await popup.locator(`[data-domain="${long}"]`).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    expect(await popup.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    // Removing with the keyboard moves on to the next site, then to the one before
    const focused = () => popup.evaluate(() => (document.activeElement as HTMLElement).dataset.domain);
    await popup.focus(`[data-domain="${long}"]`);
    await popup.keyboard.press('Enter');
    await expect.poll(focused).toBe('last.test');
    await popup.keyboard.press('Enter');
    await expect.poll(() => popup.textContent('#siteCount')).toBe(`${sites - 2} site${sites === 3 ? '' : 's'}`);
    expect(await popup.evaluate(() => document.activeElement?.className)).toBe('remove-btn');
    await popup.close();
  });

  it('popup: holding Enter on a remove button removes only that site', async () => {
    await ext.seed({ default: { name: 'Default', domains: ['a.test', 'b.test', 'c.test', 'd.test', 'e.test'] } }, 'default');
    const popup = await ext.context.newPage();
    await popup.goto(`${ext.origin}/popup.html`);
    await popup.focus('[data-domain="b.test"]');
    // Every down after the first, without an up, is a key repeat
    for (let i = 0; i < 8; i++) {
      await popup.keyboard.down('Enter');
      await popup.waitForTimeout(100);
    }
    await popup.keyboard.up('Enter');
    expect(await popup.$$eval('#domainList li', items => items.map(item => item.textContent))).toEqual(['a.test', 'c.test', 'd.test', 'e.test']);
    await popup.close();
  });

  it('popup: shows the profile selector only when there is more than one profile', async () => {
    const popup = await ext.context.newPage();
    await popup.goto(`${ext.origin}/popup.html`);
    await expect.poll(() => popup.isVisible('#profileSelectorContainer')).toBe(true);
    // The badge names the active profile and follows the selector
    expect(await popup.textContent('#profileName')).toBe('Default');
    await popup.selectOption('#profileSelector', 'work');
    await expect.poll(() => popup.textContent('#profileName')).toBe('Work');
    await ext.seed({ default: { name: 'Default', domains: [] } }, 'default');
    await expect.poll(() => popup.isVisible('#profileSelectorContainer')).toBe(false);
    expect(await popup.textContent('#domainList')).toContain('No sites blocked yet');
    await popup.close();
  });
});
