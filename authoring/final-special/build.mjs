import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile, writeFile, mkdir,stat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {gzipSync,gunzipSync} from "node:zlib";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";

const [editorPath,basePath,preparedPath,diziFile,outputPath,guzhengPath]=process.argv.slice(2);
assert(outputPath,"Pass editor, base site, prepared voice materials, verified dizi project, and overlay directory.");
const editor=resolve(editorPath), output=resolve(outputPath);
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const base=await json(join(basePath,'index.json')), materials=await json(join(preparedPath,'voices.json'));
const baseRights=await json(new URL('./preserved-drum-credits.json',import.meta.url));
const load=createRequire(join(editor,'package.json'));
const {createServer}=await import(pathToFileURL(load.resolve('vite')).href);
const server=await createServer({root:editor,configFile:false,logLevel:'error',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false},appType:'custom'});
const mod=key=>server.ssrLoadModule('/src/'+key+'.ts');
const {parseRemoteIndex,createRemoteLoader}=await mod('remoteLibrary');
const {sealResource,openResourceGraph}=await mod('resourceGraph');
const {unpackProject}=await mod('resourcePackage');
const {audioReference,readAudio,registerAudioProvider}=await mod('sharedAudio');
const {generationMethod,resourceProject}=await mod('soundResources');
const {authoredSynth}=await mod('synthesizers');
const {prepareProjectSamples}=await mod('prepareSamples');
const {prepareScEngine}=await mod('supercollider/runtime');
const {renderProject}=await mod('engine');
const uri='https://release.invalid/index.json',index=parseRemoteIndex(base,uri);
const get=createRemoteLoader(index,uri, async u=>new Response(await readFile(join(basePath,new URL(u).pathname.slice(1)))));
const audio=new Map(),rights={},provenance={},entries=[],newAudio=new Map();
const levels=await json(new URL('./review-levels.json',import.meta.url));
const sources={
  'bamboo-dizi':['Xavier Serra / CompMusic, dizi.wav, Beijing Central Conservatory of Music concert (2012). Single flute in all three registers.','https://freesound.org/people/xserra/sounds/162092/','CC-BY-4.0','Three individual note excerpts, playable pitch mapping and verified sustain loops, including the approved high register.'],
  'taiko-kit':['RWC Instruments Database, Masataka Goto, Stefan Balke, Meinard Müller; PEARL Nagado Daiko, 401NDNO3.','https://doi.org/10.5281/zenodo.17170844','CC-BY-NC-4.0','Middle drumhead (MIDI 37): three independently struck velocities. Other seven pads retain their calibrated voices.'],
  'orchestral-percussion-kit':['Versilian Community Sample Library, OldSnare; Sam Gossner / contributors.','https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e','CC0-1.0','Snare (MIDI 37): six complete samples; two alternating recordings at each of three velocities. Other seven pads retain their calibrated voices.'],
  'chiptune-drum-kit':['Momo Sound Forge; original NES noise channel synthesis.','https://www.nesdev.org/wiki/APU_Noise','Project synthesis','Closed hat (MIDI 40): four generated strokes of a 15-bit NTSC LFSR and a stepped decay envelope. Other seven pads retain their existing synthesis.'],
  'triangle-keys':['Momo Sound Forge; original NES triangle sequencer synthesis.','https://www.nesdev.org/wiki/APU_Triangle','Project synthesis','The approved 32-step 16-level algorithm rendered per key at four times the sample rate. Phase-aligned sustain loops allow arbitrary held notes.'],
  'glide-whistle':['Momo Sound Forge; original sine oscillator following the G-Funk Whistle Lead method.','https://patchpad.uk/patch/g-funk-whistle-lead/','Project synthesis','Editable SynthDef; 35 ms exponential pitch glide between adjacent notes, delayed 5.7 Hz vibrato.'],
  'rhythmic-gate-keys':['Momo Sound Forge; original three-oscillator stereo saw voice.','https://github.com/BreezyMomo/MomoSoundForge-assets-supercollider','Project synthesis','Editable SynthDef; three saw oscillators at -10/0/+9 cents with stereo panning and a 650 ms filter opening.'],
  'guzheng':['Dichucheng Li et al., GZ_IsoTech; real recording subset, CCMUSIC Database.','https://huggingface.co/datasets/ccmusic-database/GZ_IsoTech','CC-BY-NC-ND-4.0','Unmodified real-world single-note recordings, attributed original hashes. Instrument mappings and read-only playback gestures are separate; sharing only includes original audio plus the mapping. The default voice gain matches the approved web audition (+8.08 dB relative to the original dry take).']
};
const licenseUrl={'CC-BY-4.0':'https://creativecommons.org/licenses/by/4.0/','CC-BY-NC-4.0':'https://creativecommons.org/licenses/by-nc/4.0/','CC0-1.0':'https://creativecommons.org/publicdomain/zero/1.0/','CC-BY-NC-ND-4.0':'https://creativecommons.org/licenses/by-nc-nd/4.0/'};
const slugList=Object.keys(sources).filter(k=>k!=='guzheng'||guzhengPath);
await prepareScEngine(async()=>Uint8Array.from(await readFile(join(editor,'node_modules/supersonic-scsynth-core/wasm/clockwork-scsynth.wasm'))).buffer);
await mkdir(join(output,'audio'),{recursive:true});await mkdir(join(output,'graphs'),{recursive:true});
const region=(asset,key,vel=[1,127],rr=0)=>({id:asset,assetId:asset,rootMidi:key,keyLow:key,keyHigh:key,
  velocityLow:vel[0],velocityHigh:vel[1],articulation:'normal',roundRobin:rr,tuneCents:0,gainDb:0,
  releaseSeconds:0.12,envelope:{attack:0,decay:0,sustain:1}});
