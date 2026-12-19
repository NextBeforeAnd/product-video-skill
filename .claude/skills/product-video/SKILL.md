---
name: product-video
description: Make a product video (16:9, 9:16, 1:1 or 4:5 MP4) from product photos, specs, a logo and brand colors with this repository's CLI. Use when asked to turn product material into a video, fill in product.json, or render the examples.
---

# Product video from product material

Work from the repository root. Build once with `npm install` (it also compiles `dist/`).

1. Collect the material: photos, logo, spec sheet, selling points, brand colors.
2. Write `product.json` next to the images (start from `node dist/cli.js init <dir>/product.json`,
   field reference in `schema/product.schema.json`).
   - Copy facts only from the material. If a size, material, MOQ, certification, price or
     contact detail is not given, leave the field out. Never estimate.
   - Use the real photos as they are. Do not generate or edit product images.
   - Main photo in `images.hero`; 2-4 other angles in `images.gallery`; close-ups with a short
     caption in `images.details`.
   - English by default; set `"language"` to `zh-CN`, `zh-TW`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, `ru` or `ar`
     (right to left) and write the text in that language. Keep numbers and units as given.
   - Only if the user asks: `"style"` (classic, minimal, industrial, premium), `"duration"`
     (8-120 s, e.g. 15/30/60) and `"music"` (a file the user supplied; never download music;
     `"beatSync": true` puts cuts on the beat). Without `"music"` the video gets music made for it
     in the style's mood plus whooshes at the cuts; `"soundtrack": false` / `"sfx": false` only if
     the user wants silence. `"captions": true` (big word-by-word captions) only with a voiceover.
   - When the material has them: `"clips"` (the user's own video files), `"variants"` (one photo per
     color or model), `"steps"`, `"box"` (contents list), `"dimensions"` (sizes exactly as written),
     `"promo"` (only an offer the user states), `cta.url` (becomes a QR code), `brand.fonts` and
     `brand.look`. Translations the user gives go under `"translations"`; then use `--lang all`.
     Only if the user asks for machine translation: `opm translate product.json --to LANGS` (key from
     the environment; `--engine doubao|grok|gemini|qwen|openai` when the user uses that provider), and tell them the result is marked `"machineTranslated"` until checked. Clips
     follow the product when cropped; `"framing": "center"` when the subject isn't what stands out.
     When the user gives a folder of footage (for example AI-generated clips) and more than the
     video needs, run `opm footage <folder> --product <dir>/product.json --write` (add
     `--layout lead` when the footage should carry the video). It needs a model key in the
     environment for the vision review, or `--engine none`. Show the user `footage-report.md` and
     tell them to watch the chosen shots before posting. For an event, trade show or factory recap
     with no product, `opm recap <folder> --theme "<the user's sentence>"` writes the product.json
     (add `--speech` when people speak in the clips and `opm setup speech` is done); show the user
     the text it printed as drafted and let them change it before `opm make`. Before the user makes
     AI footage, `opm shotlist --theme "..." --out <folder>` gives prompts and file names; keep its
     `prompts.csv` with the clips. `--to en,es` on recap only when the user asks for those languages. Footage behind links: `opm fetch <links> --out <folder>`
     (a Baidu Netdisk link cannot be fetched; ask for another link). Several events: `opm recap <parent> --each`
     then `opm batch <parent>`. Before a model run, `opm models` shows whether the key works.
     When the user names who speaks in which clip, put it in `people.csv` (`file,name,title`) in the
     footage folder before `opm recap`, or as `"speaker"` on the clip; never guess a name from the
     picture. The brand logo shows small on footage by default (`"brand": {"watermark": false}` to
     hide it); clips are matched in color and sound unless the user wants them untouched
     (`"matchClips": false`).
     For a long talk, panel or live stream, `opm quotes <video> --theme "..." --product product.json`
     adds the best passages as clips; ask the user to listen to them before posting (no model: `--local`).
     For an event with an audience, `opm reactions <video> --product product.json` adds the moments of
     applause, cheering or laughter (sound only, no key). Add `--shorts` to either command when the user
     wants one short video per passage (versions short-1, short-2...: each with a hook and its own
     post text); `opm make product.json --format 9:16 --versions shorts --pack tiktok,reels,shorts`
     renders and packs them. Several people in one clip: names in `"speakers"` (only names the user
     gives); `opm setup speakers` only if the user wants the bar to follow who is talking. `opm setup face` is optional: only install
     it when the user wants vertical crops to follow the speaker. recap
     writes a 15 s `teaser` version next to the full one; leave it unless the user wants one video.
     Everything that needs a model or the user's own files is optional: use a key, music folder,
     people.csv or logo only when the user gives one, and otherwise go on without it. A music folder
     the user gives goes in `"music": "<folder>/"`; `--voiceover on` on recap only when asked.
   - Only real material: `"reviews"` (quotes the user gives and may use, word for word; never write
     one), `"certs"` (marks the product holds), `"compare"` (values per model from the material),
     `"beforeAfter"` (two real photos), `"bumpers"` (the user's own logo animation or end card).
   - Only if the user asks: `"theme"` (a theme .json shared by products), `"customScenes"` (scenes in
     HTML/CSS; keep 9:16 text in the safe area, no internet links), `"versions"` (e.g. a 15 s cut),
     `"hashtags"`, `cta.qrLogo`.
3. `node dist/cli.js validate <dir>/product.json` and fix every error. Read the warnings
   (low-resolution photos, dropped empty specs) and tell the user about them.
4. `node dist/cli.js make <dir>/product.json --out <out> --format all`
   (`--format both` for 16:9 + 9:16, or a comma list). Pick shots with `--shots` only if the
   user asks; by default every shot with data is used.
5. If the built-in check reports text that does not fit, shorten that text in `product.json`
   and run `make` again (no `--force` needed unless someone edited the generated project by hand).
   Do not change templates or font sizes.
6. Report the MP4 paths, their length, which scenes were used (and any `note:` lines about
   dropped shots, added spotlights, looped or made-up music), which fields were left out, and the quality
   lines printed after each render (black or frozen picture, loudness, platform limits). Each MP4
   has `.srt`, `.vtt` and `-post.txt` next to it.

Before a long render, `node dist/cli.js preview <out>/<format>` gives a contact sheet of every
scene in seconds; look at it. For platforms, `--preset tiktok|reels|shorts|instagram|facebook|listing`
picks the formats. Each MP4 gets a `-cover.png` for thumbnails.

For a Shopify or WooCommerce export, `import` reads it as is and downloads the photos; read every
generated `product.json` before rendering. For a spreadsheet of products, run `node dist/cli.js import <table.csv|.xlsx> --brand <brand.json> --out <folder>`
(one row per product, `spec: Label` columns, empty cells are left out). For a folder of products (`<folder>/<name>/product.json`), validate each, then run
`node dist/cli.js batch <folder> --out <out>` (add `--jobs 2` on a 4+ core machine) and summarize
`<out>/batch-report.md`; after fixing failures, rerun with `--retry-failed`.

To let the user look through the results, `node dist/cli.js view <out> --no-serve` writes a read-only
`<out>/opm-view.html` (videos, covers, scene timeline, batch report, side-by-side comparison of
versions); give them that path. In a batch, `--changed-only` skips products that did not change.

Workflow commands (0.7), only when the user asks for them:
- Store: `node dist/cli.js shop pull <shop.json>` (or `shop sync` to also render what changed). The
  config names the store only; credentials must already be in the environment
  (`SHOPIFY_ACCESS_TOKEN`, or `WOOCOMMERCE_CONSUMER_KEY` and `WOOCOMMERCE_CONSUMER_SECRET`). Never
  write a credential into a file or ask the user to paste one into the chat. User changes to shop
  products go in `product.edits.json`, not `product.json`.
- Folder: `node dist/cli.js watch <folder> --once` makes what is new or changed (without `--once` it
  keeps running; start it only if the user wants a long-running watcher).
- Posting: `node dist/cli.js pack <out>` (or `--pack all` on make/batch) sorts videos into
  `<out>/pack/<platform>/` with cover, caption, subtitles and `uploads.csv`. Tell the user nothing
  was uploaded and point to `<out>/pack/README.md`.
- Team templates: `node dist/cli.js template list` shows what `"@name/item"` references exist; use
  them for `theme`, `customScenes[].file`, `bumpers`, `music` and `brandKit` when the user's team has
  a template. Install one (`template add <url>`) only when the user gives the source.

Voiceover and cut-outs (0.8), only when the user asks for them:
- Narration: add `"voiceover": true` (or `--voiceover on`). It reads the copy already in product.json;
  own lines go in `voiceover.script` (by scene id or shot), only from the material. Check
  `node dist/cli.js voice list --lang <lang>` and tell the user which voice was used (system voices
  for ja, ko and zh-TW sound robotic on Linux). Better local voices: `node dist/cli.js setup voice kokoro`
  (English, Mandarin) or `setup voice piper-de` etc., a download the user should agree to.
- Cluttered photos: `node dist/cli.js setup cutout` once (179 MB download, ask first), check one photo
  with `node dist/cli.js cutout <photo>`, then `"cutout": true` or `--cutout`. Report the `cutout:`
  notes; without the add-on the photos are used as they are.

The editable projects are in `<out>/<format>/`; after hand edits run
`node dist/cli.js check <out>/<format>` and `node dist/cli.js render <out>/<format>`.
More detail and ready-made prompts: `docs/agents.md`.
