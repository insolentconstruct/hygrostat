// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Extras: closed groups that flag changed values, and titles that link their documentation
// without toggling a control. Desktop and phone widths, mouse and keyboard; nothing is built.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases.at(-1);
const { defaults, templates } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
const { featureHelp } = await import(pathToFileURL(resolve(site, 'js/help.js')).href);
const { EXTRA_GROUPS, extraGroup, extraControl, placeable, changes } = await import(pathToFileURL(resolve(site, 'js/layout.js')).href);
const extras = release.profile.features.filter((f) => (f.default_in_block === false && !f.amount) || !placeable(f));
const groups = EXTRA_GROUPS.map(([group]) => group).filter((group) => extras.some((f) => extraGroup(f) === group));
// Page IDs follow the group's place in EXTRA_GROUPS, whichever groups a release shows.
const groupId = (group) => EXTRA_GROUPS.findIndex(([name]) => name === group);
const sw = extras.find((f) => extraControl(f) === 'switch' && featureHelp(f, release).url);
assert(sw, 'the newest release has a switch Extra with documentation');
const swGroup = groupId(extraGroup(sw));
const menu = extras.find((f) => extraControl(f) === 'select' && f.id !== 31 && extraGroup(f) !== extraGroup(sw));
const detailed = extras.find((f) => featureHelp(f, release).details && extraGroup(f) !== extraGroup(sw));
const numbers = extras.filter((f) => extraControl(f) === 'number');
// The number's next Extra has a title link; a switch shares its group.
const neighbour = extras[extras.indexOf(numbers[0]) + 1];
const toggleable = extras.find((f) => extraControl(f) === 'switch' && extraGroup(f) === extraGroup(numbers[0]));
assert(menu && detailed && numbers.length && featureHelp(neighbour, release).url && toggleable,
  'the newest release has a menu, details, a number Extra followed by a linked one, and a switch beside it');
