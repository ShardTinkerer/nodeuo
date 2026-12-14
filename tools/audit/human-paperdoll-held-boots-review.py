"""Measure mounted weapon axes and boot cuff contacts in the fixed paperdoll panel."""

from argparse import ArgumentParser
import json
from math import atan, degrees
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image


HERE = Path(__file__).resolve().parent
JOINTS = HERE.parent / "content/nodeuo-originals-front-paperdoll-joints.json"
FIGURES = (400, 401)
PANEL = (260, 237)
DENSITY = 4
WEAPON_VIEW = (8, 24, 152, 227)
CUFF_VIEW = (48, 171, 138, 225)
CUFF_AXES = {400:(74.375,109.75),401:(74.75,109.25)}


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def find_frame(captures, body, variant, dye="neutral"):
    return next(row for row in captures["cases"] if (row["body"], row["variant"], row["dye"]) == (body, variant, dye))


def find_art(directory, captures, body, variant, layer=None, dye="neutral"):
    frame = find_frame(captures, body, variant, dye)
    member = next(part for part in frame["files"] if part["layer"] == layer)
    return directory / captures["directory"] / member["file"], member["sha256"]


def pixels(path):
    with Image.open(path) as image:
        return np.asarray(image.convert("RGBA"))


def crop_slices(box):
    left, top, right, bottom = map(lambda value: round(value * DENSITY), box)
    return slice(top, bottom), slice(left, right)


def weapon_contact(directory, captures, body, joints):
    sword, signature = find_art(directory, captures, body, "sword", 1)
    _, dressed = find_art(directory, captures, body, "native-witness", 1)
    body_art, _ = find_art(directory, captures, body, "sword", 0)
    blade = pixels(sword)[..., 3] >= 128
    skin = pixels(body_art)[..., 3] >= 128
    x, y = joints["leftPalm"]
    grip_y = round(DENSITY * y)
    occupied_y, occupied_x = np.nonzero(blade)
    top, bottom = int(occupied_y.min()), int(occupied_y.max())
    tip_up = grip_y-top > bottom-grip_y
    blade_span = min(round((grip_y - top) * .70), grip_y - top - 4*DENSITY)
    angle = None
    if tip_up and blade_span >= 6*DENSITY:
        yc, xc = [], []
        for index in range(top+2*DENSITY, top+blade_span):
            hits = np.flatnonzero(blade[index])
            if hits.size:
                yc.append(index)
                xc.append(float(np.median(hits)))
        if len(yc) >= 4:
            # Positive x as y increases means the blade leans to the left.
            angle = round(degrees(atan(np.polyfit(yc, xc, 1)[0])), 3)
    near = crop_slices((x-6, y-6, x+6, y+6))
    return {"isolatedSha256": signature, "equippedSha256": dressed,
            "sameWhenDressed": signature == dressed,
            "bounds": [float(v) / DENSITY for v in (occupied_x.min(), top, occupied_x.max()+1, bottom+1)],
            "direction": "tip-up" if tip_up else "tip-down",
            "logicalPixelsAboveGrip": (grip_y-top)/DENSITY, "logicalPixelsBelowGrip": (bottom-grip_y)/DENSITY,
            "bladeTipLeanLeftDegrees": angle, "handOverlapPixels4x": int((blade[near] & skin[near]).sum())}


def cuff_samples(boot, skin, pants, ankle_x, collar_x):
    left, right = [round(DENSITY * v) for v in (ankle_x-16, ankle_x+16)]
    solid = boot >= 128
    top = 171*DENSITY + int(np.nonzero(solid[171*DENSITY:200*DENSITY, left:right])[0].min())
    start, end = max(174*DENSITY, top-DENSITY), min(198*DENSITY, top+7*DENSITY)
    recesses = {"bare":0,"trousers":0}
    contacts = {"bare":0,"trousers":0}
    row_samples = []
    for y in range(start, end):
        tags = np.flatnonzero(solid[y, left:right])+left
        if not len(tags):
            continue
        inside = slice(tags[0]+1,tags[-1])
        aperture = boot[y, inside] <= 16
        leg = skin[y, inside] >= 128
        trousers = pants[y, inside] >= 128
        bare_void = int((leg & aperture).sum())
        pants_void = int((trousers & aperture).sum())
        recesses["bare"] += bare_void
        recesses["trousers"] += pants_void
        contacts["bare"] += int((skin[y, tags] >= 128).sum())
        contacts["trousers"] += int((pants[y, tags] >= 128).sum())
        row_samples.append({"y":y/DENSITY,"outer":[int(tags[0])/DENSITY,int(tags[-1])/DENSITY],
                            "bareRecessPixels4x":bare_void,"trouserRecessPixels4x":pants_void})
    opening = crop_slices((collar_x-4,183,collar_x+4,186))
    is_open = boot[opening] <= 16
    center = crop_slices((collar_x-.7,183,collar_x+.7,189))
    lip_rows = np.flatnonzero(np.mean(solid[center],axis=1) >= .5)
    closure = crop_slices((ankle_x-16,187,ankle_x+16,191))
    return {"cuffTop":top/DENSITY,"coveredPixels4x":contacts,"recessPixels4x":recesses,"rows":row_samples,
            "axisX":collar_x,"lipY":183+int(lip_rows[0])/DENSITY if lip_rows.size else None,
            "openingAtCuff4x":{"bare":int(((skin[opening]>=128)&is_open).sum()),
                               "trousers":int(((pants[opening]>=128)&is_open).sum())},
            "trousersOutsideCuff4x":int(((pants[closure]>=128)&~solid[closure]).sum())}


