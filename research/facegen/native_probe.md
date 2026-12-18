# 原生 512-bit 编解码 / DLL 桥接探测记录

> **历史记录 / 已过时结论**：本文件只记录“游戏外直接 ctypes 调 native DLL 不可行”的早期证据。2026-12-18 经 lead 授权，最终通过**游戏进程内托管探针**（`bridge/FaceGenOracle`，调用引擎初始化后的 `MBBodyProperties` API）成功恢复并逐位验证了完整 512-bit layout。当前实现与真值以 `REPORT.md §4–§5`、`spec.json.BodyProperties.nativeCodec`、`verify_oracle.mts` 为准；下文“不能调用/需要 Mod”的结论仅指从游戏外直接调用。

目标：不改生产代码，先判断能否用 `ctypes`/P/Invoke 直接调用 `TaleWorlds.Native.dll` 里的 `MBBodyProperties::GetParamsFromKey` 等，把完整 54-morph ↔ 128hex 做出来。结论：**不能直接调用；需要引擎运行时的 managed 回调表（或游戏内 Mod/服务）**。以下是可复现证据。

## 1. 托管入口全部只是 P/Invoke 包装

[TaleWorlds.MountAndBlade.MBBodyProperties.decompiled.cs](../../../_scratch/facegen-research/decompiled/TaleWorlds.MountAndBlade.MBBodyProperties.decompiled.cs)（位于 `_scratch/facegen-research/decompiled`，由游戏 `bin/Win64_Shipping_Client/TaleWorlds.MountAndBlade.dll` 用 ilspycmd 反编译；本目录不复制游戏程序集）：

- `:22-24` `GetParamsFromKey(ref FaceGenerationParams, BodyProperties, bool earsAreHidden, bool mouthHidden)` → `MBAPI.IMBFaceGen.GetParamsFromKey(...)`
- `:37-39` `ProduceNumericKeyWithParams(...)` → `MBAPI.IMBFaceGen.ProduceNumericKeyWithParams(...)`
- `:47-49` `ProduceNumericKeyWithDefaultValues(...)`、`:71-73` `EnforceConstraints(...)` 同理。没有任何托管算法体。

`MBAPI.IMBFaceGen` 的实现是 `ManagedCallbacks.ScriptingInterfaceOfIMBFaceGen`（[反编译文件](../../../_scratch/facegen-research/decompiled/ManagedCallbacks.ScriptingInterfaceOfIMBFaceGen.decompiled.cs)）：

- `:147-197` 26 个 `public static ...Delegate call_*Delegate` 字段；
- `:276-279` `GetParamsFromKey` 只调用 `call_GetParamsFromKeyDelegate(...)`；`:395-398` `ProduceNumericKeyWithParams` 调 `call_ProduceNumericKeyWithParamsDelegate(...)`；
- 委托原型 `:68`：`void (ref FaceGenerationParams, ref BodyProperties, bool earsAreHidden, bool mouthHidden)`，`StdCall`。
- 谁填这些字段：[ScriptingInterfaceObjects.decompiled.cs](../../../_scratch/facegen-research/decompiled/ManagedCallbacks.ScriptingInterfaceObjects.decompiled.cs) `:818` `SetFunctionPointer(int id, IntPtr pointer)` 里每个 id `Marshal.GetDelegateForFunctionPointer(...)`；facegen 的 id 为 `enm_IMono_MBFaceGen_*` 391..425（`:401-425`，`get_params_from_key = 401`、`produce_numeric_key_with_params` 在 425 附近，按枚举顺序）。这些函数指针由 **native 在初始化时**通过 managed `TaleWorlds.DotNet.Managed.EngineApiMethodInterfaceInitializer(int id, IntPtr pointer)` 送回（[TaleWorlds.DotNet.decompiled.cs](../../../_scratch/facegen-research/decompiled/dotnet/TaleWorlds.DotNet.decompiled.cs) `:1631-1648`，`FillEngineApiPointers` 随后对每个 id 调 `_callbackManager.SetFunctionPointer`）。
- 非游戏进程里没有这些 `IntPtr`；`call_*Delegate` 是 `null`。没有 `SetFunctionPointer` 的公开 native 入口。

## 2. native DLL 没有这些导出符号

用 `scripts/probe_exports.py`（pefile）读取 `bin/Win64_Shipping_Client/TaleWorlds.Native.dll`（14,219,104 字节，ImageBase 0x180000000）：导出表 **36 项**，除 26 个 NVIDIA NGX 函数外仅有：

```
27 WotsMain 0x286e0
28 WotsMainNative 0x28730
29 WotsMainNativeCoreCLR 0x28780
30 WotsMainNativeSDLL 0x26720
31 WotsMainSDLL 0x26710
32 create_game_application 0x564160
33 get_ftdn_managed_interface 0x73fb60
34 pass_controller_methods 0x73f020
35 pass_managed_initialize_method_pointer 0x73f030
36 pass_managed_library_callback_method_pointers 0x73f000
```

`MBBodyProperties::GetParamsFromKey` / `ProduceNumericKeyWithParams` / `get_params_from_key` 都**不是导出名**，`ctypes.CDLL` 取属性失败。不要尝试 `GetProcAddress` 或按导出的 ordinal 猜：native 内部 C++ 符号已剥离，导出表里没有 FaceGen 入口。

`scripts/probe_ctypes_native.py`（在本机 Python 3.x 真实执行）输出：

