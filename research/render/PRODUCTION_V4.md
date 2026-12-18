# 生产集成：V4MaterialLibrary（`src/core/v4/pbrMaterials.ts`）

状态：**已落盘、`npx tsc --noEmit` 全仓 0 error、真实 v4 manifest（complete）+ 真实 v4 WebP + 真实 HDR + 真实 `CharacterV4`（CW3M）几何端到端通过（0 console error、0 missingStems）**。见 §7 的生产联调记录与三处必要修复。
仅新增 `src/core/v4/pbrMaterials.ts`（未改 `src/main.ts` / `src/styles.css` / `index.html`）以及研究用自测页 `research/render/v4-selftest.{html,ts}`。
依赖（已存在）：`src/render/materials.ts`、`src/render/environment.ts`、`public/assets/env/studio_wardrobe.hdr`、`public/assets/v4/{models.json,textures_v4.json,tex/*.webp}`。

## 1. 导出签名

```ts
// src/core/v4/pbrMaterials.ts
export class V4MaterialLibrary {
  readonly texBase: string; readonly assetsBase: string; readonly manifestUrl: string; readonly hdrUrl: string;
  appearance: V4Appearance;
  constructor(opts?: V4MaterialLibraryOptions);
  get envMap(): THREE.CubeTexture | THREE.Texture | null;   // PMREM 环境（可用于其他 MeshStandardMaterial 的 envMap）
  get ready(): boolean;                                     // init() 完成后 true
  init(renderer: THREE.WebGLRenderer): Promise<void>;       // 幂等；加载 HDR→PMREM + 皮肤 LUT + manifest
  createModelMaterials(modelId: string, modelDef: V4ModelDef): Promise<THREE.Material[]>;
  updateAppearance(patch: Partial<V4Appearance>): Promise<void>;
  getMissingStems(): string[];
  getStats(): V4LibraryStats;
  dispose(): void;
}
export async function createV4MaterialLibrary(renderer: THREE.WebGLRenderer, opts?: V4MaterialLibraryOptions): Promise<V4MaterialLibrary>;
export function createV4StageLights(): LightDef[];          // 与 src/core/stage.ts 相同 3 个方向光参数
export function v4Tint(hex: string | undefined, lighten?: number): THREE.Color;
export function classifyV4Shader(def: V4MaterialDef): V4MaterialRole; // 'skin'|'lip'|'standard'|'metallic'|'eye'|'hair'|'fallback'
export function resolveV4MapStems(def: V4MaterialDef): V4ResolvedStems; // { albedo, oldAlbedo, normal, oldNormal, spec, mask, height, irisNormal, shift }
export const V4_DEFAULT_APPEARANCE: Readonly<V4Appearance>;
export interface V4Appearance { skinHex: string; lipHex?: string; eyeHex: string; hairHex: string; beardHex?: string; eyebrowHex?: string; oldness?: number; hairLighten?: number; lipLighten?: number; skinHeadLighten?: number; skinBodyLighten?: number; }
export interface V4MaterialDef { index: number; name: string; shader: string; maps: Record<string, string | undefined>; alphaTest?: number; flags?: string[]; shaderFlags?: string[]; extra?: V4MaterialExtra; }
export interface V4ModelDef { id?: string; name?: string; file?: string; materials: V4MaterialDef[]; submeshes?: Array<{ start: number; count: number; material: number }>; [k: string]: unknown; }
export interface V4LibraryStats { initialized: boolean; manifest: 'complete'|'incomplete'|'missing'|'preloaded'; modelsBuilt: number; materialsBuilt: number; loadedStems: number; missingStems: number; missing: string[]; }
```

### `V4MaterialLibraryOptions`（全部可选）

