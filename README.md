<p align="center">
  <img src="docs/images/hero.jpg" alt="Open Product Motion: product photos in, product videos out. One product rendered in 16:9, 9:16, 1:1 and 4:5." width="100%">
</p>

<p align="center">
  <b>Turn the product photos, specs and logo you already have into short product videos for every platform.<br>Rendered on your own computer. No account, no subscription, no video team.</b>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/product-video-skill"><img src="https://img.shields.io/npm/v/product-video-skill?color=0F4C5C&label=npm" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-E36414" alt="Apache-2.0 license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022.19-13212B" alt="Node.js 22.19 or newer">
  <img src="https://img.shields.io/badge/Linux%20%C2%B7%20macOS%20%C2%B7%20Windows-tested%20in%20CI-5d7680" alt="Linux, macOS and Windows tested in CI">
</p>

<p align="center">
  <a href="#try-it-in-one-minute">Try it</a> ·
  <a href="#what-you-can-make">What you can make</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="#quick-start">Docs</a> ·
  <a href="#limits">Limits</a> ·
  <a href="README.zh-CN.md">中文说明</a>
</p>

<p align="center">
  <img src="docs/images/demo.gif" alt="A 24-second product video made from the example bottle: opener, gallery, close-ups, spec table, selling points and closer" width="800">
  <br><sub>The <code>examples/tidewren-bottle</code> video, made from one <code>product.json</code> and six images. Sound is on in the MP4.</sub>
</p>

## How it works

![Your photos, logo and product.json go in; opm make renders MP4s in four shapes with a cover, subtitles and post text](docs/images/how-it-works.jpg)

