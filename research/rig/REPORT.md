# calradia-wardrobe — 骨骼、姿势、眉毛与穿模研究报告

- 游戏：Mount & Blade II: Bannerlord **1.5.7**（`D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord`）
- 工作范围：**只动 `calradia-wardrobe\research\rig` 及自有 scratch**；未改生产 `src / public / dist`。
- 结论都是在本机真实游戏资产上实测/反编译得到；每条都附证据文件与复现命令。截图全部是本报告 POC 用真实 TPAC LOD0 数据在 Edge headless 里渲染出来的，不是手绘/合成示意。

## 0. TL;DR — 生产马上能接的 5 件事

| # | 规则 | 直接证据 |
|---|---|---|
| 1 | **原版 rest 就是自然 A-pose，不要 T-pose 变换。** `human_skeleton` 的肩→肘→腕约 33.4° 下斜；TPAC 蒙皮网格原始顶点已在同一绑定空间，直接叠放即对齐。 | `extracted/human_skeleton.skel.json`、`extracted/rest_pose_checks.json`、`shots/poc_female_full.png`、`shots/poc_male_full.png` |
| 2 | **眉毛是独立的 FaceGen 蒙皮网格**（`male_eyebrow_*` / `female_eyebrow_*`），不在头模/头发里。材质 `eyebrow_mat`：RGBA 图集 + **alphaTest 0.59** + 不透明混合 + 双面。 | `extracted/brows/*.dae`、`extracted/brows/eyebrows.png`、`extracted/skins_metadata.json`、`shots/contact_face_alpha.png` |
| 3 | **睫毛**是 `head_female_a` 的 `.7` 子网格（`eyelashes_mat`，`female_eyelashes.png`，**alphaTest 0.5882353**）；男性头没有睫毛子网格。睫毛与眉毛是两套网格/两张图，不能一刀切。 | `extracted/brows/female_eyelashes.png`、`extracted/base_meta.json`、`shots/poc_female_face.png` |
| 4 | **穿模主因是没按原版 SkinMask 隐藏被装备盖住的身体层**：`AllVisible(0x1E1)` 逐件 AND 每件护甲未覆盖部位才置位的 `MeshesMask`；`sturgia_cavalry_armor`（covers_body=true）→ `0x181`，隐藏 `body_*`；`fine_southern_dress`（covers_body=false）→ `0x1A1`，保留身体。 | 反编译 `SkinMask.cs`、`ArmorComponent.cs:196-215`、`MBEquipmentMissionExtensions.cs:7-20`；`shots/contact_body_mask.png` |
| 5 | **装备必须先选对性别/体型 metamesh**：`_female/_male` → `_converted(_slim)` / `_slim` → base。女性穿未转换 base（或反之）是第二个穿模源。 | 反编译 `ItemObjectViewExtensions.cs:42-72`；`extracted/item_classification.json`；POC 用 `sturgia_cavalry_armor_converted`（女）/`sturgia_cavalry_armor`（男） |

可直接复制的纯 ESM 规则模块：[`integration/character_assembly.mjs`](integration/character_assembly.mjs)，说明：[`integration/README.md`](integration/README.md)。

## 1. 方法、工具与环境

- 用 TpacTool 的 C# 解析库（`research/rig/probe/Program.cs`，本地 dotnet 8.0.428 SDK：`_scratch/bannerlord-assets/dotnet8/dotnet.exe`）：
  - `meta`：列出 TPAC 内 metamesh / material / mesh / 贴图名、GUID、子网格、LOD、材质参数。
  - `dump`：把指定 metamesh 的名字全部 LOD 的顶点流（Position / Normal / UV1 / UV2 / Tangent / BoneIndices×4 / BoneWeights×4 / Indices）写成自有 `rigmesh v2`。
  - `skel` / `tex` / 动画探测等扩展模式。`.rigmesh` 解析器：`scripts/rigmesh.mjs`（其中按 1 个 mesh 记录读文件，绕过 dump header 里多写的 `mm.Meshes.Count`）。
