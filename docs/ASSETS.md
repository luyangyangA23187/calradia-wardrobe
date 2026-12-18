# V4 资产清单与来源

> 适用于当前 **V4 真实资产版**。旧 V1–V3 的「67 件精选 / 仅 albedo / 手切 UI」说明已作废。本文所有数字取自仓库内 `public/assets/v4/models.json`、`catalog.json`、`textures_v4.json`、`native_tabs.json`，可重新运行脚本核对。

## 0. 资源包分装

网页代码（`dist/`，约 0.78 MB）不内嵌游戏资产。资产拆成两个位于 `release/` 的 ZIP，解压后落到 `public/assets/` 与 `public/packs/`：

| 文件 | SHA-256 | 压缩包 | 解压文件 / 大小 | 内容 |
|---|---|---|---:|---|
| `calradia-atelier-appearance-4.0.0.zip`（必需） | `a39a262d09c5cd1ab60eeae0503ebd74ca34c3ac74c24d3dc470ded90a53a202` | 92,067,188 B | 673 文件 / 约 123.0 MB（包清单 + 672 个受校验内容文件） | 275 个模型、70 张贴图、321 个 UI 文件、1 个 HDRI、5 个共享清单、包清单 `public/packs/appearance.json` |
| `calradia-atelier-equipment-4.0.0.zip`（可选） | `4e84b2b3b691999e221f434ba284d58a6f681cc6d1482fa2d83d24bcba277c19` | 1,266,374,655 B | 2,242 文件 / 约 1.26 GB（包清单 + 2,241 个受校验内容文件） | 781 个模型、1,459 张贴图、装备目录 `public/assets/v4/equipment.json`、包清单 `public/packs/equipment.json` |

- 两包相加正好覆盖 §2 的 1,056 个模型、§4 的 1,529 张贴图、§6 的 319 个 UI 文件；`catalog.json`、`models.json`、`textures_v4.json`、`native_tabs.json`、`facegen-spec.json` 等共享控制清单在捏脸包中，包含全量装备目录；没有装备包时网页会把装备条目标记为不可用/空。
- 安装：`npm run packs:install`（自动找到两包）或 `node tools/install-packs.mjs <zip>`；只装捏脸包进入纯捏脸模式；`node tools/install-packs.mjs --appearance-only` 会撤下 `equipment.json` 清单并保留已解压文件，刷新后回到纯捏脸模式；重装装备包即可恢复。
- `npm run packs:verify` 按 `public/packs/*.json` 逐文件核对大小与 SHA-256；`npm run packs:build`（`tools/build_packages.py`）从当前 `public/assets` 和 `release/manifests` 重新打包。
- `dist/` 仅为前端代码构建产物（`vite build` 已关闭 `publicDir` 复制）；资产不再拷入 `dist/`。`npm run dev` 仍使用 Vite 从 `public/` 读取解压后的资产。

## 1. 快照来源

- 游戏：`D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord`，v**1.5.7**，本机已启用模块的真实安装状态。
- 官方资产来源：`Native`、`SandBoxCore`、`NavalDLC`（War Sails）以及角色外观所需的官方基础模型/贴图。
- 已装 Mod 中实际贡献了模型或衣橱条目的：
  - **MultipleFix**（本机已装）：贡献 `head_xxfemale_a`、12 个 `add_xx_female_hair_*` 和 `female_xxeyebrow_2`，共 **13** 个模型二进制；同时有扩展的发型/眉毛/胡须/战纹索引与贴图定义。部分 XX 扩展贴图在本机安装里是只有元数据的 TPAC stub（见 §4）。
  - **CalradiaKingdomExpansion (CKE)**：罗多克 + 亚马逊内容，贡献 **33** 个模型二进制、**33** 条护甲衣橱条目，以及 `ui_fullbackgrounds_amazonian_1` / `ui_charactercreation_amazonian_1` 的 Mod 原画。原画只用于方案库横幅和 Mod 标识，不是 3D 角色部件。
- 其它已装模块（AffixLoot、Coop、CoopFamily、CoopBattleImmersion、HOI、LivingCharacters、MultipleFix 中的功能 DLL 等）有物品定义，但没有额外护甲模型进入衣橱；全量 `catalog.json.modules` 仍保留其定义统计，未丢弃。
- 角色预览是浏览器 Three.js 重建，不调用游戏进程；摄影棚 HDRI 为本项目自建，非游戏文件。

