"""Check the six non-dizi/non-zheng voted phrases at the actual review-player gain.
Compare 10 ms output envelopes, relative onset/tail and aligned time/frequency energy.
"""
import argparse,json,re,subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy import signal
def loudness(ffmpeg,file,gain,duration):
    args=[str(ffmpeg),'-hide_banner','-nostats','-i',str(file),'-af',f'volume={gain},atrim=end={duration},ebur128','-f','null','-']
    result=subprocess.run(args,capture_output=True,check=True).stderr.decode(errors='ignore')
    return float(re.findall(r'^\s*I:\s*([-\d.]+) LUFS',result,re.M)[-1])
def assess(editor,qa,ffmpeg=None):
    cal=editor/'exports/instrument-calibration/reselect-20261202';records={}
    for family in ['rhythm','synth']:
        entries=json.loads((cal/family/'items.json').read_text(encoding='utf-8'))
        for r in entries:
            slug=r['id']
            current=qa/(slug+'.wav')
            if not current.is_file():continue
            option=r['options'][1];wav=cal/family/Path(option['src']).name
            ref,sr=sf.read(wav,always_2d=True);got,rate=sf.read(current,always_2d=True);assert sr==rate==48000
            n=max(len(ref),len(got));ref=np.pad(ref*option['gain'],((0,n-len(ref)),(0,0)));got=np.pad(got,((0,n-len(got)),(0,0)))
            def spect(w):return np.abs(signal.stft(w.T,fs=sr,nperseg=2048,noverlap=1536)[2])
            X,Y=spect(ref),spect(got)
            gain=np.sum(X*Y)/np.sum(Y**2)
            def envelope(x):
                x=np.pad(x,((0,(-len(x))%480),(0,0)))
                return np.sqrt(np.mean(x.reshape(-1,480,2)**2,axis=(1,2)))
            a,b=envelope(ref),envelope(got)
            def span(e):
                ix=np.flatnonzero(e>.01*np.max(e));return [float(ix[0])*.01,(float(ix[-1])+1)*.01]
            ar,br=span(a),span(b)
            mask=a>np.max(a)*10**(-25/20)
            records[slug]=dict(source=option['id'],reviewGain=option['gain'],
              suggestedGainDb=round(20*np.log10(gain),5),stftCosine=float(np.sum(X*Y)/np.sqrt(np.sum(X**2)*np.sum(Y**2))),
              envelopeCosine=float(np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b))),referenceActiveSeconds=ar,editorActiveSeconds=br,
              calibratedActiveLevelDelta95PercentDb=round(float(np.percentile(np.abs(20*np.log10((b[mask]*gain+.00000001)/(a[mask]+.00000001))),95)),3))
            if ffmpeg:
                duration=sf.info(wav).duration
                a=loudness(ffmpeg,wav,option['gain'],duration);b=loudness(ffmpeg,current,1,duration)
                records[slug].update(reviewPlaybackLufs=a,restoredEditorLufs=b,loudnessDeltaLu=round(b-a,2))
    assert len(records)==6
    return records
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('editor',type=Path);p.add_argument('qa',type=Path);p.add_argument('--ffmpeg',type=Path);opts=p.parse_args()
    records=assess(opts.editor,opts.qa,opts.ffmpeg)
    print(json.dumps(records,indent=2));(opts.qa/'review-phrase-comparison.json').write_text(json.dumps(records,indent=2)+'\n','utf-8')