- 反编译：装了 `ilspycmd 8.2.0.7535`（`tools/ilspycmd/ilspycmd.exe`，用本地 dotnet 8 运行），输出在 `decompiled/`（`TaleWorlds.Core`、`TaleWorlds.MountAndBlade`、`TaleWorlds.MountAndBlade.View` 等；关键单文件另存 `decompiled/ArmorComponent.cs`、`MBEquipmentMissionExtensions.cs`）。
- 页面 POC：Three.js 0.187（项目已有依赖，没新增包）+ Edge headless (`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`) 截图；服务 `scripts/serve_rig.mjs`（根 = 项目根，端口 8917）。
- Python：自带运行时 + Pillow/numpy，用于 PNG alpha 统计与 contact sheet。

## 2. 骨架、rest 姿势与权重

### 2.1 原版 rest 是自然 A-pose（不是 T-pose）

`extracted/human_skeleton.skel.json`（TpacTool 的 `skeleton` 导出）：asset `human_skeleton`，GUID `dd7f3586-10ea-47d5-880e-a0c263862217`，**28 根骨骼**，根 `pelvis`，节点顺序即网格 BoneIndices 的索引（网格最大实际引用 26，0 个越界）。每根骨骼带 `parent` 与 `rest[16]`（列主序 4×4 局部矩阵；注意 TpacTool 写出的 `rest[15]=0`，按仿射矩阵右下角=1 处理）。

把 local rest 沿 parent 链相乘得到全局关节位置（引擎坐标：X 左右，Y 前后、脸朝 +Y，Z 上；单位米；`extracted/rest_pose_checks.json` 有全表）：

| 关节 | 引擎坐标 (x, y, z) |
|---|---|
| pelvis | 0, 0.0202, 0.9145 |
| spine / spine1 / spine2 | 0, 0.0197, 1.0089 / 0, 0.0154, 1.1657 / 0, 0.0116, 1.3051 |
| neck / head | 0, 0.0073, 1.4661 / 0, 0.0227, 1.5734 |
| l_clavicle / l_upperarm_twist | -0.0471, -0.0137, 1.4136 / **-0.1863, -0.0137, 1.4136** |
| l_foretwist（肘） | **-0.4272, -0.0240, 1.2546** |
| l_hand（腕） | **-0.6501, -0.0088, 1.1072** |
| r_upperarm_twist / r_foretwist / r_hand | 镜像：+0.1863,-0.0137,1.4136 / +0.4272,-0.0240,1.2545 / +0.6501,-0.0088,1.1072 |

- 上臂（肩→肘）相对水平面下斜 **左 33.40° / 右 33.41°**；前臂（肘→腕）**左 33.42° / 右 33.41°**。这就是 A-pose，而不是双臂平举的 T-pose。
- 原版 TPAC 的蒙皮网格顶点就存于该 rest/bind 空间：静态拼装时 `G_rest · inverse(B_rest) = I`，所以**不需要 LBS**，直接用原始顶点 + 各 metamesh 原变换。POC 正是这样渲染：头、身体、手、脚、发、独立眉毛、女版/男版护甲都在同一 bind 空间对齐（见 §5 截图）。旧管线若把上臂/整身转到宽 T-pose，就偏离了原生姿态，袖管、肩甲、护颈、躯干对应关系都会错位。
- 动态姿势才需要 LBS：`linearBlendSkin(positions, boneIdx, boneW, skinMatrices)`（`integration/character_assembly.mjs`）。**8-bit 权重和不恒为 255**：`rest_pose_checks.json` 实测 17 个 LOD0 网格，最小权重和：body_female_a **199**、body_male_a 205、head_female_a 211、hair_female_a 213、head_male_a 233、sturgia 护甲（base/converted）**200**；若直接按 `w/255` 加权，最坏顶点向原点收缩 **21.96%**。必须先除四槽权重和。自检里对真实 `body_female_a` rigmesh 用单位 skin matrices 验证 `linearBlendSkin` 最大误差 0。
- 关于 DAE / 导出器：TpacTool 的 Collada 导出支持 skeleton/skin（`SupportsSkeleton`），`probe export` 也导出过眉毛静态 DAE（`extracted/brows/*.dae`）。为了让浏览器 POC 不含中间格式损失，我们采用更直接的“原始流 → rigmesh → POC”的路径，没有把整身动画重定向到别的骨架。**未完成**：待机/动作动画片段的解压与实时驱动不在本报告验证范围内；这里验证的是原版 rest A-pose + LBS 数学。

### 2.2 身体资产（POC 使用的 LOD0，全部来自 TPAC `dump`，62 个 rigmesh 含所有 LOD）

