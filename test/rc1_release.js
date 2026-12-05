// Copyright 2026 Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
//
// The listed RC1 release is bound to its tag's firmware build. It reproduces the
// release WAV and the qualification custom WAV byte for byte.
//
// node test/rc1_release.js
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firmwareRef, firmwareRepo, firmwareShow } from './firmware.js';
import { defaults, encodeProfile, equal, MANUAL_DELAY, unshare } from '../static/js/profile.js';
import { edit, place, unplace } from '../static/js/layout.js';
import { regionImage } from '../static/js/region.js';
import { lockSynth, selectedRegion, validateSelection } from '../static/js/palette.js';
import { factoryTable } from '../static/js/wavetables.js';
import { encode } from '../static/js/encoder.js';
import { decode } from '../static/js/decoder.js';
import { cleanManifest } from '../tools/version-assets.js';
import { label, reportPath, rowRate } from '../tools/module-timing.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const tag = 'drizzlet-2026.12.03';
const built = '8bfec8ec238838a7502f1eb9ead2120f6bf175ef';
const manifest = JSON.parse(read('static/manifest.json'));
const listed = manifest.releases.find((r) => r.tag === tag);
const staged = cleanManifest({ releases: [structuredClone(listed)] }).releases[0];
const index = JSON.parse(read('static/images/rc1-catalogue/index.json'));
assert.equal(index.source_commit, built);
assert.equal(staged.profile.processor_spectral_toggle, true);
assert.deepEqual(staged.profile, { ...index.profile, processor_spectral_toggle: true });
for (const key of ['catalogue', 'content']) assert.deepEqual(staged[key], index[key]);

// Listed: the newest release, tagged and dated, with no development fields left.
assert.equal(manifest.releases.at(-1), listed, 'RC1 is the newest release');
assert(listed.development === undefined && listed.source_commit === undefined && listed.name === 'Drizzlet RC1 “Rime”' &&
  listed.slug === 'rc1' && listed.date === '2026-12-05' && staged.app === `images/${tag}/app.bin`,
  'RC1 is listed as a tagged release');

// The tag's firmware is the built commit's: the same pins and the same guides.
const pins = (file) => firmwareShow(firmwareRef(listed), `beads/build/${file}`, { encoding: 'utf8' }).split('\n');
for (const file of ['expected-hashes.sha256', 'expected-wav.sha256']) {
  assert.deepEqual(pins(file), firmwareShow(built, `beads/build/${file}`, { encoding: 'utf8' }).split('\n'), file);
}
for (const name of ['options-guide.svg', 'options-guide-mobile.svg']) {
  assert.deepEqual(read('static/images/rc1-catalogue/' + name), firmwareShow(firmwareRef(listed), 'beads/build/docs/' + name));
}
const app = new Uint8Array(read('static/' + staged.app));
assert.equal(app.length, staged.app_size);
assert.equal(sha256(app), staged.app_sha256);
assert(pins('expected-hashes.sha256').includes(`${staged.app_sha256}  app.bin`), 'app.bin is pinned by the firmware');
assert(pins('expected-wav.sha256').includes(`${staged.wav_sha256}  app.wav`), 'app.wav is pinned by the firmware');
// The stock image: default profile, rebuilt region, full image and WAV against the same pins.
const scratch = mkdtempSync(join(tmpdir(), 'rc1-entry-'));
try {
  const entry = join(scratch, 'entry.json');
  writeFileSync(entry, JSON.stringify({ ...staged, source_commit: built }));
  execFileSync(process.execPath, ['tools/check-beta4-wav.js', firmwareRepo, firmwareRef(listed),
    `static/images/${tag}`, entry], { cwd: fileURLToPath(root), stdio: 'inherit' });
} finally {
  rmSync(scratch, { recursive: true });
}

const manualDelay = staged.profile.features.find(({ id }) => id === MANUAL_DELAY);
const initial = defaults(staged.profile);
const placed = place(initial, staged.profile, MANUAL_DELAY, 'action', 1);
assert.deepEqual(placed.find(([id]) => id === MANUAL_DELAY), [MANUAL_DELAY, 1, 1, 0, 0, 1]);
const removed = unplace(placed, staged.profile, MANUAL_DELAY, 'action');
assert(!removed.some(([id, state]) => id === MANUAL_DELAY && state));
const importedOff = [...removed.filter(([id]) => id !== MANUAL_DELAY), [MANUAL_DELAY, 1, 0, 0, 0, 0]];
assert.deepEqual(edit(importedOff, staged.profile, manualDelay, 2, 1).find(([id]) => id === MANUAL_DELAY),
  [MANUAL_DELAY, 1, 1, 0, 0, 1]);
