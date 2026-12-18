# facegen 规格与脸码 codec（接入说明）

本目录是研究与可集成数据。所有游戏数据由本机 `Mount & Blade II Bannerlord` v1.5.7（Steam）的 **原版 + 已装 Mod 生效 XML** 生成；512-bit key 布局由游戏进程内的原生 oracle 验证。经 lead 授权，正式代码仅新增/修改了 [`src/core/bodyProperties.ts`](../../src/core/bodyProperties.ts)（完整原生脸码 codec）；本目录其余均为研究资产。更完整的证据、出处行号与边界见 [REPORT.md](./REPORT.md)。

## 一分钟接入

```ts
import { FACEGEN_SPEC, SKINS, SKIN_ORDER, FACE_GEN_TABS, NON_MORPH_CONTROLS } from './facegen-data';
// 例：成年男性
const man = SKINS.man;
man.counts;            // 各列表长度（与游戏内部一致）
man.deformKeys;        // 63 个槽位，槽位 i == FaceGenerationParams.KeyWeights[i]
man.hairMeshes;        // {index,name,styleTags,...}; 0 号是空（秃）槽
man.hairColors;        // 颜色点（含 0..1 selector offset 与 hex）
```

- [spec.json](./spec.json)：机器可读全量规格（约 1.97 MB）。中文标签、每 skin 的键范围、原始 XML 属性都在里面。
- [facegen-data.ts](./facegen-data.ts)：同一份内容的零依赖 TS 常量（约 1.0 MB），直接 `import` 即可；`FacegenSpec` 为宽松类型，逐字段类型见下文。
- [body_properties.ts](./body_properties.ts)（re-export shim）→ [`../../src/core/bodyProperties.ts`](../../src/core/bodyProperties.ts)：**完整 512-bit 原生 key 编码/解码** + BodyProperties XML/动态字段 codec，零依赖；[body_properties.py](./body_properties.py) 为 Python 侧 XML/动态字段/静态容器 & bits 辅助（全量 63 键编码器在 TS）。
- [vectors.json](./vectors.json)、[verify.py](./verify.py)、[verify.mts](./verify.mts)：真实角色脸码与托管层测试向量；[verify_oracle.mts](./verify_oracle.mts) 对照真实游戏原生输出。
- [bridge/FaceGenOracle/](./bridge/FaceGenOracle/)：研究用游戏内 C# 探针 mod 源码；[bridge/oracle/](./bridge/oracle/)：原生输出真值（v2 基础模块、v5 最新 filter 探针、fullmods 全启用 mod）。
- [build_spec.py](./build_spec.py)：从游戏原始数据重建 `spec.json` / `facegen-data.ts` 的脚本（只读游戏目录与本目录）。
- [native_probe.md](./native_probe.md)：对原生 512-bit 映射/动态库桥接的尝试与结论。

```powershell
python build_spec.py       # 重新生成 spec.json + facegen-data.ts（需要 lxml）
python verify.py --write   # Python: 312 项检查并重写 vectors.json
node verify.mts            # TypeScript: 324 项检查，使用同一份 vectors.json
node verify_oracle.mts ./bridge/oracle/oracle.v5.json          # 原生真值：53702 assertions PASS
node verify_oracle.mts ./bridge/oracle/oracle.fullmods.v1.json # 全启用 mod：51672 assertions PASS
```

运行时：生成时用到的 Python 是 DSH 自带 runtime（装有 lxml）；TS 验证用 Node v24（原生剥离 TS 类型，直接运行 `.mts`）。Python/TS 两侧都不依赖第三方代码，只有 `build_spec.py` 依赖 lxml。

## spec.json 顶层

| 字段 | 含义 |
|---|---|
| `summary` | 计数、10 个 skin、并集 65 个键、每人 54 个通用 slider 等摘要 |
| `faceGenTabs` | 7 个页签：`Body, Face, Eyes, Nose, Mouth, Hair, Taint`（id 0..6），含英文/中文名 |
| `genderEnum` | 0 = male，1 = female |
| `nonMorphControls[]` | 所有非 morph 控件：`id/labelEn/labelZh/tab/widget/presetKeyNo/valueKind/range/countField/values/paramField/evidence` 等 |
| `FaceGenerationParamsFieldOrder` | 反编译字段顺序（给高级运行时桥接用） |
| `BodyProperties` | 动态属性/静态 key/clamp；`nativeCodec` 含完整 512-bit 字段位表、量化规则、filter 符号位 quirk、原生验证结果 |
| `voiceUsabilityBySkin` | 原生 `GetVoiceTypeUsableForPlayerData` 每 skin 原始 bool flags 与 UI 可选真实声线索引（FaceGenVM 只显示 flag=false 的项） |
| `mods`、`sources`、`evidenceFiles` | 已检查的模块、生效 XML/语言/程序集出处 |
| `skins.<name>` | 每个 skin 的全部列表与 63 个 deform key（下详） |
| `deformKeyUnion[]` | 10 个 skin 用到的 65 个不同键 ID；`skins.*.deformKeys` 的并集 |