| 选项 | 默认 | 说明 |
|---|---|---|
| `appearance` | `V4_DEFAULT_APPEARANCE`（见下） | 初始染色/oldness 等，会与默认值合并 |
| `assetsBase` | `` `${import.meta.env.BASE_URL}assets/v4/` `` | 含 `textures_v4.json` 与 `tex/` 的目录 |
| `texBase` | `${assetsBase}tex/` | 仅当 manifest 尚未生成该 stem 时直连 `<texBase><stem>.webp` 的兜底 |
| `manifestUrl` | `${assetsBase}textures_v4.json` | v4-textures 产出的清单 |
| `hdrUrl` | `${BASE_URL}assets/env/studio_wardrobe.hdr` | 本地 1024×512 自建 studio HDRI → PMREM |
| `envIntensity` | `0.55` | 自定义 IBL 线性倍率（与 `exposure: 0.82` 搭配是标定值） |
| `exposure` | `0.82` | `init()` 写入 `renderer.toneMapping=ACESFilmicToneMapping; toneMappingExposure=exposure`；传 `null` 则完全不碰 renderer 设置 |
| `normalScaleY` | `-1` | DirectX 法线绿通道向下 → Three 的 Y 翻转 |
| `maxAnisotropy` | `8` | 会被 `renderer.capabilities.getMaxAnisotropy()` 截断 |
| `lights` | `createV4StageLights()` | `LightDef[]`：key `#ffe2bd*3.3`、rim `#9fb9df*2.5`、fill `#ffcfb0*0.85`，与 `src/core/stage.ts` 参数一致；**自研 shader 用解析光，不接受 Three 实时阴影**（见限制） |
| `useMasks` | 当显式给了 `maskColorR/G/maskStrength` 时为 true | 是否加载 `_c` 护甲双色 mask（默认不加载以省带宽/显存）；用护甲 mask 请显式 `useMasks: true` |
| `maskColorR` / `maskColorG` / `maskStrength` | `#7d2420` / `#b08d55` / `1` | 对应 `use_double_colormap_with_mask_texture`；`albedo *= mix(1, maskColorR, sqrt(c.r))` 与 `maskColorG` 同理（同原版 `pbr_metallic.rs` 处理） |
| `loadTexture` | — | `(stem, usage: 'color'|'data') => Promise<THREE.Texture|null>`；可接 KTX2Loader/自定义缓存；返回 null 走默认加载；返回的纹理**不归本库 dispose** |
| `textureManifest` | `undefined` | 已加载的清单对象；`null` 表示禁用 manifest fetch；`undefined` 时自行 fetch `manifestUrl` |
| `environment` | — | 共享 PMREM `{envMap,maxLod,dispose?}`；不归本库 dispose |
| `skinLut` | — | 共享预积分皮肤散射 LUT（`createSkinLut()`）；不归本库 dispose |
| `onWarning` | — | 纹理缺失/加载失败警告回调（默认 `console.warn`，同一 stem 去重） |

`V4_DEFAULT_APPEARANCE`：`skinHex '#f3d6c0'`, `lipHex '#c58c86'`, `eyeHex '#7398b6'`, `hairHex '#c6a168'`, `oldness 0`, `hairLighten 0.12`, `lipLighten 0.14`, `skinHeadLighten 0.14`, `skinBodyLighten 0.16`。染色语义同 `makeTint`：sRGB hex → 线性 `THREE.Color` → 可选 lerp 到白。`beardHex`/`eyebrowHex` 缺省时回退到 `hairHex`。

## 2. 接入步骤（mainV4.ts / CharacterV4）

```ts
import { V4MaterialLibrary, type V4Appearance } from './v4/pbrMaterials';

const lib = new V4MaterialLibrary({
  appearance: { skinHex: SKIN_TONES[state.skin].color, lipHex: LIP_COLORS[state.mouth.color].color,
                eyeHex: EYE_COLORS[state.eyes.color].color, hairHex: HAIR_COLORS[state.hair.color].color },
  useMasks: true, maskColorR: '#7d2420', maskColorG: '#b08d55',
});
await lib.init(renderer);                         // 一次
// 每个 CharacterV4 部件的 materialDef：直接把 models.json 的 material 条目传进来
const mats: THREE.Material[] = await lib.createModelMaterials(modelId, modelDef);
// CharacterV4 内每个 submesh.material(= material.index) 拿来索引 mats 即可；mats[i] 与 material.index 一一对应
// 切换外观（不重建材质、不重新编译 shader）：
await lib.updateAppearance({ skinHex, hairHex, eyeHex, lipHex, oldness });
// 卸载：
lib.dispose();
```

