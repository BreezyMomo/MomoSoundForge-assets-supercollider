"""Calibrate presentation gain against the A/B player's actual B level.

The baseline WAVs are standard editor exports at 44.1 kHz using the approved
score, unity track/master mix and the uncalibrated original preset. An additional
48 kHz export checks the normal delivery rate. Requires numpy/scipy/pyloudnorm.
"""
import argparse
import hashlib
import json
from pathlib import Path
import wave
import numpy as np
import pyloudnorm as pyln

def wav(path):
    with wave.open(str(path),'rb') as r:
        assert r.getnchannels()==2 and r.getsampwidth()==2
        return r.getframerate(),np.frombuffer(r.readframes(r.getnframes()),'<i2').reshape(-1,2).astype('float64')/32768

def peak(w):return float(np.max(np.abs(w)))
def db(ratio):return float(20*np.log10(ratio))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    for arg in ['review','mix','editor','output']:cli.add_argument('--'+arg,type=Path,required=True)
    cli.add_argument('--calibration',type=Path,help='Verify already calibrated editor exports at both rates')
    args=cli.parse_args()
    presets=json.loads(Path(__file__).with_name('generaluser-presets.json').read_text('utf8'))
    trimmed=args.mix.read_text('utf8').strip().removeprefix('window.instrumentToneAB = ').removesuffix(';')
    page=json.loads(trimmed)['items']
    calibration=json.loads(args.calibration.read_text('utf8'))['instruments'] if args.calibration else None
    out={}
    for uid,choice in presets.items():
        ref_file=args.review/(uid+'.wav')
        assert sha(ref_file)==choice['auditionSha256']==page[uid]['sha256']
        rate,b=wav(ref_file);assert rate==44100
        trim=page[uid]['levels']['candidate'];b*=trim
        mix_lufs=pyln.Meter(rate).integrated_loudness(b)
        stats={}
        for sr in [44100,48000]:
            file=args.editor/(uid+'-'+str(sr)+'.wav');actual,a=wav(file);assert actual==sr
            meter=pyln.Meter(sr)
            level=meter.integrated_loudness(a)
            if sr==44100:
                # Infer the common real mix multiplier including the page's B trim,
                # using both channels over precisely the reference phrase extent.
                x=a[:len(b)].ravel();y=b[:len(a)].ravel()
                scale=float(np.dot(x,y)/np.dot(x,x))
                gain=round(db(scale),6) if not calibration else calibration[uid]['presentationGainDb']
            stats[str(sr)]={'exportWavSha256':sha(file),'exportLUFS':round(level,5),'targetMinusExportLU':round(mix_lufs-level,5),
                            'samplePeak':round(peak(a),8),'targetMinusExportPeakDb':round(db(peak(b)/peak(a)),5)}
            # Independent project export can include additional silence. EBU gating uses
            # overlapping blocks; compare the same phrase window as the A/B player too.
            window=a[:round(len(b)*sr/rate)]
            win_level=meter.integrated_loudness(window)
            stats[str(sr)]['sameAuditionWindowLUFS']=round(win_level,5)
            stats[str(sr)]['sameAuditionWindowDifferenceLU']=round(mix_lufs-win_level,5)
        out[uid]={'reviewedWavSha256':choice['auditionSha256'],'auditionPageTrim':trim,'targetLUFS':round(mix_lufs,5),'targetSamplePeak':round(peak(b),8),
                  'presentationGainDb':gain,'normalTracks':stats}
        print(uid,gain,stats['44100']['targetMinusExportLU'],stats['48000']['targetMinusExportLU'],stats['48000']['targetMinusExportPeakDb'])
    args.output.write_text(json.dumps({'schema':'momo.reviewed-soundfont-levels/v1','calibrated':bool(calibration),
        'mixer':{'master':1,'inputGain':1,'level':1,'pan':0,'cutoffHz':22000,'echo':0,'defaultAuditionSlider':1},
        'instruments':out},ensure_ascii=False,indent=2)+'\n','utf8')
