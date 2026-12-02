"""Replay every original review score with the extracted SF2, using the same reference renderer."""
import argparse
import ctypes as c
import hashlib
import io
import json
import os
from pathlib import Path
import wave
import numpy as np

def bind(dll,name,ret,*args):
    f=getattr(dll,name);f.argtypes=args;f.restype=ret;return f

def render(dll,font,choice,scope):
    I,P,S=c.c_int,c.c_void_p,c.c_char_p
    settings=bind(dll,'new_fluid_settings',P)()
    num=bind(dll,'fluid_settings_setnum',I,P,S,c.c_double)
    integer=bind(dll,'fluid_settings_setint',I,P,S,I)
    for k,val in [(b'synth.sample-rate',44100),(b'synth.gain',.16)]:num(settings,k,val)
    for k in [b'synth.reverb.active',b'synth.chorus.active']:integer(settings,k,0)
    synth=bind(dll,'new_fluid_synth',P,P)(settings)
    sf=bind(dll,'fluid_synth_sfload',I,P,S,I)(synth,os.fsencode(font.resolve()),1)
    select=bind(dll,'fluid_synth_program_select',I,P,I,I,I,I)
    on=bind(dll,'fluid_synth_noteon',I,P,I,I,I);off=bind(dll,'fluid_synth_noteoff',I,P,I,I)
    write=bind(dll,'fluid_synth_write_s16',I,P,I,P,I,I,P,I,I)
    events=[];channels={};kit={36:36,37:38,38:39,39:37,40:42,41:46,42:45,43:56}
    for note in sorted(choice['notes'],key=lambda n:n['beat']):
        pitch=kit[note['pitch']] if choice['bank']==128 else note['pitch']
        start=round(note['beat']*60/choice['bpm']*44100)
        end=round((note['beat']+note['length'])*60/choice['bpm']*44100)
        channel=next(i for i in range(16) if i!=9 and channels.get((pitch,i),0)<=start)
        channels[pitch,channel]=end
        events.extend([(start,1,pitch,int(note['velocity']*127+.5),channel),(end,0,pitch,0,channel)])
    events.sort();score_end=events[-1][0];n=max(score_end,round(scope*44100))+8*44100
    events.append((n,-1,0,0,0))
    for ch in {e[4] for e in events}:assert select(synth,ch,sf,choice['bank'],choice['program'])==0
    audio=np.empty((n,2),dtype='<i2')
    pos=0
    for when,typ,key,velocity,ch in events:
        if when>pos:
            addr=audio[pos:].ctypes.data
            assert write(synth,when-pos,addr,0,2,addr,1,2)==0;pos=when
        if typ==1:on(synth,ch,key,velocity)
        if typ==0:off(synth,ch,key)
    bind(dll,'delete_fluid_synth',None,P)(synth);bind(dll,'delete_fluid_settings',None,P)(settings)
    raw=audio.astype(np.float64)/32768
    last=int(np.flatnonzero(np.max(np.abs(raw),axis=1)>max(2/32768,np.max(np.abs(raw))*.0005))[-1])
    trim=raw[:max(score_end,last+round(.1*44100))]
    gain=min(.85/np.abs(trim).max(),.11/np.sqrt(np.mean(trim**2)))
    stream=io.BytesIO()
    with wave.open(stream,'wb') as w:
        w.setparams((2,2,44100,0,'NONE','not compressed'))
        w.writeframes(np.rint(trim*gain*32767).astype('<i2').tobytes())
    return stream.getvalue(),audio

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    for k in ['engine','original','directory','takes']:cli.add_argument('--'+k,type=Path,required=True)
    args=cli.parse_args()
    if os.name=='nt':lib_path=os.add_dll_directory(str(args.engine.resolve().parent))
    dll=c.CDLL(str(args.engine.resolve()))
    assert bind(dll,'fluid_version_str',c.c_char_p)()==b'2.6.3'
    choices=json.loads(Path(__file__).with_name('generaluser-presets.json').read_text('utf8'))
    takes=json.loads(args.takes.read_text('utf8'))['instruments']
    records={};digest=lambda b:hashlib.sha256(b).hexdigest()
    for uid,choice in choices.items():
        before,pcm=render(dll,args.original,choice,takes[uid]['duration'])
        after,rendered=render(dll,args.directory/'fonts'/(uid+'.sf2'),choice,takes[uid]['duration'])
        assert digest(before)==choice['auditionSha256'],(uid,'reference re-creation',digest(before),choice['auditionSha256'])
        assert np.array_equal(pcm,rendered) and before==after,(uid,'changed subset render',digest(after),np.max(np.abs(pcm.astype(np.int32)-rendered)))
        records[uid]={'sha256':digest(after),'rawStereoFramesCompared':len(pcm),'maxPcm16Difference':0,'referenceWavBytes':len(before)}
        print(uid,digest(after),flush=True)
    (args.directory/'lossless-reference.json').write_text(json.dumps(records,indent=2)+'\n','utf8')
