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
    advisory: { dropped: 0, miss_frames: 0 }, name: 'natural' }],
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
  'a baseline to another rate': (d) => { d.sai_baselines[0].codec_hz = 24000; }
};
for (const [name, inject] of Object.entries(faults)) {
  const data = measured();
  inject(data);
  assert.throws(() => timingLine(plan, data, gates), /s1-oliverb-q0-24k/, name);
}
assert.match(timingLine(plan, { ...measured(), sai_baselines: undefined }, gates), /\| PASS \| none \|$/);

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
console.log(`PASS module timing report: ${Object.keys(faults).length} injected faults refused`);
