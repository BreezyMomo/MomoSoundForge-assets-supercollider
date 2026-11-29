# MomoSoundForge SuperCollider library

24 building blocks, 144 game cues and 72 playable instruments. All sounds render with the editor's offline scsynth engine. The six drum kits map eight separate voices from MIDI 36 through 43.

`index.json` is a standalone MomoSoundForge remote library. Serve it alongside `graphs/`. Each gzip file contains a portable definition graph, including its instrument dependencies. The audio dependency list is empty. `bundle.json` packs the same index and files for editors distributed offline.

## Rebuild and verify

Use Node 22 or newer and a MomoSoundForge checkout with its npm dependencies installed.

```sh
node authoring/build.mjs /path/to/MomoSoundForge --controls
node authoring/build.mjs /path/to/MomoSoundForge --verify
```

Verification reopens every graph through the remote library loader and every project through the sharing format. It renders with the actual WASM engine, checks waveform identity, control endpoints and playable range boundaries, and compares the regenerated files with the shipped bytes.

## Sources

The 227 added definitions are authored procedural patches, including the hammered-string piano from the project's piano example. The other 13 retain the editor's original SuperCollider starter voices. The source tables identify the synthesis model and acoustic parameters for each patch. The library contains no external recordings. No additional license grant for the project's existing material is asserted here.
