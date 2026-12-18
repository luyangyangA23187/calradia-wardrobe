# 接入速查：把当前项目切到原版 FaceGen 结构

> **2026-12-17 23:55 更新 — v4 真实数据适配层 + 原版换装抽屉已落盘**：`src/ui/native/nativeDataV4.js`（+ `.d.ts`）读取 `public/assets/v4/native_tabs.json`（由 `tools/build_native_facegen_data.py` 从 `research/facegen/spec.json` 生成），把真实 71/70 个值键、7 页签、54 个 deform 滑杆、`eyeColor` 0..1 色板、全部真实色板/缩略图映射进 `renderNativeFacegen`；换装抽屉在 `src/ui/wardrobe/native-wardrobe.js` + `.css`（只依赖宿主传入的 catalog 与回调）。说明、API、计数、限制与 70/70 烟测结果见 [`native_v4/README.md`](./native_v4/README.md)，截图在 `research/ui/native_v4/shots/`，宿主示例 `research/ui/native_v4/v4_smoke.html`。**未改** `src/main.ts`/`src/styles.css`/`index.html`，需集成者接线。

> **2026-12-17 23:38 更新 — 已有可直接 import 的封装**：`src/ui/native/native-facegen.js` + `.css` + `.d.ts`，素材在 `public/assets/ui/native/`（319 files）。用法、props、`tabs` 数据映射、回调/外部 store 契约与限制见 [`src/ui/native/README.md`](../../src/ui/native/README.md)；可运行真实数据宿主见 [`integration/README.md`](./integration/README.md)。本文件更偏手工样式/逐项迁移思路，与封装二选一或并行参考。

完整依据与素材见 [`REPORT.md`](./REPORT.md)；可运行参考为 [`poc.html`](./poc.html) + [`poc.css`](./poc.css) + [`poc.js`](./poc.js)。本文件只给当前 `src/main.ts` 的直接落点（行号对应 2026-12-17 23:26 读取时的文件）。

## 1. 当前 src/main.ts 的关键替换点

