SynthDef(\uiBack, { |out=0, freq=570, life=0.24|
    // A short high note gives way to a softer, lower landing.
    var pitch = EnvGen.ar(Env([1,1,0.72,0.72],[0.28,0.07,0.65],-2),timeScale:life) * freq;
    var env = EnvGen.ar(Env([0,1,0,0,0.82,0],[0.025,0.25,0.065,0.035,0.625],
        [0,-3,0,0,-4]),timeScale:life,doneAction:2);
    var tone = SinOsc.ar(pitch) + (SinOsc.ar(pitch*2) * 0.14);
    OffsetOut.ar(out, Pan2.ar(tone * env * 0.79));
}).add;
