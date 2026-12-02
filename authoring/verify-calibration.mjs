import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chordActions } from "./chordActions.mjs";

const [editorArgument, releasedDirectory, candidateDirectory] = process.argv.slice(2);
const editor = resolve(editorArgument);
const require = createRequire(join(editor, "package.json"));
const { createServer } = await import(pathToFileURL(require.resolve("vite")).href);
const server = await createServer({root:editor, configFile:false, logLevel:"error", optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false},appType:"custom"});
try {
  const modules = async name => server.ssrLoadModule("/src/" + name + ".ts");
  const { createRemoteLoader, parseRemoteIndex } = await modules("remoteLibrary");
  const { getPerformanceEditor, getInstrumentPads } = await modules("performanceEditors");
  const { getChordAction } = await modules("instrumentActions");
  const { prepareScEngine } = await modules("supercollider/runtime");
  const { prepareSoundFontEngine } = await modules("soundfont/runtime");
  const { renderProject, encodeWav } = await modules("engine");
  const { resourceProject } = await modules("soundResources");
  const { packProject, unpackProject } = await modules("resourcePackage");
  const { prepareProjectSamples } = await modules("prepareSamples");
  const { selectRegion } = await modules("instruments");
  await prepareScEngine(async () => Uint8Array.from(await readFile(join(editor,"node_modules/supersonic-scsynth-core/wasm/clockwork-scsynth.wasm"))).buffer);
  await prepareSoundFontEngine(async () => Uint8Array.from(await readFile(join(editor,"src/soundfont/fluidsynth-2.6.3.wasm"))).buffer);
  const sha256 = b => createHash("sha256").update(b).digest("hex");
  const view = async (path, domain) => {
    const origin = "https://" + domain + "/index.json";
    const bytes = await readFile(join(path, "index.json"));
    const index = parseRemoteIndex(JSON.parse(bytes), origin);
    const read = createRemoteLoader(index, origin, async url => new Response(await readFile(join(path, new URL(url).pathname.slice(1)))));
    return { index, read };
  };
  const published = await view(releasedDirectory, "release.invalid");
  const candidate = candidateDirectory && await view(candidateDirectory, "candidate.invalid");
  const counts = { entries:0, instruments:0, ordinary:0, actions:0, kits:0, pads:0, roundTrips:0, candidateIdentical:0, playableBoundaries:0 };
  const render = async project => {
    const rendered = renderProject(await prepareProjectSamples(project), 24000);
    assert(rendered.rms > .000005 && Number.isFinite(rendered.peak), "Inaudible or invalid output");
    return sha256(new Uint8Array(encodeWav(rendered)));
  };
  for (const e of published.index.entries) {
    const resource = await published.read(e, false);
    counts.entries++;
    if(e.kind !== "instrument") continue;
    counts.instruments++;
    const instrument = resource.payload.instrument;
    if(getPerformanceEditor(instrument).id === "drums"){
      const pads = getInstrumentPads(instrument);
      assert.equal(pads.length, 8); assert.deepEqual(pads.map(p => p.midi), [36,37,38,39,40,41,42,43]);
      for(const p of pads) assert(p.names?.en && /[\u3400-\u9fff]/.test(p.names?.zh));
      counts.kits++; counts.pads += pads.length;
    } else if (chordActions.has(e.id)) {
      assert.equal(getChordAction(instrument), chordActions.get(e.id)); counts.actions++;
    } else { assert.equal(getChordAction(instrument), undefined); counts.ordinary++; }
    for (const r of instrument.regions) {
      for (const key of [r.keyLow,r.keyHigh]) for (const vel of [r.velocityLow,r.velocityHigh]) {
        assert(selectRegion(instrument, {id:"qa", instrumentId:instrument.id, start:0, duration:.25, midi:key, velocity:vel, articulation:r.articulation}, 123, new Map()), e.id);
        counts.playableBoundaries++;
      }
    }
    const project = resourceProject(resource, true);
    const before = await render(project);
    const reopened = await unpackProject(await packProject(project));
    assert.equal(await render(reopened), before, e.id + " save/reopen WAV");
    counts.roundTrips++;
    if(candidate && !["sc-guzheng","sc-hand-drum-kit"].includes(e.id)) {
      const previous = candidate.index.entries.find(k => k.id === e.id);
      assert.equal(previous.contentId, e.contentId);
      const original = await candidate.read(previous, false);
      assert.equal(await render(resourceProject(original, true)), before, e.id + " source WAV");
      counts.candidateIdentical++;
    }
  }
  assert.equal(counts.entries,231); assert.equal(counts.instruments,63); assert.equal(counts.roundTrips,63);
  assert.equal(counts.actions,25); assert.equal(counts.ordinary,33); assert.equal(counts.pads,40);
  if(candidate) assert.equal(counts.candidateIdentical,62);
  console.log(JSON.stringify(counts));
} finally { await server.close(); }
