// Copyright 2026 Insolent Construct. MIT licence: see ../static/js/encoder.js.
// Layout editor rules: placements, swaps and removals always give valid
// profiles and touch only the features involved; edits keep the previous
// editor's exact bytes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { defaults, encodeProfile, decodeProfile, validate, templates, normalise, initialEntry, modes,
  share, unshare } from '../static/js/profile.js';
import { KINDS, GROUPS, EXTRA_GROUPS, extraGroup, placeable, ACTION_DOES, edit, place, unplace, afterUnplace, canSwap, freeSlot, changes, restore, occupant,
  entryOf, places, valueLabel, stateLabel, stateHint, summary, placeName } from '../static/js/layout.js';
const manifest = JSON.parse(readFileSync(new URL('../static/manifest.json', import.meta.url)));
const profile = manifest.releases[0].profile;
const latest = manifest.releases.at(-1).profile;
const offLabels = (id) => {
  const feature = latest.features.find((f) => f.id === id);
  return [stateLabel(feature, 0), stateHint(feature, 0), summary(feature, [id, 0])];
};
assert.deepEqual(offLabels(38), ['Use the default', 'Not in Mutable Instruments’ firmware.', 'Last used']);
assert.deepEqual(offLabels(45), ['Use the default', 'Not in Mutable Instruments’ firmware.', 'Not set']);
assert.equal(afterUnplace([[43, 2, 0, 1, 0, 0]], latest, 43, 'page'), 'goes back to its default');
for (const id of [39, 53]) {
  assert.deepEqual(offLabels(id), ['Use stock behaviour', 'As in Mutable Instruments’ firmware.', 'Stock']);
}
const features = profile.features;
const bytes = (entries) => encodeProfile(entries, profile).join();

// Factory layouts stay profile-bound; explicit saved layouts keep their bytes.
const nextRelease = structuredClone(manifest.releases[0]);
const nextProfile = nextRelease.profile;
const page2 = new Map([[6, 4], [3, 5], [2, 6]]);
for (const f of nextProfile.features) if (page2.has(f.id)) f.default[3] = page2.get(f.id);
const nextDefaults = templates(nextProfile).Drizzlet;
assert.deepEqual(nextDefaults.filter((e) => page2.has(e[0])).map((e) => [e[0], e[3]]), [[2, 6], [3, 5], [6, 4]]);
validate(nextDefaults, nextProfile);
for (const entry of defaults(profile)) {
  const next = nextDefaults.find((e) => e[0] === entry[0]);
  assert.deepEqual(next, entry.map((value, i) => i === 3 && page2.has(entry[0]) ? page2.get(entry[0]) : value));
}
for (const f of profile.features) {
  const next = nextProfile.features.find((candidate) => candidate.id === f.id);
  assert.equal(next.field, f.field);
  assert.deepEqual(next.values, f.values);
}
const oldDefault = defaults(profile).filter((e) => ![18, 21].includes(e[0]));
for (const [id, slot] of [[2, 5], [3, 4], [6, 6]]) oldDefault.find((e) => e[0] === id)[3] = slot;
const retained = defaults(profile);
for (const [id, slot] of [[2, 4], [3, 6], [6, 5]]) retained.find((e) => e[0] === id)[3] = slot;
for (const entries of [defaults(profile), retained, oldDefault]) {
  const block = encodeProfile(entries, profile);
  const restored = unshare(share(manifest.releases[0], block), [nextRelease]).entries;
  assert.deepEqual(restored, entries, 'new defaults do not migrate an explicit old or custom layout');
  assert.deepEqual(normalise(restored, nextProfile), entries);
  assert.deepEqual(encodeProfile(restored, nextProfile), block);
  assert.deepEqual(decodeProfile(block, nextProfile), entries);
}

