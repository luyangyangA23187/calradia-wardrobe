# Bannerlord v1.5.7 捏脸参数与原生脸码调研报告

调研日期：2026-12-17；对象：本机 `D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord`（v1.5.7）及当前启用 mod。
交付物：`spec.json`（约 1.98 MB，全量机器可读数据）、`facegen-data.ts`（同内容 TS 模块）、`body_properties.py` / `body_properties.ts`（shim）/ 正式代码 `src/core/bodyProperties.ts`（完整原生 512-bit codec）、`verify.py` / `verify.mts` / `verify_oracle.mts`、`vectors.json`、`bridge/FaceGenOracle/`（游戏内探针源码）、`bridge/oracle/`（原生真值）、`README.md`、`native_probe.md`（早期直接 DLL 调用失败证据）、本报告。
写入范围：`calradia-wardrobe\research\facegen`、`D:\File\WorkSpace\dsh-im\_scratch\facegen-research`，以及经 lead 明确授权的正式文件 `src/core/bodyProperties.ts`。为得到真值，经 lead 同意在游戏目录安装并运行了临时探针模块 `Modules/FaceGenOracle`（现已停止游戏进程；模块文件仍留在该目录，见 §8）。

---

## 0. 结论摘要

1. **原生捏脸不是 58 个 morph。** 最终生效的 `skins.xml`（Native → NavalDLC 合并 → MultipleFix XSLT）里，`human` 种族共 **10 个 skin**，**每个 skin 固定 63 个 `deform_key`**：成人/少年 skin 为 54 个通用滑块 + 4 个专用控件键（weight/build/height/age）+ 5 个隐藏键；`kid_3_*` 的 `build` 也是隐藏键（仍为 group 0/time point 61），所以共有 6 个隐藏键、只有 3 个专用键出现在 UI。所有 skin 的 `key_time_point` 都恰为 1..63 各一次，但**同一 key 在不同 skin 的 id、名称、min/max、所属 group、是否隐藏都可能不同**。10 个 skin 的并集是 **65 个 id**（4 个只出现在部分 skin）。因此需要“按 skin 保存 63 槽”，不能存一份全局 morph 列表。
2. 除变形外，捏脸界面还有 7 个页签、约 16 类可见非 morph 控件（另有 4 个内部字段）：种族、性别、年龄、身高、体重、体格、声调、肤色、皮肤纹理、瞳色、眉毛、牙齿/嘴部纹理、发型、发色、胡须、战纹、战纹颜色、声音。加上各皮肤独立的发型/胡须/眉毛/战纹/面部纹理/嘴部纹理以及颜色渐变色标、声线列表。完整数据全部在 `spec.json.skins`。
3. 当前项目 `src/data/appearance.ts:94,118,137,153` 用 58 个自述为“official FaceGen morph”的 PascalCase 字符串（20 Face + 15 Eye + 13 Nose + 10 Mouth），并把 `FaceWidth` 等当作 morph 名。**原生 `skins.xml` 的 deform_key id 是 snake_case（`face_width`、`face_depth`…），且每个 skin 有 63 个槽，其中 5 个默认隐藏**；当前 58 项把 `HeadScaling`、`HideEars`、`OldFace`、`KidFace` 这类隐藏/专用键放进了自绘滑块，又没有逐 skin 的 key id/min/max/顺序/专有键名。该 58 个字符串不能直接作为 `FaceGenerationParams.KeyWeights` 的索引，也不是原生全部可编辑项；`src/data/appearance.ts:24-92` 的肤色 16、瞳色 8、发色 12、唇色 8、战纹色 6 及中文名是自绘色板而非由游戏色标提取（原生各皮肤通常为皮肤 24、瞳 20、发 32、战纹 20 个色标），唇色本身也不是单独的 FaceGenerationParams 字段。详见第 3 节。
4. **完整 512-bit 原生脸码 codec 已实现并由游戏进程内的原生 oracle 实测验证**：63 个 deform 权重各 4 bit、8 个离散字段、6 个连续 0..63 字段、4 个 filter 32-bit 槽位（含原生 sign-bit quirk），以及 `BodyProperties` XML 的 age/weight/build 默认与格式。TS 正式实现 `src/core/bodyProperties.ts`；对照 `MBBodyProperties.ProduceNumericKeyWithParams` / `GetParamsFromKey` 的 `oracle.v5.json` 53,702 assertions、全启用 mod `oracle.fullmods.v1.json` 51,672 assertions 全部逐位通过（§4、§5）。
5. **可行路径不是直接 ctypes 调 native DLL 导出，而是游戏内托管探针**：`TaleWorlds.Native.dll` 确实不导出这些函数（§5.1），但托管 `MBBodyProperties` 在引擎初始化后可用。我们经 lead 授权安装了仅用于研究的 `FaceGenOracle` 模块，调用真实游戏 API 扫描并导出 10 skin 的原生结果，从而得到并验证了全部 bit 映射、量化规则、动态覆盖和 filter quirk。该模块源码与采样结果已保存在 `bridge/`（§5.2）。
6. 在 `oracle.fullmods.v1.json`（加载本机启动器已启用的全部 mod + FaceGenOracle）中，10 个 skin 的 hair/beard/eyebrow/faceTexture/mouthTexture/tattoo/voice 计数及 63 键元数据、编码解码结果与基础模块一致；未逐个反编译审计 mod 的 C# UI hook，实际 UI 外观/渲染未逐项截图验收。`spec.json` 是 **skins 数据链路 + 原生 FaceGen 编解码** 的全量，不应解读为所有 mod 自定义渲染行为的逆向结论。

---

## 1. 数据来源与处理链

### 1.1 实际读取的游戏文件（均有 sha256 记录于 `spec.json.sources`）

| 来源 | 作用 |
|---|---|
| `Modules/Native/ModuleData/skins.xml` | 基础全量：`<skins><race id="human">` 下 10 个 skin；63 个 deform_key/skin、hair/beard/eyebrow/tattoo/face/mouth 资产、颜色渐变、voice_types、zero_probability |
| `Modules/NavalDLC/ModuleData/skins.xml` | 按 skin 合并追加发型、胡须、战纹等 |
| `Modules/MultipleFix/ModuleData/skins.xslt` | 最终 XSLT：修改女性 hair/beard/tattoo/face_texture 等列表并做色板覆盖；产出有效 XML |
| `Modules/Native/ModuleData/native_strings.xml` | deform_key/页签/控件英文文本，格式 `<string id="str_facegen_skin.face_width" text="{=PY6VznGu}Face Width" />` |
| `Modules/Native/ModuleData/Languages/CNs/std_native_strings_xml-zho-CN.xml` | 中文译文，按 `{=hash}` 的 hash（如 `621DbiOw`）索引；`str_facegen_skin.*` 中文名与英文 hash 对应 |
| `Modules/Native/ModuleData/Languages/std_TaleWorlds_MountAndBlade_ViewModelCollection.xml` 及 `CNs/...zho-CN.xml` | 非 morph 控件名（Sex/Eyebrow Type/Skin Type/Voice Pitch/Teeth Type/Voice 等） |
| 游戏 `bin/Win64_Shipping_Client/TaleWorlds.*.dll`（ilspycmd 反编译） | `FaceGenerationParams`、`BodyProperties`、`StaticBodyProperties`、`DynamicBodyProperties`、`BodyGenerator`、`MBBodyProperties`、`FaceGenVM`、`FaceGenPropertyVM`、`BodyPropertiesJsonConverter`、`ScriptingInterfaceOfIMBFaceGen` 等 |
| `Modules/CalradiaKingdomExpansion/ModuleData/*.xml` | 用于验证 codec 的真实 mod 人物 `<BodyProperties>` 样本（见 4.4） |

有效 XML 生成物在 `_scratch/facegen-research/xml/skins_effective.xml`，转换/提取脚本在 `_scratch/facegen-research/scripts/`。已确认的启用模块：AffixLoot、Bannerlord.Harmony、Bannerlord.UIExtenderEx、BirthAndDeath、CalradiaKingdomExpansion、Coop、CoopBattleImmersion、CoopFamily、CoopRtsCamera、CustomBattle、HOI、LivingCharacters、Multiplayer、MultipleFix、Native、NavalDLC、SandBox、SandBoxCore、StoryMode 等。扫描各 `ModuleData` 的 `*skins*.xml*`/`*skins*.xslt` 后，只有上述 Native/NavalDLC/MultipleFix 三处对数据集有贡献；`MultipleFix/skins.xslt` 已完整应用。

### 1.2 反编译文件索引（完整文件在 `_scratch/facegen-research/decompiled/`）

