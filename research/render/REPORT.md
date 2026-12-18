# calradia-wardrobe · 原版材质与皮肤渲染研究报告

> 范围：仅研究/试点。**未修改生产 `src/`、`public/`、`dist/`**；全部产物在 `research/render/` 与 `_scratch/render-pbr/`。
> 环境：Bannerlord **1.5.7**（`D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord`），Three.js **0.187**，Vite dev，Windows。调研日期 2026-12-17。
> 可集成入口见 [`INTEGRATION.md`](./INTEGRATION.md)；源码在 [`poc/src/`](./poc/src/)；截图在 [`screenshots/`](./screenshots/)。

---

## 0. 结论摘要（TL;DR）

1. **原版皮肤不是"只有 albedo"。** `head_female_a / head_male_a / body_female_a / body_male_a` 都由 **`faceshader_high`** 渲染，带 **albedo(d) + old-albedo(old_d) + tangent normal(n, BC5) + old-normal(old_n) + `_s`** 五组贴图。`_s` 是 **R=specular、G=gloss、B=ambient-occlusion** 三通道打包（A=1），**不是金属度贴图**。原版还有 `use_specular / use_detailnormalmap`、`specularCoef / glossCoef`、mesh 颜色因子与 oldness（衰老）混合。
2. **真实分辨率（TPAC 元数据 + 解包实测一致）**：
   - `head_female_a`：albedo **2048²** DXT1、normal **2048²** BC5、`_s` **4096²** DXT5、`old_d/old_n` **4096²**；`head_male_a`：d/n/s/old_d/old_n 全 **2048²**；`body_female_a_d` **4096²**、`body_male_a_d` **4096²**、`body_male_a_n` **4096²**（女性 body n=2048²）；`body_*_s` 为 2048²。
   - 眼球 `eye_a_d` 512²，`eye_a_h / eye_a_n / eye_a_n2 / eye_a_s` 256²（五槽全存）；嘴 `mouth_a_*` 1024²；发 `female_hair / male_hair` 2048² BC7，`beards_c_d` 2048² BC7，`hair_shift` 512²；睫毛 256²。
   - 护甲 `empire_plate_armor_{d,n,s}` 2048² + `_c` mask 512²；`empire_crown_{d,n,s}` 2048²；`vlandia_chainmail_a_{d,n,s}` 2048² + `_c` 512²。
3. **现有 v2 管线遗漏**：`tools/asset-pipeline/convert_to_web.py` 只导出 DAE diffuse（`TEX_MAX=1024`、WebP q88、`NO_ALPHA` 硬编码），没有 n / s / c / 眼球高度与第二法线 / hair_shift；runtime `character.ts` 用固定 `roughness≈0.45~0.71` 的 `MeshStandardMaterial`，所以既没有法线起伏、毛孔/发丝高光，也没有 AO、SSS 与 IBL。`manifest v2` 只有 `{map,color}`，v3 `models.json` 的 8 个 `faceshader_high` 与 2 个 `eyeshader` 材质目前也只列了 `d`（需补齐）。
4. **POC 已实测跑通**（独立端口 `http://127.0.0.1:5199`，未占用/改动生产服务）：自写的皮肤/标准PBR/眼/发/胡须/护甲材质通过 `research/render/poc/src/materials.ts` 实现；对比旧管线截图见 §5。
   - 旧 vs 新（视口 1104×900 MAE）：女头 **6.17**、女眼 **18.63**、女半身 **3.03**、男头 **6.63**、甲半身 **9.67**、甲/冠头 **11.43**；SSS 开关 **1.25**（p99=22，9.64% 像素变化>4/255）；IBL 开关 **19.38**（34.59% 像素变化>4）。
   - 多轮 Chromium（ego browser）截图，最终一轮 14 张主 POC + 3 张适配器页：**3 个 WebGL 程序 `progErr=[]`，控制台 error/warning=0**，最终截图记录见 `evidence/final-capture-log.json`。
5. **v3 适配已做自测并验证**：`src/adapter.ts` 的 `WardrobeMaterialLibrary` 已**直接读取真实 `/public/assets/v3/models.json`**、用其材质名/着色器/参数/alphaTest 建材质，在 staging 原始通道上成功渲染女头、男头胡须、帝国胸甲+王冠（截图 `screenshots/adapter-*.png`，0 console 问题）。
   - 注意：v3 的 model `.bin` 不是旧 CW2M（`bad CW2M header 1295210307/3`），适配器不解析几何，自测回落到 v2 几何；生产集成时几何由主项目的 v3 loader 提供。
   - v3 `public/assets/v3/tex/` 当时尚未生成，自测用 `staging/v3tex/` 的原始文件名别名；**正式管线应直接按 manifest `maps` 的 stem 命名贴图**。

---

## 1. 调研方法与可复现工具

| 步骤 | 工具 | 说明 |
|---|---|---|
| 读材质定义 | 自写 `.NET 8` **MatProbe**（`research/render/scripts/MatProbe/`，基于 `_scratch/bannerlord-assets` 的 TpacTool.Lib/IO） | dump：GUID、shader GUID/名称、blend、alphaTest、shaderMaterialFlags、material flags、vertexFlags、`ExtraMaterialSettings`、mesh 参数、每槽 GUID/名称/尺寸/格式/mips/isPixelData。输出证据：`evidence/mats-headbody.txt`、`mats-eyemouth.txt`、`mats-armor.txt`。 |
| 读 shader 源 | 游戏 `Modules/Native/Shaders/Sources/*.rs/.rsh` | `faceshader_high.rs`、`Face.rsh`、`forward_face_functions.rsh`、`hair_shader_aniso.rs`、`hair_functions.rsh`、`eyeshader.rs`、`eye.rsh`、`pbr_shading.rs`、`pbr_metallic.rs`、`standart.rsh`、`shared_pixel_functions.rsh`。 |
| 解虚拟贴图 | `GraniteTextureReader` 修复版 CLI + `textures_gt/` + `export_raw/` | 头/身/口/甲 TGA 来自 Granite `.gts` 层；眼、眉、睫毛、hair_shift、hair_spec_mask 等 `isPixelData=True` 贴图从 TPAC 像素导出（PNG/DDS）。 |
| 通道取证 | `research/render/scripts/analyze_channels.py`、`build_staging.py`、`make_studio_hdr.py` | 逐通道统计、contact sheet（`evidence/channels/`）、重排 ORM、复制/转换 staging、生成 HDR 环境。 |
| 浏览器验证 | `ego-browser` + `_scratch/render-pbr/ego/round-01..10.mjs` | 独立 Vite 端口 5199；每轮收集 console/exception、WebGL program error、renderer.info、截图。 |

**为什么用 `_s` TGA 而不是 TPAC export 的 PNG**：头/身/甲的大贴图 `px=False` 属于 Granite 虚拟纹理；`MatProbe exporttex` 只能导像素内嵌数据。`textures_gt/` 是已解码 TGA 缓存，`_scratch/render-pbr/gt_extra/` 补提了缺失的 old 层、fat/young 法线等；个别 Granite 资产读取结尾报错但已完整落盘，已逐张用 PIL 验证尺寸可读。`mouth_a_s` 未能由 Granite 直接取得（报 `Specified method is not supported`，输出只有 d/n），staging 里用 1×1 原始 spec 常量 `(0.12, 0.55, 0.90)` 安全降级，并在 v3tex 里保留同名占位；**需要原版嘴部 gloss 时应另从 TPAC 解 `mouth_a_s`（属 `px=False`，需 VT 读取路径）**。

---

## 2. 原版材质事实

### 2.1 Shader 与槽位映射（来自源码 texture 声明）

| shader（GUID） | 槽位 |
|---|---|
| `faceshader_high`（`8c88213c-ee55-491f-8523-1ebd5439bea6`） | 0 DiffuseMap、1 DiffuseOldMap、2 NormalMap、3 NormalOldMap、4 SpecularMap、6 Heightmap、7–9 Decal*、10 TattooDiffuseMap、11 TattooNormalMap |
| `pbr_shading`（`cea0b671-384f-4211-a1a6-48a29a083c8f`）/ `pbr_metallic` | 0 DiffuseMap、1 Diffuse2Map（**在 pbr_shading 中是调色 mask `_c`**；pbr_metallic 中似为第二反照率）、2 NormalMap、3 DetailNormalMap、4 SpecularMap、6 Heightmap、7–9 Decal*、10 TableauMaskMap |
| `hair_shader_aniso`（`a578e7cc-6f80-48a1-9df3-56e7bfa419b4`） | 0 DiffuseMap、1 HairShiftandNoiseMap（`hair_shift`）、4 spec mask（仅部分胡须有 `hair_spec_mask`） |
| `eyeshader`（`71740d5e-4c77-4262-a206-fc040d2cbdcb`） | 0 DiffuseMap、1 ParallaxDepthMap（`_h`）、2 HullNormalMap（`_n`）、3 IrisNormalMap（`_n2`）、4 SpecularMap、6 Heightmap |
| `pbr_face`（lod 用） | 同 faceshader 槽位，但贴图换成低模/different spec |

