# Changelog

## 1.9.0

Shorts ready to post: a hook, their own words, clean sound, packed per platform; and who is talking.

- Hook: each short from `--shorts` opens on its strongest line (the one the audience answered, or
  with the theme's words) before the opener; a reaction's short opens on the applause. `"hook"` in
  a version is a clip of its own, played first and not again.
- Each short has its own title, description and hashtags (`"post"`, `"tagline"`, `"hashtags"` in
  its version): drafted by the model from the quote alone, or its strongest line without one.
  post.txt and `opm pack` use them instead of the product's lists.
- Denoise: clips of someone talking get rumble and steady background noise taken down (about 10 dB
  on a noisy test) before the loudness match. `"denoise": false` on a clip keeps the sound as recorded.
- `opm make --versions shorts --pack tiktok,reels,shorts`: every short rendered and packed per
  platform. In the default output folder a version other than the main video now gets its own
  folder (with --out it is named as before).
- `opm setup speakers` (optional, 35 MB): who talks when in clips with speech. `"speakers"` on a
  clip (or several rows for one file in people.csv) names them in the order they first speak: the
  name bar changes with the speaker, and with `opm setup face` a vertical crop follows the face
  whose mouth moves while each one talks.
- A product can now have up to 12 versions (8 shorts and a teaser fit).

## 1.8.0

One long video, several shorts; captions timed by the voice; the product while the speaker talks.

- `--shorts` on `opm quotes` and `opm reactions`: each passage is also a short video of its own
  (versions `short-1`, `short-2`...: opener, clip, closer). Running again does not add a passage twice.
- Speech captions take each word's time from the recognizer when it gives one (SenseVoice), and
  `opm quotes` keeps them in the transcript (`"at"`); otherwise words are spread by length as before.
- Cutaways: a talking clip of 8 s or more cuts to product photos for 2.2 s now and then (up to 3)
  while the sound goes on. `"cutaways": false` on a clip turns it off.
- `opm reactions` retuned on a real recording: applause no louder than the talk is found by being
  steady and noisy.
- `opm studio`: **Preview crop** on each clip shows the frame the format keeps, following the face
  or product, and plays tightened clips with their pauses skipped and the punch-in shown.

## 1.7.0

Cuts that read as a second camera, vertical crops that follow the speaker, and the moments the room liked.

- Punch-in: a clip whose pauses are cut plays every other part 8% closer, toward its `"framing"`
  point or a little above the middle, so the cuts read as a camera switch. `"punchIn": false` keeps
  every part as shot.
- `opm setup face` (optional, 1.3 MB, MIT): clips with their sound cropped to another shape follow
  the face of whoever speaks, found on this computer; the person on screen keeps the frame, crowds
  count as no face. Without it, crops follow the product or what moves, as before.
- `opm reactions <video>...`: applause, cheering and laughter found by sound alone (no model, no
  key), the strongest moments with the `--lead` seconds before them; `--product` adds them as clips
  with their sound. `opm quotes` favours passages the audience answered.

## 1.6.0

Your own music library, a voiceover on recaps, and clips trimmed in the browser.

- Music library: `"music": "music/"` (a folder) picks the track for each video by mood (the
  soundtrack's or the style's, or `"mood"`), from `tracks.csv`, the file name or the tempo; long
  enough tracks first, a different one per product; cuts follow its beat.
- `opm recap --voiceover on`: narration read on this computer. With a model, a line for the opener,
  each clip (sized to its length) and the closer, from the theme and what the shots show; without
  one, the title, tagline and captions. Clips with their own sound are not talked over (also in
  product videos), and a version's `keepClips` keeps each clip's line with it.
- `opm studio`: a footage panel to play each clip, set its start and end from the player, turn its
  sound on, reorder clips and leave some out.

## 1.5.0

The best things said in long footage, without the pauses, and a teaser next to every recap.

- `opm quotes <video>... --theme "..."`: long footage (a talk, panel, interview, live stream) is
  written down on this machine and cut into passages of whole sentences, 4 to 15 s; a model picks
  the ones that say most about the theme (`--local`: length, whole sentences and the theme's words).
  `--product product.json` adds them as clips with their sound and transcript.
- Pauses cut: a clip with its sound and a transcript plays what is said, with pauses over 0.6 s
  and filler-only lines ("um", "嗯", "那个") cut to a breath; subtitles follow. `"tighten": false`
  keeps them.
- Teaser: `opm recap` writes a 15 s `teaser` version with the three strongest clips
  (`"keepClips"`, new and usable in any version); `opm make` builds it next to the full video.
  `--no-teaser` to skip. A short `"duration"` leaves out the last clips before the footage shot.

## 1.4.0

Footage from many cameras that looks and sounds like one video, sentences heard to the end, who
speaks on screen, and the brand on every shot.

- Color and sound matched across clips: each clip is measured (FFmpeg signalstats and ebur128) and
  moved toward the middle of the set in brightness, saturation and color cast, and its own sound to
  the voiceover's level. Small, capped changes; the notes say what changed per clip.
  `"matchClips": false` turns it off.
- Whole sentences: a clip that plays its own sound and has a `"transcript"` plays all of its
  footage (up to 15 s). `opm speech --write` and `opm recap --speech` move each clip's start and end
  to where speech starts and stops (up to 3 s), so no sentence is cut in half.
- Name bars: `"speaker": "Name"` or `{"name", "title"}` on a clip shows who speaks. `opm recap`
  reads them from `people.csv` (`file,name,title`) in the footage folder. Titles are translated,
  names are not.
- Logo in the corner: the brand logo (or, without one, the brand name) small on every footage scene,
  top-right by default; `"brand": {"watermark": "bottom-left" | false}`.

## 1.3.0

Footage from links, subtitles in every language, many events at once, your brand on every recap,
a model check, and the whole recap in the browser.

- `opm fetch <link|links.txt>... --out DIR`: download footage from direct links and Google Drive or
  Dropbox share links. Web pages and non-video files are refused per link; drives that need a
  sign-in (Baidu Netdisk, Aliyun Drive, Quark, 115, Weiyun) are named with what to do instead.
- Speech subtitles in translations: `opm speech --write product.json` writes what each clip with
  `"speech"` says into its `"transcript"` (seconds in the file and the line). `opm translate`
  translates transcripts with the rest, so each language's video has its own subtitles. A clip
  with a transcript is not read again; `opm recap --speech` writes transcripts when it can.
- `opm models`: the engines with a key here, each checked with one small picture (key, model name,
  image input, time).
- `opm recap <folder> --each`: one product.json per sub-folder of footage, themes from
  `themes.csv`, `--theme "{folder} ..."` or the folder name; then `opm batch`.
- Brand on recaps: a `brand.json` next to the footage (or `--brand`) becomes the brand kit; its
  bumpers frame the video and its closing link stays.
- `opm studio`: a footage bar to make a shot list or a video from a footage folder and a theme;
  `opm studio <folder>` starts a product.json when there is none.

## 1.2.0

From the shot list to the post: plan the shots, cut them in a better order, crop busy scenes right,
hear the clips over the music, one video per language, and a LinkedIn pack.

- `opm shotlist --theme "..."` (or `--product`): the shots to generate with an AI video tool or to
  film, hook first and wide to close, as `shotlist.md` and `prompts.csv` (file name and prompt
  each). With a model the prompts follow the theme and selling points; `--local` gives a template.
- Prompts of AI footage: with `prompts.csv` in the footage folder (or `--prompts FILE`), `opm
  footage` and `opm recap` show the model each clip's prompt and set aside clips that do not show
  what was asked.
- Shot order for footage-led videos (`opm recap`, `--layout lead`): the model also rates each
  shot's scale (wide, medium, close) and how much it grabs attention; the strongest hook opens the
  video, then wide to close. Without a model: the best shot first, the rest as filmed.
- Cropping in busy scenes: when no plain background tells the subject apart (a trade show floor),
  the crop follows what moves in the picture.
- The music is turned down under speech heard in the clips and under clips that play their own
  sound, as it is under the voiceover.
- `opm recap --to en,es` translates the drafted text too, for `opm make --lang all`. `"speech"` on a
  clip can name the language spoken (`"zh-CN"`), so translated versions still read it right;
  `opm recap --speech` writes it and turns the clip's sound on.
- `opm recap` takes the opener's picture (and so the cover) from the sharpest of five stills of the
  best shot, and with a model drafts 3 to 5 hashtags.
- `opm pack --platforms linkedin`: a LinkedIn post with caption, hashtags, subtitles and cover.

## 1.1.0

Event and trade show recaps: one sentence to a video, shaky shots left out, subtitles of what is said.

- `opm recap <folder> --theme "one sentence"`: a folder of footage and one sentence in, a
  product.json out. The footage is reviewed with the theme as the subject, the best shots become
  the clips, a still of the best one is the opener's picture, and the video is opener, footage,
  closer with the full-frame layout. With a model it drafts the title, the line under it, a caption
  per shot and the closing line from the theme and what the shots show only (printed, to check);
  without one the theme is the title. MCP tool `recap_footage`.
- Shake: `opm footage` measures camera shake per shot (FFmpeg vidstabdetect, jitter around the
  camera's average motion, so steady pans and zooms are not shake). A shaky shot is set aside, or
  only its longest steady stretch is kept. The report shows the shake value.
- Speech subtitles: `"speech": true` on a clip reads what is said in it on this computer (Silero
  VAD, then SenseVoice or Whisper through sherpa-onnx) and shows it as word-by-word captions over
  the clip and in the `.srt`/`.vtt`. Sound tags, made-up sign-offs and blips are dropped; results
  are cached. `opm setup speech [sensevoice|whisper-tiny|whisper-base|whisper-small]` installs a
  model, `opm speech <video>` writes one video's speech as `.speech.srt`. `opm recap --speech` sets
  it on every clip.
- `opm footage --theme "..."`: without a product, the model rates how clearly each shot shows the
  theme's subject and sets off-topic shots aside. `--local` is `--engine none`.
- More AI agents: the skill is also in `.agents/skills/product-video/` (where Codex looks for
  skills; a test keeps the copies the same), `CLAUDE.md` and `GEMINI.md` point to `AGENTS.md`, and
  the README shows the MCP setup for Codex (`codex mcp add`, `config.toml`) and other MCP clients.
- More model providers for `opm translate` and `opm footage`: `--engine doubao` (Volcengine Ark,
  `ARK_API_KEY`), `grok` (xAI, `XAI_API_KEY`), `gemini` (`GEMINI_API_KEY`) and `qwen` (Alibaba
  Cloud Model Studio, `DASHSCOPE_API_KEY`), each with its endpoint and a default model, as well as
  `anthropic` and any OpenAI-compatible endpoint. Also on the MCP tools. An OpenAI key is never
  sent to another provider.
- `"layout": "footage"` for videos built on footage (an event recap, for example): the opener and
  closer show `images.hero` full frame under a dark gradient with a large title, instead of the
  product card with its circle, and clip scenes run as long as their footage (up to 8 s). `opm
  footage --layout lead` sets it. Checked in all four formats (text fit, 9:16 safe area, contrast).

## 1.0.0

Footage in: choose the shots from a folder of footage (for example AI-generated clips) and build the video around them.

- `opm footage <folder>`: look through a folder of footage (for example clips from an AI video
  generator) and choose the shots for the video. Splits files into shots at hard cuts, checks each
  picture (soft, dark, washed out, still, sudden jumps), has a vision model look at three still
  frames per shot (what it shows, the selling point it fits, a rating, flaws such as warped hands or
  garbled text, the part to keep), and chooses up to `--max` shots: one per selling point first, at
  most two per file. Writes `footage-report.md`, `footage-report.json` and a contact sheet;
  `--write` puts the chosen shots into `"clips"` with `start` and `duration`, `--layout lead` makes
  the video opener, footage, closer. Claude by default, any OpenAI-compatible vision model with
  `--engine openai`, or `--engine none` for the picture checks only. MCP tool `review_footage`.
- `"clips"` takes up to 8 videos (was 3).

## 0.9.0

Ready out of the box, with sound.

- FFmpeg without a manual install: `opm setup ffmpeg` downloads a static FFmpeg and FFprobe
  (ffmpeg-static `b6.1.1`, pinned by SHA-256) into `~/.opm/bin`, and the first render does it by
  itself when FFmpeg is missing (`OPM_AUTO_INSTALL=0` turns that off). An FFmpeg already on the
  PATH always wins. `--from FOLDER` installs from files you downloaded yourself.
- `opm doctor --fix` installs FFmpeg and Chrome when they are missing; `opm setup chrome` gets
  Chrome alone. `doctor` and `setup list` show which FFmpeg is used.
- No more `--force` after a failed render: a generated project records the files opm wrote
  (`.opm-files.json`), and a later run writes it again unless one of them was edited by hand
  (then it names the file). A project that fails half-way is removed. Renders are written under a
  temporary name and renamed when complete; Ctrl+C removes the half-written file and stops the
  renderer.
- Music by default: without a music file, opm synthesizes an instrumental for the video in the
  mood of its style (`upbeat`, `calm`, `bold`, `elegant`), as long as the video, with the last chord
  at the end and the cuts moved onto its beat. `"soundtrack"`: `false`, a mood, or
  `{"mood", "volume"}`; `--soundtrack`.
- Whooshes at the scene changes on their own track, also over your own music. `"sfx"`: `false` or
  `{"volume"}`; `--sfx`.
- Word-by-word captions of the voiceover burned into the picture: `"captions": true` or
  `--captions`; `{"position": "middle", "size": 1.2}`. On 9:16 they stay in the area TikTok, Reels
  and Shorts leave clear.
- `opm studio [product.json]`: a page on this computer to edit the product by hand: text, selling
  points, specs, photos (Replace copies the file into `assets/`), scene order, and the rest as JSON,
  with the video in the HyperFrames player beside it, previewed as you type. Save writes
  `product.json` (the first save keeps `product.json.studio-backup`); Render MP4 runs `make`.
  127.0.0.1 only, its own host name only, and changes need the page's session token.
- `opm translate product.json --to zh-CN,ja`: drafts translations with Claude (`claude-opus-5-5`,
  with refusal fallbacks) or any OpenAI-compatible endpoint (`--engine openai --url --model`, or
  `OPM_LLM_*`). Only text is sent; numbers the translation lost are pointed out. Each language is
  marked `"machineTranslated"`, and `validate` warns until someone checks it and deletes the mark.
  Keys come from the environment only. MCP tool `translate_product`.
- Footage follows the product: a clip whose shape differs from the video's is cropped around the
  product (found against the background four times a second, smoothed, panned no faster than a
  fifth of the frame a second) instead of the middle. `"framing": "center"` or `{"x", "y"}` per clip.
- MCP: `soundtrack`, `sfx` and `captions` on make, generate and batch.

## 0.8.1

Fixes from a first run against a real Shopify store, on Windows.

- `opm shop pull`: Shopify's client credentials errors now say what to do (`app_not_installed`:
  install the app on the store in the Dev Dashboard; `shop_not_permitted`; `invalid_client`).
- No more crash on Windows when opm stops with an error after talking to a store
  (`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)`): opm sets the exit code instead of
  exiting at once.
- JSON files saved with a byte order mark (Windows Notepad, PowerShell 5 `Set-Content -Encoding UTF8`)
  are read: `shop.json`, `product.json`, `product.edits.json`, brand kits, themes and templates.
- Store and export imports: a selling point written as "heading, line break, explanation" (or
  "Heading: explanation") that is too long for the screen keeps its heading, with a note, instead of
  being left out.
- A render without FFmpeg or FFprobe stops before it starts (and before the first render downloads
  Chrome), with the command that installs FFmpeg on this system.

## 0.8.0

Voiceover and cut-outs, both on your own computer.

- `"voiceover"`: a narration read from the product's copy (name and tagline, close-up captions, the
  first three specs, each selling point, the call to action; addresses are not read), or your own
  lines per scene in `voiceover.script` (translatable). Each sentence is synthesized on its own and
  placed in its scene: scenes get longer where the voice needs time (and others shorter, within their
  limits, to stay near `--duration`), the subtitles are the spoken sentences at the times they are
  spoken, and the music is turned down under the voice (`duck`). A scene grows at most 4 s past its
  longest (sentences that do not fit are left out); in a short video the narration of less important
  scenes (specs first) is left out; scenes longer than 8 s get a slow glow drifting across the
  background so the picture keeps moving. The slow push-in on photos now grows with the scene length. Numbers and units are spoken in words;
  the subtitles keep them as written. Video clip scenes keep their length: the line is read up to 25%
  faster, or sentences are left out with a note. The voice track is normalized and mixed with the
  music by HyperFrames; `meta.json` lists each sentence and its time.
- Voice engines: `system` (macOS `say`, Windows speech, espeak-ng on Linux), `local` (Kokoro for
  English and Mandarin, Piper voices for German, Spanish, French, Portuguese, Russian, Arabic, English
  and Mandarin, through sherpa-onnx), `command` (any program that writes a WAV) and `http` (an
  OpenAI-compatible speech endpoint, local or with a key from the environment). `auto` picks a local
  voice for the language when one is installed, else the system voice. Spoken sentences are cached.
- `"cutout"`: photos without a plain background (or `"all"`) are cut out by a local background
  removal model (IS-Net by default; BiRefNet lite or U-2-Net small), cropped around the product and
  cached. The object nearest the middle is kept. Without the add-on the photos are used as they are.
- Optional add-ons: `opm setup voice [kokoro|piper-de|...]` and `opm setup cutout [--model ...]`
  install a runtime and models into `~/.opm` (`OPM_HOME`), from GitHub or `--from` a file you
  downloaded. `opm setup list`; `opm doctor` lists them too.
- New commands: `opm voice list`, `opm voice test "text"`, `opm cutout <photo>...`. New flags on
  generate, make, batch, watch and shop sync: `--voiceover on|off`, `--voice NAME`, `--cutout`.
- `voiceover` and `cutout` work in brand kits and versions; `voiceover` in translations.
- MCP: `list_voices` and `cutout_photos` tools; `voiceover`, `voice` and `cutout` on `make_video`,
  `generate_project` and `batch_render`.
- New example `examples/tidewren-bottle-voice` (voiceover with a Chinese translation, a hero photo on
  a busy desk).

## 0.7.0

Into your workflow: products from the store, a watch folder, upload folders per platform and shared
team templates.

- `opm shop pull <shop.json>`: products straight from a Shopify store (GraphQL Admin API, an access
  token or the client credentials grant) or a WooCommerce store (REST API v3), one folder per product,
  read the same way as the shop exports. Only products that changed in the store are written again;
  photos are downloaded again when the store's photo changes. Your own changes go in
  `product.edits.json` and are applied on every pull; a hand-edited `product.json` is kept and the
  store's version goes to `product.shop.json`. Products gone from the store are listed, folders kept.
  Waits and retries when the store is busy. Credentials only from environment variables.
- `opm shop sync <shop.json> [--every 15m]`: pull, then make videos for the new and changed products
  (`batch --changed-only`), again at each interval.
- `opm watch <folder>`: when product folders are added or changed and their files have settled, makes
  their videos (`batch --changed-only`). Spreadsheets and shop exports dropped into the folder are
  imported first; a changed spreadsheet rewrites only its own product folders. `--once` for scheduled
  tasks. Polling, so it works the same on every system and on network drives.
- `opm pack <out>` and `--pack PLATFORMS` on make, batch, watch and shop sync: a distribution pack with
  one folder per platform (TikTok, Instagram Reels, Instagram feed, YouTube Shorts, YouTube, Facebook,
  Amazon, your own shop): the video in the format the platform prefers, a cover at its size (YouTube:
  1280x720 under 2 MB), a title and caption cut to its limits (specs first, then selling points from
  the end), hashtags cleaned and capped (Instagram: 5), subtitles in the file the platform takes
  (Facebook: `video.<locale>.srt`), `upload.json`, `uploads.csv` per platform, a checklist and `--zip`.
  Nothing is uploaded.
- Team templates: `opm template add <git URL|.zip|folder>` (with `--ref`, `--global`), `list`,
  `update`, `remove`, `check` and `new --from product.json`. An `opm-template.json` names themes,
  scenes, bumpers, music and a brand kit; products use them as `"@name/item"` (and `"brandKit":
  "@name"`). Installed into `./opm-templates/` with `templates.lock.json` (source, version, commit,
  hash), found from any folder below it, or `~/.opm/templates` with `--global`.
- Brand kits can hold `customScenes`.
- Each project also gets `post.json` (the post text as data), used by the pack.
- The review page (`opm view`) leaves out the distribution pack's copies of the videos.
- MCP: `distribution_pack`, `shop_pull` and `list_templates` tools, and `pack` on `batch_render`.
- New examples: `examples/opm-templates/harbor` (a team template), `examples/tidewren-bottle-team` (a
  product that uses it) and `examples/shop` (shop configs).
- The warning for a product without brand colors now says when a theme's colors are used.
- Fix: with the `slide` theme transition, 9:16 scenes now fade out in place; sliding text crossed the
  left edge of TikTok's safe area while a scene left.

## 0.6.0

- New scenes: `reviews` (up to 3 customer quotes with stars, shown as written, with a reminder to use only
  real reviews you may quote), `certs` (up to 6 certification or test marks, with or without an image),
  `compare` (2 or 3 models in a table, one column highlighted) and `beforeafter` (two photos with a wipe).
- `"customScenes"`: scenes you write in HTML and CSS. Placeholders for the product's text (escaped),
  `data-enter` entrance animations, optional `<script data-opm-motion>` timeline lines, relative files
  copied into the project, per-format classes (`.fmt-portrait` and so on), placed with `"after"`. They go
  through the same layout check as the built-in scenes.
- `"theme"`: a theme file shared by many products (also in a brand kit): base style, colors, motion
  speed and distance, eases, scene transition (`lift`, `fade`, `slide`, `zoom`, `cut`), look, fonts and
  a CSS file.
- `"bumpers"`: your own logo animation or end card (video or image) before the opener and after the
  closer. Bumpers keep their length when a target length is set.
- `"versions"`: several cuts of one product (for example 15 s, or another style) in one run, in
  `<out>/<version>/`; `--versions` chooses. Combines with `--lang`.
- After each render, `make`, `render` and `batch` check the MP4 with FFmpeg: black or frozen stretches,
  a flat first frame, loudness and true peak, and with `--preset` the platform's length and size limits
  (as of December 2026). `opm qc` runs the check on any MP4; `--skip-qc` skips it. The batch report
  has a quality column.
- Post pack next to each MP4: `.srt` and `.vtt` subtitles of the text on screen, timed to the scenes,
  and `-post.txt` with a title, description and `"hashtags"`, all from `product.json`.
- `batch --changed-only`: products whose `product.json`, files, brand kit and options did not change
  since the last run are skipped (`<out>/.opm-state.json`).
- `cta.qrLogo`: the brand logo in the middle of the QR code, with the highest error correction.
- 4:5 at 1440x1800 and 2160x2700 (`--resolution 1440p|4k`). 4:5 above 1080p renders slower than the
  other formats.
- Review page: tick 2 to 4 videos to play them side by side with one play button and time slider; a
  version filter; subtitles in the player; links to the SRT, VTT and post text; quality lines in the
  batch report. The local server also serves `.vtt`, `.srt` and the post text files.
- MCP: `versions` on make, generate and batch, `skip_qc` on make, render and batch, `changed_only` on `batch_render`, and a
  `check_video` tool.
- New example `examples/tidewren-bottle-pro` with every new field. Its reviews and marks are labeled
  samples to replace.

## 0.5.1

- Available on npm: `npx -y product-video-skill ...` or `npm install -g product-video-skill`. The README
  shows the npx setup for MCP apps.
- `opm init` (and the `init_product` MCP tool) creates the folder when it does not exist yet.

## 0.5.0

- `opm mcp`: a local MCP server over stdio with tools to write, validate, preview, check, render,
  import and batch-render product videos, and write a review page. Long renders send progress
  notifications.
- `opm view [folder]`: a read-only review page of an output folder (videos, covers, clickable scene
  timeline, preview frames, exports, batch report; filters by format and language). Writes
  `opm-view.html` and serves the folder on 127.0.0.1 with seeking support.
- Your own footage: `"clips"` (up to 3 video files) become full-frame scenes, cropped to the format,
  converted to H.264 with FFmpeg, muted unless `"sound": true`, with an optional caption. A clip scene
  is never longer than its footage.
- New shots: `variants` (2-4 colors or models side by side; one after another in 9:16), `steps`
  (2-4 how-to steps, with or without photos), `box` (what's in the box), `dimensions` (a size drawing
  with measure lines along the product's edges, measured from its transparent or plain background).
- `"promo"`: a short badge on the opener and closer. `cta.url`: a QR code on the closing scene, made
  locally, with a "Scan to learn more" line in the video's language (`labels.scan`).
- `brand.fonts` (your heading and body font files) and `brand.look` (corner radius, shadow strength,
  calm or lively motion); both work in a brand kit.
- `"translations"`: text for other languages in one `product.json`; `--lang zh-CN`, `--lang en,zh-CN` or
  `--lang all` writes one project per language. Lists of specs, captions, variants and steps merge item
  by item, so paths and values are written once.
- Shopify and WooCommerce product exports: `opm import` recognises them by their columns, cleans the
  HTML, takes selling points from bullet lists, options and attributes as specs, variant photos as the
  variants scene, WooCommerce sizes as the size drawing, and downloads the product photos
  (`--offline` to skip).
- `music.beatSync`: tempo and beats are detected with FFmpeg and scene cuts move onto the beat within
  each scene's limits; the total length is unchanged.
- Export: `--export gif,webm`, `--fps` (24, 25, 30, 50, 60), `--resolution 1440p|4k` (16:9, 9:16, 1:1),
  and `--only cover|preview` to skip the video render.
- Batch: `--jobs N` renders several products at a time; `--retry-failed` runs only the products that
  failed last time and updates the report.
- `opm preview` lists every contact sheet when a video has more than nine scenes.
- New example `examples/tidewren-bottle-plus` and stress fixture `tests/fixtures/long-v05`.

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
