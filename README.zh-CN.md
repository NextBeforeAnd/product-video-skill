# Open Product Motion

[English](README.md)

Open Product Motion 把你手上已有的产品资料（产品图、Logo、品牌色、规格和卖点）做成一条短的产品视频。它会生成一个可编辑的视频工程，并在你自己的电脑上渲染成 MP4。面向外贸公司、制造商和独立卖家：没有视频团队，也能为商品页、产品目录和社媒做出干净的产品视频。

- **输入：** 一个 `product.json` 和一个图片文件夹。
- **输出：** 可编辑的 [HyperFrames](https://github.com/heygen-com/hyperframes) 工程（普通的 HTML、CSS 和 GSAP），以及 1080p MP4，支持横版 16:9、竖版 9:16 和方形 1:1。
- **语言：** 视频文字支持英文和简体中文。
- **本地运行。** 不需要账号、订阅或 AI API Key。直接使用你的真实产品图，不会重新生成产品。

| 16:9 | 9:16 |
| --- | --- |
| ![16:9 画面](docs/images/tidewren-landscape.jpg) | ![9:16 画面](docs/images/tidewren-portrait.jpg) |

1:1 中文（`examples/tidewren-bottle-zh`）:

![1:1 中文画面](docs/images/tidewren-zh-square.jpg)

样例产品的演示视频附在 [Releases](../../releases) 里。

## 快速开始

环境要求：Node.js 22.19 或更新版本、FFmpeg，以及 Chrome 或 Chromium（HyperFrames 会使用已安装的 Chrome，没有的话首次渲染时自动下载）。

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git
cd product-video-skill
npm install            # 同时会把 CLI 编译到 dist/
node dist/cli.js doctor   # 检查 Node.js、FFmpeg 和 Chrome
node dist/cli.js make examples/tidewren-bottle/product.json
```

会生成：

```
opm-out/tidewren-bottle/
  landscape/        可编辑的 1920x1080 工程
  landscape.mp4     24.5 秒
  portrait/         可编辑的 1080x1920 工程
  portrait.mp4      24.5 秒
```

加 `--format all` 可以同时生成方形版（`square/`、`square.mp4`）。渲染前，`make` 会逐个镜头检查文字是否放得下、竖版文字是否超出安全区、对比度是否足够，有问题就停下。在 4 核机器上，每个画幅渲染大约需要 1 到 2 分钟。

做你自己的产品：复制一个样例文件夹，换掉图片，改 `product.json`：

```bash
node dist/cli.js init my-product/product.json   # 生成待填写的模板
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

只有 `name` 和 `images.hero` 是必填的，其余都可选。**没填的内容不会出现在视频里**：工具不会补尺寸、材质、MOQ、认证或联系方式。值为空的规格行会被去掉（并给出警告）。路径相对于 `product.json` 所在目录。图片支持 PNG、JPEG、WebP、SVG，透明背景的产品 PNG 效果最好。

文字长度有上限（例如产品名 90 个字符、最多 4 条卖点、6 行规格），保证 1080p 下每行都看得清；超出时 `validate` 会报错。中文字符按 2 个计算，所以中文产品名最多 45 个字。图片太小时 `validate` 也会提醒（主图和多角度图短边低于 800 px，特写图低于 600 px）。

其他字段：

- `"language": "zh-CN"`：镜头标题自动用中文，并用 Noto Sans SC 渲染中文。默认是 `"en"`。只会把用到的字对应的字体文件复制进工程。
- `"labels"`：替换固定标题，例如 `{"features": "客户为什么选它", "gallery": "多种颜色"}`。可用的键：`sku`、`gallery`、`closeUp`、`specs`、`features`。
- `images.gallery`：2 到 4 张不同角度的产品图，用于多角度展示镜头。完整字段见 [`schema/product.schema.json`](schema/product.schema.json)，VS Code 等编辑器可以用它自动补全。

视频文字用英文时 `language` 不用填；做中文视频时设为 `"zh-CN"`，产品名、卖点和规格直接用中文填写。

## 镜头

| 镜头 | 时长 | 内容 | 需要的字段 |
| --- | --- | --- | --- |
| `intro` 产品开场 | 3.5 秒 | Logo、SKU、产品名、副标题、主图 | `name`、`images.hero` |
| `gallery` 多角度展示 | 4.5 秒 | 2 到 4 张产品图依次展示 | `images.gallery` |
| `detail` 细节特写 | 4 秒 | 1 到 2 张特写图和说明 | `images.details` |
| `specs` 规格卡 | 4.5 秒 | 产品旁边的规格表 | `specs` |
| `features` 卖点卡 | 4.5 秒 | 最多 4 张卖点卡片 | `features` |
| `outro` 品牌收尾 | 3.5 秒 | Logo、产品名、行动号召 | — |

六个镜头全有时视频为 24.5 秒，不含多角度展示时为 20 秒。没有数据的镜头会自动跳过（没有多角度图、特写图和规格时是 11.5 秒）。可以用 `--shots intro,features,outro` 或 `product.json` 里的 `"shots"` 数组指定镜头和顺序。

横版、竖版和方形版各自单独编排，不是互相裁切。竖版里所有文字都放在 TikTok、Instagram Reels 和 YouTube Shorts 按钮不会遮挡的区域内，产品图放在文字下方。产品图始终完整缩放显示（`object-fit: contain`），不会为了铺满而裁切。

文字过长时会自动缩小字号，但不会小于手机上仍可阅读的大小（1080p 下 28 px）。

## 命令

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format 画幅] [--shots a,b,c] [--force]
node dist/cli.js render <工程目录> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [--out DIR] [--format 画幅] [--shots a,b,c] [--quality standard] [--force] [--skip-check]
node dist/cli.js check <工程目录> [--json]
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor
```

`画幅` 可以是 `landscape`、`portrait`、`square`、`both`（横版和竖版，默认）、`all`，或逗号分隔的列表，例如 `portrait,square`。

只要有文字在最小字号下仍放不下，或 HyperFrames 的布局、语法、运行或对比度检查报错，`check` 就以退出码 1 结束。手动改完工程后可以用它检查。

如果想直接输入 `opm`，在仓库里执行一次 `npm link`。

目标工程目录非空时，`generate` 默认不覆盖，需要加 `--force`，避免误删你改过的内容。

## 修改生成的工程

每个工程目录都是一个普通的 HyperFrames 工程：

- `index.html`：品牌色（`:root` 里的 CSS 变量）、布局 CSS、镜头顺序和时间。
- `compositions/01-intro.html`、`02-gallery.html` 等：每个镜头一个文件，包含文字和 GSAP 动画。
- `assets/`：你的图片副本。`fonts/`：Inter 字体，有中文时还有 Noto Sans SC 的子集。`vendor/gsap.min.js`：GSAP。

如果手动加入原文里没有的汉字，这些字可能会用系统字体显示。改 `product.json` 后重新运行 `generate --force`，就会带上对应的字体子集。

修改后预览和重新渲染：

```bash
cd opm-out/tidewren-bottle/landscape
npx hyperframes@0.10.33 preview          # 在浏览器里打开预览
npx hyperframes@0.10.33 render -o ../landscape.mp4
# 或在仓库根目录：
node dist/cli.js render opm-out/tidewren-bottle/landscape
```

## 在 Claude Code 或 Codex 里使用

Agent 可以读取你的产品资料，填写 `product.json`，挑选镜头并运行 CLI。仓库里带了一个 Claude Code skill（`.claude/skills/product-video/SKILL.md`，在本目录运行 Claude Code 时自动加载），以及给 Codex 等 Agent 用的 `AGENTS.md`。给 Agent 的规则和可直接粘贴的提示词见 [docs/agents.md](docs/agents.md)。简短示例：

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

## 样例

两款产品和品牌都是虚构的，所有图和数据都是为本仓库制作的。

- [`examples/tidewren-bottle`](examples/tidewren-bottle)：所有字段都填写，六个镜头齐全。
- [`examples/brightquill-lamp`](examples/brightquill-lamp)：只换了 `product.json` 和图片做出的另一款产品。它没有多角度图，只有一张特写、三条卖点、没有副标题，"Certification" 规格为空，因此不会出现在视频里。
- [`examples/tidewren-bottle-zh`](examples/tidewren-bottle-zh)：水壶的中文版。只新增了 `product.json`，图片直接用英文样例的。

`npm run examples` 会把三个样例都渲染成三种画幅。`scripts/rasterize-art.mjs` 可以从 `examples/*/art/` 里的 SVG 重新生成样例 PNG。

## 测试

```bash
npm test             # 单元测试：校验、缺失字段、错误路径、图片尺寸、工程生成（几秒）
npm run test:render  # 端到端：HyperFrames 布局检查、在 Chrome 里测量文字是否放得下、真实渲染 MP4（几分钟）
```

渲染测试覆盖样例和三种极端情况：89 个字符的英文产品名加长规格和长说明；每个字段都写到上限的中文产品；以及只有产品名、一张图、两条卖点和一行规格的产品。适用的画幅都会测。只要出现文字溢出、文字被截断、竖版文字超出安全区或对比度低于 WCAG AA，测试就会失败；同时检查 MP4 的分辨率和时长。

## 平台情况

| 平台 | 状态 |
| --- | --- |
| Linux（Ubuntu 24.04、Node 22、FFmpeg 6.1、Chrome） | 已验证：单元测试、渲染测试和演示视频都在这里跑过，CI 也在 Ubuntu 上跑两套测试。 |
| macOS | 未人工实测。CI 会在 macOS 上跑单元测试；macOS 上的渲染尚未测试。 |
| Windows | 未人工实测。CI 会在 Windows 上跑单元测试；Windows 上的渲染尚未测试。 |

## 限制

- 视频文字只支持英文和简体中文，暂不支持繁体中文、日文、韩文和从右到左书写的文字。
- 没有音频：视频是静音的，没有音乐和配音。
- 一种视觉风格、六个镜头。布局会根据文字量调整，但不是自由排版。
- 输出为 1080p（1920x1080、1080x1920、1080x1080），30 fps。
- 字体为 Inter（拉丁字母）和 Noto Sans SC（中文）。
- 暂不做：在线服务、账号系统、在线剪辑器、配音、模板商城。

## 许可证

源码和样例素材：[Apache License 2.0](LICENSE)。第三方软件和字体保留各自的许可证，详见 [NOTICE](NOTICE)：

- [HyperFrames](https://github.com/heygen-com/hyperframes)（Apache-2.0）负责渲染视频。
- [GSAP](https://gsap.com)（GreenSock Standard "No Charge" License）负责动画；它从 npm 安装，并复制到每个生成的工程里。
- [Inter](https://github.com/rsms/inter)，作者 The Inter Project Authors（SIL Open Font License 1.1），通过 npm 的 `@fontsource/inter` 安装。
- [Noto Sans SC](https://github.com/notofonts/noto-cjk)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-sc` 安装。
- [Puppeteer](https://github.com/puppeteer/puppeteer)（Apache-2.0）在 `check` 时用 Chrome 测量文字。
