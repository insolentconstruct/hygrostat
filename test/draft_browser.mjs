// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// The setup kept across reloads, in Chromium, Firefox and WebKit. Run like test/browser.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { showExtra } from './extras_helper.mjs';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const site = process.env.SITE || '/site';
// The page offers Beta 2 and Beta 3, selected by tag, so their drafts behave as when Beta 3 was newest.
const manifest = JSON.parse(readFileSync(`${site}/manifest.json`));
const release = manifest.releases.find((r) => r.tag === 'drizzlet-2026.11.16');
const { encodeProfile, defaults, share, unshare, templates } = await import(pathToFileURL(resolve(site, 'js/profile.js')).href);
const keys = ['hygrostat-draft', 'hygrostat-draft-before-link', 'hygrostat-draft-refused'];
const stored = (page) => page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), keys);
const earlier = manifest.releases.find((r) => r.tag === 'drizzlet-2026.11.09');
const offered = { ...manifest, releases: [earlier, release] };
const local = (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
  return url.pathname.endsWith('/manifest.json') ? route.fulfill({ json: offered }) : route.continue();
};
const { encodeContent } = await import(pathToFileURL(resolve(site, 'js/content.js')).href);
const spectralDraft = JSON.stringify({ v: 1, saved: 1, share: share(release, encodeProfile(templates(release.profile).Spectral, release.profile)),
  name: release.name, version: release.profile.version, format: release.profile.format });
const spectral = share(release, encodeProfile(templates(release.profile).Spectral, release.profile));