## 2. 模型

| 来源模块 | 模型二进制 | 说明 |
|---|---:|---|
| Native | 896 | 原版角色、头发、护甲与外观资源 |
| NavalDLC | 114 | War Sails 资产 |
| CalradiaKingdomExpansion | 33 | 罗多克/亚马逊护甲与外观模型 |
| MultipleFix | 13 | `head_xxfemale_a`、12 个扩展发型、`female_xxeyebrow_2` |
| **合计** | **1,056** | `public/assets/v4/models/*.bin` |

- 总计 **4,497,306 个顶点、5,990,341 个三角面、1,309 个 submesh**，二进制总计 **238,578,744 bytes（约227 MiB）**。
- 其中 **23** 个模型带可动 morph；头部核心模型 `head_xxfemale_a` 含 101 个 morph target，FaceGen 使用其中63个 deform 键的映射。
- 生产二进制格式 `CW3M`（magic 0x4d325743）：索引/三角形、法线、UV、多个 submesh 与 morph delta；索引拆在 `models/*.bin`，元数据在 `models.json`。
- 后续版本若新增 Mod：重新执行资产提取、转换与 `catalog` 合并，再重建 `models.json`；**当前不是运行时自动扫描游戏安装**。

## 3. 护甲与物品目录

`public/assets/v4/catalog.json`：

| 类别 | 数量 |
|---|---:|
| 全部物品定义 `items` | 1,903 |
| 护甲定义 `armor` | **1,300** |
| 其它制作/非护甲 `craftedItems` | 562 |
| 外观/人物项 `appearanceItems` | 328 |
| Skin 定义 | 10 |
| 模型二进制 | 1,056 |
| metamesh / material / texture 引用 | 1,084 / 680 / 2,005 |

护甲按来源模块：

| 模块 | 护甲定义 |
|---|---:|
| Native | 509 |
| SandBoxCore | 668 |
| NavalDLC | 90 |
| CalradiaKingdomExpansion | 33 |
| **合计** | **1,300** |

六展示槽（头部 `head` / 披风 `cape` / 肩部 `shoulder` / 身体 `body` / 手部 `hands` / 腿部 `legs`）计数：

| 头部 | 披风 | 肩部 | 身体 | 手部 | 腿部 |
|---:|---:|---:|---:|---:|---:|
| 492 | 172 | 172 | 478 | 78 | 80 |

- 游戏原生护甲槽是 **5** 个（head / cape / body / hands / legs）；「肩部」是披风槽的展示别名，两者引用同一集合；同件物品可能因多个兼容槽被多列。合计 6 展示分类 1,472 槽条目 > 1,300 件，是多槽归类所致，不是重复新增资产。
- 物品中文名优先取本机中文本地化，缺失时回退原文/英文；筛选来源按 `moduleKind` 区分原版与 Mod。
- 18 套 `starterOutfits` 是项目代码根据真实护甲 ID/兼容槽生成的搭配（每套 5 件），不是游戏官方预设；推荐性别/体型也是项目元数据。`recommendedGender` 只指导切换模型，不强制性别。

## 4. 纹理与 PBR

`public/assets/v4/textures_v4.json._coverage`：

| 指标 | 值 |
|---|---:|
| 所需唯一茎名 | 1,529 |
| 已转换文件 `public/assets/v4/tex/*.webp` | 1,529 |
| 真实源纹理 | 1,523（99.608%） |
| fallback | 6 |
| 覆盖状态 | `complete: true`，`pending: []`，`missingArmorModelRefs` 为空 |

