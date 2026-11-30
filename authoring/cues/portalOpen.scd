SynthDef(\portalOpen, { |out=0, freq=142, life=1.12, momoSeed=2048|
    var u = Line.ar(0,1,life,doneAction:2);
    var pitch = freq * (1 + (0.45*u.squared));
    var mod = SinOsc.ar(pitch*1.5) * (0.2 + (2.3*u));
    var hum = SinOsc.ar(pitch,mod) + (SinOsc.ar(pitch*1.506,mod)*0.40);
    var noise = Hasher.ar(Phasor.ar(0,1,0,1048576) + momoSeed);
    var air = BPF.ar(noise, 320 + (u.squared * 2600), 0.5);
    var bloom = EnvGen.ar(Env([0,0,1,0],[0.69,0.035,0.275],[0,0,-3]),timeScale:life);
    var body = EnvGen.ar(Env([0,0.18,0.8,0.27,0],[0.16,0.53,0.07,0.24],[2,1,-2,-4]),timeScale:life);
    var shimmer = SinOsc.ar(freq * [3,4.5,6.01], 0, [0.38,0.22,0.09]).sum;
    OffsetOut.ar(out, Pan2.ar(((hum*0.68 + air)*body + (shimmer*bloom)) * 0.88));
}).add;
