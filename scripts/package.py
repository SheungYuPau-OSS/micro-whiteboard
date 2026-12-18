"""Make local, reproducible release candidates. No uploads, credentials or deployment."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_STORED

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
OUT = ROOT / "artifacts"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def make_zip(target: Path, files: dict[str, bytes]) -> None:
    # Store bytes verbatim to avoid compression-library and timestamp variance.
    with ZipFile(target, "w", compression=ZIP_STORED) as archive:
        for name, body in sorted(files.items()):
            assert not name.startswith("/") and ".." not in Path(name).parts
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, body)
    with ZipFile(target) as archive:
        assert archive.testzip() is None
        assert archive.namelist() == sorted(files)
        for name, body in files.items():
            assert archive.read(name) == body


def main() -> None:
    OUT.mkdir(exist_ok=True)
    base = "ssd-whiteboard-" + VERSION
    plugin = OUT / (base + "-desktop.zip")
    html = OUT / (base + ".html")
    runtime = OUT / (base + "-runtime.zip")
    license_file = (ROOT / "LICENSE").read_bytes()
    entries = {p.name: p.read_bytes() for p in (DIST / "ssd-whiteboard").iterdir()}
    assert set(entries) == {"plugin.json", "mcp.json", "server.cjs", "THIRD_PARTY_NOTICES.txt"}
    assert json.loads(entries["plugin.json"])["version"] == VERSION
    assert json.loads(entries["mcp.json"])["mcpServers"]["ssd-whiteboard"]["type"] == "stdio"
    make_zip(plugin, entries | {"LICENSE": license_file})
    html.write_bytes((DIST / "index.html").read_bytes())
    assert html.read_bytes() == (DIST / "index.html").read_bytes()
    make_zip(runtime, {name: (DIST / name).read_bytes() for name in
                       ["index.html", "widget.html", "http.mjs", "server/index.js"]} |
             {"LICENSE": license_file, "THIRD_PARTY_NOTICES.txt": entries["THIRD_PARTY_NOTICES.txt"],
              "README.md": (ROOT / "docs" / "RUN.md").read_bytes()})
    sums = "".join(sha256(f.read_bytes()).hexdigest() + "  " + f.name + "\n"
                   for f in sorted([plugin, html, runtime]))
    (OUT / "SHA256SUMS").write_text(sums, encoding="ascii", newline="\n")
    print(sums, end="")


if __name__ == "__main__":
    main()
