# PickPDF SEO plan: per-tool landing pages

Date: 2026-12-06
Scope: SEO for pickpdf.app tool pages, compared with Sejda, iLovePDF and Smallpdf tool pages.
Status: in progress. See "Progress" below for what has shipped.

## Progress (2026-12-07)

| Step | Change | Pull request |
|---|---|---|
| P0 deep links (app) | `?tool=` opens a tool; empty tool screens get "Choose a PDF"; app shell `noindex` and `robots.txt` | naumanahmed19/pdfeditor#119 (merged) |
| P0 CTAs (site) | Guides open their own tool; download buttons go to `/download`; footer tools column | naumanahmed19/pickpdf-web#10 (merged) |
| P3 technical | Sitemap `lastmod` from content dates; per-tool `WebApplication` schema; `llms.txt` platforms | naumanahmed19/pickpdf-web#11 (merged) |
| P5 page speed | Self-hosted variable fonts with preload; WebP screenshots | naumanahmed19/pickpdf-web#12 (merged) |
| P5 page speed | Guide text kept out of the entry bundle (446 → 329 KiB) | naumanahmed19/pickpdf-web#13 (merged) |
| P1 template | Tool pages open with a tool panel ("Open the tool", steps, trust points); guide moves below | naumanahmed19/pickpdf-web#14 (merged) |
| P1 copy | Consistent "online, free and without uploading" H1s on the 8 root pages and 11 `/pdf-tools/` pages | naumanahmed19/pickpdf-web#15, #17 (merged) |
| Trust (app) | "Your PDF opens on this device. Nothing is uploaded." under Choose a PDF and on the welcome screen | naumanahmed19/pdfeditor#121 (merged) |
| Content | Researched privacy articles: upload safety (competitor policies cited) and how to check for uploads, with recorded network log | naumanahmed19/pickpdf-web#16 (merged) |
| Fixes | Home page tool cards linked; articles get their own canonical; inaccurate card copy and a dead link fixed; 40-page crawl clean | naumanahmed19/pickpdf-web#18 |
| Cleanup (app) | Stale `public/download/` page and its dev-server route removed | this change |

Still open:
- P1 new tool pages. Guides for PDF to JPG, PDF to Word, rotate, page numbers and unlock are in progress elsewhere under `/pdf-tools/`; decide whether they move to root URLs.
- Release the app so `?tool=` links work on open.pickpdf.app.
- Resubmit the sitemap in Search Console, and measure production with PageSpeed Insights.

## TL;DR

1. **PickPDF already ships per-tool pages. They are not in this repository.** The marketing site at
   pickpdf.app comes from the sibling project `../pickpdf-web` (TanStack Start with SSR, on
   Cloudflare). It serves 8 root-level tool pages (`/edit-pdf`, `/merge-pdf`, `/compress-pdf`,
   ...) and 25 guides under `/pdf-tools/*`. All of them are server-rendered HTML with a unique
   title, meta description, canonical URL, H1, and `Article` and `BreadcrumbList` JSON-LD, at
   about 900–1,200 words each. This repository (`pdfeditor`) is the app, served at
   `open.pickpdf.app`. Its `index.html` is an empty SPA shell. Build new landing pages in
   `pickpdf-web`, not here.
2. **The main gap is intent, not crawlability.** Competitor tool pages are tools: the file
   dropzone sits above the fold and the copy follows it. PickPDF's tool pages are articles whose
   button opens the app's home screen, so the reader has to find the tool again. The app has no
   deep links. It reads no URL path or query (`src/App.tsx` switches on in-memory `app.screen`).
3. **Several high-demand tasks the app already does have no landing page of their own.** These are
   PDF to JPG, JPG to PDF, PDF to Word, Word to PDF, rotate, unlock, add page numbers and
   watermark. The last two share one page, and the shipped Rotate, Page numbers and Unlock screens
   (commit `b242412`) have no page at all.
4. **Technical hygiene issues:**
   - The sitemap's `lastmod` dates have been frozen at 2026-07-21 for five months.
   - The `/vs-*` comparison pages are deliberately `noindex` and left out of the sitemap, because
     their content is thin (65–78 words). They need real depth before they are indexed.
   - The app host returns soft 404s and serves its SPA shell as `robots.txt`.
   - Tool pages do not link to `/download`.
   - Google Fonts loads four families from a third party.