- 女性：`head_female_a`（base + `.2` mouth + `.6` eye + `.7` face_eyelash_mesh）、`body_female_a`、`hands_male_a`、`feet_male_a`、`hair_female_a`、`female_eyebrow_2`。
- 男性：`head_male_a`（base + `.1` eye + `.2` mouth；**无睫毛子网格**）、`body_male_a`、`hands_male_a`、`feet_male_a`、`hair_male_h_a`、`male_eyebrow_2`。
- 护甲：女 `sturgia_cavalry_armor_converted`，男 `sturgia_cavalry_armor`（同一 Metamesh 的性别变体）。
- 手/脚为男女共用（`hands_male_a` / `feet_male_a`），跟随同一 rest 骨架。

## 3. 眉毛与睫毛：机制、资产与正确渲染

### 3.1 为什么现在的头模没有眉毛

- `head_female_a` 的 LOD0 子网格只有 4 个：base（1453 顶点）、`.2` mouth、`.6` eye、`.7` face_eyelash_mesh；`head_male_a` 只有 base、`.1` eye、`.2` mouth。**两张头都没有任何眉毛几何**。
- 眉毛在 TPAC 里是独立的 FaceGen 蒙皮 metamesh：`extracted/brow_meta.json` 捕获 25 条（metamesh + material 记录），`extracted/brows/` 有 `male_eyebrow_1..10.dae`、`female_eyebrow_1..7.dae`（共 17 个可用编号，另有空占位 `male_eyebrow.dae`/`female_eyebrow.dae`）。它们用 `human_skeleton` 权重，顶点数约 100 左右（很小），材质统一 `eyebrow_mat`。因此**只拼 “head + hair + armor” 永远不会有眉毛**；隐藏睫毛也不会产生眉毛，只会丢掉女性头的 `.7` 子网格。
- 睫毛：女性头 LOD0 `.7` 子网格 `face_eyelash_mesh`（72 顶点 / 76 三角形），材质 `eyelashes_mat`；男性头没有。之前“缺睫毛 alpha 就把睫毛隐藏”的做法即使只看睫毛也是错误的（应修材质而不是隐藏），更不能作为去掉所有 “lash/眉部” 的理由——眉毛是完全独立的资产。

### 3.2 skins.xml 眉毛索引（`extracted/skins_metadata.json`，由 `scripts/extract_skins_metadata.py` 解析）

| 性别（skin） | eyebrow_meshes 顺序（0-based，**首项不是空项**） |
|---|---|
| man (`gender=0`) | `male_eyebrow_1`, `male_eyebrow_2`, `male_eyebrow_3`, `male_eyebrow_4`, `male_eyebrow_5`, `male_eyebrow_7`, `male_eyebrow_8`, `male_eyebrow_9`, `male_eyebrow_10`, `male_eyebrow_6` |
| woman (`gender=1`) | `female_eyebrow_2`, `female_eyebrow_3`, `female_eyebrow_4`, `female_eyebrow_6`, `female_eyebrow_7` |

- POC 实际用 `female_eyebrow_2`（女 idx 0）与 `male_eyebrow_2`（男 idx 1）。`pickEyebrowName(metadata, gender, index)` 已实现；注意 hair/beard 列表首项才是空（无发型/无胡须），所以不要把“hair 索引 0 = 光头”套到眉毛上。
- 同一文件还包含全部 hair / beard 条目（man 29 hair / 42 beard；woman 22 hair / 1 beard——woman 的 beard 仅一个空占位，实用为 0），带 `cover_type1..4`（见 §4.5）。

### 3.3 材质与 alpha 图集

| 材质名 / GUID | 贴图 | 尺寸 | 原生 alphaTest | 其它参数 |
|---|---|---|---|---|
| `eyebrow_mat` `aea6a6ee-1296-47f5-a559-b0f7a3006a1b` | `extracted/brows/eyebrows.png` | 1024×1024 RGBA | **0.59**（150/255） | twoSided；不透明混合；不透明度来自 alpha 通道 |
| `eyelashes_mat` `e1fb22c2-84c8-4f5a-a207-f4512faa473f` | `extracted/brows/female_eyelashes.png` | 256×256 RGBA | **0.5882353**（150/255） | 同上 |

