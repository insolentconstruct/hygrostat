// Copyright 2026 Insolent Construct.
// Author: Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
// Release-readiness regressions use the shipped catalogue and manifest.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { firmwareShow } from './firmware.js';
import { defaults, encodeProfile, equal, cpuUsage, profileKey, modes,
  validateProfileFormat, initialEntry, pageSlots } from '../static/js/profile.js';
import { importedCost, tableBytes, tableSha256, importCosts, costTable, moduleCosts } from '../tools/import-costs.js';
import { readCatalogue, firmwareDefinitions, firmwareRecord, checkDefinitions, MANIFEST } from '../tools/catalogue.js';
import { cleanManifest, versionManifest } from '../tools/version-assets.js';
import './costs.js';
import './help.js';
import { guide } from '../static/js/guide.js';
const text = (svg) => [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map((m) => m[1]).join(' ');
const root = new URL('../static/', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const release = manifest.releases[0], profile = release.profile;
const moduleRows = moduleCosts(release).rows;
const firmwareRef = release.development ? release.source_commit : 'refs/tags/' + release.tag;
const source = (file) => firmwareShow(firmwareRef, file, { encoding: 'utf8' });
const catalogueBytes = readFileSync(new URL('profile-features.json', root));
const catalogue = readCatalogue(catalogueBytes);
// Try the standalone firmware catalogue first, then historical page locations.
const catalogueAt = (ref) => {
  for (const file of ['beads/build/profile-features.json',
    'beads/build/hygrostat/static/profile-features.json', 'palette/static/profile-features.json']) {
    try {
      return firmwareShow(ref, file, { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (error) {
      if (file === 'palette/static/profile-features.json') throw error;
    }
  }
};
assert.deepEqual(catalogueBytes, catalogueAt(firmwareRef), 'copy the authoritative firmware catalogue verbatim');
// Format 2 names the feature manifest it was generated from.
if (catalogue.format === 2) readCatalogue(catalogueBytes, firmwareShow(firmwareRef, MANIFEST));
if (process.env.FIRMWARE_CATALOGUE_REF) {
  assert.deepEqual(catalogueBytes, catalogueAt(process.env.FIRMWARE_CATALOGUE_REF),
    'the prepared firmware catalogue must also match verbatim');
}
const firmwareText = (file) => firmwareShow(firmwareRef, file, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const definitions = firmwareDefinitions(firmwareText);
checkDefinitions(catalogue, definitions, catalogue.format === 2 ? firmwareRecord(firmwareText) : null);
assert.equal(profile.features.length, definitions.length);
assert.equal(catalogue.features.length, definitions.length);
for (const [i, definition] of definitions.entries()) {
  const f = profile.features[i], c = catalogue.features[i];
  assert.equal(f.id, i + 1);
  assert.equal(c.id, f.id);
  assert.deepEqual(f.values, c.values);
  assert.equal(f.name, c.name);
  const record = catalogue.format === 1 ? 'field' : 'saved';
  assert.equal(f[record], c[record]);
  assert.deepEqual(f.states, c.states);
  assert.equal(f.synth_path, c.touches_synth);
  assert.equal(f.stateless, c.stateless ?? false);
  assert.equal(c.cpu_cost, null);
  assert.notEqual(f.cpu, null);
  assert.deepEqual(f.cpu, importedCost(f, costTable, moduleRows));
  assert.equal(f.default[1], ['Off', 'Fixed', 'Adjustable'].indexOf(c.default_state));
  assert.equal(f.default[2], c.default);
  assert.equal(f.values?.length || 0, definition[0]);
  for (const [key, index, slots] of [['page', 2, 'page_slots'], ['amount', 3, 'amount_slots'], ['action', 4, 'actions']]) {
    assert.equal(f[key], definition[index], `${f.name}: firmware ${key}`);
    assert.equal(f[key], c[slots].length > 0, `${f.name}: catalogue ${key}`);
    const count = key === 'page' ? pageSlots(profile) : key === 'amount' ? 2 : 3;
    assert.deepEqual(c[slots], f[key] ? Array.from({ length: count }, (_, n) => n + 1) : []);
  }
  assert.equal(f.stateless, definition[5]);
  assert.deepEqual(modes(f).map(([, label]) => label), c.states);
  if ([18, 21].includes(f.id)) {
    assert.equal(f.default_in_block, true);
    assert.deepEqual(f.default, [f.id, 2, 0, f.id === 18 ? 10 : 11, 0, 0]);
    assert.deepEqual(initialEntry(f), [f.id, 0, 0, 0, 0, 0]);
  } else if (f.id >= 15) {
    assert.equal(f.default_in_block, false);
    assert.deepEqual(initialEntry(f), [f.id, 0, c.default, 0, 0, 0]);
  }
}
assert.deepEqual(profile.features.find((f) => f.id === 21).values, ['Off', 'Ignore', 'Sync', 'Add']);
assert.deepEqual(profile.features.find((f) => f.id === 18).values, ['100%', '66%', '33%']);
assert.equal(release.cpu.baselines.synth.percent, 83.4);
assert.equal(release.cpu.baselines.synth.kind, 'measured');
assert(release.cpu.baselines.synth.provenance.includes('SIZE at 97%'));
assert.equal(release.cpu.baselines.granular.percent, 83);
assert.equal(release.cpu.baselines.granular.kind, 'partly measured');
const entries = defaults(profile);
assert.equal(entries.length, 16);
const app = readFileSync(new URL(release.app, root));
assert(equal(encodeProfile(entries, profile), app.subarray(1024, 1024 + profile.size)));
// A new default uses historical estimates, never an invented module measurement.
const candidateUsage = cpuUsage(entries, release);
assert.deepEqual(release.cpu.combinations, [], 'no new module measurements are published for this candidate');
assert.equal(candidateUsage.kind, 'estimated');
assert(candidateUsage.engines.every((e) => !e.measured));
assert.deepEqual(candidateUsage.engines.map((e) => e.percent), [83.9, 83.7]);
const historicalUsage = cpuUsage(release.cpu.estimate_reference.profile, release);
assert.equal(historicalUsage.kind, 'estimated');
assert.deepEqual(historicalUsage.engines.map((e) => e.percent), [83.4, 83]);
assert(historicalUsage.engines.every((e) => !e.measured));
const forgedEntries = entries.map((e) => e.slice());
forgedEntries.default_measured = true;
assert.equal(cpuUsage(forgedEntries, release).kind, 'estimated');
for (const mutate of [
  (r) => { r.cpu.default_measured = true; },
  (r) => { delete r.cpu.default_measured; },
  (r) => { delete r.cpu.estimate_reference; },
  (r) => { r.cpu.estimated_default_delta.synth = 0; }
]) {
  const forged = structuredClone(release); mutate(forged);
  assert.throws(() => cpuUsage(entries, forged));
}
const missingCost = structuredClone(release);
missingCost.profile.features.find((f) => f.id === 18).cpu = null;
assert.equal(cpuUsage(entries, missingCost).kind, 'not yet measured');
assert(cpuUsage(entries, missingCost).unknown.includes('LED brightness'));
const measuredCandidate = structuredClone(release);
measuredCandidate.cpu.combinations = [{ profile: profileKey(entries, profile), synth: 89, granular: 85 }];
assert.equal(cpuUsage(entries, measuredCandidate).kind, 'measured');
const changedCandidate = entries.map((e) => e.slice());
changedCandidate.find((e) => e[0] === 2)[2] = 1;
assert.equal(cpuUsage(changedCandidate, measuredCandidate).kind, 'estimated');
// Threshold regression fixtures retain the former numerical expectations without
// publishing synthetic deltas as real measurements.
const measuredCosts = (r) => {
  const fixture = structuredClone(r);
  delete fixture.cpu.estimate_reference;
  delete fixture.cpu.default_measured;
  delete fixture.cpu.estimated_default_delta;
  fixture.cpu.baselines.synth.percent = 87.2; // Former synth baseline these thresholds were set against.
  Object.assign(fixture.cpu, { warning: 91, ceiling: 92 }); // Synthetic thresholds for the synthetic costs.
  const costs = JSON.parse(readFileSync(new URL('fixtures/synthetic-costs.json', import.meta.url)));
  for (const f of fixture.profile.features) f.cpu = costs[f.id];
  return fixture;
};
// A missing measured engine uses its own estimate and still gates the profile.
for (const engine of ['synth', 'granular']) {
  const r = structuredClone(release);
  r.cpu.combinations = [{ profile: profileKey([], profile), [engine]: 90 }];
  const result = cpuUsage([], r);
  assert(Number.isFinite(result.percent));
  assert.equal(result.kind, 'partly measured');
  assert.equal(result.engines.find((e) => e.engine === engine).percent, 90);
  assert.equal(result.engines.find((e) => e.engine !== engine).measured, false);
  assert.equal(result.engines.find((e) => e.engine !== engine).percent,
    cpuUsage([], release).engines.find((e) => e.engine !== engine).percent);
  const unmeasured = Object.keys(r.cpu.baselines).find((e) => e !== engine);
  r.cpu.baselines[unmeasured].percent = 99;
  assert(cpuUsage([], r).blocked, 'missing engine still enforces its estimated ceiling');
}
// Synthetic measured DSP costs exercise the warning/block controls.
const warning = entries.map((e) => e.slice());
for (const [id, value] of [[2, 1], [8, 2], [12, 255]]) warning.find((e) => e[0] === id)[2] = value;
assert(cpuUsage(warning, measuredCosts(release)).warning && !cpuUsage(warning, measuredCosts(release)).blocked);
const heavy = warning.map((e) => e.slice());
for (const [id, value] of [[1, 9], [10, 1], [11, 255]]) heavy.find((e) => e[0] === id)[2] = value;
assert(cpuUsage(heavy, measuredCosts(release)).blocked);
assert.equal(cpuUsage(warning, measuredCosts(release)).percent, 91.1);
assert.equal(cpuUsage(heavy, measuredCosts(release)).percent, 92.5);
assert.equal(createHash('sha256').update(tableBytes).digest('hex'), tableSha256);
assert.equal(release.cpu.costs.table_sha256, tableSha256);
// The importer only updates a development entry; each tagged release's costs must still be its exact output.
for (const tagged of manifest.releases.filter((r) => !r.development && r.cpu)) {
  const reimported = { releases: [{ ...structuredClone(tagged), development: true }] };
  importCosts(reimported); delete reimported.releases[0].development;
  assert.deepEqual(reimported.releases[0], tagged, `${tagged.tag}: exact import output`);
}
for (const candidate of manifest.releases.filter((r) => r.development)) {
  assert.deepEqual(importCosts({ releases: [structuredClone(candidate)] }).releases[0], candidate, `${candidate.tag}: exact import output`);
}
for (const change of [(r) => r.profile.features.shift(), (r) => { r.profile.features[0].name += ' mismatch'; },
  (r) => { r.profile.features[0].id = 99; }]) {
  const r = structuredClone(release); r.development = true; change(r);
  assert.throws(() => importCosts({ releases: [r] }));
}
for (const candidate of [warning, heavy]) {
  const unknownCosts = structuredClone(release);
  unknownCosts.profile.features.find((f) => f.id === 2).cpu = null;
  const result = cpuUsage(candidate, unknownCosts);
  assert.equal(result.percent, null);
  assert.equal(result.kind, 'not yet measured');
  assert(!result.warning && !result.blocked);
  assert(result.unknown.includes('Reverb character'));
}
for (const mobile of [false, true]) {
  for (const id of [9, 13, 14]) {
    const svg = guide([[id, 2, 1, 0, 0, 3]], release, 'test', mobile);
    assert(text(svg).includes(id === 9 ? 'In Granular, with Synth start on Manual, both audio inputs unpatched and FREEZE off, hold [A] about 1.5 s.' :
      id === 13 ? 'Hold [A]: Monophonic grains. Toggle monophonic grains.' : 'Hold [A]: Buffer trim. Start a fresh recording window in Granular.'));
    assert.equal(text(svg).includes('audio inputs unpatched'), id === 9, 'only Synth start needs unpatched inputs');
  }
  const empty = guide([], release, 'test', mobile);
  assert(text(empty).includes('no options pages'));
  for (const instruction of ['Open:', 'Change page:', 'Close:']) assert(!empty.includes(instruction));
  const latch = guide([[21, 2, 3, 1, 0, 0]], release, 'test', mobile);
  for (const label of ['Off', 'Ignore', 'Sync', 'Add']) {
    assert(latch.includes(`>${label}</text>`));
  }
  assert.equal((latch.match(/stroke-width="8"/g) || []).length, 3, 'four zones have three boundaries');
  const brightness = guide([[18, 2, 2, 1, 0, 0]], release, 'test', mobile);
  for (const label of ['100%', '66%', '33%']) assert(brightness.includes(`>${label}</text>`));
}
// The profile format comes from the firmware alone; any tag date works.
assert.equal(profile.format, 1);
validateProfileFormat(release, source('beads/profile.h'));
const retagged = { ...release, tag: 'drizzlet-2099.01.01' };
validateProfileFormat(retagged, source('beads/profile.h'));
assert(equal(encodeProfile(defaults(retagged.profile), retagged.profile), encodeProfile(defaults(profile), profile)));
assert.throws(() => validateProfileFormat(release, 'const uint32_t kProfileReleaseId = 0x20261101;'));
assert.throws(() => validateProfileFormat(release, 'const uint32_t kProfileFormat = 2;'));
for (const format of [0x20261101, undefined, 0, 1.5, 2 ** 32]) {
  assert.throws(() => validateProfileFormat({ ...release, profile: { ...profile, format } }, 'const uint32_t kProfileFormat = 1;'));
}
for (const format of [undefined, 0, 2 ** 32]) {
  assert.throws(() => encodeProfile(defaults(profile), { ...profile, format }), /Unsupported profile format/);
}
// Follow every static dependency, including worker and nested module imports.
const version = manifest.asset_version;
assert.match(version, /^[a-f0-9]{16}$/);
const unversion = (s) => s.replace(/\?v=[a-f0-9]+/g, '');
const pinned = (r) => r.content ? [...r.content.models, ...r.content.libraries ?? [], r.content.rings, r.content.region].filter(Boolean) : [];
const bare = structuredClone(manifest); delete bare.asset_version;
for (const r of bare.releases) {
  r.app = unversion(r.app);
  if (r.combo) r.combo.bootloader = unversion(r.combo.bootloader);
  for (const asset of pinned(r)) asset.url = unversion(asset.url);
}
const modules = readdirSync(new URL('js/', root)).filter((p) => p.endsWith('.js')).sort();
const styles = readdirSync(new URL('css/', root)).filter((p) => p.endsWith('.css')).sort();
assert.equal(version, createHash('sha256').update(JSON.stringify(bare) +
  modules.map((p) => unversion(read('js/' + p))).join('') + styles.map((p) => read('css/' + p)).join('')).digest('hex').slice(0, 16),
  'run version-assets after changing the manifest, modules or styles');
// The tool versions a release's catalogue blobs and region by their own hashes, and strips them again.
{
  const staged = { releases: [JSON.parse(readFileSync('releases/beta4-development.json', 'utf8'))] };
  Object.assign(staged.releases[0], { app: 'images/staged/app.bin', app_sha256: 'a'.repeat(64) });
  const original = structuredClone(staged);
  const assets = pinned(versionManifest(staged, version).releases[0]);
  assert(assets.length > 100);
  for (const asset of assets) {
    assert.equal(new URL(asset.url, 'https://local.invalid/').search, `?v=${asset.sha256}`);
    assert(statSync(new URL(unversion(asset.url), root)).isFile(), asset.url);
  }
  assert.deepEqual(versionManifest(cleanManifest(structuredClone(staged)), version), staged, 'versioning twice changes nothing');
  assert.deepEqual(cleanManifest(staged), original);
}

const paths = ['index.html', 'editor.html'].flatMap((page) => [...read(page).matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]));
assert(paths.some((path) => path.startsWith('css/index.css')) && paths.some((path) => path.startsWith('css/editor.css')));
for (const file of readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js'))) {
  paths.push(...[...read('js/' + file).matchAll(/['"]((?:\.\/|js\/)[^'"\n]+\.js[^'"\n]*|(?:manifest|starter-banks)\.json[^'"\n]*)['"]/g)].map((m) => m[1]));
}
assert(paths.length > 10 && paths.some((path) => path.startsWith('starter-banks.json')));
for (const path of paths) assert.equal(new URL(path, 'https://local.invalid/').searchParams.get('v'), version, path);
for (const r of manifest.releases) {
  for (const asset of pinned(r)) assert.equal(new URL(asset.url, 'https://local.invalid/').searchParams.get('v'), asset.sha256, asset.url);
  assert.equal(new URL(r.app, 'https://local.invalid/').searchParams.get('v'), r.app_sha256);
  if (r.combo || !r.development) {
    assert.equal(new URL(r.combo.bootloader, 'https://local.invalid/').searchParams.get('v'), r.combo.bootloader_sha256);
  }
}
const workflow = readFileSync('.github/workflows/pages.yml', 'utf8');
assert(workflow.includes('  pull_request:'));
assert(workflow.includes("github.event_name != 'pull_request' && github.ref == 'refs/heads/main'"));
const html = read('index.html');
for (const text of ['How to install', 'storage-recovery-2026.11.24', 'Made by Insolent Construct']) assert(html.includes(text));
for (const text of [':focus-visible', 'min-height: 44px']) assert(read('css/index.css').includes(text));
// The guide drawings stay out of the page's static imports: only a dynamic import reaches them.
assert(!/^import [^\n]*guide\.js/m.test(read('js/app.js')) && read('js/app.js').includes("import('./guide.js?v="));
// Styles are files: the policy allows no inline CSS, and neither page carries any.
for (const page of ['index.html', 'editor.html']) {
  assert(read(page).includes("; style-src 'self'; "), `${page}: style-src is 'self' only`);
  assert(!/<style|\sstyle=/.test(read(page)), `${page}: no inline styles`);
}
console.log(`PASS readiness catalogue, default bytes, partial measurements, synthetic CPU thresholds and traced per-engine shipped costs (${cpuUsage(warning, measuredCosts(release)).percent}/${cpuUsage(heavy, measuredCosts(release)).percent}), guides, profile format, assets and PR CI`);
