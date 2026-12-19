<p align="center">
  <img src="docs/images/hero-zh.jpg" alt="Open Product Motion：放进产品图，拿到产品视频。同一款产品渲染出横版、竖版、方形和 4:5。" width="100%">
</p>

<p align="center">
  <b>把手上现成的产品图、规格和 Logo，做成各平台都能直接发的产品短视频。<br>在你自己的电脑上渲染。不用注册账号，不用订阅，也不用视频团队。</b>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/product-video-skill"><img src="https://img.shields.io/npm/v/product-video-skill?color=0F4C5C&label=npm" alt="npm 版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-E36414" alt="Apache-2.0 许可证"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022.19-13212B" alt="Node.js 22.19 或更新版本">
  <img src="https://img.shields.io/badge/Linux%20%C2%B7%20macOS%20%C2%B7%20Windows-tested%20in%20CI-5d7680" alt="Linux、macOS、Windows 均在 CI 中测试">
</p>

<p align="center">
  <a href="#一分钟试用">马上试用</a> ·
  <a href="#能做什么">能做什么</a> ·
  <a href="#亮点">亮点</a> ·
  <a href="#快速开始">完整文档</a> ·
  <a href="#限制">限制</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <img src="docs/images/demo.gif" alt="用示例水壶做出的 24 秒产品视频：开场、多角度、细节特写、规格表、卖点和收尾" width="800">
  <br><sub><code>examples/tidewren-bottle</code> 的成片，只用了一个 <code>product.json</code> 和六张图。MP4 里有声音。</sub>
</p>

## 怎么用

![产品图、Logo 和 product.json 进去，opm make 出来四种画幅的 MP4，外加封面、字幕和发布文案](docs/images/how-it-works-zh.jpg)

