"""Write animation.html: the two-tone logo animation for social media.

    HRT_FONTS=fonts python3 animation.py

Story: the icon's facets slide in along the logo's shared diagonal and lock
together in Hengtai Blue (tone one). A Ray Sky scan line sweeps down and
turns the icon into its full two-tone colouring (tone two). The names wipe
in, the base chevron rises to close the square logo, and the tagline
follows. It always ends on the full-colour logo.
"""
import os
from shapely.geometry import MultiPolygon

import geom, logo

HERE = os.path.dirname(os.path.abspath(__file__))
PAL = logo.PALETTE


def pieces(parts):
    """Split each part into its separate polygons, tagged with side."""
    out = []
    for name, g in parts.items():
        polys = g.geoms if isinstance(g, MultiPolygon) else [g]
        for p in polys:
            side = "L" if p.centroid.x < geom.CX - 0.01 else "R"
            out.append((name, side, p))
    return out


THEMES = {
    # light: ends on the full-colour logo
    "light": dict(colourway="fullcolour", beam=PAL["sky"], bg="#EEF4FB", tag="#051230", url="#051230",
                  out="animation.html"),
    # navy: the second tone is white, so it ends on the white logo
    "navy": dict(colourway="white", beam="#4EA3F0", bg="#051230", tag="#EEF4FB", url="#4EA3F0",
                 out="animation-navy.html"),
    # satellite: the website's blue duotone satellite image under a navy wash
    "satellite": dict(colourway="white", beam="#4EA3F0", bg="#051230", tag="#EEF4FB", url="#4EA3F0",
                      image="../../assets/img/about-satellite.jpg", out="animation-satellite.html"),
}


def build(theme_name):
    theme = THEMES[theme_name]
    top = pieces(geom.top_mark())
    bot = geom.bottom_mark()
    final = logo.COLOURWAYS[theme["colourway"]]

    def fill_for(name):
        f = final[name]
        if f == "grad":
            return "url(#chevGrad)" if name.startswith("chev") else "url(#wingGrad)"
        return f

    flat, colour = [], []
    for i, (name, side, p) in enumerate(top):
        d = logo.poly_d(p)
        attrs = f'class="facet" data-role="{name}" data-side="{side}"'
        flat.append(f'<path {attrs} fill="{PAL["blue"]}" d="{d}"/>')
        colour.append(f'<path {attrs} fill="{fill_for(name)}" d="{d}"/>')

    zd, zb = logo.text_block_zh()
    ed, eb = logo.text_block_en()
    zh = logo.fit(zd, zb, 3.4, 45.2, 140.4, 74.4)
    en = logo.fit(ed, eb, 6.2, 79.2, 137.2, 90.6)

    svg = f'''<svg id="logo" xmlns="http://www.w3.org/2000/svg" viewBox="3.4 3 137 109" overflow="visible">
<defs>{logo.GRAD}
  <clipPath id="sweepClip"><rect id="sweepRect" x="-20" y="-20" width="190" height="0"/></clipPath>
  <clipPath id="zhClip"><rect id="zhRect" x="0" y="40" width="0" height="40"/></clipPath>
  <clipPath id="enClip"><rect id="enRect" x="71.5" y="76" width="0" height="18"/></clipPath>
  <filter id="glow" x="-10%" y="-300%" width="120%" height="700%"><feGaussianBlur stdDeviation="1.2"/></filter>
  <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="{theme["beam"]}" stop-opacity="0"/>
    <stop offset=".5" stop-color="{theme["beam"]}" stop-opacity="1"/>
    <stop offset="1" stop-color="{theme["beam"]}" stop-opacity="0"/>
  </linearGradient>
</defs>
<g id="flat">{"".join(flat)}</g>
<g id="colour" clip-path="url(#sweepClip)">{"".join(colour)}</g>
<g id="beamLine" opacity="0">
  <rect id="beamGlow" x="4" y="-1.6" width="135" height="4" fill="url(#beam)" opacity=".55" filter="url(#glow)"/>
  <rect x="4" y="-.7" width="135" height="1.4" fill="url(#beam)"/>
</g>
<g id="zh" fill="{final["text"]}" clip-path="url(#zhClip)">{zh}</g>
<g id="en" fill="{final["text"]}" clip-path="url(#enClip)">{en}</g>
<path id="chev" fill="{fill_for("chev")}" d="{logo.poly_d(bot["chev"])}"/>
<path id="chevtri" fill="{final["chevtri"]}" d="{logo.poly_d(bot["chevtri"])}"/>
</svg>'''

    html = open(os.path.join(HERE, "animation.template.html")).read()
    html = html.replace("<!--LOGO-->", svg)
    css = f":root {{ --bg: {theme['bg']}; --tag: {theme['tag']}; --url: {theme['url']}; }}"
    html = html.replace("/*THEME*/", css)
    if theme.get("image"):
        # after the template's rules, so it overrides their display: none
        html = html.replace("</style>", f"#bg {{ display: block; background-image: url('{theme['image']}'); }}\n#shade {{ display: block; }}\n</style>")
    with open(os.path.join(HERE, theme["out"]), "w") as f:
        f.write(html)
    print("wrote", theme["out"])


if __name__ == "__main__":
    for name in THEMES:
        build(name)
