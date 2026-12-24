# Hygrostat design notes

For maintainers. Users only need the [README](../README.md).

## How a WAV is made

The page checks the pinned base `app.bin` against its SHA-256 and patches only the release-declared profile region: the current V2 block occupies bytes 1024–5119 (4096 bytes); legacy V1 blocks occupy 512 bytes. It then encodes the WAV and decodes it back to check it. The untouched default must match the release WAV's hash too. Custom WAVs and guides carry the first eight hex digits of the profile's SHA-256; share links carry the complete release-sized profile block and the release tag.

- `static/js/encoder.js`: Mutable Instruments' QPSK encoder (`stm_audio_bootloader/qpsk/encoder.py`), as Beads' release build runs it. One unminified module, used by the page and the tests.
- `static/js/glibc_sincos.js`: sine and cosine ported from glibc 2.36. The release WAV is encoded by numpy on glibc, and one last bit of a sine decides between samples 32766 and 32767; the browser's `Math.sin` differs in about 636,000 samples of the Beta 2 file.
- `static/js/decoder.js`: QPSK demodulator for generated WAVs (packet headers, CRCs, descrambling, padding). It checks generated files, not recorded audio.
- `static/js/worker.js`: encoding and the decode-back check run in a worker.
- `static/js/combo.js`: the ST-Link combo files in Advanced. The `.bin` is the pinned padded bootloader (`static/images/bootloader-padded.bin`, checked against its SHA-256 before use) followed by the app. The `.hex` reproduces stmlib's merge: objcopy's app HEX, then the bootloader's, then one end-of-file record. Each part's ranges and start address come from the manifest's `combo.hex`, taken from the release HEX. It must parse back to the `.bin` at 0x08000000; the untouched default must match the release's hashes.
- Images are served with the page because GitHub release downloads can't be fetched from another site.

## Profiles

- `static/js/profile.js`: profile parser and encoder, validation, templates, share links, fingerprints and names. Its metadata mirrors the firmware's `beads/profile.cc`. Historical CPU helpers remain for reference tests; the editor does not use them.
- `test/profile.js` compiles the firmware's own parser from the release and compares it with the page's on more than 26,000 candidate profiles.
- The page refuses conflicts and anything the firmware would refuse. Only profile-capable releases (Beta 2 and later) are offered.

## Plaits region and profile version 3

Blob firmware (Beta 4 Palette, phase 1) reads a region after the app: WAVE, TERR, PLTS and RNGS sections, each found through a directory in the profile. The page writes a region for RC1 and later.