for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const requests = [];
    context.on('request', (request) => requests.push(`${request.url()} ${request.postData() || ''}`));
    await context.route('**/*', local);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    const until = async (predicate) => {
      const deadline = Date.now() + 30000;
      while (!await predicate()) {
        assert(Date.now() < deadline, 'timed out waiting for page state');
        await new Promise((done) => setTimeout(done, 50));
      }
    };
    const ready = () => until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    const shareHref = () => page.getAttribute('#share', 'href');
    const shown = async () => unshare(await shareHref(), [release]);
    const noticeText = () => page.textContent('#draft-notice');
    await page.goto(base);
    await ready();
    assert.equal(await page.isHidden('#draft-notice'), true, 'nothing to restore on a first visit');
    assert.deepEqual(await stored(page), [null, null, null]);

    // Edit, reload: the setup and its starting point come back with a notice.
    await page.click('#more-templates');
    await page.click('#template-pitched-grains');
    await page.click('#use-template');
    await page.click('#scale-panel > summary');
    await page.getByRole('button', { name: 'Remove Pelog', exact: true }).click();
    await until(async () => (await shown()).scales?.length === 7);
    const own = await shareHref();
    assert.equal(JSON.parse((await stored(page))[0]).share, own.slice(1));
    assert.equal(JSON.parse((await stored(page))[0]).preset, 'Pitched grains');
    // The real worker builds the same WAV before and after the reload.
    const wav = async () => {
      await page.click('#build');
      await until(async () => await page.isVisible('#result') || await page.getAttribute('#status', 'class') === 'error');
      assert.equal(await page.getAttribute('#status', 'class'), 'ok');
      return page.textContent('#wav-hash');
    };
    const before = name === 'chromium' ? await wav() : null;
    await page.reload();
    await ready();
    assert.equal(await shareHref(), own, 'restored byte for byte, scale bank included');
    if (before) assert.equal(await wav(), before, 'same WAV after reload');
    assert.match(await noticeText(), /Restored your last setup \(saved /);
    assert.match(await page.textContent('#changes'), /from Pitched grains/);
    assert.equal(await page.evaluate(() => location.hash), '');

    // A shared link wins and leaves the draft alone; Open it brings the own setup back.
    await page.goto(base + '#' + spectral);
    await until(async () => await shareHref() === '#' + spectral);
    assert.match(await noticeText(), /Opened a shared setup\. Your last setup is still saved\./);
    assert.equal(JSON.parse((await stored(page))[0]).share, own.slice(1));
    await page.click('#draft-open');
    await until(async () => await shareHref() === own);
    assert.equal(await page.evaluate(() => location.hash), '');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'preset-drizzlet');

    // Editing a shared setup removes the fragment and keeps the own setup in the second slot.
    await page.goto(base + '#' + spectral);
    await until(async () => await shareHref() === '#' + spectral);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => await shareHref() !== '#' + spectral);
    const editedLink = await shareHref();
    assert.equal(await page.evaluate(() => location.hash), '', 'first edit removes the fragment');
    let [draft, aside] = await stored(page);
    assert.equal(JSON.parse(aside).share, own.slice(1));
    assert.equal(JSON.parse(draft).share, editedLink.slice(1));
    await page.reload();
    await ready();
    assert.equal(await shareHref(), editedLink, 'reload restores the edit, not the link');
    assert.match(await noticeText(), /Another saved setup is also kept/);
    await page.click('#draft-open');
    await until(async () => await shareHref() === own);
    [draft, aside] = await stored(page);
    assert.equal(JSON.parse(draft).share, own.slice(1), 'opened setup becomes the draft');
    assert.equal(JSON.parse(aside).share, editedLink.slice(1), 'and the edited link is kept');
    // A link equal to the draft offers the second slot, and Open it opens that slot.
    await page.goto(base + own);
    await until(async () => await page.evaluate(() => location.hash) === own);
    assert.doesNotMatch(await noticeText(), /Your last setup is still saved/);
    await page.click('#draft-open');
    await until(async () => await shareHref() === editedLink);
    await page.click('#draft-open');
    await until(async () => await shareHref() === own);
    await page.click('#draft-before-discard');
    assert.equal((await stored(page))[1], null);

    // Start fresh, then Undo.
    await page.reload();
    await ready();
    const kept = (await stored(page))[0];
    await page.click('#draft-fresh');
    await until(async () => (await shown()).scales === null && await shareHref() !== own);
    assert.deepEqual((await shown()).entries, defaults(release.profile));
    assert.equal((await stored(page))[0], null);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'preset-drizzlet');
    await page.click('#draft-undo');
    await until(async () => await shareHref() === own);
    assert.equal((await stored(page))[0], kept);

    // Forget removes everything and leaves the screen alone; the next edit is kept again.
    await page.click('#forget-draft');
    assert.deepEqual(await stored(page), [null, null, null]);
    assert.equal(await shareHref(), own);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => (await stored(page))[0] !== null);
    await page.evaluate(() => localStorage.clear());

    // A draft this page cannot open is kept aside with Copy and Discard.
    const refused = JSON.stringify({ ...JSON.parse(kept), format: release.profile.format + 1 });
    await page.evaluate((text) => localStorage.setItem('hygrostat-draft', text), refused);
    await page.reload();
    await ready();
    assert.match(await noticeText(), /can’t be opened by this page\./);
    assert.deepEqual(await stored(page), [null, null, refused]);
    assert.deepEqual((await shown()).entries, defaults(release.profile), 'starts fresh');
    // A second one cannot be set aside: it stays where it is and saving pauses.
    await page.evaluate((text) => localStorage.setItem('hygrostat-draft', text), refused.replace('"v":1', '"v":9'));
    await page.reload();
    await ready();
    assert.match(await noticeText(), /Saving is paused until you discard it\./);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await page.waitForTimeout(200);
    assert.equal((await stored(page))[0], refused.replace('"v":1', '"v":9'), 'paused saving keeps it');
    // Discard drops the edit made while paused; selecting a cell saves nothing.
    await page.click('#draft-discard-1');
    await page.click('#cell-1');
    await page.waitForTimeout(200);
    assert.equal((await stored(page))[0], null);
    await page.click('#draft-discard-0');
    assert.deepEqual(await stored(page), [null, null, null]);
    assert.equal(await page.isHidden('#draft-notice'), true);
    // A refused second slot that cannot be set aside is the one offered for Discard, not the draft.
    await page.evaluate(([good, bad]) => {
      localStorage.setItem('hygrostat-draft', good);
      localStorage.setItem('hygrostat-draft-before-link', bad);
      localStorage.setItem('hygrostat-draft-refused', '{x');
    }, [kept, refused]);
    await page.reload();
    await ready();
    assert.match(await noticeText(), /Restored your last setup/);
    assert.equal(await page.locator('#draft-open').count(), 0, 'a refused second slot is not offered');
    assert.equal(await page.locator('#draft-notice p', { hasText: 'can’t be opened' }).count(), 2);
    // While saving is paused, a Firmware change says that nothing saved changes.
    await page.selectOption('#release', earlier.tag);
    assert.match(await page.textContent('#release-keep'), /^Saving is paused: nothing saved in this browser changes\.$/);
    await page.click('#release-cancel');
    await page.click('#draft-discard-1');
    assert.deepEqual(await stored(page), [kept, null, '{x']);
    await page.click('#draft-discard-0');
    assert.deepEqual(await stored(page), [kept, null, null]);
    // The reverse: a held draft swapped into the second slot stays the one offered for Discard.
    await page.evaluate(([good, bad]) => {
      localStorage.setItem('hygrostat-draft', bad);
      localStorage.setItem('hygrostat-draft-before-link', good);
      localStorage.setItem('hygrostat-draft-refused', '{x');
    }, [kept, refused]);
    await page.reload();
    await ready();
    await page.click('#draft-open');
    await until(async () => await shareHref() === own);
    assert.deepEqual(await stored(page), [kept, refused, '{x']);
    await page.click('#draft-discard-1');
    assert.deepEqual(await stored(page), [kept, null, '{x']);
    // A refused second slot is set aside on load, so a link edit cannot replace it unseen.
    await page.evaluate(([good, bad]) => {
      localStorage.clear();
      localStorage.setItem('hygrostat-draft', good);
      localStorage.setItem('hygrostat-draft-before-link', bad);
    }, [kept, refused]);
    await page.reload();
    await ready();
    assert.deepEqual(await stored(page), [kept, null, refused]);
    await page.goto(base + '#' + spectral);
    await until(async () => await shareHref() === '#' + spectral);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => (await stored(page))[1] !== null);
    assert.deepEqual((await stored(page)).filter((_, i) => i), [kept, refused]);
    // Likewise a refused draft when the page opens on a link: it never reaches the second slot.
    await page.evaluate(([good, bad]) => {
      localStorage.clear();
      localStorage.setItem('hygrostat-draft', bad);
      localStorage.setItem('hygrostat-draft-before-link', good);
    }, [kept, refused]);
    await page.goto(base + '#' + spectral);
    await page.reload();
    await until(async () => await shareHref() === '#' + spectral);
    assert.deepEqual(await stored(page), [null, kept, refused]);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => (await stored(page))[0] !== null);
    assert.deepEqual((await stored(page)).filter((_, i) => i), [kept, refused]);
    await page.evaluate(() => localStorage.clear());

    // A Firmware change asks before replacing a customised setup, and keeps it to reopen.
    await page.goto(base);
    await ready();
    const untouched = await shareHref();
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => ![untouched, null].includes(await shareHref()) && (await stored(page))[0] !== null);
    const custom = await shareHref();
    const mine = (await stored(page))[0];
    assert.equal(JSON.parse(mine).share, custom.slice(1));
    await page.selectOption('#release', earlier.tag);
    assert.equal(await page.isVisible('#release-confirm'), true, 'a customised setup is not replaced at once');
    assert.match(await page.textContent('#release-confirm-text'), new RegExp(`Switch to ${earlier.name}\\?`));
    assert.equal(await page.inputValue('#release'), release.tag, 'the list shows the firmware still on screen');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'release-switch');
    assert.match(await page.textContent('#release-keep'), /stays saved in this browser to reopen/);
    assert.equal(await shareHref(), custom);
    await page.click('#release-cancel');
    assert.equal(await page.isVisible('#release-confirm'), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'release');
    assert.deepEqual(await stored(page), [mine, null, null]);
    await page.selectOption('#release', earlier.tag);
    await page.click('#release-switch');
    const defaultsHref = '#' + share(earlier, encodeProfile(defaults(earlier.profile), earlier.profile));
    await until(async () => await shareHref() === defaultsHref);
    assert.equal(await page.inputValue('#release'), earlier.tag);
    assert.equal(await page.isVisible('#release-confirm'), false);
    assert.equal((await stored(page))[1], mine, 'the replaced setup is kept in the second slot');
    assert.match(await noticeText(), /Another saved setup is also kept\./);
    await page.click('#draft-open');
    await until(async () => await shareHref() === custom);
    assert.equal(await page.inputValue('#release'), release.tag);
    // The prompt says when Switch replaces another saved setup; a copy that fails changes nothing.
    await ready();
    assert.deepEqual((await stored(page)).map(Boolean), [true, true, false]);
    const [, other] = await stored(page);
    await page.selectOption('#release', earlier.tag);
    assert.match(await page.textContent('#release-keep'), /replacing the other saved setup/);
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'hygrostat-draft-before-link') throw new Error('full');
        setItem.call(this, key, value);
      };
      window.restoreStorage = () => { Storage.prototype.setItem = setItem; };
    });
    await page.click('#release-switch');
    assert.match(await page.textContent('#status'), /could not keep your setup/);
    assert.equal(await page.inputValue('#release'), release.tag);
    assert.equal(await page.isVisible('#release-confirm'), true);
    assert.deepEqual(await stored(page), [mine, other, null]);
    assert.equal(await shareHref(), custom);
    await page.evaluate(() => window.restoreStorage());
    // Saved setups that change under the prompt, as from another tab, are shown before anything is replaced:
    // first one the prompt's wording cannot tell apart, then one it can.
    await page.evaluate((text) => localStorage.setItem('hygrostat-draft-before-link', text), spectralDraft);
    await page.click('#release-switch');
    assert.match(await page.textContent('#status'), /saved setups changed/);
    assert.match(await page.textContent('#release-keep'), /replacing the other saved setup/);
    assert.equal(await page.inputValue('#release'), release.tag);
    assert.deepEqual(await stored(page), [mine, spectralDraft, null]);
    await showExtra(page, 16);
    await page.click('#extra-16');
    await until(async () => (await stored(page))[0] !== mine);
    await showExtra(page, 16);
    await page.click('#extra-16');
    await until(async () => JSON.parse((await stored(page))[0]).share === custom.slice(1));
    assert.doesNotMatch(await page.textContent('#status'), /saved setups changed/);
    await page.evaluate(() => localStorage.removeItem('hygrostat-draft-before-link'));
    await page.click('#release-switch');
    assert.match(await page.textContent('#status'), /saved setups changed/);
    assert.match(await page.textContent('#release-keep'), /stays saved in this browser to reopen$/);
    assert.equal(await page.inputValue('#release'), release.tag);
    assert.deepEqual((await stored(page)).slice(1), [null, null]);
    await page.click('#release-cancel');
    // An opened link is not the saved draft: the prompt says the last saved setup is the one kept.
    await page.goto(base + '#' + spectral);
    await until(async () => await shareHref() === '#' + spectral);
    await page.selectOption('#release', earlier.tag);
    assert.match(await page.textContent('#release-keep'), /^This setup is not saved; your last saved setup stays in this browser to reopen$/);
    const [last] = await stored(page);
    await page.click('#release-switch');
    await until(async () => await shareHref() === defaultsHref);
    assert.equal((await stored(page))[1], last);
    assert.equal(JSON.parse(last).share, custom.slice(1));
    assert.match(await noticeText(), /Another saved setup is also kept\./);
    // A starting point has nothing to lose: the change is immediate, and editor content never follows it.
    await page.evaluate(() => localStorage.clear());
    await page.goto(base);
    await ready();
    await page.selectOption('#release', earlier.tag);
    await until(async () => await shareHref() === defaultsHref);
    assert.equal(await page.isVisible('#release-confirm'), false);
    assert.deepEqual((await stored(page)).slice(1), [null, null]);

    // Content saved by the editor is ignored by firmware without a region: the page still builds.
    await page.evaluate((raw) => localStorage.setItem('hygrostat-content', raw),
      encodeContent({ terrains: [{ equation: null, grid: new Int8Array(4096) }] }));
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => await shareHref() !== defaultsHref && await shareHref() !== null);
    assert.notEqual(await page.getAttribute('#status', 'class'), 'error', await page.textContent('#status'));
    assert.equal(await page.isDisabled('#build'), false);
    assert(!(await shareHref()).includes('setup='), 'no editor content in the shared setup');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await ready();

    // Nothing persisted leaves the browser.
    const bank = unshare(own, [release]).scales;
    assert.equal(bank.length, 7);
    const profileHex = new URLSearchParams(own.slice(1)).get('profile');
    for (const request of requests) {
      assert(!request.includes(profileHex.slice(32, 96)), `profile bytes sent: ${request.slice(0, 80)}`);
      assert(!request.includes('hygrostat-draft'));
      for (const scale of bank || []) assert(!request.includes(encodeURIComponent(scale.name)));
    }
    assert.deepEqual(errors, []);
    await context.close();

    // Blocked storage: the page still works and edits without errors.
    for (const blocked of ['read', 'write']) {
      const isolated = await browser.newContext();
      await isolated.route('**/*', local);
      await isolated.addInitScript((blocked) => {
        if (blocked === 'read') Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } });
        else Storage.prototype.setItem = () => { throw new Error('storage writes blocked'); };
      }, blocked);
      const check = await isolated.newPage();
      const failures = [];
      check.on('pageerror', (error) => failures.push(String(error)));
      await check.goto(base);
      await until(async () => await check.getAttribute('#summary', 'data-fingerprint'));
      await showExtra(check, 15);
      await check.click('#extra-15');
      await check.waitForTimeout(200);
      assert.equal(await check.isDisabled('#build'), false);
      if (blocked === 'write') assert.match(await check.textContent('#draft-notice'), /not keeping your setup/);
      if (name === 'chromium') {
        await check.click('#build');
        await until(async () => await check.isVisible('#result') || await check.getAttribute('#status', 'class') === 'error');
        assert.equal(await check.getAttribute('#status', 'class'), 'ok', `${blocked}: builds without storage`);
      }
      assert.deepEqual(failures, []);
      await isolated.close();
    }
    console.log(`PASS ${name}: setup kept across reloads, links, Start fresh, Undo, Forget, refusals, blocked storage.`);
  } finally { await browser.close(); }
}