- `TaleWorlds.MountAndBlade.FaceGenerationParams.decompiled.cs`
- `TaleWorlds.MountAndBlade.BodyProperties.decompiled.cs`
- `TaleWorlds.MountAndBlade.StaticBodyProperties.decompiled.cs`
- `TaleWorlds.MountAndBlade.DynamicBodyProperties.decompiled.cs`
- `TaleWorlds.MountAndBlade.BodyGenerator.decompiled.cs`
- `TaleWorlds.MountAndBlade.MBBodyProperties.decompiled.cs`
- `TaleWorlds.MountAndBlade.ViewModelCollection.FaceGenerator.FaceGenVM.decompiled.cs`
- `TaleWorlds.MountAndBlade.ViewModelCollection.FaceGenerator.FaceGenPropertyVM.decompiled.cs`
- `TaleWorlds.MountAndBlade.Json.BodyPropertiesJsonConverter.decompiled.cs`（实际反编译文件名见 `_scratch`）
- `ManagedCallbacks.ScriptingInterfaceOfIMBFaceGen.decompiled.cs`
- `ManagedCallbacks.ScriptingInterfaceObjects.decompiled.cs`
- `dotnet/TaleWorlds.DotNet.decompiled.cs`

> 行号取自本次 ilspycmd 输出；不同 ilspy 版本的行号可能略有差异，可搜同文件中的方法名定位。

---

## 2. 全量枚举结果

### 2.1 skin 列表与各列表数量（XSLT 后真实子元素，不含 XML 注释）

10 个 skin，全部属于 `race id="human"`（raceIndex 0，种族选择器只有 1 项）：

| skin | 性别 | maturity | 通用滑块 | 隐藏键 | 专用键 | hair | eyebrow | beard | tattoo | face纹 | mouth纹 | 发色 | 纹色 | 肤色 | 瞳色 | voice |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| man | male(0) | adult | 54 | 5 | 4 | 32 | 10 | 45 | 41 | 4 | 6 | 32 | 20 | 24 | 20 | 7 |
| woman | female(1) | adult | 54 | 5 | 4 | 36 | 1 | 1 | 54 | 8 | 5 | 32 | 20 | 24 | 20 | 5 |
| kid_2_male | male | teenager | 54 | 5 | 4 | 32 | 10 | 45 | 41 | 4 | 5 | 32 | 20 | 24 | 20 | 5 |
| kid_2_female | female | teenager | 54 | 5 | 4 | 36 | 1 | 1 | 44 | 5 | 4 | 32 | 20 | 24 | 20 | 4 |
| kid_1_male | male | tween | 54 | 5 | 4 | 32 | 10 | 45 | 41 | 3 | 4 | 32 | 20 | 24 | 20 | 1 |
| kid_1_female | female | tween | 54 | 5 | 4 | 36 | 1 | 1 | 44 | 5 | 4 | 32 | 20 | 24 | 20 | 1 |
| kid_3_male | male | child | 54 | 6 | 4* | 32 | 1 | 45 | 41 | 4 | 4 | 32 | 20 | 24 | 20 | 1 |
| kid_3_female | female | child | 54 | 6 | 4* | 36 | 1 | 1 | 44 | 5 | 4 | 32 | 20 | 24 | 20 | 1 |
| toddler_male | male | toddler | 54 | 5 | 4 | 32 | 1 | 45 | 41 | 1 | 1 | 32 | 20 | 24 | 20 | 1 |
| toddler_female | female | toddler | 54 | 5 | 4 | 36 | 1 | 1 | 44 | 5 | 1 | 32 | 20 | 24 | 20 | 1 |

- `*` kid_3 的 `build` 在 XML 里标注为 group_id=-1（隐藏），time_point 仍为 61；因此其“专用键”4 个中只有 weight/height/age 真正暴露，隐藏键 6 个。54+4+5 与 54+4+6 的差异来自 build 同时被计入专用与隐藏统计，**不要相加当作校验等式**；真正的槽位恒为 63。按 `shownAsGenericSlider` 统计，每 skin 通用滑块恒 54。
- **计数是有效 XML 的原始条目数，不等于每个都是具名网格。** 发现：所有男性儿童 `kid_*_male`、`toddler_male` 的 45 个 `beard_mesh` 和 41 个 `tattoo_material` 条目在原始 Native XML 里就**没有 `name` 属性**（只有 `style_tags`，例如 `Cleanshaven`/`ThinMustache`），`toddler_female` 等女性儿童的多数战纹条目也无 name；只有成年 man 是 44 个具名胡须 + 空槽、40 个具名战纹 + 空槽。`eyebrowMeshes`/`hairMeshes` 的 name 完整。本 spec 的 `hasName` 记录该事实；`emptySlot` 只对 `index==0` 且无 name 的约定空槽为 true（较早版本曾把全部无 name 条目标为 emptySlot，已修正），**不能据 `emptySlot` 判断儿童是否有胡须/战纹选项**；原生 `GetParamsMax` 在基础模块与全启用 mod 的 oracle 中确实返回上表原始长度（男性儿童 hair=32、beard=45、tattoo=41 等；女性儿童 36/1/44）。这些无名项实际渲染时按 index 继承资源还是按 style_tags 匹配未由 oracle 验证（需游戏画面验收）。
- 最后一列 voice 是 XML `voice_types` 原始条数；原生 `MBBodyProperties.GetVoiceTypeUsableForPlayerData(race, gender, age, soundNum)` 给出每个声线的 bool flag，`FaceGenVM.decompiled.cs:2277-2305` 的 `GetVoiceUIIndex/GetVoiceRealIndex` 只把 **flag=false** 的声线放进 UI 列表（flag=true 为 NPC 专用）。实测结果在 `spec.json.voiceUsabilityBySkin`：man raw7→UI 可选真实索引 [2,4,5,6]（4 项）；woman raw5→[3,4]（2 项）；kid_2_male raw5→[2,4]；kid_2_female raw4→[3]；kid_1_male/kid_1_female raw1→[]（0 项，UI 无可用声线）；kid_3_male/kid_3_female raw1→[]；toddler_male/toddler_female raw1→[]。rawFlags 也完整保存。基础模块、v5、全启用 mod 的 flags 一致。
- face/mouth 分别指 `face_textures` 和 `mouth_textures`（后者在 UI 叫 Skin Type/Teeth Type 的两个不同列表：`faceTextures` → “Skin Type”；`mouthTextures` → “Teeth Type”）。`mouth_textures` 并非只表示嘴。
- 发型第 0 项是空头发（Bald）；胡须第 0 项为 Cleanshaven；战纹第 0 项为 Cleanface（每项含 `emptySlot` 与 `styleTags`）。面纹/嘴纹第 0 项是真实纹理名（如 `head_male_a`/`mouth_mat`）。
- 所有数值都来自有效 XML 实际元素计数；LXML 的注释节点已过滤，注释文本（如 `<!-- hair_meshes ... -->`）没有被当作资产。
- 各 skin `min_scale`：man 1.07、woman 1.06、kid_2_male 0.94、kid_2_female 0.93、kid_1_* 0.78、kid_3_* 0.64、toddler_* 0.52（`spec.json.skins[*].attrs` 保留全部原始属性）。
- 战纹清空概率 `zero_probability`：man/woman/kid_2 为 0，kid_1/kid_3/toddler 为 85（存于 `skins[*].zeroProbability`）。

### 2.2 63 个 deform_key 槽位（核心）

每个 `skins[skin].deformKeys[slot]` 字段：

- `slot`（0..62）：XML 中 `deform_key` 的**真实子元素顺序**。`FaceGenerationParams.KeyWeights` 长度 320，但该皮肤前 63 个槽对应这些 deform_key；`key_time_point` 1..63 恰与 slot+1 对齐（已逐个核对）。**渲染/生成以 `keyTimePoint` 为准，UI 将滑块值写回 `KeyWeights[keyNo]` 的 keyNo 又是 XML 顺序 slot**；本数据中二者一致（slot = keyTimePoint-1）。
- `id`：XML `id` 与 `FaceGenVM` 的 `DeformKeyData.Id`/游戏文本查找 id。
- `labelEn`、`labelZh`：英文显示文本取自 `native_strings.xml` 的 `str_facegen_skin.<id>` GameText，中文按同一 `{=hash}` 查中文表；`nameAttr` 单独保存 XML 原值（有 8 处与 UI 文本不同，见 2.5）。`labelGameTextHash` 是英文 `{=...}` 的生成 hash。
- `nameAttr`：XML 的 `name` 原值（用于核对/兜底）。个别 id 与 name 在数据中可能不同，**保存原值**。
- `keyTimePoint`（1..63）、`keyMin`、`keyMax`（float；有的 min > max，例如 `face_sharpness` 0.8 / -0.8；这些是骨骼逆向/镜像滑杆的有意区间，**不能自行 swap 或统一为 -1..1**）。
- `groupId`：-1 隐藏或非普通滑块；0 Body、1 Face、2 Eyes、3 Nose、4 Mouth。本数据无 5/6 的 deform key（Hair/Taint 只有离散资产）。
- `tab`、`isHidden`（groupId=-1）、`isSpecialControl`（weight/build/height/age）、`shownAsGenericSlider`（`groupId > -1 && groupId < 7 && !isSpecialControl`；实测等于 54/skin）。
- `sliderMin=0`, `sliderMax=1` 仅对通用滑块有；原生 UI 通用 morph 是归一化 0..1 滑杆，原生写入时通过 keyMin/keyMax 映射到骨骼值；隐藏键不产生 FaceGenPropertyVM 滑块（`FaceGenVM.Refresh:1771` 附近，逐项 `GetDeformKeyData(i, race, gender, (int)age)` 读取并仅在 `GroupId>-1&&GroupId<7` 时添加）。
- `boneScales`：`<bone_scales><bone_scale ...>` 原样数组，保留 bone_type/axis/key_min/key_max。
- `extraChildren`：其它未知/附加子节点原样（保证信息不丢），`attrs` 保留 `<deform_key>` 的全部原始属性（含 `helmet_scaling_factor_*`、`deforms_hair`、`auto_activate_when_ears_are_hidden` 等）。注意部分 XML 拼写异常原样保留（例如 `eforms_hair`）。
- 另有 `skins[skin].slidersByTab` / `sectionMeta` 便于按页签分组 UI；`deformKeyUnion` 是 union 元数据。`summary.unionOnlyInSomeSkins` 字段名易误读：其 value 是**缺少该 id 的 skin 列表**（不是出现的 skin 列表）；以 `skins[*].deformKeys` 为准。