### `skins.<name>` 的结构

| 字段 | 含义 |
|---|---|
| `name`, `raceId`(human), `raceIndex`(0), `gender`(0/1), `genderName`, `maturity` | skin 身份。顺序：`man, woman, kid_2_male, kid_2_female, kid_1_male, kid_1_female, kid_3_male, kid_3_female, toddler_male, toddler_female` |
| `attrs`, `sections`, `sectionMeta` | `<skin>` 的原始属性（如 `min_scale`、mesh 后缀）；原始 XML 区块与 meta |
| `counts` | 各列表的实际长度：`deformKeys, genericDeformSliders, hiddenDeformKeys, specialDeformKeys, hairMeshes, eyebrowMeshes, beardMeshes, tattooMaterials, faceTextures, mouthTextures, hairColors, tattooColors, skinColors, eyeColors, voiceTypes` |
| `zeroProbability` | `tattoo_materials/@zero_probability`（成年/少年 0，toddler/child 85） |
| `slidersByTab` | 每个页签下的通用滑块（`deformKeys` 中 `shownAsGenericSlider` 的子集） |
| `hairMeshes[]`, `eyebrowMeshes[]`, `beardMeshes[]`, `tattooMaterials[]` | 资产列表 `{index,name,attrs,styleTags,hasName,emptySlot,uiImage,uiImageMale,uiImageFemale}`；`index` 即 `CurrentHair`/`CurrentBeard`/`CurrentFaceTattoo` 等 0 基索引（眉毛 `index` 同 `CurrentEyebrow`）。`hasName` 表示 XML 是否有 `name`；`emptySlot` **仅表示 index==0 且无 name 的约定空槽**。重要：儿童男性 skin 的 45 个 beard、41 个 tattoo 条目及女性儿童多数 tattoo 条目在原版 XML 中就无 name（仅 style_tags），不能把 `emptySlot` 当“没有该选项”；`name` 为 null 时仍保留原始列表位置。`styleTags` 来自 XML `<style_tags>`，`attrs` 保留 cover_type 等全部属性；`uiImage*` 为按约定生成的参考路径 |
| `faceTextures[]` | 皮肤类型 `{index,name,lodMaterial,tags,attrs}`；UI 的 “Skin Type” 索引即 `CurrentFaceTexture` |
| `mouthTextures[]` | 牙齿/嘴部贴图，索引同 `CurrentMouthTexture`，UI “Teeth Type” |
| `hairColors[]`, `tattooColors[]`, `skinColors[]`, `eyeColors[]` | 调色板点 `{index,selectorIndex,offset,rgb,rgb255,hex,attrs}`。`selectorIndex` 0..N-1 对应该列表下标；`offset = selectorIndex/(N-1)` 即原生 `*ColorOffset` 的 0..1 值。`hex` 为 `#RRGGBB`。`eyeColors` 也是 0..1 offset（FaceGenVM 把 Eye Color 做成 slider，而非色块列表） |
| `voiceTypes[]` | 该 skin 可用的声线原始记录 `{index,name,...}`；UI 的 Voice 选择器会过滤掉 NPC 专用声线，映射规则见 REPORT |
| `deformKeys[]` | 见下 |

### `deformKeys[i]`（i = 0..62）

```text
slot, id, labelEn, labelZh, labelGameTextHash, labelZhGameTextHash, nameAttr,
keyTimePoint (1..63), keyMin, keyMax, groupId, tab, isHidden, isSpecialControl,
shownAsGenericSlider, sliderMin, sliderMax, keyTimestampKind,
boneScales[], extraChildren[], attrs{}
```

