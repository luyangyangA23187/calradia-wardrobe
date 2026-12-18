# native-facegen v1.0.0 — 可集成的原版 FaceGen UI 组件

Bannerlord 1.5.7 原版 FaceGen 右面板的结构化复刻：694×1080 石头面板、7 个顶部图标页签、左侧 83×516 工具条、原版 SPOptions 四件套滑杆、颜色/缩略图/卡片/数字选择器、底部返回与完成按钮、提示浮层。

**只负责 UI，不拥有游戏数据。** 所有选项、标签、颜色、范围都来自调用方传入的 `tabs`；本组件不修改生产 `src/main.ts`、`src/styles.css`，也不自带 POC 的 demo 选项。

## 文件与导入

| 文件 | 说明 |
|---|---|
| `src/ui/native/native-facegen.js` | 零依赖 ESM，`export function renderNativeFacegen(root, props)` + `export default`，`VERSION = '1.0.0'` |
| `src/ui/native/native-facegen.css` | 所有 `.nfg-*` 样式（全部前缀隔离，不复用项目现有类） |
| `src/ui/native/native-facegen.d.ts` | 完整 TypeScript 类型 |
| `public/assets/ui/native/` | 自足的 319 个素材文件（见下） |
| `research/ui/integration/` | 可运行 smoke 宿主（使用真实 spec 数据的 71/70 个值）+ 8 张验证截图 + 51 项自动断言结果 |
| `research/ui/poc.*` / `research/ui/REPORT.md` | 规格依据、独立 POC、素材来源与差异分析 |

```js
import { renderNativeFacegen } from './ui/native/native-facegen.js';
import './ui/native/native-facegen.css';

const ui = renderNativeFacegen(document.getElementById('native-mount'), {
  assetBase: '/assets/ui/native/',     // 默认值，需指向复制后的 public/assets/ui/native/
  locale: 'zh',                        // 'zh' | 'en'（zh-CN / en-US 也接受）
  state: { tab: 0, values: { voice: 1, skinColor: 4, voicePitch: 0.56 }, dressed: true },
  tabs,                               // 7 个页签定义，见下
  onChange, onTabChange, onWardrobe, onVoicePreview, onBack, onDone,
  onRandom, onRandomAll, onReset, onResetAll, onUndo, onRedo,
});
```

`root` 必须有明确高度（smoke 用 `position:absolute;inset:0`）。组件设计坐标系固定 1920×1080，内部 `.nfg-stage` 按 `root.clientHeight / 1080` 等比缩放并右对齐，所以 1440×900、1280×720 会整体缩小且维持 694:1080 面板比例（已在 1440×900 验证；非 16:9 时左侧场景预留区会被裁掉，右侧面板始终贴右贴底）。若宿主已经有 3D 视口/背景，传 `showScene: false`，让 root 背后的宿主画面透出来即可。

## Props（`NativeFacegenProps`，完整定义见 `.d.ts`）

| 属性 | 说明 |
|---|---|
| `assetBase` | 素材根目录，默认 `/assets/ui/native/`；自动补尾斜杠并兼容反斜杠 |
| `locale` | `'zh'` / `'en'`；控制内置 chrome（标题默认“自定义角色”/“Character Customization”，工具条 aria、返回/完成、空选项提示）与 `{zh,en}` 标签取值 |
| `title` | 覆盖默认标题；支持字符串或 `{zh,en}` |
| `tabs` | `NfgTabDefinition[]`，最多取前 7 项；未传时使用 7 个空的原版页签外壳 |
| `state` | `{ tab, values, dressed }`；`tab` 可为索引或页签 id |
| `showScene` | 是否绘制组件自带的中性暗色场景占位背景（默认 `true`） |
| `wardrobeOpen` | 为真时给换装工具按钮加 `.is-open`，供宿主把抽屉/弹层对齐工具条；组件本身不绘制衣橱 |
| `canUndo`, `canRedo` | 布尔值，显式控制工具条撤销/重做按钮的可用状态；之后可用 `setHistory()` 更新 |
| `onChange`, `onTabChange` | 单值/切页回调（见下） |
| `onRandom`, `onRandomAll`, `onReset`, `onResetAll`, `onUndo`, `onRedo` | 工具条 6 个操作；**提供时完全交给宿主**，组件不改内部状态 |
| `onWardrobe` | 换装工具按钮点击（第 7 个扩展按钮，不是第 8 个页签） |
| `onVoicePreview` | 声音试听 48×48 按钮点击；不播放原版游戏录音 |
| `onBack`, `onDone` | 底部返回 / 完成按钮 |