要点：
- `mats.length === modelDef.materials.length`，数组下标就是 `material.index`，也就是 `submesh.material`；当前 1056 个 v4 模型里 material.index 都是 0..n-1 连续的（不连续时用 `MeshStandardMaterial` 占位）。
- 同一个 `modelId` 的 Promise/材质会缓存，重复调用返回同一组材质（注意：若同一模型被多个角色实例共用，染色是共享的）。
- `updateAppearance` 只改 uniforms（`uTint`/`uIrisColor`）和 `uOldness/uOldAlbedo/uOldNormal`；`oldness>0` 时若旧贴图还没加载，会在第一次需要时懒加载对应 `*_old_d` 与 `*_old_n`（`getStats().loadedStems` 会增加），失败则保持 young。
- 切换角色/外观时不需要重新 `init`；`dispose()` 会释放本库拥有的材质、纹理、LUT、自己加载的 PMREM（共享进来的 `environment`/`skinLut`/`loadTexture` 产物不释放）。
- 本库自带的解析光照来自 `createV4StageLights()`；若你已有 `src/core/stage.ts` 的 3 盏 Three 灯，那些灯对 CW shader 无效（但 `CharacterV4` 里若还有用 `MeshStandardMaterial` 的 fallback 部件，它们仍受真实 Three 灯/环境光影响）。生产若保留 `stage.ts` 的 RoomEnvironment 给旧物体，不影响本库（本库用 `hdrUrl` 自己建 PMREM，可通过 `lib.envMap` 取用）。
- 当前库默认 `exposure:0.82` 是 POC 标定值（比生产 `stage.ts` 的 1.06 暗、且 `envIntensity .55` 替代原 `.42`）；集成时如要保持生产曝光，可传 `exposure: null` 或把 `stage.ts` 的 exposure 调到 0.82 并保持 0.55。

## 3. 纹理清单格式与加载规则

`public/assets/v4/textures_v4.json`（v4-textures 产出）：顶层 `stem -> { file, width, height, bytes, hasAlpha, channels, kind, source, normalGreenFlip?, twoChannelRG?, fallback? }`，另含 `_coverage`（忽略所有 `_` 开头的键）。`file` 相对 `public/assets/v4/`，如 `"tex/eye_a_h.webp"`，所以 URL = `assetsBase + file`。kind ∈ `d|n|s|other`；`hasAlpha` 表示 RGBA 镂空；`normalGreenFlip:true` 仅 kind=n（DirectX 绿向下，未归一化）；`twoChannelRG:true` 为 BC5 法线；`source: tga|tpac|fallback`。命名严格为原 stem 大小写不变、平铺在 `tex/` 下（含 `eye_a_h`、`eye_a_n2`、`hair_shift`、`hair_spec_mask`、`*_old_d`、`*_old_n` 等）。

本库加载规则：
1. 取 `textureManifest[stem]`：若存在且有 `file` → `assetsBase + file`（**以 manifest 为准**）。
2. 若 manifest 为 `incomplete`（`_coverage.complete !== true`）且该 stem 暂未出现在 manifest → 直接请求 `texBase + stem + '.webp'`（兼容生成中的半成品清单）。
3. 若 manifest 为 `complete` 且 stem 缺失，或直连失败 → 记录到 `missing` 并返回中性 fallback：albedo 白、法线 flat (128,128,255)、rawSpec (0,128,255)（spec=0/gloss≈0.5/AO=1）、height 黑、shift (128,255,255)。**不会抛异常**，`getStats()` / `getMissingStems()` 可观测。
4. URL 拼接用 `new URL(path, location.href)`；`loadTexture` hook 可替换整条默认加载链。

槽位 → shader 角色（v4 `maps` 直接是原始槽位名，适配器已处理）：
- `faceshader_high`（皮肤）：`d` → 基础 albedo；`c`（或旧命名 `old_d`）→ old albedo（仅 `oldness>0` 时懒加载）；`n` → 常态法线；`slot3`（或 `old_n`）→ old 法线；`s` → 原版 raw specular RGB（R=specular, G=gloss, B=AO，线性，不 sRGB）；`slot10/11`（纹身）未消费。材质名含 mouth 的 `pbr_shading` 走唇部（`lip`，`Base` 染唇色 + alphaTest 默认 0.039）。
- `eyeshader`：`d` → `eye_a_d`；`c` → 高度图 `eye_a_h`；`n` → `eye_a_n`；`slot3` → 第二法线 `eye_a_n2`；`s` → `eye_a_s`（raw R/G，G 高光/巩膜高光，R≈0）。按 shader 做视差 + 巩膜/虹膜法线混合 + 程序化虹膜染色（`uIrisColor`）。
- `hair_shader_aniso`：`d` → 发/须/眉 albedo（RGBA 镂空，alphaTest 用 `def.alphaTest`）；`c` 或 `slot8` → `hair_shift`；`s` → `hair_spec_mask`（当前着色器不消费，aniso 两瓣用 hair_shift.r/g，与原版 hair_shader_aniso 一致）。发色 `uTint`。睫毛/胡须/眉毛根据材质名识别染色角色与 alpha cutoff。
- `pbr_shading` → 非金属（`standard`）；`pbr_metallic` → `metallic`（rawSpec R 作为 metalness，F0=mix(.04,albedo,metal)，rough=.5+.5*rawGloss）；两者 `d/n/s`；`c` 仅当 `useMasks: true` 时加载作双色 mask。`pbr_shading`/`pbr_metallic` 中名字含 mouth 的仍按 lip。
- `notexture`/未知且无 albedo → `fallback`（带染色的 MeshStandardMaterial，注册到 records，可被 `updateAppearance` 更新颜色）。

