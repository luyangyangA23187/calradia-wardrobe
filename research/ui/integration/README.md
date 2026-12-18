# native-facegen 集成冒烟宿主（真实规格数据）

这个目录是 `src/ui/native/native-facegen.js` 的自足验证宿主，不是生产入口，也没有改 `src/main.ts` / `src/styles.css`。页面用 1920×1080 设计舞台右对齐，直接读取复制的原版资产（`../../../public/assets/ui/native/`）和真实 FaceGen 规格快照。

## 文件

| 文件 | 说明 |
|---|---|
| `integration_smoke.html` | 宿主页：`#mount` + 右侧状态条；脚本引入 `smoke-data.js`、`smoke.js`，样式来自 `../../../src/ui/native/native-facegen.css` |
| `smoke-data.js` | 由 `_scratch/ui-faithful/build_smoke_data.py` 从 `research/facegen/spec.json` 自动生成：`SMOKE_DATA = { zh, en, profiles:{ male, female }, meta }`；male 71 个值键、female 70 个值键（差值来自女性 `eyebrow` 的 optionCount=1 → 规格把它归为 numeric 选择器 `isMulti=false`，仍作为一个值键存在，故严格计数见 `meta`） |
| `smoke.js` | 51 项断言 + 宿主 store/撤销重做/换装抽屉/试听 toast；结构计数用通用 `[data-nfg-control-id]` / `[data-nfg-control-type]` 选择器，行为测试引用真实 spec 的控件 id（如 `voicePitch`、`skinColor`、`hairType`、`beardType`、`eyebrowType`、`gender`），换规格时需同步这些 id |
| `selftest-result.json` | 最近一次自动验证输出：`pass/fail/total/viewport/note/results[]` |
| `native_*.png` | 通过 `http://127.0.0.1:8865` 在 Edge headless 截取的验证图（见下） |

## 怎么跑

浏览器不能直接打开 `file://` 跑 `?selftest=1`（ESM import 与 fetch 需 HTTP）。在项目根目录起任意静态服务器：

```powershell
# 在 calradia-wardrobe 根目录（可换成你喜欢的端口）
python -m http.server 8865 --bind 127.0.0.1

# 交互查看（推荐 Chrome/Edge）
start http://127.0.0.1:8865/research/ui/integration/integration_smoke.html

# 自动断言：Edge headless 读取 DOM 中的 @@SELFTEST_BEGIN@@…@@SELFTEST_END@@ JSON
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1920,1080 --user-data-dir='D:\File\WorkSpace\dsh-im\_scratch\ui-faithful\edge-profile-http' --no-first-run --disable-extensions --disable-background-networking --virtual-time-budget=5000 --dump-dom 'http://127.0.0.1:8865/research/ui/integration/integration_smoke.html?selftest=1&tab=0&gender=male&locale=zh' > selftest_dom.html
```

`--dump-dom` 在桌面版 Edge 的控制台 stdout 不稳定，本机用 `Start-Process -RedirectStandardOutput` 才拿到完整 DOM；`--window-size` 含窗口边框，所以断言里的 `innerWidth` 报告为 1890×985，对 1920×1080 的截图仍由 `--screenshot` 精确输出 1920×1080 位图、1440×900 同理。

### URL 参数（host 调试）

- `tab=0..6`；`gender=male|female`；`locale=zh|en`；`profile=default` 是 host 的档案 id；`clean=1` 隐藏右上角的状态条以便截图。
- `selftest=1`：页面加载后延时 80ms 自动运行 51 项断言，把 JSON 写入隐藏的 `<pre id="selftest-log">`（`@@SELFTEST_BEGIN@@…@@SELFTEST_END@@`），并在 `<html data-selftest="pass|fail">` 上打标；`window.__NFG_SMOKE__.selftest` 也保留同一 summary。
- `drawer=1`：初始打开宿主衣橱抽屉。

### 截图清单与生成条件（HTTP, Edge headless, 2026-12-17 23:37–23:38）

| 文件 | 视口与 query |
|---|---|
| `native_1920x1080_body.png` | 1920×1080；`tab=0&gender=male&locale=zh`（默认启动页，男性 Body） |
| `native_1920x1080_face.png` / `_eyes.png` / `_nose.png` / `_mouth.png` | 1920×1080；`tab=1..4&gender=male&locale=zh` |
| `native_1920x1080_hair.png` | 1920×1080；`tab=5&gender=male&locale=zh`（男发 32 + 须 45） |
| `native_1920x1080_taint.png` | 1920×1080；`tab=6&gender=male&locale=zh` |
| `native_1440x900_hair_female.png` | 1440×900；`tab=5&gender=female&locale=zh`（女发 25、无胡须区、Eyebrow 双箭头禁用） |
| `native_1440x900_wardrobe.png` | 1440×900；`tab=0&gender=male&locale=zh`，宿主点击工具条最下换装钮打开抽屉（仅“旅行外衣·示例”标已穿着） |
| `native_1920x1080_english.png` | 1920×1080；`tab=0&gender=male&locale=en`（chrome 与标签回退英文） |

## 宿主 store 模式（smoke.js 的写法，可直接抄）

