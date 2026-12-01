// These assignments describe how to write a chord for the specific authored instrument.
// Omitted instruments keep their ordinary note or drum-hit editing behavior.
export const chordActions = new Map([
  ["sc-nylon-guitar", "strum"],
  ["sc-steel-string-guitar", "strum"],
  ["sc-clean-electric-guitar", "strum"],
  ["sc-distorted-electric-guitar", "strum"],
  ["sc-harp", "sequential-pluck"],
  ["sc-banjo", "sequential-pluck"],
  ["sc-guzheng", "sequential-pluck"],
  ["sc-pipa", "sequential-pluck"],
  ["sc-shamisen", "sequential-pluck"],
  ["sc-steel-tongue-drum", "sequential-strike"],
  ["sc-marimba", "sequential-strike"],
  ["sc-glockenspiel", "sequential-strike"],
  ["sc-vibraphone", "sequential-strike"],
  ["sc-synth-steelpan", "sequential-strike"],
  ["sc-lightweight-synth-piano", "arpeggiate"],
  ["sc-electric-piano", "arpeggiate"],
  ["sc-felt-piano", "arpeggiate"],
  ["sc-clavinet", "arpeggiate"],
  ["sc-tonewheel-organ", "arpeggiate"],
  ["sc-pipe-organ", "arpeggiate"],
  ["sc-accordion", "arpeggiate"],
  ["sc-music-box", "arpeggiate"],
  ["sc-kalimba", "arpeggiate"],
  ["sc-triangle-keys", "arpeggiate"],
  ["sc-synth-pluck", "arpeggiate"],
  ["sc-wind-chime-keys", "arpeggiate"],
]);

export function applyChordAction(entryId, instrument) {
  const chordAction = chordActions.get(entryId);
  if (!chordAction) return;
  const existing = instrument.performance;
  instrument.performance = {
    kind: "pitch", ...existing,
    settings: { ...existing?.settings, chordAction },
  };
}
