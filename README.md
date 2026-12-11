# Open Product Motion

[中文说明](README.zh-CN.md)

Open Product Motion turns the product material you already have (photos, a logo, brand colors, specs and selling points) into a short product video. It writes an editable video project and renders it to MP4 on your own computer. It is made for exporters, manufacturers and independent sellers who need clean product videos for listings, catalogs and social posts without a video team.

- **Input:** one `product.json` plus a folder of images.
- **Output:** an editable [HyperFrames](https://github.com/heygen-com/hyperframes) project (plain HTML, CSS and GSAP) and a 1080p MP4, in 16:9 and 9:16.
- **Runs locally.** No account, subscription or AI API key. Your product photos are used as they are; nothing is regenerated.

| 16:9 | 9:16 |
| --- | --- |
| ![16:9 frames](docs/images/tidewren-landscape.jpg) | ![9:16 frames](docs/images/tidewren-portrait.jpg) |

Demo videos for both example products are attached to the [v0.1.0 release](../../releases/tag/v0.1.0).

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
  landscape.mp4     about 20 s
  portrait/         editable 1080x1920 project
  portrait.mp4      about 20 s
```

A render takes one to two minutes per format on a 4-core machine.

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

Text limits (for example 90 characters for the name, 4 selling points, 6 spec rows) keep every line readable at 1080p; `validate` reports anything over a limit. The full field list is in [`schema/product.schema.json`](schema/product.schema.json), which editors such as VS Code use for autocomplete.

## Shots

| Shot | Length | Shows | Needs |
| --- | --- | --- | --- |
| `intro` | 3.5 s | Logo, SKU, product name, tagline, hero photo | `name`, `images.hero` |
| `detail` | 4 s | One or two close-up photos with captions | `images.details` |
| `specs` | 4.5 s | Spec table next to the product | `specs` |
| `features` | 4.5 s | Up to four selling-point cards | `features` |
| `outro` | 3.5 s | Logo, product name, call to action | — |

With all five shots the video is 20 seconds. Shots without data are skipped (a product with no close-ups and no specs gives an 11.5 s video). Choose shots and their order with `--shots intro,features,outro` or a `"shots"` array in `product.json`.

The 16:9 and 9:16 versions have separate layouts. In 9:16 all text stays inside the area that TikTok, Instagram Reels and YouTube Shorts leave clear of their buttons, and the product photo sits below it. Product photos are always scaled to fit (`object-fit: contain`), never cropped to fill.

Long text shrinks to fit its box, down to a minimum size that stays readable on a phone (28 px at 1080p).

## Commands

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format landscape|portrait|both] [--shots a,b,c] [--force]
node dist/cli.js render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [--out DIR] [--format both] [--shots a,b,c] [--quality standard] [--force]
node dist/cli.js check <project-dir>
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor
```

Run `npm link` once if you prefer to type `opm` instead of `node dist/cli.js`.

`generate` refuses to overwrite a project folder that is not empty unless you pass `--force`, so edits you made are not lost by accident.

## Editing a generated project

Each project folder is a normal HyperFrames project:

- `index.html`: brand colors (`:root` CSS variables), layout CSS, and the order and timing of the scenes.
- `compositions/01-intro.html` … `05-outro.html`: one file per scene with its text and its GSAP animation.
- `assets/`: copies of your images. `fonts/`: Inter. `vendor/gsap.min.js`: GSAP.

Preview and re-render after editing:

```bash
cd opm-out/tidewren-bottle/landscape
npx hyperframes@0.10.33 preview          # opens the editor preview in your browser
npx hyperframes@0.10.33 render -o ../landscape.mp4
# or from the repository root:
node dist/cli.js render opm-out/tidewren-bottle/landscape
```

## Using it from Claude Code or Codex

An agent can read your product material, fill in `product.json`, choose shots and run the CLI. See [docs/agents.md](docs/agents.md) for the rules to give it and ready-to-paste prompts. Short version:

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

Both products and brands are fictional, and all their drawings and data were made for this repository.

- [`examples/tidewren-bottle`](examples/tidewren-bottle): every field filled in, all five shots.
- [`examples/brightquill-lamp`](examples/brightquill-lamp): a different product made only by changing `product.json` and the images. It has one close-up, three selling points, no tagline and an empty "Certification" spec, which is left out of the video.

`npm run examples` renders both in both formats. `scripts/rasterize-art.mjs` rebuilds the example PNGs from the SVG drawings in `examples/*/art/`.

## Tests

```bash
npm test             # unit tests: validation, missing fields, bad paths, generation (seconds)
npm run test:render  # end to end: HyperFrames layout check, text-fit measurement in Chrome, real MP4 renders (minutes)
```

The render tests cover both examples and two stress cases in both formats: an 89-character product name with long specs and captions, and a product with only a name, a photo, two selling points and one spec. They fail on any text overflow, clipped text, text outside the 9:16 safe areas, or contrast below WCAG AA, and check the MP4 resolution and duration.

## Platform status

| Platform | Status |
| --- | --- |
| Linux (Ubuntu 24.04, Node 22, FFmpeg 6.1, Chrome) | Verified: unit tests, render tests and the demo videos were run here. |
| macOS | Not verified by hand. CI runs the unit tests on macOS; rendering on macOS has not been tested. |
| Windows | Not verified by hand. CI runs the unit tests on Windows; rendering on Windows has not been tested. |

## Limits in v0.1

- English video text only. Chinese and other scripts are not yet supported in the video (this README has a Chinese version).
- No audio: videos are silent. There is no music or voice-over.
- One visual style with five shots. Layouts adapt to the amount of text but are not free-form.
- Output is 1080p (1920x1080 and 1080x1920) at 30 fps.
- Fonts are Inter Latin only.
- Not planned for now: hosted service, accounts, online editor, voice-over, template marketplace.

## License

Source code and example assets: [Apache License 2.0](LICENSE). Third-party software and fonts keep their own licenses; see [NOTICE](NOTICE):

- [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) renders the video.
- [GSAP](https://gsap.com) (GreenSock Standard "No Charge" License) runs the animations; it is installed from npm and copied into each generated project.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors (SIL Open Font License 1.1), installed from npm via `@fontsource/inter`.
