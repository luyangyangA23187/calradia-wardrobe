# Bannerlord 1.5.7 全量装备与角色外观资产目录

> 研究范围：`D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord\Modules` 中已启用 SubModule 的 ModuleData 与 Tpac 元数据。只读游戏文件；本目录只写 `research\catalog`，索引与实验文件在 `_scratch\catalog-research`。不改 `src/public/dist`。
>
> 最终数据重建于 2026-12-17。所有数字来自交付 JSON 与可复跑脚本，不含按名字猜测。

## 0. 结论先行

- **原生 XML 实际只有 5 种 Armor 类型，没有独立的 Shoulder(肩) 类型**：`HeadArmor`（另有 12 条小写 `headArmor`，必须归并）、`Cape`、`BodyArmor`、`HandArmor`、`LegArmor`。XML 中所有披风/肩部外观都属于 `Cape`。
- **可装备 Armor 共 1,300 条唯一定义**：头 492 / 披风(肩) 172 / 上装 478 / 手 78 / 腿 80。模块分布：Native 509、SandBoxCore 668、NavalDLC 90、CKE 33。全部 1,300 条的 `mesh` 都在 Tpac 索引中真实找到。
- **Lead 的 source_index 当前 5 槽合计 787 条，与全量 1,300 条差 513 条**（若两边都是条目计数）：头 +203、披风/肩 +53、上装 +197、手 +30、腿 +30。引用上限应使用 `equipment-all.json.items.filter(i => i.category === "armor")`，不是旧 manifest 或 787 条子集。
- 全量目录不止六槽护甲：`<Item>` 共 **1,903 条**（Armor 1,300、Weapon 333、Banner 85、坐骑 90(含动物 7)、马具 58、Goods 29、无 Type 占位 8）；另有 **562 条 `<CraftedItem>`**（锻造拼装武器，没有自己的直接网格，见 §8 风险）。
- 角色皮肤：合并 Native `skins.xml` → MultipleFix XSLT → NavalDLC 覆盖后，仍是 **1 个种族 `human`、10 个 skin（5 男/5 女，成年到幼儿）**；本次目录中 **没有发现新种族**。可选/覆盖外观条目共 **328** 个：命名发型 66 + 仅覆盖发型 92 + 眉毛 11 + 命名胡须 44 + 仅覆盖胡须 35 + 纹身材质 80；另有面部贴图逻辑名 16、口部贴图逻辑名 9、声音类型 12。
- 解析了全部已安装模块 Tpac 的 **532 个包、46,971 条资产记录 → 46,688 个模块内唯一资产**。装备直接引用闭包为 **1,084 Metamesh / 680 Material / 2,005 Texture**；与外观闭包合并后为 **1,359 Metamesh / 810 Material / 2,202 Texture**（均为不同 type+GUID）。
- 全量提取体量（Tpac 部分元数据，不是已导出的 glTF）：装备闭包 1,084 个 Metamesh、**6,156 条 LOD/子网格绑定**；外观闭包 275 个 Metamesh、**1,158 条绑定**；合计 1,359 个 Metamesh、**7,314 条 LOD 绑定，其中 LOD0 有 1,715 个绑定**。装备 LOD0 顶点 4,192,645 / 面 5,505,092；外观 LOD0 顶点 1,387,076 / 面 1,721,294。

## 1. 交付文件与机器可读入口

| 文件（相对本目录） | 内容 |
|---|---|
| `equipment-all.json` | 1,903 条 Item、562 条 CraftedItem、模块统计、重复 ID、所有直接网格引用、装备资产闭包（Metamesh/Material/Texture） |
| `appearance-all.json` | 10 个合并后的 skin、全部外观条目、颜色/年龄/变形等原始字段、外观资产闭包、未解析引用 |
| `existing-coverage.json` | 旧 `public/assets/manifest.json` 的 104 个模型/67 张贴图与新目录的精确对照、覆盖缺口 |
| `scripts/build_catalog.py` | 唯一构建入口；解析 SubModule/XML/l10n/JSONL 索引并写三个 JSON |
| `scripts/TpacIndex/Program.cs`、`TpacIndex.csproj` | Tpac 元数据索引器源码（从 `_scratch` 归档；csproj 已改指向本工作区的 scratch 依赖） |

重建命令（PowerShell；本机已有索引时无需重跑索引）：

```powershell
$py  = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
$cat = 'D:\File\WorkSpace\dsh-im\calradia-wardrobe\research\catalog'
$env:PYTHONIOENCODING = 'utf-8'
& $py "$cat\scripts\build_catalog.py"
# 可选显式参数：--game <Bannerlord根> --index <索引目录> --out <输出目录>

# 需要重建 Tpac 索引时（.NET 6，TpacTool.Lib 等位于 _scratch\bannerlord-assets\Probe\bin\Release\net6.0）
$idx = 'D:\File\WorkSpace\dsh-im\_scratch\catalog-research\TpacIndex'
& 'C:\Program Files\dotnet\dotnet.exe' build "$idx\TpacIndex.csproj" -c Release
& "$idx\bin\Release\net6.0\TpacIndex.exe" 'D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord' 'D:\File\WorkSpace\dsh-im\_scratch\catalog-research\index'
```

