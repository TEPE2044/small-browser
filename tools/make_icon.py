"""Generate the Small Browser app icon.

Design: a rounded-square in the app's own dark background (#1a1a2e → #2d2d50)
with the rose accent bar (#e94560) along the top, matching the tab bar in the
UI, and a white globe in the middle.

Small sizes matter here: this icon is used at 16x16 in the system tray, where
fine line work collapses into noise. So the artwork is split by size:

  - 16/24px  -> solid globe with just the equator cut out (reads clearly)
  - 32px+    -> solid globe with equator + meridian (looks like a planet)

Everything is drawn at 4x supersampling and downsampled, and the ICO stores a
separate bitmap per size via Pillow's append_images.

Requires Pillow. Run from anywhere: python tools/make_icon.py
Outputs icon.png and icon.ico into the project root.
"""

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 1024
ROOT = Path(__file__).resolve().parent.parent

BG_TOP = (26, 26, 46)      # #1a1a2e
BG_BOTTOM = (45, 45, 80)   # #2d2d50
ACCENT = (233, 69, 96)     # #e94560
GLOBE = (245, 247, 251)
CARVE = (33, 33, 60)

CX = SIZE // 2
CY = int(SIZE * 0.605)


def body():
    """Rounded gradient plate with the rose bar, plus its alpha mask."""
    radius = int(SIZE * 0.22)

    strip = Image.new("RGB", (1, SIZE))
    for y in range(SIZE):
        t = y / (SIZE - 1)
        strip.putpixel(
            (0, y),
            tuple(round(BG_TOP[i] + (BG_BOTTOM[i] - BG_TOP[i]) * t) for i in range(3)),
        )
    plate = strip.resize((SIZE, SIZE), Image.NEAREST).convert("RGBA")

    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, SIZE - 1, SIZE - 1], radius=radius, fill=255
    )

    bar = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(bar).rectangle([0, 0, SIZE - 1, int(SIZE * 0.20)], fill=ACCENT)
    bar.putalpha(
        Image.composite(bar.getchannel("A"), Image.new("L", (SIZE, SIZE), 0), mask)
    )

    return Image.alpha_composite(plate, bar), mask


def globe(detail):
    """detail=True adds the meridian; used from 32px up."""
    icon, mask = body()
    draw = ImageDraw.Draw(icon)

    r = int(SIZE * 0.275)
    lw = int(SIZE * (0.068 if detail else 0.075))

    draw.ellipse([CX - r, CY - r, CX + r, CY + r], fill=GLOBE)
    draw.line([CX - r, CY, CX + r, CY], fill=CARVE, width=lw)

    if detail:
        draw.ellipse(
            [CX - int(r * 0.52), CY - r, CX + int(r * 0.52), CY + r],
            outline=CARVE,
            width=lw,
        )

    icon.putalpha(mask)
    return icon


def main():
    detailed = globe(detail=True)
    simple = globe(detail=False)

    detailed.resize((512, 512), Image.LANCZOS).save(ROOT / "icon.png")

    small = [(16, 16), (24, 24)]
    large = [(32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]

    frames = [simple.resize(s, Image.LANCZOS) for s in small]
    frames += [detailed.resize(s, Image.LANCZOS) for s in large]

    detailed.save(ROOT / "icon.ico", format="ICO", append_images=frames)

    with Image.open(ROOT / "icon.ico") as im:
        print("icon.png + icon.ico written; ico sizes:", sorted(im.ico.sizes()))


if __name__ == "__main__":
    main()