| 当前代码 | 行号 | 问题 | 替换为 |
|---|---|---|---|
| `renderTabRail()` | `src/main.ts:267` | 渲染 8 个自创页签 + 中文文字标签 + 手绘选中圈 | 只渲染 7 个原版页签（Body/Face/Eyes/Nose/Mouth/Hair/Taint），顺序与图标见 REPORT §2.2；状态图直接切 `*Btn1`/`*Btn2`/`*Btn3`（idle/hover/selected），选中类挂到按钮/外层即可，不再输出 `.tab-label` 与 `.tab-ring--wardrobe` |
| `<aside class="atelier-panel">` 内的标题 + 顶部工具区 | `src/main.ts:221` 起附近 | 自绘标题/序号/说明段落挤压原版 694×1080 结构 | 面板内只留原版 `character_creation_panel` 的 670×55 标题区、85px 页签、573×750 内容区、底部按钮；余下自绘功能搬出面板 |
| `<div class="tab-rail">` / `<div class="panel-scroll">` | `src/main.ts:233-234` | 自创宽 440px 的自适应面板、单滚动容器 | 结构改为：7 键扩展条（83×516）+ 面板（694×1080）+ 页签栏（615×90）+ 每页独立滚动区（573×750）；建议直接采用 `poc.html` 的 `.stage-frame`/`.facegen-panel` DOM |
| 滑杆渲染（`<div class="slider-shell" style="--bed:...slider-bed.webp;--knob:...slider-knob.webp">`） | `src/main.ts:305`（另有 `:602`） | 用的还是旧 FaceGen `property_slider_bed/knob`（11×27）风格 | 改用 5 件原版 SPOptions 素材（`staging/slider/`）：400×65 frame、362×38 canvas、345×35 金色 fill、38×64 knob(+hover)；可复制 `poc.css` `.fg-slider` / `poc.js` slider 模板。旧的 `slider-bed/knob` 不要再用 |
| `buildFaceTab()` / `buildEyesTab()` / `buildMouthTab()` | `src/main.ts:486 / 499 / 522` | 当前未把原版顶部三段“Skin Type / Eyebrow Type / Teeth Type”数字选择器放到 145×60 居中位（且项目仍按自创组组织）；Eyes 页原版末尾还有 `Eye Color:` 滑杆 | 页首增加 numeric selector（左 29×32 `switcher_arrow_left` + 74×34 `switcher` 九宫格文本底 + 右 29×32 翻转），下接 56px 节距的 FaceGenProperty 行列表（见 `poc.js` `numeric()` / `buildTabDefs()`） |
| `buildBodyTab()` | `src/main.ts:438` | 自创性别大卡、连续肤色/声线控件 | 依序：Gender 两枚 100×100 `facegen_card`（内部 65×89 金色符号）→ Skin Color 12 列色块（真实 24 色）→ Voice 90×60 数字 + 右侧 48×48 试听 → 5 行滑杆 Voice Pitch/Height/Age/Weight/Build |
| `buildHairTab()` / `buildTaintsTab()` 的 `.hair-grid` / `.taint-grid` | `src/main.ts:535-610`（`.hair-grid` 544、`.taint-grid` 579） | 2 列文字卡片，非原版；缺完整 5 列缩略图网格 | 改成 `poc.css` `.thumb-grid`（5 列 × 112 格、104×104 `facegen_card`/选中 `facegen_card_selected`、内缩 2px 的 100×100 原版缩略图），数据来自 `staging/facegen/thumbnails/`；Hair 页顺序：发色板(真实 24/32 色) → 581×14 粗分隔 → Hair 网格 → 580×11 细分隔 → Beard 网格（`IsFemale` 时隐藏）；Taint 页：纹身色板(12/20 色) → 粗分隔 → Taint 网格 |
| 底部“还原本页 / 保存当前方案”自绘按钮 | 面板底 `.panel-foot` | 位置与素材都不是原版 | 右下 `Bottom MarginBottom=50, MarginRight=40`：Back 125×64（`staging/buttons/prev_button.png`，自带箭头浮雕）+ Done 400×64（`staging/_poc/done_button_400x64.png`，hover 用 `..._hover...`；原版由 251×64 `done_button` 左右各延伸 48 得 400）；不要在同一排加粗体中文新按钮 |
| 未实现的左侧工具条 | 无 | 缺原版 7 键条 | 在面板左外侧放置 `poc.css` `.extension-rail`（83×516，`staging/charactercreation/character_creation_panel_extension.png`），7 个 54×40 按钮间距见 REPORT §2.3；映射现有随机/重置/撤销/重做/换装状态即可 |
| `buildOutfitTab()` | `src/main.ts:610` | 把“换装”做成第 8 个页签，与原版冲突 | 原版 FaceGen 没有衣橱页；把服装功能移出 7 页签（原版只有第 7 个扩展按钮切换衣着）。保留产品原有衣橱时，作为面板外的独立抽屉/入口，不参与 `TabControl` |

> 上述是对读取时 `src/main.ts` 的静态分析；lead 已同步“前端已替换部分贴图”，所以行号可能随最新改动略移，但函数名/模板字符串结构可用关键字重新定位。**我没有修改生产代码。**

## 2. 可直接复制的三块

1. **结构**：`poc.html` 的 `<div class="stage-frame">…<div class="facegen-panel">…` 整块；面板内 `.panel-title` → `.tab-bar`（7 个 `.tab-btn`，`data-tab` 0..6）→ `.pages`（7 个 `.page`）→ `.panel-actions`（Back + Done）。外层 `.extension-rail` 7 个按钮在面板左侧（在 `.facegen-panel` 之前、同一绝对定位父级）。
2. **样式**：`poc.css` 的 `.facegen-panel`、`.panel-title`、`.tab-bar`、`.tab-btn`、`.pages`、`.page`、`.extension-rail`、`.ext-btn`、`.panel-actions`、`.native-btn`、`.fg-slider`、`.fg-row`、`.type-row`、`.numeric`、`.thumb-grid`、`.card`、`.swatch-grid`、`.swatch`、`.native-scroll`、`.scroll-fade`、`.hint-tip` 可整段迁移（均为研究目录里的 POC 前缀/语义类名，和项目现有 `.slider-shell`/`.tab-rail` 等不冲突）。
3. **行为与数据**：`poc.js` 的 `buildTabDefs()` 是“哪些控件在哪个页、顺序怎样”的可运行映射；其中面部滑杆/类型上限/声线数是**演示槽位数据**，接入全量时把 `buildTabDefs` 里的 `sliders` 数组换成 facegen-spec 生成的真实 deform-key 列表（按 `deformKeyData.GroupId → 页签` 分组，Body 5 行 + Eyes 末尾 Eye Color 按原版规则追加），色板用 `original_palettes.json`（纯净原版或 effective 含 mod 二选一），缩略图用 `staging/facegen/thumbnails/` 原版全量 189 张并按性别/上限截取。

