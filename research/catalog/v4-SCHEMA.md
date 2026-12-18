# calradia-wardrobe `public/assets/v4` schema 与接入说明

版本：v4（2026-12-17）。入口是 `catalog.json`；二进制通过 `models.json.models[key].file` 定位；贴图通过 `textures.json.textures[].guid` / `name` 查引用。所有 JSON 为 UTF-8。已发布文件 SHA-256 和自检证据见 `verify.json` 与 `REPORT.md`。

## 0. 前端接入速查

```ts
// v3 loader 需把入口从 /assets/v3/ 切到 /assets/v4/（src 未由资产管线改动）
const catalog = await fetch('/assets/v4/catalog.json').then(r => r.json());
const armor = catalog.armor;                 // 1300 条；字段见 §1
const manifest = await fetch('/assets/v4/models.json').then(r => r.json());
const key = armor[0].equippedMesh;          // 781 个 armor 模型键之一
const def = manifest.models[key];           // 字段见 §2
const bytes = await fetch('/assets/v4/' + def.file).then(r => r.arrayBuffer());
// parseMeshBuffer(bytes, def) / groups.addGroup(sub.start, sub.count, sub.material) 沿用 v3
const texturesByGuid = new Map((await fetch('/assets/v4/textures.json').then(r=>r.json())).textures.map(t => [t.guid, t]));
// def.materials[i].maps 的 d/c/n/s/slotN 对应贴图名；texture.guid 仍为原 GUID。
```

- `models.json.models[key]` 的 `file` 是相对 `public/assets/v4/` 的路径 `models/<key>.bin`。
- CW3M 二进制与旧 v3 二进制兼容；旧 `AssetLoaderV3` 的取 manifest/bin 的固定根路径 `/assets/v3/` 需改为 `/assets/v4/`（或新增 v4 loader）。仅换根路径即可读模型数据；`catalog.json` 是新规范化 schema，展示层需按本文映射（旧 catalog 的槽/字段已不同）。
- `models.json.models[key].dae` **只是归档文件名**；对应 DAE 实际在 `_scratch/catalog-full/dae/<dae>`，不在 public 下，浏览器不需要读取。

## 1. `catalog.json`（v4.0，11.2 MB）

### 顶层