5. **The localization opportunity is real but comes later.** The app's 10-language UI is on
   branches, not `main`. The marketing site is English-only. Localize the top 5 tool pages after
   the English cluster earns impressions.

## 1. Audit: what exists today

### 1.1 This repository (`pdfeditor`, the app at open.pickpdf.app)

| Item | Finding |
|---|---|
| `index.html` | `<title>PickPDF</title>`. It has no meta description, canonical, OG tags or JSON-LD, and `<div id="root">` is empty. That is fine for an app, provided the app is kept out of the index (see 4.4). |
| `public/download/index.html` | A 52 KB bundled copy of an **old** landing page ("the fast, local-first PDF editor"). It has no canonical or JSON-LD. Live `open.pickpdf.app/download` returns the SPA shell, and the real `/download` page is served by `pickpdf-web`. This file is stale and duplicates marketing copy. Remove it, or redirect `/download` on the app host to `https://pickpdf.app/download`. |
| `vite.config.ts` | `landingRoute()` serves the file above in dev and preview only. The config has no prerendering, router or SSR. |
| `public/robots.txt`, `public/sitemap.xml` | Missing. Live `open.pickpdf.app/robots.txt` returns the HTML shell with status 200. |
| Tool access | 17 screens in `src/components/tools/toolRegistry.ts`: organize, rotate, watermark, pagenumbers, headerfooter, crop, compress, export, compare, pdfa, unlock, merge, split, createimages, createdoc, plus welcome, viewer, templates and settings. They are reachable only through in-app navigation. **No screen has a URL**, so nothing can deep-link to a tool. |
| i18n | `src/i18n/locales/*` (10 languages) exists on `fix/discover-download-links` and `feat/side-panel-home`, **not on `main`**. |

### 1.2 Live marketing site (pickpdf.app, source `../pickpdf-web`)

Verified with curl on 2026-12-06.

| Item | Finding |
|---|---|
| Rendering | SSR or static HTML. Content, headings and links are present without JavaScript. |
| robots.txt | Allows all crawling and points to `/sitemap.xml`. |
| Sitemap | 38 URLs in a single `urlset`, **all with `lastmod` 2026-07-21**. It has no hreflang. It is generated by `scripts/generate-sitemap.mjs`. |
| Homepage | Title "Free Online PDF Editor, No Upload Required \| PickPDF". It has a self-canonical URL and JSON-LD of type `Organization`, `WebSite`, `SoftwareApplication`, `Offer` and `Brand`. |
| Root tool pages (8) | `/edit-pdf`, `/redact-pdf`, `/merge-pdf`, `/split-pdf`, `/compress-pdf`, `/ocr-pdf`, `/sign-pdf`, `/fill-pdf-forms`. |
| `/pdf-tools/*` guides (25) | Includes `organize-pdf-pages`, `images-to-pdf`, `word-text-to-pdf`, `crop-pdf`, `add-watermark-page-numbers-pdf`, `export-pdf`, `compare-pdf`, `protect-pdf` and others. |
| Tool page template | H1, "Quick answer", 4 numbered steps, "Current capabilities", explanation sections, "Common questions", "How we checked this page", 3 related guides, author and dates. Product screenshot (PNG). |
| Tool page schema | `WebPage`, `Article`, `Person` and `BreadcrumbList`. Tool pages do **not** carry `SoftwareApplication` or `WebApplication`. |
| CTAs on tool pages | "Open PickPDF" goes to `https://open.pickpdf.app/` (the app home, not the tool). Store buttons for Windows, Mac and Chrome link straight to the stores. **No tool page links to `/download`.** No links go to GitHub, which is correct. |
| Internal linking | `/pdf-tools` is the only page that links to every tool. Each tool page links to 3 siblings. Navigation has a `/#tools` anchor. |
| Comparison pages and redirects | `/vs-adobe`, `/vs-ilovepdf`, `/vs-pdfgear` and `/vs-smallpdf` return 200 with `noindex, follow`, so leaving them out of the sitemap is correct. `/vs-sejda` exists only as uncommitted work in progress, which is why it returns 404. `/tools` returns 301 and `/pricing` returns 302. |
| Missing slugs | `/rotate-pdf`, `/pdf-to-jpg`, `/unlock-pdf`, `/add-page-numbers-to-pdf` and `/de/compress-pdf` all return 404. |
| Security headers | HSTS, `nosniff` and `X-Frame-Options` are present. |
| Existing strategy docs | `pickpdf-web/docs/seo-content-strategy.md` (2026-07-17) and `COMPETITOR-KEYWORD-RESEARCH.md` (2026-07-21). This plan builds on both and does not repeat them. |

