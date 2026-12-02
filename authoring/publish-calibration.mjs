import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import { addProfileGraph, createProfileTable, profileManifest } from "./performanceProfiles.mjs";
import { applyChordAction, chordActions } from "./chordActions.mjs";
import { drumKits } from "./drumKits.mjs";
import { unlistedInstrumentIds } from "./catalog.mjs";

const [editorPath, proceduralPath, calibrationPath, rightsPath, outputPath, audioBase] = process.argv.slice(2);
assert(editorPath && proceduralPath && calibrationPath && rightsPath && outputPath && audioBase, "Pass editor, procedural bundle, calibration directory, rights directory, new output directory, and versioned HTTPS audio base.");
assert(new URL(audioBase).protocol === "https:" && audioBase.endsWith("/"));
const editor = resolve(editorPath), output = resolve(outputPath);
const json = async path => JSON.parse(await readFile(path, "utf8"));
const sha256 = data => createHash("sha256").update(data).digest("hex");
const baseBundle = await json(proceduralPath);
const calibration = await json(join(calibrationPath, "index.json"));
const rights = await json(join(rightsPath, "entry-rights.json"));
const active = baseBundle.index.entries.filter(entry => !unlistedInstrumentIds.has(entry.id));
const labels = Object.fromEntries(active.map(entry => [entry.id, baseBundle.labels[entry.id]]));
const profiles = createProfileTable(await json(new URL("../performance-profiles.json", import.meta.url)));
const staged = new Map(calibration.entries.map(e => [e.id, e]));
const transfers = new Map(calibration.audio.map(a => [a.audioId, a]));
assert.equal(staged.size, calibration.entries.length);
assert.equal(calibration.entries.filter(entry => !unlistedInstrumentIds.has(entry.id)).length, 63);
assert.equal(active.length, 231);
const entries = [], files = {}, audioIds = new Set(), omitted = new Set();
const index = { ...baseBundle.index, entries, audio: [] };
const require = createRequire(join(editor, "package.json"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const vite = await createServer({ root: editor, configFile: false, logLevel: "error",
  optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: "custom" });

function selectPublicRegions(entryId, definition) {
  const instrument = definition.instrument;
  if (entryId === "sc-guzheng") {
    // Its recorded techniques are derivative samples with a NoDerivatives restriction.
    const original = instrument.regions.filter(region => region.articulation === "synthesis");
    assert(original.length > 0 && original.every(region => region.synth));
    instrument.regions = original.map(region => ({ ...region, articulation: "normal" }));
    delete instrument.articulationNames;
  } else if (entryId === "sc-hand-drum-kit") {
    // Pete Lockett's three lesson samples have no public redistribution grant.
    for (const key of [39, 40, 41]) {
      const replacement = instrument.regions.find(region => region.synth && region.articulation === "synthesis" && region.keyLow === key && region.keyHigh === key);
      const position = instrument.regions.findIndex(region => !region.synth && region.articulation === "normal" && region.keyLow === key && region.keyHigh === key);
      assert(replacement && position >= 0, "Expected a sampled and synthesized hit at MIDI " + key);
      instrument.regions[position] = { ...replacement, id: instrument.regions[position].id, articulation: "normal" };
    }
  }
  const used = new Set(instrument.regions.filter(region => !region.synth).map(region => region.assetId));
  for (const [id, asset] of Object.entries(definition.assets)) {
    if (!used.has(id)) {
      assert(["sc-guzheng","sc-hand-drum-kit"].includes(entryId), "Unexpected unused recording " + id);
      omitted.add(asset.reference.audioId);
      delete definition.assets[id];
    }
  }
}

try {
  const loader = name => vite.ssrLoadModule("/src/" + name + ".ts");
  const { openResourceGraph, sealResource } = await loader("resourceGraph");
  const { parseRemoteIndex, createRemoteLoader } = await loader("remoteLibrary");
  const { generationMethod } = await loader("soundResources");
  const { audioReference } = await loader("sharedAudio");
  assert.equal(typeof audioReference, "function");
  parseRemoteIndex(calibration, "https://candidate.invalid/index.json");
  const unlistedAudio = new Set();
  for (const id of unlistedInstrumentIds) {
    const entry = staged.get(id);
    if (!entry) continue;
    const compressed = await readFile(join(calibrationPath, entry.file));
    assert.equal(sha256(compressed), entry.sha256);
    const { resource } = await openResourceGraph(JSON.parse(gunzipSync(compressed)));
    for (const asset of Object.values(resource.payload.assets))
      if (asset.reference) unlistedAudio.add(asset.reference.audioId);
  }
  await mkdir(output);
  await mkdir(join(output, "graphs")); await mkdir(join(output, "audio"));

  async function readAudio(asset) {
    const transfer = transfers.get(asset.reference.audioId);
    assert(transfer, asset.id);
    const bytes = await readFile(join(calibrationPath, transfer.file));
    assert.equal(bytes.length, transfer.bytes); assert.equal(sha256(bytes), transfer.sha256);
    const pcm = gunzipSync(bytes); assert.equal(pcm.length, transfer.decodedBytes);
    return new Uint8Array(pcm);
  }

  for (const entry of active) {
    const file = "graphs/" + entry.id + ".json.gz";
    let compressed, result;
    if (entry.kind !== "instrument") {
      compressed = Buffer.from(baseBundle.files[entry.file], "base64");
      assert.equal(sha256(compressed), entry.sha256);
      result = { ...entry, file };
    } else {
      const source = staged.get(entry.id);
      assert(source);
      const packed = await readFile(join(calibrationPath, source.file));
      assert.equal(sha256(packed), source.sha256);
      const opened = await openResourceGraph(JSON.parse(gunzipSync(packed)));
      const resource = opened.resource, definition = resource.payload, instrument = definition.instrument;
      selectPublicRegions(entry.id, definition);
      const notice = rights[entry.id];
      if (source.generation === "mixed") {
        assert(typeof notice?.source === "string" && typeof notice.license === "string", "Missing attribution for " + entry.id);
        instrument.source = notice.source; instrument.license = notice.license;
      }
      if (chordActions.has(entry.id)) applyChordAction(entry.id, instrument);
      if (Object.hasOwn(drumKits, entry.id)) assert.equal(instrument.performance?.pads?.length, 8);
      const graph = await sealResource(resource, async ref => audioIds.add(ref.audioId), readAudio);
      if (!["sc-guzheng", "sc-hand-drum-kit"].includes(entry.id)) assert.equal(graph.root, source.contentId, "Sound content identity changed: " + entry.id);
      const reopened = await openResourceGraph(graph);
      assert.deepEqual(reopened.resource.payload, resource.payload, entry.id + " round trip");
      const raw = Buffer.from(JSON.stringify(graph));
      compressed = gzipSync(raw, { level: 9 }); compressed[9] = 255;
      result = { ...entry, file, bytes: compressed.length, decodedBytes: raw.length, sha256: sha256(compressed),
        contentId: graph.root, generation: generationMethod(resource) };
      addProfileGraph(profiles, result, graph);
    }
    files[file] = compressed.toString("base64");
    await writeFile(join(output, file), compressed);
    entries.push(result);
  }
  for (const a of calibration.audio) {
    if (!audioIds.has(a.audioId)) { assert(omitted.has(a.audioId) || unlistedAudio.has(a.audioId), "Unexpected orphaned recording " + a.audioId); continue; }
    assert(!omitted.has(a.audioId), a.audioId + " overlaps an excluded specimen");
    const compressed = await readFile(join(calibrationPath, a.file));
    assert.equal(compressed.length, a.bytes);
    assert.equal(sha256(compressed), a.sha256);
    const ref = await audioReference(gunzipSync(compressed));
    assert.equal(ref.audioId, a.audioId); assert.equal(ref.frames, a.frames);
    assert.equal(ref.sampleRate, a.sampleRate); assert.equal(ref.channelCount, a.channelCount);
    await writeFile(join(output, a.file), compressed);
    index.audio.push(a);
  }
  assert.equal(audioIds.size, index.audio.length);
  const remote = parseRemoteIndex(index, audioBase + "index.json");
  const read = createRemoteLoader(remote, audioBase + "index.json", async url =>
    new Response(await readFile(join(output, new URL(url).pathname.slice(new URL(audioBase).pathname.length)))));
  for (const e of remote.entries) await read(e, false);
  const performanceProfiles = profileManifest(profiles);
  await writeFile(join(output, "index.json"), JSON.stringify(index) + "\n");
  await writeFile(join(output, "performance-profiles.json"), JSON.stringify(performanceProfiles, null, 2) + "\n");
  await writeFile(join(dirname(output), "release-bundle.json"), JSON.stringify({ index, labels, files, performanceProfiles, audioBase }) + "\n");
  console.log(JSON.stringify({ entries: entries.length, mixed: entries.filter(e => e.generation === "mixed").length,
    synthesis: entries.filter(e => e.generation === "synth").length, audio: index.audio.length, omitted: omitted.size,
    transferBytes: index.audio.reduce((n,a) => n + a.bytes,0) }));
} finally { await vite.close(); }
