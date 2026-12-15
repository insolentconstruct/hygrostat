// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Beta 3 profile-only options (25-30, 32 and 33) and the Plaits bank (31) on a synthetic release; no firmware image is built or offered.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { showExtra } from './extras_helper.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const fixture = (file) => JSON.parse(readFileSync(new URL(`fixtures/${file}`, import.meta.url)));
const additions = [fixture('idle-timeout-feature.json'), ...fixture('beta3-features.json')];
const bank = fixture('plaits-bank-feature.json');
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases[0];
release.profile.features.push(...additions, bank);
manifest.releases = [release];
const beta4Options = JSON.parse(readFileSync(`${site}/images/beta4-catalogue/index.json`))
  .profile.features.filter(({ id }) => id >= 34 && id <= 36);
const { unshare } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
const { featureHelp } = await import(pathToFileURL(resolve(site, 'js/help.js')).href);
const { bankWarning, EXTRA_GROUPS, extraGroup, placeable } = await import(pathToFileURL(resolve(site, 'js/layout.js')).href);
// Value 0 is the stock or default choice, so the menu marks it only when its label does not.
const labels = (f) => f.values.map((v, i) => i === 0 && !/\b(stock|default)\b/i.test(v) ? `${v} (${[25, 28, 31].includes(f.id) ? 'default' : 'stock'})` : v);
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
    await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    const entries = async () => unshare(await page.getAttribute('#share', 'href'), [release]).entries;
    const startingFP = await page.textContent('#fingerprint');
    // Extras: labelled groups from the ID table; each title links its documentation, and More holds only real details.
    const extras = release.profile.features.filter((f) => f.default_in_block === false || !placeable(f));
    assert.deepEqual(await page.locator('#extras [id^=extras-group-]').allTextContents(),
      ['Grains and pitch', 'Delay', 'Mix and reverb', 'Levels', 'Synths', 'Start-up', 'LEDs', 'Options page behaviour']);
    const groups = { 'Grains and pitch': [23, 28, 30], Delay: [26], 'Mix and reverb': [24, 32, 33], Levels: [16], Synths: [31],
      'Resonator, exact values': [], 'Start-up': [15, 27, 29], LEDs: [17, 19, 20, 22], 'Options page behaviour': [25], Other: [] };
    // Later releases' IDs (Beta 4's 34–55) may join the table; Beta 3 shows only its own.
    const listed = (ids) => ids.filter((id) => release.profile.features.some((f) => f.id === id)).sort((x, y) => x - y);
    assert.deepEqual(Object.fromEntries(EXTRA_GROUPS.map(([group, ids]) => [group, listed(ids)])), groups);
    for (const [group, ids] of Object.entries(groups).filter(([, ids]) => ids.length)) {
      const shown = page.locator('#extras .extra-group').filter({ has: page.getByRole('heading', { level: 3 }).filter({ hasText: group }) });
      const controls = await shown.locator('.extra > select, .extra input[role=switch]').evaluateAll((list) => list.map((c) => Number(c.id.slice(6))));
      assert.deepEqual(controls.sort((x, y) => x - y), ids, group);
      assert(ids.every((id) => extraGroup({ id }) === group));
    }
    for (const f of extras) {
      const help = featureHelp(f, release);
      await showExtra(page, f.id);
      const title = page.locator(`a.extra-title:has(#extra-${f.id}-name)`);
      assert.equal(await title.getAttribute('href'), help.url);
      assert.equal(await title.getAttribute('aria-label'), `${await page.textContent(`#extra-${f.id}-name`)} documentation`);
      const box = await title.boundingBox();
      // Layout rounds to fractions of a pixel: 43.99997 is 44.
      assert(box.height >= 43.99 && box.width >= 44, `${f.name} title: 44px target`);
      if (help.details) {
        assert.equal(await page.isVisible(`#extra-${f.id}-details`), false, 'details start closed');
        await page.click(`#extra-${f.id}-more summary`);
        assert.equal(await page.textContent(`#extra-${f.id}-details`), help.details);
        const more = await page.locator(`#extra-${f.id}-more summary`).boundingBox();
        assert(more.height >= 44 && more.width >= 44, `${f.name} More: 44px target`);
        await page.click(`#extra-${f.id}-more summary`);
      } else assert.equal(await page.locator(`#extra-${f.id}-more`).count(), 0, 'no More without details');
      assert.equal(await page.locator(`#extra-${f.id}-start`).count(), f.id === 31 ? 1 : 0, 'only a value the module can change is a starting value');
    }
    assert.equal(await page.textContent('#extra-31-name'), 'Starting bank');
    assert.match(await page.textContent('#extra-31-about'), /\[A\]\+FREEZE usually steps the bank/);
    assert.equal(await page.textContent('#extra-31-start'), 'Starting value. Its own gesture changes it; your changes are saved.');
    assert.equal(await page.getAttribute('#extra-31', 'aria-describedby'), 'extra-31-about extra-31-start');
    assert.equal(await page.getAttribute('#extra-32', 'aria-describedby'), 'extra-32-about');
    for (const f of additions) {
      assert.equal(await page.inputValue(`#extra-${f.id}`), '0');
      assert.deepEqual(await page.locator(`#extra-${f.id} option`).allTextContents(), labels(f));
      assert.equal(await page.textContent(`#extra-${f.id}-about`), featureHelp(f, release).description);
      assert.equal(await page.locator(`#extra-${f.id}-place`).count(), 0, 'profile-only setting has no page placement');
      for (let value = 1; value < f.values.length; ++value) {
        await showExtra(page, f.id);
        await page.selectOption(`#extra-${f.id}`, String(value));
        await until(async () => (await entries()).some((e) => e.join() === [f.id, 1, value, 0, 0, 0].join()));
      }
      await showExtra(page, f.id);
      await page.selectOption(`#extra-${f.id}`, '0');
      await until(async () => await page.textContent('#fingerprint') === startingFP);
      assert(!(await entries()).some((e) => e[0] === f.id), 'Off leaves the entry out');
      await page.click('#browse');
      if (f.id >= 32) assert.equal(await page.locator(`section[aria-label="Sound"] #lib-${f.id}`).count(), 1, 'listed under Sound');
      await page.click(`#lib-${f.id}`);
      assert.equal(await page.textContent('#inspector-title'), f.name);
      assert.equal(await page.locator('#state-2').count(), 0);
      if (featureHelp(f, release).details) assert.equal(await page.textContent('#feature-details'), featureHelp(f, release).details);
      assert.equal(await page.locator('#where-page').count(), 0);
      assert((await page.getAttribute('#inspector a', 'href')).endsWith('#' + new URL(featureHelp(f, release).url).hash.slice(1)));
    }
    assert.deepEqual(await page.locator('#extra-28 option').allTextContents(), ['Normal (default)', 'Low', 'High']);
    assert.deepEqual(await page.locator('#extra-32 option').allTextContents(), ['Stock', 'Gentle']);
    assert.deepEqual(await page.locator('#extra-33 option').allTextContents(), ['Mix (stock)', 'Grains']);
    assert.equal(await page.isDisabled('#build'), false);

    // Plaits bank: Adjustable only, starts green, chosen in Extras with no placement.
    const bankHelp = featureHelp(bank, release);
    assert.equal(await page.inputValue('#extra-31'), '0');
    assert.deepEqual(await page.locator('#extra-31 option').allTextContents(), bank.values);
    assert.equal(await page.textContent('#extra-31-about'), bankHelp.description);
    assert.equal(await page.locator('#extra-31-place').count(), 0);
    assert(!(await page.textContent('#unplaced')).includes(bank.name), 'the bank is not listed as unplaced');
    assert(await page.isHidden('#bank-warning'), 'factory layout: no warning');
    for (const value of [1, 2, 0]) {
      await showExtra(page, 31);
      await page.selectOption('#extra-31', String(value));
      await until(async () => (await entries()).some((e) => e.join() === [31, 2, value, 0, 0, 0].join()));
    }
    await until(async () => await page.textContent('#fingerprint') === startingFP);
    await page.click('#browse');
    await page.click('#lib-31');
    assert.equal(await page.textContent('#inspector-title'), bank.name);
    assert.deepEqual(await Promise.all([0, 1, 2].map((s) => page.locator(`#state-${s}`).count())), [0, 0, 1]);
    assert.equal(await page.isChecked('#state-2'), true);
    assert.equal(await page.locator('#inspector .warn').count(), 0, 'no placement warning');
    assert.equal(await page.textContent('#feature-details'), bankHelp.details);
    for (const where of ['page', 'amount', 'action']) assert.equal(await page.locator(`#where-${where}`).count(), 0);

    // Synth start on [A] + FREEZE: a visible warning, and the build stays available.
    await page.click('#browse');
    await page.click('#lib-9');
    await page.selectOption('#where-action', '2');
    await page.click('#confirm-replace');
    await until(async () => (await entries()).some((e) => e[0] === 9 && e[5] === 2));
    const warning = bankWarning((await entries()), release.profile);
    assert.match(warning, /Synth start is on \[A\]\+FREEZE/);
    await until(async () => await page.isVisible('#bank-warning'));
    assert.equal(await page.textContent('#bank-warning'), warning);
    assert.equal(await page.textContent('#inspector-bank-warning'), warning);
    assert.equal(await page.isDisabled('#build'), false);
    await page.selectOption('#where-action', '3');
    await until(async () => (await entries()).some((e) => e[0] === 9 && e[5] === 3));
    await until(async () => await page.isHidden('#bank-warning'));
    assert.equal(await page.locator('#inspector-bank-warning').count(), 0);
    const unknownId = 254;
    const unknown = { ...additions.find((f) => f.id === 33), id: unknownId,
      name: 'Future option', default: [unknownId, 0, 0, 0, 0, 0] };
    release.profile.features.push(...beta4Options, unknown);
    const warnings = [];
    page.on('console', (message) => {
      if (message.type() === 'warning' && message.text().includes('Missing editor help')) warnings.push(message.text());
    });
    await page.reload();
    const fallback = 'No description available.';
    await until(async () => {
      assert.deepEqual(errors, []);
      return await page.locator(`#extra-${unknownId}`).count() === 1;
    });
    for (const f of beta4Options) {
      assert.equal(await page.textContent(`#extra-${f.id}-about`), featureHelp(f, release).description);
      assert.equal(await page.getAttribute(`a.extra-title:has(#extra-${f.id}-name)`, 'href'), featureHelp(f, release).url);
    }
    assert.equal(await page.textContent(`#extra-${unknownId}-about`), fallback);
    assert.equal(await page.locator(`#extra-${unknownId}-more`).count(), 0);
    assert.equal(await page.locator(`label.extra-title[for=extra-${unknownId}]:has(#extra-${unknownId}-name)`).count(), 1, 'no documentation: a plain label');
    await showExtra(page, unknownId);
    await page.selectOption(`#extra-${unknownId}`, '1');
    await until(async () => (await entries()).some((e) => e[0] === unknownId && e[2] === 1));
    assert.equal(await page.isDisabled('#build'), false);
    assert.deepEqual(warnings, [`Missing editor help for feature ID ${unknownId}.`]);
    release.profile.features.splice(-beta4Options.length - 1);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${name}: Extras grouped with details and documentation; Beta 3 options 25-30, 32 and 33 render, encode Fixed values, return to Off and link their documentation; Plaits bank starts and warns; missing help warns once and leaves the editor usable; no firmware built.`);
  } finally { await browser.close(); }
}
