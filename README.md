# MomoSoundForge SuperCollider Studio

Release 2026.12.01-1 includes 72 playable instruments and 168 synthesized effects and building blocks. The six drum kits have eight named pads each. Pitched instruments specify their supported chord-writing actions in the instrument definition.

The production package carries the complete resource graphs and recording transfer hashes in `bundle.json`. `bundle.audioBase` points to the fixed HTTPS release directory. The first use of a sampled instrument fetches its recordings, and portable projects can include the full dependencies. The npm package does not embed the PCM recordings.

## Distribution and credits

The fixed ZIP recorded in `release.json` is a self-contained remote library. Its root contains `index.json`, `graphs/`, `audio/`, and the credits and license files. Each catalog entry identifies its complete immutable graph and every recording transfer is size- and SHA-256-checked. To mirror it, publish the extracted directory unchanged. The workflow validates the fixed release and publishes it to its versioned Pages directory.

See [credits](credits.html), [source attributions](ATTRIBUTIONS.md) and [recording provenance](sample-provenance.json) for authors, edits, original sources, and license terms. This collection includes recordings limited to noncommercial uses. The guzheng uses its procedural voice; three of the hand-drum hits also use their procedural voices.

## Generate and verify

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
