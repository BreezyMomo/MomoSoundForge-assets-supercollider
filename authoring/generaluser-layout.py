"""Use the selected SF2 for each editor key and measure its note-on/note-off tail with the reference engine."""
import argparse
import ctypes as c
from concurrent.futures import ProcessPoolExecutor
import importlib.util
import json
import math
import os
from pathlib import Path
import struct
import numpy as np

def module(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def measure(args):
    uid, choice, mapping, engine, folder, lo, hi=args
    sf=module('generaluser-sf2')
    bind=module('generaluser-sf2-proof').bind
    if os.name=='nt':libdir=os.add_dll_directory(str(engine.resolve().parent))
    dll=c.CDLL(str(engine.resolve()));I,P,S=c.c_int,c.c_void_p,c.c_char_p
    s=bind(dll,'new_fluid_settings',P)()
    for k in [b'synth.reverb.active',b'synth.chorus.active']:bind(dll,'fluid_settings_setint',I,P,S,I)(s,k,0)
    for k,v in [(b'synth.sample-rate',44100),(b'synth.gain',.16)]:bind(dll,'fluid_settings_setnum',I,P,S,c.c_double)(s,k,v)
    syn=bind(dll,'new_fluid_synth',P,P)(s)
    path=folder/'fonts'/(uid+'.sf2')
    font=bind(dll,'fluid_synth_sfload',I,P,S,I)(syn,os.fsencode(path.resolve()),0)
    assert bind(dll,'fluid_synth_program_select',I,P,I,I,I,I)(syn,0,font,choice['bank'],choice['program'])==0
    play=bind(dll,'fluid_synth_noteon',I,P,I,I,I);stop=bind(dll,'fluid_synth_noteoff',I,P,I,I)
    reset=bind(dll,'fluid_synth_all_sounds_off',I,P,I)
    floats=bind(dll,'fluid_synth_write_float',I,P,I,P,I,I,P,I,I)
    def audio(seconds):
        frames=64*math.ceil(seconds*44100/64)
        w=np.empty((frames,2),dtype='f4');floats(syn,frames,w.ctypes.data,0,2,w.ctypes.data,1,2);return w
    def take(key,velocity,hold):
        reset(syn,0);audio(64/44100);play(syn,0,key,velocity)
        attack=audio(hold)
        stop(syn,0,key); threshold=max(2e-5,float(np.max(np.abs(attack)))*.0003)
        t=0;last=0;tails=[]
        # A full second of subthreshold signal accommodates delay and slow phased release layers.
        while t < 16*44100:
            block=audio(.5);tails.append(block)
            where=np.flatnonzero(np.max(np.abs(block),axis=1)>threshold)
            if where.size:last=t+int(where[-1])+1
            t+=len(block)
            if t-last>=44100:break
            if t>=16*44100:break
        return attack,np.concatenate(tails),last/44100
    # Re-open the subset tables so every carrier refers to an original sample on the key.
    _,_,table=sf.bank(path.read_bytes())
    def zones(tag,start,end,op):
        bag,gen=table[tag+b'bag'],table[tag+b'gen'];glob={}
        for n in range(start,end):
            vals=dict(gen[bag[n][0]:bag[n+1][0]])
            if op in vals:yield glob|vals
            else:glob=vals
    def contains(z,op,v):
        packed=z.get(op,0x7f00)
        return packed&255<=v<=packed>>8
    soundfont=mapping['preset'];sample_ids=soundfont['sampleAssets']; ranges=[]; drum=choice['bank']==128
    for midi in range(lo,hi+1):
        key=sf.DRUMS[midi] if drum else midi
        sample=None
        for velocity in [85,64,100,127,1]:
            for pz in zones(b'p',0,table[b'phdr'][1][3],41):
                if not contains(pz,43,key) or not contains(pz,44,velocity): continue
                i=pz[41]
                for iz in zones(b'i',table[b'inst'][i][1],table[b'inst'][i+1][1],53):
                    if contains(iz,43,key) and contains(iz,44,velocity): sample=iz[53]; break
                if sample is not None:break
            if sample is not None:break
        assert sample is not None,(uid,midi)
        longest=0
        for v in [45,86,127]:
            for held in ([.06,.80] if drum else [.23,1.50]):
                a,b,rt=take(key,v,held)
                if drum:
                    w=np.concatenate([a,b]);idx=np.flatnonzero(np.max(np.abs(w),axis=1)>max(2e-5,np.abs(w).max()*.0003))
                    rt=(int(idx[-1])+1)/44100
                longest=max(longest,rt)
        root=table[b'shdr'][sample][6]
        ranges.append({'id':'gs-key-'+str(midi),'assetId':sample_ids[sample],'rootMidi':root if root<=127 else midi,
                       'keyLow':midi,'keyHigh':midi,'velocityLow':1,'velocityHigh':127,'articulation':'normal','roundRobin':0,
                       'tuneCents':0,'gainDb':0,'soundFont':True,'releaseSeconds':min(30,max(.025,math.ceil((longest+.08)*100)/100)),
                       **({'fixedPitch':True,'playback':'one-shot'} if drum else {})})
    # The editor's default audition uses the region at middle C or the first playable key.
    midi=60 if lo<=60<=hi else lo;key=sf.DRUMS[midi] if drum else midi
    a,b,_=take(key,64,.5);wav=np.max(np.abs(np.concatenate([a,b])),axis=1)
    width=int(44100*max(2,.5+ranges[midi-lo]['releaseSeconds']));wav=np.pad(wav,(0,max(0,width-len(wav))))[:width]
    peaks=[round(float(np.max(split)),5) for split in np.array_split(wav,48)]
    bind(dll,'delete_fluid_synth',None,P)(syn);bind(dll,'delete_fluid_settings',None,P)(s)
    return uid,{'regions':ranges,'preview':peaks}

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    for k in ['directory','base','engine']:cli.add_argument('--'+k,type=Path,required=True)
    args=cli.parse_args()
    import gzip
    p=json.loads(Path(__file__).with_name('generaluser-presets.json').read_text('utf8'))
    mappings=json.loads((args.directory/'native-mappings.json').read_text('utf8'))
    jobs=[]
    for uid,choice in p.items():
        graph=json.loads(gzip.decompress((args.base/'graphs'/(uid+'.json.gz')).read_bytes()))
        objs=graph['objects'];inst=objs[objs[graph['root']]['value']['instrument']['$ref']]['value']
        key=objs[inst['keyRange']['$ref']]['value']
        jobs.append((uid,choice,mappings[uid],args.engine,args.directory,key['low'],key['high']))
    with ProcessPoolExecutor(max_workers=4) as workers:
        out={}
        for uid,data in workers.map(measure,jobs):
            out[uid]=data;print(uid,min(r['releaseSeconds'] for r in data['regions']),max(r['releaseSeconds'] for r in data['regions']),flush=True)
    (args.directory/'native-layouts.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n','utf8')
