"""Construct the approved drum hits and per-key NES oscillator PCM. No music recordings are inputs."""
import argparse,hashlib,json,struct
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy import signal

SR=48000
RWC='https://doi.org/10.5281/zenodo.17170844'
VCSL='https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Legacy%20Snares/OldSnare'
NES='https://www.nesdev.org/wiki/APU_'
H=lambda b:hashlib.sha256(b).hexdigest()
def emit(out, key, samples, rate):
    wave=np.atleast_2d(samples.T).astype('<f4')
    assert np.isfinite(wave).all() and np.max(abs(wave))>.0001
    data=b'MSA1'+struct.pack('<III',rate,*wave.shape)+wave.tobytes()
    (out/(key+'.msa')).write_bytes(data)
    return 'audio-'+H(data)
def sha(file): return H(file.read_bytes())
def build(args):
    out=args.out
    out.mkdir(parents=True,exist_ok=True)
    rows={}
    def add(ident,wave,rate,credit,pad,vel=(1,127),rr=0,loop=None):
        slug=credit.pop('instrument')
        audio=emit(out,ident,wave,rate)
        rms=np.sqrt(np.mean(wave**2))
        rec={'id':ident,'audioId':audio,'pad':pad,'vel':list(vel),'rr':rr,'source':credit,'rms':float(rms)}
        if loop:rec['loop']=loop
        rows.setdefault(slug,[]).append(rec)
    original=args.rwc
    assert sha(original)=='e7eeb98b5adc9a5882a447fcb8868298dac677c508972e98d614f67f619ca640'
    # Reuse the exact ffmpeg PCM16/stereo resampling from the reviewed B.
    take=sf.read(args.rhythm/'taiko48.wav',always_2d=True)[0]
    for label,start,vel in [('p',8.777,(1,61)),('mf',4.449,(62,104)),('f',.032,(105,127))]:
        x=take[round(start*SR):round((start+1.75)*SR)].copy()
        fade=round(.12*SR);x[-fade:]*=np.linspace(1,0,fade)[:,None]
        add('nagado-'+label,x,SR,dict(instrument='taiko-kit',url=RWC,license='CC-BY-NC-4.0',file=original.name,originalSha256=sha(original),trimSeconds=[start,start+1.75],tailFadeSeconds=.12),37,vel)
    for layer,vel in [('p',(1,69)),('mf',(70,101)),('f',(102,127))]:
        for rr in range(2):
            name=f'snare_{layer}{rr+1}.wav'
            original=args.rhythm/name
            decoded=args.rhythm/('48-'+name)
            x,sr=sf.read(decoded,always_2d=True); assert sr==SR
            add(f'old-snare-{layer}-{rr+1}',x,sr,dict(instrument='orchestral-percussion-kit',url=VCSL,license='CC0-1.0',file=name,originalSha256=sha(original),conversion='Complete 48kHz stereo PCM, same transfer as audition.'),37,vel,rr)
    # This 15-bit shift register and quantized decay are the exact voted voice.
    for rr,state in enumerate((1,1973,7187,21847)):
        ticks=np.arange(round(.13*SR))/SR;clock=1789773/64
        bits=[];initial=state
        for _ in range(int(ticks[-1]*clock)+1):
            bits.append(1 if state&1 else -1);state=(state>>1)|(((state^(state>>1))&1)<<14)
        steps=np.maximum(0,15-np.floor(ticks/.0062))/15
        hit=np.asarray(bits)[(ticks*clock).astype(int)]*steps**2
        mono=signal.sosfilt(signal.butter(1,9500,fs=SR,output='sos'),hit)
        add(f'nes-noise-{rr+1}',mono,SR,dict(instrument='chiptune-drum-kit',url=NES+'Noise',license='Project synthesis',initialState=initial,method='15-bit register, NTSC /64, 16-step envelope. Generated independently.'),40,rr=rr)
    waveform=(np.r_[np.arange(15,-1,-1),np.arange(16)]-7.5)/7.5
    # A fixed integral number of cycles in each loop keeps the full stepped waveform
    # coherent. Each key uses the pitch/4x oversampling of the audition (no cross-key shifts).
    for key in range(36,97):
        freq=440*2**((key-69)/12)
        effective=round(0.5*freq)*SR/freq
        n=int(round(effective)); cycles=round(.5*freq)
        drift=1200*np.log2(cycles*SR/n/freq);assert abs(drift)<.045
        frames=n+3200
        phase=np.arange(frames*4,dtype=np.float64)*cycles/n/4
        wave=signal.resample_poly(waveform[np.floor(phase*32).astype(int)%32],1,4)
        start=1024;crossfade=160;end=start+n+crossfade
        loop={'start':start,'end':end,'crossfade':crossfade,'verified':True}
        assert end<frames and np.max(abs(wave[start:start+crossfade]-wave[end-crossfade:end]))<.04
        add(f'nes-triangle-{key}',wave*.86,SR,dict(instrument='triangle-keys',url=NES+'Triangle',license='Project synthesis',method='NES 32-step / 16-level waveform, oversampled 4x, phase-aligned loop.',pitchErrorCents=round(drift,6)),key,loop=loop)
    (out/'voices.json').write_text(json.dumps(rows,indent=2)+'\n','utf8')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--rwc',type=Path,required=True);p.add_argument('--rhythm',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    build(p.parse_args())