// The previous editor's change handler, copied verbatim as the oracle.
function oldChange(entries, f, k, value) {
  const candidate = entries.map((e) => e.slice());
  let e = entries.find((e) => e[0] === f.id);
  if (!e) e = initialEntry(f);
  let edited = candidate.find((e) => e[0] === f.id);
  if (!edited) { edited = e.slice(); candidate.push(edited); }
  edited[k] = value;
  if (k === 1 && value === 1 && f.values?.[0] === 'Off' && !edited[2]) edited[2] = 1;
  if (k === 1 && value !== 2) {
    edited[3] = edited[4] = 0;
    if (!value || !edited[2] || !f.stateless) edited[5] = 0;
  }
  return normalise(candidate, profile);
}
let edits = 0;
for (const [, start] of Object.entries(templates(profile))) {
  for (const f of features) {
    for (const [state] of modes(f)) {
      assert.deepEqual(edit(start, profile, f, 1, state), oldChange(start, f, 1, state));
      const changed = edit(start, profile, f, 1, state);
      for (const value of f.values ? f.values.keys() : [0, 1, 128, 255]) {
        let ours, theirs;
        try { ours = edit(changed, profile, f, 2, value); } catch { ours = 'refused'; }
        try { theirs = oldChange(changed, f, 2, value); } catch { theirs = 'refused'; }
        assert.deepEqual(ours, theirs, `${f.name} value ${value}`);
        edits++;
      }
    }
  }
}

// Every feature returns to the exact Stock bytes from Fixed.
const stock = templates(profile)['Stock plus fixes'];
for (const f of features) {
  assert.equal(bytes(edit(edit(stock, profile, f, 1, 1), profile, f, 1, 0)), bytes(stock), `${f.name}: Off bytes`);
}

const others = (a, b, ids) => features.filter((f) => !ids.includes(f.id))
  .every((f) => entryOf(a, f).join() === entryOf(b, f).join());
let placements = 0;
for (const [name, start] of Object.entries(templates(profile))) {
  for (const kind of Object.keys(KINDS)) {
    const index = KINDS[kind].index;
    for (const f of features.filter((f) => f[kind])) {
      for (let slot = 1; slot <= KINDS[kind].count; ++slot) {
        const taken = occupant(start, kind, slot);
        const before = entryOf(start, f);
        for (const mode of ['replace', 'swap']) {
          const next = place(start, profile, f.id, kind, slot, mode);
          validate(next, profile);
          assert.equal(entryOf(next, f)[index], slot, `${name}: ${f.name} on ${placeName(kind, slot)}`);
          assert.equal(occupant(next, kind, slot)[0], f.id);
          const ids = [f.id, ...(taken ? [taken[0]] : [])];
          assert(others(start, next, ids), `${name}: only ${ids} change`);
          if (taken && taken[0] !== f.id) {
            const y = features.find((g) => g.id === taken[0]);
            const after = entryOf(next, y);
            if (mode === 'swap' && before[index]) {
              assert(canSwap(start, profile, f.id, kind, slot));
              assert.equal(after[index], before[index], 'the occupant takes the old place');
              assert.equal(after[1], taken[1]); assert.equal(after[2], taken[2]);
            } else {
              assert.equal(after[index], 0, 'the occupant leaves');
              assert.deepEqual(after, entryOf(unplace(start, profile, y.id, kind), y));
            }
          }
          // The feature keeps its value wherever it goes.
          if (before[1]) assert.equal(entryOf(next, f)[2], before[2]);
          placements++;
        }
      }
    }
  }
}

