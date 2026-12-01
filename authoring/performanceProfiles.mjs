import assert from "node:assert/strict";
import { chordActions } from "./chordActions.mjs";

const schema = "momo.instrument-performance-profiles/v1";
const libraryId = "momo-supercollider-studio";
const fields = ["instrumentIds", "voiceIds", "contentIds"];

export function createProfileTable(previous) {
  if (previous) assert(previous.schema === schema && previous.libraryId === libraryId, "Unexpected profile schema or library");
  const history = new Map(previous?.profiles.map(p => [p.entryId, p]));
  return new Map(Array.from(chordActions, ([entryId, chordAction]) => {
    const old = history.get(entryId);
    const row = { entryId, chordAction };
    for (const key of fields) row[key] = new Set(old?.[key] ?? []);
    return [entryId, row];
  }));
}

export function addProfileGraph(table, entry, graph) {
  const row = table.get(entry.id);
  if (!row) return;
  assert(entry.kind === "instrument" && entry.contentId === graph.root && graph.entry.id === entry.id, entry.id);
  const instrumentId = graph.annotations["/instrument"]?.id;
  assert(typeof instrumentId === "string" && instrumentId.length > 0, "Missing instrument ID for " + entry.id);
  row.instrumentIds.add(instrumentId);
  row.contentIds.add(graph.root);
  for (const [path, annotation] of Object.entries(graph.annotations)) {
    if (/^\/instrument\/regions\/\d+\/synth$/.test(path) && annotation.id) row.voiceIds.add(annotation.id);
  }
}

export function profileManifest(table) {
  const owners = new Map();
  const profiles = Array.from(table.values(), row => {
    const output = { entryId: row.entryId, chordAction: row.chordAction };
    for (const key of fields) {
      output[key] = [...row[key]].sort();
      assert(output[key].length || key === "voiceIds", "Missing " + key + " for " + row.entryId);
      for (const value of output[key]) {
        const owner = owners.get(value);
        assert(owner === undefined || owner === row.entryId, "Shared instrument alias " + value);
        owners.set(value, row.entryId);
      }
    }
    return output;
  });
  return { schema, libraryId, profiles };
}
