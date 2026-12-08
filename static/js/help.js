// Copyright 2026 Insolent Construct.
// MIT licence: see encoder.js.
// Links follow the selected release, including its source revision during development.
import { TOGGLES, MANUAL_DELAY } from './profile.js?v=c351304a2e2596ad';
const docs = 'https://github.com/insolentconstruct/eurorack/blob/{TAG}/beads/build/docs/FEATURES.md';
const descriptions = {
  1: ['Snap final pitch, including PITCH, CV and randomness, to a scale.', 'drizzlet-options'],
  2: ['Choose Stock or Clouds-style reverb character; REVERB still sets its amount during play.', 'decisions'],
  3: ['Choose automatic delay, disable it, or widen the delay filter neutral zone.', 'exact-option-values'],
  4: ['Granular or Clouds spectral playback.', 'drizzlet-options'],
  5: ['Stock, fast or no limiter.', 'drizzlet-options'],
  6: ['While frozen, FEEDBACK controls an evolving wet feedback loop; the recording stays unchanged.', 'drizzlet-options'],
  7: ['Beads or Plaits synth.', 'drizzlet-options'],
  8: ['Align grains to recorded hits.', 'drizzlet-options'],
  9: ['Auto or manual synth start.', 'buttons-and-startup'],
  10: ['Step CCW PITCH randomness relative to the current pitch; CW stays continuous before Pitch scale.', 'drizzlet-options'],
  11: ['Spread grains in stereo.', 'stereo-width'],
  12: ['Soften grains before reverb.', 'decisions'],
  13: ['One grain at a time; try square or decay envelopes.', 'buttons-and-startup'],
  14: ['Keep only a fresh recording when freezing.', 'buttons-and-startup'],
  15: ['Brief blue startup cue.', 'small-beta-2-profile-options'],
  16: ['Lower manual gain to silence; automatic gain unchanged.', 'small-beta-2-profile-options'],
  17: ['Light cue when switching delay mode.', 'small-beta-2-profile-options'],
  18: ['Set LED brightness, including warnings. Dimmed colours follow curves measured on one module; colour and brightness can vary from unit to unit and with temperature.', 'small-beta-2-profile-options'],
  19: ['Show CV strength on assignment LEDs.', 'small-beta-2-profile-options'],
  20: ['Keep FREEZE lit while saving.', 'small-beta-2-profile-options'],
  21: ['Choose latched SEED trigger behaviour.', 'small-beta-2-profile-options'],
  22: ['Show PITCH unison/octaves, ignoring CV and random pitch.', 'small-beta-2-profile-options'],
  23: ['Scan the granular buffer when TIME CV is unplugged.', 'small-beta-2-profile-options'],
  24: ['Keep the synth reverb tail as stock does, or clear it when synth playback stops.', 'synth-reverb-tail'],
  25: ['Close the options pages after a time without button presses or knob turns; Off keeps them open until closed.', 'options-page-idle-timeout'],
  26: ['In delay mode, switch timing at once when SEED latches, as stock (it can pop), or fade the delay out and back in over about 10 ms instead.', 'delay-seed-latch-fade'],
  27: ['Start in manual gain at unity when no gain is saved; a saved gain wins.', 'input-gain-at-power-on'],
  28: ['How strong a hit Attacks needs: Low ignores softer notes, High catches them.', 'attack-sensitivity'],
  29: ['Power on with SEED unlatched, so grains wait for SEED presses or gates.', 'seed-at-power-on'],
  30: ['Turn PITCH smoothly between its intervals, without notches; PITCH CV unchanged.', 'pitch-knob'],
  31: ['Which eight Plaits models the synth starts with: green, red or yellow. While Plaits plays, [A] + FREEZE steps the bank and FEEDBACK picks a model in it.', 'plaits-bank'],
  32: ['How fast DRY/WET brings in the grains: at 9 o’clock they sit 2.5 dB under the dry (stock) or 7.6 dB (Gentle; Clouds 8.8 dB).', 'mix-law'],
  33: ['Reverb the whole mix, as stock, or only the grains before DRY/WET, as on Clouds: fully dry has no reverb.', 'reverb-input'],
  34: ['Choose how a new grain takes over when all 32 are playing: the shipped 2021/2024 rule or the published 2026 rule.', 'grain-stealing'],
  35: ['In delay mode, Unity notch gives FEEDBACK a spot near 3 o’clock where repeats layer at the same level.', 'delay-feedback'],
  36: ['With knob timing in delay mode, glide as DENSITY moves or crossfade to the new delay time after it stops.', 'delay-time'],
  37: ['When an options page opens, show each knob’s stored value in turn on [A], or only the page’s first setting at once.', 'options-page-preview'],
  38: ['Open the options pages on the page last used, or always on the first page.', 'options-page-on-opening'],
  39: ['The quality the module starts in after this firmware is installed and after a settings reset, at each start-up until something is saved; once anything is saved, your choice wins.', 'start-in-quality'],
  40: ['Which knob sets the manual input gain while [A] is held: FEEDBACK as stock, DRY/WET, REVERB, or none.', 'a-gestures-in-profiles'],
  41: ['Add a Rings-style modal resonator after the grains, or before the buffer so the grains play its resonance.', 'resonator'],
  42: ['How many voices the Rings synth starts with: 1, 2 or 4. While Rings plays, [A] + FREEZE steps them; the count is saved.', 'synth-and-rings-polyphony'],
  43: ['The resonator material: Wood, String, Glass or Bell, or a Drizzlet object, Marimba, Drum, Bowl or Gong, with its own modes.', 'resonator'],
  44: ['How long the resonator rings: Short, Medium, Long or Very long, which sets its damping.', 'resonator'],
  45: ['An exact resonator structure (byte / 256) in place of Material’s; empty uses the page.', 'resonator'],
  46: ['An exact resonator brightness (byte / 256) in place of Material’s; empty uses the page.', 'resonator'],
  47: ['An exact resonator damping (byte / 256) in place of Ring time’s; empty uses the page.', 'resonator'],
  48: ['An exact resonator pickup position (byte / 256); empty keeps the built-in value.', 'resonator'],
  49: ['An exact resonator amount (byte / 128, 128 is unity); empty keeps the built-in value.', 'resonator'],
  50: ['Trim both synth audio outputs to Stock, Half, Quarter or Eighth after effects and limiting. OUT R triggers keep their level; granular, delay and spectral audio stay unchanged.', 'synth-output-level'],
  51: ['When OUT R carries grain gates, pass the first gate and then every 2nd, 4th, 8th or 16th grain.', 'grain-trigger-output'],
  52: ['Limit automatic input gain to Stock (+32 dB), +24 dB, +18 dB or +12 dB. Manual gain stays unchanged. Assign a page knob to preview and save the ceiling.', 'gain-ceiling'],
  [MANUAL_DELAY]: ['Toggle delay with an assigned gesture in Granular with synth mode off.', 'manual-delay-toggle'],
  54: ['Set reverb decay independently of the REVERB mix knob.', 'reverb-decay'],
  55: ['Fine reduces the calibrated TIME CV sensitivity to one eighth.', 'time-cv-range']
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
  const [baseDescription, section] = rings(feature) ? ['Beads, Plaits or Rings synth; only installed synths are offered.',
    'synth-and-rings-polyphony'] :
    feature.id === 2 && feature.values?.includes('Plate') ?
      ['Choose Stock, Clouds-style, Plate or Bloom for the shared reverb. In modes that use it, REVERB sets its amount during play.', 'reverb-decay'] :
    feature.id === 4 && feature.values?.includes('Abyss') ?
      ['Choose Granular, Spectral, Oliverb or Abyss.', 'drizzlet-options'] : descriptions[feature.id];
  const send = feature.id === 32 && feature.values?.includes('Send');
  const description = feature.id === 15 && release.profile?.leds ? 'Brief light-blue startup cue.' : baseDescription;
  const recent = feature.values?.includes('Recent notes') ? ' Recent notes: with PITCH patched, each CCW grain plays one of the last 1-8 notes sent to PITCH (more as you turn further CCW); unpatched it plays as Free.' : '';
  // RC2 on: Oliverb runs at 32 kHz whatever the quality.
  const oliverb = feature.id === 4 && feature.values?.includes('Oliverb') && release.profile?.oliverb_32k === true;
  const details = oliverb ? 'Oliverb always runs at Parasites’ 32 kHz. In Oliverb the quality sets input clipping and the quality to return to; [A] shows it, and changing it keeps the tail.' :
    feature.id === 10 ? 'Around C, the steps are C and G across octaves, including G below C (a fourth down). Pitch scale applies afterwards and can change these intervals. Works on granular and Beads wavetable grains, not the continuous oscillator, Plaits or Spectral.' + recent :
    rings(feature) ? 'Rings is Mutable Instruments’ Rings (MIT), a removable part of the update. A Synth action steps over synths that are not installed.' :
    feature.id === 18 && feature.values?.includes('15%') ? 'At 15%, the options LED shows slow red.' :
    feature.id === 31 ? 'While the Plaits synth plays, hold [A] and press FREEZE to step green, red, yellow; the bank is saved. Other modes keep that gesture.' :
    feature.id === 32 && send ? 'Send keeps dry at full level; DRY/WET sets each new grain’s level. At zero, existing grains and reverb finish. Granular only.' :
    feature.id === 32 ? 'The dry level and both ends of the knob stay stock; DRY/WET CV follows the same law. Granular, delay and spectral; the synths keep their own DRY/WET.' :
    feature.id === 51 ? 'Gate widths and grain timing stay unchanged; delay, spectral and synths keep stock output.' :
    feature.id === 33 ? 'Turning DRY/WET down cuts the tail too. In Scorched cassette the wow and flutter comes after the reverb. Granular, delay and spectral; the synths keep the stock routing.' : '';
  return { description, details, url: docs.replace('{TAG}', encodeURIComponent(release.development ? release.source_commit : release.tag)) + '#' + section };
}

