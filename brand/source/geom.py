"""Hengtai Raytech logo geometry, rebuilt as vectors.

Coordinates are in the units of the original 142 x 114 px logo so the
rebuild can be overlaid on it and checked.
"""
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union
from shapely import affinity

CX = 71.5          # vertical axis
SLOPE = 0.72       # roof slope (dy/dx), shared by every diagonal
GAP = 1.5          # width of the white cuts

APEX = (CX, 3.0)


def roof_x(y, offset=0.0):
    """x of the outer roof line on the left side at height y."""
    return CX - (y - APEX[1]) / SLOPE + offset


def mirror(geom):
    return affinity.scale(geom, xfact=-1, yfact=1, origin=(CX, 0))


def both(geom):
    return unary_union([geom, mirror(geom)])


def cut(geom, *lines, width=GAP):
    cuts = unary_union([LineString(l).buffer(width / 2, cap_style=2) for l in lines])
    return geom.difference(cuts)


def top_mark():
    """Roof chevron: dark upper core, light lower core, wings and base bars.
    Returns dict of name -> geometry (both halves)."""
    A = (roof_x(12.6), 12.6)          # where the dark kite meets the roof
    C = (CX, 21.0)                    # the cuts meet on the axis
    J = C
    # K lies on the inner roof line; the inner line is parallel to the outer
    inner_off = 18.6                  # horizontal thickness of the wings
    K_y = 27.6
    K = (roof_x(K_y, inner_off), K_y)
    B = (CX, K_y + (CX - K[0]) * SLOPE)  # bottom of light core on the axis
    y_bar_top, y_bar_bot = 35.0, 39.6

    dark = Polygon([APEX, A, C])
    light = Polygon([C, B, K])
    wing = Polygon([A, J, K,
                    (roof_x(y_bar_top, inner_off), y_bar_top),
                    (roof_x(y_bar_top), y_bar_top)])
    bar = Polygon([(roof_x(y_bar_top), y_bar_top),
                   (roof_x(y_bar_top, inner_off), y_bar_top),
                   (roof_x(y_bar_bot, inner_off), y_bar_bot),
                   (roof_x(y_bar_bot), y_bar_bot)])

    lines = [((CX, 0), (CX, 45)), (A, C), (C, K),
             ((0, y_bar_top + .4), (roof_x(y_bar_top, inner_off) + 1.5, y_bar_top + .4))]
    parts = {}
    for name, g in (("dark", dark), ("light", light), ("wing", wing), ("bar", bar)):
        parts[name] = both(cut(g, *lines))
    return parts


def bottom_mark():
    """Inverted chevron with a split inverted triangle inside."""
    y0 = 96.8
    tip = (CX, 112.0)
    half = (tip[1] - y0) / SLOPE           # half width at the top
    arm = 8.6                              # horizontal thickness of the V arms
    outer = Polygon([(CX - half, y0), tip, (CX + half, y0)])
    inner_tip_y = tip[1] - arm * SLOPE
    inner = Polygon([(CX - half + arm, y0), (CX, inner_tip_y), (CX + half - arm, y0)])
    v = outer.difference(inner)
    # inner triangle, set in from the V by one gap
    t_top = y0
    t_tip = inner_tip_y - GAP * 1.25
    t_half = (t_tip - t_top) / SLOPE
    tri = Polygon([(CX - t_half, t_top), (CX, t_tip), (CX + t_half, t_top)])
    tri = cut(tri, ((CX, 90), (CX, 115)))
    return {"chev": v, "chevtri": tri}


if __name__ == "__main__":
    t = top_mark(); b = bottom_mark()
    for k, g in {**t, **b}.items():
        print(k, [round(v, 1) for v in g.bounds], round(g.area, 1))
