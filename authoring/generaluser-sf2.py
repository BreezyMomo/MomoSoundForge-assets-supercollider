"""Losslessly isolate each approved preset, retaining all authored SF2 generators, modulators and linked samples.

Usage: python generaluser-sf2.py --font GeneralUser-GS.sf2 --output WORK/native-generaluser
Each sample is a normal content-addressed PCM asset, not an embedded blob in the metadata.
"""
import argparse
import base64
from collections import OrderedDict
import gzip
import hashlib
import json
from pathlib import Path
import struct
import numpy as np

SHA="9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe"
REV="684543d5e5efaef08d02be50dcda8d552478fa60"
DRUMS={36:36,37:38,38:39,39:37,40:42,41:46,42:45,43:56}
FORMATS={b'phdr':'20sHHHIII',b'pbag':'HH',b'pmod':'HHhHH',b'pgen':'HH',b'inst':'20sH',
         b'ibag':'HH',b'imod':'HHhHH',b'igen':'HH',b'shdr':'20sIIIIIBbHH'}

def sha(data):return hashlib.sha256(data).hexdigest()
def save(path,value):path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n','utf8')
def b64(data):return base64.b64encode(data).decode('ascii')
def header(tag,size):return struct.pack('<4sI',tag,size)
def chunk(tag,data):return header(tag,len(data))+data+b'\0'*(len(data)&1)
def chunks(data):
    i=0
    while i<len(data):
        tag,n=struct.unpack_from('<4sI',data,i)
        assert i+8+n<=len(data)
        yield tag,data[i+8:i+8+n]
        i+=8+n+(n&1)
    assert i==len(data)

def bank(raw):
    assert raw[:4]==b'RIFF' and raw[8:12]==b'sfbk' and struct.unpack_from('<I',raw,4)[0]==len(raw)-8
    parts={body[:4]:body for tag,body in chunks(raw[12:]) if tag==b'LIST'}
    data=dict(chunks(parts[b'sdta'][4:]))
    assert set(data)=={b'smpl'},'Only 16-bit PCM banks are supported by this packager.'
    table={t:list(struct.iter_unpack('<'+FORMATS[t],p)) for t,p in chunks(parts[b'pdta'][4:])}
    return parts[b'INFO'],data[b'smpl'],table

