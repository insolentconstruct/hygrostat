// Copyright 2026 Insolent Construct.
//
// Author: Insolent Construct (insolentconstruct@gmail.com)
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.
//
// See http://creativecommons.org/licenses/MIT/ for more information.
//
// Node tests use the compiled firmware as the profile oracle.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { firmwareRef as releaseRef, firmwareRepo, firmwareShow } from './firmware.js';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { defaults, encodeProfile, decodeProfile, crc32, equal, fingerprint,
  profileKey, filenames, share, unshare, cpuUsage, templates, featureDelta, normalise } from '../static/js/profile.js';
import { guide } from '../static/js/guide.js';
import { RELEASE_GUIDES } from '../static/js/release_guides.js';
import { encode } from '../static/js/encoder.js';
import { decode } from '../static/js/decoder.js';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const manifest = JSON.parse(readFileSync(new URL('../static/manifest.json', import.meta.url)));
const release = manifest.releases[0];
const profile = release.profile;
const entries = defaults(profile);
const block = encodeProfile(entries, profile);
function movedFirst(chosen, slot) {
  const moved = chosen.map((entry) => entry.slice());
  const occupant = moved.find((entry) => entry !== moved[0] && entry[3] === slot);
  if (occupant) occupant[3] = moved[0][3];
  moved[0][3] = slot;
  return moved;
}
const reseal = (b) => {
  const end = 16 + b[5] * 6;
  new DataView(b.buffer).setUint32(end, crc32(b.subarray(0, end)), true);
  return b;
};
const cases = [];
const reject = (b) => { cases.push(b); assert.throws(() => decodeProfile(b, profile)); };
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
assert.deepEqual(decodeProfile(block, profile), entries);
const app = readFileSync(new URL('../static/' + release.app, import.meta.url));
assert(equal(block, app.subarray(1024, 1024 + profile.size)), 'default equals firmware build block');
for (let i = 0; i < 104; ++i) {
  const b = block.slice(); b[i] ^= 0x80; reject(b);
}
for (const offset of [0, 4, 5, 6, 7, 8, 12, 13, 14, 15]) {
  const b = block.slice(); b[offset] ^= offset === 12 && profile.version === 2 ? 2 : 1;
  reject([5, 6, 7].includes(offset) ? b : reseal(b));
}
// The refusal table from beads/test/profile_test.cc, parsed so it cannot drift.
const firmwareRef = release.development ? release.source_commit : 'refs/tags/' + release.tag;
const firmwareFile = (file) => firmwareShow(firmwareRef, file, { encoding: 'utf8' });
// The working firmware must match the newest release; older ones are checked at their own tags.
const newest = manifest.releases.at(-1);
const newestRef = releaseRef(newest);
const ancestor = spawnSync('git', ['-C', firmwareRepo, 'merge-base', '--is-ancestor', newestRef, 'HEAD'], { encoding: 'utf8' });
assert.ifError(ancestor.error);
assert([0, 1].includes(ancestor.status), ancestor.stderr);
// Check the working firmware parser once its HEAD contains the newest release.
if (ancestor.status === 0) {
  for (const file of ['beads/profile.cc', 'beads/profile.h', ...(newest.profile.version === 2 ? ['beads/dsp/pitch_quantizer.h'] : [])]) {
    assert.deepEqual(readFileSync(join(firmwareRepo, file)), firmwareShow(newestRef, file),
      `${file}: working parser must match ${newest.tag}`);
  }
}
const firmwareTests = firmwareFile('beads/test/profile_test.cc');
const bad = firmwareTests.split('const uint8_t bad[][2] = {')[1].split('};')[0];
const constants = { FEATURE_LAST: Math.max(...profile.features.map((f) => f.id)) + 1, FEATURE_PITCH: 1, PROFILE_OFF: 0, PROFILE_FIXED: 1 };
for (const match of bad.matchAll(/\{\s*(\d+),\s*(\w+)\s*\}/g)) {
  const b = block.slice(); b[Number(match[1])] = constants[match[2]] ?? Number(match[2]); reject(reseal(b));
}
for (const f of profile.features) {
  for (let kind = 0; kind < 3; ++kind) {
    for (let slot = 1; slot <= [12, 2, 3][kind]; ++slot) {
      const e = [f.id, 2, 0, 0, 0, 0]; e[3 + kind] = slot;
      if (f[['page', 'amount', 'action'][kind]]) {
        assert.deepEqual(decodeProfile(encodeProfile([e], profile), profile), [e]);
      } else assert.throws(() => encodeProfile([e], profile));
    }
  }
  // Exhaust all legal and illegal states, defaults and action placements.
  for (let state = 0; state <= 3; ++state) {
    for (let value = 0; value < (f.values ? f.values.length + 1 : 256); ++value) {
      for (let action = 0; action <= 4; ++action) {
        const e = [f.id, state, value, 0, 0, action];
        const raw = block.slice(); raw[5] = 1; raw[6] = 6; raw[7] = 0;
        raw.set(e, 16); cases.push(reseal(raw));
        const allowed = !(f.id === 1 && value >= 10) && state <= 2 && (state !== 2 || f.states.includes('Adjustable')) && (!f.values || value < f.values.length) && action <= 3 &&
          (!action || (f.action && state !== 0 && (state !== 1 || (value && f.stateless)))) &&
          !(f.id === 9 && state === 1 && value && !action);
        if (allowed) assert.deepEqual(decodeProfile(encodeProfile([e], profile), profile), [e]);
        else assert.throws(() => encodeProfile([e], profile));
      }
    }
  }
}
assert.deepEqual(decodeProfile(encodeProfile([], profile), profile), []);
for (const count of [82, 83]) {
  const b = block.slice(); b[5] = count;
  new DataView(b.buffer).setUint16(6, 6 * count, true);
  reject(count === 82 ? reseal(b) : b);
}
// Bytes 8-11 carry format 1; the former date ID is refused despite a valid CRC.
assert.equal(new DataView(block.buffer).getUint32(8, true), 1);
const dated = block.slice(); new DataView(dated.buffer).setUint32(8, 0x20261101, true); reject(reseal(dated));
assert.deepEqual(decodeProfile(dated, { ...profile, format: 0x20261101 }), entries, 'only the header word differs');
assert.throws(() => unshare(share(release, dated), manifest.releases), /version mismatch/);
for (const chosen of Object.values(templates(profile))) encodeProfile(chosen, profile);
// Plaits voice: Random pitch steps never reaches Plaits, so its knob holds Reverb character; Synth stays Fixed on Plaits.
for (const r of manifest.releases) {
  const voice = templates(r.profile)['Plaits voice'];
  assert.deepEqual(voice.find((e) => e[0] === 2), [2, 2, 0, 2, 0, 0], r.tag);
  assert.deepEqual(voice.find((e) => e[0] === 7), [7, 1, 1, 0, 0, 0], r.tag);
  assert(!voice.some((e) => e[0] === 10 && e[1]), `${r.tag}: Random pitch steps is Off`);
}
const fp = await fingerprint(block);
assert.equal(fp.length, 8);
assert.match(fp, /^[0-9a-f]{8}$/);
assert.deepEqual(unshare(share(release, block), manifest.releases).entries, entries);
assert.throws(() => unshare('release=missing&profile=00', manifest.releases));
assert.throws(() => unshare(share({ ...release, tag: 'another-release' }, block), manifest.releases), /another release/);
for (const edit of [(b) => { b[4] = profile.version === 2 ? 1 : 2; }, (b) => { b[8] ^= 1; }]) {
  const incompatible = block.slice(); edit(incompatible); reseal(incompatible);
  assert.throws(() => unshare(share(release, incompatible), manifest.releases), /version mismatch/);
}
const unknownFeature = block.slice(); unknownFeature[16] = 250; reseal(unknownFeature);
assert.throws(() => unshare(share(release, unknownFeature), manifest.releases), /outdated/);
const damagedShare = block.slice(); damagedShare[20] ^= 1;
assert.throws(() => unshare(share(release, damagedShare), manifest.releases), /Damaged/);