`build_catalog.py` 需要 Python `lxml`（使用的运行时为 bundled Python）。原始 Tpac 元数据索引在 `D:\File\WorkSpace\dsh-im\_scratch\catalog-research\index\{Native,NavalDLC,SandBox,CalradiaKingdomExpansion,MultipleFix}.jsonl`，不属于交付目录。`equipment-all.json` 与 `appearance-all.json` 已内嵌各自的资产闭包，**使用与接线只读这两个 JSON 即可，不必读取 scratch 索引**。

### JSON 接线速查

```js
// 全量护甲（游戏原生五槽）；头部小写类型已合并且 nativeSlot 已规范化
const armor = equipment.items.filter(it => it.category === 'armor');
const groups = Object.groupBy(armor, it => it.nativeSlot); // head/cape/body/hands/legs
const item = armor[0];
const ref = item.meshRefs.find(r => r.field === 'mesh'); // 已解析的 equip mesh
const mesh = equipment.assets.metameshes[ref.guid];
const lod0 = mesh.parts.filter(p => p.lod === 0); // 每个 p 有自己的子网格 g 与材质 mat
const material = equipment.assets.materials[lod0[0].mat];
// material.tex = [[textureSlotIndex, textureGuid], ...] → equipment.assets.textures[guid]
// 外观：appearance.appearanceItems 按名字查 kind/group/selectable/coverOnly/sources；
//      appearance.skins[].references 给出该 skin 各身体/头发/眼睛等实际解析到的 GUID。
```

- 装备资产 map 的 key 是 GUID；`mesh.parts[].g` 是子网格资源 GUID（不是 Metamesh 自身 GUID），`parts[].mat/mat2` 是材质 GUID；`partBindings` 是同样顺序的解析结果（含 `material` 名称）。`assetGuids` 是该条目直接引用的 Metamesh GUID。
- `equipment.items` 明确只含 XML `<Item>`；`equipment.craftedItems` 是 `<CraftedItem>`，不可混入前者。
- `nativeSlot` 是 XML 类型导出字段；`wardrobeSlots` 是旧前端兼容提示（Cape 同时给 `["cape","shoulder"]`），**不是额外物品，也不能据它把肩甲算成第二件**。Cape 内没有可靠 XML 字段强制拆分肩/披风；前端分类只能作为人工规则。
- 所有数值字符串尽量原样保留在 `attrs`/`armor`/`components`，`armorValue`/`meshMultipliers` 另给便于消费的派生值。`armorDetails` 含该护甲所有护甲维度的整数字典（不是只含主值）。

## 2. 装备盘点口径与来源

- 不扫描整个磁盘 XML 凑数：从各已安装模块的 `SubModule.xml` 读取 `XmlNode` 的 `path`，只加载实际启用的 `Items` 节点（含子目录与 `.xml` 文件通配；SandBoxCore 的 `path="items"` 是目录，展开目录内全部 10 个 XML；CKE 的 `rho_sling_modifiers` 只有 xslt 没有实际 XML，未虚构）。
- 同时解析 201 个本地化 XML（0 个解析错误）。优先按 CNs 键取中文，保留 `name`（zh 缺失则英文 fallback）、`nameEn`、`nameRaw`、`nameKey`、`nameSource`、`zhMissing`。**1,903 条全部有可用显示名，16 条 `zhMissing=true`**：9 条护甲（8 条 Dummy 装甲 + Native `mp_light_armor`，英文 fallback）、6 条 NavalDLC 北欧旗、1 条 Coop `Orange`。
- 完整 XML 来源（25 个文件，字节数与逐文件 Item/Crafted 数量也在 `equipment.sources.itemFiles`）：

| 模块（类型） | 启用的 Items XML 文件 |
|---|---|
| Native（官方） | `mpitems.xml` |
| SandBoxCore（官方） | `items/arm_armors.xml`、`banners.xml`、`body_armors.xml`、`head_armors.xml`、`horses_and_others.xml`、`leg_armors.xml`、`shields.xml`、`shoulder_armors.xml`、`tournament_weapons.xml`、`weapons.xml` |
| StoryMode（官方） | `story_mode_items.xml` |
| NavalDLC（DLC） | `items.xml`、`naval_weapons.xml`、`banners.xml` |
| CalradiaKingdomExpansion（Mod） | `rho_items.xml`、`rho_weapons.xml`、`Amazonian_Items.xml`、`Expansions/VanillaTroops/t6_noble_items.xml`、`commoner_items.xml`、`new_spear_items.xml`、`noble_new_items.xml` |
| AffixLoot（Mod） | `affix_items.xml` |
| Coop（Mod） | `tournament_spectator_throwables.xml` |
| CoopBattleImmersion（Mod） | `banner_items.xml` |

其余已装模块的启用 SubModule 没有 Items 节点／没有新装备；`MultipleFix` 只提供 Skins XSLT；`LivingCharacters` 没有贡献 Item/Skins 资产。实际含 Tpac 的模块只有 Native、NavalDLC、SandBox、CKE、MultipleFix，详见 §5。