**特殊槽位（各 skin 相同位置）**：
- 隐藏：`head_scaling` tp46、`hide_ears` tp51、`old_face` tp57、`kid_face` tp58、`eyebump` tp59；`kid_3_*` 再加 `build` tp61 group=-1。
- 专用：`weight` tp60、`build` tp61、`height` tp62、`age` tp63（kid_3 build 隐藏）。它们在 FaceGenVM 中由另外的 FaceGenPropertyVM 构造（pseudo KeyNo -16 height、-17 weight、-18 build、-11 age），值经 `EnforceConstraints` 写入 `KeyWeights`。
- **64 个非特殊槽（含隐藏和通用）实际名称/范围/skin 差异**以 spec 为准。10 个 skin 的并集 65 个 id；差异项（按实际逐 skin 扫描）：`nose_shape` 仅缺于 `toddler_male`（该 skin 名 `nose`）；`lip_shape_concave_convex` 仅出现在男性 4 skin，女性与 `toddler_male` 使用 id `mouth`；`nose` 只出现在 `toddler_male`。其余 61 个 id 在 10 个 skin 中都存在。同一 id 在不同 skin 的 min/max/顺序可能不同（例如女性 `mouth` 的 `key_min=0.5, key_max=-0.8`，男性同名不同？以 spec 实际值为准）。**集成时不要只读 union 或 man，必须按 `[skinId].deformKeys[slot]`。**

### 2.3 非 morph 参数（`spec.json.nonMorphControls` 共 20 条，17 个界面控件 + 内部字段）

`FaceGenerationParams` 的真实字段顺序（`FaceGenerationParams.decompiled.cs:8-74`，`[EngineStruct("Face_generation_params", false, null)] public struct`）已保存在 `spec.json.FaceGenerationParamsFieldOrder`：`Seed, CurrentBeard, CurrentHair, CurrentEyebrow, CurrentRace, CurrentGender, CurrentFaceTexture, CurrentMouthTexture, CurrentFaceTattoo, CurrentVoice, HairFilter, BeardFilter, TattooFilter, FaceTextureFilter, TattooZeroProbability, KeyWeights[320], CurrentAge, CurrentWeight, CurrentBuild, CurrentSkinColorOffset, CurrentHairColorOffset, CurrentEyeColorOffset, FaceDirtAmount, CurrentFaceTattooColorOffset1, HeightMultiplier, VoicePitch, IsHairFlipped, UseCache, UseGpuMorph, Padding2, FaceCacheId`。`Create()`（:78 起）把所有数值/布尔置 0，`KeyWeights = new float[320]`。字段名是 native 互操作契约，接入时要逐字使用。

| 控件 id | FaceGenVM PresetKeyNo | 原生 UI 页签 | 类型/取值 | 默认 | FaceGenerationParams 字段 |
|---|---:|---|---|---:|---|
| race | -20 | Body | selector，目前仅 `human`(0) | 0 | CurrentRace |
| gender | -1 | Body | enum：0 male、1 female（`SelectedGender`；皮肤数据 gender 0/1 对应） | 0 | CurrentGender |
| age | -11 | Body | 滑杆 **0..1**，连续（最小 3，最大 128，MP 约束 25..128）；XML age tp63、有成熟度分段 | 0.0（FaceGenerationParams.Create）；BodyProperties 默认 20 | CurrentAge（注意：滑块值不等于年龄；`SetRaceGenderAndAdjustParams` 会映射/钳制 Age，实际年龄见 `UpdateRace`/成熟度逻辑） |
| height | -16 | Body | 0..1 滑杆（MP 0.25..0.75） | 0.0（FaceGenerationParams.Create）；XML key 默认值见 BodyProperties；不存普通 float，直接写 KeyPart8 6 bits | HeightMultiplier（映射后同步 key） |
| weight | -17 | Body | 0..1 滑杆 | 0.0 | CurrentWeight |
| build | -18 | Body | 0..1 滑杆 | 0.0 | CurrentBuild |
| voicePitch | -19 | Body | 0..1 滑杆 | 0.0 | VoicePitch |
| skinColor | （颜色选择器） | Body | 0..1 offset，从 `MBBodyProperties.GetSkinColorGradientPoints(race,gender,age)` 得色标 | 0.0 | CurrentSkinColorOffset |
| skinType | -3 | **Face** | 离散 0..(faceTextures数-1)，当前各 skin 4/8/3/5/1 | 0 | CurrentFaceTexture |
| eyeColor | -12 | Eyes | 0..1 offset（`GetEyeColorGradientPoints` 色标） | 0.0 | CurrentEyeColorOffset |
| eyebrowType | -15 | **Mouth**（原生 tab id 4；不是 Face/Eyes） | 离散 0..(eyebrowMeshes数-1)（1、10 或 kid_3/toddler 的 1） | 0 | CurrentEyebrow |
| teethType | -14 | **Mouth** | 离散 0..(mouthTextures数-1) | 0 | CurrentMouthTexture |
| hairType | -6 | Hair | 离散 0..(hairMeshes数-1)；实际列表可能经 filter | 0 | CurrentHair |
| hairColor | 颜色选择器 | Hair | offset（`GetHairColorGradientPoints`） | 0.0 | CurrentHairColorOffset |
| beardType | -7 | Hair | 离散 0..(beardMeshes数-1)；女性/幼儿列表仅 1 项且 `SetSelectedBeardType` 在 gender==1 强制首项 | 0 | CurrentBeard |
| tattooType | -10 | **Taint**（显示 GameText `str_face_gen_markings` = "Markings"，枚举名 Taint；中文“战痕”） | 离散 0..(tattooMaterials数-1) | 0 | CurrentFaceTattoo |
| tattooColor | 颜色选择器 | Taint | offset（`GetTatooColorGradientPoints`，注意游戏方法拼写 Tatoo） | 0.0 | CurrentFaceTattooColorOffset1 |
| voice | -9 | Body | 经过滤的声线下拉列表（`SoundPreset`），值映射到真实索引 | 0 | CurrentVoice |
| tattooZeroProbability | 内部 | — | 0..1，由 skin zero_probability 得来，用于随机战纹清空概率 | 各 skin 0/85 的归一化值以数据为准 | TattooZeroProbability |
| faceDirtAmount | 内部 | — | 浮点 | 0.0 | FaceDirtAmount |

其他非 UI 但属于完整 FaceGenerationParams：`Seed`、`HairFilter`、`BeardFilter`、`TattooFilter`、`FaceTextureFilter`、`IsHairFlipped`、`UseCache`、`UseGpuMorph`、`Padding2`、`FaceCacheId`（仅列出，不自行造选项）。`CurrentVoice` 的 `SetSelected` 在 `FaceGenVM.decompiled.cs:2155` 走 `GetVoiceRealIndex`；`GetVoiceUIIndex`/`GetVoiceRealIndex` 在 `:2277-2305`。

**控件默认值语义提醒**：上表默认来自 `FaceGenerationParams.Create()` 的全 0。**新建角色还会经过 `BodyProperties.Default`/`FromString` 等不同入口**，动态字段默认并不都相同：`BodyProperties.Default = (20, 0, 0) + 零 key`；`DynamicBodyProperties.Default = (20, 0.5, 0.5)`；`FromXmlNode` 缺省 `(30, 0.5, 0.5)`；`FromString` 缺省 `(20, 0, 0)`（详见 4.1）。不要用单一“默认 0”同时解释 UI 初始值和 Text 默认值。