| 字段 | 类型 | 说明 |
|---|---|---|
| `schemaVersion` | string | `"4.0"` |
| `generatedAt` | ISO string | 生成时间（UTC） |
| `description` | string | 目录范围/口径说明 |
| `counts` | object | 见下 |
| `armorSlots` | `{head,cape,body,hands,legs:number}` | 五原生 Armor 槽计数：`{body:478,cape:172,hands:78,head:492,legs:80}` |
| `armorBySlot` | `{slot:string[]}` | 五槽的 armor item id 列表（不是计数；计数用 `counts.armorBySlot`） |
| `itemTypes` | `{type:number}` | 原始 `Type` 属性统计：BodyArmor 478、Cape 172、HandArmor 78、HeadArmor 480、LegArmor 80、headArmor 12（小写原样保留，仍归 head）、Shield 146、Bow 46、Crossbow 18、Polearm 21、OneHandedWeapon 5、Thrown 43、Arrows 35、Bolts 15、SlingStones 4、Banner 85、Horse 83、HorseHarness 58、Animal 7、Goods 29、`(none)` 8。`(none)`/Animal 等为非 Armor。 |
| `categories` | `{category:number}` | 归一化：armor 1300、weapon 333、banner 85、horse 90、horseHarness 58、goods 29、other 8（合计1903 Item 定义）。 |
| `modules` | `{module:{labelZh,moduleKind,definitions,itemTypes,armorBySlot,files}}` | 有 Item 定义的 8 个模块：Native、SandBoxCore、StoryMode、NavalDLC、CalradiaKingdomExpansion、AffixLoot、Coop、CoopBattleImmersion。`moduleKind` official/mod。 |
| `moduleLabelsZh` | `{module:string}` | 13 个模块中文显示标签（含无物品的 MultipleFix/LivingCharacters/Multiplayer 等）。 |
| `moduleModelCounts` | `{module:number}` | 合并 armor+appearance 模型数：Native 1130、NavalDLC 142、MultipleFix 26、CalradiaKingdomExpansion 33（不能与 `counts.modelBinaries` 直接相加，因重复计外观与装备模块分组）。 |
| `armor` | Item[] | **1300 条 Armor**；`items` 中 `category=="armor"` 的切片。 |
| `items` | Item[] | 1903 条实际 `Item` 定义（含所有护甲、武器、盾、箭矢、坐骑、商品等；不含 CraftedItem）。 |
| `craftedItems` | Item[] | 562 条 `CraftedItem` 模板（id/kind=“CraftedItem”/module/file/type/attrs 等），不是独立可装备物品实例。 |
| `sources` | `{equipment,appearance}` | 研究来源元数据：游戏目录、索引目录、读取的 XML 文件清单/条数等，用于溯源。 |
| `assetInventory` | `{equipment,appearance}` | 原始 Tpac 索引按模块/类型的盘点统计（含已有 DAE/旧资产对照等），只读来源。 |
| `equipmentAssets` | `{metameshes,materials,textures: object<guid,record>, unresolvedMaterialGuids:string[], unresolvedTextureGuids:string[]}` | 装备资产闭包原始记录（metamesh/material/texture by GUID）；研究目录的装备闭包，**不只 Armor**。 |
| `appearanceAssets` | 同上 | 当前已启用外观闭包资产原始记录。 |
| `appearanceItems` | `{[name]:AppearanceItem}` | 328 条可选外观/材质项。例：`{"add_xx_female_hair_10":{"group":"hair","kind":"metamesh","selectable":true,"coverOnly":false,"sources":["MultipleFix-XSLT"]}}`。按组：hair 158、beard 79、eyebrow 11、tattooMaterial 80。`kind` 可为 metamesh 或材质类；不可选的 cover-only/默认形变网格仍可通过 `appearanceAssets.metameshes` 与 `models.json` 的 appearance 集取到。 |
| `skins` | Skin[10] | `{name,attrs,gender,race,minScale,maturity,body,hairMeshes,eyebrowMeshes,beardMeshes,tattooMaterials,defaultHair,defaultBeard,colors,faceTextures,mouthTextures,voices,voiceGroupAttrs,deformKeys,constraints,presets,references}`。`attrs` 是原始 skin 属性；body 是各 body/head/feet/hands/underwear 的 mesh 名/字段；hair/beard/eyebrow/tattoo 保留启用闭包、来源、选中组/使用约束/颜色梯度等原字段；`references` 记录引用的资产名与可解析性。完整嵌套原样自研究目录。 |
| `taxonomy` | object | 说明：原生 skin XML 无独立 shoulder 槽、颜色梯度字符串原样、外观角色分类口径。 |
| `unresolved` | object | 研究阶段不可解析的引用（装备未解析 mesh refs=[]；appearance 的少量旧/缺失 texture 名称等，不等于 v4 已启用闭包缺失模型）。 |
| `oldModelMap` | `{newKey:newKey}` | 1056 个新模型键的恒等映射，便于旧逻辑把“旧模型名”解析为新键。 |
| `legacyV3ModelMap` | `{[oldV3Key]:v4Key}` | 890 条旧 v3 模型键→v4 键；含9别名。 |
| `legacyV3Unmapped` | string[] | `["female_eyebrow_3","female_eyebrow_4","female_eyebrow_6","female_eyebrow_7"]`；当前启用闭包不含，不是漏导。 |
| `modelManifest` | string | `"models.json"` |
| `textureIndex` | string | `"textures.json"` |
| `missingArmorModelRefs` | array | `[]`（1300 armor 全部有对应二进制）。 |

`counts` 实际内容：`{"items":1903,"armor":1300,"armorBySlot":{"head":492,"cape":172,"body":478,"hands":78,"legs":80},"craftedItems":562,"totalDefinitions":2465,"appearanceItems":328,"skins":10,"modelBinaries":1056,"modelBytes":238578744,"metameshes":1084,"materials":680,"textures":2005}`。

