"""Build the Hengtai Raytech logo SVGs (all text outlined)."""
import functools, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from shapely.geometry import Polygon, MultiPolygon

import geom

FONTS = os.environ.get("HRT_FONTS", os.path.join(os.path.dirname(__file__), "fonts"))

PALETTE = {
    "blue": "#0368C8",    # Hengtai Blue: dark core
    "sky": "#0496E2",     # Ray Sky: light pieces
    "navy": "#004696",    # Wordmark Navy
    "ink": "#051230",
}


@functools.lru_cache(None)
def font(name, wght):
    path = {"sc": "NotoSansSC[wght].ttf", "latin": "Oswald[wght].ttf"}[name]
    cache = f"{FONTS}/{name}-{wght}.ttf"
    if os.path.exists(cache):
        return TTFont(cache)
    f = TTFont(f"{FONTS}/{path}")
    f = instantiateVariableFont(f, {"wght": wght})
    f.save(cache)
    return TTFont(cache)


def text_path(fname, wght, text, tracking=0.0):
    """Return (svg path d at 1 unit per em, ink bounds) with y pointing down."""
    f = font(fname, wght)
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    hmtx = f["hmtx"]
    pen = SVGPathPen(gs)
    bp = BoundsPen(gs)
    x = 0.0
    for ch in text:
        gn = cmap[ord(ch)]
        t = (1 / upm, 0, 0, -1 / upm, x, 0)
        gs[gn].draw(TransformPen(pen, t))
        gs[gn].draw(TransformPen(bp, t))
        x += hmtx[gn][0] / upm + tracking
    return pen.getCommands(), bp.bounds


def fit(d, bounds, x0, y0, x1, y1, keep_aspect=False):
    """Transform string that maps ink bounds onto the target box."""
    bx0, by0, bx1, by1 = bounds
    sx = (x1 - x0) / (bx1 - bx0)
    sy = (y1 - y0) / (by1 - by0)
    if keep_aspect:
        sy = sx
    tx = x0 - bx0 * sx
    ty = y0 - by0 * sy
    return f'<path transform="matrix({sx:.5f} 0 0 {sy:.5f} {tx:.4f} {ty:.4f})" d="{d}"/>'


def poly_d(g):
    polys = g.geoms if isinstance(g, MultiPolygon) else [g]
    out = []
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.coords)[:-1]
            out.append("M" + " L".join(f"{x:.3f} {y:.3f}" for x, y in pts) + " Z")
    return " ".join(out)


# ---------- colourways ----------
# each maps a part to a fill; 'grad' means the wing gradient
COLOURWAYS = {
    "fullcolour": dict(dark=PALETTE["blue"], light=PALETTE["sky"], wing="grad",
                       bar=PALETTE["sky"], chev="grad", chevtri=PALETTE["sky"],
                       text=PALETTE["navy"]),
    "fullcolour-reversed": dict(dark=PALETTE["blue"], light=PALETTE["sky"], wing="grad",
                       bar=PALETTE["sky"], chev="grad", chevtri=PALETTE["sky"],
                       text="#FFFFFF"),
    "navy": {k: PALETTE["navy"] for k in ("dark", "light", "wing", "bar", "chev", "chevtri", "text")},
    "blue": {k: PALETTE["blue"] for k in ("dark", "light", "wing", "bar", "chev", "chevtri", "text")},
    "black": {k: "#000000" for k in ("dark", "light", "wing", "bar", "chev", "chevtri", "text")},
    "white": {k: "#FFFFFF" for k in ("dark", "light", "wing", "bar", "chev", "chevtri", "text")},
}

GRAD = (f'<linearGradient id="wingGrad" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="38">'
        f'<stop offset="0" stop-color="{PALETTE["blue"]}"/>'
        f'<stop offset="1" stop-color="{PALETTE["sky"]}"/></linearGradient>'
        f'<linearGradient id="chevGrad" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{PALETTE["sky"]}"/>'
        f'<stop offset="1" stop-color="{PALETTE["blue"]}"/></linearGradient>')


def mark_paths(cw, parts):
    out = []
    for name, g in parts.items():
        fill = cw[name]
        if fill == "grad":
            fill = "url(#chevGrad)" if name == "chev" else "url(#wingGrad)"
        out.append(f'<path fill="{fill}" d="{poly_d(g)}"/>')
    return out


