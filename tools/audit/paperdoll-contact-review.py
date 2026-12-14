"""Compare actual Pixi paperdoll captures on the fixed 260×237 panel grid."""

from argparse import ArgumentParser
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "apps/client/public"
JOINTS = ROOT / "tools/content/nodeuo-originals-front-paperdoll-joints.json"
DENSITY = 4
SIZE = (260, 237)
ALPHA_LEVEL = 128
ORIGIN = [8, 19]
FIGURES = (400, 605, 666, 401, 606, 667)
WINDOWS = {
    "Neck and shoulders": (54, 64, 130, 105),
    "Weapon grip": (29, 101, 65, 138),
    "Off-hand": (117, 107, 151, 148),
    "Cuffs and feet": (51, 166, 133, 235),
}
COLORS = ("#16191d", "#252b33", "#e4e6eb")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def pixels(window):
    x0, y0, x1, y1 = [round(DENSITY * step) for step in window]
    return slice(y0, y1), slice(x0, x1)


def around(point, x_radius, y_radius=None):
    x, y = point
    radius = x_radius if y_radius is None else y_radius
    return (max(0, x - x_radius), max(0, y - radius), min(SIZE[0], x + x_radius), min(SIZE[1], y + radius))


def foreground(path):
    with Image.open(path) as image:
        return np.asarray(image.getchannel("A"))


def rgba(path):
    with Image.open(path) as image:
        return np.asarray(image.convert("RGBA"))


def paint(masks, layers):
    selected = [masks[layer] for layer in layers if layer in masks]
    return np.logical_or.reduce(selected) if selected else None


def altered_alpha(actual, expected):
    error = np.abs(actual.astype(np.int16) - expected)
    return {"pixels": int(np.count_nonzero(error)), "beyondRounding": int(np.count_nonzero(error > 1)),
            "max": int(error.max())}


def distance(first, second, maximum=8):
    """Minimum separation in logical pixels under the square pixel metric."""
    if not first.any() or not second.any():
        return None
    if (first & second).any():
        return 0
    image = Image.fromarray(np.uint8(first) * 255)
    lo, hi = 1, maximum * DENSITY + 1
    while lo < hi:
        radius = (lo + hi) // 2
        nearby = np.asarray(image.filter(ImageFilter.MaxFilter(2 * radius + 1))) != 0
        if (nearby & second).any():
            hi = radius
        else:
            lo = radius + 1
    return lo / DENSITY if lo <= maximum * DENSITY else f">{maximum}"


def contact(first, second, window):
    if first is None or second is None:
        return None
    region = pixels(window)
    a, b = first[region], second[region]
    area = int(np.count_nonzero(a & b))
    return {"window": list(window), "firstPixels": int(a.sum()), "secondPixels": int(b.sum()),
            "overlapPixels": area, "gapLogical": distance(a, b)}


def grip_stats(hands, weapon, palm):
    window = around(palm, 7, 8)
    report = contact(hands, weapon, window)
    if report is None:
        return None
    held = weapon[pixels(window)]
    occupied = held.any(axis=1)
    report["weaponRowsCrossingPalmWindow"] = int(occupied.sum())
    report["palmWindowRows"] = len(occupied)
    active = np.flatnonzero(occupied)
    report["interruptedWeaponRows"] = int(active[-1] - active[0] + 1 - len(active)) if active.size else None
    return report


def footwear(side, masks, joints):
    boot = masks[3]
    skin = masks[0]
    x, forefoot_y = joints[side + "Forefoot"]
    ankle_x, ankle_y = joints[side + "Ankle"]
    left = max(0, min(x, ankle_x) - 13)
    right = min(260, max(x, ankle_x) + 13)
    zone = (left, max(0, ankle_y - 41), right, min(237, forefoot_y + 12))
    active = np.nonzero(boot[pixels(zone)].any(axis=1))[0]
    if not active.size:
        return {"zone": list(zone), "bootCuffPresent": False}
    cuff = round(zone[1] * DENSITY) / DENSITY + int(active[0]) / DENSITY
    seam = (left, max(0, cuff - 3), right, min(237, cuff + 8))
    sole_area = (left, min(cuff + 8, ankle_y - 4), right, zone[3])
    trousers = paint(masks, (4, 24))
    exposed = skin & ~boot
    if trousers is not None:
        exposed &= ~trousers
    return {"zone": list(zone), "bootCuffPresent": True, "cuffTop": cuff,
            "skinToCuff": contact(skin, boot, seam), "pantsToCuff": contact(trousers, boot, seam),
            "uncoveredForefootSkinPixels": int(exposed[pixels(sole_area)].sum())}


