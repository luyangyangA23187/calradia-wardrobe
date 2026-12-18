# 卡拉迪亚工坊 · Calradia Atelier

> 不用启动游戏，在浏览器里用《骑马与砍杀 II：霸主》1.5.7 的真实角色模型、真实 PBR 贴图和原版/Mod 装备做捏脸与换装。

> 界面预览图保存在本机 `docs/preview-*.png`。截图含游戏/Mod 原始资产，**不纳入公开仓库**；运行 `npm start` 可直接体验界面。

**当前版本：V4（真实资产 · 资源包版）。** 网页代码与游戏资产分开打包：`dist/` 只有约 0.78 MB 的前端代码；模型、贴图与原版 UI 由两个独立 ZIP 按需提供。默认角色来自本机 1.5.7 已装 `MultipleFix` 模块的真实 `head_xxfemale_a` 头部 + 原版身体；右栏是原版 `CharacterCustomization` 七页面板，衣橱通过原版左工具栏最后一键打开。左上角的小型「装备搭配 / 衣橱 / 导出角色卡」是本项目自己的网页工具层。

## 现在能做什么

- **原版捏脸面板**：体格、面部、眼睛、鼻子、嘴部、发型、战纹 7 页，使用从本机游戏 UI 图集和 prefab 还原的面板、按钮、滑块、色板、缩略图与字体。
- **两侧 FaceGen 控制集**：男性 71 个可见控件，女性 70 个可见控件；54 个通用脸部滑杆接入真实头部 morph target，细到眼睑、眼窝、鼻梁、鼻翼、唇峰、下巴、颧骨等；另调肤色、发色、瞳色、年龄色调、发型（含已装 Mod 的新发型）、眉毛、胡须与声线试听。
- **真实 3D 预览**：原版 `body/hands/feet/head`、已装 Mod 的真实 `head_xxfemale_a` 头部、12 个扩展发型及真实眉毛/睫毛网格；PBR 法线、ORM、自发光、皮肤/头发/眼睛专用材质、SSS 近似、anisotropy、工作室 HDRI IBL、接触阴影和展台。可拖拽旋转、滚轮缩放、Shift 拖拽平移，支持全景 / 半身 / 面部三档镜头。
- **全量换装衣橱**：六展示槽（头部、披风、肩部、身体、手部、腿部）共 **1,300 条护甲定义**，覆盖本机所有相关模块；可按全部 / 原版 / Mod 筛选，按中文名、英文名、模块搜索；列表是虚拟滚动，实时换装到 3D 角色。肩部是披风槽的原生别名，并非额外游戏槽。
- **18 套真实装备搭配**：从真实护甲 ID 生成的整套 starter，一键换五件装备；跨体型自动选对应模型。**它只更换装备并在需要时切体型，不会覆盖你正捏的脸、配色和角色名**；同性别沿用当前脸和配色。它不是原版预设，也不是完整脸型方案库。
- **完整编辑历史**：随机本页 / 还原本页 / 随机整套 / 整套还原 / 撤销 / 重做；`Ctrl+Z`、`Ctrl+Shift+Z`（或 `Ctrl+Y`）快捷键。
- **角色方案导出与导入**：角色卡 PNG（900×1125，真实 3D 渲染）、完整方案 JSON（含 128-hex 原生 FaceGen 码、全部界面值与五原生槽装备）、导入方案 JSON、一键复制 128 位静态编码；当前编辑状态自动保存在浏览器 localStorage，离线方案通过导出/导入 JSON 保存。
- **响应式布局**：主目标为桌面 1920×1080；1366×768 也可用。手机宽度能打开，但侧栏与舞台为上下排布，不是主要使用场景。
- **两种运行模式**：只安装「捏脸包」时是纯捏脸模式（七个原版页签、3D 预览、PNG/JSON/128-bit 码导出全部可用；衣橱与装备搭配按钮禁用）；再安装「装备包」即解锁完整换装。若两个包都没装，页面先显示安装引导，不会白屏或请求不存在的模型。

