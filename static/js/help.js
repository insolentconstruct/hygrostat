// Copyright 2026 Insolent Construct.
// MIT licence: see encoder.js.
// Links follow the selected release, including its source revision during development.
import { TOGGLES, MANUAL_DELAY, retired } from './profile.js?v=513ceb63b6fe3409';
const docs = 'https://github.com/insolentconstruct/eurorack/blob/{TAG}/beads/build/docs/FEATURES.md';
// RC2 links open the shorter guide written after its release, pinned to a commit.
const guides = {
  'drizzlet-2026.12.12': {
    ref: '75f9403fd6f3bbc27a90217f2b76296cf099101a',
    // Features with their own section there, and no section in the older guides.
    sections: {
      1: 'pitch-scale', 2: 'reverb-character', 3: 'delay-mode', 4: 'processor', 5: 'limiter', 6: 'frozen-feedback',
      7: 'synth', 8: 'attacks', 9: 'synth', 10: 'random-pitch-steps', 12: 'diffusion', 13: 'monophonic-grains',
      14: 'buffer-trim', 15: 'leds', 16: 'input-gain', 17: 'leds', 18: 'leds', 19: 'leds', 20: 'leds',
      21: 'seed-latch', 22: 'leds', 23: 'time-modulation'
    }
  }
};
export const guideRef = (release) => release.development ? release.source_commit : guides[release.tag]?.ref ?? release.tag;
const guideSection = (feature, release) => release.development ? undefined : guides[release.tag]?.sections[feature.id];
const descriptions = {
  1: ['Snap final pitch, including PITCH, CV and randomness, to a scale.', 'drizzlet-options'],
  2: ['Choose Stock or Clouds-style reverb character; REVERB still sets its amount during play.', 'decisions'],
  3: ['Auto: delay at SIZE fully CW, as stock. Disabled: stay granular there. Wide/smooth filter: a delay filter with a neutral middle and no resonant boost.', 'exact-option-values'],
  4: ['Granular or Clouds spectral playback.', 'drizzlet-options'],
  5: ['Stock, Fast release or Off.', 'drizzlet-options'],
  6: ['While frozen, FEEDBACK controls an evolving wet feedback loop; the recording stays unchanged.', 'drizzlet-options'],
  7: ['Choose the wavetable synth or Plaits.', 'drizzlet-options'],
  8: ['Align grains to recorded hits.', 'drizzlet-options'],
  9: ['Start the synth automatically, as stock, or by hand.', 'buttons-and-startup'],
  10: ['Fifths and octaves: with the PITCH attenurandomizer CCW, random pitch moves in steps from the PITCH setting. Turned CW it stays free.', 'drizzlet-options'],
  11: ['Spread grains in stereo.', 'stereo-width'],
  12: ['Soften grains before reverb.', 'decisions'],
  13: ['One grain at a time; try square or decay envelopes.', 'buttons-and-startup'],
  14: ['Keep only a fresh recording when freezing.', 'buttons-and-startup'],
  15: ['Brief blue start-up cue.', 'small-beta-2-profile-options'],
  16: ['Lower manual gain to silence; automatic gain unchanged.', 'small-beta-2-profile-options'],
  17: ['[A] flashes red when Beads enters or leaves delay.', 'small-beta-2-profile-options'],
  18: ['Set LED brightness, including warnings. Dimmed colours follow curves measured on one module; colour and brightness can vary from unit to unit and with temperature.', 'small-beta-2-profile-options'],
  19: ['Show CV strength on assignment LEDs.', 'small-beta-2-profile-options'],
  20: ['Keep FREEZE lit while saving.', 'small-beta-2-profile-options'],
  21: ['With SEED latched and a cable patched: divide the clock (stock), ignore it, sync to it, or add a grain per pulse. Sync and Add work on grains and synths, not in Delay or Spectral.', 'small-beta-2-profile-options'],
  22: ['Show PITCH unison/octaves, ignoring CV and random pitch.', 'small-beta-2-profile-options'],
  23: ['In Granular, scan the recording buffer with TIME CV unpatched.', 'small-beta-2-profile-options'],
  24: ['Keep the synth reverb tail as stock does, or clear it when synth playback stops.', 'synth-reverb-tail'],
  25: ['Close the options pages after a time without button presses or knob turns; Off keeps them open until closed.', 'options-page-idle-timeout'],
  26: ['In delay mode, switch timing at once when SEED latches, as stock (it can pop), or fade the delay out and back in, about 10 ms each way.', 'delay-seed-latch-fade'],
  27: ['Start in manual gain at unity when no gain is saved; a saved gain wins.', 'input-gain-at-power-on'],
  28: ['How strong a hit Attacks needs: Low ignores softer notes, High catches them.', 'attack-sensitivity'],
  29: ['Power on with SEED unlatched, so grains wait for SEED presses or gates.', 'seed-at-power-on'],
  30: ['Turn PITCH smoothly between its intervals, without notches; PITCH CV unchanged.', 'pitch-knob'],
  31: ['Which Plaits bank the synth starts with. While Plaits plays, [A]+FREEZE usually steps the bank and FEEDBACK picks one of its eight models.', 'plaits-bank'],
  32: ['How fast DRY/WET brings in the grains: at 9 o’clock they sit 2.5 dB under the dry (stock) or 7.6 dB (Gentle; Clouds 8.8 dB).', 'mix-law'],
  33: ['Reverb the whole mix, as stock, or only the grains before DRY/WET, as on Clouds: fully dry has no reverb.', 'reverb-input'],
  34: ['Choose how a new grain takes over when all 32 are playing: the shipped 2021/2024 rule or the published 2026 rule.', 'grain-stealing'],
  35: ['In delay mode, Unity notch gives FEEDBACK a spot near 3 o’clock where repeats layer at the same level.', 'delay-feedback'],
  36: ['With knob timing in delay mode, glide as DENSITY moves or crossfade to the new delay time after it stops.', 'delay-time'],
  37: ['When an options page opens, show each knob’s stored value in turn on [A], or only the page’s first setting at once.', 'options-page-preview'],
  38: ['Open the options pages on the page last used, or always on the first page.', 'options-page-on-opening'],
  39: ['The quality at each start-up until this profile saves something; then your choice on [A] wins. A settings reset returns to it. A restored frozen recording keeps its own quality.', 'start-in-quality'],
  40: ['Which knob sets the manual input gain while [A] is held: FEEDBACK as stock, DRY/WET, REVERB, or none.', 'a-gestures-in-profiles'],
  41: ['Add Rings’ modal resonator: after the grains, before the recording buffer, in the feedback loop, or as a three-voice chord struck by each grain.', 'resonator'],
  42: ['How many voices the Rings synth starts with: 1, 2 or 4. While Rings plays, [A]+FREEZE steps them; the count is saved.', 'synth-and-rings-polyphony'],
  43: ['The resonator material: Wood, String, Glass or Bell, or Marimba, Drum, Bowl or Gong with their own modes.', 'resonator'],
  44: ['How long the resonator rings: Short, Medium, Long or Very long, which sets its damping.', 'resonator'],
  45: ['Resonator structure as a number from 0 to 255, divided by 256, instead of Material’s. Leave empty to use the page.', 'resonator'],
  46: ['Resonator brightness as a number from 0 to 255, divided by 256, instead of Material’s. Leave empty to use the page.', 'resonator'],
  47: ['Resonator damping as a number from 0 to 255, divided by 256, instead of Ring time’s. Leave empty to use the page.', 'resonator'],
  48: ['Resonator pickup position from 0 to 255, divided by 256. Leave empty to use the built-in value.', 'resonator'],
  49: ['Resonator amount from 0 to 255, divided by 128: 128 is unity. Leave empty to use the built-in value.', 'resonator'],
  50: ['Trim both synth audio outputs to Stock, Half, Quarter or Eighth after effects and limiting. OUT R triggers keep their level; granular, delay and spectral audio stay unchanged.', 'synth-output-level'],
  51: ['When OUT R carries grain triggers, pass the first and then every 2nd, 4th, 8th or 16th.', 'grain-trigger-output'],
  52: ['Limit automatic input gain to Stock (+32 dB), +24 dB, +18 dB or +12 dB. Manual gain stays unchanged. Assign a page knob to preview and save the ceiling.', 'gain-ceiling'],
  [MANUAL_DELAY]: ['A gesture switches delay on and off. Granular only, and not while a synth plays.', 'manual-delay-toggle'],
  54: ['Set reverb decay independently of the REVERB mix knob.', 'reverb-decay'],
  55: ['Fine reduces the calibrated TIME CV sensitivity to one eighth.', 'time-cv-range'],
  56: ['Grains too: with SIZE CV unpatched, the SIZE attenurandomizer filters the grains and stops randomizing SIZE and pan.', 'bandwidth',
    'Granular only, also while frozen. Low-pass to the left (down to 184 Hz), high-pass to the right (up to 2.9 kHz), off from about 27% to 73% of the knob’s travel, with no resonance. Patch SIZE CV and the knob works as usual, with no filter. Delay mode keeps its own filter.'],
  59: ['Full wet: at maximum, REVERB takes the dry signal out of the reverb mix, in every reverb character and in the synths.', 'reverb-full-wet',
    'Decay is unchanged. No effect in Oliverb or Abyss. Dry that joins after the reverb stays: with Reverb input on Grains, DRY/WET sets it; with Mix law on Send, it is at full level.'],
  61: ['A prototype: with Synth on Plaits, the Waveshaping model installed and no audio input, one Plaits voice plays into the grains.', 'voice-into-grains',
    'The grains record and play it in mono Sunny tape (21 s). The six voices do not play, nothing is autosaved, and the tape clears when the voice stops. CPU use has not been measured on a module.']
};
// The editor's text for a feature this release's firmware has retired.
const retiredHelp = {
  [MANUAL_DELAY]: ['Retired: it once switched delay on and off from an [A] gesture. It does nothing in this firmware.', 'delay-mode']
};
// Firmware with the Rings synth offers it as Synth value 2.
const rings = (feature) => feature.id === 7 && feature.values?.includes('Rings');