### 1.1 Armor/Item 条目 schema

实际 armor 示例（截断展示；全部字段真实存在于 `catalog.armor[]`）：

```json
{
  "id": "mp_pointed_skullcap_over_cloth_headwrap",
  "kind": "Item",
  "module": "Native",
  "moduleKind": "official",
  "file": "mpitems.xml",
  "type": "HeadArmor",
  "typeCanonical": "headarmor",
  "category": "armor",
  "nativeSlot": "head",
  "armorValue": 16,
  "armorStatField": "head_armor",
  "wardrobeSlots": ["head"],
  "name": "尖顶头盖盔衬布制缠头",
  "nameZh": "尖顶头盖盔衬布制缠头",
  "nameEn": "Pointed Skullcap over Cloth Headwrap",
  "nameRaw": "{=LqA9uBH9}Pointed Skullcap over Cloth Headwrap",
  "nameKey": "LqA9uBH9",
  "nameSource": "CNs-key",
  "zhMissing": false,
  "attrs": {"multiplayer_item":"true","id":"mp_pointed_skullcap_over_cloth_headwrap","name":"{=LqA9uBH9}Pointed Skullcap over Cloth Headwrap","subtype":"head_armor","mesh":"vlandia_helmet_l_d","culture":"Culture.aserai","value":"1","is_merchandise":"false","weight":"1.1","difficulty":"0","appearance":"0.1","Type":"HeadArmor"},
  "armor": {"tag":"Armor","head_armor":"16","has_gender_variations":"false","hair_cover_type":"all","modifier_group":"plate","material_type":"Plate","beard_cover_type":"all"},
  "components": [{"tag":"Armor","head_armor":"16","has_gender_variations":"false","hair_cover_type":"all","modifier_group":"plate","material_type":"Plate","beard_cover_type":"all"},{"tag":"Flags","UseTeamColor":"true"}],
  "meshRefs": [{"name":"vlandia_helmet_l_d","field":"mesh","category":"equipped","found":true,"guid":"867b41fd-002a-4adf-84ad-b8d481731d37","assetModule":"Native","candidateCount":1}],
  "equippedMesh": "vlandia_helmet_l_d",
  "additionalMaterialRefs": [],
  "meshMultipliers": [],
  "armorDetails": {"head_armor": 16},
  "duplicateId": false,
  "assetGuids": ["867b41fd-002a-4adf-84ad-b8d481731d37"]
}
```

字段语义：