所有人物材质 `meshVectorArgument=(0,0,0,0)`，mesh factor 颜色乘子 `(1,1,1,1)`、alpha 乘子 `(1,1,1,1)`；`normalmapPower=1`（除非特别注明）、`aoCoef=1`、`parallaxAmount=0`。

### 2.2 头 / 身关键材质（完整 dump 见 `evidence/mats-headbody.txt`）

| 材质（GUID 前缀） | shader | alphaTest / flags | tex0 d | tex1 old_d | tex2 n | tex3 old_n | tex4 s | 其他参数 |
|---|---|---|---|---|---|---|---|---|
| **head_female_a** `d0306e4e…` | faceshader_high | 0；`use_specular,use_detailnormalmap`；vertex `bumpmap,skinning,doubleuv` | head_female_a_d **2048² DXT1** | head_female_a_old_d **4096² DXT1** | head_female_a_n **2048² BC5** | head_female_a_old_n **4096² DXT5** | head_female_a_s **4096² DXT5** | spec=1 gloss=1；另有 tex10 default_albedo 4²、tex11 default_normal 16² |
| **head_male_a** `7cb3dcb3…` | faceshader_high | 同上；vertex `bumpmap,skinning` | head_male_a_d **2048² DXT1** | head_male_a_old_d **2048² DXT1** | head_male_a_n **2048² BC5** | head_male_b_old_n **2048² BC5** | head_male_a_s **2048² DXT1** | **spec=1.22 gloss=0.94** |
| **body_female_a** `a7da50b3…` | faceshader_high | 0；`use_specular,use_detailnormalmap`；`bumpmap,skinning` | body_female_a_d **4096² DXT1**（tex1=同 d） | =tex0 | body_female_a_n **2048² BC5** | body_female_a_fat_n **2048² BC5** | body_female_a_s **2048² DXT1** | spec=1 gloss=1 |
| **body_male_a** `f9ee47bc…` | faceshader_high | 0；同上 | body_male_a_d **4096² DXT1** | =tex0 | body_male_a_n **4096² BC5** | body_male_a_young_n **4096² BC5** | body_male_a_s **2048² DXT1** | **spec=1.22 gloss=0.94** |
| head_female_a.lod `52ed3ab0…` | pbr_face | 0；spec=0.05 gloss=1.1 | head_female_lod 2048² | old_d 4096² | n 2048² | old_n 4096² | **head_female_e_s 2048² DXT5** | body/hands 同理另有 body_male_a_lod 等；移动端/远景可忽略 |

> 说明：女头旧年龄段 `old_d/old_n` 为 4K，男头旧年龄段 2K；女身无独立 fat_n 之外的 old 法线是 `body_female_a_fat_n`，男身是 `body_male_a_young_n`，**当前 faceshader 按 `oldness = saturate(1 - g_mesh_factor2_color.a)` 在 新/旧（或胖/瘦）之间 lerp**。各材质 oldness 默认 0（非老态）。
> `head_x_d 4096² BC7 / head_x_n 4096² BC5 / head_x_s 512²` 另有一套 4K 头（`head_x`），未在本次试点范围；同理 `mouth_kid_*`、`beard_skin` 等可按同一规则扩展。

### 2.3 眼 / 口 / 眉 / 睫毛 / 发 / 胡须（`evidence/mats-eyemouth.txt`、`mats-headbody.txt`）

| 材质 | shader | alphaTest | 槽位（全部为 `px=True` 像素数据，除注明） |
|---|---|---|---|
| **eye_mat** `483bdd43…` | eyeshader | 0；`use_specular`；vertex `bumpmap,skinning,skinning_precise` | tex0 eye_a_d **512² DXT5**；tex1 eye_a_h **256² BC4**（高度/视差）；tex2 eye_a_n **256² DXT5**；tex3 eye_a_n2 **256² BC7**（虹膜/次级）；tex4 eye_a_s **256² DXT1** |
| **mouth_mat** `9dbe88e9…` | pbr_shading | 0.039；`use_specular` | tex0 mouth_a_d **1024² BC7**；tex2 mouth_a_n 1024² DXT5；tex4 mouth_a_s 1024² DXT5（Granite 读取受限，见 §1） |
| **eyelashes_mat** `e1fb22c2…` | hair_shader_aniso | **0.5882353**；`use_aniso…`；spec=0 gloss=0 | tex0 female_eyelashes 256² DXT3（alpha 剪裁） |
| **eyebrow_mat** `aea6a6ee…` | hair_shader_aniso | **0.59**；`alpha_test`，two_sided, dont_cast_shadow, disable_streaming, multi_pass_alpha | tex0 eyebrows **1024² DXT5**；tex1 hair_shift 512² BC7；tex2 eyebrows_n 1024²；tex4 eyebrows_s 1024² |
| **female_hair_mat** `62e899be…` | hair_shader_aniso | **0.098039225**；`alpha_test,ignore_cloth_normals`，two_sided… | tex0 female_hair **2048² BC7**；tex1 hair_shift **512² BC7**；spec=0.7 gloss=0.9 |
| **male_hair_mat** `6df2d424…` | hair_shader_aniso | **0.761**；`alpha_test` | tex0 male_hair **2048² BC7**；tex1 hair_shift；spec=0.7 gloss=0.9 |
| **beards_c** `361a1b58…` | hair_shader_aniso | **0.74509805**；`alpha_test`；two_sided, multi_pass_alpha, needs_forward_rendering | tex0 beards_c_d **2048² BC7**；tex1 hair_shift；tex4 hair_spec_mask **512² DXT1**；spec=1 gloss=1 |
| beards_d…i / beard_skin / hair_male_b | hair_shader_aniso | 0 / 0.627451 / 0.745… | 所有 beards_d..i 有 beards_X_d 512–1024² + hair_shift；**仅 beards_c 查到 tex4 hair_spec_mask**；beard_skin/hair_male_b tex0 hair_male_b_d 1024² DXT5 |

**关键**：v2 `convert_to_web` 对发/胡须只留 albedo，丢掉了 `hair_shift`；对眼只留 albedo（`eye_a_d` 是灰阶虹膜图 + alpha 遮罩，不是成品眼色）；对肤色/眉毛/胡须颜色靠 UV mask 染色（见 §3）。

### 2.4 护甲样例（`evidence/mats-armor.txt`，全部 `pbr_shading`）

| 材质（GUID） | flags / extra | 槽位 |
|---|---|---|
| **empire_plate_armor** `f5ea2818…` | `use_specular`；spec=1 gloss=1 ao=1 | tex0 empire_plate_armor_d **2048² DXT1**；tex1 **empire_plate_armor_c 512² DXT1**；tex2 _n **2048² BC5**；tex4 _s **2048² DXT1** |
| **empire_crown** `89ddcfe8…` | `use_specular,do_not_use_alpha` | tex0 empire_crown_d 2048² DXT1；tex2 _n 2048² BC5；tex4 _s 2048² DXT1 |
| vlandia_chainmail_a | `pbr_metallic`（另一套标准金属工作流） | tex0 _d 2048² DXT1；tex1 _c 512² BC7；tex2 _n 2048² BC5；tex4 _s 2048² DXT1 |
| battania_leather_boots_a | `pbr_shading` | _d 1024² BC7、_n 1024² BC5、_s 512² DXT1 |

`pbr_shading` 的 `_c`（RGB）是**调色 mask**：`shared_pixel_functions.rsh` 用 `mask.r` 在双色间选择、`mask.g` 控制第二颜色区域（源码有 `use_double_colormap_with_mask_texture` 标志）。POC 里用 `mask.r`/`mask.g` 与 `maskColorR/maskColorG`（默认红 `#7d2420`、金 `#b08d55`）做近似双色染色，实际实现为乘法叠加：`albedo *= mix(1, maskColorR, sqrt(saturate(mask.r))) * mix(1, maskColorG, sqrt(saturate(mask.g)))`（见 §3.5；多数帝国甲片为红/金双色，效果见 `screenshots/compare-armor-bust.jpg`）。**精确的 double-colormap 次序仍需对照 `pbr_shading.rs` 核对**；无 mask 的甲（如王冠）保持原 albedo。