- **数组下标就是引擎的 `keyNo`**。FaceGenVM 用 `KeyWeights[i]`、`GetDeformKeyData(i, race, gender, age)` 这个 0 基 i。不要用 `id` 排序或去重后重新编号。
- `groupId` 0..6 == `tab` 的 `Body/Face/Eyes/Nose/Mouth/Hair/Taint`。`groupId == -1` 是无界面滑块的隐藏键（当前 skin 有 5 个：`head_scaling, hide_ears, old_face, kid_face, eyebump`；`kid_3_*` 多一个隐藏的 `build`，共 6 个，Body 剩 3 个）。
- 每人**恰好 63 个** deform_key 槽位，`keyTimePoint` 为 1..63 各一次。54 个通用滑块 = `!isHidden && !isSpecialControl`；4 个专用控件键（`weight, build, height, age`）也占槽位但不由通用 slider 编辑；不出通用 slider 的键中，除 4 个专用键外还有 5 个纯隐藏键（`head_scaling, hide_ears, old_face, kid_face, eyebump`）。所以 man 为 54+4+5=63。`kid_3_male/kid_3_female` 的 `build` 同时 `isSpecialControl=true, isHidden=true`：它仍由专用 Build 控件承载且仍占一个槽位，`isHidden` 统计因此为 6，但通用滑块仍 54、纯隐藏键仍 5。
- `keyMin`/`keyMax` 是 **该 skin 的原生范围**，常出现 `keyMin > keyMax`（反向映射），不可统一改成 `[min,max]`；它们与 UI 的 `sliderMin/sliderMax(0..1)` 不同。`weight/build/height/age` 的 XML 节点不带 `key_min/key_max`，所以这两个字段为 `null`；它们的 UI 范围从 FaceGenVM 读取并记在 `nonMorphControls`。
- `isSpecialControl` 的键映射到 `nonMorphControls` 的 `presetKeyNo`：`weight=-17`（`CurrentWeight`）、`build=-18`（`CurrentBuild`）、`height=-16`（`HeightMultiplier`）、`age=-11`（`CurrentAge`，动态属性，不在 key 内）。`id=="build"` 的槽位在 kid_3 隐藏但仍保留在 63 槽中。
- `labelZh` 由 `labelEn` 的 `{=hash}` 映射到中文 `std_native_strings_xml-zho-CN.xml`；缺失项已补。`labelEn` 是实际 UI 文本（不含前缀，去掉了 `{=hash}`）。`nameAttr` 是 skins.xml 的 `name=`。
- `boneScales` 保留 `<bone_scales>` 的 `bone_type/axis/key_min/key_max`（`weight/build` 等有）；`attrs` 保留 `deforms_hair`（及原版拼写 `eforms_hair`）、`helmet_scaling_factor_*`、`auto_activate_when_ears_are_hidden/mouth_is_hidden` 等。

## 非 morph 控件（`NON_MORPH_CONTROLS` / `spec.nonMorphControls`）

