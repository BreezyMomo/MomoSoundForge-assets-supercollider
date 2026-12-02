import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve, join, dirname } from "node:path";
import { instrumentCode } from "./instruments.mjs";
import { drumKits, drumPerformance } from "./drumKits.mjs";
import { unlistedInstrumentIds } from "./catalog.mjs";
import { applyChordAction } from "./chordActions.mjs";
import { addProfileGraph, createProfileTable, profileManifest } from "./performanceProfiles.mjs";
import { effectCode } from "./effects.mjs";

if (!process.argv[2])
  throw Error("Pass the MomoSoundForge editor checkout as the first argument.");
const root = resolve(process.argv[2]);
const sourceRoot = fileURLToPath(new URL("../", import.meta.url));
const outputArg = process.argv.indexOf("--output-dir");
if (outputArg !== -1 && !process.argv[outputArg + 1]) throw Error("Missing output directory");
const out = outputArg === -1 ? sourceRoot : resolve(process.argv[outputArg + 1]);
const require = createRequire(join(root, "package.json"));
const { createServer } = await import(
  pathToFileURL(require.resolve("vite")).href
);
const vite = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true },
  appType: "custom",
});
const mod = (file) => vite.ssrLoadModule("/src/" + file + ".ts");
const input = async (name) =>
  (await readFile(new URL(name, import.meta.url), "utf8")).replace(
    /\r\n/g,
    "\n",
  );
const hash = (b) => createHash("sha256").update(b).digest("hex");
const plan = JSON.parse(await input("plan.json"));
const profiles = createProfileTable(JSON.parse(await readFile(join(sourceRoot, "performance-profiles.json"), "utf8")));
const recipes = new Map(
  (await Promise.all(["effects.txt", "instruments.txt"].map(input)))
    .join("\n")
    .split(/\r?\n/)
    .filter((x) => x && !x.startsWith("#"))
    .map((line) => {
      const [name, args] = line.split("|");
      return [name, args.trim().split(/\s+/)];
    }),
);
const cues = JSON.parse(await input("cues/controls.json"));
const native = {
  "Bamboo Dizi": "flute",
  "Steel Tongue Drum": "drum",
};
const families = [
  "Material resonance",
  "Impact and attack",
  "Friction and airflow",
  "Particles and debris",
  "Fluids and weather",
  "Tones and motors",
  "Interface",
  "Pickups and rewards",
  "Health and progression",
  "Character movement",
  "Footsteps",
  "Melee and impacts",
  "Projectiles and blasts",
  "Magic and elements",
  "Doors and mechanisms",
  "Props and materials",
  "Water, fire and weather",
  "Ambient scenes",
  "Animals and insects",
  "Character and creature voices",
  "Vehicles and propulsion",
  "Science fiction and devices",
  "Building and gathering",
  "Narrative cues",
  "Keyboards and organs",
  "Guitars and harps",
  "Bass",
  "Bowed strings",
  "Woodwinds and reeds",
  "Brass",
  "Traditional instruments",
  "Pitched percussion",
  "Drum kits",
  "Synth leads",
  "Synth pads",
  "Character keys",
];
const categories = [
  ...new Set(plan.flatMap((g) => g.rows.map((r) => r.category))),
];
assert.equal(categories.length, families.length);
const failures = [];
const provenance = "MomoSoundForge · SuperCollider procedural collection";
const index = {
  schema: "momo.remote-sound-library/v1",
  libraryId: "momo-supercollider-studio",
  name: "SuperCollider Studio",
  entries: [],
  audio: [],
};
const labels = {},
  files = {},
  renders = new Set();
const indexUrl = "https://library.invalid/index.json";
const abortSample = () => {
  throw Error("A procedural voice must be self-contained");
};
const checkOnly = process.argv.includes("--verify");
const checkControls =
  process.argv.includes("--verify") || process.argv.includes("--controls");