assert.equal(filenames(release, fp, true).wav, release.tag + '.wav');
assert.equal(filenames(release, fp, true).desktop, 'options-guide.svg');
assert.equal(filenames({ ...release, development: true }, fp, true).desktop, 'options-guide-dev.svg');
assert.equal(filenames(release, fp, false).wav, `${release.tag}-${fp}.wav`);
assert.equal(filenames({ ...release, tag: 'drizzlet-dev-a70e669' }, fp, false).mobile, `options-guide-dev-a70e669-${fp}-mobile.svg`);
assert.equal(filenames(release, fp, false).mobile, `options-guide-${release.tag.replace(/^drizzlet-/, '')}-${fp}-mobile.svg`);
// Legacy no-reference regression fixtures retain their original CPU semantics.
const legacyCpuFixture = (r) => {
  const fixture = structuredClone(r);
  delete fixture.cpu.estimate_reference;
  delete fixture.cpu.default_measured;
  delete fixture.cpu.estimated_default_delta;
  return fixture;
};
// Synthetic measured costs exercise thresholds; these are never shipped costs.
const withMeasuredCosts = (r) => {
  const fixture = legacyCpuFixture(r);
  const costs = JSON.parse(readFileSync(new URL('fixtures/synthetic-costs.json', import.meta.url)));
  for (const f of fixture.profile.features) f.cpu = costs[f.id] ?? f.cpu; // Beta 3 additions keep their own.
  return fixture;
};
{
  const release = withMeasuredCosts(manifest.releases[0]);
  const { warning: warnAt, ceiling } = release.cpu;
  for (const [percent, warning, blocked] of [[warnAt - 0.06, false, false], [warnAt - 0.01, true, false],
    [ceiling + 0.04, true, false], [ceiling + 0.06, true, true]]) {
    const r = structuredClone(release);
    for (const f of r.profile.features) for (const cpu of Object.values(f.cpu.engines)) cpu.off = 0;
    for (const baseline of Object.values(r.cpu.baselines)) baseline.percent = percent;
    const result = cpuUsage([], r); assert.equal(result.warning, warning); assert.equal(result.blocked, blocked);
  }
  for (const [percent, blocked] of [[ceiling, false], [Math.round(ceiling * 10 + 1) / 10, true]]) {
    const r = structuredClone(release); r.cpu.combinations = [{ profile: profileKey([], profile), synth: percent, granular: percent }];
    const result = cpuUsage([], r); assert.equal(result.kind, 'measured'); assert.equal(result.blocked, blocked);
  }
  for (const engine of ['synth', 'granular']) {
    const r = structuredClone(release);
    for (const f of r.profile.features) for (const cpu of Object.values(f.cpu.engines)) cpu.off = 0;
    for (const baseline of Object.values(r.cpu.baselines)) baseline.percent = 80;
    r.cpu.baselines[engine].percent = r.cpu.ceiling + 0.1;
    const usage = cpuUsage([], r);
    assert(usage.blocked && usage.warning, `${engine} independently gates the profile`);
    assert(usage.engines.find((e) => e.engine === engine).blocked);
  }
  const measuredRelease = structuredClone(release);
  const measuredEntries = movedFirst(entries, 10);
  measuredRelease.cpu.combinations = [{ profile: profileKey(measuredEntries, profile), synth: 90, granular: 89 }];
  assert.equal(cpuUsage(measuredEntries, measuredRelease).kind, 'measured');
  assert(!cpuUsage(measuredEntries, measuredRelease).blocked);
  const changedPlacement = movedFirst(measuredEntries, 11);
  assert.equal(cpuUsage(changedPlacement, measuredRelease).kind, 'estimated');
  for (const shipped of manifest.releases.filter((r) => r.cpu)) {
    const r = withMeasuredCosts(shipped);
    const usage = cpuUsage(defaults(r.profile), r);
    assert.equal(usage.kind, 'partly measured'); assert(!usage.blocked);
    const historical = structuredClone(r); historical.cpu.baselines.synth.percent = 85.8;
    assert.equal(cpuUsage(defaults(historical.profile), historical).engines.find((e) => e.engine === 'synth').percent, 85.8);
    assert.equal(usage.engines.find((e) => e.engine === 'synth').percent, 83.4);
    // Only Beta 2's synth baseline was measured with its own code; Beta 3 reuses it.
    assert.match(r.cpu.baselines.synth.provenance, r.slug === 'beta-2-fog' ? /measured on the module with this release's code/ :
      /Not yet remeasured with this release’s code/);
    assert.match(r.cpu.baselines.synth.provenance, /already includes Clouds-style reverb/);
    const highDefault = structuredClone(r);
    highDefault.cpu.baselines.synth.percent = 99;
    assert(!cpuUsage(defaults(r.profile), highDefault).blocked, 'default is always allowed');
    for (const [name, candidate] of Object.entries(templates(r.profile))) {
      const result = cpuUsage(candidate, r);
      assert.equal(result.blocked, result.kind !== 'measured' && result.engines.some((e) => e.percent > r.cpu.ceiling), name);
      assert(!result.blocked, `shipped template ${name} builds or warns`);
    }
    const heavy = defaults(r.profile).map((e) => e.slice());
    heavy.find((e) => e[0] === 7)[2] = 1;
    heavy.find((e) => e[0] === 12)[2] = 255;
    assert(cpuUsage(heavy, r).engines.find((e) => e.engine === 'synth').percent >
        usage.engines.find((e) => e.engine === 'synth').percent,
        'real manifest heavy custom combination costs more than the default');
    const nearCeiling = structuredClone(r); nearCeiling.cpu.baselines.synth.percent = 91;
    assert(cpuUsage(heavy, nearCeiling).blocked, 'heavy custom combination blocks near the ceiling');
    for (const engine of ['synth', 'granular']) {
      assert(r.profile.features.some((f) => featureDelta([f.id, 0], f, engine) < 0));
      for (const f of r.profile.features) assert.equal(featureDelta(f.default, f, engine), 0);
    }
  }
}
// Exact module measurements override unknown per-feature costs and lighter labels.
{
  const release = legacyCpuFixture(manifest.releases[0]);
  for (const f of release.profile.features) f.cpu = null;
  const chosen = defaults(profile);
  chosen.find((e) => e[0] === 2)[2] = 1;
  for (const [percent, blocked] of [[90.4, false], [release.cpu.ceiling, false], [Math.round(release.cpu.ceiling * 10 + 1) / 10, true]]) {
    const r = structuredClone(release);
    r.cpu.combinations = [{ profile: profileKey(chosen, profile), synth: percent, granular: 89 }];
    const result = cpuUsage(chosen, r);
    assert.equal(result.kind, 'measured');
    assert.equal(result.percent, percent);
    assert.equal(result.blocked, blocked);
    assert.equal(result.engines.find((e) => e.engine === 'synth').percent, percent);
    const moved = movedFirst(chosen, 10);
    assert.equal(cpuUsage(moved, r).kind, 'not yet measured', 'only an exact block matches');
  }
  assert.deepEqual(cpuUsage(chosen, release).unknown, ['Reverb character']);
  const partialCosts = structuredClone(release);
  partialCosts.cpu.baselines.synth.percent = 87.2; // Former synth baseline this block threshold was set against.
  partialCosts.profile.features.find((f) => f.id === 2).cpu = {
    kind: 'measured', engines: { synth: { off: 0, fixed: [0, 6], adjustable: [0, 6] },
      granular: { off: 0, fixed: [0, 6], adjustable: [0, 6] } } };
  const partialUsage = cpuUsage(chosen, partialCosts);
  assert.equal(partialUsage.kind, 'estimated', 'known added work is not labelled within default');
  assert.equal(partialUsage.withinMeasuredDefault, false);
  assert(partialUsage.blocked);
  const stock = templates(profile)['Stock plus fixes'];
  const usage = cpuUsage(stock, release);
  assert.equal(usage.kind, 'within measured default');
  assert.equal(usage.withinMeasuredDefault, true);
  assert(!usage.warning && !usage.blocked);
  for (const f of profile.features.filter((f) => f.default[1] !== 0)) {
    const lighter = defaults(profile);
    lighter.splice(lighter.findIndex((e) => e[0] === f.id), 1, [f.id, 0, 0, 0, 0, 0]);
    assert.deepEqual(cpuUsage(lighter, release).unknown, undefined, `${f.name}: Off adds no unknown cost`);
    if (f.default[1] !== 2) continue;
    const fixed = defaults(profile);
    fixed.splice(fixed.findIndex((e) => e[0] === f.id), 1, [f.id, 1, f.default[2], 0, 0, 0]);
    assert.equal(cpuUsage(fixed, release).kind, 'within measured default', `${f.name}: Fixed default is no heavier`);
  }
  const r = structuredClone(release);
  r.cpu.combinations = [{ profile: profileKey(stock, profile), synth: 93, granular: 89 }];
  assert(cpuUsage(stock, r).blocked, 'a measured lighter combination still enforces the ceiling');
  r.cpu.combinations[0].profile = profileKey(defaults(profile), profile);
  assert.equal(cpuUsage(defaults(profile), r).kind, 'measured');
  assert(cpuUsage(defaults(profile), r).blocked, 'an explicit measurement overrides the default baseline');
  // Lower amount settings are within a heavier release default even without costs.
  const amountDefault = structuredClone(release);
  amountDefault.profile.features.find((f) => f.id === 12).default[2] = 200;
  const lighterAmount = defaults(amountDefault.profile);
  lighterAmount.find((e) => e[0] === 12)[2] = 100;
  assert.equal(cpuUsage(lighterAmount, amountDefault).kind, 'within measured default');
}
// Unknown costs remain unknown for every catalogue feature.
for (const f of profile.features) {
  assert.notEqual(f.cpu, null);
  const unknownFeature = { ...f, cpu: null };
  assert.equal(featureDelta(unknownFeature.default, unknownFeature, 'synth'), null);
  assert.equal(featureDelta(unknownFeature.default, unknownFeature, 'granular'), null);
  const off = normalise([[f.id, 0, 0, 0, 0, 0]], profile);
  const fixed = [f.id, 1, f.id === 9 || f.values?.[0] === 'Off' ? 1 : 0, 0, 0,
    f.id === 9 ? 1 : 0];
  // Isolate enabled unknown costs against an Off-default fixture.
  const offDefault = legacyCpuFixture(release);
  offDefault.profile.features.find((feature) => feature.id === f.id).cpu = null;
  for (const feature of offDefault.profile.features) feature.default = [feature.id, 0, 0, 0, 0, 0];
  assert.equal(cpuUsage([fixed], offDefault).percent, null);
  assert(cpuUsage([fixed], offDefault).unknown.includes(f.name));
  assert(!cpuUsage([fixed], offDefault).warning && !cpuUsage([fixed], offDefault).blocked);
  // Every feature can return from Fixed to its original Off representation.
  const toggled = normalise([fixed], profile);
  toggled[0][1] = 0; toggled[0][5] = 0;
  assert(equal(encodeProfile(normalise(toggled, profile), profile),
    encodeProfile(off, profile)), `${f.name}: Fixed/Off round trip`);
  if (f.default_in_block === false) {
    const roundTrip = normalise([...entries, [f.id, 0, 1, 0, 0, 0]], profile);
    assert(equal(encodeProfile(roundTrip, profile), block), `${f.name}: release default bytes`);
    assert.deepEqual(filenames(release, await fingerprint(encodeProfile(roundTrip, profile)), true),
      filenames(release, fp, true));
  }
}
assert.deepEqual(unshare(share(release, block).replace(/profile=([0-9a-f]+)/, (_, hex) => 'profile=' + hex.toUpperCase()), manifest.releases).entries, entries);
// Documented guide normalisation: compare page titles, setting names, value
// labels and LED indications; omit geometry, wrapping and added defaults/fp.
const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<');
for (const mobile of [false, true]) {
  const svg = guide(entries, release, fp, mobile);
  const golden = firmwareFile(`beads/build/docs/options-guide${mobile ? '-mobile' : ''}.svg`);
  assert.equal(svg.replace(/<text data-profile-fingerprint="true"[^>]*>.*?<\/text>\n/, ''), golden);
  const text = (s) => [...s.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map((m) => unescape(m[1]));
  const actual = text(svg), expected = text(golden);
  for (const f of profile.features.filter((f) => f.page && f.default_in_block !== false)) {
    const e = entries.find((e) => e[0] === f.id);
    const title = `${['FEEDBACK', 'DRY/WET', 'REVERB'][(e[3] - 1) % 3]}: ${f.name}`;
    assert(actual.includes(title) && expected.includes(title), title);
    for (const [id, value] of f.values.entries()) if (!(f.id === 1 && id >= 10)) assert(actual.includes(value) && expected.includes(value), value);
  }
  assert(svg.includes(fp));
  const moved = movedFirst(entries, 10);
  const custom = guide(moved, release, fp, mobile);
  assert(custom.includes('FEEDBACK: Pitch scale'));
  assert(custom.includes('CC BY-SA 3.0'));
  assert(!custom.includes('MIT licence'));
  const height = Number(svg.match(/viewBox="0 0 \d+ ([\d.]+)"/)[1]);
  const fingerprintY = Number(svg.match(/data-profile-fingerprint="true"[^>]*y="([\d.]+)"/)[1]);
  assert(fingerprintY > height - 30 && fingerprintY < height, 'fingerprint stays in the clear footer');
  assert(text(guide([[1, 2, 3, 0, 0, 0]], release, fp, mobile)).join(' ').includes('set on the page: not placed'));
  if (mobile) assert(custom.includes('scale(0.85)'));
  // Release artwork follows the tag, not the profile format, which can stay 1.
  const later = guide(entries, { ...release, tag: 'drizzlet-2099.01.01' }, fp, mobile);
  assert(!later.includes('data-profile-fingerprint') && later.includes('drizzlet-2099.01.01'));
  assert(!guide([], release, fp, mobile).includes('PAGE 1'));
}
// Every tagged release keeps its tag's drawings, and its untouched default is that drawing;
// with reachability rules (RC1 on) the default is drawn, adding the fallback note (test/fallback_guide.js).
for (const r of manifest.releases.filter((r) => !r.development)) {
  for (const mobile of [false, true]) {
    const drawing = firmwareShow(`refs/tags/${r.tag}`, `beads/build/docs/options-guide${mobile ? '-mobile' : ''}.svg`, { encoding: 'utf8' });
    assert.equal(RELEASE_GUIDES.get(r.tag)[Number(mobile)], drawing, `${r.tag}: kept release guide`);
    const svg = guide(defaults(r.profile), r, fp, mobile);
    if (r.profile.reachability_rules) assert(svg.includes('Plaits fallback') && svg.includes(fp), `${r.tag}: drawn default`);
    else assert.equal(svg.replace(/<text data-profile-fingerprint="true"[^>]*>.*?<\/text>\n/, ''), drawing, `${r.tag}: release guide`);
  }
}
// Differential coverage: byte mutations of every entry field, all headers,
// every placement kind and sparse profiles, against the actual C++ parser.
for (let offset = 0; offset < 100; ++offset) {
  for (let value = 0; value < 256; ++value) {
    const b = block.slice(); b[offset] = value;
    if (offset !== 5 && offset !== 6 && offset !== 7) reseal(b);
    cases.push(b);
  }
}
for (const f of profile.features) {
  for (let k = 3; k <= 5; ++k) {
    for (let slot = 0; slot <= [12, 2, 3][k - 3]; ++slot) {
      const b = block.slice(); b[5] = 1; b[6] = 6; b[7] = 0;
      b.set([f.id, 2, 0, 0, 0, 0], 16); b[16 + k] = slot;
      cases.push(reseal(b));
    }
  }
}
const scratch = mkdtempSync(join(tmpdir(), 'hygrostat-oracle-'));
try {
  const oracle = join(scratch, 'profile-oracle');
  mkdirSync(join(scratch, 'beads/dsp'), { recursive: true });
  for (const file of ['profile.h', 'profile.cc', ...(profile.version === 2 ? ['dsp/pitch_quantizer.h'] : [])]) writeFileSync(join(scratch, 'beads', file), firmwareFile('beads/' + file));
  execFileSync('g++', ['-std=c++98', '-Wall', '-Werror', '-I' + scratch, '-I' + firmwareRepo,
    fileURLToPath(new URL('profile_oracle.cc', import.meta.url)), join(scratch, 'beads/profile.cc'), '-o', oracle]);
  const answers = execFileSync(oracle, [], { input: Buffer.concat(cases.map((b) => Buffer.from(b))), maxBuffer: 40000000 });
  const stride = 493;
  assert.equal(answers.length, cases.length * stride);
  const compare = (candidateProfile) => cases.forEach((b, i) => {
    let decoded;
    let reason;
    try { decoded = decodeProfile(b, candidateProfile); } catch (error) { reason = error.message; }
    assert.equal(!!decoded, answers[i * stride] === 1,
      `firmware differential case ${i}: ${reason}; header ${Array.from(b.subarray(0, 24))}`);
    if (decoded) assert.deepEqual(decoded.flat(), Array.from(answers.subarray(i * stride + 1, i * stride + 1 + decoded.length * 6)), `decoded entries case ${i}`);
  });
  compare(profile);
  const mutated = structuredClone(profile);
  mutated.features.find((f) => f.name === 'Monophonic grains').stateless = true;
  assert.throws(() => compare(mutated), /firmware differential/, 'stateless metadata mutation must be detected');
  console.log(`PASS ${cases.length} candidates agree with the compiled firmware parser`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
// Exercise packets across a flash-sector boundary, padding and a corrupted WAV.
const image = Uint8Array.from({ length: 131073 }, (_, i) => (i * 71) & 255);
const wav = encode(image);
assert(equal(decode(wav, image.length), image));
const corrupt = wav.slice(); corrupt.fill(0, 192044, 192044 + 1000);
assert.throws(() => decode(corrupt, image.length));
const customEntries = entries.map((e) => e.slice());
customEntries[0] = [1, 1, 3, 0, 0, 0];
const customBlock = encodeProfile(customEntries, profile);
const customApp = new Uint8Array(app);
customApp.set(customBlock, profile.offset);
assert(equal(decode(encode(customApp), customApp.length), customApp));
assert(!equal(customBlock, block));
assert.notEqual(await fingerprint(customBlock), fp);
assert(!equal(customApp, app));
assert(equal(customApp.subarray(0, 1024), app.subarray(0, 1024)));
assert(equal(customApp.subarray(1024 + profile.size), app.subarray(1024 + profile.size)));
console.log('PASS profile defaults, firmware refusals, placements, share, names, CPU, guide normalisation and WAV decode');
