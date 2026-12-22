// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Extras: closed topics that flag changed values, titles that link their
// documentation without toggling a control, descriptions on demand, the filter and Your changes.
// Desktop and phone widths, mouse and keyboard; nothing is built.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { showExtra } from './extras_helper.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases.at(-1);
const { defaults, templates, encodeProfile, fingerprint } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
const { featureHelp } = await import(pathToFileURL(resolve(site, 'js/help.js')).href);
const { EXTRA_GROUPS, extraGroup, extraControl, placeable, changes, restore } = await import(pathToFileURL(resolve(site, 'js/layout.js')).href);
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
// The number's next Extra, in the same topic, has a title link; a switch sits in another topic.
const neighbour = extras[extras.indexOf(numbers[0]) + 1];
const toggleable = extras.find((f) => extraControl(f) === 'switch' && extraGroup(f) !== extraGroup(numbers[0]));
assert(menu && detailed && numbers.length && featureHelp(neighbour, release).url && extraGroup(neighbour) === extraGroup(numbers[0]) && toggleable,
  'the newest release has a menu, details, a number Extra followed by a linked one, and a switch elsewhere');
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
      // Each flag counts and names the topic's changed Extras.
      const flags = () => Promise.all(groups.map(async (group) => {
        const flag = page.locator(`#extras-changed-${groupId(group)}:not([hidden])`);
        if (!await flag.count()) return 0;
        const [, count, names] = (await flag.textContent()).match(/^(\d+) changed: (.+)$/);
        assert.equal(names.split(', ').length, Number(count), `${group}: one name per change`);
        return Number(count);
      }));

      // Every topic starts closed, labelled by its name, with nothing flagged at the defaults.
      const section = page.getByRole('region', { name: 'Extras', exact: true });
      assert(await section.getByRole('heading', { name: 'Extras', level: 2 }).isVisible());
      assert.equal(await section.getByRole('heading', { level: 3 }).count(), groups.length);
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
      // Descriptions start hidden; they still describe each control.
      assert.equal(await page.locator('#extras .extra-about:visible').count(), 0, 'one line per Extra');
      assert.equal(await page.getAttribute(`#extra-${sw.id}-info`, 'aria-expanded'), 'false');
      assert.equal(await page.getAttribute(`#extra-${sw.id}`, 'aria-describedby'), `extra-${sw.id}-about`);
      assert.equal(await page.locator('#your-changes-list li').count(), 0);
      assert.equal(await page.textContent('#your-changes-title'), 'Your changes (0)', 'a closed summary at the top, empty at the defaults');
      assert.equal(await page.getAttribute('#your-changes-toggle', 'aria-expanded'), 'false');
      assert(await page.isHidden('#your-changes-list'));
      await page.click('#your-changes-toggle');
      assert(await page.isVisible('#your-changes-none'), 'opened, it says nothing differs');
      // A firmware switch relinks a kept Extra's title to that release's documentation.
      const other = manifest.releases.findLast((r) => r.tag !== release.tag && r.profile.features.some((f) => f.id === sw.id));
      const docs = async () => await page.getAttribute(`#extra-${sw.id}-link`, 'href');
      for (const shown of [other, release]) {
        await page.selectOption('#release', shown.tag);
        if (await page.isVisible('#release-switch')) await page.click('#release-switch');
        await until(async () => await docs() === featureHelp(sw, shown).url);
      }
      await until(async () => await page.textContent('#fingerprint') === fp);

      // Opening the first page is fixed only when that extra is set.
      const pageOrder = await page.textContent('#page-order');
      assert.match(pageOrder, /Reopening returns to the last page shown\./);
      const openingGroup = `#extras-toggle-${groupId('Options page behaviour')}`;
      await page.click(openingGroup);
      assert.equal(await page.textContent('#extra-38 option[value="0"]'), 'Last used (default)');
      await page.selectOption('#extra-38', '1');
      assert.match(await page.textContent('#page-order'), /Holding \[M\] always opens page 1; taps go .*skipping empty pages\.$/);
      await page.selectOption('#extra-38', '0');
      assert.equal(await page.textContent('#page-order'), pageOrder);
      await page.click(openingGroup);
      await until(async () => await page.textContent('#fingerprint') === fp);

      await page.click('#cell-1');
      assert.equal(await page.locator('#inspector .note').filter({ hasText: 'Used until you change' }).textContent(),
        'Used until you change it on the module, and after a settings reset. Values already saved by RC1 or later usually stay.');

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
      // The i button shows what the Extra does, and hides it again.
      const info = `#extra-${sw.id}-info`;
      assert.equal(await page.getAttribute(info, 'aria-controls'), `extra-${sw.id}-desc`);
      assert.equal(await page.getByRole('button', { name: `What ${sw.name} does`, exact: true }).count(), 1);
      const infoBox = await page.locator(info).boundingBox();
      assert(infoBox.width >= 43.99 && infoBox.height >= 43.99, 'i: 44px target');
      await page.click(info);
      await until(async () => await page.isVisible(`#extra-${sw.id}-about`));
      assert.equal(await page.getAttribute(info, 'aria-expanded'), 'true');
      assert.equal(await page.textContent(`#extra-${sw.id}-about`), featureHelp(sw, release).description);
      await page.focus(info);
      await page.keyboard.press('Enter');
      await until(async () => await page.isHidden(`#extra-${sw.id}-about`));
      assert.equal(await page.evaluate(() => document.activeElement.id), info.slice(1), 'focus stays on i');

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
      // Tab moves from the link past i to its switch; Space toggles it, flags the group and keeps it open and focused.
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}-info`);
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}`);
      await page.keyboard.press('Space');
      const on = changed(defaults(release.profile)).map((count, i) => count + (groups[i] === extraGroup(sw)));
      await until(async () => (await flags()).join() === on.join());
      assert.equal(await page.getAttribute(toggle, 'aria-expanded'), 'true', 'an edit keeps the group open');
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}`);
      assert.equal(await page.getByRole('button', { name: await page.textContent(`#extras-changed-${swGroup}`).then((flag) => `${extraGroup(sw)}, ${flag}`), exact: true }).count(), 1,
        'the flag is part of the toggle name');
      // Your changes lists it with its default, and the Changed filter keeps only it.
      await until(async () => await page.locator('#your-changes-list li').count() === 1);
      assert.match(await page.textContent(`#extras-changed-${swGroup}`), new RegExp(`^\\d+ changed: .*${sw.name}`), 'the flag names the change');
      assert.match(await page.textContent('#your-changes-list li'), new RegExp(`^${sw.name} On \\(default Off\\)Reset$`));
      assert.equal(await page.textContent('#your-changes-title'), 'Your changes (1)');
      assert(await page.isVisible('#your-changes-list li'), 'the opened list shows it');
      assert(await page.isHidden('#your-changes-none'));
      assert.equal(await page.textContent('#extras-changed-only'), 'Changed (1)');
      await page.click('#extras-changed-only');
      assert.equal(await page.getAttribute('#extras-changed-only', 'aria-pressed'), 'true');
      assert.deepEqual(await page.locator('#extras .extra:visible').evaluateAll((rows) => rows.map((row) => row.querySelector('[role=switch], select, input').id)), [`extra-${sw.id}`]);
      assert.equal(await page.locator('#extras .extra.changed').count(), 1, 'one row carries the LED');
      await page.click('#extras-changed-only');
      await until(async () => await page.locator('#extras .extra:visible').count() > 1);
      // Closed, the group still flags the change.
      await page.click(toggle);
      await until(async () => await page.isHidden(`#extras-list-${swGroup}`));
      assert.equal(await page.isVisible(`#extras-changed-${swGroup}`), true);
      // A name in Your changes opens its closed topic, past a filter that hides it, and focuses its control.
      await page.click(`#extra-${sw.id}-goto`);
      await until(async () => await page.evaluate(() => document.activeElement.id) === `extra-${sw.id}`);
      assert.equal(await page.getAttribute(toggle, 'aria-expanded'), 'true', 'the topic opens');
      await page.fill('#extras-filter', 'no such extra zzz');
      await page.click(`#extra-${sw.id}-goto`);
      await until(async () => await page.evaluate(() => document.activeElement.id) === `extra-${sw.id}`);
      assert.equal(await page.inputValue('#extras-filter'), '', 'the filter is cleared');
      assert(await page.isVisible(`#extra-${sw.id}`));
      // Reset in Your changes gives back the default bytes; the last one moves focus to the Extra's own control.
      await page.getByRole('button', { name: `Reset ${sw.name} to firmware default (Off)`, exact: true }).click();
      await until(async () => await page.textContent('#fingerprint') === fp);
      assert.equal(await page.isChecked(`#extra-${sw.id}`), false);
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${sw.id}`);
      assert.deepEqual(await flags(), changed(defaults(release.profile)));
      assert.equal(await page.textContent('#your-changes-title'), 'Your changes (0)');
      assert(await page.isVisible('#your-changes-none'));
      // The filter matches names, descriptions and values; topics with no match hide, and a miss says so.
      await page.fill('#extras-filter', sw.name.toUpperCase());
      await until(async () => await page.locator('#extras .extra:visible').count() >= 1);
      assert(await page.locator('#extras .extra:visible').evaluateAll((rows) => rows.every((row) => !row.closest('[hidden]'))));
      assert(await page.isVisible(`#extra-${sw.id}`), 'the match shows, its topic open');
      assert.equal(await page.locator('#extras .extra-group:visible').count(), await page.locator('#extras .extra-group:has(.extra:not([hidden]))').count());
      await page.fill('#extras-filter', 'no such extra zzz');
      await until(async () => await page.textContent('#extras-empty') === 'No extra matches.');
      assert.equal(await page.locator('#extras .extra-group:visible').count(), 0);
      await page.fill('#extras-filter', '');
      await until(async () => await page.textContent('#extras-empty') === '');
      assert.equal(await page.isVisible(`#extras-list-${swGroup}`), true, 'clearing the filter restores the topics as they were');
      // Descriptions shows every description; i still closes one.
      await page.click('#extras-descriptions');
      await until(async () => await page.isVisible(`#extra-${sw.id}-about`));
      assert.equal(await page.getAttribute('#extras-descriptions', 'aria-pressed'), 'true');
      await page.click(`#extra-${sw.id}-info`);
      await until(async () => await page.isHidden(`#extra-${sw.id}-about`));
      assert.equal(await page.getAttribute(`#extra-${sw.id}-info`, 'aria-expanded'), 'false');
      await page.click('#extras-descriptions');
      await until(async () => await page.isHidden(`#extra-${sw.id}-about`));
      assert.equal(await page.locator('#extras .extra-about:visible').count(), 0, 'turning Descriptions off closes them all');

      // A menu Extra flags its own group too; toggling another group leaves an open More alone.
      const menuGroup = `#extras-toggle-${groupId(extraGroup(menu))}`;
      if (await page.getAttribute(menuGroup, 'aria-expanded') === 'false') await page.click(menuGroup);
      await page.selectOption(`#extra-${menu.id}`, '1');
      await until(async () => await page.isVisible(`#extras-changed-${groupId(extraGroup(menu))}`));
      await page.selectOption(`#extra-${menu.id}`, '0');
      await until(async () => await page.textContent('#fingerprint') === fp);
      const detailedGroup = `#extras-toggle-${groupId(extraGroup(detailed))}`;
      if (await page.getAttribute(detailedGroup, 'aria-expanded') === 'false') await page.click(detailedGroup);
      await page.click(`#extra-${detailed.id}-info`);
      await page.click(`#extra-${detailed.id}-more summary`);
      await page.click(toggle);
      await page.click(toggle);
      assert.equal(await page.getAttribute(`#extra-${detailed.id}-more`, 'open'), '', 'another group\'s More stays open');
      await page.click(`#extra-${detailed.id}-info`);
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
      const toggleableGroup = `#extras-toggle-${groupId(extraGroup(toggleable))}`;
      if (await page.getAttribute(toggleableGroup, 'aria-expanded') === 'false') await page.click(toggleableGroup);
      await page.fill(`#extra-${number.id}`, '6');
      await page.click(`#extra-${toggleable.id}`);
      await until(async () => await page.isChecked(`#extra-${toggleable.id}`));
      assert.equal(await page.inputValue(`#extra-${number.id}`), '6', 'the pending value is saved too');
      const both = changed(defaults(release.profile)).map((count, i) => count + (groups[i] === extraGroup(number)) + (groups[i] === extraGroup(toggleable)));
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
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${number.id}-info`, 'Shift+Tab reaches the i beside the title');
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // With an edit pending, one click on the Extra's Reset in Your changes still lands.
      await page.fill(`#extra-${number.id}`, '4');
      await page.keyboard.press('Enter');
      await until(async () => await page.isVisible(`#extra-${number.id}-reset`));
      await page.fill(`#extra-${number.id}`, '6');
      await page.click(`#extra-${number.id}-reset`);
      await until(async () => await page.textContent('#fingerprint') === fp);
      // Also when the pending edit adds a row above the Reset: the list holds still under the press.
      const below = extras.slice(extras.indexOf(number) + 1).find((f) => extraControl(f) === 'select' && extraGroup(f) !== extraGroup(number));
      assert(below, 'a menu follows the number in Your changes');
      const belowGroup = `#extras-toggle-${groupId(extraGroup(below))}`;
      if (await page.getAttribute(belowGroup, 'aria-expanded') === 'false') await page.click(belowGroup);
      const choice = await page.$eval(`#extra-${below.id}`, (select) => [...select.options].find((o) => !o.selected && !o.disabled).value);
      await page.selectOption(`#extra-${below.id}`, choice);
      await until(async () => await page.isVisible(`#extra-${below.id}-reset`));
      await until(async () => await page.textContent('#fingerprint') !== fp);
      const one = await page.textContent('#fingerprint');
      await page.fill(`#extra-${number.id}`, '6');
      await page.click(`#extra-${below.id}-reset`);
      await until(async () => await page.inputValue(`#extra-${number.id}`) === '6' && await page.isHidden(`#extra-${below.id}-reset`));
      await until(async () => await page.textContent('#fingerprint') !== one);
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);
      // And when that edit hides its own row above, under Changed.
      await page.fill(`#extra-${number.id}`, '4');
      await page.keyboard.press('Enter');
      await page.selectOption(`#extra-${below.id}`, choice);
      await until(async () => await page.isVisible(`#extra-${below.id}-reset`));
      await page.click('#extras-changed-only');
      await page.fill(`#extra-${number.id}`, '');
      await page.click(`#extra-${below.id}-reset`);
      await until(async () => await page.textContent('#fingerprint') === fp);
      // Its name in Your changes still shows it, after the press commits it back to default under Changed.
      await page.click('#extras-changed-only');
      await page.fill(`#extra-${number.id}`, '4');
      await page.keyboard.press('Enter');
      await until(async () => await page.isVisible(`#extra-${number.id}-goto`));
      await page.click('#extras-changed-only');
      await page.fill(`#extra-${number.id}`, '');
      await page.click(`#extra-${number.id}-goto`);
      await until(async () => await page.textContent('#fingerprint') === fp);
      assert.equal(await page.getAttribute('#extras-changed-only', 'aria-pressed'), 'false');
      assert(await page.isVisible(`#extra-${number.id}`));
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${number.id}`);
      // Tab after an edit reaches the next control (#86).
      await page.fill(`#extra-${number.id}`, '5');
      await page.keyboard.press('Tab');
      await until(async () => await page.textContent('#fingerprint') !== fp);
      assert.equal(await page.evaluate(() => document.activeElement.id), `extra-${neighbour.id}-link`, 'Tab keeps going');
      await page.fill(`#extra-${number.id}`, '');
      await page.keyboard.press('Enter');
      await until(async () => await page.textContent('#fingerprint') === fp);

      // A starting point that changes Extras flags their groups and lists each one in Your changes.
      const stock = templates(release.profile)['Stock plus fixes'];
      assert(changed(stock).some((count) => count > 0), 'the template changes some Extras');
      await page.getByRole('button', { name: 'Stock plus fixes', exact: true }).click();
      await until(async () => (await flags()).join() === changed(stock).join());
      const listedIds = changes(stock, defaults(release.profile), release.profile).filter((f) => extras.includes(f)).map((f) => `extra-${f.id}-reset`);
      assert.deepEqual(await page.locator('#your-changes-list .reset').evaluateAll((buttons) => buttons.map((b) => b.id)), listedIds);
      // Resetting each one, focus moving down the list, ends at the Drizzlet defaults' bytes.
      for (let left = listedIds.length; left; --left) {
        await page.locator('#your-changes-list .reset').first().click();
        await until(async () => await page.locator('#your-changes-list li').count() === left - 1);
        if (left > 1) assert.equal(await page.evaluate(() => document.activeElement.id), listedIds[listedIds.length - left + 1]);
      }
      assert.deepEqual(await flags(), changed(defaults(release.profile)));
      // The page's bytes equal the profile code's own reset of each listed Extra.
      const reset = changes(stock, defaults(release.profile), release.profile).filter((f) => extras.includes(f))
        .reduce((entries, f) => restore(entries, release.profile, f, defaults(release.profile)), stock);
      await until(async () => await page.textContent('#fingerprint') === await fingerprint(encodeProfile(reset, release.profile)));

      // More appears only with real details, and every title with documentation links it.
      for (const group of groups) {
        const n = groupId(group);
        if (await page.getAttribute(`#extras-toggle-${n}`, 'aria-expanded') === 'false') await page.click(`#extras-toggle-${n}`);
      }
      await page.click('#extras-descriptions');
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
    console.log(`PASS ${name}: Extras topics start closed and flag changes; titles link documentation without toggling switches; i, Descriptions, the filter, Changed and Your changes with Reset work, by mouse and keyboard, at desktop and phone widths.`);
  } finally { await browser.close(); }
}