// Every listed release, as the page lists them: a custom setup reloaded from the draft or opened
// from its link, here or in a browser with saved editor content, builds the same profile and WAV.
const listed = (route) => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort('internetdisconnected');
const editorContent = encodeContent({ terrains: [{ equation: null, grid: new Int8Array(4096) }] });
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    for (const listedRelease of manifest.releases) {
      const opened = async (content = null) => {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        await context.route('**/*', listed);
        if (content) await context.addInitScript((raw) => localStorage.setItem('hygrostat-content', raw), content);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(String(error)));
        return { context, page, errors };
      };
      const until = async (page, predicate) => {
        const deadline = Date.now() + 60000;
        while (!await predicate()) {
          assert(Date.now() < deadline, `${listedRelease.tag}: timed out waiting for page state`);
          await new Promise((done) => setTimeout(done, 50));
        }
      };
      const ready = (page) => until(page, async () => await page.getAttribute('#summary', 'data-fingerprint'));
      const wav = async (page) => {
        await until(page, async () => !await page.isDisabled('#build'));
        await page.click('#build');
        await until(page, async () => await page.isVisible('#result') || await page.getAttribute('#status', 'class') === 'error');
        assert.equal(await page.getAttribute('#status', 'class'), 'ok', await page.textContent('#status'));
        return page.textContent('#wav-hash');
      };
      const { context, page, errors } = await opened();
      await page.goto(base);
      await ready(page);
      if (await page.inputValue('#release') !== listedRelease.tag) {
        await page.selectOption('#release', listedRelease.tag);
        await until(page, async () => await page.inputValue('#release') === listedRelease.tag);
        await ready(page);
      }
      await page.click('#more-templates');
      await page.click('#template-pitched-grains');
      await page.click('#use-template');
      await page.click('#scale-panel > summary');
      await page.getByRole('button', { name: 'Remove Pelog', exact: true }).click();
      await until(page, async () => unshare(await page.getAttribute('#share', 'href'), manifest.releases).scales?.length === 7);
      await ready(page);
      const own = await page.getAttribute('#share', 'href');
      assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('hygrostat-draft'))).share, own.slice(1));
      assert(!own.includes('setup='), `${listedRelease.tag}: no setup data without banks or editor content`);
      const before = name === 'chromium' ? await wav(page) : null;
      await page.reload();
      await ready(page);
      assert.equal(await page.getAttribute('#share', 'href'), own, `${listedRelease.tag}: draft restored byte for byte`);
      if (before) assert.equal(await wav(page), before, `${listedRelease.tag}: same WAV after reload`);
      assert.deepEqual(errors, []);
      await context.close();
      for (const content of [null, editorContent]) {
        const link = await opened(content);
        await link.page.goto(base + own);
        await ready(link.page);
        assert.equal(await link.page.getAttribute('#share', 'href'), own, `${listedRelease.tag}: link opens byte for byte${content ? ' beside editor content' : ''}`);
        if (before) assert.equal(await wav(link.page), before, `${listedRelease.tag}: same WAV from the link${content ? ' beside editor content' : ''}`);
        if (content && listedRelease.content) {
          // Neither the content editor nor a starter bank takes the saved content into the opened setup.
          await link.page.evaluate(() => document.getElementById('edit-content').onclick());
          assert.equal(await link.page.getAttribute('#edit-content', 'href'), 'editor.html');
          await link.page.click('#palette-panel > summary');
          await link.page.getByRole('group', { name: 'Starter banks', exact: true }).getByRole('button', { name: 'Drums', exact: true }).click();
          await until(link.page, async () => (await link.page.getAttribute('#share', 'href') ?? '').includes('setup='));
          assert.equal(unshare(await link.page.getAttribute('#share', 'href'), manifest.releases).setup.content, null, `${listedRelease.tag}: no saved content added`);
        }
        assert.deepEqual(link.errors, []);
        await link.context.close();
      }
    }
    console.log(`PASS ${name}: a custom setup on every listed release keeps its bytes through reloads and links.`);
  } finally { await browser.close(); }
}

