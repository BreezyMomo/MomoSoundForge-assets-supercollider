SynthDef(\uiConfirm, { |out=0, freq=530, life=0.14, cutoffHz=4800|
    var edge = ((cutoffHz / 1200).log / 2.07944154168).clip(0,1), u = Line.ar(0,1,life,doneAction:2);
    var pitch = freq * (1 + (0.21 * (1 - exp(u * -13))));
    var attack = 0.13 - (edge * 0.114);
    var env = EnvGen.ar(Env.perc(attack, 1-attack, 1, -4), timeScale:life);
    var tone = SinOsc.ar(pitch) + (SinOsc.ar(pitch*2) * (0.06 + (edge*0.40)) * exp(u * -7))
        + (SinOsc.ar(pitch*3.02) * edge.squared * 0.34 * exp(u * -12));
    OffsetOut.ar(out, Pan2.ar(tone * env * 0.74));
}).add;