### 2.1 XML 定义数量（`equipment.totals`）

| 模块 | 类型 | Item | CraftedItem | 合计定义 | Armor 小计 |
|---|---:|---:|---:|---:|---:|
| Native | 官方 | 679 | 180 | 859 | 509 |
| SandBoxCore | 官方 | 985 | 285 | 1,270 | 668 |
| StoryMode | 官方 | 4 | 0 | 4 | 0 |
| NavalDLC | DLC | 138 | 66 | 204 | 90 |
| CalradiaKingdomExpansion | Mod | 56 | 31 | 87 | 33 |
| AffixLoot | Mod | 4 | 0 | 4 | 0 |
| Coop | Mod | 1 | 0 | 1 | 0 |
| CoopBattleImmersion | Mod | 36 | 0 | 36 | 0 |
| **合计** | | **1,903** | **562** | **2,465** | **1,300** |

- Item 的 ID 唯一数 1,884；**19 个重复 ID 组**（每组 2 条定义，合计多出 19 条，不是 38 条）：11 条 Native 与 SandBoxCore 的投射物/长杆，以及 7 个头盔 + 1 个盾的 SandBoxCore 有效定义 vs NavalDLC 无 Type 的占位定义。NavalDLC 那 8 条只有 ID、不能单独作为装备，已在 JSON 的 `duplicateId: true` 标出，核心统计的 Armor 1,300 不包含它们。`duplicateIds` 给出全部对应模块/文件/类型。
- CraftedItem 与 Item 没有重叠 ID；CraftedItem 共 562 个不同模板，原始 `type` 均为 `Crafted`，不是 Armor。`equipment.craftedItems[]` 含 `parts[]`（Blade/Handle 等以及 `scale_factor`）、`directVisualResource:false`、说明注记、中文名与模块来源；未做锻造件→网格解析（见 §8）。

### 2.2 Armor 五槽精确统计（原生类型；无 Shoulder 类）

| `nativeSlot` | XML `Type` | 装备闭包 | Native | SandBoxCore | NavalDLC | CKE |
|---|---|---:|---:|---:|---:|---:|
| head | `HeadArmor` 480 + `headArmor` 12 | **492** | 203 | 256 | 27 | 6 |
| cape（UI 可提示 shoulder） | `Cape` | **172** | 53 | 91 | 19 | 9 |
| body | `BodyArmor` | **478** | 193 | 247 | 27 | 11 |
| hands | `HandArmor` | **78** | 30 | 35 | 9 | 4 |
| legs | `LegArmor` | **80** | 30 | 39 | 8 | 3 |
| **合计** | | **1,300** | **509** | **668** | **90** | **33** |

- `armorValue` 取主护甲字段：head→`head_armor`，cape/body→`body_armor`，hands→`arm_armor`，legs→`leg_armor`；`armorDetails` 另完整保留所有存在的维度。Cape 全部 172 条的主值来自 `body_armor`（披肩也会给躯体护甲，极少数另有手/腿值）；因此不要把它当纯外观零属性。
- 1,296/1,300 条主护甲值 >0；**4 条身体护甲主值为 0**：Native `mp_dummy_armor_min`、`mp_battania_light_armor_d`，SandBoxCore `dummy_armor_min`、`battania_light_armor_d`。游戏里还含 `mp_dummy_armor_*`、`mp_light_armor`、`dummy_armor_*` 等占位/测试/多人伪装条目，是否在玩家 UI 隐藏应由产品过滤，不应在数据层静默丢弃。
- 建议以 `equipment.modules[module].armorBySlot` 复核各模块；全部 1,300 条 `mesh` 引用 found=true、无缺失网格。

## 3. 非六槽装备 / 可携武器（已盘点，不与 Armor 混算）

`<Item>` 分类计数（此表仅 `equipment.items` 的 1,903 条；`itemType` 为 XML 原值规范化后的统计）：

| category | XML Type | 数量 | 说明 |
|---|---|---:|---|
| armor | 见 §2.2 | 1,300 | 真正可穿在身上的五类护甲 |
| weapon | Shield | 146 | 可格挡/背负的盾牌，独立于 Armor；`weapon.weapon_class` 如 LargeShield 等，含 Armor/Weapon 组件属性 |
| weapon | Arrows 35 / Bolts 15 / Thrown 43 / SlingStones 4 | 97 | 箭矢/弩矢/投掷物/投石，属弹药/投射类，非六槽服装；含飞行的 `flying_mesh` 等 |
| weapon | Bow 46 / Crossbow 18 / OneHandedWeapon 5 / Polearm 21 | 90 | 弓弩/单手/长杆；Item 模板，另有 562 条 CraftedItem 未混入 |
| weapon 小计 | | **333** | 六个可携带战斗装备类，不属于服装六槽 |
| banner | Banner | 85 | 可背旗外观/旗级、旗帜组件；单列，不属于 Armor |
| horse | Horse 83 + Animal 7 | 90 | 坐骑及动物，`monster`/速度/操纵等属性 |
| horseHarness | HorseHarness | 58 | 马具/马甲，单列挂具，不是角色服装 |
| goods | Goods | 29 | 贸易品（SandBoxCore 23、NavalDLC 2、AffixLoot 4） |
| other | Type 缺失（`(none)`） | 8 | NavalDLC `items.xml` 的重复占位条目，见 §2.1 |