export const hasFeatureHelp = (id) => Object.hasOwn(descriptions, id);
const warned = new Set();

export function featureHelp(feature, release) {
  if (!hasFeatureHelp(feature.id)) {
    if (!warned.has(feature.id)) {
      warned.add(feature.id);
      console.warn(`Missing editor help for feature ID ${feature.id}.`);
    }
    return { description: 'No description available.', details: '', url: null };
  }
  const [baseDescription, section, more = ''] = retired(feature) && retiredHelp[feature.id] || (rings(feature) ? ['Choose the wavetable synth, Plaits or Rings. Only installed synths are offered.',
    'synth-and-rings-polyphony'] :
    feature.id === 2 && feature.values?.includes('Plate') ?
      ['Choose Stock, Clouds-style, Plate or Bloom for the shared reverb. In modes that use it, REVERB sets its amount during play.', 'reverb-decay'] :
    feature.id === 4 && feature.values?.includes('Abyss') ?
      ['Choose Granular, Spectral, Oliverb or Abyss.', 'drizzlet-options'] : descriptions[feature.id]);
  const send = feature.id === 32 && feature.values?.includes('Send');
  const description = feature.id === 15 && release.profile?.leds ? 'Brief light-blue start-up cue.' : baseDescription;
  const recent = feature.values?.includes('Recent notes') ? ' Recent notes: with PITCH patched, each CCW grain plays one of the last 1–8 notes sent to PITCH (more as you turn further CCW); unpatched, or in the wavetable synth, it plays as Free.' : '';
  // RC2 on: Oliverb runs at 32 kHz whatever the quality.
  const oliverb = feature.id === 4 && feature.values?.includes('Oliverb') && release.profile?.oliverb_32k === true;
  const details = oliverb ? 'Oliverb always runs at Parasites’ 32 kHz. In Oliverb the quality sets input clipping and the quality to return to; [A] shows it, and changing it keeps the tail.' :
    feature.id === 10 ? 'Around C, the steps are C and G across octaves, including G below C (a fourth down). Pitch scale applies afterwards and can change these intervals. Works on grains in Granular and the wavetable synth, not the continuous oscillator, Plaits or Spectral.' + recent :
    rings(feature) ? 'Rings is Mutable Instruments’ Rings (MIT), a removable part of the update. A Synth gesture skips synths that are not installed.' :
    feature.id === 18 && feature.values?.includes('15%') ? 'At 15%, [A] blinks slowly red on the options page.' :
    feature.id === 31 ? 'While the Plaits synth plays, hold [A] and press FREEZE to step the banks, shown green, red and yellow, then green again from bank 4; the bank is saved. Synth start on [A]+FREEZE takes that gesture instead.' :
    feature.id === 32 && send ? 'Send keeps dry at full level; DRY/WET sets each new grain’s level. At zero, existing grains and reverb finish. Granular only.' :
    feature.id === 32 ? 'The dry level and both ends of the knob stay stock; DRY/WET CV follows the same law. Granular, delay and spectral; the synths keep their own DRY/WET.' :
    feature.id === 51 ? 'Gate widths and grain timing stay unchanged; delay, spectral and synths keep stock output.' :
    feature.id === 33 ? 'Turning DRY/WET down cuts the tail too. In Scorched cassette the wow and flutter comes after the reverb. Granular, delay and spectral; the synths keep the stock routing.' : more;
  return { description, details, url: docs.replace('{TAG}', encodeURIComponent(guideRef(release))) + '#' + (guideSection(feature, release) ?? section) };
}

