# calradia-wardrobe · 原版 FaceGen / 捏脸界面复刻研究报告

> 范围：Mount & Blade II Bannerlord 1.5.7（游戏安装目录 `D:\Games\steam\steamapps\common\Mount & Blade II Bannerlord`，带 mods）。
> 本任务所有产物只写入 `calradia-wardrobe/research/ui` 与 `_scratch/ui-faithful`；**未改动生产 `src/`、`public/`、`dist/`**。
> 所有位图（除非明确标为 *_POC 派生/替代*）均从游戏原始图集按 `NativeSpriteData.xml` 矩形无损裁出。未找到/未验证的内容在下文逐条标明。

## 0. 交付物速览

| 交付物 | 路径（相对 `calradia-wardrobe/research/ui/`） | 说明 |
|---|---|---|
| 本报告 | `REPORT.md` | 结构、尺寸、控件顺序、调色板、资产清单、差距与落地建议 |
| 接入速查（src/main.ts 替换点） | `INTEGRATION.md` | 当前 `src/main.ts` 的具体函数/行号落点、P0 素材映射表、可复制 DOM/CSS/JS 与未完成项 |
| 可交互 POC | `poc.html` · `poc.css` · `poc.js` | 纯 HTML/CSS/JS（无框架、无构建）；1:1 还原 1920×1080 原版 FaceGen 布局，7 个页签均可点、可交互 |
| 真实调色板 | `original_palettes.json` | 从 `Modules\Native\ModuleData\skins.xml` 解析的原始归一化 RGB 与 hex；另含 mod 合并后的 effective 列表、眼珠色 20 色 |
| 游戏原文案表 | `native_facegen_strings.json` | 从本地化提取的 93 条 FaceGen 相关字符串（标签、页签名、deform key 名称） |
| 已裁实原版 UI 组件 | `staging/{facegen,charactercreation,buttons,tooltip,common,slider,slider_general,fonts}/` | **280 张**逐 sprite 无损 PNG + `staging/manifest.json`（名称、来源图集、矩形、尺寸、sha256） |
| 完整图集 | `staging/_sheets/` | `ui_facegen_1.png`、`ui_group1_1..3.png`、`ui_fonts_1..9.png` 共 13 张 PNG（BC7/DXT5 已解码） |
| 原始 XML 快照 | `staging/_source_xml/` | 19 个文件：12 个 FaceGen Prefab + 5 个 Brush + 2 个 Hint Prefab（未改一字） |
| 验证截图 | `staging/_preview/poc_tab{0..6}_*.png` | 1920×1080 无头 Edge 实拍：Body/Face/Eyes/Nose/Mouth/Hair/Markings；另有 tooltip 态与带说明态 |
| 接触表 | `staging/_preview/preview_*.png` | 7 页签 21 个状态按钮、ui_facegen UI 件、CharacterCreation 件、SPOptions 滑杆件、缩略图样本 |
| POC 专用派生件 | `staging/_poc/`、`staging/fonts/` | Done 400×64 九宫格派生、真实色板预乘色块、clothes 着色、OFL 网页字体（**不是原版字形**，见 §5） |

快速预览（无头 Edge 实拍，`?tab=N&clean=1`）：
`staging/_preview/poc_tab0_body.png`、`poc_tab1_face.png`、`poc_tab2_eyes.png`、`poc_tab3_nose.png`、`poc_tab4_mouth.png`、`poc_tab5_hair.png`、`poc_tab6_markings.png`。
带左上角使用提示的版本：`poc_tab0_annotated.png`；悬停提示态：`poc_tab0_tooltip.png`。

### 打开 POC

- 直接用 Edge/Chrome 打开 `research/ui/poc.html`（`file://` 已验证可用；字体/图片均为相对路径）。
- 或 `cd calradia-wardrobe/research/ui && python -m http.server 8765` 后访问 `http://localhost:8765/poc.html`。
- URL 参数：`?tab=0..6`（初始页签 Body…Markings）、`clean=1`（隐藏左上角调试说明，截图用）、`tooltip=1`（强制显示当前页签提示 3 秒左右，便于截图）。
- 操作：点击顶部 7 个页签（←/→ 切换）；拖动/点击滑杆（聚焦后 ←/→ 步进 0.02，Shift 步进 0.1，Home/End）；点击色块；点击类型/声线数字两边的箭头；滚轮滚动缩略图网格；左侧工具条可随机、重置、撤销、重做、换装；悬停页签/工具条/试听按钮显示提示。换女性（Body 页女性卡片）后 Beard 网格会隐藏。
- 键盘操作与 tooltip 是简化的 Web 交互，不是完整的原版手柄焦点系统（原版 InputKeyVisual 手柄键位提示未实现）。

---

## 1. 证据来源与可信度边界

### 1.1 原版文件定位

| 用途 | 原始路径（游戏根目录下） |
|---|---|
| FaceGen Prefab | `Modules\Native\GUI\Prefabs\FaceGen\FaceGen.xml`、`FaceGenBody.xml`、`FaceGenFace.xml`、`FaceGenEyes.xml`、`FaceGenNose.xml`、`FaceGenMouth.xml`、`FaceGenHair.xml`、`FaceGenTaint.xml`、`FaceGenProperty.xml`、`FaceGenColorSelector.xml`、`FaceGenGrid.xml`、`HairOnlyFaceGen.xml`（12 个，已快照到 `staging/_source_xml/Prefabs/FaceGen/`） |
| Hint 通用 Prefab | `Modules\Native\GUI\Prefabs\Information\Hint.xml`、`HintTooltip.xml` |
| FaceGen Brush | `Modules\Native\GUI\Brushes\FaceGen.xml`（7 页签、扩展按钮、卡片、滑杆手柄、滚动条、文本等） |
| 复用的 CharacterCreation Brush | `Modules\Native\GUI\Brushes\CharacterCreation.xml`（标题/数字箭头/色块/色块选择框/换装默认层等） |
| 其它实际使用到的 Brush | `Popup.xml`（Done 按钮 `Popup.Done.Button.NineGrid`、`Popup.Button.Text`）、`Standard.xml`（`StdAssets`、`Standard.BackButton`）、`Tooltip.xml` |
| Sprite 目录 | `Modules\Native\GUI\NativeSpriteData.xml`（另核对 `Modules\SandBox\GUI\SandBoxSpriteData.xml`；`ui_charactercreation` 分类是战役/文化旗帜等，不是 FaceGen 主面板） |
| 图集所在包 | `Modules\Native\AssetPackages\gauntlet_ui.tpac` → `ui_facegen_1`（4096×1024, BC7）与 `ui_group1_3`；`core_game.tpac` → `ui_group1_1`、`ui_group1_2`（均 4096×4096, DXT5）；UI 字体 atlas 来自 `ui_fonts_1..9` |
| 原始调色板 | `Modules\Native\ModuleData\skins.xml`（`<race id="human">` 的每个 `<skin>` 内有 `*_color_gradient_points`） |
| 行为与文案（旁证，已阅读核对） | `_scratch\facegen-research\decompiled\TaleWorlds.MountAndBlade.ViewModelCollection.FaceGenerator.FaceGenVM.decompiled.cs`（`SetColorCodes` 1676–1696；body 属性装配 1780–1925；类型/网格 2014–2093；Reset/Random/Undo/Clothing 2313–2560）；`_scratch\facegen-research\xml\skins_effective.xml`（mod 生效合并色板） |

### 1.2 哪些是确定的，哪些是近似/未找到

- **确定**：Prefab 层级、固定像素尺寸/对齐/边距、Brush 层与状态映射、像素裁图矩形与来源、调色板原始数值——分别有一手 XML / 图集 / `skins.xml` 支持。
- **POC 演示数据（不代表全量）**：POC 的 Face/Eyes/Nose/Mouth 滑杆是演示用的一组（合计 43 条滑杆：Face 11、Eyes 9、Nose 10、Mouth 8，外加 Body 5 条）。原版滑杆由 `MBBodyProperties.GetFaceGenInstancesLength/GetDeformKeyData` 按 race/gender/age 动态生成，数量与名称随版本/种族/年龄而变；**全量选项清单以负责 facegen-spec 的结果为准**，本 POC 只证明控件槽位、布局、滚动与交互方式。POC 的类型上限（Face 10 型、Eyebrow 8 型、Teeth 5 型、Voice 6 个）也是演示值，运行时由 `GetParamsMax` 决定。部分 POC 非首屏滑杆标签为简写（原版名以 `native_facegen_strings.json` / facegen-spec 为准）。
- **POC 字体替代**：`staging/fonts/FiraSansExtraCondensed-Regular-latin.woff2` 是 OFL 授权的同名开源网页字体（23,980 B），**不是从游戏字体文件转出的**；标题 `Character Customization` 用系统 Palatino Linotype 近似原版 Galahad 42px 的观感。原始 `ui_fonts_1..9.png`（BMFont 图集）已提取，但未做字形映射；原版 `.fnt/.bfnt` 与 TTF 未在本次中转换。
- **未提取/未做**：完整 3D 舞台/角色渲染（POC 是 CSS 暗色渐变占位 + 提示文字，非游戏场景）；真人声与语音播放（试听按钮只做 900ms 脉冲动效）；`GetVoiceTypeUsableForPlayerData` 的完整声线数据；各 Hint 的本地化全文（POC 用简短英文占位）；手柄键位图标；Reset 的二次确认 Inquiry 弹窗（POC 直接重置，原版会先弹确认）；Race 下拉框（Prefab 条件显示，POC 未做）；生产项目集成。`ui_facegen_1` 以外的通用 UI 只用到了本报告列出的 61 张，`ui_group1_1..3` 整图仍完整在 `_sheets/` 可供继续裁切。
- **额外发现**：当前 mod 环境的 effective 皮肤渐变（`skins_effective.xml`）在原生 24 发色 / 12 纹身色后追加了 8 个高饱和调试色（见 §3），所以带 mod 运行时发色有 32 个、纹身色 20 个；纯净 Native 的 `skins.xml` 是 24 / 12。两种列表均已写入 `original_palettes.json`。

