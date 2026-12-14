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

// Its icon from the Mutable Instruments documentation (CC BY-SA 3.0), or null.
export function modelIcon(palette) {
  const n = PLAITS_ICONS.indexOf(palette) + 1;
  return n ? `images/plaits-icons/model_${String(n).padStart(2, '0')}.png` : null;
}