## 启动

需要 Node.js ≥ 20.19（建议当前 LTS）和 Chromium 系浏览器（需要 WebGL 2）。两个资源包 ZIP 含游戏/Mod 原始资产，**不随 Git 仓库分发**；请把收到的 ZIP 放到本地 `release/` 目录。`dist/` 是构建产物，也不入库；本机已构建时可以直接 `npm start`，从 Git 克隆后首次运行请先 `npm install` 和 `npm run build`。

**首次使用（两个包都装，完整版）**：

```powershell
cd D:\File\WorkSpace\dsh-im\calradia-wardrobe
npm install                 # 已有 node_modules 可跳过
npm run build               # 克隆仓库后首次运行需要；本机已有 dist/ 可跳过
npm run packs:install       # 自动找到 release/ 里的两个 ZIP，解压到 public/
npm run packs:verify        # 逐文件校验大小与 SHA-256（可选但推荐）
npm start                   # http://127.0.0.1:4178/ ，自动打开浏览器
```

也可以直接双击 [start.cmd](start.cmd)：它切到项目目录，缺依赖时 `npm install`，缺 `dist/` 时构建，发现资源包未解压时调用安装器，然后启动 4178。若拿到的是原始源码（`dist/` 不存在），先运行 `npm run build`。

**只想先捏脸（只装捏脸包）**：

```powershell
node tools/install-packs.mjs release/calradia-atelier-appearance-4.0.0.zip
npm start
```

装备包和捏脸包是叠加关系：后装装备包会补全模型/贴图/目录并在下次刷新时自动解锁完整模式；装了两包后想退回纯捏脸，可运行 `node tools/install-packs.mjs --appearance-only`（见 `node tools/install-packs.mjs --help`）。也可以手动把 ZIP 解压到项目根目录，压缩包内已经带 `public/…` 路径。

### 资源包内容与体积

| 包 | 文件 | 压缩包大小 | 解压后 | 内容 |
|---|---|---:|---:|---|
| 捏脸包（必需） | `release/calradia-atelier-appearance-4.0.0.zip` | 92,067,188 B（约 87.8 MB） | 673 文件 / 123.0 MB | 275 个外观模型、70 张贴图、原版 UI 切图、环境 HDR、所有清单 |
| 装备包（可选） | `release/calradia-atelier-equipment-4.0.0.zip` | 1,266,374,655 B（约 1.18 GB） | 2,242 文件 / 1.26 GB | 781 个装备模型、1,459 张贴图、1,300 条护甲的装备目录 |

`release/checksums.sha256` 与 `release/packages.json` 记录了 ZIP 的大小和 SHA-256；完整包共解压 1.5 GB 以内，首次打开请等贴图加载。安装后的实际文件位置仍是 `public/assets/…`（运行时同源读取），`public/packs/appearance.json` 与 `equipment.json` 只是包清单，用来让网页识别“由资源包管理”并选择模式；这两个目录都在 `.gitignore` 中。

- 需要开发热更新：`npm run dev` → `http://127.0.0.1:5178/`。
- 仅类型检查：`npm run check`。
- 生产预览由 `tools/serve.mjs` 提供：静态读取 `dist/` 代码与 `public/` 运行时资产（`npm start` 默认 4178 并自动打开；自定义端口用 `node tools/serve.mjs --port=4180`）。`npm run preview` 只启动不自动开浏览器。`tools/serve.mjs` 对 `.hdr/.bin/.webp` 等设置了正确 MIME，不依赖 `vite preview`。

> `dist/` 现在只含前端代码（`index.html` + 两个带 hash 的 JS/CSS），不内嵌 1.4 GB 资产；分享/部署要同时保留 `public/`（或先解压两个资源包）与 `dist/`。重新构建前端用 `npm run build`（约 0.1 s）；重建资源包需从资产快照执行 `npm run packs:build`（需要原提取/转换环境，普通使用者不需要）。Git 仓库只追踪源码、脚本、文档与精选研究报告；`release/*.zip`、`public/assets`、`public/packs`、`dist/`、`research` 的资产实验产物与 `e2e` 截图/日志均被忽略。