**UI 滑块细节**：
- `FaceGenPropertyVM.Value` setter（`FaceGenPropertyVM.decompiled.cs:98-128`）只有在 `MathF.Abs(value-_value) > 0.01f` 时才调用 `_updateFace`；`Reset()` 恢复打开时 `_initialValue`；`Randomize()` 用 0.5*(U1+U2) 三角分布映射到 [Min,Max]。
- `FaceGenVM.UpdateFace`（`:2106` 起）分别处理 PresetKeyNo：-20 种族、-1 性别、-3 皮肤纹理、-6 发型、-7 胡须、-10 战纹、-12 瞳色、-19 声调、-9 声音、-11 年龄、-14 牙齿纹理、-15 眉毛纹理、-16 身高、-17 体重、-18 体格；通用非负 KeyNo 直接更新 `KeyWeights[keyNo]`，然后 `MBBodyProperties.EnforceConstraints(ref params)`，特定路径再刷新声音可用列表/成熟度。`UpdateFace` 中的数值传递还不能等同于 native 内部年龄缩放。
- `FaceGenVM.SetBodyProperties` 位于 `:2596`，`MBBodyProperties.GetParamsFromKey(ref _faceGenerationParams, bodyProperties, IsDressed && Equipment.EarsAreHidden, IsDressed && Equipment.MouthIsHidden)`（`:2622`）是**从 BodyProperties 填充全部 FaceGenerationParams 的入口**，也是本地 native bridge 真正需要调用的函数。
- `FaceGenVM.SetColorCodes`（`:1676` 附近）从 native 取色点并建立 hue 列表；选中时 offset = 索引/(count-1)，Reset 时 `MathF.Round(offset*(count-1))`。

### 2.4 页签顺序（`FaceGenVM.FaceGenTabs`，:17 起）

| 枚举 | id | 英文显示 | 中文 | 说明 |
|---|---:|---|---|---|
| None | -1 | — | — | 非页签 |
| Body | 0 | Body | 身体 | race/gender/age/height/weight/build/voicePitch/skinColor/voice |
| Face | 1 | Face | 脸 | 通用 deform group 1 + skinType |
| Eyes | 2 | Eyes | 眼睛 | 通用 deform group 2 + eyeColor |
| Nose | 3 | Nose | 鼻子 | 通用 deform group 3 |
| Mouth | 4 | Mouth | 嘴 | 通用 deform group 4 + eyebrowType + teethType |
| Hair | 5 | Hair | 头发 | hairType/hairColor/beardType |
| Taint | 6 | Markings（`str_face_gen_markings`） | 战痕 | tattooType/tattooColor |

`spec.json.faceGenTabs` 给出每项 `deformGroupId` 与文本 hash。注意英文显示“Markings”和枚举“Taint”不一致，中文来源 `str_face_gen_markings` hash `2blpQ3OQ` 对应“战痕”（官方中文可能叫“标记/纹身”，以中文 XML 实际内容为准；data 中 `labelZh` 为该 hash 命中值）。

### 2.5 资产/颜色/文本提取细节

- `skins[skin].hairMeshes[]`：`index, name, attrs, styleTags, emptySlot, uiImage`；`attrs` 保留 `cover_type*` 等所有属性（DLC 与 XSLT 覆写后的结果）；`styleTags` 来自 `<style_tags><style_tag>`，是过滤器可见性依据，不是所有角色都可选全部。UI 图标路径原生约定：男性 `FaceGen/Hair/Male/img{i}`、女性 `FaceGen/Hair/Female/img{j}`（FaceGenVM，按过滤后的列表重新编号，不是 XML 原始 index），胡须 `FaceGen/Beard/img{i}`（代码中 Male/Female 路径规则由 FaceGenVM 给出，数据保存原始资产名与可用标签）。`uiImage` 等仅供前端参考。
- `beardMeshes[]`、`tattooMaterials[]`、`eyebrowMeshes[]` 同理；战纹还有 `tags`（如 capon、scar、blindlefteye）及 `uiImageMale/uiImageFemale`。眉毛首项不是空槽（male_eyebrow_1 等真实资源）。女性 beardMeshes 只 1 项且无 name；儿童男性的胡须/战纹及女性儿童战纹的大量无 name 条目见 2.1 的说明。`uiImage*` 是依据 index 生成的参考路径，未运行游戏验证其资源是否全部存在。
- **标签来源**：`labelEn` 优先取 `native_strings.xml` 的 `str_facegen_skin.<id>`（`{=hash}Text` 的 Text），`nameAttr` 仅保留 XML 原值。有 8 个 id 的 XML `name` 与英文 GameText 不同（如 `height`: attr "Height Multiplier" vs UI "Height"；`mouth`: "Lips concave/convex" vs "Lips Concave/Convex"；`nose_asymetry`: XML "Nose Asymmetry" vs GameText 原样拼作 "Nose Asymetry"；`temple_width`, `lip_shape_top`, `old_face`, `kid_face`, `eyebump` 也有大小写/文案差），所以 UI 应使用 `labelEn`（游戏文本）而不是直接显示 `nameAttr`。`labelZh` 同理优先中文 hash 表。
- `faceTextures[]` / `mouthTextures[]`：`index,name,lodMaterial,tags,attrs`；`attrs.color` 常见 `0xFFFFFFFF`；`tags` 是逗号分隔的 culture/face_texture 标签。只提取了元数据，不负责复制 DDS/LOD 贴图。
- `hairColors/tattooColors/skinColors/eyeColors`：来自色板 XML 渐变节点解析后的色标数组/原始点；每个色标保留原始 RGBA/hex 或 raw 字符串（见 spec 对应对象）。它们不是人工写死的色板；UI 参数是 0..1 offset，最终颜色由 `MBBodyProperties.Get*ColorGradientPoints` 生成。
- `voiceTypes[]`：原始 voice type 条目字符串/attrs。
- `bodyProperties`、`hair_meshes` 等元素若存在 XML 注释不参与计数。
- 多语言 `labelZh`：若中文表命中 hash 则给中文，否则以英文回退（`labelMissing`/`labelZhMissing` 等统计以 spec 实际为准）。英文 deform label 取自 GameText（`labelEn`），不是硬编码翻译，也不等于 XML 的 `name` 属性（见上）。

### 2.6 皮肤/成熟度

`skins[*].maturity` 保留原字符串（adult/teenager/tween/child/toddler），`genderName`、`gender`、`raceId`、`raceIndex` 也有。`MBBodyProperties.GetMaturityType(age)` 与 `GetNumEditableDeformKeys(...)` 是 native 方法（托管包装可见）；XML 的 maturity 属性是数据声明，**native 的年龄→可用键数量/阈值没在托管代码里，未运行游戏验证**。文档线索提及“set age before packing key，editable key set/channel 63 依赖 age”，因此如果以后在游戏内生成 key，必须按目标年龄选对 skin/age。`spec.json` 的 10 个 skin 按键数据供 UI 展示独立存在。

---

## 3. 当前项目的遗漏点（对照 `src/data/appearance.ts`，只读对比，未改）

1. **数量/名字错位**：`appearance.ts` 的 `s('FaceWidth', ...)`、`s('EyeDepth', ...)` 等 58 个字符串是 PascalCase 自由命名（20 Face+15 Eye+13 Nose+10 Mouth）；有效 skins 的 `deform_key id` 是 snake_case（如 `face_width`, `face_depth`, `eye_depth`），且 `SlidersDef.morph` 用它当作官方 FaceGen morph，但 XML 并不存在这些 PascalCase id；因此不能拿 `KeyWeights[index]` 去按这个列表索引。是否与 DAE 的 101 个 morph channel 或旧版 FaceGen 名对应，需另行验证；本次没有把它当原生命名。
2. **63 槽 vs 58**：成人 skin 实际 63 个槽，其中 54 个通用可见；当前 58 项既包含原生隐藏的 `HeadScaling`/`HideEars`/`OldFace`/`KidFace`（前 4 个 group_id=-1，由 native 隐藏/约束，普通滑块不应直接暴露），又缺少 `weight/build/height/age` 作为独立控件、`eyebump`、以及若干通用/性别差异项；没有逐 skin 的 `key_min/key_max/key_time_point/group_id`、`bone_scales`、`helmet_scaling_factor_*`、`deforms_hair` 等。
3. **数值范围/顺序不可复用**：原生 min/max 往往不是 -1..1（如 man `face_width` -0.6..0.9、`face_sharpness` 0.8..-0.8 反向），且每个 skin 独立；当前统一滑杆无法保证“与原版完全一致”，更无法产生真正能回写的 512-bit key。
4. **离散项不全/自绘**：没有 skins 中的逐 skin 发型/胡须/眉毛/战纹/纹理资产（含 DLC/XSLT 生效后的结果）、可用标签；颜色是自绘 16/8/12/8/6 项，而非色板原始色标（且没有独立的唇色 FaceGenerationParams 字段；唇色属于 mouth 纹理/牙齿贴图等）；没有声音列表、声音可用过滤、战纹清空概率、filter 参数。`face_type/eyebrow_type/hair_type...` 不是 58 个 morph 的替代，需要全部列入。
5. **缺编码**：当前没有 `BodyProperties` 文本、128 位 key、动态字段的打包/解包，无法导出真实 512-bit key 或从 key 还原 54 个 morph（见 4/5 节；后者需 native 运行时或后续逆向）。
6. **UI 分组**：原生变形只有 5 个 deform tab（Body/Face/Eyes/Nose/Mouth）+ Hair/Taint 两个离散页签；当前可把 `HeadScaling` 等隐藏键放入 UI 会产生与游戏不一致的编辑性。Skin Type 在 Face、Eyebrow/Teeth 在 Mouth，色板分别在 Body/Eyes/Hair/Taint。

