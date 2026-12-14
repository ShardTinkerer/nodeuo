"""Lay out real human paperdolls from a shared grid, at fixed magnifications."""

from argparse import ArgumentParser
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


FIGURES = (400, 401)
OUTFITS = ("shirt", "mail", "combined")
COLORWAYS = ("neutral", "dyed")
CAPTURE = (1040, 948)
PANEL = (260, 237)
CLOTHING = (36, 67, 144, 176)
WITNESS = (8, 44, 150, 227)
BACKGROUND = "#171b20"
CELL_BACKGROUND = "#252b33"
INK = "#ecedf1"


def label_font():
    for name in ("segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, 14)
        except OSError:
            continue
    return ImageFont.load_default()


def open_plate(path, region=None, scale=4):
    with Image.open(path) as source:
        if source.size != CAPTURE:
            raise ValueError(f"Unexpected capture dimensions: {path} {source.size}")
        image = source.convert("RGBA")
    if region:
        image = image.crop(tuple(value * 4 for value in region))
    if scale != 4:
        image = image.resize((image.width * scale // 4, image.height * scale // 4), Image.Resampling.BOX)
    return image


def case_path(captures, frame, body, outfit, dye):
    match, = (case for case in frame["cases"] if (case["body"], case["variant"], case["dye"]) == (body, outfit, dye))
    image, = (part["file"] for part in match["files"] if part["layer"] is None)
    return captures / frame["directory"] / image


def grid(cells, columns, tile):
    margin, heading = 6, 25
    width, height = tile
    rows = (len(cells) + columns - 1) // columns
    image = Image.new("RGB", (columns * (width + margin) + margin, rows * (height + heading + margin) + margin), BACKGROUND)
    draw = ImageDraw.Draw(image)
    font = label_font()
    for i, (heading_text, pixels) in enumerate(cells):
        if pixels.size != tile:
            raise ValueError(f"A panel changed magnification: {heading_text}")
        x = margin + i % columns * (width + margin)
        y = margin + i // columns * (height + heading + margin)
        draw.text((x + 5, y + 4), heading_text, fill=INK, font=font)
        draw.rectangle((x, y + heading, x + width - 1, y + heading + height - 1), fill=CELL_BACKGROUND)
        image.paste(pixels, (x, y + heading), pixels)
    return image


def equipped_overview(captures, report, out):
    names = {400: "Mężczyzna", 401: "Kobieta"}
    cells = []
    for body in FIGURES:
        for key, label in (("before", "przed"), ("after", "po")):
            path = case_path(captures, report[key], body, "native-witness", "dyed")
            full = open_plate(path)
            left, top, right, bottom = full.getbbox(alpha_only=True)
            x0, y0, x1, y1 = [value * 4 for value in WITNESS]
            if left < x0 or top < y0 or right > x1 or bottom > y1:
                raise ValueError(f"The fixed overview would obscure {body} {key} equipment")
            artwork = open_plate(path, WITNESS, scale=2)
            cells.append((f"{names[body]} {label}", artwork))
    width, height = (WITNESS[2] - WITNESS[0]) * 2, (WITNESS[3] - WITNESS[1]) * 2
    grid(cells, 4, (width, height)).save(out)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--captures", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    captures = args.captures
    report = json.loads((captures / "human-fit-review.json").read_text(encoding="utf-8"))
    if report["panel"] != {"origin": [8, 19], "size": list(PANEL), "density": 4}:
        raise ValueError("The review requires fixed logical capture coordinates")
    args.out.mkdir(parents=True, exist_ok=True)
    equipped_overview(captures, report, args.out / "human-paperdolls-equipped-overview.png")
    labels = {"shirt": "Koszula", "mail": "Kolczuga", "combined": "Obie warstwy"}
    dyes = {"neutral": "neutralne", "dyed": "farbowane"}
    figures = [(f"{body} / {labels[outfit]} / {dyes[dye]} / 2×",
                open_plate(case_path(captures, report["after"], body, outfit, dye), scale=2))
               for dye in COLORWAYS for outfit in OUTFITS for body in FIGURES]
    grid(figures, 2, (520, 474)).save(args.out / "human-paperdolls-same-scale.png")
    closeups = [(f"{body} / {labels[outfit]} / {state} / {dyes[dye]} / 4×",
                 open_plate(case_path(captures, report[name], body, outfit, dye), CLOTHING))
                for dye in COLORWAYS for body in FIGURES for outfit in OUTFITS
                for name, state in (("before", "przed"), ("after", "po"))]
    width, height = (CLOTHING[2] - CLOTHING[0]) * 4, (CLOTHING[3] - CLOTHING[1]) * 4
    grid(closeups, 6, (width, height)).save(args.out / "human-paperdolls-clothing-4x.png")
    for name in ("before", "after"):
        frame = report[name]
        presets = [(f"{i + 1:02d} / {item['body']} / 1×", open_plate(captures / frame["directory"] / item["file"], scale=1))
                   for i, item in enumerate(frame["presets"])]
        grid(presets, 8, PANEL).save(args.out / f"human-paperdoll-presets-{name}.png")


if __name__ == "__main__":
    main()