`extracted/brows/` 同时有 DDS→PNG 的 eyebrows 法线/高光（`eyebrows_n.png`、`eyebrows_s.png`）与 `hair_shift.dds`。`eyebrows.png` 里可见 10 条眉毛形状 + 顶部中央一对睫毛形状；`female_eyelashes.png` 只有一对女性睫毛。

`scripts/analyze_alpha.py` 实测（`shots/alpha_proof_*.png` 有 raw RGB / over-white / 棋盘格三联图）：

| 图集 | alpha min/max | 均值 | α=0 | α≤128 | α≥151 | 完全不透明 |
|---|---|---|---|---|---|---|
| eyebrows.png | 0 / 255 | 23.35 | 73.4% | 91.5% | **6.7%** | 0% |
| female_eyelashes.png | 0 / 221 | 21.99 | 77.9% | 91.9% | **6.3%** | 0% |

→ 这是“细发丝在透明底上”的 cutout 图，**必须**用 alpha test（WebGL 用 `discard`，Three.js 用 `alphaTest`）。`alphaTest=0` 时透明区域不会被丢弃：眉毛卡片变成两条粗黑/橄榄色块，睫毛变成粗黑环（见 `shots/contact_face_alpha.png` 中图），这就是“把 RGBA 当不透明贴图”的失败模式。使用 `transparent:false, alphaTest, depthWrite:true, side:DoubleSide`，`map` 设 `SRGBColorSpace`；图集本身带色（眉毛可见像素 RGB 均值约 108,101,82；睫毛 21,13,6），不要额外染黑/压暗。POC 直接用真实图集，因此 `shots/poc_female_face.png` 中眉毛呈自然灰褐色发丝、睫毛为细黑线；隐藏 eyebrow 后的 `poc_female_face_hidden.png` 眉毛消失（对照）。

Three.js 材质写法与索引 API 见 `integration/README.md` §2 与 `integration/character_assembly.mjs` 的 `MATERIAL_RULES`、`pickEyebrowName`、`hasEyelashSubmesh`。

## 4. 穿模根因与最可靠的修复策略

### 4.1 根因 A：姿势不对（T-pose ≠ 原版 rest A-pose）

原版头身与各装备的绑定姿势是 rest A-pose（§2.1）。静态导出后在 Three.js 里人为摆成宽 T-pose（上臂抬平）会把肩/上臂的蒙皮（袖子、肩甲、身体）拉到非设计位置：即使躯干对齐，肩颈、袖口、手臂与护甲也会错位或露馅。**修复：不旋转，直接用原版顶点/rest**。这是最省成本也最忠实的一步。

### 4.2 根因 B：没有按装备分区隐藏皮肤层（最重要）

原版不靠“布料包住身体”，而是**按 `covers_*` 标志直接不画被盖住的皮肤层**：

- `decompiled/Core/TaleWorlds.Core/SkinMask.cs`：`HeadVisible=1, BodyVisible=0x20, UnderwearVisible=0x40, HandsVisible=0x80, LegsVisible=0x100, AllVisible=0x1E1`。
- `decompiled/Core/TaleWorlds.Core/ArmorComponent.cs:196-215`（`decompiled/ArmorComponent.cs` 同）：`if (!covers_head) MeshesMask |= HeadVisible; if (!covers_body) MeshesMask |= BodyVisible; if (!covers_hands) ...; if (!covers_legs) ...`。它**从不**设置 UnderwearVisible。
- `decompiled/MountAndBlade/TaleWorlds.MountAndBlade/MBEquipmentMissionExtensions.cs:7-20`：`SkinMask skinMask = SkinMask.AllVisible;` 遍历 `NumAllWeaponSlots`（骑乘/HorseHarness）、`Body`、`Leg`、`Gloves`、`Cape` 槽，装备有 ArmorComponent（或 CosmeticItem）就 `skinMask &= ArmorComponent.MeshesMask`。**Head 槽不参与该 AND**——头盔只控制头发/胡须。
- 结果：`sturgia_cavalry_armor` 的 armor 行 `covers_body=true` 其余 false → `MeshesMask = 0x181`；装备后最终 `mask = 0x1E1 & 0x181 = 0x181`，`BodyVisible` 清零 → 不画 `body_*`。`fine_southern_dress`（mesh `aserai_female_costume`，`covers_body=false`）→ `0x1A1`，身体层保留（礼服露颈肩/开衩是设计）。
- 实测对照：`shots/contact_body_mask.png` 左图（sturgia + 仍画 `body_female_a`）：腰带缝隙与腋下能见肉色皮肤；右图（按 `covers_body=true` 隐藏 body）：干净。两张同相机同姿势，`shots/poc_female_unmasked.png` vs `shots/poc_female_full.png`。
- 生产规则已经实现在 `computeEquipSkinMask` / `visibleSkinParts`：传入所有已穿 armor 分类行，函数按 `item_type` 自动只让 BodyArmor/LegArmor/HandArmor/Cape/HorseHarness 参与并忽略 HeadArmor；再决定是否加 body/hands/legs(feet)/head 皮肤层。只要穿任意参与 AND 的护甲，UnderwearVisible 必为 0（原版代码推论）。

