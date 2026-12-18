# INTEGRATION · 把研究 POC 材质接入主项目

> 目标：主项目仍是 v2 `MeshStandardMaterial` 时，用最小改动接入新渲染层。完整发现/截图/限制见 [`REPORT.md`](./REPORT.md)。
> **已实测**：`poc/src/adapter.ts` 用真实 `public/assets/v3/models.json` + 原始通道贴图渲染女头/男头胡须/帝国甲（`screenshots/adapter-*.png`，0 console 问题）。未修改生产 `src/`。

## 1. 复制哪些文件（入口清单）

从 `research/render/poc/src/` 复制到主项目 `src/core/render/`（目录名自定）：

| 文件 | 作用 | 依赖 |
|---|---|---|
| **`materials.ts`**（~600 行） | 纯着色器/材质工厂：`createSkinLut`, `createSkinMaterial`, `createStandardPbrMaterial`, `createEyeMaterial`, `createHairMaterial`；类型 `RenderContext`, `SkinTextureSet`, `PbrTextureSet`, `EyeTextureSet`, `HairTextureSet` | `three` only |
| **`environment.ts`** | `buildWardrobeEnvironment(renderer, hdrUrl='/staging/env/studio_wardrobe.hdr') → {envMap,maxLod,dispose}`（`HDRLoader`→`PMREMGenerator`） | `three`, `three/addons/loaders/HDRLoader.js` |
| **`adapter.ts`**（390 行） | **主要入口**：`WardrobeMaterialLibrary`（读 v3 `materials` 定义建 `THREE.Material[]`）、`resolveMapStems`, `classifyMaterial`, `DEFAULT_APPEARANCE`, `wardrobeTint`；类型 `V3Material`,`V3Model`,`V3Manifest`,`WardrobeAppearance` | `three`, `./materials` |
| `cw2m.ts` / `main.ts` / `adapter-test.ts` | **仅 POC 用**，不要复制（几何由主线 v3 loader 提供） | — |
| 资源：`research/render/staging/env/studio_wardrobe.hdr`（2.1 MB） | POC 本地程序化 HDR 环境（原创）。生产可放 `public/assets/env/studio_wardrobe.hdr` | — |

`tsc --noEmit` 已对上述 3 文件（及 POC）通过；`three` 0.187 可直接编译运行（Vite）。

## 2. 接入步骤（建议按此顺序）

### Step 1 — renderer 配置

主项目 `stage.ts`/renderer 的 `outputColorSpace=SRGBColorSpace`、`toneMapping=ACESFilmicToneMapping` 保持不变；**曝光建议 0.82 而不是 1.05**（POC 用同一套 3.3/2.5/0.85 三灯实测：1.05 会把浅肤色高光推到溢出、发白；自定义 shader 内含 ACES `toneMapped=false`；旧材质也会随之变暗一点）。环境强度建议 0.55（旧材质自己的 `envMapIntensity=0.32` 可另调）。新增：

```ts
import { createSkinLut, type RenderContext } from './render/materials';
import { buildWardrobeEnvironment } from './render/environment';
import { WardrobeMaterialLibrary, DEFAULT_APPEARANCE } from './render/adapter';

const skinLut = createSkinLut();                       // 128×64 RGBA8 预积分皮肤 LUT（3 通道散射剖面）
const env = await buildWardrobeEnvironment(renderer, '/assets/env/studio_wardrobe.hdr');
scene.environment = env.envMap;                        // 自定义 shader 用 ctx.envMap，二者同一个
scene.environmentIntensity = 0.55;                     // 校准值（不是 0.9）

const ctx: RenderContext = {
  envMap: env.envMap, envMaxLod: env.maxLod, envIntensity: 0.55,
  lights: [                                              // 与 stage.ts 同 rig（方向, 颜色, 强度）
    { dir: new THREE.Vector3(2.1, 3.6, 3.1), color: new THREE.Color('#ffe2bd'), intensity: 3.3 },
    { dir: new THREE.Vector3(-2.4, 2.7, -2.6), color: new THREE.Color('#9fb9df'), intensity: 2.5 },
    { dir: new THREE.Vector3(-1.6, 0.8, 2.8), color: new THREE.Color('#ffcfb0'), intensity: 0.85 },
  ],
  skinLut, normalScaleY: -1,                             // DirectX 法线绿通道 → Three：-1（实测正确）
  white: sharedWhite1x1, black: sharedBlack1x1,          // 两张 1×1 DataTexture（NoColorSpace）
};
```
> 若主项目的 key 光/轮廓光位置或强度不同，可在不改材质的情况下把 `ctx.lights` 按实际 rig 填；`envIntensity` 对应 `uIblIntensity`。