## 4. 测试页面与实测结果

自测页：`research/render/v4-selftest.html` + `research/render/v4-selftest.ts`，通过项目根 Vite 独立端口启动（本轮用 `npx vite --host 127.0.0.1 --port 5299 --strictPort`，未触碰生产 5178）：

`http://127.0.0.1:5299/research/render/v4-selftest.html?preset=female_std|female|male|armor|mail&view=head|bust&hud=0[&oldness=0.85][&env=0.55][&exp=0.82]`

自测用真实 `/assets/v4/models.json`（1056 个模型）、真实 `/assets/v4/textures_v4.json`（当时 1387 entries，`_coverage.complete:false`）、真实 WebP、真实 `/assets/env/studio_wardrobe.hdr`。几何暂借用 `public/assets/models/*.bin`（v2 CW2M，`research/render/poc/src/cw2m.ts` 解析），因为 `CharacterV4` 尚未落盘；正式几何由 CharacterV4 提供，材质完全走生产库。

| 用例 | 结果（ego-browser，1300×900，Chromium） |
|---|---|
| `female_std`（旧女性头 UV + `head_female_a_*` v4 贴图 → 合成 def；body/hands/hair 用 v4 真模型） | 初始化 91–97ms；4 模型/7 材质；render calls 7 / tris 12338 / textures 20；0 console error；截图正常（皮肤/眼睛/唇/头发） |
| `male`（`head_male_a` + `body_male_a` + `beards_c_a`） | 3 模型/5 材质；calls 5 / tris 7179 / textures 19；0 error；胡须/皮肤/眼睛正常 |
| `armor`（`body_female_a_sh`+`head_xxfemale_a`+`empire_plate_armor`+`empire_crown`+`female_hair_l`，`useMasks:true`） | 5 模型/8 材质；calls 8 / tris 45834 / textures 27；0 error；王冠 2K 法线/高光与红金 mask 正常。注意：**头脸用 v2 头几何 + v4 `head_xxfemale_a` 新 UV 贴图，UV 不匹配，脸有瑕疵属预期，不代表库的问题**；正式 CharacterV4 用 v4 几何即可 |
| `mail`（`vlandia_chainmail_a`，`pbr_metallic`） | 5 材质；`uUseMetallic=1`（JSON 实测 `uniforms.uUseMetallic:1`），`hasMask:true`，calls 5 / tris 12807；链甲有金属感。当前 `vlandia_chainmail_a_s` 尚未转换（missing），暂时用 rawSpec fallback（metalness=0），该 `_s` 到达并更新 manifest 后无需改代码 |
| `female`（v4 原生 `head_xxfemale_a` 配 v2 女头几何） | 库路径正常（0 error，4 模型/7 材质），仅因 UV 版本不匹配导致脸部贴图错位；留待 CharacterV4 真几何验证 |
| `updateAppearance({skinHex:'#4f382f',hairHex:'#402c23',eyeHex:'#84503b',lipHex:'#854860'})` | 不重建材质（modelsBuilt 4 / materialsBuilt 7 不变），截图中肤色/发色/瞳色/唇色立即变化；0 error |
| `updateAppearance({oldness:0.85})` | 懒加载旧贴图，loadedStems 16→19；截图出现老年皮肤法线/皱纹；0 error；`uOldness` uniform 0→0.85 |
| `dispose()` | 无异常，返回 `{ok:true}` |

