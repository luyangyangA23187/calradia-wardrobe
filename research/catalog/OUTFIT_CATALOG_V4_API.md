# v4 生产装备目录模块交接说明

## 文件

- `src/core/v4/outfitCatalog.ts`：纯 TypeScript 数据层，零依赖、不依赖 Three.js，不改动 UI 文件。
- `tools/verify_v4_outfit_catalog.mjs`：直接以 Node 24 原生 TypeScript 类型擦除加载模块的回归验证。
- 数据源（只读）：`public/assets/v4/catalog.json`、`public/assets/v4/models.json`。

验证命令（工作目录为项目根）：

```powershell
node tools/verify_v4_outfit_catalog.mjs
```

结果：`ALL PASS — 13 check groups`。`npx tsc --noEmit` 对本模块无诊断；全仓仅剩既有的无关错误 `src/core/assetLoaderV3.ts(105,5): 'modelsCacheValue' is declared but its value is never read`。

## 推荐接入方式

```ts
import {
  buildOutfitCatalog, loadOutfitCatalog, starterOutfits,
  WARDROBE_SLOTS, SKIN_MASK,
  type OutfitCatalog, type OutfitItem, type OutfitSelection, type WardrobeSlot,
} from './core/v4/outfitCatalog.ts'; // 实际 import 沿用工程现有扩展名规则

const catalog = await loadOutfitCatalog({ baseUrl: import.meta.env.BASE_URL });
// 或：const catalog = buildOutfitCatalog(rawCatalogJson, rawModelsJson);

const bodyItems = catalog.getItemsForSlot('body');
const cke = catalog.filterItems({ module: 'CalradiaKingdomExpansion' });
const hits = catalog.searchItems('罗多克', { slot: 'head' });
const selection: OutfitSelection = { ...catalog.starterOutfits[0].selection };
const effect = catalog.computeOutfitEffect(selection);
const mask = catalog.computeSkinMaskForOutfit(selection); // 与 effect.skinMask 一致
```

- `loadOutfitCatalog()` 并行读取 `assets/v4/catalog.json` 与 `assets/v4/models.json`（默认 URL 前缀为 Vite `BASE_URL`，无则 `/`）；可传 `{baseUrl,catalogUrl,modelsUrl,fetchImpl,signal}`。
- `buildOutfitCatalog(rawCatalog, rawModelsManifest)` 同步构建并将该目录设为全局默认，供不传第二个参数的 `computeSkinMaskForOutfit(selection)` 使用。多目录并存时请用 `catalog.computeOutfitEffect(selection)` 或传入 `catalog.itemsById`。
- `catalog.starterOutfits` 是**已解析**套装（`slots` 为 `OutfitItem|null`、`slotIds` 为字符串 id、`Items` 在 `items`）。顶层命名导出 `starterOutfits` 是**原始定义**（`slots` 是六槽 id 映射），若只需配色/主题/推荐性别也可直接使用；换装前请用 `catalog.getStarterOutfit(id).selection` 或 `catalog.resolveOutfitSelection(definition.slots)`。
- `catalog.getItemsForSlot('cape')` 与 `catalog.getItemsForSlot('shoulder')` 返回同一批对象引用的 172 件披风；“全部”搜索/筛选应遍历 `catalog.items`（1300 件唯一），不要把六槽结果直接相加去重前当装备总数。

## 导出一览

### 常量 / 数据

`WARDROBE_SLOTS = ['head','cape','shoulder','body','hands','legs']`；`NATIVE_ARMOR_SLOTS = ['head','cape','body','hands','legs']`；`WARDROBE_SLOT_LABELS_ZH`（头部/披风/肩甲/身甲/手部/腿部）、`NATIVE_ARMOR_SLOT_LABELS_ZH`、`MODULE_SHORT_LABELS`、`SKIN_CHOICE_KINDS = ['hair','eyebrow','beard','tattoo']`、`SKIN_CHOICE_LABELS_ZH`、`SKIN_COLOR_KEYS = ['hair','skin','eye','tattoo']`、`SKIN_MASK`（HeadVisible=1、BodyVisible=0x20、UnderwearVisible=0x40、HandsVisible=0x80、LegsVisible=0x100、AllVisible=0x1e1=481）、`SKIN_PART_LABELS_ZH`、`V4_CATALOG_PATH`、`V4_MODELS_PATH`、`starterOutfits`（18 个 `StarterOutfitDefinition`）。

### 函数