def text_block_zh():
    d, b = text_path("sc", 700, "恒泰睿科", tracking=0.06)
    return d, b


def text_block_en(tracking=0.035):
    d, b = text_path("latin", 500, "HENGTAI RAYTECH", tracking=tracking)
    return d, b


def svg(viewbox, body, title, grad=False):
    defs = f"<defs>{GRAD}</defs>" if grad else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" role="img" aria-label="{title}">'
            f'<title>{title}</title>{defs}{"".join(body)}</svg>\n')


def primary(cw_name, pad=0.0):
    """Stacked lockup, as on the original logo."""
    cw = COLOURWAYS[cw_name]
    parts = {**geom.top_mark(), **geom.bottom_mark()}
    body = mark_paths(cw, parts)
    zd, zb = text_block_zh()
    body.append(f'<g fill="{cw["text"]}">' + fit(zd, zb, 3.4, 45.2, 140.4, 74.4) + "</g>")
    ed, eb = text_block_en()
    body.append(f'<g fill="{cw["text"]}">' + fit(ed, eb, 6.2, 79.2, 137.2, 90.6) + "</g>")
    x0, y0, x1, y1 = 3.4 - pad, 3.0 - pad, 140.4 + pad, 112.0 + pad
    vb = f"{x0:.2f} {y0:.2f} {x1 - x0:.2f} {y1 - y0:.2f}"
    return svg(vb, body, "Hengtai Raytech", grad=(cw["wing"] == "grad"))


def symbol(cw_name, pad=0.0):
    """Roof mark and chevron only, pulled together."""
    cw = COLOURWAYS[cw_name]
    top = geom.top_mark()
    from shapely import affinity
    bot = {k: affinity.translate(v, 0, -(96.8 - 39.6) + 4.2) for k, v in geom.bottom_mark().items()}
    body = mark_paths(cw, {**top, **bot})
    allg = [*top.values(), *bot.values()]
    from shapely.ops import unary_union
    x0, y0, x1, y1 = unary_union(allg).bounds
    x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
    return svg(f"{x0:.2f} {y0:.2f} {x1 - x0:.2f} {y1 - y0:.2f}", body,
               "Hengtai Raytech symbol", grad=(cw["wing"] == "grad"))


def horizontal(cw_name, pad=0.0):
    """Symbol left, Chinese and English names right."""
    cw = COLOURWAYS[cw_name]
    from shapely import affinity
    from shapely.ops import unary_union
    top = geom.top_mark()
    bot = {k: affinity.translate(v, 0, -(96.8 - 39.6) + 4.2) for k, v in geom.bottom_mark().items()}
    parts = {**top, **bot}
    mx0, my0, mx1, my1 = unary_union(list(parts.values())).bounds
    body = mark_paths(cw, parts)
    h = my1 - my0
    gx = mx1 + 10.0                       # gap between symbol and names
    zd, zb = text_block_zh()
    ed, eb = text_block_en()
    # Chinese line at 48% of the mark height, English line below it at the
    # same width, the pair centred vertically on the mark
    zh_h = h * 0.48
    zw = (zb[2] - zb[0]) / (zb[3] - zb[1]) * zh_h
    en_h = zw / 131.0 * 11.4              # same aspect as on the primary logo
    gap = zh_h * 0.20
    ty = my0 + (h - (zh_h + gap + en_h)) / 2
    body.append(f'<g fill="{cw["text"]}">' + fit(zd, zb, gx, ty, gx + zw, ty + zh_h) + "</g>")
    body.append(f'<g fill="{cw["text"]}">' + fit(ed, eb, gx, ty + zh_h + gap, gx + zw, ty + zh_h + gap + en_h) + "</g>")
    x0, y0, x1, y1 = mx0 - pad, my0 - pad, gx + zw + pad, my1 + pad
    return svg(f"{x0:.2f} {y0:.2f} {x1 - x0:.2f} {y1 - y0:.2f}", body,
               "Hengtai Raytech", grad=(cw["wing"] == "grad"))


if __name__ == "__main__":
    import sys
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    open(f"{out}/primary-fullcolour.svg", "w").write(primary("fullcolour"))
    open(f"{out}/symbol-fullcolour.svg", "w").write(symbol("fullcolour"))
    open(f"{out}/horizontal-fullcolour.svg", "w").write(horizontal("fullcolour"))
    open(f"{out}/primary-white.svg", "w").write(primary("white"))
