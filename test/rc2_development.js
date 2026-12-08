// Copyright 2026 Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
//
// The staged RC2 entry is bound to its firmware build and stays unpublished.
// It reproduces the release WAV and the qualification custom WAV byte for byte.
//
// node test/rc2_development.js
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { firmwareRepo, firmwareShow } from './firmware.js';
import { decodeSettings, defaults, equal, encodeProfile, unshare } from '../static/js/profile.js';
import { regionImage } from '../static/js/region.js';
import { lockSynth, selectedRegion, validateSelection } from '../static/js/palette.js';
import { factoryTable } from '../static/js/wavetables.js';
import { encode } from '../static/js/encoder.js';
import { decode } from '../static/js/decoder.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const built = 'a9295b242b856e09f565cd37054ef5f94058e7e4';
const path = 'releases/rc2-development.json';
const staged = JSON.parse(read(path));
const index = JSON.parse(read('static/images/rc2-catalogue/index.json'));
assert.equal(staged.source_commit, built);
assert.deepEqual(read('static/' + staged.catalogue.url), firmwareShow(built, 'beads/build/profile-features.json'));
assert.deepEqual(defaults(staged.profile).find(([id]) => id === 26), [26, 1, 1, 0, 0, 0],
  'The RC2 factory profile fades Delay SEED latching');
assert.deepEqual(staged.profile, { ...index.profile, processor_spectral_toggle: true, oliverb_32k: true });
for (const key of ['source_commit', 'catalogue', 'content']) assert.deepEqual(staged[key], index[key]);
const manifest = JSON.parse(read('static/manifest.json'));

// Staged: a development entry named after its source commit, with no release tag or date yet.
assert(staged.development === true && staged.tag === 'drizzlet-dev-' + built.slice(0, 8) &&
  /unreleased/i.test(staged.name) && staged.date === undefined,
  'The staged entry is an explicitly unreleased development build');
// Unpublished: the release list offers neither the entry nor its image, and no served file is the image.
assert(!manifest.releases.some((r) => r.tag === staged.tag || r.slug === staged.slug ||
  r.app_sha256 === staged.app_sha256 || r.wav_sha256 === staged.wav_sha256), 'The staged entry is not in the release list');
assert(!JSON.stringify(manifest).includes(staged.tag));
const served = readdirSync(new URL('static/', root), { recursive: true, withFileTypes: true });
assert(served.length > 100 && staged.app === undefined && !served.some((file) => file.isSymbolicLink() ||
  (file.isFile() && sha256(readFileSync(`${file.parentPath}/${file.name}`)) === staged.app_sha256)), 'The staged image is not served');

// The entry's hashes are the firmware's own pins at its source commit; the stock image rebuilds from its blobs.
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
const ours = decodeSettings(Buffer.from(custom.profile, 'hex'), staged.profile);
const previous = decodeSettings(Buffer.from(rc1.profile, 'hex'), staged.profile);
assert.deepEqual(ours.scales, previous.scales, "The scale bank is RC1's");
assert.deepEqual(ours.entries.filter((e) => !previous.entries.some((b) => equal(b, e))), [[4, 2, 2, 7, 0, 2], [39, 1, 4, 0, 0, 0]],
  'Processor starts in Oliverb; quality is Scorched cassette');
assert.equal(ours.entries.length, previous.entries.length + 1);

// The custom qualification setup, from its link, as the page builds it.
const link = new URLSearchParams({ release: staged.tag, profile: custom.profile, setup: JSON.stringify(custom.setup) });
const shared = unshare(link.toString(), [staged]);
const selection = validateSelection(shared.setup.selection);
const written = await selectedRegion(staged, selection, { wave: factoryTable(), terrain: null },
  async (url) => new Response(read('static/' + url)));
assert.notEqual(sha256(written.region), staged.content.region.sha256);
const block = encodeProfile(lockSynth(shared.entries, selection), staged.profile, shared.scales,
  { banks: selection.banks, directory: written.directory });
assert.equal(Buffer.from(block).toString('hex'), custom.profile, 'The profile round-trips through the link');
const customApp = app.slice();
customApp.set(block, staged.profile.offset);
const image = regionImage(customApp, written.region);
const wav = encode(image);
assert.deepEqual({ 'app.bin': sha256(customApp), 'region.bin': sha256(written.region), 'image.bin': sha256(image),
  'app.wav': sha256(wav), 'profile.bin': sha256(block) }, custom.sha256);
assert.equal(image.length, custom.image_size);
assert(equal(decode(wav, image.length), image), 'The custom WAV decodes to its image');
assert.notEqual(custom.sha256['app.wav'], staged.wav_sha256);
console.log(`PASS staged RC2 entry ${staged.tag}: release WAV ${staged.wav_sha256}, custom WAV ${custom.sha256['app.wav']}`);
