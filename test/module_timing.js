// Copyright 2026 Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
// The timing report writer and reader: a row's own codec rate, and each refusal.
import assert from 'node:assert/strict';
import { timingRows } from '../tools/module-timing.js';
import { timingLine } from '../tools/timing-report.js';

const gates = [{ khz: 48, cycles: 104215 }, { khz: 32, cycles: 99655 }, { khz: 24, cycles: 95095 }];
// RC2 run 11's s1-oliverb-q0-24k row: Oliverb at 32 kHz in the quality named for 24 kHz.
const measured = () => ({
  row: 'oliverb-q0-24k', codec_hz: 32000, verdict: 'PASS',
  windows: [{ verdict: 'PASS', ceiling_cycles: 99655, callback_gate_peak: 22549, irq_gate_peak: 23654,
    advisory: { dropped: 0, miss_frames: 0 }, bank: null, name: 'natural' }],
  sai_baselines: [{ previous_hz: 24000, codec_hz: 32000,
    baseline_clear: { sai_before: { tx: 65536, rx: 0 }, sai_after: { tx: 65536, rx: 0 } } }]
});
const plan = { row: 's1-oliverb-q0-24k', khz: 32 };
const line = timingLine(plan, measured(), gates);
assert.equal(line, '| s1-oliverb-q0-24k | 32k | 99,655 | 22,549 | 23,654 | PASS | none. Baseline clear 24→32 kHz, TX 0x10000/0x10000 |');

const faults = {
  'another row': (d) => { d.row = 'oliverb-q1-48k'; },
  'the name suffix rate': (d) => { d.codec_hz = 24000; d.windows[0].ceiling_cycles = 95095; },
  'a failed row': (d) => { d.verdict = 'FAIL'; },
  'a failed window': (d) => { d.windows[0].verdict = 'FAIL'; },
  'dropped spans': (d) => { d.windows[0].advisory.dropped = 1; },
  'no dropped count': (d) => { delete d.windows[0].advisory; },
  'another gate': (d) => { d.windows[0].ceiling_cycles = 95095; },
  'over the gate': (d) => { d.windows[0].irq_gate_peak = 99656; },
  'callback over IRQ': (d) => { d.windows[0].callback_gate_peak = 23655; },
  'no windows': (d) => { d.windows = []; },
  'a baseline to another rate': (d) => { d.sai_baselines[0].codec_hz = 24000; },
  'an underrun left after the clear': (d) => { d.sai_baselines[0].baseline_clear.sai_after.tx = 0x10001; },
  'an underrun after an earlier clear': (d) => {
    d.sai_baselines.unshift({ ...structuredClone(d.sai_baselines[0]), previous_hz: 48000, codec_hz: 24000 });
    d.sai_baselines[0].baseline_clear.sai_after.tx = 0x10001;
  },
  'a clear from no rate': (d) => { d.sai_baselines[0].previous_hz = 0; },
  'an oversized status': (d) => { d.sai_baselines[0].baseline_clear.sai_after.tx = 2 ** 32; },
  'a peak as a string': (d) => { d.windows[0].irq_gate_peak = '23654'; },
  'a rate as a string': (d) => { d.codec_hz = '32000'; delete d.sai_baselines; },
  'a rate in a list': (d) => { d.codec_hz = [32000]; delete d.sai_baselines; },
  'a rate in fractional kHz': (d) => { d.codec_hz = 32050; delete d.sai_baselines; },
  'a second natural window': (d) => { d.windows.push({ ...d.windows[0] }); },
  'a window masked by a later one': (d) => {
    d.windows = [{ ...d.windows[0], callback_gate_peak: 23000, irq_gate_peak: 22900 }, d.windows[0]];
  }
};
for (const [name, inject] of Object.entries(faults)) {
  const data = measured();
  inject(data);
  assert.throws(() => timingLine(plan, data, gates), /s1-oliverb-q0-24k/, name);
}
assert.match(timingLine(plan, { ...measured(), sai_baselines: undefined }, gates), /\| PASS \| none \|$/);
// A plan without a rate takes it from the row name, as the reader does.
const named = { ...measured(), row: 'abyss-q0-24k', codec_hz: 24000, sai_baselines: undefined,
  windows: [{ ...measured().windows[0], ceiling_cycles: 95095 }] };