| id | FaceGenVM keyNo | Tab（显示位置） | 值域/默认 | 说明 |
|---|---|---|---|---|
| race | -20 | Body | 0（仅 human） | 一个 race；`values` 来自 `GetRaceNames` 未取到 UI 本地化名 |
| gender | -1 | Body | 0 male / 1 female，默认 0 | 不是 key 内字段；skin 由 race+gender+age 决定 |
| age | -11 | Body | 单人 3..128，多人 25..128；默认 20（FromXmlNode/编辑器默认 30；`DynamicBodyProperties.Default` 20/.5/.5） | 动态属性 `age`。默认值随入口不同，见 REPORT；不在 512-bit key 内 |
| height | -16 | Body | 0..1，多人 0.25..0.75，FaceGenerationParams 默认 0（key 中性态 31/63≈0.492；原生 oracle 以 0.5 作基线） | `HeightMultiplier`；原生 key bits 19..24（LSB 起），`trunc(fround(fround(f)*63)) / 63`，已由原生 oracle 验证 |
| weight | -17 | Body | 0..1，默认 0 | 动态属性 `weight`，不在 key 内 |
| build | -18 | Body | 0..1，默认 0 | 动态属性 `build`，不在 key 内 |
| voicePitch | -19 | Body | 0..1，默认 0 | 不在 BodyProperties XML；**在 512-bit key 内**：bits25..30，`trunc(fround(fround(f)*63))/63`（oracle 连续值扫描已验证） |
| skinColor | — | Body（颜色块） | 24 点 selector → offset 0..1，默认 0 | `CurrentSkinColorOffset`；`MBBodyProperties.GetSkinColorGradientPoints` |
| skinType | -3 | **Face** | 0..(faceTextures.length-1)，默认 0 | `CurrentFaceTexture`（Skin Type） |
| eyeColor | -12 | Eyes | 0..1 offset，20 色点，默认 0 | `CurrentEyeColorOffset` |
| eyebrowType | -15 | **Mouth** | 0..(eyebrowMeshes.length-1)，默认 0 | `CurrentEyebrow`；虽然叫 Eyebrow，页签是 Mouth |
| teethType | -14 | **Mouth** | 0..(mouthTextures.length-1)，默认 0 | `CurrentMouthTexture`（Teeth Type） |
| hairType | -6 | Hair | 0..31 male / 0..35 female，默认 0 | `CurrentHair`；索引即 `hairMeshes[].index`（含 DLC 与 XSLT 追加项） |
| hairColor | — | Hair | 32 色点，默认 offset 0 | `CurrentHairColorOffset` |
| beardType | -7 | Hair | **原始列表长度**：男性 skin 45 项（成年为 1 空槽 + 44 具名；儿童 45 项全部无 name、仅 style_tags）；女性 skin 1 项（无 name）。默认 0 | `CurrentBeard`；原生 `GetParamsMax` 在基础模块与全部启用 mod 下均返回 45（男）/1（女），无过滤参数时可编码到 6-bit 范围 0..63；女性会被 `SetSelectedBeardType` 强制回第一项；外观资源匹配见 REPORT 2.1 |
| tattooType | -10 | Taint | male 0..40，female 0..53（幼儿/儿童各有差），默认 0 | `CurrentFaceTattoo`；空槽在 0 |
| tattooColor | — | Taint | 20 色点，默认 offset 0 | `CurrentFaceTattooColorOffset1` |
| voice | -9 | Body | per-skin `voiceTypes`（UI 过滤；见 `voiceUsabilityBySkin`） | `CurrentVoice` 是原始索引（key bits0..2，3 bit）；原生 flags=true 表示 NPC 专用，UI 列表只列 flag=false 的声线，`GetVoiceRealIndex` 映射回原始索引 |
| tattooZeroProbability, faceDirtAmount | internal | — | — | 内部参数，保留供完整参数结构用 |

控件的 `evidence` 字段记录了反编译依据；`widget` 有 `selector / slider / colorSelector / iconList / internal`。色点选择器的换算：`offset = index/(count-1)`；反向 `index = round(offset*(count-1))`。各列表具体值都在 `skins.<name>.<countField>`（控件里也有 `valueCountBySkin/rangeBySkin`）。

## FaceGen 页签内容

`Face / Eyes / Nose / Mouth` 四页由 `deformKeys` 按 `groupId`（1..4）过滤；`Body` 是 4 个专用动态/身高控件 + 若干 groupId=0 键（54 通用里 Body 14 个）+ 肤色/声调/声音；`Hair` 是 hairType/hairColor/beardType；`Taint` 是 tattooType/tattooColor。`skinType` 在 Face，`eyebrowType/teethType` 在 Mouth。这些来自 `FaceGenVM.Refresh/UpdateRaceAndGenderBasedResources` 的硬编码页签与 `GroupId`。

## BodyProperties 编解码（TS）

**2026-12-18 更新：全量原生 512-bit codec 已在本机游戏内验证。** 规范实现在 [`src/core/bodyProperties.ts`](../../src/core/bodyProperties.ts)，同目录 `body_properties.ts` 只是 `export * from '../../src/core/bodyProperties'` 的兼容 shim。不要把下面的旧 `toSliderModel` 当作完整状态；生成/读取真实脸码用 `encodeFaceGenCode` / `decodeFaceGenCode`。

```ts
import {
  encodeFaceGenCode, decodeFaceGenCode, quantizeDeformWeight,
  quantizeFaceGenUnit63, defaultFaceGenCodeFields,
  applyFaceGenDynamicOverrides, parseBodyProperties,
} from '../../src/core/bodyProperties';

const f = decodeFaceGenCode(key128);      // 63 个 KeyWeights(0..1) + 15 个写入 key 的字段
const key = encodeFaceGenCode(f);         // 128 位大写 hex，与原生 ProduceNumericKeyWithParams 逐位一致
const bp = parseBodyProperties(text)!;     // 动态 age/weight/build + static key parts
// 要把“游戏里捏好的角色”提交：修改 key 内字段→encode，再连同动态字段交回同一人/性别/skin。
```