- **挂具/挂点字段是真实字段且已经解析到网格**：`holster_mesh` 84 条、`holster_mesh_with_weapon` 105 条、`flying_mesh` 66 条；它们都被收进 `meshRefs` 并计入装备闭包。`holster_mesh` 可用于空手/鞘态、`holster_mesh_with_weapon` 用于带武器鞘态，`flying_mesh` 是飞行投射物视觉；盾/弹药等也通过 `equippedMesh`（`field:"mesh"`）找到网格。`item_holsters.xml` 是 holster 定义库，不是装备 Item 清单，未当成装备计入。
- `item.meshRefs[].field` 统计：`mesh` 1,903、`AdditionalMeshes/Mesh` 87、`Horse.mane_mesh` 1、`holster_mesh_with_weapon`105、`holster_mesh`84、`flying_mesh`66，共 2,246 个网格引用，**全部解析到索引，`unresolvedMeshRefs=[]`**。1,903 个 Item 每个至少有一条网格引用。
- 装备闭包按模块：Metamesh Native 937 / NavalDLC 110 / CKE 37 = **1,084**；Material Native 556 / NavalDLC 89 / CKE 35 = **680**；Texture Native 1,625 / NavalDLC 277 / CKE 103 = **2,005**。

## 4. 坐骑附加部件、涂层材质与 MultiMesh 拼装

### 4.1 XML 没有 `MultiMesh` 标签；多部件在 Tpac Metamesh 里

- 查询全部启用装备 XML：没有 `MultiMesh` 元素（也没有 `MultiMesh` 属性）；不要按 `MultiMesh` 字段等 XML。装备 `<Item mesh="…">` 引用的是 Tpac **Metamesh**，自身由多条 LOD/子网格绑定构成。
- 装备闭包 1,084 个 Metamesh 中 1,001 个有多于 1 条绑定（跨 LOD 计）、83 个只有 1 条；**226 个 Metamesh 在同一个 LOD 内就有多个子网格**（同一 LOD 最多 10 条绑定，例 `sturgia_helmet_m` 的 LOD0 有 2 条），所以不能只取 LOD0 第一条就当成完整装备。
- 每个 `assets.metameshes[metameshGuid]`：
  - `parts[]`：`{n: 网格部分名, g: Geometry/子网格GUID, lod: 0 为最高质量, mat: 材质GUID, mat2: 第二材质GUID(常为全零GUID), vc: 顶点数, fc: 面数}`。**每个绑定记录自己的材质**，同一 Metamesh 各子网格可能不同。
  - `partBindings[]`（脚本重算）：`{name,lod,vertexCount,faceCount,materialGuid,material2Guid,material:材质资产名|null}`，与 `parts` 同序，便于不拿 GUID 时调试。
  - `partCount`/`lodCount`/`totalVertexCount`/`totalFaceCount` 是全部 LOD 的合计；要某档 LOD，过滤 `parts.filter(p=>p.lod===lod)` 并求和。全零 GUID `00000000-0000-0000-0000-000000000000` 的 mat/mat2 应视为空绑定，不要导出。
  - 顶层 Metash `mat` 不是可靠绑定（对很多 Metamesh 缺失或只是占位，不能替代 parts 材质）；本目录 `assets.metameshes` 保留原始字段但请用 `parts`/`partBindings`。
- 拼装顺序：选 Item 的 `equippedMesh`/`meshRefs[field=="mesh"].guid` → `assets.metameshes[guid]` → 选目标 LOD 的全部 `parts` → 每个 part 根据 `mat`（及必要的 mat2）找 `assets.materials` → 每个材质 `tex` 的 `[slot, textureGuid]` 找 `assets.textures`。没有独立 `MultiMesh` 拼装节点，也没有 XML 中的部件偏移/缩放（坐骑主要就是一个网格 + 附加鬃毛/小跑网格）。若导出 glTF，可将同 LOD 的多个子网格合并为一个 Node 下多个 Primitive，各自保留自己的材质。

### 4.2 坐骑的附加网格与颜色变体

- `AdditionalMeshes` 实际位于 `Item/ItemComponent/Horse/AdditionalMeshes`，不是 Item 直接子节点；共 87 个 `AdditionalMeshes/Mesh` 引用 + 1 个 `Horse.mane_mesh` 属性引用，全部已解析进 `meshRefs` 与闭包。用于坐骑主体 `mesh` 外的共享鬃毛/小跑等部件；直接取主体 `mesh` 会缺这些附加部件。
- `Item/ItemComponent/Horse/Materials` 给出多个可选颜色材质（如 `horse_brown_mat`/`horse_black_mat`/`horse_grey_mat`/`horse_white_mat`，多品种还有 `steppe_horse`/`dales_pony_mat` 等）；每个 `Material` 下有 `MeshMultipliers/MeshMultiplier` 的 `mesh_multiplier`（ARGB 十六进制）与 `percentage`。**76 条坐骑/动物（SandBoxCore 44、Native 32）有 `additionalMaterialRefs`，全部按名称找到 Material；其中 73 条有非空颜色乘数，共 349 条 `meshMultipliers` 平铺记录**。`meshMultipliers` 每项 `{material, mesh_multiplier, percentage}`，同时 `additionalMaterialRefs[].meshMultipliers` 分组保留。另有 `cat`/`dog`/`cow` 3 个动物的材质候选只有名称、无乘数组，故总数 76 vs 73 属真实 XML 差异。导出坐骑若仅导基础 `mesh` 材质会漏掉可选毛色变体；需要按列表烘焙或由渲染端支持乘数。角色护甲 Item 不适用这套坐骑乘数。