// Drafts the page saved while RC1 was the newest release (fixtures/rc1-drafts.json, from the RC1-era page) reopen on
// RC1 unchanged once a newer release is listed: same link, no added banks or setup, same WAV.
const eraDrafts = JSON.parse(readFileSync(new URL('fixtures/rc1-drafts.json', import.meta.url))).drafts;
assert(manifest.releases.at(-1).tag !== 'drizzlet-2026.12.03' && eraDrafts.length === 2);
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    for (const draft of eraDrafts) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await context.route('**/*', listed);
      await context.addInitScript((raw) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('hygrostat-draft', raw); } }, draft.raw);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      const until = async (predicate) => {
        const deadline = Date.now() + 60000;
        while (!await predicate()) {
          assert(Date.now() < deadline, `${draft.name}: timed out waiting for page state`);
          await new Promise((done) => setTimeout(done, 50));
        }
      };
      await page.goto(base);
      await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
      assert.equal(await page.inputValue('#release'), draft.release, `${draft.name}: reopens on RC1`);
      assert.equal(await page.getAttribute('#share', 'href'), draft.share, `${draft.name}: link unchanged`);
      assert.match(await page.textContent('#draft-notice'), /Restored your last setup \(saved/);
      for (const reload of [false, true]) {
        if (reload) {
          await page.reload();
          await until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
          assert.equal(await page.getAttribute('#share', 'href'), draft.share, `${draft.name}: link unchanged after a reload`);
        }
        if (name !== 'chromium') continue;
        await until(async () => !await page.isDisabled('#build'));
        await page.click('#build');
        await until(async () => await page.isVisible('#result') || await page.getAttribute('#status', 'class') === 'error');
        assert.equal(await page.getAttribute('#status', 'class'), 'ok', await page.textContent('#status'));
        assert.equal(await page.textContent('#wav-hash'), draft.wav, `${draft.name}: the RC1-era WAV`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log(`PASS ${name}: RC1-era drafts reopen on RC1 byte for byte with a newer release listed.`);
  } finally { await browser.close(); }
}

// Each setup reads the editor's content once, and nothing runs on it while a render catches up.
const newest = manifest.releases.at(-1);
const { draftText } = await import(pathToFileURL(resolve(site, 'js/draft.js')).href);
const blockOf = (name) => encodeProfile(templates(newest.profile)[name], newest.profile);
const draftOf = (name, link) => draftText(newest, blockOf(name), 'Drizzlet', 1, link);
const sharedAs = (name) => '#' + share(newest, blockOf(name));
const choices = async (check) => {
  for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await context.route('**/*', listed);
      // window.slow holds up the profile, so that a render stays behind the screen.
      await context.addInitScript(() => {
        if (!globalThis.crypto?.subtle) return;
        const digest = crypto.subtle.digest.bind(crypto.subtle);
        crypto.subtle.digest = async (...args) => {
          if (window.slow) await new Promise((done) => setTimeout(done, window.slow));
          return digest(...args);
        };
      });
      const errors = [];
      context.on('page', (page) => page.on('pageerror', (error) => errors.push(String(error))));
      const page = await context.newPage();
      const until = async (predicate) => {
        const deadline = Date.now() + 60000;
        while (!await predicate()) {
          assert(Date.now() < deadline, `${name}: timed out waiting for page state`);
          await new Promise((done) => setTimeout(done, 50));
        }
      };
      const ready = () => until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
      // Seeds storage from a page without the app, then opens the app at hash.
      const start = async (slots, hash = '') => {
        await page.goto(base + 'favicon.svg');
        await page.evaluate((slots) => {
          localStorage.clear();
          for (const [key, text] of Object.entries(slots)) localStorage.setItem(key, text);
        }, slots);
        await page.goto(base + hash);
        await ready();
      };
      await check({ name, context, page, until, ready, start });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
};

await choices(async ({ name, context, page, until, ready, start }) => {
  // An open setup never takes a later editor save.
  await start({});
  const editor = await context.newPage();
  await editor.goto(base + 'editor.html');
  await editor.fill('#equation', 'sin(theta)');
  await editor.click('#terrain-add');
  await editor.close();
  const before = await page.getAttribute('#share', 'href');
  await showExtra(page, 15);
  await page.click('#extra-15');
  await until(async () => ![null, before].includes(await page.getAttribute('#share', 'href')));
  await ready();
  assert.doesNotMatch(await page.textContent('#flash-meter'), /TERR/, `${name}: an edit does not read the editor again`);
  assert.equal(unshare(await page.getAttribute('#share', 'href'), manifest.releases).setup?.content ?? null, null);
  console.log(`PASS ${name}: an open setup never takes a later editor save.`);
});

await choices(async ({ name, page, until, start }) => {
  // The offer to reopen the draft a link left alone goes once an edit is saved, not before.
  const older = draftOf('Pitched grains', false);
  const slot = (key) => page.evaluate((key) => localStorage.getItem(key), key);
  const settled = () => until(async () => !await page.isDisabled('#save-profile'));
  for (const full of [true, false]) {
    const own = draftOf('Spectral', full);
    await start({ 'hygrostat-draft': own, ...full ? { 'hygrostat-draft-before-link': older } : {} }, sharedAs('Cloud textures'));
    await showExtra(page, 47);
    assert.match(await page.textContent('#draft-notice'), /Your last setup is still saved/);
    await page.fill('#extra-47', '31');
    assert.equal(await page.locator('#draft-open').count(), 1, `${name}: typing alone keeps Open it`);
    assert.equal(await slot('hygrostat-draft'), own, 'nothing is saved yet');
    // After the save, the second slot is offered, and opening it loses neither setup.
    await page.press('#extra-47', 'Enter');
    await until(async () => (await page.textContent('#draft-notice')).includes('Another saved setup is also kept'));
    assert.doesNotMatch(await page.textContent('#draft-notice'), /Your last setup is still saved/, `${name}: a saved edit retires the offer`);
    const edited = await slot('hygrostat-draft');
    const kept = await slot('hygrostat-draft-before-link');
    assert.notEqual(edited, own);
    assert.equal(kept, full ? older : own);
    await page.click('#draft-open');
    await until(async () => await page.getAttribute('#share', 'href') === sharedAs(full ? 'Pitched grains' : 'Spectral'));
    assert.deepEqual([await slot('hygrostat-draft'), await slot('hygrostat-draft-before-link')], [kept, edited]);
  }

  // Nothing saved, so the offer stays and still opens the draft.
  const own = draftOf('Spectral', false);
  const lost = [];
  const unsaved = {
    'a refused value': async () => {
      await showExtra(page, 47);
      await page.fill('#extra-47', '256');
      await page.press('#extra-47', 'Enter');
      await until(async () => await page.getAttribute('#status', 'class') === 'error');
    },
    'an unapplied scale edit': async () => {
      await page.click('#scale-panel > summary');
      await page.fill('#scale-name', 'Not applied');
      await page.locator('.scale-list button[aria-pressed="false"]').first().click();
    },
    'a failed save': async () => {
      await showExtra(page, 47);
      await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('storage is full'); }; });
      await page.fill('#extra-47', '31');
      await page.press('#extra-47', 'Enter');
      await until(async () => (await page.textContent('#draft-notice')).includes('not keeping your setup'));
    },
    'a failed save on a firmware change': async () => {
      // Only the draft's write fails, so the switch can still copy the draft aside.
      await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'hygrostat-draft') throw new Error('storage is full');
          set.call(this, key, value);
        };
      });
      await page.selectOption('#release', manifest.releases.at(-2).tag);
      await page.click('#release-switch');
      await until(async () => (await page.textContent('#draft-notice')).includes('not keeping your setup'));
      assert.equal(await page.inputValue('#release'), manifest.releases.at(-2).tag, `${name}: the firmware changed`);
    }
  };
  for (const [what, attempt] of Object.entries(unsaved)) {
    await start({ 'hygrostat-draft': own, 'hygrostat-draft-before-link': older }, sharedAs('Cloud textures'));
    await attempt();
    await settled();
    assert.equal(await slot('hygrostat-draft'), own, `${name}: ${what} saves nothing`);
    assert.equal(await slot('hygrostat-draft-before-link'), older, `${name}: ${what} keeps the second setup`);
    if (!await page.locator('#draft-open').count() || !(await page.textContent('#draft-notice')).includes('Your last setup is still saved')) {
      lost.push(what);
      continue;
    }
    await page.click('#draft-open');
    await until(async () => await page.getAttribute('#share', 'href') === sharedAs('Spectral'));
  }
  assert.deepEqual(lost, [], `${name}: Open it stays while nothing is saved`);

  // A press on Open it with a typed value pending saves the value instead of opening over it.
  await start({ 'hygrostat-draft': own }, sharedAs('Cloud textures'));
  await showExtra(page, 47);
  await page.fill('#extra-47', '31');
  await page.click('#draft-open');
  await until(async () => (await page.textContent('#draft-notice')).includes('Another saved setup is also kept'));
  await settled();
  assert.equal(await page.inputValue('#extra-47'), '31', `${name}: the typed value stays on screen`);
  assert.notEqual(await slot('hygrostat-draft'), own);
  assert.equal(await slot('hygrostat-draft-before-link'), own);
  console.log(`PASS ${name}: only a saved edit takes back Open it.`);
});