// Removing a feature from its only control keeps its value as Fixed, or Off at 0.
const drizzlet = defaults(profile);
for (const e of drizzlet) {
  const f = features.find((f) => f.id === e[0]);
  for (const p of places(e)) {
    const next = unplace(drizzlet, profile, f.id, p.kind);
    validate(next, profile);
    const after = entryOf(next, f);
    assert.equal(after[KINDS[p.kind].index], 0);
    assert(others(drizzlet, next, [f.id]));
    if (places(e).length === 1 && e[1] === 2) assert.deepEqual(after.slice(1, 3), e[2] ? [1, e[2]] : [0, 0]);
    assert.match(afterUnplace(drizzlet, profile, f.id, p.kind), /^(goes back|always uses|stays on|turns)/);
  }
}
// Gesture-only settings go Off without their gesture; Synth start Fixed Manual too.
assert.deepEqual(entryOf(unplace(drizzlet, profile, 14, 'action'), features[13]), [14, 0, 0, 0, 0, 0]);
const manual = edit(edit(drizzlet, profile, features[8], 2, 1), profile, features[8], 1, 1);
assert.deepEqual(entryOf(manual, features[8]), [9, 1, 1, 0, 0, 3]);
assert.deepEqual(entryOf(unplace(manual, profile, 9, 'action'), features[8]), [9, 0, 0, 0, 0, 0]);
// Swapping gestures with Fixed Manual Synth start keeps both valid.
const swapped = place(manual, profile, 13, 'action', 3, 'swap');
assert.deepEqual(entryOf(swapped, features[8]), [9, 1, 1, 0, 0, 1]);
assert.equal(entryOf(swapped, features[12])[5], 3);
assert.deepEqual(entryOf(place(manual, profile, 9, 'action', 2, 'swap'), features[13]), [14, 1, 1, 0, 0, 3]);
// A Fixed stateless setting keeps Fixed when its gesture moves.
assert.deepEqual(entryOf(place(drizzlet, profile, 14, 'action', 1, 'swap'), features[13]), [14, 1, 1, 0, 0, 1]);
assert.equal(entryOf(place(drizzlet, profile, 14, 'action', 1, 'swap'), features[12])[5], 2);
assert.throws(() => place(drizzlet, profile, 15, 'page', 1));
assert.throws(() => place(drizzlet, profile, 1, 'page', 13));
assert.equal(freeSlot(drizzlet, 'page', profile), 0);
assert.equal(freeSlot(drizzlet, 'amount', profile), 0);
assert.equal(changes(drizzlet, drizzlet, profile).length, 0);
assert.deepEqual(changes(stock, drizzlet, profile).length, 16);

assert.equal(valueLabel(features[4], 2), 'No limiter');
assert.equal(valueLabel(features[0], 0), 'Off');
assert.equal(stateLabel(features[11], 0), 'No diffusion');
assert.deepEqual([0, 1, 2].map((s) => stateLabel(features[0], s)),
  ['Use stock behaviour', 'Always use this value', 'Change on the module']);
assert.equal(summary(features[0], [1, 2, 3, 1, 0, 0]), 'Starts Major');
assert.equal(summary(features[4], [5, 1, 2, 0, 0, 0]), 'Always No limiter');
assert.equal(summary({ id: 11 }, [11, 1, 1, 0, 0, 0]), 'No random panning');
assert.equal(summary({ id: 11 }, [11, 1, 2, 0, 0, 0]), 'Always 2');
const grouped = GROUPS.flatMap(([, ids]) => ids);
assert.equal(new Set(grouped).size, grouped.length, 'features occur in one group only');
assert(grouped.every((id) => features.some((f) => f.id === id) || (id >= 24 && id <= 33) || id === 37 || id === 38 || id === 39 || id === 40 || (id >= 41 && id <= 49)), 'only the known later profile-only features may be absent from an older release');
assert.deepEqual(grouped.filter((id) => features.some((f) => f.id === id)).sort((a, b) => a - b), features.map((f) => f.id));
for (const f of features.filter((f) => f.action)) assert(ACTION_DOES[f.id], f.name);
// Extras topics: every release's extras listed once by ID; an unknown ID shows under Other.
const extraIds = EXTRA_GROUPS.flatMap(([, ids]) => ids);
assert.equal(new Set(extraIds).size, extraIds.length, 'extras occur in one group only');
assert.deepEqual(EXTRA_GROUPS.map(([name]) => name), ['Grains and pitch', 'Delay', 'Mix and reverb', 'Levels', 'Synths',
  'Resonator, exact values', 'Start-up', 'LEDs', 'Options page behaviour', 'Other']);