def subset(original,choice):
    info,pcm,t=original
    n=next(i for i,p in enumerate(t[b'phdr'][:-1]) if p[1:3]==(choice['program'],choice['bank']))
    preset=t[b'phdr'][n]
    assert preset[0].rstrip(b'\0').decode('latin1')==choice['name']
    def zones(tag,first,last):
        bag,gens,mods=t[tag+b'bag'],t[tag+b'gen'],t[tag+b'mod']
        return [(gens[bag[i][0]:bag[i+1][0]],mods[bag[i][1]:bag[i+1][1]]) for i in range(first,last)]
    pzones=zones(b'p',preset[3],t[b'phdr'][n+1][3])
    instruments=sorted({v for gs,_ in pzones for op,v in gs if op==41})
    izones={i:zones(b'i',t[b'inst'][i][1],t[b'inst'][i+1][1]) for i in instruments}
    selected={v for zs in izones.values() for gs,_ in zs for op,v in gs if op==53}
    todo=list(selected)
    while todo:
        rec=t[b'shdr'][todo.pop()]
        linked=rec[-2]
        if rec[-1]&14 and linked not in selected:
            selected.add(linked);todo.append(linked)
    samples=sorted(selected)
    sample_ids={k:i for i,k in enumerate(samples)}
    inst_ids={k:i for i,k in enumerate(instruments)}
    out={k:[] for k in t}
    def append_zones(tag,zs,remap_op,ids):
        for gs,ms in zs:
            out[tag+b'bag'].append((len(out[tag+b'gen']),len(out[tag+b'mod'])))
            out[tag+b'gen'].extend((op,ids[v] if op==remap_op else v) for op,v in gs)
            out[tag+b'mod'].extend(ms)
    out[b'phdr']=[(*preset[:3],0,*preset[4:])]
    append_zones(b'p',pzones,41,inst_ids)
    out[b'phdr'].append((b'EOP',0,0,len(out[b'pbag']),0,0,0))
    for idx in instruments:
        out[b'inst'].append((t[b'inst'][idx][0],len(out[b'ibag'])))
        append_zones(b'i',izones[idx],53,sample_ids)
    out[b'inst'].append((b'EOI',len(out[b'ibag'])))
    for tag in [b'p',b'i']:
        out[tag+b'bag'].append((len(out[tag+b'gen']),len(out[tag+b'mod'])))
        for tt in [tag+b'gen',tag+b'mod']:out[tt].append(t[tt][-1])
    audio,offset=[],0
    for idx in samples:
        rec=t[b'shdr'][idx]
        name,start,end,loop_start,loop_end,rate,root,tune,link,kind=rec
        assert 0<=start<end<=len(pcm)//2 and not (kind&0x8000)
        # Retain the source bank's interpolation guard frames without synthesising or normalising audio.
        data=pcm[2*start:2*(end+46)]
        assert len(data)==2*(end-start+46)
        out[b'shdr'].append((name,offset,offset+end-start,offset+loop_start-start,offset+loop_end-start,rate,root,tune,
                             sample_ids[link] if kind&14 else 0,kind))
        audio.append((idx,name.rstrip(b'\0').decode('latin1'),rate,root,tune,data))
        offset+=len(data)//2
    out[b'shdr'].append((b'EOS',0,0,0,0,0,0,0,0,1))
    suffix=chunk(b'LIST',b'pdta'+b''.join(chunk(tag,b''.join(struct.pack('<'+FORMATS[tag],*rec) for rec in out[tag])) for tag in FORMATS))
    sample_bytes=offset*2
    prefix=b'sfbk'+chunk(b'LIST',info)+header(b'LIST',sample_bytes+12)+b'sdta'+header(b'smpl',sample_bytes)
    prefix=header(b'RIFF',len(prefix)+sample_bytes+len(suffix))+prefix
    return prefix,suffix,audio

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--font',required=True,type=Path);cli.add_argument('--output',required=True,type=Path)
    args=cli.parse_args();out=args.output
    for sub in ['audio','fonts']:(out/sub).mkdir(parents=True,exist_ok=True)
    font=args.font.read_bytes();assert sha(font)==SHA
    original=bank(font)
    approved=json.loads(Path(__file__).with_name('generaluser-presets.json').read_text('utf8'))
    mappings,transfers,sources,rights={},{},{},{}
    for uid,choice in approved.items():
        prefix,suffix,audio=subset(original,choice)
        assets=OrderedDict();order=[];audit=[]
        for source_id,name,rate,root,tune,raw in audio:
            samples=np.frombuffer(raw,dtype='<i2')
            wave=samples.astype('<f4')/32768
            assert (np.rint(wave*32768).astype('<i2')==samples).all()
            # Use the sample's actual rate for metadata and audition of separate original samples.
            canonical=struct.pack('<4sIII',b'MSA1',rate,1,len(wave))+wave.tobytes()
            audio_id='audio-'+sha(canonical);key='gs-sample-'+str(source_id)
            ref={'schema':'momo.audio-reference/v1','audioId':audio_id,'sampleRate':rate,'channelCount':1,'frames':len(wave)}
            if audio_id not in transfers:
                zipped=gzip.compress(canonical,compresslevel=9,mtime=0)
                path='audio/'+audio_id+'.pcm.gz';(out/path).write_bytes(zipped)
                transfers[audio_id]={**ref,'format':'pcm','file':path,'bytes':len(zipped),'decodedBytes':len(canonical),'sha256':sha(zipped)}
            assets[key]={'id':key,'name':name,'sampleRate':rate,'channels':[],'reference':ref}
            order.append(key)
            sources.setdefault(audio_id,[]).append({'entryId':uid,'bank':choice['bank'],'program':choice['program'],'sampleName':name,'sampleIndexInSourceBank':source_id,'rootKey':root,'tuneCents':tune,'sourcePcm16Sha256':sha(raw)})
        raw=prefix+b''.join(x[-1] for x in audio)+suffix
        (out/'fonts'/(uid+'.sf2')).write_bytes(raw)
        preset={'schema':'momo.soundfont/v1','bank':choice['bank'],'program':choice['program'],'sampleAssets':order,'prefix':b64(prefix),'suffix':b64(suffix)}
        if choice['bank']==128:preset['keyMap']=DRUMS
        mappings[uid]={'preset':preset,'assets':assets,'sf2Sha256':sha(raw),'sf2Bytes':len(raw)}
        rights[uid]={'source':f"S. Christian Collins · GeneralUser GS 2.0.3 · {choice['name']}",'license':'GeneralUser GS License v2.0','sourceUrl':'https://www.schristiancollins.com/generaluser','licenseUrl':f'https://github.com/mrbumpy409/GeneralUser-GS/blob/{REV}/documentation/LICENSE.txt','bank':choice['bank'],'program':choice['program'],'preset':choice['name'],'auditionSha256':choice['auditionSha256'],'modifications':'Extracted one complete preset. Original PCM16, zones, modulation and release envelopes retained; table and sample offsets renumbered.'}
        print(uid,len(order),len(raw),flush=True)
    save(out/'native-mappings.json',mappings);save(out/'transfers.json',list(transfers.values()));save(out/'rights.json',rights)
    save(out/'provenance.json',{'source':'GeneralUser GS 2.0.3','revision':REV,'sha256':SHA,'audio':sources})

if __name__=='__main__':main()
