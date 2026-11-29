"""Replace all XXL project icons from a user-supplied .ico source.

- Extract the largest image from source .ico
- Regenerate:
  - src/assets/icons/tray-16.png (tray runtime, hot path)
  - src/assets/icons/tray-32.png
  - src/assets/icons/tray-64.png
  - build/icon-256.png (installer header)
  - build/icon-512.png (installer sidebar)
  - build/icon.ico (multi-size ICO with 16/32/48/64/128/256, PNG-encoded inside)
"""
import sys
import io
import struct
from pathlib import Path
from PIL import Image

SRC = Path("assets/ico/4vlel-l8zir-001.ico")
PROJECT_ROOT = Path(".")

TRAY_TARGETS = [
    (PROJECT_ROOT / "src/assets/icons/tray-16.png", 16),
    (PROJECT_ROOT / "src/assets/icons/tray-32.png", 32),
    (PROJECT_ROOT / "src/assets/icons/tray-64.png", 64),
]

BUILD_PNG_TARGETS = [
    (PROJECT_ROOT / "build/icon-256.png", 256),
    (PROJECT_ROOT / "build/icon-512.png", 512),
]

ICO_TARGET = PROJECT_ROOT / "build/icon.ico"
ICO_SIZES = [16, 32, 48, 64, 128, 256]


def load_best(src: Path) -> Image.Image:
    img = Image.open(src)
    img.load()
    if hasattr(img, "n_frames") and img.n_frames > 1:
        best = None
        best_area = 0
        for i in range(img.n_frames):
            img.seek(i)
            w, h = img.size
            if w * h > best_area:
                best_area = w * h
                best = img.copy()
        assert best is not None
        base = best
    else:
        base = img.copy()
    base = base.convert("RGBA")
    print(f"[source] {src} -> {base.size} RGBA")
    return base


def save_resized(base: Image.Image, path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    resized = base.resize((size, size), Image.LANCZOS)
    resized.save(path, format="PNG", optimize=True)
    kb = path.stat().st_size / 1024
    print(f"  wrote {path} ({size}x{size}, {kb:.1f} KB)")


def build_multisize_ico(base: Image.Image, path: Path, sizes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    frames = []
    for s in sizes:
        frames.append(base.resize((s, s), Image.LANCZOS))
    header = bytearray()
    header += struct.pack("<HHH", 0, 1, len(frames))
    payloads = []
    offset = 6 + len(frames) * 16
    for f in frames:
        buf = io.BytesIO()
        f.save(buf, format="PNG", optimize=True)
        png_bytes = buf.getvalue()
        w = 0 if f.width >= 256 else f.width
        h = 0 if f.height >= 256 else f.height
        header += struct.pack("<BBBB HH II", w, h, 0, 0, 1, 32, len(png_bytes), offset)
        payloads.append(png_bytes)
        offset += len(png_bytes)
    with open(path, "wb") as fp:
        fp.write(header)
        for p in payloads:
            fp.write(p)
    kb = path.stat().st_size / 1024
    print(f"  wrote {path} ({len(frames)} sizes, {kb:.1f} KB)")


def main() -> None:
    if not SRC.exists():
        print(f"missing source: {SRC}")
        sys.exit(1)

    base = load_best(SRC)

    print("[tray]")
    for path, size in TRAY_TARGETS:
        save_resized(base, path, size)

    print("[installer png]")
    for path, size in BUILD_PNG_TARGETS:
        save_resized(base, path, size)

    print("[installer ico]")
    build_multisize_ico(base, ICO_TARGET, ICO_SIZES)

    print("done")


if __name__ == "__main__":
    main()
