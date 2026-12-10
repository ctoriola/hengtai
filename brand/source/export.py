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

LOCKUPS = {
    "primary": (logo.primary, [600, 1200, 2400]),
    "horizontal": (logo.horizontal, [800, 1600, 3200]),
    "symbol": (logo.symbol, [256, 512, 1024]),
}
COLOURWAYS = ["fullcolour", "fullcolour-reversed", "navy", "blue", "black", "white"]


def write(path, data, mode="w"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f:
        f.write(data)


def main():
    for lockup, (fn, widths) in LOCKUPS.items():
        for cw in COLOURWAYS:
            if lockup == "symbol" and cw == "fullcolour-reversed":
                continue  # the symbol has no lettering, so it is the same as full colour
            svg = fn(cw)
            base = f"hengtai-raytech-{lockup}-{cw}"
            write(f"{OUT}/{lockup}/svg/{base}.svg", svg)
            write(f"{OUT}/{lockup}/pdf/{base}.pdf", cairosvg.svg2pdf(bytestring=svg.encode()), "wb")
            for w in widths:
                write(f"{OUT}/{lockup}/png/{base}-{w}w.png",
                      cairosvg.svg2png(bytestring=svg.encode(), output_width=w), "wb")
    icons()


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
    blue = (3, 104, 200, 255)
    navy = (5, 18, 48, 255)
    white = (255, 255, 255, 255)
    white_sym = logo.symbol("white")
    os.makedirs(d, exist_ok=True)
    for s in (32, 180, 192, 512, 1024):
        on_square(white_sym, s, blue, 0.16 if s > 32 else 0.08).save(f"{d}/app-icon-blue-{s}.png")
    # social avatars (circle-safe: mark kept inside the central 70%)
    on_square(logo.primary("fullcolour"), 1000, white, 0.2).save(f"{d}/social-avatar-white-1000.png")
    on_square(logo.primary("fullcolour-reversed"), 1000, navy, 0.2).save(f"{d}/social-avatar-navy-1000.png")
    # SVG app icon
    sym = logo.symbol("white")
    vb = [float(v) for v in sym.split('viewBox="')[1].split('"')[0].split()]
    body = sym.split("</title>")[1].replace("</svg>\n", "")
    side = max(vb[2], vb[3]) / 0.68
    x0 = vb[0] + vb[2] / 2 - side / 2
    y0 = vb[1] + vb[3] / 2 - side / 2
    write(f"{d}/app-icon-blue.svg",
          f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.2f} {y0:.2f} {side:.2f} {side:.2f}">'
          f'<title>Hengtai Raytech</title><rect x="{x0:.2f}" y="{y0:.2f}" width="{side:.2f}" height="{side:.2f}" fill="#0368C8"/>'
          f'{body}</svg>\n')


if __name__ == "__main__":
    main()
