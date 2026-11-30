SynthDef(\uiReject, { |out=0, freq=196, life=0.24, cutoffHz=4200|
    var edge = ((cutoffHz / 1200).log / 2.07944154168).clip(0,1);
    var env = EnvGen.ar(Env([0,1,0.8,0,0,1,0.76,0],[0.024,0.17,0.15,0.15,0.026,0.20,0.28],
        [0,-1,-3,0,0,-1,-4]),timeScale:life,doneAction:2);
    var rough = SinOsc.ar(freq * 1.47) * (0.10 + (edge * 1.65));
    var thud = SinOsc.ar(freq, rough) + (SinOsc.ar(freq*3, rough) * edge * 0.26);
    OffsetOut.ar(out, Pan2.ar(thud * env * 0.80));
}).add;