---

## 2. 原版界面结构还原规格（1920×1080 参考系）

> 坐标原点 = 屏幕左上角。原版 FaceGen 是右侧停靠面板，不是全屏居中；3D 角色与场景在左侧，不属于本次 UI Prefab。下方面板内坐标均相对面板左上角 `(1226, 0)`（在 1920×1080 下）。

### 2.1 总布局与区域

```
1920×1080
└─ 全屏根 Widget (StretchToParent, DoNotAcceptEvents)
   ├─ ExtensionButtons 导航列表    83×516  Right, Top+200, RightMargin 640 → x=1197..1280, y=200..716（先绘制，在面板下层）
   ├─ Right Panel                  694×1080 Right → x=1226..1920, y=0..1080；Sprite=character_creation_panel
   │  ├─ Title   670×55 Right, 面板内 x=24..694, y=0..55（右对齐 → 末尾贴右缘；源 XML 中无右边距）
   │  └─ Content 650 宽 Right, 面板内 x=44..694, Top=95, Bottom=53（高 932）
   │     ├─ Properties Bar  615×90, Right, MarginRight=15 → 屏幕 x=1290..1905, y=95..185；7 个页签各 85×85，水平等分（间距 3.333px）
   │     ├─ TabControl PropertyTab 573×750, Right, MarginRight=37, MarginTop=105 → 屏幕 x=1310..1883, y=200..950
   │     │  └─ 7 个互斥子页（FaceGenBody/Face/Eyes/Nose/Mouth/Hair/Taint），各自 StretchToParent
   │     ├─ Back 125×64（MarginRight 20）+ Done 400×64（MarginLeft 20）：操作组 Right, Bottom, MarginBottom=50, MarginRight=40 → 屏幕右下
   │     └─ （全屏底部渐变层）高 60，Bottom Stretch 横向铺满，Sprite=character_creation_scroll_gradient（可选手柄键位列表不参与布局）
```

- 面板底图：`General\CharacterCreation\character_creation_panel`，694×1080，源 `ui_group1_1` @(868,1538)。贴图左缘自身带透明轮廓（POC 实测左侧约 20–30px 不是不透明石框），所以扩展条（x 1197..1280）在视觉上从面板左缘伸出；绘制顺序为扩展条在前、面板在后。
- 背景：POC 用暗色 CSS 渐变替代 3D 场景，不是原版素材；`character_creation_background_gradient.png`（32×382）等为其它 CharacterCreation 界面资源，本 POC 未用。
- 标题：`Stage.Title.Text`：Galahad，42px，居中，默认字色 `#C6AC8D`，glow `#000000`，outline 0.1，blur 0.6。POC 中完整标题文字占宽 468px（Palatino 42px 实测），右对齐后左缘 x≈218，完整不截断。
- 原版在目标分辨率下不会在 1440×900 直接重排；POC 用 `transform: scale(min(vw/1920, vh/1080))` 等比缩放整块 1920×1080 画布。

### 2.2 顶部 7 个图标页签

顺序固定（`CommandParameter.Click` 0..6；Brush 名 → 页签）：

| # | 页签 | Brush | 图标 sheet 名（idle / hover / pressed+selected） | Cell |
|---|---|---|---|---|
| 0 | Body | `FaceGenBodyButtonBrush` | `FaceGen\BodyBtn1/2/3`（84×84） | 85×85 |
| 1 | Face | `FaceGenFaceButtonBrush` | `FaceGen\FaceBtn1/2/3`（86×84） | 85×85 |
| 2 | Eyes | `FaceGenEyesButtonBrush` | `FaceGen\EyesBtn1/2/3`（86×86） | 85×85 |
| 3 | Nose | `FaceGenNoseButtonBrush` | `FaceGen\NoseBtn1/2/3`（86×86） | 85×85 |
| 4 | Mouth | `FaceGenMouthButtonBrush` | `FaceGen\MouthBtn1/2/3`（86×86） | 85×85 |
| 5 | Hair | `FaceGenHairButtonBrush` | `FaceGen\HairBtn1/2/3`（86×86） | 85×85 |
| 6 | Taint（Markings） | `FaceGenTaintButtonBrush` | `FaceGen\TaintBtn1/2/3`（86×86） | 85×85 |

- 三张图的语义：**1 = Default（idle）；2 = Hovered；3 = Pressed 且 Selected**；Disabled 复用 3 并加 `SaturationFactor=-70, ValueFactor=-25`。选中态没有单独的第四张图，也没有文字标签、没有底部小横线——原版页签只有这 85×85 图标本身。POC 截图 `preview_tabs_x2.png` 可看到 7×3=21 张状态。
- 所有页签都是 `TabToggleWidget`，统一绑定 `TabControlWidget="..\..\PropertyTab"`；点击 `OnTabClicked(index)` 设置 `Tab`。首尾页签带手柄 `InputKeyVisualWidget`（45×45，仅手柄提示）。
- 每页顶部内容从 y=200 开始；注意页签栏 y=95..185 与内容区之间有 15px 间隙，TabControl 顶在 y=200。

### 2.3 左侧（严格说：面板左外侧）扩展工具条 ExtensionButtons

- 位置与外观：`NavigatableListPanel` 83×516，右下角 `Sprite=General\CharacterCreation\character_creation_panel_extension`（83×516，源自 ui_group1_2）；屏幕 x=1197..1280，y=200..716。
- 按钮：`ButtonWidget` 54×40，Brush=`FaceGen.Extension.Button`（默认贴图 `..._panel_extension_button` 54×40；状态色因子 Default 1 / Hovered 1.2 / Pressed 0.8 / Selected 2.0 / Disabled alpha 0.5；音效 transfer），内部 30×30 原版图标。按钮在 83 宽条内水平居中，竖直 MarginTop 如下：

| 顺序 | 行为（`Command.Click`） | 图标 sprite | 按钮顶（相对条顶） | 备注 |
|---|---|---|---|---|
| 1 | `ExecuteRandomize` 随机当前页 | `button_random` 30×30 | 50 → y=250 | 一直可见；见 §2.8 语义 |
| 2 | `ExecuteRandomizeAll` 随机全部 | `button_random_all` 30×30 | 50+40+8=98 → y=298 | `IsVisible="@AreAllTabsEnabled"` |
| 3 | `ExecuteReset` 重置当前页 | `button_reset` 30×30 | 146 → y=346 | 一直可见；原版会弹确认框 |
| 4 | `ExecuteResetAll` 重置全部 | `button_reset_all` 30×30 | 194 → y=394 | `IsVisible="@AreAllTabsEnabled"` |
| 5 | `ExecuteUndo` 撤销 | `button_undo` 30×30 | 242 → y=442 | `IsEnabled="@IsUndoEnabled"`，栈空时不可用（alpha .5） |
| 6 | `ExecuteRedo` 重做 | 同一 sprite 做水平+垂直翻转 | 290 → y=490 | `IsEnabled="@IsRedoEnabled"` |
| 7 | `ExecuteChangeClothing` 换装开关 | 内部 Toggle `ButtonWidget` 34×25，Brush=`FaceGen.Extension.Clothe.Button` | 338 → y=538 | 见下 |

- 每个按钮带 `HintWidget`（`HoverBegin/End` → `ExecuteBeginHint/ExecuteEndHint` → 通用 `HintTooltip`）。
- 换装按钮：`FaceGen.Extension.Clothe.Button` 有两层：Default 层 sprite `General\CharacterCreation\clothes_on`，Selected 层 sprite `clothes_off`，两层色值均为 `#DEA664FF`。默认显示 Default 层（衣服亮着 = 当前未穿/可点穿上？按原版 VM：初始 `IsDressed=false`，点击 `ExecuteChangeClothing` 在 `DressCharacterEntity()` / `UndressCharacterEntity()` 间切换，`IsDressed` 初始 false；选中态显示 `clothes_off`）。状态：Hovered 默认层 ColorFactor 2、Pressed 0.8、Selected 隐藏 Default 显示 Selected 且 1.35。音效上，按钮没有 Disabled 文案。
- POC 中除第 2、4 外始终显示；随机/重置/撤销/重做逻辑可用；衣服按钮初始显示亮色 `clothes_on`，点击切到 `clothes_off`。