### 数据映射：`tabs`

```ts
interface NfgTabDefinition {
  id?: string;
  label?: string | { zh?: string; en?: string };
  icon?: 'Body'|'Face'|'Eyes'|'Nose'|'Mouth'|'Hair'|'Taint'|string; // 决定 tabs/<icon>Btn1|2|3.png
  layout?: 'body' | 'rows' | 'list' | 'picker';
  controls: NfgControl[];
}
```

页签顺序沿用原版 `FaceGen.xml`：Body(0) / Face(1) / Eyes(2) / Nose(3) / Mouth(4) / Hair(5) / Taint(6)。`icon` 省略时按页签下标回退到对应默认图标名；`layout` 决定页内布局：

- `body`：控件按 `cards → color → numeric(带试听) → slider…` 排，带专属纵向间距；顶部 `numeric` 的 `preview: true` 会在右侧渲染 `ui/VoiceSampleButton.png`。
- `rows`（Face/Eyes/Mouth）：页首 `numeric` 选择器 + 下面行式滑杆（含自动滚动、上下渐隐与 8px 自绘滚动条）。
- `list`（Nose）：只有行式滑杆。
- `picker`（Hair/Taint）：`color` 色板 → 粗 `stone_divider` → 第一个 `grid` →（若有第二个 `grid`）细 `stone_divider` → 第二个 `grid`（Beard 放在 `tab.hiddenWhen(?)` 不可用；改为女性 profile 里直接不传第二个 grid）。

**控件（`NfgControl`）规范化规则**

- `type` 可写 `cards` / `slider` / `numeric` / `color` / `grid`。若 `type` 省略，则依次看 `kind`、字符串型 `format`。别名：`number|numberSelector|numericSelector|… → numeric`，`swatch|swatches|palette|colors → color`，`thumbnail(s)|icon(s)|… → grid`，`card → cards`。函数型 `format(value, control, locale)` 仅作数值显示格式化。
- 控件 `id` 必填或自动用 `<tabId>-<index>`；**所有页签合并后 id 必须唯一，重复会抛错**。`label` / `labelZh` / `labelEn` 支持字符串或 `{zh,en}`。
- `slider` / `numeric`：`{ id, type, label, min, max, step, defaultValue, value?, format?, displayOffset?, preview?, disabled? }`。默认 `slider` 范围 0..1 / step 0.01，`numeric` 0..100 / step 1。值会被夹紧并按 step 对齐；`value` 仅在无 `state.values[id]` 时作默认值，最终值仍以 `state.values` 为准。`displayOffset` 加在显示值上（不改变存储值）。`preview: true | {label?, hint?}` 仅影响带试听按钮的 numeric。
- `cards`：`{ options:[{value,label?,icon?,glyphOffsetY?}], defaultValue? }`。`icon` 为相对 `assetBase` 的图片路径；`value` 可为字符串或数字（性别可用 `'male'|'female'`，或 0/1 后由宿主映射）。卡片内部 glyph 按原版 65×89 居中、`glyphOffsetY` 为上移量（女性符号原版 YOffset 6）。
- `color`：`{ options|colors|swatches|palette:[{value?, color:'#RRGGBBAA'?, image?, label?}|string], defaultValue?, defaultIndex? }`。`image` 是已染色 44×44 贴图路径（smoke 用 `swatches/<key>/swN.png` 直接做乘色预生成，避免依赖浏览器 CSS mask）；未给 `image` 时用 `color` 经 CSS 着色 `color_box`。
- `grid`：`{ options:[{value,image,label?}] | images?:string[] | imagePattern?:'path/{i}.png'|fn(i), count?, optionLabel?(i), defaultValue?, defaultIndex? }`。`image`/`imagePattern` 结果为相对 `assetBase` 的路径。

**state 规范化**