def inspect(captures, joints):
    capture = read_json(captures / "capture.json")
    if capture["panel"] != {"origin": ORIGIN, "size": list(SIZE), "density": DENSITY}:
        raise ValueError(f"{captures} changed the shared panel coordinates")
    roots = [PUBLIC] if not capture["stageRoot"] else [Path(capture["stageRoot"]), PUBLIC]
    result = {}
    order = joints["order"]
    for specimen in capture["fixtures"]:
        body_id = specimen["body"]
        directory = captures / str(body_id)
        local_joints = dict(zip(order, joints["wearers"][str(body_id)]["joints"], strict=True))
        controls = [control for control in specimen["layers"] if control["layer"] != 21]
        alpha, layers = {}, []
        for control in controls:
            layer = control["layer"]
            rendered = rgba(directory / f"layer-{layer}.png")
            alpha[layer] = rendered[..., 3].copy()
            url = control["file"].lstrip("/")
            source = next(path / url for path in roots if (path / url).is_file())
            original = rgba(source)
            opaque = (rendered[..., 3] == 255) & (original[..., 3] == 255)
            changed_rgb = int(np.count_nonzero(opaque & np.any(rendered[..., :3] != original[..., :3], axis=2)))
            placement = (control["origin"] == ORIGIN and control["spriteOrigin"] == [0, 0]
                         and control["spriteSize"] == list(SIZE) and control["density"] == DENSITY)
            layers.append({**control, "sharedGrid": placement,
                           "sourceAlphaDifference": altered_alpha(alpha[layer], original[..., 3]),
                           "opaqueRgbPixelsDifferentFromSource": changed_rgb})
        expected = np.zeros_like(next(iter(alpha.values())), np.float32)
        for layer in alpha.values():
            expected = layer + expected * (1 - layer / 255)
        masks = {layer: ink >= ALPHA_LEVEL for layer, ink in alpha.items()}
        ink = masks[0]
        torso = paint(masks, (5, 6, 13, 17, 20, 22))
        sleeve = paint(masks, (19,))
        hands = paint(masks, (7, 0))
        joints_report = {
            "neckClothing": contact(ink, paint(masks, (10, 5, 13)), around(local_joints["neck"], 16, 10)),
            "weaponGrip": grip_stats(hands, paint(masks, (1,)), local_joints["leftPalm"]),
            "offHand": contact(hands, paint(masks, (2,)), around(local_joints["rightPalm"], 9)),
        }
        for side in ("left", "right"):
            joints_report[side + "Shoulder"] = contact(ink, torso, around(local_joints[side + "Shoulder"], 8))
            joints_report[side + "Wrist"] = contact(sleeve, paint(masks, (7,)), around(local_joints[side + "Wrist"], 9))
            if 3 in masks:
                joints_report[side + "Footwear"] = footwear(side, masks, local_joints)
        figure = foreground(directory / "figure.png")
        draw_order = list(alpha)
        depth = {"order": draw_order, "bodyBeforeWeapon": 1 in alpha and draw_order.index(0) < draw_order.index(1),
                 "gloveBeforeWeapon": 1 in alpha and 7 in alpha and draw_order.index(7) < draw_order.index(1),
                 "gripRegionIncludesWings": body_id in (666, 667)}
        result[str(body_id)] = {"registration": specimen["registration"], "fit": specimen["fit"], "layers": layers,
                                "compositeAlpha": altered_alpha(figure, np.rint(expected).astype(np.int16)),
                                "handOcclusionOrder": depth, "contacts": joints_report}
    return result