### 2.4 各页签内部结构（所有控件的顺序）

通用部件（各页复用）：
- **FaceGenProperty 滑杆行**（FaceGenProperty.xml）：根 Widget `CoverChildren`、`IsEnabled=@IsEnabled`。左侧标签 `RichTextWidget` **固定宽 158**，`HorizontalAlignment=Right, MarginRight=400`，`VerticalAlignment=Center`，Brush `FaceGen.Property.Text`。右侧滑杆容器 `SliderParent` **367×42**，`HorizontalAlignment=Right, VerticalAlignment=Center`。POC 实测效果：标签右缘在页内 x≈173，滑杆区从 x≈206 到 573，标签与滑杆之间 33px 空隙；整行字号 20px。
- **FaceGenProperty 滑杆实体**：`SliderWidget` 338×42（`VerticalAlignment=Center, MarginBottom=15`，`Filler=Filler, Handle=SliderHandle`）；四个视觉子件（见 §2.6）。
- **FaceGenColorSelector**（色板）：`SelectorWidget`（`CoverChildren`，居中，容器 `ColorGrid`）；`NavigatableGridWidget ColorGrid`：`ColumnCount=12`，`DefaultCellWidth=45`，`DefaultCellHeight=45`；每项 `ColorButtonWidget` 44×44，左右各 1px margin，Brush `Creation.ColorCard`，颜色来自 `@StringItem`，`ButtonType=Radio`；子按钮 `StretchToParent`，Brush `Creation.ColorCard.Selection`。**没有文字标签的色板**（Body 页的 `Skin Color` 是单独 TextWidget；Hair/Taint 页色板无标题）。颜色个数 = 渐变点个数；自动按 12 列换行。
- **FaceGenGrid**（缩略图网格，Hair/Beard/Markings 共用）：`ListPanel HorizontalRightToLeft`：右侧 8px 滚动条 + 左侧 `ScrollablePanel`（`ClipRect` 内 `NavigatableGridWidget Grid`，`ColumnCount=5`，`DefaultCellWidth=DefaultCellHeight=112`，`CoverChildren`，水平居中；item `ButtonWidget` 104×104，Brush `FaceGen.Card`，ButtonType=Radio，子 `Widget StretchToParent` 四边 margin 2，`Sprite=@ImagePath`，`AlphaFactor=0.8`）。所以每张卡 104×104，内部 100×100 缩略图（与 atlas 里的 img 尺寸一致），5 列，行高 112。ClipRect 右下叠一条 576×57 滚动渐变（`character_creation_scroll_gradient`，`PositionXOffset=13`）；滚动条 8px。
- **滚动条通用规格**：`ScrollbarWidget` 固定宽 8，竖向 Stretch（顶/底 margin 15），右对齐；轨道内部 4px 宽 widget，`Sprite=BlankWhiteSquare_9`，Color `#5A4033FF`，AlphaFactor 0.2；手柄 `ImageWidget` 宽 8 高 10（被拉伸），Brush `FaceGen.Scrollbar.Handle` → `BlankWhiteSquare_9`，Color `#5e4424ff`（纯色，不是材质贴图）。POC 实测：Body 页手柄高 633px（可滚动内容超过视口时），x≈1878..1881，颜色 (94,68,36)。
- **滚动渐变**：`character_creation_scroll_gradient` 源 36×57，Prefab 拉伸为 576×57；顶部把同一贴图垂直翻转。另有底部全屏 60px 渐变（同贴图拉伸为 1920×60）。POC 用 `background-size:100% 100%` + CSS `scaleY(-1)`。

#### (0) Body / 体貌（FaceGenBody.xml，默认页）

自上而下：

1. 纵向列表 `VerticalList`（Stretch，宽铺满，CoverChildren，顶部对齐），最外层 `ScrollablePanel AutoHideScrollBars=true`（ClipRect）。
2. **性别 Gender**：`ListPanel` 居中，`MarginTop=25`，`IsVisible=@CanChangeGender`。文本 `@GenderLbl`（FaceGen.Property.Text；字符串 `Gender`）。下面 `GenderButtons` 行宽 260，水平 Spaced，`MarginTop=15`；两个 100×100 ButtonWidget（`ButtonType=Radio`，Brush=`FaceGen.Card`）：Male 内嵌 Image 65×89 居中，Brush `FaceGenMaleButtonBrush`（`gender_symbol_male`）；Female 内嵌 Image 65×89，Brush `FaceGenFemaleButtonBrush`（Y 偏移 +6）。卡片贴 100×100 槽位；贴图实际是 124×124 的 `facegen_card.png` 进行 10px 延伸九宫格（选中用 140×140 的 `facegen_card_selected.png` 延伸 17px；状态色因子 Default 1/Hovered 2/0.8/Selected 1.8，音效 checkbox）。
3. **Race 种族**（条件显示 `@CanChangeRace`）：标签 `@RaceLbl`，`MarginTop=35`；下拉 `Standard.DropdownWithHorizontalControl` Id `RaceSelection`（MarginTop 15）。标准角色创建 POC 未显示此项。
4. **Skin Color 肤色**：`ListPanel` 居中，`MarginTop=35`；标签 `@SkinColorLbl`（`Skin Color`）；下接 `FaceGenColorSelector ColorSelector`（DataSource `{SkinColorSelector}`，`MarginTop=15`）。数据：人类 24 色 → 12 列 × **2 行**（effective 与 vanilla 相同）。
5. **Voice 声线**：`NumericUpDownWidget`，固定 90×60，`PositionXOffset=5`，`MarginTop=60`；标签 `@Name`（`Voice`）在数字控件内 `YOffset=-40` 处居中；左箭头按钮 24×24 Brush `Creation.NumericLeftArrow`（`creation/switcher_arrow_left.png`，`MarginBottom=13`，Disable alpha）；中间文本容器 40×34 居中 `MarginBottom=15`，Sprite `switcher_9`（九宫格 → `General\CharacterCreation\switcher` 74×34，左/右/上/下延伸 6），包含 NumericText；右箭头 24×24 `Creation.NumericRightArrow`（同一贴图 `HorizontalFlip`）。`ShowOneAdded=true` → 显示值 = 内部索引+1。右侧 `VoiceTestButton` 48×48，`HorizontalAlignment=Right`，`PositionXOffset=-30`，`PositionYOffset=-61`，Brush `FaceGen.VoiceSample.Button`（`FaceGen\VoiceSampleButton` 48×48；状态 alpha：Default .8 / Hovered 1.1 / Pressed .6 / Disabled .5）。声线数量由 `GetVoiceTypeUsableForPlayerData` 动态决定，POC 演示 6 个。
6. **BodyProperties 滑杆组**：`NavigatableListPanel` DataSource `{BodyProperties}`，居中，`PositionXOffset=10`，`PositionYOffset=-128`（把列表上拉，使 Voice Pitch 紧贴声线行下方），`VerticalTopToBottom`。行模板不是共享的 FaceGenProperty.xml，而是内联模板（标签 + `SliderWidget ScrollBar` 338×42 + 同样四件），每行 `MarginBottom=15`。原版实际装配顺序（FaceGenVM 1860–1924）：**Voice Pitch:**（0..1）→ **Height:**（0..1；多人 0.25..0.75）→ **Age:**（3..128；多人 25..）→ **Weight:**（0..1）→ **Build:**（0..1）。POC 展示这 5 行。
7. 底部滚动渐变 576×57（右对齐、贴底）；右缘 8px VerticalScrollbar（见上）。

#### (1) Face / 面部（FaceGenFace.xml）

1. `ScrollablePanel` → `InnerList`（VerticalTopToBottom）；顶部/底部各一条 576×57 滚动渐变（顶部垂直翻转）。
2. **类型数字选择器**：`FaceTypes` 行居中，高 60，`MarginTop=25`；`RichText` 标签 `@Name`（来自 `FaceGenVM` 的 `FaceTypes` → **Skin Type**，1859? 实为 2058–2065 行）+ `NumericUpDownWidget` **145×60**：左箭头 29×32（`Creation.NumericLeftArrow`，MarginBottom 13）、文本容器 74×34（Sprite `switcher_9` 九宫格）、右箭头 29×32（`Creation.NumericRightArrow`）；`ShowOneAdded=true`。范围 `0..faceTextureNum-1`；POC 演示上限 9（显示 1..10）。
3. **FaceProperties 滑杆列表**：DataSource `{FaceProperties}`，居中，`MarginRight=10`，`MarginTop=10`，`MarginBottom=80`；每项模板 `<FaceGenProperty MarginTop="14"/>` → 行高 42 + 行距 14 = 56px 节距。POC 演示 11 行。
4. 右缘 8px VerticalScrollbar。

#### (2) Eyes / 眼睛（FaceGenEyes.xml）