### 1.3 Competitor tool pages (structure only)

| | Sejda `/compress-pdf` | iLovePDF `/compress_pdf` | Smallpdf `/compress-pdf` |
|---|---|---|---|
| Slug | `/verb-pdf`, hyphens | Underscores on older pages, hyphens on newer ones | `/verb-pdf`, hyphens |
| Above the fold | H1 + upload widget | H1 + subtitle + upload widget | Breadcrumb + H1 + upload dropzone |
| Body | 6-step how-to (12 steps on merge), options panel | Almost none (under 100 words) | 3 feature blocks, 4-step how-to, 6 feature bullets, **10-question FAQ**, blog cards, rating block |
| Internal links | Footer directory of about 42 tools | Header mega-menu of about 30 tools | Grouped footer directory of about 60 tools |
| Localization | `/de/compress-pdf` (English slug, 29 languages, hreflang in the sitemap) | `/es`, `/de` prefixes | Translated slugs (`/de/pdf-verkleinern`), about 30 locales |

The common pattern is that **the page is the tool**. Copy depth varies widely: iLovePDF ranks on
domain authority with almost no copy, while Smallpdf pairs the tool with a long body. PickPDF has
less authority, so it needs both the tool-first layout and the depth it already has.

A note on schema: Google retired HowTo rich results (2023) and limits FAQ rich results to
authoritative government and health sites. Visible how-to steps and FAQs still help readers and
AI answers, but adding `HowTo` or `FAQPage` markup will not earn rich snippets.
`pickpdf-web/docs/seo-content-strategy.md` already decided against FAQ markup on commercial pages.
Keep that decision.

## 2. Priorities

The search-demand order below is a qualitative judgement. It comes from how often each task
appears across competitor catalogs, how they lead their navigation, and general query patterns.
No keyword-volume tool or Search Console data was available, so check the order in Search Console
and Keyword Planner before step P3.

### P0: Make every tool page a working tool (highest impact, small effort)

1. **Add deep links to the app** (in this repository).
   - Map `open.pickpdf.app/?tool=compress` (or path routes such as `/compress`) to `app.screen`.
   - On load, open that tool screen with its file picker or dropzone focused.
   - Keep the URL in sync with the screen through `history.replaceState`, so tool URLs can be
     shared.
   - Use the `screen` values from `toolRegistry.ts`. Use a query parameter rather than paths:
     paths would need SPA fallback rules and invite indexing.
2. **Point each tool page's main CTA at its tool**, for example "Choose PDF" leading to
   `open.pickpdf.app/?tool=compress`, and place it above the fold next to the H1 with a short
   privacy line.
   - A real dropzone on pickpdf.app cannot hand a file to another origin without extra plumbing.
     Start with a button that opens the tool with the picker ready.
   - Later, consider moving the app to `pickpdf.app/app/` (same origin), so an in-page dropzone
     can pass the `File` through IndexedDB or `postMessage`.
3. **Route every download CTA through `/download`.** Replace the per-store buttons on tool pages
   with "Get the desktop app" linking to `https://pickpdf.app/download`. Keep store links only on
   `/download`. Never link to GitHub releases.

### P1: Fill the tool-page gaps for features that already ship

New root-level pages, in order:

| # | URL | App screen | Notes |
|---|---|---|---|
| 1 | `/pdf-to-jpg` | export (JPG) | Very high demand. The app renders every page at 2× scale, JPEG quality 0.92, and zips multi-page output. Be honest that it has no DPI or page-range choice yet (see product gaps). |
| 2 | `/jpg-to-pdf` | createimages | Very high demand. Covers PNG as well. Optionally add `/png-to-pdf` later as a separate page only if its content is truly distinct. |
| 3 | `/pdf-to-word` | export (DOCX) | Very high demand. Document the fidelity limits clearly. |
| 4 | `/rotate-pdf` | rotate | Shipped in `b242412` and has no page. |
| 5 | `/word-to-pdf` | createdoc | Replaces `/pdf-tools/word-text-to-pdf` with a 301 redirect. |
| 6 | `/add-page-numbers-to-pdf` | pagenumbers | Split out of the combined watermark and numbers guide. |
| 7 | `/unlock-pdf` | unlock | The copy must say it needs the password or works on permission restrictions only. Do not promise password cracking. |
| 8 | `/watermark-pdf` | watermark | Remainder of the combined guide. |
| 9 | `/pdf-to-png` | export (PNG) | Lower priority. Merge into `/pdf-to-jpg` if the pages would be too similar. |
| 10 | `/delete-pages-from-pdf`, `/extract-pages-from-pdf` | organize, split | Task-specific entries into existing screens. |