- `static/js/region.js` writes the region as the firmware's `beads/build/tools/blob_sections.py` does, byte for byte: each section on a 32-byte boundary with a 32-byte header and a trailing CRC-32, 0xff padding, PLTS libraries by ID, then models by ID. It refuses content outside the firmware's limits (193 guarded WAVE rows, 1–16 terrains, up to 128 blobs and 8 libraries, overlapping model or library IDs). `readRegion` checks a region with a directory as the module does; blob digest allowlists, services and imports stay on the module.
- Libraries (blob kind 2, phase 2) hold code or data several models share. The PLTS table lists them first by ID, at most eight, then the models. Each blob ends with dependency records (library ID and the SHA-256 of the library build it was made against); the module refuses a blob whose record does not name an earlier accepted library with that digest (`dependency`), so a library may need only libraries with lower IDs. `resolveBlobs(models, libraries, catalogue)` picks the libraries a selection needs, transitively and by digest, counts each library's users (a library leaves with its last one), refuses a missing library or another build, and checks the result against the catalogue's `plaits_models[].libraries`. `writeRegion` returns each blob's offset and size, with the models each library is installed with, for a flash meter. The library RAM budget stays on the module.
- RNGS holds one synth blob (kind 3, Mutable Instruments' Rings), right after its header; `writeRegion` puts a synth blob from its list there, after PLTS. The release default layout carries it, so it is in the untouched default and removable. `regionItems` gives each section's picker row (name, credit, the bytes and install seconds removing it saves); `droppable` lists what a refit may offer to drop: each model, and the synth. Share links and kept setups carry the directory, so they carry whether Rings is installed.
- Synth (feature 7) value 2 is Rings. `playableSynths` names what an install can play (Beads from the app until its wavetables move to WAVE, Plaits with PLTS, Rings with RNGS; an empty directory means the release's `default_layout`). The page offers only those values (`synthValues`); `encodeProfile` refuses a Synth start or fixed value the install lacks, and an install with neither Beads nor Plaits, instead of mapping it. `nextSynth` and `effectiveSynth` follow the firmware's `synth_choice.h`. Rings polyphony (feature 42) is Adjustable only: its start value, 1, 2 or 4 voices.
- The region starts on the first 4 KiB boundary after the app and ends before 0x08100000; `regionImage` makes the app-plus-region image the WAV carries.
- A release's optional `profile.region` (`profile_version: 3`, `release`, `services_version`, and optionally `default_layout`: the sections the firmware reads without a directory) declares blob firmware. Its `release` is the firmware's `kPlaitsBlobRelease`, written into every section; `test/manifest.js` checks all three against the firmware.
- `encodeProfile(entries, profile, scales, { banks, directory })` writes version 3: version 2 plus up to 15 banks of 8 known model IDs (bytes 14 and 15 count banks and sections), then up to 4 directory entries. Hygrostat refuses a version 3 profile for a release without `profile.region`, since its firmware refuses it. The Plaits start bank must be below the bank count (0 banks: the stock three). Version 1 and 2 bytes are unchanged; share links and kept setups carry version 3 blocks as they are.
- `test/region.js` checks the writer against `blob_sections.py` and the parser and region reader compiled from the pinned blob firmware on good and faulted inputs, with synthetic blobs.

## Editor

- The page shows the module's destinations: options pages (rows) by FEEDBACK, DRY/WET and REVERB (columns), two [A] amounts and three [A] gestures. Off, Fixed and Adjustable are shown as "Use stock behaviour", "Always use this value" and "Change on the module".
- `static/js/layout.js` holds the editor rules. State, value and slot edits use the previous editor's rule unchanged; `test/layout.js` checks it against a verbatim copy and checks every placement, swap and removal.
- Placing a feature on a taken destination offers Swap (the occupant takes the feature's old place) or Replace (the occupant leaves). A feature taken off its last control keeps its value as Fixed, or goes Off at value 0; a Fixed gesture-only setting goes Off without its gesture.
- `static/js/panel.js` draws the whole front panel to scale from the guide's geometry (`panel_geometry.tsv` in the firmware) and highlights the selected destination's controls.

## Manifest (`static/manifest.json`, format 3)

- Each release pins its app image and WAV by SHA-256 and carries its profile offset, size, version, format and feature table.
- `profile.format` is the firmware's assigned `kProfileFormat`, written little endian to profile bytes 8–11 (Beta 2: 1). It changes only when existing profile bytes change meaning, so it may stay the same across releases; nothing is derived from the tag or its date. A block with another number, including the former date ID `0x20261101`, is refused even with a valid checksum, as the firmware refuses it. Development entries pin `source_commit` instead of a tag; they establish no release tag or module qualification. Format 3 replaced format 2's dated `release_id`.
- The Beta 2 catalogue in `static/profile-features.json` (24 features) must match the firmware's `beads/build/profile-features.json` at the release, byte for byte. `FIRMWARE_CATALOGUE_REF` adds a check against a second firmware revision.
- A release's optional `profile.hold_rules: true` marks firmware (Beta 4 on) that refuses Monophonic grains or Buffer trim on Hold [A], and an adjustable or Manual Synth start without a gesture. The validator and editor follow it: only Synth start is offered the hold, Synth start placed on a page also takes the hold, and removing its gesture turns it Off. Older releases keep their own firmware's rules.
- A release's optional `profile.feedback_slot: true` marks firmware (Beta 4 on) with [A] + FEEDBACK as amount slot 3 and feature 40, Manual gain knob. Feature 40 Off, or no entry, keeps manual gain on FEEDBACK, so another setting there is refused; Adjustable puts it on a slot and Fixed on none. The editor shows the Off gain on FEEDBACK and writes it back as Off, so profiles without the new gestures keep their bytes. Toggles on [A] + SEED and [A] + FREEZE come from the release catalogue's `action` flags; Synth goes on [A] + SEED only, as the firmware requires. Profiles using either show that they need Beta 4; earlier firmware refuses them.
- A release's optional `profile.page_leds` lists each options page's mix LEDs (FEEDBACK 1, DRY/WET 2, REVERB 4). Absent means Beta 2's four pages, `[1, 2, 4, 7]`; the only other accepted value is the proposed seven-page `[1, 2, 4, 3, 5, 6, 7]`. It sets the page positions the editor offers and validates, the grid, the panel LEDs and guide wording, and must match the firmware's `kNumPageSlots`. The editor shows the pages [M] cycles through and offers compaction only as a previewed action.
- `default_in_block: false` leaves a feature out of the default profile while its default stays available in the editor. `values: null` means a full byte. `page`, `amount`, `action` and `stateless` mirror the firmware table.

## Firmware checks

Tests read firmware files with `git -C $FIRMWARE_REPO show <ref>:<file>`, where `<ref>` is the manifest's `source_commit` (development) or `refs/tags/<tag>`. So the page is always checked against the release it offers, not the firmware branch's current state. CI also runs `test/golden.js` on each manifest image against its WAV hash.

Templates keep Drizzlet and Stock plus fixes as direct choices. Seven focused starting points start from all features Off. The grouped gallery previews changed controls and values; only Use applies a template. Previewing leaves the profile, share link, guides and firmware build unchanged.

The Drizzlet template copies the selected firmware's embedded defaults. Beta 2
places page 2 Frozen feedback on FEEDBACK, Delay mode on DRY/WET and
Reverb character on REVERB. Publish that layout only with its matching app,
catalogue and guides: changing default slots changes the profile block and CRC.
Do not rewrite an existing custom profile's explicit slots when defaults change.

## Kept setup

`static/js/draft.js` keeps the setup in `localStorage` so a reload reopens it. A draft is JSON with a schema `v` (1), the save time, the exact share fragment, and the release name, profile version and format; a starting-point name is kept only if it is a template. Nothing is sent anywhere.

- Only edits save: `commit()` and a release change mark the draft, and `refresh()` writes it from the block it already encodes. Selection, dialogs and opening a link never save. The page's fresh state (Drizzlet defaults, default scales, newest release) removes the draft.
- On load a share link wins and leaves the draft alone. The first edit to a shared setup first copies the person’s own draft to `hygrostat-draft-before-link`; a draft that started from a link is marked and copied there only when the slot is empty, so later links never replace the own setup. If the draft cannot then be written, the second slot takes back what it held. **Open it** swaps the two slots. The notice that offers the draft a link left alone goes once an edit is saved, since that save writes over the draft; what the second slot holds is offered then. A refused value, an unapplied scale or a failed save keeps the offer. The first edit after a link or **Share** also removes the fragment from the address.
- A **Firmware** change starts from that release's defaults and drops the setup's banks and editor content; region firmware then reads this browser's own editor content, as on a first visit. A starting point changes at once. Any other setup asks first. **Switch** copies the stored draft over the second slot as the new setup is saved, and changes nothing if that copy cannot be made or the saved setups changed meanwhile. If another tab changes either slot before that save, nothing is written. The prompt says whether that draft is the setup on screen or, after an opened link or an unsaved edit, the last saved one, and whether it replaces another saved setup.
- Restore uses `unshare()` and must re-encode to the stored bytes. A draft whose tag is gone moves to the newest release with the same profile version and format. Anything else, in either slot, is refused on load: the text goes to `hygrostat-draft-refused` (one slot, never overwritten) or, if that is taken, stays in place and saving pauses. Only the person discards it.
- While a render is behind the screen, **Start fresh**, **Use editor content**, **Open it**, **Discard**, **Share link** and **Save profile** are off. Known issue: the browser’s **Copy link address** on **Share link** can copy the previous address for that moment.
- **Start fresh** (with Undo) and **Forget saved setup** are the only other ways a draft goes, apart from clearing site data.

## Historical CPU estimates

The launch editor does not display CPU estimates or use them to block builds.
The following data and helper tests are retained as historical evidence, not an
assurance that every configuration is safe or a measured physical CPU limit.
Any future estimator needs separately qualified workloads and policy.

- Beta 2's per-feature costs were measured on a development board calibrated to the module. Four event-only features have no per-block cost.
- Baselines are worst-case module measurements: synth 83.4% (with Clouds-style reverb, measured on the codec-fix Beta 2 timing build), granular 83.0% (an October build, before profiles). Each feature adds its cost minus its default's cost, so moving a control between slots doesn't change the estimate.
- Per-feature costs on the development board predict module changes within about half a point on the granular engine; setting combinations still need module measurement.
- Exact module measurements of a complete profile (`cpu.combinations[].profile`, hex) take precedence over estimates.
- The historical helper rounds each engine to 0.1%, warns from the release's `cpu.warning` and marks values above its `cpu.ceiling` as blocked. These results no longer control the page or its downloads.
- Beta 2 first stored a provisional 92% policy (warning 91%), which was not a measured failure threshold. Measured on a module since, the clean edge at 48 kHz is 90.8% of the block, with the first late load at 91.3%, so Beta 2 now stores 90.8% for both. The audio driver is unchanged from Beta 2 to the measured Beta 3 test build. From Beta 3 the module limits below set them.

### Module-measured costs

Beta 2's per-feature costs come from `costs/cost-table.json` (development board, checksummed); never edit it. From Beta 3, costs measured on the module, and new options with no per-block work, go in one file per release, `costs/<tag>-module.json`. A row replaces the table for its option:

```json
{ "format": 1, "measured_on": "Beads module", "features": [
  { "id": 32, "name": "Mix law", "values": ["Stock", "Gentle"],
    "provenance": [{ "image": "…", "run": "…", "report": "session-…/report.json" }],
    "cpu": { "kind": "measured", "source": "…", "engines": { "granular": {} }, "uncertainty": { "points": 0.14 }, "note": "…" } }
] }
```

- Copy each `cpu` object from the option's test fixture. A measured row names its run, share-relative report path and firmware image, and its `source` mentions all three; its uncertainty is above zero. An option without per-block work has `"kind": "zero"`, source `no per-block work (code inspection)`, all-zero costs, zero uncertainty and `"provenance": [{ "inspected": "<firmware commit>" }]`.
- Every value has a cost on each engine listed; an engine left out needs `<engine>: 0 by construction` (or `not applicable`) in the note.
- The development entry references the file as `cpu.costs.module_sources: [{ "path": "costs/<tag>-module.json" }]`. `node tools/import-costs.js` fills each option's cost from the module source, the table or the event-only inspection, and records the file's SHA-256 and option IDs there. A later import refuses changed bytes.
- The source may also carry the release's measured CPU limits, `limits` (the format is in `test/fixtures/beta3-cpu-limits.json`): each codec rate's qualities and its clean and first-late audio-callback cycles, the ceiling rate, one heavy-patch peak per quality and the run's provenance. The import writes them, with percentages and margins, to `cpu.limits` and sets `cpu.ceiling` and `cpu.warning` to the ceiling rate's clean edge, with no added margin. It refuses a quality missing, listed twice or at the wrong rate, a missing peak or one at or above its rate's edge, a ceiling other than the synths' 48 kHz, and limits where another rate leaves the heavy patch less room.
- Beta 3's limits, measured on the module: 48 kHz (Bright digital, Sunny tape, synths) clean to 90.8%, 32 kHz (Cold digital) 86.6%, 24 kHz (Scorched cassette) 82.7%. The heavy granular patch leaves Bright digital 8.6 points, the least, so 48 kHz sets the ceiling. Heavy peaks are reference only, measured on a test build before the final layout.
- The import also refuses a row without provenance or cost, a name or value list that differs from the release, an option with no cost source and a row for an option the release lacks. `test/module_costs.js` imports the Beta 3 fixtures this way, and `test/costs.js` checks each release against its own sources.
- Region releases (RC1 on) carry no per-feature `cpu` record: the editor screens CPU per bank from `content.model_cpu`. Their `costs/<tag>-module.json` (format 2) records the module timing run instead: each row's worst audio callback and full IRQ cycles at or under its codec rate's gate, with the run's image, run name and report. `node tools/timing-report.js` writes the report, naming its image and run, from the run's `row.json` files and `node tools/module-timing.js` fills the file from it; both refuse a row that did not pass. A row's rate is the codec rate the module ran (RC2's Oliverb rows run at 32 kHz under their quality's name); a plan that states no rate takes it from the row name.

## Guides

`static/js/guide.js` draws custom layouts with knob geometry ported from the firmware's `options_guide.py`. `release_guides.js` holds each tagged release's own SVGs for the untouched default, selected by tag because the profile format can stay the same across releases; apart from the added fingerprint element, the default guide must equal the release SVG byte for byte.

## Counting

- The first click or keypress sends one GoatCounter page view (`p=/`), which is what the site visitor total counts.
- Builds send `/render/<tag>` events and WAV download clicks send `download/<release-slug>` events, through the scriptless `/count` endpoint (`e=true` marks an event). The event name is the only data sent. Do Not Track is respected. Guide downloads are not counted.
- After the first interaction the page reads per-release totals from `/counter/<event>.json` plus GitHub `download_count` for `-wav.zip` assets, and the site total from `/counter/TOTAL.json`. This needs **Allow adding visitor counts** in GoatCounter settings.
- Totals of 10 or more are shown, otherwise the release date. Results are cached for the tab session; requests time out after five seconds and never block building. Tests use stubbed fetches only.

## Asset versions

Browser modules, the worker and the manifest URL carry `?v=` tokens bound to their contents; image URLs carry their SHA-256. `node tools/version-assets.js` regenerates them and the readiness test checks them.

## Hosting

Hugo copies `static/` unchanged (no templates yet); CI checks `public/` equals `static/` byte for byte. Only `main` deploys, to GitHub Pages at https://hygrostat.insolentconstruct.net/.

## Beta 2 factory layout

The accepted Beta 2 factory layout keeps Pitch scale, Random pitch steps and Attacks on page 1; page 2 is Frozen feedback, Delay mode and Reverb character; page 3 remains Processor, Synth and Synth start. Page 4 adds LED brightness and SEED latch beside Limiter, initially 100%, Off (Stock) and Stock. Users can change placements and defaults in Hygrostat. Beta 2 feedback may inform Beta 3's factory layout; existing custom profiles retain their explicit placements.

The Beta 2 release entry is `drizzlet-2026.11.09`, source `578521f`. Its `date` is the UTC publication date, `2026-11-10`; the tag uses the maintainer's local release date. Tests read the tag's own app/WAV pins, guides and catalogue. The synth baseline was measured on this release's timing build; the granular baseline and cost table are historical. Setting combinations remain unmeasured.

The Beta 3 release entry is `drizzlet-2026.11.16`, the newest release and the page's default. Its image and WAV are the `fab20b1` candidate's (built from code-identical `9f8be78`), with seven options pages, Beta 2's features with Recent notes and the module-measured TIME scan cost, and features 25–33. Its `date` is the UTC publication date, `2026-11-16`. Its costs and limits come from `costs/drizzlet-2026.11.16-module.json`. Its baselines are Beta 2's measurements, not yet remeasured with Beta 3 code. Beta 2 still refuses Beta 3 features.

The release keeps the historical granular baseline and cost table unchanged. `cpu.estimate_reference` pins the former estimator defaults and their firmware source/profile hash; `default_measured: false` prevents new-default measurement claims. The table-derived Off-to-Adjustable allowances are 0.492 synth and 0.737 granular points, yielding provisional default estimates of 83.9% and 83.7%. These are estimates, not module measurements of the new default; legacy explicit profiles cancel those allowances. Runtime estimation checks the declared allowances against the same reference costs, and incomplete or contradictory reference flags refuse.


## Region setup UI

Releases that declare `profile.region` and pinned `content` assets expose the
model and bank editor. `content.models` supplies model IDs, names, asset URLs
and SHA-256 hashes; libraries and Rings use the same pinned asset format.
`content.region` pins the untouched release region. No development models
without module rows are offered. The editor warns that a bank may crackle
when its largest matching Seed3 callback peak, adjusted by the historical
screening margin, exceeds the working limit for that codec rate.
Only the other profile and flash checks govern export.

Banks contain eight permanent IDs, with one to fifteen banks when Plaits is
installed. Removing a model used in a bank requires explicit replacement of
its slots. Removing the last model keeps WAVE and fixes Synth to Beads; removing
WAVE fixes Synth to Plaits. Guides carry the same lock. Dependent libraries
follow the selected blobs through the existing resolver.

The flash meter counts the app, alignment, each section and remaining space
to 0x08100000, alongside the profile block's bytes. Install duration is an
estimate from the encoded audio sample count. Oversized selections remain
visible for explicit refitting; downloads require a physically fitting image.
Unavailable model IDs also remain visible until their bank slots are replaced
and the models are removed. No automatic model removal occurs on update.

Profile JSON files wrap a share fragment. Optional setup data carries selected
IDs, banks and validated editor content alongside the firmware profile bytes.
Older profiles without setup data use their directory and banks, or the stock
banks when they predate the region format. Untouched releases use their pinned
region and original profile bytes to retain release WAV identity.

The content editor opens in another tab. A portable setup passes its content
in the URL fragment, so opening it does not replace the browser's saved content.
A link, draft or profile file never takes that saved content either; without
setup data an untouched region stays the release's. When a restored setup differs
from the saved content, the draft notice says so and offers to use it; content
cleared in the editor counts, marked by `hygrostat-content-cleared`.
Edits save to local storage. An open app does not follow them: a setup reads that
storage once, as it opens or is made. In the editor, a setup with no content opens the saved
content instead of an empty editor; one with other content, or one open while another tab saves, warns that editing
replaces the saved content.


## Importing a Beta 4 region catalogue

Run the firmware's `beads/build/tools/build_region.sh` in its build image.
Pass the output directory containing `blob/` and `region.bin` to Hygrostat's
importer:

```sh
node tools/import-catalogue.js firmware <firmware-ref> <region-output> static/images
node test/beta4_catalogue.js
```

The importer uses `tools/catalogue.js` to check the firmware feature manifest,
definitions and record layout, and checks the region and all blob digests
against the same firmware revision, including the compiled default layout.
It writes the original catalogue and a
release index under `static/images/beta4-catalogue/`. The index supplies the
profile fields and pinned content for the future release entry. The live
release list is updated when matching firmware is ready to publish.