与 Face 同骨架：顶部/底部渐变 → **EyebrowTypes** 数字选择器（`Eyebrow Type`，145×60，`ShowOneAdded`）→ **EyesProperties** 列表（FaceGenProperty MarginTop=14、MarginBottom=80、MarginRight=10）→ 滚动条。按 FaceGenVM 1916–1924，**Eye Color:**（眼睛颜色滑杆）在生成 deform 滑杆之后追加进 Eyes 页，因此排在列表末尾。POC 演示 Eyebrow 上限 7（显示 1..8）与 9 行（最后一行 `Eye Color:`）。

#### (3) Nose / 鼻子（FaceGenNose.xml）

最简单的一页：`InnerList`（`MarginTop=25`）→ **NoseProperties** 滑杆列表（FaceGenProperty MarginTop=14）→ 上下滚动渐变 → 右缘 8px 滚动条。**没有**数字选择器、色板或网格。POC 演示 10 行。

#### (4) Mouth / 嘴巴（FaceGenMouth.xml）

同 Face 骨架：顶部/底部渐变 → **TeethTypes** 数字选择器（`Teeth Type`，145×60，`ShowOneAdded`）→ **MouthProperties** 列表（FaceGenProperty MarginTop=14）→ 滚动条。POC 演示上限 4（显示 1..5）、8 行。

#### (5) Hair / 发型（FaceGenHair.xml）

无滚动列表，纵向 `ListPanel`：
1. `FaceGenColorSelector HairColor`（DataSource `{HairColorSelector}`，`MarginTop=10`），12 列色板。**无标题文字**。Human 发色：effective 32 色 → 12 列 × 3 行（12/12/8）；纯净 vanilla 24 色 → 2 行。
2. 分隔线 1：Widget 581×14 居中，Sprite `General\CharacterCreation\stone_divider`（源 581×14）。
3. `FaceGenGrid HairTypes`（DataSource `{HairTypes}`，`MarginRight=3`）：5 列 112px 格，104×104 `facegen_card` 卡片内 100×100 原版缩略图（`FaceGen\Hair\Female\img0..24` 共 25 张；`FaceGen\Hair\Male\img0..31` 共 32 张；按性别二选一）。
4. 分隔线 2：Widget 580×11 居中，Sprite `General\CharacterCreation\stone_divider_thin`（源 580×52；ExtendTop=19 / ExtendBottom=20 九宫格压成 11px 视觉）；在 POC 截图 y≈615 处可见细线。
5. `FaceGenGrid BeardTypes`（DataSource `{BeardTypes}`，`IsHidden=@IsFemale`）：同 5 列网格，`FaceGen\Beard\img0..44` 共 45 张；atlas 另有 `placeholder` 与 `img30_deprecated` 两个 sprite（未使用）。女性时隐藏（连同其占位）——POC 已实现。

每个网格自带独立 8px 滚动条与底部 576×57 滚动渐变 → Hair 页同时有发色板、两块网格；滚动是各网格各自滚动（截图里可以看到最右缘上下两条滚动条）。

#### (6) Taint / Markings / 战纹（FaceGenTaint.xml）

1. `FaceGenColorSelector TaintColor`（DataSource `{TattooColorSelector}`，`MarginTop=10`），12 列色板，无标题。effective 纹身色 20 → 2 行（12+8）；vanilla 12 → 1 行。
2. 分隔线：Widget 581×14，`stone_divider`。
3. `FaceGenGrid TaintSelector`（DataSource `{TaintTypes}`，`MarginRight=3`）：5 列网格，缩略图 `FaceGen\Tattoo\Female\img0..43` 共 44 张 / `FaceGen\Tattoo\Male\img0..40` 共 41 张，按性别切换；网格滚动条 + 底部渐变。

#### 底部按钮与反馈

- **Back**（Prefab 里点击 `ExecuteCancel`）：125×64，`Standard.BackButton` → 默认 `StdAssets\prev_button`（原图自带左箭头浮雕，125×64，无文字），Hovered → `StdAssets\prev_button_hover`；Pressed 用 hover 且 ColorFactor 0.7，Disabled 默认图 0.2；MarginRight=20。音效 panels/next。
- **Done**（`ExecuteDone`）：400×64，Brush `Popup.Done.Button.NineGrid`（继承 `Popup.Button.Base`）：Default 层 `StdAssets\Popup\done_button_9`（源 251×64，Left/Right 各 48px 延伸，中间 155px 拉宽到 400）；Hovered 层 `done_button_hover_9`（源 `StdAssets\Popup\done_button_hover` 251×64）；Pressed 用 hover 层 ColorFactor 0.8、HorizontalFlip=true；Selected 默认层 1.2；Disabled 0.5。MarginLeft=20。内部文字 `Done`（`@DoneBtnLbl`），TextWidget Brush `Popup.Button.Text`：Galahad，24px，居中，默认 `#F8E3BE`，glow `#000000`。音效 panels/next。
- 按钮组与文字均在 `Content` 内右侧。POC 的颜色：Done 为原版暗橄榄绿石质按钮拉宽 + 骨白字，Back 为原版带浮雕箭头的短按钮。
- 左下角没有单独按钮；底部是 60px 渐变压暗层。

### 2.5 原版调色板（真实数据，不是 POC 取样）

**来源**：`Modules\Native\ModuleData\skins.xml` → `<race id="human">` → 10 个 `<skin>`（man/woman、teenager、tween、child、toddler 男女）；所有 10 个 skin 的四组颜色渐变点完全一致。FaceGenVM `SetColorCodes()`（decompiled 1676–1696）调用 `MBBodyProperties.GetSkinColorGradientPoints` / `GetHairColorGradientPoints` / `GetTatooColorGradientPoints`，把每个 uint 点转成 `"#RRGGBBFF"` 字符串作为 `SelectorItemVM.StringItem`，再传给 `Creation.ColorCard` 的 `ColorToApply`。因此色块显示色就是这些 gradient point 的颜色，个数决定色板行数。

`original_palettes.json` 同时给出 `normalized`（原 XML 的 0..1 浮点）与 `hex`（每通道 `round(v*255)`；alpha 恒 FF；未做伽马变换）。下列为 **vanilla / effective 共有的原始值**：

**肤色 Skin Color — 24 色（原版/effective 相同，12 列 × 2 行）**

`#FFFFFF` `#E6CCB8` `#DEC2B2` `#C2A399` `#D9D1A6` `#C2B28C` `#AD9973` `#99855C` `#D1B273` `#B59661` `#997A4A` `#7D5E38` `#80664C` `#6E5440` `#5C4533` `#54402B` `#594036` `#4C362E` `#40261F` `#331F17` `#383329` `#2B2B26` `#211C17` `#17140A`

**发色 Hair Color — vanilla 24 色（12×2 行）**

`#E3E3B0` `#EBB56E` `#ADA673` `#BF874A` `#8C8A59` `#A16633` `#666640` `#91451F` `#4A4A2E` `#782B12` `#3D3D26` `#662108` `#29291A` `#261A12` `#242417` `#1F140F` `#1C1C14` `#1A120D` `#171712` `#140D0D` `#0D0F0F` `#08080A` `#0A0D0D` `#030409`

**发色 — 当前 mod 环境 effective 追加 8 色（index 24..31，总 32 → 3 行 12/12/8）**
`#FFFFFF` `#FF0303` `#03FF03` `#0303FF` `#FFFF03` `#03FFFF` `#542191` `#FF4266`
（`skins_effective.xml` 额外包含：白、纯红绿蓝黄青、紫、粉；不像原版美术色，应为 mod/调试注入。POC 截图按 effective 32 色渲染。）

**纹身/战纹色 Tattoo Color — vanilla 12 色（12×1 行）**

`#540000` `#800D00` `#A86600` `#A8A800` `#1A8000` `#668CA8` `#004C80` `#4C3399` `#CC4C66` `#FFFFFF` `#545454` `#0D0D0D`

**纹身/战纹色 — effective 追加 8 色（index 12..19，总 20 → 2 行 12/8）**
`#FF0303` `#03FF03` `#0303FF` `#FFFF03` `#03FFFF` `#FF03FF` `#FF4266` `#542191`

**眼珠色 Eye Color — 20 色（不显示为色板，是 Eyes 页的 Eye Color 滑杆，0..1 连续值；此处为渐变锚点）**

`#99B2CC` `#6B99E6` `#528099` `#334C66` `#0D1426` `#525969` `#FCFCFC` `#808066` `#669940` `#59804C` `#4F6626` `#0F260F` `#666626` `#8C421C` `#66401A` `#80330D` `#45240D` `#1C140D` `#0F0A08` `#050303`

**怎样得到色块**：`color_box.png` 本身是 53×53 的灰白蒙版（平均 RGB ≈ 233,233,233，中心白、边框暗），游戏用 `ColorToApply` 乘色。POC 用 `_poc/swatches/{skin,hairColor,taintColor}/swN.png` 预乘生成 76 张 44×44 色块（`_scratch/ui-faithful/make_poc_derived.py` 读取 `original_palettes.json` 生成）；集成到项目时可运行时用 CSS `mix-blend-mode`/Canvas 着色，或直接使用这些派生 PNG。真实数据的色块在 `poc_tab0_body/tab5_hair/tab6_markings` 截图中可见（例如肤色首块纯白、深肤色非常深；Hair 的纯红绿蓝等 additional 色）。