## 5. Tpac 全量索引与素材盘点

TpacIndex 逐包读取 Tpac 资产头（不导出网格/像素），按模块内 `(type,Guid)` 去重；下表值为各模块唯一个数：

| 模块 | 索引记录 | 唯一资产 | Metamesh | Material | Texture | 其他主要类型 |
|---|---:|---:|---:|---:|---:|---|
| Native | 40,822 | 40,822 | 11,939 | 2,882 | 6,280 | PhysicsShape 7,871、AssetItem 6,195、SkeletalAnimation 4,052、Skeleton 717、MorphAnimation 252、Particle 341、Shader 291 等 |
| NavalDLC | 5,429 | 5,429 | 2,132 | 548 | 1,032 | PhysicsShape 1,713、Skeleton 3、MorphAnimation 1 |
| SandBox | 16 | 16 | 0 | 0 | 16 | Texture 16 |
| CalradiaKingdomExpansion | 603 | 340 | 70 | 37 | 163 | Geometry 70；263 条记录与包内其他项同 GUID（loose/重复副本） |
| MultipleFix | 101 | 81 | 22 | 27 | 29 | Geometry 3；20 条重复记录 |
| **合计** | **46,971** | **46,688** | **14,163** | **3,494** | **7,520** | 其余为 Geometry 73、PhysicsShape 9,584、SkeletalAnimation 4,052、AssetItem 6,195、Skeleton 720、MorphAnimation 253、Shader 291 等 |

- 只有以上 5 个模块实际含 Tpac；其余已装模块没有可索引的 Tpac 资产包。CKE 与 MultipleFix 的重复行不代表重复可用模型；本目录资产闭包按 GUID 去重。
- 闭包之外仍有大量 Native 原版素材（全部游戏素材），它们**不是**本次装备/角色外观所需闭包，不应为“全量目录”就盲目导出全部 14,163 个 Metamesh（尤其物理形状、动画、特效等）。本目录的 required closure 可直接作为提取白名单。

### 5.1 引用闭包对照（不同 type+GUID）

| 闭包 | Metamesh | Material | Texture |
|---|---:|---:|---:|
| 装备（1,903 条 Item 直接引用） | 1,084 | 680 | 2,005 |
| 外观（全部合并 skin 的身体/头发/胡须/眉毛/纹身/面部材质等） | 275 | 131 | 200 |
| **合并并去重** | **1,359** | **810** | **2,202** |

- 重叠：Metamesh 0、Material 1、Texture 3；所以并集 1,359 / 810 / 2,202 不是简单相加。外观闭包分模块 Metamesh Native 234 / NavalDLC 28 / MultipleFix 13；Material 87 / 25 / 19；Texture 147 / 31 / 22。
- 装备闭包贴图格式：DXT1 1,088、BC5 483、DXT5 216、BC7 200、BC4 14、DXT3 4。两闭包并集格式：DXT1 1,123、BC5 496、DXT5 318、BC7 230、DXT3 17、BC4 15、R8G8B8A8_UNORM 3。并集贴图元数据总面积约 9.0 Gpixel（仅 `w*h` 求和，不含 mip 展开与内存对齐）；解析需要 DXT/BCn 解码能力。
- 本研究的 TpacIndex 只读取元数据（`Texture.px` 是原包是否自带可解像素的标记，未做解像素/转 PNG/DDS）。**全量实际贴图提取/解码是另一条正在进行的解包工作，不在本报告的已完成范围**；本报告给出数量、格式、尺寸、引用闭包与白名单。

### 5.2 已索引但未被当前装备/皮肤定义引用的 Mod 资源（可选覆盖）

以下相对“本目录装备直接引用 + 当前合并 skin 引用”而言，可能被脚本/动态场景使用，数据在 scratch JSONL 中：