- `id/kind/module/moduleKind/file/type/typeCanonical/category`：身份与来源。`file` 是模块 ModuleData 下相对 XML 路径。`moduleKind` 为 `official` 或 `mod`。`type` 是 XML 原值（大小写保留）；`typeCanonical` 归一。
- `nativeSlot`：`head|cape|body|hands|legs` 之一。这是游戏数据原生槽**而非** UI 六槽；`wardrobeSlots` 是展示标签建议：`head→["head"]`、`body→["body"]`、`hands→["hands"]`、`legs→["legs"]`、`cape→["cape","shoulder"]`（全部 172 条都同时带 shoulder 标签）。没有 shoulder 原生计数；六标签 UI 的最终肩/披风拆分由前端展示规则决定。
- `armorValue`：数字；取 `armorDetails[armorStatField]`。`armorStatField` 依槽可能是 `head_armor`、`body_armor`、`arm_armor`、`leg_armor`。`armorDetails` 含该 Armor 记录全部护甲数值（键数因槽/件不同，例如部分 Body 还带 `head_armor/arm_armor/leg_armor`，头部仅 `head_armor`，手部 `arm_armor`，腿 `leg_armor`）。
- `nameZh`：本地化中文显示名；若无中文为 `null` + `zhMissing:true`（9 条 dummy），不要直接当字符串无条件渲染。`nameEn` 是去 key 的英文名；`name` 优先名称（当前=nameZh或 fallback）；`nameRaw` 原值；`nameKey` 本地化 key；`nameSource` 来源（如 `CNs-key`）。
- `attrs`：XML `<Item>` 原始属性字典，全部字符串。常用：`mesh`（装备模型名）、`culture`（原始值如 `Culture.aserai`；空字符串表示无文化）、`weight`、`appearance`、`value`、`subtype`、`is_merchandise`、`multiplayer_item`、`Type`；头部条目含 `mesh` 等。文化筛选建议直接按 `attrs.culture` 分组/映射，保留原字符串；也可按 `armor.modifier_group`/`material_type` 筛。
- `armor`：XML `<Armor>` 组件原始属性字典（字符串），另有 `tag:"Armor"`。护甲状：`has_gender_variations`（仅存在时为字符串 true/false）、`covers_body/covers_hands/covers_legs`（存在即字符串；缺省表示无此标志，不应一律显示 true）、`hair_cover_type/beard_cover_type`（如 all）、`modifier_group`、`material_type`。数值属性也是字符串原样，数值化请看 `armorDetails`。`components` 是全部子组件原样列表（Armor、Flags 等）。
- `meshRefs`：解析后的模型引用 `{name,field,category:'equipped',found,guid,assetModule,candidateCount}`；`equippedMesh` 是最终用于查 `models.json.models` 的键（命名资产仍以名称为键；无名称部件走 GUID key）。`additionalMaterialRefs` 是多材质覆盖等补充引用；`meshMultipliers` 来自 Horse 等乘法材质（护甲大多为空）；`assetGuids` 是本条目涉及的模型 GUID。
- `duplicateId`：与其它模块重名（如 SBC/Naval push_fork 等）标记；Armor 5 个 Naval stub 已因无组件剔除，保留的 Armor 无同名歧义问题。
- 非 Armor 的 `items[]` 可能带 `weapon`/`banner`/`horse` 等组件对象，但本次未导出其模型。分类筛选推荐先用 `catalog.armor` 或 `items.filter(category==='armor')`；再按 `nativeSlot`、`attrs.culture`、`module/moduleKind`、`armorDetails` 数值、`covers_*`/`armor` 布尔解析过滤。`covers_*` 是覆盖属性不是“所属槽”。
- `counts` 与研究目录：研究 `equipment-all.json` 另有 `appearance-all.json`；v4 的 `equipmentAssets/appearanceAssets/appearanceItems/skins` 保留 GUID 索引形态，浏览器用 `catalog.armor` + `models.json` 足够渲染。

## 2. `models.json`（v4，2.28 MB）与 CW3M 二进制

顶层：`{version:4, format:"CW3M-v3-compatible", binaryVersion:3, generatedAt, description, counts:{models:1056,bytes:238578744,binaryVertices:4497306,triangles:5990341,submeshes:1309,morphModels:23}, models:{[key]:Model}, errors:[]}`。

`Model` 字段（每个键都有）：

```json
{
  "file": "models/battania_scale_armor_a.bin",
  "key": "battania_scale_armor_a",
  "modelName": "battania_scale_armor_a",
  "guid": "aea8d1ef-4796-4aa0-863a-d0577595a375",
  "module": "Native",
  "set": "armor",
  "bytes": 1317724,
  "sha256": "9a206c0d284fd55a766aae569b9762620e7def37bb717a8672eae378cbfad3df",
  "format": "CW3M-v3-compatible",
  "dae": "battania_scale_armor_a.dae",
  "daeBytes": 5380419,
  "vertexCount": 14250,
  "indexCount": 44412,
  "triangleCount": 14804,
  "submeshCount": 4,
  "morphCount": 4,
  "groupCount": 2,
  "morphs": ["Basis","Morph1","Morph2","Morph3"],
  "morphNamesSource": "generic",
  "materials": ["…见 §2.2"],
  "submeshes": ["…见 §2.1"],
  "groups": ["…见 §2.3"],
  "warnings": [],
  "fallbackVertexStreams": 0
}
```

