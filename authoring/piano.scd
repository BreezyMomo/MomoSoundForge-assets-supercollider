SynthDef(\hammeredStrings, { |out=0, freq=261.6256, gate=1, hardness=0.52, resonance=1|
    var length = resonance / (0.77 + (freq * 0.0009));
    var bodyEnv = EnvGen.kr(Env.perc(0.004, 4.6, 1, -5), timeScale: length);
    var brightEnv = EnvGen.ar(Env.perc(0.0015, 0.74, 1, -5), timeScale: length);
    var hitEnv = EnvGen.ar(Env.perc(0.0008, 0.022));
    var damp = EnvGen.ar(Env.asr(0.001, 1, 0.18), gate, doneAction: 2);
    var strings = Mix(SinOsc.ar(freq * [0.9993, 1.00065, 2.0008, 3.003]) * [0.42, 0.35, 0.29, 0.085]);
    var harmonics = Mix(SinOsc.ar(freq * [2.002, 3.004, 4.009, 6.023]) * [0.24, 0.33, 0.23, 0.15]);
    var upper = (1 - (freq / 3400)).clip(0,1);
    var attack = harmonics * brightEnv * upper * (0.19 + (hardness * 1.55));
    var tap = LPF.ar(WhiteNoise.ar(), 1250 + (hardness * 2700)) * hitEnv * 0.13;
    var sound = ((strings * bodyEnv) + attack + tap) * damp * 0.57;
    Out.ar(out, Pan2.ar(sound));
}).add;
