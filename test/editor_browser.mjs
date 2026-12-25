// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';

const base = process.env.BASE || 'http://127.0.0.1:8080/';
const until = async (test) => { for (let i = 0; i < 100; ++i) { if (await test()) return; await new Promise((done) => setTimeout(done, 100)); } throw new Error('Timed out waiting for editor.'); };
const wav = Buffer.alloc(44 + 600 * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(48000, 24);
wav.writeUInt32LE(96000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(1200, 40);
for (let i = 0; i < 600; ++i) wav.writeInt16LE(Math.round(30000 * Math.sin(2 * Math.PI * i / 600)), 44 + i * 2);

// A greyscale PNG of black pixels; rows may be fewer than the header claims.
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const png = (width, height, rows = height) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(rows * (width + 1)))), chunk('IEND', Buffer.alloc(0))]);
};

for (const [name, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin !== new URL(base).origin ? route.abort('internetdisconnected') : route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base + 'editor.html');
    await until(async () => await page.locator('#wave-grid button').count() === 16);
    assert.equal(await page.locator('#bank option').count(), 12);
    assert.equal(await page.locator('#wave-grid button').count(), 16);
    assert.deepEqual(errors, []);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('hygrostat-content')));
    const canvas = page.locator('#wave-draw');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert(box);
    await page.mouse.move(box.x + 8, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 8, box.y + box.height * 0.75, { steps: 32 });
    await page.mouse.up();
    await until(async () => (await page.getAttribute('#wave-grid button[aria-pressed="true"]', 'aria-label')).endsWith(', edited'));
    assert.notEqual((await stored())?.wave, null);
    assert.equal(typeof (await stored()).wave, 'string');
    await page.getByRole('button', { name: 'Reset all', exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('hygrostat-content')), null);
    assert.equal(await page.getAttribute('#wave-grid button[aria-pressed="true"]', 'aria-label'), 'Wave 1');
    await page.focus('#wave-draw');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await until(async () => (await page.textContent('#wave-status')) === 'Samples 17 to 32 moved up.');
    assert((await page.getAttribute('#wave-grid button[aria-pressed="true"]', 'aria-label')).endsWith(', edited'));
    await page.getByRole('button', { name: 'Reset all', exact: true }).click();
    await page.fill('#equation', 'sin(5 * (y + theta))');
    await page.click('#terrain-add');
    assert.equal(await page.locator('#terrain-list button').count(), 1);
    assert.equal(await page.textContent('#terrain-count'), '1 of 16');
    for (const equation of ['sin(', 'constructor']) {
      await page.fill('#equation', equation);
      await page.click('#terrain-add');
      assert(await page.locator('#terrain-status').evaluate((element) => element.classList.contains('error')));
      assert((await page.textContent('#terrain-status')).trim().length > 0);
      assert.equal(await page.locator('#terrain-list button').count(), 1);
      assert.equal(await page.textContent('#terrain-count'), '1 of 16');
    }
    await page.setInputFiles('#wav-file', { name: 'sine.wav', mimeType: 'audio/wav', buffer: wav });
    await until(async () => await page.textContent('#wave-status') === 'Imported 1 wave.');
    assert.equal(await page.locator('#wave-status.error').count(), 0);
    await page.setInputFiles('#wav-file', { name: 'invalid.wav', mimeType: 'audio/wav', buffer: Buffer.from('not a WAV') });
    await until(async () => await page.locator('#wave-status.error').count() === 1);
    assert.match(await page.textContent('#wave-status'), /invalid\.wav:/);
    await page.setInputFiles('#table-file', { name: 'short.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(17) });
    await until(async () => (await page.textContent('#wave-status')).includes('short.bin:'));
    assert.equal(await page.locator('#wave-status.error').count(), 1);
    assert.match(await page.textContent('#wave-status'), /bytes/);
    const savedTerrain = (await stored()).terrain;
    assert.equal(typeof savedTerrain, 'string');
    await page.reload();
    await until(async () => await page.locator('#terrain-list button').count() === 1);
    assert.equal(await page.textContent('#terrain-count'), '1 of 16');
    assert.equal(await page.getAttribute('#terrain-list button', 'aria-label'), 'Terrain 1: sin(5 * (y + theta))');
    assert.equal((await stored()).terrain, savedTerrain);
    // An image's header gives its size before any decoding; oversized or unknown files are refused.
    await page.setInputFiles('#image-file', { name: 'small.png', mimeType: 'image/png', buffer: png(8, 8) });
    await until(async () => await page.textContent('#terrain-status') === 'Image added.');
    assert.equal(await page.textContent('#terrain-count'), '2 of 16');
    await page.setInputFiles('#image-file', { name: 'huge.png', mimeType: 'image/png', buffer: png(20000, 20000, 1) });
    await until(async () => await page.textContent('#terrain-status') === 'huge.png: Images are 16 megapixels at most.');
    await page.setInputFiles('#image-file', { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await until(async () => await page.textContent('#terrain-status') === 'notes.png: Use a PNG, JPEG or GIF image.');
    assert.equal(await page.textContent('#terrain-count'), '2 of 16');
    assert.equal(await page.locator('main').count(), 1, 'the editor has a main landmark');
    // A fragment too long to hold content is not parsed; the saved content still opens. Other engines cap URLs lower.
    if (name === 'chromium') {
      await page.evaluate(() => { location.hash = 'unused=' + 'a'.repeat(1200001); });
      await page.reload();
      await until(async () => await page.textContent('#wave-status') === 'This link is too long to open.');
      assert.equal(await page.textContent('#terrain-count'), '2 of 16');
    }
    // Hygrostat hands the editor its setup's content in the fragment. A setup with none has nothing to
    // show: the browser's own opens, so an edit adds to it (#100).
    const raw = () => page.evaluate(() => localStorage.getItem('hygrostat-content'));
    const handed = async (content) => {
      await page.goto(`${base}favicon.svg`);
      await page.goto(`${base}editor.html#${new URLSearchParams({ content })}`);
      await until(async () => await page.locator('#wave-grid button').count() === 16);
    };
    await handed('{"v":1,"wave":null,"terrain":null,"equations":[]}');
    assert.equal(await page.textContent('#terrain-count'), '2 of 16', `${name}: a setup with no content opens the browser’s own`);
    const two = await raw();
    await page.fill('#equation', 'sin(3 * x)');
    await page.click('#terrain-add');
    assert.equal((await stored()).equations.length, 3);
    // A setup with other content opens its own, and says that editing replaces the browser's.
    await handed(two);
    assert.equal(await page.textContent('#terrain-count'), '2 of 16');
    // Moving on the wave and a refused equation report their own lines; the warning stays until a save.
    const warnings = page.getByText('Editing here replaces').filter({ visible: true });
    assert.equal(await warnings.count(), 2);
    await page.press('#wave-draw', 'ArrowRight');
    await page.fill('#equation', 'sin(');
    await page.click('#terrain-add');
    assert(await page.locator('#terrain-status').evaluate((element) => element.classList.contains('error')));
    assert.equal(await warnings.count(), 2, `${name}: other messages leave the warning`);
    assert.equal((await stored()).equations.length, 3, 'nothing is replaced before an edit');
    await page.fill('#equation', 'sin(2 * y)');
    await page.click('#terrain-add');
    assert.equal(await warnings.count(), 0, 'the first save ends it');
    await handed(await raw());
    assert.equal(await warnings.count(), 0, 'no warning for the same content');
    // A save in another tab is warned about before the next save here replaces it.
    const other = await context.newPage();
    await other.goto(`${base}editor.html`);
    await other.fill('#equation', 'sin(5 * x)');
    await other.click('#terrain-add');
    await until(async () => await warnings.count() === 2);
    await handed(await raw());
    assert.equal(await warnings.count(), 0);
    await other.evaluate(() => localStorage.removeItem('hygrostat-content'));
    await until(async () => await warnings.count() === 2);
    // An edit that changes nothing here leaves what another tab saved.
    await page.evaluate(() => localStorage.clear());
    await handed('{"v":1,"wave":null,"terrain":null,"equations":[]}');
    await other.fill('#equation', 'sin(4 * x)');
    await other.click('#terrain-add');
    const theirs = await raw();
    await page.click('#wave-reset');
    await until(async () => await page.textContent('#wave-status') === 'Wave reset.');
    assert.equal(await raw(), theirs, `${name}: an unchanged wave reset writes nothing`);
    await other.close();
    // Only a real clear is marked: resetting a factory wave that was never changed is not one.
    const marked = () => page.evaluate(() => localStorage.getItem('hygrostat-content-cleared'));
    const fresh = async (hash = '') => {
      await page.goto(`${base}favicon.svg`);
      await page.evaluate(() => localStorage.clear());
      await page.goto(`${base}editor.html${hash}`);
      await until(async () => await page.locator('#wave-grid button').count() === 16);
    };
    await fresh();
    await page.click('#wave-reset');
    await until(async () => await page.textContent('#wave-status') === 'Wave reset.');
    assert.equal(await marked(), null, `${name}: nothing was cleared`);
    // Removing the last terrain a setup handed over is one, though this browser had saved none.
    await page.fill('#equation', 'sin(theta)');
    await page.click('#terrain-add');
    const handedOver = await page.evaluate(() => localStorage.getItem('hygrostat-content'));
    await fresh(`#${new URLSearchParams({ content: handedOver })}`);
    await page.click('#terrain-remove');
    assert.equal(await marked(), '1', `${name}: the setup’s terrain was cleared`);
    await page.fill('#equation', 'sin(3 * x)');
    await page.click('#terrain-add');
    await page.fill('#equation', 'sin(2 * y)');
    await page.click('#terrain-add');

    // Full storage can refuse the marker: the content is cleared all the same.
    assert.notEqual(await page.evaluate(() => localStorage.getItem('hygrostat-content')), null);
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'hygrostat-content-cleared') throw new DOMException('full', 'QuotaExceededError');
        set.call(this, key, value);
      };
    });
    for (let left = await page.locator('#terrain-list button').count(); left; --left) await page.click('#terrain-remove');
    await page.goto(`${base}favicon.svg`);
    await page.goto(`${base}editor.html`);
    await until(async () => await page.locator('#wave-grid button').count() === 16);
    assert.equal(await page.locator('#terrain-list button').count(), 0, `${name}: cleared terrains stay cleared`);
    // Nor does a refused marker keep a link's content in the address, for a reload to bring back.
    await page.goto(`${base}favicon.svg`);
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}editor.html#${new URLSearchParams({ content: handedOver })}`);
    await until(async () => await page.locator('#terrain-list button').count() === 1);
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'hygrostat-content-cleared') throw new DOMException('full', 'QuotaExceededError');
        set.call(this, key, value);
      };
    });
    await page.click('#terrain-remove');
    await page.reload();
    await until(async () => await page.locator('#wave-grid button').count() === 16);
    assert.equal(await page.locator('#terrain-list button').count(), 0, `${name}: the link’s terrain stays removed`);

    // A damaged link opens the browser's own content, so a reset that changes nothing keeps it.
    await fresh();
    await page.fill('#equation', 'sin(theta)');
    await page.click('#terrain-add');
    const own = await page.evaluate(() => localStorage.getItem('hygrostat-content'));
    await page.goto(`${base}favicon.svg`);
    await page.goto(`${base}editor.html#content=bad`);
    await until(async () => await page.locator('#wave-grid button').count() === 16);
    assert.match(await page.textContent('#wave-status'), /This link could not be opened/);
    assert.equal(await page.locator('#terrain-list button').count(), 1, `${name}: the saved terrain shows`);
    await page.click('#wave-reset');
    await until(async () => await page.textContent('#wave-status') === 'Wave reset.');
    assert.equal(await page.evaluate(() => localStorage.getItem('hygrostat-content')), own, `${name}: the saved content stays`);

    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${name}: wave drawing, reset, terrain validation, WAV/table imports and persistence`);
  } finally { await browser.close(); }
}
