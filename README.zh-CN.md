# Open Product Motion

[English](README.md)

Open Product Motion 把你手上已有的产品资料（产品图、Logo、品牌色、规格和卖点）做成一条短的产品视频。它会生成一个可编辑的视频工程，并在你自己的电脑上渲染成 MP4。面向外贸公司、制造商和独立卖家：没有视频团队，也能为商品页、产品目录和社媒做出干净的产品视频。

- **输入：** 一个 `product.json` 和一个图片文件夹。
- **输出：** 可编辑的 [HyperFrames](https://github.com/heygen-com/hyperframes) 工程（普通的 HTML、CSS 和 GSAP），以及 1080p MP4，支持横版 16:9、竖版 9:16、方形 1:1 和 4:5，同时输出封面图。
- **语言：** 英文、简体中文、繁体中文、日文、韩文、西班牙文、法文、德文、葡萄牙文、俄文和阿拉伯文（从右到左排版）。
- **时长和风格：** 默认按每个镜头的标准时长，也可以指定 15、30、60 秒等目标时长。四种风格预设（`classic` 经典、`minimal` 简约、`industrial` 工业、`premium` 高端），各有自己的配色和动效节奏。
- **背景音乐：** 可选，用你自己提供的音乐文件，自动淡入淡出并对齐视频时长。
- **批量生成：** 导入产品表格（CSV 或 Excel），共用一份品牌设置，一条命令渲染整个产品目录。
- **各种产品图都能用：** 透明背景的抠图 PNG 直接放在画面上；纯白或纯灰背景拍的产品图会自动裁掉多余边距，放在同色卡片上展示。
- **本地运行。** 不需要账号、订阅或 AI API Key。直接使用你的真实产品图，不会重新生成产品。

| 16:9 | 9:16 |
| --- | --- |
| ![16:9 画面](docs/images/tidewren-landscape.jpg) | ![9:16 画面](docs/images/tidewren-portrait.jpg) |

1:1 中文（`examples/tidewren-bottle-zh`）:

![1:1 中文画面](docs/images/tidewren-zh-square.jpg)

风格预设（`minimal` 简约、`industrial` 工业、`premium` 高端；同一产品和图片，未设置品牌色）：

![三种风格预设](docs/images/styles.jpg)

阿拉伯文，从右到左（`examples/brightquill-lamp-ar`）：

![阿拉伯文 16:9 画面](docs/images/lamp-ar-landscape.jpg)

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

加 `--format all` 可以同时生成方形 1:1 和 4:5 版本；也可以用 `--preset tiktok`（或 `listing`、`instagram` 等）直接按平台生成需要的画幅。每个 MP4 旁边都会生成一张封面图（例如 `landscape-cover.png`）。渲染前，`make` 会逐个镜头检查文字是否放得下、竖版文字是否超出安全区、对比度是否足够，有问题就停下。在 4 核机器上，每个画幅渲染大约需要 1 到 2 分钟。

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

文字长度有上限（例如产品名 90 个字符、最多 4 条卖点、6 行规格），保证 1080p 下每行都看得清；超出时 `validate` 会报错。中文、日文和韩文字符按 2 个计算，所以中文产品名最多 45 个字。图片太小时 `validate` 也会提醒（主图和多角度图短边低于 800 px，特写图低于 600 px）。

其他字段：

- `"language"`：`en`（默认）、`zh-CN`、`zh-TW`、`ja`、`ko`、`es`、`fr`、`de`、`pt`、`ru` 或 `ar`。它决定固定的镜头标题和字体。只会把用到的字对应的字体文件复制进工程：拉丁字母和西里尔字母用 Inter；简体中文、繁体中文、日文、韩文分别用 Noto Sans SC、TC、JP、KR（按 `language` 选择，共用的汉字会显示成对应地区的字形）；阿拉伯文用 Noto Sans Arabic。阿拉伯文从右到左排版：横版和方形版整体镜像；竖版保持原来的位置（保证文字在社媒安全区内），文字右对齐。产品文字需要你用对应语言自己填写，工具不做翻译。
- `"style"`：`classic`（默认）、`minimal`、`industrial` 或 `premium`，见[风格](#风格)。
- `"duration"`：目标时长（秒），8 到 120，见[时长](#时长)。
- `"music"`：背景音乐，例如 `{"src": "assets/music.mp3", "volume": 0.8, "fadeIn": 1, "fadeOut": 2, "start": 0}`，或直接写 `"assets/music.mp3"`，见[背景音乐](#背景音乐)。
- `"brandKit"`：共用的 `brand.json` 路径，见[品牌设置](#品牌设置)。
- `"labels"`：替换固定标题，例如 `{"features": "客户为什么选它", "gallery": "多种颜色"}`。可用的键：`sku`、`gallery`、`closeUp`、`specs`、`features`。
- `images.gallery`：2 到 4 张不同角度的产品图，用于多角度展示镜头。完整字段见 [`schema/product.schema.json`](schema/product.schema.json)，VS Code 等编辑器可以用它自动补全。

视频文字用英文时 `language` 不用填；做中文视频时设为 `"zh-CN"`，产品名、卖点和规格直接用中文填写。其他语言同理。

### 产品图

透明背景的抠图 PNG 效果最好：产品直接立在画面上，带柔和的光晕和投影。纯色背景拍的照片（大多数工厂图和电商平台图是白色或灰色背景）也能用：装了 FFmpeg 时，`generate` 会识别纯色背景，裁掉产品四周多余的空白（保留一点边距），再把照片放在同色的圆角卡片上，不会在彩色或深色背景上出现一块突兀的白框。每裁一张图都会打印一条提示。背景复杂的图和场景图按原样缩放显示。不用 AI 抠图，也不会重画产品。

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

### 时长

不填 `duration` 时，每个镜头用上表的时长。在 `product.json` 里写 `"duration": 30`（或命令行加 `--duration 30`），视频就是这个长度：

- **目标较短时**按这个顺序去掉镜头，直到剩下的放得下：多角度展示、细节特写、规格、卖点。开场和结尾始终保留。如果你用 `shots` 自己指定了镜头，就不会去掉任何一个。
- **目标较长时**在卖点卡片后面为每条卖点加一个"卖点特写"镜头：产品图旁边放一条大号、带编号的卖点。
- 之后每个镜头在各自的上下限内拉长或缩短，使总时长正好等于目标。如果素材不够（例如只有两个镜头的产品要 60 秒），视频会做到素材允许的最长，`generate` 会提示。

以完整样例为例：`--duration 15` 得到开场、规格、卖点、结尾；`--duration 60` 得到六个镜头外加四个卖点特写。

### 风格

| 风格 | 外观 | 动效 |
| --- | --- | --- |
| `classic` 经典 | 暖色中性背景，白色卡片带柔和阴影，胶囊标签 | 活泼 |
| `minimal` 简约 | 接近纯白，细线边框代替阴影，纯文字标签 | 更慢，位移更小 |
| `industrial` 工业 | 深灰钢色配安全黄，直角，蓝图网格，斜纹装饰条 | 更快，位移更大 |
| `premium` 高端 | 深炭黑配金色，描边标签和编号，宽字距 | 缓慢顺滑 |

风格的配色只用于你没设置的品牌色，所以 `"style": "industrial"` 加上你自己的 `brand.colors.accent` 会保留你的强调色。切换风格只需改一行 JSON，或用 `--style`。深色风格配透明背景的 PNG 产品图效果最好。

### 背景音乐

使用你自己有权使用的音乐文件（`.mp3`、`.m4a`、`.aac`、`.wav` 或 `.ogg`）。从文件的第 `start` 秒开始播放，音量为 `volume`（0 到 2，默认 0.8），开头用 `fadeIn` 秒淡入（默认 1），在视频结尾前用 `fadeOut` 秒淡出（默认 2）。音乐比视频短时，会用 FFmpeg 循环补满；比视频长时，在视频结束处截断。不做配音。

## 命令

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format 画幅] [--shots a,b,c] [--duration 秒数] [--style 风格] [--force]
node dist/cli.js render <工程目录> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [generate 的选项] [--quality standard] [--skip-check]
node dist/cli.js import <products.csv|products.xlsx> [--out DIR] [--brand brand.json] [--force]
node dist/cli.js batch <文件夹> [--out DIR] [generate 的选项] [--quality standard] [--skip-check] [--generate-only]
node dist/cli.js check <工程目录> [--json]
node dist/cli.js preview <工程目录> [--out DIR]
node dist/cli.js cover <工程目录> [-o FILE.png] [--at 秒数]
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor
```

`画幅` 可以是 `landscape`（16:9）、`portrait`（9:16）、`square`（1:1）、`feed`（4:5）、`both`（横版和竖版，默认）、`all`（全部四种），或逗号分隔的列表，例如 `portrait,feed`。也可以不写 `--format`，用 `--preset` 按投放平台选择（可以用逗号写多个）：

| 预设 | 画幅 | 用途 |
| --- | --- | --- |
| `listing`、`amazon`、`alibaba` | 16:9、1:1 | 商品详情页。Amazon 接受 1080p 以内的 MP4 或 MOV（[Amazon](https://sell.amazon.com/blog/amazon-product-video)）；各平台的最新上传限制请以平台说明为准。 |
| `tiktok`、`reels`、`shorts` | 9:16 | TikTok、Instagram 和 Facebook Reels、YouTube Shorts（1080x1920） |
| `instagram` | 9:16、4:5 | Reels 和信息流帖子（信息流 1080x1350） |
| `facebook` | 4:5、1:1 | Facebook 信息流 |
| `social` | 9:16、4:5、1:1 | 所有社媒画幅 |

尺寸依据各平台截至 2026 年 12 月公布的推荐规格（[汇总](https://www.socialpilot.co/insights/social-media-video-sizes-cheat-sheet)）。预设只决定画幅，时长和风格仍按你的设置。

`make` 和 `render` 会在每个 MP4 旁边生成一张封面图（例如 `landscape-cover.png`）：取自开场镜头后段、产品名和产品图都已出现的一帧，原始分辨率，可用作商品页缩略图和视频封面。`cover` 不用渲染视频就能从工程生成同样的封面，`--at` 可以指定任意时间点。

`preview` 几秒内为每个镜头生成一张静帧和一张总览图（`<工程>-preview/contact-sheet.jpg`），完整渲染前就能先检查文字和图片。

`import` 把表格转成产品文件夹，见[表格导入](#表格导入)。

`batch` 对 `<文件夹>/<名称>/product.json` 逐个执行 `make`，输出到 `<out>/<名称>/`。某个产品出错时会记录下来并跳过，其余产品照常处理。最后写出 `batch-report.json` 和 `batch-report.md`（每个产品的结果、时长、文件和提示），只要有产品失败就以退出码 1 结束。`--duration` 和 `--style` 对所有产品生效；不加则用各自 `product.json` 里的设置。如果文件夹里有 `brand.json`，它会作为所有没有单独指定品牌设置的产品的品牌设置。

### 表格导入

`import` 读取 `.csv`（逗号、分号或制表符分隔）、`.tsv` 或 `.xlsx` 文件（第一个工作表）。第 1 行是列名，之后每一行是一个产品，生成 `<out>/<文件夹>/product.json`（`<out>` 默认是表格旁边、与表格同名的文件夹）。列的顺序不限，列名不区分大小写：

| 列 | 字段 |
| --- | --- |
| `name`（必填）、`sku`、`tagline` | 文字字段 |
| `hero`、`gallery`（多个路径用 `\|` 分隔），或 `gallery1`...`gallery4` | 图片，路径相对于表格文件 |
| `detail1`、`detail1_caption`、`detail2`、`detail2_caption` | 细节特写 |
| `feature1`...`feature4`，或 `features`（用 `\|` 分隔） | 卖点 |
| `spec: Material`、`spec: 容量`…… | 每个规格一列，`spec:` 后面的文字就是规格名 |
| `cta`、`cta_detail` | 行动号召 |
| `brand`、`logo`、`primary`、`accent`、`background`、`text` | 品牌（通常放在品牌设置里更方便） |
| `language`、`style`、`duration`、`music`、`folder` | 单个产品的设置；`folder` 指定输出文件夹名（默认取自 `sku` 或 `name`） |

空单元格不会写进去，所以某个产品的 `spec: MOQ` 为空时，视频里就没有起订量这一行。不认识的列会列出来并忽略。每个新生成的 `product.json` 都会校验；已有的文件不会被覆盖，除非加 `--force`。

```bash
node dist/cli.js import examples/catalog/products.csv --brand examples/catalog/brand.json --out catalog
node dist/cli.js batch catalog --preset listing --out catalog-videos
```

### 品牌设置

`brand.json` 存放同一品牌所有产品共用的内容：`brand`（名称、Logo、品牌色）、`style`、`language`、`labels`、`music`、`duration`、`cta` 和 `shots`。在 `product.json` 里写 `"brandKit": "../brand.json"`（或导入时用 `import --brand`），或者把它放在运行 `batch` 的文件夹里。`product.json` 里的值优先于品牌设置；`brand.colors` 按颜色逐个合并。品牌设置里的路径相对于 `brand.json` 所在位置。

只要有文字在最小字号下仍放不下，或 HyperFrames 的布局、语法、运行或对比度检查报错，`check` 就以退出码 1 结束。手动改完工程后可以用它检查。

如果想直接输入 `opm`，在仓库里执行一次 `npm link`。

目标工程目录非空时，`generate` 默认不覆盖，需要加 `--force`，避免误删你改过的内容。

## 修改生成的工程

每个工程目录都是一个普通的 HyperFrames 工程：

- `index.html`：品牌色（`:root` 里的 CSS 变量）、布局 CSS、镜头顺序和时间。
- `compositions/01-intro.html`、`02-gallery.html` 等：每个镜头一个文件，包含文字和 GSAP 动画。
- `assets/`：你的图片和音乐副本。`fonts/`：文字需要的 Inter、Noto Sans SC 或 Noto Sans Arabic 字体子集。`vendor/gsap.min.js`：GSAP。

如果手动加入原文里没有的文字系统（例如在英文视频里加中文或阿拉伯文），这些字可能会用系统字体显示。改 `product.json` 后重新运行 `generate --force`，就会带上对应的字体子集。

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

所有产品和品牌都是虚构的，所有图、数据和音乐都是为本仓库制作的。

- [`examples/tidewren-bottle`](examples/tidewren-bottle)：所有字段都填写，六个镜头齐全，带背景音乐（`assets/music.m4a`，由 `scripts/make-demo-music.mjs` 用代码合成的 16 秒循环）。
- [`examples/brightquill-lamp`](examples/brightquill-lamp)：只换了 `product.json` 和图片做出的另一款产品。它没有多角度图，只有一张特写、三条卖点、没有副标题，"Certification" 规格为空，因此不会出现在视频里。
- [`examples/tidewren-bottle-zh`](examples/tidewren-bottle-zh)：水壶的中文版。只新增了 `product.json`，图片直接用英文样例的。
- [`examples/brightquill-lamp-ar`](examples/brightquill-lamp-ar)：台灯的阿拉伯文版，从右到左排版，使用 `industrial` 风格且不设品牌色。
- [`examples/catalog`](examples/catalog)：一家虚构经销商的产品表（`products.csv`）和品牌设置（`brand.json`），用于演示 `import` 和 `batch`。

`npm run examples` 会把四个产品样例渲染成 16:9、9:16、1:1 和 4:5，另外渲染 15 秒和 60 秒版本、每种风格各一条以及产品目录样例，每条都带封面图。`scripts/rasterize-art.mjs` 可以从 `examples/*/art/` 里的 SVG 重新生成样例 PNG。

## 测试

```bash
npm test             # 单元测试：校验、缺失字段、错误路径、图片尺寸、工程生成（几秒）
npm run test:render  # 端到端：HyperFrames 布局检查、在 Chrome 里测量文字是否放得下、真实渲染 MP4（几分钟）
```

渲染测试覆盖样例和这些极端情况：89 个字符的英文产品名加长规格和长说明；每个字段都写到上限的中文产品；`premium` 风格的长文字西班牙文产品；`minimal` 风格的俄文产品；只有产品名、一张图、两条卖点和一行规格的产品；每种风格的 60 秒版本；15 秒和 30 秒版本；长文字的日文、韩文和繁体中文产品；以及白底和灰底拍摄的产品图。适用的画幅（包括 4:5）都会测；另有一条带循环背景音乐的阿拉伯文渲染，检查音轨和淡入淡出；还有一次 `make`，检查 4:5 的 MP4、封面图和 `preview`。只要出现文字溢出、文字被截断、竖版文字超出安全区或对比度低于 WCAG AA，测试就会失败；同时检查 MP4 的分辨率和时长。

## 平台情况

| 平台 | 状态 |
| --- | --- |
| Linux（Ubuntu 24.04、Node 22、FFmpeg 6.1、Chrome） | 已验证：单元测试、全部渲染测试和演示视频都在这里跑过，CI 也在 Ubuntu 上跑两套测试。 |
| macOS（GitHub Actions `macos-latest`，Apple 芯片的 macOS 26） | 已在 CI 机器上验证渲染：每次推送都会跑单元测试、渲染冒烟测试（中文和阿拉伯文布局检查、文字测量、一条带音乐的阿拉伯文渲染）和一次完整的 `make`，均通过。没有在真实 Mac 上人工试过。 |
| Windows（GitHub Actions `windows-latest`，Windows Server 2025） | 与 macOS 相同：单元测试、渲染冒烟测试和完整 `make` 在 CI 机器上通过。没有在真实 Windows 电脑上人工试过。 |

CI 渲染出的 MP4 作为工作流附件保留 90 天。

## 限制

- 语言：只支持上面列出的十一种，暂不支持希伯来文、印地文、泰文和越南文。工具不翻译产品文字。
- 阿拉伯文、日文和韩文排版通过了自动布局测试，并人工看过画面，但没有请母语读者审阅。
- 只能识别纯色背景（边缘是同一种颜色）的产品图，不用 AI 抠图。处理产品图需要 FFmpeg；没有 FFmpeg 时按原图使用。
- Excel 只支持 `.xlsx`（不支持旧的 `.xls`），只读第一个工作表的单元格值。
- 只有背景音乐：没有配音和音效，音乐也不会对齐镜头切换的节拍。
- 四种风格预设、七种镜头。布局会根据文字量调整，但不是自由排版。
- 输出为 1080p（1920x1080、1080x1920、1080x1080、1080x1350），30 fps。
- 暂不做：在线服务、账号系统、在线剪辑器、配音、模板商城。

## 许可证

源码和样例素材：[Apache License 2.0](LICENSE)。第三方软件和字体保留各自的许可证，详见 [NOTICE](NOTICE)：

- [HyperFrames](https://github.com/heygen-com/hyperframes)（Apache-2.0）负责渲染视频。
- [GSAP](https://gsap.com)（GreenSock Standard "No Charge" License）负责动画；它从 npm 安装，并复制到每个生成的工程里。
- [Inter](https://github.com/rsms/inter)，作者 The Inter Project Authors（SIL Open Font License 1.1），通过 npm 的 `@fontsource/inter` 安装。
- [Noto Sans SC](https://github.com/notofonts/noto-cjk)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-sc` 安装。
- [Noto Sans Arabic](https://github.com/notofonts/arabic)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-arabic` 安装。
- [Noto Sans JP、KR 和 TC](https://github.com/notofonts/noto-cjk)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-jp`、`-kr` 和 `-tc` 安装。
- [fflate](https://github.com/101arrowz/fflate)（MIT）在 `import` 时解压 `.xlsx` 文件。
- [Puppeteer](https://github.com/puppeteer/puppeteer)（Apache-2.0）在 `check` 时用 Chrome 测量文字。
