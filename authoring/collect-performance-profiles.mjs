// Collect stable identities from identified library revisions. Inputs are local bundle.json
// or index.json files. The output retains historical identities when newer revisions arrive.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { addProfileGraph, createProfileTable, profileManifest } from "./performanceProfiles.mjs";

const [destination, ...sources] = process.argv.slice(2);
assert(destination && sources.length, "Pass the output profile manifest and at least one bundle.json or index.json.");
let previous;
try { previous = JSON.parse(await readFile(destination, "utf8")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const table = createProfileTable(previous);
for (const source of sources) {
  const input = JSON.parse(await readFile(source, "utf8"));
  const index = input.index ?? input;
  assert(["momo-supercollider-studio", "momo-local-instrument-calibration"].includes(index.libraryId));
  for (const id of table.keys()) {
    const entry = index.entries.find(e => e.id === id);
    assert(entry, "Missing " + id + " in " + source);
    const compressed = input.files
      ? Buffer.from(input.files[entry.file], "base64")
      : await readFile(join(dirname(source), entry.file));
    assert.equal(createHash("sha256").update(compressed).digest("hex"), entry.sha256, entry.file);
    const graph = JSON.parse(gunzipSync(compressed));
    addProfileGraph(table, entry, graph);
  }
}
const result = profileManifest(table);
await writeFile(destination, JSON.stringify(result, null, 2) + "\n");
console.log(result.profiles.length + " performance profiles");
