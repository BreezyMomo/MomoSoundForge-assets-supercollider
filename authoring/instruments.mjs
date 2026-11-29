// Frequencies track the played MIDI note. Release belongs to each mapped instrument.
const axes = {
  mechanism: { click: 0.91 },
  hard: { upper: 0.85, click: 0.68 },
  soft: { upper: -0.75, click: -0.59 },
  warm: { cut: -0.71, body: 0.33 },
  bright: { cut: 0.92, upper: 0.35 },
  ring: { decay: 0.87 },
  damp: { decay: -0.8 },
  trem: { trem: 0.93 },
  tension: { upper: 0.75, inharm: 0.012 },
  harmonics: { upper: 0.96 },
  thickness: { body: 0.73, upper: 0.29 },
  body: { body: 0.91, cut: -0.22 },
  air: { air: 0.95 },
  drive: { drive: 0.96, upper: 0.32 },
  pressure: { upper: 0.65, drive: 0.36 },
  attack: { attack: 0.9 },
  nasal: { formant: 0.83 },
  vibrato: { vib: 0.94 },
  tongue: { click: 0.85, attack: -0.48 },
  sweep: { sweep: 0.89 },
  glide: { glide: 0.92 },
  slide: { glide: 0.82, vib: 0.41 },
  layers: { detune: 0.85, upper: 0.28 },
  rate: { rate: 0.91 },
  grain: { air: 0.71, click: 0.62 },
  width: { width: 0.9 },
  vowel: { formant: 0.93 },
  stereo: { stereo: 0.95 },
  shimmer: { trem: 0.78, upper: 0.43 },
  dark: { cut: -0.88 },
  delay: { delay: 0.89 },
};
const models = {
  hammer:
    "SinOsc.ar(p) * 0.6 + (SinOsc.ar(p * ratio) * upper * transient) + (SinOsc.ar(p * 3.01) * 0.19 * transient)",
  fmKeys: "SinOsc.ar(p,SinOsc.ar(p * ratio) * upper * transient * 4.7) * 0.79",
  pluck:
    "LFTri.ar(p) * 0.55 + (SinOsc.ar(p * ratio) * upper * transient) + (SinOsc.ar(p * 4.02) * transient * 0.21)",
  stringPick:
    "Saw.ar(p) * transient * 0.48 + (SinOsc.ar(p) * 0.51) + (SinOsc.ar(p * ratio) * upper * 0.76)",
  dist: "((Saw.ar(p) * 0.51 + (SinOsc.ar(p * ratio) * upper)) * drive * 3).tanh",
  tremPick:
    "(LFTri.ar(p) * 0.66 + (SinOsc.ar(p * ratio) * upper)) * (0.48 + (pulse * 0.52))",
  organ:
    "SinOsc.ar(p) * 0.55 + (SinOsc.ar(p * 2) * upper) + (SinOsc.ar(p * ratio) * 0.26) + (SinOsc.ar(p * 0.5) * 0.18)",
  pipe: "SinOsc.ar(p) * 0.56 + (SinOsc.ar(p * ratio) * upper) + (LFTri.ar(p * 0.5) * body * 0.26)",
  bass: "SinOsc.ar(p) * body * 0.72 + (LFTri.ar(p * ratio) * transient * 0.34)",
  sub: "SinOsc.ar(p) * body * 0.81 + (SinOsc.ar(p * ratio) * 0.15)",
  acid: "LPF.ar(Pulse.ar(p,0.37), (p * (2 + (transient * sweep * 17))).clip(90,7600)) * drive * 0.86",
  fretless:
    "SinOsc.ar(p) * 0.66 + (BPF.ar(Saw.ar(p),p * ratio * formant,0.58) * 1.35)",
  bow: "Saw.ar(p) * 0.48 + (BPF.ar(Saw.ar(p), (p * ratio * 1.7).clip(150,6600),0.56) * upper * 1.52) + (SinOsc.ar(p) * body * 0.26)",
  ensemble:
    "Saw.ar(p) * 0.36 + (Saw.ar(p * (1 + (detune * 0.009))) * 0.31) + (SinOsc.ar(p * 2) * upper * 0.64)",
  flute: "SinOsc.ar(p) * 0.76 + (SinOsc.ar(p * ratio) * upper * 0.32)",
  reed: "Pulse.ar(p,0.48) * 0.35 + (BPF.ar(Saw.ar(p), (p * ratio * 1.75).clip(160,6000),0.52) * upper * 2.7) + (SinOsc.ar(p) * body * 0.23)",
  brass:
    "Saw.ar(p) * 0.4 + (BPF.ar(Saw.ar(p), (p * (2 + (upper * 4))).clip(140,6200),0.66) * 1.45) + (LFTri.ar(p) * body * 0.25)",
  mallet:
    "SinOsc.ar(p) * 0.67 + (SinOsc.ar(p * ratio) * upper * transient) + (SinOsc.ar(p * 6.13) * transient * 0.2)",
  vibes:
    "(SinOsc.ar(p) * 0.64 + (SinOsc.ar(p * ratio) * upper * transient)) * (0.72 + (SinOsc.kr(hz) * 0.26))",
  tine: "SinOsc.ar(p) * 0.59 + (SinOsc.ar(p * ratio) * upper * transient) + (SinOsc.ar(p * 1.007) * 0.22)",
  pulseLead: "Pulse.ar(p,width) * 0.63 + (SinOsc.ar(p) * 0.26)",
  sync: "Saw.ar(p) * 0.41 + (SinOsc.ar(p,SinOsc.ar(p * ratio) * transient * sweep * 4) * 0.61)",
  fmLead:
    "SinOsc.ar(p,SinOsc.ar(p * ratio) * upper * (1 + (transient * 5))) * 0.87",
  vowel:
    "BPF.ar(Saw.ar(p),580 * formant,0.43) * 1.67 + (BPF.ar(Saw.ar(p),1840 / formant,0.32) * 1.07) + (SinOsc.ar(p) * 0.28)",
  choir:
    "BPF.ar(Saw.ar(p),640 * formant,0.55) + (BPF.ar(Saw.ar(p * (1 + (detune * 0.007))),1420 / formant,0.48)) + (SinOsc.ar(p) * 0.3)",
  airPad:
    "SinOsc.ar(p) * 0.49 + (LFTri.ar(p * ratio) * 0.29) + (BPF.ar(PinkNoise.ar(), p * 3.2,0.75) * 1.14)",
  glassPad:
    "SinOsc.ar(p) * 0.5 + (SinOsc.ar(p * ratio) * upper * (0.55 + (SinOsc.kr(hz) * 0.39))) + (SinOsc.ar(p * 1.504) * 0.22)",
  sweepPad:
    "LPF.ar(Saw.ar(p) * 0.55 + (Pulse.ar(p * ratio,0.28) * 0.26),(p * (3 + (SinOsc.kr(hz * 0.12) * sweep * 2))).clip(120,6000))",
  triKeys: "LFTri.ar(p) * 0.61 + (Pulse.ar(p * ratio,0.26) * upper * 0.52)",
  gateKeys:
    "(Saw.ar(p) * 0.4 + (SinOsc.ar(p * 2) * 0.37)) * (0.12 + (LFPulse.kr(hz,0,width) * 0.88))",
  chimeKeys:
    "SinOsc.ar(p) * 0.47 + (SinOsc.ar(p * ratio) * delayed * 0.33) + (SinOsc.ar(p * 1.504) * upper * transient)",
};
export const kits = {
  "Electronic Drum Kit": [
    "Kick:thump:54",
    "Snare:step:212",
    "Clap:crackle:1340",
    "Rim:wood:630",
    "Closed hat:rain:4800",
    "Open hat:rain:3600",
    "Tom:boing:122",
    "Cowbell:metal:640",
  ],
  "Chiptune Drum Kit": [
    "Bit kick:zap:96",
    "Noise snare:crackle:780",
    "Bit clap:click:1460",
    "Laser rim:zap:790",
    "Noise hat:grit:3700",
    "Long hat:rain:2800",
    "Chip tom:boing:182",
    "Bit ping:blip:870",
  ],
  "Acoustic-Style Drum Kit": [
    "Bass drum:thump:61",
    "Snare:step:188",
    "Cross stick:wood:490",
    "Floor tom:wood:102",
    "Closed hat:rain:4100",
    "Open hat:shatter:2600",
    "High tom:wood:193",
    "Ride:metal:1030",
  ],
  "Hand Drum Kit": [
    "Djembe bass:thump:92",
    "Open tone:wood:234",
    "Slap:step:395",
    "Muted touch:wood:348",
    "Finger tap:stone:510",
    "Heel:thump:143",
    "Bongo low:wood:285",
    "Bongo high:wood:417",
  ],
  "Taiko Kit": [
    "Odaiko:thump:46",
    "Chu low:wood:78",
    "Chu high:wood:118",
    "Shime:wood:237",
    "Rim:stone:490",
    "Bachi:wood:710",
    "Muted drum:thump:98",
    "Roll:bounce:154",
  ],
  "Orchestral Percussion Kit": [
    "Gran cassa:thump:45",
    "Field drum:step:167",
    "Tambourine:shatter:1100",
    "Wood block:wood:543",
    "Triangle:glass:2350",
    "Cymbal:rain:2140",
    "Timpani:boing:117",
    "Tam-tam:metal:128",
  ],
};
export function instrumentCode(id, recipe, form) {
  const [model, low, high, ratio, cut, attack, release, a, b] = recipe;
  if (!models[model] || !axes[a] || !axes[b])
    throw Error(id + " invalid instrument");
  const has = (k) => [a, b].some((m) => axes[m][k]);
  const scaled = (k) =>
    [a, b].reduce(
      (s, m, i) =>
        axes[m][k]
          ? "(" +
            s +
            " + ((" +
            ["texture", "shape"][i] +
            " - 0.5) * " +
            (axes[m][k] * 1.75).toFixed(4) +
            "))"
          : s,
      "1",
    );
  const decays = /衰减|松键|延音|制音|轮指/.test(form);
  const vars = {
    hz: "5.2 * " + scaled("rate"),
    detune: scaled("detune"),
    drive: scaled("drive"),
    formant: scaled("formant"),
    body: scaled("body"),
    sweep: scaled("sweep"),
    upper: "0.36 * " + scaled("upper"),
    width: "0.35 * " + scaled("width"),
    p:
      "freq" +
      (has("vib") || model === "bow"
        ? " * (1 + (SinOsc.kr(5.3) * 0.0065 * " + scaled("vib") + "))"
        : "") +
      (has("glide")
        ? " * XLine.kr(0.79,1,0.12 * " + scaled("glide") + ")"
        : ""),
    ratio: ratio + " * " + scaled("inharm"),
    transient: "EnvGen.kr(Env.perc(0.001,0.23 * " + scaled("decay") + "))",
    pulse: "0.5 + (SinOsc.kr(hz * 1.43) * 0.5)",
    delayed: "EnvGen.kr(Env.perc(0.17 * " + scaled("delay") + ",0.67))",
    sound: models[model],
    envelope:
      "EnvGen.kr(Env.asr(" +
      attack +
      " * " +
      scaled("attack") +
      ",1," +
      release +
      " * 0.7),gate)",
    ringing:
      "EnvGen.kr(Env.perc(0.001," +
      (Number(release) * 2.6 + 0.5).toFixed(3) +
      " * " +
      scaled("decay") +
      ",1,-3))",
  };
  let mix = "sound";
  if (has("air") || ["bow", "flute", "pipe", "reed"].includes(model))
    mix =
      "(" +
      mix +
      " + (BPF.ar(PinkNoise.ar(),(p * 6).clip(180,6200),0.63) * 0.4 * " +
      scaled("air") +
      "))";
  if (has("click") || model === "tine")
    mix =
      "(" +
      mix +
      " + (BPF.ar(WhiteNoise.ar(),(p * 5).clip(200,6000),0.75) * transient * 0.68 * " +
      scaled("click") +
      "))";
  for (const [axis, expr] of [
    ["body", "SinOsc.ar(p) * body * 0.23"],
    ["upper", "SinOsc.ar(p * 2) * upper * 0.45"],
    ["detune", "SinOsc.ar(p * (1 + (detune * 0.009))) * 0.26"],
    ["sweep", "SinOsc.ar(p,transient * sweep * 2) * 0.34"],
  ]) {
    if (has(axis) && !new RegExp("\\b" + axis + "\\b").test(vars.sound))
      mix = "(" + mix + " + (" + expr + "))";
  }
  if (has("trem"))
    mix =
      "(" +
      mix +
      " * (0.75 + (SinOsc.kr(hz) * 0.19 * " +
      scaled("trem") +
      ")))";
  if (has("drive") && !vars.sound.includes("drive"))
    mix = "(" + mix + " * drive * 1.44).tanh";
  const filtering =
    "LPF.ar(" +
    mix +
    ",(p * " +
    cut +
    " + 620 * " +
    scaled("cut") +
    ").clip(100,7300))";
  const oneShot = /敲击衰减|拨片衰减/.test(form);
  vars.output =
    "(" +
    filtering +
    " * envelope" +
    (decays ? " * ringing" : "") +
    (oneShot ? " * EnvGen.kr(Env.linen(0.001,(life - 0.026).max(0.001),0.025))" : "") +
    " * 0.92).tanh * 0.83";
  const used = new Set();
  function add(k) {
    if (used.has(k)) return;
    for (const v of Object.keys(vars))
      if (v !== k && new RegExp("\\b" + v + "\\b").test(vars[k])) add(v);
    used.add(k);
  }
  add("output");
  return (
    "SynthDef(\\" +
    id +
    ", { |out=0, freq=261.6256, gate=1, " + (oneShot ? "life=" + release + ", " : "") + "texture=0.5, shape=0.5|\n" +
    [...used].map((k) => "    var " + k + " = " + vars[k].replace(/ \* 1(?![.\d])/g,"") + ";").join("\n") +
    "\n    Out.ar(out, Pan2.ar(output," +
    (has("stereo")
      ? "SinOsc.kr(0.64) * " + scaled("stereo") + " * 0.46"
      : "0") +
    "));\n}).add;\n"
  );
}