- `toXmlBool(value, fallback=false)`、`parseColorTriplet("r, g, b") → [r,g,b] | null`、`hairModeForCover('none'|'all'|'typeN') → 'visible'|'hidden'|'shortened'`、`visibleSkinParts(mask)`。
- `getArmorMask(armorRecord)`：原版 `ArmorComponent.MeshesMask`，按 `covers_head/body/hands/legs` 缺省 false 求可见位。`contributesToSkinMask(item)`：仅非头部装备参与 AND。
- `pickCoverType(items,'hair_cover_type'|'beard_cover_type')`；`resolveCoveredMesh(entry,coverType)`（`all→null`；`typeN→cover_typeN` 若存在否则原 mesh；`none→name`）；`resolveEquipmentMetamesh(baseMesh,ctx,hasMetamesh)`（显式 `_female/_male` 优先 → 女 `_converted`/`_converted_slim` → 男 `_slim`/base）。当前 v4 无 `_converted/_slim` 资产，函数为后续资产变体保留。
- `setActiveOutfitCatalog(catalog)`、`resolveOutfitSelection(selection,source?)`、`computeOutfitEffect(selection,source?)`、`computeSkinMaskForOutfit(selection,source?)`、`getItemFit(item,gender)`。
- `normalizeOutfitSearchText(value)`（NFKD 去音标、小写、`_ - / \ .`→空格、压缩空白；`normalizeSearchText` 为别名）；`filterOutfitItems(items,filter={})`；`searchOutfitItems(items,query,filter={})`；`getOutfitItemsForSlot(items,slot)`；`countOutfitItemsBySlot(items)`。
- `listSkinChoices(skin,kind)`（返回 `skin[kind].selectable`）；`resolveV4AssetUrl(path,baseUrl?)`；`loadOutfitCatalog(options?)`；`buildOutfitCatalog(rawCatalog,rawModelsManifest)`。

### `OutfitCatalog` 实例

属性：`schemaVersion, generatedAt, counts, items(1300), itemsById, itemsBySlot(6个独立数组；cape/shoulder 同引用172个), slotCounts, canonicalCount(1300), displayEntryCount(1472), moduleBadges, modules, starterOutfits(18 resolved), starterOutfitsById, skins(10), skinByName, appearanceSummary, appearanceItems(328), appearanceAssets, equipmentAssets, models(原始1056), modelSummaries, oldModelMap, rawCatalog`。

方法：`getItem(id)`, `getItemsForSlot(slot)`, `filterItems(filter)`, `searchItems(query,filter)`, `countBySlot(items?)`, `getStarterOutfit(id)`, `getSkin(name)`, `resolveOutfitSelection(selection)`, `computeOutfitEffect(selection)`, `computeSkinMaskForOutfit(selection)`。

### `OutfitFilter`

`{slot?: WardrobeSlot|'all'; module?: string|string[]|'all'; modules?: string[]; type?: string|'all'; culture?: string|'all'; gender?: 'male'|'female'; fit?: 'native'|'cross'|'all'; armorMin?/minArmor?: number; armorMax?/maxArmor?: number; hasModel?/withModelOnly?: boolean; search?/q?: string}`。未知字段忽略；culture 值归一为小写且不含 `Culture.`（如 `empire,nord,rhodok,neutral,neutral_culture,looters`）；`type` 可用原始 `HeadArmor` 或 canonical。`fit` 不传 `gender` 时按 `item.fit`（主展示性别）筛；传 `gender` 时逐性别筛，不删除 cross 条目。

### `OutfitItem` 字段