### 2.5 `_s` 通道语义（实测 + 源码）

- `standart.rsh::compute_specularity`：`specularity_info = specular_sample.xy; specularity_info.x = saturate(specularity_info.x * g_specular_coef); specularity_info.y = saturate(specularity_info.y * g_gloss_coef);`（**先 gloss/spec 乘子，后使用**）。→ **R=specular strength、G=gloss、B=AO**；`calculate_ao_*` 使用 `specular_sample.z` 作为 occlusion。`format` 在 TPAC 元数据中为 DXT1/DXT5/BC7 不等，但数据语义一致。
- 通道统计（0..1，PIL 直接读 TGA，TGA 上下方向与 Web 上传一致，只影响显示方向不影响统计；完整在 `_scratch/render-pbr/analysis/stats.txt`）：
  - `head_female_a_s` 4096²：R mean .319(std .084) / G mean .365(std .113) / B mean .833(std .164) — B 在眼窝/鼻翼/耳廓处明显变暗=接触 AO；G 有发丝/眉/唇纹的细颗粒。
  - `head_male_a_s` 2048²：R .467 / G .476 / B .899（std .101），胡茬区域 G 明显变暗。
  - `body_female_a_s` 2048²：R .379 / G .466 / B .830。`body_male_a_s`：R .684?（胸毛/肤质高光变化，G 在胸毛区下降，B 整体 .9+）。
  - `eye_a_s` 256²：R 全黑（0）；G 白底、虹膜区变暗（gloss 低=rough 高）；B 虹膜/瞳孔附近形状（AO）。→ 眼球 `F0` 不应按金属/高反材质，眼球高光来自 GGX 的 `.04 + spec`。
  - `eyebrows_s` 1024²、`hair_spec_mask` 512²：同上打包规范。
- **法线**：`_n` 文件为两通道 BC5 解出的 RG（B 常为 1.0，见 stats：`head_female_a_n` R mean .499 / G .497 / B 1.000），`xy=(rg*2-1)*normalmapPower`，`z=sqrt(1-saturate(dot(xy,xy)))` —— 在 Three.js 里直接把贴图设为 NoColorSpace，`normalScale.y` 取 **-1**（DirectX 绿通道方向）与游戏 TBN 方向一致（POC 中 `normalScaleY:-1` 经截图对比法线凹凸方向正确）。**老法线**（old_n）与当前法线用 `mix(n, old_n, oldness)` 混合，当前 oldness=0；POC 已实现 uniform oldness（见 §3）。
- **为何不用 metallic 工作流**：`USE_METALLIC_WORKFLOW` 在 1.5.7 全部 shader 源码中未被定义（grep 无命中）；只有 `pbr_metallic` 专用材质用另一套构造。对 `pbr_shading` / `faceshader_high`，游戏是非金属 specular-glossness 工作流，`metalness` 应保持 0。**vlandia_chainmail 走 `pbr_metallic`，本次只提取没在 POC 渲染；`createStandardPbrMaterial({metallic:true})` 已含金属分支（见 §3.5），接入时按该分支验证。**

### 2.6 分辨率清单（4K / 2K / 1K）

- **4K**：`head_female_a_old_d`、`head_female_a_old_n`、`head_female_a_s`（均 4096²）、`body_female_a_d`、`body_male_a_d`、`body_male_a_n`、`body_male_a_young_n`（4096²）、`head_x_d/n`。
- **2K**：`head_female_a_d/n`、`head_male_a_d/n/s/old_d`、`head_male_b_old_n`、`body_female_a_n/fat_n/s`、`body_male_a_s`、`female_hair`、`male_hair`、`beards_c_d`、`eye` 无（≤512）、`mouth` 1K、`empire_plate_armor_*` 2K、`empire_crown_*` 2K、`vlandia_chainmail_a_*` 2K、大部分成人服装/甲 2K（`empire_crown_feathers_*` 1K）。
- **≤1K**：眼全部（d 512、其余 256）、睫毛 256、hair_shift 512、hair_spec_mask 512、eyebrows 1K、battania 靴 1K、嘴 1K。

### 2.7 现有管线遗漏清单 vs v2（`tools/asset-pipeline/convert_to_web.py`、`src/core/character.ts`、`src/core/assetLoader.ts`）

| 项目 | v2 现状 | 影响 / 原版事实 |
|---|---|---|
| 贴图槽位 | 仅 DAE diffuse | 丢 n/s/old/h/n2/mask/shift；没有 AO、粗糙度、法线、透射 |
| 尺寸 | `TEX_MAX=1024` 下采样 WebP q88 | 4K albedo → 1K；4K `_s` 缩到 1K 会抹掉毛孔级 gloss 细节；原版女头 spec 4K、男体 n 4K |
| 色彩空间 | albedo 走 sRGB，其余没有 | `_s`/n 必须 NoColorSpace 线性采样 |
| 皮肤材质 | `MeshStandardMaterial{ map, color: skinHex(lighten .14/.16), roughness .45(female)/.6(male), metalness 0 }` | 无 gloss→rough 映射、无 spec F0、无 SSS/sheen/透光、无 old-age、无法线 |
| 眼睛 | 把 1024 压缩的 grey `eye_a_d` 画到 canvas 上做径向虹膜染色，无高度/法线/高光 | 原版 5 通道：视差 + 双法线 + 着色眼神光；v3 eye_mat 只剩 d 无法出效果 |
| 头发/胡须 | alphaTest .36 硬编码、roughness .64、颜色 tint 单一；未用 hair_shift | 原版 double anisotropic lobe（shift 采样 uv*.2 与 uv*7）+ 0.2 wrap diffuse + scatter；各材质 alphaTest 不同（发 0.098 / 男发 .761 / 胡须 .745 / 眉 .59 / 睫毛 .588） |
| 嘴 | 当普通标准材质 lip 染色 | 原版是 pbr_shading + alphaTest .039 + real spec/normal；POC 已按此处理 |
| 甲 | 仅 albedo + 伪 roughness/metal；`_c` mask 未用 | 原版 plate 是红/金 mask 双色 + 2K n/s；金属光泽缺失 |
| 环境 | 单一环境/半球光 | 无 PMREM，无 studio HDR；POC 新增 1024×512 本地 HDR + PMREM |
| 材质参数 | 硬编码 | 原版每材质 `specularCoef/glossCoef/aoCoef/normalmapPower`；v3 manifest 已有 `extra` 字段 |

---

## 3. 浏览器端忠实渲染设计

### 3.1 `_s` → Three PBR 转换公式

**原始语义（`rawSpecular` 模式，v3 / staging 直接使用）**：
```
specRaw = clamp(orm.r * specularCoef, 0, 1)
gloss   = clamp(orm.g * glossCoef,     0, 1)
ao      = clamp(orm.b * aoCoef,        0, 1)
spec2   = specRaw * specRaw
rough   = clamp(1.0 - gloss, 0.045, 1.0)      // skin 分支下限 0.06；eye 下限 0.03
F0      = mix(vec3(0.04), albedo / max(albedo.r,albedo.g,albedo.b,0.0001), spec2)   // 游戏 construct_specular_color 非金属分支（x 先平方）
glossTerm = saturate((1.0 - rough) * 10.0)
F       = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - VdotH, 5.0)            // 游戏 compute_lighting 非金属
D       = cwc_ggx(NdotH, rough) [alpha=rough^2] ;  G = cwc_smith(ndl, NdotV, rough) [k=alpha*0.5]
diffuse = albedo/PI * saturate(1.0 - 1.5 * spec2) * ndl
direct += (diffuse + D*G*F/(4*PI) * glossTerm * ndl) * lightColor * intensity
ambient  = irradiance*albedo*(1.0 - spec2)/PI + specIBL*ao ;  ambient *= mix(1.0, ao, 0.85)
```
- 注：`spec2 = specRaw²` 对应游戏 `specularity_info.x *= specularity_info.x`（`standart.rsh::compute_specularity`）；`F` 的掠射端使用 `max(1-rough, F0)`。POC 未加 game 里额外的 `specular_occlusion` / sun shadow mask；`ao` 只乘到环境/间接光项。以上为 `materials.ts` 实际实现（README 早稿中的 `(1-0.9*specRaw)` 近似已被替换为 `saturate(1-1.5*spec2)`）。
- **gloss→roughness 直接 `1-gloss`** 并非任意选择：游戏 `construct_specular_power = exp2(10*gloss)`、`alpha = (1-gloss)^2` 与 Three `MeshStandardMaterial` 的 GGX perceptual roughness 映射同为 `rough=1-gloss`；POC 用 `rough^2` 的 alpha 与 Three `BRDF_GGX` 一致。
- **已打包 ORM 模式（POC staging 的 `*.orm.webp`，R=AO,G=rough,B=specRaw）**：`rough=orm.g; specRaw=orm.b; ao=orm.r; gloss=1-rough`。v3 直接接原始 `_s` 时用 `rawSpecular:true`（`adapter.ts` 已默认这样做）。**两套通道顺序不能混用**。
- 法线：在片元内解压后 `xy *= uNormalStrength; xy.y *= uNormalScaleY; z = sqrt(1-min(dot(xy,xy),0.98))`（默认 strength=1，`NORMAL_SCALE_Y=-1`）。±Y 方向已实测：-1 正确显示鼻梁/眼窝/唇纹，+1 则凹凸显反（`r6-new-female-head-ny1.png`）。
- 金属工作流（`pbr_metallic`）：`createStandardPbrMaterial(...,{metallic:true})` **已实现金属分支**（见 §3.5；adapter 对 `classifyMaterial()==='metallic'` 的材质自动传入）；POC 的三个预设未包含 chainmail，故该分支只通过类型/编译，未做视觉验收，建议接入 v3 后单独回归。

