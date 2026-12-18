# Native FaceGen v4 —— 真实 FaceGen 数据适配层 + 原版换装抽屉

状态：**已落盘并通过 HTTP 无头浏览器 smoke（selftest 70/70）**。本目录是 v4 真实数据接入层的说明、验证快照与烟测宿主页；生产代码位于 `src/ui/native/nativeDataV4.*`、`src/ui/wardrobe/native-wardrobe.*`、`tools/build_native_facegen_data.py`、`public/assets/v4/native_tabs.json`。**没有改动** `src/main.ts`、`src/styles.css`、`index.html`，也没有改 `native-facegen.js/.css`。

> 上一阶段「可复用原版 FaceGen UI 组件」见 `src/ui/native/README.md`；原版 prefab/brush 规格与素材盘点见 `research/ui/REPORT.md`、`research/ui/INTEGRATION.md`。

## 1. 交付文件

| 路径 | 说明 |
|---|---|
| `tools/build_native_facegen_data.py` | 读取 `research/facegen/spec.json`（缺省/损坏时回退 `research/ui/native_v4/spec_snapshot.json`）+ `public/assets/ui/native/`（有 `manifest.json` 则读，无则扫目录）→ 生成 `public/assets/v4/native_tabs.json`、`research/ui/native_v4/build_report.json`。支持 `--spec --native-dir --out --report --quiet`。 |
| `research/ui/native_v4/spec_snapshot.json` | 构建时 spec 的稳定快照（约 1.97 MB）；spec 更新后可重跑 builder。 |
| `public/assets/v4/native_tabs.json` | 渲染器就绪数据：`profiles.man` / `profiles.woman` 各自含 7 个 tab、`defaultValues`、`controlIndex`、`palettes`、`options`、`counts`；顶层另有 `tabOrder`、`byGender` 及聚合字段。 |
| `src/ui/native/nativeDataV4.js` + `.d.ts` | 纯函数适配器 `createNativeFacegenAdapter(data, options)`；无 DOM/store 依赖；不改 `native-facegen.js`。 |
| `src/ui/wardrobe/native-wardrobe.js` + `.css` | 原版左工具条第 7 按钮的宿主抽屉：全屏遮罩 + 右侧大抽屉，六槽标签、来源筛选、槽内搜索、虚拟滚动、真实贴图。只做展现和回调，数据由宿主传入。 |
| `research/ui/native_v4/v4_smoke.html/.js` | 烟测/演示宿主（**仅 research**）：接真实 `native_tabs.json`、`catalog.json` 和 `renderNativeFacegen`，加载 wardrobe。 |
| `research/ui/native_v4/build_report.json` | builder 自检：两个 profile 的逐项计数、缺失缩略图、问题列表。 |
| `research/ui/native_v4/v4_selftest_result.json` | 浏览器自动验证结果（70 项）。 |
| `research/ui/native_v4/shots/*.png` | 1920×1080 / 1440×900 / 1024×768 / 700×800 的真实页面截图（清单见 §6）。 |

## 2. 构建与重新生成

```powershell
# 在项目根 D:\File\WorkSpace\dsh-im\calradia-wardrobe
python tools/build_native_facegen_data.py
# 或显式：
python tools/build_native_facegen_data.py --spec research/facegen/spec.json --out public/assets/v4/native_tabs.json --report research/ui/native_v4/build_report.json
```

- spec 不可读/校验失败 → 自动回退 `spec_snapshot.json`，报告里 `specFallbackUsed=true` 并列出 `specLoadProblems`。
- builder 验证项：每个 profile 7 tab；所有可见控件都有 `controlIndex`；`defaultValues` 覆盖索引中所有键；每项 slider 的 min/max/step/default 合法；palette 与 options 数量对得上 spec。任何失败会写入 `issues` 并使 `verification[sid].ok=false`。

## 3. 数据语义（真实参数）

### 3.0 计数（与 `build_report.json` / spec 对齐）

