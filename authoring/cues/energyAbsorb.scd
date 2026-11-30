SynthDef(\energyAbsorb, { |out=0, freq=705, life=0.62|
    // Three strands speed up and meet on one pitch before the release.
    var u = Line.ar(0,1,life,doneAction:2), spread = (1 - (u/0.75)).max(0).squared;
    var pitch = freq * (1 - (spread * [0.77,0.49,0.20]));
    var pulse = SinOsc.ar(4 + (u.squared*24)) * 0.27 + 0.73;
    var strands = Mix(SinOsc.ar(pitch) * [0.42,0.29,0.18]) * pulse;
    var swell = EnvGen.ar(Env([0,0.63,1,0],[0.36,0.34,0.075],[2,1,-2]),timeScale:life);
    var seal = EnvGen.ar(Env([0,0,1,0],[0.70,0.035,0.265],[0,0,-4]),timeScale:life);
    var ring = SinOsc.ar(freq) + (SinOsc.ar(freq*2.01) * 0.24);
    OffsetOut.ar(out, Pan2.ar(((strands*swell) + (ring*seal*0.75)) * 0.83));
}).add;
