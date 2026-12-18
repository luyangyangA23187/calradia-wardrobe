# calradia-wardrobe 全量真实资产导出（v4）— 最终报告

状态：**已完成并通过最终只读自检**（`verify_v4.py` 退出码 0，`ok: true`）。范围仅限已启用 Armor 五原生槽的外观/护甲骨与当前已启用的皮肤外观闭包；未扩大到非护甲武器、坐骑或旗帜的模型导出。

## 1. 落盘位置

| 内容 | 路径 |
|---|---|
| 前端可消费的最终 v4 资产 | `calradia-wardrobe/public/assets/v4/` |
| v4 目录清单 | `catalog.json`、`models.json`、`textures.json` 与 `models/*.bin` |
| 完整 LOD0 DAE 档案（1056 个） | `_scratch/catalog-full/dae/`（833,756,807 B） |
| 构建暂存区（与已发布三份 JSON 字节一致） | `_scratch/catalog-full/stage-v4/` |
| 导出任务（1056 键） | `_scratch/catalog-full/tasks.json` |
| DAE 导出器源码/二进制 | `_scratch/catalog-full/CatalogExporter/`、`.../bin/Release/net6.0/CatalogExporter.exe` |
| DAE→CW3M 转换、catalog/textures 汇总 | `_scratch/catalog-full/convert_full.py` |
| 导出日志 | `_scratch/catalog-full/logs/export-all.jsonl`、`export-missing.jsonl` 等 |
| 只读验收脚本 | `_scratch/catalog-full/verify_v4.py` |
| 验收结果（机器可读） | `_scratch/catalog-full/verify.json` |
| 权威研究目录（未改动） | `calradia-wardrobe/research/catalog/equipment-all.json`、`appearance-all.json`、`REPORT.md` |
| schema 文档 | `_scratch/catalog-full/SCHEMA.md`（另存 `research/catalog/v4-SCHEMA.md`） |

旧 `public/assets/v3` 与 `_scratch/atlas-full` 未改动；未改 `src`。v4 为独立新目录，已有路径可被前端从 `/assets/v4/...` 解析。

