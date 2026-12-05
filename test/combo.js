// Copyright 2026 Insolent Construct.
//
// Author: Insolent Construct (insolentconstruct@gmail.com)
//
// MIT licence: see static/js/encoder.js.
//
// ST-Link combo files: for every release, the default profile's combo .bin
// and .hex equal the release files byte for byte (hashes pinned at the tag and
// from the release's SHA256SUMS); a custom profile changes only its block; the
// HEX parses back to the .bin; a wrong bootloader or layout is refused. A region
// release's combo carries the full image, app then region.
// COMBO_RELEASE_DIR=<dir with <tag>-combo.bin/.hex> also compares the files.
//
// node test/combo.js

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { firmwareShow, firmwareRef } from './firmware.js';
import { comboImages, comboHex, parseHex, COMBO_ADDRESS, BOOTLOADER_SIZE } from '../static/js/combo.js';
import { defaults, encodeProfile, equal, filenames, fingerprint, templates } from '../static/js/profile.js';
import { regionImage } from '../static/js/region.js';

const root = new URL('../static/', import.meta.url);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root)));
const releaseDir = process.env.COMBO_RELEASE_DIR;
const rejects = async (promise, pattern) => assert.rejects(promise, pattern);
// The records before the end-of-file record, which is stmlib's LF one for a merged HEX and objcopy's CRLF one alone.
const records = (text, layout) => {
  const eof = layout.length === 1 ? ':00000001FF\r\n' : ':00000001FF\n';
  assert(text.endsWith(eof), 'one final EOF record');
  const lines = text.slice(0, -eof.length).split('\r\n');
  assert.equal(lines.pop(), '', 'every record ends with CRLF');
  return lines;
};
// Each data record's address, following the extended linear address records.
const addresses = (lines) => {
  let upper = 0;
  return lines.map((line) => {
    if (line.slice(7, 9) === '04') upper = parseInt(line.slice(9, 13), 16) * 0x10000;
    return upper + parseInt(line.slice(3, 7), 16);
  });
};
let checked = 0;

