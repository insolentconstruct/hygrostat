// Copyright 2026 Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
//
// The page, offering the listed RC2 release, downloads the release WAV and the
// qualification custom WAV byte for byte.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { decode } from '../static/js/decoder.js';
const base = process.env.BASE || 'http://127.0.0.1:8080/';
const read = (path) => readFileSync(new URL(path, import.meta.url));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(read('../static/manifest.json'));
// Placeholders until the owner names and tags RC2.
const staged = manifest.releases.find((r) => r.tag === 'drizzlet-YYYY.MM.DD');
const custom = JSON.parse(read('fixtures/rc2-custom.json'));
assert.equal(manifest.releases.at(-1), staged, 'RC2 is the newest release');
const fragment = new URLSearchParams({ release: staged.tag, profile: custom.profile, setup: JSON.stringify(custom.setup) });
const fingerprint = custom.sha256['profile.bin'].slice(0, 8);
const cases = [
  { name: 'release', hash: '', app: staged.app_sha256, wav: staged.wav_sha256, file: `${staged.tag}.wav`,
    status: 'Ready. Matches the release; audio checked.' },
  { name: 'custom', hash: '#' + fragment, app: custom.sha256['app.bin'], wav: custom.sha256['app.wav'],
    file: `${staged.tag}-${fingerprint}.wav`, status: `Ready. Profile ${fingerprint}; audio checked.`,
    image: custom.sha256['image.bin'], size: custom.image_size }
];
const until = async (test, what) => {
  for (let i = 0; i < 1800; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); }
  throw new Error(`Timed out waiting for ${what}.`);
};
for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    for (const expected of cases) {
      // A fresh context each time: no draft or editor content carries over.
      const context = await browser.newContext({ acceptDownloads: true });
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin) return route.abort('internetdisconnected');
        return route.continue();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(base + expected.hash);
      await until(async () => await page.locator('#build').isEnabled() &&
        await page.getAttribute('#summary', 'data-fingerprint'), 'the editor');
      assert.equal(await page.inputValue('#release'), staged.tag);
      if (expected.hash) assert.equal(await page.getAttribute('#share', 'href'), expected.hash, 'the link opens byte for byte');
      assert(!await page.isVisible('#development'), 'not marked as a development build');
      assert(!await page.isVisible('#known-bugs'), 'not marked with known bugs');
      await page.click('#build');
      await until(async () => await page.isVisible('#result') || await page.getAttribute('#status', 'class') === 'error', 'the build');
      assert.equal(await page.textContent('#status'), expected.status);
      assert.equal(await page.textContent('#app-hash'), expected.app);
      assert.equal(await page.textContent('#wav-hash'), expected.wav);
      assert.equal(await page.textContent('#expected-hash'), staged.wav_sha256);
      assert.equal(await page.getAttribute('#download', 'download'), expected.file);
      assert(await page.isVisible('#install-current') && !await page.isVisible('#install-old'), 'current install note');
      assert.equal(await page.textContent('#test-status'), 'Drizzlet RC2 “NAME”, released YYYY-MM-DD. Testing: see the release notes.');
      assert.equal(await page.getAttribute('#test-status a', 'href'),
        'https://github.com/insolentconstruct/eurorack/releases/tag/drizzlet-YYYY.MM.DD');
      await until(async () => await page.textContent('#combo-status') !== 'After building', 'the combo status');
      assert.equal(await page.textContent('#combo-status'), 'Use the WAV for this region image.');
      assert(await page.isHidden('#combo-files'), 'no combo downloads for a region image');
      const download = page.waitForEvent('download');
      await page.click('#download');
      const wav = readFileSync(await (await download).path());
      assert.equal(sha256(wav), expected.wav, `${expected.name}: the downloaded file is the expected WAV`);
      if (expected.image) assert.equal(sha256(decode(wav, expected.size)), expected.image, 'the custom WAV decodes to its image');
      await page.click('#browse');
      await page.click('#lib-4');
      assert.match(await page.textContent('#action-help'), /Switch to Spectral from Granular, Oliverb or Abyss/);
      assert.match(await page.textContent('#feature-details'), /Oliverb always runs at Parasites’ 32 kHz/);
      assert.deepEqual(errors, []);
      console.log(`PASS ${name}: ${expected.name} WAV ${expected.wav} (${wav.length} bytes)`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
