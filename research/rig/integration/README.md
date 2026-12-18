# 生产接入说明 — 原生 A-pose、眉眼 alpha、SkinMask 防穿模

本目录是给生产渲染器（Three.js）直接复制的最小规则模块。所有结论与证据见上一级 [REPORT.md](../REPORT.md)。

```text
research/rig/integration/
  character_assembly.mjs   # 纯 ESM、零依赖（不 import three）；可直接拷到 src 下使用
  selftest.mjs             # 可运行断言：variant / mask / eyebrow / hair cover / LBS
  README.md                # 本文件
research/rig/extracted/
  skins_metadata.json      # skins.xml: man/woman 的 hair_mesh / eyebrow_mesh / beard_mesh + cover_type1..4
  item_classification.json # 702 条 armor 分类行（10 个 items XML）：covers_*、has_gender_variations、item_type …
  human_skeleton.skel.json # 28 根骨骼（rest 4x4 列主序）——rest 即 A-pose
  rest_pose_checks.json    # 关节点坐标 / 手臂下斜角 / 权重和检查结果
  brows/eyebrows.png, brows/female_eyelashes.png   # RGBA 图集（从 TPAC material 解出）
```

运行自检（在 `research/rig` 下）：

```powershell
node integration/selftest.mjs
# selftest OK: {"armorMask":"0x181","equipMask":"0x181","visible":["head","hands","legs"],"identityLbsMaxError":0}
```

## 1. 姿态：删掉 T-pose 变换，直接用原版 rest（就是 A-pose）

- 原生 `human_skeleton` rest 是自然 A-pose：肩→肘→腕约 **33.4° 下斜**，肘/腕位置见 `rest_pose_checks.json`。
- TPAC 网格顶点流（`dump` 出的 `.rigmesh` / POC 数据）里的 position **已经是 rest/bind 空间**。静态拼装：
  1. 位置原样用（引擎 Z-up → Three Y-up 用 `engineToThreePosition(x,y,z) => [-x,z,y]`，法线同变换，det=+1 不翻绕序）；
  2. 同属 `human_skeleton` 的头、发、眉、身体、手、脚、护甲按 metamesh 自带变换（此处均为原点单位阵）叠放；
  3. **不要**再做 T-pose 旋转、不要重新定向到别的骨架、不要对静态拼装做 LBS。
- 只有要做动态姿势时才用 `linearBlendSkin(...)`。原版 8 bit 权重 **和不是 255**（本机实测最小 199，未归一化会向原点收缩最高约 22%），函数内已强制除以四槽之和。`skinMatrices[b] = 当前全局矩阵 * inverse(bind 全局矩阵)`。
- 本机 17 个 LOD0 部件（身体/头/手/脚/发/眉/护甲，含男女两套）实测：bone index 全部 < 28，0 权重顶点 0 个，最大使用到骨骼 26；28 根骨骼的 rest 见 `human_skeleton.skel.json`。

## 2. 眉毛 / 睫毛：真实资产 + 正确 alpha 通道

| 角色 | 网格 | 材质 | 图集 | alphaTest | 渲染 |
|---|---|---|---|---|---|
| 眉毛（独立 FaceGen 蒙皮网格） | `male_eyebrow_*` / `female_eyebrow_*` | `eyebrow_mat` | `extracted/brows/eyebrows.png` 1024² RGBA | **0.59** | 不透明 + alpha test，双面，不 blend |
| 睫毛（仅女性头模子网格 `.7`） | `head_female_a` 的 `face_eyelash_mesh` | `eyelashes_mat` | `extracted/brows/female_eyelashes.png` 256² RGBA | **0.5882353** | 同上 |

Three.js 可直接照抄 POC 的写法：

```js
const cutout = (map, alphaTest) => new THREE.MeshStandardMaterial({
  map, alphaTest, transparent: false, depthWrite: true, side: THREE.DoubleSide,
  roughness: 0.9, metalness: 0,
});
const browMat = cutout(await new THREE.TextureLoader().loadAsync('extracted/brows/eyebrows.png'), 0.59);
const lashMat = cutout(await new THREE.TextureLoader().loadAsync('extracted/brows/female_eyelashes.png'), 0.5882353);
// map.colorSpace = THREE.SRGBColorSpace; 图集本身带灰褐色/黑褐色，不要再乘深色；不要设 opacity < 1 或 transparent:true
```