- `key`：查询键（Armor 用 `equippedMesh`；外观用闭包 metamesh 名称/别名，见 `modelName`/GUID）。`set`：`"armor"`（781）或 `"appearance"`（275）。`module`：来源模块。`modelName/guid`：Tpac Metamesh 名称/GUID。
- `bytes/sha256/file`：已发布 bin 的字节数、哈希、相对 pub 的路径。`dae/daeBytes`：归档 DAE 文件名与大小（不是 public URL）。`warnings` 为转换期警告（全部为空）。
- `vertexCount/indexCount/triangleCount`：全部 LOD0 基组合并后的总顶点数、索引数（=3×三角形）、三角形数。`groupCount`：DAE base `<geometry>` 组数（`meshIdN`），通常 1 或 2（原网格 + `.lod0.gen` 生成组）；**不是** GPU draw 数；draw 由图元块→`submeshes` 表示。
- `submeshCount`：1–4；`morphCount`：模型 morph 目标数；`morphs` 数组长度恒等于 `morphCount`。101 帧头模沿用旧脸型名（`morphNamesSource:"old-v3-face"`），其它模型为 `["Basis","Morph1",…]`（`"generic"`），无 morph 时 `[]` + `"none"`。`fallbackVertexStreams`：用 `editData` 补全的 LOD0 网格数（44 模型共46）。

### 2.1 `submeshes[]`（LOD0 的 draw-part 列表）

```json
{"start":9774,"count":12432,"material":1,"meshGuid":"d939cba4-…","meshName":"battania_scale_armor_a.1","effectiveMaterial":"battania_scale_armor_a_alpha"}
```

- 按导出顺序，一个基几何 `<triangles>` chunk 对应一条；`start` 是**索引数组中的起始索引**，`count` 是索引数量（一定是 3 的倍数）；`material` 是 `materials[]` 下标。渲染：`index.subarray(start,start+count)` → Three `geometry.addGroup(start,count,material)`。
- `meshGuid/meshName`：该子块对应 Tpac `Mesh` GUID/名称（供部件溯源；多子网格模型每块不同）。`effectiveMaterial`：用于展示的材质名。
- 一个 LOD0 模型可以同时有 base mesh chunk 与 `.lod0.gen` chunk；同材质的多个块也可能重复（如 battania_scale_armor_a 4 子块：base 2 材质 + gen 2 材质）。本导出保留全部原块，不以材质去重合并顶点缓冲；UI 若只需要可视面可全部绘制（重叠可能由 alpha shader 控制，说明见研究目录）。

### 2.2 `materials[]`（模型局部材质表，被 `submeshes[].material` 引用）

```json
{
  "index": 0,
  "guid": "a83ea4a4-6a4a-47a3-9860-08181225464d",
  "name": "add_xx_female_hair_2_mat1",
  "effectiveSource": "secondary",
  "primaryGuid": "00000000-0000-0000-0000-000000000000",
  "primaryName": null,
  "secondaryGuid": "a83ea4a4-6a4a-47a3-9860-08181225464d",
  "secondaryName": "add_xx_female_hair_2_mat1",
  "assetName": "add_xx_female_hair_2_mat1",
  "sourceName": "add_xx_female_hair_2_mat1",
  "textureRefs": [[0,"c122…"],[1,"eb26…"],[8,"f692…"],[9,"1d99…"]],
  "blend": "factor",
  "shaderGuid": "a578e7cc-…",
  "shader": "hair_shader_aniso",
  "alpha": 0.7607844,
  "maps": {"d":"hairtexture_xxa","slot8":"hair_shift","slot9":"default_specular"},
  "alphaTest": 0.0,
  "shaderFlags": [],
  "flags": [],
  "extra": {"specularCoef":1.0,"glossCoef":1.0,"normalmapPower":1.0,"aoCoef":1.0,"exposure":1.0,"detailnormalScale":1.0,"areamapScale":1.0,"areamapAmount":0.65,"parallaxAmount":0.0,"parallaxOffset":0.5,"mipmapBias":0.0,"renderOrder":0.0},
  "meshArgument": [[0,0,0,0],[0,0,0,0]]
}
```