async function inputAsset(assets,id,bytes,info) {
  const reference=await audioReference(bytes);
  if(info.audioId) assert.equal(reference.audioId,info.audioId);
  newAudio.set(reference.audioId,bytes); registerAudioProvider(reference.audioId,async()=>bytes);
  provenance[reference.audioId]={...info,audioId:reference.audioId};
  assets[id]={id,name:id,sampleRate:reference.sampleRate,channels:[],reference};
}
try{
  for(const slug of slugList) {
    const id='sc-'+slug, entry=index.entries.find(e=>e.id===id);
    const res=await get(entry,false), d=res.payload, i=d.instrument;
    const [author,url,license,changes]=sources[slug];
    if(slug==='bamboo-dizi' && (await stat(diziFile)).isDirectory()) {
      const saved=await json(join(diziFile,'instrument.json'));
      i.regions=saved.regions;i.keyRange=saved.keyRange;delete i.articulationNames;d.assets={};
      for(const a of saved.assets){await inputAsset(d.assets,a.id,await readFile(join(diziFile,a.id+'.msa')),{...a.source,audioId:a.audioId}); d.assets[a.id].name=a.id==='xserra-162092-E5-solo'?'Xavier Serra · Freesound 162092 E5':a.id;}
    } else if(slug==='bamboo-dizi') {
      const file=await readFile(diziFile);
      assert.equal(hash(file),'fdffdb36055ab62b8626360cdc13541d5527d1546186c4faa4f3b4ba025cc1e8');
      const oldB=await unpackProject(new Uint8Array(file));
      const chosen=oldB.inputs[0].player.score.instruments[0];
      i.regions=chosen.regions;i.keyRange=chosen.keyRange; delete i.articulationNames;
      assert.equal(i.regions.length,3);
      d.assets=Object.fromEntries(i.regions.map(r=>[r.assetId,oldB.assets[r.assetId]]));
      for(const a of Object.values(d.assets)) provenance[a.reference.audioId]={url,license,asset:a.id,method:changes,projectSHA256:hash(file)};
    } else if(slug==='guzheng') {
      const g=await json(join(guzhengPath,'instrument.json'));
      i.regions=g.regions.map(r=>({...r,gainDb:r.gainDb+levels.guzheng.gainDb}));
      i.articulationNames=g.articulationNames;d.assets={};
      for(const item of g.assets) await inputAsset(d.assets,item.id,await readFile(join(guzhengPath,item.id+'.msa')),item);
    } else if(slug==='glide-whistle'||slug==='rhythmic-gate-keys') {
      const source=(await readFile(new URL(slug==='glide-whistle'?'./whistle.scd':'./wide-saw.scd',import.meta.url),'utf8')).trim();
      const r=i.regions[0],s=authoredSynth(source,entry.name,id+'-voice');
      i.regions=[{...r,gainDb:levels[slug].gainDb,synth:s,synthValues:{},releaseSeconds:slug==='glide-whistle'?.14:.075}]; d.assets={};
    } else {
      const data=materials[slug], keys=new Set(data.map(r=>r.pad));
      const keep=i.regions.filter(r=>!(r.articulation==='normal' && keys.has(r.keyLow)));
      const newRegions=[];
      for(const part of data) {
        const r=region(part.id,part.pad,part.vel,part.rr);
        await inputAsset(d.assets,part.id,await readFile(join(preparedPath,part.id+'.msa')),part.source);
        if(part.loop) Object.assign(r,{playback:'gate',loop:part.loop,releaseSeconds:.012,gainDb:-3.1,envelope:{attack:.002,decay:0,sustain:1}});
        else Object.assign(r,{playback:'one-shot',fixedPitch:true,releaseSeconds:.12,gainDb:slug==='chiptune-drum-kit'?-5:0});
        r.gainDb+=levels[slug].gainDb;
        newRegions.push(r);
      }
      i.regions=[...keep,...newRegions];
    }
    const used=new Set(i.regions.flatMap(r=>[r.assetId,r.releaseAssetId]).filter(Boolean));
    for(const key of Object.keys(d.assets)) if(!used.has(key)) delete d.assets[key];
    const keepOld=['taiko-kit','orchestral-percussion-kit'].includes(slug) ? baseRights[id]:null;
    i.source=author+' '+url+(keepOld?' | '+keepOld.source:'');
    i.license=license+' '+(licenseUrl[license]??'')+(keepOld?' | Other pads: '+keepOld.license:'');
    const record={source:i.source,license:i.license,name:entry.name,names:entry.names,
      licenses:[...new Set([license,...(keepOld?.licenses??[])])],noncommercialSamples:license.includes('-NC')||!!keepOld?.noncommercialSamples,
      sourceIds:[...(keepOld?.sourceIds??[]),slug],modifications:changes,sampleAssetCount:Object.keys(d.assets).length,
      uniquePCMCount:new Set(Object.values(d.assets).map(a=>a.reference.audioId)).size};
    rights[id]=record;
    const thumbnail=renderProject(await prepareProjectSamples(resourceProject(res,true)),48000);
    assert(thumbnail.rms>0.0001);
    res.preview=Array.from({length:48},(_,k)=>{
      let peak=0;
      for(let n=Math.floor(k*thumbnail.left.length/48); n<Math.floor((k+1)*thumbnail.left.length/48); n++)
        peak=Math.max(peak,Math.abs(thumbnail.left[n]),Math.abs(thumbnail.right[n]));
      return Number(Math.min(1,peak).toFixed(4));
    });
    const bytesFor=async a=>newAudio.get(a.reference?.audioId)??await readAudio(a);
    const graph=await sealResource(res,async(ref,pcm)=>{
      if(audio.has(ref.audioId)) return;
      const packed=gzipSync(pcm,{level:9});packed[9]=255;
      const file='audio/'+ref.audioId+'.pcm.gz';
      audio.set(ref.audioId,{...ref,format:'pcm',file,sha256:hash(packed),bytes:packed.length,decodedBytes:pcm.byteLength});
      await writeFile(join(output,file),packed);
    },bytesFor);
    const opened=await openResourceGraph(graph);
    assert.equal(opened.resource.payload.instrument.id,i.id);
    const raw=Buffer.from(JSON.stringify(graph)),packed=gzipSync(raw,{level:9});packed[9]=255;
    const file='graphs/'+id+'.json.gz';await writeFile(join(output,file),packed);
    const generation=['triangle-keys','chiptune-drum-kit','glide-whistle','rhythmic-gate-keys'].includes(slug)?'synth':generationMethod(res);
    entries.push({...entry,preview:res.preview,file,contentId:graph.root,bytes:packed.length,decodedBytes:raw.length,sha256:hash(packed),generation});
    console.log(id,graph.root,i.regions.length,record.uniquePCMCount);
  }
  const overlay={...base,entries,audio:[...audio.values()]};
  parseRemoteIndex(overlay,uri);
  for(const [file,value] of Object.entries({'index.json':overlay,'rights.json':rights,'provenance.json':provenance})) await writeFile(join(output,file),JSON.stringify(value)+'\n');
} finally {await server.close()}