- 眉毛是**独立 metamesh**，不在 `head_female_a`/`head_male_a` 里，也不在 `hair_*` 里。女性头 LOD0 子网格只有：base、`.2` mouth、`.6` eye、`.7` eyelash；男性头只有 base、`.1` eye、`.2` mouth。所以当前“只有头模+头发”的拼装不可能有眉毛。
- 列表来自 `skins.xml`（`extracted/skins_metadata.json`，0-based，首项不是空项）：
  - man：`male_eyebrow_1, _2, _3, _4, _5, _7, _8, _9, _10, _6`（10 个）
  - woman：`female_eyebrow_2, _3, _4, _6, _7`（5 个）
  - 例：`pickEyebrowName(skins, 'female', 0) === 'female_eyebrow_2'`，`pickEyebrowName(skins, 'male', 1) === 'male_eyebrow_2'`。
- 眉毛图集含 10 条眉毛 + 顶部中央两片睫毛形状；女性睫毛另用 256² 的小图集（只有睫毛）。alpha 覆盖率实测：眉毛 α 均值 23.35、73.4% 全透明，仅 6.7% ≥151/255；睫毛 α 均值 21.99、77.9% 全透明，仅 6.3% ≥151/255，因此**必须**用 alpha test（或 discard）裁掉透明区域。`alphaTest=0` 会让整张卡片显示成黑块（见 `shots/contact_face_alpha.png` 中图）；纯 `transparent:true` 无 alphaTest 也不是原生行为（会有排序/深度写入问题）。
- 不要再按“文件名含 lash 就隐藏”的规则处理脸：保留女性头的 `.7` 子网格，眉毛单独从 brow 资产选一个挂上。男性头没有睫毛子网格（这是原始资产差异，不是 bug）。

## 3. 防穿模：原版 SkinMask（身体分区隐藏）+ 正确的性别/体型 metamesh

### 3.1 SkinMask（来源：`decompiled/.../SkinMask.cs`, `ArmorComponent.cs:196-215`, `MBEquipmentMissionExtensions.cs:7-20`）

```js
const mask = computeEquipSkinMask(equippedArmors); // 0x1E1 起始，逐件 AND
const parts = visibleSkinParts(mask);              // ['head','hands','legs'] 等
// 按 parts 决定是否加入皮肤层：body-* 仅当 BodyVisible(0x20) 置位时才画
```

- 位：`HeadVisible=0x1`, `BodyVisible=0x20`, `UnderwearVisible=0x40`, `HandsVisible=0x80`, `LegsVisible=0x100`, `AllVisible=0x1E1`。
- 单件护甲 `MeshesMask`：`covers_head/body/hands/legs` 为 **false（未覆盖）** 时才把对应位 OR 进去；`ArmorComponent` 从不设置 `UnderwearVisible`，所以只要参与 AND 的护甲 ≥1 件，最终 mask 的 Underwear 位必为 0。
- `computeEquipSkinMask` 已按 `item_type` 只让 **BodyArmor / LegArmor / HandArmor / Cape / HorseHarness** 参与；**HeadArmor 不参与**。头盔只通过 `hair_cover_type` / `beard_cover_type` 管理头发胡须。
- 实测：`sturgia_cavalry_armor`（`covers_body=true`，hair_cover all）→ mask `0x181`（head/hands/legs 可见，body 隐藏）；`fine_southern_dress`（mesh `aserai_female_costume`，`covers_body=false`）→ mask `0x1A1`（body 可见，underwear 隐藏）。在 POC 中，若 sturgia 穿戴时仍画 `body_female_a`，腰带和腋下会穿出肉色（`shots/contact_body_mask.png` 左）；按 mask 隐藏 body 后干净（右）。
- **不要**对皮肤层做负深度偏移来“压住”，也**不要**在穿上 covers_body=true 的衣服时仍画完整身体指望布料/双面材质遮挡——原版就是直接抑制该皮肤层。对于 `covers_body=false` 的服装（如礼服），保留身体层才是原版行为，领口/开衩露肤是设计；如需避免男性跨穿露出，应在选装 UI 用 `has_gender_variations`/可用变体提示，而不是全局隐藏 body。

### 3.2 变体选择（`resolveEquipmentMetamesh`，原版 `ItemObjectViewExtensions.cs:42-72` + `ItemCollectionElementViewExtensions.cs:31-48`）

顺序（`hasMetamesh(name)` 只需查已导出的 metamesh 名称是否存在）：

1. 先试 `mesh + '_female'`（女性）或 `'_male'`（男性）；
2. 再按有效性别：女性 → `_converted_slim`（slim）/ `_converted`；男性 → `_slim`（slim）/ 原名；其中“有效女性” = `has_gender_variations !== false && isFemale`；
3. 都不存在 → 回退基础名（原版第 66 行 `GetCopy(base, true, true)`）。

