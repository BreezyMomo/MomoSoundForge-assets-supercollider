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

All 168 effects ship their synthesis code and controls. The eleven original cues have individual SuperCollider sources and control specifications in `authoring/cues/`. Of the 72 instruments, the steel tongue drum and bamboo dizi use the editor’s starter voices. The source tables identify the synthesis model and acoustic parameters for each patch. The library contains no external recordings. No additional license grant for the project's existing material is asserted here.
