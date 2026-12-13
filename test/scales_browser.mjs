// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { importedCost } from '../tools/import-costs.js';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
// Extras groups start closed: open the one holding a control before using it.
const showExtra = async (page, id) => {
  const toggle = page.locator(`.extra-group:has(#extra-${id}) h3 button`);
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
};
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases.find((r) => r.tag === 'drizzlet-2026.11.16');
// Exercise the pending V2 editor without inventing or offering a firmware image.
release.profile.version = 2; release.profile.size = 4096;
release.profile.features.find((f) => f.id === 1).values = Array.from({ length: 16 }, (_, i) => `Scale ${i}`);
const tail = { id: 24, name: 'Synth reverb tail', values: ['Keep (stock)', 'Clear'], states: ['Off', 'Fixed'],
  field: null, page: false, amount: false, action: false, stateless: false, synth_path: true,
  default_in_block: false, default: [24, 0, 0, 0, 0, 0] };
tail.cpu = importedCost(tail);
release.profile.features = release.profile.features.filter((f) => f.id !== 24);
release.profile.features.push(tail);
manifest.releases = [release];
const { unshare } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
      if (url.pathname.endsWith('/manifest.json')) return route.fulfill({ json: manifest });
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    await until(async () => await page.isVisible('#scale-editor') && await page.getAttribute('#summary', 'data-fingerprint'));
    const bank = async () => unshare(await page.getAttribute('#share', 'href'), [release]).scales;
    const openScales = async () => { await page.click('#scale-panel > summary'); await until(async () => await page.isVisible('.scale-list')); };
    // Pitch scales start collapsed; the summary opens them.
    assert.equal(await page.getAttribute('#scale-panel', 'open'), null);
    assert.equal(await page.isVisible('.scale-list'), false);
    assert.equal(await page.isVisible('#scale-panel > summary'), true);
    assert.equal(await page.textContent('#scale-panel > summary'), 'Pitch scales');
    const gap = await page.evaluate(() => document.querySelector('#advanced > summary').getBoundingClientRect().top -
      document.querySelector('#scale-panel > summary').getBoundingClientRect().bottom);
    assert(gap > -1 && gap < 8, `Pitch scales and Advanced sit ${gap}px apart`);
    const startingFP = await page.textContent('#fingerprint');
    assert.equal(await page.inputValue('#extra-24'), '0');
    assert.deepEqual(await page.locator('#extra-24 option').allTextContents(), ['Keep (stock)', 'Clear']);
    assert.equal(await page.locator('#extra-24-place').count(), 0, 'event-only setting has no page placement');
    await showExtra(page, 24);
    await page.selectOption('#extra-24', '1');
    await until(async () => unshare(await page.getAttribute('#share', 'href'), [release]).entries.some((e) => e[0] === 24 && e[1] === 1 && e[2] === 1));
    assert.equal(await page.locator('[id^="cpu"]').count(), 0);
    assert.equal(await page.isDisabled('#build'), false);
    await page.click('#browse');
    await page.click('#lib-24');
    assert.equal(await page.textContent('#inspector-title'), 'Synth reverb tail');
    assert.equal(await page.locator('#state-2').count(), 0);
    assert.equal(await page.locator('#where-page').count(), 0);
    assert((await page.getAttribute('#inspector a', 'href')).endsWith('#synth-reverb-tail'));
    await showExtra(page, 24);
    await page.selectOption('#extra-24', '0');
    await until(async () => await page.textContent('#fingerprint') === startingFP);
    assert(!unshare(await page.getAttribute('#share', 'href'), [release]).entries.some((e) => e[0] === 24));
    assert.equal(await bank(), null);
    await page.focus('#scale-panel > summary');
    await page.keyboard.press('Enter');
    await until(async () => await page.isVisible('.scale-list'));
    assert.equal(await page.getAttribute('#scale-panel', 'open'), '');
    assert.equal(await page.locator('.scale-list li').count(), 8);
    // Up, Down and Remove line up across rows whatever the pattern name (#25).
    const columns = await page.$$eval('.scale-list li', (rows) => rows.map((row) =>
      [...row.querySelectorAll('button')].slice(1).map((b) => Math.round(b.getBoundingClientRect().left))));
    assert(new Set(columns.map((x) => x.join())).size === 1, `${name}: scale row buttons misaligned ${JSON.stringify(columns)}`);
    await page.getByRole('button', { name: 'Move Major up', exact: true }).click();
    await until(async () => await page.locator('.scale-list button').first().textContent() === 'Major' && (await bank())?.[0]?.id === 3);
    assert.deepEqual((await bank()).map((s) => s.id).slice(0, 2), [3, 2]);
    await page.getByRole('button', { name: 'Add scale', exact: true }).click();
    await page.fill('#scale-name', '<Custom & scale>');
    await page.fill('#scale-repeat', '1901.955');
    await page.fill('#scale-notes', '0, 300, 701.955');
    await page.fill('#scale-color', '#123456');
    await page.selectOption('#scale-pulses', '2');
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    await until(async () => (await bank())?.some((s) => s.name === '<Custom & scale>'));
    const edited = (await bank()).find((s) => s.name === '<Custom & scale>');
    assert(edited); assert.equal(edited.id, 10); assert.deepEqual(edited.color, [18, 52, 86]); assert.equal(edited.pulses, 2);
    assert.equal(edited.notes.length, 3);
    assert.equal(await page.locator('[id^="cpu"]').count(), 0);
    assert.equal(await page.isDisabled('#build'), false);
    const shared = await page.getAttribute('#share', 'href');
    await page.reload();
    await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    // The hash changes only when the user follows the share link.
    await page.goto(base + shared);
    await until(async () => (await bank())?.some((s) => s.name === '<Custom & scale>'));
    assert.deepEqual((await bank()).find((s) => s.id === 10), edited);
    assert.equal(await page.getAttribute('#scale-panel', 'open'), null, 'a shared bank still starts collapsed');
    await openScales();
    await page.getByRole('button', { name: 'Remove <Custom & scale>', exact: true }).click();
    assert(!(await bank()).some((s) => s.id === 10));
    // An error opens collapsed scales so it stays visible.
    await page.click('#scale-panel > summary');
    await until(async () => await page.getAttribute('#scale-panel', 'open') === null);
    await page.setInputFiles('#scale-import', { name: 'example.scl', mimeType: 'text/plain', buffer: Buffer.from('Invalid Scala') });
    await until(async () => (await page.textContent('#scale-error')).includes('Invalid Scala'));
    assert.equal(await page.isVisible('#scale-error'), true);
    assert.equal(await page.inputValue('#scale-import'), '', 'failed import clears the file selection for retry');
    // Retry the same filename; a delayed read must preserve concurrent edits.
    await page.evaluate(() => {
      const original = File.prototype.text;
      File.prototype.text = async function() {
        const text = await original.call(this);
        await new Promise((done) => { window.finishScaleRead = done; });
        return text;
      };
    });
    await page.setInputFiles('#scale-import', { name: 'example.scl', mimeType: 'text/plain', buffer: Buffer.from('Imported scale\n3\n400.0\n3/2\n2/1\n') });
    await until(async () => await page.evaluate(() => typeof window.finishScaleRead === 'function'));
    await page.getByRole('button', { name: 'Remove Fifths', exact: true }).click();
    await page.evaluate(() => window.finishScaleRead());
    await until(async () => (await bank())?.some((s) => s.name === 'Imported scale'));
    assert.equal((await bank()).find((s) => s.name === 'Imported scale').id, 2);
    assert(!(await bank()).some((s) => s.name === 'Fifths'));
    await page.fill('#scale-notes', '0 700 700');
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    assert.match(await page.textContent('#status'), /increase/);
    assert.equal((await bank()).find((s) => s.name === 'Imported scale').notes.length, 3);
    assert.match(await page.textContent('#scale-error'), /increase/);
    // A file with an empty description takes its file name; unedited notes keep their stored values.
    const ratios = ['16/15', '9/8', '6/5', '5/4', '4/3', '45/32', '3/2', '8/5', '5/3', '9/5', '15/8'];
    await page.evaluate(() => { window.finishScaleRead = null; });
    await page.setInputFiles('#scale-import', { name: 'just.scl', mimeType: 'text/plain',
      buffer: Buffer.from(`! just.scl\n!\n\n 12\n!\n ${ratios.join('\n ')}\n 2/1\n`) });
    await until(async () => await page.evaluate(() => typeof window.finishScaleRead === 'function'));
    await page.evaluate(() => window.finishScaleRead());
    await until(async () => (await bank())?.some((s) => s.name === 'just'));
    assert.match(await page.textContent('#status'), /imported as “just”/);
    const just = (await bank()).find((s) => s.name === 'just').notes;
    assert.deepEqual(just, [0, ...ratios.map((r) => Math.fround(12 * Math.log2(r.split('/')[0] / r.split('/')[1])))]);
    await page.fill('#scale-name', 'Just');
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    await until(async () => (await bank())?.some((s) => s.name === 'Just'));
    assert.deepEqual((await bank()).find((s) => s.name === 'Just').notes, just, 'a name edit leaves the notes bit for bit');
    await page.fill('#scale-notes', '0 111.7313 701.955');
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    await until(async () => (await bank())?.find((s) => s.name === 'Just')?.notes.length === 3);
    assert.deepEqual((await bank()).find((s) => s.name === 'Just').notes, [0, 1.117313, 7.01955].map(Math.fround), 'edited notes are read as typed');
    // Likewise the repeat: 16/15 is not the 111.7313 cents shown.
    await page.evaluate(() => { window.finishScaleRead = null; });
    await page.setInputFiles('#scale-import', { name: 'narrow.scl', mimeType: 'text/plain', buffer: Buffer.from('Narrow\n1\n16/15\n') });
    await until(async () => await page.evaluate(() => typeof window.finishScaleRead === 'function'));
    await page.evaluate(() => window.finishScaleRead());
    await until(async () => (await bank())?.some((s) => s.name === 'Narrow'));
    assert.equal(await page.inputValue('#scale-repeat'), '111.7313');
    await page.fill('#scale-name', 'Narrower');
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    await until(async () => (await bank())?.some((s) => s.name === 'Narrower'));
    assert.equal((await bank()).find((s) => s.name === 'Narrower').repeat, Math.fround(12 * Math.log2(16 / 15)), 'a name edit leaves the repeat bit for bit');
    assert.notEqual(Math.fround(1.117313), Math.fround(12 * Math.log2(16 / 15)));
    // A template restores its factory bank even after its named scale was removed.
    await page.click('#cell-1');
    await page.check('#state-1');
    await page.selectOption('#value', '6');
    await page.getByRole('button', { name: 'Remove Pentatonic minor', exact: true }).click();
    assert.equal(await page.inputValue('#value'), '0', 'removed fixed scale displays Off');
    await page.click('#more-templates');
    await page.click('#template-pitched-grains');
    assert.match(await page.textContent('#template-changes'), /default scale bank/);
    await page.click('#use-template');
    await until(async () => (await bank()) === null);
    assert.equal(unshare(await page.getAttribute('#share', 'href'), [release]).entries.find((e) => e[0] === 1)[2], 6);
    for (const scaleName of ['Fifths', 'Major', 'Minor', 'Pentatonic major', 'Pentatonic minor', 'Pelog', 'Raag Bhairav', 'Raag Shri']) {
      await page.getByRole('button', { name: `Remove ${scaleName}`, exact: true }).click();
    }
    await until(async () => (await bank())?.length === 0);
    await page.click('#more-templates');
    await page.click('#template-pitched-grains');
    await page.click('#use-template');
    await until(async () => (await bank()) === null);
    assert.equal(unshare(await page.getAttribute('#share', 'href'), [release]).entries.find((e) => e[0] === 1)[2], 6);
    await page.getByRole('button', { name: 'Add scale', exact: true }).click();
    await page.getByRole('button', { name: 'Restore default scales', exact: true }).click();
    assert.equal(await bank(), null);
    assert.equal(await page.locator('.scale-list li').count(), 8);
    // A chip asks before discarding an edited scale bank; Cancel keeps it.
    await page.getByRole('button', { name: 'Remove Pelog', exact: true }).click();
    await until(async () => (await bank())?.length === 7);
    await page.click('#preset-drizzlet');
    assert.match(await page.textContent('#preset-confirm-text'), /including your scale bank/);
    assert.match(await page.textContent('#preset-replace'), /restore default scales/);
    await page.click('#preset-cancel');
    assert.equal(await page.isVisible('#preset-confirm'), false);
    assert.equal((await bank())?.length, 7);
    await page.click('#preset-drizzlet');
    await page.click('#preset-replace');
    await until(async () => (await bank()) === null);
    assert.equal(await page.locator('.scale-list li').count(), 8);
    // A longest-allowed name wraps instead of pushing the buttons off a narrow desktop (#25).
    await page.setViewportSize({ width: 761, height: 1000 });
    await page.getByRole('button', { name: 'Add scale', exact: true }).click();
    await page.fill('#scale-name', 'W'.repeat(31));
    await page.getByRole('button', { name: 'Apply scale', exact: true }).click();
    await until(async () => (await bank())?.some((s) => s.name === 'W'.repeat(31)));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name}: scale list overflows at 761px`);
    const narrow = await page.$$eval('.scale-list li', (rows) => rows.map((row) =>
      [...row.querySelectorAll('button')].slice(1).map((b) => Math.round(b.getBoundingClientRect().left))));
    assert(new Set(narrow.map((x) => x.join())).size === 1, `${name}: rows misaligned at 761px ${JSON.stringify(narrow)}`);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${name}: V2 scale edit, stable reorder, import, invalid edits, shares and restore; no firmware built.`);
  } finally { await browser.close(); }
}
