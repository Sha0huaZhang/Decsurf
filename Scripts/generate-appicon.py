#!/usr/bin/env python3
"""Regenerate the Decsurf app icon as a macOS-style rounded square (squircle).

Usage:
    python3 Scripts/generate-appicon.py [source-image]

Writes:
    images/Decsurf-icon-1024.png   squircle master (README logo)
    build/icon.icns                macOS app icon for electron-builder
    build/icon.ico                 Windows app icon for electron-builder
    build/icon.png                 1024 master for Linux
    public/favicon.png             64px browser favicon
    ios/Decsurf/Assets.xcassets/AppIcon.appiconset/icon-1024.png  iOS 图标（不透明）

The source artwork is letterboxed inside Apple's app icon grid -- an 824x824
rounded square centred on a 1024x1024 canvas -- and composited over an opaque
white plate. Everything outside the rounded square stays transparent, which is
what macOS expects: the system adds the drop shadow and the masking itself.

Requires Pillow:  python3 -m pip install pillow
"""
import argparse
import os
import shutil
import subprocess

from PIL import Image, ImageChops

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SOURCE = os.path.join(REPO_ROOT, "images", "Decsurf-logo.png")
README_ICON = os.path.join(REPO_ROOT, "images", "Decsurf-icon-1024.png")
BUILD_DIR = os.path.join(REPO_ROOT, "build")
FAVICON = os.path.join(REPO_ROOT, "public", "favicon.png")
ICO = os.path.join(BUILD_DIR, "icon.ico")
ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
IOS_ICON = os.path.join(
    REPO_ROOT, "ios", "Decsurf", "Assets.xcassets", "AppIcon.appiconset", "icon-1024.png"
)
IOS_ICON_INSET = 0.70     # 图案占方底的比例，四周留白符合 iOS 图标网格

MASTER = 1024             # master canvas size
TILE = 824                # Apple's macOS icon grid: side of the rounded square
INNER = 0.84              # artwork's share of the tile, leaving breathing room inside it
SQUIRCLE_N = 5            # superellipse exponent (Apple-like continuous corners)
SUPERSAMPLE = 8           # supersampling factor for the corner mask
PLATE = (255, 255, 255)   # fill behind the artwork

# macOS .iconset members: (file name, pixel size)
ICONSET = {
    "icon_16x16.png": 16, "icon_16x16@2x.png": 32,
    "icon_32x32.png": 32, "icon_32x32@2x.png": 64,
    "icon_128x128.png": 128, "icon_128x128@2x.png": 256,
    "icon_256x256.png": 256, "icon_256x256@2x.png": 512,
    "icon_512x512.png": 512, "icon_512x512@2x.png": 1024,
}


def squircle_mask(side):
    """Anti-aliased alpha mask of a superellipse with the given side length."""
    big = side * SUPERSAMPLE
    half = big / 2.0
    mask = Image.new("L", (big, big), 0)
    for y in range(big):
        dy = abs(y + 0.5 - half) / half
        if dy >= 1.0:
            continue
        span = half * (1.0 - dy ** SQUIRCLE_N) ** (1.0 / SQUIRCLE_N)
        x0 = max(0, min(big, int(round(half - span))))
        x1 = max(0, min(big, int(round(half + span))))
        if x1 > x0:
            mask.paste(255, (x0, y, x1, y + 1))
    return mask.resize((side, side), Image.LANCZOS)