| 项目 | 男 `man` | 女 `woman` |
|---|---|---|
| FaceGen 页签 | 7（body, face, eyes, nose, mouth, hair, taint） | 7 |
| 可见控件（按 tab 顺序） | **71** | **70** |
| `controlIndex` 条目（含 female 隐藏项） | 71 | 71 |
| 变形键 `deformKeys` | 63 | 63 |
| 通用 morph 滑杆 | 54 | 54 |
| 每页控件数 | Body 8 / Face 15 / Eyes 16 / Nose 12 / Mouth 15 / Hair 3 / Taint 2 | Body 8 / Face 15 / Eyes 16 / Nose 12 / Mouth 15 / Hair 2（隐藏 beard）/ Taint 2 |
| 色板：skin / hair / tattoo / eye | 24 / 32 / 20 / 20 | 24 / 32 / 20 / 20 |
| options（hair / eyebrow / beard / tattoo） | 32 / 10 / 45 / 41 | 36 / 1 / 1（隐藏）/ 54 |
| 真缩略图可用 | hair 32 / beard 45 / tattoo 41 | hair 25 / beard 1（隐藏项无需显示）/ tattoo 44 |
| voiceTypes / faceTextures / mouthTextures | 7 / 4 / 6 | 5 / 8 / 5 |

> 女性 eyebrow 仅 1 项：`eyebrowType` 的 `max=0`，numeric 两端箭头自动禁用。`beardType` 在 woman 仍进 `defaultValues` 与 `controlIndex`（保证扁平键完整、切性别不丢），但 `hidden:true` 且不出现在可见 tabs 里；切回男性保留原值。

### 3.1 每页真实控件顺序（与 spec 一致）

- **Body (8)**：`gender[cards]`, `skinColor[color]`, `voice[numeric]`, `voicePitch[slider]`, `height[slider]`, `age[slider]`, `weight[slider]`, `build[slider]`
- **Face (15)**：`skinType[numeric]`, `face_width`, `face_depth`, `center_height`, `face_ratio`, `cheeks`, `cheekbone_height`, `cheekbone_width`, `cheekbone_depth`, `face_sharpness`, `temple_width`, `eye_socket_size`, `ear_shape`, `ear_size`, `face_asymmetry`（后 14 个 slider）
- **Eyes (16)**：`eyebrowType[numeric]`, `eyebrow_depth`, `brow_outer_height`, `brow_middle_height`, `brow_inner_height`, `eye_position`, `eye_size`, `monolid_eyes`, `eyelid_height`, `eye_depth`, `eye_shape`, `eye_outer_corner_height`, `eye_inner_corner_height`, `eye_to_eye_distance`, `eye_asymetry`, **`eyeColor[slider]`（最后一项）**
- **Nose (12)**：`nose_angle`, `nose_length`, `nose_bridge`, `nose_tip_height`, `nose_size`, `nose_width`, `nostril_height`, `nostril_scale`, `nose_bump`, `nose_definition`, `nose_shape`, `nose_asymetry`
- **Mouth (15)**：`teethType[numeric]`, `mouth_width`, `mouth_position`, `lips_frown`, `lip_thickness`, `lips_forward`, `lip_shape_bottom`, `lip_shape_top`, 再一项（男 morphKey=`lip_shape_concave_convex`，女=`mouth`，均来自 spec），`jaw_line`, `neck_slope`, `jaw_height`, `chin_forward`, `chin_shape`, `chin_length`
- **Hair**：男 `hairColor[color]`, `hairType[grid]`, `beardType[grid]`；女 `hairColor[color]`, `hairType[grid]`
- **Taint**：`tattooColor[color]`, `tattooType[grid]`

### 3.2 取值规则（以 `native_tabs.json.valueRules` 为准）

- 渲染器 `renderNativeFacegen` 的值域：`slider/numeric` 直接用控件 min/max/step（通常 min=0/max=1 的归一化值），`cards/color` 为色板索引，`grid` 为选项 index。`onChange` 事件 `{ id, value, … }` 的 `id` 是扁平键（如 `eyeColor`、`face_width`、`hairType`），`value` 已是数字。
- **`eyeColor`：0..1 连续归一化值，步长 0.01，默认 0.0，排在 Eyes 页最后一项（第 16 个控件）。** 不是 0..19 索引。取色规则：
  - `anchor = Math.round(value * (palettes.eye.length - 1))`（20 个锚点 → `round(value*19)`）；
  - `hex = palettes.eye[anchor].hex`（真实虹膜锚点，例如 value=0.42 → anchor 8 → `#669940`；value=1/19 → anchor 1 → `#6B99E6`）；
  - 若要连续平滑：`continuousIndex = value * 19`，在相邻两个锚点 hex 间线性插值；游戏里是由 `MBBodyProperties` 颜色锚点阵列生成的渐变，这里提供 `palettes.eye[i] = {value: i, index: i, offset: i/19, hex, rgb255, …}`（`value/index` 是 0..19 的锚点序号，`offset` 才是对应的 0..1 滑杆位置；`valueRules.eyeColor` 也写明 `anchorToValue = anchor.offset`）。
  - 旧数据/外部如果给的是 0..19 的索引，先 `value / 19` 再传给组件；适配器 `normalizeValues()` 会按控件 min/max 钳制（19 会被钳到 1.0）。`stateFor().values.eyeColor` 永远是 0..1。
