// node authoring/apply-performance.mjs <editor checkout> <local calibration library> [--apply]
// Run after a sample-calibration rebuild. Without --apply the entire update is verified in memory.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { gzipSync } from "node:zlib";
import { drumKits, drumPerformance } from "./drumKits.mjs";
import { applyChordAction, chordActions } from "./chordActions.mjs";

const [editor, candidate, flag] = process.argv.slice(2);
assert(editor && candidate && (!flag || flag === "--apply"), "Pass the editor and local calibration directories, optionally followed by --apply.");
const root = resolve(editor);
const directory = resolve(candidate);
const indexPath = join(directory, "index.json");
const indexBytes = await readFile(indexPath);
const index = JSON.parse(indexBytes);
assert.equal(index.libraryId, "momo-local-instrument-calibration", "Expected the unpublished calibration library.");
const require = createRequire(join(root, "package.json"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const vite = await createServer({
  root, configFile: false, logLevel: "error", optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true }, appType: "custom",
});

try {
  const { parseRemoteIndex, createRemoteLoader } = await vite.ssrLoadModule("/src/remoteLibrary.ts");
  const { sealResource, openResourceGraph } = await vite.ssrLoadModule("/src/resourceGraph.ts");
  const base = "https://calibration.invalid/index.json";
  const load = createRemoteLoader(parseRemoteIndex(index, base), base, async url =>
    new Response(await readFile(join(directory, new URL(url).pathname.slice(1)))));
  const updates = [];
  let count = 0;
  const audio = new Set();
  for (const id of [...Object.keys(drumKits), ...chordActions.keys()]) {
    const entry = index.entries.find(item => item.id === id);
    assert(entry, id);
    const original = await load(entry, false);
    const current = original.payload.instrument;
    const candidateResource = structuredClone(original);
    const instrument = candidateResource.payload.instrument;
    if (Object.hasOwn(drumKits, id)) {
      const performance = drumPerformance(id, current.keyRange.low);
      const keys = new Set(current.regions.map(region => region.keyLow));
      assert.deepEqual(keys, new Set(performance.pads.map(pad => pad.midi)), id);
      assert(current.regions.every(region => region.fixedPitch && region.playback === "one-shot"
        && region.keyLow === region.keyHigh), id + " has a melodic region");
      instrument.performance = { ...current.performance, ...performance };
      count += performance.pads.length;
    } else {
      applyChordAction(id, instrument);
    }
    const graph = await sealResource(candidateResource, async ref => { audio.add(ref.audioId); });
    const opened = await openResourceGraph(graph);
    // Compare complete definitions, including every voice, sample, velocity and articulation.
    assert.deepEqual(opened.resource, candidateResource, id + " reopened definition");
    if (isDeepStrictEqual(current.performance, instrument.performance)) continue;
    const raw = Buffer.from(JSON.stringify(graph));
    const gzip = gzipSync(raw, { level: 9 });
    gzip[9] = 255;
    const sha256 = createHash("sha256").update(gzip).digest("hex");
    const file = "graphs/" + id + "-" + sha256 + ".json.gz";
    Object.assign(entry, { file, sha256, bytes: gzip.length, decodedBytes: raw.length, contentId: graph.root });
    updates.push({ file, gzip });
  }
  parseRemoteIndex(index, base);
  if (flag === "--apply" && updates.length) {
    for (const { file, gzip } of updates) {
      const path = join(directory, file);
      try { await writeFile(path, gzip, { flag: "wx" }); }
      catch (error) {
        if (error.code !== "EEXIST") throw error;
        assert.deepEqual(await readFile(path), gzip, file);
      }
    }
    const temp = indexPath + "." + randomUUID() + ".tmp";
    try {
      await writeFile(temp, JSON.stringify(index), { flag: "wx" });
      assert.deepEqual(await readFile(indexPath), indexBytes, "Concurrent change to the candidate index");
      await rename(temp, indexPath);
    } finally { await rm(temp, { force: true }); }
  }
  console.log(`Verified ${count} pads, ${chordActions.size} chord actions and ${audio.size} sample dependencies; ${updates.length} updates ${flag ? "applied" : "ready"}.`);
} finally {
  await vite.close();
}