- 身份与来源：`id, kind, nameZh, nameEn, name, displayName, module, moduleKind, moduleLabelZh, moduleBadge{module,labelZh,shortLabel,moduleKind,tone,isOfficial,isDlc,isMod,isNativeModule}, origin, isOfficial, isDlc, isMod, isNativeModule, culture, type, typeCanonical, weight(number|null), rawWeight, searchText, raw`。
- 槽位：`slot(=nativeSlot), nativeSlot, slots, wardrobeSlots, equipmentGroup(=slot), equipmentGroupLabel, slotLabel, isCapeMirror, contributesToSkinMask(item)`。非披风 `slots=[nativeSlot]`；披风 `slot='cape', nativeSlot='cape', slots=['cape','shoulder'], isCapeMirror=true`。披风主槽为 `cape`，展示在 `shoulder` 的条目也是同一对象引用；不会丢任何一条。
- 防护数值：`armorValue, armorDetails, armorStatField, protection{head,body,arms,legs}`（来自 ArmorComponent 的数值属性，如 cape 的 `body_armor/arm_armor`）。
- 覆盖/头发：`coversBody, coversHands, coversLegs, coversHead, hairCoverType, beardCoverType, coversHair, coversBeard, hairMode, beardMode`。缺省 `hair_cover_type`/`beard_cover_type` 为 `none`；`all` → hidden；`typeN` → shortened。`computeOutfitEffect` 的优先级为 head→body→cape→hands→legs（头发/胡须）；skinMask 仅 AND cape/body/hands/legs（head 不参与）。
- 模型/性别：`meshRefs, equippedMesh, modelKey, modelKeys, missingModelKeys, model: ModelSummary|null, modelAvailable, variants{names,hasConverted,hasConvertedSlim,hasSlim,hasExplicitFemale,hasExplicitMale,hasUngenderedBase,hasGenderVariations,feminineDesign,femaleAssetNames}, fitByGender{male,female}, fits(同引用), primaryGender, fit`。
- 原始透传：`attrs, armor, components, additionalMaterialRefs, meshMultipliers`。
- `ModelSummary`：`key,set,module,file,dae,bytes,daeBytes,vertexCount,indexCount,triangleCount,submeshCount,morphCount,materialNames,materialGuids,textureRefCount,warnings`。

### `OutfitSelection` / `ResolvedOutfitSelection` / `OutfitEffect`

- `OutfitSelection = Partial<Record<WardrobeSlot,string|null|undefined>>`；`''/'none'/null/undefined` 均清空该槽；id 会 trim。
- 披风也可以只写在 `shoulder`；解析后 `bySlot.cape` 与 `bySlot.shoulder` 都指向同一对象。同时在两槽写两件不同披风会抛 `Cannot equip two different cape items`；同一件重复只计一次。非披风填错槽抛 `cannot be displayed`；未知 id 抛 `Unknown outfit item`；未加载模块且无 source 抛 `Outfit catalog is not loaded`。
- `resolveOutfitSelection` 返回 `{items(按原生槽排序去重), bySlot, byNativeSlot}`。`computeOutfitEffect` 返回 `{skinMask, visibleSkinParts, hairCoverType, beardCoverType, coversHair, coversBeard, hairMode, beardMode}`。

### 皮肤 / 外观

`catalog.skins` 共 10 个：`man, woman, kid_1_male, kid_1_female, kid_2_male, kid_2_female, kid_3_male, kid_3_female, toddler_male, toddler_female`。每个 `SkinDefinition` 含 `name,race,genderId,genderCode,maturity,isAdult,minScale,body{...原始属性},bodyMeshes,hair,eyebrow,beard,tattoo,defaultHair,defaultBeard,colorPalette{hair,skin,eye,tattoo: RGB[]},faceTextures[],mouthTextures[],voices,deformKeys,presets,raw`。

`hair/eyebrow/beard/tattoo` 每个 `SkinChoiceGroup = {attrs, entries, selectable, count, selectableCount}`；`SkinChoice` 含 `index,id,name,styleTags,selectable,isBald,isNone,displayName,attrs,coverTypes`。`name=null` 的占位项在 `entries` 中保留（`selectable=false`），`selectable` 只含命名选项（或明确标为 Bald 的占位）。

实测可选项：man hair 32 / eyebrow 10 / beard 44 / tattoo 40；woman hair 36 / eyebrow 1 / beard 0 / tattoo 53。woman 含 MultipleFix `add_xx_female_hair_*` 11 款、`female_xxeyebrow_2`、`tattoo_female_xx*_mat`，以及多个 `tattoo_nord_female_*`；man 含 `tattoo_nord_male_*`。`appearanceSummary = {total:328, byGroup:{hair:158,eyebrow:11,beard:79,tattooMaterial:80}, skinCount:10, skinOptionCounts:{hair:{male:32,female:36},eyebrow:{male:10,female:1},beard:{male:44,female:0},tattoo:{male:40,female:53}}}`。`appearanceItems(328)` 为原始按 id 索引的资产清单；`models.json` 中 1056 条 = 781 装备模型 + 外观/其他资产，全部在 `catalog.models` 可按 key 查。

### Starter outfits（`catalog.starterOutfits`，18 套）