await choices(async ({ name, page, until, start }) => {
  // Start fresh, then Share, while the render is behind: neither may act on the setup before.
  await start({ 'hygrostat-draft': draftOf('Spectral', false), 'hygrostat-draft-before-link': draftOf('Drum grains', false) });
  await showExtra(page, 47);
  await page.fill('#extra-47', '31');
  await page.evaluate(() => { window.slow = 1000; });
  await page.press('#extra-47', 'Enter');
  await page.click('#draft-fresh', { force: true });
  await page.click('#share');
  await page.waitForTimeout(100);
  await page.evaluate(() => { window.slow = 0; });
  await page.waitForTimeout(3000);
  await until(async () => !await page.isDisabled('#save-profile'));
  const hash = new URL(page.url()).hash;
  assert(!hash || hash === await page.getAttribute('#share', 'href'), `${name}: the address is never another setup’s`);
  assert.notEqual(await page.evaluate(() => localStorage.getItem('hygrostat-draft')), null, `${name}: Start fresh was off`);
  // All of them are off while a render is behind, and back after it.
  const off = () => page.evaluate(() => [...document.querySelectorAll('#draft-fresh, #save-profile, #draft-before-discard')].map((b) => b.disabled));
  await page.evaluate(() => { window.slow = 500; });
  await page.fill('#extra-47', '32');
  await page.press('#extra-47', 'Enter');
  assert.deepEqual(await off(), [true, true, true]);
  await until(async () => (await off()).every((value) => !value));
  console.log(`PASS ${name}: nothing runs while a render is behind.`);
});

