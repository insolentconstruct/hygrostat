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

// Permanent model IDs from the Beta 4 firmware changelog and release notes.
const fresh = new Set([28, 51, 53, 56, 67, 71, 76, 92, 93, 94, 95, 97, 98, 99]);

export function modelInfo(id) {
  if (id === 59) return 'Starts fresh when reselected, with about 4 ms of silence.';
  return fresh.has(id) ? 'Starts fresh when reselected.' : '';
}

// The original sixteen Plaits models, numbered as in the Plaits manual, by catalogue palette key.
const PLAITS_ICONS = ['virtual-analog', 'waveshaping', 'two-op-fm', 'granular-formant', 'harmonic', 'wavetable', 'chords', 'speech',
  'swarm', 'filtered-noise', 'particle-noise', 'inharmonic-string', 'modal-resonator', 'analog-bass-drum', 'analog-snare', 'analog-hi-hat'];

// Badges in the same style for the eight newer Plaits models, which have no official icons.
const OWN_ICONS = ['virtual-analog-vcf', 'phase-distortion', 'dx7-bank-a', 'dx7-bank-b', 'dx7-bank-c', 'wave-terrain',
  'string-machine', 'chiptune'];
// The module logos from the Mutable Instruments documentation (CC BY-SA 3.0) for the Beads wavetables and Rings.
const LOGOS = { wave: 'beads', rings: 'rings' };

// Its icon: from the Mutable Instruments documentation (CC BY-SA 3.0), one of the badges above, or null.
export function modelIcon(palette) {
  const n = PLAITS_ICONS.indexOf(palette) + 1;
  if (n) return `images/plaits-icons/model_${String(n).padStart(2, '0')}.png`;
  if (Object.hasOwn(LOGOS, palette)) return `images/mi-logos/${LOGOS[palette]}.png`;
  return OWN_ICONS.includes(palette) ? `images/model-icons/${palette}.svg` : null;
}

// Braids' display names for the ports of its models (braids/settings.cc algo_values).
const BRAIDS_NAMES = { 'csaw': 'CSAW', 'fold': 'FOLD', 'ring-mod': 'RING', 'toy': 'TOY*', 'vosim': 'VOSM', 'vowel': 'VOWL',
  'vowel-fof': 'VFOF', 'harmonics': 'HARM', 'raw-fm': 'FM', 'plucked': 'PLUK', 'bowed': 'BOWD', 'blown': 'BLOW', 'fluted': 'FLUT',
  'struck-bell': 'BELL', 'struck-drum': 'DRUM', 'kick': 'KICK', 'cymbal': 'CYMB', 'snare': 'SNAR', 'wave-paraphonic': 'WTx4',
  'granular-cloud': 'CLOU', 'particle-burst': 'PRTC', 'digital-modulation': 'QPSK' };

// The four-character badge of a model without an icon: its Braids name, else a code from its name.
export function modelTag(palette, name) {
  if (Object.hasOwn(BRAIDS_NAMES, palette)) return BRAIDS_NAMES[palette];
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (words.length > 2) return words.map((w) => w[0]).join('').slice(0, 4).toUpperCase();
  return (words.length > 1 ? words[0].slice(0, 2) + words[1].slice(0, 2) : name.slice(0, 4)).toUpperCase();
}
