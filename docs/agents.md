# Using Open Product Motion from a coding agent

The CLI is built so an agent can go from product material to MP4 without an account,
API key or paid model: the agent fills in `product.json`, picks shots, and runs `opm`.
Rendering happens on your machine.

## Rules to give the agent

- Copy facts only from the material you were given. If a size, material, MOQ,
  certification, price or contact detail is not in the material, leave the field out.
  Do not estimate it.
- Use the real product photos. Do not generate or edit product images. Photos on a plain white or
  grey backdrop are fine: the tool crops and frames them itself.
- When the material is a spreadsheet of many products, use `opm import` instead of writing each
  `product.json` by hand, and put shared brand data in one `brand.json`.
- Keep text inside the limits in `schema/product.schema.json` (`opm validate` reports anything over).
- Write the video text in the language the user wants and set `"language"` to match:
  `en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, `ru` or `ar` (Arabic is laid out right to left).
  Do not translate facts loosely: keep numbers and units exactly as given.
- Set `"style"` (`classic`, `minimal`, `industrial`, `premium`) and `"duration"` (for example 15, 30
  or 60 seconds) only when the user asks for a look or a length.
- Add `"music"` only with a file the user supplied and has the right to use. Never download music.
  Without it the video gets original music made on the spot in the style's mood (`"soundtrack"`),
  and soft whooshes at the cuts (`"sfx"`); turn them off only when the user wants a silent video.
- Put 2-4 photos of the product from different angles in `images.gallery` if there are any,
  and close-up photos in `images.details`.
- For a folder of footage with more shots than the video needs, `opm footage <folder> --product product.json --write`
  chooses them (see the README); show the user the report. Never add a caption the product does not state.
- For an event or trade show recap with no product, `opm recap <folder> --theme "..."` writes product.json; its
  title and captions are drafts from the model (labels of what is seen): show them to the user before rendering.
  `"speech": true` on a clip turns what is said into subtitles; tell the user to read them, since noise can be misheard.
- Use `"clips"` only for video files the user supplied, `"variants"` only when there is one photo per
  color or model, `"dimensions"` only with sizes stated in the material (copied as written, never
  converted), `"promo"` only for an offer the user states, and `cta.url` only for a link the user gives.
- For several languages, write the user's own translations under `"translations"` and run with
  `--lang all`. Do not machine-translate product facts unless the user asks you to, and say so if you do.
  When they ask, `opm translate product.json --to LANGS` drafts them (it needs an API key in the
  environment; never ask the user to paste one into the chat) and marks each language
  `"machineTranslated"`: leave the mark in place and tell the user a reader of that language should
  check the text and then delete it.
- Clips cropped to another shape follow the product by default. If a clip's subject is not what
  stands out from the background (a person holding it, a busy scene), set `"framing"` to `"center"` or
  `{"x": 0-1, "y": 0-1}` and say why.
- To let the user change text, photos or scene order themselves, point them to
  `opm studio product.json`; it runs only on their computer.
- For a Shopify or WooCommerce export, run `opm import` on the file as it is, then read every generated
  `product.json`: shorten or remove lines that do not suit a short video, and tell the user what you changed.
- `"reviews"` only with real quotes the user gives and may use, copied word for word; never write a
  review, a rating or a reviewer name. `"certs"` only for marks the material says the product holds.
  `"compare"` only with values from the material for each model. `"beforeAfter"` only with two real photos.
- Custom scenes (`"customScenes"`) and theme files: write them only when the user asks for a scene or
  look the built-in ones do not cover. Keep 9:16 text in the safe area, put files next to the scene
  (no links to the internet), and run `opm check` on every format afterwards.
- `"bumpers"` only with the user's own logo animation or end card. `"hashtags"` only when the user
  gives them or asks for them. `"versions"` when the user wants several cuts (for example 15 s and 30 s).
- Read the quality lines `make` prints after each render (black or frozen picture, loudness, platform
  limits) and pass the warnings on to the user. Subtitles and the post text sit next to each MP4.
- Run `opm validate` and fix every error before `opm make`.
- Store connections (`opm shop pull|sync`): credentials only from environment variables the user has
  set. Never write a token or key into `shop.json` or any other file, and do not ask for one in the chat.
  Changes to a store product go in `product.edits.json` next to its `product.json`.
- `opm watch` without `--once` and `opm shop sync --every` keep running; start them only when the user
  wants a long-running process, and tell them how to stop it (Ctrl+C).
- The distribution pack (`opm pack`, `--pack`) only prepares files; say that nothing was uploaded.
- Team templates: use `"@name/item"` references from `opm template list`; install a template only from
  a source the user gives.
- Voiceover (`"voiceover": true` or `--voiceover on`) only when the user asks for narration. By default
  it reads the product's own copy; write `voiceover.script` lines only from the material, and keep
  numbers and names as given (spell a brand name by its sound only in the script, and say so). Run
  `opm voice list` to see which voice each language gets and tell the user. Never use a voice that
  imitates a real person. `engine: "http"` with a hosted API only when the user asks for it and has
  set the key in the environment; never ask for a key in the chat or write one into a file.
- Add-ons (`opm setup voice`, `opm setup cutout`) download runtimes and models (67-224 MB each) into
  `~/.opm`: run them only when the user agrees to the download.
- Cut-outs (`"cutout": true` or `--cutout`) only for the user's own photos. Look at the cut-out
  (`opm cutout photo.jpg` or `opm preview`) before rendering, and tell the user if something next to
  the product was kept or part of the product was cut away.

## Claude Code

From the repository root (after `npm install`):

```text
claude "Read docs/agents.md and schema/product.schema.json. The folder ~/clients/acme-kettle/
has photos and a spec sheet. Create ~/clients/acme-kettle/product.json using only facts from
that folder, choose shots that have data, then run:
node dist/cli.js validate ~/clients/acme-kettle/product.json
node dist/cli.js make ~/clients/acme-kettle/product.json --out ~/clients/acme-kettle/video
Fix any validation errors and tell me which fields you left out and why."
```

## Codex CLI

```text
codex "Follow docs/agents.md. Build product.json for the product in ./input (photos + specs.txt),
copying only facts present in ./input. Use shots intro,specs,features,outro unless there are
close-up or multi-angle photos. Run 'node dist/cli.js validate input/product.json', fix errors, then
'node dist/cli.js make input/product.json --format portrait --out out/kettle'."
```

## Commands the agent will use

| Command | What it does |
| --- | --- |
| `node dist/cli.js init input/product.json` | Writes a starter file to fill in |
| `node dist/cli.js shots input/product.json` | Shows which shots the data can fill |
| `node dist/cli.js validate input/product.json` | Checks fields and every image path; exit code 1 on errors |
| `node dist/cli.js generate input/product.json --out out/x` | Writes editable projects (`out/x/landscape`, `out/x/portrait`) |
| `node dist/cli.js check out/x/landscape` | Layout, text-fit, safe-area and contrast check; exit code 1 on problems |
| `node dist/cli.js render out/x/landscape` | Renders `out/x/landscape.mp4` |
| `node dist/cli.js make input/product.json --out out/x --format all` | validate + generate + check + render (16:9, 9:16, 1:1) |
| `node dist/cli.js make input/product.json --duration 15 --style minimal` | Same, as a 15 s video in the minimal style |
| `node dist/cli.js import products.xlsx --brand brand.json --out products/` | One `product.json` per spreadsheet row; empty cells left out |
| `node dist/cli.js preview out/x/landscape` | Still of every scene + contact sheet in seconds; look at it before rendering |
| `node dist/cli.js make input/product.json --preset tiktok,listing` | Formats chosen by destination (9:16, 16:9, 1:1); a cover PNG next to each MP4 |
| `node dist/cli.js batch products/ --out out/` | `make` for every `products/*/product.json`; writes `out/batch-report.md` |
| `node dist/cli.js import products_export.csv --out products/` | Shopify or WooCommerce export to product folders; downloads the photos |
| `node dist/cli.js make input/product.json --lang all` | One video per language in `translations` |
| `node dist/cli.js make input/product.json --export gif,webm --fps 60` | GIF and WebM next to a 60 fps MP4 |
| `node dist/cli.js batch products/ --jobs 2 --out out/` | Two products at a time; `--retry-failed` later reruns only the failures |
| `node dist/cli.js make input/product.json --only preview` | Checks and contact sheets only, no video |
| `node dist/cli.js make input/product.json --versions main,short` | The product as written plus its `short` version, in `out/x/main/`, `out/x/short/` |
| `node dist/cli.js qc out/x/portrait.mp4 --preset tiktok` | The check after rendering, on any MP4; exit code 1 on errors |
| `node dist/cli.js batch products/ --out out/ --changed-only` | Only the products whose data or files changed since the last batch |
| `node dist/cli.js make input/product.json --format feed --resolution 4k` | 4:5 at 2160x2700 |
| `node dist/cli.js shop sync shop.json --preset social` | Pull products from the store, then make videos for the new and changed ones |
| `node dist/cli.js watch inbox/ --once --out out/` | Make videos for product folders (and spreadsheets) that are new or changed in `inbox/` |
| `node dist/cli.js pack out/ --platforms tiktok,reels,shorts` | Upload folders per platform: video, cover, caption, subtitles, `uploads.csv` |
| `node dist/cli.js template list` | Team templates and the `"@name/item"` references they offer |
| `node dist/cli.js make input/product.json --voiceover on` | A narration from the copy, subtitles timed to the voice, music turned down under it |
| `node dist/cli.js make input/product.json --voiceover on --captions` | The same, with big word-by-word captions burned into the picture |
| `node dist/cli.js make input/product.json --soundtrack calm` / `--soundtrack off --sfx off` | Pick the mood of the made-up music, or a silent video |
| `node dist/cli.js doctor --fix` | Install FFmpeg (into `~/.opm/bin`) and Chrome when they are missing |
| `node dist/cli.js voice list --lang zh-CN` | Which voice a language would use; `voice test "text"` writes a WAV to listen to |
| `node dist/cli.js setup voice kokoro` / `setup cutout` | Install the local voice or background removal add-on into `~/.opm` |
| `node dist/cli.js cutout photo.jpg` | Cut the product out of one photo, to check before `--cutout` |

If `check` (or the check inside `make`) reports text that does not fit, shorten that field in
`product.json` and run again. Do not shrink the fonts or edit the templates.

Pick shots with `--shots intro,features,outro` or a `"shots"` array in `product.json`.
Asking for a shot whose data is missing (for example `detail` without `images.details`) is an error.

## Through MCP

Apps that run MCP servers can use `opm mcp` instead of a shell (setup in the README, "Using it from AI
tools"). The same rules apply: build the product data only from the material given, call
`validate_product`, look at `make_video` with `only: "preview"` (or `preview_project`) before rendering,
and fix every layout error before `make_video` or `render_project`. Pass absolute paths. `distribution_pack`
sorts rendered videos per platform, `shop_pull` updates product folders from a store (credentials must be in
the server's environment), and `list_templates` shows the team template references. `list_voices` shows the
voices and add-ons, `cutout_photos` cuts out photos, and `make_video` takes `voiceover`, `voice` and `cutout`.
