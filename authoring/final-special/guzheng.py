"""Freeze the reviewed first 17 plucks as playback instructions against complete, unaltered public source notes.
Only the compensated read positions, grain starts and gain controls are carried by the instrument.
Prepared rehearsal stems are read exclusively to check the locally reconstructed pre-release voice.
"""
from pathlib import Path
import argparse, json, hashlib, struct, mmap
import numpy as np
from scipy import signal, ndimage
import soundfile as sf

REV='6b364638d3ce53e34b14c397df18d020859b2c23'
BASE='https://huggingface.co/datasets/ccmusic-database/GZ_IsoTech/tree/'+REV
SR=32000
def sha(b):return hashlib.sha256(b).hexdigest()
def load(p):return json.loads(p.read_text(encoding='utf8'))
def curve(xs,ys):return [[float(x),float(y)] for x,y in zip(xs,ys)]
def stretch(x,rate,source_time):
    h=int(rate*.013);out=np.zeros(len(source_time)+2*h); blend=np.sin(.5*np.pi*(np.arange(h)+.5)/h)**2
    pos=0;out[:2*h]=x[:2*h];starts=[0]
    while pos+h<len(source_time):
        pos+=h;expect=round(source_time[min(pos,len(source_time)-1)]*rate);radius=round(.011*rate)
        lo=max(0,expect-radius);hi=min(len(x)-2*h,expect+radius)
        if hi<lo:break
        if abs(source_time[min(pos,len(source_time)-1)]-pos/rate)<.00004 and pos+2*h<len(x):j=pos
        else:
            buf=x[lo:hi+h];ref=out[pos:pos+h];corr=signal.correlate(buf,ref,mode='valid',method='fft')
            sq=np.r_[0,np.cumsum(buf*buf)];den=np.sqrt(np.maximum(1e-8,sq[h:]-sq[:-h]))
            j=lo+int(np.argmax(corr/(den+1e-7)))
        starts.append(j)
        out[pos:pos+h]=out[pos:pos+h]*(1-blend)+x[j:j+h]*blend
        out[pos+h:pos+2*h]=x[j+h:j+2*h]
    return out[:len(source_time)],dict(hop=h,starts=starts)
def map_slide(x,v,n,score,ref,refRate):
    q=2**((n['midi']+float(np.clip(np.median(n['pitch'][:3])/100,-1.8,3.6))-v['root'])/12)
    held=n['held'];native=max(.18,(held+.34)*q);tout=np.arange(round(native*SR))/SR
    target=np.array(n['pitch'])/100;target-=np.median(target[:3]);tt=np.asarray(n['times'])
    st=np.asarray(v['time']);sp=np.asarray(v['pitch'])-v['root']
    def markers(t,pitch,limit):
        mask=(t<=limit)&(t>=.06)
        if mask.sum()<2:return []
        c=ndimage.median_filter(pitch,3,mode='nearest');extent=np.percentile(c[mask],94)
        if extent<.42:return []
        result=[]
        for fraction in [.20,.57,.88]:
            ix=np.flatnonzero(mask&(c>=extent*fraction))
            if not len(ix):return []
            result.append(t[ix[0]])
        return result
    old=len(x)/SR; want=markers(tt,target,held);have=markers(st,sp,min(v['ring'],old-.06))
    xx=[0,min(.055,native*.12)];yy=xx.copy()
    if len(want)==len(have)==3:
        for dst,src in zip(want,have):
            if dst*q>xx[-1]+.014 and src>yy[-1]+.022 and src<old-.075:xx.append(dst*q);yy.append(src)
    else:
        speed=score['speed'];anchor=min(.64*held*q,(old-.15)/speed,native*.69)
        if anchor>xx[-1]+.018 and anchor*speed>yy[-1]+.02:xx.append(anchor);yy.append(anchor*speed)
    xx.append(native);yy.append(old-.002)
    src=np.interp(tout,xx,yy)
    x,grains=stretch(x,SR,src)
    pred=np.interp(src,st,sp);wanted=np.interp(tout/q,tt,target)
    residual=ndimage.gaussian_filter1d(np.clip(wanted-pred,-3.4,3.4),int(SR*.010))*.94
    residual*=np.minimum(tout/.045,1)
    pos=np.cumsum(np.r_[0,2**(residual[:-1]/12)])
    pos=pos[pos<len(x)-1];x=np.interp(pos,np.arange(len(x)),x)
    probe=np.arange(.04,max(.10,held+.001),.035); rr=[];ss=[]
    for tau in probe:
        i=round((n['on']+tau)*refRate);j=round(tau*q*SR)
        rr.append(np.sqrt(np.mean(ref[i:i+round(.023*refRate)]**2))+.001)
        seg=x[min(j,len(x)-4):min(len(x),j+round(.023*q*SR))]
        ss.append(np.sqrt(np.mean(seg*seg))+.001)
    ratio=np.array(rr)/np.array(ss);ratio/=np.median(ratio[:3])
    adjustment=ndimage.gaussian_filter1d(np.clip(ratio,.65,2.25),1)**.72
    gain=curve(np.r_[0,probe*q]*SR,np.r_[1,adjustment])
    x*=np.interp(np.arange(len(x))/SR,np.r_[0,probe*q],np.r_[1,adjustment])
    # Four-frame control sampling is sub-audio-rate and resolves the smoothed bend.
    k=max(4,int(np.ceil(len(pos)/8190)))
    piv=np.unique(np.r_[np.arange(0,len(pos),k),len(pos)-1])
    return x,dict(grains=grains,pitch=curve(piv,pos[piv]),gain=gain)