- **位序**：把 128 hex 当作 512-bit 无符号整数，**LSB=0，最右 hex 是最低位**。`KeyPartN`（1 基，1 是字符串最左 16 hex）= 全局 bits `(8-N)*64 .. (8-N)*64+63`；即 `KeyPart8` 是最右一段、对应 bits 0..63（注意与旧文本中“KeyPart8 bits19..24”指同一组 bit：全局 19..24）。`part = 8 - floor(g/64), bitInPart = g%64`。
- **63 个 deform 权重**：`KeyWeights[0..62]`，每个 4 bit（低比特在前），索引顺序 = `skins[skin].deformKeys[i]` 的原生枚举顺序（不是 KeyTimePoint 顺序）。`KeyWeights[i]` 在 key 中的起始 bit（LSB=0）：索引 0..15 → 384,388,…,444；16..31 → 320,…,380；32..47 → 256,…,316；48..62 → 192,…,248（每 4 bit 递增）。编码 `nibble = clamp(ceil(w*15 - 0.5), 0, 15)`（精确 0.5 向偶下取整→7）；解码 `nibble/15`（量化到 1/15 粒度，不可能无损还原任意 float）。权重语义是**归一化 [0,1] 值**，由 native 写入时再映射到该 skin 的 keyMin..keyMax（本 codec 不替你乘范围）。
- **key 内 8 个离散字段**（bits 从低到高）：`CurrentVoice` bits0..2 (3)；`CurrentMouthTexture` bits6..8 (3)；`CurrentEyebrow` bits12..15 (4)；`IsHairFlipped` bit18 (1)；`CurrentHair` bits448..453 (6)；`CurrentBeard` bits454..459 (6)；`CurrentFaceTexture` bits460..462 (3)；`CurrentFaceTattoo` bits472..477 (6)。都是各 skin 对应 asset 列表的原始 0 基索引，可直接传给 `encodeFaceGenCode`；`decodeFaceGenCode` 原样返回，不自动裁剪到列表长度。
- **key 内 6 个连续字段**：`HeightMultiplier` bits19..24；`VoicePitch` bits25..30；`CurrentFaceTattooColorOffset1` bits466..471；`CurrentHairColorOffset` bits478..483；`CurrentEyeColorOffset` bits490..495；`CurrentSkinColorOffset` bits496..501。全部 6 bit，编码用 float32 乘积后截断：`Math.min(63, Math.max(0, Math.trunc(Math.fround(Math.fround(v) * 63))))`；解码 `bits / 63`。**不是普通 JS 的 `Math.trunc(v*63)`**（0.6031746→38 等样本只有 float32 路径能过）。UI 的 `offset=selectorIndex/(count-1)` 直接就是这里的 0..1 值。
- **4 个 filter 字段**（`FaceGenerationParams` 的 int32）：`TattooFilter` bits64..95、`FaceTextureFilter` bits96..127、`HairFilter` bits128..159、`BeardFilter` bits160..191。原生 `GetParamsFromKey` 对每个返回 `raw32 & 0x7fffffff`，所以有效 mask 是 31-bit（0..2147483647）。**已复现的原生 quirk**：若 low-word filter（Tattoo/Hair）的 bit31 为 1，它会同时 OR 到同 64-bit 段里 high-word filter（FaceTexture/Beard）的 bit31（如 `HairFilter=-1` → bits128..159 + bit191）；解码一律清 bit31。`encodeFaceGenCode` 接受 -2^31..2^32-1 的 int32 位型并可逐位复现；bit31 输入本身在原生就是有损的，无法由 `decodeFaceGenCode` 还原负数。正常 UI 值为 0..(2^31-1) 时无损。
- **不在 key 里**（由动态 BodyProperties 或调用上下文保存）：`CurrentAge`（XML age）、`CurrentWeight`（XML weight）、`CurrentBuild`（XML build）、`CurrentRace`、`CurrentGender`、`Seed`、`UseCache`、`UseGpuMorph`、`Padding2`、`FaceCacheId`、`TattooZeroProbability`、`FaceDirtAmount`。`VoicePitch` 在 key 内，但没有单独的 XML 属性；`BodyDirtAmount` 等不写入 key。修改 age/weight/build 必须同时改 `BodyProperties.dynamic`（XML 属性）再 `bodyPropertiesToString`；只改 key 不生效。
- **读取真实脸码并得到“界面状态”**：`decodeFaceGenCode(key)` 给的是原生 `GetParamsFromKey` 的 raw 字段，但原生回读还会用动态属性覆盖部分 deform 槽：`weight` 槽取 `BodyProperties.weight`，`build` 槽取 `BodyProperties.build`，`earsHidden=false` 时 `hide_ears` 槽清零（见 `applyFaceGenDynamicOverrides(fields, deformIds, dynamic)`，后一项由调用方按 `earsHidden` 处理）。所以 UI 应结合 `parseBodyProperties` 的 dynamic 值；Age 影响成熟度/skin 选择与可用键集（oracle 仅验证 age 扫描不改变 key 内数值，不代表换成低龄 skin 仍适用同一套 63 槽）。
- **完整字段级说明/证据**：机器可读表在 `spec.json.BodyProperties.nativeCodec`（`categoricalFields`、`continuousFields`、`deformWeights.bitStartLsbByIndex`、`filters`、`filterSignBitQuirk`、`getParamsFromKey` 等）。`spec.json.voiceUsabilityBySkin` 是原生声线可用 flags。

