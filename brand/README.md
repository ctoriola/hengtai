# Hengtai Raytech brand kit

- `Hengtai-Raytech-Brand-Guide.pdf`: brand guidelines, 15 pages, A4 landscape
- `Hengtai-Raytech-Logo-Kit.zip`: the `logo/` folder and the guide in one download
- `logo/`: the logo kit
  - `primary/`, `horizontal/`, `symbol/`: each as `svg/`, `pdf/` (vector, for print) and `png/` (transparent, three widths)
  - colourways: `fullcolour`, `fullcolour-reversed` (white lettering, for dark backgrounds), `navy`, `blue`, `black`, `white`
  - `icons/`: app icons (32 to 1024 px, plus SVG) and 1000 px social avatars
- `source/`: scripts that build the kit and the guide

## About the artwork

The only logo files were 142 × 114 px PNGs (`assets/img/logo/`), so the kit is a vector rebuild. The symbol was redrawn as geometry and checked against the original. The lettering is set in Noto Sans SC Bold (恒泰睿科) and Oswald Medium (HENGTAI RAYTECH), matched to the original's size and position and converted to outlines. If the company has the original artwork files, compare them with this kit before signage, vehicle livery or engraving.

## Colours

| Name | HEX | Use |
|---|---|---|
| Hengtai Blue | #0368C8 | Lead colour, logo core |
| Ray Sky | #0496E2 | Logo highlights |
| Wordmark Navy | #004696 | Logo lettering, one-colour logo |
| Deep Navy | #051230 | Text, dark bands |
| Signal Accent | #4EA3F0 | Text and lines on navy |
| Pale Blue | #B7CCE4 | Panels |
| Off-white | #EEF4FB | Page background |

## Rebuilding

Needs Python 3 with `fonttools shapely cairosvg pillow`, and Node with Playwright.

1. Put `NotoSansSC[wght].ttf` and `Oswald[wght].ttf` (Google Fonts, SIL Open Font License) in `source/fonts/`. That folder is git-ignored.
2. In `source/`, run `python3 export.py ../logo` to write the logo kit.
3. Run `node render_guide.js ../Hengtai-Raytech-Brand-Guide.pdf` to write the guide.

The website serves this folder at `/brand/`. Add `Disallow: /brand/` to `robots.txt` if it should stay out of search results.