- `values` 是扁平对象，键为控件 id；`slider`/`numeric` 存数字、`cards`/`color`/`grid` 存选中 option 的 `value`；越界数值被夹到范围、非法选项值回退到控件 `defaultValue`；不认识的额外键会保留。
- `tab` 可为索引或 id；越界回退 0。`dressed` 默认 `true`，仅用于换装图标：`true` 显示 `clothes_off_tint.png`（“可脱衣”动作态，对应原版默认层 `clothes_on`），`false` 显示 `clothes_on_tint.png`。
- 切换性别/档案时通常需要连同 `tabs` 一起换数据：用 `ui.setData({ tabs: newProfile.tabs, state: {...} })` 重建；之后 `ui.getState()` 取回经规范化后的真实值。

## 回调与外部 store 契约

组件每次用户输入会**先更新自己的 state 再回调**，所以回调里的 `payload.state` / `api.getState()` 已是新值。宿主推荐做法：

```js
function handleChange(p) {
  if (p.id === 'gender') { switchProfile(p.value); return; }   // 整个 profile 换 tabs → api.setData
  store.values[p.id] = p.value;
  ui.render({ values: store.values });                        // 外部 store 回灌（可只传 values）
}
function handleTabChange(p) { store.tab = p.tab; ui.render({ tab: p.tab }); }
```

- `onChange(payload)`：`{ id, value, previousValue, control, tabId, tabIndex, state, ... }`；缺失对应工具条回调时，内部批量操作的兜底以 `{ id:null, action, state, previousState }` 形式回调。**若 props 里没传 `onChange` 组件用内部 fallback**；传了 `onChange` 但内部 `onTabChange` 缺失时，切页仍会触发 `onChange({id:null, action:'tab', ...})`。
- `onTabChange({tab,tabIndex,tabId,previousTab,previousTabId,state})`：只在实际切换时触发。`ui.setTab(index, {emit:false})` 可静默切换。
- **工具条委托**：只要 props 中提供了同名函数（`onRandom`、`onReset`、`onRandomAll`、`onResetAll`、`onUndo`、`onRedo`），点击就只调用该函数，参数 `{action:'random'|'randomAll'|'reset'|'resetAll'|'undo'|'redo', state, tab, tabId, dressed}`；模块不自行改 state。宿主处理后调用 `ui.render(...)` / `ui.setData(...)` 并把撤销栈情况通过 `ui.setHistory({canUndo, canRedo})` 或 `setData({canUndo,canRedo})` 同步回来。**完全没传这些回调时**才用内部简化兜底（随机按 step 取值、重置回 `defaultValue`、内部编辑级 undo/redo）；生产环境建议像 smoke 一样由宿主掌握 store 与历史。
- `onWardrobe({action:'wardrobe',state,tab,tabId,dressed})`：模块不打开任何 UI；由宿主切换抽屉并回灌 `wardrobeOpen`。若不传 `onWardrobe`，组件内部自行翻转 `.is-open`。
- `onVoicePreview({id,value,control,state})`：仅回调，不发声。
- `onBack` / `onDone`：`{action:'back'|'done', state, tab, tabId, dressed}`；不传时组件不做事（无内置导航）。

## 实例 API（`NativeFacegenInstance`）

| 方法 | 语义 |
|---|---|
| `render(nextState)` / `setState` | 外部 store 驱动的轻量刷新：把 `nextState` 合并进当前 state（`{tab?, values?, dressed?}`，`values` 整体替换而非深合并，请传完整 values 或由宿主维护），再 `syncUI()`；保留当前 DOM 与滚动位置。返回 `api` |
| `getState()` | 返回规范化后的快照 `{tab, values, dressed}`（副本，修改不回流） |
| `setTab(tab, {emit?})` | 按索引或 id 切页；返回是否发生切换；`emit:false` 不触发 `onTabChange` |
| `setHistory({canUndo?, canRedo?})` | 供宿主声明撤销/重做可用性并刷新工具条按钮 disabled/状态 |
| `setData(patch)` | 更新 `tabs / state / locale / title / assetBase / showScene / wardrobeOpen / canUndo / canRedo / 任意回调`；**会重建 DOM**（切性别、切语言、换完整 profile 时用），`state` 与 `patch.state` 合并并经新 tabs 规范化；返回 `api` |
| `refresh()` | 重新计算缩放 `fit()` 与滚动条；`ResizeObserver` 也会在尺寸变化时自动调用 |
| `destroy()` | 解绑所有事件、断开 ResizeObserver、取消 rAF、恢复 root 原 `style` 属性并清空 `innerHTML` |