### 3.2 皮肤（`createSkinMaterial` in `poc/src/materials.ts`）

游戏依据：`faceshader_high` + `forward_face_functions.rsh`。

- **预积分 SSS LUT**：`createSkinLut(128, 64)`（`materials.ts:39-74`）生成 `Uint8Array(128*64*4)` 的 `DataTexture(RGBAFormat, UnsignedByteType)`（名称 `cw_skin_scattering_lut_128x64`，Linear/Linear 无 mip、Clamp、NoColorSpace、flipY=false，≈32 KB；**不是浮点纹理**）。列 `x∈[0,127] → ndl = -1 + 2x/127`；行 `y∈[0,63] → curvature = y/63`；三通道各自使用不同高斯半宽 `sigmaMax=[0.62, 0.36, 0.22]`（R 最宽→B 最窄，红光散射更宽）。每个 texel 用 N=96 点做角度卷积：`value = Σ max(0,cos(θ+φ)) · exp(-φ²/(2σ²))/(σ√(2π)) · dφ`，`θ=acos(ndl)`、`σ=0.022+curvature*sigmaMax[c]`、clamp[0,1] 后 ×255、A=255。片元（实际代码）：
  ```
  ndl = dot(Nw, L); NdotV = saturate(dot(Nw,V));
  curvature = saturate(length(fwidth(Nw)) * uCurvatureScale);      // 默认 24，相对屏幕导数
  diffTerm = mix(vec3(ndl), texture2D(uSkinLut, vec2(ndl*0.5+0.5, curvature)).rgb * 1.25, uSssEnabled);
  diff = albedo/PI * saturate(1.0 - 1.5*spec2) * diffTerm;
  spec = D*G*F/(4*PI) * saturate((1.0-rough)*10.0);
  direct += (diff + spec*ndl + trans) * lightColor * intensity;    // 均按 /π 能量
  ```
- **背光透射（薄处血色透光）**：`thin = 0.35+0.65*curvature`；`back = pow(saturate(dot(V, normalize(-L + Nw*0.35))),3.0)`；`trans = albedo * vec3(1.0,0.28,0.13) * back * thin * 2.2 * uSssStrength` 乘太阳色/强度（对应 `compute_transmittance` 的六高斯扩散剖面红光优先；游戏阈值为 `saturate(0.3+dot(L,-N))`，POC 用视觉可调项）。
- **掠射 sheen**（只加在间接/环境项，不是直接光）：`sheen = pow(1-saturate(NdotV),2.5)*0.11`；`ambient += albedo*vec3(1.0,0.40,0.22)*(0.05+sheen+0.07*pow(1-saturate(NdotV),2.0))*uSssEnabled*uSssStrength`。
- **环境光**：PMREM IBL（没有解析半球项）：`irradiance = textureLod(env,N,envMaxLod).rgb * PI * envIntensity`；`R = normalize(mix(reflect(-V,N), N, pow(rough,4.0)))`；`prefiltered = textureLod(env,R,envMaxLod*rough*(2.0-rough)).rgb * envIntensity`；`specIBL = prefiltered * envBRDF(F0,rough,NdotV)`；`ambient = irradiance*albedo*(1.0-spec2)/PI + specIBL*ao; ambient *= mix(1.0,ao,0.85)`。
- **旧态（old-age）**：uniforms `uOldness,uHaveOld,uOldMap,uOldNormalMap`；albedo/normal 按 oldness `mix`（对应 `calculate_albedo_face` 的 `oldness=1-mesh_factor2_color.a`）；adapter 已把 `old_d/old_n` 派生 stem 备好（`head_female_a_old_d` 等可直接喂）。
- **染色**：`uTint` = `wardrobeTint(skinHex, lighten)`，头 lighten .14、身 .16（与生产 `character.ts` 一致，保留用户调色入口）；`uLipTint` 只在嘴材质用。`uTint` 在 LINEAR 空间乘 albedo（原版 `tex_col.rgb *= g_mesh_factor_color.rgb` 同语义）。
- **开关**：`uSssEnabled (0/1)`、`uSssStrength` 默认 1.0；`sss=0` 时只剩 GGX+IBL，用于 A/B 验证。

### 3.3 眼睛（`createEyeMaterial`）

依据 `eye.rsh` + `eyeshader.rs`：

- 解析 **视差**：`uvw = ((vUv*2-1)*uZoom)*0.5-0.5`（uZoom 默认 1.2）；`h = texture(uHeight, uvw).r`；`eyeSpaceV = normalize(vec3(dot(Tw,V),dot(Bw,V),dot(Nw,V)))`（Tw/Bw/Nw = TBN 三轴）；`puv = uvw - eyeSpaceV.xy * h * uParallax`（uParallax 默认 0.125，即游戏 `parallax_texcoord = uv - eye_space_tangent.xy*h*0.125`）；albedo、主法线、虹膜法线都用 `puv` 采样，**ORM 用未偏移的 `uvw` 采样**；`baseAlb = texture(uAlbedo,puv)*uTint`（adapter 传白色，albedo 经 sRGB 解码）。
- **缩放与 REPEAT**：着色器里 `uvw = ((vUv*2-1)*1.2)*0.5 - 0.5`（游戏 `calculate_alpha_eye` 同式，相当于放大 1.2 并偏移，靠 `RepeatWrapping` 回绕）；贴图 `wrapS/T=RepeatWrapping`。**虹膜染色 mask 必须对 `fract(uvw)` 求径向距离**（uvw 中心是 -0.5 ≡ +0.5 模 1），这是实测发现的关键坑：用 `length(uvw-0.5)` 得不到染色，女眼会变灰。
- **染色**：`rr=length(fract(uvw)-0.5)`；`irisMask = smoothstep(0.060,0.080,rr) * (1.0 - smoothstep(0.140,0.160,rr)) * uIrisMix`（uIrisMix 默认 1；半径由 `eye_a_d` 实测：瞳孔 ~40px/512、虹膜外缘 ~85px/512）；`tinted = uIrisColor * (0.45 + lum(baseAlb)*6.0)`；`albedo = mix(baseAlb, mix(baseAlb*0.55, tinted, 0.88), irisMask)`，`lum=dot(rgb,(.2126,.7152,.0722))` 在 LINEAR 空间；`uIrisColor` 用 preset eyeHex（女 `#7398b6`→蓝、男 `#5f7a55`→绿，截图已验证）。生产 `makeEyeTexture` 的旧做法是全 albedo 弱染色+径向 mask；新做法保留原版巩膜血管纹理、只染虹膜。
- **双法线**：主法线从 `texture(uNormal,puv)` 取 `xy*2-1`，虹膜次级法线从 `texture(uIrisNormal,puv)` 取 `xy*2-1`；两者都执行 `xy*=uNormalStrength`（默认 1.0）、`xy.y*=uNormalScaleY`（-1）、clamp ±0.9，`z=sqrt(1-min(dot(xy,xy),0.985))`，再经 TBN 得到世界法线 `Nw`（主）/`Nw2`（次）。直射光：漫反射用 `Nw2` 的 N·L、高光用主法线 `Nw`；IBL：irradiance 沿 `Nw2` 取值、反射向量用 `Nw`。**没有 `uSecondaryIris` uniform**（旧稿已删除）。`eye_a_n2` 是 BC7（`export_raw/eye_a_n2.dds` 256² RGBA），用 DDS 那份而不是被 exporttex 写坏的 PNG。
- **表面高光**：`specRaw=orm.r`（实际全 0）、`gloss=orm.g`、`ao=orm.b`；`F0 = mix(vec3(0.04), vec3(1.0), specRaw)`（不平方）；`rough=clamp(1.0-orm.g, 0.03, 1.0)`；`spec = D*G*F/(4π)`（没有额外 2/π 因子）；`direct += (albedo/π*ndlDiff + spec*ndlSpec)*lightColor*intensity`；IBL：`irradiance*albedo/π + specIBL`。眼神光主要来自直接高光与 IBL 反射，截图里可看到角膜边缘与瞳孔亮斑。
- **不透明**：`calculate_alpha_eye` 原版强制 `alpha=1`，POC `transparent:false, depthWrite:true`；`eye_a_d` 的 A 通道均值仅 .104（是原版虹膜/瞳孔 alpha mask），不能当透明用（v2 `NO_ALPHA` 已正确处理丢弃 alpha）。
- Eye 材质 `uIrisColor` 由 `appearance.eyeHex` 提供，adapter 会在换眼色时 `material.dispose()` 重建（材质缓存 key 含 eyeHex）。