```
LoadLibrary OK
absent export: MBBodyProperties::GetParamsFromKey
absent export: MBBodyProperties::ProduceNumericKeyWithParams
absent export: get_params_from_key
absent export: produce_numeric_key_with_params
get_ftdn_managed_interface() without engine init -> 0x0
```

`get_ftdn_managed_interface` 的反汇编（`scripts/disasm_native.py 73fb60 73fc80`）只有：

```
0073fb60: mov rax, qword ptr [rip + 0x66c571]   ; 全局指针，未初始化时为 0
0073fb67: ret
```

`pass_managed_initialize_method_pointer` (`73f030: mov [rip+0x66d091], rcx; ret`)、`pass_controller_methods` (`73f020: mov [rip+0x66d0a9], rcx; ret`) 只是保存托管回调的全局指针；`pass_managed_library_callback_method_pointers` (`73f000`) 跳到 `[global->vtable+0x40]`，依赖已初始化的全局对象。也就是说这些导出是给 CLR 宿主启动器用的，不是 FaceGen codec API。`WotsMainNative*`/`create_game_application` 是整款游戏启动与消息循环入口，不能当作无状态 codec 调用。

## 3. 静态反汇编补齐 512-bit 映射：未完成，不建议继续盲扫

- `TaleWorlds.Native.dll` 有约 10.6 MB `.text`，符号剥离，只有 RTTI/注册名字符串（含 `Face_generation_params`、deform key 名字等）；没有本地 PDB 路径（早先扫描的 RSDS 命中是代码数据巧合）。没有公开 C API 或结构体布局可用来定位函数。
- `scripts/scan_ids.py` 扫描了枚举值 391/401/414/425 的 dword 出现：401 出现 61 次、414 52 次、425 64 次，均在指令立即数/数据中且不连续，没有找到可直接确认的 `{id, function_ptr}` 表；即使找到地址，目标函数还会读取全局 skin/资源状态，未初始化引擎时直接调用没有可用前提。
- 公开资料（TAOM 文档片段、中文论坛）也印证：托管侧只解码身高（`BodyProperties.cs:194-195`），其余位在 native。TAOM 文档仅给出少数位归属线索（例如纹身设计在 KeyPart1 bits 24..29、颜色 bits 18..23，来源 `FUN_18057b4e0`，v1.5.6；`spec.json` 的 `BodyProperties.secondaryNativeBitClaims` 已记为未经验证的线索，不是本机验证结果）。

## 4. 继续做完整 codec 的可行路线（需引擎，不是纯静态）

1. **游戏内 Mod / 开发者扩展桥（推荐）**：在 `Modules` 下自写一个最小 SubModule 或利用已有 Mod 的 C# 执行入口，引用游戏 `TaleWorlds.MountAndBlade.dll`，调用
   - 解码：`MBBodyProperties.GetParamsFromKey(ref FaceGenerationParams.Create(), bodyProperties, false, false)` → 读 `KeyWeights[0..62]`、`CurrentHair/Beard/Tattoo/...`、颜色 offset 等；写回 JSON。
   - 编码：构造 `FaceGenerationParams`（`Create()` 后设置各字段或用解码结果改单项），`MBBodyProperties.ProduceNumericKeyWithParams(params, false, false, ref bodyProperties)` → `bodyProperties.ToString()`。按 TAOM 文档提醒：**先设 age，再按 race/gender/age 取键布局**；`ProduceNumericKeyWithParams` 只产静态 key，要自己附 `age/weight/build` 动态属性；`params.CurrentRace/CurrentGender` 等字段必须与目标 skin 一致。
   - 把它做成文件/本地端口调用的小型 CLI 服务，让现有 TS 前端通过本地服务或离线预生成表使用。该路线受本任务“只写 research/facegen 与 _scratch、不改 Modules”约束，**没有实际安装/运行**，不能声称已验证。
2. **运行时观察/差分自动恢复映射**：在游戏内对同一角色逐项改滑块（如用 C# Mod 改 `KeyWeights[i]` 后 `ProduceNumericKeyWithParams`）并抓前后 key，按位 diff 可反推每键位宽/位置；或用反汇编调试器对 `get_params_from_key` 下断。需要实际运行游戏与调试权限，本轮未做。
3. **只修改动态字段/身高**：本目录 codec 已可对真实 key 无损搬运动态字段；如果只允许用户改年龄/体重/身材/身高，可把原 key 的 static 部分不变，仅改 key 内 height bits（已验证）或动态 XML 属性。**不要拿自绘的 54 值重新打包成 key**——那一半未知，乱写会破坏脸。

## 5. 下一步对主 Agent 的建议

- 前端要兑现“真实脸码”至少需要路线 1（游戏内桥）才能导入/导出任意真实角色的完整脸型；若无法加 Mod，则应明确降级：可解析并原样存取真实 key、显示/改写动态属性和身高，但 54 个原生 morph 编辑仍无法从 key 还原（当前数据仅能给 UI 用原生键名/范围/资产全量展示；新角色若要写 key 需游戏自行生成）。
- 先把 [spec.json](./spec.json) 作为真源：替换现有 58 morph 的选项集合、页签、标签、每 skin 可选资产与颜色索引。旧 58 项数据与新 65 键并集的对账见 [REPORT.md](./REPORT.md) 的“与 58 的关系”。
- 若主 Agent 能获得在游戏目录安装 Mod/运行游戏的许可与自动化手段，可用上面 API 先跑 2-3 个角色（成年男女、儿童）抓 `KeyWeights[0..62]` 与 key 作为黄金向量，再升级 codec；本目录的 `vectors.json` 可直接追加这些向量。
