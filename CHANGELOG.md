# Changelog

## 0.4.0

- Spreadsheet import: `opm import products.csv|.xlsx` writes one `product.json` per row (columns
  such as `name`, `hero`, `feature1`, `spec: Material`; empty cells are left out). `.xlsx` is read
  without Excel, first sheet only.
- Brand kit: a shared `brand.json` (brand, colors, style, language, labels, music, duration, cta,
  shots) via `"brandKit"`, `import --brand`, or a `brand.json` in the folder given to `batch`.
  Product values win; colors merge one by one.
- Photos on plain backgrounds: FFmpeg detects a uniform backdrop, crops empty margins around the
  product and shows the photo on a card of the same color. Cut-out PNGs are unchanged.
- Cover image: `make` and `render` write `<format>-cover.png` next to each MP4; `opm cover` makes
  one without rendering.
- `opm preview`: one still per scene plus a contact sheet in a few seconds, without rendering.
- 4:5 format (`feed`, 1080x1350) with its own layout; `--format all` now means all four formats.
- `--preset` picks formats by destination: listing, amazon, alibaba, tiktok, reels, shorts,
  instagram, facebook, social.
- Japanese, Korean and Traditional Chinese (`ja`, `ko`, `zh-TW`) with Noto Sans JP, KR and TC,
  chosen by language so shared Han characters use the right regional forms.
- `meta.json` in each project now records scene timing and the cover moment.
- New example `examples/catalog` (spreadsheet + brand kit).

## 0.3.0

- Length control: `"duration"` in `product.json` or `--duration` (8-120 s, for example 15, 30 or 60).
  Short targets leave out shots (gallery, then close-up, specs, selling points); long targets add one
  spotlight scene per selling point; every scene is then stretched or shortened to hit the target.
  A shot list you set yourself is never trimmed.
- Style presets: `"style"` or `--style` with `classic` (default, the 0.2 look), `minimal`, `industrial`
  and `premium`. Each has its own palette (used for brand colors you do not set), CSS and motion
  (eases, tween lengths and travel distances).
- Background music you supply: `"music"` with `volume`, `start`, `fadeIn` and `fadeOut`. Tracks shorter
  than the video are looped with FFmpeg. The bottle example has a self-made 16 s loop
  (`scripts/make-demo-music.mjs`).
- Languages: Spanish, French, German, Portuguese, Russian and Arabic, in addition to English and
  Chinese. Arabic is laid out right to left (mirrored 16:9 and 1:1, right-aligned 9:16) with Noto Sans
  Arabic. Fonts are now subset for every script: Inter Latin, Latin Extended and Cyrillic, Noto Sans SC
  and Noto Sans Arabic, only as needed.
- `opm batch <folder>`: runs `make` for every `<folder>/*/product.json`, continues after failures, and
  writes `batch-report.json` and `batch-report.md`.
- New example `examples/brightquill-lamp-ar` (Arabic, industrial style).
- On dark backgrounds, cards, shadows and the logo get matching treatment automatically.
- Scenes that are held longer keep a slow camera drift so nothing sits still.
- CI renders on macOS and Windows runners (smoke subset plus one end-to-end `make`).

## 0.2.0

- Chinese video text: `"language": "zh-CN"` uses Chinese section titles and Noto Sans SC.
  Only the font subsets a video needs are copied into the project.
- Square 1:1 (1080x1080) format with its own layout. `--format` accepts `all` or a comma list.
- New `gallery` shot: 2-4 product photos from different angles, shown one after another.
- `labels` replaces the fixed section titles.
- Text limits count Chinese and other full-width characters as two.
- `validate` warns when a photo is too small to look sharp at 1080p.
- `check` prints a short summary and measures every text box in Chrome; it exits with code 1
  when text does not fit or the layout, lint, runtime or contrast pass reports an error.
  `make` runs it before rendering (`--skip-check` to skip).
- Claude Code skill (`.claude/skills/product-video`) and `AGENTS.md` for coding agents.
- Spec labels are no longer upper-cased, so long words fit narrow layouts.
- New example: `examples/tidewren-bottle-zh` (Chinese, reuses the English example's images).

## 0.1.0

- First release: `product.json` and local images to editable HyperFrames projects and MP4s in
  16:9 and 9:16; five shots (opener, close-up, specs, selling points, closer); validation with
  clear errors for bad paths; two fictional example products; unit and render tests.