**正确接入方向**：直接消费 `spec.json.skins[skinId]`（或 `facegen-data.ts`），按当前 race/gender/年龄→skin 选定 63 元数组；UI 只渲染 `shownAsGenericSlider` 的 54 项并读其 `keyMin/keyMax` 显示实际范围；special 控件单独绑定；离散列表按 skin 渲染各自 index 和计数；头发过滤按 styleTags/filter 另行实现或先原样展示。对于“所有 mod”，需把 XSLT 后数据作为有效数据；运行时扩展 hook 无法通过静态 XML 得到，需审计 C# mod（本次没有）。

---

## 4. BodyProperties / 原生脸码

### 4.1 文本格式与托管证据

反编译 `BodyProperties.decompiled.cs`（下称 BP）：

- 字段：`DynamicBodyProperties` 的 `Age/Weight/Build` + `StaticBodyProperties` 的 `KeyPart1..KeyPart8`（8 × ulong）。`BodyProperties` 本身不包含 race/gender；生成器与角色装备/皮肤选择决定它们。
- `DynamicBodyProperties.Default = (20, 0.5, 0.5)`；`BodyProperties.Default = new BodyProperties(new DynamicBodyProperties(20f, 0f, 0f), default)`（BP:49）；构造后 key 全 0。
- `BodyProperties.MaxAge = 128`、`MaxAgeTeenager = 21`（同文件常量；文本/限制用）。
- `ToString()`（BP:155 起）：`"<BodyProperties version=\"4\" "` + Dynamic.ToString() + Static.ToString() + `" />"`。实测完整默认串（见 `vectors.json.constants`）为
  `<BodyProperties version="4" age="20" weight="0" build="0"  key="000…000"  />`（动态尾部空格 + 分隔空格 + 静态尾部空格，所以双空格是官方原样；不要“美容”成单空格。）
- `DynamicBodyProperties.ToString()` 格式：`age="` + `Age.ToString("0.##", InvariantCulture)` + `" weight="` + `Weight.ToString("0.####")` + `" build="` + `Build.ToString("0.####")` + `" `。不变量文化/`0.##`/`0.####` 需严格照抄，否则 round-trip 字符串不一致。
- `StaticBodyProperties.ToString()`（`StaticBodyProperties.decompiled.cs:159-171`）：`key="` + 8 个 `X16`（大写、每段 16 位、零填充）拼接 + `" `。
- `FromXmlNode(XmlNode)`（BP:57-82）：从 `age/weight/build/key` 属性读动态默认 **30 / 0.5 / 0.5**（不是 BodyProperties.Default 的 20/0/0）；key 必须长度 128，拆为 8 段各 16 hex 用 `ulong.TryParse(..., NumberStyles.AllowHexSpecifier, InvariantCulture)`；key 长度不对/任一段解析失败时 Static 回退为全零。静态 `StaticBodyProperties.FromXmlNode` 在 `StaticBodyProperties.decompiled.cs:102` 起。
- `FromString(string)`（BP:84-123）：仅当字符串以 `<BodyProperties ` 或 `<BodyPropertiesMax ` 开头（忽略大小写）才接受，然后 `XmlDocument.LoadXml` → `FromXmlNode`；之后把动态字段重置为 **20 / 0 / 0**；**`version` 属性被忽略/不校验**（现网有 version="3"/"4" 的串，遇到未知 version 不要当错误）；否则 `Debug.FailedAssert("unknown body properties format:\n"+keyValue)` 并抛异常/返回默认（以反编译控制流为准，我们的解码器对不支持的输入显式报错）。空白、属性顺序随 XML 解析天然兼容。
- `BodyPropertiesJsonConverter`：JSON 形式为 `{"_data":"<BodyProperties version=\"4\" ... />"}`（写入时 `_data` 是 `ToString()` 的完整字符串；读取经 FromString）。见 `vectors.json.constants.defaultBodyPropertiesJsonObject`。
- 解析得到的动态值默认差异：`FromString` 缺省 20/0/0；`FromXmlNode` 缺省 30/0.5/0.5；`DynamicBodyProperties.Default` 20/0.5/0.5；`BodyProperties.Default` 20/0/0。合成测试覆盖这些。
- 四舍五入：.NET `ToString("0.##"/"0.####")` 采用中点舍入（并非所有语言 `toFixed` 一致）。我们实现了 decimal 字符串格式化兼容器并用 `vectors.constants.dynamicFormattingExample` 测试；若要把任意浮点重新格式化到完全一致，必须使用验证过的规约函数，避免直接用 JS 默认 `toFixed` 造成尾差。

### 4.2 512-bit 静态 key

- key = 8 个 `KeyPart1..KeyPart8`，每段 64 bit；文本是每段 16 个十六进制大写数字（**高位在前**），拼接 128 hex。即总 512 bit。
- 托管层只硬编码解析了**身高字段**：`KeyPart8` 的 `startBit=19, numBits=6`（`BodyProperties.cs:213 GetBitsValueFromKey`）；归一化 `height = bits / 63f`。
- `ClampHeightMultiplierFaceKey(StaticBodyProperties s)`（BP:192-205）：取上述 6 bits → /63；若 <0.25 或 >0.75，则把 bits 设为 round(0.5*63)=31（即 0.5 附近），然后返回新 Static；否则返回原值。**官方代码 bug**：它构造 `new StaticBodyProperties(KeyPart1..KeyPart6, keyPart, KeyPart8)` 把重写的 part 放到第 7 参数却同时传旧 KeyPart8 第 8 参数，结果改写的是 KeyPart7 而非 KeyPart8。我们的 `clamp_height_multiplier_face_key` 按官方行为保留（含 bug）并在文档标明；**自己修改 height 应直接写 KeyPart8 而不是调这个函数**。`ClampForMultiplayer`（BP:184-190）：age 钳到 22..128、weight/build 置 0.5，再调用上述 height clamp。
- `SetBits(ulong part, int startBit, int numBits, ulong value)` 位于 BP:206：清除掩码后 OR 入；`GetBitsValueFromKey` 为 `(part >> startBit) & ((1<<numBits)-1)`（用 ulong 计算）。`StaticBodyProperties.decompiled.cs:13,15` 里还有常量 `WeightKeyNo = 59`, `BuildKeyNo = 60`（托管静态类保留的旧 keyNo 常量，不是当前 bits 布局的文档）。
> 托管代码明文只提到 height；完整布局由 native 实现。2026-12-18 用游戏内 `FaceGenOracle` 调用 `MBBodyProperties.ProduceNumericKeyWithParams` / `GetParamsFromKey` 实测恢复并验证了全部字段（原 `spec.BodyProperties.secondaryNativeBitClaims` 已被 `nativeCodec` 取代）。
- **位序与 KeyPart**：将 128 hex 作为 512-bit 无符号整数时 **LSB=0 是最右一位**。打印串从左起第 1 段 `KeyPart1` 对应全局 bits448..511，最后一段 `KeyPart8` 对应 bits0..63。`KeyPartN` 内的 `startBit` 是相对该 64-bit 段从低位起算；`part=8-floor(g/64), bitInPart=g%64`。旧文和源码说“KeyPart8 bits19..24”就是这里的全局 bits19..24，二者不矛盾。
- **63 个 deform 权重**：`KeyWeights[i]` 4 bit，共 252 bit，位于全局 bits192..447。起点（LSB=0）：索引0..15 → 384,388,...,444；16..31 → 320,324,...,380；32..47 → 256,260,...,316；48..62 → 192,196,...,248。**索引顺序=原生 `GetDeformKeyData(i)` / skins deform_key 枚举顺序，不是 KeyTimePoint 排序**（本数据 slot 与 timePoint-1 对齐，但请使用 `spec` 的 `bitStartLsbByIndex`）。编码 `nibble=clamp(ceil(w*15-0.5),0,15)`（精确中点向下，0.5→7；`0.4→6`）；解码 `nibble/15`。量化必然有损，存储的是 normalized 0..1 FaceGenerationParams.Value；native 再按 skin 的 keyMin..keyMax 映射到骨骼。
- **8 个离散字段**（全局 bits LSB 起）：`CurrentVoice` 0..2(3bit)、`CurrentMouthTexture` 6..8(3)、`CurrentEyebrow` 12..15(4)、`IsHairFlipped` 18(1)、`CurrentHair` 448..453(6)、`CurrentBeard` 454..459(6)、`CurrentFaceTexture` 460..462(3)、`CurrentFaceTattoo` 472..477(6)。值为该 skin 对应 XML 列表的原始索引。
- **6 个连续字段**（6 bit，存储 `trunc(fround(fround(v)*63))`，解码 `bits/63`）：`HeightMultiplier` 19..24、`VoicePitch` 25..30、`CurrentFaceTattooColorOffset1` 466..471、`CurrentHairColorOffset` 478..483、`CurrentEyeColorOffset` 490..495、`CurrentSkinColorOffset` 496..501。`VoicePitch` 在 key 内但不在 BodyProperties 动态属性。连续字段的 float32 乘法+向零截断必须保留（`0.6031746→38`、`0.5→31`；直接用双精度 `Math.trunc(v*63)` 会在若干值上错）。
- **4 个 filter**：`TattooFilter` bits64..95、`FaceTextureFilter` 96..127、`HairFilter` 128..159、`BeardFilter` 160..191，原本是 `FaceGenerationParams` 的 int32。原生 **quirk**：同一 64-bit 段 low-word（Tattoo/Hair）的 bit31 同时 OR 到 high-word（FaceTexture/Beard）的 bit31；`GetParamsFromKey` 对四个都返回 `raw32 & 0x7fffffff`。例：`HairFilter=-1` → bits128..159 + bit191，解码得 `HairFilter=2147483647, BeardFilter=0`；`TattooFilter=-2147483648, FaceTextureFilter=1` → bits95,96,127 → 解码 `TattooFilter=0, FaceTextureFilter=1`；`BeardFilter=-1` 不越出 bit191；`FaceTextureFilter=-1` 不越出 bit127。因此正常有效 mask 31-bit，负数输入原生本身有损；编码器仍按原样 `put(96,32, rawFaceTexture | (rawTattoo & 0x80000000))`、`put(160,32, rawBeard | (rawHair & 0x80000000))` 复现以做到逐位一致。`decodeFaceGenCode` 返回 31-bit 值（0..2147483647）。
- **保留位**：`spec.BodyProperties.nativeCodec.reservedBitRangesLsbInclusive=[[31,63],[252,255],[463,465],[484,489],[502,511]]`，fresh FaceGenerationParams 写 0，编码器恒写 0，解码忽略。其它字段间未用的小 bit 同理保持 0。
- **不在静态 key 里**：`CurrentAge`、`CurrentWeight`、`CurrentBuild`、`CurrentRace`、`CurrentGender`、`Seed`、`UseCache`、`UseGpuMorph`、`Padding2`、`FaceCacheId`、`TattooZeroProbability`、`FaceDirtAmount`。oracle 证实 age/weight/build/dirt 扫描 produce 同一 key；动态 age/weight/build 存 BodyProperties 属性，race/gender 决定用哪个 skin 布局，Seed/缓存字段不影响 key。`GetParamsFromKey` 会用动态 `BodyProperties.weight/build` 覆盖对应 deform 槽的 nibble 解码值（`applyFaceGenDynamicOverrides`），`earsHidden=false` 时把 `hide_ears` 槽清 0；Age 不写入 key 但影响成熟度/skin/可编辑键集。
- **结论**：`src/core/bodyProperties.ts` 的 `encodeFaceGenCode/decodeFaceGenCode` 实现了上述映射；`oracle.v5.json` 验证 10 skin × 80 组合、40,950 个 deform 单变量/组合样本、3,580 个连续值扫描（含 float32 边界）、330 个 flag 探针、230 个 filter 解码样本；结果逐位一致。它不是“猜位偏移”，而是与原生函数输出逐 key 比对的回归结论。