// A click right after typing in a number field acts, and acts on the typed value (#87).
const { unshare } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
    await context.route('**/*', (route) => new URL(route.request().url()).origin === new URL(base).origin ?
      route.continue() : route.abort('internetdisconnected'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Damping takes Resonator ring time off its page, so the page's controls move as it is saved.
    const damping = async (value) => {
      // Cleared on a page without the app: reloading one mid-load fails its imports.
      await page.goto(`${base}favicon.svg`);
      await page.evaluate(() => localStorage.clear());
      await page.goto(base);
      await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
      await showExtra(page, 47);
      await page.fill('#extra-47', value);
    };
    const typed = (link) => unshare(link, manifest.releases).entries.find((e) => e[0] === 47);
    await damping('9');
    await page.click('#preset-stock-plus-fixes');
    assert(await page.isVisible('#preset-replace'), `${name}: a starting point asks before replacing the typed value`);
    await damping('10');
    await page.click('#extras-descriptions');
    assert.equal(await page.getAttribute('#extras-descriptions', 'aria-pressed'), 'true', `${name}: a control the save moves still gets the click`);
    await damping('11');
    const download = page.waitForEvent('download', { timeout: 10000 });
    await page.click('#save-profile');
    const profile = JSON.parse(readFileSync(await (await download).path()));
    assert.deepEqual(typed(profile.share), [47, 1, 11, 0, 0, 0], `${name}: Save profile has the typed value`);
    await damping('12');
    await page.click('#share');
    await until(async () => await page.textContent('#status') === 'Copy this address to share.');
    assert.deepEqual(typed(new URL(page.url()).hash), [47, 1, 12, 0, 0, 0], `${name}: the shared address has the typed value`);
    // Label text in the inspector, which every render rebuilds, still reaches its radio.
    await damping('');
    await page.click('#cell-1');
    await page.fill('#extra-47', '14');
    await page.click('#inspector label.choice[for=state-0]');
    await until(async () => await page.isChecked('#state-0'));
    await until(async () => typed(await page.getAttribute('#share', 'href'))?.join() === '47,1,14,0,0,0');
    // With the profile slow to prepare, a second click or a new tab must not get ahead of it.
    const slow = () => page.evaluate(() => { window.slow = 500; });
    await context.addInitScript(() => {
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = async (...args) => {
        if (window.slow) await new Promise((done) => setTimeout(done, window.slow));
        return digest(...args);
      };
    });
    for (const [how, options] of [['modified', { modifiers: ['ControlOrMeta'] }], ['middle', { button: 'middle' }]]) {
      await damping('16');
      await slow();
      const [tab] = await Promise.all([context.waitForEvent('page', { timeout: 10000 }), page.click('#share', options)]);
      await until(async () => tab.url().includes('#'));
      assert.deepEqual(typed(new URL(tab.url()).hash), [47, 1, 16, 0, 0, 0], `${name}: a ${how} click on Share opens the typed value`);
      assert.equal(new URL(page.url()).hash, '', `${name}: and leaves this tab’s address`);
      await tab.close();
    }
    // A second edit while Share waits: the address follows the newest one.
    await damping('16');
    await slow();
    await page.click('#share');
    await page.fill('#extra-47', '20');
    await page.press('#extra-47', 'Enter');
    await until(async () => new URL(page.url()).hash !== '');
    assert.deepEqual(typed(new URL(page.url()).hash), [47, 1, 20, 0, 0, 0], `${name}: Share waits for every edit`);
    // Open it promises the setup saved before the link, though the typed value's save moves it aside.
    await damping('25');
    await page.press('#extra-47', 'Enter');
    await until(async () => typed(await page.getAttribute('#share', 'href'))?.[2] === 25);
    const linked = await page.getAttribute('#share', 'href');
    await damping('30');
    await page.press('#extra-47', 'Enter');
    await until(async () => typed(await page.getAttribute('#share', 'href'))?.[2] === 30);
    await page.goto(`${base}favicon.svg`);
    await page.goto(base + linked);
    await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    await showExtra(page, 47);
    await page.fill('#extra-47', '31');
    await slow();
    await page.click('#draft-open');
    await until(async () => typed(await page.getAttribute('#share', 'href'))?.[2] === 30);
    await damping('17');
    await page.press('#extra-47', 'Enter');
    await until(async () => await page.evaluate(() => localStorage.getItem('hygrostat-draft')) !== null);
    await page.goto(base);
    await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    await showExtra(page, 47);
    await page.fill('#extra-47', '18');
    await slow();
    await page.dblclick('#draft-fresh');
    await until(async () => await page.isVisible('#draft-undo'));
    await page.waitForTimeout(1000);
    // Fresh has reached the Share link before Undo is checked against it.
    await until(async () => !typed(await page.getAttribute('#share', 'href')));
    await page.click('#draft-undo');
    await until(async () => typed(await page.getAttribute('#share', 'href'))?.join() === '47,1,18,0,0,0');
    // Last, as leaving a page that is building aborts its imports.
    await damping('13');
    await page.click('#build');
    await until(async () => /Building|Ready|Stopped/.test(await page.textContent('#status')));
    assert.deepEqual(errors, []);
    await context.close();
    // A tap sends its mouse events after the pointer ones.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const small = await phone.newPage();
    await small.goto(base);
    await until(async () => await small.getAttribute('#summary', 'data-fingerprint'));
    await showExtra(small, 47);
    await small.fill('#extra-47', '15');
    await small.tap('#extras-descriptions');
    await until(async () => await small.getAttribute('#extras-descriptions', 'aria-pressed') === 'true');
    await phone.close();
    console.log(`PASS ${name}: a click right after typing lands, and Save profile, Share and starting points use the typed value.`);
  } finally { await browser.close(); }
}