### 4.3 根因 C：性别/体型变体没选对

`decompiled/MountAndBladeView/TaleWorlds.MountAndBlade.View/ItemObjectViewExtensions.cs:42-72` + `ItemCollectionElementViewExtensions.cs:31-48`：

1. 先试 `<mesh>_female` / `<mesh>_male`；
2. 再试 `<mesh>_converted_slim` / `<mesh>_converted`（`flag && isFemale` 为真）；或 `<mesh>_slim` / `<mesh>`（否则）；
3. 取不到 → 回退 `<mesh>`（基础名，`GetCopy(base, true, true)`）。

`flag = item.ArmorComponent.MultiMeshHasGenderVariations`（`has_gender_variations` 未显式写 false 时为 true）。`_converted` 是站姿/女性体型转换版本，`_slim` 是瘦体型，`_converted_slim` 二者兼具。POC 实测：`sturgia_cavalry_armor_converted` 在 rest A-pose 下贴合 `body_female_a`，`sturgia_cavalry_armor` 贴合 `body_male_a`；护甲袖子长度、腰带、裙摆随身体一致，无悬空/错位。若女性使用未转换的 base，衣服按男性肩宽/躯干建模，会既不合身又露身体。

`extracted/item_classification.json`（`scripts/classify_armors.py` 完整解析 10 个 items XML，702 条）：字段 `id, mesh, item_type, file, has_gender_variations, covers_body/head/hands/legs, no_slim, armor_type, hair_cover_type, beard_cover_type, modifier_group, skin_mask`。统计：BodyArmor 247、HeadArmor 256、HandArmor 35、LegArmor 39、Cape 91、HorseHarness 34；`has_gender_variations=true` 449 / false 253；covers_body=true 212、covers_hands=true 16、covers_legs=true 36、covers_head=true 1（`chain_horse_harness`）；hair_cover_type：all 198、type1 12、type2 26、type3 16、none 5、缺省 445；beard_cover_type：type2 84、type3 32、type4 23、all 33、none 29、缺省 501。`no_slim` 全 false。`resolveEquipmentMetamesh(baseMesh, ctx, hasMetamesh)` 已实现上述顺序并通过自检（包括 `has_gender_variations=false` 时女性回退 base/_slim、显式 `_female` 优先、fallback 等）。

### 4.4 原版没有用哪些“偏方”

- 不靠双面材质/深度偏移来修复身体穿出：`covers_body=true` 的装备直接隐藏 body 皮肤层（代码即上述）。双面材质只用于眉眼等 cutout 片（材质 twoSided）和头发。
- 不是“再叠一层衣服网格”或依赖布料模拟：本机 decompiled `ArmorComponent` 没有这层逻辑；`clothMetamesh` 字段存在于 metamesh 头但静态 POC 不启用布料，正确 mask 下已无穿模。
- Skin morph / 体型变形：原版可能对脸/体型有 FaceGen 调整（本报告只验证默认体型 rest），但**默认体型**下，仅靠 rest A-pose + 正确变体 + SkinMask 就已经让 POC 无穿模；无需先做 morph 才能上生产。

### 4.5 头发/胡须与头盔覆盖（数据强推，接入后建议回归一次）