### 4.3 实现文件 API 摘要

- **TS 正式实现（唯一完整实现）**：`calradia-wardrobe/src/core/bodyProperties.ts`（527 行，零依赖，BigInt）。`encodeFaceGenCode(input: FaceGenCodeInput): string` 接受 `KeyWeights`(至少 63 项) + 可选 `CurrentVoice, CurrentMouthTexture, CurrentEyebrow, CurrentHair, CurrentBeard, CurrentFaceTexture, CurrentFaceTattoo, CurrentFaceTattooColorOffset1, CurrentHairColorOffset, CurrentEyeColorOffset, CurrentSkinColorOffset, HeightMultiplier, VoicePitch, IsHairFlipped, TattooFilter, FaceTextureFilter, HairFilter, BeardFilter`；省略字段用中性默认（离散0、连续/权重0.5、filter0）。`decodeFaceGenCode(key): FaceGenCodeFields` 返回同样字段（权重 nibble/15，连续 bits/63）；`defaultFaceGenCodeFields()`、`quantizeDeformWeight()`、`quantizeFaceGenUnit63()`、`applyFaceGenDynamicOverrides(fields, deformIds, dynamic)`、常量 `FACE_GEN_DEFORM_COUNT=63`、`FACE_GEN_DEFORM_BIT_OFFSETS`。`FaceGenCodeFields`/`FaceGenCodeInput` 为类型。key 编码不修改输入，也不处理年龄。
- **TS 同文件保留托管容器层**：`parseBodyProperties`, `parseBodyPropertiesJson`, `bodyPropertiesFromCode`, `bodyPropertiesToString`, `bodyPropertiesToXml`, `bodyPropertiesCode`, `bodyPropertiesToJson`, `extractBodyProperties`, `bodyPropertiesFromXmlNodeLike`, `staticBodyPropertiesFromHex`, `staticBodyPropertiesToHex`, `staticBodyPropertiesFromHexReference`, `replaceStaticPart`, `getBitsValueFromKey`, `setBits`, `defaultDynamicBodyProperties`, `defaultBodyProperties`, `dynamicBodyPropertiesToString`, `heightMultiplier`, `withHeightFraction`, `withDynamic`, `toSliderModel`(只返回 age/weight/build/height，**不是完整 63 滑块模型**), `clampForMultiplayer`, `clampForMultiplayerFixed`, 类型 `BodyProperties`/`StaticBodyProperties`/`DynamicBodyProperties`。
- `research/facegen/body_properties.ts` 现在只是 `export * from '../../src/core/bodyProperties'` 的互操作 shim，便于 research 脚本与老 import 路径使用；不要再复制实现。
- **Python** `research/facegen/body_properties.py`（仅标准库）：保留 `BodyProperties` 数据类、`from_string/from_xml_node/to_string/to_json_object/from_json_object/to_xml/from_xml`、默认常量、`get_bits/set_bits/height_bits/with_height_bits/height_multiplier/with_height_multiplier/clamp_height_multiplier_face_key/clamp_for_multiplayer` 等托管容器层 API；全量 63 槽 bit layout 编码在 TS（Python 侧不作为用户 API 提供，避免两套漂移）。`verify.py` 校验 spec 与托管层，`verify.mts` 校验 TS 托管层，`verify_oracle.mts` 读取 oracle JSON 并校验 TS 全量 codec 与原生输出逐位一致。
- 如果前端需要“当前 FaceGenerationParams → 完整脸码”，把 UI 状态映射成 `FaceGenCodeInput`（KeyWeights 为 normalized，连续值为 `selectorIndex/(count-1)` 或 age相关原生归一化值），调用 `encodeFaceGenCode`；反向读码用 `decodeFaceGenCode` + `parseBodyProperties(text)`，并把 raw fields 转回 UI 索引（连续: `Math.round(v*(count-1))`）。`Age/Weight/Build` 不属于 encode 输入，需要更新 `BodyProperties.dynamic` 并序列化；weight/build 的 key 槽由 native 回读时覆盖，不要用它反推动态属性。

### 4.4 测试向量与结果（`vectors.json`、`oracle*.json`）

托管层真值来源（`vectors.json.realVectors`）：

| id | 来源 | age | weight | build | height bits | height |
|---|---|---:|---:|---:|---:|---:|
| cke_amazonian_commanders | `Modules/CalradiaKingdomExpansion/ModuleData/Amazonian_CustomBattle_Commanders.xml:5` | 20 | 0 | 0 | 35 | 35/63 ≈ 0.55556 |
| cke_amazonian_lords | `Modules/CalradiaKingdomExpansion/ModuleData/Amazonian_Lords.xml:52`（该文件 83 处匹配的首个） | 20 | 0 | 0 | 35 | 35/63 |
| forum_bodyproperties_with_dynamic | 骑砍中文站帖子 thread-2105833 贴出的 BodyProperties；版本不明，仅作含动态字段的语法/往返向量，未当作本机游戏生成真值 | 23.88 | 0.1375 | 0.5867 | 49 | 49/63 ≈ 0.77778 |

