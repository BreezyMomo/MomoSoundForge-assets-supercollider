import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const [editorPath,overlayPath,outputPath,guzhengDir]=process.argv.slice(2);
const ed=resolve(editorPath),out=resolve(outputPath), overlay=resolve(overlayPath);
const require=createRequire(join(ed,'package.json'));
const {createServer}=await import(pathToFileURL(require.resolve('vite')).href);
const server=await createServer({root:ed,configFile:false,logLevel:'error',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'});
const hash=b=>createHash('sha256').update(b).digest('hex');
try{
  const load=n=>server.ssrLoadModule('/src/'+n+'.ts');
  const [{parseRemoteIndex,createRemoteLoader},{prepareScEngine},{packProject,unpackProject},{renderProject,encodeWav},{selectRegion},{resourceProject},{prepareProjectSamples}]=await Promise.all(['remoteLibrary','supercollider/runtime','resourcePackage','engine','instruments','soundResources','prepareSamples'].map(load));
  await prepareScEngine(async()=>Uint8Array.from(await readFile(join(ed,'node_modules/supersonic-scsynth-core/wasm/clockwork-scsynth.wasm'))).buffer);
  const uri='https://qa.invalid/index.json';
  const index=parseRemoteIndex(JSON.parse(await readFile(join(overlay,'index.json'))),uri);
  const get=createRemoteLoader(index,uri,async u=>new Response(await readFile(join(overlay,new URL(u).pathname.slice(1)))));
  await mkdir(out,{recursive:true});const report={};
  const rhythm=JSON.parse(await readFile(join(ed,'tools/instrument-audit/reselect-rhythm-scores.json'))),synth=JSON.parse(await readFile(join(ed,'tools/instrument-audit/reselect-synth-scores.json')));
  const render=async(p,rate=48000)=>renderProject(await prepareProjectSamples(p),rate);
  for(const entry of index.entries){
    const res=await get(entry,false), ins=res.payload.instrument;
    const active=[...new Set(ins.regions.filter(r=>r.articulation==='normal').flatMap(r=>Array.from({length:r.keyHigh-r.keyLow+1},(_,k)=>r.keyLow+k)))];
    for(let midi=ins.keyRange.low;midi<=ins.keyRange.high;midi++) for(const velocity of [1,32,61,64,96,105,127]){
      const n={instrumentId:ins.id,midi,velocity,articulation:'normal',id:'qa',start:0,duration:.25};
      assert(selectRegion(ins,n,31,new Map()),entry.id+' key '+midi+' vel '+velocity);
    }
    const p=resourceProject(res,true);
    const baseline=await render(p),reopen=await unpackProject(await packProject(p)),after=await render(reopen);
    assert(baseline.rms>.0001);
    assert.equal(hash(new Uint8Array(encodeWav(baseline))),hash(new Uint8Array(encodeWav(after))));
    const detail=report[entry.id]={keys:active.length,regions:ins.regions.length,roundTripWav:hash(new Uint8Array(encodeWav(after))),rms:after.rms, peak:after.peak};
    const phrase=rhythm[entry.id]??synth[entry.id];
    if(phrase){
      const score=p.inputs[0].player.score;
      p.bpm=score.bpm=phrase.bpm;
      score.notes=phrase.notes.map((n,k)=>({instrumentId:ins.id,midi:n.pitch,start:n.beat,duration:n.length,velocity:Math.round(n.velocity*127),articulation:'normal',id:'p'+k}));
      p.duration=p.inputs[0].sourceEnd=p.inputs[0].duration=p.inputs[0].player.duration=Math.max(...score.notes.map(n=>(n.start+n.duration)*60/score.bpm))+1.9;
      const m=await render(p);
      assert(m.rms>.0001 && m.peak>0.005,entry.id+' voted phrase must sound');
      await writeFile(join(out,entry.id+'.wav'),new Uint8Array(encodeWav(m)));
      detail.phraseRms=m.rms;
      const originalWav=new Uint8Array(encodeWav(m));
      const restoredPhrase=await unpackProject(await packProject(p));
      detail.phraseWav=hash(originalWav);detail.reopenedPhraseWav=hash(new Uint8Array(encodeWav(await render(restoredPhrase))));
      assert.equal(detail.reopenedPhraseWav,detail.phraseWav,entry.id+' entire phrase save/reopen');
    }
    if(entry.id==='sc-bamboo-dizi'){
      const orig=await unpackProject(await readFile(join(ed,'test-results/dizi-high-sustain-20261202/candidate.soundforge')));
      const layer=orig.inputs[0].player,score=layer.score;
      const old=await render(orig);score.instruments=[ins];orig.assets=res.payload.assets;
      const played=await render(orig);
      assert.equal(hash(new Uint8Array(encodeWav(old))),hash(new Uint8Array(encodeWav(played))));
      detail.solo=hash(new Uint8Array(encodeWav(played)));detail.holds=[];
      for(let midi=73;midi<=84;midi++) {
        orig.bpm=score.bpm=60; orig.duration=layer.duration=5.25;
        score.notes=[{id:'hold',instrumentId:ins.id,midi,start:0,duration:5,velocity:92,articulation:'normal'}];
        const w=await render(orig), wav=new Uint8Array(encodeWav(w));
        assert.equal(hash(wav),hash(await readFile(join(ed,'test-results/dizi-high-sustain-20261202',midi+'.wav'))));
        detail.holds.push({midi,sha256:hash(wav)});
      }
    }
    if(entry.id==='sc-guzheng'){
      const notes=JSON.parse(await readFile(join(guzhengDir,'qa-notes.json')));
      const original=await unpackProject(await readFile(join(ed,'exports/guzheng-xiaoniao/xiaoniao-chaofeng-sampled.soundforge')));
      const track=original.inputs[0].player,score=track.score;
      original.duration=track.duration=11.48;score.notes=score.notes.slice(0,17);
      const old=await render(original);await writeFile(join(out,'guzheng-vote-raw.wav'),new Uint8Array(encodeWav(old)));
      const fromPicker=resourceProject(res,false);
      const fresh=fromPicker.inputs[0];
      assert.equal(fresh.gain,1);assert.equal(fromPicker.master,1);
      fresh.player.score.bpm=fromPicker.bpm=60;fresh.player.score.notes=notes;
      fromPicker.duration=fresh.duration=fresh.sourceEnd=fresh.player.duration=11.48;
      const played=await render(fromPicker);await writeFile(join(out,'guzheng-shipped-raw.wav'),new Uint8Array(encodeWav(played)));
      const reopened=await unpackProject(await packProject(fromPicker));
      const round=await render(reopened);assert.equal(hash(new Uint8Array(encodeWav(played))),hash(new Uint8Array(encodeWav(round))));
      const gain=10**(8.08/20);
      const a=Float64Array.from(old.left,x=>x*gain),b=played.left;let sig=0,delta=0,max=0,dot=0,pow=0;
      for(let k=0;k<a.length;k++){sig+=a[k]*a[k];pow+=b[k]*b[k];dot+=a[k]*b[k];delta+=(a[k]-b[k])**2;max=Math.max(max,Math.abs(a[k]-b[k]));}
      Object.assign(detail,{defaultTrackGain:fresh.gain,voiceGainDb:8.08,correlation:dot/Math.sqrt(sig*pow),errorBelowSignalDb:10*Math.log10(delta/sig),max,oldSha256:hash(new Uint8Array(encodeWav(old))),shippedSha256:hash(new Uint8Array(encodeWav(played)))});
    }
    console.log(entry.id,detail.keys,detail.roundTripWav,detail.correlation??'');
  }
  await writeFile(join(out,'verified.json'),JSON.stringify(report,null,2)+'\n');
}finally{await server.close()}