`skins.xml` 每个 `hair_mesh` / `beard_mesh` 可带 `cover_type1..4`（适配各类头盔的短发/短须网格）；装备的 `<Armor hair_cover_type="typeN">` / `beard_cover_type="typeN"` 与之一一对应：N=1..4 时用 `entry.cover_typeN`（缺失则保留原名），`all` 应隐藏头发/胡须，`none` 不覆盖。示例（来自 `extracted/skins_metadata.json`）：`female_hair_m`：type1→`female_hair_m_type1`、type2→`female_hair_m_type2`、type4→`female_hair_m`；`hair_male_g_b`：type1→`_type1`、type2→`_type2`、type3→`_type3`、type4→`hair_male_g_b`。`resolveCoveredMesh(entry, coverType)` 已实现。**限制**：原生 `SkinGenerationParams`/hair-cover 选择在 `TaleWorlds.Native.dll`，未能反编译逐行确认；“skins.xml 字段 + ArmorComponent 枚举”是一致且强的证据，但 headgear 替换尚未在 POC 渲染实测；POC 场景未含头盔（护甲为 sturgia 躯干甲，无 head 装备）。

### 4.6 跨性别、DLC、不同体型

- 跨性别：按原版顺序选变体；`has_gender_variations=false` 的装备没有 `_converted`，女性只能回退 base/_slim。是否合身取决于资产，不保证。建议生产 UI 对“无对应性别变体的跨穿”标注，不要全局隐藏 body 去掩盖（会导致礼服/裸臂装备缺身体）。
- 不同体型（slim）：`slim=true` 时女性用 `_converted_slim`、男性用 `_slim`；`no_slim` 当前 1.5.7 全部 false。POC 未渲染 slim 体型（未导出 `body_female_a_slim` 等），选择逻辑已单元测试。
- DLC / 新装备：`classify_armors.py` 遍历 `Modules/*/ModuleData/items/*.xml`，DLC 装上后重跑即可自动纳入；`extract_skins_metadata.py` 读 `Modules/Native/ModuleData/skins.xml`。本机仅安装原版（SandBoxCore 10 个 items 文件、702 条 armor 行），**DLC 条目未实测**。变体可用性由导出后的 metamesh 名单决定（`hasMetamesh` 回调），导出管线需把 `_converted/_slim/_female/_male` 变体一并导出（本机已确认 sturgia 的 3 个变体 GUID 与名字）。

## 5. POC 与截图（实测）

入口（服务已在跑）：`http://127.0.0.1:8917/research/rig/poc/index.html?shot=female_full`；重启：项目根 `node research/rig/scripts/serve_rig.mjs 8917`。页面读 `poc/poc_data.json`（真实 TPAC LOD0 顶点/法线/UV/索引；引擎→Three 变换 `(-x,z,y)`，Y 上、面朝 +Z；素模光照，只有眉眼用真实 RGBA 图集，其余为光照明暗，不含 diffuse 皮肤/布纹贴图）。可用 `?shot=`：`female_full | female_front | female_unmasked | female_face | female_face_hidden | female_face_alphatest0 | male_full | male_face`。

**A. 姿态 + 护甲贴合（真实 A-pose）**

![女性原生 A-pose：sturgia_cavalry_armor_converted + 身体/发/眉/手脚](shots/poc_female_full.png)

![男性原生 A-pose：sturgia_cavalry_armor + body_male_a/头/发/眉/手脚](shots/poc_male_full.png)

- 女性图：肩→肘→手自然下斜，护甲袖口盖到手腕，腰带与躯干贴合，裙摆下露脚，头发/眉毛贴脸；不悬空、不宽 T。
- 男性图：同一 rest 姿势、基础版护甲、`hair_male_h_a`（POC 素模下头发是棕色片状，属未加发丝纹理的正常素模呈现）、`male_eyebrow_2` 在眉骨上。

**B. 眉毛/睫毛 alpha 对照**

![眉毛 alphaTest 矩阵：隐藏 / alphaTest=0 / 原生 0.59+0.5882353](shots/contact_face_alpha.png)

- 左（`poc_female_face_hidden.png`）：不加载 eyebrow 网格 → 无眉（旧行为）；中间（`poc_female_face_alphatest0.png`）：有眉网格但 `alphaTest=0` → 眉毛/睫毛透明区域变成粗黑块（错误通道/无裁切）；右（`poc_female_face.png`）：真实 `eyebrows.png`+`female_eyelashes.png`，`alphaTest=0.59 / 0.5882353`，双面 → 自然灰褐眉毛 + 细睫毛。
- 原始大图：`shots/poc_female_face.png`、`shots/poc_male_face.png`（男性无睫毛子网格，眉毛正常）、`shots/poc_female_face_hidden.png`、`shots/poc_female_face_alphatest0.png`。
- 图集 alpha 证明：`shots/alpha_proof_eyebrows.png`（原图 3072×1024：raw RGB / over white / 棋盘格透明合成）、`shots/alpha_proof_female_eyelashes.png`。