Promote these existing `/pdf-tools/*` guides to root URLs with 301 redirects, because their tasks
are head terms: `crop-pdf`, `organize-pdf-pages` (becomes `/organize-pdf`), `protect-pdf`,
`compare-pdf` and `images-to-pdf` (folds into `/jpg-to-pdf`). Keep feature guides with little
search demand under `/pdf-tools/`: measure, folder-workspace, multi-pdf-viewer, local-ai and
search.

### P2: Rework the existing top pages to the new template

Rework `/compress-pdf`, `/merge-pdf`, `/split-pdf`, `/edit-pdf` and `/sign-pdf` first, because they
carry the most demand. Section 3 describes the template.

### P3: Technical fixes (`pickpdf-web` plus the app host)

- Sitemap: generate `lastmod` from each page's `updated` date in content, not from a constant.
  Routes without a content date get no `lastmod`. Keep the `/vs-*` pages `noindex` until each
  has a dated, sourced comparison. Submit the sitemap in Search Console and watch the coverage
  report.
- Add `SoftwareApplication` JSON-LD to every tool page, alongside the existing `Article` and
  `BreadcrumbList`, with fields specific to the tool:
  - `name`: "PickPDF Compress PDF"
  - `applicationCategory`: "BusinessApplication"
  - `operatingSystem`: "Web, Windows, macOS, Linux, Android"
  - `offers.price`: 0
  - `url`: the page's own URL

  Reference the Organization `@id` the homepage already defines. Leave out ratings until real
  reviews exist, because invented `AggregateRating` is a manual-action risk.
- Build a tools directory in the footer, grouped into Edit, Organize, Convert, Secure and Review,
  so every tool page links to every other. Today only `/pdf-tools` does.
- Update `llms.txt` to list macOS and Android and the new tool pages.

App host (`open.pickpdf.app`, this repository):

- Add `public/robots.txt` with `Disallow: /` and no sitemap, or allow the root and send
  `X-Robots-Tag: noindex` from Cloudflare for every HTML response.
- Return a real 404 for unknown paths. With query-parameter deep links the app needs only `/`.
- Add `<link rel="canonical" href="https://pickpdf.app/">` and a meta description to
  `index.html`, in case links pass equity to it.
- Remove `public/download/` and redirect `/download` to `https://pickpdf.app/download`.

### P4: Localization (after English pages earn impressions)

- URL scheme: `/{lang}/{english-slug}`, for example `/de/compress-pdf`, as Sejda does. One
  route, one slug registry and simpler redirects. Translated slugs (Smallpdf's
  `/de/pdf-verkleinern`) match local queries slightly better but multiply the routing and redirect
  work. Reconsider per language only if Search Console shows local-slug queries with real volume.
- Languages: the app's 10. Start with de, es, fr and pt, the large PDF-tool markets where UI
  translations are already reviewed. Ship only the top 5 tool pages and the homepage per language.
  Do not machine-translate all 40+ pages.
- hreflang: include reciprocal `<link rel="alternate" hreflang>` tags on every localized page,
  plus `x-default` pointing to English. Add the same alternates in the sitemap as
  `xhtml:link` entries. Each page's canonical must be itself, never the English page.
- Deep links should carry the language (`?tool=compress&lang=de`), so the app opens in the
  reader's language once the i18n branch merges.

### P5: Core Web Vitals

PageSpeed was rate-limited during the July audit and was not measured here. Measure with
PageSpeed Insights or CrUX before and after each change.

- **Fonts:** the site loads four Google Font families (Dongle, Inter, Inter Tight, JetBrains Mono)
  from a third-party origin. Self-host only the Inter and Inter Tight weights in use, as woff2
  subsets. Preload the heading font and use `font-display: swap`. Drop Dongle and JetBrains Mono
  from pages that do not render them. This is the most likely LCP and CLS win.