- 色板（`profiles[sid].palettes`，同时有顶层聚合 `palettes` 与 `valueRules`）：
  - `skin`: 24 个，`value/index` 0..23 对应 `skinColor` 色块；`hex` 真实 RGB 渐变采样、`image` 指向真实预染色 44×44 PNG `swatches/skin/swN.png`。
  - `hair`: 32 个，`hairColor` 0..31；`hex` / `image`（`swatches/hairColor/swN.png`）。
  - `tattoo`: 20 个，`tattooColor` 0..19；`hex` / `image`（`swatches/taintColor/swN.png`）。
  - `eye`: 20 个，只给 `hex/rgb/rgb255` 与 `value=index/19`（颜色滑杆用，没有色块图也无需图）。
  - 颜色来自反编译 `MBBodyProperties` 渐变在本机有效 native 档案下的求值（`research/ui/original_palettes.json`，有效档案=Native+已启用 mod）；不是可随意假设的静态表，换档案需重新取值。
- `options`：`hair/eyebrow/beard/tattoo` 各是 `{ value,index,name,label,image(相对 native 资源根),thumbnailExpected,emptySlot }`。`image` 已是**真实缩略图相对路径**：如 `thumbs/hair_male/img3.png`、`thumbs/tattoo_female/img12.png`、`thumbs/beard/img0.png`。性别由 profile 决定：
  - 男 hair：`thumbs/hair_male/img0..31.png`（32/32 可用）；eyebrow 10 项无独立缩略图（原版只有 numeric，`image:null`）；beard 45 项 `thumbs/beard/img0..44.png`（45/45）；tattoo 41 项 `thumbs/tattoo_male/img0..40.png`（实际目录有 43 张，spec 41 项，按 spec 列表取前 41）。
  - 女 hair：36 项，其中 0..24 映射 `thumbs/hair_female/img0..24.png`（25 张可用），**25..35 为 mod 追加发型，原版图集未含对应缩略图 → `image:null`**；eyebrow 1 项无缩略图；beard 1 项隐藏；tattoo 54 项，其中 0..43 有 `thumbs/tattoo_female/img0..43.png`（44 张），**44..53 为 mod 追加，`image:null`**。
  - 缺失缩略图条目不伪造：选项仍在（数量、index 与 spec 完全一致），渲染器会渲染成空的暗色卡片按钮（`thumbnailExpected` 字段保留期望路径）；等 facegen-spec 提供真实截图资产后，把对应文件放进 `public/assets/ui/native/thumbs/...` 重跑 builder 即可自动填上 `image`。
- `controlIndex`：每个键含 `controlId,id,key,tab,kind,sourceWidget,label{zh,en},morphKey,slot,groupId,keyTimePoint,paramField,valueSemantics,min,max,step,defaultValue,optionMax,optionCount,optionGroup,palette,hidden,countField,voiceNames,…`（`kind ∈ cards|slider|numeric|color|grid`）。`controlId` 与 `id` 都是渲染器/事件用的扁平键；`morphKey/slot/groupId` 是写回底层 FaceGenParams 的语义坐标（`slot` 为 0..63 的 morph 槽；非 morph 控件为 `null`）。`keyTimePoint/keyMin/keyMax` 保留给下游映射。`defaultValues` 含所有索引键（含女性隐藏 beardType）。

## 4. `nativeDataV4.js` 适配器用法

