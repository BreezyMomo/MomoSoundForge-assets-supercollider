import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

const directory = resolve(process.argv[2]);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const indexPath = join(directory, 'index.json');
assert.ok((await stat(indexPath)).size <= 8 * 1024 ** 2, 'Index exceeds format budget');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
assert.equal(index.schema, 'momo.remote-sound-library/v1');
assert.ok(typeof index.libraryId === 'string' && index.libraryId.length > 0);
assert.ok(Array.isArray(index.entries) && index.entries.length > 0 && index.entries.length <= 5000);
assert.ok(Array.isArray(index.audio) && index.audio.length <= 4096);

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
}

const paths = new Set();
async function checkedFile(item, pattern, limit) {
  assert.match(item.file, pattern);
  assert.ok(!paths.has(item.file), 'Duplicate index path ' + item.file);
  paths.add(item.file);
  assert.match(item.sha256, /^[a-f0-9]{64}$/);
  const filename = join(directory, item.file);
  for (const size of [item.bytes, item.decodedBytes]) {
    assert.ok(Number.isSafeInteger(size) && size > 0 && size <= limit, 'Invalid length for ' + item.file);
  }
  assert.equal((await stat(filename)).size, item.bytes, item.file);
  const bytes = await readFile(filename);
  assert.equal(sha256(bytes), item.sha256, item.file);
  const decoded = gunzipSync(bytes, { maxOutputLength: item.decodedBytes });
  assert.equal(decoded.length, item.decodedBytes, item.file);
  return decoded;
}

const audio = new Map();
for (const item of index.audio) {
  assert.equal(item.schema, 'momo.audio-reference/v1');
  assert.equal(item.format, 'pcm');
  assert.match(item.audioId, /^audio-[a-f0-9]{64}$/);
  assert.ok(['.pcm.gz', '.pcm.bin'].some(ext => item.file === 'audio/' + item.audioId + ext));
  assert.ok(!audio.has(item.audioId), 'Duplicate audio ID ' + item.audioId);
  const bytes = await checkedFile(item, /^audio\/audio-[a-f0-9]{64}\.pcm\.(?:gz|bin)$/, 48 * 1024 ** 2);
  assert.equal('audio-' + sha256(bytes), item.audioId);
  assert.equal(bytes.toString('ascii', 0, 4), 'MSA1');
  assert.ok(item.sampleRate >= 8000 && item.sampleRate <= 192000 && [1, 2].includes(item.channelCount));
  assert.ok(item.frames >= 1 && item.frames <= 5760000);
  assert.equal(bytes.length, 16 + item.frames * item.channelCount * 4);
  assert.equal(bytes.readUInt32LE(4), item.sampleRate);
  assert.equal(bytes.readUInt32LE(8), item.channelCount);
  assert.equal(bytes.readUInt32LE(12), item.frames);
  audio.set(item.audioId, item);
}

const entryIds = new Set();
const usedAudio = new Set();
let archived = [];
try {
  const archive = JSON.parse(await readFile(join(directory, 'retained-graphs.json'), 'utf8'));
  assert.equal(archive.schema, 'momo.retained-library-graphs/v1');
  assert.ok(Array.isArray(archive.entries) && archive.entries.length <= 5000);
  archived = archive.entries;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
for (const item of [...index.entries, ...archived]) {
  assert.match(item.id, /^[a-zA-Z0-9_-]+$/);
  assert.ok(!entryIds.has(item.id), 'Duplicate entry ID ' + item.id);
  entryIds.add(item.id);
  const decoded = await checkedFile(item, /^graphs\/[a-zA-Z0-9_.-]+\.json\.(?:gz|bin)$/, 16 * 1024 ** 2);
  const graph = JSON.parse(decoded);
  assert.equal(graph.schema, 'momo.resource-graph/v1');
  assert.equal(graph.renderContract, 'momo.engine/1');
  assert.equal(graph.entry.id, item.id);
  assert.equal(graph.entry.kind, item.kind);
  assert.equal(graph.root, item.contentId);
  const visited = new Set();
  const ancestors = new Set();
  function visit(element) {
    if (Array.isArray(element)) return element.forEach(visit);
    if (element === null || typeof element !== 'object') return;
    assert.deepEqual(Object.keys(element), ['$ref']);
    const id = element.$ref;
    assert.ok(!ancestors.has(id), 'Cyclic graph reference ' + id);
    if (visited.has(id)) return;
    const object = graph.objects[id];
    assert.ok(object, 'Unresolved graph reference ' + id);
    assert.ok(['node', 'instrument', 'synth'].includes(object.kind));
    assert.equal(object.kind + '-' + sha256(canonical(object)), id);
    const value = object.value;
    assert.notEqual(value.schema, 'momo.builtin-sample/v1', 'Unexpected external sample in ' + item.id);
    if (value.schema === 'momo.audio-reference/v1') {
      const sample = audio.get(value.audioId);
      assert.ok(sample, 'Missing audio dependency ' + value.audioId);
      for (const key of ['sampleRate', 'channelCount', 'frames']) assert.equal(value[key], sample[key], value.audioId);
      usedAudio.add(value.audioId);
    }
    ancestors.add(id);
    Object.values(value).forEach(visit);
    ancestors.delete(id);
    visited.add(id);
  }
  visit({ $ref: graph.root });
  assert.equal(visited.size, Object.keys(graph.objects).length, 'Unreachable graph objects in ' + item.id);
}
assert.equal(usedAudio.size, audio.size, 'Unreferenced recordings in library');
console.log('Verified %d active resource graphs, %d archived graphs and %d content-addressed recordings', index.entries.length, archived.length, audio.size);