### 2.6 滑杆/色块/按钮的状态与视觉细节

- **FaceGen 实际使用的滑杆不是 `General\Slider`，而是 SPOptions 滑杆四件套**（都在 `ui_group1`，已提取到 `staging/slider/`）：
  - `SPGeneral\SPOptions\standart_slider_frame` 400×65（放大的石雕/暗金边框，居中）；
  - `standart_slider_canvas` 362×38（槽底，深色纹理）；
  - `standart_slider_fill` 345×35（金色有纹理的填充条）；
  - `standart_slider_knob` 38×64、`standart_slider_knob_hover` 38×64（竖直把手），Brush `SPOptions.Slider.Handle` 默认层 ExtendLeft 12/Top 14/Right 12/Bottom 12 → 有效绘制约 14×38；Hovered 用 hover 图；Pressed hover 层 ColorFactor 0.8。
  - 几何：滑杆 338×42；canvas 362×38 偏移 (−12,+2)；frame 400×65 偏移 (−31,−11.5)；fill clip 345×35 偏移 −3.5（顶部 +3.5）；把手中点位置 = 7 + p×324（p∈[0,1]），POC 中 `--p`，填充裁剪宽 = p×338。截图里可见暗金框、磨砂金填充、窄竖把手正确叠放。
  - **不要用旧 `FaceGen\property_slider_bed/fill/fill_glow/knob`（11×27）**——它们绑定在 `FaceGen.Property.Slider.Handle` 等旧 Brush 中，**不是 1.5.7 FaceGen Prefab 实际用的滑杆**；`General\Slider\slider*` 同样未用于 FaceGen（按“旧/非 FaceGen 用”另存于 manifest group `slider.general(not used by FaceGen)`，避免误用）。
- **缩略图卡 `FaceGen.Card`**：默认层 `facegen_card` 124×124 九宫格 Extend 10（平铺后 104×104）；选中层 `facegen_card_selected` 140×140 Extend 17（选中时隐藏默认层，只画选中层，ColorFactor 1.8）。Hover 默认层 2.0、Pressed .8、Disabled alpha .5；音效 checkbox。因为九宫格拉伸中心很宽，单张 124 图直接 `background-size:100% 100%` 拉到 104 会略糊；POC 为 CSS 直接压到 100 槽位（视觉在 1080p 可接受，见截图）。若项目做高保真，建议用 border-image / 多背景做九宫格。
- **类型数字选择器**：`switcher.png`（74×34）做文本底，箭头 29×32，数字字号 20、颜色 `#F4E1C4`；无边框输入，数字垂直居中。Voice 的数字是 40×34 容器 + 24×24 箭头。数字文本是严格居中，不随宽度自适应。
- **色块状态**（`Creation.ColorCard`）：默认 ColorFactor 1、AlphaFactor .8；Hovered 1.2/alpha 1；Pressed .8/alpha 1；Selected 1.0/alpha 1；Disabled alpha .5。选中框 `Creation.ColorCard.Selection`：`color_box_selection` 57×57，Extend L8 R7 T7 B8，仅 Selected 显示。POC 用 `opacity:.8`、`filter:brightness(1.16)`、选中时叠 57×57 选择框（位置 −8/−7/−7/−8）近似。
- **文字样式**：`FaceGen.Property.Text` / `FaceGen.Input.Text`：FiraSansExtraCondensed-Regular，20 / 18px，左或右对齐，色 `#F4E1C4`，outline 黑 0.01，glow 0。`Tooltip.Description.Text`：同字体 16px、左对齐，色 `#EED4A9CC`，TextAlphaFactor .8；`Tooltip.Text` 16px 居中 `#FAF4DE`。`Generic.Button.Text`：Fira 32px，默认 #FFF，hover #F3C697，pressed #B57F5C，selected #F3C697。`Stage.Title.Text`：Galahad 42px 居中 `#C6AC8D`。`Popup.Button.Text`：Galahad 24px `#F8E3BE`。
- **Tooltip 结构**（`HintTooltip.xml`）：`TooltipWidget`（Tooltip 层）→ 纵向 ListPanel → 底部/顶部 DimensionSyncWidget 各 12px 高、`tooltip_frame` 219×12、左右 Extend 4；中间 `Widget HintInnerPanel`（`CoverChildren`，Sprite `BlankWhiteSquare_9`，Color `#000000D9` 即 85% 黑）→ `RichTextWidget`（左右 margin 13、上下 2，Brush `Tooltip.Description.Text`，MaxWidth 200）。POC 的 tooltip 用 219×12 拉伸为 230px 宽，文本 16px，背景 `rgba(0,0,0,.85)`，与上述一致；悬停显示、移到无 data-hint 元素或滚动页面则隐藏。
- **扩展工具条按钮**：`FaceGen.Extension.Button` 只有一张 `character_creation_panel_extension_button.png`（54×40，带石质金色内框），状态靠 ColorFactor：Default 1 / Hovered 1.2 / Pressed .8 / Selected 2 / Disabled alpha .5。POC CSS `filter: brightness(...)` 近似；截图中关闭（未穿）衣服图标呈亮金色，底条按钮和图标排布与源一致。

### 2.7 数据如何驱动界面（对“全量选项”的关键）

- 滑杆不是硬编码在 Prefab XML 中：`FaceGenProperty.xml` 是模板，Body 的属性列表由 `FaceGenVM.Refresh` 在运行时装配（`BodyProperties`、`FaceProperties`、`EyesProperties`、`NoseProperties`、`MouthProperties` 五个 `MBBindingList<FaceGenPropertyVM>`）。`MBBodyProperties.GetFaceGenInstancesLength(race, gender, age)` 返回 deform 键数量，对每个 `i` 取 `GetDeformKeyData(i, race, gender, age)` 的 `DeformKeyData.Id / GroupId / KeyTimePoint`；`GroupId 0..6` 将该项分到 Body..Taint 页（`_tabProperties[(FaceGenTabs)deformKeyData.GroupId].Add(item)`，FaceGenVM 1800–1840）。**所以“全量选项”= 依据当前 race/gender/age 的 deform key 数据渲染全部 Group 内的项，而不是 POC 里的固定 43 行。**
- Body 的 Voice Pitch/Height/Age/Weight/Build 是代码里额外 Add 的（不是 deform 键），顺序固定（Voice Pitch → Height → Age → Weight → Build）；Age 等有可用性开关（`_isAgeAvailable/_isWeightAvailable/_isBuildAvailable`）。Eyes 的 Eye Color 也是额外 Add 并排最后。
- 类型选择器：`FaceTypes` 标签 `Skin Type`、值 `CurrentFaceTexture ∈ [0, faceTextureNum-1]`；`EyebrowTypes` 标签 `Eyebrow Type`；`TeethTypes` 标签 `Teeth Type`；上限来自 `MBBodyProperties.GetParamsMax`（`ref faceTextureNum, mouthTextureNum, eyebrowTextureNum`）。
- 网格：`BeardTypes` 遍历 `0..beardNum-1` 用 sprite `FaceGen\Beard\img{i}`；`HairTypes` 遍历 `0..hairNum-1`，sprite 路径按性别取 `FaceGen\Hair\Female\img{j}` 或 `...\Male\img{j}`；`TaintTypes` 遍历 `0..faceTattooNum-1` 取 `FaceGen\Tattoo\{gender}\img{k}`（FaceGenVM 2014–2044）。`_filter` 存在时只显示允许的索引（外加当前选中项）；POC 无文化过滤，展示全部已提取图。
- **颜色**：色板项数 = `GetSkinColorGradientPoints` / `GetHairColorGradientPoints` / `GetTatooColorGradientPoints(race, gender, age)` 返回的 uint 数；POC 使用 effective 数量（24/32/20）+ 真实色。Eye Color 是连续滑杆 0..1，作用于 20 个 eye gradient 锚点之间。

### 2.8 按钮行为（FaceGenVM 反编译核对）