### 3.4 头发 / 胡须 / 眉毛 / 睫毛（`createHairMaterial`）

依据 `hair_shader_aniso.rs` + `hair_functions.rsh`：

- **Kajiya-Kay 双各向异性 lobe**（复刻 `calculate_anisotropic_specular`）：
  ```
  shiftRaw = texture(uShift, vUv*0.2).r;  tangentShift = shiftRaw*2-1;       // 低频切向偏移
  secondMask = texture(uShift, vUv*7.0).g;                                   // 高频第二高光 mask
  albedo = texture(uAlbedo, vUv).rgb * uTint;  alpha = tex.a; if(alpha<uAlphaCutoff) discard;
  p = pow(2.0, 10.0*uHairGloss);                                             // gloss .9 → p≈1024；不额外改指数
  fur = (uFurAxis < 0.5) ? Bw : Tw;                                         // 默认 bitangent（TBN[1]）
  lumTint = clamp(dot(uTint, vec3(.2126,.7152,.0722)), 0.0, 1.0);
  specCol = albedo*4.0*mix(3.0, 1.0, lumTint);
  scatterColor = mix(vec3(.992,.808,.518), normalize(albedo+1e-5), 0.5);
  H = normalize(L+V);
  warp = (2.0*secondMask-1.0)*(-0.2);
  T1 = normalize(fur + Nw*(warp + tangentShift*0.46));
  T2 = normalize(fur + Nw*(warp + tangentShift*0.511872));
  s1 = cwc_anisoTerm(T1,H,p*4.0*0.13)*5.8;   s2 = cwc_anisoTerm(T2,H,p*4.0*0.0153)*5.8;
  // cwc_anisoTerm(T,H,exp)=smoothstep(-1,0,dot(T,H))*pow(sqrt(max(1-dot(T,H)^2,0)),exp)
  spec = (specCol*s1 + specCol*s2*secondMask) * (uHairSpecCoef*0.05*uAnisoStrength);
  ndl = saturate(dot(N,L));  ndlWrapped = saturate((dot(N,L)+0.2)/1.2);
  scatterLight = clamp(scatterColor+vec3(ndl), 0.0, 1.0);
  direct += (albedo*scatterLight*ndlWrapped/PI + spec*(ndl/PI)) * lightColor * intensity;
  ambient = irradiance*albedo*(0.85/PI);                                     // irradiance = envLod(N)*PI*envIntensity
  R = reflect(-V, normalize(N + fur*0.35));
  prefiltered = textureLod(env, R, envMaxLod*(1.0-0.45*uHairGloss)*0.6).rgb*envIntensity;
  ambient += prefiltered*mix(vec3(1.0), albedo*3.0+0.15, 0.5)*uSheen*pow(1.0-saturate(NdotV),2.0);
  gl_FragColor = vec4(direct+ambient, alpha);
  ```
  注：以上是 `materials.ts:504-587` 实际实现；`uAnisoStrength` 默认 1、uSheen 默认 .10、uHairSpecCoef 默认 .7、uHairGloss 默认 .9、furAxis 默认 `'bitangent'`（取 Bw）；**没有** oldness `specColor` 混合 / `baseColorIntensity` / `spec1=lerp(lum,specColor,.5)`（旧稿已更正）；未实现 `vertex_color.g` 逐顶点各向同性因子（v3 顶点色可后续加）。
- **漫反射**：wrap diffuse `ndlWrapped=saturate((N·L+0.2)/1.2)`，`scatterLight=clamp(scatterColor+ndl,0,1)`，`diff = albedo*scatterLight*ndlWrapped/π`；直射项里 spec 也乘 `ndl/π`；环境 = `irradiance*albedo*0.85/π` + 沿 `normalize(N+fur*0.35)` 的 PMREM 反射乘 `mix(vec3(1),albedo*3+0.15,.5)*uSheen*pow(1-N·V,2)`。
- **染色**：发/眉/胡须 tint 用 `wardrobeTint(hairHex, .12)`（保留生产调色）；睫毛白 tint、gloss .01 / specCoef 0 / anisoStrength 0 / sheen .02，只做 alpha 剪裁与极弱 sheen。
- **alpha 测试**：每个材质用真实 `alphaTest`（发 .098 / 男发 .761 / 胡须 .745 / 眉 .59 / 睫毛 .588）；Three 材质 `transparent:false`、`side:DoubleSide`、`alphaToCoverage:true`（adapter 透传 material.alphaTest）。**不能继续硬编码 .36**。`uHairShiftMap` 缺省时取 1×1 `FALLBACK.neutralShift`（shader 不采样零向量）。
- `uHairShiftMap` 在 POC 由 `staging/v3tex/hair_shift.webp`（原始 RGB，NoColorSpace，Repeat）提供；adapter 直接从 stem `hair_shift` 加载。

### 3.5 标准 PBR / 护甲（`createStandardPbrMaterial`）

- `pbr_shading`（mouth、empire_plate_armor、empire_crown）：用与皮肤相同的 `rawSpecular` 分支（R=spec,G=gloss,B=AO；`rough=clamp(1-gloss,0.045,1)`），法线同 `normalScale=(1,-1)`，`if (albedoSample.a < uAlphaCutoff) discard; albedo=albedoSample.rgb*uTint;`。可选 `uMaskMap` + `uMaskColorR/uMaskColorG/uMaskStrength`：**仅当材质提供 mask 贴图时编译 `CW_MASK` 分支**，实现为乘法双色染色：
  ```
  vec3 mk = texture2D(uMaskMap, vUv).rgb;
  albedo *= mix(vec3(1.0), uMaskColorR, sqrt(saturate(mk.r)) * uMaskStrength);
  albedo *= mix(vec3(1.0), uMaskColorG, sqrt(saturate(mk.g)) * uMaskStrength);
  ```
  即红色区用 R 通道乘、金色区用 G 通道乘（不是 `mix(colorR,colorG,mk.r)`；与游戏 double-colormap 的逐字公式仍有差别，观感见 armor 截图；adapter 默认 maskColorR `#7d2420`、maskColorG `#b08d55`、maskStrength 1）。
- **金属 `pbr_metallic` 分支已实现**（`createStandardPbrMaterial({metallic:true})`）：`metal=specRaw; F0=mix(vec3(0.04),albedo,metal); brdfRough=0.5+rough*0.5; diffuseWeight=1.0-metal; specScale=saturate((1.0-rough)*10.0); F=F0+(vec3(1.0)-F0)*pow5(1-VdotH);` direct `(albedo/π*diffuseWeight + D*G*F/(4π)*specScale)*ndl*lc`（`D` 用 brdfRough；注释引 `pbr_metallic.rs` 的 `F0=lerp(.04,albedo,metalness); alpha=(0.5+rough*0.5)^2`）。adapter 对 `classifyMaterial()==='metallic'` 的材质传 `metallic:true` 且不绑 mask。**本次三个预设不含 `vlandia_chainmail`，该分支只通过编译、未做截图验收**。
- mouth：`pbr_shading` + `rawSpecular` + `alphaTest=.039` + lip tint（`wardrobeTint(lipHex,.14)`），DoubleSide。
- 无贴图的 notexture 或缺失 albedo：回退 1×1 灰色 `MeshStandardMaterial`（`CW_Fallback:<name>`），不会被卡死。

### 3.6 IBL / 环境与灯光

