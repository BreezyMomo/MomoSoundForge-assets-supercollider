"""Build the entire Pages site from immutable GitHub Release pins."""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile


def checked_lock(raw):
    lock = json.loads(raw)
    for key in ("tag", "asset", "directory"):
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,126}", lock[key]):
            raise ValueError(f"Invalid release {key}")
    if (lock["tag"].lower() == "latest" or lock["directory"].lower() == "latest"
            or not lock["asset"].endswith(".zip")
            or not re.fullmatch(r"[0-9a-f]{64}", lock["sha256"])
            or not isinstance(lock["bytes"], int) or not 0 < lock["bytes"] <= 1024**3):
        raise ValueError("Invalid release pin")
    return lock


def release_pins():
    # Pages replaces its entire site. Rebuild older pinned directories on every deployment.
    commits = subprocess.check_output(["git", "rev-list", "--first-parent", "HEAD", "--", "release.json"], text=True).splitlines()
    locks = [checked_lock(Path("release.json").read_bytes())]
    for commit in commits:
        locks.append(checked_lock(subprocess.check_output(["git", "show", f"{commit}:release.json"])))
    versions = {}
    for lock in locks:
        previous = versions.setdefault(lock["directory"], lock)
        if previous != lock:
            raise ValueError(f"Cannot replace an immutable directory: {lock['directory']}")
    return versions.values()


def zip_path(name):
    if not name or "\\" in name or ":" in name or any(ord(c) < 32 for c in name):
        raise ValueError(f"Invalid ZIP path: {name!r}")
    parts = name.rstrip("/").split("/")
    if any(p in ("", ".", "..") for p in parts):
        raise ValueError(f"Invalid ZIP path: {name!r}")
    return PurePosixPath(*parts)


def unpack(archive, output, lock):
    with archive.open("rb") as stream:
        if archive.stat().st_size != lock["bytes"] or hashlib.file_digest(stream, "sha256").hexdigest() != lock["sha256"]:
            raise ValueError(f"Release archive has changed: {lock['asset']}")
    with zipfile.ZipFile(archive) as package:
        items = package.infolist()
        if len(items) > 20000 or sum(i.file_size for i in items) > 1024**3:
            raise ValueError("Release exceeds the Pages site budget")
        paths = {i.filename: zip_path(i.filename) for i in items}
        if len(paths) != len(items):
            raise ValueError("Duplicate ZIP name")
        # Accept either a flat archive or a single enclosing directory.
        indexes = [p for p in paths.values() if p.name == "index.json" and len(p.parts) <= 2]
        if PurePosixPath("index.json") in indexes:
            prefix = PurePosixPath(".")
        elif len(indexes) == 1:
            prefix = indexes[0].parent
        else:
            raise ValueError("Missing or ambiguous library index.json")
        output.mkdir(parents=True, exist_ok=False)
        for item in items:
            kind = stat.S_IFMT(item.external_attr >> 16)
            if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError(f"Only regular files and directories are allowed: {item.filename}")
            path = output / paths[item.filename].relative_to(prefix)
            if item.is_dir():
                path.mkdir(parents=True, exist_ok=True)
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                with package.open(item) as src, path.open("xb") as dest:
                    shutil.copyfileobj(src, dest)
    subprocess.run(["node", "authoring/verify-pages-library.mjs", str(output)], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--local-archives", type=Path, help="Read identical, hash-pinned ZIP files from this directory")
    args = parser.parse_args()
    root = args.output
    root.mkdir(parents=True, exist_ok=True)
    if any(root.iterdir()):
        raise ValueError("Output must be empty")
    publish = os.environ.get("PUBLISH", "false").lower() == "true"
    for lock in release_pins():
        with tempfile.TemporaryDirectory() as temp:
            if args.local_archives is not None:
                archive = args.local_archives / lock["asset"]
            else:
                tag, asset = lock["tag"], lock["asset"]
                if publish:
                    draft = subprocess.check_output(["gh", "release", "view", tag, "--json", "isDraft", "--jq", ".isDraft"], text=True).strip()
                    if draft != "false":
                        raise ValueError(f"Publish the fixed Release before deploying {tag}")
                subprocess.run(["gh", "release", "download", tag, "--pattern", asset, "--dir", temp], check=True)
                archive = Path(temp) / asset
            unpack(archive, root / lock["directory"], lock)
            print(f"Verified {lock['directory']}: {lock['sha256']}", flush=True)


if __name__ == "__main__":
    main()