| id | 中文名 | 主题 | 推荐性别 | 总护甲 | palette.primary / secondary / accent / glow |
|---|---|---|---|---:|---|
| empire_imperial_guard | 帝国紫金禁卫 | empire | male | 161 | #2d174d / #8b5fc7 / #d9ad55 / #c79bff |
| empire_varangian_vow | 帝国瓦兰吉誓卫 | empire | male | 147 | #40151c / #8e2f36 / #cfa85e / #ff8474 |
| empire_purple_romance | 帝国紫绸浪漫 | romance | female | 17 | #4d2145 / #a64b74 / #e3b77c / #ff9bc2 |
| vlandia_plated_knight | 瓦兰迪亚板甲骑士 | vlandia | male | 160 | #17233f / #345b9a / #c9a45d / #7ab8ff |
| vlandia_rose_romance | 瓦兰迪亚玫瑰浪漫 | romance | female | 10 | #4a1626 / #9f3f59 / #e2b18a / #ff9ab3 |
| battania_forest_warlord | 巴旦尼亚森林督军 | battania | male | 171 | #17382b / #2f6b4a / #c29752 / #7de0a1 |
| battania_highland_huntress | 巴旦尼亚高地女猎手 | battania | female | 56 | #263c2b / #52734a / #bf9b66 / #a9d695 |
| sturgia_tsar_druzhina | 斯特吉亚沙皇亲卫 | sturgia | male | 161 | #142b3f / #3c6c8c / #c9a15a / #8edbff |
| aserai_desert_lord | 阿塞莱沙漠领主 | aserai | male | 133 | #3a2a17 / #9c6b2f / #d7b56a / #ffc66b |
| aserai_oasis_noblewoman | 阿塞莱绿洲贵妇 | aserai | female | 18 | #123b34 / #2b8070 / #e2a46e / #6be6ce |
| khuzait_khan_guard | 库赛特可汗护卫 | khuzait | male | 152 | #1b3536 / #4b7771 / #c59658 / #7be0d0 |
| khuzait_steppe_lancer | 库赛特草原枪骑兵 | khuzait | male | 135 | #202844 / #4d5e90 / #b88f55 / #9db7ff |
| nord_sea_king | 诺德北海之王 | nord | male | 157 | #142c3d / #365f74 / #c59a55 / #74d5e8 |
| nord_northern_lady | 诺德北境女领主 | nord | female | 68 | #2b2645 / #65568c / #b7c2cd / #d6c2ff |
| rhodok_warlord | 罗多克皮鳞战帅 | rhodok | male | 162 | #3a2019 / #794737 / #c59a5c / #ff9978 |
| rhodok_sergeant | 罗多克野猪皮军士 | rhodok | male | 160 | #29301d / #59623b / #b78d4e / #d8d582 |
| rhodok_river_captain | 罗多克河谷队长 | rhodok | male | 157 | #153336 / #35676a / #c09a5e / #7ee0d6 |
| native_mp_imperial_guard | 原版联机·帝国禁卫 | native | male | 138 | #2f2947 / #716597 / #d8b272 / #c9b3ff |

每套在 resolved 形态：`{id,nameZh,nameEn,descriptionZh,theme,culture,cultureLabelZh,recommendedGender,recommendedSlim,palette,slots,accent,accentSecondary,slotIds,selection,items,itemCount,filledSlots,totalArmorValue,armorTotals,skinMask,effect}`。`slots` 将披风/肩自动镜像到两键（同一对象），其他缺失槽为 `null`；`slotIds` 保留作者书写的六键原始 id（`null` 保留）；`selection` 只含非空 id。验证：18 套、18 个唯一 id，全部引用存在；合计用到 85 件唯一装备；六槽全部至少出现一次；每套 5 件或以上覆盖（披风/肩镜像后 resolved `filledSlots=6`）；主题 covers empire2/romance2/vlandia1/battania2/sturgia1/aserai2/khuzait2/nord2/rhodok3/native1，含 CKE/NavalDLC/Native 装备。

## 验证覆盖（13 组）

1300 唯一 id / 条目字段完整 / 精确槽位计数 / cape-shoulder 同引用及元数据 / 模块计数与中文徽章 / 1300→781 模型与1056模型清单 / 两种性别 fit 总数 / 模块、槽位、文化、类型、性别、护甲区间筛选与中英 id 搜索 / 18 套逐一六槽存在性和配色、护甲合计、遮罩一致性 / 空选择 AllVisible 与身体护甲遮罩、头饰 hidden/shortened/visible 与遮须 / 纯 helper 的变体解析与颜色解析 / 10 skin、全部外观组结构、颜色 RGB、MultipleFix 与 Naval 选项 / fake fetch 加载 URL 与 active catalog 切换 / 1300 items JSON 序列化。

注意：`weight` 是实际 `attrs.weight` 数值（如 21.4），原始字符串在 `rawWeight`；`raw.weight` 不一定有，以 `attrs.weight` 为准。
