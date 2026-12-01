// Order is the original authored keyboard assignment, starting at the recipe's low key.
// IDs identify equivalent drum parts across kits; labels and synthesis recipes may differ.
const part = (id, en, zh, voice, base, displayEn = en) => ({ id, en, zh, voice, base, displayEn });
export const drumKits = {
  "sc-electronic-drum-kit": [
    part("kick", "Kick", "底鼓", "thump", 54),
    part("snare", "Snare", "军鼓", "step", 212),
    part("clap", "Clap", "拍手", "crackle", 1340),
    part("rim", "Rim", "鼓边击", "wood", 630),
    part("closed-hat", "Closed hat", "闭合踩镲", "rain", 4800),
    part("open-hat", "Open hat", "开放踩镲", "rain", 3600),
    part("tom", "Tom", "通鼓", "boing", 122),
    part("cowbell", "Cowbell", "牛铃", "metal", 640),
  ],
  "sc-chiptune-drum-kit": [
    part("kick", "Bit kick", "芯片底鼓", "zap", 96),
    part("snare", "Noise snare", "噪声军鼓", "crackle", 780),
    part("clap", "Bit clap", "芯片拍手", "click", 1460),
    part("rim", "Laser rim", "激光鼓边击", "zap", 790),
    part("closed-hat", "Noise hat", "噪声闭合踩镲", "grit", 3700),
    part("open-hat", "Long hat", "长音开放踩镲", "rain", 2800),
    part("tom", "Chip tom", "芯片通鼓", "boing", 182),
    part("bit-ping", "Bit ping", "芯片叮音", "blip", 870),
  ],
  "sc-acoustic-style-drum-kit": [
    part("kick", "Bass drum", "底鼓", "thump", 61),
    part("snare", "Snare", "军鼓", "step", 188),
    part("cross-stick", "Cross stick", "横棒击鼓边", "wood", 490),
    part("floor-tom", "Floor tom", "落地通鼓", "wood", 102),
    part("closed-hat", "Closed hat", "闭合踩镲", "rain", 4100),
    part("open-hat", "Open hat", "开放踩镲", "shatter", 2600),
    part("high-tom", "High tom", "高音通鼓", "wood", 193),
    part("ride", "Ride", "叮叮镲", "metal", 1030),
  ],
  "sc-hand-drum-kit": [
    part("djembe-bass", "Djembe bass", "金贝鼓低音", "thump", 92),
    part("open-tone", "Open tone", "开音", "wood", 234),
    part("slap", "Slap", "掌掴音", "step", 395),
    part("muted-touch", "Muted touch", "闷击", "wood", 348),
    part("finger-tap", "Finger tap", "指尖轻击", "stone", 510),
    part("heel", "Heel", "掌根击", "thump", 143),
    part("bongo-low", "Bongo low", "邦戈鼓低音", "wood", 285),
    part("bongo-high", "Bongo high", "邦戈鼓高音", "wood", 417),
  ],
  "sc-taiko-kit": [
    part("odaiko", "Odaiko", "大太鼓", "thump", 46),
    part("chu-low", "Chu low", "中太鼓低音", "wood", 78),
    part("chu-high", "Chu high", "中太鼓高音", "wood", 118),
    part("shime", "Shime", "绳紧太鼓", "wood", 237),
    part("rim", "Rim", "鼓边击", "stone", 490),
    part("bachi", "Bachi", "鼓棒敲击", "wood", 710),
    part("muted-drum", "Muted drum", "闷音太鼓", "thump", 98),
    part("roll", "Roll", "滚奏", "bounce", 154),
  ],
  "sc-orchestral-percussion-kit": [
    part("gran-cassa", "Gran cassa", "管弦大鼓", "thump", 45),
    part("snare", "Field drum", "管弦军鼓", "step", 167, "Orchestral snare"),
    part("tambourine", "Tambourine", "铃鼓", "shatter", 1100),
    part("wood-block", "Wood block", "木鱼", "wood", 543),
    part("triangle", "Triangle", "三角铁", "glass", 2350),
    part("cymbal", "Cymbal", "钹", "rain", 2140),
    part("timpani", "Timpani", "定音鼓", "boing", 117),
    part("tam-tam", "Tam-tam", "大锣", "metal", 128),
  ],
};

export function drumPerformance(instrumentId, firstKey) {
  const pads = drumKits[instrumentId].map(({ id, displayEn: en, zh }, i) => ({
    id, midi: firstKey + i, name: en, names: { zh, en },
  }));
  return { kind: "drums", pads };
}
