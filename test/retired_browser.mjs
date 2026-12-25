// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// A release whose feature list marks Manual delay retired stops offering it,
// and still opens a setup that sets it. RC2, unchanged, is the control. No
// firmware image is built or offered.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const rc2 = manifest.releases.find((r) => r.tag === 'drizzlet-2026.12.12');
const current = structuredClone(rc2);
current.profile.features.find((f) => f.id === 53).name = 'Manual delay (retired)';
const { defaults, encodeProfile, share, unshare } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
const { place } = await import(pathToFileURL(resolve(site, 'js/layout.js')).href);
const entries = place(defaults(current.profile), current.profile, 53, 'action', 1);
const link = base + '#' + share(current, encodeProfile(entries, current.profile));
const fixedOff = base + '#' + share(current, encodeProfile([...defaults(current.profile), [53, 1, 0, 0, 0, 0]], current.profile));

for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    for (const release of [rc2, current]) {
      const retired = release === current;
      const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
        if (url.pathname.endsWith('/manifest.json')) return route.fulfill({ json: { ...manifest, releases: [release] } });
        return route.continue();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const load = async (url) => {
        await page.goto(url);
        await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
      };
      // Offered nowhere once retired: not for a gesture, not in the list, not as an Extra.
      await load(base);
      await page.click('#action-1');
      if (await page.locator('#choose-feature').count()) await page.click('#choose-feature');
      assert.equal(await page.locator('#lib-53').count(), retired ? 0 : 1);
      assert.equal(await page.locator('#lib-14').count(), 1, 'other gesture features stay');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#extra-53').count(), retired ? 0 : 1);
      // A setup that sets it opens, keeps it, and it can be removed.
      await page.goto('about:blank');
      await load(link);
      const slot = await page.getAttribute('#action-1', 'aria-label');
      assert.match(slot, retired ? /\[A\]\+SEED: Nothing, manual delay \(retired\), retired/ : /toggle delay/i);
      const saved = async () => unshare(await page.getAttribute('#share', 'href'), [release]).entries;
      assert((await saved()).some((e) => e.join() === '53,1,1,0,0,1'));
      assert.equal(await page.locator('#extra-53').count(), 1, 'a set one stays listed');
      assert.equal(await page.locator('.extra:has(#extra-53) input').count(), retired ? 0 : 1, 'no switch once retired');
      await page.click('#action-1');
      const help = await page.textContent('#inspector');
      if (retired) assert.match(help, /does nothing in this firmware/);
      else assert.doesNotMatch(help, /does nothing in this firmware/);
      // Once retired it can only be taken off: no state, value or gesture controls, and no swap.
      for (const control of ['#state-0', '#where-action']) assert.equal(await page.locator(control).count(), retired ? 0 : 1, control);
      await page.click('#action-2');
      await page.selectOption('#where-action', '1');
      assert.equal(await page.locator('#confirm-swap').count(), retired ? 0 : 1);
      await page.click('#confirm-back');
      await page.click('#action-1');
      await page.click('#clear-position');
      await until(async () => !(await saved()).some((e) => e[0] === 53 && e[1]));
      assert.equal(await page.locator('#extra-53').count(), retired ? 0 : 1);
      // A retired setting with a saved value, set or Fixed Off, is one plain row in Extras,
      // listed nowhere else; its button removes it and focus lands on the filter.
      for (const url of retired ? [link, fixedOff] : []) {
        await page.goto('about:blank');
        await load(url);
        const row = page.locator('.extra:has(#extra-53)');
        assert.equal(await row.locator('input, select').count(), 0);
        assert.equal(await row.locator('button, a').count(), 1);
        assert.match(await row.textContent(), /Manual delay \(retired\).*Retired: this setting does nothing/);
        assert.equal(await page.locator('#extra-53-goto').count(), 0, 'not in Your changes');
        await page.click('#browse');
        assert.equal(await page.locator('#lib-53').count(), 0);
        await page.keyboard.press('Escape');
        await page.click('.extra-group:has(#extra-53) h3 button');
        assert.equal((await page.textContent('#extra-53')).trim(), 'Remove saved setting');
        await page.press('#extra-53', 'Enter');
        await until(async () => !(await saved()).some((e) => e[0] === 53 && e[1]));
        assert.equal(await page.locator('#extra-53').count(), 0);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'extras-filter');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log(`PASS ${name}: retired Manual delay, with RC2 as the control`);
  } finally {
    await browser.close();
  }
}
