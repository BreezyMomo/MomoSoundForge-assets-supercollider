SynthDef(\energyBolt, { |out=0, freq=980, life=0.26, cutoffHz=5100|
    var edge = ((cutoffHz / 1200).log / 2.07944154168).clip(0,1), u = Line.ar(0,1,life,doneAction:2);
    var pitch = freq * (0.12 + (0.90 * exp(u * -6.3)));
    var charge = SinOsc.ar(pitch * 2.32) * (0.14 + (edge * 3.2)) * exp(u * -5);
    var spark = SinOsc.ar(pitch * 4.1) * edge * 0.28 * exp(u * -21);
    var env = EnvGen.ar(Env.perc(0.012,0.988,1,-3.5),timeScale:life);
    OffsetOut.ar(out, Pan2.ar((SinOsc.ar(pitch,charge) + spark) * env * 0.85));
}).add;