for (const release of manifest.releases) {
  if (release.development && !release.combo) continue;
  const { combo, tag } = release;
  const app = new Uint8Array(readFileSync(new URL(release.app, root)));
  const region = release.profile.region ? new Uint8Array(readFileSync(new URL(release.content.region.url, root))) : null;
  const payload = (bytes) => region ? regionImage(bytes, region) : bytes;
  const bootloader = new Uint8Array(readFileSync(new URL(combo.bootloader, root)));
  const pins = firmwareShow(firmwareRef(release), 'beads/build/expected-hashes.sha256', { encoding: 'utf8' }).split('\n');
  assert.equal(hash(bootloader), combo.bootloader_sha256, `${tag}: bootloader asset`);
  assert(pins.includes(`${combo.bootloader_sha256}  bootloader-padded.bin`), `${tag}: padded bootloader pinned at the tag`);
  assert(pins.includes(`${combo.bin_sha256}  combo.bin`), `${tag}: combo.bin pinned at the tag`);

  // The untouched default is the release's combo, as release_package.py checks it.
  const { bin, hex } = await comboImages(release, bootloader, payload(app.slice()));
  assert.equal(hash(bin), combo.bin_sha256, `${tag}: combo .bin byte-identical`);
  assert.equal(hash(hex), combo.hex_sha256, `${tag}: combo .hex byte-identical`);
  if (releaseDir) {
    for (const [suffix, bytes] of [['bin', bin], ['hex', hex]]) {
      const file = join(releaseDir, `${tag}-combo.${suffix}`);
      assert(existsSync(file), file);
      assert(equal(new Uint8Array(readFileSync(file)), bytes), `${tag}: equals the release's ${file}`);
    }
    const layout = execFileSync(process.execPath, [new URL('../tools/combo-layout.js', import.meta.url).pathname,
      join(releaseDir, `${tag}-combo.hex`)], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(layout), combo.hex, `${tag}: manifest layout from the release HEX`);
  }
  assert(equal(bin.subarray(0, BOOTLOADER_SIZE), bootloader) && equal(bin.subarray(BOOTLOADER_SIZE), payload(app.slice())));
  const text = new TextDecoder().decode(hex);
  const parsed = parseHex(text);
  assert.equal(parsed.address, COMBO_ADDRESS);
  assert(equal(parsed.bytes, bin), `${tag}: HEX parses back to the .bin`);
  assert.deepEqual(parsed.starts, combo.hex.map((part) => parseInt(part.start, 16)), `${tag}: start address records`);
  const lines = records(text, combo.hex);
  const opens = { '0802': ':020000040802F0', '0800': ':020000040800F2' }[combo.hex[0].ranges[0][0].slice(0, 4)];
  assert.equal(lines[0], opens, `${tag}: the first part opens at its first range`);
  assert.equal(text.match(/:00000001FF/g).length, 1);
  assert(lines.every((l) => /^:[0-9A-F]+$/.test(l)), `${tag}: CRLF records only`);
  assert(lines.includes(':020000040800F2'), `${tag}: the bootloader part at 0x0800xxxx`);
  for (const line of lines) {
    const bytes = Buffer.from(line.slice(1), 'hex');
    assert.equal(bytes.reduce((a, v) => a + v, 0) & 0xff, 0, `${tag}: record checksum ${line}`);
    assert(bytes[0] <= 16 && bytes.length === bytes[0] + 5);
  }

  // A custom profile: the release combo with only the profile block changed.
  const entries = Object.values(templates(release.profile)).find((e) =>
    !equal(encodeProfile(e, release.profile), encodeProfile(defaults(release.profile), release.profile)));
  const block = encodeProfile(entries, release.profile);
  const custom = app.slice();
  custom.set(block, release.profile.offset);
  const mine = await comboImages(release, bootloader, payload(custom));
  const offset = BOOTLOADER_SIZE + release.profile.offset;
  assert(equal(mine.bin.subarray(0, BOOTLOADER_SIZE), bootloader));
  assert(equal(mine.bin.subarray(BOOTLOADER_SIZE), payload(custom)));
  assert(equal(mine.bin.subarray(offset, offset + release.profile.size), block));
  assert(!equal(mine.bin, bin) && equal(mine.bin.subarray(0, offset), bin.subarray(0, offset)) &&
      equal(mine.bin.subarray(offset + release.profile.size), bin.subarray(offset + release.profile.size)),
  `${tag}: custom combo differs only in the profile block`);
  const mineLines = records(new TextDecoder().decode(mine.hex), combo.hex);
  assert.equal(mineLines.length, lines.length, `${tag}: custom HEX keeps the record layout`);
  const changed = mineLines.flatMap((l, n) => l === lines[n] ? [] : [n]);
  assert(changed.length > 0);
  const at = addresses(mineLines);
  for (const n of changed) {
    assert(mineLines[n].slice(0, 9) === lines[n].slice(0, 9) && at[n] >= COMBO_ADDRESS + offset &&
        at[n] < COMBO_ADDRESS + offset + release.profile.size, `${tag}: changed HEX record ${n} is in the profile block`);
  }
  const mineParsed = parseHex(new TextDecoder().decode(mine.hex));
  assert(equal(mineParsed.bytes, mine.bin) && JSON.stringify(mineParsed.starts) === JSON.stringify(parsed.starts));
  const fp = await fingerprint(block);
  assert.equal(filenames(release, fp, false).comboHex, `${tag}-${fp}-combo.hex`);
  assert.equal(filenames(release, fp, false).comboBin, `${tag}-${fp}-combo.bin`);
  assert.equal(filenames(release, fp, true).comboHex, `${tag}-combo.hex`);
  assert.equal(filenames(release, fp, true).comboBin, `${tag}-combo.bin`);

  // Negative controls: another bootloader, a layout that skips bytes, a damaged HEX.
  const wrong = bootloader.slice();
  wrong[0x100] ^= 1;
  await rejects(comboImages(release, wrong, payload(app.slice())), /bootloader image does not match/);
  await rejects(comboImages(release, bootloader.subarray(0, BOOTLOADER_SIZE - 1), payload(app.slice())), /bootloader image does not match/);
  await rejects(comboImages({ ...release, combo: { ...combo, bootloader_sha256: '0'.repeat(64) } }, bootloader, payload(app.slice())),
      /bootloader image does not match/);
  // Skip the first part's first 16 bytes; with several ranges, also drop the second.
  const skipping = structuredClone(combo.hex);
  const [first, size] = skipping[0].ranges[0];
  skipping[0].ranges[0] = [(parseInt(first, 16) + 16).toString(16).toUpperCase().padStart(8, '0'), size - 16];
  await rejects(comboImages({ ...release, combo: { ...combo, hex: skipping } }, bootloader, payload(app.slice())),
      /does not program the combo image/);
  if (combo.hex[0].ranges.length > 1) {
    const dropped = structuredClone(combo.hex);
    dropped[0].ranges.splice(1, 1);
    await rejects(comboImages({ ...release, combo: { ...combo, hex: dropped } }, bootloader, payload(app.slice())),
        /does not program the combo image/);
    const overlapping = structuredClone(combo.hex);
    overlapping[0].ranges[1][0] = overlapping[0].ranges[0][0];
    assert.throws(() => comboHex(bin, overlapping), /layout/);
  }
  const repeated = structuredClone(combo.hex);
  repeated[0].ranges.push([repeated[0].ranges[0][0], 16]);
  assert.throws(() => comboHex(bin, repeated), /layout/);
  const past = structuredClone(combo.hex);
  past[0].ranges.at(-1)[1] += 1;
  assert.throws(() => comboHex(bin, past), /layout/);
  const crc = text.replace(opens, opens.slice(0, -1) + ((parseInt(opens.at(-1), 16) + 3) % 16).toString(16).toUpperCase());
  assert.throws(() => parseHex(crc), /checksum/);
  assert.throws(() => parseHex(text.slice(0, text.lastIndexOf(':00000001FF'))), /end-of-file/);
  assert.throws(() => parseHex(text.replace(':020000040800F2', ':020000020800F4')), /record type 2/);
  assert.throws(() => parseHex(text.replace(/\r\n(:[^\r]+)\r\n/, '\r\n$1\r\n$1\r\n')), /overlapping/);
  checked++;
  console.log(`PASS ${tag}: combo .bin ${combo.bin_sha256.slice(0, 8)} and .hex ${combo.hex_sha256.slice(0, 8)} byte-identical; custom ${fp} changes ${changed.length} records`);
}
assert(checked === manifest.releases.filter((r) => !r.development).length && checked > 0);
console.log(`PASS combo files for ${checked} releases${releaseDir ? ', compared with the release files' : ''}`);
