# Hengtai Raytech brand kit

- `Hengtai-Raytech-Brand-Guide.pdf`: brand guidelines, 15 pages, A4 landscape
- `Hengtai-Raytech-Logo-Kit.zip`: the `logo/` folder and the guide in one download
- `logo/`: the logo kit
  - `primary/`: the stacked logo as `svg/`, `pdf/` (vector, for print) and `png/` (transparent, 600, 1200 and 2400 px wide)
  - versions: `fullcolour` (main), `blue` (alternative), `white` (dark backgrounds)
  - `icons/`: app icons (180 to 1024 px) and 1000 px social avatars, all using the full logo
- `animation/`: two-tone logo animation for social media, 6 seconds, 30 fps, silent, loops cleanly
  - `hengtai-raytech-logo-animation-square.mp4` (1080 × 1080): feed posts on Instagram, LinkedIn, Facebook and X
  - `hengtai-raytech-logo-animation-vertical.mp4` (1080 × 1920): Reels, Stories, TikTok and WhatsApp Status
  - `hengtai-raytech-logo-animation-square-preview.gif`: small preview for email and chat
  - `-navy` versions of all three: on Deep Navy, ending on the white logo (Hengtai Blue facets, then a scan line turns them white)
  - `-satellite` versions of all three: the navy animation over the website's blue duotone satellite image (`assets/img/about-satellite.jpg`), darkened with a navy wash behind the logo, with a slow push-in
- `source/`: scripts that build the kit, the guide and the animation. `source/misuse/` holds the "do not" examples drawn on the guide's misuse page; they are not logo files.

## Logo rules

- Use the logo only in its stacked, square form. There is no side-by-side version, and the icon is never used without the names.
- Three colour versions only: full colour is the main logo, plain blue the alternative, white for dark backgrounds. Never recolour the icon or the lettering on its own.

## About the artwork

The only logo files were 142 × 114 px PNGs (`assets/img/logo/`), so the kit is a vector rebuild. The symbol was redrawn as geometry and checked against the original. The lettering is set in Noto Sans SC Bold (恒泰睿科) and Oswald Medium (HENGTAI RAYTECH), matched to the original's size and position and converted to outlines. If the company has the original artwork files, compare them with this kit before signage, vehicle livery or engraving.

## Colours

| Name | HEX | Use |
|---|---|---|
| Hengtai Blue | #0368C8 | Lead colour, logo icon, blue logo |
| Ray Sky | #0496E2 | Light blue in the logo icon |
| Wordmark Navy | #004696 | Logo lettering (full colour) |
| Deep Navy | #051230 | Text, dark bands |
| Signal Accent | #4EA3F0 | Text and lines on navy |
| Pale Blue | #B7CCE4 | Panels |
| Off-white | #EEF4FB | Page background |

## Rebuilding

Needs Python 3 with `fonttools shapely cairosvg pillow`, and Node with Playwright.

1. Put `NotoSansSC[wght].ttf` and `Oswald[wght].ttf` (Google Fonts, SIL Open Font License) in `source/fonts/`. That folder is git-ignored.
2. In `source/`, run `python3 export.py ../logo` to write the logo kit.
3. Run `node render_guide.js ../Hengtai-Raytech-Brand-Guide.pdf` to write the guide.
4. Run `python3 animation.py`, then `node render_animation.js ../animation 30 light` `node render_animation.js ../animation 30 navy` and `node render_animation.js ../animation 30 satellite` to write the animations (needs ffmpeg).

The website serves this folder at `/brand/`. Add `Disallow: /brand/` to `robots.txt` if it should stay out of search results.