- **本地 HDR 环境**：`make_studio_hdr.py` 程序化生成 `staging/env/studio_wardrobe.hdr`（Radiance RGBE，1024×512，2.1 MB；三块柔光箱/暖冷渐变/地面反射，预览 `studio_wardrobe_preview.jpg`；非游戏资产，原创合成）。`environment.ts::buildWardrobeEnvironment` 用 `HDRLoader` → `EquirectangularReflectionMapping` → `PMREMGenerator.fromEquirectangular`；返回 `{envMap,maxLod,dispose()}`；`scene.environment=env.envMap`，POC 默认 `scene.environmentIntensity=0.55`（最终校准值；旧稿 0.9 已改），背景维持暗色渐变。
- **灯光 rig**（与生产 `stage.ts` 同量纲）：key `#ffe2bd` 3.3 @ (2.1,3.6,3.1)、rim `#9fb9df` 2.5 @ (-2.4,2.7,-2.6)、fill `#ffcfb0` .85 @ (-1.6,.8,2.8)。Three r187 直接光按物理 `/π` 归一，因此 skin/eye/hair 的直射项都除以 π（早期版本漏除导致过曝，已修）。`ACESFilmicToneMapping`，**最终校准 exposure 0.82**（旧稿/早期截图用 1.05 + 环境 0.9，在 3.3/2.5/.85 三灯下浅肤色高光溢出发白，lead 反馈后已在 round-11 校准并在 round-10 重拍）；`outputColorSpace=SRGBColorSpace`。可用 URL `&exp=..&env=..` 覆盖。
- **渲染器配置**：`PCFSoftShadowMap` 关闭（POC 未启用阴影贴图；游戏直射光有 shadow mask，未实现）；自定义 shader 内 `uEnvIntensity` 默认 0.55（adapter 用 ctx.envIntensity）；旧材质 `envMapIntensity=0.32` 保持生产一致；`ibl=0` 时自定义 uniform 置 0，旧材质不受影响（A/B 只对新路径）。

### 3.7 与游戏的差别 / 已知限制

1. 无阴影（无角色 self-shadow / sun shadow mask），无 SSAO；AO 只来自 `_s` 的 B 通道。
2. 皮肤预积分只考虑曲率从 `fwidth(Nw)` 估计；没有游戏里的染色/纹身 decal（槽 7–11）、旧态 tattoo、疤痕 eye_scar 分支。
3. 头发没有真实各向异性滤波（仅双 Kajiya lobe），顶点色各向同性因子、`hair_spec_mask`（tex4）与多 pass alpha 混合未实现；`hair_shift` 采样用固定 `uv*.2 / uv*7`（与源码一致）。胡须/发丝在极端角度下高光略硬。
4. `pbr_shading` 的 mask 调色公式为近似（乘法双色）；`pbr_metallic` 金属分支已在 `createStandardPbrMaterial` 落地并由 adapter 传入，但未在本次三个预设中视觉验收（`vlandia_chainmail_a` 待接）。
5. 嘴唇染色/旧态 oldness 为 uniforms，接口已留，POC 未做 UI 滑杆。
6. 贴图压缩 WebP 为有损（q90 左右）；生产建议 KTX2/Basis（见 §7）。
7. 未做真实 GPU 性能剖析（POC 仅记录 draw call/三角形/纹理占用：女头 7 calls、12,338 tris、20 textures；甲半身 7 calls、42,013 tris、25–26 textures；旧材质 6–8 calls/7–8 textures，见 `evidence/final-capture-log.json`）。

---

## 4. POC 结构与运行

```
research/render/
  REPORT.md / INTEGRATION.md
  poc/
    index.html, adapter-test.html, vite.config.ts   # Vite 根=research/render，独立端口 5199，alias three→主项目 node_modules
    src/
      materials.ts    # createSkinMaterial / createStandardPbrMaterial / createEyeMaterial / createHairMaterial / createSkinLut
      environment.ts  # buildWardrobeEnvironment (HDR→PMREM)
      adapter.ts      # v3 manifest 适配：WardrobeMaterialLibrary / resolveMapStems / classifyMaterial / createModel
      main.ts         # 独立 POC：A 旧管线 vs B 新管线 / 预设 女头·男胡须·帝国盔甲 / 视角 / 开关 / 实时统计
      adapter-test.ts # 读真实 v3 models.json + staging/v3tex 渲染自测
    src/style.css (if any) / HUD
  scripts/MatProbe/             # .NET 材质 dump/导出工具源码
  scripts/{build_staging.py,analyze_channels.py,make_studio_hdr.py}
  staging/                      # 46 条 manifest 记录 + env + v3tex（自测原始 stem 别名）
  evidence/{mats-*.txt,channels/*.png,final-capture-log.json,pixel-metrics.json}
  screenshots/                  # 最终截图 + compare-*.jpg
```

启动（调研时用后台作业起的；当前端口 5199 为 research 专用，**不碰生产服务**）：
```powershell
cd D:\File\WorkSpace\dsh-im\calradia-wardrobe\research\render\poc
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5199 --strictPort
# 旧/新对比：http://127.0.0.1:5199/?mode=new&preset=female&view=head
# 适配器自测：http://127.0.0.1:5199/adapter-test.html?preset=armor&view=bust&hud=0
```
开关：`mode=new|old`、`preset=female|male|armor`、`view=bust|head|eye|full`、`sss=0`、`ibl=0`、`sssStrength=`、`aniso=`。`window.__poc.getInfo()` 返回 state/render/memory/canvas/programErrors。

---

## 5. 实测截图与量化结果

截图均为 ego-browser Chromium、1440×900（视口 1104×900 + 右侧面板），DPR1，ACES。**最终一轮 `round-10` 用校准后的 exposure 0.82 / 环境强度 0.55 重拍**（初版 1.05/0.9 过亮发白，见 §3.6）；左右对比图由 `_scratch/render-pbr/ego/final_compose.py` 裁掉右侧 UI 后拼接。

| 对比（左旧 / 右新） | 截图 | 可观察差异（实测） |
|---|---|---|
| 女头 | `screenshots/compare-female-head.jpg` | 旧：1K albedo + 固定 roughness，脸颊/鼻翼发白发糊，头发像纸片；新：毛孔/唇纹/眼窝 AO、鼻梁与下颌柔和过渡、头发有明显金色高光与发丝层次、蓝眼经虹膜染色。 |
| 女眼特写 | `screenshots/compare-female-eye.jpg` | 旧：1024 压缩 albedo 像素化严重，眼白灰、虹膜纯色蓝块；新：清晰巩膜血管、虹膜纤维纹理、瞳孔圆整、角膜高光，睫毛 alpha 正常。 |
| 男头胡须 | `screenshots/compare-male-head.jpg` | 旧：胡须/头发一片糊、肤色白；新：胡须单根 alpha 剪裁与高光、发丝双 lobe 高光、偏绿虹膜、皮肤冷暖过渡。 |
| 帝国甲半身 | `screenshots/compare-armor-bust.jpg` | 旧：甲片扁平、链甲/布褶无立体；新：甲片凹凸（2K normal）、金属高光扫过、红/金 mask 双色、布料高光/褶皱、皮肤/头发一并升级。 |
| 帝国冠+头 | `screenshots/compare-armor-head.jpg` | 冠宝石/金边反射、布料细纹明显；旧则平涂。 |
| 女半身 | `screenshots/compare-female-bust.jpg` | 新：胸/臂/手部正常法线、AO 与 ORM 反射；旧：4K albedo 被缩到 1K 后胸口与内衣边缘发糊。 |
| **SSS A/B** | `screenshots/compare-sss.jpg` | 同一新材质只切 `sss=0`：下颌/颈/唇周更暖更柔，交界更透红。校准后全视口 MAE **2.254**、p99 33、15.36% 像素 >4 变化、均值亮度 69.78→72.03（未校准前为 1.25/22/9.64%；本轮已按 §3.2 加强曲率/透射/sheen）。 |
| **IBL A/B** | `screenshots/compare-ibl.jpg` | 关 IBL 后皮肤/头发/甲暗淡、无环境色与背景反射；开 IBL MAE **14.872**、p99 87、34.57% 像素 >4、平均亮度 57.16→72.03。 |
| **v3 适配器自测** | `screenshots/adapter-female-head.png`、`adapter-male-head.png`、`adapter-armor-bust.png` | 真实 `models.json` 的材质名/shader/alphaTest 驱动 `WardrobeMaterialLibrary`，0 报错；女性 11 材质、男性 12、护甲 11；绘制调用 7，三角形 12,338 / 18,107 / 42,013。 |

量化表（`evidence/pixel-metrics.json`，视口 1104×900，0–255）：