def build(args):
    q=args.source
    original=q/'isotech';out=args.out;out.mkdir(parents=True,exist_ok=True)
    cat=load(original/'catalog.json');catalog={v['name']:v for v in cat}
    plan=load(original/'score-plan.json')['notes'][:17]; measurements=load(q/'modal-measures.json')
    ref,refRate=sf.read(q/'1.flac');trim=load(original/'sync.json')['trim']
    takes={}; assets={};regions=[];mapping={};roundtrip=[];qaNotes=[]
    # Human recording test split, fixed by whole-file hash and exact WAV membership.
    arrow=original/'test.arrow'; aHash=sha(arrow.read_bytes())
    names={'normal':{'zh':'拨弦','en':'Pluck'},'vibrato':{'zh':'颤音','en':'Vibrato'},'slide-up':{'zh':'上滑音','en':'Upward slide'},'slide-down':{'zh':'下滑音','en':'Downward slide'}}
    def add_take(name,v,candidate=None,n=None,spec=None):
        id=Path(name).stem
        if id not in assets:
            src=original/'notes'/name; raw=src.read_bytes()
            assert memory.find(raw)>=0 and name.startswith('record'),name
            y,s=sf.read(src,always_2d=True)
            assert s==44100 and y.shape[1]==1
            pcm=b'MSA1'+struct.pack('<III',s,1,len(y))+y.T.astype('<f4').tobytes()
            rec={'id':id,'original':name,'originalSha256':sha(raw),'audioId':'audio-'+sha(pcm),'url':BASE,'license':'CC-BY-NC-ND-4.0','split':'default/test','sourceDatasetSha256':aHash,'technicalFormat':'Complete lossless conversion of PCM16 into Float32. Same sample rate, channel count, frame count and sample values.'}
            assert np.array_equal(y.T[0],np.frombuffer(pcm[16:],'<f4').astype('float64'))
            assets[id]=rec;(out/(id+'.msa')).write_bytes(pcm)
        s=44100; y=np.frombuffer((out/(id+'.msa')).read_bytes()[16:],'<f4').astype('float64')
        native=y[v['offset']:];dc=float(np.median(native));native-=dc
        x=signal.resample_poly(native,320,441); extra={}
        if n and spec['tech']=='shanghua': x,extra=map_slide(x,v,n,spec,ref,refRate)
        fade=max(10,min(len(x)//4,int(SR*(.105 if (spec and spec['tech']=='boxian') or (not spec and v['tech']=='boxian') else .065))))
        x[-fade:]*=np.cos(np.linspace(0,np.pi/2,fade))**2;x[:15]*=np.linspace(0,1,15)
        if candidate:
            raw=(original/'prepared'/(candidate+'.f32')).read_bytes()
            assert sha(x.astype('<f4').tobytes())==sha(raw),(candidate,len(x),len(raw)//4,np.max(np.abs(x-np.frombuffer(raw,'<f4'))) if len(x)==len(raw)//4 else None)
            roundtrip.append({'source':name,'reviewedVariant':candidate,'reviewedMono32kSha256':sha(raw),'runtimeRecipeReconstructedSha256':sha(x.astype('<f4').tobytes())})
        return id,dict(sampleRate=SR,frames=len(x),offset=v['offset'],dc=dc,fadeIn=15,fadeOut=fade,**extra)
    def region(asset,gesture,key,tune,art,rid,lo,hi,release=.28,play='gate'):
        return dict(id=rid,assetId=asset,rootMidi=key,tuneCents=tune,keyLow=lo,keyHigh=hi,velocityLow=1,velocityHigh=127,articulation=art,roundRobin=0,gainDb=0,releaseSeconds=release,playback=play,envelope=dict(attack=.0002,decay=0,sustain=1),gesture=gesture)
    with arrow.open('rb') as f,mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as memory:
        for spec in plan:
            n=measurements[spec['num']];v=catalog[spec['source']]
            candidate=spec['asset']
            if candidate not in takes:takes[candidate]=add_take(spec['source'],v,candidate,n,spec)
            asset,gesture=takes[candidate]
            code={'boxian':'pluck','chanyin':'vibrato','shanghua':'up'}[spec['tech']]
            release=.40 if n['midi']<58 else .28
            play='one-shot' if spec['held']+.002>gesture['frames']/SR/2**((spec['midi']-spec['root']+spec['tune']/100)/12) else 'gate'
            key=(candidate,spec['tune'],release,play)
            if key not in mapping:
                art=code+'-take-'+str(len(mapping)+1);mapping[key]=art
                label={'pluck':'拨弦','vibrato':'颤音','up':'上滑音'}[code]
                names[art]={'zh':label+' · '+str(len(mapping)),'en':code.title()+' · '+str(len(mapping))}
                regions.append(region(asset,gesture,spec['root'],spec['tune'],art,art,38,88,release,play))
            qaNotes.append(dict(id='n'+str(spec['num']),instrumentId='sc-guzheng',midi=n['midi'],start=spec['start']-trim,duration=spec['held'],velocity=max(1,min(127,round(spec['ratio']*140))),articulation=mapping[key]))
        # The default articulated mapping covers the whole product range. Prefer approved
        # takes in the reviewed register and add recorded anchors elsewhere.
        for tech,art,selector in [('boxian','normal','boxian'),('chanyin','vibrato','chanyin'),('shanghua','slide-up','shanghua'),('xiahua','slide-down','xiahua')]:
            pool=[v for v in cat if v['tech']==tech]
            anchors={}
            for midi in [38,43,48,53,58,63,68,73,78,83,88]:
                v=min(pool,key=lambda c:abs(c['root']-midi))
                anchors[v['name']]=v
            for spec in plan:
                if spec['tech']==selector:anchors[spec['source']]=catalog[spec['source']]
            rows=[]
            for name,v in anchors.items():
                reviewed=next((spec for spec in plan if spec['source']==name and spec['tech']==selector),None)
                if reviewed: asset,gesture=takes[reviewed['asset']]
                else: asset,gesture=add_take(name,v)
                rows.append((name,v,asset,gesture))
            for row in rows:
                name,v,asset,gesture=row
                keys=[k for k in range(38,89) if min(rows,key=lambda e:abs(e[1]['root']-k)) is row]
                if keys:
                    root=round(v['root']);regions.append(region(asset,gesture,root,round((root-v['root'])*100,3),art,art+'-'+asset,min(keys),max(keys),.4 if root<58 else .28,'one-shot'))
        used={r['assetId'] for r in regions}
        rows=[a for a in assets.values() if a['id'] in used]
    (out/'instrument.json').write_text(json.dumps(dict(regions=regions,assets=rows,articulationNames=names),ensure_ascii=False),'utf8')
    (out/'qa-notes.json').write_text(json.dumps(qaNotes),'utf8')
    (out/'source-verification.json').write_text(json.dumps(dict(revision=REV,humanSplitSHA256=aHash,retained=len(rows),reviewed=roundtrip),indent=2),'utf8')
    print('Original performer source files',len(rows),'reviewed cooked inputs matched offline',len(roundtrip),'regions',len(regions))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,required=True);p.add_argument('--out',type=Path,required=True);build(p.parse_args())
