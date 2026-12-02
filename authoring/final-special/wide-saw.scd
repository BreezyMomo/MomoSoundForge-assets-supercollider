SynthDef(\wideSawGate, { |out=0, freq=440, gate=1|
    var l = LFSaw.ar(freq * 0.9942404, 1.4);
    var m = LFSaw.ar(freq, 1.86);
    var r = LFSaw.ar(freq * 1.0052121, 0.42);
    var waves = [(l * 1.7 + m + (r * 0.3)) / 3, (l * 0.3 + m + (r * 1.7)) / 3];
    var bright = Line.ar(0, 1, 0.65);
    var layers = (LPF.ar(waves,1200) * (1-bright)) + (LPF.ar(waves,5200) * bright);
    var env = EnvGen.ar(Env.asr(0.024, 1, 0.075, -4.17), gate);
    Out.ar(out, layers * env * 0.65);
}).add;
