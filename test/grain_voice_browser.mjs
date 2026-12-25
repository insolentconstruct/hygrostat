// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Voice into grains plays the Waveshaping model: the build is refused while the
// option is on and that model is removed. RC2 plus the newer feature, as no
// listed release has it yet; no firmware is built.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { showExtra } from './extras_helper.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases.find((r) => r.tag === 'drizzlet-2026.12.12');
release.profile.features.push({ id: 61, name: 'Voice into grains', values: ['Off', 'One Plaits voice'], page: false, amount: false,
  action: false, stateless: false, synth_path: true, cpu: null, default: [61, 0, 0, 0, 0, 0], default_in_block: false,
  states: ['Off', 'Fixed'], saved: null });
const refusal = 'Voice into grains needs the Waveshaping model: restore it or turn the option off';

for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext();
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
      if (url.pathname.endsWith('/manifest.json')) return route.fulfill({ json: { ...manifest, releases: [release] } });
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    const built = async () => {
      await until(async () => await page.locator('#build').isEnabled());
      assert.equal(await page.textContent('#build-note'), '');
    };
    const refused = async () => {
      await until(async () => await page.textContent('#build-note') === refusal);
      assert(await page.locator('#build-note').isVisible());
      assert(await page.locator('#build').isDisabled());
    };
    // Control: with the model installed the option builds.
    await showExtra(page, 61);
    await page.click('#extra-61');
    await built();
    // Waveshaping is the second model of the first stock bank.
    await page.click('#palette-panel > summary');
    await page.getByLabel('Bank 1, slot 2').selectOption('8');
    await built();
    const waveshaping = page.getByRole('checkbox', { name: /^Waveshaping / });
    await waveshaping.uncheck();
    await refused();
    // Only the build is blocked: an edit made now is saved, shared and survives a reload.
    const before = await page.getAttribute('#share', 'href');
    await showExtra(page, 16);
    await page.click('#extra-16');
    await until(async () => ![null, before].includes(await page.getAttribute('#share', 'href')));
    assert(await page.locator('#save-profile').isEnabled());
    await page.reload();
    await refused();
    assert(await page.isChecked('#extra-16'), 'the edit survives a reload');
    assert(await page.isChecked('#extra-61'));
    // The reason stays when another click writes the status line.
    await page.click('#share');
    await until(async () => await page.textContent('#status') === 'Copy this address to share.');
    await refused();
    await showExtra(page, 61);
    if (await page.getAttribute('#palette-panel', 'open') === null) await page.click('#palette-panel > summary');
    await waveshaping.check();
    await built();
    // Turning the option off also lifts it.
    await waveshaping.uncheck();
    await refused();
    await page.click('#extra-61');
    await built();
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}: Voice into grains is refused without Waveshaping`);
  } finally {
    await browser.close();
  }
}