- 三条向量的 128 hex key 在 `vectors.json.realVectors[].expected.key`；`expected.gameToString` 给出官方双空格原样。合成向量另覆盖空 key/全 F、8 段 X16、混合大小写、version 属性、`BodyPropertiesMax`、缺省属性、JSON `_data`、默认值差异、XSLT/产物 sha256 等。
- 实际执行结果：`python verify.py` → **312 checks OK**；`node verify.mts` → **324 checks OK**；`npm run check`（tsc）→ PASS。这些测试不依赖 oracle JSON。
- **原生 oracle 回归** `node verify_oracle.mts ./bridge/oracle/oracle.v5.json` → PASS：80/80 组合 keys、10 skin 的 `keys[i].id/groupId/keyTimePoint` 与 spec 逐项相等、40,950 deform、3,580 continuous、330 flag、230 filter decode，共 **53,702 assertions**。`oracle.fullmods.v1.json`（全部已启用 mod）→ PASS **51,672 assertions**（140 flag/0 filterDecode；该 v1 不含 filterDecode 探针）。`oracle.v3.json` → PASS 51,712。v2（基础模块、较早期探针集）同样 PASS 51,672。
- oracle 原始采样 JSON 较大（v5 约 7.9 MB），每 skin 保存原生返回的 keys、deform/continuous 扫描、flag 探针和 filter 解码等；精确字段以 `verify_oracle.mts` 为准。
- 仍未验证（oracle 未测）：`EnforceConstraints` 后 UI 连续值的具体钳制/归一规则、随机生成分布、`SetRaceGenderAndAdjustParams` 年龄映射、实际角色渲染外观、颜色渐变的最终取色。不要把 codec 通过解释为整个 UI 流程完全等价。

---

## 5. 原生脸码逆向路径：静态失败 → 游戏内探针成功

### 5.1 早期尝试：直接调用 DLL / 静态反汇编为什么不够

目标最初是离线从本机 `TaleWorlds.Native.dll` 调 `MBBodyProperties::GetParamsFromKey` / `ProduceNumericKeyWithParams`。实测证据（详见 `native_probe.md`、`_scratch/facegen-research/scripts/probe_exports.py`、`probe_ctypes_native.py`）：

1. `bin/Win64_Shipping_Client/TaleWorlds.Native.dll`（14,219,104 字节，PE x64，ImageBase 0x180000000）导出表只有 36 个符号：26 个 NVIDIA NGX、`WotsMain*`、`get_ftdn_managed_interface`（RVA 0x73fb60）、`pass_managed_initialize_method_pointer`、`pass_managed_library_callback_method_pointers`、`pass_controller_methods`、`create_game_application`。**没有** `MBBodyProperties`/FaceGen/native 映射函数的导出。
2. `ctypes.WinDLL` 能加载 DLL，但 `getattr(dll, ...)` 不存在；调用 `get_ftdn_managed_interface()` 在无引擎初始化时返回 0（NULL）。它只是 CLR host 的全局指针 getter，不是 FaceGen API。
3. 托管 `MBBodyProperties` 方法是 `MBAPI.IMBFaceGen.*` 的转发；`ManagedCallbacks.ScriptingInterfaceOfIMBFaceGen` 的回调指针由 native 在引擎初始化时通过 `EngineApiMethodInterfaceInitializer`→`CallbackManager.SetFunctionPointer`→`Marshal.GetDelegateForFunctionPointer` 填入（`ScriptingInterfaceObjects.enm_IMono_MBFaceGen_*`，如 `get_params_from_key=401`、`get_params_max=402`、`produce_numeric_key_with_params≈425`）。**在游戏外这些指针为 null，不能从 ctypes 调用。**
4. 对 native 的静态扫描（`scan_ids.py`）只找到零散立即数命中；14 MB 无符号/无 PDB，无法完整恢复 512-bit 映射。社区 TAOM 文档也只说 managed 仅解 height，未提供实现。因此放弃直接 DLL 桥，改为在引擎初始化后调用真实托管 API。

### 5.2 成功路线：游戏内 `FaceGenOracle` 探针

- 源码：`research/facegen/bridge/FaceGenOracle/FaceGenOracleSubModule.cs`、`FaceGenOracle.csproj`（net8.0，引用游戏 `bin/Win64_Shipping_Client` 的 TaleWorlds.*.dll）、`SubModule.xml`。构建时用 `_scratch/bannerlord-assets/dotnet8/dotnet.exe build -c Release --no-restore -v:q`，把 DLL 装到 `Modules/FaceGenOracle/bin/Win64_Shipping_Client/`，由游戏加载。探针模块只用于研究，读取/调用 FaceGen API 并把结果写为 `oracle.json/.log/.done`。
- 启动方式：`bannerlord.exe /singleplayer _MODULES_*Native*SandBoxCore*CustomBattle*Sandbox*StoryMode*FaceGenOracle*_MODULES_`（基础采样，只加载 Native/SandBoxCore/CustomBattle/Sandbox/StoryMode + 探针；这些基础模块已包含 Native、NavalDLC？实际基础命令所列模块见原始日志，以归档 log 为准——v2 计数是“基础模块”值，随后 fullmods 才是全部已启用 mod 值）。全部启用 mod 采样则按 `LauncherData.xml` 加载：Native、SandBoxCore、CustomBattle、Sandbox、StoryMode、Coop、CoopFamily、LivingCharacters、AffixLoot、CoopBattleImmersion、HOI、NavalDLC、MultipleFix、CalradiaKingdomExpansion、CoopRtsCamera + FaceGenOracle（Harmony/UIExtenderEx/BirthAndDeath 未启用）。v2/v3/v4/v5 是基础采样；`oracle.fullmods.v1.json` 是全部启用 mod 采样。每次等 `oracle.done` 后终止游戏进程（历史进程已全部结束）。
- 归档真值（均在 `research/facegen/bridge/oracle/`）：`oracle.v2.json`（基础全量枚举 + 编码/解码基线）、`oracle.v3.json`（初步负 filter 探针）、`oracle.v4.json`（25+ filter 值/组合）、`oracle.v5.json`（最新完整探针，含 `flagDecodes`）、`oracle.fullmods.v1.json`（全启用 mod 基线编码/枚举）。每个 json 对应的 `.log`/`.done` 保留同一目录；v2 在安装模块时的副本另存 `installed-v2/`。
- 探针对照的 API/数据：`MBBodyProperties.GetParamsMax(race, gender, age, ...)`（输出 hair/beard/eyebrow/faceTexture/mouthTexture/faceTattoo/voice 数目）；`GetDeformKeyData(i, race, gender, age)`（逐项 id/groupId/keyTimePoint）；`GetVoiceTypeUsableForPlayerData(...)`（原始 flags）；以及 `MBBodyProperties.ProduceNumericKeyWithParams(ref FaceGenerationParams, ...)` / `GetParamsFromKey(ref FaceGenerationParams, BodyProperties, earsHidden, mouthHidden)`（真实 encode/decode）。探针代码可在模块源码中核对调用方式和采样方法。
- **实测数据**：
  - 全启用 mod 的基础计数（hair, beard, eyebrow, faceTexture, mouthTexture, faceTattoo, voice）逐 skin：man 32,45,10,4,6,41,7；woman 36,1,1,8,5,54,5；kid_2_male 32,45,10,4,5,41,5；kid_2_female 36,1,1,5,4,44,4；kid_1_male 32,45,10,3,4,41,1；kid_1_female 36,1,1,5,4,44,1；kid_3_male 32,45,1,4,4,41,1；kid_3_female 36,1,1,5,4,44,1；toddler_male 32,45,1,1,1,41,1；toddler_female 36,1,1,5,1,44,1。每 skin 63 个 deform 键，`keys[i].id/groupId/keyTimePoint` 顺序与有效 XML 完全一致。基础 v2 计数中 Native-only 的男 hair 29、beard 42、female hair 22、voice 34（成年女）等；全启用 mod 后 10 个 skin 都等于 `spec.json.counts`（DLC 与 MultipleFix XSLT 的生效结果）。
  - `voiceUsabilityBySkin`（原始 flags true=NPC-only；UI 仅列 false）：man flags [true,true,false,true,false,false,false] → UI 可选真实索引 [2,4,5,6]；woman [true,true,true,false,false] → [3,4]；kid_2_male [true,true,false,true,false] → [2,4]；kid_2_female [true,true,true,false] → [3]；其余 6 个 skin（kid_1_male/female、kid_3_male/female、toddler_male/female）各 1 个 raw flag=true → **UI 可选集合为空**。v2/v5/fullmods 一致。`FaceGenVM.GetVoiceUIIndex/GetVoiceRealIndex`（`FaceGenVM.decompiled.cs:2277-2305`）只把 flag=false 编入 UI 列表，`SoundPreset` 的 UI max=可用数-1。
  - 全量 codec 验证：`verify_oracle.mts ./bridge/oracle/oracle.v5.json` → 80/80 组合、10 skin 63 键元数据一致、40,950 deform 值（单变量与组合、范围边界、随机采样 5,040 点）、3,580 连续值（含量化中点附近与 float32 敏感值）、330 flag 探针、230 filter 解码样本，共 **53,702 assertions PASS**；`oracle.fullmods.v1.json` → **51,672 PASS**；v3 → 51,712 PASS；v2 → 51,672 PASS（旧版本探针集较少字段，断言计数不同）。
  - v5 确认 age/weight/build/dirt 扫描在每 skin 各只产生一个 key（即这些不入 key）；filter 负值规则见 §4.2；动态覆盖见 §4.2；`GetParamsFromKey` 的 31-bit filter 解码见 §4.2。

## 6. 后续实现建议（按优先级）

