# MomoSoundForge SuperCollider Studio

## Editor bundle 1.2.3

The editor bundle contains the 61 SuperCollider sound effects approved in the December sound-library review, with bilingual names, waveforms and groups for numbered variations. The 68 instrument definitions and their recording transfers still use the fixed 2026.12.02-3 release.

The [2026.12.05-1 effects catalog](https://breezymomo.github.io/MomoSoundForge-assets-effects/2026.12.05-1/index.json) contains the approved SuperCollider effects and the new CC0 recordings. Its [recordings-only index](https://breezymomo.github.io/MomoSoundForge-assets-effects/2026.12.05-1/recordings.json) is the editor's companion subscription.

## 2026.12.02-3

The fixed catalog contains 68 editable instruments and 168 synthesized effects. Six Kong Audio MiniDiZi presets join the instrument list. The previous Bamboo Dizi remains available as an archived graph with all its recording dependencies. The PCM and instrument definitions are identical to the reviewed browser catalog. [Source and preset mappings](minidizi-provenance.json) · [Original license](licenses/MiniDiZi-EULA.txt) · [Retained graph](retained-graphs.json)

Kong Audio's supplied license prohibits use of MiniDiZi to create free or commercial sample libraries. No separate authorization for redistribution is documented. See the individual [source and license records](entry-rights.json).

The distributable files use binary transport paths (.pcm.bin and .json.bin). Their contents remain hash-verified gzip payloads. This avoids a second HTTP decompression on servers that infer Content-Encoding from .gz. The fixed downloads and Pages checks preserve older published URLs.

## 2026.12.02-2

Release 2026.12.02-2 includes 63 playable instruments and 168 synthesized effects and building blocks. Of the 63 instruments, 33 retain their approved sounds, 22 use complete GeneralUser GS 2.0.3 presets, and eight use other individually reviewed sources. Each GeneralUser preset carries its default playback gain from the matched audition, so adding it to an arrangement retains its reviewed level. The bamboo dizi includes the approved high-register sustain repair. Five drum kits provide forty named pads.

The working catalog lists 63 instruments. String Ensemble, Brass Ensemble, Hand Drum Kit, Erhu, Sync Lead, FM Lead, Dark Tide Pad, Starlight Pad and Synth Pluck have been removed from the picker. The 2026.12.01-1 archive retains their definitions and dependencies for projects that use them.

The production package carries the complete resource graphs and recording transfer hashes in `bundle.json`. `bundle.audioBase` points to the fixed HTTPS release directory. The first use of a sampled instrument fetches its recordings, and portable projects can include the full dependencies. The npm package does not embed the PCM recordings.

## Distribution and credits

The fixed ZIP recorded in `release.json` is a self-contained remote library. Its root contains `index.json`, `graphs/`, `audio/`, and the credits and license files. Each catalog entry identifies its complete immutable graph and every recording transfer is size- and SHA-256-checked. To mirror it, publish the extracted directory unchanged. The workflow validates the fixed release and publishes it to its versioned Pages directory.

See [instrument credits](credits.html), [recording provenance](sample-provenance.json), [GeneralUser GS mappings](generaluser-provenance.json) and [individual instrument mappings](special-provenance.json) for authors, edits, original sources and license terms. This collection includes recordings limited to noncommercial uses.

## Build the reviewed library

Extract the fixed 2026.12.01-1 archive and use its [matching bundle](https://github.com/BreezyMomo/MomoSoundForge-assets-supercollider/blob/8c3662aaee38111ee8b5e35e6f9fc115c4f1c810/bundle.json) for labels and identity checks. Use the editor revision with SoundFont and sample gesture playback. GeneralUser GS 2.0.3 is pinned to source revision 684543d5e5efaef08d02be50dcda8d552478fa60. Install Python with NumPy and the Windows FluidSynth 2.6.3 DLL to reproduce the original audition hashes.

```sh
python authoring/generaluser-sf2.py --font "$FONT" --output "$GS"
python authoring/generaluser-layout.py --directory "$GS" --base "$BASE_SITE" --engine "$FLUIDSYNTH"
python authoring/generaluser-sf2-proof.py --directory "$GS" --original "$FONT" --engine "$FLUIDSYNTH" --takes authoring/generaluser-audition-lengths.json
node authoring/generaluser-native-build.mjs "$EDITOR" "$BASE_SITE" "$GS" authoring/generaluser-presentation-gains.json
```

Build the eight other instruments from the fixed special-authoring-inputs.zip attachment using [their authoring instructions](authoring/final-special/README.md). Then assemble both sets with the original release.

```sh
node authoring/assemble-reviewed.mjs "$BASE_SITE" "$BASE_BUNDLE" "$GS" "$SPECIAL" "$SITE" 2026.12.02-2
node authoring/verify-pages-library.mjs "$SITE"
node authoring/verify-calibration.mjs "$EDITOR" "$SITE"
python authoring/package-reviewed.py "$SITE" 2026.12.02-2
```

## Earlier procedural and calibration builds

Use Node 22 or newer and a MomoSoundForge checkout with its npm dependencies installed. The procedural sources are independent build inputs. Run the generator in a new output directory to avoid replacing a sampled release:

```sh
node authoring/build.mjs /path/to/MomoSoundForge --output-dir /tmp/procedural --controls
node authoring/build.mjs /path/to/MomoSoundForge --output-dir /tmp/procedural --verify
```

The mixed release builder takes a procedural bundle providing the 168 effects and catalog labels, the complete calibrated instrument directory, the rights directory containing `entry-rights.json`, a new output directory, and the immutable public URL. For this release, the effects baseline is repository commit `594ddb00fbbb7c3530343b314eca481db2ec363c`. The release keeps the original instrument and sample content IDs except where an unavailable recording was replaced by the instrument's synthesis voice. The builder verifies the source PCM bytes, complete graph closure, and exclusion of all omitted recordings.

```sh
node authoring/publish-calibration.mjs /path/to/MomoSoundForge /path/to/procedural/bundle.json /path/to/calibration /path/to/rights /tmp/release-site https://breezymomo.github.io/MomoSoundForge-assets-supercollider/2026.12.01-1/
```

The builder writes the package manifest and graphs to the new site and emits a lightweight `release-bundle.json` beside it. The published release additionally includes the matching attribution and license documents. The fixed release can be restored without a local calibration checkout by downloading the ZIP recorded in `release.json`. Its complete PCM files belong in release storage.
