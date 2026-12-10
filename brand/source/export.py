"""Export the Hengtai Raytech logo kit.

    HRT_FONTS=/path/to/fonts python3 export.py ../logo

The fonts folder needs NotoSansSC[wght].ttf and Oswald[wght].ttf
(both SIL Open Font License, from Google Fonts). They are only used to
outline the lettering; the exported files contain no live text.
"""
import os, sys, io
import cairosvg
from PIL import Image

import logo

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "../logo")

# Brand rule: the logo is only used in its stacked (square) form, in three
# versions: full colour (main), blue and white.
LOCKUPS = {
    "primary": (logo.primary, [600, 1200, 2400]),
}
COLOURWAYS = ["fullcolour", "blue", "white"]


def write(path, data, mode="w"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f:
        f.write(data)


def main():
    for lockup, (fn, widths) in LOCKUPS.items():
        for cw in COLOURWAYS:
            svg = fn(cw)
            base = f"hengtai-raytech-{lockup}-{cw}"
            write(f"{OUT}/{lockup}/svg/{base}.svg", svg)
            write(f"{OUT}/{lockup}/pdf/{base}.pdf", cairosvg.svg2pdf(bytestring=svg.encode()), "wb")
            for w in widths:
                write(f"{OUT}/{lockup}/png/{base}-{w}w.png",
                      cairosvg.svg2png(bytestring=svg.encode(), output_width=w), "wb")
    icons()
    misuse_examples()


def on_square(svg, size, bg, inset):
    """Centre a mark on a square background; inset is the margin fraction."""
    inner = int(size * (1 - 2 * inset))
    png = cairosvg.svg2png(bytestring=svg.encode(), output_width=inner)
    mark = Image.open(io.BytesIO(png)).convert("RGBA")
    if mark.height > inner:
        mark = mark.resize((int(mark.width * inner / mark.height), inner), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), bg)
    canvas.alpha_composite(mark, ((size - mark.width) // 2, (size - mark.height) // 2))
    return canvas


def icons():
    d = f"{OUT}/icons"
    os.makedirs(d, exist_ok=True)
    blue = (3, 104, 200, 255)
    navy = (5, 18, 48, 255)
    white = (255, 255, 255, 255)
    white_logo = logo.primary("white")
    # app icons: white logo on Hengtai Blue (the full logo is unreadable below 180 px)
    for s in (180, 192, 512, 1024):
        on_square(white_logo, s, blue, 0.14).save(f"{d}/app-icon-blue-{s}.png")
    # social avatars (circle-safe: logo kept inside the central 60%)
    on_square(logo.primary("fullcolour"), 1000, white, 0.21).save(f"{d}/social-avatar-white-1000.png")
    on_square(white_logo, 1000, navy, 0.21).save(f"{d}/social-avatar-navy-1000.png")
    on_square(white_logo, 1000, blue, 0.21).save(f"{d}/social-avatar-blue-1000.png")


def misuse_examples():
    """Illustrations for the guide's misuse page only. Not part of the kit."""
    d = os.path.join(os.path.dirname(__file__), "misuse")
    write(f"{d}/side-by-side.svg", logo.horizontal("navy"))
    write(f"{d}/icon-alone.svg", logo.symbol("navy"))
    # full-colour icon with the names wrongly recoloured in Ray Sky
    write(f"{d}/text-recoloured.svg",
          logo.primary("fullcolour").replace(f'fill="{logo.PALETTE["navy"]}"', f'fill="{logo.PALETTE["sky"]}"'))


if __name__ == "__main__":
    main()