- **CKE**：70 个 Metamesh 中 37 个被闭包使用，**33 个未被引用**，基本是 `_converted` / `_slim` 变体（如 `rho_plate_armor_slim`、`rho_sarge_armor_converted` 等）；37 个 Material 用了 35 个（未用 `rho_plankshield1`、`rhodok_sloven_c`）；163 张贴图用了 103 张。若产品要所有 CKE 美术变体，这 33 个是明确候选，但不应自动混入当前物品外观，因为物品 XML 实际只指向原版名网格。
- **MultipleFix**：22 个 Metamesh 中 **13 个被当前外观使用**（11 个 `add_xx_female_hair_*` 2/4/6/7/9/10/12/13/14/16/17、`female_xxeyebrow_2`、`head_xxfemale_a`），**9 个未引用**：`add_xx_female_hair_1/3/5/8/11/15/18/19/20`；27 个 Material 用 19 个、29 张贴图用 22 张。未引用的 `head_female_xxa/b/c` 等材质/贴图与额外头发属于 mod 自带但当前 XSLT 未选中的候选，优先级低于已引用闭包，不可漏报为“没有资产”。
- Native/NavalDLC 的未引用库存绝大多数是其他系统素材，不在本报告逐个列举；实际装备/外观闭包以外不当作遗漏。

## 6. 角色外观：合并结果、种族与数值

### 6.1 来源与叠加顺序

1. `Native/ModuleData/skins.xml` 为主（原始约 690 KB，10 个 skin）。
2. `MultipleFix/ModuleData/skins.xslt` 通过 lxml XSLT 真正执行（输出约 555 KB），不是手动猜结果；它修改女性 `face_meta_mesh` 为 `head_xxfemale_a`，并追加 11 个女性发型 + `female_xxeyebrow_2` 等。
3. `NavalDLC/ModuleData/skins.xml` 作为 overlay 追加到各 skin 的 hair/beard/tattoo 列表（如 man +3 发型 `hair_male_i/j/k`、+3 胡须 `beards_nvl_a/b/c`、+10 纹身；woman +3 发型 `female_hair_z_j/k/l`、+10 纹身；儿童对应继承发型等）。
4. `SandBoxCore/ModuleData/skins.xml` 与 `MultipleFix/ModuleData/skins.xml` 本身无实际 skin（后者只是被 xslt 转换的桩）；无其他新的有效 skins 定义。`appearance.sources.overlayLog` 记录每次追加的名字。最终有效条目来源标签 hair Native126 / Naval21 / MultipleFix11，beard Native72 / Naval7，tattoo Native50 / Naval20 / MultipleFix10，eyebrow Native10 / MultipleFix1，无未知来源。

**结论：有效种族仅 1 个 `human`；无新增种族。** 10 个 skin 为：

| skin | gender | maturity | 可命名发型 | 可命名胡须 | 可命名纹身材质 | 面部贴图逻辑项 | 口部贴图逻辑项 | 声音类型 |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| man | 0 男 | adult | 31 | 44 | 40 | 4 | 6 | 7 |
| woman | 1 女 | adult | 35 | 0 | 53 | 8 | 5 | 5 |
| kid_2_male | 0 | teenager | 31 | 0 | 0 | 4 | 5 | 5 |
| kid_2_female | 1 | teenager | 35 | 0 | 0 | 5 | 4 | 4 |
| kid_1_male | 0 | tween | 31 | 0 | 0 | 3 | 4 | 1 |
| kid_1_female | 1 | tween | 35 | 0 | 0 | 5 | 4 | 1 |
| kid_3_male | 0 | child | 31 | 0 | 0 | 4 | 4 | 1 |
| kid_3_female | 1 | child | 35 | 0 | 0 | 5 | 4 | 1 |
| toddler_male | 0 | toddler | 31 | 0 | 0 | 1 | 1 | 1 |
| toddler_female | 1 | toddler | 35 | 0 | 0 | 5 | 1 | 1 |

表内是该 skin 实际可选的名字数；`appearance.skins[].hairMeshes/beardMeshes/...` 的 `entries` 还包含 `cover_type*` 等仅覆盖变形条目，不等于可选项。`zeroProbability` 在成人 `0`、儿童 `85`（见 `totals.skinCounts`），年龄/选择权重设置原样保留。

### 6.2 外观条目与原始定义

- `appearance.appearanceItems` 共 **328** 项，每项 `{group,kind,selectable,coverOnly,sources}`：
  - hair：158 = 命名/可选 66 + `coverOnly` 92；每项 kind `metamesh`。可选命名发型包括 Native 常规男/女与 `_typeN` 变体、Naval 新增、MultipleFix XX 新增。
  - eyebrow：11（`male_eyebrow_1..10` 10 个 Native + `female_xxeyebrow_2` 1 个 MultipleFix），全为可选 metamesh。
  - beard：79 = 命名/可选 44 + `coverOnly` 35；含 Native、`beards_nvl_*`。
  - tattooMaterial：80 项（kind `material`，Native male/female 系列、Naval `tattoo_nord_*`、MultipleFix 特殊纹身材质等）；它们不是 metamesh，不能按头发网格导出，需通过材质/贴图切换。