| 对比（校准后 0.82/0.55） | MAE | p99 | 旧均值亮度 | 新均值亮度 | 变化>4 像素占比 |
|---|---|---|---|---|---|
| female-head | 10.208 | 86 | 81.47 | 72.03 | 34.59% |
| female-eye | 29.702 | 110 | 169.84 | 142.55 | 96.27% |
| female-bust | 5.288 | 62 | 66.08 | 61.83 | 23.31% |
| male-head | 10.417 | 93 | 80.55 | 71.64 | 32.38% |
| armor-bust | 11.963 | 108 | 54.90 | 46.20 | 28.21% |
| armor-head | 16.702 | 117 | 76.34 | 63.00 | 37.71% |
| SSS off→on（女头） | 2.254 | 33 | 69.78 | 72.03 | 15.36% |
| IBL off→on（女头） | 14.872 | 87 | 57.16 | 72.03 | 34.57% |

> 说明：MAE 是「旧/新渲染差异」的客观量（不是质量分）。旧路径因 tint lighten .14/.16 偏粉白而新路径保留更多中调/暖色，校准后新图平均亮度略低于旧图（不是“越亮越好”）。全部 17 张最终截图 `err=null`、`issues: []`（`evidence/final-capture-log.json`）。反例：`_scratch/render-pbr/ego/r6-new-female-head-ny1.png`（normalScaleY=+1 凹凸反向）；`screenshots/adapter-strip.jpg` 是三张真实 v3 manifest 适配器截图拼条。

---

## 6. 素材与可复用脚本

- **staging 贴图**（`staging/manifest.json`，46 条；含自身 111 MB + v3tex 80.7 MB ≈ 192 MB）：
  - `skin/`：`head_female`/`head_male`/`body_female`/`body_male` 的 `.albedo/.normal/.orm`（女头 ORM 4096²、其余见 §2）；`head_female_old`/`head_male_old` 的 `.albedo/.normal`（old age）。另有 `skin/head_female_a_d` 的 ORM 说明：`ORM= R:AO(来自_s.B) G:roughness(1-_s.G) B:specRaw(_s.R)`。
  - `mouth/`：`mouth_a.albedo/normal/orm`（orm 为 1×1 常量占位，原始 `(0.12,0.55,0.90)`）。
  - `eye/`：`eye_a.albedo/height/normal/iris.normal/orm`；`eye.albedo.webp`=female_eyelashes（256²，保留 alpha）。
  - `hair/`：`eyebrows.albedo/normal/orm`、`female_hair.albedo`、`male_hair.albedo`、`hair_shift.openrgb`、`hair_spec_mask.openrgb`。
  - `beard/beards_c.albedo`；`armor/`：`empire_plate_armor.{albedo,normal,orm,mask}`、`empire_crown.{albedo,normal,orm}`、`vlandia_chainmail_a.{albedo,normal,mask}`、`battania_leather_boots_a.{albedo,normal,orm}`（**staging 未生成 vlandia_chainmail_a.orm.webp，仅 mask/normal/albedo；可在 build_staging.py 补一项**）。
  - `env/studio_wardrobe.hdr`(+preview.jpg)。
  - `v3tex/`：40 个**原始 stem 文件名**别名（adapter 自测用）：`head_female_a_d.webp` 等 albedo 来自 staging 压缩产物；`head_female_a_s.webp` 等 6 个 `_s` 为**原始通道直转 WebP q90**（非 ORM：R=spec,G=gloss,B=AO）；`eye_a_*.webp`、`hair_shift.webp`、`female_eyelashes.webp`、`mouth_a_d/n/s.webp`、`beards_c_d.webp` 等按 manifest stem 命名；`hair_spec_mask.webp`；`mouth_a_s.webp` 为 4×4 原始占位。
- **脚本**：
  - `scripts/build_staging.py`：从 `_scratch/bannerlord-assets/textures_gt`、`_scratch/render-pbr/gt_extra`、`export_raw` 与 `export_px` 读入 → 生成 staging WebP + manifest（`generatedBy, textures{...}, elapsedSeconds:61.1`）。改路径/清单可直接重跑。
  - `scripts/analyze_channels.py`：逐通道统计（mean/std/min/p1/p50/p99/max/corr）+ 每张 2560×530 contact sheet。
  - `scripts/make_studio_hdr.py`：生成 1024×512 RGBE studio HDR + 预览。
  - `scripts/MatProbe/`：C# `Program.cs` 含 `mats`（按名称正则 dump 材质）/`exporttex`（按 GUID 或名称导出 px 贴图）模式。用法：
    ```
    dotnet run --project research/render/scripts/MatProbe -- mats "<materials.tpac>" "<name regex>"
    dotnet run --project research/render/scripts/MatProbe -- exporttex "<materials.tpac>" "<name regex>" "<outDir>"
    ```
    （`Materials.tpac` 在 `Modules/Native/AssetPackages/materials.tpac`；`head_female_a` 与 `body_*` 来自 `core_game.tpac`；另见 `MatProbe.csproj` 引用相对路径。）
- **证据**：`evidence/mats-*.txt`（完整 dump）、`evidence/channels/*.png`（21 张关键通道 contact sheet：spec 的 R/G/B 分离、normal、eye 5 通道、hair_shift、armor mask 等）、`evidence/final-capture-log.json`（最终截图时每页 renderer.info/状态/错误）、`evidence/pixel-metrics.json`。原始解包缓存 `_scratch/render-pbr/{gt_extra,export_px,probe,analysis,ego}`。

---

## 7. 面向 v3 的贴图槽位约定与性能策略

### 7.1 建议的 manifest 字段约定（与 `adapter.ts` 已实现一致）

```jsonc
"materials": {
  "head_female_a-material": {
    "name": "head_female_a-material", "shader": "faceshader_high", "shaderGuid": "8c88213c-…",
    "maps": { "d": "head_female_a_d", "n": "head_female_a_n", "s": "head_female_a_s",
              "old_d": "head_female_a_old_d", "old_n": "head_female_a_old_n" },
    "alphaTest": 0, "blend": "factor",
    "extra": { "specularCoef": 1, "glossCoef": 1, "aoCoef": 1, "normalmapPower": 1 },
    "flags": { "shaderMaterialFlags": ["use_specular","use_detailnormalmap"], "materialFlags": [] }
  }
}
```
- `maps` 键沿用现有 v3 单字母约定：`d`=albedo、`n`=normal、`s`=**原始** specular/gloss/AO 通道图（**不是 ORM**）、`c`=colormap/mask（`pbr_shading` 下为调色 mask；hair 下为 hair_shift）、`h`=eye height、`n2`=eye iris normal，`old_d/old_n`=age 贴图。
- 若不想扩充 `maps`：`adapter.ts` 的 `resolveMapStems` 会按约定自动派生（眼：`eye_a`→`eye_a_h/eye_a_n/eye_a_n2/eye_a_s`；face：`*_d`→`*_n/*_s`；hair：`*_d`→`*_c ?? hair_shift`），只要贴图按 stem 命名并被构建器写入 `tex/`。**目前实测 v3 `models.json` 的 8 个 faceshader_high + 2 个 eyeshader 材质只写了 d**，这是 v3 接入前必须补的（或给 `mapOverrides`）。
- PBR 贴图（标准材质）**推荐 v3 保持原始 `_s` 并把 `rawSpecular:true`**（adapter 默认）。如走 ORM 预打包（`build_staging.py` 的 `.orm.webp` 规范：R=AO G=rough B=specRaw），则传 `rawSpecular:false`。

### 7.2 接入 v3 必须/建议产出的贴图清单（本次 POC 用到的）

| 角色 | stem（文件名前缀）与通道 |
|---|---|
| 头/身皮肤 `faceshader_high` | `head_female_a_{d,n,s}` + 可选 `old_d/old_n`；`head_male_a_{d,n,s,old_d}`+`head_male_b_old_n`；`body_female_a_{d,n,s}`+`body_female_a_fat_n`；`body_male_a_{d,n,s}`+`body_male_a_young_n`；`head_female_lod_*`,`head_female_e_s`（远景可选） |
| 嘴 `pbr_shading` | `mouth_a_{d,n,s}`（其余 mouth_b..g/kid 同规则按需） |
| 眼 `eyeshader` | `eye_a_d, eye_a_h, eye_a_n, eye_a_n2, eye_a_s`（256² 不要升采样） |
| 睫毛 | `female_eyelashes`（RGBA alpha 剪裁） |
| 眉 `hair_shader_aniso` | `eyebrows`、`eyebrows_n`、`eyebrows_s` + `hair_shift`（POC 的 hair shader 仅用 albedo+shift；n/s 暂未接，建议保留给后续） |
| 发 | `female_hair`, `male_hair`, `hair_shift`（`hair_shift` 全局 1 张 512²） |
| 胡须 | `beard_skin/hair_male_b_d`（可选）、`beards_c_d` + `hair_shift` + `hair_spec_mask`（tex4，POC 暂未着色使用）、`beards_d..i_d` |
| 护甲样例 | `empire_plate_armor_{d,n,s,c}`、`empire_crown_{d,n,s}`、`vlandia_chainmail_a_{d,n,s,c}`（metallic 分支已实现、POC 预设未含）、`battania_leather_boots_a_{d,n,s}` |