- `has_gender_variations` 缺省为 **true**（只有显式 false 才关）。
- 实测（POC 截图）：`sturgia_cavalry_armor` 女性非 slim 必须取 `sturgia_cavalry_armor_converted`，男性取基础名；两者在 rest A-pose 下分别对齐 `body_female_a` 与 `body_male_a`，手/脚/护甲无错位。用错变体（如女性穿未转换的 base）会回到“衣服按男性体型、身体是女性”的穿模来源。
- `extracted/item_classification.json` 的 `has_gender_variations` 读自 `<Armor>` 节点，已按 702 件装备完整解析；`no_slim` 全为 false（1.5.7）。

### 3.3 头盔压头发 / 胡须（`resolveCoveredMesh`；skins.xml 强证据，原生实现未反编译，接入后请游戏内验证一次）

- 每个 `hair_mesh` / `beard_mesh` 可带 `cover_type1..4`（更短的适配网格）。装备 `hair_cover_type` / `beard_cover_type` = `typeN` 时用 `entry.cover_typeN`（不存在则保留原 mesh）；`all` → 不画；`none` → 原 mesh。示例：女性 `female_hair_m`：type1→`female_hair_m_type1`，type2→`female_hair_m_type2`，type4→`female_hair_m`。`skins_metadata.json` 含全部 man/woman 条目（man 29 发型、42 胡须；woman 22 发型、1 条胡须占位且为空 = 实用 0；列表首项为空 = 无发型/无胡须）。
- 注意 `type3` 可能没有专用网格，此时保留原发型（可能穿出，属原版数据）。POC 未渲染头盔覆盖场景，此规则为静态数据推导。

## 4. 生产接入顺序建议（增量很小）

1. **去掉 T-pose 变换/重定向**：直接用 TPAC 顶点与 rest。验证脸、身体、护甲、手脚同框无错位（POC `female_full` / `male_full`）。
2. **眉眼**：为每个性别加载一张对应眉毛独立 metamesh + `eyebrow_mat` 规则（`alphaTest .59`, RGBA, DoubleSide）；保留女性头 `.7`  eyelash 子网格并用 `.5882353`。删掉“按 lash 隐藏”的过滤或把它限定到材质名 `eyelashes_mat`。
3. **选装**：按 `resolveEquipmentMetamesh` 选护甲变体（女性优先 `_converted`/`_converted_slim`，男性 `_slim`/base，显式 `_female/_male` 最优先）。
4. **穿模**：按 `computeEquipSkinMask` 得到 mask，`body` 层只在 `BodyVisible` 时绘制；`hands`、`legs/feet` 同理；头盔只走 hair/beard cover。接入后请用 sturgia 女款+女体、男款+男体各截图回归（本报告已有对照）。
5. **DLC/新装备**：把新模块的 items XML 放进 `Modules/<Mod>/ModuleData/items/*.xml` 后重新运行 `python scripts/classify_armors.py` 与 `python scripts/extract_skins_metadata.py` 即可；变体选择只需导出的 metamesh 名单。当前安装只有原版 SandBoxCore 的 10 个 items 文件（702 条 armor 行），DLC 未安装未实测；分类器是遍历 `Modules/*/ModuleData/items/*.xml`，装上 DLC 会自动纳入。跨性别且没有对应变体时按原版回退基础名，不保证一定合身（这是原版回退行为）；建议 UI 标“未验证”。
6. **仍需游戏内/真机验证的边界**：`hair_cover_type` 对应的换发型由 skins.xml 数据强推、原生 `SkinGenerationParams` 的 mesh 组装函数未反编译；POC 用 LOD0 且仅眉毛/睫毛带真纹理（其余为素模光照），未验证布料/变形动画/动态待机；肩部 `body_*_sh`、underwear 具体层由生产按 mask 决定。

## 5. 复现命令（均在 `research/rig` 下）

```powershell
node scripts/rest_pose_checks.mjs          # 重新计算关节点/下斜角/权重（输出 extracted/rest_pose_checks.json）
node integration/selftest.mjs              # 规则自检
node scripts/serve_rig.mjs 8917            # 启动 POC 静态服务（根 = 项目根）
# 浏览器打开 http://127.0.0.1:8917/research/rig/poc/index.html?shot=female_face
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/capture_poc_shots.ps1   # Edge headless 重拍 8 张
```

（`scripts/classify_armors.py`、`scripts/extract_skins_metadata.py`、`scripts/make_contact_sheets.py` 用自带 Python + Pillow 运行；TpacTool probe 的构建需要 `_scratch/bannerlord-assets/dotnet8/dotnet.exe`，命令见 REPORT 附录。）
