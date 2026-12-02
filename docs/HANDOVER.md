# Paavai Embroidery website: handover

Last updated: 14 Oct 2026

## 1. Where everything is

| What | Where |
| --- | --- |
| Website | https://paavaifashions.com (www redirects there) |
| Website code | https://github.com/yuvarajeshsp-cloud/paavai-embroidery-web (branch `main`, Netlify site `paavai-embroidery`) |
| Admin page (photos, videos, reviews, prices, links) | https://paavaifashions.com/admin, login with a Shop Manager account (Administrator or Manager) |
| Website content | Shop Manager Supabase project: tables `website_categories`, `website_designs`, `website_settings`, `website_items` (reviews, services), storage bucket `website-media` (SQL in `supabase/`) |
| Enquiries | Netlify → Forms → `enquiry`, e-mailed to yuvarajeshsp@gmail.com |
| Shop Manager app | https://app.paavaifashions.com (separate app; old paavaifashions.com/privacy.html and /delete-account.html links redirect there) |
| Meta setup guide | `docs/META_SETUP.md` |

## 2. Status

**Done**
- Website built with Astro: Home, Designs (catalogue), Services & prices, About, Contact, Privacy, in English (`/…`) and Tamil (`/ta/…`).
- Design catalogue: `/designs` (search, category and subcategory chips, price and work-type filters, sorting), a page per category (`/designs/<slug>`) and per design (`/design/pe-0001`) with photos, price, WhatsApp enquiry with the design code, share button and similar designs. `/gallery` redirects to `/designs`.
- Shortlist: ♡ on every design (saved on the visitor's phone), floating "Shortlist" button, `/shortlist` page with **Send shortlist on WhatsApp** (codes, names, prices and a link). A list link `/shortlist?codes=PE-0001,PE-0007` shows those designs to anyone — you can also send customers hand-picked sets this way.
- Instagram/Facebook Shop feed `/catalog.xml`: every design with a price (see `docs/META_SETUP.md` section 4).
- Client links: private pages `/c/<code>` with hand-picked designs for one customer (can include hidden "exclusive" designs, optional prices and end date). Loaded live — no publishing needed. The customer taps ♡ and sends their choices on WhatsApp; `/admin` shows when the link was opened.
- Insights: anonymous counts of design views, ♡ and WhatsApp enquiries (no visitor data). Shown in `/admin` → Insights and on each design row; the website gets a "Most popular" sort and "Popular" badges (updated when you publish).
- WhatsApp +91 95145 88588 on every page, pre-filled messages that say where the visitor came from.
- Admin page at `/admin` with the Shop Manager login: designs (bulk photo upload, watermark, quick price editing), categories and subcategories, reviews, services & prices, logo, phone, social and Google links, address, hours. **Publish website** puts changes live.
- Enquiry form saved by Netlify Forms (e-mail alert), then opens WhatsApp.
- Meta Pixel + Conversions API (`ViewContent` and `AddToWishlist` carry the design code), cookie banner, Instagram feed, short links `/ig`, `/ig-story`, `/ta/ig`. Switched off until their keys are added.

**Still to fill in** (in `/admin`): designs (starter categories are there, no designs yet), address (map hidden), logo, reviews (marked "Sample"), service prices (sample list), Google links.

## 3. Work on your computer

Install **Node.js 22 or newer** and **Git**, then:

```sh
git clone https://github.com/yuvarajeshsp-cloud/paavai-embroidery-web
cd paavai-embroidery-web
npm install
npm run dev        # http://localhost:4321 — reads the live content from Supabase
```

`npm run build` makes the final site in `dist/`; `npx astro check` type-checks. Without internet, the dev server falls back to the sample content in `src/data/*.json`. Pushing to `main` deploys automatically.

## 4. Netlify (already set up)

- Site `paavai-embroidery`, linked to the GitHub repo, domains paavaifashions.com + www.
- Forms: detection on, e-mail notification for `enquiry`.
- Environment variable `BUILD_HOOK_URL` (secret): the build hook the **Publish website** button calls (via `netlify/functions/publish.mjs`).
- Optional: `PUBLIC_META_PIXEL_ID`, `META_CAPI_TOKEN`, `INSTAGRAM_ACCESS_TOKEN` (see `.env.example`). If the Instagram feed is used, call the build hook once a day (e.g. https://cron-job.org) so it stays fresh.

## 5. Using the admin page

Open https://paavaifashions.com/admin on a phone or computer and sign in with your Shop Manager e-mail and password. Only **Administrators and Managers** of Paavai Embroidery can sign in; others are turned away.

| Tab | What you can do |
| --- | --- |
| Designs | **+ Upload photos (one design each)**: pick many photos, choose the category (and optionally price and work type) and each photo becomes a design with its own code, PE-0001, PE-0002… Then set prices right in the list (Price on request / Fixed / From / Range). **Edit** a design to add more photos (← → to order, first = main photo), title, description, work type, delivery time, video, Featured, Available, Hide. Filter by category, "Price not set", hidden… A storage meter shows how much of the 1 GB free space is used. |
| Client links | **+ New client link**: title (e.g. "Bridal options for Priya"), customer name and WhatsApp number, a message, show/hide prices, optional end date, then tap designs to add them (hidden designs show as "Exclusive"). Then **Send on WhatsApp** (opens WhatsApp with the link ready), **Copy link** or **Preview** (doesn't count as the customer opening it). The list shows how many times the customer opened it. |
| Insights | Views, ♡ and WhatsApp enquiries for the last 7/30/90 days: totals, top 20 designs, totals per category, and how many designs had no views. |
| Categories | Add categories and subcategories (one level, e.g. Blouse › Back neck) with English and Tamil names and an optional cover photo. ↑ ↓ to order, Hide/Show. A category with designs or subcategories can't be deleted — hide it instead. |
| Reviews | Add your Google reviews (name, stars, text). Turn off **Sample** on real ones. |
| Services & prices | Name, Tamil name, price (empty = "Ask for a quote"), photo for the Instagram Shop. |
| Shop details & links | Logo, phone, Instagram, Facebook, YouTube, Google reviews link, Google "Write a review" link, Google Maps link, address + "Show address and map", hours. |

Design photos are shrunk to 1600 px and get a small "Paavai Embroidery · PE-0001" watermark in the bottom-right corner when uploaded; the original is not stored, so keep your originals on your phone. A design without photos, or in a hidden category, is not shown on the website.

**3D blouse view** (optional, in **Edit** on a design): tap **Set up the 3D view** (it opens by itself on designs that already have one). It is the Blouse Studio: choose the colour customers see first, the blouse size and front/back necklines (sliders, or **Drag the neckline points** on the mannequin), then pick each part (**Front (right side)**, **Right sleeve**, **Left sleeve**, **Back**) and upload a **PNG** (transparent background) or a **DST** file. **Follow the blouse edge** lays the design along the neckline or sleeve cuff. A DST is read for the edge it was digitised to follow: a U-shaped back neck, one side of a front neck, or a straight border (also when the file is mirrored, sideways or upside down). Its own edge line is placed on the blouse edge with its proportions kept, sleeve borders go all round the cuff with the join under the arm, and for a front or back neck design the blouse neckline is cut along the inner edge of the design's satin line, so the opening has the design's exact size and shape. Sleeve borders stop a little before the underarm seam, as on a stitched sleeve (**Match the neckline to this design** does it again after changes). Change **DST shape** if it guesses wrong; **Free placement** puts a motif on the panel. Adjust width, height, position and rotation with the sliders; DST thread colours can be changed while the file is freshly uploaded. On save, images get the "Paavai Embroidery · code" watermark. A DST is stored only as a picture of its stitches, never as the machine file, so to change its thread colours later, upload the DST again. The front left side stays plain. The website then shows **View in 3D** on that design (and a "3D" badge on its card).

**Make 3D from a design sheet** (in the 3D editor and in the 3D Studio): upload one picture of the design laid out the usual way on a black background: the big U is the back neck, the smaller half inside it is the front neck (right side), the strip at the bottom is the sleeve border. The website cuts the pieces out, lays each along its blouse edge (both sleeves get the strip) and cuts the necklines to the design. A picture has no real size, so the back neck is taken as 25 cm deep (standard) and the other pieces keep their size relative to it. Parts that already have a DST keep the DST (it is the exact design). The "Paavai Embroidery · code" watermark is painted out. PNG, JPEG or WebP, up to 15 MB.

The 3D view looks like a studio photo of a tailor's linen dress form: soft shadows, woven silk, and embroidery with raised, shining threads (gold threads shine like zari). **Bust size** (28"–44", default 34") sizes the form, and the Studio shows the front and back neck depth and sleeve round in cm. Designs are shown at their real size: a sleeve border covers exactly as much of the sleeve as it would when stitched. On slower phones the 3D view takes a moment to start.

**3D Studio** (paavaifashions.com/studio, in the menu): customers try their own PNG or DST designs on the same mannequin. Everything stays in their browser; nothing is uploaded or saved. They can save a picture and send it to you on WhatsApp.

Changes are saved straight away but appear on the website only after **Publish website** (top right); it takes about a minute. The page shows when there are unpublished changes.

Google links: **Write a review** — Google Business Profile → *Ask for reviews* → copy link. **Reviews / Maps** — Google Maps → your shop → *Share* → copy link.

Storage: the Supabase free plan has 1 GB for all files (shared with Shop Manager's order attachments). 500 designs × 3 photos ≈ 0.5–0.6 GB. When the meter passes 80 %, move to Supabase Pro (100 GB). Videos are served from Supabase (5 GB of downloads a month on the free plan), so keep them short.

## 6. Edits that are still in code

| Change | File |
| --- | --- |
| Any page text, English and Tamil | `src/i18n/strings.ts` |
| Colours and fonts | `src/styles/global.css` (top of the file) |
| Instagram short links | `public/_redirects` |
| Privacy text | `src/views/PrivacyView.astro` |
| Fields shown in the admin page | `src/scripts/admin.ts` (field lists near the middle) |

Each page lives once in `src/views/*View.astro`. The files in `src/pages/` (English) and `src/pages/ta/` (Tamil) just show that view in one language.

## 7. Meta / Instagram

Follow `docs/META_SETUP.md`: Business account, then Pixel + token (`PUBLIC_META_PIXEL_ID`, `META_CAPI_TOKEN`), then the Instagram feed token (`INSTAGRAM_ACCESS_TOKEN`, which **must be refreshed every 60 days**), then the catalog feed URL `https://paavaifashions.com/catalog.xml`.

## 8. How it works (for a developer)

- `src/lib/content.ts` calls the Supabase RPC `public_website_content(org_slug)` once per build (visible categories, designs with photos, reviews, services, settings). `src/lib/designs.ts` turns it into category/design helpers; `src/components/DesignBrowser.astro` does the filtering in the browser (all designs are in the page; 500 designs ≈ 30 KB gzipped). On Netlify a failed fetch fails the build, so the last good version stays live; locally it falls back to `src/data/*.json`.
- `src/config/supabase.ts`: project URL, publishable key, shop slug and id (public values; env vars `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_SHOP_ORG_SLUG`, `PUBLIC_SHOP_ORG_ID` override them).
- `src/pages/admin.astro` + `src/scripts/admin.ts`: the admin app (supabase-js); photos are resized and watermarked in the browser before upload. Design codes come from a database trigger (`assign_website_design_code`). Row level security does the real access control: read for the shop's users, write for its active Administrators/Managers; uploads only under `website-media/<organization_id>/`.
- `netlify/functions/publish.mjs`: checks the caller's Supabase session and role, then calls `BUILD_HOOK_URL` and stamps `website_settings.published_at`.
- Photos are resized by the Netlify Image CDN (`sizedImage()` in `src/lib/media.ts`; Supabase URLs allowed in `netlify.toml`).
- Enquiry form: Netlify Forms (`form-name=enquiry`, honeypot `website`); with consent it also calls `netlify/functions/enquiry.mjs` for a CAPI `Lead`.
- `src/layouts/Base.astro` forwards Supabase auth links (`#access_token=…`, `?code=…`) to app.paavaifashions.com, for older Shop Manager builds that still send them to the main domain.
- `src/scripts/tracking.ts`: cookie consent, Meta Pixel, UTM/fbclid capture, WhatsApp click tracking.
- `src/scripts/shortlist.ts`: ♡ buttons (`[data-heart]`), localStorage list, `AddToWishlist`. `/shortlist` builds itself from `/designs-index.json`.
- `src/pages/catalog.xml.ts`: Meta product feed (designs with a price, id = design code).
- Realism (`src/lib/studio/realism.js`): studio lighting from a soft room environment, a shadow-casting key light, a shadow-only floor and ambient occlusion (GTAO, through an EffectComposer); procedural silk weave, linen (dress form, with seams and waist tape drawn in the shader) and walnut textures; raised embroidery from the DST stitch paths (`stitchMaps`: height → normal map, thread direction → anisotropic shine, gold/silver colours → metallic zari). Saved DST parts carry a packed relief PNG (`relief_url` / `edge_relief_url`, see `packRelief`) for the placement in use; PNG designs get an automatic relief. The engine draws only when something changes.
- Design sheets (`src/lib/studio/sheet.js`, `readDesignSheet`): thread mask (brightest channel > 60) → pieces joined by dilation → strip = wide piece in the lower part, back = largest, front = inside the back; each piece's pixels go through the same `findEdge` / `edgeMapper` / `neckGeometry` as a DST (`edgefit.js`) and are resampled into a strip with a relief and zari map. Scale: the back's U is `STANDARD_BACK_DEPTH_MM` (250) deep. The watermark is inpainted from surrounding colours. Saved like a DST part (`edge_url`, `edge_relief_url`, `length_mm`).
- Design necklines: `straightenDST` returns the neck edge as a line (`profile`: centre → shoulder end, mm; a U's halves averaged), saved as `blouse3d.neck`; `garment.js` cuts by signed distance to it (`profileSD`). The mannequin's arms hang 24° from vertical with a tight armpit blend (`ARM_TILT` in `scripts/studio/build-model.py`, `ARM_X/ARM_Y` in `garment.js`), so the sleeves are separate from the body below the armpit; after regenerating, run the encoder and bump `?v=` in `model.js`; sleeve designs leave a 4 cm gap at the underarm seam (`seamGap`).
- Size: bust in inches sets the form's width (`bustToWidth`, 34" = 100 %); `MM_PER_UNIT` (244.6) is the 34" calibration. Sleeve DST borders go on at their true length (`length_mm` is saved), necklines are fitted to the design; the Studio shows neck depths and sleeve round in cm (`measurements()`).
- DST edge fitting (`src/lib/studio/edgefit.js`): `analyseShape` classifies the stitches (U / half / straight, any 90° turn); `straightenDST` finds the design's edge (inner envelope seen from the neck opening, or the border's edge line), re-expresses every stitch as (distance along the edge, distance from it) and draws that strip; `features.makeBorders` lays it along the blouse edge (band depth from the strip's proportions, u left-to-right as seen from outside, cuffs starting under the arm); `engine.fitNeckToDesign` reshapes the neckline to the design's opening using `MM_PER_UNIT` (mannequin bust taken as 88 cm).
- 3D blouse: the mannequin and studio come from the Paavai Blouse Studio project. `src/lib/studio/` holds its code as modules: `engine.js` (scene, panels, sizing, neckline handles, camera; from the studio's app.js), `garment.js` (re-cuts the blouse from the full shell for each neckline), `features.js` (edge-following borders, resizing), `edgefit.js` (edge textures, DST U-shape unwrapping), `dst.js` (Tajima DST reader), `model.js` (loads `public/3d/mannequin.bin`). The mannequin is the studio's `model.js` (9 MB) packed by `scripts/encode-mannequin.mjs` to 1.1 MB (16-bit positions/UVs, octahedral normals, meshopt); regenerate with `scripts/studio/build-model.py` (NumPy/SciPy), then the encoder, and bump `?v=` in `model.js`. Controls shared by /studio and /admin: `src/scripts/studio-ui.ts`; design page viewer: `src/scripts/blouse3d-viewer.ts`. Saved settings: `website_designs.blouse3d` (jsonb, `{ v: 2, color, size, parts }`, types in `src/lib/blouse3d.ts`); images in `website-media/<org>/designs-3d/`. Three.js loads only when a 3D view opens. The studio's own limits apply: visual preview only, no tailoring accuracy, DST shown as stitch lines (not machine-ready).
- `src/views/CollectionView.astro`: client link page; `public/_redirects` serves it for every `/c/*`. Data from `view_collection(token)` (counts opens unless `?preview=1`).
- `src/scripts/stats.ts`: anonymous counters via `track_design_event(slug, code, kind)`; table `website_design_stats`; admin reads `website_design_insights(since)`; the build gets 60-day scores in `popular`.