## 操作速查

| 位置 | 操作 |
|---|---|
| 右栏七个圆按钮 | 切换原版捏脸页（体格 / 面部 / 眼睛 / 鼻子 / 嘴部 / 发型 / 战纹） |
| 原版左工具栏最后一键，或左上「衣橱」 | 打开/关闭六槽衣橱；打开时自动切全景，关闭恢复原镜头 |
| 右栏滑杆 | 点击、拖动或聚焦后方向键微调；每小格会写入原生 63 槽 deform 权重中的对应槽 |
| 原版左工具栏骰子 / 回转箭头 | 随机、还原、整套随机/还原、撤销/重做；编辑历史记录变更 |
| 皮肤/头发/虹膜色板 | 实时换色；肤色统一驱动脸、身体、手、脚及材质参数；头发/胡须/眉毛共用发色 |
| 3D 区域拖拽 / 滚轮 | 拖拽旋转；滚轮缩放；Shift+拖拽上下平移；`Home` 或底部「全景」恢复默认镜头 |
| 底部「全景 / 半身 / 面部」 | 三档镜头；点对应页签也会自动切到合适视角（体格→全景、面部/眼/鼻/嘴/战痕→面部特写、发型→半身） |
| 「装备搭配」 | 浏览 18 张 starter 卡，点卡片加载五件真实装备；同性别保留脸、配色与名字，跨体型会自动换模型并重置为该体型基线 |
| 「导出角色卡」 | 预览/下载 PNG 角色卡、复制 128-bit FaceGen 码、下载/导入完整 JSON |
| `Esc` | 优先关闭衣橱/弹窗；没有弹窗则关闭衣橱 |
| 右上 `?` | 界面说明与当前资产/编码能力边界 |

## 视觉与界面

- **原版 UI**：七页签按钮来自 `ui_facegen_2` 原生图集（默认 / 悬停 / 选中三态），滑块使用原版 `slider_bed / knob / fill / glow` 切图，色板、缩略图、数字步进、底部「完成」均来自安装包和 prefab；中文字体为项目打包的 Noto Serif SC，标题走宋体回退以接近原版观感。
- **自研 HUD**：左上角工具条、衣橱抽屉、装备搭配和导出弹窗是专门为本项目新增的；暗金 + 石纹配色与原版统一，但不是游戏原生界面。
- **真实资产**：见 [docs/ASSETS.md](docs/ASSETS.md)。总计 1,056 个模型二进制（`public/assets/v4/models/*.bin`）、1,529 张 PBR WebP、1,300 件护甲、319 个原版 UI 文件；装备搭配弹窗顶部还用了 CKE 亚马逊画廊的 Mod 原画作横幅。
- **PBR 不是游戏原 Shader 的一比一搬运**：`src/core/v4/pbrMaterials.ts` 按 Facer/材质族把真实 albedo/normal/ORM/发光/辅助贴图映射到自研 Three.js 材质（皮肤次表面/光泽、头发各向异性、眼睛高光、布料与金属粗糙度）。这是基于已装 1.5.7 原作数据与着色源码重建的浏览器近似；截图所见是真实模型与贴图在此近似下的结果。
- **姿势**：当前使用原生 rest A-pose，不做 T-pose 旋转；没有骨骼动画、待机动作或布料物理，所以极端体型/姿势下不能保证与原版每帧服装布料表现一致。

## 资产与覆盖范围（实测口径）