旧版托管层 API（仍完全保留，用于 XML/动态字段与容器层）：

```ts
import {
  parseBodyProperties, bodyPropertiesToString, bodyPropertiesToXml, bodyPropertiesCode,
  extractBodyProperties, parseBodyPropertiesJson, bodyPropertiesToJson,
  bodyPropertiesFromCode, defaultBodyProperties, toSliderModel,
  heightMultiplier, withHeightFraction, withDynamic, replaceStaticPart,
  clampForMultiplayer, clampForMultiplayerFixed,
} from './body_properties';

const bp = extractBodyProperties(aiText);       // 支持完整 XML、<BodyPropertiesMax>、裸 128 位 hex
if (bp) {
  bp.dynamic;                                   // {age, weight, build}
  bp.static.parts;                              // 8 个 64-bit BigInt（KeyPart1..8，对应游戏 private KeyPartN）
  heightMultiplier(bp);                         // = KeyPart8 bits19..24 /63
  toSliderModel(bp);                            // {age,weight,build,heightMultiplier,heightBits}
  bodyPropertiesCode(bp);                       // 128 位大写 hex
  bodyPropertiesToString(bp);                   // 游戏一致的 ToString（key 前/结尾两个空格）
  bodyPropertiesToXml(bp);                      // 规范单空格、可被 FromString 接受的 XML
  bodyPropertiesToJson(bp);                     // {"_data": "<BodyProperties .../>"}（原版 JSON converter）
}
const low = bodyPropertiesFromCode(key128, 20, 0.25, 0.5);  // key + 动态属性
const out = bodyPropertiesToString(withDynamic(bp!, { age: 24.5 }));
```

- `fromString` 语义忠实于 `BodyProperties.FromString`：只接受以 `<BodyProperties ` 或 `<BodyPropertiesMax ` 开头的字符串（大小写不敏感；前导空格会失败）；`version` 被忽略；缺省 `weight/build` 为 0 而不是 0.5；`key` 非 128 个 hex 时 **不返回 null**，而是返回全零 static + 已解析的动态属性；非数字动态属性按解析失败处理为 0。空/不完整会抛 `missing key`。
- `parseBodyPropertiesJson(x)` 接受 `{_data: string}`。`extractBodyProperties` 是给 AI 文本的宽松入口：先找完整节点，再退化到裸 128 位 hex（此时动态默认 20/0/0，需要调用方另传角色年龄/体重/身材）。
- `clampForMultiplayer(bp)` **按原版 1.5.7 的已知 bug 忠实实现**：age clamp [22,128]、weight=build=0.5；当身高 bits/63 不在 [0.25,0.75] 时，它把写入了 31 的“修改后的 KeyPart8”用作 **KeyPart7** 构造结果（KeyPart7 被整块覆盖，KeyPart8 保留旧值）。需要正确结果时用 `clampForMultiplayerFixed(bp)`。
- Python 侧同名 snake_case（`parse_body_properties`、`body_properties_to_string`、`body_properties_to_xml`、`body_properties_from_code`、`extract_body_properties`、`with_height_fraction`、`clamp_for_multiplayer` 等）；`BodyProperties.from_xml_node(etree_element) -> (bp, ok)` 对应游戏 `FromXmlNode` 的默认值（30/.5/.5）与失败返回默认结构。
- 两个实现都不含第三方依赖；TS 版用 `BigInt` 完成 64 位运算。不要把 `bodyPropertiesCode` 返回的 key 拆成 JS `Number`（会丢 53 位以上精度）。

### 已验证 / 未验证（务必读）

