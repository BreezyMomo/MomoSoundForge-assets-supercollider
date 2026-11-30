SynthDef(\uiFocus, { |out=0, freq=810, life=0.10, cutoffHz=3000, momoSeed=2048|
    var edge = ((cutoffHz / 1200).log / 2.07944154168).clip(0,1), u = Line.ar(0,1,life,doneAction:2);
    var contact = SinOsc.ar(freq * (0.78 + (0.22 * exp(u * -18))));
    var noise = Hasher.ar(Phasor.ar(0,1,0,1048576) + momoSeed);
    var tick = BPF.ar(noise, freq * (2.4 + (edge * 2.2)), 0.55);
    var env = EnvGen.ar(Env.perc(0.022,0.978,1,-10),timeScale:life);
    OffsetOut.ar(out, Pan2.ar((contact + (tick * edge * 2.2)) * env * 0.58));
}).add;