- 来源通道：TGA 提取 1,420、TPAC 103、fallback 6。
- 语义族：`d` 442、`n` 416、`s` 382、`other` 289（颜色蒙版/辅助通道等）；PBR 程序根据材质族映射到 albedo / normal / ORM / emission / hair flow 等，不把 `s` 当成固定意义的单一 ORM 文件。
- 贴图总计约 1,226,066,696 bytes；WebP 有损质量 90（fallback 无损），按真实 alpha 情况保留 RGBA；法线保留源 DirectX 绿色向下约定，由 Three.js 材质做翻绿，不重算。
- **3 张女头贴图** `head_female_x25_d`、`head_female_x4_n`、`head_female_x10_s` 在转换阶段竖翻并标记 `flipY:true`（含义是文件已翻，消费方不再翻）；2026-12-18 起 `pbrMaterials.ts` 已删掉旧的临时竖翻 override，全部 1,529 张贴图统一 `flipY=false` 消费。
- **6 个 fallback**（源在本机是只有元数据的占位、或原 XX 扩展模块未安装，无法得到像素）：

| 茎名 | 类型 | 原因摘要 | fallback |
|---|---|---|---|
| `body_teenmale_a_s` | s | TPAC 仅元数据，GTS 资产无此层像素 | 中性灰 |
| `female_peasant_cape_a_c` | c/other | TPAC 仅元数据；`_d` 无颜色层 | 中性灰 |
| `hairtexture_xxa` | d | MultipleFix 的 XX 扩展贴图是 517B 元数据 stub，源 XXexpandHairsAndSkin 未安装 | 中性灰 |
| `hairtexture_xxb` | d | 同上 | 中性灰 |
| `tuareg_a_n` | n | TPAC 仅元数据；实际材质引用的是 trunks_snowy_normalmap | 平面法线 |
| `tuareg_a_s` | s | TPAC 仅元数据，资产无此层像素 | 中性灰 |

- 细节与逐项原因保存在 `textures_v4.json._coverage.fallbackDetails`。

## 5. FaceGen 规格（`native_tabs.json`、`facegen-spec.json`）

- 1 个 race = human；10 个 skin/age 定义；每个有 63 个 deform key = 54 个通用脸部滑杆 + 4 个动态体型项（age/height/weight/build）+ 5 个隐藏/未显示项。不要简化为「只有58个参数」。
- 可见控件：**man 71 / woman 70**；两套各 71 个索引键，女性隐藏胡须项但保留该索引。
- 页签：Body 8 / Face 15 / Eyes 16 / Nose 12 / Mouth 15 / Hair 3 / Taint 2（女性 Hair 2，胡须隐藏）。
- 选项（含 Mod/DLC 扩展）：

| 组 | 男性 | 女性 |
|---|---:|---:|
| 发型 hair | 32 | 36 |
| 眉毛 eyebrow | 10 | 1 |
| 胡须 beard | 45 | 1（隐藏保留） |
| 战纹 tattoo | 41 | 54 |

- 色板：皮肤 24、头发 32、战纹 20、眼睛 20；脸纹 skinType 4/8，牙齿 6/5，声线 7/5。
- 真实缩略图：男发型 32、胡须 45、战纹 41；女发型 25、胡须 1、战纹 44；眉毛没有独立缩略图列表（`thumbnailsAvailable.eyebrow=0`），但真实网格由 `male_eyebrow_*` / `female_eyebrow_2` 提供。
- **21 项缺真实缩略图**：女发型 index 25..35（11 项）+ 女战纹 index 44..53（10 项）。它们仍是可选的合法选项，UI 用暗色占位；不是缺模型/缺索引。详见 `native_tabs.json.missingAssets`。
- 滤器字段与有效范围遵循原生31-bit语义；编解码与量化说明见根 README 和 `research/facegen/`。

## 6. 原版 UI 切图

`public/assets/ui/native/` 共 **319 文件（约2.6 MiB）**，来源为游戏安装包的 UI 图集/原生 prefab：

| 子目录 | 文件数 | 内容 |
|---|---:|---|
| `panel/` | 23 | 整块石质面板、底部完成/返回按钮、人物预览卡、性别/声音等原件 |
| `slider/` | 5 | 原版滑条床、填充、滑钮、发光滑钮、滑块 |
| `tabs/` | 21 | 7 类页签 × 3 态图标 |
| `thumbs/` | 189 | 原生发型/胡须/战纹/眼睛/脸纹等灰白缩略图 |
| `swatches/` | 76 | 肤色、发色、瞳色、战纹色等 |
| `tooltip/` | 1 | 原版提示框 |
| `ui/` | 3 | 其它原版小控件 |
| `fonts/` | 1 | 界面字体资源（项目同时打包 Noto Serif SC 字体） |

