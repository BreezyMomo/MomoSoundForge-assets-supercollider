SynthDef(\airSwipe, { |out=0, freq=820, life=0.29, momoSeed=2048|
    var u = Line.ar(0,1,life,doneAction:2);
    var noise = Hasher.ar(Phasor.ar(0,1,0,1048576) + momoSeed);
    var path = EnvGen.ar(Env([0.42,3.8,0.52],[0.62,0.38],[1,-3]),timeScale:life);
    var wind = BPF.ar(noise, (freq*path).clip(80,9000), 0.68);
    var air = BPF.ar(noise, (freq*path*1.9).clip(100,11000), 0.45);
    var env = EnvGen.ar(Env([0,0.2,1,0],[0.36,0.25,0.39],[1,2,-3]),timeScale:life);
    OffsetOut.ar(out, Pan2.ar((wind + (air*0.37)) * env * 2.35, (u-0.5)*0.57));
}).add;
