"""Generate 3 zero-jump, cleanly de-backed 512x512 RGBA typing sprites
(typing_rest.png, typing_l.png, typing_r.png) from the original-style
1024x1024 typing master illustration aligned with src/assets/sprites/idle.png.

Pipeline:
1. Load 1024x1024 typing master and 512x512 idle.png (upscaled 2x to 1024x1024).
   Verified exact alignment: scale=1.0, dx=0, dy=0, bbox x=[154..363], y=[12..476].
2. Clean outer-boundary flood-fill background knockout with anti-aliased edge
   color unmixing (zero white halo on dark wallpapers, zero holes in white hoodie
   or white keycaps) and small-island noise removal.
3. Graft idle.png seamlessly above y<=214 (head/hair/glasses/eyes) and below
   y>=361 (navy pants + crisp XXL sneakers) for literal 0px head/eye/shoe jump
   between idle <-> typing and 0px EyeTrackerRig alignment error.
4. Build clean underlying hoodie + top-row keyboard backdrop beneath each hand
   (cloning real adjacent sky-blue spacebar & keycaps from the master).
5. Extract pixel-exact Left & Right chibi hands + elastic elbow-pivoted forearm
   cuffs at 1024x1024 and synthesize:
     - typing_rest.png : Hands poised naturally on the mini keyboard.
     - typing_l.png    : Left hand+forearm presses down ~2.8px, right lifts ~6.8px.
     - typing_r.png    : Right hand+forearm presses down ~2.8px, left lifts ~6.8px.
6. Downsample via LANCZOS to 512x512 RGBA and save to src/assets/sprites/.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SPRITE_DIR = Path("src/assets/sprites")
IDLE_PATH = SPRITE_DIR / "idle.png"
DEFAULT_MASTER = Path(
    r"C:\Users\ZZZ\.gemini\antigravity\brain\5e250173-3292-42ef-90c9-28b9f92ff013\scratch\xxl_typing_source.jpg"
)

BASE_SIZE = 512
S = 2
HI_SIZE = BASE_SIZE * S


def soft_step(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def knockout_white_bg_hi(img_hi: Image.Image) -> np.ndarray:
    """Edge-connected flood-fill white background removal with crisp edge de-fringing."""
    arr = np.array(img_hi.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Strict exterior white candidate (JPEG near-white tolerance, strictly neutral)
    tol = 32.0
    bright = (r >= 255.0 - tol) & (g >= 255.0 - tol) & (b >= 255.0 - tol)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    candidate = bright & (sat <= 14.0)

    bg = np.zeros((h, w), dtype=bool)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            if candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        bg[cy, cx] = True
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(bg, 0.0, 255.0).astype(np.float32)

    # 2px exterior AA transition ring: unmix white background on pale border pixels
    ring1 = np.zeros((h, w), dtype=bool)
    ring1[:-1, :] |= bg[1:, :] & ~bg[:-1, :]
    ring1[1:, :] |= bg[:-1, :] & ~bg[1:, :]
    ring1[:, :-1] |= bg[:, 1:] & ~bg[:, :-1]
    ring1[:, 1:] |= bg[:, :-1] & ~bg[:, 1:]

    ring2 = np.zeros((h, w), dtype=bool)
    fg1 = bg | ring1
    ring2[:-1, :] |= fg1[1:, :] & ~fg1[:-1, :]
    ring2[1:, :] |= fg1[:-1, :] & ~fg1[1:, :]
    ring2[:, :-1] |= fg1[:, 1:] & ~fg1[:, :-1]
    ring2[:, 1:] |= fg1[:, :-1] & ~fg1[:, 1:]

    # On ring1 (directly adjacent to transparent bg), compute true coverage against white
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    # Dark ink outlines blended with white have lum in 60..240; unmix white & set smooth alpha
    r1_cov = np.clip((250.0 - lum) / 145.0, 0.0, 1.0)
    # Keep solid white/pale-blue pixels that belong to keyboard rim slightly opaque if saturated
    r1_cov = np.where(sat > 20.0, np.maximum(r1_cov, 0.55), r1_cov)

    alpha = np.where(ring1, np.clip(r1_cov * 255.0, 0.0, 255.0), alpha)

    # Unmix white backdrop RGB on ring1 & soft outer ring2 pixels so dark wallpapers have 0 halo
    for ring_mask, strength in ((ring1, 1.0), (ring2, 0.45)):
        cov = np.clip(alpha / 255.0, 0.18, 1.0)
        unmix_r = np.clip((r - 255.0 * (1.0 - cov)) / cov, 0.0, 255.0)
        unmix_g = np.clip((g - 255.0 * (1.0 - cov)) / cov, 0.0, 255.0)
        unmix_b = np.clip((b - 255.0 * (1.0 - cov)) / cov, 0.0, 255.0)
        # Only unmix pale fringe pixels (not already dark ink or strongly colored)
        do_unmix = ring_mask & (lum > 110.0) & (alpha > 8.0) & (alpha < 248.0)
        arr[:, :, 0] = np.where(do_unmix, r * (1.0 - strength) + unmix_r * strength, arr[:, :, 0])
        arr[:, :, 1] = np.where(do_unmix, g * (1.0 - strength) + unmix_g * strength, arr[:, :, 1])
        arr[:, :, 2] = np.where(do_unmix, b * (1.0 - strength) + unmix_b * strength, arr[:, :, 2])

    arr[:, :, 3] = alpha
    return arr


def graft_idle_head_and_legs(master_hi: np.ndarray, idle_512: Image.Image) -> np.ndarray:
    """Seamlessly graft idle.png's exact head/eyes (y<=214) and pants/shoes (y>=360.5)
    onto the 1024x1024 typing master so idle <-> typing has 0px jump and 0px EyeTrackerRig error.
    """
    idle_hi = np.array(idle_512.resize((HI_SIZE, HI_SIZE), Image.Resampling.LANCZOS), dtype=np.float32)
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    y5 = yy / S

    out = master_hi.copy()

    # 1. Head, hair, glasses, eyes & upper collar: 100% idle.png above y=206, smooth blend 206..218
    w_head = 1.0 - soft_step(206.0, 218.0, y5)
    # 2. Lower navy pants & crisp "XXL" sneakers: 100% idle.png below y=363, smooth blend 359.5..363
    #    (Keyboard bottom dark rim ends cleanly at y=359.0!)
    w_legs = soft_step(359.5, 363.0, y5)

    w_idle = np.maximum(w_head, w_legs)

    # Blend premultiplied RGB + alpha cleanly so semi-transparent borders never darken
    p_m = out[:, :, :3] * (out[:, :, 3:4] / 255.0)
    p_i = idle_hi[:, :, :3] * (idle_hi[:, :, 3:4] / 255.0)
    a_out = out[:, :, 3] * (1.0 - w_idle) + idle_hi[:, :, 3] * w_idle
    p_out = p_m * (1.0 - w_idle[:, :, None]) + p_i * w_idle[:, :, None]

    safe_a = np.maximum(a_out[:, :, None] / 255.0, 1e-4)
    rgb_out = np.where(a_out[:, :, None] > 1.0, np.clip(p_out / safe_a, 0.0, 255.0), 0.0)

    out[:, :, :3] = rgb_out
    out[:, :, 3] = np.clip(a_out, 0.0, 255.0)
    return out


def extract_hand_mask_hi(base_hi: np.ndarray, is_left: bool) -> np.ndarray:
    """Segment the warm peach chibi hand + all 5 crisp fingers + dark finger outlines at 1024x1024.

    Uses color-seeded connected component growth inside the hand ROI so sky-blue keycaps,
    white keycaps, and white hoodie fabric are cleanly excluded while every finger & dark
    ink contour around the fingers is captured cleanly.
    """
    h, w, _ = base_hi.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    r = base_hi[:, :, 0]
    g = base_hi[:, :, 1]
    b = base_hi[:, :, 2]
    a = base_hi[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Hand ROI in 512 space
    if is_left:
        roi = (x5 >= 197.0) & (x5 <= 246.0) & (y5 >= 285.0) & (y5 <= 324.0)
    else:
        roi = (x5 >= 274.0) & (x5 <= 324.0) & (y5 >= 285.0) & (y5 <= 324.0)

    # Warm peach skin pixels (strictly warmer than white hoodie & cool sky-blue keys!)
    skin_core = roi & (a > 128.0) & ((r - b) >= 16.0) & (r >= 150.0) & (g >= 100.0)

    # Warm brown/dark finger ink outlines right next to skin pixels (within 3.2px at 1024 = 1.6px at 512)
    skin_pil = Image.fromarray((skin_core.astype(np.uint8) * 255), "L")
    skin_dil = np.array(skin_pil.filter(ImageFilter.MaxFilter(size=7)), dtype=np.uint8) > 128

    # Include dark outline pixels hugging the fingers (excluding cool sky-blue keycap sides where B > R + 12)
    is_outline = roi & skin_dil & (lum < 145.0) & ((b - r) < 10.0)
    hand_bin = skin_core | is_outline

    # Close tiny 1px pinholes inside fingers (e.g. subtle highlight dots on knuckles)
    hb_pil = Image.fromarray((hand_bin.astype(np.uint8) * 255), "L")
    hb_closed = hb_pil.filter(ImageFilter.MaxFilter(size=3)).filter(ImageFilter.MinFilter(size=3))
    hand_bin = (np.array(hb_closed, dtype=np.uint8) > 128) & roi

    # Smooth 0.7px AA edge at 1024x1024
    soft = np.array(
        Image.fromarray((hand_bin.astype(np.uint8) * 255), "L").filter(
            ImageFilter.GaussianBlur(radius=0.8)
        ),
        dtype=np.float32,
    ) / 255.0
    return np.clip(soft, 0.0, 1.0)


def build_clean_backdrop_hi(
    base_hi: np.ndarray,
    hand_mask_l: np.ndarray,
    hand_mask_r: np.ndarray,
) -> np.ndarray:
    """Reconstruct clean hoodie pocket & top-row sky-blue keyboard keys behind both hands.

    Only the small strips exposed when a hand lifts ~6.8px upward (y≈300..321) are ever visible,
    and cloning real master pixels (real hoodie fabric + real spacebar + real blue top-row keys)
    guarantees 100% native anime texture with zero blur or smudge.
    """
    bg = base_hi.copy()
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    # 1. Reconstruct clean white hoodie pocket behind fingers above keyboard top edge (y=285..311.5)
    #    Sample vertical column profile from the untouched central pocket (x=250..270)
    pocket_strip = base_hi[:, int(250 * S) : int(270 * S), :3]
    pocket_col_rgb = np.median(pocket_strip, axis=1)  # shape (HI_SIZE, 3)

    both_hands = np.maximum(hand_mask_l, hand_mask_r)
    # Dilate generously (11px at 1024 = 5.5px at 512) so every dark fingertip outline & cast shadow
    # between fingers is completely erased cleanly up to the keyboard top rim (y=311.2)!
    hands_dil_big = np.array(
        Image.fromarray((np.where(both_hands > 0.02, 255, 0)).astype(np.uint8), "L")
        .filter(ImageFilter.MaxFilter(size=11))
        .filter(ImageFilter.GaussianBlur(radius=1.0)),
        dtype=np.float32,
    ) / 255.0

    # Restrict strictly to hand X zones so hoodie outer sleeve outlines stay untouched
    in_hand_x = ((x5 >= 198.0) & (x5 <= 246.5)) | ((x5 >= 273.5) & (x5 <= 322.0))
    above_fix = (
        hands_dil_big
        * soft_step(284.0, 287.0, y5)
        * (1.0 - soft_step(310.7, 311.5, y5))
    )
    above_fix = np.where(in_hand_x, above_fix, 0.0)

    for ch in range(3):
        col_fill = np.broadcast_to(pocket_col_rgb[:, ch : ch + 1], (HI_SIZE, HI_SIZE))
        bg[:, :, ch] = bg[:, :, ch] * (1.0 - above_fix) + col_fill * above_fix

    # 2. Reconstruct top-row keyboard keys behind fingertips (y=310.5..323.5) by cloning REAL
    #    100%-finger-free sky-blue keycaps and real untouched sky-blue spacebar pixels from master!
    y_kb0 = int(310 * S)
    y_kb1 = int(324 * S)

    # x=186..198.5 is 100% untouched sky-blue top-row keycap (zero finger overlap);
    # mirror it for the right side so right pinky edge (x≈318..321) can NEVER contaminate the donor!
    left_key_donor = base_hi[y_kb0:y_kb1, int(186 * S) : int(198.5 * S), :3].copy()
    right_key_donor = left_key_donor[:, ::-1, :].copy()
    space_donor = base_hi[y_kb0:y_kb1, int(244 * S) : int(276 * S), :3].copy()

    kb_patch = bg[y_kb0:y_kb1, :, :3].copy()

    def paste_donor(dst: np.ndarray, donor: np.ndarray, x_start_512: float, x_end_512: float) -> None:
        xa = int(round(x_start_512 * S))
        xb = int(round(x_end_512 * S))
        dw = xb - xa
        if dw <= 0:
            return
        d_img = Image.fromarray(np.clip(donor, 0, 255).astype(np.uint8), "RGB").resize(
            (dw, dst.shape[0]), Image.Resampling.LANCZOS
        )
        dst[:, xa:xb, :] = np.array(d_img, dtype=np.float32)

    # Left top-row keys behind left fingers: 2 crisp blue keycaps + spacebar left end
    paste_donor(kb_patch, left_key_donor, 199.0, 212.5)
    paste_donor(kb_patch, left_key_donor, 212.5, 226.0)
    paste_donor(kb_patch, space_donor[:, : int(16 * S), :], 226.0, 244.0)

    # Right top-row keys behind right fingers: spacebar right end + 2 crisp blue keycaps
    paste_donor(kb_patch, space_donor[:, int(16 * S) :, :], 276.0, 294.0)
    paste_donor(kb_patch, right_key_donor, 294.0, 307.5)
    paste_donor(kb_patch, right_key_donor, 307.5, 321.5)

    # Cover solidly across y=310.5..322.5 with zero gap against above_fix!
    kb_w = hands_dil_big[y_kb0:y_kb1, :].copy()
    y_local_5 = np.arange(y_kb0, y_kb1, dtype=np.float32)[:, None] / S
    kb_w = kb_w * soft_step(310.2, 310.9, y_local_5) * (1.0 - soft_step(321.8, 323.2, y_local_5))
    kb_w = np.where(in_hand_x[y_kb0:y_kb1, :], kb_w, 0.0)

    bg[y_kb0:y_kb1, :, :3] = (
        bg[y_kb0:y_kb1, :, :3] * (1.0 - kb_w[:, :, None]) + kb_patch * kb_w[:, :, None]
    )

    # Clean any tiny residual brown shadow where fingertips touched the top white lip of row-1 keys (y=320.5..323.5)
    row1_slice = bg[int(320 * S) : int(324 * S), :, :3]
    r1 = row1_slice[:, :, 0]
    b1 = row1_slice[:, :, 2]
    warm_resid = ((r1 - b1) > 10.0) & in_hand_x[int(320 * S) : int(324 * S), :]
    if np.any(warm_resid):
        # Replace warm peach/brown residue on cool white/blue key lip with neutral bright keycap highlight
        row1_slice[warm_resid] = np.array([235.0, 242.0, 250.0], dtype=np.float32)

    return bg


def apply_forearm_and_hand_pose(
    base_hi: np.ndarray,
    clean_bg_hi: np.ndarray,
    hand_mask_l: np.ndarray,
    hand_mask_r: np.ndarray,
    left_dy_512: float,
    left_rot_deg: float,
    right_dy_512: float,
    right_rot_deg: float,
) -> Image.Image:
    """Compose an articulated typing frame at 1024x1024:
    1. Start from clean_bg_hi (cleanly inpainted hoodie pocket + top-row keys behind hands).
    2. Gently warp each forearm cuff zone (hinged at fixed elbow) to follow its hand's vertical
       press/lift with zero sleeve seam breakage or double cuff.
    3. Overlay the crisp extracted left & right hands shifted by (0, dy) and subtly pitched.
    """
    canvas = clean_bg_hi.copy()
    yy, xx = np.mgrid[0:HI_SIZE, 0:HI_SIZE].astype(np.float32)
    x5 = xx / S
    y5 = yy / S

    # Smoothly warp the forearm wrist-cuff region (just above each hand, hinged at elbow)
    # so the white hoodie cuff visibly moves together with the hand press/lift!
    for is_left, dy_512 in ((True, left_dy_512), (False, right_dy_512)):
        if abs(dy_512) < 1e-3:
            continue
        # Horizontal hinge weight: 0 at outer elbow, 1 at wrist cuff, fading back to 0 past inner wrist
        if is_left:
            wx = soft_step(182.0, 206.0, x5) * (1.0 - soft_step(225.0, 234.0, x5))
        else:
            wx = soft_step(338.0, 314.0, x5) * (1.0 - soft_step(295.0, 286.0, x5))
        # Vertical cuff band: strictly above keyboard (y=266..308), smooth falloff at top & bottom
        wy = soft_step(266.0, 279.0, y5) * (1.0 - soft_step(303.0, 310.0, y5))
        w_arm = wx * wy

        active = w_arm > 0.005
        if not np.any(active):
            continue

        # Inverse mapping: destination (x, y) samples source (x, y - dy * w_arm * 0.72)
        shift_px = (dy_512 * 0.72 * S) * w_arm
        src_y = np.clip(yy - shift_px, 0.0, HI_SIZE - 1.001)
        y0_i = np.floor(src_y).astype(np.int32)
        fy = (src_y - y0_i)[:, :, None]
        x_i = xx.astype(np.int32)

        # Sample from clean_bg_hi (so we warp clean white sleeve & cuff, NEVER dragging old hand skin!)
        s0 = clean_bg_hi[y0_i, x_i, :]
        s1 = clean_bg_hi[y0_i + 1, x_i, :]
        warped = s0 * (1.0 - fy) + s1 * fy

        blend = np.where(active, w_arm, 0.0)[:, :, None]
        canvas = canvas * (1.0 - blend) + warped * blend

    # Convert canvas to PIL RGBA for clean bicubic hand rotation + alpha compositing
    out_img = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGBA")

    # Add subtle contact shadow on keyboard under pressing hand (dy > 0)
    shadow_layer = Image.new("RGBA", (HI_SIZE, HI_SIZE), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow_layer)
    if left_dy_512 > 0.5:
        sdraw.ellipse(
            [int(202 * S), int(316 * S), int(236 * S), int(325 * S)],
            fill=(28, 45, 78, 52),
        )
    if right_dy_512 > 0.5:
        sdraw.ellipse(
            [int(284 * S), int(316 * S), int(318 * S), int(325 * S)],
            fill=(28, 45, 78, 52),
        )
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=2.2 * S))
    out_img = Image.alpha_composite(out_img, shadow_layer)

    # Composite extracted Left & Right hands with clean bicubic shift + subtle wrist pitch
    for is_left, h_mask, dy_512, rot_deg in (
        (True, hand_mask_l, left_dy_512, left_rot_deg),
        (False, hand_mask_r, right_dy_512, right_rot_deg),
    ):
        hand_arr = base_hi.copy()
        hand_arr[:, :, 3] = np.clip(hand_arr[:, :, 3] * h_mask, 0.0, 255.0)
        hand_img = Image.fromarray(hand_arr.astype(np.uint8), "RGBA")

        # Pivot at wrist top so fingers swing naturally when pressing/lifting
        px = (214.0 if is_left else 306.0) * S
        py = 290.0 * S
        rad = np.radians(rot_deg)
        cos_a = float(np.cos(rad))
        sin_a = float(np.sin(rad))
        tx = px
        ty = py + dy_512 * S
        a = cos_a
        b = -sin_a
        c = px - a * tx - b * ty
        d = sin_a
        e = cos_a
        f = py - d * tx - e * ty

        posed_hand = hand_img.transform(
            (HI_SIZE, HI_SIZE),
            Image.Transform.AFFINE,
            (a, b, c, d, e, f),
            resample=Image.Resampling.BICUBIC,
        )
        out_img = Image.alpha_composite(out_img, posed_hand)

    return out_img


def clean_downsample_512(img_hi: Image.Image, idle_512: Image.Image) -> Image.Image:
    """Downsample 1024->512 via LANCZOS, lock exact idle.png pixels on head (y<=204)
    and legs/shoes (y>=364) for literal 0.00 MAE, and scrub any isolated alpha specks.
    """
    out = img_hi.resize((BASE_SIZE, BASE_SIZE), Image.Resampling.LANCZOS)
    arr = np.array(out)
    idle_arr = np.array(idle_512)
    arr[:205, :, :] = idle_arr[:205, :, :]
    arr[364:, :, :] = idle_arr[364:, :, :]
    arr[arr[:, :, 3] < 10, 3] = 0

    # Keep only the main connected foreground body (eliminate any tiny stray noise specks)
    fg = arr[:, :, 3] > 0
    h, w = fg.shape
    visited = np.zeros((h, w), dtype=bool)
    best_comp: list[Tuple[int, int]] = []
    all_comps: list[list[Tuple[int, int]]] = []
    for y in range(h):
        for x in range(w):
            if fg[y, x] and not visited[y, x]:
                comp: list[Tuple[int, int]] = []
                q = deque([(y, x)])
                visited[y, x] = True
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and fg[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                all_comps.append(comp)
                if len(comp) > len(best_comp):
                    best_comp = comp

    removed_px = 0
    for comp in all_comps:
        if comp is not best_comp and len(comp) < 40:
            for cy, cx in comp:
                arr[cy, cx, :] = 0
                removed_px += 1
    if removed_px > 0:
        print(f"  [clean] removed {removed_px} isolated speck pixels")

    return Image.fromarray(arr, "RGBA")


def render_qa_sheet(
    idle_512: Image.Image,
    sprites: dict[str, Image.Image],
    preview_dir: Path,
) -> None:
    preview_dir.mkdir(parents=True, exist_ok=True)
    order = ["idle", "typing_rest", "typing_l", "typing_r"]
    imgs = {"idle": idle_512, **sprites}

    # 1. Full-body comparison on BOTH light slate and dark charcoal backgrounds (checks halo!)
    tile_w, tile_h = 340, 360
    pad = 12
    hdr_h = 26
    sheet_w = len(order) * (tile_w + pad) + pad
    sheet_h = 2 * (tile_h + hdr_h + pad) + pad
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (20, 26, 38, 255))
    draw = ImageDraw.Draw(sheet)

    for row_idx, (bg_name, bg_col) in enumerate(
        [("LIGHT BG", (228, 234, 244, 255)), ("DARK BG (halo check)", (30, 41, 59, 255))]
    ):
        for col_idx, name in enumerate(order):
            im = imgs[name]
            # Crop torso+full body (x=96..416, y=8..484) -> resize cleanly
            crop = im.crop((96, 8, 416, 484)).resize((tile_w, tile_h), Image.Resampling.LANCZOS)
            bg = Image.new("RGBA", (tile_w, tile_h), bg_col)
            comp = Image.alpha_composite(bg, crop)
            x0 = pad + col_idx * (tile_w + pad)
            y0 = pad + row_idx * (tile_h + hdr_h + pad)
            draw.rectangle([x0, y0, x0 + tile_w, y0 + hdr_h], fill=(15, 23, 42, 255))
            draw.text((x0 + 8, y0 + 6), f"{name} | {bg_name}", fill=(248, 250, 252, 255))
            sheet.paste(comp, (x0, y0 + hdr_h))

    out_full = preview_dir / "typing_sprites_qa.png"
    sheet.save(out_full, format="PNG")
    print(f"[preview] saved {out_full}")

    # 2. 2x Zoomed hands & keyboard closeup (checks fingers, cuffs, keyboard inpainting!)
    z_box = (156, 252, 364, 370)  # 208x118 -> 416x236
    zw, zh = (z_box[2] - z_box[0]) * 2, (z_box[3] - z_box[1]) * 2
    z_order = ["typing_rest", "typing_l", "typing_r"]
    z_sheet = Image.new("RGBA", (len(z_order) * (zw + pad) + pad, zh + hdr_h + 2 * pad), (15, 23, 42, 255))
    zdraw = ImageDraw.Draw(z_sheet)
    for idx, name in enumerate(z_order):
        crop = imgs[name].crop(z_box).resize((zw, zh), Image.Resampling.NEAREST)
        bg = Image.new("RGBA", (zw, zh), (36, 48, 68, 255))
        comp = Image.alpha_composite(bg, crop)
        x0 = pad + idx * (zw + pad)
        y0 = pad
        zdraw.rectangle([x0, y0, x0 + zw, y0 + hdr_h], fill=(30, 41, 59, 255))
        zdraw.text((x0 + 8, y0 + 6), f"{name} (2x closeup on dark bg)", fill=(248, 250, 252, 255))
        z_sheet.paste(comp, (x0, y0 + hdr_h))

    out_zoom = preview_dir / "typing_sprites_zoom.png"
    z_sheet.save(out_zoom, format="PNG")
    print(f"[preview] saved {out_zoom}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate typing_rest/l/r sprites from master.")
    parser.add_argument("--master", type=Path, default=DEFAULT_MASTER)
    parser.add_argument("--preview", type=Path, default=None)
    args = parser.parse_args()

    if not args.master.exists():
        raise FileNotFoundError(f"Missing typing master: {args.master}")
    if not IDLE_PATH.exists():
        raise FileNotFoundError(f"Missing idle sprite: {IDLE_PATH}")

    master_img = Image.open(args.master).convert("RGBA")
    if master_img.size != (HI_SIZE, HI_SIZE):
        master_img = master_img.resize((HI_SIZE, HI_SIZE), Image.Resampling.LANCZOS)
    idle_512 = Image.open(IDLE_PATH).convert("RGBA")

    # 1. Knockout white background + graft idle head/eyes & lower pants/XXL shoes
    debacked = knockout_white_bg_hi(master_img)
    base_hi = graft_idle_head_and_legs(debacked, idle_512)

    # 2. Extract crisp left & right chibi hands + reconstruct clean backdrop under lifted fingers
    hand_l = extract_hand_mask_hi(base_hi, is_left=True)
    hand_r = extract_hand_mask_hi(base_hi, is_left=False)
    clean_bg = build_clean_backdrop_hi(base_hi, hand_l, hand_r)

    # 3. Synthesize 3 crisp 512x512 RGBA sprites
    rest_512 = clean_downsample_512(
        Image.fromarray(np.clip(base_hi, 0, 255).astype(np.uint8), "RGBA"), idle_512
    )
    left_hi = apply_forearm_and_hand_pose(
        base_hi, clean_bg, hand_l, hand_r,
        left_dy_512=2.8, left_rot_deg=-3.2,
        right_dy_512=-6.6, right_rot_deg=-6.0,
    )
    right_hi = apply_forearm_and_hand_pose(
        base_hi, clean_bg, hand_l, hand_r,
        left_dy_512=-6.6, left_rot_deg=6.0,
        right_dy_512=2.8, right_rot_deg=3.2,
    )
    left_512 = clean_downsample_512(left_hi, idle_512)
    right_512 = clean_downsample_512(right_hi, idle_512)

    outputs = {
        "typing_rest": rest_512,
        "typing_l": left_512,
        "typing_r": right_512,
    }
    for name, im in outputs.items():
        out_path = SPRITE_DIR / f"{name}.png"
        im.save(out_path, format="PNG", optimize=True)
        arr = np.array(im)
        ys, xs = np.where(arr[:, :, 3] > 24)
        eye_diff = float(
            np.mean(
                np.abs(
                    arr[125:175, 200:315, :3].astype(np.float32)
                    - np.array(idle_512)[125:175, 200:315, :3].astype(np.float32)
                )
            )
        )
        print(
            f"[generated] {out_path} {im.size} ({out_path.stat().st_size/1024:.1f} KB) "
            f"bbox=({xs.min()},{ys.min()},{xs.max()},{ys.max()}) eye_MAE_vs_idle={eye_diff:.2f}"
        )

    if args.preview is not None:
        render_qa_sheet(idle_512, outputs, args.preview)


if __name__ == "__main__":
    main()
