// Build an offline package from a specific procedural release, keeping all of its original graphs.
// node authoring/package-locked-profiles.mjs <installed package> <new directory> <new version>
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const [original, target, version] = process.argv.slice(2);
assert(original && target && /^\d+\.\d+\.\d+(?:-[a-zA-Z\d.-]+)?$/.test(version ?? ""), "Pass the installed package, a new output directory and its version");
const bundle = JSON.parse(await readFile(join(original, "bundle.json"), "utf8"));
const metadata = JSON.parse(await readFile(join(original, "package.json"), "utf8"));
const data = await readFile(new URL("../performance-profiles.json", import.meta.url), "utf8");
const performanceProfiles = JSON.parse(data);
assert.equal(metadata.name, "@momo/supercollider-library");
assert.notEqual(version, metadata.version);
assert.equal(bundle.index.libraryId, performanceProfiles.libraryId);
assert.equal(bundle.index.audio.length, 0, "Expected the procedural release");
for (const profile of performanceProfiles.profiles) {
  const entry = bundle.index.entries.find(e => e.id === profile.entryId);
  assert(entry?.kind === "instrument" && profile.contentIds.includes(entry.contentId), "Unrecognized pinned definition " + profile.entryId);
}
await mkdir(target);
const put = (path, bytes) => writeFile(join(target, path), bytes, { flag: "wx" });
const outlined = { ...bundle, performanceProfiles };
await put("bundle.json", JSON.stringify(outlined) + "\n");
await put("performance-profiles.json", data);
await put("package.json", JSON.stringify({ ...metadata, version, files: ["bundle.json", "performance-profiles.json"] }, null, 2) + "\n");
await put("README.md", await readFile(join(original, "README.md")));
const reopened = JSON.parse(await readFile(join(target, "bundle.json"), "utf8"));
for (const key of ["index", "files", "labels"]) assert.deepEqual(reopened[key], bundle[key]);
assert.deepEqual(reopened.performanceProfiles, performanceProfiles);
console.log(reopened.index.entries.length + " original definitions and " + performanceProfiles.profiles.length + " performance profiles");
