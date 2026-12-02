SynthDef(\glideWhistle, { |out=0, freq=440, momoPreviousFreq=440, gate=1|
    var time = Line.ar(0, 120, 120);
    var transition = (time * -28.57143).exp;
    var depth = ((time - 0.15) / 0.32).clip(0, 1);
    var vibrato = SinOsc.ar(5.7) * (22 / 1200) * depth;
    var pitch = freq * (momoPreviousFreq / freq).pow(transition) * 2.pow(vibrato);
    var env = EnvGen.ar(Env.asr(0.144, 1, 0.14, -6), gate);
    var tone = SinOsc.ar(pitch) * env * 0.70;
    Out.ar(out, [tone,tone]);
}).add;
