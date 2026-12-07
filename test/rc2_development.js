// Copyright 2026 Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
//
// The staged RC2 entry is bound to its firmware build. It reproduces the release
// WAV and the qualification custom WAV byte for byte.
//
// node test/rc2_development.js
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { firmwareRepo, firmwareShow } from './firmware.js';
import { decodeSettings, encodeProfile, equal } from '../static/js/profile.js';
import { regionImage } from '../static/js/region.js';
import { selectedRegion, validateSelection } from '../static/js/palette.js';
import { factoryTable } from '../static/js/wavetables.js';
import { encode } from '../static/js/encoder.js';
import { decode } from '../static/js/decoder.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const built = 'a6fd3c3d3d635e7a2906bf69bbc132b229f7762e';
const path = 'releases/rc2-development.json';
const staged = JSON.parse(read(path));
const manifest = JSON.parse(read('static/manifest.json'));
assert(!manifest.releases.some((r) => r.tag === staged.tag), 'The staged entry stays unlisted');
assert(staged.development && staged.source_commit === built && staged.tag === 'drizzlet-dev-a6fd3c3d');
const index = JSON.parse(read('static/images/rc2-catalogue/index.json'));
assert.equal(index.source_commit, built);
assert.deepEqual(staged.profile, { ...index.profile, processor_spectral_toggle: true });
for (const key of ['catalogue', 'content']) assert.deepEqual(staged[key], index[key]);

// The firmware pins the app and the WAV; the stock image rebuilds from the entry's blobs.
const pins = (file) => firmwareShow(built, `beads/build/${file}`, { encoding: 'utf8' }).split('\n');
const app = new Uint8Array(read(`releases/${staged.tag}/app.bin`));
assert.equal(app.length, staged.app_size);
assert.equal(sha256(app), staged.app_sha256);
assert(pins('expected-hashes.sha256').includes(`${staged.app_sha256}  app.bin`), 'app.bin is pinned by the firmware');
assert(pins('expected-wav.sha256').includes(`${staged.wav_sha256}  app.wav`), 'app.wav is pinned by the firmware');
for (const name of ['options-guide.svg', 'options-guide-mobile.svg']) {
  assert.deepEqual(read('static/images/rc2-catalogue/' + name), firmwareShow(built, 'beads/build/docs/' + name));
}
execFileSync(process.execPath, ['tools/check-beta4-wav.js', firmwareRepo, built, `releases/${staged.tag}`, path],
  { cwd: fileURLToPath(root), stdio: 'inherit' });

// The custom profile is RC1's, starting in Oliverb and, until its first save, Scorched cassette.
const custom = JSON.parse(read('test/fixtures/rc2-custom.json'));
const rc1 = JSON.parse(read('test/fixtures/rc1-custom.json'));
assert.equal(custom.firmware, built);
assert.deepEqual(custom.setup, rc1.setup);
const block = Buffer.from(custom.profile, 'hex');
const { entries, scales } = decodeSettings(block, staged.profile);
const previous = decodeSettings(Buffer.from(rc1.profile, 'hex'), staged.profile);
const before = previous.entries;
assert.deepEqual(scales, previous.scales, "The scale bank is RC1's");
const changed = entries.filter((e) => !before.some((b) => equal(b, e)));
assert.deepEqual(changed, [[4, 2, 2, 7, 0, 2], [39, 1, 4, 0, 0, 0]], 'Processor starts in Oliverb; quality is Scorched cassette');
assert.equal(entries.length, before.length + 1);
const selection = validateSelection(custom.setup.selection);
const written = await selectedRegion(staged, selection, { wave: factoryTable(), terrain: null },
  async (url) => new Response(read('static/' + url)));
const rebuilt = encodeProfile(entries, staged.profile, scales, { banks: selection.banks, directory: written.directory });
assert(equal(rebuilt, block), 'The profile round-trips through the editor');
const customApp = app.slice();
customApp.set(block, staged.profile.offset);
const image = regionImage(customApp, written.region);
const wav = encode(image);
assert.deepEqual({ 'app.bin': sha256(customApp), 'region.bin': sha256(written.region), 'image.bin': sha256(image),
  'app.wav': sha256(wav), 'profile.bin': sha256(block) }, custom.sha256);
assert.equal(image.length, custom.image_size);
assert(equal(decode(wav, image.length), image), 'The custom WAV decodes to its image');
console.log(`PASS staged RC2 entry ${staged.tag}: release WAV ${staged.wav_sha256}, custom WAV ${custom.sha256['app.wav']}`);
