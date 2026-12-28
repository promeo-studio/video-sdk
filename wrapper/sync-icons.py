"""Pack app and project icon resources for macOS and Windows."""
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

wrapper = Path(__file__).resolve().parent
brand = wrapper / "brand"
encoder = wrapper.parent / "packages" / "encoder" / "icons"

for size in (16, 32, 64, 128, 256, 512, 1024):
    target = brand / f"promeo-{size}.png"
    if not target.exists():
        subprocess.run(
            ["sips", "-z", str(size), str(size), str(brand / "promeo-512.png"), "--out", str(target)],
            check=True, stdout=subprocess.DEVNULL,
        )

subprocess.run(
    ["swift", str(wrapper / "render-document-icon.swift"), str(brand), str(brand)],
    check=True,
)

def pack_icons(prefix, name):
    rasters = {size: (brand / f"{prefix}-{size}.png").read_bytes()
               for size in (16, 32, 64, 128, 256, 512, 1024)}
    # Finder needs native encoding for the small 1x representations.
    with tempfile.TemporaryDirectory() as directory:
        iconset = Path(directory) / f"{name}.iconset"
        iconset.mkdir()
        for size in (16, 32, 128, 256, 512):
            stem = f"icon_{size}x{size}"
            (iconset / f"{stem}.png").write_bytes(rasters[size])
            (iconset / f"{stem}@2x.png").write_bytes(rasters[size * 2])
        subprocess.run(
            ["iconutil", "-c", "icns", "-o", str(brand / f"{name}.icns"), str(iconset)],
            check=True,
        )

    sizes = (16, 32, 64, 128, 256)
    offset = 6 + 16 * len(sizes)
    entries = []
    for size in sizes:
        length = len(rasters[size])
        dimension = size % 256
        entries.append(struct.pack("<BBBBHHII", dimension, dimension, 0, 0, 1, 32, length, offset))
        offset += length
    (brand / f"{name}.ico").write_bytes(
        struct.pack("<HHH", 0, 1, len(sizes)) + b"".join(entries) + b"".join(rasters[n] for n in sizes)
    )
    for extension in ("icns", "ico"):
        shutil.copyfile(brand / f"{name}.{extension}", encoder / f"{name}.{extension}")
    shutil.copyfile(brand / f"{prefix}-64.png", encoder / f"{name}.png")


encoder.mkdir(parents=True, exist_ok=True)
pack_icons("promeo", "Promeo")
pack_icons("promeo-document", "PromeoDocument")
shutil.copyfile(brand / "promeo-document.svg", encoder / "promeo-document.svg")
# The icon SVG uses the approved master with the same inset and background as the raster icon.
master = (brand / "promeo.svg").read_text()
inner = master[master.index("<g "):master.rindex("</svg>")]
icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" rx="14.208" fill="#101b18"/><g transform="translate(4.8 4.8) scale(.544)">' + inner + '</g></svg>'
(brand / "promeo-icon.svg").write_text(icon)
shutil.copyfile(brand / "promeo-icon.svg", encoder / "promeo.svg")