缺失贴图实测：`mouth_a_s`（默认所有带嘴的角色会走 rawSpec fallback，不会崩；v4-textures 后续补齐后自动取到）；`vlandia_chainmail_a_s`（同上）。其余 face/body/eye/hair/beard/eyebrow/armor 贴图全部 OK。

截图（存在 `research/render/screenshots/v4/`）：`v4-female-std-head.png`、`v4-female-std-bust.png`、`v4-male-head.png`、`v4-armor-head.png`、`v4-armor-bust.png`、`v4-mail-bust.png`、`v4-female-std-dark-tint.png`、`v4-female-std-oldness085.png`；另 `v4-female-head.png`/`v4-female-head-oldness1.png` 为 v4 新 UV 配 v2 几何的 UV 不匹配对照（预期脸有瑕疵）。

原始 console 输出：`_scratch/render-pbr/ego/round-12/13/14.mjs`（脚本）可重跑。

## 5. 已知限制与集成注意

1. **几何版本**：本轮没有 v4 二进制几何加载器（`CW3M`），自测用 v2 CW2M 几何；`head_xxfemale_a`/`female` 预设的 UV 不匹配是几何-贴图版本错配，不是库问题。`CharacterV4` 落盘后请用真实 v4 几何再过一遍 `female`/`armor` 预设。
2. **阴影**：CW 皮肤/眼睛/头发/护甲 shader 使用解析方向光（`createV4StageLights()` 的 3 盏），不接收 Three 的 shadow map；与原版/POC 相同，暂未做太阳阴影贴图。生产若开启 `castShadow` 对 CW 材质无效果。
3. **曝光/环境**：库默认在 `init(renderer)` 里把 `renderer.toneMappingExposure` 设为 `0.82` 并用 `envIntensity 0.55` 的 studio HDRI（POC 标定）；若 `mainV4.ts` 想维持生产 `stage.ts` 的 `1.06`/RoomEnvironment，请传 `exposure: null, environment: 现有 PMREM, envIntensity: 0.42`，或调整后再做视觉回归。
4. **uv `slot10/slot11` 纹身、战纹叠加**：库不加载/不渲染 tattoo/dirt 贴图；若需要需扩展材质 def 传入 decal 参数（POC 用程序化叠加，不在生产库中）。
5. **`hair_spec_mask`**：不参与着色（和原版 hair_shader_aniso 的算法一致，两瓣强度都来自 hair_shift.r/g）。
6. **`oldness`**：库支持并通过 `updateAppearance` 懒加载 `old_d/old_n`；头像/年龄滑杆接入由 mainV4 调用。
7. **共享材质**：同一 `modelId` 返回同一组材质，若未来多角色共享同模型需按角色克隆或拆库。
8. **纹理格式**：目前为 WebP（v4-textures `webp-lossy q90`），未用 KTX2/Basis；`loadTexture` hook 已预留自定义解码/KTX2 接入点。内存实测：female 4 模型 20 textures / 16 stems；armor 8 材质 27 textures。
9. **`v4-selftest` 里的 `head_female_a` 合成 def**：只为了在 v2 女性头几何上验证库；生产 `models.json` 里女性头对应 `head_xxfemale_a`（材质 `head_female_x3`，贴图 `head_female_x25_d/x4_n/x10_s`），直接用 manifest 的 def 即可。

## 6. 复跑命令

```powershell
cd D:\File\WorkSpace\dsh-im\calradia-wardrobe
npx tsc --noEmit        # 终检：全仓 0 error（其他 agent 已修掉 assetLoaderV3 的 TS6133）
npx vite --host 127.0.0.1 --port 5299 --strictPort   # 独立端口后台
# 浏览器打开 /research/render/v4-selftest.html?preset=female_std&view=head&hud=0
# ego-browser 自动化脚本：D:\File\WorkSpace\dsh-im\_scratch\render-pbr\ego\round-12.mjs / round-13.mjs / round-14.mjs
# v4 真实几何/真实 CharacterV4 联调：/research/render/v4-e2e.html?look=female|male|armor|armor_female|female_std&view=head|bust|eye&hud=0
# 联调脚本：_scratch/render-pbr/ego/round-15.mjs（终版截图）、round-20.mjs、round-21.mjs（texflip 诊断）
```