const write = async (path, bytes) => {
  const target = join(out, path);
  if (checkOnly) {
    assert.deepEqual(
      await readFile(target),
      Buffer.from(bytes),
      path + " changed",
    );
    return;
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
};
try {
  const { authoredSynth, synthParameters } = await mod("synthesizers");
  const { withScDefaults } = await mod("supercollider/parameters");
  const { noteTrackDefinition } = await mod("soundDefinitions");
  const { resourceFromDefinition, resourceProject } =
    await mod("soundResources");
  const { createStarterVoice } = await mod("phraseEditing");
  const { sealResource, openResourceGraph } = await mod("resourceGraph");
  const { parseRemoteIndex, createRemoteLoader } = await mod("remoteLibrary");
  const { packProject, unpackProject } = await mod("resourcePackage");
  const { prepareScEngine } = await mod("supercollider/runtime"),
    { renderProject, encodeWav } = await mod("engine");
  await prepareScEngine(
    async () =>
      Uint8Array.from(
        await readFile(
          join(
            root,
            "node_modules/supersonic-scsynth-core/wasm/clockwork-scsynth.wasm",
          ),
        ),
      ).buffer,
  );
  const piano = await input("piano.scd");
  function synth(source, name, id, row, vars = ["texture", "shape"]) {
    const def = authoredSynth(source, name, id);
    def.scProgram.controls = vars.map((variable, i) => ({
      variable,
      name: row.controls[i],
      ...(row.controlEnds?.[variable] && { ends: row.controlEnds[variable] }),
      min: variable === "resonance" ? 0.25 : 0,
      max: variable === "resonance" ? 1.7 : 1,
      step: 0.01,
    }));
    return def;
  }
  for (const { role, rows } of plan)
    for (const row of rows) {
      try {
        const key = row.en
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/-$/, ""),
          id = "sc-" + key,
          scName =
            "momo" +
            key
              .split("-")
              .map((x) => x[0].toUpperCase() + x.slice(1))
              .join("");
        if (role === "instrument" && unlistedInstrumentIds.has(id)) continue;
        const recipe = recipes.get(row.en);
        let resource;
        const cue = cues[row.en];
        if (cue) {
          const voice = authoredSynth(await input("cues/" + cue.source), row.zh, id);
          voice.scProgram.controls = [cue.control];
          voice.initialGain = 0.88;
          voice.defaults.release = 0;
          voice.defaults.cutoff = 20000;
          resource = resourceFromDefinition(voice, id);
        } else if (native[row.en]) {
          const d = createStarterVoice(native[row.en]);
          d.instrument.id = id;
          d.instrument.name = row.zh;
          d.instrument.regions.forEach((r, i) => {
            r.id = id + "-" + i;
            r.synth.id = id + "-voice";
          });
          resource = resourceFromDefinition(d, id);
        } else if (role !== "instrument") {
          const source = effectCode(scName, recipe, row.form);
          resource = resourceFromDefinition(synth(source, row.zh, id, row), id);
        } else {
          const [model, lo, hi, ratio, cut, at, release, a, b] = recipe;
          const regionVoice = (source, name, sub, vars) =>
            noteTrackDefinition(synth(source, name, sub, row, vars)).instrument
              .regions[0];
          const keyRange = { low: +lo, high: +hi };
          const regions =
            model === "kit"
              ? drumKits[id].map(({ en: name, voice, base }, i) => {
                  const duration =
                      Number(release) *
                      [1, 0.75, 0.48, 0.36, 0.28, 1.8, 1.15, 1.42][i];
                  const controls = [a, b].map(
                    (x) =>
                      ({
                        ring: "tail",
                        size: "size",
                        weight: "weight",
                        tension: "tension",
                        bright: "bright",
                        soft: "soft",
                        pressure: "pressure",
                        grain: "grain",
                      })[x],
                  );
                  const hit = effectCode(
                    scName + i,
                    [
                      voice,
                      base,
                      duration.toFixed(4),
                      [2.6, 2.23, 1.81, 1.69, 2.9, 3.24, 1.3, 2.72][i],
                      7 + i * 2,
                      ...controls,
                    ],
                    "单次",
                  ).replace(/var p = freq/, "var p = " + base);
                  return {
                    ...regionVoice(hit, name, id + "-" + i),
                    keyLow: +lo + i,
                    keyHigh: +lo + i,
                    rootMidi: +lo + i,
                    fixedPitch: true,
                    gainDb: /hat/i.test(name) ? 7 : 0,
                    playback: "one-shot",
                    releaseSeconds: duration,
                  };
                })
              : [
                  {
                    ...regionVoice(
                      model === "piano"
                        ? piano
                        : instrumentCode(scName, recipe, row.form),
                      row.zh,
                      id + "-voice",
                      model === "piano" ? ["hardness", "resonance"] : undefined,
                    ),
                    keyLow: +lo,
                    keyHigh: +hi,
                    rootMidi: Math.max(+lo, Math.min(+hi, 60)),
                    playback: /敲击衰减|拨片衰减/.test(row.form)
                      ? "one-shot"
                      : "gate",
                    releaseSeconds: +release,
                  },
                ];
          regions.forEach((r, i) => (r.id = id + "-region-" + i));
          resource = resourceFromDefinition(
            {
              schema: "momo.instrument/v1",
              assets: {},
              instrument: {
                id,
                name: row.zh,
                source: provenance,
                keyRange,
                regions,
                ...(model === "kit" && { performance: drumPerformance(id, keyRange.low) }),
              },
            },
            id,
          );
        }
        if (role === "instrument") applyChordAction(id, resource.payload.instrument);
        Object.assign(resource, {
          id,
          category: row.category,
          description: row.use,
        });
        const p = resourceProject(resource, true),
          audio = renderProject(p, 16000);
        assert(
          Number.isFinite(audio.rms) &&
            audio.rms > 0.001 &&
            audio.sourcePeak < 1.2,
          "inaudible or overload rms=" +
            audio.rms +
            " peak=" +
            audio.sourcePeak,
        );
        const wav = hash(new Uint8Array(encodeWav(audio)));
        assert(!renders.has(wav), "duplicate waveform");
        renders.add(wav);
        // Noise comes from scsynth, so keep the actual preview buffer for waveform and loudness validation.
        const preview = Array.from({ length: 48 }, (_, i) => {
          let max = 0;
          for (
            let n = Math.floor((audio.left.length * i) / 48),
              end = Math.floor((audio.left.length * (i + 1)) / 48);
            n < end;
            n++
          )
            max = Math.max(max, Math.abs(audio.left[n]));
          return +Math.min(1, max).toFixed(4);
        });
        resource.preview = preview;
        const graph = await sealResource(resource, abortSample);
        const opened = await openResourceGraph(graph);
        assert.equal(opened.audio.size, 0);
        const bytes = Buffer.from(JSON.stringify(graph)),
          gz = gzipSync(bytes, { level: 9 }),
          file = "graphs/" + id + ".json.gz";
        gz[9] = 255; // Use the platform-independent OS field in the gzip header.
        await write(file, gz);
        files[file] = gz.toString("base64");
        index.entries.push({
          id,
          contentId: graph.root,
          name: row.zh,
          names: { zh: row.zh, en: row.en },
          kind: resource.kind,
          generation: "synth",
          category: row.category,
          description: row.use,
          preview,
          file,
          bytes: gz.length,
          decodedBytes: bytes.length,
          sha256: hash(gz),
        });
        addProfileGraph(profiles, index.entries.at(-1), graph);
        const english = recipe
          ? (role === "instrument" ? recipe.slice(-2) : recipe.slice(5)).map(
              (k) =>
                ({
                  hard: "Hardness",
                  ring: "Resonance",
                  soft: "Softness",
                  trem: "Tremolo depth",
                  damp: "Damping",
                  air: "Breath and noise",
                  pan: "Stereo movement",
                  vib: "Vibrato depth",
                  tail: "Decay time",
                  rate: "Pulse rate",
                  interval: "Pulse interval",
                  weight: "Weight",
                  grain: "Roughness",
                  bright: "Brightness",
                  time: "Duration",
                  hollow: "Hollowness",
                  bend: "Pitch sweep",
                  size: "Size",
                  warm: "Warmth",
                  dark: "Darkness",
                  density: "Density",
                  mv: "Movement",
                  hz: "Rate",
                  width: "Width",
                  inharm: "Inharmonicity",
                  body: "Body resonance",
                  drive: "Drive",
                  delay: "Onset spread",
                })[k] ?? k[0].toUpperCase() + k.slice(1),
            )
          : [];
        labels[id] = {
          role,
          englishControls: cue ? [cue.englishControl] : english,
          family: families[categories.indexOf(row.category)],
          controls: cue ? [cue.control.name] : row.controls,
          form: row.form,
          ...(native[row.en] ? { enginePreset: native[row.en] } : {}),
          ...(cue ? { libraryKey: cue.libraryKey } : {}),
        };
        if (checkControls) {
          const reopened = await unpackProject(
            await packProject(resourceProject(opened.resource, true)),
          );
          const exportAudio = renderProject(reopened, 48000);
          assert(
            Number.isFinite(exportAudio.rms) &&
              exportAudio.rms > 0.0005 &&
              exportAudio.sourcePeak < 1.1,
            "48 kHz render level",
          );
          assert.equal(
            hash(new Uint8Array(encodeWav(exportAudio))),
            hash(new Uint8Array(encodeWav(renderProject(p, 48000)))),
            "48 kHz WAV round trip",
          );
          assert.equal(
            hash(new Uint8Array(encodeWav(renderProject(reopened, 16000)))),
            wav,
            "unstable share round trip",
          );
          {
            const player = reopened.inputs[0].player,
              score = player.score,
              inst = score?.instruments[0];
            const regions = inst?.regions ?? [null];
            const kitHashes = new Set();
            for (const region of regions) {
              if (region)
                score.notes[0].midi = Math.max(
                  region.keyLow,
                  Math.min(region.keyHigh, region.rootMidi),
                );
              const voice = region?.synth ?? player.synth;
              const render = () => renderProject(reopened, 16000);
              for (const parameter of synthParameters(voice)) {
                const target = region ?? player,
                  prior = target.synthValues ?? {};
                const variation = [];
                for (const val of [parameter.min, parameter.max]) {
                  target.synthValues = { ...prior, [parameter.variable]: val };
                  const result = parameter.bind && !region
                    ? renderProject(resourceProject({ ...resource, payload: { ...voice, scProgram: {
                        ...voice.scProgram, source: withScDefaults(voice.scProgram.source, { [parameter.variable]: val }),
                      } } }), 16000)
                    : render();
                  assert(
                    Number.isFinite(result.rms) && result.rms > 0.0002,
                    "silent control " +
                      parameter.name +
                      " / " +
                      voice.name +
                      " rms=" +
                      result.rms,
                  );
                  variation.push(result.left);
                }
                let delta = 0;
                for (let n = 0; n < Math.min(variation[0].length, variation[1].length); n++)
                  delta += (variation[0][n] - variation[1][n]) ** 2;
                assert(
                  Math.sqrt(delta / variation[0].length) > 0.00008,
                  "inaudible parameter " +
                    parameter.variable +
                    " " +
                    parameter.name,
                );
                target.synthValues = prior;
              }
              if (region) {
                const hit = hash(new Uint8Array(encodeWav(render())));
                assert(!kitHashes.has(hit), "duplicate kit key");
                kitHashes.add(hit);
                for (const midi of [region.keyLow, region.keyHigh]) {
                  score.notes[0].midi = midi;
                  assert(render().rms > 0.00015, "silent note " + midi);
                }
              }
            }
          }
        }
      } catch (e) {
        failures.push(row.en + ": " + e.message);
      }
    }
  assert.equal(failures.length, 0, failures.join("\n"));
  assert.deepEqual(
    plan.map((g) => g.rows.length),
    [24, 144, 72],
  );
  assert.equal(recipes.size, 227);
  assert.equal(index.entries.filter(entry => entry.kind === "instrument").length, 63);
  assert.equal(Object.keys(cues).length, 11);
  const parsed = parseRemoteIndex(index, indexUrl);
  const provider = createRemoteLoader(
    parsed,
    indexUrl,
    async (url) =>
      new Response(
        Buffer.from(files[new URL(url).pathname.slice(1)], "base64"),
      ),
  );
  for (const e of parsed.entries) assert.equal((await provider(e)).id, e.id);
  await write("index.json", JSON.stringify(index) + "\n");
  const performanceProfiles = profileManifest(profiles);
  await write("performance-profiles.json", JSON.stringify(performanceProfiles, null, 2) + "\n");
  await write("bundle.json", JSON.stringify({ index, labels, files, performanceProfiles }) + "\n");
  console.log(
    "Validated " +
      renders.size +
      " distinct offline sounds, " +
      index.audio.length +
      " audio dependencies." +
      (checkControls
        ? " All control endpoints, instrument range boundaries and share round trips passed."
        : ""),
  );
} finally {
  await vite.close();
}