- `index` 从 0 连续，等于该模型 `submeshes[].material` 取值。`guid/name` 是有效材质（fallback 后）；`effectiveSource`=`primary|secondary`（secondary 是部分 MultipleFix 发型等 fallback 材质）；`primary*/secondary*` 是原始解析溯源；`assetName/sourceName` 为研究目录名。
- 旧 v3 loader 需要的字段：`name`（string）、`maps`（`{d?,c?,n?,s?,slotN?}` 值为 textures.json 的 `name/n`）、可选 `alpha`（数值，旧 loader alpha<1 时透明度）、`shader`（可读名，如 pbr_shading/pbr_metallic/hair_shader_aniso/faceshader_high/eyeshader/notexture）、`alphaTest`、`shaderFlags`、`flags`、`extra`、`meshArgument`。都保留，可直接沿用 v3 材质参数消费逻辑。
- `textureRefs`：原始材质 `Material.tex` 的 `[slot, textureGuid]` 列表（含 secondary fallback 的所有槽）；未解析的 GUID 仍如实记录，不伪造。`maps` 只包含已解析的贴图；槽 0→`d`、1→`c`、2→`n`、4→`s`，其余数字槽→`slotN`（如 `slot8`/`slot9`）。本模型唯一源缺失是 `1→eb2676dd-…`，`maps` 中没有 `c`。
- `blend`（原 blend，如 factor）、`shaderGuid`、`alpha`（数值原样）、`textureRefs` 是 v4 扩展。

### 2.3 `groups[]`

`{id:"meshId0",meshGuids:[...],morphCount:4}`：对应 Tpac 基组与合并进该组的 LOD0 base/generated 网格 GUID。组内所有顶点合并进统一顶点缓冲；`submeshes` 的顺序覆盖所有组的所有 `<triangles>`。`.lod0.gen` 生成组被保留（某些模型的 gen 与 base 完全同形，是引擎为 deform 生成的缓存副本；保留全部以忠实“所有 LOD0 部件”）。

### 2.4 CW3M v3 二进制布局（小端）

| 偏移/顺序 | 大小 | 含义 |
|---|---:|---|
| 0 | 28 B | `<7I>` magic=`0x4D335743` (“CW3M”), version=3, vertexCount, indexCount, submeshCount, morphCount, reserved=0 |
| 28 | vertexCount×32 B | 每顶点 8×float32：position.xyz, normal.xyz, uv.xy |
| 后 | indexCount×4 B | uint32 indices（全局顶点下标，已加组偏移；已三角化为三角形列表） |
| 后 | submeshCount×12 B | 每块 3×uint32：startIndex, indexCount, materialIndex |
| 后 | morphCount×vertexCount×12 B | morph 增量：frame-major，每帧每顶点 3×float32（position/normal 等偏移量按旧 v3 口径；见 converter 的 write_cw3m）。无 morph 时不占空间；组内缺少的 morph 帧已补零到模型最大 morphCount。 |
| 合计 | `28 + V*32 + I*4 + S*12 + M*V*12` | 与 `bytes` 必须相等；`verify_v4.py` 已对全部1056个校验 |

坐标：DAE→引擎 Y-up，`pos=(x,z,-y)`，方向同理，UV 保持。索引数据原样三角面；本格式不含材质贴图数据，材质查 `models.json`，贴图源元数据查 `textures.json`。与已存在 v3 二进制 loader（`src/core/assetLoaderV3.ts`）兼容，不需要改变解析函数。

## 3. `textures.json`（schemaVersion “1.0”，1.10 MB）

顶层：

- `schemaVersion:"1.0"`、`generatedAt`、`description`（全闭包引用、未解码未缩放）。
- `slotSemantics`：`{"0":"d (diffuse/albedo)","1":"c (color mask)","2":"n (normal)","4":"s (specular)","_note":"Numeric slots are raw Material.tex slot ids... other 3,6,8,9,10,11 preserved as slotN..."}`。
- `textureFieldMap`：原始研究字段→本文件字段说明（`n→name`、`g→guid` 等）。
- `totals`：`{uniqueTextures:2202, referencedByMaterials:2202, byModule:{Native:1769,NavalDLC:308,CalradiaKingdomExpansion:103,MultipleFix:22}, byDimensions:{...}}`。这是并集口径；实际被 v4 模型使用的过滤 `usedByModels.length>0` = **1529**（armor 1461 含共享2、appearance 70 含共享2；仅armor1459/仅appearance68/共享2）；其余 673 仅属未导出非Armor装备闭包。`totals` 未另存 used 汇总，`verify.json.textures` 提供；前端直接用 `usedByModels` 字段即可。
- `textures[]`（2202 条唯一 GUID；**数组**，可按 `guid` 或 `name` 建索引）：

