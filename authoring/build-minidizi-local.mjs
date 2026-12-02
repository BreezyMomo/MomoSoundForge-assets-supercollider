import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const [appArg, inputArg, baseSiteArg, destArg] = process.argv.slice(2);
if (!destArg) throw Error('Usage: node build-minidizi-local.mjs <app> <definitions-and-audio-dir> <fixed-base-site> <new-output-dir>');
const app = resolve(appArg), input = resolve(inputArg), baseSite = resolve(baseSiteArg), dest = resolve(destArg);
const require = createRequire(join(app, 'package.json'));
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const writeJson = (file, value) => writeFile(file, JSON.stringify(value) + '\n');
const hash = data => createHash('sha256').update(data).digest('hex');
const ids = ['bass','tenor1','tenor2','treble1','treble2','xiao'].map(s => 'sc-minidizi-' + s);
const bundle = await json(require.resolve('@momo/supercollider-library/bundle.json'));
const baseIndex = await readFile(join(baseSite, 'index.json'));
if (hash(baseIndex) !== '48c2be94f8a1fc67616dcf5b1208f3e35bf607faa7aa1b133f1f21bb356ab3f9' ||
    JSON.stringify(JSON.parse(baseIndex)) !== JSON.stringify(bundle.index))
  throw Error('Expected installed 1.2.1 instrument library and its published 2026.12.02-2 audio distribution');