| 项目 | 数量 | 说明 |
|---|---:|---|
| 模型二进制 | 1,056 | 约 227 MiB；总计 4,497,306 顶点、5,990,341 三角面、1,309 个 submesh；含 23 个带可动 morph 的模型 |
| PBR 贴图 | 1,529 | 1,523 张来自真实源纹理，6 个缺失目标用声明的 fallback 贴图补齐；覆盖清单 `complete:true`、`fallbackCount:6` |
| 护甲定义 | 1,300 | Native 509 + SandBoxCore 668 + NavalDLC 90 + CalradiaKingdomExpansion 33；六展示槽下共 1,300 条可用模型映射 |
| 衣橱槽计数 | 头部 492 / 披风 172 / 身体 478 / 手部 78 / 腿部 80 | 披风数同时用于「肩部」展示筛选；同件装备可能在多个兼容槽出现 |
| FaceGen 控件 | 男 71 / 女 70 可见 | 两套各 71 个索引控件；女版保留但隐藏胡须项；63 个 deform 权重键（54 通用 + 4 专用 + 5 隐藏） |
| FaceGen 选项 | 男：发型 32 / 眉 10 / 须 45 / 战纹 41；女：发型 36 / 眉 1 / 须 1(隐藏) / 战纹 54 | 含已装 Mod 的扩展内容与 DLC 发型/胡须/战纹/脸纹索引 |
| 原版 UI 切图 | 319 文件 | 完整图集、原生控件图、滑条、字体、缩略图 |

更细的逐文件清单与来源见 [docs/ASSETS.md](docs/ASSETS.md) 及 `public/assets/v4/*.json` 的计数/覆盖块。

## 原生 FaceGen 128-bit 码

导出的 `faceCode128` 不是随机哈希，而是按《霸主》1.5.7 `BodyProperties` 位布局写入的 **32 位十六进制字符串（128 bit）**：

- 63 槽 deform 权重由当前脸部滑杆写入对应槽（其余为基线），按原生量化 `ceil(weight * 15 - 0.5)` 写入四个 64-bit 键段；
- 写入性别、种族、发型、眉、须、战纹、脸纹、口型等索引与滤器，支持四个 palette 的颜色偏移、声线/牙齿等字段；
- 已实现 filter int 的符号位 quirk（低位滤器的 bit31 会镜像到同段高位滤器），解码端清 4 个滤器符号位；
- 导出 JSON 同时含可读的 `keyWeights[63]`、`values` 全量界面值和五原生槽 `outfit`，方便游戏侧工具二次消费；
- 与从本机 1.5.7 提取的原生 oracle 对拍：`research/facegen/verify_oracle.mts ./bridge/oracle/oracle.v5.json` **PASS 53,702 assertions**（含 80 个随机组合、40,950 个 deform 向量、3,580 个连续字段、330 个滤器探针、230 个 filter-decode 向量）；`oracle.fullmods.v1.json` 在装齐当前全部已启 Mod 时同样 PASS（含 DLC 的 hair36 / beard45 / tattoo54 / faceTex8）。
- 128-bit 码存的是**静态外观**；动态的 `age / weight / build` 不是 FaceGen 位字段，单独保存在 JSON 的 `values` 里，游戏侧应作为 BodyProperties 动态值使用。不要把 `faceCode128` 当作可直接粘贴到 `.sav` 的东西。

### 边界：已经做到与尚未做到