```js
import { createNativeFacegenAdapter } from '/src/ui/native/nativeDataV4.js';
import { renderNativeFacegen } from '/src/ui/native/native-facegen.js';

const data = await (await fetch('/assets/v4/native_tabs.json')).json();
const adapter = createNativeFacegenAdapter(data, { assetBase: '/assets/ui/native/' });

// 宿主 store（建议与旧数据兼容：skinId 可选，缺失时从 values.gender 推出 man/woman）
let store = {
  skinId: 'man',                       // 或省略，adapter.resolveSkin(undefined, values) 会按 gender 推断
  values: adapter.defaults('man'),     // 71 个扁平键；也可传函数式已有 values，adapter 会 sanitize/clamp
  tab: 0,                              // index 或 'body'|'face'|... 均可
  dressed: true,
};

let ui = renderNativeFacegen(mount, adapter.buildProps({
  ...store,
  locale: 'zh',                        // 'zh'|'en'；标签/标题等都可用
  assetBase: '/assets/ui/native/',     // 生产默认值同此；smoke 因为从 /research/... 访问而显式传相对路径
  canUndo: false, canRedo: false,
  onChange: handleChange,              // 见下
  onTabChange: (e) => { store.tab = e.index; },
  // 其余宿主回调直通 renderer：onRandom, onReset, onRandomAll, onResetAll, onUndo, onRedo,
  // onVoicePreview, onBack, onDone, onWardrobe, onLocaleChange, onTooltip ...（见 nativeDataV4.d.ts）
}));

function handleChange(event) {
  // event = { id, value, action, state, ... }，id 为扁平键
  const result = adapter.onChange(event, {
    skinId: store.skinId, values: store.values, tab: store.tab, dressed: store.dressed,
  });
  // result = { skinId, values, state, tab, dressed, profileChanged, genderChanged, changedId, action, value }
  store.skinId = result.skinId; store.values = result.values; store.dressed = result.dressed;

  if (result.genderChanged) {
    // gender 变了 → profile 切换（defaults/options/tabs 均不同）：只能重建 DOM
    store.tab = result.tab;
    ui.setData(adapter.buildProps({ ...store, tab: store.tab, onChange: handleChange }));
  } else {
    // 普通滑杆拖动/点选：只更新 history（setData 会整棵重建 DOM，拖动中调用会断掉指针捕获）
    ui.setHistory({ canUndo: true, canRedo: false });
    // 或 ui.setState(adapter.stateFor(...)) 的轻量同步；不要 setData
  }
  rendererValues = store.values; // 与旧 renderer store 扁平键一致：face_width/eyeColor/hairType/tattooType…
}
```

- `buildProps(args)` 返回的就是 `renderNativeFacegen(root, props)` 可直接吃的 props：`{ tabs: adapter.tabs(skinId), state: { values, tab, dressed, ... }, assetBase, locale?, …透传宿主回调 }`。`args` 可给 `skinId|gender|values|tab|dressed|locale|assetBase|onChange|autoAdaptOnChange` 以及全部原生回调。`onChange` 传普通回调时事件保持 renderer 原始形状；`autoAdaptOnChange:true` 时适配器先把事件转成 `result` 再回调（适合直接复用）。
- 便捷查询：`adapter.tabs/getTabs(sid)`、`adapter.defaults(sid)`、`adapter.controlIndex(sid)`、`adapter.controlInfo(id, sid)`、`adapter.palette(name,sid)`、`adapter.optionsFor(name,sid)`、`adapter.counts(sid)`、`adapter.normalizeValues(sid, values)`、`adapter.stateFor(sid, values, {tab,dressed})`、`adapter.switchProfile(values,'woman')`（gender 1 + defaults 补齐 + clamp；保留共享键）。
- 别名：skin `man/male/男/…` → `man`，`woman/female/女/…` → `woman`；`skinIdForGender(0|1)`、`genderForSkinId('man'|'woman')`。
- `onChange` 语义：任何事件都会得到完整的下一份 `values`（先 sanitize 成 71 键，按 controlIndex `min/max/step` 钳制）；`event.value` 是数字时直接采用（renderer 的 numeric/slider/color/grid 都是数字）；`gender` 变化会返回 `genderChanged/profileChanged=true` 并自动补/裁 profile 专属键。非值的 `action` 事件（如 random/reset 由宿主在回调外先改 values 再 setData）不会破坏 values 一致性。
- **没有**单独 `v4 renderer store` 模块：适配器就是数据层；宿主只需把扁平 `values`、`skinId`、`tab`、`dressed` 存住（smoke 的 `store`/`history` 是 60 行示例宿主代码，可照搬，位于 `research/ui/native_v4/v4_smoke.js`）。旧 `data/appearance.ts` 的扁平键与本数据键名、语义对齐，直接替换数据源即可。