assert.match(timingLine({ row: 's1-abyss-q0-24k' }, named, gates), /^\| s1-abyss-q0-24k \| 24k \| 95,095 \|/);
assert.throws(() => timingLine({ row: 's1-oliverb-q0-24k' }, measured(), gates), /oliverb/, 'Oliverb at its name rate');
assert.throws(() => timingLine({ row: 's1-oliverb-q0-20k', khz: 32 }, { ...measured(), row: 'oliverb-q0-20k' }, gates),
  /20k/, 'a row name with no gate rate');
// A Plaits row is the full sweep of three banks of eight slots, and nothing less.
const slots = (banks) => banks.flatMap((bank) => Array.from({ length: 8 }, (_, i) => ({ ...measured().windows[0],
  bank, name: `slot-${i}`, irq_gate_peak: 23654 + bank * 8 + i })));
const plaits = { row: 's1-plaits-plate-trim-48k', khz: 32 };
const sweep = { ...measured(), row: 'plaits-plate-trim-48k', sai_baselines: undefined };
assert.match(timingLine(plaits, { ...sweep, windows: slots([0, 1, 2]) }, gates), /\| 23,677 \| PASS/);
assert.throws(() => timingLine(plaits, { ...sweep, windows: slots([0]) }, gates), /plaits/, 'one bank of three');
assert.throws(() => timingLine(plaits, { ...sweep, windows: slots([0, 1, 1]) }, gates), /plaits/, 'a bank twice');
assert.throws(() => timingLine(plaits, { ...sweep, windows: measured().windows }, gates), /plaits/, 'one natural window');
const spoof = { ...measured().windows[0], bank: 0, name: ['slot-0', ...slots([0, 1, 2]).slice(1).map((w) => `${w.bank}/${w.name}`)].join() };
assert.throws(() => timingLine(plaits, { ...sweep, windows: [spoof] }, gates), /plaits/, 'one window named as the sweep');
assert.throws(() => timingLine(plan, { ...measured(), windows: slots([0, 1, 2]) }, gates), /oliverb/, 'a sweep for Oliverb');

// The reader takes the Rate cell as the row's rate and holds it to the plan's.
const report = (rows) => ['## Timing rows', '', '| Row | Rate | Limit | Callback | Full IRQ | CPU gate | SAI TX underrun |',
  '|---|---:|---:|---:|---:|---|---|', ...rows].join('\n') + '\n';
assert.deepEqual(timingRows(report([line]), [plan], gates),
  [{ row: 's1-oliverb-q0-24k', khz: 32, callback_cycles: 22549, irq_cycles: 23654 }]);
assert.throws(() => timingRows(report([line]), [{ row: plan.row, khz: 24 }], gates), /at their planned rates/);
// A plan without rates falls back to the name suffix, as RC1's did.
assert.throws(() => timingRows(report([line]), [{ row: plan.row }], gates), /at their planned rates/);
const rc1 = '| s1-oliverb-q0-24k | 24k | 95,095 | 18,692 | 22,651 | PASS | none |';
assert.deepEqual(timingRows(report([rc1]), [{ row: plan.row }], gates)[0].khz, 24);
assert.throws(() => timingRows(report([line.replace('| 99,655 |', '| 95,095 |')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('| 32k |', '| 32 |')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('0x10000 |', '0x10001 |')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('24→32', '24→48')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('24→32', '32→32')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('24→32', '0→32')]), [plan], gates), /did not pass/);
assert.throws(() => timingRows(report([line.replace('0x10000 |', '0x20000000000001 |')]), [plan], gates), /did not pass/);
const other = line.replace('s1-oliverb-q0-24k', 's1-oliverb-q1-48k');
assert.throws(() => timingRows(report([line, other]), [plan, plan], gates), /at their planned rates/, 'a row planned twice');
const odd = line.replace('s1-oliverb-q0-24k', 's1-oliverb-q0-20k');
assert.throws(() => timingRows(report([odd]), [{ row: 's1-oliverb-q0-20k', khz: 32 }], gates), /at their planned rates/);
// The reader takes any whole rate the plan and gates name.
const fast = line.replace('| 32k | 99,655 |', '| 192k | 99,655 |').replace(/\| none\. .*\|$/, '| none |');
assert.equal(timingRows(report([fast]), [{ row: plan.row, khz: 192 }], [...gates, { khz: 192, cycles: 99655 }])[0].khz, 192);
console.log(`PASS module timing report: ${Object.keys(faults).length} injected faults refused`);