export function processorActionHelp(feature, profile) {
  if (profile?.processor_spectral_toggle === true) {
    return 'Switch to Spectral from Granular, Oliverb or Abyss. Repeat to return to the previous engine. ' +
      'After booting into Spectral, return to Granular. Each selection saves. ' +
      'Switching between Granular and Spectral clears the recording. ' +
      'When the engine is ready, [A] briefly shows its colour. Spectral is steady yellow, Granular green, Oliverb red and Abyss slow blinking red. ' +
      '[A] flashes red twice if the switch is refused. This happens when FREEZE is held or active, options are open or saving, ' +
      'calibration or service is active, or an engine change is settling. ' +
      'During Plaits or Rings play, [A]+FREEZE still steps the Plaits bank or Rings polyphony.';
  }
  const engines = feature.values.slice(2);
  const steps = engines.length
    ? 'With a Processor page slot, Granular switches to Spectral and any other engine switches to Granular. ' +
      `Without a page slot, cycle through Granular → Spectral → ${engines.join(' → ')} → Granular.`
    : 'Switch between Granular and Spectral.';
  return steps + ' Each selection saves and [A] shows the new colour. Switching between Granular and Spectral clears the recording. ' +
    (profile?.features?.some((f) => f.id === 42)
      ? 'During Plaits or Rings play, [A]+FREEZE steps the Plaits bank or Rings polyphony.'
      : 'During Plaits play, [A]+FREEZE steps the bank.');
}

export function actionHelp(feature, profile) {
  if (feature.id === MANUAL_DELAY) return 'Available gestures are [A] + SEED and [A] + FREEZE.';
  if (feature.id === 13) return 'Change on the module: an [A] gesture switches it; there is no page knob. Always: on or off, no gesture.';
  if (feature.id === 14) return 'Always On or Change on the module turns on the trim gesture.';
  if (feature.id === 9) return 'Manual needs an [A] gesture to start the synth, also when always Manual.';
  if (feature.id === 4 && feature.action) return processorActionHelp(feature, profile);
  if (feature.action && TOGGLES.includes(feature.id)) {
    return 'On [A] + SEED or [A] + FREEZE, the gesture switches between its two values and [A] shows the new colour.' +
      (feature.id === 7 ? ' Synth goes on [A] + SEED only: [A] + FREEZE steps the Plaits bank.' : ' In Plaits synth play [A] + FREEZE steps the bank instead.');
  }
  return '';
}