## 5. `native-wardrobe.js` 用法（换装抽屉 = 原版左工具条第 7 按钮）

```js
import { mountNativeWardrobe } from '/src/ui/wardrobe/native-wardrobe.js';
import '/src/ui/wardrobe/native-wardrobe.css';

const catalog = await (await fetch('/assets/v4/catalog.json')).json();
const wardrobe = mountNativeWardrobe(document.body, {
  items: catalog.armor,                 // 1300 件护甲（只传数组也可；也可传 { armor }）
  moduleLabels: catalog.moduleLabelsZh, // 模块徽章中文标签；缺省有内置映射
  equipped: { head: '...', body: '...', … }, // 每槽已装备 id（或按 slot 给出的单 id，见 d.ts/实现）
  assetBase: '/assets/ui/native/',
  locale: 'zh',                         // 'zh'|'en'
  onSelect(item, ctx) {},               // 点击装备行：返回/更新 equipped；ctx 含 slot/state
  onSlot(slotId, ctx) {},               // 切槽：head/cape/shoulder/body/hands/legs
  onClose(reason) {},                   // 关闭按钮 / Esc / 点击遮罩
  onSourceChange(source, ctx) {}, onQueryChange(query, ctx) {},
});

// 由你的 `onWardrobe` 按钮回调打开：
function handleWardrobe() {
  wardrobe.open();
  ui.setData({ ...adapter.buildProps({ ...store, onChange: handleChange }), wardrobeOpen: true });
}
// 关闭时：wardrobe.close(); ui.setData({... , wardrobeOpen:false});
// 数据更新：wardrobe.update({ equipped: newEquipped })；销毁：wardrobe.destroy()。
```

- 返回值 controller：`{ root, layer, version, open, close, toggle, update, refresh, destroy, setSlot, setSource, setQuery, getState, getStateSnapshot, items }`。`layer` 是挂到 `document.body` 的 `.nwv-layer`（独立层，不依赖原 panel 的 DOM 结构）。
- 槽位（6）：`head` 头部、`cape` 披风、`shoulder` 肩部（与 cape 数据同源 172 条，是仪表盘第 3 个标签）、`body` 身体、`hands` 手部、`legs` 腿部。对应真实计数：**头部 492 / 披风 172 / 肩部 172 / 身体 478 / 手部 78 / 腿部 80**；护甲总数 1300。来源筛选顶部显示「全部 478 / 原版 467 / Mod 11」这类实时计数（按当前槽）。
- 行为：来源筛选（全部/原版/Mod）、槽内搜索（中文名/英文名/模块/类型，大小写不敏感、输入即筛选并自动回滚到顶部）、**虚拟滚动**（固定行高 72px、overscan 4；只渲染视口附近 ~13–20 行 `.nwv-row`，1300 项不一次性铺 DOM）、当前已装备金色高亮 + 「已装备」徽章、行内显示中文名 + 模块徽章（原版 Native / Mod）+ 英文类型 + 护甲数值、鼠标悬停行时底部显示完整名称与模块（`mouseover`/`focus`）；Esc/关闭按钮/点遮罩关闭；用 `onClose(reason)` 通知宿主。不播放音效、不负责持久化/换装逻辑，数据由宿主传入。
- 样式：沿用真实石质面板 `character_creation_panel.png` 作抽屉背景，槽标签/筛选/行使用原版石头金边视觉；遮罩 `rgba(3,2,1,.72)` + 抽屉从右侧滑入，`.nwv-layer.is-open` 由 JS 切换。文件分 `native-wardrobe.css` 独立加载，不污染全局无前缀类（全部 `nwv-` 前缀）。
- 自适应：1920×1080 抽屉 840px；1440×900 抽屉 `48vw`≈691px（实测 622px 内容区，见截图）；1024×768 抽屉 720px；**≤760px 自动全宽**（700×800 截图已验证：3×2 槽位网格、单列工具栏、可滚动行）。支持 `prefers-reduced-motion`、`:focus-visible`。

## 6. 验证（2026-12-17，Microsoft Edge headless / Chromium，HTTP 服务根 = 项目根）

```powershell
# 在项目根启动静态服务（烟测页用 fetch + ES module，file:// 不行）
python -m http.server 8868 --bind 127.0.0.1 --directory D:\File\WorkSpace\dsh-im\calradia-wardrobe
# 浏览器打开：
# http://127.0.0.1:8868/research/ui/native_v4/v4_smoke.html?selftest=1
# 参数：tab=0..6|id、gender=man|woman、locale=zh|en、wardrobe=1、slot=body、source=mod、query=皮、clean=1
```