```js
const store = { tabs: SMOKE_DATA.zh.male.tabs, state: makeInitialState(), history: [], future: [] };
const ui = renderNativeFacegen(document.getElementById('mount'), {
  assetBase: '../../../public/assets/ui/native/', locale: 'zh', tabs: store.tabs, state: store.state,
  onChange(p) { // 单值修改
    applyToHistory(p.id, p.value);
    store.state.values[p.id] = p.value;
    if (p.id === 'gender') { store.state = makeProfileState(p.value); }
    ui.setData({ tabs: store.tabs, state: store.state }); // 切档案时重建，否则可用 ui.render(...)
    updateHistoryButtons();
  },
  onTabChange(p) { store.state.tab = p.tab; ui.render({ tab: p.tab }); },
  onRandom() { randomizeCurrentTab(); },          // 只改 store，再 ui.setData / render
  onRandomAll() { /* 所有页的数值随机，历史压栈一次 */ },
  onReset() { resetCurrentTab(); },
  onResetAll() { resetAll(); },
  onUndo() { pop history; ui.setData({ state, canUndo, canRedo }); },
  onRedo() { /* mirror */ },
  onWardrobe() { toggleDrawer(); ui.render({ wardrobeOpen: drawerOpen }); },
  onVoicePreview(p) { showToast('试听声线 #' + (p.value + 1) + '（仅 UI 回调，不播放原声）'); },
  onBack() { showToast('onBack：由宿主决定导航'); },
  onDone() { showToast('onDone：由宿主决定保存/完成'); },
});
```

工具条 6 个回调 + 换装回调**全部由宿主实现时，组件内部不做任何隐式改值**；随机/重置/撤销栈都是 smoke 宿主的参考实现。生产若想直接用组件内部 fallback 也可以（不传这些回调即可），但真实选项的“随机”分布、跨页历史与持久化应由产品决定。`ui.setHistory({canUndo, canRedo})` 可单独刷新按钮 disabled；`ui.setData({ state, canUndo, canRedo })` 一并重建。

## 自动断言覆盖

最近结果：见 `selftest-result.json`（51 条：`pass: true` 数量 51，`fail: 0`）。类别：

1. API 形状（2）：`VERSION === '1.0.0'`，实例方法齐全。
2. 结构（7）：7 个页签按钮/7 个面板；所有 `role=tab` 与 aria-selected 当前页；滑动条与数值控件数量与 `SMOKE_DATA` 一致；每根滑杆 4 个结构部件且句柄已拉伸为 14×38 计算尺寸；左侧 7 按钮 + 底部返回/完成。
3. 控件行为：点 Eyes 页签后 aria/可见性切换、当前值切换；单击右箭头/触发 input 事件更新数字、左右 disabled；拖动滑杆 `input` 后 getState 更新；键盘 ArrowRight/ArrowLeft 调 numeric 并被夹紧；工具条 disabled 状态（初始 undo/redo 禁用）。
4. 宿主 store（依赖 `window.__nativeFacegen` 调试对象）：random 改当前页且变脏；undo 回初值；redo 重做；reset 回默认；random all 影响其他页并按一次历史；reset all 恢复全默认；换装 drawer 打开且按钮 `.is-open`、`aria-pressed`、`.is-dressed` 都切换；试听点击出现 toast；chrome 文案与 title 动态设置。
5. 切换性别（`gender=female` 起始）：25 个女发卡；没有 `.nfg-thumb[data-nfg-id=beard]`；44 个纹身卡；女性档案 `eyebrow` 的左右按钮都 disabled（说明单选项规范化正确）。
6. 数据与状态（初始男性）：schema 计数；`state.values` 的默认值/范围/整步长；`getState()` 是副本；`setState({ values: { height: 99 } })` 夹到 1；`setState({ tab: 'missing' })` 回退有效；`setData({ showScene:false })` 移除场景画布；`setHistory` 改按钮 disabled；`destroy()` 清空 root 并恢复原 style 为 null。
7. 细节：numeric 显示值应用 `displayOffset` 测试；`aria-valuenow` 与显示值同步；`onChange` payload 含 `{id, value, previousValue}`。

## 数据与调色板来源（重要）

- `smoke-data.js` 生成读取 `../../facegen/spec.json`（另一路 `facegen-spec` 的产物；规格本身是游戏反编译/提取研究，不是生产 src 的依赖）。生成脚本 `_scratch/ui-faithful/build_smoke_data.py` 只做映射：抽 `tabs[].controls[]`（按 `order`）、统一为 `cards/slider/numeric/color/grid`、`min/max/step/defaultValue/optionCount` 等；中文标签/选项名来自 `research/ui/native_facegen_strings.json` 的规范化键，找不到时回退 spec 英文。生成后由 `smoke.js` 把 zh/en 标签写到控件定义上，**产品接入时由你自己的数据/本地化层提供等价结构即可**，不需要依赖该脚本。
- 调色板是 `research/ui/original_palettes.json` 的评估快照：由反编译 `MBBodyProperties` 的渐变采样逻辑在默认 profile 上求值得到；swatches 目录是 `color_box` 蒙版 × 实色的预乘结果。screenshot 中可见 Body 肤色 24、Hair 发色 32、Taint 纹身色 20、Eyes 等行式滑杆；原版具体随族裔/年龄/性别的动态色阶变化未在本快照内建模。smoke 的固定色数只用于验证排版，不宣称对所有族裔/年龄恒为这些数量。

## 已知限制（宿主演示 vs 原版）

- 这里的衣橱抽屉、试听 toast、状态条、English 回退 chrome 都是**宿主演示**，非原版 FaceGen。原版 FaceGen 的左侧第 7 工具按钮只切换 `dressed` 图标/衣着状态，衣橱页面、物品与换装逻辑归宿主。
- 没有 3D 角色预览、镜头、背景场景；左侧预留的是 `showScene` 中性背景，生产可以直接在 root 后面放真实 3D 画布。
- 无音频播放、无数据持久化/导出；工具条随机规则是宿主演示实现，不代表游戏内分布；不内置各族裔/性别/年龄的真实游戏数据。
- 缩略图是原版素模灰度图，未做发色染色；中文标题用系统衬线回退（非原版 Galahad），仅 FiraSans 西文子集是随包字体。
- 验证仅 Chromium headless 1920×1080 与 1440×900；其他浏览器/触屏未测。
