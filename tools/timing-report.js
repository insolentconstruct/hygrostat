// Copyright 2026 Insolent Construct.
// Author: Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
// Writes a module run's "## Timing rows" report from each planned row's row.json, for tools/module-timing.js.
// node tools/timing-report.js <tag> <run directory> <build.json> <REPORT.md>
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { label as named, rowRate } from './module-timing.js';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const count = (n) => n.toLocaleString('en-US');
const digest = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
// A Plaits row sweeps three banks of eight slots; any other row has one natural window.
const sweep = Array.from({ length: 24 }, (_, i) => [i >> 3, `slot-${i & 7}`]);
// A baseline clear leaves no TX underrun flag (SAI_xSR bit 0) in a 32-bit status.
const status = (v) => Number.isInteger(v) && v >= 0 && v < 2 ** 32;

// One planned row's table line: every window passing with nothing dropped, at the rate and gate the module ran.
export function timingLine({ row: id, khz: stated }, data, gates) {
  const planned = stated ?? rowRate(id);
  const windows = Array.isArray(data.windows) ? data.windows : [];
  const khz = Number.isInteger(data.codec_hz) && data.codec_hz > 0 && data.codec_hz % 1000 === 0 ? data.codec_hz / 1000 : NaN;
  const ceiling = gates.find((g) => g.khz === khz)?.cycles;
  const layout = data.row.startsWith('plaits-') ? sweep : [[null, 'natural']];
  if (id.replace(/^s\d+-/, '') !== data.row || !gates.some((g) => g.khz === rowRate(id)) || khz !== planned ||
      ceiling === undefined || data.verdict !== 'PASS' ||
      windows.length !== layout.length || !layout.every(([bank, name], i) => windows[i].bank === bank && windows[i].name === name) ||
      !windows.every((w) => w.verdict === 'PASS' && w.advisory?.dropped === 0 && w.ceiling_cycles === ceiling &&
        Number.isInteger(w.callback_gate_peak) && Number.isInteger(w.irq_gate_peak) &&
        w.callback_gate_peak > 0 && w.callback_gate_peak <= w.irq_gate_peak && w.irq_gate_peak <= ceiling)) {
    throw new Error(`${id}: not a passing row at its planned ${planned} kHz`);
  }
  // Every rate change's baseline clear is clean; the last, which RC1's report wrote, is to the row's rate.
  const baselines = data.sai_baselines ?? [];
  const baseline = baselines.at(-1);
  if (!Array.isArray(baselines) || !baselines.every((b) => b.previous_hz !== b.codec_hz &&
        [b.previous_hz, b.codec_hz].every((hz) => gates.some((g) => g.khz * 1000 === hz)) &&
        status(b.baseline_clear?.sai_before?.tx) && status(b.baseline_clear?.sai_after?.tx) &&
        !(b.baseline_clear.sai_after.tx & 1)) || (baseline && baseline.codec_hz !== data.codec_hz)) {
    throw new Error(`${id}: a baseline clear is not a clean change to its rate`);
  }
  const tx = baseline?.baseline_clear.sai_after.tx;
  const sai = baseline ? `none. Baseline clear ${baseline.previous_hz / 1000}→${khz} kHz, TX ` +
    `0x${baseline.baseline_clear.sai_before.tx.toString(16)}/0x${tx.toString(16)}` : 'none';
  const callback = Math.max(...windows.map((w) => w.callback_gate_peak));
  const irq = Math.max(...windows.map((w) => w.irq_gate_peak));
  return `| ${id} | ${khz}k | ${count(ceiling)} | ${count(callback)} | ${count(irq)} | PASS | ${sai} |`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [tag, run, buildPath, out] = process.argv.slice(2);
  if (!out) throw new Error('Usage: node tools/timing-report.js TAG RUN_DIR BUILD.json REPORT.md');
  const source = json(new URL(`../costs/${tag}-module.json`, import.meta.url));
  const release = json(new URL('../static/manifest.json', import.meta.url)).releases.find((r) => r.tag === tag);
  const build = json(buildPath);
  // The timing build is of firmware whose pinned app and region are the release's.
  const pins = /^[0-9a-f]{40}$/.test(build.firmware ?? '') ? execFileSync('git', ['-C',
    resolve(process.env.FIRMWARE_REPO || './firmware'), 'show', `${build.firmware}:beads/build/expected-hashes.sha256`],
  { encoding: 'utf8' }) : '';
  const pinned = (file) => new RegExp(`^([0-9a-f]{64})  ${file.replace('.', '\\.')}$`, 'm').exec(pins)?.[1];
  if (!['app.elf', 'app.bin', 'image.bin'].every((f) => digest(build.timing?.[f])) || !release ||
      pinned('app.bin') !== release.app_sha256 || pinned('region.bin') !== release.content?.region?.sha256 ||
      build.timing['region.bin'] !== release.content.region.sha256) {
    throw new Error(`${buildPath}: not a timing build of ${tag}`);
  }
  // The run is named by its set, day and directory; each planned row finished in its journal, on the lease it claimed.
  const label = realpathSync(run).split('/').slice(-3).join('.');
  if (!named(label)) throw new Error(`${run}: run directories must name the run with letters, digits, '.', '_' or '-'.`);
  const steps = readFileSync(join(run, 'journal.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    .filter((e) => e.kind === 'step');
  // A row's files were written while the journal had its step running (file times in whole seconds).
  const during = (step, path) => {
    const at = (phase) => steps.filter((e) => e.step === step && e.phase === phase).map((e) => e.at);
    const [start, done] = [at('start'), at('done')];
    const written = statSync(path).mtimeMs / 1000;
    return start.length === 1 && done.length === 1 && written >= Math.floor(start[0]) && written <= done[0] + 1;
  };
  const leases = new Set();
  const lines = source.rows.map((planned) => {
    const admission = json(join(run, planned.row, 'admission', 'admission.json'));
    const data = json(join(run, planned.row, 'row.json'));
    // Every row ran the timing build that build.json names.
    if (data.elf_sha256 !== build.timing['app.elf'] || admission.elf_sha256 !== build.timing['app.elf'] ||
        admission.image_sha256 !== build.timing['image.bin']) {
      throw new Error(`${planned.row}: not measured on the timing build`);
    }
    const claimed = readFileSync(join(run, planned.row, 'lease', 'lease.log'), 'utf8').split('\n');
    if (!/^[0-9a-f]{32}$/.test(data.lease ?? '') || leases.has(data.lease) || !claimed.includes(`CLAIMED ${data.lease}`)) {
      throw new Error(`${planned.row}: not on its own claimed lease`);
    }
    if (!['row.json', 'admission/admission.json', 'lease/lease.log'].every((f) => during(planned.row, join(run, planned.row, f)))) {
      throw new Error(`${planned.row}: files not written during its one journal step (copies must keep file times)`);
    }
    leases.add(data.lease);
    return timingLine(planned, data, source.gates);
  });
  writeFileSync(out, [`# ${tag}: module timing rows`, '',
    `Generated by tools/timing-report.js from run ${label}, one row.json per planned row of costs/${tag}-module.json.`,
    `Image ${build.timing['image.bin']}: timing build of firmware ${build.firmware}, ` +
      `app.elf ${build.timing['app.elf']}, app.bin ${build.timing['app.bin']}.`,
    'Rate and Limit are the codec rate the module ran and its gate; Callback and Full IRQ are the worst window of each row.',
    '', '## Timing rows', '',
    '| Row | Rate | Limit | Callback | Full IRQ | CPU gate | SAI TX underrun |', '|---|---:|---:|---:|---:|---|---|',
    ...lines].join('\n') + '\n', { flag: 'wx' }); // never over an existing report
  console.log(`Wrote ${lines.length} timing rows for ${tag}.`);
}