| 操作 | 原版语义（已核对 FaceGenVM 2313–2560） | POC 实现程度 |
|---|---|---|
| 左条 #1 随机当前页 | `ExecuteRandomize`：先 `AddCommand()` 记录快照，再遍历当前 `Tab` 的 `_tabProperties[Tab]` 每项 `Randomize()`；再按页：Body 随机肤色（Voice 作为 Body 属性也被随机）；Face 随机 Skin Type；Eyes 随机 Eyebrow Type；Mouth 随机 Teeth Type；Hair 随机 Beard、Hair、HairColor；Taint 随机 TaintType、TattooColor。不改变性别/种族。无确认。 | ✅（使用 POC 演示可选集） |
| 左条 #2 随机全部 | `ExecuteRandomizeAll`：所有页属性和类型全部随机，Beard/Hair/Eyebrow/Teeth/Taint 各自随机，纹身按 `TattooZeroProbability` 有概率保持 0（无纹身），三组颜色随机；不改变性别/种族。无确认。 | ✅（无 TattooZeroProbability 的零概率逻辑） |
| 左条 #3 重置当前页 | `ExecuteReset`：**先弹确认 Inquiry**（“Are you sure want to reset changes done in this tab? Your changes will be lost.” + 是/否），确认后 `Reset()`：记录快照；恢复该页初始值（Body 还会恢复 gender/race/skin color/voice；Face/Eyes/Mouth 对应 type.Reset；Hair 恢复 hair/beard/color；Taint 恢复 tattoo/color；该页滑杆 `Reset()`）。 | ⚠️ 直接重置当前页（无确认弹窗） |
| 左条 #4 重置全部 | `ExecuteResetAll`：先弹确认（“Are you sure want to reset all properties? Your changes will be lost.”），确认后恢复所有初始值（含 gender/race/所有页）。 | ⚠️ 直接全部重置（无确认弹窗） |
| 左条 #5 撤销 | `ExecuteUndo`：弹出撤销栈顶的 `UndoRedoKey(Gender, Race, BodyProperties)`，把当前状态压入 redo 栈，`SetBodyProperties` 恢复；`IsUndoEnabled = _undoCommands.Count > 0`。 | ✅ 快照式，最多 80 步，含全部 POC 状态但不含种族 |
| 左条 #6 重做 | `ExecuteRedo`：从 redo 栈取回，互压 undo；`IsRedoEnabled = _redoCommands.Count > 0`。图标是 `button_undo` 水平+垂直翻转。 | ✅ |
| 左条 #7 服装 | `ExecuteChangeClothing`：`IsDressed` 取反，并调用 `DressCharacterEntity()` / `UndressCharacterEntity()`；只影响外观穿着，不是 FaceGen 参数。 | ✅ 仅切换图标与状态（无 3D 角色） |
| 试听声音 | 按钮命令调用 `MakeVoice()`（FaceGenVM 2310 附近）；POC 按钮只做 900ms 脉冲动效，不发声。 | ⚠️ 无声音 |
| 页签 | `OnTabClicked(index)` 设置 `Tab`；`PropertyTab.SelectedIndex = @Tab` 切页；每页绑定对应 `IsXxxEnabled`。 | ✅ 全部 7 页可切 |
| Hover 提示 | 各 HintWidget 的 `HoverBegin/HoverEnd` 调用 `ExecuteBeginHint/EndHint`，统一 `HintTooltip`。 | ⚠️ 简化 DOM tooltip，仅页签/左工具条/试听按钮有 |

---

## 3. 已提取素材清单（`staging/`）

- 全部 280 个 sprite 来自 4 张核心图集：`ui_facegen_1`（219 个：7 页签 21 + UI 件 9 + 缩略图 189）与 `ui_group1_1/2/3`（61 个：CharacterCreation 33 + SPOptions 滑杆 5 + common 8 + buttons 6 + tooltip 5 + 未用于 FaceGen 的 General Slider 4）。逐项可在 `staging/manifest.json` 按 `group/name/size/rect/file/sha256` 查阅。
- **`staging/facegen/tabs/`（21 PNG，86/86/84 像素级）**：`BodyBtn1..3`、`FaceBtn1..3`、`EyesBtn1..3`、`NoseBtn1..3`、`MouthBtn1..3`、`HairBtn1..3`、`TaintBtn1..3`。原文件名、sheet 坐标见 manifest；它们在 ui_facegen_1 中散布（例如 HairBtn1 @4000,408；TaintBtn1 @1807,544），不是简单规整网格。
- **`staging/facegen/ui/`（9 PNG）**：`gender_symbol_male.png` 141×195、`gender_symbol_female.png` 141×195、`VoiceSampleButton.png` 48×48、`property_slider_bed.png` 367×25、`property_slider_fill.png` 15×19、`property_slider_fill_glow.png` 78×17、`property_slider_knob.png` 11×27、`clothes_on.png` 34×25、`clothes_off.png` 34×25。（后两 + 色板 + 滑杆均为旧 Brush/非主用素材；gender/voice 为当前用。）注意 `ui_facegen` 里还有另一套 34×25 `clothes_on/off`（坐标不同）；FaceGen 扩展条用的是 **CharacterCreation** 的那套，不是 ui_facegen 这套。
- **`staging/facegen/thumbnails/`（189 PNG，均 100×100）**：
  - `hair_female/img0..24` 25 张、`hair_male/img0..31` 32 张；
  - `beard/img0..44` 45 张 + `placeholder.png` + `img30_deprecated.png`（atlas 有共 47，POC 用前 45 个编号图）；
  - `tattoo_female/img0..43` 44 张、`tattoo_male/img0..40` 41 张。
  - 原始 sprite 名（例）：`FaceGen\Hair\Female\img0`、`FaceGen\Beard\placeholder`、`FaceGen\Tattoo\Male\img40`。缩略图是灰白人脸+纹样/发型的原图，**未包含染发颜色**（游戏中发色在模型侧叠加，网格只显示灰白缩略图）。
- **`staging/charactercreation/`（33 PNG）**，FaceGen 直接用到/相关：
  - `character_creation_panel.png` 694×1080（sh1 868,1538）；`character_creation_panel_extension.png` 83×516（sh2 4009,4）；`character_creation_panel_extension_button.png` 54×40（sh2 997,3480）；
  - `facegen_card.png` 124×124（sh2 577,3685）；`facegen_card_selected.png` 140×140（sh2 3488,3368）；
  - `color_box.png` 53×53（sh2 2007,2382，灰度乘色蒙版）；`color_box_selection.png` 57×57（sh3 2800,659）；
  - `stone_divider.png` 581×14（sh2 240,1305）；`stone_divider_thin.png` 580×52（sh2 1036,2323）；
  - `button_random.png`、`button_random_all.png`、`button_reset.png`、`button_reset_all.png`、`button_undo.png` 均 30×30；
  - `clothes_on.png`、`clothes_off.png` 34×25（sh3 2587,1392 / 2545,1394）；
  - `switcher.png` 74×34；`switcher_arrow_left.png` 29×32；`character_creation_scroll_gradient.png` 36×57；`gender_symbol_male.png` 141×195、`gender_symbol_female.png` 141×195（CharacterCreation 版本，坐标与 ui_facegen 版不同）；
  - 其余为其它 CharacterCreation 界面资源（本 FaceGen POC 未用）：`button_reset` 等已列；`creation_progress_*`（canvas 467×6、fill 467×19、stone empty/full 59×59）、`culture_flag_small(_selection)` 163×349 / 181×315、`card_large_gender(_selected)` 207×293、`character_creation_background_gradient` 32×382、`focus_amount_frame` 63×33、`increasing_icon` 9×13、`name_input_area` 397×32 等。这证明 `ui_group1` 确实还承载其它 CC 界面，只有本报告 §2 列出的才是 FaceGen 活跃素材。