- 原版七页签 UI 使用完整图集与 prefab 布局；不是 V1–V3 的手工裁切、也不是把游戏截图直接当背景蒙层。
- 自研 UI（衣橱抽屉、顶部 HUD、装备搭配卡、导出弹窗）使用独立 CSS/切图；`public/assets/ui/mod-amazonian-gallery.webp` 是 CKE 原画横幅，`public/assets/ui/mod-amazonian-oval.webp` 是相关资料图。
- HDRI：`public/assets/env/studio_wardrobe.hdr` 为本地构建时生成的中性暗调摄影棚环境，供 PMREM/IBL 使用，不冒充原版环境。

## 7. 提取/构建管线索引

| 阶段 | 位置 | 说明 |
|---|---|---|
| 游戏 TPAC/材质/模型抽取 | `tools/`、`_scratch/bannerlord-assets/`、`research/catalog/`、`research/rig/` | 从本机安装枚举 asset/meta，TPAC→DAE/GLB研究，CG3M/CW3M 二进制 |
| 全量纹理转换 | `research/render/`、`tools/` 中纹理转换脚本 | Atex/GTS 解码、PBR语义映射、翻转、WebP 与覆盖清单 |
| 资产目录 | `catalog.json` 生成脚本（`tools/` / `research/catalog/`） | 合并各模块物品 XML、模块来源、槽位、中文名、模型映射 |
| FaceGen 规格 | `research/facegen/` | 从原生 oracle 提取 tabs/options/色板/权重、验证 codec |
| 原版 UI 重建 | `research/ui/native_v4/`、`research/ui/integration/` | 原版 prefab 布局、图集切分、字体、交互 | 
| 浏览器消费者 | `src/core/v4/`、`src/ui/native/`、`src/ui/wardrobe/`、`src/mainV4.ts` | CW3M 加载、morph、PBR、UI、导出/导入 |

- 研究子报告：`research/catalog/REPORT.md`、`research/facegen/README.md`、`research/render/PRODUCTION_V4.md`（§7 生产验收）、`research/rig/integration/README.md`、`research/ui/native_v4/README.md`、`research/ui/integration/README.md`。
- 现有 `dist/` 仅为对应 `src/` 的代码构建输出，不含资产；重新转换资产后需重建资源包，修改代码后重新运行 `npm run build`。

## 8. 更新流程与风险

1. 换游戏/Mod 版本：先把新安装的 Modules 与旧快照区分；重新跑目录审计（`research/catalog`），核对 armor/module 数、模型 guid、名称、依赖视觉模型，不手工挑几个物品。
2. 重新提取模型/纹理，核对 `textures_v4.json._coverage.complete == true` 与 `fallbackCount`；新增 fallback 要写原因，不能让缺图静默变成黑图。
3. 若原生版本不是 1.5.7：重新生成 FaceGen oracle 并跑 codec 全量对拍；不要沿用旧位布局。
4. 更新 UI 图集后重跑 DOM/截图回归，注意原版字体/布局尺寸差异。
5. 跑 `npm run check`、`npm run build`、`npm run packs:build`；在全新目录安装并验证三模式（无包 / 仅捏脸包 / 两包），检查 `e2e/v4-pack-qa.json` 的 `assertions` 与 `failures`；如修改 FaceGen 交互再跑 `e2e/v4-qa-prod`。

**版权/授权**：所有游戏与 Mod 资产归其各自作者/发行商所有。本地离线研究使用可以，公开仓库请勿提交 `release/*.zip`、`public/assets`、`public/packs` 以及带有原始资产的截图；代码/文档可以单独按项目约定分发。Mod 资产更新后请遵守对应 Mod 的许可。

## 9. 本版未包含

- 不是存档修改器；不含直接写入游戏存档/调用游戏进程的桥接（见 README 的「边界」）。
- 不渲染 3D 武器、马匹、盾牌/箭袋等非护甲槽物品；catalog 仍保留它们用于覆盖审计。
- 不渲染动态布料/骨骼动画；战纹贴图投射、皮肤类型/牙齿贴图实时变体尚未接入 PBR 预览（它们可保存并写入导出的完整方案/静态码）。
- 不自动读取任意游戏安装或动态安装 Mod；当前为本机快照。
