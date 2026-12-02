import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { addProfileGraph, createProfileTable, profileManifest } from './performanceProfiles.mjs';
import { unlistedInstrumentIds } from './catalog.mjs';

// Inputs are the extracted prior fixed release and two independently verified, playable libraries.
const [baseDir, priorBundle, gsDir, specialDir, out, version] = process.argv.slice(2);
assert(baseDir && priorBundle && gsDir && specialDir && out && /^\d{4}\.\d{2}\.\d{2}-\d+$/.test(version),
  'Expected baseline directory, baseline bundle, GeneralUser directory, special directory, fresh output directory and release version');
const source = dirname(dirname(fileURLToPath(import.meta.url)));
const read = async p => JSON.parse(await readFile(p, 'utf8'));
const write = (p, value, pretty = false) => writeFile(p, JSON.stringify(value, null, pretty ? 2 : undefined) + '\n');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const base = await read(join(baseDir, 'index.json'));
const bundle = await read(priorBundle);
const choices = await read(join(source, 'authoring/tone-choices-20261202.json'));
assert(isDeepStrictEqual(base, bundle.index), 'Supply the matching fixed baseline bundle');
const previousRights = await read(join(baseDir, 'entry-rights.json'));
const previousSources = await read(join(baseDir, 'sample-provenance.json'));
const profiles = createProfileTable(bundle.performanceProfiles);
const replacements = new Map();
const audioLocations = new Map();
const previousById = new Map(base.entries.map(e => [e.id, e]));
const officialBase = 'https://breezymomo.github.io/MomoSoundForge-assets-supercollider/' + version + '/';
const stages = [
  { directory: gsDir, name: 'generaluser', expected: choices.generaluser },
  { directory: specialDir, name: 'special', expected: choices['round-candidate'] },
];
function rememberAudio(index, directory) {
  for (const transfer of index.audio) {
    const existing = audioLocations.get(transfer.audioId);
    if (existing) {
      for (const k of ['sampleRate', 'channelCount', 'frames', 'decodedBytes'])
        assert.equal(existing.transfer[k], transfer[k], transfer.audioId);
    } else audioLocations.set(transfer.audioId, { directory, transfer });
  }
}
rememberAudio(base, baseDir);
await mkdir(out);
await mkdir(join(out, 'graphs'));
await mkdir(join(out, 'audio'));
for (const stage of stages) {
  const subset = await read(join(stage.directory, 'index.json'));
  assert.deepEqual(subset.entries.map(e => e.id).sort(), [...stage.expected].sort(), stage.name + ' decisions');
  const rights = await read(join(stage.directory, 'rights.json'));
  await copyFile(join(stage.directory, 'provenance.json'), join(out, stage.name + '-provenance.json'));
  if (stage.name === 'generaluser') {
    await copyFile(join(source, 'authoring/generaluser-presentation-gains.json'), join(out, 'presentation-gains.json'));
    await copyFile(join(source, 'authoring/verified-presentation-levels.json'), join(out, 'presentation-levels.json'));
  }
  const labelFile = await readFile(join(stage.directory, 'labels.json'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  });
  const labels = JSON.parse(labelFile);
  rememberAudio(subset, stage.directory);
  for (const entry of subset.entries) {
    assert(entry.kind === 'instrument' && !replacements.has(entry.id));
    const previous = previousById.get(entry.id);
    assert(previous && previous.contentId !== entry.contentId, 'Unchanged replacement ' + entry.id);
    assert(rights[entry.id]?.source && rights[entry.id]?.license, 'Missing rights for ' + entry.id);
    replacements.set(entry.id, { entry, directory: stage.directory, rights: rights[entry.id],
      label: labels[entry.id], name: stage.name });
  }
}
const entries = [], labels = {}, files = {}, used = new Set(), rights = {}, inherited = {};
const index = { ...base, entries, audio: [] };
const retained = new Set(choices.keep);
const inheritedFiles = new Set();
for (const old of base.entries) {
  if (unlistedInstrumentIds.has(old.id)) continue;
  const replacement = replacements.get(old.id);
  const entry = replacement ? { ...old, ...replacement.entry, name: old.name, names: old.names, category: old.category } : old;
  assert.equal(entry.file, 'graphs/' + entry.id + '.json.gz');
  const compressed = await readFile(join(replacement?.directory ?? baseDir, entry.file));
  assert.equal(sha(compressed), entry.sha256);
  const graph = JSON.parse(gunzipSync(compressed));
  assert.equal(graph.root, entry.contentId);
  const ids = new Set(Object.values(graph.objects).filter(n => n.value.schema === 'momo.audio-reference/v1').map(n => n.value.audioId));
  for (const id of ids) used.add(id);
  if (entry.kind === 'instrument') {
    assert(replacement || retained.has(old.id), 'Undecided instrument ' + old.id);
    addProfileGraph(profiles, entry, graph);
    const notice = replacement?.rights ?? previousRights[entry.id];
    rights[entry.id] = { ...notice, name: old.name, names: old.names, uniquePCMCount: ids.size,
      choice: replacement?.name ?? 'keep', contentId: entry.contentId };
    inherited[entry.id] = (previousSources.recordings[entry.id] ?? []).filter(r => ids.has(r.audioId));
    for (const record of inherited[entry.id]) for (const path of record.files ?? []) inheritedFiles.add(path);
  }
  await writeFile(join(out, entry.file), compressed);
  entries.push(entry);
  files[entry.file] = compressed.toString('base64');
  labels[entry.id] = { ...bundle.labels[entry.id], ...replacement?.label };
  if (replacement && !replacement.label && entry.generation === 'recording') {
    labels[entry.id].controls = []; labels[entry.id].englishControls = [];
  }
}
assert.equal(entries.length, 231);
assert.equal(entries.filter(e => e.kind === 'instrument').length, 63);
assert.equal(replacements.size, 30);
for (const id of used) {
  const found = audioLocations.get(id);
  assert(found, 'Missing recording ' + id);
  const { directory, transfer } = found;
  assert.equal(transfer.file, 'audio/' + id + '.pcm.gz');
  const bytes = await readFile(join(directory, transfer.file));
  assert.equal(bytes.length, transfer.bytes);
  assert.equal(sha(bytes), transfer.sha256);
  assert.equal('audio-' + sha(gunzipSync(bytes)), id);
  await writeFile(join(out, transfer.file), bytes);
  index.audio.push(transfer);
}
const performanceProfiles = profileManifest(profiles);
await write(join(out, 'index.json'), index);
await write(join(out, 'performance-profiles.json'), performanceProfiles, true);
await write(join(dirname(out), 'release-bundle.json'), { index, labels, files, performanceProfiles, audioBase: officialBase });
await write(join(out, 'entry-rights.json'), rights, true);
const originalFiles = Object.fromEntries(Object.entries(previousSources.originalFiles).filter(([k]) => inheritedFiles.has(k)));
const sourceIds = new Set(Object.values(originalFiles).map(f => f.sourceId));
const sources = Object.fromEntries(Object.entries(previousSources.sources).filter(([k]) => sourceIds.has(k)));
await write(join(out, 'sample-provenance.json'), { version, sources, originalFiles, recordings: inherited,
  additionalMappings: { generaluser: 'generaluser-provenance.json', special: 'special-provenance.json' } }, true);