## 7. 生产联调：真实 `CharacterV4` + v4-textures 完成版（终态）

### 7.1 接管联调结果

`src/core/v4/character.ts`（CharacterV4）已由其他 agent 落盘。新增研究用端到端页 `research/render/v4-e2e.html` + `research/render/v4-e2e.ts`：直接实例化生产 `CharacterV4`（真实 CW3M `/assets/v4/models/*.bin` 几何 + 真实 `models.json` + `outfitCatalog` 的造型 id + `V4MaterialLibrary`），不复制任何渲染代码。`npx tsc --noEmit` 通过；终版 `ego-browser` 跑完 5 个造型，console 0 issue、`warnings: []`、`notices: []`、`missingStems: 0`：

| 造型（`?look=`） | 模型/材质/加载的贴图 stem | 渲染调用 / 三角形 / 显存纹理 | 备注 |
|---|---|---|---|
| `female`（`head_xxfemale_a`、`female_hair_l`、body/hands/feet） | 5 / 8 / 17 | 7 / 17406 / 20 | 真实新女头 x25 贴图 + 视差/虹膜/唇/睫毛；init 97ms + build 104ms |
| `female` bust | 5 / 8 / 17 | 7 / 17406 / 20 | 皮肤躯干 + 4K albedo/ORM 法线 + SSS |
| `male`（head_male_a + beards_c_a + male_hair_*） | 7 / 9 / 18 | 8 / 14710 / 21 | 胡须/头发各向异性 + 绿瞳（`eyeHex '#5f7a55'`） |
| `armor`（男，`outfit {head:'empire_crown', body:'vlandia_chainmail'}` + 男发/胡须/眉） | 9 / 11 / 25 | 9 / 47938 / 28 | `vlandia_chainmail_a`（`pbr_metallic`）+ `empire_crown`（2K 法线/高光/mask）+ 男头/胡须 |
| `armor_female`（女，`outfit {head:'empire_crown', body:'empire_dress'}` + `female_hair_l`） | 7 / 11 / 24 | 9 / 62024 / 27 | 帝国王冠 + 新女头（x25 贴图）+ 裙装 |

终版截图（`research/render/screenshots/v4/`）：`e2e-female-head.png`、`e2e-female-bust.png`、`e2e-male-head.png`、`e2e-male-eye-closeup.png`、`e2e-armor-bust.png`、`e2e-armor-female-head.png`。原始截图在 `_scratch/render-pbr/ego/e2e-*.png`。复跑：`node _scratch/render-pbr/ego/round-15.mjs` 经 `ego-browser nodejs -e "await import('file:///…/round-15.mjs')"`。

### 7.2 真实几何联调抓到的 3 个问题与修复（均已落盘生产代码）

1. **`src/render/materials.ts` 的 VERT 需要切线，但 `CharacterV4` 的 CW3M 几何只有 `position/normal/uv`（无 `aTangent`/`aSign`）**。缺属性被 WebGL 填 0 → `normalize(0)` = NaN → 所有 CW 材质的 TBN 失效（症状：眼白被视差/法线染成整片淡色、皮肤法线脏斑、头发高光乱）。修复：VERT 中 `vWorldTangent = dot(aTangent,aTangent) > 1e-12 ? normalize(mat3(modelMatrix)*aTangent) : vec3(0.0)`；FRAG_COMMON 的 `cwc_tbn()` 在 `dot(vWorldTangent,vWorldTangent) <= 1e-10` 时用屏幕空间导数构造 cotangent frame（`dFdx/dFdy(vWorldPos)`+`vUv` 解 T/B，退化保护后对 N 正交归一）。显式切线路径不变。**这也是集成时必须带到主项目的修复**（若主项目已复制旧版 `src/render/materials.ts`，请以当前文件为准或合并这段）。
2. **`xxFemaleHead` 贴图族上下翻转（已由上游根治）**：联调时发现 `head_xxfemale_a` 的 `head_female_x3` 材质用的 `head_female_x25_d / head_female_x4_n / head_female_x10_s` 在 `flipY=false` 下眼影出现在眼下、唇色落错位（实测 `?texflip=head_female_x3` 翻转后眉眼/唇/腮红全部归位）。当时在 `pbrMaterials.ts` 用临时 `V4_FLIP_Y_STEMS` 兜底。**2026-12-18 00:16 v4-textures 已把这三张 WebP 在转换层竖向翻转并重新编码**（`textures_v4.json` 中仅这三项记录 `flipY:true`，表示文件本身已被翻转，消费方不得再翻）。因此已**删除 `V4_FLIP_Y_STEMS`**，`loadTexture()` 恢复统一 `tex.flipY = false`，全部 1529 张贴图共用同一约定。再验证后生效（见 §7.4）。
3. **`xxeyelash_mat` 的 `alphaTest=0` 而 `alpha=0.5882353`**（`hair_shader_aniso`）：用 0 当 cutoff 会让睫毛卡片整个变实心黑块。修复（`pbrMaterials.ts` 头发/睫毛分支）：`let alphaCutoff = def.alphaTest ?? (isLash ? 0.5882353 : 0.3); if (isLash && !(alphaCutoff > 0)) alphaCutoff = def.alpha && def.alpha > 0 ? def.alpha : 0.5882353;`。

