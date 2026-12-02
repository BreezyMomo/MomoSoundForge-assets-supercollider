"""Restore the frozen production mappings using the Release source attachment. No review music is needed."""
from pathlib import Path
import argparse,json,hashlib,gzip,struct,zipfile
import numpy as np
import soundfile as sf
from io import BytesIO
from prepare import build as prepare_rhythm
def sha(data):return hashlib.sha256(data).hexdigest()
def restore(inputs,output):
    output.mkdir(parents=True,exist_ok=True)
    assert sha(inputs.read_bytes())=='985ffa1842cd6eac89b6c4cd561ba32a949954c14ddaba6857fabca7beb8bc7a'
    here=Path(__file__).resolve().parent
    dizi=json.loads((here/'dizi-mapping.json').read_text('utf8'))
    guzheng=json.loads(gzip.decompress((here/'guzheng-mapping.json.gz').read_bytes()))
    with zipfile.ZipFile(inputs) as src:
        for dirname in ['rhythm','rwc','dizi','guzheng']:
            (output/dirname).mkdir(exist_ok=True)
        for name in ['rwc/401NDNO3.wav','rhythm/taiko48.wav']+['rhythm/'+pre+'snare_'+layer+str(k)+'.wav' for pre in ['', '48-'] for layer in ['p','mf','f'] for k in [1,2]]:
            (output/name).write_bytes(src.read(name))
        for a in dizi['assets']:
            data=gzip.decompress(src.read('dizi/'+a['audioId']+'.pcm.gz'));assert 'audio-'+sha(data)==a['audioId']
            (output/'dizi'/(a['id']+'.msa')).write_bytes(data)
        (output/'dizi'/'instrument.json').write_text(json.dumps(dizi),'utf8')
        for a in guzheng['assets']:
            wav=src.read('guzheng/'+a['original']);assert sha(wav)==a['originalSha256']
            x,s=sf.read(BytesIO(wav),always_2d=True);arr=x.T.astype('<f4')
            assert np.array_equal(arr.astype('float64'),x.T)
            data=b'MSA1'+struct.pack('<III',s,*arr.shape)+arr.tobytes()
            assert 'audio-'+sha(data)==a['audioId']
            (output/'guzheng'/(a['id']+'.msa')).write_bytes(data)
        (output/'guzheng'/'instrument.json').write_text(json.dumps(guzheng,ensure_ascii=False),'utf8')
    prepare_rhythm(argparse.Namespace(rwc=output/'rwc/401NDNO3.wav',rhythm=output/'rhythm',out=output/'material'))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('archive',type=Path);p.add_argument('output',type=Path);a=p.parse_args();restore(a.archive,a.output)