`api.root`、`api.version` 只读。滚动条的 thumb 高度由组件 JS 根据内容实时计算（`refreshScrollbars`），窗口变化自动更新。页面级键盘（PageUp/PageDown/Home/End）绑在页签滚动区；滑杆是原生 `input[type=range]` 无障碍语义并同步 `aria-valuenow`，numeric 显示值、两箭头 `disabled` 状态也由范围决定（例如女性 eyebrow max=0 时两箭头都禁用）。

## 素材目录（`public/assets/ui/native/`，319 files）

| 子目录 | 文件 | 用途 |
|---|---|---|
| `panel/` | 23 | `character_creation_panel.png`(694×1080)、`character_creation_panel_extension.png`(83×516)、`character_creation_panel_extension_button.png`(54×40)、`facegen_card*.png`、`color_box*.png`、`done_button_400x64.png` / `done_button_hover_400x64.png`、`prev_button*.png`、`button_{random,random_all,reset,reset_all,undo}.png`、`clothes_on_tint.png`/`clothes_off_tint.png`、`character_creation_scroll_gradient.png`、`stone_divider*.png`、`switcher.png`、`switcher_arrow_left.png` |
| `tabs/` | 21 | `{Body,Face,Eyes,Nose,Mouth,Hair,Taint}Btn{1,2,3}.png`：1=默认、2=悬停、3=按下/选中（原版三态，无第四态） |
| `slider/` | 5 | `standart_slider_frame.png`(400×65)、`standart_slider_canvas.png`(362×38)、`standart_slider_fill.png`(345×35)、`standart_slider_knob.png` / `standart_slider_knob_hover.png`(38×64，九宫格拉伸为 14×38 句柄) |
| `swatches/` | 76 | `skin/`(24)、`hairColor/`(32)、`taintColor/`(20) 由原版 `color_box` 蒙版 × FaceGenVM 渐变色预生成的 44×44 实色块（含 4 边扩展后的 53×53 蒙版来源） |
| `thumbs/` | 189 | `hair_male/`32、`hair_female/`25、`beard/`47、`tattoo_male/`43、`tattoo_female/`44 —— 全部从 `ui_facegen_1` 裁切，100×100 原图；smoke 的 beard 只用前 45 张 `img0..44`，其余原样保留 |
| `ui/` | 3 | `gender_symbol_male.png`/`gender_symbol_female.png`(141×195 源)、`VoiceSampleButton.png`(48×48) |
| `tooltip/` | 1 | `tooltip_frame.png`(219×12，九宫格边) |
| `fonts/` | 1 | `FiraSansExtraCondensed-Regular-latin.woff2`，组件运行时代码自动注入 `@font-face`（字体名 `NfgFiraSans`），只含西文子集 |

组件内置 `ASSET_VARS` 表把上述路径映射为 `--nfg-*` CSS 变量；smoke 的 `assetBase='../../../public/assets/ui/native/'`，生产默认 `/assets/ui/native/`。字体、标题字体（Palatino 系 + CJK serif 回退）在 `native-facegen.css` 中定义，中文 label 用系统 CJK 回退，不绑定项目原有 Noto Serif 字体。

## 验证状态（2026-12-17）

`research/ui/integration/` 的 host page 通过 HTTP 在 Microsoft Edge 无头模式下跑 `?selftest=1`：**51/51 通过，0 失败**，结果见 `selftest-result.json`。覆盖：API 形状；7 页签/7 面板；真实 spec 的控件数（Body 8 / Face 15 / Eyes 16 / Nose 12 / Mouth 15 / Hair 3 / Taint 2 个控件包装）；滑杆 4 部件结构；工具条 7 键与底部 2 键；键盘/点击改值；切页 aria；性别切换后的女性档案（无 beard、25 发、44 纹身、Eyebrow 双箭头禁用）；宿主 store 下 random/reset/randomAll/resetAll/undo/redo；试听 toast；换装 drawer/`.is-open`/`.is-dressed`；中英语言与标题；面板比例。截图 `native_1920x1080_{body,face,eyes,nose,mouth,hair,taint}.png`、`native_1440x900_hair_female.png`、`native_1440x900_taint.png`、`native_1440x900_wardrobe.png`、`native_1920x1080_english.png` 均从 HTTP 实际渲染截取。

## 已知限制（定稿边界）