def premultiplied_resize(img, size):
    """Resize RGBA by scaling premultiplied colour, so edges do not darken."""
    r, g, b, a = img.split()
    channels = [
        ImageChops.multiply(c, a).resize((size, size), Image.LANCZOS) for c in (r, g, b)
    ]
    alpha = a.resize((size, size), Image.LANCZOS)

    alpha_px = alpha.load()
    src_px = [c.load() for c in channels]
    dst = [Image.new("L", (size, size), 0) for _ in range(3)]
    dst_px = [d.load() for d in dst]

    for y in range(size):
        for x in range(size):
            av = alpha_px[x, y]
            if av == 0:
                continue
            if av == 255:
                for i in range(3):
                    dst_px[i][x, y] = src_px[i][x, y]
                continue
            for i in range(3):
                value = src_px[i][x, y] * 255 // av
                dst_px[i][x, y] = 255 if value > 255 else value

    return Image.merge("RGBA", (dst[0], dst[1], dst[2], alpha))


def build_master(source):
    art = Image.open(source).convert("RGBA")

    bbox = art.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox is None:
        raise SystemExit(f"{source}: image is fully transparent")
    art = art.crop(bbox)

    box = round(TILE * INNER)
    scale = min(box / art.width, box / art.height)
    art = art.resize(
        (max(1, round(art.width * scale)), max(1, round(art.height * scale))),
        Image.LANCZOS,
    )

    plate = Image.new("RGBA", (TILE, TILE), PLATE + (255,))
    plate.alpha_composite(art, ((TILE - art.width) // 2, (TILE - art.height) // 2))

    offset = (MASTER - TILE) // 2
    canvas = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    canvas.paste(plate, (offset, offset))

    mask = Image.new("L", (MASTER, MASTER), 0)
    mask.paste(squircle_mask(TILE), (offset, offset))
    canvas.putalpha(ImageChops.multiply(canvas.getchannel("A"), mask))
    return canvas


def write_icns(master):
    iconset = os.path.join(BUILD_DIR, "icon.iconset")
    if os.path.isdir(iconset):
        shutil.rmtree(iconset)
    os.makedirs(iconset)
    for name, size in ICONSET.items():
        image = master if size == MASTER else premultiplied_resize(master, size)
        image.save(os.path.join(iconset, name))
    subprocess.run(
        ["iconutil", "-c", "icns", iconset, "-o", os.path.join(BUILD_DIR, "icon.icns")],
        check=True,
    )
    shutil.rmtree(iconset)


def build_ios_icon(source):
    """iOS 图标不允许透明通道：白底满幅，圆角由系统遮罩裁。"""
    art = Image.open(source).convert("RGBA")
    bbox = art.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox is None:
        raise SystemExit(f"{source}: image is fully transparent")
    art = art.crop(bbox)
    box = round(MASTER * IOS_ICON_INSET)
    scale = min(box / art.width, box / art.height)
    art = art.resize(
        (max(1, round(art.width * scale)), max(1, round(art.height * scale))),
        Image.LANCZOS,
    )
    canvas = Image.new("RGBA", (MASTER, MASTER), PLATE + (255,))
    canvas.alpha_composite(art, ((MASTER - art.width) // 2, (MASTER - art.height) // 2))
    return canvas.convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", default=DEFAULT_SOURCE,
                        help="artwork to turn into an app icon")
    args = parser.parse_args()

    os.makedirs(BUILD_DIR, exist_ok=True)
    master = build_master(args.source)

    master.save(README_ICON)
    print(f"{README_ICON}: {MASTER}x{MASTER}")
    master.save(os.path.join(BUILD_DIR, "icon.png"))
    print(f"{os.path.join(BUILD_DIR, 'icon.png')}: {MASTER}x{MASTER}")
    write_icns(master)
    print(f"{os.path.join(BUILD_DIR, 'icon.icns')}: iconset generated")

    premultiplied_resize(master, 256).save(ICO, sizes=ICO_SIZES)
    print(f"{ICO}: {'/'.join(str(s[0]) for s in ICO_SIZES)}")

    premultiplied_resize(master, 64).save(FAVICON)
    print(f"{FAVICON}: 64x64")

    build_ios_icon(args.source).save(IOS_ICON)
    print(f"{IOS_ICON}: {MASTER}x{MASTER}")


if __name__ == "__main__":
    main()