**C. SkinMask 穿模对照（sturgia 女甲 + 女体，除 body 层是否绘制外完全相同）**

![未隐藏身体（左）vs 按 covers_body 隐藏 body（右）](shots/contact_body_mask.png)

左：`poc_female_unmasked.png` 腰带缝隙/腋下露肉；右：`poc_female_full.png` 干净。这直接验证 §4.2 的 SkinMask 规则。其余单张：`shots/poc_female_front.png`。

## 6. 生产落地（简版，详见 `integration/README.md`）

1. **姿态**：删掉 T-pose 变换/重定向；直接用 TPAC 顶点 + rest。页面坐标转换 `engineToThreePosition(x,y,z) => [-x,z,y]`。动态姿势用 `linearBlendSkin`（内部归一化权重）。
2. **眉眼**：按性别从 `skins_metadata.json` 选一个眉毛 metamesh（如女 0 / 男 1），材质 `MATERIAL_RULES.eyebrow_mat`：RGBA 图、`alphaTest=0.59`、不透明、`DoubleSide`、`depthWrite=true`；女性保留头模 `.7` 睫毛子网格并用 `eyelashes_mat`：`alphaTest=0.5882353`。移除按 “lash” 隐藏的规则。
3. **选装变体**：`resolveEquipmentMetamesh(mesh,{isFemale,slim,hasGenderVariations,noSlim}, name=>已导出)`。分类数据由 `classify_armors.py` 生成：body armor、legs、gloves、boots 等所有 armor 均可自动处理；缺 `_female/_converted` 时回退 base（原版行为）。
4. **防穿模**：`const mask = computeEquipSkinMask(equippedArmorRows)`（已忽略头盔/按槽过滤）；`body_*` 只在 `BodyVisible` 置位时画，`hands_*`/`feet_*` 分别按 HandsVisible/LegsVisible；头盔用 `resolveCoveredMesh(hairEntry, armor.hair_cover_type)` 换短发型/隐藏。不要负偏移皮肤、不要靠双面材质遮挡。
5. **回归**：用本报告 `shots/poc_female_full.png` / `poc_male_full.png` / `contact_face_alpha.png` / `contact_body_mask.png` 作为视觉基线；接入后游戏内对 `hair_cover_type` 与 slim 体型各验一次（见 §7）。
6. **全量装备**：主项目 787 件装备目录可直接 join `item_classification.json`（按 `mesh` 或 `id`）；若某装备的 mesh 有多种 ID（如 `fine_southern_dress`→`aserai_female_costume`），以物品 id 对应其 mesh 行。分类器重跑命令：`python research/rig/scripts/classify_armors.py`。

## 7. 已知限制 / 未验证边界

- **原生 SkinGeneration 函数未反编译**：`SkinGenerationParams` 与实际的 body-part 组装在 `TaleWorlds.Native.dll`；本报告验证的“SkinMask → 绘制哪些皮肤层”在 POC 中按 mask 等价实现并实测有效，但 `body_*_sh`（肩部独立 metamesh）、underwear 的具体 mesh 选择规则没有逐一实测；生产按 mask 开关 body/hands/legs 层即可复现穿模修复主体。
- **hair/beard cover_typeN 替换**：skins.xml 数据与 ArmorComponent 枚举强一致，未在 POC 渲染头盗场景实测。
- **slim 体型、跨性别合身度、DLC**：逻辑已实现/单测；本机无 DLC，未导出 slim 身体做视觉实测。跨性别仅按原版回退规则。
- **动态动画**：未解压/验证原版待机动画；rest A-pose 静态展示已验证。真实游戏布料/布料模拟不在范围。
- **POC 材质**：除眉眼外为素模光照与纯色，没有 diffuse/法线贴图（上一阶段 `tex` 提取在本机 TPAC 未成功，PNG 仅眉毛/睫毛/法线高光可得）；不影响几何/alpha/蒙版结论。截图是 SwiftShader 软件光栅的 Edge headless 输出。
- **正/背面与坐标系**：引擎 Z-up → Three Y-up 用 `(-x,z,y)`（det=+1）；若生产已有自己的轴转换不要重复转。