export function processorActionHelp(feature, profile) {
  const play = profile?.features?.some((f) => f.id === 42)
    ? 'During Plaits or Rings play, [A]+FREEZE steps the Plaits bank or Rings polyphony.'
    : 'During Plaits play, [A]+FREEZE steps the bank.';
  if (profile?.processor_spectral_toggle === true) {
    return 'Switch to Spectral from Granular, Oliverb or Abyss. Repeat to return to the previous engine. ' +
      'After booting into Spectral, return to Granular. Each selection saves. ' +
      'Switching between Granular and Spectral clears the recording. ' +
      'When the engine is ready, [A] briefly shows its colour. Spectral is steady yellow, Granular green, Oliverb red and Abyss slow blinking red. ' +
      '[A] flashes red twice if the switch is refused. This happens when FREEZE is engaged (button or gate), options are open or saving, ' +
      'calibration or service is active, or an engine change is settling. ' +
      play;
  }
  const engines = feature.values.slice(2);
  const steps = engines.length
    ? 'With a Processor page slot, Granular switches to Spectral and any other engine switches to Granular. ' +
      `Without a page slot, cycle through Granular → Spectral → ${engines.join(' → ')} → Granular.`
    : 'Switch between Granular and Spectral.';
  return steps + ' Each selection saves and [A] shows the new colour. Switching between Granular and Spectral clears the recording. ' +
    play;
}