await copyFile(join(baseDir, 'procedural-provenance.json'), join(out, 'procedural-provenance.json'));
await cp(join(source, 'licenses'), join(out, 'licenses'), { recursive: true });
const provenance = { libraryId: base.libraryId, version, instruments: 63, synthesizedEffects: 168,
  mixedInstruments: entries.filter(e => e.kind === 'instrument' && e.generation === 'mixed').length,
  audioDependencies: used.size, attributions: 'ATTRIBUTIONS.md', entryRights: 'entry-rights.json',
  sampleProvenance: 'sample-provenance.json', proceduralSources: 'procedural-provenance.json',
  decisions: { keep: 33, generaluser: 22, special: 8 }, baseline: bundle.audioBase };
await write(join(out, 'provenance.json'), provenance, true);
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const rows = Object.entries(rights).map(([id, row]) => ({...row, id}));
const title = 'MomoSoundForge · 63 件乐器的音源与许可';
const intro = '音库 ' + version + '。以下列出每件乐器的出处、许可与制作方式。部分录音仅限非商业使用。';
const info = x => [x.source, x.license, x.modifications].filter(Boolean).map(s => s.trim());
const links = ['entry-rights.json','sample-provenance.json','generaluser-provenance.json','special-provenance.json'];
const linkName = ['逐件许可','沿用录音的来源和哈希','GeneralUser GS 的预设与映射','其他候选的录音与映射'];
const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
  title + '</title><style>body{max-width:54rem;margin:2rem auto;padding:0 1rem;font:1rem/1.65 system-ui;color:#202a2a}section{border-top:1px solid #ccd5d3;overflow-wrap:anywhere}h2{font-size:1.2rem}p{margin:.6rem 0}a{color:#075b45}</style><h1>' +
  title + '</h1><p>' + esc(intro) + '</p><p>' + links.map((v,i) => '<a href="'+v+'">'+linkName[i]+'</a>').join(' · ') + '</p>' +
  rows.map(x => '<section id="'+esc(x.id)+'"><h2>'+esc(x.name)+' / '+esc(x.names.en)+'</h2>'+info(x).map(t=>'<p>'+esc(t)+'</p>').join('')+
    (x.sourceUrl ? '<p><a href="'+esc(x.sourceUrl)+'">作者的音源页面</a></p>' : '')+'</section>').join('\n') + '</html>\n';
await writeFile(join(out, 'credits.html'), html);
const md = '# '+title+'\n\n'+intro+'\n\n'+links.map((v,i) => '['+linkName[i]+']('+v+')').join(' · ')+'\n\n'+
  rows.map(x=>'## '+x.name+' / '+x.names.en+'\n\n'+info(x).join('\n\n')).join('\n\n')+'\n';
await writeFile(join(out, 'ATTRIBUTIONS.md'), md);
console.log(JSON.stringify(provenance));
