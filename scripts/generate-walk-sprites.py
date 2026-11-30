"""Generate 4 high-quality chibi walking cycle sprites (walk_0.png ~ walk_3.png)
from src/assets/sprites/idle.png.

Character walks toward RIGHT (+X) in the base sprites; SpriteRenderer flips
horizontally (flipX=true) when walking LEFT (-X).

Pipeline:
1. Upscale idle.png 2x (1024x1024) for crisp antialiased limb rotation & compositing.
2. Cleanly segment torso+head, left/right arms (strictly excluding pants pixels
   from arms and hand pixels from legs), seamless outlineless navy pelvis bridge,
   and 2-segment articulated legs.
3. Render 4 walk phases (Contact A, Passing A, Contact B, Passing B) with opposite
   arm swing, articulated knee bend, subtle depth shading, and calibrated contact/passing
   head-bob symmetry (contact y_min≈16..18, passing y_min≈10..12, floor y_max=476).
4. Downsample to 512x512 RGBA (LANCZOS) and save src/assets/sprites/walk_{0..3}.png.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw

SPRITE_DIR = Path("src/assets/sprites")
SRC_IDLE = SPRITE_DIR / "idle.png"

S = 2  # 2x supersampling factor (512 -> 1024)
BASE_SIZE = 512
HI_SIZE = BASE_SIZE * S
FLOOR_Y = 476  # Exact bottom-of-shoe baseline measured on idle.png

# Exact anatomical anchor curves measured on 512x512 idle.png
LEFT_SEAM_PTS = [(232.0, 216.0), (255.0, 214.0), (272.0, 212.0), (292.0, 209.5), (312.0, 206.5), (336.0, 206.0)]
RIGHT_SEAM_PTS = [(232.0, 305.0), (255.0, 307.0), (272.0, 308.5), (292.0, 310.5), (312.0, 313.5), (336.0, 314.0)]

# Exact sampled pants navy fill from idle.png
PANTS_FILL = (35, 50, 76, 255)


def hem_y(x: np.ndarray | float) -> np.ndarray | float:
    """Curved bottom edge of the white hoodie hem (512px coordinates)."""
    return 339.4 - 0.00145 * ((x - 260.0) ** 2)


def interp_seam(y: np.ndarray, pts: list[tuple[float, float]]) -> np.ndarray:
    ys = np.array([p[0] for p in pts], dtype=np.float32)
    xs = np.array([p[1] for p in pts], dtype=np.float32)
    return np.interp(y, ys, xs)


def soft_step(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def extract_masked_layer(src: Image.Image, mask_f: np.ndarray) -> Image.Image:
    arr = np.array(src, dtype=np.float32)
    arr[:, :, 3] = np.clip(arr[:, :, 3] * np.clip(mask_f, 0.0, 1.0), 0.0, 255.0)
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def darken_layer(layer: Image.Image, factor: float) -> Image.Image:
    if abs(factor - 1.0) < 1e-4:
        return layer
    arr = np.array(layer, dtype=np.float32)
    arr[:, :, :3] = np.clip(arr[:, :, :3] * factor, 0.0, 255.0)
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def transform_about_pivot(
    layer: Image.Image,
    pivot_512: Tuple[float, float],
    angle_ccw_deg: float,
    translate_512: Tuple[float, float] = (0.0, 0.0),
    scale: float = 1.0,
) -> Image.Image:
    px = pivot_512[0] * S
    py = pivot_512[1] * S
    dx = translate_512[0] * S
    dy = translate_512[1] * S
    rad = math.radians(angle_ccw_deg)
    inv_s = 1.0 / max(scale, 1e-4)
    cos_a = math.cos(rad) * inv_s
    sin_a = math.sin(rad) * inv_s
    tx = px + dx
    ty = py + dy
    a = cos_a
    b = -sin_a
    c = px - a * tx - b * ty
    d = sin_a
    e = cos_a
    f = py - d * tx - e * ty
    return layer.transform(
        (HI_SIZE, HI_SIZE),
        Image.Transform.AFFINE,
        (a, b, c, d, e, f),
        resample=Image.Resampling.BICUBIC,
    )


def rotate_point_ccw(
    pt: Tuple[float, float],
    pivot: Tuple[float, float],
    angle_ccw_deg: float,
    scale: float = 1.0,
) -> Tuple[float, float]:
    rad = math.radians(angle_ccw_deg)
    cos_a = math.cos(rad) * scale
    sin_a = math.sin(rad) * scale
    vx = pt[0] - pivot[0]
    vy = pt[1] - pivot[1]
    return (pivot[0] + vx * cos_a + vy * sin_a, pivot[1] - vx * sin_a + vy * cos_a)


def build_parts(hi: Image.Image) -> dict[str, Image.Image]:
    """Segment idle.png into clean overlapping puppet layers at HI_SIZE."""
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    hem = hem_y(x5)
    l_seam = interp_seam(y5, LEFT_SEAM_PTS)
    r_seam = interp_seam(y5, RIGHT_SEAM_PTS)

    # 1. Torso + Head: strictly above hoodie hem and inside sleeve seams below shoulder y=252
    above_hem = 1.0 - soft_step(hem + 0.0, hem + 2.0, y5)
    below_shoulder = soft_step(244.0, 260.0, y5)
    inside_left = soft_step(l_seam - 0.6, l_seam + 1.6, x5)
    inside_right = 1.0 - soft_step(r_seam - 1.6, r_seam + 0.6, x5)
    inside_torso = 1.0 - below_shoulder * (1.0 - inside_left * inside_right)
    torso_mask = above_hem * inside_torso
    torso_img = extract_masked_layer(hi, torso_mask)

    # Subtle hoodie side outline along lower waist (y=272..336)
    torso_edge = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
    edraw = ImageDraw.Draw(torso_edge)
    l_pts = [(px * S, py * S) for py, px in LEFT_SEAM_PTS[2:]]
    r_pts = [(px * S, py * S) for py, px in RIGHT_SEAM_PTS[2:]]
    edraw.line(l_pts, fill=(48, 44, 52, 185), width=int(1.6 * S), joint="curve")
    edraw.line(r_pts, fill=(48, 44, 52, 185), width=int(1.6 * S), joint="curve")
    torso_img = Image.alpha_composite(torso_img, torso_edge)

    # 2. Left & Right Arms:
    # Strictly exclude pants edge pixels (x>=205 on left, x<=315 on right below y=328)
    # so swinging arms out NEVER drags tiny dark pants slivers under the wrists!
    below_wrist_zone = soft_step(326.0, 333.0, y5)
    l_arm_x_cut = (1.0 - soft_step(l_seam - 1.2, l_seam + 1.0, x5)) * (
        1.0 - below_wrist_zone * soft_step(203.5, 205.5, x5)
    )
    l_arm_region = l_arm_x_cut * soft_step(234.0, 250.0, y5) * (1.0 - soft_step(345.0, 353.0, y5))
    l_shoulder_cap = np.clip(1.0 - soft_step(11.0, 16.5, np.hypot(x5 - 207.0, y5 - 254.0)), 0.0, 1.0)
    l_arm_mask = np.maximum(l_arm_region, l_shoulder_cap * (1.0 - soft_step(262.0, 276.0, y5)))
    l_arm_img = extract_masked_layer(hi, l_arm_mask)

    r_arm_x_cut = soft_step(r_seam - 1.0, r_seam + 1.2, x5) * (
        1.0 - below_wrist_zone * (1.0 - soft_step(314.5, 316.5, x5))
    )
    r_arm_region = r_arm_x_cut * soft_step(234.0, 250.0, y5) * (1.0 - soft_step(345.0, 353.0, y5))
    r_shoulder_cap = np.clip(1.0 - soft_step(11.0, 16.5, np.hypot(x5 - 313.0, y5 - 254.0)), 0.0, 1.0)
    r_arm_mask = np.maximum(r_arm_region, r_shoulder_cap * (1.0 - soft_step(262.0, 276.0, y5)))
    r_arm_img = extract_masked_layer(hi, r_arm_mask)

    # 3. Seamless outlineless pelvis/hip fill bridge tucked strictly behind legs & under hoodie hem
    pelvis_img = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(pelvis_img)
    pdraw.ellipse(
        [int(211 * S), int(331 * S), int(309 * S), int(363 * S)],
        fill=PANTS_FILL,
    )

    # 4. Articulated Left & Right Legs (Thigh + Calf/Shoe)
    # Strictly exclude hands (x < 208 / x > 313 and any warm skin pixels above y=362) from leg masks!
    hi_arr = np.array(hi, dtype=np.float32)
    warm_skin_px = (hi_arr[:, :, 0] > 105.0) & ((hi_arr[:, :, 0] - hi_arr[:, :, 2]) > 16.0)
    upper_waist_zone = y5 < 362.0
    skin_excl_m = np.where(warm_skin_px & upper_waist_zone, 0.0, 1.0).astype(np.float32)

    def build_leg(is_left: bool) -> Tuple[Image.Image, Image.Image]:
        hip_x = 234.0 if is_left else 287.0
        knee_x = 228.0 if is_left else 293.0
        knee_y = 412.0

        if is_left:
            crotch_m = 1.0 - soft_step(258.5, 261.0, x5)
            no_hand_m = 1.0 - (1.0 - soft_step(206.5, 209.0, x5)) * (1.0 - soft_step(352.0, 360.0, y5))
        else:
            crotch_m = soft_step(259.0, 261.5, x5)
            no_hand_m = 1.0 - soft_step(311.5, 314.0, x5) * (1.0 - soft_step(352.0, 360.0, y5))

        below_hem = soft_step(hem - 0.8, hem + 2.0, y5)
        leg_full_mask = crotch_m * no_hand_m * skin_excl_m * below_hem

        # Thigh: from hem down to knee_y + 8
        thigh_v = 1.0 - soft_step(knee_y + 1.0, knee_y + 8.5, y5)
        thigh_img = extract_masked_layer(hi, leg_full_mask * thigh_v)

        hip_cap = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
        hdraw = ImageDraw.Draw(hip_cap)
        hdraw.ellipse(
            [
                int((hip_x - 23.5) * S),
                int((344.0 - 17.0) * S),
                int((hip_x + 23.5) * S),
                int((344.0 + 17.0) * S),
            ],
            fill=PANTS_FILL,
        )
        thigh_combined = Image.alpha_composite(hip_cap, thigh_img)

        knee_cap = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
        kdraw = ImageDraw.Draw(knee_cap)
        kdraw.ellipse(
            [
                int((knee_x - 19.0) * S),
                int((knee_y - 11.5) * S),
                int((knee_x + 19.0) * S),
                int((knee_y + 11.5) * S),
            ],
            fill=PANTS_FILL,
        )
        thigh_combined = Image.alpha_composite(knee_cap, thigh_combined)

        # Calf + Shoe: from knee_y - 7 down to bottom
        calf_v = soft_step(knee_y - 7.0, knee_y + 2.0, y5)
        calf_img = extract_masked_layer(hi, leg_full_mask * calf_v)

        calf_cap = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
        cdraw = ImageDraw.Draw(calf_cap)
        cdraw.ellipse(
            [
                int((knee_x - 17.0) * S),
                int((knee_y - 8.0) * S),
                int((knee_x + 17.0) * S),
                int((knee_y + 8.5) * S),
            ],
            fill=PANTS_FILL,
        )
        calf_combined = Image.alpha_composite(calf_cap, calf_img)
        return thigh_combined, calf_combined

    l_thigh, l_calf = build_leg(True)
    r_thigh, r_calf = build_leg(False)

    return {
        "torso": torso_img,
        "l_arm": l_arm_img,
        "r_arm": r_arm_img,
        "pelvis": pelvis_img,
        "l_thigh": l_thigh,
        "l_calf": l_calf,
        "r_thigh": r_thigh,
        "r_calf": r_calf,
    }


def render_leg(
    thigh: Image.Image,
    calf: Image.Image,
    hip_pivot: Tuple[float, float],
    knee_pivot: Tuple[float, float],
    hip_deg: float,
    knee_deg: float,
    body_dx: float,
    body_dy: float,
    extra_dx: float = 0.0,
    extra_lift_y: float = 0.0,
    leg_scale: float = 1.0,
    shade: float = 1.0,
) -> Image.Image:
    tx = body_dx + extra_dx
    ty = body_dy + extra_lift_y
    posed_thigh = transform_about_pivot(thigh, hip_pivot, hip_deg, (tx, ty), leg_scale)

    new_knee = rotate_point_ccw(knee_pivot, hip_pivot, hip_deg, leg_scale)
    calf_dx = (new_knee[0] - knee_pivot[0]) + tx
    calf_dy = (new_knee[1] - knee_pivot[1]) + ty
    posed_calf = transform_about_pivot(calf, knee_pivot, hip_deg + knee_deg, (calf_dx, calf_dy), leg_scale)

    combined = Image.alpha_composite(posed_thigh, posed_calf)
    return darken_layer(combined, shade)


def align_to_floor(img: Image.Image, floor_y: int) -> Image.Image:
    arr = np.array(img)
    ys = np.where(arr[:, :, 3] > 28)[0]
    if len(ys) == 0:
        return img
    cur_bottom = int(ys.max())
    shift_y = floor_y - cur_bottom
    if shift_y == 0:
        return img
    shifted = Image.new("RGBA", img.size, (0, 0, 0, 0))
    shifted.paste(img, (0, shift_y))
    return shifted


def render_frame(parts: dict[str, Image.Image], spec: dict) -> Image.Image:
    canvas = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))

    body_dx = spec.get("body_dx", 0.0)
    body_dy = spec.get("body_dy", 0.0)
    body_lean = spec.get("body_lean", 0.0)
    body_pivot = (260.0, 344.0)

    l_sh = rotate_point_ccw((207.0, 254.0), body_pivot, body_lean)
    r_sh = rotate_point_ccw((313.0, 254.0), body_pivot, body_lean)
    l_arm = transform_about_pivot(
        parts["l_arm"],
        (207.0, 254.0),
        body_lean + spec["l_arm_deg"],
        (l_sh[0] - 207.0 + body_dx, l_sh[1] - 254.0 + body_dy),
    )
    r_arm = transform_about_pivot(
        parts["r_arm"],
        (313.0, 254.0),
        body_lean + spec["r_arm_deg"],
        (r_sh[0] - 313.0 + body_dx, r_sh[1] - 254.0 + body_dy),
    )

    l_leg = render_leg(
        parts["l_thigh"],
        parts["l_calf"],
        hip_pivot=(234.0, 346.0),
        knee_pivot=(228.0, 412.0),
        hip_deg=spec["l_hip_deg"],
        knee_deg=spec["l_knee_deg"],
        body_dx=body_dx,
        body_dy=body_dy,
        extra_dx=spec.get("l_dx", 0.0),
        extra_lift_y=spec.get("l_lift_y", 0.0),
        leg_scale=spec.get("l_scale", 1.0),
        shade=spec.get("l_leg_shade", 1.0),
    )
    r_leg = render_leg(
        parts["r_thigh"],
        parts["r_calf"],
        hip_pivot=(287.0, 346.0),
        knee_pivot=(293.0, 412.0),
        hip_deg=spec["r_hip_deg"],
        knee_deg=spec["r_knee_deg"],
        body_dx=body_dx,
        body_dy=body_dy,
        extra_dx=spec.get("r_dx", 0.0),
        extra_lift_y=spec.get("r_lift_y", 0.0),
        leg_scale=spec.get("r_scale", 1.0),
        shade=spec.get("r_leg_shade", 1.0),
    )

    pelvis = transform_about_pivot(parts["pelvis"], body_pivot, body_lean * 0.35, (body_dx, body_dy))
    torso = transform_about_pivot(parts["torso"], body_pivot, body_lean, (body_dx, body_dy))

    if spec.get("l_arm_back"):
        canvas = Image.alpha_composite(canvas, darken_layer(l_arm, 0.93))
    if spec.get("r_arm_back"):
        canvas = Image.alpha_composite(canvas, darken_layer(r_arm, 0.93))

    canvas = Image.alpha_composite(canvas, pelvis)
    if spec.get("front_leg") == "left":
        canvas = Image.alpha_composite(canvas, r_leg)
        canvas = Image.alpha_composite(canvas, l_leg)
    else:
        canvas = Image.alpha_composite(canvas, l_leg)
        canvas = Image.alpha_composite(canvas, r_leg)

    canvas = Image.alpha_composite(canvas, torso)

    if not spec.get("l_arm_back"):
        canvas = Image.alpha_composite(canvas, l_arm)
    if not spec.get("r_arm_back"):
        canvas = Image.alpha_composite(canvas, r_arm)

    out = canvas.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)
    arr = np.array(out)
    arr[arr[:, :, 3] < 18, 3] = 0
    out = Image.fromarray(arr, "RGBA")

    return align_to_floor(out, FLOOR_Y)


WALK_SPECS = [
    # walk_0: Contact A — 右脚前迈(+X) + 左脚后蹬抬跟(-X) + 左臂前摆/右臂后摆 (head y_min≈18)
    {
        "name": "walk_0.png",
        "body_dy": 0.0,
        "body_lean": -2.2,
        "front_leg": "right",
        "r_hip_deg": 17.5,
        "r_knee_deg": 2.0,
        "r_scale": 1.02,
        "r_leg_shade": 1.0,
        "l_hip_deg": -15.5,
        "l_knee_deg": -15.0,
        "l_lift_y": -2.0,
        "l_scale": 0.96,
        "l_leg_shade": 0.89,
        "l_arm_deg": 15.0,
        "l_arm_back": False,
        "r_arm_deg": -11.0,
        "r_arm_back": True,
    },
    # walk_1: Passing A — 右脚稳踏地面 + 左脚屈膝抬步过中位 + 身体轻抬 (head y_min≈11)
    {
        "name": "walk_1.png",
        "body_dy": 0.0,
        "body_lean": -1.2,
        "front_leg": "left",
        "r_hip_deg": -1.5,
        "r_knee_deg": 0.0,
        "r_scale": 1.0,
        "r_leg_shade": 0.95,
        "l_hip_deg": 7.5,
        "l_knee_deg": -20.0,
        "l_lift_y": -13.5,
        "l_scale": 1.01,
        "l_leg_shade": 1.0,
        "l_arm_deg": 3.0,
        "l_arm_back": False,
        "r_arm_deg": -3.0,
        "r_arm_back": False,
    },
    # walk_2: Contact B — 左脚前迈(+X 在前) + 右脚后蹬抬跟(在后清晰分离) + 右臂前摆/左臂后摆 (head y_min≈17)
    {
        "name": "walk_2.png",
        "body_dy": 0.0,
        "body_lean": -2.2,
        "front_leg": "left",
        "l_hip_deg": 14.5,
        "l_knee_deg": 1.5,
        "l_dx": 4.5,
        "l_lift_y": -7.0,
        "l_scale": 0.99,
        "l_leg_shade": 1.0,
        "r_hip_deg": -10.5,
        "r_knee_deg": -18.5,
        "r_dx": 7.0,
        "r_lift_y": -10.0,
        "r_scale": 0.94,
        "r_leg_shade": 0.86,
        "r_arm_deg": 12.0,
        "r_arm_back": False,
        "l_arm_deg": -10.0,
        "l_arm_back": True,
    },
    # walk_3: Passing B — 左脚稳踏地面 + 右脚屈膝抬步过中位 + 身体轻抬 (head y_min≈11)
    {
        "name": "walk_3.png",
        "body_dy": 0.0,
        "body_lean": -1.2,
        "front_leg": "right",
        "l_hip_deg": -1.5,
        "l_knee_deg": 0.0,
        "l_scale": 1.0,
        "l_leg_shade": 0.95,
        "r_hip_deg": 7.5,
        "r_knee_deg": -20.0,
        "r_lift_y": -13.5,
        "r_scale": 1.01,
        "r_leg_shade": 1.0,
        "l_arm_deg": -3.0,
        "l_arm_back": False,
        "r_arm_deg": 3.0,
        "r_arm_back": False,
    },
]


def main() -> None:
    if not SRC_IDLE.exists():
        raise FileNotFoundError(f"Missing source sprite: {SRC_IDLE}")

    src = Image.open(SRC_IDLE).convert("RGBA")
    if src.size != (BASE_SIZE, BASE_SIZE):
        src = src.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)

    hi = src.resize((HI_SIZE, HI_SIZE), Image.Resampling.LANCZOS)
    parts = build_parts(hi)

    for spec in WALK_SPECS:
        out_path = SPRITE_DIR / spec["name"]
        img = render_frame(parts, spec)
        img.save(out_path, format="PNG", optimize=True)
        arr = np.array(img)
        ys, xs = np.where(arr[:, :, 3] > 24)
        print(
            f"[generated] {out_path} {img.size} bbox=({xs.min()},{ys.min()},{xs.max()},{ys.max()})"
        )


if __name__ == "__main__":
    main()
