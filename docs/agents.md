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
- Put 2-4 photos of the product from different angles in `images.gallery` if there are any,
  and close-up photos in `images.details`.
- Run `opm validate` and fix every error before `opm make`.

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

If `check` (or the check inside `make`) reports text that does not fit, shorten that field in
`product.json` and run again. Do not shrink the fonts or edit the templates.

Pick shots with `--shots intro,features,outro` or a `"shots"` array in `product.json`.
Asking for a shot whose data is missing (for example `detail` without `images.details`) is an error.
