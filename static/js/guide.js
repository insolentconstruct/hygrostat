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
// Knob cards port options_guide.py: 270-degree arcs and the same LED ladder.
import { effectiveScales, PULSE_NAMES } from './scales.js?v=d5c3f3734cee8654';
import { synthLock } from './palette.js?v=d5c3f3734cee8654';
import { defaults, equal, encodeProfile, pageLeds, PAGE_LEDS, GAIN, TOGGLES, MANUAL_DELAY, retired } from './profile.js?v=d5c3f3734cee8654';
import { processorActionHelp } from './help.js?v=d5c3f3734cee8654';
import { pageLedName, usedPages } from './layout.js?v=d5c3f3734cee8654';
import { RELEASE_GUIDES } from './release_guides.js?v=d5c3f3734cee8654';
import { placeable, bankWarning } from './layout.js?v=d5c3f3734cee8654';

const KNOBS = ['FEEDBACK', 'DRY/WET', 'REVERB'];
export const ACTIONS = ['None', '[A]+SEED', '[A]+FREEZE', 'Hold [A]'];
export const AMOUNTS = ['None', '[A]+DRY/WET', '[A]+REVERB', '[A]+FEEDBACK'];
// Manual gain's knob: FEEDBACK unless feature 40 moves it, or none.
function gainLine(entries) {
  const gain = entries.find((e) => e[0] === GAIN && e[1]);
  if (gain?.[1] === 1) return 'Manual gain: on no knob. Holding [A] returns to automatic gain, unless it runs its own gesture.';
  const knob = gain ? KNOBS[gain[4] % 3] : 'FEEDBACK';
  return `Manual gain: hold [A] and turn ${knob}. Holding [A] returns to automatic gain, unless it runs its own gesture.`;
}
export const pageName = (slot) => slot ? `[M] page ${Math.ceil(slot / 3)} · ${KNOBS[(slot - 1) % 3]}` : 'None';
// Valid UTF-8 scale names can contain these XML 1.0 noncharacters.
const escape = (s) => String(s).replace(/[\ufffe\uffff]/g, '\ufffd').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' })[c]);
const COLOURS = ['#247443', '#a87900', '#bd3030'];
// The release guide's names for the factory scale colours (options_guide.py).
const SCALE_COLOURS = { '#ff4020': 'coral', '#ffa000': 'amber', '#2060ff': 'blue', '#00dca0': 'teal', '#a030ff': 'violet', '#ff2090': 'pink' };
const rgbOf = (scale) => '#' + scale.color.map((v) => v.toString(16).padStart(2, '0')).join('');
const colourName = (scale, leds) => {
  const rgb = rgbOf(scale);
  return Object.entries(leds?.colors ?? {}).find(([, color]) => rgbOf({ color }) === rgb)?.[0] ??
    SCALE_COLOURS[rgb] ?? rgb;
};
export function indication(index) {
  const colour = index === 9 ? 'yellow' : ['green', 'yellow', 'red'][index % 3];
  return `${colour}; ${index === 9 ? 'two pulses' : index >= 6 ? 'fast blink' : index >= 3 ? 'slow blink' : 'steady'}`;
}
class Drawing {
  constructor() { this.items = []; }
  text(x, y, value, size = 15, weight = 'normal', colour = '#222', anchor = 'start') {
    this.items.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${colour}" text-anchor="${anchor}">${escape(value)}</text>`);
  }
  lines(x, y, value, columns) {
    let line = '';
    for (const word of value.split(/\s+/)) {
      if (line && line.length + word.length + 1 > columns) {
        this.text(x, y, line); y += 21; line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    if (line) { this.text(x, y, line); y += 21; }
    return y;
  }
  circle(x, y, r, colour = 'white', index = 0) {
    const dash = index >= 6 && index < 9 ? ' stroke-dasharray="1 3"' :
      index >= 3 && index < 6 ? ' stroke-dasharray="6 4"' : '';
    this.items.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}" stroke="#333" stroke-width="2"${dash}/>`);
    if (index === 9) { this.circle(x - 4, y, 1, '#222'); this.circle(x + 4, y, 1, '#222'); }
  }
  arc(x, y, a, b, band = false) {
    const point = (t) => {
      const angle = (135 + 270 * t) * Math.PI / 180;
      return [x + 37 * Math.cos(angle), y + 37 * Math.sin(angle)];
    };
    const [x1, y1] = point(band ? a : a + .012);
    const [x2, y2] = point(band ? b : b - .012);
    this.items.push(`<path d="M ${x1.toFixed(3)} ${y1.toFixed(3)} A 37 37 0 ${Number(b - a > .6667)} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}" fill="none" stroke="${band ? '#aaa' : '#555'}" stroke-width="${band ? 8 : 3}"/>`);
  }
  card(x, y, width, f, entry, title, mobile) {
    this.text(x, y, title, 17, 'bold');
    const cx = x + width / 2, cy = y + 72;
    this.circle(cx, cy, 22);
    this.items.push(`<path d="M ${cx} ${cy} v -16" stroke="#222" stroke-width="2"/>`);
    const count = f.id === 1 ? 3 : f.values ? f.values.length : 2;
    const zoneBand = f.id === 18 ? f.leds?.brightness_zone_band ?? .03 : .03;
    const bands = f.id === 12 ? [] : f.id === 11 ? [[.07, .13]] : count === 2 ? [[.47, .53]] : Array.from({ length: count - 1 }, (_, i) => [(i + 1) / count - zoneBand, (i + 1) / count + zoneBand]);
    const starts = [0, ...bands.map((b) => b[1])];
    const ends = [...bands.map((b) => b[0]), 1];
    const zoneLabels = f.id === 12 ? ['more →'] : f.id === 1 ? [f.values[0], f.values[1], 'Scale'] :
      f.values || (f.id === 11 ? ['Stock', 'wider →'] : ['None', 'more →']);
    starts.forEach((a, i) => {
      this.arc(cx, cy, a, ends[i]);
      const angle = (135 + 270 * (a + ends[i]) / 2) * Math.PI / 180;
      const lx = cx + 53 * Math.cos(angle), ly = cy + 53 * Math.sin(angle);
      const anchor = lx < cx - 15 ? 'end' : lx > cx + 15 ? 'start' : 'middle';
      this.text(Number(lx.toFixed(2)), Number((ly + 5).toFixed(2)),
          zoneLabels[i], 15, 'normal', '#222', anchor);
    });
    bands.forEach(([a, b]) => this.arc(cx, cy, a, b, true));
    let base = y + 125;
    const values = f.scales ? ['Off', 'Chromatic', ...f.scales.map((s) => s.name)] : f.values || (f.id === 11 ? ['Stock', 'Width (wider →)'] : ['None', 'Diffusion (more →)']);
    values.forEach((value, i) => {
      if (f.id === 1 && i === 2) {
        this.text(x, base, 'Scale (tap SEED to step through):', 15, 'bold'); base += 26;
      }
      const meter = !f.values && i === 1;
      const scale = f.scales && i >= 2 ? f.scales[i - 2] : null;
      const rgb = scale && rgbOf(scale);
      const gainPulse = f.id === 52 && i === 3;
      const dim = f.id === 18 && i === 3 ? f.leds?.brightness_15 : null;
      const dimRgb = dim && rgbOf({ color: dim });
      const dimName = dimRgb === '#ff0000' ? 'red' : dimRgb;
      const shown = dimRgb ? `${dimName}; slow blink` : gainPulse ? 'yellow; slow blink' : scale ? `${colourName(scale, f.leds)}; ${PULSE_NAMES[scale.pulses].toLowerCase()}` : meter ? 'green → yellow → red' : indication(i);
      const pattern = scale ? [0, 3, 6, 9][scale.pulses] : i;
      this.circle(x + 9, base - 5, 8, scale ? rgb : dimRgb ? dimRgb : meter ? '#777' : COLOURS[gainPulse || i === 9 ? 1 : i % 3], pattern);
      this.text(x + 25, base, value);
      if (mobile) {
        this.text(x + 25, base + 19, shown, 15, 'normal', '#555');
      } else {
        this.text(x + width - 3, base, shown.replace(' blink', ''), 15, 'normal', '#555', 'end');
      }
      base += mobile ? 44 : 21;
    });
    this.text(x, base, `Default: ${f.values ? f.values[entry[2]] : entry[2]}`, 15, 'bold');
    if (f.id === 4) {
      base += 26;
      this.text(x, base, 'Switching clears the recording.', 15, 'bold', COLOURS[2]);
    }
    return base + 30 - y;
  }
}

// Beta 2 keeps its four-page wording; seven-page releases list each cue and this profile's order.
function pageSteps(entries, profile) {
  if (pageLeds(profile).length === PAGE_LEDS[0].length) {
    return ['Change page: tap [M]; empty pages skip. LEDs: FEEDBACK, DRY/WET, REVERB, then all three.'];
  }
  return ['Change page: tap [M]; empty pages skip. LEDs: pages 1–3 FEEDBACK, DRY/WET, REVERB; 4 FEEDBACK+DRY/WET; ' +
    '5 FEEDBACK+REVERB; 6 DRY/WET+REVERB; 7 all three.',
  `This profile's pages: ${usedPages(entries, profile).join(' → ')}, then back to the first.`];
}

export function guide(entries, release, fp, mobile = false, scales = null, selection = null) {
  const drawings = RELEASE_GUIDES.get(release.tag);
  if (!release.profile.reachability_rules && selection === null && scales === null && drawings && equal(encodeProfile(entries, release.profile, scales),
      encodeProfile(defaults(release.profile), release.profile))) {
    // Normalisation removes this added fingerprint text; the remaining SVG
    // is byte-identical to options_guide.py's release drawing.
    const reference = drawings[Number(mobile)];
    const height = Number(reference.match(/viewBox="0 0 \d+ ([\d.]+)"/)[1]);
    return reference.replace('</g>\n</svg>',
        `<text data-profile-fingerprint="true" x="${mobile ? 22 : 35}" y="${height - 8}" font-size="12">Profile ${escape(fp)}</text>\n</g>\n</svg>`);
  }
  const d = new Drawing();
  const width = mobile ? 390 : 1100;
  const margin = mobile ? 22 : 35;
  const leds = release.profile.leds;
  const scaleBank = effectiveScales(scales, leds);
  const features = release.profile.features.map((f) => f.id !== 1 || release.profile.version !== 2 ? { ...f, leds } :
    { ...f, leds, scales: scaleBank, values: Array.from({ length: 16 }, (_, id) => id < 2 ? f.values[id] :
      scaleBank.find((s) => s.id === id)?.name || 'Off (scale removed)') }).map((f) => f.id === 31 && selection?.banks.length ?
    { ...f, values: selection.banks.map((_, i) => `Bank ${i + 1}`) } : f);
  const feature = (e) => features.find((f) => f.id === e[0]);
  const idle = entries.find((e) => e[0] === 25 && e[1] === 1 && e[2]);
  const fixed = (id) => entries.some((e) => e[0] === id && e[1] === 1 && e[2]);
  d.text(margin, 35, 'Drizzlet Hidden Options', 24, 'bold');
  d.text(margin, 61, `Profile ${fp} · ${release.tag}`, 15);
  let y = 90;
  if (selection && synthLock(selection)) y = d.lines(margin, y, synthLock(selection), mobile ? 43 : 140) + 3;
  for (const line of (entries.some((e) => e[3]) ? [
    `Open: hold [M] 3 seconds; all three mix LEDs pulse. Release.${fixed(38) ? ' Opens on the first page.' : ''}`,
    ...pageSteps(entries, release.profile),
    `[A] shows ${fixed(37) ? 'the page’s first setting' : 'stored values'}. Turn knobs to change; changes save automatically.`,
    `Close: hold [M] 3 seconds or press another button${idle ? `, or leave all buttons and knobs for ${feature(idle).values[idle[2]]}` : ''}; release before normal use. On the Pitch scale page with Scale selected, tap SEED to step.`,
    'Move knobs more than a tenth of their travel to engage. Wait before powering off.'
  ] : ['This profile has no options pages. Hold [M] does nothing.'])) y = d.lines(margin, y, line, mobile ? 43 : 140) + 3;
  // Share the release's (or the newest release's) to-scale control sketch and LED legend.
  const reference = (drawings || [...RELEASE_GUIDES.values()].at(-1))[0];
  const panelStart = reference.indexOf('<text x="405" y="20"');
  const panelEnd = reference.indexOf('<text x="780" y="70"');
  if (panelStart >= 0 && panelEnd > panelStart) {
    d.items.push(`<g transform="translate(${margin} ${y}) scale(${mobile ? 0.85 : 1}) translate(-405 -20)">${reference.slice(panelStart, panelEnd)}</g>`);
    y += 285;
  }
  for (let page = 1; page <= pageLeds(release.profile).length; ++page) {
    const placed = entries.filter((e) => e[3] && Math.ceil(e[3] / 3) === page);
    if (!placed.length) continue;
    y += 20;
    d.text(margin, y, `PAGE ${page} — ${pageLedName(release.profile, page)} pulsing`, 20, 'bold');
    y += 34;
    if (mobile) {
      for (const e of placed) y += d.card(margin, y, width - margin * 2,
          feature(e), e, `${KNOBS[(e[3] - 1) % 3]}: ${feature(e).name}`, true) + 20;
    } else {
      const heights = placed.map((e) => d.card(margin + ((e[3] - 1) % 3) * 345,
          y, 325, feature(e), e, `${KNOBS[(e[3] - 1) % 3]}: ${feature(e).name}`, false));
      y += Math.max(...heights) + 20;
    }
  }
  y += 20;
  d.text(margin, y, 'OFF THE PAGES', 20, 'bold'); y += 34;
  for (const e of entries.filter((e) => e[4] && e[0] !== GAIN)) {
    y += d.card(margin, y, mobile ? width - margin * 2 : 325,
        feature(e), e, `${AMOUNTS[e[4]]}: ${feature(e).name}`, mobile) + 15;
  }
  y = d.lines(margin, y, gainLine(entries), mobile ? 43 : 140);
  for (const e of entries.filter((e) => e[5] && !retired(feature(e)))) {
    const f = feature(e);
    const extra = e[0] === 4 && f ? processorActionHelp(f, release.profile) :
        e[0] === MANUAL_DELAY ? 'A gesture switches delay on and off. Granular only, and not while a synth plays.' :
        e[0] === 9 ? 'In Granular, with Synth start on Manual, both audio inputs unpatched and FREEZE off' +
          (e[5] === 3 ? `, hold [A] about 1.5 s${release.profile.hold_rules ? ' and release' : ''}.` : '.') :
        e[0] === 13 ? 'Toggle monophonic grains.' : e[0] === 14 ? 'Start a fresh recording window in Granular.' :
        e[0] === 7 && f ? 'Step through the installed synths; [A] shows the new colour.' :
        e[0] === 2 && f?.values?.includes('Plate') ?
          'The gesture switches Stock and Clouds-style; from Plate or Bloom it returns to Stock. [A] shows the new colour.' :
        TOGGLES.includes(e[0]) && f?.values?.length >= 2 ? `Switch ${f.values[0]} / ${f.values[1]}; [A] shows the new colour.` :
        '';
    y = d.lines(margin, y + 10, `${ACTIONS[e[5]]}: ${f?.name ?? 'Unknown action'}. ${extra || 'No description available.'}`, mobile ? 43 : 140);
  }
  for (const e of entries.filter((e) => e[1] === 1 && !e[5] && e[0] !== GAIN && !retired(feature(e)))) {
    const f = feature(e);
    y = d.lines(margin, y + 10, `${f.name}: Fixed · ${f.values ? f.values[e[2]] : e[2]}`, mobile ? 43 : 140);
  }
  if (leds?.boot && fixed(15)) {
    d.circle(margin + 8, y + 12, 8, rgbOf({ color: leds.boot }));
    d.text(margin + 24, y + 17, 'Drizzlet version LED at boot.');
    y += 30;
  }
  for (const e of entries.filter((e) => e[1] === 2 && !e[3] && !e[4] && !e[5] && placeable(feature(e)))) {
    const f = feature(e);
    y = d.lines(margin, y + 10, `${f.name}: ${f.values ? f.values[e[2]] : e[2]} · set on the page: not placed`, mobile ? 43 : 140);
  }
  const bank = features.find((f) => f.id === 31);
  if (bank) {
    const start = (entries.find((e) => e[0] === 31) || bank.default)[2];
    y = d.lines(margin, y + 10, `Plaits bank: starts ${bank.values[start]}. ` + (bankWarning(entries, release.profile) ||
      'While the Plaits synth plays, hold [A] and press FREEZE to step the banks.'), mobile ? 43 : 140);
  }
  if (release.profile.reachability_rules) {
    y = d.lines(margin, y + 10, 'If missing or damaged Beads waves force the Plaits fallback, [A]+FREEZE steps its bank while it plays. In Granular, with Synth start on Manual, both audio inputs unpatched and FREEZE off, hold [A] about 1.5 s and release to start or stop it. Repairing the wave content restores your profile gestures; the profile and saved settings are kept.', mobile ? 43 : 140);
  }
  if (release.profile.version === 2) {
    y = d.lines(margin, y + 20, 'Scale cycle: Off and Chromatic are separate knob choices; SEED steps the following scales in order.', mobile ? 43 : 140);
    for (const scale of scaleBank) {
      const notes = scale.notes.map((v) => Number((v * 100).toFixed(4))).join(', ');
      y = d.lines(margin, y + 10, `${scale.name}: ${colourName(scale, leds)}, ${PULSE_NAMES[scale.pulses].toLowerCase()}. Notes ${notes} cents; repeat ${Number((scale.repeat * 100).toFixed(4))} cents.`, mobile ? 43 : 140);
    }
    if (!scaleBank.length) y = d.lines(margin, y + 10, 'No scales in the cycle; the Scale position selects Off.', mobile ? 43 : 140);
  }
  y = d.lines(margin, y + 20, 'Do not hold SEED while powering on: it resets all settings to the profile defaults. Calibration is kept.', mobile ? 43 : 140);
  d.text(margin, y + 15, `Author: Insolent Construct · Profile ${fp}`, 15);
  y = d.lines(margin, y + 40, 'Panel layout from the Mutable Instruments Beads panel file, geometry only (CC BY-SA 3.0).', mobile ? 43 : 140);
  const height = y + 30;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mobile ? 390 : '190mm'}" height="${mobile ? height : (190 * height / width).toFixed(2) + 'mm'}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title"><title id="title">Drizzlet hidden options guide · ${escape(fp)}</title><metadata>Copyright 2026 Insolent Construct. Author: Insolent Construct (insolentconstruct@gmail.com). Panel geometry adapted from Mutable Instruments Beads, CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).</metadata><rect width="100%" height="100%" fill="white"/><g font-family="sans-serif" fill="#222">\n${d.items.join('\n')}\n</g>\n</svg>\n`;
}