- 自动验证：**70/70 通过，0 失败**（`v4_selftest_result.json`，viewport 1890×985）。覆盖：两个 profile 7 页签顺序、计数、真实默认值、`eyeColor` 末位滑杆与 0..1 值域、`controlIndex` 键、色板尺寸/代表 hex、54 个 deform slider、女性单 eyebrow 双箭头禁用/beard 隐藏、点击每个页签切换且渲染控件集合与 adapter 一致、Eyes 页 `eyeColor` 键盘 ArrowRight→0.01/End→1/Home→0 并同步 state/values/onChange/aria、色样取色、性别切换后 hair 网格 36 项（25 有图）/隐藏 beard 不渲染/切回男保留、随机/重置/撤销/重做、7 号工具栏按钮开抽屉、6 槽计数、1300 护甲、虚拟滚动（滚动后首行索引前进，DOM 行数 <40）、来源筛选 Mod/原版、搜索「皮」缩小结果并清空恢复、悬停行底部完整名称、点击换装金色高亮、关闭、语言 zh/en 切换。
- 截图（`research/ui/native_v4/shots/`）：
  - `v4_1920x1080_body_zh.png`、`v4_1920x1080_eyes_zh.png`、`v4_1920x1080_hair_male_en.png`、`v4_1440x900_hair_female_zh.png`
  - `v4_1920x1080_wardrobe_zh.png`、`v4_1440x900_wardrobe_zh.png`、`v4_1024x768_wardrobe_zh.png`、`v4_700x800_wardrobe_zh.png`

## 7. 已知限制（明确标出，未编造）

1. **mod 追加的女性发型/纹身没有真实缩略图**：女性 36 hair 中 25..35 共 11 项、54 tattoo 中 44..53 共 10 项来自已启用 mod/CKE，原版 `ui_facegen_1` 图集里没有对应切图。目前这些条目 `image:null`，界面显示空暗色卡片（按钮仍可选，index 与 spec 一致）；后续拿到截图或扩展图集放入 `public/assets/ui/native/thumbs/...` 重跑 builder 即可。男性 eyebrow 为数字选择器无缩略图（原版如此），不提供 10 张假图。
2. `eyeColor` 为通用滑杆（原版组件行为），未单独绘制虹膜色带/色点；适配器已带 20 个真实锚点及取色规则，足够宿主进一步做渐变色带或 3D 取色。
3. 缩略图仍是原版灰度素模原图，未叠加当前发色/纹身色，也未与 3D 模型联动（渲染 3D 属其他模块）。
4. 抽面/抽发随机算法、听声播放、方案存盘、导出卡、持久化、撤销栈容量等均由宿主决定；模块只发回调。烟测宿主里的随机/撤销/重做只是功能演示，不代表游戏数值分布。
5. 字体：标题优先 Palatino 系 + 系统 CJK serif（非原版 Galahad 字体文件；中文实际用系统回退）；西文标签用已打包的 FiraSansExtraCondensed 子集字；zh 标签来自 spec 的中文名。
6. 只在 Chromium/Edge headless 验证；Firefox/Safari 与真实触摸设备未测。原版 FaceGen 全屏舞台（文化、名字、3D 角色与光照）不在 v4 范围，宿主负责左侧舞台。
7. v4 适配层只在烟测页接线，**尚未接入生产 `src/main.ts`**；接入时按 §4 示例替换 store 数据源，勿在每次滑杆 `onChange` 调 `setData`（重建 DOM 会打断拖拽），仅在 profile 切换/语言/ wardrobeOpen 等结构变化时 `setData`。
8. builder 以当前 `research/facegen/spec.json` 为准；spec 若继续被 facegen-spec 更新（尤其 morphKey/label/范围），重新运行 builder + selftest 即可。若 spec 暂时不可用，使用 `spec_snapshot.json` 回退，数据不会静默丢字段；构建报告会写明 `specFallbackUsed`。
9. `shoulder` 复用 `cape` 的 172 条数据（`catalog.armorBySlot.shoulder` 不在原始统计中，由衣柜按肩部视图过滤披风/肩部类型项，计数展示为同源 172；最终以 catalog 字段 `wardrobeSlots` 分类为准）。