1. **写清楚产品**：一个 `product.json`，填产品名、图片、Logo、品牌色、卖点、规格和行动号召。只有产品名和一张图是必填的。
2. **运行 `opm make`**：它会校验输入，生成可编辑的视频工程（基于 [HyperFrames](https://github.com/heygen-com/hyperframes) 的普通 HTML、CSS 和 GSAP），检查每一行字都放得下，然后渲染 MP4。
3. **直接发布**：每条视频都附带封面图、SRT 和 WebVTT 字幕，以及含标题、描述和话题标签的发布文案；也可以按平台一键整理成分发包。

产品图原样使用，绝不重画。`product.json` 里没写的内容（尺寸、材质、起订量、认证、联系方式）在视频里就不出现，不会凭空编造。

## 一分钟试用

需要 Node.js 22.19 或更新版本。FFmpeg 和 Chrome 首次使用时会自动安装。

```bash
npx -y product-video-skill init my-product/product.json     # 生成一份待填写的模板
npx -y product-video-skill make my-product/product.json --out out/my-product
```

也可以直接渲染仓库里的示例水壶：

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git && cd product-video-skill
npm install
node dist/cli.js make examples/tidewren-bottle/product.json   # 横版和竖版 MP4 输出到 opm-out/
```

## 能做什么

| | 你提供 | 你得到 |
| --- | --- | --- |
| **产品视频** | 产品图、规格、Logo、品牌色 | 用于商品页、产品目录和社媒的短视频（15、30、60 秒或自定时长），横版、竖版、方形和 4:5 都有 |
| **整个产品目录** | 产品表格、Shopify 或 WooCommerce 店铺，或一个随时放入新产品的文件夹 | 每个产品一条视频，产品有改动就重新出片 |
| **展会和活动回顾** | 一个视频素材文件夹，加一句话说明活动 | 自动挑出最好的镜头（排除抖动和跑题的），配上开场、字幕和收尾（[`opm recap`](#一句话出片opm-recap)） |
| **长视频切短视频** | 一场演讲、圆桌或直播的录像 | 挑出最精彩的段落做成短视频，删掉停顿，字幕跟着说话节奏走（[`opm quotes`](#挑金句删停顿出预告版)） |

**十六种镜头**，只有你的数据里有对应内容时才会出现：

![其中十二种镜头：开场加促销角标、多色并排、细节特写、尺寸图、前后对比、型号对比、规格表、使用步骤、包装清单、客户评价、认证标志、收尾加二维码](docs/images/scenes-zh.jpg)

## 亮点

**每种画幅单独排版。** 横版、竖版、方形和 4:5 各有自己的布局，不靠裁切。竖版文字都放在短视频平台按钮遮不到的安全区里，产品名再长也会自动缩小，不会溢出。

**四种风格，改一行 JSON。** `classic` 经典、`minimal` 简约、`industrial` 工业、`premium` 高端，各有配色和动效节奏。你的品牌色、字体、圆角和 Logo 动画叠加在上面，也可以写进一个所有产品共用的主题文件。

![同一款台灯的经典、简约、工业、高端四种风格](docs/images/styles.jpg)

**11 种语言。** 英文、简体中文、繁体中文、日文、韩文、西班牙文、法文、德文、葡萄牙文、俄文，以及从右到左排版的阿拉伯文。一个 `product.json` 写好多语言文案，每种语言各出一版；也可以让 `opm translate` 先起草，再由人校对。

![同一条视频的英文、简体中文和阿拉伯文版本](docs/images/languages.jpg)

**自带声音。** 按风格现场生成原创配乐（没有版权问题），镜头切换卡在节拍上。也可以换成你自己的音乐或音乐库，加上用你电脑上的语音朗读的旁白，以及逐词高亮的大字幕。

**拿来就能发。** 每条视频渲染后都会自动检查黑屏或静止画面、首帧空白、响度和平台时长限制。`opm pack` 按平台整理视频，配好对应尺寸的封面、按字数限制裁好的文案和上传表。

**交给 AI Agent 来做。** Claude Code、Codex、Gemini CLI 等 Agent 可以读你的规格书，填好 `product.json`，再运行命令行（[怎么用](#在-ai-agent-里使用claude-codecodex-等)）。也提供本地 MCP 服务。核心流程不需要任何模型或 API Key。

**随便改。** 工程就是普通的 HTML 和 CSS。在 `opm studio` 里一边播放一边改文字、换图、调镜头顺序，或者用 HTML 自己写镜头。

## 不做什么

它用你的素材做视频，不替你编素材。它不生成产品图，不写你没给的信息，不帮你上传或定时发布，也不是在线服务。客户评价和认证标志按你写的原样展示。哪些已经测试、哪些还没有，见[限制](#限制)和[平台情况](#平台情况)。

---

以下是完整的使用文档。

## 快速开始

环境要求：Node.js 22.19 或更新版本。FFmpeg 和 Chrome 会自动准备：电脑上没有 FFmpeg 时，首次渲染会把它下载到 `~/.opm/bin`（固定版本的静态构建，来自 GitHub，按 SHA-256 校验；设置 `OPM_AUTO_INSTALL=0` 可关闭）；HyperFrames 会使用已安装的 Chrome，没有的话自动下载。`opm doctor --fix` 可以提前一次装好这两样。

不用克隆仓库，直接从 npm 运行：

```bash
npx -y product-video-skill doctor --fix               # 检查 Node.js，缺 FFmpeg 或 Chrome 时自动安装
npx -y product-video-skill init my-product/product.json
npx -y product-video-skill make my-product/product.json --out out/my-product
```

也可以 `npm install -g product-video-skill` 装一次，之后用 `opm` 代替 `npx -y product-video-skill`。npm 包里只有命令行工具，下面用到的样例在仓库里：

```bash
git clone https://github.com/NextBeforeAnd/product-video-skill.git
cd product-video-skill
npm install            # 同时会把 CLI 编译到 dist/
node dist/cli.js doctor --fix   # 检查 Node.js，缺 FFmpeg 或 Chrome 时自动安装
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

改完 `product.json` 后直接再运行同一条命令即可，工程会重新生成：opm 会记录它写过的文件（`.opm-files.json`），只有当你手动改过其中的文件时才需要 `--force`。渲染先写到临时文件名，完成后再改名，所以渲染失败或中途按 Ctrl+C，都不会留下写了一半的 MP4。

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
- `"labels"`：替换固定标题，例如 `{"features": "客户为什么选它", "gallery": "多种颜色"}`。可用的键：`sku`、`gallery`、`closeUp`、`specs`、`features`、`variants`、`steps`、`box`、`dimensions`、`scan`。
- `images.gallery`：2 到 4 张不同角度的产品图，用于多角度展示镜头。
- `"clips"`、`"variants"`、`"steps"`、`"box"`、`"dimensions"`、`"promo"` 和 `cta.url`：见[更多镜头](#更多镜头)。`"reviews"`、`"certs"`、`"compare"` 和 `"beforeAfter"`：见[评价、认证、型号对比、前后对比](#评价认证型号对比前后对比)。
- `"customScenes"`、`"theme"`、`"bumpers"`、`"versions"`、`"hashtags"` 和 `cta.qrLogo`：见[自定义镜头](#自定义镜头html-和-css)、[主题文件](#主题文件)、[片头片尾](#片头片尾)、[多版本](#多版本)和[渲染之后](#渲染之后质检字幕发布文案)。
- `brand.fonts` 和 `brand.look`：见[品牌字体和细调](#品牌字体和细调)。`"translations"`：见[多语言](#多语言)。
- 完整字段见 [`schema/product.schema.json`](schema/product.schema.json)，VS Code 等编辑器可以用它自动补全。

视频文字用英文时 `language` 不用填；做中文视频时设为 `"zh-CN"`，产品名、卖点和规格直接用中文填写。其他语言同理。

### 产品图

透明背景的抠图 PNG 效果最好：产品直接立在画面上，带柔和的光晕和投影。纯色背景拍的照片（大多数工厂图和电商平台图是白色或灰色背景）也能用：装了 FFmpeg 时，`generate` 会识别纯色背景，裁掉产品四周多余的空白（保留一点边距），再把照片放在同色的圆角卡片上，不会在彩色或深色背景上出现一块突兀的白框。每裁一张图都会打印一条提示。背景复杂的图和场景图按原样缩放显示，除非你开启抠图（见下文）。不会重画产品。

### 复杂背景抠图（可选插件）

在桌面、货架或车间里拍的产品照，可以在你的电脑上用背景去除模型抠出产品：

```bash
opm setup cutout                 # 只需一次：把 ONNX Runtime 和 IS-Net 模型（179 MB）装到 ~/.opm
opm cutout photo.jpg             # 先试一张：在照片旁边写出 photo-cutout.png
```

然后在 `product.json` 里加上 `"cutout": true`（或命令行加 `--cutout`）：产品本身的照片（主图、多角度图、款式图、包装图、尺寸图）中没有纯色背景的，会被抠出、裁到产品四周，像棚拍抠图一样摆放。`"cutout": "all"` 连纯色背景的照片也抠。细节特写和使用步骤图保持原样。结果缓存在 `~/.opm/cache`，其他画幅、语言和版本直接复用。`generate` 会为每张抠过的图打印提示。没有安装插件时照片按原样使用，并提示怎么安装。

| 模型（`--model`） | 大小 | |
| --- | --- | --- |
| `isnet`（默认） | 179 MB | IS-Net 通用版，产品边缘干净。Apache-2.0。 |
| `birefnet` | 224 MB | BiRefNet lite：细节更好（毛发、绑带），更慢。MIT。 |
| `u2netp` | 4.6 MB | U-2-Net 小模型：快、体积小，边缘较粗。Apache-2.0。 |

模型会找画面中间附近的主体；离产品较远、也被识别出来的其他东西会被去掉，但紧贴产品的东西（瓶子旁边的杯子、上方的搁板）可能会留下。渲染前看一下抠图结果（`opm cutout` 或预览帧），不对时换一个模型或换一张照片。模型是 [rembg](https://github.com/danielgatis/rembg) 发布的 ONNX 导出版，从 GitHub 下载；`--from 文件` 可以安装你自己下载好的模型。装了多个模型时用 `OPM_CUTOUT_MODEL` 指定。

## 镜头

| 镜头 | 时长 | 内容 | 需要的字段 |
| --- | --- | --- | --- |
| `intro` 产品开场 | 3.5 秒 | Logo、SKU、产品名、副标题、主图、促销角标 | `name`、`images.hero` |
| `gallery` 多角度展示 | 4.5 秒 | 2 到 4 张产品图依次展示 | `images.gallery` |
| `detail` 细节特写 | 4 秒 | 1 到 2 张特写图和说明 | `images.details` |
| `specs` 规格卡 | 4.5 秒 | 产品旁边的规格表 | `specs` |
| `features` 卖点卡 | 4.5 秒 | 最多 4 张卖点卡片 | `features` |
| `outro` 品牌收尾 | 3.5 秒 | Logo、产品名、行动号召、二维码 | — |
| `clips` 视频片段 | 每段 4.5 秒 | 你自己拍的视频，铺满画面，可加一行字幕 | `clips` |
| `variants` 多款可选 | 4.5 秒 | 2 到 4 款颜色或型号并排（竖版依次展示） | `variants` |
| `dimensions` 尺寸标注 | 4.5 秒 | 产品图加尺寸线，以及尺寸和重量 | `dimensions` |
| `steps` 使用步骤 | 5 秒 | 2 到 4 个带编号的步骤，每步可配一张图 | `steps` |
| `box` 包装清单 | 4 秒 | 产品图旁边的包装内容清单 | `box` |
| `beforeafter` 前后对比 | 4.5 秒 | 两张照片，从"之前"划到"之后" | `beforeAfter` |
| `compare` 型号对比 | 5 秒 | 2 或 3 个型号的对比表，可突出其中一列 | `compare` |
| `reviews` 客户评价 | 5.5 秒 | 最多 3 条客户评价和星级 | `reviews` |
| `certs` 认证标志 | 4 秒 | 最多 6 个认证或检测标志 | `certs` |
| `custom` 自定义镜头 | 每个 2-10 秒 | 你用 HTML 和 CSS 写的镜头 | `customScenes` |
| `brand-in`、`brand-out` 片头片尾 | 1-6 秒 | 开场前和结尾后的 Logo 动画或结束画面 | `bumpers` |

镜头顺序：brand-in、intro、clips、gallery、beforeafter、variants、detail、dimensions、compare、specs、features、reviews、certs、steps、box、custom、outro、brand-out（写了 `"after"` 的自定义镜头会紧跟在那个镜头后面）。原有六个镜头全有时视频为 24.5 秒，不含多角度展示时为 20 秒。没有数据的镜头会自动跳过（没有多角度图、特写图和规格时是 11.5 秒）。可以用 `--shots intro,features,outro` 或 `product.json` 里的 `"shots"` 数组指定镜头和顺序。

横版、竖版和方形版各自单独编排，不是互相裁切。竖版里所有文字都放在 TikTok、Instagram Reels 和 YouTube Shorts 按钮不会遮挡的区域内，产品图放在文字下方。产品图始终完整缩放显示（`object-fit: contain`），不会为了铺满而裁切。

文字过长时会自动缩小字号，但不会小于手机上仍可阅读的大小（1080p 下 28 px）。

### 时长

不填 `duration` 时，每个镜头用上表的时长。在 `product.json` 里写 `"duration": 30`（或命令行加 `--duration 30`），视频就是这个长度：

- **目标较短时**按这个顺序去掉镜头，直到剩下的放得下：多角度展示、包装清单、认证标志、尺寸标注、型号对比、使用步骤、多款可选、前后对比、客户评价、细节特写、自定义镜头、视频片段、规格、卖点。开场、结尾和片头片尾始终保留，片头片尾和自定义镜头的时长不变。如果你用 `shots` 自己指定了镜头，就不会去掉任何一个。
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

默认每个视频都有声音。没有提供音乐文件时，opm 会按风格现场为这个视频生成一段纯音乐：classic 用 `upbeat`（104 BPM，轻快的流行节奏），minimal 用 `calm`（90 BPM，柔和的铺底和钟声），industrial 用 `bold`（120 BPM，四拍底鼓），premium 用 `elegant`（78 BPM，舒缓开阔）。音乐和视频一样长，最后一个和弦正好落在结尾，镜头切换点会移到节拍上（最多 0.45 秒，且不超出各镜头的时长范围）。音乐是在你的电脑上用振荡器和噪声合成的，不需要下载，也没有版权需要核实；同一个产品每次生成的音乐相同，不同产品的调和节奏型不同。每次镜头切换还会有一声轻柔的 whoosh 音效，放在单独的音轨（`assets/sfx.m4a`），用你自己的音乐时也有。

```json
"soundtrack": "calm",
"sfx": { "volume": 0.3 }
```

`"soundtrack"` 可以写 `true`（默认）、`false`（不要音乐）、一种情绪（`upbeat`、`calm`、`bold`、`elegant`），或 `{"mood": "calm", "volume": 0.8}`。`"sfx"` 可以写 `true`（默认）、`false` 或 `{"volume": 0.5}`。命令行用 `--soundtrack off|on|calm|...` 和 `--sfx off|on`。自动生成的是简单的背景音乐；想要有辨识度的声音，请用你自己的音乐：

使用你自己有权使用的音乐文件（`.mp3`、`.m4a`、`.aac`、`.wav` 或 `.ogg`）。从文件的第 `start` 秒开始播放，音量为 `volume`（0 到 2，默认 0.8），开头用 `fadeIn` 秒淡入（默认 1），在视频结尾前用 `fadeOut` 秒淡出（默认 2）。音乐比视频短时，会用 FFmpeg 循环补满；比视频长时，在视频结束处截断。有配音时，说话期间背景音乐会自动压低（见下文）。

写 `"beatSync": true` 时，会用 FFmpeg 检测音乐的速度和节拍，把每个镜头切换点移到最近的节拍上（最多移动 0.45 秒），前提是前后两个镜头都还在各自的时长范围内；总时长不变。`generate` 会报告检测到的 BPM 以及有多少个切换点落在节拍上。没有稳定节奏的音乐会保持原计划，并给出提示。鼓点或音符起音清楚的音乐检测效果最好。

**音乐库。** 把 `"music"` 指向一个放着你自己曲子的文件夹（`"music": "music/"`，或者写在[品牌设置](#品牌设置)里，让所有产品共用），每个视频会自动挑情绪合适的一首：有 soundtrack 情绪就用它，否则按风格（`upbeat`、`calm`、`bold`、`elegant`），也可以写 `"music": {"src": "music/", "mood": "calm"}` 指定。曲子的情绪先看文件夹里的 `tracks.csv`（每行 `文件名,情绪`），没有就看文件名里的词（`calm-piano.mp3`、`epic-drive.mp3`、`欢快.mp3`），再没有就按节奏快慢判断。优先选长度够整个视频的曲子；情绪相同的不同产品会分到不同的曲子，批量出片不会全是同一首。剪辑点会对上所选曲子的节拍（写 `"beatSync": false` 关闭），生成提示会写明选了哪首、为什么。只放你有权使用的音乐。

### 配音

`"voiceover": true`（或 `--voiceover on`）用视频的语言加一段旁白，内容来自产品自己的文案：开场读产品名和副标题，然后是细节图说明、前三条规格、每条卖点和结尾的行动号召。不会添加任何内容，网址和邮箱不会被读出来。每句话单独合成、放进它所在的镜头，所以：

- 某个镜头的句子需要更多时间时，这个镜头会自动加长，最多比它通常的最长时长再多 4 秒；仍然放不下的句子会省略并给出提示。超过 8 秒的镜头，背景上会有一团品牌强调色的柔光缓慢移动，配音期间画面不会静止；
- 指定了 `--duration` 时，其他镜头在各自范围内缩短；短视频里会依次省略次要镜头的旁白（先是规格，然后是细节类镜头，再是卖点），直到放得下；开场和结尾始终有旁白；
- 字幕（`.srt`、`.vtt`）就是念出来的句子，说到哪句显示哪句；
- 说话时背景音乐压低到 `duck`（默认为音乐音量的 0.35），有短暂的渐变；
- 配音响度统一，渲染后的检查会测量混音后的整体响度。

自己写的台词放在 `"script"` 里，按镜头 id（`spotlight-2`、`clip-1`、`custom-<id>`）或镜头类型（`intro`、`detail`、`specs`、`features`、`outro` 等）填写；`""` 或 `false` 表示这个镜头不说话。翻译写在 `translations.<语言>.voiceover.script`。数字和单位会读成文字（"750 ml" 读作"七百五十毫升"），字幕里仍保持原样。视频素材镜头不能比素材本身长，所以它的台词最多加快 25%，再放不下就省略句子并给出提示。

```json
"voiceover": {
  "engine": "auto",
  "voice": "kokoro",
  "speed": 1,
  "duck": 0.3,
  "script": { "outro": "欢迎索取样品。", "gallery": false }
}
```

语音引擎（`engine`）：

| 引擎 | 谁来读 | 需要什么 |
| --- | --- | --- |
| `system` | 电脑自带的语音：macOS 的 `say`、Windows 语音、Linux 上的 espeak-ng | macOS 和 Windows 不需要额外安装（对应语言的语音要在系统设置里装好）；Linux 需要 `apt install espeak-ng` |
| `local` | 在你电脑上运行的自然神经网络语音：Kokoro（英文、普通话）和 Piper 语音（德、西、法、葡、俄、阿拉伯文、英文、普通话） | `opm setup voice kokoro`（147 MB）或 `opm setup voice piper-de`（每个 67 MB） |
| `command` | 任何能写出 WAV 文件的程序，比如 [Piper](https://github.com/OHF-Voice/piper1-gpl)：`"command": "piper -m voices/en_US-amy-medium.onnx -f {out}"`。文本从标准输入传入，也可用 `{text}` / `{textFile}`；另有 `{lang}`、`{voice}`、`{speed}` | 该程序 |
| `http` | 兼容 OpenAI 的 `/v1/audio/speech` 接口：你电脑上的语音服务（`"url": "http://127.0.0.1:8880/v1/audio/speech"`），或用 `OPENAI_API_KEY`（或 `OPM_TTS_API_KEY`）里的密钥调用 OpenAI | 可选；密钥只从环境变量读取 |
| `auto`（默认） | 装了能说这种语言的本地语音模型就用它，否则用系统语音 | |

`voice` 指定声音：本地模型（`kokoro`、`kokoro:5` 表示第 5 号说话人、`piper-de`）、系统语音名（`Tingting`、`Microsoft Huihui Desktop`、`cmn`）或接口的声音名。命令行用 `--voice 名字` 设置。`opm voice list` 列出这台电脑上的语音以及每种语言会用哪个；`opm voice test "你好" --lang zh-CN` 生成一个 WAV 试听。念过的句子缓存在 `~/.opm/cache/voice`（或 `$OPM_HOME`），其他画幅和下次运行不会重新合成。工程里的 `meta.json` 列出每句话和它的时间，`assets/voice.m4a` 是配音音轨。

日文、韩文和繁体中文暂时没有本地语音模型，使用系统语音（macOS：Kyoko、Yuna、Meijia；Windows：对应语言的语音包；Linux：espeak-ng，听起来比较机械）。发布前请找母语者听一遍。

#### 逐词字幕

`"captions": true`（或 `--captions`）会把配音的大字幕烧进画面，样式和 TikTok、Reels 上的短视频字幕一样：每次显示几个词，放在深色底框上，正在念的词用强调色点亮（强调色太深、在底框上看不清时改用黄色）。中文和日文按词切分，不是一个字一个字地跳。9:16 画幅里，字幕会留在 TikTok、Reels 和 Shorts 不遮挡的区域（平台文案的上方、右侧按钮的左边），`check` 会像检查其他文字一样检查它。写 `{"position": "middle", "size": 1.2}` 可以把字幕放到中间并放大（0.6 到 1.6）。

每个词的时间由配音推算：每句话是单独的音频片段，开始和结束时间都已知，句子内部再按词的长度把词分配到有声音的部分，逗号后面多留一点停顿。结果接近但不精确（没有用语音识别），较长的词念得快时可能会提前或推后一点点亮。逐词字幕需要配音；没有配音时 `generate` 会提示并跳过。

### 更多镜头

```json
{
  "clips": [{ "src": "assets/pour.mp4", "start": 2, "duration": 4, "caption": "倒水不滴漏", "sound": false }],
  "variants": [
    { "image": "assets/teal.png", "name": "湖蓝" },
    { "image": "assets/sand.png", "name": "沙色", "note": "哑光表面" }
  ],
  "steps": ["装入冰块和水", "拧紧壶盖直到密封圈压紧", "把提环扣在背包上"],
  "box": { "items": ["水壶", "钢盖", "备用密封圈"], "image": "assets/box.png" },
  "dimensions": { "width": "直径 78 mm", "height": "265 mm", "depth": "78 mm", "weight": "390 g", "image": "assets/front.png" },
  "promo": { "text": "八五折", "detail": "展会订单专享" },
  "cta": { "headline": "申请样品", "detail": "sales@tidewren.example", "url": "https://tidewren.example/trailflask" }
}
```

- **`clips`**（最多 8 段）：你自己拍的视频（`.mp4`、`.mov`、`.m4v`、`.webm` 或 `.mkv`）。每段是一个铺满画面的镜头。素材形状和视频不同时（比如横拍素材放进 9:16 视频），裁切会跟着产品走：opm 每秒几次在背景上找到产品，平滑地跟着它移动画面。`"framing": "center"` 改为从中间裁切，`{"x": 0.7, "y": 0.5}` 则始终保留画面中这个位置（占宽和高的比例）。在干净的桌面或背景布前拍效果最好；画面太杂时 opm 会从中间裁切并给出提示。`start` 是从文件第几秒开始，`duration` 限制最多用多长（视频片段镜头不会比你给的素材长，最长 8 秒）。片段会用 FFmpeg 转成 H.264 放进工程；默认去掉原声，写 `"sound": true` 才保留。字幕放在实色底板上，任何画面上都看得清。
- **`variants`**（2 到 4 款）：每款一张图和一个名称，可加一句简短说明。各款的拍摄角度和构图请保持一致。
- **`steps`**（2 到 4 步）：直接写文字，或写成 `{"text": ..., "image": ...}`。要么每一步都配图，要么都不配。横版且每步有图时分栏展示；其他情况是编号列表，旁边显示当前步骤的图（没有则显示主图）。
- **`box`**：最多 8 项，可配一张图（默认用主图）。
- **`dimensions`**：必须有 `width` 和/或 `height`，可选 `depth`、`weight`，带单位的文字。尺寸图会从图片的透明或纯色背景测出产品的边缘，沿边缘画尺寸线，所以请用正面平视图（`image`，默认用主图）。工具不做任何换算，数值按你写的原样显示。竖版的数值列在上方安全区内，尺寸线上不标文字。
- **`promo`**：一个简短角标（`text` 最多 16 个字符，`detail` 最多 40 个），出现在开场和结尾。只写你确实提供的优惠。
- **`cta.url`**：网址、`mailto:` 或 `tel:` 链接，会在结尾页生成二维码（本地生成，不经过任何服务），并配一行对应语言的"扫码了解更多"（`labels.scan`）。写 `"qrLogo": true` 时，二维码中间放品牌 Logo，二维码改用最高纠错等级。发布前请用手机扫一下渲染好的视频。

### 挑选素材：opm footage

素材比视频需要的多时（比如一个文件夹的 AI 生成视频），让 opm 先看一遍再挑：

```sh
opm footage footage/ --product product.json --write                 # 挑镜头，写进 "clips"
opm footage footage/ --product product.json --write --layout lead   # 视频改为 片头、素材、片尾
opm make product.json
```

- 文件夹里每个视频按硬切点（FFmpeg 场景检测）拆成镜头；不到 1.5 秒的片段不用。
- 每个镜头检查画面：发虚、过暗、过曝、画面不动、突然跳变或闪烁，以及手持抖动（FFmpeg vidstabdetect；匀速摇镜和推拉不算抖动）。严重发虚或曝光不对的镜头直接排除；抖动的镜头会被排除，或只保留其中最长的一段稳定画面（至少 1.5 秒）。
- 视觉模型结合产品名称和卖点，看每个镜头的三张静帧（开头、中间、结尾）：画面内容、产品是否清楚、对应哪个卖点、作为产品广告的 1-10 分、看得见的瑕疵（手和手指变形、物体融化或变形、乱码文字、闪烁）以及值得保留的部分。有这类瑕疵、低于 5 分或看不到产品的镜头会被排除。默认用 Claude（`ant auth login` 或 `ANTHROPIC_API_KEY`），`--engine doubao`、`grok`、`gemini`、`qwen` 分别使用对应服务商，也可以用 `--engine openai --url ... --model ...` 接任何 OpenAI 兼容的视觉模型（见[模型服务商](#模型服务商claudeopenai豆包grokgemini通义千问)）。只发送静帧，不发送视频文件。`--engine none` 什么都不发送，只按画面检查排序，看不出手部变形或乱码。
- 先按卖点顺序为每个卖点选最好的镜头，再从剩下的里按分数补，同一个文件最多两段，总数不超过 `--max`（默认 6，最多 8）。每段只保留好的部分（最长 8 秒），并去掉首尾各 0.2 秒。
- `<文件夹>/opm-footage/` 里有 `footage-report.md`（每个镜头的检查结果、模型意见、选或没选的原因）、`footage-report.json` 和 `footage-sheet.jpg`（每个镜头的中间帧）。
- `--write` 用选中的镜头替换 product.json 里的 `"clips"`，每段带 `start` 和 `duration`；只有模型把镜头对应到某个卖点时才加字幕，用的是卖点原文。旧文件只备份一次，存为 `product.json.footage-backup`。`--layout lead` 还会把 `"shots"` 设为片头、素材、片尾（有片头片尾动画时一并保留）；默认的 `mix` 不改镜头顺序。
- 没有产品时（活动、工厂参观等），用 `--theme "一句话"` 告诉模型视频讲什么：模型会按这个主体判断每个镜头拍得清不清楚，跑题的镜头会被排除。`--local` 等同于 `--engine none`，什么都不离开本机。
- 发布前请看一遍选中的镜头：检查能找出常见问题，但不是全部。

### 一句话出片：opm recap

适合活动、展会、工厂参观的回顾视频：给一个素材文件夹和一句主题，输出 product.json。

```sh
opm recap footage/ --theme "机器人展会现场速递"
opm make footage/product.json --format portrait
```

- 按 `opm footage` 的方式审片，把主题作为要找的主体，选出最好的镜头（最多 `--max` 个）作为素材片段。
- 从最好的镜头中间截一帧作为片头画面（`opm-footage/hero.jpg`），视频结构为片头、素材、片尾，并使用 `"layout": "footage"`（全屏画面，没有产品卡片）。
- 有模型时，会用主题的语言（或 `--lang`）起草标题、副标题、每个镜头的字幕（只描述画面里看到的东西）和片尾语，内容只来自主题和镜头画面，不会自己加数字、名称或宣传说法。命令会列出起草的文字，发布前请检查。不用模型（`--local`）时，主题直接作为标题，片段没有字幕。
- 顺序：最抓眼的镜头放在开头（信息流里的第一秒），其余从全景到特写排列，切点仍然对在音乐节拍上。不用模型时，评分最高的镜头放在开头，其余按拍摄顺序。
- 封面：片头画面取自最好的镜头，从五张截帧里挑最清楚的一张，上面放标题。有模型时还会起草 3 到 5 个话题标签，供 `opm pack` 使用（发布包现在也支持 LinkedIn）。
- `--to en,es` 会同时翻译起草的文字（写进 `"translations"`，标为机器翻译），之后用 `opm make product.json --lang all` 每种语言各出一条视频。原声字幕保持说话时用的语言。
- 默认写到 `<文件夹>/product.json`（`--product` 指定其他文件；`--force` 覆盖已有文件，旧文件存为 `.recap-backup`）。之后可以像普通产品一样加 logo、品牌色和片尾链接。`--speech` 为片段打开原声字幕（见下）。MCP 工具：`recap_footage`。

### 用链接导入素材：opm fetch

```sh
opm fetch https://drive.google.com/file/d/.../view https://example.com/booth.mp4 --out footage/
opm fetch links.txt --out footage/      # 每行一个链接
```

支持文件直链，以及 Google Drive、Dropbox 的分享链接（"知道链接的人都能看"）。素材会按原文件名下载到文件夹里。链接打开的是网页而不是文件，或者文件不是视频，会单独报错，其余照常下载。百度网盘、阿里云盘、夸克、115、微云这类需要登录才能下载的分享链接无法导入：请用它们的客户端下载，或者换成能生成公开链接的网盘分享。

### 批量出片和品牌模板

- `opm recap events/ --each` 会给每个有素材的子文件夹各写一份 product.json，然后用 `opm batch events/ --format portrait` 一次渲染所有视频。每个文件夹的主题取自 `events/themes.csv`（每行 `文件夹,主题`）；没有的话用 `--theme "{folder} 现场速递"`；再没有就用文件夹名。
- 素材文件夹旁边（或里面）放一个 `brand.json`，或者用 `--brand 文件`、`--brand @团队模板`，就会作为[品牌设置](#品牌设置)使用：logo、品牌色、字体、音乐，以及片头片尾动画。品牌里的结尾链接会保留在起草的片尾语下面。写一次，之后每次 recap 都会自动套用。

### 多机位素材、人名条和 Logo 角标

- **统一色调和音量。** 不同手机、相机、AI 视频工具出的素材往往对不上：有的偏暖，有的偏暗，有的声音大很多。每段素材会先测量，再往整组的中间值靠拢：亮度、饱和度、偏色，以及原声音量（拉到和配音一样的响度）。调整幅度小且有上限（亮度 ±10%、饱和度 0.75 到 1.3 倍、音量 ±12 dB），素材本身的风格不会被抹掉。生成时的提示会写明每段改了什么；写 `"matchClips": false` 则按原样使用。
- **原声整句。** 播放原声且有 `"transcript"` 的片段会完整播放（最长 15 秒），不再在 4.5 或 8 秒处截断。`opm speech --write` 和 `opm recap --speech` 还会把片段的起止点挪到有人开始说话和说完的位置（前后最多 3 秒），不会把一句话切成两半，并打印出挪动了哪些片段。
- **人名条。** 在素材文件夹里放一个 `people.csv`（每行 `文件名,姓名,职务`，职务可不写），`opm recap` 就知道哪个文件里是谁在说话，片段会写上 `"speaker": {"name": ..., "title": ...}`，视频里显示人名条。也可以在任意片段上手写 `"speaker"`。姓名只来自你提供的资料，不会自动猜画面里是谁。职务会随其他文字一起翻译，姓名不翻译。
- **Logo 角标。** 品牌 logo 会以小尺寸常驻在每段素材画面的右上角；没有 logo 时显示品牌名。`"brand": {"watermark": "bottom-left"}`（或 `top-left`、`bottom-right`）可以换位置，写 `false` 关闭。竖版 9:16 里 logo 始终放在平台安全区的顶部（左或右），因为四角会被平台按钮挡住。

### 短视频直接能发：开头抓人、各自的文案、干净的人声、谁在说话

```bash
opm quotes keynote.mp4 --theme "我们的新款机械臂" --count 4 --product product.json --shorts
opm make product.json --format 9:16 --versions shorts --pack tiktok,reels,shorts
opm setup speakers                                # 只需一次，可选（35 MB）：识别谁在什么时候说话
```

- **前几秒先抓人。** `--shorts` 出的每条短视频，会先放这段里最有力的一句（观众有反应的那句，或者带主题词的那句，最长 4.5 秒），再接片头；`opm reactions` 出的短视频先放掌声。也可以自己在版本里写 `"hook"`，作为单独的一个片段：最先播放，后面不再重复。
- **每条短视频有自己的文案。** 每条短视频有自己的标题、简介和话题标签（版本里的 `"post"`、`"tagline"`、`"hashtags"`），由模型只根据这段话起草，不会加进没说过的内容；没有模型时用最有力的那句。post.txt 和 `opm pack` 会用这些，而不是产品的卖点列表。可以随意修改或删掉。
- **人声更干净。** 有人讲话的片段（有 transcript 或开了原声字幕）会先去掉低频轰鸣和持续的背景噪声（在一段嘈杂的测试素材上约降 10 dB），再做响度匹配。在片段上写 `"denoise": false` 就保留原声。
- **每条短视频按平台打包。** `--versions shorts` 会渲染所有短视频；`--pack` 把每条按平台放进各自的文件夹，配上它自己的文案。在默认输出目录里，主视频以外的版本现在各有一个文件夹（用 `--out` 时命名和以前一样）。
- **谁在说话。** 装了 `opm setup speakers`（pyannote 分段模型，MIT；3D-Speaker 声纹模型，Apache-2.0，都在本机运行）后，在片段上写 `"speakers": [{"name": ...}, ...]`，或在 people.csv 里给同一个文件写多行，按第一次开口的顺序对应每个人：人名条随说话人切换；如果也装了 `opm setup face`，竖屏裁剪会跟着正在说话（嘴在动）的那张脸。名字只来自你提供的信息。没装插件或没写名单，一切照旧。
- 一个产品现在最多可以有 12 个版本（放得下 8 条短视频加一个预告版）。

### 一个长视频出几条短视频、字幕跟着说话节奏亮、说话时插入产品画面

```bash
opm quotes keynote.mp4 --theme "我们的新款机械臂" --count 4 --product product.json --shorts
opm make product.json --format 9:16          # 完整版，加上 short-1 到 short-4
```

- **一个长视频出几条短视频。** 在 `opm quotes` 或 `opm reactions` 后面加 `--shorts`，每一段还会单独做成一条视频：也就是 `short-1`、`short-2`……这些版本，各自带片头、这段素材（按它自己的长度）和片尾。`opm make` 会和完整版一起生成（只要其中一条就用 `--versions short-2`）。同一个命令再跑一次，不会把同一段重复加进去。
- **字幕跟着每个词亮。** 原声字幕本来就会高亮正在说的词；现在每个词的时间直接来自语音识别（SenseVoice 会给出），而不是按长度平均分。`opm quotes` 会把这些时间保存在 transcript 里（`"at"`）。如果识别出的写法和字幕不一样（比如字幕写 "20"，识别成 "twenty"），或者是翻译过的字幕、Whisper 识别的字幕，就照旧平均分配。
- **说话时插入产品画面。** 有人讲话的片段（有 transcript 或开了原声字幕）如果超过 8 秒，中间会不时切到产品图（先用多角度图、细节图，没有就用主图），每次 2.2 秒，最多 3 次，声音不断。开头 2.5 秒和结尾 2 秒不切。在片段上写 `"cutaways": false` 就一直停在说话人身上。观众反应的片段（有声音但没有 transcript）不会插。
- **掌声识别按真实录像调过。** 电视转播或手机录的视频里，掌声往往不比说话声大，所以现在主要看声音是不是平稳的噪声，而不是看音量。
- **网页编辑器里预览裁剪。** `opm studio` 里每个片段都有一个 **预览裁剪** 按钮：播放器上会框出所选画幅保留的范围，像成片一样跟着脸或产品走；删掉停顿的片段会按剪好的样子播放，跳过停顿，并显示每隔一段的放大效果。

### 镜头跟着说话的人、跳切更自然、找出全场反应最热烈的时刻

```bash
opm setup face                                    # 只需一次，可选：1.3 MB 的人脸模型（MIT 许可），用抠图插件的运行库
opm reactions keynote.mp4 --count 3 --product product.json
```

- **跳切像换了机位。** 剪掉说话中的停顿后，每隔一段画面放大 8%，接缝看起来像切到另一台机位，而不是画面一跳。如果片段的 `"framing"` 是一个点，就朝那个点放大，否则朝画面中间略偏上（通常是脸的位置）。在片段上写 `"punchIn": false` 保持原画面。
- **竖版跟着人脸裁。** 安装 `opm setup face` 后，带原声的片段裁成别的比例时（比如 16:9 素材放进 9:16 视频），会在本机找到说话人的脸并跟着走；旁边有人经过时镜头不会跳过去，人群画面当作没有脸。没装插件、或者找不到清楚的脸时，照旧跟着产品或画面里动的东西走。`"framing": "center"` 可以关掉。
- **掌声、欢呼和笑声当亮点。** `opm reactions <视频>...` 只靠声音找出观众的反应（响、噪声感强、而且平稳，和说话不一样），不用模型、不用 key，列出最热烈的几处，每处带上之前 `--lead` 秒（默认 6 秒，也就是引起反应的那句话）。加 `--product product.json` 会把它们作为带原声的片段加进去。`opm quotes` 也会优先挑观众有反应的段落。发布前请听一遍：很响的机器声或音乐也可能被当成人群声。

### 挑金句、删停顿、出预告版

```bash
opm quotes talk.mp4 --theme "我们的新款机械臂亮相自动化展" --count 3 --product product.json
```

- **`opm quotes <视频>...`** 从长视频里找出最值得听的几句话：演讲、圆桌、展台采访、直播都可以。视频先在本机转成文字（需要 `opm setup speech`），切成 4 到 15 秒、由整句组成的段落，再由模型挑出和 `--theme` 最相关的几段（`--local` 时按长度、整句和主题里的词来挑）。结果会打印出来；加 `--product product.json` 就把它们作为片段加进去，自动打开原声、带上 `"transcript"`，所以有字幕，也会随其他文字一起翻译。发布前请听一遍。
- **删掉停顿。** 播放原声且有 `"transcript"` 的片段只播放说话的部分：超过 0.6 秒的停顿，以及只有"嗯""那个""um"的句子，都会剪到只剩一口气的间隔，接缝处有很短的淡入淡出，不会有爆音。字幕跟着一起移动，生成提示会写明剪掉了几秒。在片段上写 `"tighten": false` 可以保留停顿。
- **同时出预告版。** 片段有 3 段或以上时，`opm recap` 会额外写一个名为 `teaser` 的 15 秒版本，只用最好的三段（product.json 里的 `"versions"` 和 `"keepClips"`），`opm make` 会两个都生成。加 `--no-teaser` 则不写。另外，任何较短的 `"duration"` 现在都会先从最后几段开始减片段，而不是把素材整个去掉。
- **配旁白。** `opm recap --voiceover on` 会加上本机配音读的旁白。有模型时，它按主题和画面内容起草：片头一句、每段素材一句（按素材时长控制字数）、片尾一句，会和其他起草的文字一起打印出来供检查；没有模型时就读标题、副标题和字幕。播放原声的片段不会被旁白盖住，旁白出现时背景音乐会自动调低。

### 模型配好了吗：opm models

`opm models` 会列出环境变量里配了 Key 的模型，给每个发一张红色小图：看 Key 能不能用、模型名对不对、能不能看图，以及响应用了多久。长时间审片之前先跑一下；用 `--engine doubao --model 模型名` 只检查一个。

### 要生成或拍摄的镜头：opm shotlist

用 AI 视频工具（即梦、可灵、Runway、Sora 等）生成素材或自己拍摄之前，先出一份镜头清单：

```sh
opm shotlist --theme "机器人展会现场速递" --out footage/
opm shotlist --product product.json --count 8 --out footage/
```

会生成 `shotlist.md`（每个镜头的景别、时长、用途和提示词）和 `prompts.csv`（文件名和提示词）。清单以抓眼的开场镜头开始，从全景到特写，最后是平稳的收尾镜头；提示词要求镜头稳定，避开文字、logo 和手部特写这些生成工具容易出错的内容。接了模型时按你的主题和卖点来写；用 `--local` 时是一份模板，需要自己改。把每段素材按清单里的文件名保存，和 `prompts.csv` 放在同一个文件夹：`opm footage` 和 `opm recap` 会读取提示词（也可以用 `--prompts 文件` 指定；每行写成 `文件名,提示词`，就是 Excel 存成 CSV 的格式），模型认为画面和提示词不符的素材会被排除。

### 素材原声转字幕（可选插件）

在片段上写 `"speech": true`，会在本机识别片段里的人声（不上传），作为逐字字幕显示在画面上，并写进 `.srt`/`.vtt` 字幕文件：

```sh
opm setup speech                 # SenseVoice（166 MB）：普通话、英语、日语、韩语、粤语
opm setup speech whisper-base    # Whisper（208 MB；tiny 116 MB，small 639 MB）：99 种语言
opm speech clip.mp4 --lang zh-CN # 试一下：生成 clip.speech.srt 并打印识别结果
```

```json
"clips": [{ "src": "footage/interview.mp4", "sound": true, "speech": true }]
```

- 先用语音活动检测（Silero VAD）找出有人说话的部分，再用 SenseVoice 或 Whisper（sherpa-onnx，和本地配音同一个运行时）按产品语言识别。会自动选用第一个已安装且支持该语言的模型。
- 会去掉声音标签（"(笑)"、"[Music]"）、识别器在噪音上编出来的结束语，以及不到 0.6 秒的碎片。被片段结尾截断的一句，只有大部分还听得到时才保留。
- 原声字幕出现时，片段自己的字幕移到画面上方（16:9、1:1、4:5）。识别结果有缓存，再次生成不会重新识别。
- `opm speech --write product.json` 会把开了 `"speech"` 的片段里说的话写进它的 `"transcript"`（每句带视频文件里的秒数）。有听错的词可以直接改。transcript 和其他文字一样会被 `opm translate` 翻译，所以英文版会显示中文讲话的英文字幕。`opm recap --speech` 在装好语音插件时会自动写 transcript。有 transcript 的片段不会重新识别。
- `"speech": "zh-CN"`（语言代码）表示片段里说的是哪种语言；写 `true` 表示和产品语言相同。产品有翻译版本时请写语言代码，这样英文版也会按中文识别中文讲话。`opm recap --speech` 会写语言代码，并打开片段原声。
- 听到讲话时背景音乐会自动调低（按配音的 `duck` 值，默认 35%）；播放原声但没开 `"speech"` 的片段，整段都会调低音乐。
- 发布前请看一遍字幕：展会现场的嘈杂人声可能被误识别成文字。没有真正讲话的片段不要打开 `"speech"`。

素材会按视频的画幅裁切，并跟随画面主体：背景干净时跟随产品；背景杂乱时（展会现场、工厂）跟随画面里在动的东西，比如人和正在工作的机器。

**`"layout": "footage"`**（`opm recap` 和 `--layout lead` 会自动设置，也可以手写）用于以素材为主的视频，比如活动回顾。片头和片尾改为 `images.hero` 全屏铺底、压暗渐变、上面放大标题，不再用带圆形光圈的产品卡片；每段素材按自身长度播放（最长 8 秒），不再固定 4.5 秒。`images.hero` 请用素材截帧或完整照片：它会被裁切铺满画面，抠图的产品照不适合。

### 评价、认证、型号对比、前后对比

```json
{
  "reviews": [{ "text": "一整个班下来咖啡还是热的。", "author": "王先生", "rating": 5, "source": "批发客户" }],
  "certs": [{ "name": "LFGB", "image": "assets/lfgb.svg", "note": "食品接触" }, "不含 BPA"],
  "compare": {
    "columns": ["Trailflask 500", "Trailflask 750", "Trailflask 1000"],
    "rows": [{ "label": "容量", "values": ["500 ml", "750 ml", "1000 ml"] }],
    "highlight": 1
  },
  "beforeAfter": { "before": "assets/blank.png", "after": "assets/printed.png", "caption": "每个水壶都印上你的 Logo" }
}
```

- **`reviews`**（最多 3 条）：`text`（最多 140 个字符），可选 `author`、`source` 和 `rating`（1 到 5，可以是半星）。原样显示，`validate` 每次都会提醒：只用真实的、你有权引用的评价。
- **`certs`**（最多 6 个）：一个名称，或 `{"name", "image", "note"}`。没有图片时画一个简单的勾选印章。只写产品真正拥有的认证，工具无法替你核实。
- **`compare`**：2 或 3 个 `columns`（型号名），最多 6 行 `rows`，每行每个型号一个值。`highlight` 是要突出的列序号（从 0 开始），通常是视频里的这款产品。
- **`beforeAfter`**：两张取景相同的照片，加一行可选说明。划变停在中间，两张都看得到；照片保持原比例。

### 自定义镜头（HTML 和 CSS）

内置镜头都不合适时，可以自己写一个：

```json
"customScenes": [
  { "id": "warranty", "file": "scenes/warranty.html", "duration": 4, "after": "certs",
    "text": { "years": "2 年", "headline": "每个水壶都享两年质保" } }
]
```

文件是一段 HTML，可以带一个 `<style>`：

```html
<style>
  .custom-warranty .years { position: absolute; left: 8%; top: 20%; font-size: 120px; font-weight: 800; color: var(--primary); }
  .fmt-portrait .custom-warranty .years { left: 120px; top: 300px; }
</style>
<div class="years" data-enter="up">{{text.years}}</div>
<div class="headline" data-enter="fade" data-delay="0.5">{{text.headline}}</div>
<img class="photo" src="{{hero}}" alt="{{name}}" data-enter="left" />
```

- **文字：** `{{text.KEY}}` 来自这个镜头的 `text`（翻译里可以替换），`{{name}}`、`{{tagline}}`、`{{sku}}`、`{{brand.name}}`、`{{cta.headline}}`、`{{cta.detail}}`、`{{promo.text}}`、`{{features.1}}`、`{{specs.1.label}}`、`{{specs.1.value}}` 来自产品。图片：`{{hero}}` 和 `{{logo}}`。所有值都会做 HTML 转义。写错的占位符会报错。
- **文件：** 用相对路径引用的图片、视频和字体（`src`、`poster`、`url(...)`）会复制进工程。引用网上的文件会被提示，因为渲染是离线的。
- **布局：** 画面是 1920x1080、1080x1920、1080x1080 或 1080x1350。用 `.fmt-landscape`、`.fmt-portrait`、`.fmt-square` 和 `.fmt-feed` 为各画幅单独排版，品牌色用 CSS 变量（`--primary`、`--accent`、`--bg`、`--text`、`--muted`）。竖版文字请放在横向 120 到 780 px、纵向 290 到 1240 px 之间（纵向 840 px 以上可以横向放到 880 px）：这是 TikTok、Instagram Reels 和 YouTube Shorts 的按钮都不会挡住的区域。`check` 会像检查其他镜头一样检查你的镜头里的溢出、对比度和安全区。
- **动效：** `data-enter="fade|up|down|left|right|scale"`，可加 `data-delay` 和 `data-duration`（秒），让元素入场。更复杂的动效写在 `<script data-opm-motion>` 里，每行一条 GSAP 时间轴语句，例如 `tl.to(S+" .photo",{scale:1.05,duration:D-1},T+1)`（`S` 是本镜头，`T` 是开始时间，`D` 是时长）。不允许其他脚本。
- `duration` 为 2 到 10 秒（默认 4）；`after` 把镜头放在某个镜头之后；最多 4 个。不写 `after` 时放在结尾之前。

### 主题文件

主题把一个品牌的样子放在一个文件里，多个产品可以共用（`"theme": "themes/harbor.json"`，也可以写在品牌设置里）：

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

- `extends`：基于哪种风格。`colors`、`look` 和 `fonts` 与产品里的同名字段一样；产品自己的 `brand.colors` 优先。
- `motion.speed` 拉长或缩短所有动画时间（0.5 快到 2 慢），`motion.distance` 调整移动距离（0 到 2），`motion.ease` 替换 GSAP 缓动。
- `transition`：镜头之间怎么切换：`lift`（默认）、`fade`、`slide`、`zoom` 或 `cut`。9:16 下 `slide` 改为原地淡出，避免文字滑出安全区。
- `css`：加在内置样式之后的样式表（最多 100 KB，不能用 `@import` 或网上的文件）。用 `.shot-specs` 选镜头，`.fmt-portrait` 选画幅，`.has-theme` 选用了主题的镜头。改完请跑 `check`：CSS 可能把文字挤出框。

主题里的路径相对于主题文件。产品里同时写了 `style` 时，用那个风格代替主题的基础风格，并给出提示。完整示例见 `examples/tidewren-bottle-pro/themes/`。

### 片头片尾

```json
"bumpers": { "open": "assets/logo-sting.mp4", "close": { "src": "assets/end-card.png", "duration": 2, "fit": "cover" } }
```

在开场前（`open`）和结尾后（`close`）放一段自己的短视频或图片：Logo 动画、结束画面、法律声明。视频：从 `start` 起最多 6 秒，默认静音，`"sound": true` 时保留声音。图片：默认 2 秒（1 到 6）。`fit` 为 `contain`（完整显示，四周是品牌背景色）或 `cover`（铺满画面，边缘裁掉）。设了目标时长时，片头片尾的时长不变。

### 多版本

```json
"versions": [
  { "name": "short", "duration": 15, "shots": ["intro", "features", "outro", "brand-out"] },
  { "name": "classic", "style": "classic", "theme": null }
]
```

每个版本可以改 `style`、`theme`、`duration`、`shots`、`tagline`、`cta`、`promo`、`music`、`labels` 和 `hashtags` 中的几项，其余都和产品一样。`make` 和 `generate` 会做产品原样（`main`）加上每个版本，放在 `<out>/<版本>/`；用 `--versions short`、`--versions main,short` 或 `--versions main` 选择。命令行上的选项（例如 `--duration 30`）优先于版本。版本可以和 `--lang` 组合：`<out>/<版本>/<语言>/`。在预览页上可以并排对比。

### 品牌字体和细调

```json
"brand": {
  "fonts": { "heading": "fonts/Brand-Bold.woff2", "body": "fonts/Brand-Regular.woff2" },
  "look": { "radius": 12, "shadow": "soft", "motion": "calm" }
}
```

- `fonts.heading` 用于产品名、标题、数字和行动号召，`fonts.body` 用于其余文字。支持 `.woff2`、`.woff`、`.ttf` 或 `.otf`，文件原样复制进工程，请确认字体许可允许用于视频。字体里没有的字符（例如纯拉丁字体里的中文）会回退到内置的 Noto 字体。
- `look.radius`：卡片和产品图卡片的圆角（0 到 60 像素）。`look.shadow`：`none`、`soft`（风格默认）或 `strong`。`look.motion`：`calm`（慢 25%）、`normal` 或 `lively`（快 20%），在风格自身节奏上叠加。

这两项都可以写在品牌设置里。

### 多语言

产品只写一次，其他语言的文字写在 `translations` 下：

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

翻译里只放文字。对象列表（`specs`、`images.details`、`variants`、`steps`、`clips`）按顺序逐项合并，所以可以只翻译规格名称，数值和所有图片路径都沿用产品里的；文字列表（`features`、`box.items`）整体替换。`--lang zh-CN` 生成中文版，`--lang en,zh-CN` 或 `--lang all` 每种语言各生成一版，放在 `<out>/<语言>/` 下。翻译可以自己写，也可以让模型起草：

```bash
export ANTHROPIC_API_KEY=...            # 或者：ant auth login
node dist/cli.js translate product.json --to zh-CN,ja
# 任何 OpenAI 兼容接口（OpenAI、本地模型服务等）：
OPM_LLM_API_KEY=... node dist/cli.js translate product.json --to de --engine openai --url https://api.example.com/v1 --model 模型名
```

`translate` 只把文字（产品名、卖点、规格名称和数值、图片说明、结尾号召、配音台词；不含路径、链接和品牌名）发给模型，默认是 Claude（`claude-opus-5-5`），然后写进 `product.json` 的 `translations.<语言>`。译文丢了数字会被指出来。它写入的每种语言都带 `"machineTranslated"`：在懂这门语言的人校对并删掉这个字段之前，`validate` 和 `make` 会一直提醒。`--dry-run` 只打印译文不写入；已有的翻译默认保留，加 `--force` 才覆盖。密钥只从环境变量读取（`ANTHROPIC_API_KEY` 或 `ant auth login`；`--engine openai` 时用 `OPM_LLM_API_KEY` 或 `OPENAI_API_KEY`）。

## 命令

```
node dist/cli.js validate <product.json>
node dist/cli.js generate <product.json> [--out DIR] [--format 画幅] [--shots a,b,c] [--duration 秒数] [--style 风格] [--force]
node dist/cli.js render <工程目录> [-o FILE.mp4] [--quality draft|standard|high]
node dist/cli.js make <product.json> [generate 的选项] [渲染选项] [--only cover|preview] [--skip-check]
node dist/cli.js import <products.csv|products.xlsx|电商导出表> [--out DIR] [--brand brand.json] [--offline] [--force]
node dist/cli.js batch <文件夹> [--out DIR] [generate 和渲染选项] [--jobs N] [--retry-failed] [--changed-only] [--skip-check] [--generate-only]
node dist/cli.js watch <文件夹> [--out 目录] [batch 参数] [--interval 3] [--settle 5] [--once] [--pack 平台]
node dist/cli.js shop pull|sync <shop.json> [--every 15m] [batch 参数] [--pack 平台]
node dist/cli.js pack <输出文件夹> [--platforms tiktok,reels,...] [--out 目录] [--zip]
node dist/cli.js template add|list|update|remove|check|new ...
node dist/cli.js qc <video.mp4>... [--preset 平台] [--json]
node dist/cli.js check <工程目录> [--json]
node dist/cli.js preview <工程目录> [--out DIR]
node dist/cli.js cover <工程目录> [-o FILE.png] [--at 秒数]
node dist/cli.js shots [product.json]
node dist/cli.js init [product.json]
node dist/cli.js doctor [--fix]
node dist/cli.js setup [list] | ffmpeg [--from 文件夹] | chrome | voice [模型...] | cutout [--model 名字] [--from 文件] | speech [模型] | face [--from 文件] | speakers
node dist/cli.js voice list [--lang 语言] | test "文字" [--lang 语言] [--voice 名字] [--engine 引擎] [-o 文件.wav]
node dist/cli.js cutout <照片>... [--out 目录] [--model 名字]
node dist/cli.js view [folder] [--port 4173] [--no-serve]
node dist/cli.js studio [product.json] [--format 画幅] [--port 4180]
node dist/cli.js translate <product.json> --to 语言 [--engine anthropic|openai] [--model 模型名] [--url 地址] [--force] [--dry-run]
node dist/cli.js mcp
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

generate 的选项还包括 `--soundtrack on|off|情绪` 和 `--sfx on|off`（见[背景音乐](#背景音乐)）、`--voiceover on|off`、`--voice 名字` 和 `--captions`（见[配音](#配音)）、`--cutout`（见[复杂背景抠图](#复杂背景抠图可选插件)）、`--lang`（见[多语言](#多语言)）、`--versions`（见[多版本](#多版本)）和 `--fps 24|25|30|50|60`（默认 30）。渲染选项：

- `--quality draft|standard|high`。
- `--resolution 1080p|1440p|4k`：16:9、9:16 和 1:1 可以渲染成宽（或高）2560 或 3840 像素，4:5 可以渲染成 1440x1800 或 2160x2700。布局不变，由 Chrome 用更高的像素密度绘制，所以文字和图形清晰；产品照片和视频片段的清晰度取决于你提供的原文件。
- `--skip-qc`：跳过渲染后的检查（见下文）。
- `--export gif,webm`：在 MP4 旁边再输出一个 GIF（12 fps，短边 540 像素，无声，用于不能放视频的地方）和一个 WebM（VP9 视频、Opus 音频）。
- `--only cover` 或 `--only preview`（用于 `make` 和 `batch`）：检查工程后只输出封面图或预览拼图，不渲染视频。

`make` 和 `render` 会在每个 MP4 旁边生成一张封面图（例如 `landscape-cover.png`）：取自开场镜头后段、产品名和产品图都已出现的一帧，原始分辨率，可用作商品页缩略图和视频封面。`cover` 不用渲染视频就能从工程生成同样的封面，`--at` 可以指定任意时间点。

### 渲染之后：质检、字幕、发布文案

每次渲染后，`make`、`render` 和 `batch` 会用 FFmpeg 检查 MP4 并输出结果：

- 黑屏片段（算错误），以及超过 3.5 秒画面不动（结尾最后一刻可以静止）；
- 首帧是纯色：在用首帧做缩略图的平台上会显示成空白（请改传封面 PNG）；
- 响度（EBU R128）：低于 -24 LUFS 或高于 -9 LUFS，或真峰值高于 -1 dBTP；
- 加 `--preset` 时，检查平台的时长和大小限制：YouTube Shorts 和 Instagram Reels 180 秒，通过 Meta API 发布的 Facebook Reels 90 秒，Instagram 和 Facebook 4 GB（来自各平台规格，据 [Sprout Social](https://sproutsocial.com/insights/social-media-video-specs-guide/) 2026 年 12 月的整理；限制会变，发布前请再确认）。

`opm qc video.mp4 --preset tiktok,instagram` 对任意 MP4 做同样的检查；有错误时退出码为 1。`--json` 输出测量数据。这项检查不看内容（例如产品是否正确），不能代替你自己看一遍视频。

每个 MP4 旁边还有 `名称.srt` 和 `名称.vtt`：屏幕文字的字幕，按镜头对齐时间（给读取字幕的平台，以及静音观看的人），以及 `名称-post.txt`：标题、描述（副标题、卖点、规格、优惠、行动号召）和来自 `product.json` 的 `hashtags`（默认是品牌名）。全部来自 `product.json`，不会替你编写内容。工程文件夹里也有同样的 `captions.srt`、`captions.vtt` 和 `post.txt`。

`preview` 几秒内为每个镜头生成一张静帧和一张总览图（`<工程>-preview/contact-sheet.jpg`），完整渲染前就能先检查文字和图片。

`view` 为输出文件夹（默认 `opm-out`）生成一个只读预览页：每条视频和它的封面、可点击跳转的镜头时间轴、预览帧、GIF 和 WebM 文件、字幕（在播放器里显示）、发布文案、带质检结果的批量报告，并可按画幅、语言和版本筛选。在 2 到 4 条视频上勾选"Compare side by side"，就能用同一个播放键和进度条并排播放，例如对比两个版本或两种语言。它会在文件夹里写一个 `opm-view.html`（直接双击打开也能看），同时在 `http://127.0.0.1:4173/` 提供这个文件夹，按 Ctrl+C 结束（`--no-serve` 只写文件）。这个服务只接受本机访问，只读文件，只提供文件夹里的视频、图片、字幕、发布文案和页面。页面上没有任何编辑或删除功能。

![只读预览页](docs/images/review-page.jpg)

`import` 把表格转成产品文件夹，见[表格导入](#表格导入)。

`batch` 对 `<文件夹>/<名称>/product.json` 逐个执行 `make`，输出到 `<out>/<名称>/`。某个产品出错时会记录下来并跳过，其余产品照常处理。最后写出 `batch-report.json` 和 `batch-report.md`（每个产品的结果、时长、文件和提示），只要有产品失败就以退出码 1 结束。`--duration` 和 `--style` 对所有产品生效；不加则用各自 `product.json` 里的设置。如果文件夹里有 `brand.json`，它会作为所有没有单独指定品牌设置的产品的品牌设置。

`--jobs 2` 同时渲染两个产品，CPU 在两者之间平分，每完成一个产品输出一行进度。在 4 核机器上渲染四个 9:16 产品（draft 质量），`--jobs 2` 用了 150 秒，逐个渲染用了 283 秒。并行越多占用内存越多（每个 Chrome 进程约 256 MB）。`--retry-failed` 读取 `--out` 里上一次的 `batch-report.json`，只重跑失败的产品（请先修好它们），并更新报告；请使用和第一次相同的选项。

`--changed-only` 会在 `<out>/.opm-state.json` 里记下每个产品用了什么：`product.json`、用到的文件（照片、视频、音乐、字体、主题、镜头文件及其同目录文件，按大小和修改时间）、品牌设置、选项和工具版本。下次加 `--changed-only` 运行时，这些都没变的产品会跳过，在报告里标为"unchanged"；有变化的会重新制作。文件内容变了但大小和修改时间都没变时，它察觉不到。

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

### 电商导出表

`import` 也能直接读取 Shopify（商品 > 导出，新版列名如 `URL handle`、`Product image URL` 和旧版列名如 `Handle`、`Image Src` 都支持）或 WooCommerce（商品 > 导出，自带的 CSV 导出器）导出的商品表，不需要改列名。它会根据列名自动识别，并且：

- Shopify 按 handle 把多行合成一个产品，WooCommerce 的变体行不会单独当成产品；
- 产品名取自标题（太长时在词边界截短并给出提示），副标题取自 SEO 描述或商品描述的第一句，卖点最多取描述里项目列表（`<li>`）的 4 条，HTML 标签会去掉；
- 选项和属性变成规格（例如 `Color: Lagoon / Plum`），每个变体有自己图片的选项会变成"多款可选"镜头；
- WooCommerce 的宽、高、长和重量（单位取自列名）变成尺寸标注，Shopify 的重量变成一行规格；
- 商品图下载到 `<文件夹>/images/`。加 `--offline` 则不下载，只有网络图片的产品会被跳过并列出来。

价格、库存、标签和 SEO 标题不会使用。渲染前请逐个看一下生成的 `product.json`：商品描述是为网页写的，哪些内容适合放进短视频只有你能判断。

```bash
node dist/cli.js import products_export.csv --brand brand.json --out shop
node dist/cli.js batch shop --preset social --jobs 2 --out shop-videos
```

### 品牌设置

`brand.json` 存放同一品牌所有产品共用的内容：`brand`（名称、Logo、品牌色）、`style`、`language`、`labels`、`music`、`duration`、`cta` 和 `shots`。在 `product.json` 里写 `"brandKit": "../brand.json"`（或导入时用 `import --brand`），或者把它放在运行 `batch` 的文件夹里。`product.json` 里的值优先于品牌设置；`brand.colors` 按颜色逐个合并。品牌设置里的路径相对于 `brand.json` 所在位置。从 0.7 起品牌设置也可以包含 `customScenes`，还可以用 `"brandKit": "@名称"` 直接使用[团队模板](#团队模板仓库)里的品牌设置。

只要有文字在最小字号下仍放不下，或 HyperFrames 的布局、语法、运行或对比度检查报错，`check` 就以退出码 1 结束。手动改完工程后可以用它检查。

如果想直接输入 `opm`，在仓库里执行一次 `npm link`。

目标工程目录非空时，`generate` 默认不覆盖，需要加 `--force`，避免误删你改过的内容。

## 接入现有工作流

### 店铺 API：Shopify 和 WooCommerce

`opm shop pull shop.json` 直接从店铺读取商品，每个商品写成一个产品文件夹，读取规则和[电商导出表](#电商导出表)相同。`opm shop sync shop.json` 先拉取，再为店铺里新增或改动过的商品出片（`batch --changed-only`）；加上 `--every 15m` 就每 15 分钟重复一次，按 Ctrl+C 停止。店铺里没变的商品不会重写，也不会重新渲染。

`shop.json` 只写店铺信息，不放任何密钥：

```json
{ "platform": "shopify", "store": "your-store.myshopify.com", "query": "status:active tag:video", "out": "products", "brandKit": "brand.json" }
```

```json
{ "platform": "woocommerce", "store": "https://shop.example.com", "status": "publish", "out": "products" }
```

| 字段 | |
| --- | --- |
| `platform` | `shopify` 或 `woocommerce` |
| `store` | Shopify：`your-store` 或 `your-store.myshopify.com`。WooCommerce：网站地址。只接受 HTTPS。 |
| `out` | 产品文件夹写到这里，相对于 `shop.json`（默认 `products`） |
| `brandKit` | 所有商品共用的品牌设置（相对于 `shop.json`） |
| `query` | Shopify：用 Shopify 的搜索语法筛选商品（默认 `status:active`；例如 `tag:video` 只取打了这个标签的商品） |
| `status`、`category`、`tag` | WooCommerce 筛选条件（分类和标签用 id） |
| `limit` | 最多取多少个商品，第一次试用时方便 |
| `units` | 读不到店铺设置时 WooCommerce 用的单位，`{"weight": "kg", "dimension": "cm"}` |
| `env` | 多个店铺时改用其他环境变量名：`{"token": "ACME_SHOPIFY_TOKEN"}` |
| `apiVersion` | Shopify Admin API 版本（默认 `2026-10`） |

密钥只从环境变量读取；`shop.json` 里出现密钥时 `shop pull` 会拒绝运行。

- **Shopify**（GraphQL Admin API）：`SHOPIFY_ACCESS_TOKEN`，带 `read_products` 权限的 Admin API 访问令牌。也可以用 `SHOPIFY_CLIENT_ID` 和 `SHOPIFY_CLIENT_SECRET`：在 Shopify Dev Dashboard 里为同一组织下的店铺创建的应用，`opm` 每次拉取时用[客户端凭据授权](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)换一个 24 小时有效的令牌。
- **WooCommerce**（REST API v3）：`WOOCOMMERCE_CONSUMER_KEY` 和 `WOOCOMMERCE_CONSUMER_SECRET`，只读权限即可（WooCommerce > 设置 > 高级 > REST API），通过 HTTPS 用 HTTP Basic 认证发送。

拉取时会：

- 按[导出表导入](#电商导出表)的规则取名称、标语、卖点、规格、带图的款式、重量和（WooCommerce 的）尺寸；产品图下载到 `<文件夹>/images/`，店铺换了图会重新下载；
- 在 `<out>/.opm-shop.json` 里记住每个商品（按店铺的商品 id，改名后仍用原文件夹）以及它的 `product.json` 是根据什么生成的；
- **你自己的修改**写在 `product.json` 旁边的 `product.edits.json` 里：每次拉取都会把它叠加到店铺数据上（对象按字段合并，列表和文字整体替换）。如果直接改了 `product.json`，下次拉取不会动它，而是把店铺的新版本写到 `product.shop.json`，你写的内容不会丢；
- 店铺里已经没有的商品（删除、下架，或不再符合 `query`）会列出来，文件夹保留；
- 店铺提示繁忙时（HTTP 429、Shopify 查询额度用完）会等待后重试。

```bash
export SHOPIFY_ACCESS_TOKEN=...
node dist/cli.js shop sync shop.json --preset social --every 30m --pack tiktok,reels,shorts
```

只需要读取商品的权限，不会往店铺写任何东西。没有用 Webhook，所以改动要等下一次拉取才生效。API 导入是用两个 API 的本地模拟服务测试的，没有连真实店铺测过。

### 监听素材文件夹

`opm watch inbox` 每 3 秒（`--interval`）看一次文件夹。新增或改动了产品文件夹（`inbox/<名称>/product.json` 加产品图），并且文件停止变化 5 秒（`--settle`）之后，就用 `batch --changed-only` 出片，没变的产品会跳过。放在文件夹顶层的表格和电商导出表（`.csv`、`.tsv`、`.xlsx`）会先导入成产品文件夹；表格改动后，只重写这张表当初生成的那些产品文件夹。只有图片、还没有 `product.json` 的文件夹会提示一次，方便你知道它在等什么。

```bash
node dist/cli.js watch inbox --out videos --preset instagram --pack reels,instagram
```

参数和 `batch` 相同（`--jobs`、`--preset`、`--duration`、`--generate-only` 等），某个产品失败也会继续。`--once` 只看一次就退出（适合定时任务）。它用轮询而不是文件系统事件，所以在各个系统和网络盘上表现一致。

### 一键分发包

`opm pack <输出文件夹>` 把渲染好的视频按平台分好文件夹，方便手动上传。在 `make`、`batch`、`watch` 和 `shop sync` 后面加 `--pack tiktok,reels,shorts`（或 `--pack all`），渲染完会自动做这一步。

```
pack/
  README.md                 按平台列出的上传清单和提示
  pack.json
  tiktok/uploads.csv        每条视频一行：文件、标题、文案、话题标签、提示
  tiktok/<产品>/video.mp4、cover.jpg、caption.txt、upload.json
  youtube/<产品>/video.mp4、cover.jpg（1280x720，小于 2 MB）、title.txt、caption.txt、subtitles.srt、subtitles.vtt
  facebook/<产品>/video.mp4、cover.jpg、caption.txt、video.zh_CN.srt
  ...
```

| 平台 | 视频 | 封面 | 标题 / 文案 | 话题标签 | 字幕文件 |
| --- | --- | --- | --- | --- | --- |
| `tiktok` | 9:16 | 1080x1920 | 文案最多 2,200 字符 | 5 | 无（TikTok 自己生成字幕） |
| `reels` | 9:16 | 1080x1920 | 文案最多 2,200 | 5 | 无 |
| `instagram` | 4:5，其次 1:1 | 同尺寸 | 文案最多 2,200 | 5 | 无 |
| `shorts` | 9:16，其次 1:1 | 同尺寸，小于 2 MB | 标题最多 100，描述最多 5,000 | 8 | `.srt`、`.vtt` |
| `youtube` | 16:9 | 1280x720，小于 2 MB | 标题最多 100，描述最多 5,000 | 8 | `.srt`、`.vtt` |
| `facebook` | 4:5，其次 1:1、9:16 | 同尺寸 | 文案，控制在 5,000 以内 | 5 | `video.<地区>.srt` |
| `amazon` | 16:9，其次 1:1 | 同尺寸 | 标题，控制在 60 以内 | 无 | 无 |
| `shop`（自己的网站） | 16:9，其次 1:1、4:5、9:16 | 同尺寸 | 标题、描述 | 无 | `.vtt`，用作 `<track>` |

各项限制来自平台自己的页面，以 2026 年 12 月为准（Instagram 从 2025 年 12 月起每条帖子最多 5 个话题标签）；“控制在”是这里选定的长度，不是平台限制。用之前请再核对。文字来自每个工程里随 `product.json` 一起生成的 `post.json`：标题是产品名加标语；文案太长时先去掉规格行，再从后往前去掉卖点，并在 `upload.json` 里注明。不编造内容，也不会替你上传。文件系统允许时视频用硬链接而不是复制；`--zip` 还会为每个平台打一个 `.zip`。每个产品、语言和版本在每个平台下一个文件夹，用该平台优先的画幅；没有合适画幅视频的平台会列出来，并说明要渲染哪个画幅。

### 团队模板仓库

团队模板把团队视频共用的东西放在一个文件夹或 git 仓库里：主题、用 HTML 写的镜头、Logo 片头片尾、音乐和品牌设置。产品里用 `"@名称/部件"` 引用其中的部件，`"brandKit": "@名称"` 直接用它的品牌设置。

```bash
node dist/cli.js template add https://github.com/your-team/video-templates.git   # 也可以是 .zip 或文件夹；--ref v2 指定标签
node dist/cli.js template list
node dist/cli.js template update            # 从原来的来源重新拉取所有已安装的模板
node dist/cli.js template new team-templates --name acme --from examples/tidewren-bottle-pro/product.json
node dist/cli.js template check team-templates
```

模板顶层的 `opm-template.json` 列出各个部件：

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

`@名称/部件` 可以用在 `brandKit`、`theme`、`music`、`brand.logo`、`brand.fonts`、`bumpers`、`customScenes[].file`，以及版本里的 `theme` 和 `music`，品牌设置文件里也可以用。清单里没列出的部件按模板内的路径读取（`"@acme/themes/other.json"`）。品牌设置现在也可以包含 `customScenes`，团队可以共用一个带默认文字的镜头。

`template add` 把模板复制到 `./opm-templates/<名称>`（和产品一起提交到仓库，大家渲染出来就一致），加 `--global` 则复制到本机的 `~/.opm/templates/<名称>`。`opm-templates/templates.lock.json` 记录每个模板的来源、版本、git 提交和文件哈希；`template update` 重新拉取并告诉你哪些变了。产品查找模板的顺序：`OPM_TEMPLATES`（文件夹列表），然后是产品所在文件夹及其上级文件夹里的 `opm-templates/`，最后是 `~/.opm/templates`。`batch --changed-only`、`watch` 和 `shop sync` 能发现模板文件的变化，重新制作用到它的产品。`template new --from product.json` 会把一个产品的主题（连同 CSS 和字体）、自定义镜头（连同用到的文件）、片头片尾、音乐和品牌设置复制成一个新模板，作为起点。从 git 安装需要电脑上装有 `git`。

[`examples/opm-templates/harbor`](examples/opm-templates/harbor) 是一个模板样例，[`examples/tidewren-bottle-team`](examples/tidewren-bottle-team) 是使用它的产品。

## 在浏览器里编辑：opm studio

`opm studio <文件夹>` 也可以用在还没有 product.json 的文件夹上（会自动新建一个）。页面顶部的素材栏可以直接用素材出片：填素材文件夹（要在产品文件夹里面）和一句话主题，点 **用素材出片**（即 opm recap，旧的 product.json 会备份）或 **镜头清单**（即 opm shotlist）。勾选"不用模型"就什么都不发送，有人讲话的素材可以勾选"原声字幕"。起草的文字会列出来供检查，然后自动开始预览。

```bash
node dist/cli.js studio examples/tidewren-bottle/product.json --format portrait
```

会打开 `http://127.0.0.1:4180/`：左边是 `product.json`（文字、卖点、参数、图片、镜头顺序，其他字段可以直接改 JSON），右边用 HyperFrames 播放器播放视频。改动边输入边检查、边预览（只在内存里）；点**保存**才写入 `product.json`（每次启动后的第一次保存会把旧文件留作 `product.json.studio-backup`）；**渲染 MP4** 按所选画幅运行 `make`，输出到 `opm-out/`。**换图**会把你选的图片复制到产品的 `assets/` 文件夹。页面只在本机提供，只响应自己的地址；修改需要页面里的令牌，其他网站改不了你的文件。按 Ctrl+C 关闭。

左边的**素材片段**可以播放每段素材：点**起点设为当前**、**终点设为当前**按播放位置设起止点，也可以直接填秒数；勾选**原声**播放原声，用上下箭头调顺序，取消勾选**使用**就把这段去掉（保存前它会留在面板底部，随时可以勾回来）。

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

## 模型服务商（Claude、OpenAI、豆包、Grok、Gemini、通义千问）

只有 `opm translate` 以及 `opm footage`、`opm recap` 的模型审片会调用大模型，其他功能都在本机运行。用 `--engine` 选择模型（MCP 工具里是 `engine` 参数）。密钥只从环境变量读取，不要写进 `product.json`：

| `--engine` | 服务商 | 密钥 | 默认模型 |
|---|---|---|---|
| `anthropic`（默认） | Claude | `ant auth login` 或 `ANTHROPIC_API_KEY` | `claude-opus-5-5` |
| `openai` | OpenAI，或用 `--url` 指定任何 OpenAI 兼容接口 | `OPM_LLM_API_KEY` 或 `OPENAI_API_KEY` | 无，需要 `--model` |
| `doubao` | 豆包（火山方舟） | `ARK_API_KEY` | `doubao-seed-2-2-turbo-261215` |
| `grok` | Grok（xAI） | `XAI_API_KEY` | `grok-4.7` |
| `gemini` | Gemini（Google） | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| `qwen` | 通义千问（阿里云百炼） | `DASHSCOPE_API_KEY` | `qwen-vl-max` |

```sh
ARK_API_KEY=... opm footage footage/ --product product.json --engine doubao --write
XAI_API_KEY=... opm translate product.json --to es --engine grok
DASHSCOPE_API_KEY=... opm footage footage/ --engine qwen --model qwen-vl-plus
```

默认模型是各家文档在 2026 年 12 月使用的模型。服务商经常更名，有的账号还需要先开通模型，所以请用 `--model` 指定你账号里可用的模型；`opm footage` 需要支持图片输入的模型。`--url` 可以换成其他地域或代理地址。其他 OpenAI 兼容服务（DeepSeek、Kimi、智谱，或本机 Ollama、LM Studio 上的模型）用 `--engine openai --url ... --model ...`。`OPM_LLM_ENGINE`、`OPM_LLM_MODEL`、`OPM_LLM_URL` 可以设置每次运行的默认值。

## 在 AI Agent 里使用（Claude Code、Codex 等）

Agent 可以读取你的产品资料，填写 `product.json`，挑选镜头并运行 CLI。所有 Agent 拿到的是同一套说明：

- **Claude Code** 加载 skill `.claude/skills/product-video/SKILL.md`，并读取 `CLAUDE.md`。
- **Codex** 读取 `AGENTS.md`，并从 `.agents/skills/product-video/SKILL.md` 加载同一个 skill（Codex 扫描的目录；这是一份副本，有单元测试保证两份一致）。
- **其他能运行命令的 Agent**（Cursor、Gemini CLI、Trae、Windsurf、Aider 等）读取 `AGENTS.md`（Gemini CLI 读 `GEMINI.md`），都会指向同样的步骤。如果某个工具两个都不读，就告诉它“先读 AGENTS.md”。
- **豆包、Grok 等模型** 通过运行在它们之上的 Agent 或下面的 MCP 来使用本工具；需要直接调用模型的步骤见[模型服务商](#模型服务商claudeopenai豆包grokgemini通义千问)。给 Agent 的规则和可直接粘贴的提示词见 [docs/agents.md](docs/agents.md)。简短示例：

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

## 在 AI 工具里使用（MCP）

`opm mcp` 会在本机通过 stdio 运行一个 [Model Context Protocol](https://modelcontextprotocol.io) 服务，支持 MCP 的 AI 应用就能直接在你的电脑上出片。它不开任何网络服务，每个工具调用的都是上面介绍的 `opm` 命令。

工具：`init_product`、`write_product`（把产品数据存成照片旁边的 `product.json` 并校验）、`validate_product`、`list_shots`、`make_video`（也支持 `only: "preview"` 或 `"cover"`、`versions`）、`generate_project`、`check_project`、`preview_project`（返回预览拼图）、`render_project`、`cover_image`、`check_video`（渲染后的检查）、`import_products`、`batch_render`（也支持 `changed_only` 和 `pack`）、`distribution_pack`、`shop_pull`、`list_templates`、`list_voices`、`cutout_photos`、`review_page` 和 `doctor`。`make_video`、`generate_project` 和 `batch_render` 支持 `voiceover`、`voice` 和 `cutout` 参数。渲染较长时，如果应用请求进度，会发送进度通知。

在读取 `mcpServers` JSON 配置的应用里（例如 Claude Desktop）加入：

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

在 Windows 上，如果应用无法直接启动 `npx`，改用 `"command": "cmd"` 和 `"args": ["/c", "npx", "-y", "product-video-skill", "mcp"]`。在 Claude Code 里：`claude mcp add product-video -- npx -y product-video-skill mcp`。在 Codex 里：`codex mcp add product-video -- npx -y product-video-skill mcp`，或写进 `~/.codex/config.toml`：

```toml
[mcp_servers.product-video]
command = "npx"
args = ["-y", "product-video-skill", "mcp"]
```

其他 MCP 客户端（Cursor、Gemini CLI、Trae、Cherry Studio 等）在各自的 MCP 设置里填同样的命令和参数即可：命令 `npx`，参数 `-y product-video-skill mcp`，传输方式 stdio。

如果用克隆下来的仓库而不是 npm，写 `dist/cli.js` 的绝对路径：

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

在 Claude Code 里用克隆的仓库：`claude mcp add product-video -- node /absolute/path/to/product-video-skill/dist/cli.js mcp`。

请给工具传绝对路径。和命令行一样，这个服务能读写你的用户账号能访问的所有文件，所以只加到你信任的应用里。每种画幅渲染要一到两分钟；有些应用等待工具调用的时间更短，这时可以先 `generate_project`，再逐个画幅 `render_project`。

## 样例

所有产品和品牌都是虚构的，所有图、数据和音乐都是为本仓库制作的。

- [`examples/tidewren-bottle`](examples/tidewren-bottle)：所有字段都填写，六个镜头齐全，带背景音乐（`assets/music.m4a`，由 `scripts/make-demo-music.mjs` 用代码合成的 16 秒循环）。
- [`examples/brightquill-lamp`](examples/brightquill-lamp)：只换了 `product.json` 和图片做出的另一款产品。它没有多角度图，只有一张特写、三条卖点、没有副标题，"Certification" 规格为空，因此不会出现在视频里。
- [`examples/tidewren-bottle-zh`](examples/tidewren-bottle-zh)：水壶的中文版。只新增了 `product.json`，图片直接用英文样例的。
- [`examples/brightquill-lamp-ar`](examples/brightquill-lamp-ar)：台灯的阿拉伯文版，从右到左排版，使用 `industrial` 风格且不设品牌色。
- [`examples/tidewren-bottle-plus`](examples/tidewren-bottle-plus)：用到 v0.5 的所有字段：一段视频片段（`assets/bottle-turn.mp4`，用 FFmpeg 从插画生成）、四种颜色（从插画改色得到）、尺寸标注、使用步骤、包装清单、促销角标、二维码、品牌标题字体（Playfair Display，SIL 开源字体许可，和许可证一起放在 `fonts/`）、更舒缓的动效、对齐节拍的音乐，以及一份中文翻译。
- [`examples/tidewren-bottle-pro`](examples/tidewren-bottle-pro)：用到 v0.6 的所有字段：前后对比照片、型号对比、两条**示例**评价和三个**示例**认证（明确标注的占位内容，请换成真实的）、一个用 HTML 写的镜头（`scenes/warranty.html`）、结尾 Logo 动画（`assets/logo-sting.mp4`，用 FFmpeg 生成）、带 Logo 的二维码、话题标签、`Harbor` 主题（`themes/`）、两个版本（`short`、`classic`）和一份中文翻译。
- [`examples/opm-templates/harbor`](examples/opm-templates/harbor) 和 [`examples/tidewren-bottle-team`](examples/tidewren-bottle-team)：一个团队模板（主题、HTML 镜头、Logo 动画、音乐和品牌设置），以及通过 `"@harbor/..."` 引用它的产品。
- [`examples/tidewren-bottle-voice`](examples/tidewren-bottle-voice)：v0.8 字段：带自定义结尾台词的配音（含中文翻译），以及 `"cutout": true` 加一张背景杂乱的桌面主图。这张桌面照片是插画（`art/desk.svg`），由 `scripts/make-desk-photo.mjs` 把水壶放上去合成，不是真实照片。
- [`examples/shop`](examples/shop)：Shopify 和 WooCommerce 的 `shop.json` 样例（店铺地址是占位的）。
- [`examples/catalog`](examples/catalog)：一家虚构经销商的产品表（`products.csv`）和品牌设置（`brand.json`），用于演示 `import` 和 `batch`。

`npm run examples` 会把四个产品样例渲染成 16:9、9:16、1:1 和 4:5，另外渲染 15 秒和 60 秒版本、每种风格各一条以及产品目录样例，每条都带封面图。`scripts/rasterize-art.mjs` 可以从 `examples/*/art/` 里的 SVG 重新生成样例 PNG。

## 测试

```bash
npm test             # 单元测试：校验、缺失字段、错误路径、图片尺寸、工程生成（几秒）
npm run test:render  # 端到端：HyperFrames 布局检查、在 Chrome 里测量文字是否放得下、真实渲染 MP4（几分钟）
```

渲染测试覆盖样例和这些极端情况：89 个字符的英文产品名加长规格和长说明；每个字段都写到上限的中文产品；`premium` 风格的长文字西班牙文产品；`minimal` 风格的俄文产品；只有产品名、一张图、两条卖点和一行规格的产品；每种风格的 60 秒版本；15 秒和 30 秒版本；长文字的日文、韩文和繁体中文产品；以及白底和灰底拍摄的产品图。适用的画幅（包括 4:5）都会测；另有一条带循环背景音乐的阿拉伯文渲染，检查音轨和淡入淡出；还有一次 `make`，检查 4:5 的 MP4、封面图和 `preview`；另一次以 4:5 4K 渲染 v0.6 样例的一个版本，检查片尾画面、渲染后检查以及字幕和文案文件。单元测试覆盖新字段、主题文件、自定义镜头规则、镜头编排、字幕、带 Logo 的二维码（用 jsQR 解码）、对生成的测试视频做渲染后检查，以及 `--changed-only`。v0.7 的测试从本地模拟的 Shopify（GraphQL、客户端凭据授权、分页）和 WooCommerce（REST、款式、单位）服务拉取商品，检查改动识别、`product.edits.json`、手改文件和已下架商品；端到端跑 `shop sync` 和 `watch --once`（只生成工程）；用测试视频生成分发包（封面尺寸、文案长度、字幕、zip）；并从文件夹、`.zip` 和 git 仓库安装团队模板。v0.8 的单元测试用一个替身语音程序，覆盖配音字段、从文案生成旁白、数字和单位的读法、句子在镜头内的时间、跟随配音的字幕、背景音乐压低、缓存和视频素材镜头，以及没装插件时的抠图请求；v0.8 的渲染测试在装了对应插件时，用系统语音和本地语音渲染配音视频，并用插件从复杂背景里抠出产品（CI 在 Linux 上安装 espeak-ng、一个 Piper 语音和小号抠图模型，在 macOS 和 Windows 上分别用 `say` 和 Windows 语音渲染）。只要出现文字溢出、文字被截断、竖版文字超出安全区或对比度低于 WCAG AA，测试就会失败；同时检查 MP4 的分辨率和时长。

## 平台情况

| 平台 | 状态 |
| --- | --- |
| Linux（Ubuntu 24.04、Node 22、FFmpeg 6.1、Chrome） | 已验证：单元测试、全部渲染测试和演示视频都在这里跑过，CI 也在 Ubuntu 上跑两套测试。 |
| macOS（GitHub Actions `macos-latest`，Apple 芯片的 macOS 26） | 已在 CI 机器上验证渲染：每次推送都会跑单元测试、渲染冒烟测试（中文和阿拉伯文布局检查、文字测量、一条带音乐的阿拉伯文渲染）一次完整的 `make`，以及一次用系统语音（Samantha）配音的 `make`，均通过。没有在真实 Mac 上人工试过。 |
| Windows（GitHub Actions `windows-latest`，Windows Server 2025） | 与 macOS 相同：单元测试、渲染冒烟测试、完整 `make` 和一次用 Windows 语音（Microsoft David）配音的 `make` 在 CI 机器上通过。没有在真实 Windows 电脑上人工试过。 |

CI 渲染出的 MP4 作为工作流附件保留 90 天。

## 限制

- 语言：只支持上面列出的十一种，暂不支持希伯来文、印地文、泰文和越南文。只有运行 `opm translate` 才会翻译产品文字，它需要 API Key，并会把文字发给对应模型；译文在懂这门语言的人校对之前只是草稿。
- v0.5 新镜头在阿拉伯文下只用测试文字做过从右到左的版面检查，没有阿拉伯文样例。
- 阿拉伯文、日文和韩文排版通过了自动布局测试，并人工看过画面，但没有请母语读者审阅。
- 只能自动识别纯色背景（边缘是同一种颜色）。复杂背景只能用可选的抠图插件去除，紧贴产品的东西可能会被保留，请检查结果。处理产品图需要 FFmpeg；没有 FFmpeg 时按原图使用。
- Excel 只支持 `.xlsx`（不支持旧的 `.xls`），只读第一个工作表的单元格值。
- 自动生成的音乐是四种情绪的简单合成背景音乐，不会为每个产品单独作曲，也没有让人记住的旋律。音效只有镜头切换时的 whoosh。节拍对齐只移动镜头切换点，不改变镜头内部的动画。
- 逐词字幕按句子内词的长度推算时间，没有用语音识别，个别词可能会提前或推后一点点亮。
- opm 下载的 FFmpeg（ffmpeg-static `b6.1.1`：Windows 和 macOS 上是 FFmpeg 6.1，Linux 上是 7.0）采用 GPL 许可，放在 `~/.opm/bin`，不属于本软件包。Windows on ARM 没有可下载的版本：请自行安装 FFmpeg，或用 `opm setup ffmpeg --from 文件夹`。
- 配音：本地神经网络语音覆盖英文、普通话、德、西、法、葡、俄和阿拉伯文；日文、韩文和繁体中文使用系统语音。英文和普通话的旁白用语音识别逐句核对过，英文也人工听过；其他语言没有请母语者审听。品牌名和生僻词可能读错：在 `voiceover.script` 里按读音写。字幕按句（长句拆成两段）对齐，不是逐字对齐。
- 四种风格预设、十六种内置镜头。布局会根据文字量调整，但不是自由排版；其他需求可以用 HTML 写自定义镜头。自定义镜头和主题 CSS 可能破坏布局：改完请跑 `check`（`make` 会自动跑）。
- 客户评价和认证标志按你写的原样显示；工具无法核实评价是否真实、认证是否有效。
- 渲染后的检查只测量文件（黑屏、静止、响度、限制），不判断内容。平台限制以 2026 年 12 月为准。
- 视频素材里“跟着产品走”找的是和画面边缘背景不同的东西，并不识别产品本身：画面里有多个物体时会把它们一起框进来，画面太杂时退回从中间裁切。片段至少要 1.5 秒。
- 店铺：支持 Shopify 和 WooCommerce，可以读导出表，也可以连 API（只读、定时拉取，没有 Webhook）。API 导入是用本地模拟服务测试的，没有连真实店铺测过。其他平台请用通用表格列名。
- 分发包只准备文件和文案，不会替你上传或定时发布。
- 默认输出 1080p；所有画幅最高可到 4K（4:5 为 2160x2700），最高 60 fps。4:5 高于 1080p 时通过缩放页面绘制，渲染比其他画幅慢（约为 4:5 1080p 的两倍时间）。
- `opm studio` 用表单编辑 `product.json` 的主要字段；翻译、版本和不常用的字段在同一页面里以 JSON 编辑。它只在你的电脑上运行。
- 暂不做：在线服务、账号系统、在线剪辑器、模板商城、代你发布到平台、克隆真人声音。

## 许可证

源码和样例素材：[Apache License 2.0](LICENSE)。第三方软件和字体保留各自的许可证，详见 [NOTICE](NOTICE)：

- [HyperFrames](https://github.com/heygen-com/hyperframes)（Apache-2.0）负责渲染视频。
- [GSAP](https://gsap.com)（GreenSock Standard "No Charge" License）负责动画；它从 npm 安装，并复制到每个生成的工程里。
- [Inter](https://github.com/rsms/inter)，作者 The Inter Project Authors（SIL Open Font License 1.1），通过 npm 的 `@fontsource/inter` 安装。
- [Noto Sans SC](https://github.com/notofonts/noto-cjk)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-sc` 安装。
- [Noto Sans Arabic](https://github.com/notofonts/arabic)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-arabic` 安装。
- [Noto Sans JP、KR 和 TC](https://github.com/notofonts/noto-cjk)，作者 Google（SIL Open Font License 1.1），通过 npm 的 `@fontsource/noto-sans-jp`、`-kr` 和 `-tc` 安装。
- [fflate](https://github.com/101arrowz/fflate)（MIT）在 `import` 时解压 `.xlsx` 文件，解压模板 `.zip`，并生成分发包的 `.zip`。
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)，作者 Kazuhiko Arase（MIT），用于生成二维码。QR Code 是 DENSO WAVE INCORPORATED 的注册商标。
- [Playfair Display](https://github.com/clauseggers/Playfair)，作者 Claus Eggers Sørensen（SIL Open Font License 1.1），只作为示例品牌字体放在 `examples/tidewren-bottle-plus/fonts/`。
- 可选插件只在执行 `opm setup` 时下载到 `~/.opm`，不包含在安装包里：[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.13.8（Apache-2.0；其构建包含 [espeak-ng](https://github.com/espeak-ng/espeak-ng)，GPL-3.0），配合 [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)（Apache-2.0）和 [Piper](https://github.com/rhasspy/piper) 语音（每个语音的许可见其 `MODEL_CARD`）；[ONNX Runtime](https://github.com/microsoft/onnxruntime)（MIT），配合 rembg 导出的 IS-Net（Apache-2.0）、BiRefNet（MIT）或 U-2-Net（Apache-2.0）模型；UltraFace 人脸模型（MIT）；sherpa-onnx 发布页上的 pyannote 分段模型（MIT）和 3D-Speaker CAM++ 声纹模型（Apache-2.0）。
- [jsQR](https://github.com/cozmo/jsQR)（Apache-2.0）只在测试里用于解码二维码，不包含在安装包中。
- [Puppeteer](https://github.com/puppeteer/puppeteer)（Apache-2.0）在 `check` 时用 Chrome 测量文字。