- 每个 skin 的 `body` 保存 XML 全部身体相关字段：`body_meta_mesh`、`body_meta_mesh_shoulders`、`body_meta_mesh_upperbody`、`legs_mesh`、`hands_mesh`、`face_meta_mesh`、`underwear_bottom_mesh`、`underwear_top_mesh`、`skeleton`（为 `human_skeleton` 名称，不是骨骼资产 GUID）、`body_mesh_suffix`。女性应用 XSLT 后 face_meta_mesh 为 MultipleFix head。没有独立可选择的“眼睛网格/牙齿网格”字段；眼睛颜色属于颜色梯度、眼眉/胡须/妆造等由以上网格与材质驱动，不能虚构未出现的 Native eye/teeth 资源。
- 每个 skin 保留：`attrs` 全部 XML 属性（如 gender、maturity、morph_key、uses_stitching、skeleton、min_scale 等）；`colors` 四组梯度 `hair` 32 点、`skin` 24 点、`eye` 20 点、`tattoo` 20 点（每点原始 RGB/权重字符串和可解析数值）；`deformKeys` 全部 63 项（年龄/形体 morph 目标名和定义）；`presets`（原 XML 若无则 null）、`constraints` 及子节点、`voiceTypes` 所属组、`faceTextures`（attrs.name、attrs.lod_material、color、tags）、`mouthTextures`、`tattoo_materials` 的概率/年龄/性别权重等均在 `skins[]` 完整保存；`references[]` 把这些逻辑引用解析为 GUID。
- 皮肤逻辑面部分贴图名 16（`face_textures.name`，如 `head_male_a…`、`head_female_*`、`head_female_xx*`）与 44 个面部贴图引用并未按名字解析到名为该字符串的 Tpac Texture（见 §7 风险），但对应的 `.lod_material` 已解析到真实材质；面部合成可能是运行时材质/贴图组合，不应把 16 个逻辑名直接计为 16 张已有同名贴图。

## 7. 已解析引用、缺口与风险（必须传给导出器）

1. **没有缺失的装备网格**：2,246/2,246 条装备直接网格引用 found=true，1,300 条 Armor 全部可映射 GUID；安装的 CKE 33 条 Armor 均命中 CKE 自有资产。
2. **装备材质闭包仍有 2 个未解析的 part Material GUID**（`equipment.assets.unresolvedMaterialGuids`，共影响 27 条 part 绑定）：
   - `4a1a457a-51ff-4ab0-8b6d-b6ca819b3953`：4 个 part，出现在 Native `sturgia_infantry_shield_b`；索引中有同名 Material 候选 `sturgia_infantry_shield_b`（GUID `18a3b46e-ea02-4fd4-921d-0fa6e63cd32f`）。
   - `75f80776-46fb-431c-9442-9a13c0adc275`：23 个 part，出现在 NavalDLC `tacky_bandit_helmet`、`tacky_bandit_helmet_b`、`tacky_bandit_helmet_c`；有同名 Material 资产 `tacky_bandit_helmet`（GUID `3f277e41-623c-4d32-ab51-d108dc46246e`）。
   - 这是 Tpac 内 part 引用旧/缺失材质 GUID 的问题；导出器应按材质名 fallback（或做 GUID 重映射），不能直接 `assets.materials[guid]` 得到对象就崩溃/留空。除这两处，其余 680 个装备闭包材质都按 GUID 解析成功。
3. **外观闭包**：Metamesh 275/275 引用找到；Material 96 个唯一名（213 条引用）全部找到、最终闭包131材质；Texture 闭包200。仍有 `unresolvedTextureGuids: ["eb2676dd-101b-49fe-8691-a7a5ad6a4f72"]`，来自 MultipleFix `add_xx_female_hair_2_mat1` 的材质引用的贴图 GUID，索引中未找到；另有 16 个面部贴图逻辑名/44 条引用无法按名字验证（见 §6）。`appearance.unresolvedReferences` 完整列出 `{kind,name,field}`，不要把 “275 个 metamesh 全部解析”误写成“所有贴图字节已找到”。
4. **CraftedItem 是另一个提取缺口**：562 条锻造产物（Native 180、SandBoxCore 285、NavalDLC 66、CKE 31）没有可直接导出的自有网格；它们由 `parts[]` 拼装，本次只做清点，未解析 `CraftingPiece` 对应网格/材质，也未纳入1,084装备闭包。若产品要展示随机/锻造武器成品，需另开任务解析 crafting pieces 的几何拼装。对“角色六槽外观”，它们不影响 1,300 护甲计数。
5. **名称/本地化**：1,903 Item 中 16 条无中文（9 Armor：8 Dummy+`mp_light_armor`；6 Naval 旗；1 Coop Orange），有英文 fallback；全部 CKE 条目有中文。CraftedItem 也有中文名称。占位/多人条目需要产品规则过滤而不是误报为素材缺失。
6. **Tpac 数据是元数据索引**：全部顶点数/面数来自每条 part 的属性，不代表本报告已输出 glTF/PNG。完整贴图像素解包另在 lead 的并行任务中；本目录的资产清单可以作为其“只导出必要闭包”的精确白名单。`Geometry` 等类型是索引器记录到的资产类型，未声称已解析成可渲染文件。
7. **肩部分类无原生依据**：不能用 `wardrobeSlots` 的双方括号把 172 件变成 344 件；若要六槽 UI，需要模型名/人工规则将 Cape 拆成披风 vs 肩甲，本目录只提供真实 `nativeSlot: "cape"` 与兼容提示。
8. **已装 mod 动态资源**：CKE 33 个未引用 Metamesh、MultipleFix 9 个未引用发型/额外头模材质贴图存在于 Tpac 但没有被当前启用 XML/XSLT 闭包引用，可能由脚本/菜单调用；本目录没有把这些候选混入正式闭包，已在此明确报告。