### 发布文件字节数与 SHA-256

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| catalog.json | 11,214,051 | `0e872fc71e51194912ce27d90c4ce455dd286982d4640ee4bdd61d85a888a972` |
| models.json | 2,283,612 | `40ad4791e10c91df83c0ed2ca098ff6c78b85a4fa5c631ba2e8b857ce9730b47` |
| textures.json | 1,095,096 | `fef2f07c1893d2348475e013b101542065b9c02f604721f9980cdcdc3153ebba` |
| models/*.bin（1056） | 238,578,744（227.53 MiB） | 各二进制 SHA-256 见 models.json 逐项 `sha256` |

## 2. 覆盖与最终计数

### 装备 / 护甲骨

- 目录中 Item 定义 1903 条，另有独立 CraftedItem 模板 562 条。
- **Armor = 1300 个唯一 item**，五原生槽：Head 492、Cape 172、Body 478、Hands 78、Legs 80。1300 件全部有真实模型二进制；`armor[].equippedMesh` 的集合与 781 个 armor 模型键完全一致，`missingArmorModelRefs=[]`。
- 无原生 Shoulder 第六槽：游戏 XML 把肩甲与披风都归入 `Type="Cape"`。v4 中 172 条 Cape 全部有 `wardrobeSlots:["cape","shoulder"]`；其余分别只有 `["head"]`、`["body"]`、`["hands"]`、`["legs"]`。`counts.armorBySlot` 是原生五槽计数，`armorBySlot` 字段是各槽 id 列表。若前端做六标签，需要自行定义 shoulder 展示分类，不能把本目录的 cape 数当六槽之一再重复求和。
- 护甲状腺字段在 `armor`（Armor 组件原始属性）：`has_gender_variations` 存在 860 条（true 362 / false 498，其余缺省）；`covers_body` 存在 478、true 423；`covers_hands` 存在 66、true 36；`covers_legs` 存在 80、true 76；`covers_head` 原生 Armor 属性无此键。头部遮盖由 `hair_cover_type`（492 条）与 `beard_cover_type`（384 条）表达。统一成布尔时建议“缺失=false，数值/字符串 true 为真”，并在 UI 说明缺省不等于明确 false。
- 中文名：`nameZh` 填充 1291 条；9 条是引擎 dummy/多人 dummy 护甲（Native 5、SandBoxCore 4）无中文本地化，`nameZh:null` 且 `zhMissing:true`，未编造名称。英文/键名/原始名称仍在。
- 来源：Native 509、SandBoxCore 668、NavalDLC 90、CKE 33；总计 1300。Armor 中 `moduleKind` official 1267、mod 33。

### 外观闭包

- 已启用 appearance 选择项 328 条（hair 158、beard 79、eyebrow 11、tattooMaterial 80），10 个 skin：man、woman、kid_2_male、kid_2_female、kid_1_male、kid_1_female、kid_3_male、kid_3_female、toddler_male、toddler_female；完整定义保留在 `catalog.json.skins`。
- **当前启用闭包的 275 个外观 Metamesh 全部已导出**：Native 234、NavalDLC 28、MultipleFix 13。含 NavalDLC 头发/眉毛/胡须与 MultipleFix 的 xx 女头模、眉毛、发型、纹身材质；tattooMaterial 是材质/贴图定义，不以独立网格二进制存在，已归入 `appearanceItems`、`appearanceAssets.materials/textures`。

### 模型 / 网格 / 材质 / 贴图

| 集合 | 模型 bin | 顶点 | 三角形 | 子网格(submesh) | 字节 | morph 模型 |
|---|---:|---:|---:|---:|---:|---:|
| armor | 781 | 3,110,230 | 4,269,047 | 968 | 164,516,160 | 18 |
| appearance | 275 | 1,387,076 | 1,721,294 | 341 | 74,062,584 | 5 |
| 合计 | **1056** | **4,497,306** | **5,990,341** | **1309** | **238,578,744** | **23** |

- 索引数 17,971,023；总 morph 帧数（跨模型求和）552（头模各 101 帧×2；其余为头发/胡须/眉毛等闭包内 shape）。
- 模块模型数：Native 896、NavalDLC 114、MultipleFix 13、CKE 33。每个二进制覆盖所属件全部 LOD0 基组（含 `.lod0.gen` 生成几何副本及不同材质 chunk），**不包含 LOD1–5**，未对多 LOD 做合并去重。
- 单子网格 836 模型、2 子网格 193、3 子网格 21、4 子网格 6 → 多子网格模型共 220；多材质模型 175。
- 44 个模型的 46 个 LOD0 网格缺失可读的 vertex stream，已用 TpacTool 解码得到的 `editData` 补全（CKE 33 模型/35 网格，其中 rho_warlord_armor、rho_boarskin_over_mail 各 2；MultipleFix 11 模型/11 个 xx 头发网格）。没有静默空模型，`models[].fallbackVertexStreams` 逐项记录。
- 研究 Catalog 资产闭包：equipment metamesh 1084 / material 680 / texture 2005；appearance metamesh 275 / material 131 / texture 200。实际模型只导出 Armor 与 appearance 所用的模型；equipment 其余（非 Armor 装备）未导出模型二进制，其材质贴图仍在 union texture 索引中。

## 3. 二进制格式与旧 v3 兼容性

- 仍用 **CW3M v3 二进制**（magic `0x4D335743`，version 3）。28 B 头：`<7I>` = magic, 3, vertexCount, indexCount, submeshCount, morphCount, 0；随后 float32 pos/normal/uv（每顶点 32 B）、uint32 索引、每子网格 3×uint32(start,count,material)、morph 增量（frame-major，全模型统一最大帧数，不足补零）。布局/坐标轴沿用旧 v3：Y-up，`pos=(x,z,-y)`，normal 同轴变换，UV 不变。详见 SCHEMA.md。
- `models.json` 是旧 loader 的超集：所需 `file/vertexCount/triangleCount/bytes/materials/morphs/morphCount` 齐备；material 保留 `name/maps/alpha/shader` 等旧字段，并补 GUID、完整槽位、`effectiveSource`、`submesh` 映射；`morphs` 长度等于 `morphCount`，两个 101 帧头模沿用旧 101 个脸型 morph 名（`morphNamesSource:"old-v3-face"`），其余为新生成通用名（`morphNamesSource:"generic"`）。
- **适配点**：现前端 `src/core/assetLoaderV3.ts` 仍用编译期 `ASSET_ROOT=/assets/v3/` 取 manifest 与 bin。v4 二进制/模型清单可由 `parseMeshBuffer` 原样消费，但需将取模型清单/二进制的位置改到 `/assets/v4/` 或加版本适配；`catalog.json` 的 v4 schema 与旧 catalog 不同，旧 UI 的 catalog 读取/槽分类也需适配。未修改 `src`。
- `catalog.json.legacyV3ModelMap`：890 个旧 v3 模型键有对应键（含 9 个别名如 head_female→head_xxfemale_a、body_male→body_male_a、female_eyebrow_2→female_xxeyebrow_2）。`legacyV3Unmapped` 4 个：female_eyebrow_3/4/6/7（当前启用闭包不含，未导出）。`oldModelMap` 是全部新键的恒等映射。旧 v3 有而 v4 未导出的其余外观属于当前未启用闭包/旧选择，不是 Armor 缺口。

## 4. 材质贴图引用（待后续全量解码，未缩放）

`textures.json` 是研究目录装备+外观闭包的并集：**2202 个唯一 Texture GUID**，全带原始宽高/格式/mips/数组层/像素格式/源路径、使用过它的材质 GUID 和 v4 模型键。所有尺寸仅读 Tpac 元数据；**未解码、未降采样、未转 PNG**，原始 4K 保持 4K。

- 被本次导出 1056 模型实际引用：**1529 个**（armor 专属 1459、appearance 专属 68、两集合共享 2=合计1529）。优先解码 armor 集合即 1461 个（1459+共享2），其中 armors 用到 4096×4096 的贴图 104 张（全部保留原尺寸）。全并集中共 220 张 4096×4096，不能只按 1529 之外的子集决定丢弃。
- 其余 **673 个**仅被未导出的非 Armor 装备材质闭包引用，当前前端显示 v4 模型不需要；保留在文件中供以后扩展。
- 被 v4 引用的格式分布：DXT1 865、BC5 346、DXT5 175、BC7 139、R8G8B8A8_UNORM 3、BC4 1。常用维度：2048² 863、512² 334、1024² 187、4096² 104、1024×2048 20、256² 4、1984×2136 3、16² 2 等。格式/尺寸只是原包声明；真正解码仍需后续 BCn 解码管线。
- 材质槽语义沿用研究目录：0=d(diffuse/albedo)、1=c(color mask)、2=n(normal)、4=s(specular)；其余原始槽号保留成 `maps.slotN`，不臆造名字。模型 `materials[].maps` 是“已解析存在的槽→贴图名”；`textureRefs` 保留原始所有（slot, GUID）对。
- **已知唯一缺失引用**：`eb2676dd-101b-49fe-8691-a7a5ad6a4f72`（slot 1 color mask）。GUID 被 MultipleFix 的一个次级 fallback 材质 `add_xx_female_hair_2_mat1` 引用，经 7 个 xx 发型（add_xx_female_hair_2/6/7/9/10/13/14）的 fallback 路径各出现一次，共 7 个引用对；全部已安装索引中没有任何此 GUID 的 Texture 记录。其余 4327/4334 纹理引用对能解析到 textures 索引。该缺失是源包缺口，不影响 1056 模型几何；`materials[].maps` 不会出现无源纹理，`verify.json.warnings` 明确记录。研究源另有 equipment unresolvedMaterialGuids=2、appearance unresolvedTextureGuids=1；未导出模型无未解析 geometry/material。
- `textures.json` 当前的 `totals.byModule` 是并集口径（Native 1769、NavalDLC 308、CKE 103、MultipleFix 22），`usedByModels` 才是 v4 实际闭包。自动统计若需“实际使用”可从 `usedByModels` 非空过滤或见 `verify.json`。

## 5. 最终自检结果

`verify_v4.py` 已逐项打开已发布文件检查，结果 `ok:true`、零 errors、一条已解释 warning：

1. 1056 个 bin 全部存在且 `public/assets/v4/models/` 磁盘数=manifest 数=1056；
2. 每个文件字节数、SHA-256、CW3M 头 7 个字段、索引/子网格/字节长度公式、子网格覆盖和材质索引全部通过；
3. 已发布 catalog/models/textures 三份 JSON 与构建暂存区 SHA-256 完全一致；
4. 1056 个归档 DAE 全部存在（manifest 的 `dae` 字段是相对 `_scratch/catalog-full/dae/` 的文件名，不是 public 资源路径）；
5. 1300 armor 的 equippedMesh 精确覆盖 781 armor model 键，无非 armor 模型混入；1903 items / 562 Crafted 数一致；模块模型集一致；
6. 材质纹理引用仅上述一个已知源 GUID（7 次）未解析，无其他异常；
7. 模型尺寸对照、morph 名长度对照、fallback 46 网格等均已检查；无动画/skeleton 变化（本范围无须）。

机器可读证据：`_scratch/catalog-full/verify.json`。

## 6. 重建命令（WORKSPACE=`D:\File\WorkSpace\dsh-im`，脚本均相对本文件目录）

前置：研究目录 `calradia-wardrobe/research/catalog/equipment-all.json`、`appearance-all.json` 已存在；.NET 6 SDK 可用（用于重编译导出器），Python 用工作区 bundled Python。保留 `_scratch/catalog-full` 的 `tasks.json`、DAE 与日志用于复现；重跑前备份/清理目标 stage 与日志，避免追加旧记录。

```powershell
$root = 'D:\File\WorkSpace\dsh-im\_scratch\catalog-full'
$modules = 'D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord\Modules'
$exp = "$root\CatalogExporter\bin\Release\net6.0\CatalogExporter.exe"
# 1) 全量导出 1056 个 Metamesh 的 LOD0（约 19 秒；已有 1056 份 DAE 可跳过）
& $exp export $modules "$root\tasks.json" "$root\dae" "$root\logs\export-all.jsonl"
# 2) DAE → CW3M v3 bin + models.json + textures.json + catalog.json → stage-v4（约 10 秒）
& C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe -X utf8 "$root\convert_full.py" --only all --stage "$root\stage-v4"
# 3) 只读验收
& C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe -X utf8 "$root\verify_v4.py" --json "$root\verify.json"
# 4) 发布：将 stage-v4 的三份 json 与 models\ 原子替换到 calradia-wardrobe\public\assets\v4\
```

说明：`convert_full.py` 的 `load_records()` 读取 `sample-manifest.jsonl`、`logs/export-all.jsonl`、`logs/export-missing.jsonl`（首次样本 12 件来自 sample-dae，正式全量补齐其余；`female_xxeyebrow_2` 的样本 DAE 无 manifest 行，由 `missing-task.json` 单件补导后记入 `export-missing.jsonl`）。保留这三个文件即可重建；如清理日志，重导全量时三个 manifest 路径规则需保持一致。`--only sample` 是 12 件小样本模式，不是最终清单。

## 7. 结论与剩余工作

- 全量 Armor 1300 件对应的 781 个网格模型、当前启用外观 275 个模型均真实转换并已落盘，无几何缺口；覆盖相较旧 787 件显著扩大并保留全部多部件/多材质子网格。CKE 33 件（Armor 闭包）也已完成。
- 前端接入剩余的是配置/UI 适配（把 loader 指向 `/assets/v4/`、读取 v4 catalog 字段、将 `wardrobeSlots` 映射到展示标签）；贴图仍待后续按 `textures.json` 解码，不是本次交付范围。无新增导出范围要求。
