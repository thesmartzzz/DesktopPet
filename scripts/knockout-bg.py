"""Knock out white/near-white background from sprite PNGs using edge-connected flood fill.

Reads all PNGs under src/assets/sprites, converts them to RGBA,
flood-fills near-white pixels connected to the image boundary and makes them alpha=0.
Interior white regions (highlights, hood inner, XXL white outline, canvas shoes) stay opaque.
"""
import sys
from pathlib import Path
from PIL import Image
import numpy as np
from collections import deque

SPRITE_DIR = Path("src/assets/sprites")
FILES = ["idle.png", "smile.png", "click.png", "sleep.png", "drag.png", "blink.png"]
TOLERANCE = 40


def is_backgroundish(pixel, tol=TOLERANCE):
    r, g, b = pixel[:3]
    if r < 255 - tol or g < 255 - tol or b < 255 - tol:
        return False
    return abs(int(r) - int(g)) <= 12 and abs(int(g) - int(b)) <= 12 and abs(int(r) - int(b)) <= 12


def knockout(path: Path) -> None:
    img = Image.open(path).convert("RGBA")
    arr = np.array(img)
    h, w, _ = arr.shape
    print(f"[processing] {path.name} {w}x{h}")

    mask = np.zeros((h, w), dtype=bool)
    r = arr[:, :, 0].astype(int)
    g = arr[:, :, 1].astype(int)
    b = arr[:, :, 2].astype(int)
    bright = (r >= 255 - TOLERANCE) & (g >= 255 - TOLERANCE) & (b >= 255 - TOLERANCE)
    neutral = (abs(r - g) <= 12) & (abs(g - b) <= 12) & (abs(r - b) <= 12)
    candidate = bright & neutral

    visited = np.zeros((h, w), dtype=bool)
    queue = deque()

    for x in range(w):
        for y in (0, h - 1):
            if candidate[y, x] and not visited[y, x]:
                queue.append((y, x))
                visited[y, x] = True
    for y in range(h):
        for x in (0, w - 1):
            if candidate[y, x] and not visited[y, x]:
                queue.append((y, x))
                visited[y, x] = True

    while queue:
        y, x = queue.popleft()
        mask[y, x] = True
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and candidate[ny, nx]:
                visited[ny, nx] = True
                queue.append((ny, nx))

    arr[mask, 3] = 0

    edge_mask = np.zeros((h, w), dtype=bool)
    edge_mask[:-1, :] |= mask[1:, :] & ~mask[:-1, :]
    edge_mask[1:, :] |= mask[:-1, :] & ~mask[1:, :]
    edge_mask[:, :-1] |= mask[:, 1:] & ~mask[:, :-1]
    edge_mask[:, 1:] |= mask[:, :-1] & ~mask[:, 1:]
    arr[edge_mask, 3] = np.minimum(arr[edge_mask, 3], 180)

    out = Image.fromarray(arr, "RGBA")
    out.save(path, format="PNG", optimize=True)
    kept = int((arr[:, :, 3] > 0).sum())
    total = h * w
    print(f"  kept {kept}/{total} pixels ({kept * 100 / total:.1f}%)")


def main():
    if not SPRITE_DIR.exists():
        print(f"missing dir: {SPRITE_DIR}")
        sys.exit(1)
    for name in FILES:
        p = SPRITE_DIR / name
        if not p.exists():
            print(f"skip (missing): {p}")
            continue
        knockout(p)
    print("done")


if __name__ == "__main__":
    main()