export function actionHelp(feature, profile) {
  if (retired(feature)) return 'Its [A] gesture does nothing in this firmware. A saved setup that has it still opens.';
  if (feature.id === MANUAL_DELAY) return 'Available gestures are [A]+SEED and [A]+FREEZE.';
  if (feature.id === 13) return 'It has no page knob: give it an [A] gesture to switch it on the module, or fix it on or off with no gesture.';
  if (feature.id === 14) return 'Buffer trim works only through its [A] gesture: choose On, as Always use this value or Change on the module, then give it one.';
  if (feature.id === 9) return 'Manual always needs an [A] gesture to start the synth.';
  if (feature.id === 4 && feature.action) return processorActionHelp(feature, profile);
  if (feature.action && TOGGLES.includes(feature.id)) {
    const ringsPolyphony = profile?.features?.some((f) => f.id === 42);
    if (feature.id === 7) {
      return 'The gesture steps through the installed synths; [A] shows the new colour. ' +
        'Synth goes on [A]+SEED only: [A]+FREEZE steps the Plaits bank' +
        (ringsPolyphony ? ' or Rings polyphony.' : '.');
    }
    const toggle = feature.id === 2 && feature.values?.includes('Plate')
      ? 'The gesture switches Stock and Clouds-style; from Plate or Bloom it returns to Stock. [A] shows the new colour.'
      : 'On [A]+SEED or [A]+FREEZE, the gesture switches between its two values and [A] shows the new colour.';
    return toggle + (ringsPolyphony ? ' While Plaits or Rings plays, [A]+FREEZE steps the bank or polyphony instead.'
      : ' In Plaits synth play [A]+FREEZE steps the bank instead.');
  }
  return '';
}
