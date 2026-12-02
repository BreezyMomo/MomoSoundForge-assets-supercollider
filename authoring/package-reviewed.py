"""Package an already validated site and update the small distributable resource repo."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import zipfile


def main(site, version):
    repo = Path(__file__).resolve().parents[1]
    bundle = site.parent / "release-bundle.json"
    catalog = json.loads((site / "index.json").read_bytes())
    package = json.loads(bundle.read_bytes())
    assert package["index"] == catalog
    assert package["audioBase"].endswith("/" + version + "/")
    assert json.loads((site / "provenance.json").read_bytes())["version"] == version
    archive = site.parent / f"supercollider-studio-{version}.zip"
    with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_STORED) as output:
        for path in sorted(p for p in site.rglob("*") if p.is_file()):
            item = zipfile.ZipInfo(path.relative_to(site).as_posix(), (2026, 1, 1, 0, 0, 0))
            item.external_attr = 0o100644 << 16
            with output.open(item, "w") as dest, path.open("rb") as src:
                shutil.copyfileobj(src, dest)
    with archive.open("rb") as stream:
        checksum = hashlib.file_digest(stream, "sha256").hexdigest()
    for path in site.iterdir():
        if path.is_file():
            shutil.copyfile(path, repo / path.name)
    for entry in catalog["entries"]:
        shutil.copyfile(site / entry["file"], repo / entry["file"])
    shutil.copyfile(bundle, repo / "bundle.json")
    pin = {"tag": version, "asset": archive.name, "sha256": checksum,
           "bytes": archive.stat().st_size, "directory": version}
    (repo / "release.json").write_text(json.dumps(pin, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(pin))


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(), sys.argv[2])