- ✅ **能输出真实、可回写的 FaceGen 码**，并区分静态 128-bit 码与动态体重/体格/年龄字段。
- ✅ 预览、导出 PNG/JSON、导入 JSON 全部在本机浏览器完成，无网络请求/无服务端。
- ⛔ **本项目不是存档修改器，也不调用游戏进程**。尚未包含“把导出的码直接写进《霸主》存档或角色文件”的桥接；这需要后续的游戏侧 mod / 存档工具消费 JSON 或 `faceCode128`。导出面板也明确写明这一点，不会假装已改存档。
- ⚠️ 以下控件已进入原版面板并能保存/导出，但**尚未实时呈现到 3D 预览**：皮肤贴图类型 `skinType`、牙齿贴图 `teethType`、战纹图案/颜色 `tattooType` / `tattooColor`。战纹页的数值、选项和导出码是真实的；只是没有做纹身贴图投射。年龄色调/松垂只做近似，身高/体重/体格用整体比例缩放近似，不是原生骨骼重算。
- ⚠️ 服装为静态 rest-pose 贴合；极端体型、非原生搭配下可能有少量穿插/悬空，尤其是跨性别穿着非配套护甲时。没有布料/骨骼动画。
- ⚠️ 21 个女性新增发型/战纹选项没有随 Mod 提供真实缩略图（UI 以原版暗色占位显示，仍选中可用并渲染模型），见 `native_tabs.json.missingAssets`。眉毛没有真实缩略图列表，但原始眉毛网格与选项正常渲染。
- ⚠️ 6 个贴图目标在现有安装里取不到，已按清单使用 fallback；不会谎称 100% 原图无缺口。
- ⚠️ 主流程在 Chromium 桌面实测；Firefox/Safari、移动触控手势、低端集显帧率未承诺。生产版完整加载约 1.4 GiB 本地资源，首次打开会有加载进度；建议本地 SSD 和独立/较新集显。

## 目录

```text
calradia-wardrobe/
├─ index.html                  V4 页面骨架（原版面板 + 自研 HUD + 弹层）
├─ src/
│  ├─ mainV4.ts                生产入口：状态、历史、渲染循环、导出/导入
│  ├─ core/
│  │  ├─ bodyProperties.ts     零依赖 FaceGen 128-bit 编码/解码
│  │  ├─ v4/                   CW3M 加载、动态 morph、装备、PBR 材质与舞台
│  │  └─ ...                   V3/V2 研究或兼容模块
│  ├─ render/                  PBR 着色器、环境、灯光
│  ├─ rig/                     原生骨骼/模型拟合辅助
│  ├─ v4/                      自研 HUD 样式
│  └─ ui/
│     ├─ native/               原版 FaceGen 面板 + 数据适配器
│     └─ wardrobe/             全量衣橱抽屉
├─ public/
│  ├─ packs/                   运行时包清单（安装后出现 appearance.json / equipment.json）
│  └─ assets/                  从资源包解压（或被 .gitignore 忽略）的运行时资产
│     ├─ v4/                   模型、贴图、catalog、FaceGen 规格、覆盖清单
│     ├─ ui/native/            原版完整 UI 切图与缩略图
│     └─ env/studio_wardrobe.hdr 本地自建工作室环境光
├─ release/                    两个资源包 ZIP、checksums.sha256、packages.json、manifests/
├─ research/                   资产调查、rig/PBR/UI/facegen 实验与集成记录
├─ tools/                      提取/转换/验证脚本；serve.mjs / install-packs.mjs / verify-packs.mjs / build_packages.py
├─ e2e/                        生产 QA 脚本、结果 JSON 与最终截图
├─ docs/                       预览图与资产说明
├─ start.cmd                   一键启动脚本
└─ dist/                       仅前端代码的构建产物（npm run build 重建，约 0.78 MB）
```

### 关键源码入口

| 模块 | 入口 |
|---|---|
| 页面主控 | `src/mainV4.ts` |
| 资源包识别与回退 | `src/core/v4/runtimePackages.ts`、`src/v4/packs.css` |
| 静态服务 / 安装 / 校验 | `tools/serve.mjs`、`tools/install-packs.mjs`、`tools/verify-packs.mjs` |
| FaceGen 编解码 | `src/core/bodyProperties.ts` |
| 原版 UI 适配 | `src/ui/native/nativeDataV4.js`、`native-facegen.js`、`native-facegen.css` |
| 全量衣橱 | `src/core/v4/outfitCatalog.ts`、`src/ui/wardrobe/native-wardrobe.js` |
| 原版模型角色 | `src/core/v4/character.ts`、`src/core/v4/assetLoaderV3.ts` |
| PBR | `src/core/v4/pbrMaterials.ts`、`src/render/materials.ts`、`src/render/environment.ts` |

## 验证