assert.throws(() => encodeProfile([[MANUAL_DELAY, 1, 1, 0, 0, 0]], staged.profile), /not allowed/);

// The custom qualification setup, from its profile bytes and selection, as the page builds it.
const custom = JSON.parse(read('test/fixtures/rc1-custom.json'));
assert.equal(custom.firmware, built);
const link = new URLSearchParams({ release: staged.tag, profile: custom.profile, setup: JSON.stringify(custom.setup) });
const shared = unshare(link.toString(), manifest.releases);
// Keep Manual delay on [A] + SEED and replace Buffer trim on [A] + FREEZE.
assert.deepEqual(shared.entries.filter(([, , , , , action]) => action).map(([id, , , , , action]) => [id, action]),
  [[4, 2], [9, 3], [MANUAL_DELAY, 1]]);
const selection = validateSelection(shared.setup.selection);
const written = await selectedRegion(staged, selection, { wave: factoryTable(), terrain: null },
  async (url) => new Response(read('static/' + url)));
assert.notEqual(sha256(written.region), staged.content.region.sha256);
const block = encodeProfile(lockSynth(shared.entries, selection), staged.profile, shared.scales,
  { banks: selection.banks, directory: written.directory });
assert.equal(Buffer.from(block).toString('hex'), custom.profile, 'The profile round-trips through the editor');
const customApp = app.slice();
customApp.set(block, staged.profile.offset);
const customImage = regionImage(customApp, written.region);
const wav = encode(customImage);
assert.deepEqual({ 'app.bin': sha256(customApp), 'region.bin': sha256(written.region), 'image.bin': sha256(customImage),
  'app.wav': sha256(wav), 'profile.bin': sha256(block) }, custom.sha256);
assert.equal(customImage.length, custom.image_size);
assert(equal(decode(wav, customImage.length), customImage), 'The custom WAV decodes to its image');
assert.notEqual(custom.sha256['app.wav'], staged.wav_sha256);
// The release's module timing rows replace the per-feature record: every planned row at or under its rate's gate.
const timing = JSON.parse(read(`costs/${tag}-module.json`));
assert.equal(listed.cpu, undefined);
assert.deepEqual([timing.format, timing.measured_on, timing.release], [2, 'Beads module', tag]);
assert.deepEqual(timing.gates, [{ khz: 48, cycles: 104215 }, { khz: 32, cycles: 99655 }, { khz: 24, cycles: 95095 }]);
const planned = ['abyss-q0-24k', 'oliverb-q0-24k', 'abyss-q1-48k', 'oliverb-q1-48k', 'abyss-q2-32k', 'oliverb-q2-32k',
  'resonator-feedback-q0-24k', 'bloom-feedback-q0-24k', 'resonator-after-q1-48k', 'resonator-chord-q1-48k',
  'bloom-feedback-q1-48k', 'resonator-feedback-q2-32k', 'bloom-feedback-q2-32k', 'resonator-after-q3-48k',
  'resonator-chord-q3-48k', 'bloom-feedback-q3-48k', 'plaits-clouds-normal-48k', 'plaits-clouds-trim-48k',
  'plaits-plate-trim-48k'].map((id) => 's1-' + id);
assert.deepEqual(timing.rows.map((r) => [r.row, r.khz]), planned.map((id) => [id, rowRate(id)]), 'the 19 planned timing rows');
assert.equal(timing.todo, undefined, `Fill costs/${tag}-module.json from the module timing report (tools/module-timing.js)`);
const [provenance, ...others] = timing.provenance;
assert(!others.length && Object.keys(provenance).sort().join() === 'image,report,run' && label(provenance.image) &&
  label(provenance.run) && reportPath(provenance.report), 'timing provenance names its image, run and share-relative report');
for (const r of timing.rows) {
  const gate = timing.gates.find((g) => g.khz === r.khz);
  assert(Number.isInteger(r.callback_cycles) && Number.isInteger(r.irq_cycles) && r.callback_cycles > 0 &&
    r.callback_cycles <= r.irq_cycles && r.irq_cycles <= gate.cycles, `${r.row}: within its gate`);
}
console.log(`PASS listed RC1 release ${tag}: release WAV ${staged.wav_sha256}, custom WAV ${custom.sha256['app.wav']}`);
