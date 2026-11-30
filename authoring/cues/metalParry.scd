SynthDef(\metalParry, { |out=0, freq=670, life=0.36, momoSeed=2048|
    var u = Line.ar(0,1,life,doneAction:2);
    var noise = Hasher.ar(Phasor.ar(0,1,0,1048576) + momoSeed);
    var contact = BPF.ar(noise,3400,0.72) * EnvGen.ar(Env.perc(0.001,0.024,1,-5));
    var modes = Mix(SinOsc.ar(freq * [0.81,1.37,2.71,4.18,5.86])
        * exp(u * [-10,-4.6,-5.7,-9,-16]) * [0.23,0.48,0.33,0.23,0.13]);
    var env = EnvGen.ar(Env([0,1,1,0],[0.001,(life-0.011).max(0.001),0.010]));
    OffsetOut.ar(out, Pan2.ar(((modes*env) + (contact*1.10)) * 0.87));
}).add;
