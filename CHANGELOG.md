# Changelog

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