- **Images:** product captures are PNG (`/product-captures/compress-pdf.png`). Serve AVIF or
  WebP through `<picture>` with explicit `width` and `height`. Mark the hero image
  `fetchpriority="high"` and lazy-load the rest.
- **JavaScript:** marketing pages hydrate React and router chunks. Keep tool pages free of
  heavyweight imports such as PDF.js or PDFium. The tool runs on the app host, not on the
  marketing page, and this separation keeps INP and LCP low. If an in-page dropzone is added
  later, load it on interaction.
- Leave Plausible as it is. It is small and loads after the page.

## 3. Reusable tool-page template

The target length is 900–1,400 words of main content. This matches PickPDF's current depth and
Smallpdf's range, and it is the depth that a less-known domain needs to compete with.

| # | Section | Purpose | Notes |
|---|---|---|---|
| 1 | Breadcrumb | Home › PDF tools › Compress PDF | Visible, matching `BreadcrumbList` |
| 2 | H1 + one-line value + **primary CTA** | Task match plus action | H1 contains the head term ("Compress PDF ..."). CTA opens `open.pickpdf.app/?tool=<screen>`. A small line under it: "Runs on your device. No upload, no account." |
| 3 | Screenshot or short loop | Shows the real UI | AVIF/WebP, descriptive alt text |
| 4 | Quick answer (40–60 words) | Featured snippets and AI answers | Already in the template. Keep it. |
| 5 | How to [task] in 3–5 steps | Procedural query match | Steps tested against the app, using the app's real labels |
| 6 | Options explained | Depth competitors lack | For example quality and DPI for compress, order and rotation for merge |
| 7 | What happens to your file | Main differentiator | On-device processing, what leaves the device (nothing for this tool, or optional model downloads) |
| 8 | Limits and when it won't help | Trust and honest expectations | For example "text-only PDFs barely shrink" |
| 9 | FAQ, 5–8 questions | Long-tail queries | Visible only, no `FAQPage` markup (see 1.3) |
| 10 | Related tools grid, 4–6 links | Internal linking | Next tasks in the workflow, such as compress → merge, split, pdf-to-jpg |
| 11 | Desktop app band | Conversion | "Work offline with the desktop app" linking to `/download` |
| 12 | Author, updated date, "How we checked this page" | E-E-A-T | Already present |
| 13 | Footer tools directory | Site-wide linking | New, see P3 |

Metadata rules:

- Title: 45–60 characters, task first, then a differentiator, then the brand. Example:
  "PDF to JPG Converter, Free and No Upload | PickPDF".
- Description: 140–160 characters, naming the concrete product behavior.
- Self-canonical URL.
- JSON-LD: `WebPage`, `Article`, `BreadcrumbList` and a tool-specific `SoftwareApplication`.

## 4. Content outlines for the top 3 pages

These outlines are original and contain no competitor copy. Each fact must be checked against the
app before publishing.

### 4.1 `/compress-pdf` (rework)

- **Title:** "Compress PDF Free, Reduce File Size Without Uploading | PickPDF"
- **H1:** "Compress a PDF on your device"
- **Primary CTA:** "Choose a PDF to compress" → `?tool=compress`
- **Quick answer:** PickPDF shrinks PDFs by re-encoding embedded images at the quality and
  resolution you choose. Text, vector graphics and fonts are kept as they are. The file stays in
  your browser the whole time.
- **Steps:**
  1. Open the PDF.
  2. Set image quality (75% by default).
  3. Set the target image resolution (150 DPI by default).
  4. Compress, compare the before and after sizes, then download.
- **Options explained:**
  - What the quality slider trades off.
  - Which DPI to choose: 72–96 for screen-only use, 150 for everyday sharing, 300 for print.
  - Why a second pass rarely helps.
- **What happens to your file:** image recompression runs locally, and the page loads no upload
  endpoint.
- **Limits:**
  - Text-only or already-optimized PDFs shrink little.
  - Scanned PDFs shrink most.
  - Signed PDFs: compressing invalidates the signature.
  - Encrypted PDFs: unlock first.