def figure_image(captures, body, window=None, scale=None):
    with Image.open(captures / str(body) / "figure.png") as source:
        figure = source.convert("RGBA")
    if window:
        figure = figure.crop(tuple(step * DENSITY for step in window))
    if scale and scale != DENSITY:
        figure = figure.resize((figure.width * scale // DENSITY, figure.height * scale // DENSITY), Image.Resampling.BOX)
    return figure


def examine(before, after, out):
    states = [("Before", before), ("Candidate", after)] if after else [("Baseline", before)]
    cell_w, cell_h, pad = SIZE[0] * 2, SIZE[1] * 2, 8
    gallery = Image.new("RGB", (3 * (cell_w + pad) + pad, 2 * len(states) * (cell_h + 27) + pad), COLORS[0])
    draw = ImageDraw.Draw(gallery)
    for time, (name, captures) in enumerate(states):
        for slot, body in enumerate(FIGURES):
            x = pad + slot % 3 * (cell_w + pad)
            y = pad + (2 * time + slot // 3) * (cell_h + 27)
            draw.text((x + 4, y + 3), f"{name} / {body} / exact panel at 2×", fill=COLORS[2])
            draw.rectangle((x, y + 20, x + cell_w - 1, y + 20 + cell_h - 1), fill=COLORS[1])
            image = figure_image(captures, body, scale=2)
            gallery.paste(image, (x, y + 20), image)
    gallery.save(out / "same-grid-figures.png")

    window_widths = [(right - left) * DENSITY for left, _, right, _ in WINDOWS.values()]
    tallest = max((bottom - top) * DENSITY for _, top, _, bottom in WINDOWS.values()) + 23
    review = Image.new("RGB", (sum(window_widths) + pad * (len(WINDOWS) + 1),
                                 len(FIGURES) * len(states) * tallest + 24), COLORS[0])
    draw = ImageDraw.Draw(review)
    for case, body in enumerate(FIGURES):
        for time, (name, captures) in enumerate(states):
            y = 8 + (case * len(states) + time) * tallest
            x = pad
            for (title, window), width in zip(WINDOWS.items(), window_widths, strict=True):
                draw.text((x + 4, y + 2), f"{body} {name} / {title}", fill=COLORS[2])
                cutout = figure_image(captures, body, window)
                draw.rectangle((x, y + 16, x + cutout.width - 1, y + 16 + cutout.height - 1), fill=COLORS[1])
                review.paste(cutout, (x, y + 16), cutout)
                x += width + pad
    review.save(out / "contacts-at-authored-density.png")


def preset_gallery(captures, out):
    presets = read_json(captures / "capture.json").get("presets", [])
    if not presets:
        return []
    width, height, heading, cols = *SIZE, 24, 8
    rows = (len(presets) + cols - 1) // cols
    gallery = Image.new("RGB", (cols * width, rows * (height + heading)), COLORS[0])
    draw = ImageDraw.Draw(gallery)
    for i, preset in enumerate(presets):
        x, y = width * (i % cols), (height + heading) * (i // cols)
        with Image.open(captures / preset["file"]) as source:
            image = source.convert("RGBA").resize(SIZE, Image.Resampling.BOX)
        draw.rectangle((x, y + heading, x + width - 2, y + heading + height - 2), fill=COLORS[1])
        draw.text((x + 5, y + 5), f"{i + 1:02d} / {preset['body']} / {preset['size'][0]} px", fill=COLORS[2])
        gallery.paste(image, (x, y + heading), image)
    gallery.save(out)
    return presets


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--before", type=Path, required=True)
    parser.add_argument("--after", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--joints", type=Path, default=JOINTS)
    args = parser.parse_args()
    joints = read_json(args.joints)
    args.out.mkdir(parents=True, exist_ok=True)
    report = {"maskAlphaThreshold": ALPHA_LEVEL, "pixelsPerLogicalUnit": DENSITY,
              "before": inspect(args.before, joints), "after": inspect(args.after, joints) if args.after else None}
    report["presetsBefore"] = preset_gallery(args.before, args.out / "presets-before.png")
    report["presetsAfter"] = preset_gallery(args.after, args.out / "presets-after.png") if args.after else []
    (args.out / "contact-review.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    examine(args.before, args.after, args.out)
    print(args.out / "contact-review.json")


if __name__ == "__main__":
    main()