- **`staging/slider/`（SPOptions 滑杆 5 PNG）**：`standart_slider_canvas.png` 362×38；`standart_slider_fill.png` 345×35；`standart_slider_frame.png` 400×65；`standart_slider_knob.png` 38×64；`standart_slider_knob_hover.png` 38×64。
- **`staging/buttons/`（6 PNG）**：`done_button.png`、`done_button_hover.png`、`button_default.png`、`button_default_hover.png` 各 251×64；`prev_button.png`、`prev_button_hover.png` 各 125×64。Brush 的 NineGrid 语义：`done_button_9`/`done_button_hover_9` 左右各 48px 延伸；`prev_button` 非九宫格。Done 400×64 在 POC 里由 `_poc/done_button_400x64.png`（与 hover 版）预生成。
- **`staging/tooltip/`（5 PNG）**：`tooltip_frame.png` 219×12、`tooltip_frame_white.png` 215×7、`tooltip_title_base.png` 205×40、`tooltip_divider_simple.png` 205×8、`tooltip_divider_abovestats.png` 205×8。
- **`staging/common/`（8 PNG）**：`BlankWhiteSquare.png` 25×25（NineRegion 1/1/1/1）、`rounded_canvas.png` 40×40、`rounded_frame.png` 40×40、`rounded_frame_glow.png` 48×48、`rounded_frame_shadow.png` 40×40、`SquareWRoundedCorners.png` 39×39、`BlankWhiteCircle.png` 50×50、`BlankWhiteCircleOutlined.png` 58×58（这些在 `CharacterCreation.xml` 的 Culture 按钮等 Brush 中，且是 `*_9` 九宫格的 sprite part；FaceGen POC 只借用颜色/无直接用；供后续通用控件使用）。九宫格边距在 `_scratch/ui-faithful/nine_native.json`（3272 条 Native NineRegionSprite，已含 switcher_9=4 边 6、property_slider_bed_9=7、rounded_canvas_9=8 等）。
- **`staging/slider_general/`（4 PNG，明确未用于 FaceGen）**：`slider.png` 473×57、`slider_fill.png` 206×21、`slider_inner_canvas.png` 427×14、`slider_knob.png` 38×46。
- **`staging/_sheets/`（13 张完整图集，约 93.6 MB）**：`ui_facegen_1.png` 4096×1024（1.12MB）；`ui_group1_1.png` 4096×4096（14.07MB）、`ui_group1_2.png` 4096×4096（10.81MB）、`ui_group1_3.png` 4096×2048（3.08MB）；`ui_fonts_1..9.png`（52.46MB / 5.54MB / 2.14MB / 1.94MB / 0.54MB / 0.58MB / 0.56MB / 0.67MB / 0.10MB）。**ui_group1_1/2 原本不在 `_scratch/bannerlord-assets/official_ui_raw` 中**，本次从 `core_game.tpac` 新导出并 BC7/DXT5 解码为 PNG；`ui_group1_3`、`ui_facegen_1` 重新导出验证，`ui_facegen_1.png` 与旧 official_ui_raw 的解码图 sha 一致。
- **`staging/_source_xml/`（19 个）**：`Prefabs/FaceGen/` 12 个 + `Prefabs/Information/{Hint,HintTooltip}.xml` + 5 个 Brush（`FaceGen.xml` 15,813B、`CharacterCreation.xml` 24,821B、`Popup.xml` 9,601B、`Standard.xml` 18,328B、`Tooltip.xml` 9,151B）。可离线直接对照行号。
- **`staging/_poc/`（80 个派生图，仅供 POC）**：Done 400×64 两张；`swatches/skin/sw0..23.png`（24）、`swatches/hairColor/sw0..31.png`（32）、`swatches/taintColor/sw0..19.png`（20）；`clothes_on_tint.png`、`clothes_off_tint.png`。共 80 个。生成脚本 `_scratch/ui-faithful/make_poc_derived.py`。
- **`staging/fonts/FiraSansExtraCondensed-Regular-latin.woff2`**（23,980 B，OFL 替代字体，不是原版 UI 字体）。原版字体文件是 BMFont（`GUI\GauntletUI\Fonts\...` 仅 `.fnt/.bfnt`，另有 `ui_fonts_*` 图集）；未转成网页字体。
- **`staging/manifest.json`**：280 条；字段 `name/category/sheet/rect/file/group/size/sha256`；`manifest_index.json` 为按文件名索引。`_sheets/1.png` 等映射注意：manifest 的 `sheet` 编号为 ui_group1 sheet（1/2/3）；`ui_facegen_1` 条目统一记 `sheet:1, category:ui_facegen`，完整文件名在 `file` 字段。
- 未在 Native 或 SandBox 的 SpriteData 中找到的而实际是动态生成/代码色的资源：滚动条手柄/轨道（纯色）、类型/声线数字（文本 + switcher 九宫格）、按钮文本、tooltip 文本；均不是缺失，而是无对应贴图。`ui_facegen_2+`、FaceGen 独立字体 TTF、捏脸 3D 背景图、手柄图标、提示文本原文未提取/未找到。

---

## 4. 与原项目的差距（基于 `README.md`、`src/{main.ts,styles.css,ui/icons.ts}` 与 `docs/preview-main.png` 的静态核对；未改生产）

> 说明：本次为 UI 研究，未运行生产前端、未修改其代码。以下“现状”来自阅读项目文件与已有截图，属于可核对的差距清单。

| 维度 | 原版（本报告 §2） | 当前项目（我们看到的） | 判断 |
|---|---|---|---|
| 面板载体 | 右侧 694×1080 原版石质面板 `character_creation_panel.png`，贴屏幕右缘 | 自绘暗色渐变面板 `.atelier-panel`，宽 `clamp(460px,31vw,520px)`，约 440px@1440 | **P0**：缺原版面板，且宽度/内距比例不同 |
| 顶部/页面标题 | 原版只有 42px Galahad 标题，直接贴面板顶；下接 7 圆图标 | 自绘顶栏（卡拉迪亚工坊、方案库、导出角色卡、还原默认、自动保存）；面板内还有 `CHARACTER CUSTOMIZATION 01/08`、中文大标题、说明段落 | **P0/P2**：若要“尽量还原原版”，面板内这些说明/标题层级应移除或折叠到自绘工具栏；顶栏保留品牌可另行决定（原版无） |
| 页签 | 7 个 85×85 图标，45% 高约 90px 栏高；无中文文字标签 | 8 个圆形图标按钮 + 文字标签，第 8 个“换装”是自绘金色圈 + clothes 图标 | **P0**：应为 7 个 FaceGen 页签（Body/Face/Eyes/Nose/Mouth/Hair/Taint）；衣橱/换装移到别处或作为扩展条最后一项 |
| 扩展工具条 | 左侧石条 83×516，7 个 54×40 按钮：随机、随机全部、重置、重置全部、撤销、重做、换装；有 tooltip/禁用态 | 没看到该条；随机/重置变成内容区的 `.intro-actions .mini-btn`；没有全部随机/全部重置的并排位置 | **P0**：补回原始七键及其位置/顺序/状态；图标已有 |
| 滑杆 | SPOptions 400×65 框 + 362×38 canvas + 345×35 金填充 + 38×64 hover 手柄（画成 14×38） | `.slider-shell` 28px 高，28px 结构用 `slider-bed.webp`、`slider-knob.webp`（旧 FaceGen 素材），CSS 渐变轨道 | **P0**：换成 5 件 SPOptions 实拍素材；布局改为 158px 标签右对齐 + 367×42 滑杆区 + 56px 行距；否则“原版感”差距最大 |
| 颜色选择 | 12 列色板（45px 格、44×44 色块、color_box 乘色、selected 金框）；真实 24/32/20 色 | 肤色色块行 + 明度/饱和度滑杆（自定结构）；其他页色板是否完整待核 | **P0/P1**：按真实调色板 12 列布局；接入 `original_palettes.json`；无需自创连续滑杆，原版是离散色块 |
| 性别 | 100×100 原版 `facegen_card` 单选卡，中心 65×89 金色符号（无文字） | 两张自定义大矩形卡（男性/女性 + 文字 + 对勾） | **P1**：还原成小卡片 + 原版符号；删除文字/对勾 |
| 声线 | 90×60 NumericUpDown + 上下/左右箭头 + switch 底 + 右侧 48×48 试听按钮 | `.field` 行内自定义小按钮 + `voice-original.webp` 等 | **P1**：使用原版 24/29px 箭头、`switcher` 74×34 / 40×34 文本底、48×48 按钮 |
| 类型选择器 | Face/Eyes/Mouth 顶部居中 145×60（Skin Type / Eyebrow Type / Teeth Type） | 截图中未见；README 称 58 morphs 都在但布局自拟 | **P1**：补三类数字选择器；上限由数据层提供 |
| 发型/胡须/战纹 | 5 列图标缩略图网格（112 格、104 卡、100 图、2px 内缩、原版卡片选中/悬停），各自滚动；Hair 有发色板/细分隔/Beard，Taint 有纹身色板 | 截图/样式为 2 列文字卡片，且 README 说“原版眼睫毛图集没接入、隐去睫毛卡片”；hair/beard 是自定卡 | **P0**：改用 189 张原版 100×100 缩略图和 5 列网格；这一块对“全量选项”的观感影响最大 |
| 滚动 | 576×57 上下渐变、8px 滚动条（#5e4424 手柄 / 4px 半透明轨）、每网格独立滚动 | `.panel-scroll` 自定 7px 棕金渐变滚动条、无上下渐变 | **P1**：增加渐变压暗与正确滚动条尺寸/颜色 |
| 底部操作 | 原版 Back 125×64（自带箭头图）+ Done 400×64（原版九宫格），无其它按钮；右下 40/50 边距 | 自绘“还原本页”“保存当前方案”金色按钮 | **P1**：至少视觉上改为原版按钮；“保存/还原”语义可映射至 Done/Reset，但别在原位置再加新文字按钮 |
| Tooltip | 原版 `HintTooltip`（黑色 85% 内底 + 上下金色雕纹条 + Fira 16） | 自定 title/CSS 气泡（若有） | **P2**：用 tooltip_frame + 文本规格 |
| 字体 | FiraSansExtraCondensed 20/18、Galahad 42/24、Fira 16 | 项目用 Noto Serif SC Variable 自绘；未载入原版字形 | **P1**：见 §5 可落地字体方案（网页字体替代或从 `ui_fonts_*.png` 映射） |
| 其它自绘 | 原版无方案库、导出角色卡、自动保存、捏脸说明段落、顶栏、底左提示/全身半身面部切换 | 项目有（README 明确“面板底板、衣橱、方案库、字体和动效为自绘 Web 实现”） | **P2**：保留为产品外层功能；与“原版 FaceGen 面板”隔离，建议放在面板外或可折叠抽屉，不要挤进 694px 面板内部 |

---

## 5. 按优先级的落地建议（可直接复制/接入）

### P0 — 先换“骨架 + 主视觉”（投入小、观感提升最大）