1. **Describe the product** in one `product.json`: name, photos, logo, brand colors, selling points, specs, call to action. Only the name and one photo are required.
2. **Run `opm make`.** It checks your input, writes an editable video project (plain HTML, CSS and GSAP on [HyperFrames](https://github.com/heygen-com/hyperframes)), checks that every line of text fits, and renders the MP4s.
3. **Post it.** Each video comes with a cover image, SRT and WebVTT subtitles and a post text with title, description and hashtags, or a ready-made pack per platform.

Your product photos are used as they are. They are never redrawn, and anything you leave out of `product.json` (sizes, materials, MOQ, certifications, contact details) is left out of the video, not made up.

## Try it in one minute

You need Node.js 22.19 or newer. FFmpeg and Chrome are installed for you on first use.

```bash
npx -y product-video-skill init my-product/product.json     # a starter file to fill in
npx -y product-video-skill make my-product/product.json --out out/my-product
```

Or render the example bottle from this repository:

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git && cd product-video-skill
npm install
node dist/cli.js make examples/tidewren-bottle/product.json   # 16:9 and 9:16 MP4s in opm-out/
```

## What you can make

| | You bring | You get |
| --- | --- | --- |
| **Product videos** | Product photos, specs, a logo, brand colors | A short video for listings, catalogs and social posts (15, 30, 60 seconds or the length you set), in 16:9, 9:16, 1:1 and 4:5 |
| **A whole catalog** | A product spreadsheet, a Shopify or WooCommerce store, or a folder you drop products into | One video per product, made again when the product changes |
| **Event and trade show recaps** | A folder of clips and one sentence about the event | The best shots chosen (shaky and off-topic ones left out), with an opener, captions and a closer ([`opm recap`](#one-sentence-to-a-video-opm-recap)) |
| **Shorts from a long talk** | A recorded talk, panel or live stream | The strongest passages as short vertical videos, pauses cut, captions timed to the voice ([`opm quotes`](#the-best-quotes-no-pauses-and-a-teaser)) |

**Sixteen scene types**, used only when your data has something to show in them:

![Twelve of the scene types: opener with promo badge, colors side by side, close-ups, size drawing, before/after, model comparison, spec table, how-to steps, in the box, reviews, certification marks, closer with QR code](docs/images/scenes.jpg)

## Highlights

**Made for every feed.** 16:9, 9:16, 1:1 and 4:5 each have their own layout instead of a crop. Text stays inside the area that short-video apps keep clear of their buttons, and long product names shrink to fit instead of overflowing.

**Four looks, one line of JSON.** `classic`, `minimal`, `industrial` and `premium` each bring their own palette and motion. Your brand colors, fonts, corner radius and logo animation go on top, or into a theme file shared by every product.

![The same desk lamp in the classic, minimal, industrial and premium styles](docs/images/styles.jpg)

**Eleven languages.** English, Simplified and Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian and Arabic, laid out right to left. Put translations in one `product.json` and get a video per language, or have `opm translate` draft them for you to check.

![The same video in English, Simplified Chinese and Arabic](docs/images/languages.jpg)

**Sound included.** Original music is made on the spot in the mood of the style (nothing to license), with the cuts on its beat. Add your own track or music folder, a narration read by a voice on your computer, and big word-by-word captions.

**Ready to post.** Every render is checked for black or frozen stretches, a blank first frame, loudness and platform length limits. `opm pack` sorts the videos per platform with a cover at the right size, a caption cut to its limits and an upload sheet.

**Works with your AI agent.** Claude Code, Codex, Gemini CLI and other agents can read your spec sheet, fill in `product.json` and run the CLI ([how](#using-it-from-ai-agents-claude-code-codex-and-others)). There is also a local MCP server. The core never needs a model or an API key.

**Yours to edit.** The project is plain HTML and CSS. Change text, swap photos and reorder scenes in `opm studio` with the video playing beside it, or write your own scenes in HTML.

## What it does not do

It makes videos from your material; it does not invent it. It does not generate product images, write facts you did not give it, upload or schedule posts, or run as a hosted service. Reviews and certification marks are shown as you write them. See [Limits](#limits) and [Platform status](#platform-status) for what has and has not been tested.

---

The rest of this page is the full reference.

## Quick start

Requirements: Node.js 22.19 or newer. FFmpeg and Chrome are set up for you: the first render downloads FFmpeg into `~/.opm/bin` when the computer has none (a pinned static build from GitHub, checked against its SHA-256; `OPM_AUTO_INSTALL=0` turns this off), and HyperFrames finds an installed Chrome or downloads one. `opm doctor --fix` does both up front.

From npm, without cloning:

```bash
npx -y product-video-skill doctor --fix               # checks Node.js, and installs FFmpeg and Chrome if missing
npx -y product-video-skill init my-product/product.json
npx -y product-video-skill make my-product/product.json --out out/my-product
```

Or install it once with `npm install -g product-video-skill` and run `opm` instead of `npx -y product-video-skill`. The npm package holds the CLI only; the examples below are in the repository:

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git
cd product-video-skill
npm install            # also builds the CLI into dist/
node dist/cli.js doctor --fix   # checks Node.js, and installs FFmpeg and Chrome if missing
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

Run the same command again after changing `product.json` and the projects are written again: opm keeps a list of the files it wrote (`.opm-files.json`) and only asks for `--force` when you edited one of them by hand. A render is written under a temporary name and renamed when it is complete, so a failed or stopped render (Ctrl+C) never leaves a half-written MP4 behind.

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
- `"labels"` replaces the fixed titles, for example `{"features": "Why buyers choose it", "gallery": "Colors"}`. Keys: `sku`, `gallery`, `closeUp`, `specs`, `features`, `variants`, `steps`, `box`, `dimensions`, `scan`.
- `images.gallery`: 2 to 4 photos of the product from different angles for the gallery shot.
- `"clips"`, `"variants"`, `"steps"`, `"box"`, `"dimensions"`, `"promo"` and `cta.url`: see [More scenes](#more-scenes). `"reviews"`, `"certs"`, `"compare"` and `"beforeAfter"`: see [Reviews, marks, comparison, before/after](#reviews-marks-comparison-beforeafter).
- `"customScenes"`, `"theme"`, `"bumpers"`, `"versions"`, `"hashtags"` and `cta.qrLogo`: see [Your own scenes](#your-own-scenes-html-and-css), [Theme file](#theme-file), [Brand bumpers](#brand-bumpers), [Versions](#versions) and [After rendering](#after-rendering-check-subtitles-post-text).
- `brand.fonts` and `brand.look`: see [Brand fonts and look](#brand-fonts-and-look). `"translations"`: see [Several languages](#several-languages).
- The full field list is in [`schema/product.schema.json`](schema/product.schema.json), which editors such as VS Code use for autocomplete.

### Product photos

PNG cut-outs with a transparent background look best: they stand on the scene with a soft halo and shadow. Photos shot on a plain backdrop (a white or grey sweep, as most factory and marketplace photos are) also work: when FFmpeg is installed, `generate` detects the plain background, crops the empty margins around the product (keeping a small border), and shows the photo on a rounded card of the same color, so it never looks like a stray white rectangle on a colored or dark background. `generate` prints a note for each photo it crops. Busy backgrounds and lifestyle photos are used as they are, scaled to fit, unless you ask for cut-outs (below). The product is never redrawn.

### Cut-outs from busy photos (optional add-on)

A product photographed on a desk, a shelf or a factory floor can be cut out on your computer by a background removal model:

```bash
opm setup cutout                 # once: ONNX Runtime and the IS-Net model (179 MB) into ~/.opm
opm cutout photo.jpg             # try it: writes photo-cutout.png next to the photo
```

Then add `"cutout": true` to `product.json` (or pass `--cutout`): every photo of the product itself (the hero, gallery, variant, box and size-drawing photos) that has no plain background is cut out, cropped around the product and placed like a studio cut-out. `"cutout": "all"` also cuts out photos on a plain backdrop. Close-ups and how-to step photos are left as they are. Results are cached in `~/.opm/cache`, so other formats, languages and versions reuse them. `generate` prints a note for each photo it cut out. Without the add-on, the photos are used as they are and a note says how to install it.

| Model (`--model`) | Size | |
| --- | --- | --- |
| `isnet` (default) | 179 MB | IS-Net general use, clean edges on products. Apache-2.0. |
| `birefnet` | 224 MB | BiRefNet lite: finer detail (hair, straps), slower. MIT. |
| `u2netp` | 4.6 MB | U-2-Net small: fast and tiny, rougher edges. Apache-2.0. |

The model finds the main object near the middle of the photo; other things it picks out away from the product are dropped, but something touching the product (a cup next to a bottle, a shelf above it) can stay. Look at the cut-out (`opm cutout`, or the preview frames) before rendering, and try another model or a different photo when it is wrong. The models are the ONNX exports published with [rembg](https://github.com/danielgatis/rembg), downloaded from GitHub; `--from FILE` installs one you downloaded yourself. `OPM_CUTOUT_MODEL` picks one when several are installed.

## Shots

| Shot | Length | Shows | Needs |
| --- | --- | --- | --- |
| `intro` | 3.5 s | Logo, SKU, product name, tagline, hero photo, promo badge | `name`, `images.hero` |
| `gallery` | 4.5 s | 2 to 4 product photos, one after another | `images.gallery` |
| `detail` | 4 s | One or two close-up photos with captions | `images.details` |
| `specs` | 4.5 s | Spec table next to the product | `specs` |
| `features` | 4.5 s | Up to four selling-point cards | `features` |
| `outro` | 3.5 s | Logo, product name, call to action, QR code | — |

| `clips` | 4.5 s each | Your own video clips, full frame, with an optional caption | `clips` |
| `variants` | 4.5 s | 2 to 4 colors or models side by side (9:16: one after another) | `variants` |
| `dimensions` | 4.5 s | The product with measure lines and its size and weight | `dimensions` |
| `steps` | 5 s | 2 to 4 numbered how-to steps, with or without a photo each | `steps` |
| `box` | 4 s | What comes in the box, as a checklist next to a photo | `box` |
| `beforeafter` | 4.5 s | Two photos with a wipe from before to after | `beforeAfter` |
| `compare` | 5 s | 2 or 3 models in a table, one column highlighted | `compare` |
| `reviews` | 5.5 s | Up to 3 customer quotes with stars | `reviews` |
| `certs` | 4 s | Up to 6 certification or test marks | `certs` |
| `custom` | 2-10 s each | Scenes you wrote in HTML and CSS | `customScenes` |
| `brand-in`, `brand-out` | 1-6 s | Your logo animation or end card, before the opener and after the closer | `bumpers` |

The shots run in this order: brand-in, intro, clips, gallery, beforeafter, variants, detail, dimensions, compare, specs, features, reviews, certs, steps, box, custom, outro, brand-out (a custom scene with `"after"` comes right after that shot instead). With the six classic shots the video is 24.5 seconds; without the gallery it is 20 seconds. Shots without data are skipped (a product with no gallery, close-ups or specs gives an 11.5 s video). Choose shots and their order with `--shots intro,features,outro` or a `"shots"` array in `product.json`.

The 16:9, 9:16 and 1:1 versions each have their own layout. In 9:16 all text stays inside the area that TikTok, Instagram Reels and YouTube Shorts leave clear of their buttons, and the product photo sits below it. Product photos are always scaled to fit (`object-fit: contain`), never cropped to fill.

Long text shrinks to fit its box, down to a minimum size that stays readable on a phone (28 px at 1080p).

### Length

Without `duration` each shot keeps the length above. With `"duration": 30` in `product.json` (or `--duration 30` on the command line) the video is that long:

- **Shorter targets** leave out shots, in this order, until the rest fit: gallery, box, certifications, dimensions, comparison, steps, variants, before/after, reviews, close-up, your own scenes, clips, specs, selling points. The opener, the closer and the brand bumpers always stay, and bumpers and your own scenes keep their exact length. If you chose the shots yourself with `shots`, none are left out.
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

Every video has sound by default. Without a music file, opm makes an instrumental for the video on the spot, in the mood of its style: `upbeat` for classic (104 BPM, light pop groove), `calm` for minimal (90 BPM, soft pads and bells), `bold` for industrial (120 BPM, four on the floor) and `elegant` for premium (78 BPM, slow and wide). It is exactly as long as the video, its last chord lands at the end, and the scene cuts move onto its beat (at most 0.45 s, within each scene's length limits). The music is synthesized on your computer from oscillators and noise, so there is nothing to download and no license to check; the same product always gets the same music, and different products get a different key and pattern. A soft whoosh plays at each scene change, on its own track (`assets/sfx.m4a`), also over your own music.

```json
"soundtrack": "calm",
"sfx": { "volume": 0.3 }
```

`"soundtrack"` is `true` (the default), `false` for no music, a mood (`upbeat`, `calm`, `bold`, `elegant`), or `{"mood": "calm", "volume": 0.8}`. `"sfx"` is `true` (the default), `false`, or `{"volume": 0.5}`. From the command line: `--soundtrack off|on|calm|...` and `--sfx off|on`. The made-up music is simple background music; for a signature sound, bring your own track:

Bring your own music file (`.mp3`, `.m4a`, `.aac`, `.wav` or `.ogg`) that you have the right to use. It plays from `start` seconds into the file, at `volume` (0 to 2, default 0.8), fades in over `fadeIn` seconds (default 1) and out over `fadeOut` seconds (default 2) at the end of the video. If the track is shorter than the video, it is looped with FFmpeg to fill it; if it is longer, it is cut at the end of the video. With a voiceover the music is turned down while the voice speaks (see below).

With `"beatSync": true` the tempo and beats of the music are detected with FFmpeg, and each scene cut moves to the nearest beat (at most 0.45 s away) when both scenes stay within their length limits; the total length does not change. `generate` reports the tempo and how many cuts landed on a beat. Music without a steady pulse is left as planned, with a note. The detection works best on music with clear drums or note attacks.

**A music library.** Point `"music"` at a folder of your own tracks (`"music": "music/"`, or in a [brand kit](#brand-kit) so every product shares it) and each video takes the track that fits its mood: the soundtrack mood if set, else its style's (`upbeat`, `calm`, `bold`, `elegant`), or `"music": {"src": "music/", "mood": "calm"}`. A track's mood comes from `tracks.csv` in the folder (`file,mood` a line), else from words in its name (`calm-piano.mp3`, `epic-drive.mp3`, `欢快.mp3`), else from its tempo. Tracks long enough for the video come first, and products of the same mood take different tracks, so a batch does not all sound the same. Cuts follow the picked track's beat (`"beatSync": false` to turn that off), and the build notes name the track and why. Use only music you have the right to use.

### Voiceover

`"voiceover": true` (or `--voiceover on`) adds a narration in the video's language, read from the product's own copy: the name and tagline in the opener, the close-up captions, the first three specs, each selling point, and the call to action. Nothing is added, and web and e-mail addresses are not read out. Each sentence is spoken separately and placed in its scene, so:

- a scene that needs more time for its sentences gets longer, by up to 4 seconds past its usual longest; sentences that still do not fit are left out with a note. A scene longer than 8 seconds gets a soft glow of the accent color drifting across its background, so the picture keeps moving while the voice speaks;
- with a `--duration`, other scenes get shorter within their limits, and in a short video the narration of the less important scenes (specs first, then close-ups and the other detail scenes, then selling points) is left out until it fits; the opener and closer always speak;
- the subtitles (`.srt`, `.vtt`) are the spoken sentences, shown exactly while they are spoken;
- the music is turned down to `duck` (default 0.35 of its volume) under the voice, with short ramps;
- the voice is normalized to a steady loudness; the check after rendering measures the mix.

Your own lines go in `"script"`, by scene id (`spotlight-2`, `clip-1`, `custom-<id>`) or shot (`intro`, `detail`, `specs`, `features`, `outro`, ...); `""` or `false` keeps a scene quiet. Translate them in `translations.<lang>.voiceover.script`. Numbers and units are spoken in words ("750 ml" is read "seven hundred fifty milliliters"), while the subtitles keep them as written. A video clip scene cannot get longer than its footage, so its line is read up to 25% faster, or sentences are left out with a note.

```json
"voiceover": {
  "engine": "auto",
  "voice": "kokoro",
  "speed": 1,
  "duck": 0.3,
  "script": { "outro": "Request a sample today.", "gallery": false }
}
```

Voices (`engine`):

| Engine | What speaks | Needs |
| --- | --- | --- |
| `system` | The computer's own voice: `say` on macOS, Windows speech, espeak-ng on Linux | Nothing on macOS and Windows (a language's voice must be installed in the system settings); `apt install espeak-ng` on Linux |
| `local` | Natural neural voices on your computer: Kokoro (English, Mandarin) and Piper voices (German, Spanish, French, Portuguese, Russian, Arabic, English, Mandarin) | `opm setup voice kokoro` (147 MB) or `opm setup voice piper-de` (67 MB each) |
| `command` | Any program that writes a WAV file, such as [Piper](https://github.com/OHF-Voice/piper1-gpl): `"command": "piper -m voices/en_US-amy-medium.onnx -f {out}"`. The text is on stdin and in `{text}` / `{textFile}`; also `{lang}`, `{voice}`, `{speed}` | That program |
| `http` | An OpenAI-compatible `/v1/audio/speech` endpoint: a speech server on your computer (`"url": "http://127.0.0.1:8880/v1/audio/speech"`), or OpenAI's with your key in `OPENAI_API_KEY` (or `OPM_TTS_API_KEY`) | Optional; the key is read from the environment only |
| `auto` (default) | A local voice model that speaks the language when one is installed, otherwise the system voice | |

`voice` names the voice: a local model (`kokoro`, `kokoro:5` for its speaker 5, `piper-de`), a system voice (`Samantha`, `Microsoft Zira Desktop`, `en-us`) or an API voice. `--voice NAME` sets it from the command line. `opm voice list` shows the voices this computer has and which one each language would use; `opm voice test "Hello" --lang en` writes a WAV to listen to. Spoken sentences are cached in `~/.opm/cache/voice` (or `$OPM_HOME`), so other formats and later runs do not speak them again. The project's `meta.json` lists every sentence with its time, and `assets/voice.m4a` is the voice track.

Japanese, Korean and Traditional Chinese have no local voice model yet: they use the system voice (macOS: Kyoko, Yuna, Meijia; Windows: the language's speech pack; Linux: espeak-ng, which sounds robotic). Have a native speaker listen before publishing.

#### Word-by-word captions

`"captions": true` (or `--captions`) burns big captions of the voiceover into the picture, the way short videos on TikTok and Reels show them: a few words at a time on a dark box, the word being spoken lit up in the accent color (or in yellow when the accent is too dark to read on the box). Chinese and Japanese are split into words, not single characters. On 9:16 the captions stay inside the area TikTok, Reels and Shorts leave clear (above their caption and left of their buttons), and `check` measures them like any other text. `{"position": "middle", "size": 1.2}` moves them to the middle and makes them larger (0.6 to 1.6).

The time of each word is worked out from the voice: every sentence is its own clip, so its start and end are known, and inside it the words are spread over the part where the voice is heard by their length, with a short extra pause after commas. This is close but not exact (no speech recognition is used); a long word read quickly can light up a little early or late. Captions need the voiceover; without it `generate` says so and leaves them out.

### More scenes

```json
{
  "clips": [{ "src": "assets/pour.mp4", "start": 2, "duration": 4, "caption": "Pours without dripping", "sound": false }],
  "variants": [
    { "image": "assets/teal.png", "name": "Lagoon" },
    { "image": "assets/sand.png", "name": "Sand", "note": "Matte finish" }
  ],
  "steps": ["Fill with ice and water", "Twist the cap until the seal stops", "Clip the loop to your pack"],
  "box": { "items": ["Bottle", "Steel cap", "Spare seal"], "image": "assets/box.png" },
  "dimensions": { "width": "Ø 78 mm", "height": "265 mm", "depth": "78 mm", "weight": "390 g", "image": "assets/front.png" },
  "promo": { "text": "-15%", "detail": "Trade show orders" },
  "cta": { "headline": "Request a sample", "detail": "sales@tidewren.example", "url": "https://tidewren.example/trailflask" }
}
```

- **`clips`** (up to 8): your own footage (`.mp4`, `.mov`, `.m4v`, `.webm` or `.mkv`). Each clip is one scene that fills the frame. When its shape differs from the video's (16:9 footage in a 9:16 video), the crop follows the product: opm finds it against the background a few times a second and pans smoothly with it. `"framing": "center"` crops from the middle instead, and `{"x": 0.7, "y": 0.5}` keeps that point of the shot (as a share of its width and height) in view. Following works best on a plain table or backdrop; on a busy scene opm crops from the middle and says so. `start` is where in the file to begin, `duration` caps how much of it is used (a clip scene is never longer than the footage you give, and at most 8 seconds). The clip is converted to H.264 with FFmpeg into the project; its own sound is dropped unless `"sound": true`. The caption sits on a solid panel so it stays readable over any footage.
- **`variants`** (2 to 4): one photo and a name per color or model, with an optional short note. Use the same angle and framing for each photo.
- **`steps`** (2 to 4): text, or `{"text": ..., "image": ...}`. Give every step a photo or none. In 16:9 steps with photos are shown in columns; otherwise as a numbered list next to the photo of the current step (or the hero photo).
- **`box`**: up to 8 items, and an optional photo (default: the hero photo).
- **`dimensions`**: `width` and/or `height` (required), `depth`, `weight`, as text with units. The size drawing measures the product in the photo (from its transparent or plain background) and draws the lines along its edges, so use a straight front view (`image`, default: the hero photo). Nothing is converted or calculated: the values are shown as you write them. In 9:16 the values are listed at the top, inside the safe area, and the lines carry no labels.
- **`promo`**: a short badge (`text` up to 16 characters, `detail` up to 40) on the opener and the closer. Write only offers you actually make.
- **`cta.url`**: a web, `mailto:` or `tel:` link turned into a QR code on the closing scene (made locally, no service involved), with a "Scan to learn more" line in the video's language (`labels.scan`). With `"qrLogo": true` the brand logo sits in the middle of the code, which then uses the highest error correction level. Scan the rendered video with a phone before you publish it.

### Choosing footage: opm footage

When you have more footage than the video needs (for example a folder of clips from an AI video generator), let opm look through it and choose:

```sh
opm footage footage/ --product product.json --write            # choose shots, put them in "clips"
opm footage footage/ --product product.json --write --layout lead   # the video is opener, footage, closer
opm make product.json
```

- Every video file in the folder is split into shots at its hard cuts (FFmpeg scene detection); pieces shorter than 1.5 s are left out.
- Each shot's picture is checked: soft, dark, washed out, a still picture, sudden jumps or flashes, and camera shake (FFmpeg vidstabdetect; a steady pan or zoom is not shake). Badly soft or badly lit shots are set aside; a shaky shot is set aside, or only its longest steady stretch (at least 1.5 s) is kept.
- A vision model looks at three still frames of each shot (start, middle, end) with the product's name and selling points: what it shows, how clearly the product is in it, which selling point it fits, a 1-10 rating for a product ad, visible flaws (warped hands or fingers, objects that melt or change shape, garbled text, flicker) and the part worth keeping. Shots with such flaws, rated under 5, or without the product are set aside. Claude by default (`ant auth login` or `ANTHROPIC_API_KEY`); `--engine doubao`, `grok`, `gemini` or `qwen` for those providers, or any OpenAI-compatible vision model with `--engine openai --url ... --model ...` (see [Model providers](#model-providers-claude-openai-doubao-grok-gemini-qwen)). Only the still frames are sent, never the video files. `--engine none` sends nothing and ranks on the picture checks alone, which cannot see warped hands or garbled text.
- The best shot for each selling point comes first, in the order of the selling points, then the best of the rest, at most two from one file and `--max` in all (default 6, at most 8). Each keeps only its good part (no more than 8 s), with the first and last 0.2 s trimmed.
- `<folder>/opm-footage/` gets `footage-report.md` (every shot, its checks, the model's notes, why it was or was not chosen), `footage-report.json` and `footage-sheet.jpg` (the middle frame of each shot).
- `--write` replaces `"clips"` in product.json with the chosen shots, each with `start` and `duration`, and a caption only when the model matched the shot to a selling point (the selling point's own words). The old file is kept once as `product.json.footage-backup`. `--layout lead` also sets `"shots"` to opener, footage and closer (with your bumpers when you have them); the default, `mix`, leaves the shots as they are.
- `--theme "one sentence"` tells the model what the video is about when there is no product (an event, a factory visit): it then rates how clearly each shot shows that subject, and sets off-topic shots aside. `--local` is `--engine none`: nothing leaves the computer.
- Watch the chosen shots before you post: the checks find likely problems, not every one.

### One sentence to a video: opm recap

For a recap of an event, a trade show or a factory visit: a folder of footage and one sentence in, a product.json out.

```sh
opm recap footage/ --theme "Highlights from our booth at the robotics expo"
opm make footage/product.json --format portrait
```

- The footage is reviewed as `opm footage` does, with the theme as the subject to look for, and the best shots (up to `--max`) become the clips.
- A still from the middle of the best shot is the opener's picture (`opm-footage/hero.jpg`), and the video is opener, footage, closer with `"layout": "footage"` (full frame, no product card).
- With a model, it drafts the title, the line under it, a caption for each shot (a plain label of what is seen) and the closing line, in the theme's language (or `--lang`), from the theme and what the shots show only: no numbers, names or claims of its own. The command prints what was drafted; check it before you post. Without a model (`--local`) the theme is the title and the clips have no captions.
- Order: the shot that grabs attention most comes first (the feed's first second), then from wide to close; the scene cuts still land on the music's beat. Without a model: the best-rated shot first, the rest as filmed.
- The cover: the opener's picture is the sharpest of five stills of the best shot, with the title on it. With a model, 3 to 5 hashtags are drafted too, for `opm pack` (now also for LinkedIn).
- `--to en,es` translates the drafted text as well (`"translations"`, marked machine translated), so `opm make product.json --lang all` makes one video per language. Speech subtitles stay in the language spoken.
- It writes `<folder>/product.json` (`--product` for another file; `--force` to replace one, kept as `.recap-backup`). Add a logo, colors and a closing link to it as for any product. `--speech` turns on subtitles of what is said in the clips (below). MCP tool `recap_footage`.

### Footage from links: opm fetch

```sh
opm fetch https://drive.google.com/file/d/.../view https://example.com/booth.mp4 --out footage/
opm fetch links.txt --out footage/      # one link a line
```

Direct file links and Google Drive or Dropbox share links ("anyone with the link") are downloaded into the folder under their own names. A link that opens a web page instead of a file, or a file that is not a video, is reported and the rest go on. Drives whose share links need a sign-in to download (Baidu Netdisk, Aliyun Drive, Quark, 115, Weiyun) cannot be fetched: download from their app, or share from a drive that gives a public link.

### Many events at once and your brand

- `opm recap events/ --each` writes a product.json in every sub-folder that holds footage, then `opm batch events/ --format portrait` makes all the videos. Each folder's theme comes from `events/themes.csv` (`folder,theme` a line), else from `--theme "{folder} highlights"`, else the folder's name.
- A `brand.json` next to the footage folder (or in it, or `--brand FILE`, or `--brand @team-template`) is used as the [brand kit](#brand-kit): logo, colors, fonts, music, and its bumpers open and close the video. Its closing link stays under the drafted closing line. Write it once; every recap uses it.

### Footage from different cameras, names and the logo

- **Color and sound brought together.** Footage from different phones, cameras and AI video tools rarely matches: one clip is warmer, one darker, one much louder. Each clip is measured and moved toward the middle of the set: brightness, saturation and color cast, and its own sound to the voiceover's level. The changes are small and capped (light ±10%, color 0.75 to 1.3x, sound ±12 dB), so a clip keeps its character. The build notes say what changed per clip; `"matchClips": false` uses the clips as they are.
- **Whole sentences.** A clip that plays its own sound and has a `"transcript"` plays all of its footage (up to 15 s) instead of being cut at 4.5 or 8 s. `opm speech --write` and `opm recap --speech` also move each clip's start and end to where someone starts and stops speaking (up to 3 s either way), so no sentence is cut in half; they print what moved.
- **Name bars.** A `people.csv` in the footage folder (`file,name,title` a line, the title optional) gives `opm recap` who speaks in which file; the clip gets `"speaker": {"name": ..., "title": ...}` and the video shows a name bar. Write `"speaker"` by hand on any clip too. Names come only from you: nothing guesses who is on screen. Titles are translated with the rest; names are not.
- **Logo in the corner.** The brand logo sits small in the top-right corner of every footage scene; without a logo, the brand name does. `"brand": {"watermark": "bottom-left"}` (or `top-left`, `bottom-right`) moves it; `false` turns it off. In 9:16 it stays at the top of the platforms' safe area, on its side, because their buttons cover the corners.

### Shorts ready to post: a hook, their own words, clean sound, and who is talking

```bash
opm quotes keynote.mp4 --theme "Our new robot arm" --count 4 --product product.json --shorts
opm make product.json --format 9:16 --versions shorts --pack tiktok,reels,shorts
opm setup speakers                                # once, optional (35 MB): who talks when
```

- **A hook in the first seconds.** Each short from `--shorts` opens on its strongest line (the one the audience answered, or the one with the theme's words), up to 4.5 s, before the opener; a short from `opm reactions` opens on the applause. Write `"hook"` in a version yourself as a clip of its own: it plays first and not again.
- **Each short has its own words.** A short gets its own title, description and hashtags (`"post"`, `"tagline"`, `"hashtags"` in its version), drafted by the model from the quote alone, so nothing is added that was not said; without a model, from its strongest line. post.txt and `opm pack` use them instead of the product's feature list. Edit or delete them freely.
- **Cleaner voices.** Clips of someone talking (with a transcript or speech subtitles) get rumble and steady background noise taken down, about 10 dB on a noisy test, before the loudness match. `"denoise": false` on a clip keeps the sound as recorded.
- **Every short packed per platform.** `--versions shorts` renders all the shorts; `--pack` puts each into a folder per platform with its own caption. In the default output folder a version other than the main video now gets its own folder (with `--out` it is named as before).
- **Who is talking.** With `opm setup speakers` (pyannote segmentation, MIT, and a 3D-Speaker embedding model, Apache-2.0, on this computer), `"speakers": [{"name": ...}, ...]` on a clip, or several rows for one file in people.csv, names the people in the order they first speak: the name bar changes with the speaker, and with `opm setup face` a vertical crop follows the face whose mouth moves while each one talks. Names come only from you. Without the add-on or the list, nothing changes.
- A product can now have up to 12 versions (8 shorts and a teaser fit).

### One talk, several shorts; captions on the beat of the voice; the product while they talk

```bash
opm quotes keynote.mp4 --theme "Our new robot arm" --count 4 --product product.json --shorts
opm make product.json --format 9:16          # the full video plus short-1 ... short-4
```

- **Several shorts from one long video.** `--shorts` on `opm quotes` or `opm reactions` makes each passage a video of its own as well: versions `short-1`, `short-2`... with the opener, the clip at its own length and the closer. `opm make` builds them next to the full video (`--versions short-2` for one). Running the command again does not add the same passage twice.
- **Captions lit as each word is said.** Speech captions already light up the word being spoken; the time of each word now comes from the speech recognizer itself when it gives one (SenseVoice does), instead of being spread over the line by length. `opm quotes` keeps these times in the transcript (`"at"`). Lines whose words the recognizer wrote differently ("twenty" for "20"), translated lines and Whisper lines are spread as before.
- **The product while the speaker goes on.** A clip of someone talking (with a transcript or speech subtitles) that plays 8 s or longer cuts to the product photos (gallery, details, then hero) for 2.2 s now and then, up to three times, while the sound carries on. Not in the first 2.5 s or the last 2 s. `"cutaways": false` on the clip stays on the speaker. Crowd-reaction clips (sound but no transcript) are left alone.
- **Crowd reactions retuned on a real recording.** Applause in a broadcast or a phone recording is often no louder than the talk, so it is now found by being steady and noisy rather than loud.
- **Crop preview in the studio.** Each clip in `opm studio` has **Preview crop**: the player shows the frame the chosen format will keep, following the face or product as the video will, and plays a tightened clip as it will be cut, skipping the pauses and showing the punch-in on every other part.

### Speakers framed, cuts that read, and the moments the room liked

```bash
opm setup face                                    # once, optional: a 1.3 MB face model (MIT) on the cut-out runtime
opm reactions keynote.mp4 --count 3 --product product.json
```

- **Cuts that read as a second camera.** When pauses are cut out of what someone says, every other part is 8% closer, so each cut looks like a switch to another camera rather than a jump. It zooms toward the clip's `"framing"` point when it is one, otherwise a little above the middle where a face usually is. `"punchIn": false` on a clip keeps every part as shot.
- **Vertical crops follow the face.** With `opm setup face` installed, a clip with its sound cropped to another shape (16:9 footage in a 9:16 video) follows the face of whoever speaks, on this computer; the person on screen keeps the frame while someone else passes, and a crowd counts as no face. Without the add-on, or when there is no clear face, crops follow the product or what moves, as before. `"framing": "center"` turns it off.
- **Applause, cheering and laughter as highlights.** `opm reactions <video>...` listens for crowd reactions (loud, noisy and steady, unlike speech) with no model and no key, and prints the strongest moments, each with the `--lead` seconds before it (default 6: the line that got the reaction). `--product product.json` adds them as clips with their sound. `opm quotes` also favours passages the audience answered. Listen to them before posting: a loud machine or music can sound like a crowd.

### The best quotes, no pauses, and a teaser

```bash
opm quotes talk.mp4 --theme "Our new robot arm at the automation expo" --count 3 --product product.json
```

- **`opm quotes <video>...`** finds the best things said in long footage: a talk, a panel, an interview at the booth, a live stream. The video is written down on this computer (needs `opm setup speech`), cut into passages of whole sentences 4 to 15 s long, and a model picks the ones that say most about `--theme` (`--local`: by length, whole sentences and the theme's words). It prints them; `--product product.json` adds them as clips, each with its sound on and its `"transcript"`, so they get subtitles and translate with the rest. Listen to them before posting.
- **Pauses cut.** A clip that plays its own sound and has a `"transcript"` plays only what is said: pauses longer than 0.6 s, and lines of nothing but "um", "嗯" or "那个", are cut down to a breath, with a short fade so the cuts do not click. The subtitles move with it, and the notes say how many seconds went. `"tighten": false` on a clip keeps its pauses.
- **A teaser next to the full video.** With 3 or more clips, `opm recap` also writes a 15 s version called `teaser` with the three strongest shots (`"versions"` and `"keepClips"` in product.json); `opm make` builds both. `--no-teaser` leaves it out. Any short `"duration"` now leaves out the last clips before it leaves out the footage.
- **A voiceover.** `opm recap --voiceover on` adds narration read by a voice on this computer. With a model, it drafts one line for the opener, one per clip sized to the clip's length, and one for the closer, from the theme and what the shots show (printed with the other drafts to check); without one, the title, the line under it and the captions are read. Clips that play their own sound are never talked over, and the music goes down under the voice.

### Is the model set up? opm models

`opm models` lists the engines that have a key in the environment and sends each a small red picture: it says whether the key works, the model exists and it takes images, and how long it took. Run it before a long review; `--engine doubao --model NAME` checks one.

### Shots to generate or film: opm shotlist

Before you make footage with an AI video tool (Jimeng, Kling, Runway, Sora...) or a camera, get a shot list:

```sh
opm shotlist --theme "Highlights from our booth at the robotics expo" --out footage/
opm shotlist --product product.json --count 8 --out footage/
```

It writes `shotlist.md` (shot, length, purpose and prompt for each) and `prompts.csv` (file name and prompt). The plan starts with a hook, goes from wide to close, and ends on a calm shot; prompts ask for a steady camera and avoid text, logos and close-ups of hands, which generators often get wrong. With a model it is written for your theme and selling points; with `--local` it is a template to edit. Save each clip under its file name next to `prompts.csv`: `opm footage` and `opm recap` read the prompts (or `--prompts FILE`; a line is `file name,prompt`, as Excel saves a CSV) and set aside a clip the model says does not show what its prompt asked for.

### Subtitles of speech in the clips (optional add-on)

`"speech": true` on a clip reads what people say in it, on your computer (no upload), and shows it as captions over the clip, word by word, and in the `.srt`/`.vtt` subtitles:

```sh
opm setup speech                 # SenseVoice (166 MB): Mandarin, English, Japanese, Korean, Cantonese
opm setup speech whisper-base    # Whisper (208 MB; tiny 116 MB, small 639 MB): 99 languages
opm speech clip.mp4 --lang zh-CN # try it: writes clip.speech.srt and prints the lines
```

```json
"clips": [{ "src": "footage/interview.mp4", "sound": true, "speech": true }]
```

- Voice activity detection (Silero VAD) finds where someone speaks; SenseVoice or Whisper (sherpa-onnx, the runtime the local voices use) writes it down in the product's language. The first installed model that knows the language is used.
- Sound tags ("(laughs)", "[Music]"), sign-off lines recognizers make up over noise and blips under 0.6 s are dropped. A line cut by the end of the clip is kept only when most of it is still heard.
- The clip's own caption moves to the top while the speech subtitles show (16:9, 1:1, 4:5). Results are cached, so a second build reads nothing again.
- `opm speech --write product.json` writes what is said into each clip with `"speech"` as its `"transcript"` (lines with seconds in the video file). Correct the text there if a word was misheard. A transcript is text like the rest: `opm translate` translates it, so the English version shows English subtitles of the Chinese speech. `opm recap --speech` writes transcripts when the speech add-on is set up. A clip with a transcript is not read again.
- `"speech": "zh-CN"` (a language code) names the language spoken; `true` means the product's language. Use a code when the product has translations, so an English version still reads Chinese speech as Chinese. `opm recap --speech` writes the code and turns the clip's sound on.
- The music is turned down (to the voiceover's `duck` level, 35% by default) while speech is heard, and for the whole of any clip that plays its own sound without `"speech"`.
- Read the subtitles before posting: crowd noise at a show can be misheard as words. Leave `"speech"` off for clips without real speech.

Clips are cropped to the video's shape following the subject: the product when it stands out from a plain background, otherwise (a trade show floor, a factory) what moves in the picture, such as people and machines at work.

**`"layout": "footage"`** (set by `opm recap` and `--layout lead`, or by hand) is for videos built on footage, such as an event recap. The opener and closer show `images.hero` full frame under a dark gradient with a large title, instead of the product card with its circle, and each clip scene runs as long as its footage (up to 8 s) instead of 4.5 s. Use a frame of the footage or a full photo as `images.hero`: it is cropped to fill the frame, so a cut-out product photo does not suit it.

### Reviews, marks, comparison, before/after

```json
{
  "reviews": [{ "text": "Kept my coffee hot through a full shift.", "author": "M. Ortega", "rating": 5, "source": "Trade buyer" }],
  "certs": [{ "name": "LFGB", "image": "assets/lfgb.svg", "note": "Food contact" }, "BPA free"],
  "compare": {
    "columns": ["Trailflask 500", "Trailflask 750", "Trailflask 1000"],
    "rows": [{ "label": "Capacity", "values": ["500 ml", "750 ml", "1000 ml"] }],
    "highlight": 1
  },
  "beforeAfter": { "before": "assets/blank.png", "after": "assets/printed.png", "caption": "Your logo, printed on every bottle" }
}
```

- **`reviews`** (up to 3): `text` (up to 140 characters), optional `author`, `source` and `rating` (1 to 5, halves allowed). They are shown exactly as written and `validate` always reminds you: use only real reviews that you have permission to quote.
- **`certs`** (up to 6): a name, or `{"name", "image", "note"}`. Without an image a plain check seal is drawn. Show only marks the product actually holds; the tool cannot check them.
- **`compare`**: 2 or 3 `columns` (model names) and up to 6 `rows`, each with one value per column. `highlight` is the column number (from 0) to stand out, usually the product in the video.
- **`beforeAfter`**: two photos with the same framing, and an optional caption. The wipe stops halfway so both stay visible; the photos keep their shape.

### Your own scenes (HTML and CSS)

When no built-in shot fits, write the scene yourself:

```json
"customScenes": [
  { "id": "warranty", "file": "scenes/warranty.html", "duration": 4, "after": "certs",
    "text": { "years": "2 years", "headline": "Two-year warranty on every bottle" } }
]
```

The file is an HTML fragment with an optional `<style>`:

```html
<style>
  .custom-warranty .years { position: absolute; left: 8%; top: 20%; font-size: 120px; font-weight: 800; color: var(--primary); }
  .fmt-portrait .custom-warranty .years { left: 120px; top: 300px; }
</style>
<div class="years" data-enter="up">{{text.years}}</div>
<div class="headline" data-enter="fade" data-delay="0.5">{{text.headline}}</div>
<img class="photo" src="{{hero}}" alt="{{name}}" data-enter="left" />
```

- **Text:** `{{text.KEY}}` comes from the scene's `text` (translations can replace it), and `{{name}}`, `{{tagline}}`, `{{sku}}`, `{{brand.name}}`, `{{cta.headline}}`, `{{cta.detail}}`, `{{promo.text}}`, `{{features.1}}`, `{{specs.1.label}}`, `{{specs.1.value}}` from the product. Images: `{{hero}}` and `{{logo}}`. Every value is HTML-escaped. An unknown placeholder is an error.
- **Files:** images, video and fonts referred to by a relative path (`src`, `poster`, `url(...)`) are copied into the project. Links to the internet are flagged, because rendering is offline.
- **Layout:** the scene is 1920x1080, 1080x1920, 1080x1080 or 1080x1350. Use `.fmt-landscape`, `.fmt-portrait`, `.fmt-square` and `.fmt-feed` to lay it out per format, and the brand colors as CSS variables (`--primary`, `--accent`, `--bg`, `--text`, `--muted`). In 9:16, keep text between 120 and 780 px across and 290 and 1240 px down (up to 880 px across above 840 px down): the area TikTok, Instagram Reels and YouTube Shorts all leave clear of their buttons. `check` reports overflow, contrast and safe-area problems in your scene like in any other.
- **Motion:** `data-enter="fade|up|down|left|right|scale"` with optional `data-delay` and `data-duration` (seconds) animates an element in. For more, a `<script data-opm-motion>` block holds GSAP timeline lines such as `tl.to(S+" .photo",{scale:1.05,duration:D-1},T+1)` (`S` is the scene, `T` its start, `D` its length). No other scripts are allowed.
- `duration` is 2 to 10 seconds (default 4); `after` places the scene right after a shot; up to 4 scenes. Without `after` they come before the closer.

### Theme file

A theme holds a brand's look in one file that many products can share (`"theme": "themes/harbor.json"`, or in a brand kit):

```json
{
  "name": "Harbor",
  "extends": "minimal",
  "colors": { "primary": "#0B3D4A", "accent": "#E36414", "background": "#EEF2F1", "text": "#0E1B22" },
  "motion": { "speed": 1.1, "distance": 0.9, "ease": { "power3.out": "expo.out" } },
  "transition": "slide",
  "look": { "radius": 8, "shadow": "soft" },
  "fonts": { "heading": "fonts/Brand-Bold.woff2" },
  "css": "harbor.css"
}
```

- `extends`: the style it starts from. `colors`, `look` and `fonts` work like the product's own fields; the product's `brand.colors` still win.
- `motion.speed` stretches all animation times (0.5 fast to 2 slow), `motion.distance` scales how far things travel (0 to 2), `motion.ease` swaps GSAP eases.
- `transition`: how one scene leaves for the next: `lift` (default), `fade`, `slide`, `zoom` or `cut`. In 9:16, `slide` fades out in place, so text never crosses the edge of the safe area.
- `css`: a stylesheet added after the built-in one (up to 100 KB, no `@import` or files from the internet). Target shots with `.shot-specs`, formats with `.fmt-portrait` and themed scenes with `.has-theme`. Run `check` after changing it: CSS can push text out of its box.

Paths in a theme are relative to the theme file. Setting `style` in the product as well uses that style instead of the theme's base, with a warning. `examples/tidewren-bottle-pro/themes/` has a complete example.

### Brand bumpers

```json
"bumpers": { "open": "assets/logo-sting.mp4", "close": { "src": "assets/end-card.png", "duration": 2, "fit": "cover" } }
```

A short video or image of your own before the opener (`open`) and after the closer (`close`): a logo animation, an end card, a legal line. Video: up to 6 s from `start`, muted unless `"sound": true`. Image: 2 s by default (1 to 6). `fit` is `contain` (the whole frame, on the brand background) or `cover` (fills the frame, edges cropped). Bumpers keep their length when the video has a target length.

### Versions

```json
"versions": [
  { "name": "short", "duration": 15, "shots": ["intro", "features", "outro", "brand-out"] },
  { "name": "classic", "style": "classic", "theme": null }
]
```

Each version changes some of `style`, `theme`, `duration`, `shots`, `tagline`, `cta`, `promo`, `music`, `labels` and `hashtags`; everything else comes from the product. `make` and `generate` make the product as written (`main`) plus every version, in `<out>/<version>/`; `--versions short`, `--versions main,short` or `--versions main` choose. Options on the command line (for example `--duration 30`) win over a version. Versions combine with `--lang`: `<out>/<version>/<language>/`. Compare them on the review page.

### Brand fonts and look

```json
"brand": {
  "fonts": { "heading": "fonts/Brand-Bold.woff2", "body": "fonts/Brand-Regular.woff2" },
  "look": { "radius": 12, "shadow": "soft", "motion": "calm" }
}
```

- `fonts.heading` is used for product names, titles, numbers and the call to action; `fonts.body` for everything else. `.woff2`, `.woff`, `.ttf` or `.otf`; the file is copied into the project as is, so check that its license allows use in video. Characters the font does not have (for example Chinese in a Latin-only font) fall back to the built-in Noto fonts.
- `look.radius`: corner radius of cards and photo cards in pixels (0 to 60). `look.shadow`: `none`, `soft` (the style's own) or `strong`. `look.motion`: `calm` (25% slower), `normal` or `lively` (20% faster), on top of the style's own pace.

Both can live in a brand kit.

### Several languages

Write the product once and add the text of other languages under `translations`:

```json
"language": "en",
"translations": {
  "zh-CN": {
    "name": "Trailflask 750 真空保温不锈钢水壶",
    "features": ["双层真空保温", "宽口径，可放冰块"],
    "specs": [{ "label": "容量" }, { "label": "材质", "value": "18/8 不锈钢" }],
    "images": { "details": [{ "caption": "带提环的防滑钢盖" }] },
    "cta": { "headline": "申请样品" }
  }
}
```

A translation only holds text. Lists of objects (`specs`, `images.details`, `variants`, `steps`, `clips`) are merged item by item, so a spec label can be translated while its value and every image path stay as in the product; lists of text (`features`, `box.items`) are replaced. `--lang zh-CN` makes the Chinese video, `--lang en,zh-CN` or `--lang all` one video per language in `<out>/<language>/`. Write the translations yourself, or have a model draft them:

```bash
export ANTHROPIC_API_KEY=...            # or: ant auth login
node dist/cli.js translate product.json --to zh-CN,ja
# any OpenAI-compatible endpoint (OpenAI, a local server, ...):
OPM_LLM_API_KEY=... node dist/cli.js translate product.json --to de --engine openai --url https://api.example.com/v1 --model NAME
```

`translate` sends only the text (name, tagline, selling points, spec labels and values, captions, call to action, the voiceover script; never paths, links or the brand name) to the model, Claude (`claude-opus-5-5`) by default, and writes `translations.<language>` into `product.json`. It points out numbers that the translation lost. Each language it writes carries `"machineTranslated"`: `validate` and `make` warn about it until someone who reads the language has checked the text and deleted that key. `--dry-run` prints the translation without writing; an existing translation is kept unless `--force`. The key is read from the environment only (`ANTHROPIC_API_KEY` or `ant auth login`; `OPM_LLM_API_KEY` or `OPENAI_API_KEY` with `--engine openai`).

## Commands

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format FORMATS] [--shots a,b,c] [--duration SECONDS] [--style STYLE] [--force]
node dist/cli.js render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [generate options] [render options] [--only cover|preview] [--skip-check]
node dist/cli.js import <products.csv|products.xlsx|shop export> [--out DIR] [--brand brand.json] [--offline] [--force]
node dist/cli.js batch <folder> [--out DIR] [generate and render options] [--jobs N] [--retry-failed] [--changed-only] [--skip-check] [--generate-only]
node dist/cli.js watch <folder> [--out DIR] [batch options] [--interval 3] [--settle 5] [--once] [--pack PLATFORMS]
node dist/cli.js shop pull|sync <shop.json> [--every 15m] [batch options] [--pack PLATFORMS]
node dist/cli.js pack <output-folder> [--platforms tiktok,reels,...] [--out DIR] [--zip]
node dist/cli.js template add|list|update|remove|check|new ...
node dist/cli.js qc <video.mp4>... [--preset PRESETS] [--json]
node dist/cli.js check <project-dir> [--json]
node dist/cli.js preview <project-dir> [--out DIR]
node dist/cli.js cover <project-dir> [-o FILE.png] [--at SECONDS]
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor [--fix]
node dist/cli.js setup [list] | ffmpeg [--from FOLDER] | chrome | voice [MODEL...] | cutout [--model NAME] [--from FILE] | speech [MODEL] | face [--from FILE] | speakers
node dist/cli.js voice list [--lang L] | test "text" [--lang L] [--voice NAME] [--engine E] [-o FILE.wav]
node dist/cli.js cutout <photo>... [--out DIR] [--model NAME]
node dist/cli.js view [folder] [--port 4173] [--no-serve]
node dist/cli.js studio [product.json] [--format FORMAT] [--port 4180]
node dist/cli.js translate <product.json> --to LANGS [--engine anthropic|openai] [--model NAME] [--url URL] [--force] [--dry-run]
node dist/cli.js mcp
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

Generate options also include `--soundtrack on|off|MOOD` and `--sfx on|off` (see [Music](#music)), `--voiceover on|off`, `--voice NAME` and `--captions` (see [Voiceover](#voiceover)), `--cutout` (see [Cut-outs](#cut-outs-from-busy-photos-optional-add-on)), `--lang LANGS` (see [Several languages](#several-languages)), `--versions NAMES` (see [Versions](#versions)) and `--fps 24|25|30|50|60` (default 30). Render options:

- `--quality draft|standard|high`.
- `--resolution 1080p|1440p|4k`: 16:9, 9:16 and 1:1 can be rendered at 2560 or 3840 pixels wide (or tall), 4:5 at 1440x1800 or 2160x2700. The layout is the same; Chrome draws it at a higher pixel density, so text and drawings are sharp, while photos and footage are only as sharp as the files you supply.
- `--skip-qc`: skip the check after rendering (see below).
- `--export gif,webm`: also write a GIF (12 fps, 540 px on the short side, no sound, for places that take no video) and a WebM (VP9 and Opus) next to the MP4.
- `--only cover` or `--only preview` (with `make` and `batch`): check the projects and write only the cover image or the preview contact sheets, without rendering video.

`make` and `render` also write a cover image next to each MP4 (`landscape-cover.png` and so on): a full-resolution frame from late in the opener, when the name and photo are on screen, for marketplace thumbnails and video covers. `cover` makes the same image from a project without rendering, at any `--at` time.

### After rendering: check, subtitles, post text

After each render, `make`, `render` and `batch` check the MP4 with FFmpeg and print what they find:

- black stretches (an error) and a picture that does not move for more than 3.5 s (the last moment of the closer may hold still);
- a flat first frame, which shows as an empty thumbnail on platforms that use the first frame (upload the cover PNG instead);
- loudness (EBU R128): quieter than -24 LUFS or louder than -9 LUFS, or a true peak above -1 dBTP;
- with `--preset`, the platform's length and size limits: 180 s for YouTube Shorts and Instagram Reels, 90 s for Facebook Reels published through Meta's API, 4 GB for Instagram and Facebook (from the platforms' specs as summarized by [Sprout Social](https://sproutsocial.com/insights/social-media-video-specs-guide/), December 2026; limits change, check before posting).

`opm qc video.mp4 --preset tiktok,instagram` runs the same check on any MP4; it exits with code 1 on an error. `--json` prints the measurements. The check does not look at the content (for example whether the right product is shown) and does not replace watching the video.

Next to each MP4 there are also `NAME.srt` and `NAME.vtt`, subtitles of the text on screen timed to the scenes (for platforms that read captions, and for viewers with sound off), and `NAME-post.txt` with a title, a description (tagline, selling points, specs, offer, call to action) and `hashtags` from `product.json` (default: the brand name). All of it comes from `product.json`; nothing is written for you. The project folder has the same files as `captions.srt`, `captions.vtt` and `post.txt`.

`preview` writes one still per scene and a contact sheet (`<project>-preview/contact-sheet.jpg`) in a few seconds, so you can check text and photos before a full render.

`view` makes a read-only review page of an output folder (default `opm-out`): every video with its cover, a scene timeline you can click to jump to a scene, preview frames, GIF and WebM files, subtitles (shown in the player), post text, and the batch report with the quality check, with filters by format, language and version. Tick "Compare side by side" on 2 to 4 videos to play them next to each other with one play button and one time slider, for example two versions or two languages. It writes `opm-view.html` into the folder, which also works when opened as a file, and serves the folder on `http://127.0.0.1:4173/` until you press Ctrl+C (`--no-serve` only writes the file). The server answers only this computer, only reads files, and only serves videos, images, subtitles, post texts and pages inside the folder. Nothing on the page edits or deletes anything.

![Review page](docs/images/review-page.jpg)

`import` turns a spreadsheet into product folders; see [Spreadsheet import](#spreadsheet-import).

`batch` runs `make` for every `<folder>/<name>/product.json`, writing to `<out>/<name>/`. A product with errors is reported and skipped, and the others still run. At the end it writes `batch-report.json` and `batch-report.md` (result, length, files and notes per product) and exits with code 1 if any product failed. `--duration` and `--style` apply to every product; leave them out to use each `product.json`'s own. If the folder has a `brand.json`, it is the brand kit for every product that does not name its own.

`--jobs 2` renders two products at a time and splits the CPU between them; it prints one progress line per finished product. On a 4-core machine with four products in 9:16, `--jobs 2` took 150 s against 283 s one at a time (draft quality). More jobs need more memory (about 256 MB per Chrome worker). `--retry-failed` reads the earlier `batch-report.json` in `--out`, runs only the products that failed (after you fixed them) and updates the report; give it the same options as the first run.

`--changed-only` remembers in `<out>/.opm-state.json` what each product was made from: its `product.json`, the files it uses (photos, footage, music, fonts, theme, scene files and the files next to them, by size and modification time), the brand kit, the options and the tool version. On the next run with `--changed-only`, products where none of that changed are skipped and listed as "unchanged" in the report; changed products are made again. It does not notice changes inside a file whose size and time stay the same.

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

### Shop exports

`import` also reads a product export from Shopify (Products > Export, both the current column names such as `URL handle` and `Product image URL` and the older ones such as `Handle` and `Image Src`) or WooCommerce (Products > Export, the built-in CSV exporter) without renaming any column. It recognises the file by its columns and:

- groups Shopify rows by handle and skips WooCommerce variation rows as products;
- takes the name from the title (shortened at a word boundary with a note if it is too long for the screen), the tagline from the SEO description or the first sentence of the description, and up to four selling points from the bullet list (`<li>`) in the description, with the HTML removed;
- turns options and attributes into specs (`Color: Lagoon / Plum`), and options whose variants have their own photo into the `variants` scene;
- takes width, height, length and weight from WooCommerce into `dimensions` (with the units in its column names) and the weight from Shopify into a spec;
- downloads the product photos into `<folder>/images/`. `--offline` downloads nothing; products whose photos are only URLs are then skipped and listed.

Prices, stock, tags and SEO titles are not used. Read each generated `product.json` before rendering: descriptions are written for web pages, and only you can tell which lines belong in a short video.

```bash
node dist/cli.js import products_export.csv --brand brand.json --out shop
node dist/cli.js batch shop --preset social --jobs 2 --out shop-videos
```

### Brand kit

A `brand.json` holds what every product of a brand shares: `brand` (name, logo, colors), `style`, `language`, `labels`, `music`, `duration`, `cta` and `shots`. Point to it with `"brandKit": "../brand.json"` in `product.json` (or `import --brand`), or put it in the folder you run `batch` on. Values in `product.json` win over the kit; `brand.colors` are merged color by color. Paths inside the kit are relative to the kit file. A kit can also hold `customScenes` (since 0.7), and can come from a [team template](#team-templates) as `"brandKit": "@name"`.

`check` exits with code 1 when any text does not fit its box even at the smallest size, or when the HyperFrames layout, lint, runtime or contrast pass reports an error. Use it after editing a project by hand.

Run `npm link` once if you prefer to type `opm` instead of `node dist/cli.js`.

`generate` refuses to overwrite a project folder that is not empty unless you pass `--force`, so edits you made are not lost by accident.

## Into your workflow

### Shop API: Shopify and WooCommerce

`opm shop pull shop.json` reads the products straight from your store and writes one product folder each, the same way [shop exports](#shop-exports) are read. `opm shop sync shop.json` pulls and then makes videos (`batch --changed-only`) for the products that are new or changed in the store; with `--every 15m` it does that again every 15 minutes until you press Ctrl+C. Products that did not change in the store are not written again and not rendered again.

`shop.json` names the store and nothing secret:

```json
{ "platform": "shopify", "store": "your-store.myshopify.com", "query": "status:active tag:video", "out": "products", "brandKit": "brand.json" }
```

```json
{ "platform": "woocommerce", "store": "https://shop.example.com", "status": "publish", "out": "products" }
```

| Field | |
| --- | --- |
| `platform` | `shopify` or `woocommerce` |
| `store` | Shopify: `your-store` or `your-store.myshopify.com`. WooCommerce: the site's address. HTTPS only. |
| `out` | Product folders go here, relative to `shop.json` (default `products`) |
| `brandKit` | A brand kit for every product (relative to `shop.json`) |
| `query` | Shopify: which products, in Shopify's search syntax (default `status:active`; for example `tag:video` for only the products you tagged) |
| `status`, `category`, `tag` | WooCommerce filters (category and tag by id) |
| `limit` | At most this many products, for a first try |
| `units` | WooCommerce `{"weight": "kg", "dimension": "cm"}` when the store's settings cannot be read |
| `env` | Other environment variable names, for more than one store: `{"token": "ACME_SHOPIFY_TOKEN"}` |
| `apiVersion` | Shopify Admin API version (default `2026-10`) |

Credentials are read from environment variables only; `shop pull` refuses a `shop.json` that contains one.

- **Shopify** (GraphQL Admin API): `SHOPIFY_ACCESS_TOKEN`, an Admin API access token with the `read_products` scope. Or `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` of an app made in the Shopify Dev Dashboard for a store in the same organization; `opm` then asks for a 24-hour token with the [client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant) on each pull.
- **WooCommerce** (REST API v3): `WOOCOMMERCE_CONSUMER_KEY` and `WOOCOMMERCE_CONSUMER_SECRET`, a key with Read access (WooCommerce > Settings > Advanced > REST API). They are sent with HTTP Basic authentication over HTTPS.

What a pull does:

- name, tagline, selling points, specs, variants with photos, weight and (WooCommerce) dimensions are taken as in the [export import](#shop-exports); photos are downloaded into `<folder>/images/`, and downloaded again when the store's photo changes;
- `<out>/.opm-shop.json` remembers each product (by the store's id, so a renamed product keeps its folder) and what its `product.json` was made from;
- **your own changes** go in `product.edits.json` next to `product.json`: its fields are laid over the store's data on every pull (objects merge key by key, lists and text are replaced). If you edit `product.json` itself, the next pull leaves it alone and writes the store's version to `product.shop.json`, so nothing you wrote is lost;
- products that are gone from the store (deleted, unpublished, or outside the `query`) are listed; their folders are kept;
- it waits and tries again when the store says it is busy (HTTP 429, Shopify's query budget).

```bash
export SHOPIFY_ACCESS_TOKEN=...
node dist/cli.js shop sync shop.json --preset social --every 30m --pack tiktok,reels,shorts
```

Only reading products is needed; nothing is written to the store. Webhooks are not used, so a change shows up at the next pull. The API import was tested against a local mock of each API, not a live store.

### Watch folder

`opm watch inbox` looks at a folder every 3 seconds (`--interval`). When product folders (`inbox/<name>/product.json` with its photos) are added or changed and the files have stopped changing for 5 seconds (`--settle`), it makes their videos with `batch --changed-only`, so products that did not change are skipped. Spreadsheets and shop exports (`.csv`, `.tsv`, `.xlsx`) dropped in the top of the folder are imported into product folders first; when a spreadsheet changes, only the product folders it wrote are written again. A folder with photos and no `product.json` yet is reported once, so you know it is waiting.

```bash
node dist/cli.js watch inbox --out videos --preset instagram --pack reels,instagram
```

It takes the same options as `batch` (`--jobs`, `--preset`, `--duration`, `--generate-only` and so on) and keeps going after a failed product. `--once` looks once and stops (for a scheduled task). It looks for changes by polling, not with file system events, so it behaves the same on every system and on network drives.

### Distribution pack

`opm pack <output folder>` sorts the rendered videos into one folder per platform, ready to upload by hand. `--pack tiktok,reels,shorts` (or `--pack all`) on `make`, `batch`, `watch` and `shop sync` does the same after rendering.

```
pack/
  README.md                 checklist per platform, with notes
  pack.json
  tiktok/uploads.csv        one row per video: files, title, caption, hashtags, notes
  tiktok/<product>/video.mp4, cover.jpg, caption.txt, upload.json
  youtube/<product>/video.mp4, cover.jpg (1280x720, under 2 MB), title.txt, caption.txt, subtitles.srt, subtitles.vtt
  facebook/<product>/video.mp4, cover.jpg, caption.txt, video.en_US.srt
  ...
```

| Platform | Video | Cover | Title / caption | Hashtags | Subtitle file |
| --- | --- | --- | --- | --- | --- |
| `tiktok` | 9:16 | 1080x1920 | caption up to 2,200 characters | 5 | none (TikTok makes its own) |
| `reels` | 9:16 | 1080x1920 | caption up to 2,200 | 5 | none |
| `instagram` | 4:5, else 1:1 | same size | caption up to 2,200 | 5 | none |
| `shorts` | 9:16, else 1:1 | same size, under 2 MB | title up to 100, description up to 5,000 | 8 | `.srt`, `.vtt` |
| `youtube` | 16:9 | 1280x720, under 2 MB | title up to 100, description up to 5,000 | 8 | `.srt`, `.vtt` |
| `facebook` | 4:5, else 1:1, else 9:16 | same size | caption, kept to 5,000 | 5 | `video.<locale>.srt` |
| `amazon` | 16:9, else 1:1 | same size | title, kept to 60 | none | none |
| `shop` (your own site) | 16:9, else 1:1, 4:5, 9:16 | same size | title, description | none | `.vtt` for a `<track>` |

Limits are from the platforms' own pages as of December 2026 (Instagram has allowed 5 hashtags per post since December 2025); "kept to" is a length chosen here, not a platform limit. Check before you rely on one. The text comes from `post.json`, written from `product.json` with each project: the title is the name and tagline, and a caption that is too long loses the spec lines first and then selling points from the end, with a note in `upload.json`. Nothing is made up and nothing is uploaded. Videos are linked rather than copied where the file system allows; `--zip` also writes one `.zip` per platform. Each product, language and version gets one folder per platform, in the format that platform prefers; a platform with no video in a format it takes is listed with the format to render.

### Team templates

A team template keeps what a team's videos share in one folder or git repository: themes, scenes written in HTML, logo bumpers, music and a brand kit. Products use its parts as `"@name/part"`, and `"brandKit": "@name"` takes its brand kit.

```bash
node dist/cli.js template add https://github.com/your-team/video-templates.git   # or a .zip, or a folder; --ref v2 for a tag
node dist/cli.js template list
node dist/cli.js template update            # fetch every installed template again from where it came from
node dist/cli.js template new team-templates --name acme --from examples/tidewren-bottle-pro/product.json
node dist/cli.js template check team-templates
```

`opm-template.json` at the top of the template names its parts:

```json
{
  "name": "acme",
  "version": "1.2.0",
  "brandKit": "brand/brand.json",
  "themes": { "harbor": "themes/harbor.json" },
  "scenes": { "warranty": "scenes/warranty/warranty.html" },
  "bumpers": { "sting": "bumpers/logo-sting.mp4" },
  "music": { "loop": "music/loop.m4a" }
}
```

```json
{
  "brandKit": "@acme",
  "theme": "@acme/harbor",
  "customScenes": [{ "id": "warranty", "file": "@acme/warranty", "text": { "years": "2 years" } }],
  "bumpers": { "close": "@acme/sting" },
  "music": { "src": "@acme/loop", "volume": 0.7 }
}
```

`@name/part` works in `brandKit`, `theme`, `music`, `brand.logo`, `brand.fonts`, `bumpers`, `customScenes[].file` and in a version's `theme` and `music`, also inside a brand kit. A part not listed in the manifest is read as a path inside the template (`"@acme/themes/other.json"`). A brand kit can now also hold `customScenes`, so a team can share a scene with its default text.

`template add` copies the template into `./opm-templates/<name>` (commit that folder with your products so everyone renders the same thing) or, with `--global`, into `~/.opm/templates/<name>` for this computer. `opm-templates/templates.lock.json` records where each template came from, its version, the git commit and a hash of its files; `template update` fetches each one again and says which changed. A product finds a template in `OPM_TEMPLATES` (a list of folders), then in `opm-templates/` in its own folder or any folder above it, then in `~/.opm/templates`. `batch --changed-only`, `watch` and `shop sync` notice a changed template file and make the products that use it again. `template new --from product.json` copies a product's theme (with its CSS and fonts), custom scenes (with the files they use), bumpers, music and brand kit into a new template to start from. Git sources need `git` installed.

[`examples/opm-templates/harbor`](examples/opm-templates/harbor) is an example template, and [`examples/tidewren-bottle-team`](examples/tidewren-bottle-team) a product that uses it.

## Editing in the browser: opm studio

`opm studio <folder>` also works on a folder without a product.json (it starts one). The bar at the top makes a video from footage: the footage folder (inside the product's folder), one sentence of theme, then **Make from footage** (opm recap, the old product.json is kept as a backup) or **Shot list** (opm shotlist); tick "no model" to send nothing, "speech subtitles" for clips with people speaking. The drafted text is listed to check, and the preview starts.

```bash
node dist/cli.js studio examples/tidewren-bottle/product.json --format portrait
```

opens `http://127.0.0.1:4180/` with `product.json` on the left (text, selling points, specs, photos, scene order, and every other field as JSON) and the video on the right, in the HyperFrames player. Changes are checked and previewed as you type, from memory; **Save** writes `product.json` (the first save of a session keeps the old one as `product.json.studio-backup`), and **Render MP4** runs `make` for the chosen format into `opm-out/`. **Replace** copies the photo you pick into the product's `assets/` folder. The page is served on this computer only and answers only to its own address; editing needs the token in the page, so other web sites can't change your files. Close it with Ctrl+C.

**Footage clips** on the left plays each clip: **Start here** and **End here** set where it starts and ends from the player, or type the seconds; tick **Sound** to hear it, move clips up and down, and untick **Use** to leave one out (it stays at the bottom of the panel until you save, so you can tick it back).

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

## Model providers (Claude, OpenAI, Doubao, Grok, Gemini, Qwen)

Only `opm translate` and the model review of `opm footage` and `opm recap` call a language model; everything else runs on your computer. Pick the model with `--engine` (also `engine` on the MCP tools). The key is read from the environment only, never from `product.json`:

| `--engine` | Provider | Key | Default model |
|---|---|---|---|
| `anthropic` (default) | Claude | `ant auth login` or `ANTHROPIC_API_KEY` | `claude-opus-5-5` |
| `openai` | OpenAI, or any OpenAI-compatible endpoint with `--url` | `OPM_LLM_API_KEY` or `OPENAI_API_KEY` | none: pass `--model` |
| `doubao` | Doubao (豆包), Volcengine Ark | `ARK_API_KEY` | `doubao-seed-2-2-turbo-261215` |
| `grok` | Grok, xAI | `XAI_API_KEY` | `grok-4.7` |
| `gemini` | Gemini, Google | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| `qwen` | Qwen (通义千问), Alibaba Cloud Model Studio | `DASHSCOPE_API_KEY` | `qwen-vl-max` |

```sh
ARK_API_KEY=... opm footage footage/ --product product.json --engine doubao --write
XAI_API_KEY=... opm translate product.json --to es --engine grok
DASHSCOPE_API_KEY=... opm footage footage/ --engine qwen --model qwen-vl-plus
```

The default models are the ones each provider's documentation showed in December 2026. Providers rename models often, and some accounts must enable a model first, so pass `--model` with a model your account has; `opm footage` needs one that accepts images. `--url` points a provider at another region or a proxy. Any other OpenAI-compatible service (DeepSeek, Moonshot, Zhipu, a model on your own computer with Ollama or LM Studio) works with `--engine openai --url ... --model ...`. `OPM_LLM_ENGINE`, `OPM_LLM_MODEL` and `OPM_LLM_URL` set the defaults for every run.

## Using it from AI agents (Claude Code, Codex and others)

An agent can read your product material, fill in `product.json`, choose shots and run the CLI. Every agent gets the same instructions:

- **Claude Code** loads the skill `.claude/skills/product-video/SKILL.md` and reads `CLAUDE.md`.
- **Codex** reads `AGENTS.md` and loads the same skill from `.agents/skills/product-video/SKILL.md`, the folder Codex scans for skills (a copy; a unit test keeps the two the same).
- **Other agents** that run shell commands (Cursor, Gemini CLI, Trae, Windsurf, Aider and the like) read `AGENTS.md`, or `GEMINI.md` for Gemini CLI; it points them to the same steps. If a tool reads neither, tell it: "Read AGENTS.md first".
- **Doubao, Grok and other models** drive the tool through whichever agent runs on them, or through MCP below; for the steps that call a model directly, see [Model providers](#model-providers-claude-openai-doubao-grok-gemini-qwen). See [docs/agents.md](docs/agents.md) for the rules and ready-to-paste prompts. Short version:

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

## Using it from AI tools (MCP)

`opm mcp` runs a local [Model Context Protocol](https://modelcontextprotocol.io) server over stdio, so an AI app that supports MCP servers can make videos on your machine. It starts no network service; each tool runs the same `opm` commands described above.

Tools: `init_product`, `write_product` (save product data as `product.json` next to the photos, then validate it), `validate_product`, `list_shots`, `make_video` (also `only: "preview"` or `"cover"`, `versions`), `generate_project`, `check_project`, `preview_project` (returns the contact sheet images), `render_project`, `cover_image`, `check_video` (the check after rendering), `import_products`, `batch_render` (also `changed_only` and `pack`), `distribution_pack`, `shop_pull`, `list_templates`, `list_voices`, `cutout_photos`, `review_page` and `doctor`. `make_video`, `generate_project` and `batch_render` take `voiceover`, `voice` and `cutout`. Long renders send progress notifications when the app asks for them.

Add it to an app that reads an `mcpServers` JSON config (for example Claude Desktop):

```json
{
  "mcpServers": {
    "product-video": {
      "command": "npx",
      "args": ["-y", "product-video-skill", "mcp"]
    }
  }
}
```

On Windows, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "product-video-skill", "mcp"]` if the app cannot start `npx` directly. In Claude Code: `claude mcp add product-video -- npx -y product-video-skill mcp`. In Codex: `codex mcp add product-video -- npx -y product-video-skill mcp`, or in `~/.codex/config.toml`:

```toml
[mcp_servers.product-video]
command = "npx"
args = ["-y", "product-video-skill", "mcp"]
```

Other MCP clients (Cursor, Gemini CLI, Trae, Cherry Studio and others) take the same command and arguments in their own MCP settings: command `npx`, arguments `-y product-video-skill mcp`, transport stdio.

From a clone instead of npm, use the absolute path of `dist/cli.js`:

```json
{
  "mcpServers": {
    "product-video": {
      "command": "node",
      "args": ["/absolute/path/to/product-video-skill/dist/cli.js", "mcp"]
    }
  }
}
```

In Claude Code, from a clone: `claude mcp add product-video -- node /absolute/path/to/product-video-skill/dist/cli.js mcp`.

Give the tools absolute paths. The server can read and write any file your user account can, like the CLI, so add it only to apps you trust. A render takes one to two minutes per format; some apps give up on a tool call sooner, and then `generate_project` followed by `render_project` one format at a time helps.

## Examples

All products and brands are fictional, and all their drawings, data and music were made for this repository.

- [`examples/tidewren-bottle`](examples/tidewren-bottle): every field filled in, all six shots, background music (`assets/music.m4a`, a 16-second loop synthesized by `scripts/make-demo-music.mjs`).
- [`examples/brightquill-lamp`](examples/brightquill-lamp): a different product made only by changing `product.json` and the images. It has no gallery, one close-up, three selling points, no tagline and an empty "Certification" spec, which is left out of the video.
- [`examples/tidewren-bottle-zh`](examples/tidewren-bottle-zh): the bottle in Chinese. Only `product.json` is new; it uses the English example's images.
- [`examples/brightquill-lamp-ar`](examples/brightquill-lamp-ar): the lamp in Arabic, right to left, in the `industrial` style with no brand colors set.
- [`examples/tidewren-bottle-plus`](examples/tidewren-bottle-plus): every v0.5 field: a footage clip (`assets/bottle-turn.mp4`, rendered from the drawing with FFmpeg), four colors (recolored from the drawing), a size drawing, steps, box contents, a promo badge, a QR code, a brand heading font (Playfair Display, SIL Open Font License, in `fonts/` with its license), a calmer look, beat-synced music and a Chinese translation.
- [`examples/tidewren-bottle-pro`](examples/tidewren-bottle-pro): every v0.6 field: before/after photos, a model comparison, two **sample** reviews and three **sample** marks (placeholders, clearly labeled; replace them with real ones), a scene written in HTML (`scenes/warranty.html`), a closing logo animation (`assets/logo-sting.mp4`, made with FFmpeg), a QR code with the logo, hashtags, the `Harbor` theme (`themes/`), two versions (`short`, `classic`) and a Chinese translation.
- [`examples/opm-templates/harbor`](examples/opm-templates/harbor) and [`examples/tidewren-bottle-team`](examples/tidewren-bottle-team): a team template (theme, HTML scene, logo sting, music loop and brand kit) and a product that uses it through `"@harbor/..."` references.
- [`examples/tidewren-bottle-voice`](examples/tidewren-bottle-voice): the v0.8 fields: a voiceover with its own closing line (and its Chinese translation) and `"cutout": true` with a hero photo on a busy desk. The desk photo is a drawing (`art/desk.svg`) with the bottle placed on it by `scripts/make-desk-photo.mjs`, not a real photograph.
- [`examples/shop`](examples/shop): `shop.json` examples for Shopify and WooCommerce (the store addresses are placeholders).
- [`examples/catalog`](examples/catalog): a fictional distributor's spreadsheet (`products.csv`) and brand kit (`brand.json`), for `import` and `batch`.

`npm run examples` renders the four product examples in 16:9, 9:16, 1:1 and 4:5, plus 15 s and 60 s versions, one video per style and the catalog, each with a cover image. `scripts/rasterize-art.mjs` rebuilds the example PNGs from the SVG drawings in `examples/*/art/`.

## Tests

```bash
npm test             # unit tests: validation, missing fields, bad paths, image sizes, generation (seconds)
npm run test:render  # end to end: HyperFrames layout check, text-fit measurement in Chrome, real MP4 renders (minutes)
```

The render tests cover the examples and these stress cases: an 89-character English product name with long specs and captions, a Chinese product with maximum-length text everywhere, a Spanish product with long text in the `premium` style, a Russian product in the `minimal` style, a product with only a name, a photo, two selling points and one spec, every style at 60 seconds, 15 and 30 second versions, Japanese, Korean and Traditional Chinese products with long text, and photos on white and grey backdrops. They run in all formats that apply (4:5 included), one Arabic render with looped music checks the audio track and its fades, and one `make` checks the 4:5 MP4, its cover image and `preview`. Another renders a version of the v0.6 example at 4:5 4K and checks the bumper frame, the check after rendering and the subtitle and post files. Unit tests cover the new fields, theme files, custom scene rules, the planner, subtitles, the QR code with a logo (decoded with jsQR), the check after rendering on generated test videos and `--changed-only`. The v0.7 tests pull from local mock Shopify (GraphQL, client credentials grant, paging) and WooCommerce (REST, variations, units) servers and check change detection, `product.edits.json`, hand-edited files and removed products; they run `shop sync` and `watch --once` end to end (generate only), build a distribution pack from test videos (cover sizes, caption limits, subtitles, zip), and install team templates from a folder, a `.zip` and a git repository. The v0.8 unit tests cover the voiceover fields, the narration taken from the copy, spoken numbers and units, sentence timing inside scenes, the subtitles from the voice, music ducking, the cache and video clip scenes, with a stand-in speech program, and cut-out requests without the add-on; the v0.8 render tests render voiceovers with the system voice and a local voice and cut a photo out of a busy background with the add-on, when those are installed (CI installs espeak-ng, a Piper voice and the small cut-out model on Linux, and renders with `say` and Windows speech on macOS and Windows). They fail on any text overflow, clipped text, text outside the 9:16 safe areas, or contrast below WCAG AA, and check the MP4 resolution and duration.

## Platform status

| Platform | Status |
| --- | --- |
| Linux (Ubuntu 24.04, Node 22, FFmpeg 6.1, Chrome) | Verified: unit tests, all render tests and the demo videos were run here, and CI runs both test suites on Ubuntu. |
| macOS (GitHub Actions `macos-latest`, macOS 26 on Apple silicon) | Rendering verified on the CI runner: unit tests, a render smoke subset (Chinese and Arabic layout checks, text-fit measurement, an Arabic render with music) an end-to-end `make` and a `make` with a voiceover read by the system voice (Samantha) pass on every push. Not tried by hand on a Mac. |
| Windows (GitHub Actions `windows-latest`, Windows Server 2025) | Same as macOS: unit tests, the render smoke subset, an end-to-end `make` and a voiceover `make` with Windows speech (Microsoft David) pass on the CI runner. Not tried by hand on a Windows PC. |

The CI runs keep their MP4s as a workflow artifact for 90 days.

## Limits

- Languages: the eleven listed above. Hebrew, Hindi, Thai and Vietnamese are not supported yet. Product text is only translated when you run `opm translate`, which needs an API key and sends the text to that model; its translations are drafts until someone who reads the language checks them.
- The v0.5 scenes were checked in Arabic only through the shared right-to-left layout rules, not with an Arabic example.
- Arabic, Japanese and Korean layouts were checked by the automated layout tests and by eye; they have not been reviewed by native readers.
- Photo backgrounds are detected only when they are plain (one even color at the edges). Busy backgrounds are removed only with the optional cut-out add-on, which can keep things that touch the product; check the result. Photo handling needs FFmpeg; without it photos are used as they are.
- Excel: `.xlsx` only (not the old `.xls`), first sheet, cell values only.
- The made-up music is simple, synthesized background music in four moods; it is not composed per product and has no melody to remember. Sound effects are whooshes at the scene changes only. Beat sync moves cuts onto the beat but does not change the animation inside a scene.
- Word-by-word captions are timed from the length of the words inside each spoken sentence, not by speech recognition, so a word can light up a little early or late.
- The FFmpeg that opm downloads (ffmpeg-static `b6.1.1`: FFmpeg 6.1 on Windows and macOS, 7.0 on Linux) is GPL-licensed and lives in `~/.opm/bin`, outside the package. There is no download for Windows on ARM: install FFmpeg yourself there, or use `opm setup ffmpeg --from FOLDER`.
- Voiceover: local neural voices cover English, Mandarin, German, Spanish, French, Portuguese, Russian and Arabic; Japanese, Korean and Traditional Chinese use the system voice. The narration was checked by speech recognition (English and Mandarin) and by ear in English; it has not been reviewed by native speakers of the other languages. Brand names and unusual words may be mispronounced: spell them the way they sound in `voiceover.script`. The subtitles are the spoken sentences, timed by sentence (long ones split in two), not word by word.
- Four style presets with sixteen built-in scene types. Layouts adapt to the amount of text but are not free-form; for anything else write a custom scene in HTML. Custom scenes and theme CSS can break the layout: run `check` (part of `make`) after changing them.
- Reviews and certification marks are shown as you write them; the tool cannot check that a quote is real or a mark is held.
- The check after rendering measures the file (black, frozen, loudness, limits); it does not judge the content. Platform limits are as of December 2026.
- Following the product in footage looks for whatever stands out from the background at the edges of the shot; it does not recognise the product. With several objects it frames all of them, and on a busy scene it falls back to the middle. Clips must be at least 1.5 seconds long.
- Shops: Shopify and WooCommerce, by their product exports or their APIs (read only, polled; no webhooks). The API import was tested against local mocks of both APIs, not a live store. Other platforms: use the generic spreadsheet columns.
- The distribution pack prepares files and text; it does not upload or schedule posts.
- Output is 1080p by default, up to 4K in every format (4:5: 2160x2700), at up to 60 fps. 4:5 above 1080p is drawn by scaling the page, which renders more slowly than the other formats (about twice as long as 4:5 at 1080p).
- `opm studio` edits the main fields of `product.json` with forms; translations, versions and the rarer fields are edited as JSON in the same page. It runs on your computer only.
- Not planned for now: hosted service, accounts, online editor, template marketplace, posting to platforms for you, cloning a real person's voice.

## License

Source code and example assets: [Apache License 2.0](LICENSE). Third-party software and fonts keep their own licenses; see [NOTICE](NOTICE):

- [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) renders the video.
- [GSAP](https://gsap.com) (GreenSock Standard "No Charge" License) runs the animations; it is installed from npm and copied into each generated project.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors (SIL Open Font License 1.1), installed from npm via `@fontsource/inter`.
- [Noto Sans SC](https://github.com/notofonts/noto-cjk) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-sc`.
- [Noto Sans Arabic](https://github.com/notofonts/arabic) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-arabic`.
- [Noto Sans JP, KR and TC](https://github.com/notofonts/noto-cjk) by Google (SIL Open Font License 1.1), installed from npm via `@fontsource/noto-sans-jp`, `-kr` and `-tc`.
- [fflate](https://github.com/101arrowz/fflate) (MIT) unzips `.xlsx` files for `import` and template `.zip` files, and writes the distribution pack's `.zip` files.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT) makes the QR codes. QR Code is a registered trademark of DENSO WAVE INCORPORATED.
- [Playfair Display](https://github.com/clauseggers/Playfair) by Claus Eggers Sørensen (SIL Open Font License 1.1), only in `examples/tidewren-bottle-plus/fonts/` as an example brand font.
- Optional add-ons, downloaded only by `opm setup` into `~/.opm`, not part of the package: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.13.8 (Apache-2.0; its builds include [espeak-ng](https://github.com/espeak-ng/espeak-ng), GPL-3.0) with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) (Apache-2.0) and [Piper](https://github.com/rhasspy/piper) voices (each voice's license is in its `MODEL_CARD`); [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) with the IS-Net (Apache-2.0), BiRefNet (MIT) or U-2-Net (Apache-2.0) model as exported by rembg; the UltraFace face model (MIT); the pyannote segmentation (MIT) and 3D-Speaker CAM++ (Apache-2.0) speaker models from the sherpa-onnx releases.
- [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) decodes QR codes in the tests only; it is not part of the installed package.
- [Puppeteer](https://github.com/puppeteer/puppeteer) (Apache-2.0) measures text in Chrome for `check`.