### Step 2 — 创建材质库并替换旧 `MeshStandardMaterial`

```ts
const lib = new WardrobeMaterialLibrary({
  ctx,
  texBase: '/assets/v3/tex',            // v3 贴图目录，URL = `${texBase}/${stem}.webp`
  maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
  appearance: {
    ...DEFAULT_APPEARANCE,
    skinHex: SKIN_TONES[state.skin].color,      // 生产色彩入口不变
    lipHex:  LIP_COLORS[state.mouth.color]?.color ?? '#c58c86',
    eyeHex:  EYE_COLORS[state.eyes.color].color,
    hairHex: HAIR_COLORS[state.hair.color].color,
    hairLighten: 0.12, lipLighten: 0.14, skinHeadLighten: 0.14, skinBodyLighten: 0.16,
    oldness: 0,                                   // 以后可接年龄滑杆
  },
  // 可选 KTX2：提供 loadTexture 钩子，返回已配置好/未配置均可；库会统一设置 flipY=false、colorSpace、wrap、anisotropy
  // loadTexture: async (stem, usage) => ktx2Loader.loadAsync(`${base}/${stem}.ktx2`),
  // 可选：为个别 stem 换 URL，例如 { hair_shift: '/assets/v3/tex/hair_shift.webp' }
});

// 你现有的 v3 loader 已按 manifest 顺序得到 geometry/groups；材质一一对应：
const mats = await lib.createModel(modelId, manifest.models[modelId], {
  isBody: undefined,                  // 默认对 body_/hands_/feet_ 自动 true（肤色 lighten=.16 + DoubleSide）
  maskColorR: new THREE.Color('#7d2420'),   // pbr_shading `_c` 双色 mask 的红/金（帝国甲样例用）
  maskColorG: new THREE.Color('#b08d55'),
  skinSide: undefined,                // 默认头 FrontSide、身 DoubleSide（与生产一致）
});
mesh.material = mats;                 // group.materialIndex 按 manifest 顺序对应
```

- **所有角色类型一个库全包**：`classifyMaterial()` 按 `shader` 自动识别 `skin|standard|metallic|eye|hair|fallback`（`mouth_mat` 虽然 manifest shader 写 `pbr_shading`，wrapper 里按名字 `mouth` 特判：pbr_shading + rawSpecular + alphaTest .039 + 唇色 tint）。
- **颜色/预设变化**：更新 `lib.appearance = {...}` 后重新 `createModel(...)` 建新材质并 `dispose()` 旧材质（贴图 `lib` 缓存复用，不重复下载）。这是因为 tint 进了材质 uniform。
- **旧材质回退**：切换初期可用一个开关 `USE_V3 = true` 保留旧 `createCharacter` 材质代码；新库不认识的 shader 会走 `fallbackMaterial`（标准材质、浅灰/肤色，不崩溃）。
- **释放**：卸载库时 `lib.dispose()`；应用退出 `env.dispose()`、`skinLut.dispose()`；材质 dispose 由调用方负责（换装/换色时）。

### Step 3 — v3 manifest / 贴图需要补齐什麼（关键！）

实测当前 `public/assets/v3/models.json` 的 **8 个 `faceshader_high` 与 2 个 `eyeshader` 只有 `d`**；`resolveMapStems()` 能用命名约定自动派生 stem，但 **`tex/` 构建器必须真的把下列贴图转出来**（按 stem 命名），否则眼睛会退化成黑/灰 fallback、皮肤没有法线/ORM：

