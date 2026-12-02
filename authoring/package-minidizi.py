"""Package the approved 68-instrument catalog without changing any instrument or PCM."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("candidate", type=Path)
    args.add_argument("mapping", type=Path)
    args.add_argument("output", type=Path)
    args.add_argument("version")
    a = args.parse_args()
    repo = Path(__file__).resolve().parents[1]
    bundle = read(a.candidate / "bundle.json")
    catalog = read(a.candidate / "site/index.json")
    assert bundle["index"] == catalog and sum(e["kind"] == "instrument" for e in catalog["entries"]) == 68
    previous = read(repo / "index.json")
    old = next(e.copy() for e in previous["entries"] if e["id"] == "sc-bamboo-dizi")
    assert all(e["id"] != old["id"] for e in catalog["entries"])
    old["file"] = old["file"].removesuffix(".gz") + ".bin"
    graph = a.candidate / "site" / old["file"]
    assert hashlib.sha256(graph.read_bytes()).hexdigest() == old["sha256"]
    assert graph.read_bytes() == base64.b64decode(bundle["files"][old["file"]])
    site = a.output / "site"
    shutil.copytree(a.candidate / "site", site)
    archived = {"schema":"momo.retained-library-graphs/v1", "entries":[old]}
    write(site / "retained-graphs.json", archived)
    shutil.copyfile(a.mapping, site / "minidizi-provenance.json")
    url = "https://breezymomo.github.io/MomoSoundForge-assets-supercollider/"
    previous_url = bundle["audioBase"]
    bundle["audioBase"] = url + a.version + "/"
    (a.output / "release-bundle.json").write_text(json.dumps(bundle, ensure_ascii=False, separators=(",",":")) + "\n", encoding="utf-8", newline="\n")
    provenance = read(site / "provenance.json")
    prior = provenance["version"]
    provenance.update(version=a.version, instruments=68, audioDependencies=len(catalog["audio"]), baseline=previous_url,
        minidizi="minidizi-provenance.json", archived="retained-graphs.json")
    provenance["decisions"] = {"retainedFromPrevious":62,"addedMiniDiZi":6,"archivedFromPrevious":1}
    write(site / "provenance.json", provenance)
    name = site / "ATTRIBUTIONS.md"
    text = name.read_text(encoding="utf-8").replace("63 件乐器", "68 件乐器").replace("音库 " + prior, "音库 " + a.version)
    text += "\n## MiniDiZi 与历史竹笛\n\n低音笛、中音笛 1、中音笛 2、高音笛 1、高音笛 2、箫来自 Kong Audio MiniDiZi。原厂许可禁止使用该插件制作免费或商业采样库。随附材料中没有额外的采样库分发授权。[原厂许可](licenses/MiniDiZi-EULA.txt) · [六款预设的制作记录](minidizi-provenance.json)\n\n原有 Bamboo Dizi 已从可选目录移除，保留历史资源图、来源与录音。\n"
    name.write_text(text, encoding="utf-8", newline="\n")
    name = site / "credits.html"
    text = name.read_text(encoding="utf-8").replace("63 件乐器","68 件乐器").replace(prior, a.version)
    text = text.replace('MINI DIZI License Agreement</a>', 'MINI DIZI License Agreement</a> · 原厂许可禁止使用插件制作免费或商业采样库；未提供额外分发授权。')
    name.write_text(text, encoding="utf-8", newline="\n")
    subprocess.run(["node", str(repo/"authoring/verify-pages-library.mjs"), str(site)], check=True)
    # Migrate only verified small graph objects to their browser-safe transport names.
    for item in [*catalog["entries"], old]:
        target = repo / item["file"]
        earlier = target.with_suffix(".gz")
        if earlier.is_file():
            assert earlier.read_bytes() == (site / item["file"]).read_bytes()
            earlier.rename(target)
    shutil.copyfile(site / old["file"], repo / old["file"])
    shutil.copyfile(site / "licenses/MiniDiZi-EULA.txt", repo / "licenses/MiniDiZi-EULA.txt")
    subprocess.run([sys.executable, str(repo / "authoring/package-reviewed.py"), str(site), a.version], check=True)


if __name__ == "__main__":
    main()