**已验证（来自反编译、真实数据、本机游戏内原生 oracle）**：
1. `BodyProperties.ToString/FromString/FromXmlNode/ToXmlNode`、`StaticBodyProperties.FromXmlNode` 的格式与边界；`BodyPropertiesJsonConverter` 的 `{"_data": ...}`。
2. 动态字段 `age/weight/build` 存于 XML 属性，不占 512-bit key；`weight/build/age` 的编辑必须同时改动态属性并重算 key/刷新 FaceGen，否则不会保持（见 REPORT 的 `UpdateFace` / `BodyGenerator` 流程）。
3. 全量 512-bit 编码/解码（上面 63 deform + 8 离散 + 6 连续 + 4 filter）与原生 `MBBodyProperties.ProduceNumericKeyWithParams` / `GetParamsFromKey` 在 `oracle.v5.json` 中 80 组组合、10 skin、40,950 个 deform 差异、3,580 个连续扫描、330 个 flag 探针、230 个 filter 解码向量全部逐位一致（`verify_oracle.mts` 53,702 assertions PASS）。基础模块下的 v2、`fullmods.v1`（全部启用 mod）亦 PASS。
4. 原生 `GetParamsFromKey` 的 dynamic overrides、filter 31-bit 解码与 sign-bit quirk、`quantizeDeformWeight` 的 0.5→7、`quantizeFaceGenUnit63` float32 截断，均已按 oracle 验证。
5. 规格：10 skin × 63 键；54 通用滑块；65 并集；所有 hair/beard/tattoo/texture/颜色/voice 列表与源 XML 生效值一致；中文字典/标签由 `verify.py` 检查。`voiceUsabilityBySkin` 来自原生 flags。
6. 3 个真实脸码 parse→ToString→parse 无损（2 个 CKE Mod 原文件 + 1 个社区示例）；合成向量覆盖默认值差异、height clamp bug 等。

**仍需注意（不是 codec 的缺口）**：
- 权重只有 4-bit（1/15 步进）；UI 拖动连续浮点值后要经过 `EnforceConstraints` 才可能与原生最终值完全一致，本 codec 编码的是“当前参数”的原始行为，不做 `EnforceConstraints`。
- 游戏实际 UI 的年龄/成熟度切换、随机生成、约束、过滤后的资产渲染外观未逐项截图验收；oracle 验证的是游戏程序集的原生字段编解码与列表计数/flags。
- 已启用 mod 的运行时 C# hook 没有逐个反编译审计；`fullmods.v1` 证明在本机全部启用 mod 加载时 10 skin 的计数、63 键元数据、编码/解码与基础模块一致。
- `negative filter`（bit31=1）输入在原生里本身有损；不要用它做 UI 往返。
- 若 key 与 skin 不匹配（例如把男性 key 套到女性 skin），字段仍能解出，但 asset 索引含义/范围可能无效；race/gender/skin 必须由角色上下文提供。

### 从角色/存档到脸码

- 角色 XML / 存档文本中：`<BodyProperties version="4" age="..." weight="..." build="..." key="<128 hex>" />`（或空 self-closing `<BodyProperties ... />` 表示默认）。CKE Mod 的 lords/commanders 文件就是这种节点。`BodyProperties.Default` 的 key 为全零。
- 运行时（游戏内 C#）：`BasicCharacterObject.BodyProperties` / `Hero.BodyProperties` → `bodyProperties.ToString()`；应用时用 `BodyGenerator.SetBodyProperties` / `MBBodyProperties.GetParamsFromKey`/`ProduceNumericKeyWithParams` 链路（`BodyGenerator` 会把 key 转成 `FaceGenerationParams` 并 `EnforceConstraints`）。完整流程证据与注意点在 [REPORT.md](./REPORT.md)。
- 游戏 UI 的 copy/paste（Ctrl+C/Ctrl+V 或 `CharacterCreationFaceGen` 页面）复制的是上述 XML 字符串；粘贴通过 `BodyProperties.FromString`。
- 本目录 `extractBodyProperties(text)` 可从任意文本中抓出 face code。若只提供裸 key，`age/weight/build` 需外部提供（默认 20/0/0）。

## 重新生成与一致性检查