1. **数据层**：以 `spec.json.skins` 为唯一 source of truth；删掉/旁置 58 个 PascalCase 自造 morph 与自绘色板。按 `skins[当前skin].deformKeys` 63 槽驱动；通用 morph **只有 54 个**，`weight/build/height/age` 由专用控件编辑，`head_scaling/hide_ears/old_face/kid_face/eyebump` 为隐藏键（kid_3 的 build 隐藏但仍占槽）。按 skin 保存 `keyMin/keyMax`（反向区间不可 swap）、中文 label/timePoint。切换 skin 时按 id/slot 迁移或重置，不能跨 skin 按 index 盲搬。
2. **全脸码 codec 接入**：import `{ encodeFaceGenCode, decodeFaceGenCode, parseBodyProperties, applyFaceGenDynamicOverrides, quantizeDeformWeight, quantizeFaceGenUnit63 }` from `src/core/bodyProperties`。UI 的 state → `KeyWeights`（归一化 0..1）/连续 offset（0..1）/索引离散字段 → `encodeFaceGenCode` → 取得 128 hex；再 `parseBodyProperties`/自建动态值给出 age/weight/build → `bodyPropertiesToString`/`bodyPropertiesToXml`。导入时 `parseBodyProperties` 取动态属性 + `decodeFaceGenCode` 填 fields；将连续 offset 转成 UI 色板索引 `round(offset*(count-1))`；年龄/性别/种族由用户选择提供 skin 上下文。确保 UI 滑块显示的 4-bit 量化值与发送值一致（encode 为 `ceil(w*15-0.5)`；游标可 step=1/15 或显示时用 `nibble/15`）。
3. **动态属性与回读修正**：age/weight/build 只存 BodyProperties 属性，不在 key；weight/build 的 key 槽会被 native `GetParamsFromKey` 用动态属性覆盖，`hide_ears` 在 earsHidden=false 时清零。用 `applyFaceGenDynamicOverrides(fields, deformIds, dynamic)` 复现 UI 回读；不要从 nibble 反推体重/体格。`VoicePitch` 在 key 内，无 XML 属性；若 UI 存它请自存到角色附加状态或接受 key 内往返。
4. **非 morph UI**：按 7 页签与 `nonMorphControls` 重建；资产列表严格按 `skins.<skin>` 取（含 child 无 name 条目、按 index 保留）；voice 使用 `voiceUsabilityBySkin[skin].uiSelectableRealIndices` 生成下拉，并映射到 raw `CurrentVoice`；颜色以色板 selectorIndex→offset→encode；tattoo 随机 zeroProbability 使用 skin.zeroProbability/100；skinType 在 Face、eyebrow/teeth 在 Mouth 等以 `spec.nonMorphControls[].tab` 为准。
5. **真码可用性边界**：编码器已验证“给定 FaceGenerationParams 的 key 内字段 → 原生同 key”。游戏内真实最终值还会受 `EnforceConstraints`、年龄成熟度切换、随机生成/约束影响；若 UI 只是设滑块，可先按当前 state 编码并注明未调用 `EnforceConstraints`；若要和游戏内捏完后的最终码逐字符一致，需在游戏内或在应用里实现/验证 constraints。不要把“全量 codec 通过”宣传为“所有游戏随机/约束/渲染均复刻”。
6. **测试/回归**：保留 `verify.py`、`verify.mts`、`verify_oracle.mts`；CI 至少跑 `verify.mts`、`verify_oracle.mts v5`、`npm run check`；任何 codec 改动都重跑。新增 UI 状态→codec→UI 的组件测试：用 oracle 内的真实 keys 解码→编码无损（对 nibble 合法值），并用 `vectors.json.realVectors` 做文本容器往返。
7. **mod 审计边界**：全启用 mod 的 oracle 证明数据计数/键顺序/codec 与基础一致；仍建议后续静态审计已装 mod C# 是否重写 FaceGen UI 或新增自定义选项（本次只逐个读 XML；oracle 是运行时事实来源）。若发现 mod 自定义 UI 需要再扩展。

## 7. 交付文件与复现命令

`D:\File\WorkSpace\dsh-im\calradia-wardrobe\research\facegen\`：

| 文件 | 说明 |
|---|---|
| `spec.json` | 机器可读全量（1,981,970 B）：`faceGenTabs`、`genderEnum`、`nonMorphControls`、`FaceGenerationParamsFieldOrder`、`BodyProperties.nativeCodec`、`skins`（10×63）、`voiceUsabilityBySkin`、`deformKeyUnion`、`sources`、`summary` 等 |
| `facegen-data.ts` | 与 spec 同内容的 TS 模块 |
| `src/core/bodyProperties.ts`（正式代码，lead 授权） | 完整 512-bit native encode/decode + BodyProperties 容器/动态字段/JSON/clamp，零依赖 |
| `body_properties.ts` / `body_properties.py` | TS re-export shim；Python 托管容器/辅助 API |
| `vectors.json`、`verify.py`、`verify.mts` | 托管层向量与回归（Python 312 / TS 324 checks） |
| `verify_oracle.mts` | 对照原生 oracle JSON 验证完整编码器与解码器（v5 53,702 assertions） |
| `bridge/FaceGenOracle/` | 游戏内探针 mod 源码、csproj、SubModule.xml |
| `bridge/oracle/` | 原生输出真值 v2/v3/v4/v5/fullmods 及日志、done |
| `README.md` / `REPORT.md` / `native_probe.md` | 接入说明 / 本报告 / 早期直接 DLL 调用失败记录（历史，不代表最终路线） |

临时研究目录：`D:\File\WorkSpace\dsh-im\_scratch\facegen-research\`（`decompiled/` 反编译、`xml/` 有效 XML、`scripts/` 提取与 native 探测、`external/` 社区资料、`pylibs/` 等）；另有 `_scratch\bannerlord-assets\dotnet8` 构建工具。本机临时修改：安装 `Modules\FaceGenOracle` 探针并启动过游戏；正式生产代码改动仅 `src/core/bodyProperties.ts`。工作目录 `calradia-wardrobe\research\facegen`，使用 Python `C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe`、Node `D:\Environment\nodejs\node.exe`。

```powershell
cd D:\File\WorkSpace\dsh-im\calradia-wardrobe\research\facegen
python verify.py                # 312 checks OK
node verify.mts                 # 324 checks OK
node verify_oracle.mts ./bridge/oracle/oracle.v5.json          # PASS
node verify_oracle.mts ./bridge/oracle/oracle.fullmods.v1.json # PASS
python build_spec.py            # 需 lxml；重新生成 spec.json + facegen-data.ts（保留 oracle 声线/编码表）
npm run check                   # 在 calradia-wardrobe 根目录，tsc --noEmit PASS
```

## 8. 未验证事项 / 限制（重要，勿夸大）

- **实际 UI 外观/操作未截图验收**：morph 中文标签、页签、色板、资产图标与模型渲染来自 XML/反编译；oracle 验证的是原生 API 数据与编码，不是画面逐像素核对。`FaceGenVM` 的年龄→成熟度/键集切换逻辑未跑完整 UI 流程。
- **未实现 native `EnforceConstraints`、随机生成、`SetRaceGenderAndAdjustParams` 的年龄映射**；oracle 只确认这些扫描不直接改 key 中已存字段，以及纯编码/解码行为。真实游戏对任意 UI 状态可能先改值再编码。
- 4-bit 权重必然量化（1/15 步进，0.5 中点向下至 7）；float32 连续量化已按 oracle 测试值实现，但数学上对每个可能 float 输入的完全证明依赖有限样本回归。
- filter 输入含 bit31（负 int32）在原生有损（解码只回 31 bit）；有效 mask 为 0..2147483647。`decodeFaceGenCode` 对坏长度/非 hex 抛错，`parseBodyProperties` 对非法 key 按托管行为返回全零 static。
- 未逐个反编译全部已装 mod 的 C# hook/自定义 UI；`fullmods` oracle 证明在本机全部启用 mod 下 10 skin 的计数/键/编码与基础一致，但不覆盖未启用的 mod 或未采样到的运行时分支。
- 部分儿童 beard/tattoo 条目原文无 name；oracle `GetParamsMax` 返回原始长度（45/41 等）证实引擎计数，但这些 index 的实际渲染画面未看。
- 颜色渐变仅枚举原始色标与 offset；native `GetSkinColorGradientPoints` 的最终取色未采样，应用端按色标插值/游戏同款公式需再验证。
- oracle 采样是有限集合（v5 约 5 万断言）；它提供强证据但不是形式化证明。若 lead 集成后遇到新的原生行为证据，应以其为准更新 spec/报告。
- **环境残留**：`Modules\FaceGenOracle` 探针模块仍在游戏目录；在把游戏环境恢复原状前，运行普通游戏时它会随启动被加载并可能写入 `oracle.json`。正式交付/运行游戏前建议把该目录移除（本次按 lead 授权保留源码与输出在 `research/facegen/bridge/`，不要在未检查前删除探针归档）。修改正式代码前建议 `git diff --stat` 确认只有授权的 `src/core/bodyProperties.ts`。