## 8. 文件清单与复现

| 路径（相对 `research/rig/`） | 内容 |
|---|---|
| `REPORT.md` | 本报告 |
| `integration/character_assembly.mjs` | 可复制生产模块（姿态转换/LBS、眉眼材质规则、眉毛选择、SkinMask、变体选择、hair cover） |
| `integration/selftest.mjs`、`integration/README.md` | 规则自检（通过）与生产接入清单 |
| `poc/index.html`、`poc/poc_data.json` | 独立浏览器 POC（Three.js，真实 TPAC LOD0 数据） |
| `poc/` 下打包/服务脚本见 `scripts/` | `pack_poc_data.mjs`（rigmesh→poc_data.json）、`serve_rig.mjs`、`capture_poc_shots.ps1` |
| `extracted/human_skeleton.skel.json`、`rest_pose_checks.json` | 28 骨骼 rest 矩阵、全局关节点、手臂下斜角度、权重检查 |
| `extracted/brow_meta.json`、`extracted/brows/` | 眉毛 metamesh/material 元数据、17 个 DAE、eyebrows.png、female_eyelashes.png、法线/高光与 alpha 证明 |
| `extracted/base_meta.json`、`hair_meta.json`、`armor_meta.json`、`box_meta.json` | 头/身/手/脚/内衣、头发、护甲材质/子网格/LOD 元数据 |
| `extracted/skins_metadata.json` | skins.xml 的 hair/eyebrow/beard 列表与 cover_type1..4（man/woman/kids/toddlers） |
| `extracted/item_classification.json` | 702 条 armor 分类行（covers_*、hgv、item_type、hair/beard cover、skin_mask…） |
| `extracted/poc_meshes/*.rigmesh` | 62 个真实 TPAC rigmesh（62 = 17 个用于 POC 的资产全 LOD 等，含骨骼索引/权重/原始 UV） |
| `shots/*.png` | 8 张 POC 截图 + 2 张 contact sheet + 2 张 alpha proof |
| `scripts/rest_pose_checks.mjs` | `node scripts/rest_pose_checks.mjs` → 关节点/角度/权重和，写 `extracted/rest_pose_checks.json` |
| `scripts/analyze_alpha.py` | 图集 alpha 统计 + `alpha_proof_*.png` |
| `scripts/extract_skins_metadata.py`、`scripts/classify_armors.py` | 解析 skins.xml / 全部 armor items XML |
| `scripts/make_contact_sheets.py` | 生成 `contact_face_alpha.png`、`contact_body_mask.png` |
| `scripts/rigmesh.mjs`、`probe/Program.cs` | rigmesh v2 读取器；TpacTool 探针（`meta / dump / skel / tex / export`） |
| `decompiled/` | 反编译关键源：`Core/TaleWorlds.Core/SkinMask.cs`、`ArmorComponent.cs:196-215`、`MountAndBlade/.../MBEquipmentMissionExtensions.cs:7-20`、`MountAndBladeView/.../ItemObjectViewExtensions.cs:42-72`、`ItemCollectionElementViewExtensions.cs:31-48` 等 |

复现命令（workdir `research/rig`）：

```powershell
node scripts/rest_pose_checks.mjs
node integration/selftest.mjs
node scripts/serve_rig.mjs 8917
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/capture_poc_shots.ps1
& 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/analyze_alpha.py
& 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/extract_skins_metadata.py
& 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/classify_armors.py
& 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/make_contact_sheets.py
```

TpacTool probe 构建/运行（示例：重新 dump 某个 metamesh，或导出眉毛 DAE）：

```powershell
$dotnet = 'D:\File\WorkSpace\dsh-im\calradia-wardrobe\_scratch\bannerlord-assets\dotnet8\dotnet.exe'
& $dotnet run --project probe\RigProbe.csproj -c Release -- dump sturgia_cavalry_armor_converted extracted\poc_meshes
& $dotnet run --project probe\RigProbe.csproj -c Release -- meta sturgia_cavalry_armor
& $dotnet run --project probe\RigProbe.csproj -c Release -- skel human_skeleton
```

（`probe/csproj` 引用 `_scratch/bannerlord-assets` 下的 TpacTool 库；如路径变动按 csproj 调整。临时调试脚本 `scripts/_*.mjs`、`_*.py`、`_skelcheck.cjs` 可删，不影响复现。）