## 8. 与现有项目的覆盖差距及优先动作

`existing-coverage.json` 真实对比旧 `public/assets/manifest.json`（本次只读，未改）：

- manifest 104 个模型：其中 67 个是可穿护甲模型（head13、cape8、shoulder8、body20、hands9、legs9；对应 UI 可选项67、空槽占位7） + 37 个基础外观模型（旧导出中的23发型、6胡须、8身体/头/手脚件）。manifest 67 张贴图（39 官方/28 CKE）。
- 新目录全部67个旧可穿模型都能按 `model == XML mesh` 精确匹配；旧 UI 中 34 原版 + 33 CKE 的 67 条服装选择只是 **Armor 1,300 条的 6.92%**（这些模型名覆盖到 90 条 Armor 定义，因模型名被多个条目共享）。唯一网格口径：1,300 条 Armor 使用 **781 个唯一 Mesh 名**，旧 manifest 只覆盖 67 个（8.58%），**714 个护甲网格从未提取**；所有 Item 的 `equippedMesh` 唯一数为 1,025。缺口模块（按定义）：Native 486、SandBoxCore 634、NavalDLC 90、CKE 0（CKE 的33件成品旧目录已全有，但非 Armor 的 CKE 装备与外观看不到）。
- 旧 manifest 不是本目录的引用来源；覆盖统计只是变更前的基线。Lead 现在 source_index 787 条相对完整 Armor 1,300 仍有 513 条条目缺口；需要以本目录为准补 source_index 的过滤/归类器，而非继续手工补 34/33 名单。

**建议优先级（研究结论，不直接改代码）：**

1. **P0 接通全量 Armor**：让 source_index/选择器直接消费 `equipment.items` 中 1,300 条 `category=="armor"`，以 `nativeSlot` 五值建索引；Cape 若要显示为披风/肩双入口只作为 UI 分组。过滤 `duplicateId` 的 Naval 无 Type 占位（它们原本就不在 Armor 统计内）；是否隐藏 Dummy/MP 条目由明确白名单/黑名单决定。
2. **P0 外观从 37 个模型扩展到完整 skin 闭包**：旧清单只有基础造型的一小部分；现在有 10 skin、328 外观条目、面部/颜色/年龄等完整定义，且 MultipleFix/Naval 新增发型、胡子、纹身。优先导入已引用闭包（外观275 Metamesh/131 Material/200 Texture），再做可选 mul mod 未引用候选。
3. **P0/P1 提取覆盖**：按装备闭包1,084 + 外观闭包275 的 GUID 白名单去解包→导出。当前旧资产距离全部 Armor 网格差714个唯一Mesh；仅补 Armor 就至少还有513条定义未在 source_index。装备闭包大部分在 Native（937/1084），NavalDLC 有110个不应遗漏，CKE37个入闭包（33 Armor + 其他武器等）。
4. **P1 修数据边界**：两个装备 part 材质 GUID 用同名 Material fallback；外观 `add_xx_female_hair_2_mat1` 的缺失贴图 GUID 与16个面部逻辑名单独标记/运行时合成测试，不要静默丢材质；多子网格同 LOD（226 个 Metamesh）必须全量拼装。
5. **P2 可选/延后**：CKE 33 个未被引用风格变体、MultipleFix 9 个未启用发型/额外头模材质、坐骑涂层乘数在实时渲染的还原、562 条 CraftedItem 的锻造件拼装。它们都不影响“六槽 Armor 1,300 + 当前有效 skin 外观”这一核心全量集，但属于完整资产策略的已知边界。

## 9. 可复核断言（直接跑 JSON）

```python
import json
D = r"D:\File\WorkSpace\dsh-im\calradia-wardrobe\research\catalog"
e = json.load(open(D + r"\equipment-all.json", encoding="utf-8"))
a = json.load(open(D + r"\appearance-all.json", encoding="utf-8"))
assert len(e["items"]) == 1903 and len(e["craftedItems"]) == 562
assert e["totals"]["armorTotal"] == 1300
assert e["totals"]["armorSlots"] == {"head":492, "cape":172, "body":478, "hands":78, "legs":80}
assert e["totals"]["references"] == {"total":2246,"resolved":2246,"unresolved":0,"itemsWithAnyMeshRef":1903,"itemsWithNoMeshRef":0}
assert e["assets"]["unresolvedMaterialGuids"] == ["4a1a457a-51ff-4ab0-8b6d-b6ca819b3953","75f80776-46fb-431c-9442-9a13c0adc275"]
assert (len(e["assets"]["metameshes"]), len(e["assets"]["materials"]), len(e["assets"]["textures"])) == (1084,680,2005)
assert (len(a["appearanceItems"]), len(a["skins"]), len(a["assets"]["metameshes"]), len(a["assets"]["materials"]), len(a["assets"]["textures"])) == (328,10,275,131,200)
```