await choices(async ({ name, context, page, until, start }) => {
  // A middle click on Share link with a typed value pending must not open the setup before it.
  await start({});
  await showExtra(page, 47);
  const before = await page.getAttribute('#share', 'href');
  const tabs = [];
  context.on('page', (tab) => tabs.push(tab));
  await page.fill('#extra-47', '31');
  await page.click('#share', { button: 'middle' });
  await until(async () => ![null, before].includes(await page.getAttribute('#share', 'href')) &&
    !await page.isDisabled('#save-profile'));
  await page.waitForTimeout(1000);
  for (const tab of tabs) assert(!tab.url().endsWith(before), `${name}: no tab with the previous setup`);
  // Control: with nothing pending the same click does open a tab, so the check above can see one.
  if (name === 'chromium') {
    const [tab] = await Promise.all([context.waitForEvent('page'), page.click('#share', { button: 'middle' })]);
    await tab.waitForURL((url) => url.hash !== '');
    assert(tab.url().endsWith(await page.getAttribute('#share', 'href')));
  }
  console.log(`PASS ${name}: a middle click never opens the setup before a typed value.`);
});

await choices(async ({ name, page, until, start }) => {
  // A draft another tab saves while a firmware change is pending is not written over, even when
  // there was none to keep.
  await start({});
  const theirs = draftOf('Spectral', false);
  await page.evaluate(([tag, text]) => {
    const select = document.getElementById('release');
    select.value = tag;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    localStorage.setItem('hygrostat-draft', text);
  }, [manifest.releases.at(-2).tag, theirs]);
  await until(async () => !await page.isDisabled('#save-profile'));
  assert.equal(await page.inputValue('#release'), manifest.releases.at(-2).tag);
  assert.equal(await page.evaluate(() => localStorage.getItem('hygrostat-draft')), theirs, `${name}: their draft stays`);
  console.log(`PASS ${name}: a firmware change keeps a draft saved while it was pending.`);
});

