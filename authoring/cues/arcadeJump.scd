SynthDef(\arcadeJump, { |out=0, freq=215, endFreq=620, life=0.25|
    var u = Line.ar(0,1,life,doneAction:2);
    var pitch = freq * (endFreq/freq).pow(u * (2-u));
    var tone = LFTri.ar(pitch) + (SinOsc.ar(pitch*2) * 0.19 * (1-u));
    var env = EnvGen.ar(Env([0,1,0.72,0],[0.025,0.45,0.525],[0,-1,-3]),timeScale:life);
    OffsetOut.ar(out, Pan2.ar(tone * env * 0.91));
}).add;
