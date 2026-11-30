SynthDef(\coinPickup, { |out=0, freq=1580, life=0.43|
    var u = Line.ar(0,1,life,doneAction:2);
    // Two contacts of the same metal disc; partials die away at different rates.
    var delay = life.min(0.30) * 0.17;
    var first = (SinOsc.ar(freq*0.76) + (SinOsc.ar(freq*1.91)*0.34)) *
        EnvGen.ar(Env.perc(0.001,0.048,1,-5));
    var ring = Mix(SinOsc.ar(freq * [1, 1.48, 2.57, 3.82]) *
        exp(u * [-5.2,-7,-11,-18]) * [0.85,0.36,0.28,0.10]);
    var env = EnvGen.ar(Env([0,0,1,1,0],[delay,0.001,(life-delay-0.009).max(0.001),0.008]));
    OffsetOut.ar(out, Pan2.ar(((first*0.53) + (ring*env)) * 0.72));
}).add;
