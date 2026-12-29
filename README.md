# Hengtai Raytech website

Website for [hengtairaytech.com](https://hengtairaytech.com) with a built-in content editor at `/admin`. The design uses the Hengtai brand blue (#0368c8) with navy and pale-blue tints in a framed design language: a framed centre column, hatched gutters, numbered cards, sticky stacked panels and word-by-word heading reveals.

The full setup and operating guide is `docs/Hengtai-Raytech-CMS-Guide.pdf`.

## How it works

- **Content** is JSON in `content/`: `site.json` (contact details, footer, brochure, enquiry form, news settings), one file per page in `content/pages/`, and one file per article in `content/news/`.
- **Templates** in `src/templates/` (Handlebars) turn content into pages. `npm run build` writes the finished static site to `dist/`, along with the news pages, RSS feed (`/news/feed.xml`) and `sitemap.xml`. Vercel runs the build on every commit.
- **The editor** (`admin/`) signs people in with a one-time email link. Every publish is a git commit to GitHub, so each change has an author, a message and a version that can be restored. Vercel redeploys within about a minute.
- **Serverless functions** in `api/` (code in `lib/server/`) handle the editor API and the contact form. Enquiries, team accounts and rate limits are stored in Upstash Redis, **not** in the repository, because the repository is public.
- **One schema** (`cms/schema.js`) defines every editable field. It drives the editor forms and validates content in the browser, on the server and at build time, so invalid content cannot reach the live site.

| Path | Purpose |
| --- | --- |
| `content/` | All site text, links and image references |
| `src/templates/` | Page layouts and shared partials |
| `cms/schema.js` | Editable fields, limits and validation |
| `admin/` | The editor (plain ES modules, no build step) |
| `api/`, `lib/server/` | Editor API, sign-in, GitHub commits, media, inbox, enquiry form |
| `lib/render.js`, `lib/jsonld.js`, `lib/feeds.js` | Rendering, structured data, RSS and sitemap |
| `scripts/build.mjs`, `scripts/dev.mjs` | Build and local development server |
| `assets/` | CSS, JS, fonts, images, video, documents; editor uploads go to `assets/uploads/` |
| `tests/` | API, GitHub backend and build tests |

## Local development

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000/admin/ and sign in as `owner@example.com`; the sign-in link prints in the terminal. Without GitHub, Redis or Resend settings the editor saves to the local files (committing to the local git repository), keeps data in memory and prints emails.

```bash
npm test
```

## Environment variables (Vercel)

| Name | Purpose |
| --- | --- |
| `CMS_SECRET` | Random string of at least 32 characters for signing links and sessions |
| `CMS_OWNER_EMAILS` | Comma-separated emails that are always administrators |
| `GITHUB_TOKEN` | Fine-grained token: Contents read and write, Deployments read, on this repository only |
| `GITHUB_REPO` | `ctoriola/hengtai` |
| `GITHUB_BRANCH` | The production branch |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Added automatically by the Upstash integration (`KV_REST_API_*` also works) |
| `RESEND_API_KEY` | For sign-in, invitation and enquiry emails |
| `CMS_MAIL_FROM` | Sender, e.g. `Hengtai Raytech <noreply@hengtairaytech.com>` (domain verified in Resend) |
| `CMS_NOTIFY_EMAILS` | Optional. Who receives enquiry notifications (defaults to the public email in site settings) |
| `CMS_PUBLIC_URL` | Optional. Base URL for links in emails, e.g. `https://hengtairaytech.com` |

## SEO

- Each page has a unique title and description (edited in the editor under Search and sharing), a canonical URL, Open Graph and Twitter tags, and JSON-LD generated from the content: Organization, WebSite, the page node and BreadcrumbList on every page; FAQPage on the home page from the visible FAQ; VideoObject on the Technology page; NewsArticle on articles; ItemList on the news index.
- `sitemap.xml` and the RSS feed are regenerated on every build. Drafts and future-dated articles are left out until they are due.
- `robots.txt` keeps `/admin/` and `/api/` out of search engines.
- Fonts are self-hosted in `assets/fonts/` (SIL Open Font License).

## Image credits

- `assets/img/earth.png`: dithered, blue-tinted treatment of NASA's "Blue Marble" Eastern Hemisphere image (NASA Goddard Space Flight Center, Reto Stöckli; public domain).
- `assets/img/missions/`: blue duotone crops of NASA imagery, each credited on the page:
  - `aoi-abuja.jpg`: Abuja, Nigeria, ASTER (PIA25186). NASA/METI/AIST/Japan Space Systems, U.S./Japan ASTER Science Team
  - `planning-ground-station.jpg`: Deep Space Network antenna DSS-53 (PIA25137). NASA/JPL-Caltech
  - `orbit-cubesats.jpg`: CubeSats deployed from the ISS (ISS038-E-044916). NASA
  - `delivery-sar.jpg`: UAVSAR airborne radar image (PIA23782). NASA/JPL-Caltech
  - `minisar-uas.jpg`: TigerShark unmanned aircraft (AFRC2019-0290-05). NASA/Ken Ulbrich
  - `smartsat-smallsats.jpg`: small satellites released from the ISS (ISS033-E-009286). NASA
- `assets/img/robotics/`: photos from the Hengtai Raytech brochure. `quadruped-fleet.jpg` is the page 13 field scene as a blue duotone; `x30.webp` and `m20.webp` are the page 14–15 product cut-outs.
- `assets/img/about-satellite.jpg` and `about-satellite-960.jpg`: brochure cover satellite as a blue duotone (About hero, desktop and mobile crops).
- `assets/video/`: MiniSAR flight footage (Technology hero) as a blue-graded, muted loop: 1280px WebM and MP4, a 720px MP4 for phones, and a poster frame. The top of the frame is cropped to remove the drone's on-screen telemetry (model, date and GPS position).