1. **接入原版面板与几何常量**：把 `poc.css` 中 `.panel / .panel-title / .tab-bar / .pages / .extension-rail / .panel-actions` 的像素值（全部来自 Prefab，见 §2）迁入项目。参考系用 1920×1080 设计稿：`panel right:0; width:694px; height:1080px; background:url(character_creation_panel.png) 100% 100%/100% 100% no-repeat`。若项目布局是弹性/多分辨率，建议将右侧 `width: clamp(??)` 换成 `calc(694/1080 * 100vh)` 等比列，或按视口 `min(vw/1920, vh/1080)` 缩放整块。
2. **替换页签资产与行为**：7 个 85×85 的 Tab（顺序/图标见 §2.2），用 `*Btn1/2/3` 作为 idle/hover/selected；去掉文字标签和自绘选中环。把“衣橱/换装”从页签栏移出（原版换装在第 7 个扩展按钮）。
3. **补齐左扩展条**：83×516 背景 + 7 个 54×40 按钮，按 §2.3 的 MarginTop 排；随机/随机全部/重置/重置全部/撤销/重做/换装。项目已经有 random/undo/reset/clothes 的图标和业务逻辑，映射即可；`IsUndoEnabled/IsRedoEnabled` 直接控制禁用。
4. **替换滑杆全套**：引入 `slider/` 下的 400×65 frame、362×38 canvas、345×35 fill、38×64 knob（hover）。参考 `poc.css` `.fg-slider` 的叠放（frame −31,−11.5；canvas −12,+2；fill 宽 = p×338，裁剪 35px 高；把手 = 7 + p×324）。把行结构改为“158px 右对齐标签 + 33px 间距 + 367×42 滑杆区”，行节距 56px（行高 42 + margin-top 14；Body 行为 margin-bottom 15）。这是原版捏脸最核心的质感。
5. **发型/胡须/战纹网格重写**：5 列 × 112px、104×104 `facegen_card`（选中 `facegen_card_selected`）、2px 内缩的 100×100 原版缩略图（`staging/facegen/thumbnails/`），用原版 189 张图替换文字卡片；Hair 页顺序：发色板 → 粗分隔 581×14 → 发型网格 → 细分隔 580×11 → 胡须网格（女性隐藏）；Taint：纹身色板 → 粗分隔 → 战纹网格。滚动容器各自独立并加 576×57 渐变。

### P1 — 补齐所有参数控件与真实数据

6. **真实调色板**：读取 `original_palettes.json`。若要复现当前带 mod 游戏，用 `effective_with_mods` 的 24/32/20（32 发色与 20 纹身会有 8 个高饱和色，截图中可见）；若只做纯原版用 `vanilla` 的 24/24/12。色块用 12 列 45px 格（44px 色块 + 1px 边距），`color_box.png` 需乘色；可复用 `_poc/swatches/*` 或运行时 Canvas 着色。选中叠 `color_box_selection.png`，按 `Extend L8 R7 T7 B8` 定位。
7. **全部参数控件**：Body：性别 100×100 原版卡（65×89 符号）→ 肤色 24 色板 → 声线数字 90×60 + 试听 48×48 → 5 条滑杆（Voice Pitch / Height / Age / Weight / Build）。Face/Eyes/Mouth 顶部 145×60 数字选择器（Skin Type / Eyebrow Type / Teeth Type），Eyes 末尾 `Eye Color:`。Nose 没有类型选择器。把 POC 的演示行替换为 facegen-spec 提供的全量 deform-key 列表（`GroupId→页` 分组，保持运行时顺序）。
8. **色板/卡片的真实着色与状态**：用九宫格或多背景处理 `facegen_card`（Extend 10）和 `facegen_card_selected`（Extend 17），或接受 POC 的直接缩放；hover/selected 亮度按 §2.6 近似。Swatch 默认 opacity .8/hover 1.16/selected 1；格子点击区域 44×44；选中框别遮住点击事件。
9. **底部按钮与标题字体**：Back 125×64（原图）+ Done `_poc/done_button_400x64.png`（或其 hover 版）替换自绘金色按钮；标题若无法取得 Galahad 字体，可先用系统 Palatino/Georgia 衬线近似并保留原字号 42px、色 `#C6AC8D`；正文 Fira 20/18（POC 用 OFL FiraSansExtraCondensed Regular woff2，23,980B 可直接拷贝；该字体缺少中文字形，中文标签需用 Noto/YaHei 回退）。
10. **全量数据接入的注意事项**：当前网格 32/25 发、45 胡须、44/41 纹身是原版贴图上限；运行时还要按性别、race/culture filter 与 `GetParamsMax` 返回的数量截取（`current` 越界时保留）。纹身 `TattooZeroProbability` 的正态分布随机逻辑、数字选择器的 `ShowOneAdded`（显示值 +1）、Reset 的二次确认是容易漏的原版行为。

### P2 — 还原“原版操作感”与清理差异

11. **Tooltip**：用 `tooltip_frame.png` + 85% 黑底 + Fira 16 `#EED4A9CC`；给页签、工具条、试听按钮补 Hint（真实提示文案可从本地化继续提取，本报告只留了主标签/页签名）。 
12. **滚动细节**：上下 576×57 渐变压暗（顶部 scaleY(−1)）、8px 滚动条；右侧滚动条由内容区超出时出现；Hair/Taint 的每个网格独立滚动。
13. **产品外层功能隔离**：保留方案库/导出/自动保存等原有自绘功能，但建议降低侵入：不要挤占 694px 面板；面板内部的说明段落、章节序号、“随机本页/还原本页”小按钮、8 个页签的“换装”等都与原版结构冲突，建议移到顶栏/抽屉中或删除。 
14. **验证**：POC 截图在 1920×1080；接入项目后建议以 1920×1080、1440×900、2560×1440 各截一张对照。参考已拍 7 页：`staging/_preview/poc_tab0_body.png` … `poc_tab6_markings.png`。

### 可复制的关键片段

- 完整可运行参考：`research/ui/poc.html`（2.6KB）+ `poc.css`（约 18KB，所有像素规则）+ `poc.js`（约 30KB，交互与数据绑定）。三者相对路径依赖 `staging/`；复制到项目 `public/` 时保持 `staging/…` 目录结构或统一改前缀即可。POC 用到的生产可用位图 ≈ `staging/facegen/tabs`(21)+`charactercreation` 的 11 张+`slider/`(5)+`buttons/`(6)+`tooltip_frame`(1)+`facegen/ui` 的 gender(2)/voice(1)+缩略图(189)；其余为原版全景存档/未用素材。
- 九宫格参考：`facegen_card` 9-slice 四边 10；`facegen_card_selected` 17；Done 按钮左右 48；`switcher_9` 6；`property_slider_*_9` 7（旧，不用）；`BlankWhiteSquare_9` 1。完整数据在 `_scratch/ui-faithful/nine_native.json`。
- 滑杆叠放公式（POC CSS `.fg-slider`）：容器 338×42 位于 367×42 区；滑块把手 left = p×324 px，宽 14 高 38；填充裁切宽 = p×338 px；`p=value` 归一化到 [0,1]。
- POC 文件生成/再生成脚本：`_scratch/ui-faithful/make_poc_derived.py`（真实色板乘色、Done 九宫格、clothes 着色）；`_scratch/ui-faithful/extract_assets.py`（280 sprite 裁切 + manifest）；`_scratch/ui-faithful/extract_strings.py`（原文案表）。

---

## 6. 复现与验证记录

- 数据源解码：`ui_facegen_1` (BC7) 与 `ui_group1_1/2/3` (DXT5) 均已解码成全尺寸 PNG；`staging/_sheets/ui_facegen_1.png` 与旧 `official_ui_raw/ui_facegen_1.png` 像素/哈希一致（先前校验）；`ui_group1_1/2` 为本次新导出。
- POC 截图：用系统 Edge headless `--headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1920,1080 --virtual-time-budget=3000 --screenshot=... 'file:///…/poc.html?tab=N&clean=1'` 逐页拍摄。全部 7 页及 tooltip 态已人工查看：面板框/标题/7 页签/扩展条 7 按钮/各页控件/滚动条/Back+Done 正常；真实调色板已更新重拍（`poc_tab0_body.png`、`poc_tab5_hair.png`、`poc_tab6_markings.png` 为最终版）。`?tab=0&tooltip=1` 截图显示左起 Body 悬停提示贴在页签下。
- DOM 验证：`--dump-dom` 确认 Slider `role=slider`、`aria-valuenow`、色块 `role=radio`、滚动条手柄高度等（见 `_scratch/ui-faithful/dom_dump.html`）。
- 未验证/已知不足：POC 在 1920×1080 以外的窗口缩放未逐一截图；工具条 hover/disabled 的亮度是 CSS 近似；发色缩略图未按发色染色（原版网格缩略图本来就是灰白）；POC 中 POC helper 蓝色文字在默认（未带 `clean=1`）可见，属于研究说明，不是原版。

---

*报告完成时间：2026-12-17（本会话时区 Asia/Shanghai）。作者：子代理 ui-faithful。*
