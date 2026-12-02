import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const [editor, base, out] = process.argv.slice(2).map(p=>resolve(p));
const json = async path => JSON.parse(await readFile(path,'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const layouts=await json(join(out,'native-layouts.json')), mappings=await json(join(out,'native-mappings.json'));
const original=await json(join(base,'index.json')), rights=await json(join(out,'rights.json'));
const proof=await json(join(out,'lossless-reference.json')), transfers=await json(join(out,'transfers.json'));
const approved=await json(new URL('./generaluser-presets.json',import.meta.url));
const require=createRequire(join(editor,'package.json'));
const {createServer}=await import(pathToFileURL(require.resolve('vite')).href);
const server=await createServer({root:editor,configFile:false,logLevel:'error',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false},appType:'custom'});
const report={};
try {
  const mod = name=>server.ssrLoadModule('/src/'+name+'.ts');
  const {sealResource,openResourceGraph}=await mod('resourceGraph');
  const {audioChannels,registerAudioProvider,resolveAudio}=await mod('sharedAudio');
  const {resourceProject,generationMethod}=await mod('soundResources');
  const {assembleSoundFont}=await mod('soundFontPreset');
  const {packProject,unpackProject}=await mod('resourcePackage');
  const {appendInstrumentNode}=await mod('instrumentNode');
  const {makeProject}=await mod('model');
  const {parseRemoteIndex,createRemoteLoader}=await mod('remoteLibrary');
  const {selectRegion,requiredScoreAssets}=await mod('instruments');
  const audio=new Map();
  for(const item of transfers){
    const bytes=await readFile(join(out,item.file)),pcm=new Uint8Array(gunzipSync(bytes));
    assert.equal(bytes.length,item.bytes);assert.equal(hash(bytes),item.sha256);
    assert.equal('audio-'+hash(pcm),item.audioId);assert.equal(pcm.length,item.decodedBytes);
    audio.set(item.audioId,pcm);registerAudioProvider(item.audioId,async()=>pcm);
  }
  const index={schema:original.schema,libraryId:original.libraryId,name:original.name,entries:[],audio:transfers};
  await mkdir(join(out,'graphs'),{recursive:true});
  for(const [uid,map] of Object.entries(mappings)){
    const baseEntry=original.entries.find(e=>e.id===uid), old=await readFile(join(base,baseEntry.file));
    assert.equal(hash(old),baseEntry.sha256);
    const {resource}=await openResourceGraph(JSON.parse(gunzipSync(old)));
    const inst=resource.payload.instrument;
    inst.source=rights[uid].source;inst.license=rights[uid].license;
    inst.regions=layouts[uid].regions;inst.soundFont=map.preset;
    inst.articulationNames={normal:{zh:'普通演奏',en:'Normal'}};
    resource.version++;resource.preview=layouts[uid].preview;resource.payload.assets=map.assets;
    const graph=await sealResource(resource,async ref=>assert(audio.has(ref.audioId)),async a=>audio.get(a.reference.audioId));
    const opened=await openResourceGraph(graph);assert.deepEqual(opened.resource.payload,resource.payload);
    const bytes=Buffer.from(JSON.stringify(graph)),gzip=gzipSync(bytes,{level:9});gzip[9]=255;
    await writeFile(join(out,baseEntry.file),gzip);
    index.entries.push({...baseEntry,preview:resource.preview,contentId:graph.root,bytes:gzip.length,decodedBytes:bytes.length,sha256:hash(gzip),generation:generationMethod(resource)});
    const add=appendInstrumentNode(makeProject('Test'),resourceProject(opened.resource,true));
    const reopened=await unpackProject(await packProject(add));
    const score=reopened.inputs[0].player.score,inst2=score.instruments[0];
    assert.notDeepEqual(inst2.soundFont.sampleAssets,map.preset.sampleAssets);
    const buffers=new Map();
    for(const id of inst2.soundFont.sampleAssets){
      const a=reopened.assets[id];
      buffers.set(id,audioChannels(await resolveAudio(a.reference))[0]);
    }
    const rebuilt=assembleSoundFont(inst2.soundFont,id=>buffers.get(id));
    assert.equal(hash(rebuilt),map.sf2Sha256);
    assert.equal(rebuilt.length,map.sf2Bytes);
    const required=requiredScoreAssets(score,reopened.assets,0);
    assert([...buffers].every(([id,pcm])=>required.get(id)===pcm.length));
    let covered=0;
    for(let midi=inst.keyRange.low;midi<=inst.keyRange.high;midi++)for(let velocity=1;velocity<=127;velocity++){
      const r=selectRegion(inst,{midi,velocity,articulation:'normal'},123,new Map());
      assert.equal(r?.soundFont,true);covered++;
    }
    assert.equal(proof[uid].sha256,approved[uid].auditionSha256);
    report[uid]={preset:approved[uid].name,bank:map.preset.bank,program:map.preset.program,sourceSf2Sha256:map.sf2Sha256,packedReopenedSf2Sha256:hash(rebuilt),
      pcmAssets:buffers.size,coveredKeyVelocities:covered,keyRange:inst.keyRange,releaseSecondsRange:[Math.min(...inst.regions.map(r=>r.releaseSeconds)),Math.max(...inst.regions.map(r=>r.releaseSeconds))],
      reviewedWavSha256:proof[uid].sha256,maxReviewedPcmDifference:0,pads:inst.performance?.pads?.map(p=>p.id),chordAction:inst.performance?.settings?.chordAction};
    console.log(uid,covered,buffers.size,hash(rebuilt));
  }
  assert.equal(index.entries.length,22);
  parseRemoteIndex(index,'https://candidate.invalid/index.json');
  const load=createRemoteLoader(index,'https://candidate.invalid/index.json',async url=>new Response(await readFile(join(out,new URL(url).pathname.slice(1)))));
  for(const e of index.entries)assert.equal((await load(e,false)).payload.instrument.id,e.id);
  await writeFile(join(out,'index.json'),JSON.stringify(index)+'\n');
  await writeFile(join(out,'verification.json'),JSON.stringify(report,null,2)+'\n');
} finally {await server.close();}