- `build_spec.py` 读取：游戏 `Modules/Native/ModuleData/skins.xml` 及 XSLT（含 `MultipleFix`/`NavalDLC` 的覆盖）、`native_strings.xml`、`std_native_strings_xml-zho-CN.xml`、`TaleWorlds.MountAndBlade_ViewModelCollection.xml` 及中文版，经过 XSLT **生效结果**（lxml），以及 `bridge/oracle/oracle.v5.json` 中的声线 flags。仅扫描 `Modules/*/ModuleData` 的捏脸相关 XML；Mod C# 程序集未逐个审计 hook/运行时改写（除已读的 CKE 角色数据及本机全部启用 mod 的 oracle 结果）。详见 REPORT。
- `verify.py` 不依赖 lxml；校验 `spec.json`、自检 codec 并写/读 `vectors.json`。`verify.mts` 校验 TS 实现与相同向量。改任何 codec 后跑两个验证。
- 当前通过：`python verify.py` → **312 checks**；`node verify.mts` → **324 checks**；`node verify_oracle.mts ./bridge/oracle/oracle.v5.json` → **53,702 assertions PASS**；`node verify_oracle.mts ./bridge/oracle/oracle.fullmods.v1.json` → **51,672 assertions PASS**；`npm run check`（`tsc --noEmit`）通过。若你更新了 spec，再跑 `python build_spec.py && python verify.py --write && node verify.mts && node verify_oracle.mts ./bridge/oracle/oracle.v5.json`。
- oracle 复现：临时探针模块源码在 `bridge/FaceGenOracle/`（SubModule.xml + FaceGenOracleSubModule.cs，目标框架 net8.0，引用游戏 bin 的 TaleWorlds.*.dll；v5 构建命令：`D:\File\WorkSpace\dsh-im\_scratch\bannerlord-assets\dotnet8\dotnet.exe build -c Release --no-restore -v:q`，输出复制到游戏 `Modules/FaceGenOracle/bin/Win64_Shipping_Client/FaceGenOracle.dll`）。加载方式：`bannerlord.exe /singleplayer _MODULES_*Native*SandBoxCore*CustomBattle*Sandbox*StoryMode*FaceGenOracle*_MODULES_`，等模块写 `oracle.done` 后杀进程并归档 `oracle.json/.log/.done`。**该探针模块当前仍装在游戏 Modules 目录下**，正式运行游戏前应移除或确认无影响；它只在模块 OnLoad 时做只读采样。
- 生成时间见 spec `generatedAt`；游戏版本/模块列表见 spec `game`、`mods`。

## 与当前项目 58 个 morph 的关系

现有项目只保留了 58 个“通用身体/面部分类”的 morph 数据（自绘选项，抽样）；本规格确认原版人脸的实际可编辑面是：**63 个原生 deform_key 槽位/皮肤**，其中 54 个通用滑块 + 4 个专用控件（weight/build/height/age）+ 5 个隐藏键（kid_3 的 build 也隐藏，算在专用+隐藏交集中）。除此之外捏脸界面还包含本 README 列出的所有非 morph 选择项（性别、肤色皮肤类型、牙齿、眉毛、发型、胡须、纹身、三组色板、声线/声调等），以及捏脸界面之外由捏脸结果驱动或影响捏脸的资产（发型 DAE、眉毛、胡须、纹身、头部贴图等）。现项目的“58 个 FaceGen morph”既少了 5 个（54 通用滑块 vs 58 不是同一集合，具体并集 65 键里还有女/童专用 id），又把选择器/颜色/资产当成自绘值，未映射到真实原生索引；所以不能声称“与原版一致”。逐项 diff 建议见 REPORT。

## 目录清单

| 文件 | 用途 |
|---|---|
| `spec.json` / `facegen-data.ts` | 生成后的全量规格（数据源） |
| `build_spec.py` | 规格生成脚本（只读游戏、写本目录） |
| `src/core/bodyProperties.ts`（正式代码，lead 授权） / `body_properties.ts` shim / `body_properties.py` | 无依赖 codec 与类型；完整 512-bit 编码器在 TS，Python 为托管容器 + helper |
| `verify.mts` / `verify.py` / `verify_oracle.mts` | TS/Python 托管层验证 + 原生 oracle 对照 |
| `bridge/FaceGenOracle/`、`bridge/oracle/` | 游戏内探针 mod 源码与原生真值（v2/v3/v4/v5/fullmods） |
| `vectors.json` | 常量/真实/合成测试向量（生成物，可复现） |
| `native_probe.md` | 早期原生 DLL 直接调用失败记录；最终成功路线是游戏进程内托管探针（见 REPORT §5） |
| `REPORT.md` | 研究结论、来源路径/行号、遗漏、实现建议 |

经 lead 授权的正式代码改动只有 `src/core/bodyProperties.ts`（新增，供应用调用）；`research/facegen` 为研究/数据交付。曾在游戏目录安装临时探针模块 `Modules/FaceGenOracle` 并启动游戏采样（已停止进程），这属于环境变更，交付前请按 REPORT §8 处理。