```json
{
  "n": "Dragonbanner_d",
  "g": "f2aaf455-32e6-4a2d-8e81-9ca532c0dbfa",
  "module": "Native",
  "file": "AssetPackages/core_game.tpac",
  "w": 4096,
  "h": 4096,
  "fmt": "DXT1",
  "arr": 1,
  "mips": 13,
  "px": false,
  "src": "$BASE/Modules/Native/AssetSources/dragonbanner/Dragonbanner_d.tif",
  "guid": "f2aaf455-32e6-4a2d-8e81-9ca532c0dbfa",
  "name": "Dragonbanner_d",
  "textureSlots": [0],
  "materialGuids": ["7222ed21-…","fbbf5d48-…"],
  "usedByModels": [],
  "referenced": true
}
```

- `n/g` 是研究目录原生短字段，`name/guid` 是重复的可读别名（同值）。`module/file` 来源包；`w/h` 原始像素尺寸；`fmt` TextureFormat（DXT1/DXT5/BC5/BC7/BC4/R8G8B8A8_UNORM 等）；`arr` 数组层数；`mips`；`px`；`src` 是引擎记录的源资源路径（Loose AssetSources，可能不在游戏目录存在；解包应从 `module/file` 的 Tpac 读取，不要直接 open src）。`src` 可能以 `$BASE/...` 开头，仅溯源。
- `textureSlots`：本贴图在材质里被哪些数字槽引用（并集，0/1/2/4/3/6/8/9/10/11…）；`materialGuids`：引用它的材质 GUID 列表（并集跨闭包）；`usedByModels`：v4 `models.json.models` 键数组，非空=被本导出实际消费；`referenced=true`（全部）。
- 解码提示：本文件不含像素数据。后续取源应从各 `module/file` 的 Tpac（原始 Texture 资产按 GUID）按原尺寸解出，`fmt/arr/mips` 原样读出；不得以 `w/h` 重采样到 1K。被 v4 引用的 1529 张中 104 张为 4096×4096；其中 armor 闭包 1461 张全部优先。`maps` 给的是 `name` 不是 `guid`，可先建 `name→texture` 索引（name 在闭包内应唯一；若重名以 GUID/材质纹理槽溯源）。
- `usedByModels` 来自材质闭包，不代表当前前端已加载；未解码状态需 UI 以颜色 fallback 或等待贴图管线。

## 4. 研究 catalog 与 v4 关系

- 权威只读来源：`calradia-wardrobe/research/catalog/equipment-all.json`（装备研究字段：1903 Item、562 Crafted、GUID→原始 assets、unresolved 等）、`appearance-all.json`（外观：328 项、原始 assets、skins）、`REPORT.md`（游戏 XML/Tpac 盘点方法与统计）。
- v4 `catalog.json` 的 armor/items 将研究记录规范化（加入中文名/可解析模型键/统一槽/数值等）；原始研究 GUID 表仍保留在 `equipmentAssets/appearanceAssets`。重建用 `convert_full.py --only all --stage stage-v4`；验收用 `verify_v4.py`；详见 `REPORT.md` §6。
- 旧 v3 manifest 字段兼容面：`models[key]` 里的 `file/vertexCount/indexCount/triangleCount/bytes/materials[].{name,maps,alpha,shader,alphaTest,shaderFlags,flags,extra,meshArgument}/morphs/morphCount` 均保持；v4 是旧字段超集 + `submeshes` 多部件。v3 manifest 路径根改为 `/assets/v4/` 即可用同一 `parseMeshBuffer` 读取（未改 src，需前端做根路径/类型适配）。
