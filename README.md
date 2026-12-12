# Open Product Motion

[中文说明](README.zh-CN.md)

Open Product Motion turns the product material you already have (photos, a logo, brand colors, specs and selling points) into a short product video. It writes an editable video project and renders it to MP4 on your own computer. It is made for exporters, manufacturers and independent sellers who need clean product videos for listings, catalogs and social posts without a video team.

- **Input:** one `product.json` plus a folder of images.
- **Output:** an editable [HyperFrames](https://github.com/heygen-com/hyperframes) project (plain HTML, CSS and GSAP) and a 1080p MP4, in 16:9, 9:16, 1:1 and 4:5, plus a cover image.
- **Languages:** English, Simplified and Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian and Arabic (laid out right to left).
- **Length and look:** the default length of each shot, or a target such as 15, 30 or 60 seconds. Four style presets (`classic`, `minimal`, `industrial`, `premium`), each with its own palette and motion.
- **Music:** optional background music that you supply, faded in and out and fitted to the video length.
- **Batch:** import a product spreadsheet (CSV or Excel), share one brand kit, and render the whole catalog with one command.
- **Any product photo:** cut-out PNGs float on the background; photos shot on a plain white or grey backdrop are cropped to the product and shown on a matching card.
- **Runs locally.** No account, subscription or AI API key. Your product photos are used as they are; nothing is regenerated.

| 16:9 | 9:16 |
| --- | --- |
| ![16:9 frames](docs/images/tidewren-landscape.jpg) | ![9:16 frames](docs/images/tidewren-portrait.jpg) |

1:1, Chinese (`examples/tidewren-bottle-zh`):

![1:1 Chinese frames](docs/images/tidewren-zh-square.jpg)

Style presets (`minimal`, `industrial`, `premium`; same product and photos, no brand colors set):

![Three style presets](docs/images/styles.jpg)

Arabic, right to left (`examples/brightquill-lamp-ar`):

![Arabic 16:9 frames](docs/images/lamp-ar-landscape.jpg)

Demo videos of the example products are attached to the [releases](../../releases).

## Quick start

Requirements: Node.js 22.19 or newer, FFmpeg, and Chrome or Chromium (HyperFrames finds an installed Chrome or downloads one on first render).

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git
cd product-video-skill
npm install            # also builds the CLI into dist/
node dist/cli.js doctor   # checks Node.js, FFmpeg and Chrome
node dist/cli.js make examples/tidewren-bottle/product.json
```

This writes:

```
opm-out/tidewren-bottle/
  landscape/        editable 1920x1080 project
  landscape.mp4     24.5 s
  portrait/         editable 1080x1920 project
  portrait.mp4      24.5 s
```

Add `--format all` for the 1:1 and 4:5 versions too, or `--preset tiktok` (or `listing`, `instagram` and so on) to get the formats a platform uses. Each MP4 gets a cover image next to it (`landscape-cover.png`). Before rendering, `make` checks every scene for text that does not fit, text outside the 9:16 safe area and low contrast, and stops if it finds a problem. A render takes one to two minutes per format on a 4-core machine.

To make your own video, copy an example folder, replace the images and edit `product.json`:

```bash
node dist/cli.js init my-product/product.json   # starter file
node dist/cli.js validate my-product/product.json
node dist/cli.js make my-product/product.json --out out/my-product
```

## product.json

```json
{
  "name": "Trailflask 750 Insulated Steel Bottle",
  "sku": "TW-TF750-TL",
  "tagline": "Double-wall bottle for long days outdoors",
  "brand": {
    "name": "Tidewren",
    "logo": "assets/logo.png",
    "colors": { "primary": "#0F4C5C", "accent": "#E36414", "background": "#F4F1EA", "text": "#13212B" }
  },
  "images": {
    "hero": "assets/hero.png",
    "gallery": ["assets/hero.png", "assets/angle-back.png", "assets/angle-open.png"],
    "details": [
      { "src": "assets/detail-cap.png", "caption": "Ridged steel cap with a carry loop" },
      { "src": "assets/detail-seal.png", "caption": "Silicone ring seals the lid" }
    ]
  },
  "features": ["Double-wall vacuum insulation", "Powder-coated grip finish"],
  "specs": [
    { "label": "Capacity", "value": "750 ml" },
    { "label": "Material", "value": "18/8 stainless steel" }
  ],
  "cta": { "headline": "Request a sample", "detail": "sales@tidewren.example" }
}
```

Only `name` and `images.hero` are required. Everything else is optional, and **anything you leave out is left out of the video**: the tool never fills in sizes, materials, MOQ, certifications or contact details. A spec row with an empty value is dropped (with a warning). Paths are relative to `product.json`. Images can be PNG, JPEG, WebP or SVG; a transparent PNG of the product looks best.

Text limits (for example 90 characters for the name, 4 selling points, 6 spec rows) keep every line readable at 1080p; `validate` reports anything over a limit. Chinese, Japanese and Korean characters count as two, so a Chinese name can be up to 45 characters. `validate` also warns when a photo is too small to look sharp (under 800 px on the shorter side for the main and gallery photos, 600 px for close-ups).

More fields:

- `"language"`: `en` (default), `zh-CN`, `zh-TW`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, `ru` or `ar`. It sets the fixed section titles and the fonts. Only the font files for the characters you use are copied into the project: Inter for Latin and Cyrillic, Noto Sans SC, TC, JP or KR for Simplified Chinese, Traditional Chinese, Japanese or Korean (chosen by `language`, so shared Han characters get the right regional shapes), Noto Sans Arabic for Arabic. Arabic is laid out right to left: 16:9 and 1:1 layouts are mirrored, and 9:16 keeps its positions (so text stays in the social safe area) with right-aligned text. You write the product text in that language yourself; nothing is translated.
- `"style"`: `classic` (default), `minimal`, `industrial` or `premium`. See [Styles](#styles).
- `"duration"`: target length in seconds, 8 to 120. See [Length](#length).
- `"music"`: background music, for example `{"src": "assets/music.mp3", "volume": 0.8, "fadeIn": 1, "fadeOut": 2, "start": 0}` or just `"assets/music.mp3"`. See [Music](#music).
- `"brandKit"`: path to a shared `brand.json` (see [Brand kit](#brand-kit)).
- `"labels"` replaces the fixed titles, for example `{"features": "Why buyers choose it", "gallery": "Colors"}`. Keys: `sku`, `gallery`, `closeUp`, `specs`, `features`.
- `images.gallery`: 2 to 4 photos of the product from different angles for the gallery shot. The full field list is in [`schema/product.schema.json`](schema/product.schema.json), which editors such as VS Code use for autocomplete.

### Product photos

PNG cut-outs with a transparent background look best: they stand on the scene with a soft halo and shadow. Photos shot on a plain backdrop (a white or grey sweep, as most factory and marketplace photos are) also work: when FFmpeg is installed, `generate` detects the plain background, crops the empty margins around the product (keeping a small border), and shows the photo on a rounded card of the same color, so it never looks like a stray white rectangle on a colored or dark background. `generate` prints a note for each photo it crops. Busy backgrounds and lifestyle photos are used as they are, scaled to fit. Nothing is cut out with AI and the product is never redrawn.

## Shots

| Shot | Length | Shows | Needs |
| --- | --- | --- | --- |
| `intro` | 3.5 s | Logo, SKU, product name, tagline, hero photo | `name`, `images.hero` |
| `gallery` | 4.5 s | 2 to 4 product photos, one after another | `images.gallery` |
| `detail` | 4 s | One or two close-up photos with captions | `images.details` |
| `specs` | 4.5 s | Spec table next to the product | `specs` |
| `features` | 4.5 s | Up to four selling-point cards | `features` |
| `outro` | 3.5 s | Logo, product name, call to action | — |

With all six shots the video is 24.5 seconds; without the gallery it is 20 seconds. Shots without data are skipped (a product with no gallery, close-ups or specs gives an 11.5 s video). Choose shots and their order with `--shots intro,features,outro` or a `"shots"` array in `product.json`.

The 16:9, 9:16 and 1:1 versions each have their own layout. In 9:16 all text stays inside the area that TikTok, Instagram Reels and YouTube Shorts leave clear of their buttons, and the product photo sits below it. Product photos are always scaled to fit (`object-fit: contain`), never cropped to fill.

Long text shrinks to fit its box, down to a minimum size that stays readable on a phone (28 px at 1080p).

### Length

Without `duration` each shot keeps the length above. With `"duration": 30` in `product.json` (or `--duration 30` on the command line) the video is that long:

- **Shorter targets** leave out shots, in this order, until the rest fit: gallery, close-up, specs, selling points. The opener and closer always stay. If you chose the shots yourself with `shots`, none are left out.
- **Longer targets** add one spotlight scene per selling point after the selling-point cards: the product next to one large, numbered selling point.
- Every scene is then stretched or shortened within its own limits so the total matches. If there is not enough material (for example 60 seconds for a product with two shots), the video is as long as the material allows and `generate` says so.

With the full example, `--duration 15` gives intro, specs, features and outro; `--duration 60` gives all six shots plus four spotlights.

### Styles

| Style | Look | Motion |
| --- | --- | --- |
| `classic` | Warm neutral background, white cards with soft shadows, pill labels | Lively |
| `minimal` | Near-white, hairline borders instead of shadows, plain text labels | Slower, shorter moves |
| `industrial` | Dark steel with safety yellow, square corners, blueprint grid, striped rule | Faster, longer moves |
| `premium` | Deep charcoal with gold, outlined labels and badges, wide letter spacing | Slow and smooth |

A style's palette is used for each brand color you do not set, so `"style": "industrial"` with your own `brand.colors.accent` keeps your accent. Switch styles by changing one line of JSON or with `--style`. Dark styles look best with transparent PNG product photos.

### Music

Bring your own music file (`.mp3`, `.m4a`, `.aac`, `.wav` or `.ogg`) that you have the right to use. It plays from `start` seconds into the file, at `volume` (0 to 2, default 0.8), fades in over `fadeIn` seconds (default 1) and out over `fadeOut` seconds (default 2) at the end of the video. If the track is shorter than the video, it is looped with FFmpeg to fill it; if it is longer, it is cut at the end of the video. There is no voice-over.

## Commands

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format FORMATS] [--shots a,b,c] [--duration SECONDS] [--style STYLE] [--force]
node dist/cli.js render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [generate options] [--quality standard] [--skip-check]
node dist/cli.js import <products.csv|products.xlsx> [--out DIR] [--brand brand.json] [--force]
node dist/cli.js batch <folder> [--out DIR] [generate options] [--quality standard] [--skip-check] [--generate-only]
node dist/cli.js check <project-dir> [--json]
node dist/cli.js preview <project-dir> [--out DIR]
node dist/cli.js cover <project-dir> [-o FILE.png] [--at SECONDS]
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor
```

`FORMATS` is `landscape` (16:9), `portrait` (9:16), `square` (1:1), `feed` (4:5), `both` (16:9 and 9:16, the default), `all` (all four), or a comma list such as `portrait,feed`. Instead of `--format` you can name where the video goes with `--preset` (several are allowed, comma separated):

| Preset | Formats | For |
| --- | --- | --- |
| `listing`, `amazon`, `alibaba` | 16:9, 1:1 | Product pages. Amazon accepts MP4 or MOV up to 1080p ([Amazon](https://sell.amazon.com/blog/amazon-product-video)); check each marketplace's current upload limits. |
| `tiktok`, `reels`, `shorts` | 9:16 | TikTok, Instagram and Facebook Reels, YouTube Shorts (1080x1920) |
| `instagram` | 9:16, 4:5 | Reels and feed posts (feed: 1080x1350) |
| `facebook` | 4:5, 1:1 | Facebook feed |
| `social` | 9:16, 4:5, 1:1 | Every social format |

Sizes follow the platforms' published recommendations as of December 2026 ([summary](https://www.socialpilot.co/insights/social-media-video-sizes-cheat-sheet)). Presets only choose formats; length and style stay as you set them.

`make` and `render` also write a cover image next to each MP4 (`landscape-cover.png` and so on): a full-resolution frame from late in the opener, when the name and photo are on screen, for marketplace thumbnails and video covers. `cover` makes the same image from a project without rendering, at any `--at` time.

`preview` writes one still per scene and a contact sheet (`<project>-preview/contact-sheet.jpg`) in a few seconds, so you can check text and photos before a full render.

`import` turns a spreadsheet into product folders; see [Spreadsheet import](#spreadsheet-import).

`batch` runs `make` for every `<folder>/<name>/product.json`, writing to `<out>/<name>/`. A product with errors is reported and skipped, and the others still run. At the end it writes `batch-report.json` and `batch-report.md` (result, length, files and notes per product) and exits with code 1 if any product failed. `--duration` and `--style` apply to every product; leave them out to use each `product.json`'s own. If the folder has a `brand.json`, it is the brand kit for every product that does not name its own.

### Spreadsheet import

`import` reads a `.csv` (comma, semicolon or tab separated), `.tsv` or `.xlsx` file (first sheet). Row 1 holds column names; every other row is one product and becomes `<out>/<folder>/product.json` (default `<out>`: a folder named after the file, next to it). Columns, in any order (names are not case sensitive):

| Column | Field |
| --- | --- |
| `name` (required), `sku`, `tagline` | Text fields |
| `hero`, `gallery` (paths separated by `\|`), or `gallery1`...`gallery4` | Photos, relative to the spreadsheet |
| `detail1`, `detail1_caption`, `detail2`, `detail2_caption` | Close-ups |
| `feature1`...`feature4`, or `features` (separated by `\|`) | Selling points |
| `spec: Material`, `spec: Capacity`, ... | One column per spec; the text after `spec:` is the label |
| `cta`, `cta_detail` | Call to action |
| `brand`, `logo`, `primary`, `accent`, `background`, `text` | Brand (usually better in a brand kit) |
| `language`, `style`, `duration`, `music`, `folder` | Per-product settings; `folder` names the output folder (default: from `sku` or `name`) |

Empty cells are left out, so a product without a value for `spec: MOQ` has no MOQ row. Unknown columns are listed and ignored. Each new `product.json` is validated, and existing files are kept unless you pass `--force`.

```bash
node dist/cli.js import examples/catalog/products.csv --brand examples/catalog/brand.json --out catalog
node dist/cli.js batch catalog --preset listing --out catalog-videos
```

### Brand kit

A `brand.json` holds what every product of a brand shares: `brand` (name, logo, colors), `style`, `language`, `labels`, `music`, `duration`, `cta` and `shots`. Point to it with `"brandKit": "../brand.json"` in `product.json` (or `import --brand`), or put it in the folder you run `batch` on. Values in `product.json` win over the kit; `brand.colors` are merged color by color. Paths inside the kit are relative to the kit file.

`check` exits with code 1 when any text does not fit its box even at the smallest size, or when the HyperFrames layout, lint, runtime or contrast pass reports an error. Use it after editing a project by hand.

Run `npm link` once if you prefer to type `opm` instead of `node dist/cli.js`.

`generate` refuses to overwrite a project folder that is not empty unless you pass `--force`, so edits you made are not lost by accident.

## Editing a generated project

Each project folder is a normal HyperFrames project:

- `index.html`: brand colors (`:root` CSS variables), layout CSS, and the order and timing of the scenes.
- `compositions/01-intro.html`, `02-gallery.html` and so on: one file per scene with its text and its GSAP animation.
- `assets/`: copies of your images and music. `fonts/`: the Inter, Noto Sans SC or Noto Sans Arabic subsets the text needs. `vendor/gsap.min.js`: GSAP.

If you add characters by hand from a script that was not in the original text (for example Chinese or Arabic in an English video), they may fall back to a system font. Edit `product.json` and run `generate --force` again to get the right font subsets.

Preview and re-render after editing:

```bash
cd opm-out/tidewren-bottle/landscape
npx hyperframes@0.10.33 preview          # opens the editor preview in your browser
npx hyperframes@0.10.33 render -o ../landscape.mp4
# or from the repository root:
node dist/cli.js render opm-out/tidewren-bottle/landscape
```

## Using it from Claude Code or Codex

An agent can read your product material, fill in `product.json`, choose shots and run the CLI. The repository includes a Claude Code skill (`.claude/skills/product-video/SKILL.md`, loaded automatically when Claude Code runs in this folder) and an `AGENTS.md` for Codex and other agents. See [docs/agents.md](docs/agents.md) for the rules and ready-to-paste prompts. Short version:

```text
claude "Read docs/agents.md. Make input/product.json from the photos and spec sheet in input/,
using only facts found there, then run: node dist/cli.js validate input/product.json
and node dist/cli.js make input/product.json --out out/product"
```

```text
codex "Follow docs/agents.md. Build input/product.json from ./input, copying only facts present
there. Run node dist/cli.js validate input/product.json, fix errors, then
node dist/cli.js make input/product.json --format portrait --out out/product"
```

## Examples

All products and brands are fictional, and all their drawings, data and music were made for this repository.

- [`examples/tidewren-bottle`](examples/tidewren-bottle): every field filled in, all six shots, background music (`assets/music.m4a`, a 16-second loop synthesized by `scripts/make-demo-music.mjs`).
- [`examples/brightquill-lamp`](examples/brightquill-lamp): a different product made only by changing `product.json` and the images. It has no gallery, one close-up, three selling points, no tagline and an empty "Certification" spec, which is left out of the video.
- [`examples/tidewren-bottle-zh`](examples/tidewren-bottle-zh): the bottle in Chinese. Only `product.json` is new; it uses the English example's images.
- [`examples/brightquill-lamp-ar`](examples/brightquill-lamp-ar): the lamp in Arabic, right to left, in the `industrial` style with no brand colors set.
- [`examples/catalog`](examples/catalog): a fictional distributor's spreadsheet (`products.csv`) and brand kit (`brand.json`), for `import` and `batch`.

`npm run examples` renders the four product examples in 16:9, 9:16, 1:1 and 4:5, plus 15 s and 60 s versions, one video per style and the catalog, each with a cover image. `scripts/rasterize-art.mjs` rebuilds the example PNGs from the SVG drawings in `examples/*/art/`.

## Tests

```bash
npm test             # unit tests: validation, missing fields, bad paths, image sizes, generation (seconds)
npm run test:render  # end to end: HyperFrames layout check, text-fit measurement in Chrome, real MP4 renders (minutes)
```

The render tests cover the examples and these stress cases: an 89-character English product name with long specs and captions, a Chinese product with maximum-length text everywhere, a Spanish product with long text in the `premium` style, a Russian product in the `minimal` style, a product with only a name, a photo, two selling points and one spec, every style at 60 seconds, 15 and 30 second versions, Japanese, Korean and Traditional Chinese products with long text, and photos on white and grey backdrops. They run in all formats that apply (4:5 included), one Arabic render with looped music checks the audio track and its fades, and one `make` checks the 4:5 MP4, its cover image and `preview`. They fail on any text overflow, clipped text, text outside the 9:16 safe areas, or contrast below WCAG AA, and check the MP4 resolution and duration.

## Platform status

| Platform | Status |
| --- | --- |
| Linux (Ubuntu 24.04, Node 22, FFmpeg 6.1, Chrome) | Verified: unit tests, all render tests and the demo videos were run here, and CI runs both test suites on Ubuntu. |
| macOS (GitHub Actions `macos-latest`, macOS 26 on Apple silicon) | Rendering verified on the CI runner: unit tests, a render smoke subset (Chinese and Arabic layout checks, text-fit measurement, an Arabic render with music) and an end-to-end `make` pass on every push. Not tried by hand on a Mac. |
| Windows (GitHub Actions `windows-latest`, Windows Server 2025) | Same as macOS: unit tests, the render smoke subset and an end-to-end `make` pass on the CI runner. Not tried by hand on a Windows PC. |

The CI runs keep their MP4s as a workflow artifact for 90 days.

## Limits

- Languages: the eleven listed above. Hebrew, Hindi, Thai and Vietnamese are not supported yet. Product text is not translated for you.
- Arabic, Japanese and Korean layouts were checked by the automated layout tests and by eye; they have not been reviewed by native readers.
- Photo backgrounds are detected only when they are plain (one even color at the edges); nothing is cut out with AI. Photo handling needs FFmpeg; without it photos are used as they are.
- Excel: `.xlsx` only (not the old `.xls`), first sheet, cell values only.
- Music only: no voice-over and no sound effects. Music is not beat-matched to the cuts.
- Four style presets with seven scene types. Layouts adapt to the amount of text but are not free-form.
- Output is 1080p (1920x1080, 1080x1920, 1080x1080, 1080x1350) at 30 fps.
- Not planned for now: hosted service, accounts, online editor, voice-over, template marketplace.

## License

Source code and example assets: [Apache License 2.0](LICENSE). Third-party software and fonts keep their own licenses; see [NOTICE](NOTICE):

- [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) renders the video.
- [GSAP](https://gsap.com) (GreenSock Standard "No Charge" License) runs the animations; it is installed from npm and copied into each generated project.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors (SIL Open Font License 1.1), installed from npm via `@fontsource/inter`.
- [Noto Sans SC](https://github.com/notofonts/noto-cjk) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-sc`.
- [Noto Sans Arabic](https://github.com/notofonts/arabic) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-arabic`.
- [Noto Sans JP, KR and TC](https://github.com/notofonts/noto-cjk) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-jp`, `-kr` and `-tc`.
- [fflate](https://github.com/101arrowz/fflate) (MIT) unzips `.xlsx` files for `import`.
- [Puppeteer](https://github.com/puppeteer/puppeteer) (Apache-2.0) measures text in Chrome for `check`.