// Each group's count of Extras that differ from the Drizzlet defaults.
const changed = (entries) => groups.map((group) => changes(entries, defaults(release.profile), release.profile)
  .filter((f) => extras.includes(f) && extraGroup(f) === group).length);
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[1280, 1000], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      const opened = [];
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        // A documentation link answers 204, so following it leaves the editor in place.
        if (url.origin === 'https://github.com') { opened.push(url.href); return route.fulfill({ status: 204 }); }
        if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
        return route.continue();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(base);
      await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
      if (await page.inputValue('#release') !== release.tag) await page.selectOption('#release', release.tag);
      await until(async () => await page.locator(`#extra-${sw.id}`).count() === 1);
      const fp = await page.textContent('#fingerprint');
      const flags = () => Promise.all(groups.map(async (group) => {
        const flag = page.locator(`#extras-changed-${groupId(group)}:not([hidden])`);
        return await flag.count() ? Number((await flag.textContent()).match(/^(\d+) changed from default$/)[1]) : 0;
      }));

      // Every group starts closed, labelled by its name, with nothing flagged at the defaults.
      assert.deepEqual(await page.locator('#extras [id^=extras-group-]').allTextContents(), groups);
      for (const group of groups) {
        const n = groupId(group);
        const toggle = page.getByRole('button', { name: group, exact: true });
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false', `${group} starts closed`);
        assert.equal(await toggle.getAttribute('aria-controls'), `extras-list-${n}`);
        assert(await page.isHidden(`#extras-list-${n}`));
        assert.equal(await page.getByRole('heading', { level: 3, name: group, exact: true }).count(), 1, 'the toggle sits in its heading');
        const box = await toggle.boundingBox();
        assert(box.height >= 43.99, `${group}: 44px target`);
      }
      assert.deepEqual(await flags(), changed(defaults(release.profile)));
      assert.equal(await page.locator('#extras').getByRole('switch').count(), 0, 'closed groups hide their controls');
      // A firmware switch relinks a kept Extra's title to that release's documentation.
      const other = manifest.releases.findLast((r) => r.tag !== release.tag && r.profile.features.some((f) => f.id === sw.id));
      const docs = async () => await page.getAttribute(`#extra-${sw.id}-link`, 'href');
      for (const shown of [other, release]) {
        await page.selectOption('#release', shown.tag);
        if (await page.isVisible('#release-switch')) await page.click('#release-switch');
        await until(async () => await docs() === featureHelp(sw, shown).url);
      }
      await until(async () => await page.textContent('#fingerprint') === fp);

      // The keyboard opens and closes a group; focus stays on its toggle.
      const toggle = `#extras-toggle-${swGroup}`;
      await page.focus(toggle);
      await page.keyboard.press('Enter');
      await until(async () => await page.isVisible(`#extras-list-${swGroup}`));
      assert.equal(await page.getAttribute(toggle, 'aria-expanded'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement.id), toggle.slice(1));
      await page.keyboard.press('Space');
      await until(async () => await page.isHidden(`#extras-list-${swGroup}`));
      await page.keyboard.press('Space');
      await until(async () => await page.isVisible(`#extras-list-${swGroup}`));

      // A title with documentation is a link outside any label; the control keeps the plain title as its name.
      const title = page.getByRole('link', { name: `${sw.name} documentation`, exact: true });
      assert.equal(await title.count(), 1);
      assert.equal(await title.getAttribute('href'), featureHelp(sw, release).url);
      assert(await page.locator('#extras a.extra-title').evaluateAll((links) => links.length && links.every((a) => !a.closest('label'))),
        'no documentation link inside a label');
      const control = page.getByRole('switch', { name: sw.name, exact: true });
      assert.equal(await control.count(), 1, 'the switch is named by the title alone');
      assert.equal(await control.isChecked(), false);
      // Following the link, by mouse or keyboard, leaves the switch and the setup alone.
      // Each try gets its own address, so no browser skips a repeated navigation.
      const retarget = (n) => title.evaluate((a, n) => { const url = new URL(a.href); url.searchParams.set('try', n); a.href = url; }, n);
      const untouched = async (how) => {
        assert.equal(await control.isChecked(), false, `${how}: the link does not toggle the switch`);
        assert.equal(await page.textContent('#fingerprint'), fp, `${how}: the setup is unchanged`);
        assert.equal(new URL(page.url()).origin, new URL(base).origin, `${how}: the editor stays open`);
      };
      await retarget(1);
      await title.click();
      await until(async () => opened.length === 1);
      await untouched('click');
      await retarget(2);
      await title.focus();
      await page.keyboard.press('Enter');
      await until(async () => opened.length === 2);
      await untouched('Enter');
      // Tab moves from the link to its switch; Space toggles it, flags the group and keeps it open and focused.
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}`);
      await page.keyboard.press('Space');
      const on = changed(defaults(release.profile)).map((count, i) => count + (groups[i] === extraGroup(sw)));
      await until(async () => (await flags()).join() === on.join());
      assert.equal(await page.getAttribute(toggle, 'aria-expanded'), 'true', 'an edit keeps the group open');
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}`);
      assert.equal(await page.getByRole('button', { name: `${extraGroup(sw)}, ${on[groups.indexOf(extraGroup(sw))]} changed from default`, exact: true }).count(), 1,
        'the flag is part of the toggle name');
      // Closed, the group still flags the change.
      await page.click(toggle);
      await until(async () => await page.isHidden(`#extras-list-${swGroup}`));
      assert.equal(await page.isVisible(`#extras-changed-${swGroup}`), true);
      await page.click(toggle);
      await page.focus(`#extra-${sw.id}`);
      await page.keyboard.press('Space');
      await until(async () => await page.textContent('#fingerprint') === fp);
      assert.deepEqual(await flags(), changed(defaults(release.profile)));

      // A menu Extra flags its own group too; toggling another group leaves an open More alone.
      const menuGroup = `#extras-toggle-${groupId(extraGroup(menu))}`;
      await page.click(menuGroup);
      await page.selectOption(`#extra-${menu.id}`, '1');
      await until(async () => await page.isVisible(`#extras-changed-${groupId(extraGroup(menu))}`));
      await page.selectOption(`#extra-${menu.id}`, '0');
      await until(async () => await page.textContent('#fingerprint') === fp);
      const detailedGroup = `#extras-toggle-${groupId(extraGroup(detailed))}`;
      if (await page.getAttribute(detailedGroup, 'aria-expanded') === 'false') await page.click(detailedGroup);
      await page.click(`#extra-${detailed.id}-more summary`);
      await page.click(toggle);
      await page.click(toggle);
      assert.equal(await page.getAttribute(`#extra-${detailed.id}-more`, 'open'), '', 'another group\'s More stays open');
      assert.deepEqual(await flags(), changed(defaults(release.profile)));

      // A number keeps its name, and Enter applies a value with focus kept on the field.
      const [number] = numbers;
      const numberGroup = `#extras-toggle-${groupId(extraGroup(number))}`;
      if (await page.getAttribute(numberGroup, 'aria-expanded') === 'false') await page.click(numberGroup);
      assert.equal(await page.getByRole('spinbutton', { name: number.name, exact: true }).count(), 1);
      await page.fill(`#extra-${number.id}`, '7');
      await page.keyboard.press('Enter');
      await until(async () => await page.isVisible(`#extras-changed-${groupId(extraGroup(number))}`));
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${number.id}`, 'focus survives the re-render');
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // A header click with an edit pending still closes the group, and the edit is saved.
      await page.fill(`#extra-${number.id}`, '9');
      await page.click(numberGroup);
      await until(async () => await page.isVisible(`#extras-changed-${groupId(extraGroup(number))}`));
      assert.equal(await page.getAttribute(numberGroup, 'aria-expanded'), 'false', 'the click closes the group');
      assert(await page.isHidden(`#extras-list-${groupId(extraGroup(number))}`));
      assert.equal(await page.inputValue(`#extra-${number.id}`), '9', 'the value is kept');
      await until(async () => await page.textContent('#fingerprint') !== fp);
      await page.click(numberGroup);
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // With an edit pending, a click on another Extra's title link or switch still lands, and the edit is saved.
      const link = page.locator(`#extra-${neighbour.id}-link`);
      const original = await link.getAttribute('href');
      await link.evaluate((a) => { const url = new URL(a.href); url.searchParams.set('try', 'pending'); a.href = url; });
      const before = opened.length;
      await page.fill(`#extra-${number.id}`, '8');
      await link.click();
      await until(async () => opened.length === before + 1);
      await until(async () => await page.inputValue(`#extra-${number.id}`) === '8' && await page.textContent('#fingerprint') !== fp);
      await link.evaluate((a, href) => { a.href = href; }, original);
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      await page.fill(`#extra-${number.id}`, '6');
      await page.click(`#extra-${toggleable.id}`);
      await until(async () => await page.isChecked(`#extra-${toggleable.id}`));
      assert.equal(await page.inputValue(`#extra-${number.id}`), '6', 'the pending value is saved too');
      const both = changed(defaults(release.profile)).map((count, i) => count + 2 * (groups[i] === extraGroup(number)));
      await until(async () => (await flags()).join() === both.join());
      await page.click(`#extra-${toggleable.id}`);
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // The same goes for the edited Extra's own title, by click and by Shift+Tab.
      const own = page.locator(`#extra-${number.id}-link`);
      // Left as rendered: the row keeps a title only while it matches a fresh one.
      await page.fill(`#extra-${number.id}`, '4');
      await own.click();
      await until(async () => opened.length === before + 2);
      await until(async () => await page.inputValue(`#extra-${number.id}`) === '4' && await page.textContent('#fingerprint') !== fp);
      const four = await page.textContent('#fingerprint');
      await page.fill(`#extra-${number.id}`, '3');
      await page.keyboard.press('Shift+Tab');
      await until(async () => ![fp, four].includes(await page.textContent('#fingerprint')));
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${number.id}-link`, 'Shift+Tab reaches the title');
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // Tab after an edit reaches the next control (#86).
      await page.fill(`#extra-${number.id}`, '5');
      await page.keyboard.press('Tab');
      await until(async () => await page.textContent('#fingerprint') !== fp);
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${neighbour.id}-link`, 'Tab keeps going');
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);

      // A starting point that changes Extras flags their groups.
      const stock = templates(release.profile)['Stock plus fixes'];
      assert(changed(stock).some((count) => count > 0), 'the template changes some Extras');
      await page.getByRole('button', { name: 'Stock plus fixes', exact: true }).click();
      await until(async () => (await flags()).join() === changed(stock).join());

      // More appears only with real details, and every title with documentation links it.
      for (const group of groups) {
        const n = groupId(group);
        if (await page.getAttribute(`#extras-toggle-${n}`, 'aria-expanded') === 'false') await page.click(`#extras-toggle-${n}`);
      }
      for (const f of extras) {
        const help = featureHelp(f, release);
        assert.equal(await page.locator(`#extra-${f.id}-more`).count(), help.details ? 1 : 0, `${f.name}: More only with details`);
        if (help.details) assert.equal(await page.textContent(`#extra-${f.id}-details`), help.details);
        assert.equal(await page.locator(`a.extra-title:has(#extra-${f.id}-name)`).count(), help.url ? 1 : 0);
        if (help.url) assert.equal(await page.getAttribute(`#extra-${f.id}-link`, 'href'), help.url, `${f.name}: its own documentation`);
        const box = await page.locator(`.extra-title:has(#extra-${f.id}-name)`).boundingBox();
        if (help.url) assert(box.height >= 43.99, `${f.name} title: 44px target`);
        assert(box.x >= 0 && box.x + box.width <= width, `${f.name} title fits the width`);
      }
      assert.equal(await page.locator('#extras').getByText('Documentation', { exact: true }).count(), 0, 'no separate Documentation link');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'open Extras do not widen the page');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log(`PASS ${name}: Extras groups start closed and flag changes; titles link documentation without toggling switches, by mouse and keyboard, at desktop and phone widths.`);
  } finally { await browser.close(); }
}
