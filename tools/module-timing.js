// Copyright 2026 Insolent Construct.
// Author: Insolent Construct.
// MIT licence: see ../static/js/encoder.js.
// Fills a region release's planned rows in costs/<tag>-module.json from its report's "Timing rows" table.
// node tools/module-timing.js <tag> <REPORT.md> <share-relative report path> <image> <run>
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// No underrun; a rate change's one baseline clear is recorded as the bench writes it (32-bit SAI_xSR values).
const clean = /^none(?:\. Baseline clear (\d+)→(\d+) kHz, TX 0x[0-9a-f]{1,8}\/0x([0-9a-f]{1,8}))?$/i;
// A clear comes from another gate rate to the row's own and leaves no TX underrun flag (SAI_xSR bit 0).
const cleared = (cell, khz, gates) => {
  const [, from, to, after] = clean.exec(cell) ?? [];
  return clean.test(cell) && (to === undefined || (Number(to) === khz && Number(from) !== khz &&
    gates.some((g) => g.khz === Number(from)) && !(parseInt(after, 16) & 1)));
};
const cycles = (cell) => /^[1-9]\d{0,2}(,\d{3})*$/.test(cell) ? Number(cell.replaceAll(',', '')) : NaN;
export const reportPath = (v) => typeof v === 'string' && /^[\w.-]+(\/[\w.-]+)*\.md$/.test(v) &&
  !v.split('/').some((p) => /^\.+$/.test(p));
export const label = (v) => typeof v === 'string' && /^[\w.-]+$/.test(v);
// A plan without stated rates takes each row's codec rate from its ID's suffix.
export const rowRate = (row) => Number(/^s\d+-[a-z0-9-]+-(\d+)k$/.exec(row)?.[1]);

// The section's one table: every row planned once, passing, at or under its rate's gate, with a clean SAI.
export function timingRows(report, planned, gates) {
  // Plain Markdown only: lines are not indented, so no indented code hides a table.
  const lines = report.split('\n').map((line) => line.trimEnd());
  const heading = lines.indexOf('## Timing rows');
  const next = lines.findIndex((line, i) => i > heading && line.startsWith('## '));
  const section = lines.slice(heading + 1, next < 0 ? lines.length : next);
  const start = section.findIndex((line) => line.startsWith('|'));
  const length = section.slice(start).findIndex((line) => !line.startsWith('|'));
  const table = section.slice(start, length < 0 ? section.length : start + length);
  const after = section.slice(start + table.length);
  if (heading < 0 || lines.filter((line) => /^#+\s*timing rows\b/i.test(line)).length !== 1 || start < 0 ||
      lines.slice(0, heading + 1 + section.length).some((line) => /^\s*(```|~~~)|<!--/.test(line)) ||
      table.some((line) => !line.endsWith('|')) ||
      ![undefined, ''].includes(after[0]) || section.filter((line) => /^\s*\|/.test(line)).length !== table.length) {
    throw new Error('Expected one table under one "## Timing rows" heading.');
  }
  const [header, separator, ...body] = table.map((line) =>
    line.slice(1, -1).split('|').map((cell) => cell.trim().replaceAll('*', '')));
  const columns = ['Row', 'Rate', 'Limit', 'Callback', 'Full IRQ', 'CPU gate', 'SAI TX underrun']
    .map((name) => header.indexOf(name));
  if (columns.includes(-1) || new Set(header).size !== header.length || separator?.length !== header.length ||
      !separator.every((cell) => /^:?-+:?$/.test(cell))) {
    throw new Error('The timing rows table has missing or repeated columns.');
  }
  const [row, rate, limit, callback, irq, gate, sai] = columns;
  const rows = body.map((cells) => {
    // The Rate cell is the codec rate the module ran; the plan must name the same one.
    const entry = { row: cells[row], khz: Number(/^([1-9]\d*)k$/.exec(cells[rate])?.[1]),
      callback_cycles: cycles(cells[callback]), irq_cycles: cycles(cells[irq]) };
    const ceiling = gates.find((g) => g.khz === entry.khz)?.cycles;
    if (cells.length !== header.length || ceiling === undefined ||
        cycles(cells[limit]) !== ceiling || cells[gate] !== 'PASS' || !cleared(cells[sai], entry.khz, gates) ||
        !(entry.callback_cycles <= entry.irq_cycles && entry.irq_cycles <= ceiling)) {
      throw new Error(`Timing row did not pass: ${cells.join(' | ')}`);
    }
    return entry;
  });
  // Each planned row once; an ID still names a gate rate even where the plan states another, as RC2's Oliverb rows do.
  const reported = ({ row: id, khz }) => rows.filter((r) => r.row === id).length === 1 &&
    gates.some((g) => g.khz === rowRate(id)) && rows.find((r) => r.row === id).khz === (khz ?? rowRate(id));
  if (rows.length !== planned.length || new Set(planned.map((p) => p.row)).size !== planned.length ||
      !planned.every(reported)) {
    throw new Error(`The report's rows are not the ${planned.length} planned rows at their planned rates.`);
  }
  return planned.map(({ row: id }) => rows.find((r) => r.row === id));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [tag, path, report, image, run] = process.argv.slice(2);
  if (!run) throw new Error('Usage: node tools/module-timing.js TAG REPORT.md SHARE_REPORT_PATH IMAGE RUN');
  if (!reportPath(report) || !label(image) || !label(run)) throw new Error('Name a share-relative .md report, an image and a run.');
  // The report read is the share file whose path is recorded, under the share root TIMING_SHARE.
  const share = process.env.TIMING_SHARE;
  const read = realpathSync(path);
  if (!share || read !== realpathSync(join(share, report)) || !read.startsWith(realpathSync(share) + sep)) {
    throw new Error(`${path} is not ${report} under TIMING_SHARE.`);
  }
  const file = new URL(`../costs/${tag}-module.json`, import.meta.url);
  const source = JSON.parse(readFileSync(file));
  if (source.format !== 2 || source.release !== tag || source.todo === undefined) throw new Error('Not an unfilled module timing source.');
  const text = readFileSync(path, 'utf8');
  // From RC2 the report names its release, image and run (tools/timing-report.js); they must be these.
  const named = [...text.matchAll(/^Image ([0-9a-f]{64}):/gm)].map((m) => m[1]);
  const runs = [...text.matchAll(/ from run ([\w.-]+),/g)].map((m) => m[1]);
  if (!text.startsWith(`# ${tag}: module timing rows\n`) || named.join() !== image || runs.join() !== run) {
    throw new Error(`The report is not ${tag}'s, or does not name image ${image} and run ${run}.`);
  }
  const rows = timingRows(text, source.rows, source.gates);
  delete source.todo;
  Object.assign(source, { provenance: [{ image, run, report }], rows });
  writeFileSync(file, JSON.stringify(source, null, 2) + '\n');
  console.log(`Filled ${rows.length} module timing rows for ${tag}.`);
}