| 必须 stem（示例） | 用途 |
|---|---|
| `head_female_a_d,n,s`（old：`head_female_a_old_d,old_n` 可选）；`head_male_a_d,n,s,old_d` + `head_male_b_old_n`；`body_female_a_d,n,s` + `body_female_a_fat_n`；`body_male_a_d,n,s` + `body_male_a_young_n` | 皮肤 albedo/normal/**原始 `_s`**（R=spec,G=gloss,B=AO） |
| `eye_a_d, eye_a_h, eye_a_n, eye_a_n2, eye_a_s`（256/512²） | 眼 albedo / 视差高度 / 主法线 / 虹膜次法线 / orm |
| `mouth_a_d,n,s` | 唇 pbr_shading |
| `female_eyelashes`（RGBA） | 睫毛 alpha 剪裁 |
| `female_hair, male_hair, hair_shift`；`beards_c_d, hair_spec_mask` | 发/胡须；`hair_shift` 512² 全局共享（原始 RGB） |
| `eyebrows, eyebrows_n, eyebrows_s` | 眉（当前 hair shader 用 albedo+shift；n/s 先保留） |
| `empire_plate_armor_d,n,s,c`；`empire_crown_d,n,s`；`vlandia_chainmail_a_d,n,s,c` | 护甲样例（c 为 512² mask；chainmail 为 pbr_metallic：`createStandardPbrMaterial({metallic:true})` 已实现金属分支，adapter 自动传入；但 POC 预设未含 chainmail，未做视觉验收） |

两种供图方式（二选一即可，`adapter.ts` 都支持）：
1. **推荐**：把 `maps` 字段按 `REPORT.md` §7.1 补全（`d,n,s,c,h,n2,old_d,old_n`），`resolveMapStems` 直接用。贴图文件就是 `<stem>.webp`。
2. 不改 manifest：依靠 `resolveMapStems` 的命名派生（眼 `eye_a→eye_a_h/n/n2/s`；face `*_d→*_n/*_s`；hair `*_d→*_c ?? hair_shift`）。**但 v3 当前头/身的 `head_female_a_n` 等 stem 并未出现在任何 `maps` 里，需要你确保构建器输出它们到 `tex/`。**

**通道约定**：v3 贴图应保持**原始 `_s`** 语义，`WardrobeMaterialLibrary.create` 默认 `rawSpecular:true`（R=spec,G=gloss,B=AO）。若你更想用预打包 ORM（R=AO,G=rough,B=specRaw，`research/render/staging/*/*.orm.webp` 那套），需在 `create()` 里给 material options 传 `rawSpecular:false`（当前 adapter 对该选项写死 true，可加一个 library 级开关）。**不要把两套顺序混用**。

### Step 4 — 已知差距（v3 全量前要处理）

1. **v3 model `.bin` 不是旧 CW2M**：`bad CW2M header 1295210307/3`。POC 的 `loadCw2m` 只作旧几何回退；请继续用你主线 v3 几何 loader，只把材质数组换成 `lib.createModel(...)`。`V3Model` 来自 `models.json` 的原始对象即可。
2. **old-age**：`appearance.oldness` 0..1 会加载并混 `old_d/old_n`；当前未在 UI 暴露。`body_female_a_fat_n`/`body_male_a_young_n` 对应槽位是旧态法线，adapter 仅对 faceshader 自动映射 `*_old_n`，若要 playing oldness 需保证这些 stem 存在并在 manifest 中以 `old_n` 给出（或 `mapOverrides`）。
3. **metallic**：`pbr_metallic` 材质（如 `vlandia_chainmail_a`）在 `classifyMaterial` 为 `metallic`，adapter 调 `createStandardPbrMaterial({metallic:true})`，后者**已有金属分支**：`F0=mix(vec3(.04),albedo,specRaw); brdfRough=0.5+rough*0.5; diffuseWeight=1-metal; specScale=saturate((1-rough)*10); F=F0+(1-F0)*pow5(1-VdotH)`。把原始 `_s` 的 R 当 metalness、G 当 gloss 即可；但 POC 三个预设未含 chainmail，未截图验收，接入后请单独验证。另：`vlandia_chainmail_a.orm` 尚未生成（staging 只有 albedo/normal/mask，原始 `_s` 可由 `v3tex`/正式构建提供）。
4. **`hair_spec_mask`（beards_c 的 tex4）**：已提取，`createHairMaterial` 暂未消费；`eyebrows_n/s` 也未消费（发丝用 shift 高光已显著改善）。
5. **`vlandia_chainmail_a.orm`**：staging 里只有它的 albedo/normal/mask，没有 orm（生成清单遗漏）；正式 v3 构建时按 stem 补上即可，或 POC 用 `staging/v3tex` 的原始 `_s` 别名（自测当前没用 chainmail）。
6. **嘴部 gloss 原图缺失**：`mouth_a_s` 在 Granite 读取失败，POC 用 specRaw(0.12,0.55,0.90) 常量占位；正式管线若能解 `mouth_a_s`（1024² DXT5，见 `mats-eyemouth.txt`），替换后观感更接近原版。
7. **法线方向**：务必 `normalScaleY:-1`（`ctx.normalScaleY`）；`+1` 在 POC 实测凹凸反向。
8. **不要上传 `eye_a_d` 的 alpha 为透明**（它是原版虹膜 alpha mask，A 均值 ~0.10；POC 眼睛不透明）。
9. **SSS/IBL 开关**：材质 `userData.cw` 内含 kind/role；调参可暴露 `uSssEnabled/uSssStrength/uIblEnabled`（见 `main.ts` 中 `setFlag` 的实现）。实测开关有效：SSS MAE 1.25 / IBL MAE 19.38。
10. **性能**：v3 全量 664 张不要一次预载。按当前装备的 `createModel` 懒加载（`lib.texture` 已按 stem 去重缓存）；脱离的模型材质/贴图要释放；优先把 `<stem>.webp` 换 KTX2（`loadTexture` 钩子 + `KTX2Loader` 本地 transcoder），显存约 4× 降（详见 REPORT §7.3）。

### Step 5 — 最小回归验证（对照本次实测）

1. 构建主项目 dev server，控制台 error/warning=0，无 `THREE.WebGLProgram: Shader Error`；`renderer.info.programs` 无 `programErrors`。
2. 女：`head_female_a_d` 的蓝眼、唇纹、脸颊毛孔/雀斑在 `eye/head` 景别可见；切肤色/眼色/发色后材质重建成功；旧/新开关可切。
3. 男：`hair_male_g_h` + `beards_c_a` alphaTest 正确（胡须/眉没有整片方框）；`hair_shift` 高光在发丝上移动。
4. 甲：`empire_plate_armor` 甲片法线/反光和红金 mask；`empire_crown` 宝石高光。
5. 与 `research/render/screenshots/compare-*.jpg` 对照构图和观感（POC 相机参数见 `poc/src/main.ts` `VIEWS` 常量）。

---

## 附：`WardrobeMaterialLibrary` 速查

```ts
class WardrobeMaterialLibrary {
  constructor(opts: {
    ctx: RenderContext; texBase: string; appearance?: WardrobeAppearance;
    loadTexture?: (stem: string, usage: 'color'|'data') => Promise<THREE.Texture | null>;
    stemUrls?: Record<string, string>; maxAnisotropy?: number; crossOrigin?: string;
  });
  appearance: WardrobeAppearance;                    // 改后重新 createModel
  texture(stem, usage:'color'|'data', wrap?:'repeat'|'clamp'): Promise<THREE.Texture>;
  create(m: V3Material, opts?: {
    appearance?: WardrobeAppearance; mapOverrides?: Record<string,string|null>;
    isBody?: boolean; skinSide?: THREE.Side;
    maskColorR?: THREE.Color; maskColorG?: THREE.Color; maskStrength?: number;
    alphaCutoffFallback?: number;
  }): Promise<THREE.Material>;
  createModel(modelId: string, model: V3Model, opts?: CreateMaterialOptions & { modelId?: string }): Promise<THREE.Material[]>;
  dispose(): void;
}
```
`research/render/poc/src/adapter-test.ts` 是一份约 150 行的完整调用样例（可以照着抄）。

## 附：实测证据（本轮）

- 真实 v3 manifest 材质驱动三个预设：`screenshots/adapter-female-head.png`（11 材质）、`adapter-male-head.png`（12）、`adapter-armor-bust.png`（11），`evidence/final-capture-log.json` 的 `adapter.*.err=null`、`issues=[]`。
- 独立 POC 旧/新对比与 SSS/IBL 开关：`screenshots/compare-*.jpg`、`evidence/pixel-metrics.json`。
- 过程与命令：`_scratch/render-pbr/ego/round-10.mjs`（最终截图捕获脚本，可复跑：`ego-browser nodejs -e "await import('file:///D:/File/WorkSpace/dsh-im/_scratch/render-pbr/ego/round-10.mjs')"`）。