## 3. 素材映射清单（P0 用到，均在 `research/ui/staging/` 下）

| 用途 | 文件（相对 `staging/`） |
|---|---|
| 主面板/标题 | `charactercreation/character_creation_panel.png` 694×1080；标题字体规格见 REPORT §2.1（无独立标题图） |
| 页签 idle/hover/selected | `facegen/tabs/{Body,Face,Eyes,Nose,Mouth,Hair,Taint}Btn{1,2,3}.png`（各 84–86px） |
| 左侧扩展条 | `charactercreation/character_creation_panel_extension.png` 83×516；按钮底 `..._panel_extension_button.png` 54×40；图标 `button_random(.png) / button_random_all / button_reset / button_reset_all / button_undo`（各 30×30；redo 由 undo 水平+垂直翻转）；换装 `clothes_on.png` / `clothes_off.png`（34×25，CharacterCreation 这套） |
| 滑杆 | `slider/standart_slider_frame.png` 400×65、`slider/standart_slider_canvas.png` 362×38、`slider/standart_slider_fill.png` 345×35、`slider/standart_slider_knob.png` / `_hover.png` 38×64 |
| 性别卡/符号 | `charactercreation/facegen_card.png` 124×124（九宫格 ext 10，显示 104×104）；`facegen_card_selected.png` 140×140（ext 17）；`charactercreation/gender_symbol_male.png` / `gender_symbol_female.png` 141×195；显示为 65×89 |
| 色块 | `charactercreation/color_box.png` 53×53（灰度乘色）；`color_box_selection.png` 57×57；可用 `_poc/swatches/{skin,hairColor,taintColor}/sw*.png` 现成真实色块（44×44） |
| 类型/声线数字 | `charactercreation/switcher.png` 74×34（九宫格 ext 6）；`switcher_arrow_left.png` 29×32（右箭头水平翻转）；Voice 的数字容器 40×34 也基于 `switcher_9` |
| 试听声音 | `facegen/ui/VoiceSampleButton.png` 48×48 |
| 分隔线/滚动 | `charactercreation/stone_divider.png` 581×14；`stone_divider_thin.png` 580×52（压成 580×11）；`character_creation_scroll_gradient.png` 36×57（拉到 576×57；顶部翻转）；滚动条为纯色（手柄 `#5e4424`，轨 `#5A4033` @0.2 alpha，宽 8/4） |
| 缩略图网格 | `facegen/thumbnails/hair_female/img0..24.png`、`hair_male/img0..31.png`、`beard/img0..44.png`、`tattoo_female/img0..43.png`、`tattoo_male/img0..40.png`（全部 100×100；`beard/placeholder.png`、`img30_deprecated.png` 存在但未用） |
| 底部按钮 | `buttons/prev_button.png` / `prev_button_hover.png` 125×64；`buttons/done_button.png` / `done_button_hover.png` 251×64（九宫格 ext 48）或现成 `_poc/done_button_400x64.png` / `..._hover_400x64.png` |
| Tooltip | `tooltip/tooltip_frame.png` 219×12（Extend 左右 4）；文本 16px Fira，底 `rgba(0,0,0,.85)` |
| 字体 | `fonts/FiraSansExtraCondensed-Regular-latin.woff2`（OFL 替代，非游戏原字形）；完整说明见 REPORT §1.2 与 §5 |

## 4. 验证截图（相对 `research/ui/`）

`staging/_preview/poc_tab0_body.png`、`poc_tab1_face.png`、`poc_tab2_eyes.png`、`poc_tab3_nose.png`、`poc_tab4_mouth.png`、`poc_tab5_hair.png`、`poc_tab6_markings.png`、`poc_tab0_tooltip.png`、`poc_tab0_annotated.png`（1920×1080 Edge headless 实拍；最终版已切换为 `skins.xml` 真实色板）。对比对象：项目原有 `docs/preview-main.png`（1440×900，8 页签+自绘外框）。

## 5. 明确尚未完成/勿夸大

- 全量 deform-key 滑杆名称/数量、类型上限、声线数：由 facegen-spec 提供；POC 的 43 条演示滑杆仅证明控件与布局。
- 原始 Galahad/Fira 游戏字体未转出；POC 使用开源同名 Fira + 系统 Palatino 近似。
- 3D 角色舞台、真人语音播放、原版 Reset 二次确认弹窗、Race 下拉、手柄焦点/键位视觉未在 POC 中实现。
- 生产 `src/`、`public/`、`dist/` 未被本任务修改。