### 7.3 联调对集成方的最终要求

- 入口仍是 `new V4MaterialLibrary({...})` → `await lib.init(renderer)` → CharacterV4 构造时传入 `materialLibrary: lib`（或等价 hook）。`CharacterV4` 目前在 `buildModel()` 里 `await this.provider.createModelMaterials(modelId, def)`；只要它调用的是 `V4MaterialLibrary.createModelMaterials`，即走自研 shader。
- 若要上线登录页/捏脸页的旧 `MeshStandardMaterial` 场景与新 v4 并存：新库 `init()` 会改 `renderer.toneMappingExposure = 0.82`；旧场景曝光想要 1.06 时请传 `exposure: null` 或统一到 0.82（POC/联调均按 0.82 + envIntensity 0.55 标定）。
- 几何无切线时务必带上 §7.2-1 的 `src/render/materials.ts` 改动（本仓库当前文件已含）；若直接复制 `research/render/poc/src/materials.ts`（旧版）会退回 NaN 问题。
- `updateAppearance()` 已实测：换 `skinHex/hairHex/eyeHex/lipHex` 立即变色；`oldness` 懒加载 old_d/old_n 并混入老年法线/皱纹（v4 selftest 截图 `v4-female-std-oldness085.png`、`v4-female-std-dark-tint.png`）。同一 modelId 材质被缓存共享，多角色实例需克隆/独立库（见 §5-7）。
- 纹理清单现已 `complete`；早先缺失的 `mouth_a_s`、`vlandia_chainmail_a_s` 已到位，联调 5 个造型全部 `missingStems: 0`、无 fallback。

### 7.4 上游翻转修正后的终验（2026-12-18 00:17）

- v4-textures 重新编码 `head_female_x25_d`（145,574 B）、`head_female_x4_n`（265,016 B）、`head_female_x10_s`（1,040,534 B），`textures_v4.json` 仅这三项带 `flipY:true`（语义：转换时已翻转文件，消费方不要再翻）；`_coverage.complete=true`，1529/1529 stems 解码通过，`_coverage.missing` 仅列 6 个中性 fallback 源（`body_teenmale_a_s`、`female_peasant_cape_a_c`、`hairtexture_xxa/b`、`tuareg_a_n/s`，与本次 5 个造型无关）。
- `src/core/v4/pbrMaterials.ts`：已删除 `V4_FLIP_Y_STEMS` 常量，`loadTexture()` 恢复 `tex.flipY = false`（注释说明 manifest `flipY:true` 的含义）。`npx tsc --noEmit` 0 error。
- 重新启动临时 Vite 5299，关闭浏览器 HTTP 缓存（CDP `Network.setCacheDisabled`），用 `_scratch/render-pbr/ego/round-22.mjs`（female head/bust、male head、armor bust）与 `round-23.mjs`（armor_female head）重跑：全部 `manifest:'complete'`、`missingStems:0`、**CONSOLE ISSUES 0**；模型/材质/渲染清点与 §7.1 完全一致。`final2-female-head.png` 显示新女头妆容/眉毛/唇色/腮红正确（与翻转前用 override 的结果一致），`final2-armor-female-head.png` 女头+王冠+红裙正常。
- `research/render/screenshots/v4/e2e-*.png`（除 `e2e-male-eye-closeup.png`）已替换为 `final2-*.png` 这版**无 override、走修正后 WebP** 的终验截图。此次重验后 Vite 5299 再次关闭。