> 全量 v3 资产接入时，对每个材质按 `resolveMapStems()` 得到所需 stem 集合，从 TPAC/Granite 解包并按 stem 转码；缺贴图时 `WardrobeMaterialLibrary` 会退到 1×1 常量（法线 flat、rawSpec(0,.5,1) 等）而不是崩溃。材质缓存以材质名+GUID 为单位；贴图缓存以 stem 为单位去重（女头/女身共享 `head_female`? 不共享，但 `hair_shift` 等共享；男身 head/hands 共用 `body_male_a` 贴图已由 texCache 去重）。

### 7.3 性能策略（建议）

1. **按需 + 可见性懒加载**：POC 目前一次 `loadAll` 会在启动时预载所有贴图（staging 111 MB 太大，仅适合自测）。生产应按当前装备/角色及镜头可见性按需请求；每个材质只取 `resolveMapStems()` 列出的 stem，并复用共享 `hair_shift`/`body` 贴图缓存。转到后台/切换角色时 `dispose()` 材质与不再引用的贴图（维护引用计数）。
2. **KTX2 / Basis Universal**：推荐 `.ktx2`（UASTC for normal/ORM/skin albedo，ETC1S 小尺寸用）替代 WebP：
   - 4K albedo 未压缩 RGBA8 为 64 MB（+mip 85 MB）；BC7/BC1 KTX2 为 16 MB（+mip 21 MB）；2K 为 4 MB/16 MB（BC7/BC1 vs RGBA8）；2K BC5 法线 8 MB（RGBA8 21 MB）。而当前 staging `head_female.albedo.webp` 1.8 MB、orm 3.8 MB、normal ~1.5 MB 是**磁盘大小**，GPU 仍按 RGBA8 解码为 2048²/4096²（女头 ORM 4096² → 85 MB GPU）；上线前应转 KTX2：`head_female_a_s` 4096² DXT5(原版) → GPU ~21 MB vs WebP→RGBA8 85 MB，**约 4× 显存节省**。`four` 管线用 `KTX2Loader` + `MeshoptDecoder`/transcoder 本地部署（`basis_transcoder.wasm` 随包，勿依赖 CDN）。v3 构建器可复用 `toktx`/`basisu` 或 glTF-Transform 的 `ktx2` CLI（离线）。
   - 如暂不引入 KTX2：至少把 CRN/BC7 或 `.avif`/`webp` 分辨率分级；`_s` 4K 不必和 albedo 同尺寸（女头 s 4K 是原版唯一 4K ORM；可先保持 4K 验证毛孔，再决定）。
3. **采样与内存**：皮肤 `_s` 与 n 均 NoColorSpace、sRGB 仅 albedo；`anisotropy=min(8,maxAnisotropy)`；mipmaps 打开（`generateMipmaps=true`，webp 默认）；预乘 alpha 不用于 eye；发丝 alphaTest 关卡 `material.alphaToCoverage=true`（如果用 MSAA）可减锯齿。自定义 shader 已标注 `toneMapped=false` 由着色器内 ACES 处理；PMREM 纹理随 renderer 环境重建，`dispose()` 时释放 renderTarget。
4. **合批/变体**：POC 每个子网格独立材质（7 draw calls，可接受）。大量同 shader 角色可把 uniform 提升为材质实例共享；`uSssEnabled/uRawSpecular/uMetallic` 若全角色固定，用 `material.defines` 编译期裁掉分支更省寄存器。皮肤 LUT 仅 128×64 RGBA8（3 通道有效，32 KB）全局一张。
5. **缓存**：`texCache: Map<stem, Promise<Texture>>`（adapter 已内置），材质 `Map<matName, Material>`；`WardrobeMaterialLibrary` 一次创建可反复 `createModel`。Vite dev 不适合作生产；生产构建时用 `vite build` 并确保 `research/render` 不进生产包，只复制 `src/*.ts` 进主项目。
6. **不要做的事**：不要把 4K ORM 当成 sRGB 贴图上传；不要把 `eye_a_d` 的 alpha 当透明；非金属的 `faceshader_high`/`pbr_shading` 标准分支不要开 `metalness`（只有 `pbr_metallic` 材质走 `metallic:true` 分支）；不要把 `hair_shift` 当颜色（它含低频 shift 与高频 mask 两个通道，需 NoColorSpace）。

---

## 8. 下一步（给主项目/lead 的建议，按优先级）

1. **先合并材质模块与适配器**（无需等全量资源）：把 `poc/src/{materials.ts,environment.ts,adapter.ts}` 复制进 `src/core/render/`，见 `INTEGRATION.md`。当前主项目仍用 v2 MeshStandardMaterial；接入后先用 v3 manifest + 现有 staging 贴图跑通 female/male/armor 三个预设，再逐角色切换。
2. **补齐 v3 manifest 的槽位**：用本报告 `evidence/mats-*.txt` 的槽位表更新你正在生成的 v3 `models.json`（至少 4 套脸/身、mouth、eye、hair、beards_c、empire_plate_armor、empire_crown）；贴图构建时按 stem 导出 `_n/_s/_c/_h/_n2/hair_shift`，并优先用 KTX2 UASTC（或先 WebP 原始 `_s` 保证功能）。
3. **v3 几何 loader** 继续由主线负责；POC 的 CW2M loader 不认识 v3 bin（header `1295210307/3`）。把 `adapter.createModel` 接受主线已构建好的 `BufferGeometry[]/groups` 即可（不依赖几何来源）。
4. **落地验证**：按 `INTEGRATION.md` 的 5 个步骤在主项目切换材质；要保留「旧/新」对比开关（`mode=old`）作为回归基准；对 SSS/IBL 加可调 UI（已留 uniforms）。建议后续补：`vlandia_chainmail` 的 `pbr_metallic` 分支视觉回归（代码分支已在，POC 未截）、`hair_spec_mask` / 顶点色 aniso、旧态 oldness 滑杆（`appearance.oldness` 已可用，需旧态贴图齐全）、阴影/SSAO（可选）。
5. **清理/归档**：本次研究临时文件都在 `_scratch/render-pbr/`；`staging/v3tex` 是自测别名副本（80 MB，不进生产），生产只需 `research/render/poc/src/*.ts` + `environment.ts` 所需 HDR（2 MB）+ 正式 v3 `tex/`。调研用 Vite 端口 5199 可在集成后关闭。

---

## 9. 证据索引

- 材质 dump：`evidence/mats-headbody.txt`（head/body/hair/beards/eyebrow/lod）、`evidence/mats-eyemouth.txt`（eye/eyelashes/口 8 个）、`evidence/mats-armor.txt`（crown/plate/chainmail/boots 等）。
- 通道图：`evidence/channels/`（`head_female_a_s_channels.png`、`head_male_a_s_channels.png`、`body_male_a_s_channels.png`、`eye_a_d/h/n/s_channels.png`、`hair_shift_channels.png`、`eyebrows_*_channels.png`、`empire_plate_armor_c_channels.png` 等 21 张）。
- 最终截图：`screenshots/`（`compare-*.jpg` 6 组、`compare-sss.jpg`、`compare-ibl.jpg`、14 张 `female-*/male-*/armor-*` 原图、3 张 `adapter-*.png`）；日志 `evidence/final-capture-log.json`、指标 `evidence/pixel-metrics.json`。
- 过程截图/脚本：`_scratch/render-pbr/ego/round-*.mjs` + 同名 png；`_scratch/render-pbr/analysis/stats.txt`、`stats2.txt`；`_scratch/render-pbr/{gt_extra,export_px,export_raw?}`。
- 源文件：`poc/src/materials.ts`（约 640 行，完整 GLSL 与 API 注释）、`poc/src/environment.ts`、`poc/src/adapter.ts`、`poc/src/main.ts`、`poc/src/adapter-test.ts`、`scripts/MatProbe/Program.cs`、`scripts/build_staging.py`、`scripts/make_studio_hdr.py`、`scripts/analyze_channels.py`。
- 接入步骤：`INTEGRATION.md`。
