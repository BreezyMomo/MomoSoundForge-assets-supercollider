// Each control changes named acoustic dimensions. Only dimensions used by the voice are emitted.
const response = {
  hollow: { pitch: -0.28, ratio: 0.29, color: -0.35 },
  size: { pitch: -0.75, time: 0.35 },
  weight: { pitch: -0.61, impact: 0.6, color: -0.23 },
  thickness: { pitch: -0.55, color: -0.57 },
  hard: { color: 0.85, impact: 0.38 },
  bright: { color: 0.6, ratio: 0.12 },
  soft: { color: -0.9, impact: -0.28 },
  warm: { color: -0.7, ratio: -0.11 },
  dark: { color: -0.9, pitch: -0.3 },
  tail: { time: 0.83 },
  speed: { time: -0.72 },
  rate: { pulse: 0.85 },
  interval: { pulse: -0.68 },
  density: { pulse: 0.75, rough: 0.41 },
  grain: { rough: 0.83, color: 0.25 },
  scatter: { motion: 0.85, pulse: -0.17 },
  tension: { pitch: 0.68, ratio: 0.23 },
  bend: { ratio: 0.52 },
  curve: { time: 0.41, ratio: 0.28 },
  direction: { ratio: 0.73 },
  wobble: { motion: 0.9 },
  air: { rough: 0.8, color: 0.42 },
  pressure: { impact: 0.65, color: 0.32 },
  width: { pan: 0.92, color: 0.21 },
  accent: { impact: 0.58, motion: 0.48 },
  distance: { color: -0.83, impact: -0.44 },
  pitch: { pitch: 0.9 },
  dissonance: { ratio: 0.45 },
  focus: { rough: -0.8, color: 0.33 },
};
const models = {
  wood: "SinOsc.ar(p) * 0.6 + (SinOsc.ar(p * r) * 0.32) + (BPF.ar(noise,p * 3.3,0.65) * strike * 1.4)",
  metal:
    "SinOsc.ar(p) * 0.42 + (SinOsc.ar(p * r) * 0.35) + (SinOsc.ar(p * r * 1.58) * strike * 0.48)",
  glass:
    "SinOsc.ar(p) * 0.5 + (SinOsc.ar(p * r) * 0.44) + (SinOsc.ar(p * 4.18) * strike * 0.24)",
  stone:
    "BPF.ar(noise,p * 2,0.77) * 1.1 + (SinOsc.ar(p * r) * 0.41) + (SinOsc.ar(p) * strike * 0.56)",
  thump:
    "SinOsc.ar(p * (1 + (strike * r))) * 0.87 + (LPF.ar(noise,p * 11) * strike * 0.64)",
  step: "SinOsc.ar(p * (1 + strike)) * 0.61 + (BPF.ar(noise,p * r * 2,0.92) * 1.5) + (LPF.ar(noise,p * 15) * strike * 0.54)",
  boing:
    "SinOsc.ar(p * (1 + (SinOsc.kr(hz) * mv * env * 0.48)) * r) * 0.72 + (LFTri.ar(p * 2.01) * strike * 0.3)",
  sweep:
    "BPF.ar(noise,(p * sweep).clip(45,9500),0.7) * 1.7 + (SinOsc.ar(p * sweep) * 0.13)",
  rub: "BPF.ar(noise,p * r,0.85) * (0.55 + (jitter * 0.65)) + (LPF.ar(noise,p * 4) * pulse * 0.65)",
  squeak:
    "SinOsc.ar(p * sweep * (1 + (SinOsc.kr(hz) * mv * 0.12))) * 0.6 + (BPF.ar(Saw.ar(p * r),p * 3,0.32) * 0.65)",
  wind: "BPF.ar(noise,p * (1 + (lfo * mv)),0.8) * 1.8 + (BPF.ar(noise,p * r * 2.1,0.18) * 0.74)",
  grit: "BPF.ar(noise,p * r,0.9) * (0.19 + (grains * 2.8)) + (SinOsc.ar(p * 0.16) * strike * 0.31)",
  bounce:
    "(SinOsc.ar(p * sweep) + (SinOsc.ar(p * r) * 0.57)) * (0.08 + (pulse * 0.79))",
  crackle: "HPF.ar(noise,p) * grains * 1.33 + (LPF.ar(noise,p * r) * 0.42)",
  drop: "SinOsc.ar(p * sweep) * 0.72 + (SinOsc.ar(p * sweep * r) * strike * 0.33)",
  water:
    "SinOsc.ar(p * (1 + (jitter * r))) * grains * 0.48 + (BPF.ar(noise,p * 2,0.85) * 1.24)",
  engine:
    "Saw.ar(p * (1 + (lfo * mv * 0.08))) * (0.22 + (pulse * 0.33)) + (BPF.ar(noise,p * r * 3,0.75) * 0.85) + (SinOsc.ar(p * 0.5) * 0.32)",
  voice:
    "BPF.ar(Pulse.ar(p * (1 + (lfo * 0.085)),0.31),p * r,0.47) * 1.7 + (SinOsc.ar(p) * 0.28) + (BPF.ar(noise,p * 9,0.45) * 0.33)",
  click:
    "(SinOsc.ar(p * sweep) * 0.67 + (HPF.ar(noise,p * r) * 0.26)) * (0.19 + (pulse * 0.81))",
  blip: "LFTri.ar(p * sweep * (1 + (LFPulse.kr(hz * 0.5) * 0.25))) * (0.15 + (pulse * 0.7)) + (SinOsc.ar(p) * strike * 0.18)",
  chime:
    "(SinOsc.ar(p) * 0.4 + (SinOsc.ar(p * r) * 0.4) + (SinOsc.ar(p * r * 1.5) * 0.35)) * (0.23 + (pulse * 0.77))",
  fanfare:
    "(LFTri.ar(p * melody) * 0.53 + (SinOsc.ar(p * melody * 1.5) * 0.35) + (Saw.ar(p * 0.5) * 0.2)) * (0.65 + (pulse * 0.3))",
  latch:
    "SinOsc.ar(p * (1 + strike)) * strike * 0.84 + (BPF.ar(noise,p * 6,0.8) * pulse * 0.95) + (SinOsc.ar(p * r) * (1 - strike) * 0.44)",
  heartbeat:
    "SinOsc.ar(p * (1 + (pulse * 0.4))) * (pulse + (counter * 0.42)) * 0.8",
  shatter:
    "(SinOsc.ar(p * r) * 0.44 + (SinOsc.ar(p * 3.37) * 0.3) + (HPF.ar(noise,p) * 0.57)) * (strike + (grains * 0.8))",
  breath:
    "BPF.ar(noise,p * sweep,0.85) * 1.7 + (BPF.ar(noise,p * 2.8,0.54) * (0.27 + (lfo * mv * 0.54)))",
  splash:
    "BPF.ar(noise,p * (1 + (strike * 3)),0.9) * 1.56 + (SinOsc.ar(p * sweep) * grains * 0.43)",
  skid: "SinOsc.ar(p * sweep * (1 + (jitter * 0.035))) * 0.47 + (BPF.ar(noise,p * r,0.82) * 1.45)",
  blast:
    "LPF.ar(noise,p * (4 + (strike * 28))) * 1.75 + (SinOsc.ar(p * (1 + (strike * r))) * 0.78) + (HPF.ar(noise,1100) * grains * 0.3)",
  rumble:
    "LPF.ar(noise,p * 6) * 2.7 + (SinOsc.ar(p * (1 + (lfo * 0.16))) * (0.51 + (jitter * 0.4)))",
  zap: "Pulse.ar(p * sweep,0.23) * 0.31 + (SinOsc.ar(p * sweep * r) * 0.43)",
  charge:
    "(SinOsc.ar(p * sweep) * 0.49 + (Saw.ar(p * 1.008 * sweep) * 0.26)) * (0.44 + (pulse * 0.56))",
  drone:
    "SinOsc.ar(p) * 0.52 + (SinOsc.ar(p * r) * (0.26 + (lfo * mv * 0.29))) + (BPF.ar(noise,p * 4,0.6) * 0.53)",
  rain: "HPF.ar(noise,p * 0.73) * (0.18 + (grains * 0.9)) + (BPF.ar(noise,(p * r).min(6500),0.7) * 0.73)",
  forest:
    "BPF.ar(noise,810,0.8) * 0.85 + (SinOsc.ar(p * (1 + (lfo * 0.28))) * grains * 0.37)",
  insects:
    "(SinOsc.ar(p) * 0.49 + (SinOsc.ar(p * r) * 0.28)) * pulse * (0.14 + (SinOsc.kr(1.6).max(0) * 0.86))",
  drips:
    "SinOsc.ar(p * (1 + (pulse * r))) * pulse * 0.71 + (BPF.ar(noise,p * 0.38,0.72) * 0.42)",
  surf: "BPF.ar(noise,p * (1 + (pulse * r)),0.92) * (0.22 + (pulse * 1.75))",
  bird: "SinOsc.ar(p * (1 + (lfo * 0.26)) * sweep) * (0.16 + (pulse * 0.67))",
  hoot: "(SinOsc.ar(p * sweep) * 0.77 + (SinOsc.ar(p * 2) * 0.12)) * (0.08 + (pulse * 0.92))",
  bark: "(BPF.ar(Saw.ar(p * sweep),p * r,0.73) * 1.5 + (SinOsc.ar(p) * 0.33) + (LPF.ar(noise,p * 8) * 0.48)) * (0.36 + (pulse * 0.64))",
  rail: "(BPF.ar(noise,p * r,0.8) * 1.55 + (SinOsc.ar(p) * 0.49)) * (0.22 + pulse + (counter * 0.51))",
  radio:
    "(BPF.ar(noise,p * sweep,0.62) * 1.6) + (SinOsc.ar(p * r) * pulse * 0.3)",
};
export function effectCode(id, recipe, form) {
  const [model, base, life, ratio, rate, a, b] = recipe;
  if (!models[model] || !response[a] || !response[b])
    throw Error(id + " unknown voice or control");
  const dim = (key) =>
    [a, b].reduce(
      (s, mode, i) =>
        response[mode][key]
          ? "(" +
            s +
            " - " +
            (response[mode][key] * 0.875).toFixed(4) +
            " + (" +
            ["texture", "shape"][i] +
            " * " +
            (response[mode][key] * 1.75).toFixed(4) +
            "))"
          : s,
      "1",
    );
  const continuous = form !== "单次";
  const names = {
    p: "freq * " + dim("pitch"),
    r: ratio + " * " + dim("ratio"),
    hz: rate + " * " + dim("pulse"),
    tm: [a, b].some((k) => response[k].time)
      ? "life * " +
        dim("time") +
        " * " +
        (
          1 /
          (1 +
            0.875 *
              (Math.abs(response[a].time ?? 0) +
                Math.abs(response[b].time ?? 0)))
        ).toFixed(4)
      : "life",
    mv: "0.53 * " + dim("motion"),
    sweep: "XLine.kr(1,r.max(0.05),tm * 0.82)",
    noise: "PinkNoise.ar()",
    strike: "EnvGen.kr(Env.perc(0.001,tm * 0.19))",
    lfo: "SinOsc.kr(hz)",
    pulse: "(SinOsc.kr(hz,1.57) * 0.5 + 0.5).squared.squared",
    counter: "(SinOsc.kr(hz,0.02) * 0.5 + 0.5).squared.squared",
    jitter: "SinOsc.kr(hz * 1.37) * SinOsc.kr(hz * 0.73)",
    grains: "((jitter * 0.5) + 0.5).squared.squared",
    melody:
      "EnvGen.kr(Env([1,1,1.25,1.25,1.5,1.5,r,r],[0.2,0.004,0.19,0.004,0.2,0.004,0.39]),timeScale:tm)",
    env: continuous
      ? "EnvGen.kr(Env.linen(0.025,(tm * 0.85).max(0.01),tm * 0.13))"
      : [
            "sweep",
            "charge",
            "breath",
            "splash",
            "squeak",
            "skid",
            "water",
            "surf",
          ].includes(model)
        ? "EnvGen.kr(Env.perc(tm * 0.19,tm * 0.78,1,-1.7))"
        : [
              "fanfare",
              "blip",
              "chime",
              "bird",
              "latch",
              "hoot",
              "voice",
              "radio",
            ].includes(model)
          ? "EnvGen.kr(Env.linen(0.004,tm * 0.42,tm * 0.56))"
          : "EnvGen.kr(Env.perc(0.003,tm * 0.97,1,-3.8))",
    sound: models[model],
  };
  // Some gestures act on the whole event (e.g. a heavier step or a wider hiss).
  const has = (k) => [a, b].some((m) => response[m][k]);
  let mix = "sound";
  if (has("rough") && !(a === "density" || b === "density"))
    mix =
      "(" +
      mix +
      " + (BPF.ar(noise,(p * 3).min(5500),0.72) * " +
      dim("rough") +
      " * 0.38))";
  if (has("color"))
    mix =
      "LPF.ar(" +
      mix +
      ", ((p * 1.7 + 1150).min(3600) * " +
      dim("color") +
      ").clip(140,6800))";
  if (has("motion") && !/\bmv\b/.test(names.sound))
    mix = "(" + mix + " * (0.8 + (lfo * mv * 0.32)))";
  if (has("pulse") && !/pulse|grains|jitter|lfo|hz/.test(names.sound))
    mix = "(" + mix + " * (0.68 + (pulse * 0.32)))";
  if (has("ratio") && !/\br\b|sweep|melody/.test(names.sound))
    mix = "(" + mix + " + (SinOsc.ar(p * r) * 0.17))";
  names.output =
    "(" + mix + " * env * " + dim("impact") + " * 0.83).tanh * 0.77";
  const pan = has("pan")
    ? "SinOsc.kr(0.73) * (" + dim("pan") + " - 0.18) * 0.49"
    : "0";
  const used = new Set();
  function add(k) {
    if (used.has(k)) return;
    for (const v of Object.keys(names))
      if (v !== k && new RegExp("\\b" + v + "\\b").test(names[k])) add(v);
    used.add(k);
  }
  add("output");
  return (
    "SynthDef(\\" +
    id +
    ", { |out=0, freq=" +
    base +
    ", life=" +
    life +
    ", texture=0.5, shape=0.5|\n" +
    [...used]
      .map(
        (k) =>
          "    var " +
          k +
          " = " +
          names[k].replace(/ \* 1(?![.\d])/g, "") +
          ";",
      )
      .join("\n") +
    "\n    Out.ar(out, Pan2.ar(output," +
    pan +
    "));\n}).add;\n"
  );
}