const mapping = await json(join(input, 'mapping.json'));
const entries = new Map(mapping.entries.map(row => [row.id, row]));
if (entries.size !== ids.length || ids.some(id => !entries.has(id))) throw Error('Expected six MiniDiZi presets');
async function readAsset(asset) {
  const ref = asset?.reference;
  if (!ref || !/^audio-[0-9a-f]{64}$/.test(ref.audioId)) throw Error('Missing MSA1 audio reference');
  return readFile(join(input, 'audio', ref.audioId + '.msa'));
}
function waveform(bytes, ref) {
  const frames = Math.min(ref.frames, Math.round(ref.sampleRate * 1.5));
  return Array.from({length:48}, (_, i) => {
    let peak = 0;
    const start = Math.floor(i * frames / 48), end = Math.floor((i + 1) * frames / 48);
    for (let channel = 0; channel < ref.channelCount; channel++)
      for (let frame = start; frame < end; frame++)
        peak = Math.max(peak, Math.abs(bytes.readFloatLE(16 + 4 * (channel * ref.frames + frame))));
    return Number(Math.min(1, peak).toFixed(4));
  });
}
const server = await createServer({root:app, configFile:false, logLevel:'error', optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true}, appType:'custom'});
try {
  const {sealResource, openResourceGraph} = await server.ssrLoadModule('/src/resourceGraph.ts');
  const {parseRemoteIndex} = await server.ssrLoadModule('/src/remoteLibrary.ts');
  const {audioReference} = await server.ssrLoadModule('/src/sharedAudio.ts');
  const staging = dest + '.building-' + process.pid;
  await mkdir(staging);
  const site = join(staging, 'site');
  await cp(baseSite, site, {recursive:true});
  const rights = await json(join(site, 'entry-rights.json'));
  await cp(join(input, 'licenses', 'MiniDiZi.txt'), join(site, 'licenses', 'MiniDiZi-EULA.txt'));
  const knownAudio = new Map(bundle.index.audio.map(a => [a.audioId, a]));
  const baseDizi = bundle.index.entries.find(e => e.id === 'sc-bamboo-dizi');
  const summary = [];
  for (const id of ids) {
    const {names} = entries.get(id);
    if (!names?.en || !names?.zh) throw Error('Missing localized names for ' + id);
    const definition = await json(join(input, 'definitions', id + '.json'));
    const instrument = definition.instrument;
    if (instrument.id !== id || !instrument.source || !instrument.license || definition.schema !== 'momo.instrument/v1')
      throw Error('Missing identity or provenance for ' + id);
    if (instrument.performance && (instrument.performance.kind !== 'pitch' || instrument.performance.settings?.chordAction))
      throw Error('Expected a pitched melody instrument: ' + id);
    const middle = Math.round((instrument.keyRange.low + instrument.keyRange.high) / 2);
    const sample = instrument.regions.find(r => r.keyLow <= middle && r.keyHigh >= middle && r.velocityLow <= 90 && r.velocityHigh >= 90);
    if (!sample) throw Error('Missing middle register for ' + id);
    const asset = definition.assets[sample.assetId];
    const preview = waveform(await readAsset(asset), asset.reference);
    const resource = {schema:'momo.sound-resource/v1', id, version:1, name:names.zh, kind:'instrument',
      category:baseDizi.category, description:instrument.source, preview, payload:definition};
    const written = new Set();
    const graph = await sealResource(resource, async (ref, bytes) => {
      const {audioId} = ref;
      if (!knownAudio.has(audioId)) {
        const packed = gzipSync(bytes, {level:6});
        const file = 'audio/' + audioId + '.pcm.gz';
        const descriptor = {...ref, format:'pcm', file, bytes:packed.length, decodedBytes:bytes.length, sha256:hash(packed)};
        await writeFile(join(site, file), packed);
        knownAudio.set(audioId, descriptor);
        bundle.index.audio.push(descriptor);
      }
      written.add(audioId);
    }, async asset => {
      const ref = asset.reference;
      if (!ref || !/^audio-[0-9a-f]{64}$/.test(ref.audioId)) throw Error('Invalid referenced recording in ' + id);
      const bytes = await readAsset(asset);
      const truth = await audioReference(bytes);
      if (['audioId','frames','sampleRate','channelCount'].some(k => ref[k] !== truth[k])) throw Error('Recording mismatch: ' + ref.audioId);
      return bytes;
    });
    const reopened = await openResourceGraph(graph);
    if (reopened.resource.id !== id || reopened.audio.size !== written.size ||
        Object.keys(definition.assets).length === 0 || [...reopened.audio.keys()].some(key => !written.has(key)))
      throw Error('Incomplete sealed instrument: ' + id);
    const raw = Buffer.from(JSON.stringify(graph));
    const packed = gzipSync(raw, {level:6});
    const file = 'graphs/' + id + '.json.gz';
    await writeFile(join(site, file), packed);
    bundle.files[file] = packed.toString('base64');
    bundle.labels[id] = {role:'instrument', family:bundle.labels[baseDizi.id].family, controls:[], englishControls:[]};
    bundle.index.entries.push({id, contentId:graph.root, name:names.zh, names, kind:'instrument',
      generation:'recording', category:resource.category, description:resource.description, preview,
      file, bytes:packed.length, decodedBytes:raw.length, sha256:hash(packed)});
    rights[id] = {source:instrument.source, license:instrument.license, licenseFile:'licenses/MiniDiZi-EULA.txt',
      redistribution:'Original publisher license; no sample-library redistribution grant.'};
    summary.push({id,names,contentId:graph.root,range:instrument.keyRange,regions:instrument.regions.length,audio:written.size});
  }
  for (const file of [...bundle.index.entries, ...bundle.index.audio]) {
    const bytes = await readFile(join(site, file.file));
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256)
      throw Error('Missing or corrupt dependency in complete distribution: ' + file.file);
    if (file.kind && bundle.files[file.file] !== bytes.toString('base64'))
      throw Error('Installed definition and distribution graph differ: ' + file.file);
    // Gzip is the library's own checked transfer format. A .gz URL makes some
    // static servers add Content-Encoding, and Fetch then strips that layer.
    const previous = file.file;
    if (!previous.endsWith('.gz')) throw Error('Unexpected compressed library path: ' + previous);
    file.file = previous.slice(0, -3) + '.bin';
    await rename(join(site, previous), join(site, file.file));
    if (file.kind) {
      bundle.files[file.file] = bundle.files[previous];
      delete bundle.files[previous];
    }
  }
  // Retire the original listing after archiving its verified graph and audio.
  // Saved projects and prior versions can still resolve the same immutable content.
  bundle.index.entries = bundle.index.entries.filter(entry => entry.id !== baseDizi.id);
  delete bundle.labels[baseDizi.id];
  parseRemoteIndex(bundle.index, 'http://127.0.0.1:5180/__instrument_library/index.json');
  await writeJson(join(site, 'index.json'), bundle.index);
  await writeJson(join(site, 'entry-rights.json'), rights);
  const credits = join(site, 'credits.html');
  const originalCredits = await readFile(credits,'utf8');
  const anchors = ids.map(id => '<span id="' + id + '"></span>').join('');
  await writeFile(credits, originalCredits.replace('</html>', '<section>' + anchors + '<h2>Kong Audio MiniDiZi</h2><p>低音笛、中音笛 1/2、高音笛 1/2、箫。六款音色来自 Kong Audio MiniDiZi 原厂预设。</p><p><a href="licenses/MiniDiZi-EULA.txt">MINI DIZI License Agreement</a></p></section></html>'));
  await writeJson(join(staging, 'bundle.json'), bundle);
  await writeJson(join(staging, 'verification.json'), {base:'2026.12.02-2',instruments:bundle.index.entries.filter(e=>e.kind==='instrument').length,audio:knownAudio.size,entries:summary});
  await rename(staging, dest);
  console.log(JSON.stringify({dest,entries:bundle.index.entries.length,audio:knownAudio.size,verified:summary}, null, 2));
} finally {
  await server.close();
}
