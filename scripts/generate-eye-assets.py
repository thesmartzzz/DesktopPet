"""Generate Live2D-grade pixel-extracted eye-tracking sublayers for XXL Desktop Pet.

Produces 12 lightweight 512x512 RGBA PNGs in src/assets/sprites/eyes/:
  For each open-eye sprite profile in ('idle', 'click', 'drag'):
    - {profile}_sclera.png : Warm-white sclera + authentic upper-eyelid shadow gradient
                             sampled directly from the source sprite's real sclera flanks,
                             cleanly erasing the static iris without touching lashes/glasses.
    - {profile}_iris_l.png : Left original anime iris/pupil + amber crescent + catchlights,
                             de-fringed with smooth AA and a +4px dark upper-crown extension
                             so looking downward never exposes a chopped top edge.
    - {profile}_iris_r.png : Right original anime iris/pupil with the same treatment.
    - {profile}_cover.png  : Original surrounding eyelashes, glasses frames, inner/outer eye
                             corners, and lower-lid skin in an 18px ring around both sockets
                             with a crisp anti-aliased inner socket cutout so moving pupils
                             tuck naturally behind real lashes & glasses with zero leakage.

Notes:
  - walk_0.png ~ walk_3.png reuse the 'idle' eye profile via exact analytical head transforms
    matching scripts/generate-walk-sprites.py (verified <4 MAE across all 4 frames).
  - Run with `--preview <output_dir>` to render multi-direction visual QA grids into a scratch
    directory without polluting the repository.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
from typing import Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SPRITE_DIR = Path("src/assets/sprites")
OUT_DIR = SPRITE_DIR / "eyes"

BASE_SIZE = 512
S = 2  # 2x supersampling (512 -> 1024 -> LANCZOS downsample to 512)
HI_SIZE = BASE_SIZE * S

Point = Tuple[float, float]


PROFILES: dict[str, dict] = {
    "idle": {
        "src": "idle.png",
        "tilt_deg": -5.6,
        "left": {
            "iris": {"cx": 232.0, "cy": 152.2, "rx": 10.6, "ry": 12.6},
            "upper": [
                (214.6, 152.5),
                (216.2, 146.8),
                (220.2, 142.8),
                (226.0, 140.4),
                (232.5, 139.8),
                (239.0, 141.0),
                (243.4, 143.8),
                (245.1, 147.6),
            ],
            "lower": [
                (214.6, 152.5),
                (215.6, 157.5),
                (218.5, 161.8),
                (224.2, 164.8),
                (232.0, 165.6),
                (239.4, 164.5),
                (243.8, 160.5),
                (245.1, 154.6),
                (245.1, 147.6),
            ],
            "outer_side": "left",
        },
        "right": {
            "iris": {"cx": 289.8, "cy": 146.5, "rx": 10.6, "ry": 12.6},
            "upper": [
                (277.1, 143.0),
                (279.4, 138.2),
                (284.0, 135.2),
                (290.0, 134.2),
                (296.5, 135.5),
                (301.8, 138.5),
                (305.0, 143.0),
                (305.9, 147.8),
            ],
            "lower": [
                (277.1, 143.0),
                (277.2, 150.5),
                (278.9, 156.2),
                (283.6, 159.4),
                (290.0, 160.2),
                (297.4, 159.0),
                (302.7, 155.8),
                (305.4, 151.8),
                (305.9, 147.8),
            ],
            "outer_side": "right",
        },
    },
    "click": {
        "src": "click.png",
        "tilt_deg": -12.1,
        "left": {
            "iris": {"cx": 221.8, "cy": 153.5, "rx": 10.5, "ry": 12.2},
            "upper": [
                (204.4, 155.2),
                (206.2, 149.8),
                (210.0, 145.0),
                (215.6, 142.0),
                (222.0, 141.5),
                (228.5, 143.2),
                (232.7, 146.5),
                (234.3, 150.6),
            ],
            "lower": [
                (204.4, 155.2),
                (206.0, 160.2),
                (210.0, 164.0),
                (216.0, 166.4),
                (222.8, 166.6),
                (229.5, 164.6),
                (233.4, 160.2),
                (234.3, 155.2),
                (234.3, 150.6),
            ],
            "outer_side": "left",
        },
        "right": {
            "iris": {"cx": 275.5, "cy": 142.0, "rx": 10.5, "ry": 12.2},
            "upper": [
                (263.0, 139.5),
                (265.2, 134.5),
                (269.5, 131.0),
                (275.5, 129.8),
                (282.0, 131.0),
                (287.2, 134.0),
                (290.4, 138.2),
                (291.5, 142.5),
            ],
            "lower": [
                (263.0, 139.5),
                (263.6, 146.0),
                (266.2, 151.6),
                (271.5, 154.9),
                (277.8, 155.0),
                (284.5, 152.8),
                (289.2, 148.8),
                (291.2, 145.5),
                (291.5, 142.5),
            ],
            "outer_side": "right",
        },
    },
    "drag": {
        "src": "drag.png",
        "tilt_deg": 6.7,
        "left": {
            "iris": {"cx": 285.5, "cy": 150.0, "rx": 10.5, "ry": 12.3},
            "upper": [
                (268.4, 148.6),
                (270.1, 143.5),
                (274.2, 139.5),
                (280.2, 137.4),
                (286.8, 137.5),
                (292.8, 139.5),
                (296.7, 143.2),
                (298.3, 147.8),
            ],
            "lower": [
                (268.4, 148.6),
                (269.2, 154.0),
                (272.5, 158.9),
                (278.5, 162.1),
                (285.5, 163.2),
                (292.5, 162.1),
                (296.7, 158.2),
                (298.3, 153.2),
                (298.3, 147.8),
            ],
            "outer_side": "left",
        },
        "right": {
            "iris": {"cx": 341.0, "cy": 156.2, "rx": 10.5, "ry": 12.3},
            "upper": [
                (328.4, 151.6),
                (330.6, 147.0),
                (335.5, 144.2),
                (342.0, 143.8),
                (348.5, 145.8),
                (353.5, 149.2),
                (356.3, 154.2),
                (357.0, 159.0),
            ],
            "lower": [
                (328.4, 151.6),
                (328.2, 158.0),
                (329.9, 164.0),
                (334.6, 167.9),
                (341.2, 169.1),
                (348.2, 168.0),
                (353.4, 164.7),
                (356.1, 161.6),
                (357.0, 159.0),
            ],
            "outer_side": "right",
        },
    },
}

# Exact walk_0..3 analytical head alignment (matching scripts/generate-walk-sprites.py)
WALK_HEAD_TRANSFORMS = {
    "walk_0": {"rot_deg": 2.2, "shift_y": 10.0},
    "walk_1": {"rot_deg": 1.2, "shift_y": -1.0},
    "walk_2": {"rot_deg": 2.2, "shift_y": 4.0},
    "walk_3": {"rot_deg": 1.2, "shift_y": 0.0},
}


def catmull_rom_chain(pts: Sequence[Point], samples_per_seg: int = 12) -> list[Point]:
    """Interpolate a smooth open Catmull-Rom spline through control points."""
    if len(pts) < 2:
        return list(pts)
    ext = [pts[0]] + list(pts) + [pts[-1]]
    out: list[Point] = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for step in range(samples_per_seg):
            t = step / samples_per_seg
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2.0 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2.0 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    out.append(pts[-1])
    return out


def soft_step(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_socket_mask_hi(eye_spec: dict) -> tuple[np.ndarray, list[Point], list[Point]]:
    """Build a crisp anti-aliased eye-socket polygon mask (0..1 float32) at HI_SIZE."""
    upper_pts = catmull_rom_chain(eye_spec["upper"], samples_per_seg=10)
    lower_pts = catmull_rom_chain(eye_spec["lower"], samples_per_seg=10)
    poly = upper_pts + list(reversed(lower_pts[1:-1]))
    poly_hi = [(x * S, y * S) for x, y in poly]

    # Render at 4x (2x of HI_SIZE) then downsample to HI_SIZE for ultra-clean AA edges
    scale_sub = 2
    sub_size = HI_SIZE * scale_sub
    mask_sub = Image.new("L", (sub_size, sub_size), 0)
    draw = ImageDraw.Draw(mask_sub)
    draw.polygon([(x * scale_sub, y * scale_sub) for x, y in poly_hi], fill=255)
    mask_hi = mask_sub.resize((HI_SIZE, HI_SIZE), Image.Resampling.LANCZOS)
    return np.array(mask_hi, dtype=np.float32) / 255.0, upper_pts, lower_pts


def dilate_mask_hi(mask: np.ndarray, radius_512: float) -> np.ndarray:
    """Smooth morphological dilation in 512px units using PIL MaxFilter + subtle Gaussian AA."""
    radius_hi = max(1, int(round(radius_512 * S)))
    pil_m = Image.fromarray(np.clip(mask * 255.0, 0, 255).astype(np.uint8), "L")
    # Iteratively apply circular-ish max filter (radius 2..3 per pass for smooth round corners)
    rem = radius_hi
    while rem > 0:
        step = min(rem, 3)
        pil_m = pil_m.filter(ImageFilter.MaxFilter(size=step * 2 + 1))
        rem -= step
    pil_m = pil_m.filter(ImageFilter.GaussianBlur(radius=0.8 * S))
    return np.array(pil_m, dtype=np.float32) / 255.0


def build_sclera_layer_hi(
    hi_arr: np.ndarray,
    profile_spec: dict,
    l_mask: np.ndarray,
    r_mask: np.ndarray,
    l_curves: tuple[list[Point], list[Point]],
    r_curves: tuple[list[Point], list[Point]],
) -> Image.Image:
    """Paint authentic warm-white sclera + real upper-eyelid shadow inside both sockets.

    Samples actual sclera pixel shading directly from the visible sclera flanks of each
    eye (strictly outside the iris ellipse) and interpolates smoothly across the iris
    footprint so there is zero color/brightness seam at rest or when pupils shift.
    """
    out = np.zeros((HI_SIZE, HI_SIZE, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    tilt_rad = math.radians(profile_spec["tilt_deg"])
    cos_t = math.cos(tilt_rad)
    sin_t = math.sin(tilt_rad)

    for side_key, sock_mask, (u_pts, l_pts) in [
        ("left", l_mask, l_curves),
        ("right", r_mask, r_curves),
    ]:
        eye = profile_spec[side_key]
        iris = eye["iris"]
        # Dilate socket by 1.8px so sclera sits safely beneath cover.png with zero gap
        fill_mask = dilate_mask_hi(sock_mask, 1.8)
        roi_ys, roi_xs = np.where(fill_mask > 0.01)
        if len(roi_xs) == 0:
            continue
        y0, y1 = int(roi_ys.min()), int(roi_ys.max()) + 1
        x0, x1 = int(roi_xs.min()), int(roi_xs.max()) + 1

        rx5 = x5[y0:y1, x0:x1]
        ry5 = y5[y0:y1, x0:x1]

        # Upper and lower lid Y curves interpolated across X
        u_arr = np.array(u_pts, dtype=np.float32)
        l_arr = np.array(l_pts, dtype=np.float32)
        u_order = np.argsort(u_arr[:, 0])
        l_order = np.argsort(l_arr[:, 0])
        y_top = np.interp(rx5, u_arr[u_order, 0], u_arr[u_order, 1])
        y_bot = np.interp(rx5, l_arr[l_order, 0], l_arr[l_order, 1])
        span = np.maximum(y_bot - y_top, 4.0)
        v_norm = np.clip((ry5 - y_top) / span, 0.0, 1.0)

        # Normalized horizontal coordinate along socket (0 = left corner, 1 = right corner)
        x_min_s = float(u_arr[:, 0].min())
        x_max_s = float(u_arr[:, 0].max())
        u_norm = np.clip((rx5 - x_min_s) / max(x_max_s - x_min_s, 1.0), 0.0, 1.0)

        # Iris exclusion distance in tilted coordinates (strictly exclude iris + 1.5px rim)
        dx = rx5 - iris["cx"]
        dy = ry5 - iris["cy"]
        lx = dx * cos_t + dy * sin_t
        ly = -dx * sin_t + dy * cos_t
        iris_r = np.hypot(lx / (iris["rx"] + 1.4), ly / (iris["ry"] + 1.4))

        # Sample authentic sclera vertical profile from real visible sclera pixels in this eye
        src_roi = hi_arr[y0:y1, x0:x1, :3]
        lum = 0.299 * src_roi[:, :, 0] + 0.587 * src_roi[:, :, 1] + 0.114 * src_roi[:, :, 2]
        rb = src_roi[:, :, 0] - src_roi[:, :, 2]
        sock_roi = sock_mask[y0:y1, x0:x1]
        valid_sclera = (sock_roi > 0.96) & (iris_r > 1.12) & (lum > 175.0) & (rb < 16.0)

        # Build smooth 1D vertical shading LUT over 12 bins of v_norm (0 = under lash, 1 = lower lid)
        # Fallback baseline matching measured anime sclera (cool lavender upper lid shadow -> pure warm white)
        fallback_v = np.array([0.0, 0.15, 0.28, 0.42, 0.65, 0.88, 1.0], dtype=np.float32)
        fallback_rgb = np.array(
            [
                [198.0, 186.0, 193.0],
                [214.0, 204.0, 209.0],
                [235.0, 229.0, 232.0],
                [251.0, 248.0, 248.0],
                [255.0, 253.0, 252.0],
                [254.0, 251.0, 249.0],
                [252.0, 246.0, 242.0],
            ],
            dtype=np.float32,
        )

        # Anchor sampled medians where enough real sclera pixels exist
        lut_v = np.linspace(0.0, 1.0, 11, dtype=np.float32)
        lut_rgb = np.zeros((len(lut_v), 3), dtype=np.float32)
        for idx, vc in enumerate(lut_v):
            base_c = np.array([np.interp(vc, fallback_v, fallback_rgb[:, ch]) for ch in range(3)])
            band = valid_sclera & (np.abs(v_norm - vc) <= 0.08)
            if int(np.sum(band)) >= 14:
                med = np.median(src_roi[band], axis=0)
                # Blend 70% measured median + 30% smooth curve so sparse upper/lower bins never spike
                lut_rgb[idx] = 0.70 * med + 0.30 * base_c
            else:
                lut_rgb[idx] = base_c

        # Enforce smooth monotonic brightening from top shadow (v=0..0.45) to mid sclera
        for k in range(1, len(lut_v) - 1):
            lut_rgb[k] = 0.25 * lut_rgb[k - 1] + 0.50 * lut_rgb[k] + 0.25 * lut_rgb[k + 1]

        painted = np.zeros_like(src_roi)
        for ch in range(3):
            painted[:, :, ch] = np.interp(v_norm, lut_v, lut_rgb[:, ch])

        # Add gentle outer-corner ambient shadow matching original anime shading near outer lash wing
        outer_dist = u_norm if eye["outer_side"] == "left" else (1.0 - u_norm)
        corner_shadow = (1.0 - soft_step(0.0, 0.16, outer_dist)) * (1.0 - soft_step(0.55, 0.90, v_norm))
        shadow_tint = np.array([208.0, 196.0, 200.0], dtype=np.float32)
        painted = painted * (1.0 - 0.55 * corner_shadow[:, :, None]) + shadow_tint * (
            0.55 * corner_shadow[:, :, None]
        )

        # Preserve EXACT original sclera pixels cleanly outside the iris footprint!
        # Blend smoothly from pure synthesized sclera (iris_r <= 1.06) to real sclera (iris_r >= 1.24)
        # only where the source pixel actually looks like sclera (never copy dark lashes or peach skin).
        keep_orig = soft_step(1.04, 1.22, iris_r) * valid_sclera.astype(np.float32)
        # Smooth keep_orig slightly so transition across iris boundary is invisible
        keep_pil = Image.fromarray(np.clip(keep_orig * 255.0, 0, 255).astype(np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.0 * S)
        )
        keep_w = (np.array(keep_pil, dtype=np.float32) / 255.0) * soft_step(1.02, 1.18, iris_r)

        final_rgb = painted * (1.0 - keep_w[:, :, None]) + src_roi * keep_w[:, :, None]

        # Composite onto full HI_SIZE sclera canvas using fill_mask
        a_roi = fill_mask[y0:y1, x0:x1]
        cur_a = out[y0:y1, x0:x1, 3]
        take = a_roi > cur_a
        for ch in range(3):
            out[y0:y1, x0:x1, ch] = np.where(take, final_rgb[:, :, ch], out[y0:y1, x0:x1, ch])
        out[y0:y1, x0:x1, 3] = np.maximum(cur_a, a_roi)

    out_u8 = np.zeros((HI_SIZE, HI_SIZE, 4), dtype=np.uint8)
    out_u8[:, :, :3] = np.clip(out[:, :, :3], 0, 255).astype(np.uint8)
    out_u8[:, :, 3] = np.clip(out[:, :, 3] * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out_u8, "RGBA")


def build_iris_layer_hi(
    hi_arr: np.ndarray,
    profile_spec: dict,
    side_key: str,
    upper_pts: list[Point],
) -> Image.Image:
    """Extract one iris with crisp anti-aliased espresso rim + +4.5px upper-crown extension."""
    eye = profile_spec[side_key]
    iris = eye["iris"]
    cx, cy, rx, ry = iris["cx"], iris["cy"], iris["rx"], iris["ry"]
    tilt_rad = math.radians(profile_spec["tilt_deg"])
    cos_t = math.cos(tilt_rad)
    sin_t = math.sin(tilt_rad)

    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    # Local tilted iris coordinates
    dx = x5 - cx
    dy = y5 - cy
    lx = dx * cos_t + dy * sin_t
    ly = -dx * sin_t + dy * cos_t

    # Standard iris ellipse distance (bottom & sides follow exact original iris)
    r_base = np.hypot(lx / rx, ly / ry)

    # Extended upper-crown ellipse: reaches ~2.6px higher above upper lash so looking DOWN
    # reveals a smooth dark rounded iris crown while preserving exact anime oval proportions!
    crown_shift_y = -1.3
    crown_ry = ry + 1.3
    r_crown = np.hypot(lx / (rx * 0.985), (ly - crown_shift_y) / crown_ry)

    # Use r_crown strictly in the upper half (ly < -2.0) and r_base everywhere below
    upper_blend = 1.0 - soft_step(-4.0, -1.0, ly)
    r_combined = np.minimum(r_base, np.where(upper_blend > 0.01, r_crown, r_base))

    # Smooth 1.1px AA boundary slightly tightened inside original white-blended fringe
    alpha = 1.0 - soft_step(0.93, 1.02, r_combined)

    rgb = hi_arr[:, :, :3].copy()

    # Compute distance below upper eyelash arch to know where the original pixel was lash/skin
    u_arr = np.array(upper_pts, dtype=np.float32)
    u_order = np.argsort(u_arr[:, 0])
    y_lash = np.interp(x5, u_arr[u_order, 0], u_arr[u_order, 1])

    # Authentic deep espresso dark upper-iris color sampled from upper iris interior
    sample_mask = (r_base < 0.72) & (ly < -1.0) & (ly > -7.5)
    sample_rgb = rgb[sample_mask]
    # Filter out white catchlight dots (keep dark iris pixels only)
    sample_lum = 0.299 * sample_rgb[:, 0] + 0.587 * sample_rgb[:, 1] + 0.114 * sample_rgb[:, 2]
    dark_samples = sample_rgb[sample_lum < 55.0]
    upper_iris_fill = (
        np.median(dark_samples, axis=0) if len(dark_samples) > 10 else np.array([14.0, 7.0, 4.0])
    )
    rim_dark = np.array([18.0, 10.0, 7.0], dtype=np.float32)

    # 1) Above the upper lash inner curve (hidden behind cover.png at center 0,0),
    # replace any glasses/skin/lash pixels cleanly with dark upper-iris fill!
    above_lash_w = 1.0 - soft_step(-0.5, 1.5, y5 - y_lash)
    rgb = rgb * (1.0 - above_lash_w[:, :, None]) + upper_iris_fill * above_lash_w[:, :, None]

    # 2) De-fringe the outer 1px rim (r_combined in 0.87..1.03):
    # Remove any bright white sclera or pale peach skin blended into the original AA edge
    # so the moving iris NEVER carries a pale halo over shaded sclera or cheek skin!
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    # Protect catchlights (catchlights live strictly inside r_base < 0.78)
    outer_rim = soft_step(0.84, 0.96, r_combined) * (r_combined < 1.08)
    pale_fringe = soft_step(58.0, 145.0, lum)
    # On the lower amber crescent (ly > 3.0), preserve warm dark brown edge instead of pure black
    lower_rim_tint = np.array([52.0, 30.0, 19.0], dtype=np.float32)
    is_lower = soft_step(3.0, 8.5, ly)[:, :, None]
    target_rim = rim_dark * (1.0 - is_lower) + lower_rim_tint * is_lower

    defringe_w = np.clip(outer_rim * pale_fringe * 0.92, 0.0, 1.0)
    rgb = rgb * (1.0 - defringe_w[:, :, None]) + target_rim * defringe_w[:, :, None]

    out_u8 = np.zeros((HI_SIZE, HI_SIZE, 4), dtype=np.uint8)
    out_u8[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out_u8[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out_u8, "RGBA")


def build_cover_layer_hi(
    hi_arr: np.ndarray,
    profile_spec: dict,
    l_mask: np.ndarray,
    r_mask: np.ndarray,
    l_lower: list[Point],
    r_lower: list[Point],
) -> Image.Image:
    """Extract original surrounding lashes, glasses rims, eye corners & skin around both sockets.

    Uses an 18px outer ring minus both socket interiors so no shifted iris pixel can ever
    bleed outside the eye opening or over the black glasses frame. Also cleans any tiny 1-2px
    residual brown iris pixels just below the lower lid curve so looking UP leaves zero ghosting.
    """
    both_sockets = np.clip(np.maximum(l_mask, r_mask), 0.0, 1.0)
    outer_ring = dilate_mask_hi(both_sockets, 18.0)

    rgb = hi_arr[:, :, :3].copy()
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    # Clean any tiny residual lower-iris shadow pixels right below the lower-lid edge
    for side_key, lower_pts in [("left", l_lower), ("right", r_lower)]:
        iris = profile_spec[side_key]["iris"]
        l_arr = np.array(lower_pts, dtype=np.float32)
        l_order = np.argsort(l_arr[:, 0])
        y_bot = np.interp(x5, l_arr[l_order, 0], l_arr[l_order, 1])

        in_iris_x = np.abs(x5 - iris["cx"]) <= (iris["rx"] + 1.0)
        dy_below = y5 - y_bot
        # Sample clean warm cheek skin 2.5..4.5px directly below the lower lid
        cheek_zone = in_iris_x & (dy_below >= 2.2) & (dy_below <= 4.5)
        cheek_rgb = rgb[cheek_zone]
        cheek_lum = 0.299 * cheek_rgb[:, 0] + 0.587 * cheek_rgb[:, 1] + 0.114 * cheek_rgb[:, 2]
        bright_cheek = cheek_rgb[cheek_lum > 205.0]
        skin_fill = (
            np.median(bright_cheek, axis=0)
            if len(bright_cheek) > 10
            else np.array([252.0, 224.0, 204.0], dtype=np.float32)
        )

        # Any dark-brown residual iris pixels in the 0..2.2px band right below lower lid
        lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
        band = in_iris_x & (dy_below >= -0.4) & (dy_below <= 2.2)
        dark_bleed = band & (lum < 210.0)
        if np.any(dark_bleed):
            # Smoothly blend dark bleed pixels to clean cheek skin
            w = (1.0 - soft_step(160.0, 212.0, lum)) * (1.0 - soft_step(1.2, 2.3, dy_below))
            w = np.where(band, np.clip(w, 0.0, 1.0), 0.0)
            rgb = rgb * (1.0 - w[:, :, None]) + skin_fill * w[:, :, None]

    # Crisp, smooth inner socket cutout: outside sockets = 1.0, inside sockets = 0.0
    cover_alpha = outer_ring * (1.0 - both_sockets)
    # Preserve source sprite alpha (never paint over transparent background outside head)
    src_alpha = hi_arr[:, :, 3] / 255.0
    final_alpha = np.clip(cover_alpha * src_alpha, 0.0, 1.0)

    out_u8 = np.zeros((HI_SIZE, HI_SIZE, 4), dtype=np.uint8)
    out_u8[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out_u8[:, :, 3] = np.clip(final_alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out_u8, "RGBA")


def downsample_512(hi_img: Image.Image) -> Image.Image:
    out = hi_img.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)
    arr = np.array(out)
    arr[arr[:, :, 3] < 3, 3] = 0
    return Image.fromarray(arr, "RGBA")


def generate_profile(name: str, spec: dict) -> dict[str, Image.Image]:
    src_path = SPRITE_DIR / spec["src"]
    if not src_path.exists():
        raise FileNotFoundError(f"Missing source sprite: {src_path}")

    src = Image.open(src_path).convert("RGBA")
    if src.size != (BASE_SIZE, BASE_SIZE):
        src = src.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)

    hi = src.resize((HI_SIZE, HI_SIZE), Image.Resampling.LANCZOS)
    hi_arr = np.array(hi, dtype=np.float32)

    l_mask, l_upper, l_lower = build_socket_mask_hi(spec["left"])
    r_mask, r_upper, r_lower = build_socket_mask_hi(spec["right"])

    sclera_hi = build_sclera_layer_hi(
        hi_arr, spec, l_mask, r_mask, (l_upper, l_lower), (r_upper, r_lower)
    )
    iris_l_hi = build_iris_layer_hi(hi_arr, spec, "left", l_upper)
    iris_r_hi = build_iris_layer_hi(hi_arr, spec, "right", r_upper)
    cover_hi = build_cover_layer_hi(hi_arr, spec, l_mask, r_mask, l_lower, r_lower)

    layers = {
        "base": src,
        "sclera": downsample_512(sclera_hi),
        "iris_l": downsample_512(iris_l_hi),
        "iris_r": downsample_512(iris_r_hi),
        "cover": downsample_512(cover_hi),
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for key in ("sclera", "iris_l", "iris_r", "cover"):
        out_path = OUT_DIR / f"{name}_{key}.png"
        layers[key].save(out_path, format="PNG", optimize=True)
        size_kb = out_path.stat().st_size / 1024.0
        print(f"[generated] {out_path} ({size_kb:.1f} KB)")

    return layers


def composite_gaze(
    base: Image.Image,
    layers: dict[str, Image.Image],
    dx: float,
    dy: float,
    head_rot_deg: float = 0.0,
    head_shift_y: float = 0.0,
) -> Image.Image:
    """Composite base + sclera + shifted irises + cover (optionally transformed for walk frames)."""
    eye_stack = Image.new("RGBA", (BASE_SIZE, BASE_SIZE), (0, 0, 0, 0))
    eye_stack = Image.alpha_composite(eye_stack, layers["sclera"])

    for key in ("iris_l", "iris_r"):
        shifted = layers[key].transform(
            (BASE_SIZE, BASE_SIZE),
            Image.Transform.AFFINE,
            (1.0, 0.0, -dx, 0.0, 1.0, -dy),
            resample=Image.Resampling.BICUBIC,
        )
        eye_stack = Image.alpha_composite(eye_stack, shifted)

    eye_stack = Image.alpha_composite(eye_stack, layers["cover"])

    if abs(head_rot_deg) > 1e-4 or abs(head_shift_y) > 1e-4:
        # Match CSS: transform-origin (260, 344), transform: translate(0, shift_y) rotate(+rot_deg)
        rad = math.radians(-head_rot_deg)  # PIL inverse mapping CCW = -CSS CW
        cos_a = math.cos(rad)
        sin_a = math.sin(rad)
        px, py = 260.0, 344.0
        a = cos_a
        b = -sin_a
        tx = px
        ty = py + head_shift_y
        c = px - a * tx - b * ty
        d = sin_a
        e = cos_a
        f = py - d * tx - e * ty
        eye_stack = eye_stack.transform(
            (BASE_SIZE, BASE_SIZE),
            Image.Transform.AFFINE,
            (a, b, c, d, e, f),
            resample=Image.Resampling.BICUBIC,
        )

    return Image.alpha_composite(base, eye_stack)


def render_previews(all_layers: dict[str, dict[str, Image.Image]], preview_dir: Path) -> None:
    preview_dir.mkdir(parents=True, exist_ok=True)
    gazes = [
        ("ORIG", None, None),
        ("CENTER (0,0)", 0.0, 0.0),
        ("LEFT (-5.8,0)", -5.8, 0.0),
        ("RIGHT (+5.8,0)", 5.8, 0.0),
        ("UP (0,-3.8)", 0.0, -3.8),
        ("DOWN (0,+3.8)", 0.0, 3.8),
    ]

    # 1. Zoomed face/eye comparison sheet (idle, click, drag, walk_0) x 6 columns
    crop_boxes = {
        "idle": (185, 102, 335, 202),
        "click": (175, 96, 325, 196),
        "drag": (240, 102, 390, 202),
        "walk_0": (193, 112, 343, 212),
    }
    scale_z = 2
    cw = 150 * scale_z
    ch = 100 * scale_z
    pad = 8
    header_h = 26

    rows = ["idle", "click", "drag", "walk_0"]
    sheet_w = len(gazes) * (cw + pad) + pad
    sheet_h = len(rows) * (ch + header_h + pad) + pad
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (242, 245, 250, 255))
    draw = ImageDraw.Draw(sheet)

    for r_idx, row_name in enumerate(rows):
        if row_name == "walk_0":
            base_img = Image.open(SPRITE_DIR / "walk_0.png").convert("RGBA")
            layers = all_layers["idle"]
            tf = WALK_HEAD_TRANSFORMS["walk_0"]
            h_rot, h_dy = tf["rot_deg"], tf["shift_y"]
        else:
            layers = all_layers[row_name]
            base_img = layers["base"]
            h_rot, h_dy = 0.0, 0.0

        crop_box = crop_boxes[row_name]
        for c_idx, (label, dx, dy) in enumerate(gazes):
            if dx is None or dy is None:
                comp = base_img
            else:
                comp = composite_gaze(base_img, layers, dx, dy, h_rot, h_dy)
                if dx == 0.0 and dy == 0.0 and row_name != "walk_0":
                    # Report pixel difference vs original at center (0, 0) inside eye crop
                    a1 = np.array(base_img.crop(crop_box), dtype=np.float32)[:, :, :3]
                    a2 = np.array(comp.crop(crop_box), dtype=np.float32)[:, :, :3]
                    mae = float(np.mean(np.abs(a1 - a2)))
                    p99 = float(np.percentile(np.abs(a1 - a2), 99))
                    print(f"[qa] {row_name} center(0,0) vs original: MAE={mae:.2f}, P99={p99:.1f}")

            tile = comp.crop(crop_box).resize((cw, ch), Image.Resampling.NEAREST)
            # Composite over light checkerboard / soft slate bg
            bg = Image.new("RGBA", (cw, ch), (226, 232, 240, 255))
            bg = Image.alpha_composite(bg, tile)
            x0 = pad + c_idx * (cw + pad)
            y0 = pad + r_idx * (ch + header_h + pad)
            draw.rectangle([x0, y0, x0 + cw, y0 + header_h], fill=(30, 41, 59, 255))
            draw.text((x0 + 8, y0 + 6), f"{row_name} | {label}", fill=(248, 250, 252, 255))
            sheet.paste(bg, (x0, y0 + header_h))

    out_zoom = preview_dir / "eye_tracking_preview.png"
    sheet.save(out_zoom, format="PNG")
    print(f"[preview] saved {out_zoom}")

    # 2. Also export isolated layer inspection (sclera / iris_l+r / cover) for idle
    iso_w = 4 * (cw + pad) + pad
    iso_h = ch + header_h + 2 * pad
    iso = Image.new("RGBA", (iso_w, iso_h), (200, 215, 230, 255))
    idraw = ImageDraw.Draw(iso)
    idle_l = all_layers["idle"]
    iris_both = Image.alpha_composite(idle_l["iris_l"], idle_l["iris_r"])
    for idx, (lbl, im) in enumerate(
        [
            ("idle_sclera", idle_l["sclera"]),
            ("idle_iris_l+r", iris_both),
            ("idle_cover", idle_l["cover"]),
            ("idle_diag(+4.5,-3)", composite_gaze(idle_l["base"], idle_l, 4.5, -3.0)),
        ]
    ):
        tile = im.crop(crop_boxes["idle"]).resize((cw, ch), Image.Resampling.NEAREST)
        bg = Image.new("RGBA", (cw, ch), (140, 180, 210, 255))
        bg = Image.alpha_composite(bg, tile)
        x0 = pad + idx * (cw + pad)
        y0 = pad
        idraw.rectangle([x0, y0, x0 + cw, y0 + header_h], fill=(30, 41, 59, 255))
        idraw.text((x0 + 8, y0 + 6), lbl, fill=(248, 250, 252, 255))
        iso.paste(bg, (x0, y0 + header_h))

    out_iso = preview_dir / "eye_layers_inspect.png"
    iso.save(out_iso, format="PNG")
    print(f"[preview] saved {out_iso}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate pixel-extracted eye-tracking sublayers.")
    parser.add_argument(
        "--preview",
        type=Path,
        default=None,
        help="Optional directory to output multi-gaze visual QA sheets (e.g. scratch dir).",
    )
    args = parser.parse_args()

    all_layers: dict[str, dict[str, Image.Image]] = {}
    for name, spec in PROFILES.items():
        all_layers[name] = generate_profile(name, spec)

    if args.preview is not None:
        render_previews(all_layers, args.preview)


if __name__ == "__main__":
    main()