for (const release of manifest.releases) {
  for (const f of release.profile.features.filter((f) => f.default_in_block === false || !placeable(f))) assert(extraIds.includes(f.id), f.name);
}
assert.deepEqual([15, 27, 29, 39].map((id) => extraGroup({ id })), Array(4).fill('Start-up'));
assert.deepEqual([17, 19, 20, 22].map((id) => extraGroup({ id })), Array(4).fill('LEDs'));
assert.deepEqual([25, 37, 38].map((id) => extraGroup({ id })), Array(3).fill('Options page behaviour'));
assert.deepEqual([23, 55, 30, 28, 34, 51].map((id) => extraGroup({ id })), Array(6).fill('Grains and pitch'));
assert.deepEqual([26, 35, 36, 53].map((id) => extraGroup({ id })), Array(4).fill('Delay'));
assert.deepEqual([32, 33, 54, 24].map((id) => extraGroup({ id })), Array(4).fill('Mix and reverb'));
assert.deepEqual([16, 52, 50].map((id) => extraGroup({ id })), Array(3).fill('Levels'));
assert.deepEqual([31, 42].map((id) => extraGroup({ id })), Array(2).fill('Synths'));
assert.deepEqual([45, 46, 47, 48, 49].map((id) => extraGroup({ id })), Array(5).fill('Resonator, exact values'));
assert.equal(extraGroup({ id: 99 }), 'Other');
// Restoring one feature puts back its starting entry and leaves every other entry as it was.
let restores = 0;
for (const release of manifest.releases) {
  const start = defaults(release.profile);
  const stock = templates(release.profile)['Stock plus fixes'];
  if (!stock) continue;
  const extras = changes(stock, start, release.profile).filter((f) => (f.default_in_block === false && !f.amount) || !placeable(f));
  for (const f of extras) {
    ++restores;
    const restored = restore(stock, release.profile, f, start);
    assert.deepEqual(entryOf(restored, f), entryOf(start, f), `${release.tag} ${f.name}: restored`);
    for (const g of release.profile.features.filter((g) => g !== f)) assert.deepEqual(entryOf(restored, g), entryOf(stock, g), `${release.tag} ${f.name}: ${g.name} kept`);
  }
}
// Every Extra moved off its default and restored gives the default profile bytes again.
for (const release of manifest.releases) {
  const start = defaults(release.profile);
  for (const f of release.profile.features.filter((f) => (f.default_in_block === false && !f.amount) || !placeable(f))) {
    const value = f.values ? f.values.length - 1 : 7;
    let moved;
    // A setting that needs a free gesture (Manual delay toggle) cannot move off its default in the full factory layout.
    try { moved = entryOf(start, f)[1] === 2 ? edit(start, release.profile, f, 2, value) : edit(edit(start, release.profile, f, 1, 1), release.profile, f, 2, value); } catch { continue; }
    if (changes(moved, start, release.profile).length === 0) continue;
    ++restores;
    assert.deepEqual(encodeProfile(restore(moved, release.profile, f, start), release.profile), encodeProfile(start, release.profile), `${release.tag} ${f.name}: default bytes`);
  }
}
// Reset another Extra while a custom starting bank stays selected.
const customProfile = manifest.releases.at(-1).profile;
const customStart = defaults(customProfile);
const customBank = customProfile.features.find((f) => f.id === 31);
const customExtra = customProfile.features.find((f) => f.id === 26);
const customEntries = edit(customStart, customProfile, customExtra, 1, 0)
  .filter((e) => e[0] !== 31).concat([[31, 2, 14, 0, 0, 0]]);
assert.notDeepEqual(entryOf(customEntries, customExtra), entryOf(customStart, customExtra));
const customReset = restore(customEntries, customProfile, customExtra, customStart, 15);
assert.equal(entryOf(customReset, customBank)[2], 14);
assert.deepEqual(entryOf(customReset, customExtra), entryOf(customStart, customExtra));
assert(restores >= 60, `Extras restored (${restores})`);
console.log(`PASS layout: ${edits} edits match the previous editor, ${placements} placements and swaps valid and local, removals keep values`);

// Naming a placed Stereo width "No random panning" takes it off its knob; the
// inspector follows the feature, not the emptied slot. app.js needs a page, so
// run its own two handlers against stubs.
{
  const source = readFileSync(new URL('../static/js/app.js', import.meta.url), 'utf8');
  const code = (name) => source.match(new RegExp(`^function ${name}\\b[^]*?^}$`, 'm'))[0];
  let placed = [{ kind: 'amount', slot: 1 }], input;
  const page = {
    selection: { kind: 'amount', slot: 1 }, entries: [], profile: () => null, centred: () => false,
    el: (tag, attributes) => (tag === 'input' ? (input = { ...attributes }) : {}),
    commit: (change) => change(), edit: () => { placed = []; }, adjust: () => {},
    places: () => placed, entryOf: () => null, render: () => {}, $: () => null,
  };
  runInNewContext(`${code('centredChoice')}\n${code('setState')}\ncentredChoice({ id: 11 }, []);`, page);
  input.onchange();
  assert.deepEqual({ ...page.selection }, { id: 11 });
}