def footwear(directory, captures, body, joints):
    art, index = find_art(directory, captures, body, "boots", 3)
    _, worn = find_art(directory, captures, body, "boots-over-pants", 3)
    _, dressed = find_art(directory, captures, body, "native-witness", 3)
    base, _ = find_art(directory, captures, body, "boots", 0)
    leg_art, _ = find_art(directory, captures, body, "boots-over-pants", 4)
    boot = pixels(art)[..., 3]
    skin = pixels(base)[..., 3]
    pants = pixels(leg_art)[..., 3]
    left, right = (cuff_samples(boot, skin, pants, joints[side+"Ankle"][0], axis)
                   for side,axis in zip(("left","right"),CUFF_AXES[body],strict=True))
    lip_delta = None if left["lipY"] is None or right["lipY"] is None else abs(left["lipY"]-right["lipY"])
    return {"sameWithOrWithoutTrousers":index == worn == dressed,"left":left,"right":right,
            "leftRightTopDelta":abs(left["cuffTop"]-right["cuffTop"]),"leftRightLipDelta":lip_delta}


def views(directory, captures, output):
    layout = run_path(str(HERE / "human-paperdoll-fit-review.py"))
    grid, open_plate = layout["grid"], layout["open_plate"]
    labels = (("classicBefore", "Classic"), ("before", "Originals przed"), ("after", "Originals po"))
    names = {400:"Mężczyzna",401:"Kobieta"}
    combat = [(f"{names[body]} · {label}", open_plate(find_art(directory,captures[key],body,"native-witness",dye="dyed")[0],
                                                      WEAPON_VIEW,scale=2))
              for body in FIGURES for key,label in labels]
    grid(combat, 3, ((WEAPON_VIEW[2]-WEAPON_VIEW[0])*2,(WEAPON_VIEW[3]-WEAPON_VIEW[1])*2)).save(output / "held-weapons-same-scale.png")
    suffixes = (("boots", "same buty"), ("boots-over-pants", "ze spodniami"))
    cuffs = [(f"{names[body]} · {suffix} · {label}", open_plate(find_art(directory,captures[key],body,variant)[0],CUFF_VIEW))
             for body in FIGURES for variant,suffix in suffixes for key,label in labels]
    grid(cuffs, 3, ((CUFF_VIEW[2]-CUFF_VIEW[0])*4,(CUFF_VIEW[3]-CUFF_VIEW[1])*4)).save(output / "boot-collars-at-4x.png")


def check(contacts):
    for body, record in contacts["after"].items():
        weapon, cuffs = record["weapon"], record["boots"]
        if not weapon["sameWhenDressed"] or not cuffs["sameWithOrWithoutTrousers"]:
            raise ValueError(f"{body}: equipment changed its placement with the outfit")
        if weapon["logicalPixelsAboveGrip"] < 65 or weapon["bladeTipLeanLeftDegrees"] is None \
                or not 4 <= weapon["bladeTipLeanLeftDegrees"] <= 8 or not weapon["handOverlapPixels4x"]:
            raise ValueError(f"{body}: longsword is not upright at its grip: {weapon}")
        delta = cuffs["leftRightLipDelta"]
        if not record["bootIdenticalBelowCuff"] or delta is None or delta > .25:
            raise ValueError(f"{body}: boots changed below y191 or no longer share aligned cuff lips")
        if any(not count for side in ("left", "right") for count in cuffs[side]["coveredPixels4x"].values()):
            raise ValueError(f"{body}: boot collar is disconnected from the leg or the trouser cuff")
        for side in ("left","right"):
            if min(cuffs[side]["openingAtCuff4x"].values()) < 300 or cuffs[side]["trousersOutsideCuff4x"]:
                raise ValueError(f"{body}: {side} boot collar no longer opens around the leg and closes over the cuff")


def main():
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--captures", type=Path, required=True)
    cli.add_argument("--out", type=Path, required=True)
    cli.add_argument("--check", action="store_true", help="Require the finished upright weapon and boot contacts")
    args = cli.parse_args()
    report = load_json(args.captures / "human-fit-review.json")
    expected = {"origin":[8,19],"size":list(PANEL),"density":DENSITY}
    if report.get("mode") != "held-boots" or report["panel"] != expected:
        raise ValueError("Capture with --held-boots at the fixed 4× origin first")
    spec = load_json(JOINTS)
    points = {body:dict(zip(spec["order"],spec["wearers"][str(body)]["joints"],strict=True)) for body in FIGURES}
    geometry = {}
    for key in ("classicBefore", "before", "after"):
        capture = report[key]
        geometry[key] = {body:{"weapon":weapon_contact(args.captures,capture,body,points[body]),
                               "boots":footwear(args.captures,capture,body,points[body])} for body in FIGURES}
    for body in FIGURES:
        base, cand = (pixels(find_art(args.captures,report[key],body,"boots",3)[0]) for key in ("before", "after"))
        unchanged = np.array_equal(base[191*DENSITY:], cand[191*DENSITY:])
        geometry["after"][body]["bootIdenticalBelowCuff"] = unchanged
    args.out.mkdir(parents=True, exist_ok=True)
    views(args.captures, report, args.out)
    (args.out / "held-and-boot-geometry.json").write_text(json.dumps({"panel":expected,
        "measurementAnchors":"Originals frontal body joints and boot cuff centers",**geometry},indent=2)+"\n",encoding="utf-8")
    if args.check:
        check(geometry)
    print(args.out / "held-and-boot-geometry.json")


if __name__ == "__main__":
    main()