- **FAQ:**
  - Will compression blur my text?
  - How small can I get a scan for email limits?
  - Does it work offline?
  - Is there a file-size cap? (The browser's memory is the limit, not a quota.)
  - Can I compress several PDFs at once?
  - Will form fields still work?
- **Related tools:** Merge, Split, PDF to JPG, OCR.

### 4.2 `/merge-pdf` (rework)

- **Title:** "Merge PDF Files Free, Combine PDFs and Images | PickPDF"
- **H1:** "Merge PDFs and images into one file"
- **Primary CTA:** "Choose files to merge" → `?tool=merge`
- **Quick answer:** Add PDFs, PNGs or JPEGs, drag them into order, rotate any that are sideways,
  and save one combined PDF. Nothing is uploaded.
- **Steps:**
  1. Add files.
  2. Reorder by dragging.
  3. Rotate individual items if needed.
  4. Merge and download.
- **Options explained:** merging images with PDFs, how page sizes are kept per page, and how to
  merge only some pages (split first, or use Organize).
- **What happens to your file:** the merge runs in the PDFium engine in your browser, with no
  account and no upload.
- **Limits:** bookmarks and form fields across merged files, encrypted inputs (unlock first),
  signed inputs (signatures are invalidated), and very large batches (limited by device memory).
- **FAQ:**
  - How many files can I merge?
  - Can I merge on my phone?
  - Does merging reduce quality?
  - Can I change the order after merging?
  - What happens to bookmarks?
- **Related tools:** Split, Organize pages, Compress, JPG to PDF.

### 4.3 `/pdf-to-jpg` (new)

- **Title:** "PDF to JPG Converter, Free and No Upload | PickPDF"
- **H1:** "Convert PDF pages to JPG images"
- **Primary CTA:** "Choose a PDF to convert" → `?tool=export&format=jpg`. This needs
  the deep link to preselect the format.
- **Quick answer:** Every page of the PDF is rendered to a JPG image on your device. A one-page
  PDF downloads as a single `.jpg`. Longer documents download as one `.zip` with a file per page.
- **Steps:**
  1. Open the PDF.
  2. Choose "JPG images".
  3. Export.
  4. Unzip the file if the PDF has several pages.
- **Options explained:** JPG versus PNG (choose PNG for sharp text and diagrams, JPG for photos
  and smaller files), and the resolution the export uses today (2× page scale).
- **What happens to your file:** pages are rendered by the same engine as the viewer, all in the
  browser.
- **Limits:**
  - No page-range or DPI selector yet.
  - Embedded images are re-rendered, not extracted at their original resolution.
  - Transparency becomes white in JPG.
- **FAQ:**
  - Can I convert only one page?
  - What resolution are the images?
  - Why is the zip large?
  - Will text in the JPG be searchable? (No. Use OCR on the PDF instead.)
  - Can I convert JPG back to PDF?
- **Related tools:** JPG to PDF, PDF to PNG, Compress, Split.

Product gaps this page exposes and that are worth filing: page-range selection, a DPI choice
(150, 300 or 600) and "extract embedded images". Competitors offer all three. Shipping them makes
the page stronger than any copy could.

## 5. Implementation order and ownership

| Step | Repo | Work | Size |
|---|---|---|---|
| 1 | `pdfeditor` | `?tool=` and `&format=` deep links, URL sync, robots.txt, noindex, canonical; remove `public/download/` | S |
| 2 | `pickpdf-web` | CTA swap to deep links and `/download` on all tool pages; footer tools directory | S |
| 3 | `pickpdf-web` | Generated sitemap `lastmod`; `SoftwareApplication` per tool; `llms.txt` platforms | S |
| 4 | `pickpdf-web` | New pages P1 #1–4 (pdf-to-jpg, jpg-to-pdf, pdf-to-word, rotate-pdf) | M |
| 5 | `pickpdf-web` | Rework compress, merge, split to the template; 301s for promoted `/pdf-tools/*` slugs | M |
| 6 | `pickpdf-web` | CWV: self-hosted fonts, AVIF or WebP captures; measure before and after | S |
| 7 | both | P1 #5–10 pages | M |
| 8 | both | Localized top pages with hreflang, after the i18n branch merges to `main` | L |

Follow `AGENTS.md` in each repository. Use Conventional Commit subjects such as
`feat(app): open a tool from a ?tool= deep link` or `feat(seo): add PDF to JPG landing page`,
and open each change as a pull request from its own branch.

## 6. Measuring success

- Search Console: impressions and position per tool page and query group, plus coverage (all
  sitemap URLs indexed, app host excluded).
- Plausible: deep-link CTA clicks per tool page, and `/download` clicks from tool pages.
- Compare each page 28 days before and after it changes. Rework any page that gets impressions
  but sits below position 10 by adding the passage or example its queries are missing.