- **类型检查 / 构建**：`npm run check`、`npm run build` 均通过；生产构建共 3 个文件、0.78 MB（`index.html` 10.0 kB、CSS 51.0 kB、JS 752.1 kB / gzip 202.5 kB），由 `tools/serve.mjs` 提供。
- **资源包三模式端到端 QA**：在三个全新目录分别安装「无包 / 仅捏脸包 / 两包」后用独立端口实测，`e2e/v4-pack-qa.json` **31/31 断言通过、0 失败**（截图 `e2e/pack-*.png`）。验证了：无包只显示安装引导、不加载 3D；仅捏脸模式七页签/滑杆/导出 PNG+128-hex，衣橱入口禁用且导出 outfit 为空；完整模式真实加载 1,300 护甲/18 套搭配、Mod 衣橱装备真实 CKE 模型并恢复镜头、导出含真实装备与包来源。三个场景均无未捕获浏览器错误。
- **安装与校验**：从 ZIP 解压到全新目录后运行 `npm run packs:verify`，捏脸包 672 个文件（122.9 MB）、装备包 2,241 个文件（1.26 GB）逐文件大小与 SHA-256 全部一致；`tools/install-packs.mjs` 全部通过流式解压，另支持 `--appearance-only` 从完整版退回纯捏脸。
- **原版生产端到端 QA**：`e2e/v4-qa-prod.json` 为旧直装资产版（非包管理）的最近一次结果 —— 6 个步骤、31/31 断言通过、0 失败；日志 `e2e/v4-qa-prod.log` 与截图 `e2e/v4-prod-*.png`。覆盖冷启动、面部滑杆/撤销、瞳色、Mod 衣橱筛选/装备、性别切换、搭配与导出/导入。
- **FaceGen 原生对拍**：见上文 53,702 assertions 与 `oracle.fullmods.v1.json`；见 `research/facegen/`。
- **渲染回归**：`research/render/PRODUCTION_V4.md` 记录 5 个 look（女头/女半身/男头/盔甲/女盔甲）0 missingStems、0 console issue，并列出每个 look 的三角面数；与 `e2e/` 的最终生产截图一致。
- **最终展示截图**：本机 `e2e/v4-showcase-*.png` 与 `docs/preview-*.png` 由 `e2e/v4-showcase.mjs` 在 4178 生成，仅留作本地验收；因包含游戏/Mod 原始资产，不纳入公开仓库。

QA 脚本使用 ego-lite 与本地测试服务（`e2e/v4-pack-qa.mjs` 需要 4190/4191/4192 分别指向完整/仅捏脸/空目录）；普通使用者不需要运行它们。

## 数据来源、更新与授权

- 所有模型、纹理和原版界面切图都来自这台机器上**已安装的《霸主》1.5.7 及已启用 Mod**（含官方 DLC 内容，以及 `MultipleFix` 中的角色外观资产和 `CalradiaKingdomExpansion` 的护甲/原画）；环境 HDRI 等少数资源是本项目自制。提取与转换脚本见 `tools/`、`_scratch/bannerlord-assets` 研究目录和 `docs/ASSETS.md`。
- 更换/新增 Mod 或游戏版本后，需要重新跑 `research` 里的提取与 catalog/facegen 构建流程并重建模型/贴图清单，最后用 `npm run packs:build` 重新生成资源包；**当前资源包只承诺对应本机这次安装的 1.5.7 资产快照**，不是自动读取任意游戏目录。
- **版权与分发**：游戏和 Mod 资产版权归各自权利人。`release/` 里的资源包、`public/assets` 与本地预览截图仅适合本机个人研究/离线使用；本仓库公开的只是源码、脚本与文档，**不包含**两个 ZIP、`public/assets/v4`、`public/assets/ui/native` 或任何含原始资产的截图。使用者需自备对应资源包或自行从合法安装提取。
- 旧 V1–V3（自建低模 / 仅 albedo / 67 件挑件版）已被 V4 取代，仅保留研究/兼容文件；不要用旧描述判断当前功能。
