"""Prepare the six reviewed wind voices for the browser instrument renderer."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import shutil
import struct
import subprocess

import numpy as np
from scipy import signal


RATE = 48000
BANK_RATE = 32000
PLUGIN_DIGEST = "add4887572813bca65c8539146aeed5c43e05040afd5fac3d2a4da353dda1310"
ORIGIN = "https://www.chineekong.com/free/Mini_DiZi.rar"
LICENSE = "Kong Audio MINI DIZI End User License"


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def render_voice(host, plugin, program, root_key, gate, directory, raised=False):
    offset = 4096
    length = offset + gate + round(.65 * RATE)
    trigger = root_key - 12 - int(raised)
    events = [(offset,144,trigger,127), (offset+gate,128,trigger,0)]
    if raised:
        events.append((offset+256,224,0,96))
    midi = directory / "events.txt"
    dest = directory / "capture.f32"
    midi.write_text("".join("%d %d %d %d\n" % item for item in sorted(events)))
    subprocess.run([host, plugin, str(program), midi, str(length), dest, "3", "0"],
                   cwd=directory, check=True, capture_output=True, timeout=40)
    take = np.fromfile(dest, dtype="<f4").reshape(-1,2)[offset:].astype(float)
    assert len(take)==length-offset and np.isfinite(take).all()
    # These dry plugin outputs are panned copies of one mono voice.
    assert np.corrcoef(take.T)[0,1] > .99998
    return take.mean(axis=1)


def release_time(held, released, at):
    # Fit the editor's note-off envelope to the VST's actual keyed release.
    frames = round(.42 * RATE)
    voice = held[at:at+frames]
    tail = released[at:at+frames]
    sample = np.arange(frames)
    candidates = np.geomspace(.005, .40, 95)
    errors = [np.mean((voice*np.maximum(0,1-sample/(RATE*t))-tail)**2) for t in candidates]
    return round(float(candidates[np.argmin(errors)]), 5)


def find_loop(mono, held_frames):
    # Fit both waveform phase and level inside the sustained recording. Keep
    # the original attack and more than 2.6 seconds of breath before the join.
    best = None
    energy=np.concatenate(([0.], np.cumsum(mono**2)))
    for duration, earliest in [(.065,2.72),(.045,2.72),(.028,2.55),(.022,1.65),(.016,1.35)]:
        n=round(duration*BANK_RATE)
        for seconds in np.arange(earliest, held_frames/BANK_RATE-.06, .12):
            end=round(seconds*BANK_RATE)
            tail=mono[end-n:end]
            lo=max(round(.50*BANK_RATE), end-round(2.7*BANK_RATE))
            hi=end-round(.70*BANK_RATE)-n
            dots=signal.correlate(mono[lo:hi+n],tail,mode="valid",method="fft")
            starts=np.arange(lo,lo+len(dots))
            similarity=2*dots/(np.dot(tail,tail)+energy[starts+n]-energy[starts]+1.e-16)
            which=int(np.argmax(similarity))
            score=float(similarity[which])
            if best is None or score>best[0]:
                best=(score,int(starts[which]),end,n)
        if best[0]>.96:
            break
    score,start,end,n=best
    assert score>.82,(score,start,end,n)
    return dict(start=start,end=end,crossfade=n,verified=True),round(score,5)


def make_instrument(cfg, host, plugin, output):
    directory = output/"probes"/cfg["slug"]
    directory.mkdir(parents=True,exist_ok=True)
    assets, regions, measurements = {}, [], {}
    holds={}
    low,high=cfg["playableRange"]
    native_low,native_high=cfg["nativeRange"]
    roots=list(range(native_low,native_high+1))
    if cfg["slug"]=="bass":
        roots.append(77)  # The heard F5 plays the E5 voice with MIDI pitch bend.
    for pitch in roots:
        raised=cfg["slug"]=="bass" and pitch==77
        gate=round(4.45*RATE)
        raw=render_voice(host,plugin,cfg["program"],pitch,gate,directory,raised)
        short=round(.50*RATE)
        released=render_voice(host,plugin,cfg["program"],pitch,short,directory,raised)
        release=release_time(raw,released,short)
        mono=signal.resample_poly(raw,2,3,window=("kaiser",8.0))
        # Quantization precedes hashing. Float32 PCM remains the editor interchange.
        mono=np.rint(mono*1048576)/1048576
        assert .002<abs(mono).max()<1.
        try:
            loop,similarity=find_loop(mono, round(gate*BANK_RATE/RATE))
        except AssertionError as exc:
            raise ValueError(f"Loop for {cfg['slug']} MIDI {pitch}: {exc}") from exc
        blob=struct.pack("<4sIII",b"MSA1",BANK_RATE,1,len(mono))+mono.astype("<f4").tobytes()
        audio_id="audio-"+hashlib.sha256(blob).hexdigest()
        path=output/"audio"/(audio_id+".msa")
        if path.exists():
            assert path.read_bytes()==blob
        else:
            pending=directory/"transfer.tmp"
            pending.write_bytes(blob)
            pending.replace(path)
        alias=f"{cfg['slug']}-{pitch}"
        assets[alias]=dict(id=alias,name=f"{cfg['names']['en']} {pitch}",sampleRate=BANK_RATE,
                           channels=[],reference=dict(schema="momo.audio-reference/v1",audioId=audio_id,
                           sampleRate=BANK_RATE,channelCount=1,frames=len(mono)))
        measurements[str(pitch)]=dict(audioId=audio_id,loopSimilarity=similarity,
                                      releaseSeconds=release,peak=round(float(abs(mono).max()),6))
        holds[pitch]=(alias,loop,release)
    gain_keys=sorted(map(int,cfg["gainsDb"]))
    gain_values=[cfg["gainsDb"][str(key)] for key in gain_keys]
    for key in range(low,high+1):
        root=min(roots,key=lambda k:abs(k-key))
        alias,loop,release=holds[root]
        gain=float(np.interp(key,gain_keys,gain_values))+cfg["auditionTrimDb"]
        regions.append(dict(id=f"normal-{key}",assetId=alias,rootMidi=root,keyLow=key,keyHigh=key,
                            velocityLow=1,velocityHigh=127,articulation="normal",roundRobin=0,tuneCents=0,
                            gainDb=round(gain,5),releaseSeconds=release,playback="gate",loop=loop,
                            envelope=dict(attack=0,decay=0,sustain=1)))
    instrument=dict(id=cfg["id"],name=cfg["names"]["en"],source=f"Kong Audio MiniDiZi / {cfg['preset']}",
                    license=LICENSE,keyRange=dict(low=low,high=high),performance=dict(kind="pitch"),
                    regions=regions)
    write_json(output/"definitions"/(cfg["id"]+".json"),
               dict(schema="momo.instrument/v1",instrument=instrument,assets=assets))
    print(f"{cfg['slug']}: {len(roots)} native captures, {low}..{high}, "
          f"weakest loop {min(v['loopSimilarity'] for v in measurements.values()):.3f}",flush=True)
    return {**cfg,"measuredRoots":measurements}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--host",type=Path,required=True)
    parser.add_argument("--plugin",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    host,plugin,output=(p.resolve() for p in (args.host,args.plugin,args.output))
    assert hashlib.sha256(plugin.read_bytes()).hexdigest()==PLUGIN_DIGEST
    for name in ["definitions","audio","licenses"]:
        (output/name).mkdir(parents=True,exist_ok=True)
    shutil.copyfile(plugin.with_name("MINI DIZI License Agreement.txt"),output/"licenses"/"MiniDiZi.txt")
    profiles=json.loads(Path(__file__).with_name("voicings.json").read_text(encoding="utf8"))
    with ThreadPoolExecutor(max_workers=3) as pool:
        entries=list(pool.map(lambda c:make_instrument(c,host,plugin,output), profiles))
    write_json(output/"mapping.json",dict(entries=entries,source=ORIGIN,pluginSHA256=PLUGIN_DIGEST,
               license=LICENSE,licenseFile="licenses/MiniDiZi.txt",sampleLibraryPermission="not granted by bundled EULA",
               sampleRate=BANK_RATE,performance="Single-line pitched wind; velocity follows the audited linear output of the preset."))


if __name__=="__main__":
    main()