// A saved setup keeps its own content: when the editor's has changed since, the page says so and offers it.
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route('**/*', listed);
    const errors = [];
    const open = async (path = '') => {
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(base + path);
      return page;
    };
    const until = async (predicate) => {
      const deadline = Date.now() + 60000;
      while (!await predicate()) {
        assert(Date.now() < deadline, `${name}: timed out waiting for page state`);
        await new Promise((done) => setTimeout(done, 50));
      }
    };
    const ready = (page) => until(async () => await page.getAttribute('#summary', 'data-fingerprint'));
    const addTerrain = async (equation) => {
      const editor = await open('editor.html');
      await editor.fill('#equation', equation);
      await editor.click('#terrain-add');
      await editor.close();
    };
    let page = await open();
    await ready(page);
    await showExtra(page, 15);
    await page.click('#extra-15');
    await until(async () => await page.evaluate(() => localStorage.getItem('hygrostat-draft')) !== null);
    await page.close();
    await addTerrain('sin(5 * (y + theta))');

    page = await open();
    await ready(page);
    assert.match(await page.textContent('#draft-notice'), /editor’s wavetables or terrains differ/);
    assert.doesNotMatch(await page.textContent('#flash-meter'), /TERR/);
    await page.click('#draft-content');
    await until(async () => (await page.textContent('#flash-meter')).includes('TERR: 4132 B'));
    assert.doesNotMatch(await page.textContent('#draft-notice'), /differ/);
    await page.reload();
    await ready(page);
    assert.match(await page.textContent('#flash-meter'), /TERR: 4132 B/, `${name}: the editor’s content is saved with the setup`);
    assert.doesNotMatch(await page.textContent('#draft-notice'), /differ/);
    await page.close();

    // Only opening a setup looks at the editor: a later save there changes neither it nor its offer.
    await addTerrain('sin(3 * x)');
    page = await open();
    await ready(page);
    assert.match(await page.textContent('#draft-notice'), /differ/);
    // The offer comes back with the setup, with the content read when it opened.
    await page.click('#draft-fresh');
    await page.click('#draft-undo');
    assert.match(await page.textContent('#draft-notice'), /differ/, `${name}: Undo brings the offer back`);
    await addTerrain('sin(7 * y)');
    await page.waitForTimeout(1000);
    assert.match(await page.textContent('#flash-meter'), /TERR: 4132 B/, `${name}: the open setup is left alone`);
    await page.click('#draft-content');
    await until(async () => (await page.textContent('#flash-meter')).includes('TERR: 8228 B'));
    await page.close();

    // Clearing the editor's last item is a difference too, for wavetables as for terrains.
    const editor = await open('editor.html');
    for (let left = 3; left; --left) await editor.click('#terrain-remove');
    await editor.close();
    page = await open();
    await ready(page);
    assert.match(await page.textContent('#draft-notice'), /were cleared; this setup still has some/);
    assert.match(await page.textContent('#flash-meter'), /TERR: 8228 B/);
    await page.click('#draft-content');
    await until(async () => !(await page.textContent('#flash-meter')).includes('TERR'));
    await page.reload();
    await ready(page);
    assert.doesNotMatch(await page.textContent('#flash-meter'), /TERR/);
    assert.doesNotMatch(await page.textContent('#draft-notice'), /cleared/);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${name}: a saved setup offers the editor’s changed content.`);
  } finally { await browser.close(); }
}