1. **只复刻右侧 FaceGen 面板 + 左侧工具条 + 底部按钮/提示**。不含原版 CharacterCreation 的全屏舞台：文化卡、姓名输入、进度石、Review 页、背景场景、镜头控制、开场 UI；也不含 3D 模型渲染。
2. **不是第 8 个页签**：工具条最下的换装钮是原版 `FaceGen.Extension.Clothe.Button` 行为，只切 `dressed` 与图标。smoke 里的衣橱抽屉是宿主演示 UI（暗色浮层，非原版；`onWardrobe`/`wardrobeOpen` 才是产品接入点），实际换装、试衣与状态保存由宿主实现。
3. **全部选项由数据驱动，不内置游戏数据**。`research/ui/integration/smoke-data.js` 是按 `research/facegen/spec.json`（facegen-spec 负责）生成的快照：男性 71 个值键 / 女性 70 个值键；Body 1 cards + 1 color + 1 numeric(试听) + 5 slider；Face 1 numeric + 14 slider；Eyes 1 numeric + 15 slider（14 变形 + Eye Color）；Nose 12 slider；Mouth 1 numeric + 14 slider；Hair 1 color + hair grid(32 男/25 女) + beard grid(男 45 张)；Taint 1 color + 1 grid(男 41/女 44)。规格若更新，可重跑 `_scratch/ui-faithful/build_smoke_data.py` 或直接传新 `tabs`。组件不做“原版哪些选项该存在”的真伪判定。
4. **调色板**来自反编译 `MBBodyProperties` 颜色渐变（`research/ui/original_palettes.json`，有效含 mod 档案与 native 档案并列）在默认档案上的一次求值快照，不是可随意改的静态表；不同族裔/年龄/性别/游戏版本下引擎返回值可能不同。当前 smoke 版显示 skin 24 / hairColor 32 / taintColor 20（取有效档案一组）；如 UI 要切族裔或换档案，需宿主重新提供相应色表。
5. **发/须/纹身缩略图**是原版 `ui_facegen_1` 的灰度/素模图，组件直接显示原图；不额外做发色染色或 3D 渲染合成（原版运行时是否有额外混色此处未确证，未实现）。
6. **音频/随机规则/持久化**：试听只发 `onVoicePreview`，不播放游戏原声；工具条随机/重置/撤销/重做的真实语义由宿主回调决定，模块内置 fallback 仅供无宿主时演示，不等同游戏逻辑；无存档、导出、方案库或皮肤加载。
7. **字体**：原版 `FiraSansExtraCondensed-Regular` 仅嵌入拉丁子集 WOFF2；中文/其他语言标签和中文标题用系统 CJK 回退；标题优先 Palatino 系而非原版 Galahad（本机不一定有，所以 SVG/标题截图里的衬线观感属于近似）。字号、颜色、边距按 XML 原值实现（如标题 42px #C6AC8DFF，正文 20px #F4E1C4FF，完成 24px #F8E3BEFF）。
8. **浏览器覆盖**：仅在 Chromium (Edge) headless 1920×1080 与 1440×900 实测；Firefox/Safari 与真实触屏设备未测。`fit()` 以高度缩放并右对齐，不是独立宽度断点布局；极窄/极矮容器会整体缩小或裁切左侧背景预留区。
9. **原版元素未做/缺失**：FaceGen 页签顶部的 keyboard key visual（手柄/键盘按键角标）未复刻；`FaceGen.Generic.Button` 的点击音效、Gauntlet 的悬浮粒子等动效未实现；`HintTooltip` 在 hover/focus 时组件内有轻量文字浮层，非逐像素原版提示窗；滚动条渐隐和自动隐藏行为是简化实现（始终可见自绘 thumb）。
10. 原版未激活的进度条/文化卡/星级等 `CharacterCreation.xml` 资产已在 staging 提取，但不在本组件范围；`ui_group1_2`、`ui_group1_3` 其他通用描边/弹窗未全面映射为 CSS 主题。

## 关联探究与验证入口

- 规格依据与完整素材清单：`research/ui/REPORT.md`、`research/ui/INTEGRATION.md`
- 独立 POC（无语义化 API，纯展示）：`research/ui/poc.html`；运行方式见该目录 README
- 真实数据 smoke 宿主与 51 项自动验证：`research/ui/integration/README.md`、`selftest-result.json`
- 数据生成脚本：`_scratch/ui-faithful/build_smoke_data.py`（重生成 `smoke-data.js`）
