import './v4/hud.css';
import './ui/native/native-facegen.css';
import './ui/wardrobe/native-wardrobe.css';
import './v4/main.css';
import './v4/packs.css';

import * as THREE from 'three';
import { Stage, type CameraView } from './core/stage';
import { V4MaterialLibrary, V4_DEFAULT_APPEARANCE } from './core/v4/pbrMaterials';
import { CharacterV4 } from './core/v4/character';
import {
  buildOutfitCatalog,
  NATIVE_ARMOR_SLOTS,
  type V4RawCatalog,
  type V4RawModelsManifest,
  type OutfitCatalog,
  type OutfitItem,
  type NativeArmorSlot,
  type StarterOutfit,
} from './core/v4/outfitCatalog';
import { encodeFaceGenCode, FACE_GEN_DEFORM_COUNT } from './core/bodyProperties';
import { renderNativeFacegen, type NativeFacegenInstance, type NfgChangePayload } from './ui/native/native-facegen.js';
import {
  createNativeFacegenAdapter,
  type NativeDataV4Adapter,
  type NativeTabsV4Data,
  type SkinId,
} from './ui/native/nativeDataV4.js';
import { mountNativeWardrobe, type NativeWardrobeApi } from './ui/wardrobe/native-wardrobe.js';
import {
  loadRuntimePackages,
  type PackProbe,
  type RuntimePackages,
} from './core/v4/runtimePackages';

const STORE_KEY = 'calradia-wardrobe-v4-character';
const APP_MAJOR = '4';
const assetUrl = (relative: string): string => new URL(relative, document.baseURI).href;
const V4_BASE = assetUrl('./assets/v4/');
const PACK_BASE = assetUrl('./packs/');
const UI_BASE = assetUrl('./assets/ui/native/');
const MOD_UI_BASE = assetUrl('./assets/ui/');
const HDR_URL = assetUrl('./assets/env/studio_wardrobe.hdr');
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

interface PersistedV4 {
  v: 4;
  skinId: SkinId;
  values: Record<string, number | string>;
  outfit: Record<NativeArmorSlot, string | null>;
  name: string;
  sim?: string;
  wardrobeOpen?: boolean;
}

interface Snapshot {
  skinId: SkinId;
  values: Record<string, number | string>;
  outfit: Record<NativeArmorSlot, string | null>;
  name: string;
  sim?: string;
}

interface FacegenDataFile extends NativeTabsV4Data {
  skins?: unknown;
}

let rawCatalog: V4RawCatalog;
let rawModels: V4RawModelsManifest;
let nativeData: FacegenDataFile;
let adapter: NativeDataV4Adapter;
let outfitCatalogData: OutfitCatalog;
let materials: V4MaterialLibrary;
let character: CharacterV4;
let stage: Stage;
let facegen: NativeFacegenInstance;
let wardrobe: NativeWardrobeApi | undefined;

let role: SkinId = 'woman';
let values: Record<string, number | string> = {};
let outfit: Record<NativeArmorSlot, string | null> = emptyOutfit();
let charName = '艾莉娅';
let activeTab = 0;
let dressed = true;
let wardrobeOpen = false;
let preWardrobeView: CameraView | null = null;
let simMode: 'pbr' | 'classic' = 'pbr';
let runtimePackages: RuntimePackages | null = null;
let equipmentEnabled = false;

const pastSnapshots: Snapshot[] = [];
const futureSnapshots: Snapshot[] = [];
let historyCoalesce = { key: '', at: 0 };
let lastChangeSource = '';

let lastExport: { image: string; json: string; filenameBase: string } | null = null;
let resolveBoot!: () => void;
let noticeSeen = new Set<string>();

function emptyOutfit(): Record<NativeArmorSlot, string | null> {
  return { head: null, cape: null, body: null, hands: null, legs: null };
}
function skinLabel(id: SkinId): string { return id === 'woman' ? '女性' : '男性'; }
function profileOf(id: SkinId) { return adapter.profiles[id]; }
function htmlEsc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}
function cssUrl(url: string): string {
  return `url("${url.replace(/"/g, '%22')}")`;
}
function applyAssetCssVars() {
  const root = document.documentElement.style;
  root.setProperty('--v4-panel-art', cssUrl(new URL('panel/character_creation_panel.png', UI_BASE).href));
  root.setProperty('--v4-mod-gallery', cssUrl(new URL('mod-amazonian-gallery.webp', MOD_UI_BASE).href));
  root.setProperty('--v4-mod-oval', cssUrl(new URL('mod-amazonian-oval.webp', MOD_UI_BASE).href));
}
function hasEquipment(): boolean {
  return equipmentEnabled && !!outfitCatalogData && outfitCatalogData.items.length > 0;
}
function setLoading(stageText: string, pct: number) {
  const box = document.getElementById('v4-loading');
  if (!box) return;
  const txt = document.getElementById('v4-loading-text');
  const bar = document.getElementById('v4-loading-bar');
  if (txt) txt.textContent = stageText;
  if (bar) (bar as HTMLElement).style.width = `${clamp(pct, 0, 100)}%`;
}

async function tryLoadDirectAssets(): Promise<RuntimePackages | null> {
  try {
    const get = async (name: string) => {
      const res = await fetch(`${V4_BASE}${name}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      return res.json();
    };
    const [catalog, models, textures, nativeTabs, facegenSpec] = await Promise.all([
      get('catalog.json'), get('models.json'), get('textures_v4.json'), get('native_tabs.json'), get('facegen-spec.json'),
    ]);
    if (!Array.isArray(catalog?.armor) || catalog.armor.length === 0) return null;
    const appearance: PackProbe = {
      kind: 'appearance', status: 'installed', installed: true, manifest: null,
      message: '直读 public/assets/v4 完整资产（开发目录，未使用资源包）',
    };
    const equipment: PackProbe = {
      kind: 'equipment', status: 'installed', installed: true, manifest: null,
      message: '直读 public/assets/v4 完整资产（开发目录，未使用资源包）',
    };
    return {
      mode: 'full', appearanceInstalled: true, equipmentInstalled: true, managedByPacks: false,
      appearance, equipment, catalog, models, textures, nativeTabs, facegenSpec,
      equipmentData: null, issues: [],
    };
  } catch {
    return null;
  }
}

function packProbeCard(kind: 'appearance' | 'equipment', probe: PackProbe | undefined, expectedZip: string, expectedSize: string): string {
  const installed = probe?.status === 'installed';
  const label = kind === 'appearance' ? '捏脸包' : '装备包';
  const badge = kind === 'appearance' ? '必需' : '可选';
  const desc = kind === 'appearance'
    ? '原版＋Mod 真实头/身/手/脚、眉毛睫毛胡须发型、63 项脸部形变、原版 7 页捏脸控件与 PBR 环境。'
    : '全部 1,300 条护甲定义的六槽衣橱、18 套搭配预设与角色卡换装；不装它也能完整捏脸。';
  const details = kind === 'appearance'
    ? (probe?.manifest?.summary ? `${String(probe.manifest.summary.models ?? '')} 个模型 · ${String(probe.manifest.summary.textures ?? '')} 张贴图 · ${String(probe.manifest.summary.uiFiles ?? '')} 个原生界面文件` : '约 12 万条原版捏脸参数选项')
    : (probe?.manifest?.summary ? `${String(probe.manifest.summary.armor ?? '')} 条护甲 · ${String(probe.manifest.summary.models ?? '')} 个模型 · ${String(probe.manifest.summary.textures ?? '')} 张贴图` : '1300 条护甲 / 781 个模型 / 1459 张贴图');
  const bad = probe?.status === 'invalid' || probe?.status === 'unreachable';
  const status = installed ? '已安装' : bad ? (probe?.status === 'invalid' ? '需重新安装' : '读取失败') : (kind === 'appearance' ? '未安装 · 必需' : '未安装 · 可选');
  return `<article class="v4-gate-pack ${installed ? 'is-ok' : bad ? 'is-bad' : 'is-missing'}">
    <div class="v4-gate-pack-head"><b>${label}</b><span class="v4-gate-required">${badge}</span><em>${status}</em></div>
    <p>${desc}</p>
    <small>${htmlEsc(details)}</small>
    ${probe?.message ? `<p class="v4-gate-pack-msg">${htmlEsc(probe.message)}</p>` : ''}
    ${!installed && !bad ? `<small class="v4-gate-zip">${htmlEsc(expectedZip)} · ${expectedSize}</small>` : ''}
  </article>`;
}

function showPackGate(state: RuntimePackages) {
  const loading = document.getElementById('v4-loading');
  if (!loading) return;
  loading.hidden = false;
  loading.removeAttribute('style');
  loading.classList.remove('is-done', 'is-error');
  loading.classList.add('is-pack-gate');
  const card = loading.querySelector<HTMLElement>('.v4-loading-card');
  if (!card) return;
  const hasBrokenAppearance = state.managedByPacks && state.appearance.status !== 'missing';
  const issues = state.issues.length
    ? `<div class="v4-gate-issues"><b>检测详情</b>${state.issues.map((issue) => `<p>${htmlEsc(issue)}</p>`).join('')}</div>`
    : '';
  card.innerHTML = `<div class="v4-gate">
    <span class="v4-loading-crest">⚔</span>
    <p class="v4-loading-kicker">CALRADIA ATELIER · RESOURCE PACKS</p>
    <h1>${hasBrokenAppearance ? '捏脸资源包需要处理' : '先安装捏脸资源包'}</h1>
    <p class="v4-gate-lead">网页代码已就绪，但本地还没有必需的“捏脸包”。<br>安装后无需启动游戏，直接在浏览器里捏脸与换装。</p>
    <div class="v4-gate-packs">
      ${packProbeCard('appearance', state.appearance, 'calradia-atelier-appearance-4.0.0.zip', '约 88 MB：解压即可捏脸；装了两包就是完整版')}
      ${packProbeCard('equipment', state.equipment, 'calradia-atelier-equipment-4.0.0.zip', '约 1.18 GB：解压后解锁全量换装')}
    </div>
    ${issues}
    <div class="v4-gate-steps">
      <b>三步启用</b>
      <ol>
        <li>先安装前端依赖（仅首次）：<code>npm install</code>。</li>
        <li><strong>自动安装（推荐）：</strong>把两个 ZIP 留在 <code>release/</code>（或本目录），运行 <code>npm run packs:install</code>；或手动把 ZIP 解压到项目根目录（压缩包里已带 <code>public/…</code> 路径）。</li>
        <li>运行 <code>npm start</code>；若服务已在运行，点下方按钮或刷新本页。也可运行 <code>npm run packs:verify</code> 校验文件完整性。</li>
      </ol>
    </div>
    <div class="v4-gate-actions">
      <button type="button" class="v4-btn v4-btn--gold" id="v4-pack-retry">重新检测</button>
      <span>检测位置：<code>${htmlEsc(PACK_BASE)}appearance.json</code></span>
    </div>
    <p class="v4-gate-foot">纯前端使用：电脑上只需要 Node.js 与浏览器。<br>资源解压后约 1.5 GB；首次打开请等贴图加载完成。</p>
  </div>`;
  card.querySelector<HTMLButtonElement>('#v4-pack-retry')?.addEventListener('click', () => location.reload());
  document.documentElement.dataset.ready = 'pack-gate';
  document.documentElement.dataset.packMode = state.mode;
  (window as any).__atelierV4 = { packages: state, gate: true };
  console.info('[Calradia V4] waiting for resource packs', state.issues);
}

function defaultMorphValue(skinId: SkinId): number {
  // 0 is the unchanged base head (best for the modded female head); the male
  // base head looks gaunt at 0, so start him at the balanced native midpoint.
  return skinId === 'man' ? 0.5 : 0;
}
function applyGenderMorphBaseline(skinId: SkinId, vals: Record<string, number | string>): Record<string, number | string> {
  const base = defaultMorphValue(skinId);
  for (const [id, c] of Object.entries(adapter.controlIndex(skinId))) {
    if (c.morphKey) vals[id] = base;
  }
  return vals;
}
function defaultName(skinId: SkinId): string {
  return skinId === 'woman' ? '艾莉娅' : '马库斯';
}

function freshValues(skinId: SkinId): Record<string, number | string> {
  const base = adapter.defaults(skinId) as Record<string, number | string>;
  Object.assign(base, {
    gender: skinId === 'woman' ? 1 : 0,
    skinColor: 1,
    hairColor: 1,
    voice: skinId === 'woman' ? 2 : 1,
    voicePitch: skinId === 'woman' ? 0.58 : 0.38,
    height: skinId === 'woman' ? 0.52 : 0.58,
    weight: skinId === 'woman' ? 0.42 : 0.48,
    build: skinId === 'woman' ? 0.42 : 0.50,
    age: 24,
    skinType: 0,
    hairType: 1,
    eyebrowType: 0,
    beardType: 0,
    eyeColor: 0,
    tattooType: 0,
    tattooColor: 0,
    teethType: 0,
  });
  applyGenderMorphBaseline(skinId, base);
  return adapter.normalizeValues(skinId, base);
}

function freshSnapshot(skinId: SkinId = role): Snapshot {
  return {
    skinId,
    values: freshValues(skinId),
    outfit: emptyOutfit(),
    name: defaultName(skinId),
    sim: undefined,
  };
}

function snapshot(): Snapshot {
  return { skinId: role, values: copy(values), outfit: copy(outfit), name: charName, sim: simMode };
}
function applySnapshot(s: Snapshot) {
  role = s.skinId;
  values = adapter.normalizeValues(role, copy(s.values));
  outfit = { ...emptyOutfit(), ...copy(s.outfit) };
  charName = s.name || defaultName(role);
  simMode = s.sim === 'classic' ? 'classic' : 'pbr';
}
function persist() {
  try {
    const data: PersistedV4 = { v: 4, ...snapshot(), wardrobeOpen: false };
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch { /* private mode */ }
}
function readSaved(): PersistedV4 | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedV4>;
    if (parsed?.v !== 4 || (parsed.skinId !== 'man' && parsed.skinId !== 'woman')) return null;
    return parsed as PersistedV4;
  } catch { return null; }
}

function pushHistory(coalesceKey = '') {
  const now = performance.now();
  if (coalesceKey && historyCoalesce.key === coalesceKey && now - historyCoalesce.at < 380) {
    historyCoalesce.at = now;
  } else {
    pastSnapshots.push(snapshot());
    if (pastSnapshots.length > 60) pastSnapshots.shift();
    historyCoalesce = { key: coalesceKey, at: now };
  }
  futureSnapshots.length = 0;
  updateHistoryButtons();
}

function updateHistoryButtons() {
  facegen?.setHistory({ canUndo: pastSnapshots.length > 0, canRedo: futureSnapshots.length > 0 });
}

function refreshUI() {
  if (!facegen) return;
  document.documentElement.dataset.activeTab = adapter.tabs(role)[activeTab]?.id
    || (activeTab === 0 ? 'body' : String(activeTab));
  facegen.render({
    tab: activeTab,
    values: { ...values, gender: role === 'woman' ? 1 : 0 },
    dressed,
  });
  updateHistoryButtons();
  const hood = document.getElementById('v4-hood');
  hood?.classList.toggle('is-on', wardrobeOpen);
  if (hood) {
    (hood as HTMLButtonElement).disabled = !hasEquipment();
    hood.title = hasEquipment() ? '打开六槽衣橱' : '安装装备包后解锁换装';
  }
  wardrobe?.update({ equipped: equippedSet() });
  const st = document.getElementById('v4-status-text');
  if (st) st.textContent = hasEquipment() ? outfitSummary() : '纯捏脸模式 · 捏脸包已就绪';
  const badge = document.getElementById('v4-stage-badge');
  if (badge) badge.textContent = `${skinLabel(role)} · ${Math.round(heightCm(values.height))} cm · ${outfitSummary()}`;
  const brandSub = document.getElementById('v4-brand-sub');
  if (brandSub) brandSub.textContent = `原版 FaceGen · 真实 PBR 资产 · ${hasEquipment() ? '全模块换装' : '纯捏脸模式'}`;
  const simBtn = document.getElementById('v4-sim');
  if (simBtn) {
    simBtn.classList.add('is-on');
    simBtn.textContent = `原版 PBR · 法线/高光/SSS/IBL${hasEquipment() ? '' : ' · 纯捏脸'}`;
  }
  const count = document.getElementById('v4-preset-count');
  if (count) count.textContent = hasEquipment() ? String(outfitCatalogData.starterOutfits.length) : '—';
  const presetsBtn = document.getElementById('v4-presets-btn') as HTMLButtonElement | null;
  if (presetsBtn) {
    presetsBtn.disabled = !hasEquipment();
    presetsBtn.title = hasEquipment() ? '查看全部装备搭配' : '安装装备包后解锁衣橱与搭配';
  }
  syncViewButtons(stage?.getView());
}
function syncViewButtons(view: CameraView | string | undefined = stage?.getView()) {
  for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) {
    b.classList.toggle('is-on', b.dataset.view === view);
  }
}
function heightCm(v: unknown): number {
  return 165 + clamp01(Number(v ?? 0.5)) * 25;
}
function equippedSet(): Set<string> {
  return new Set(Object.values(outfit).filter((v): v is string => !!v));
}
function outfitSummary(): string {
  if (!hasEquipment()) return '纯捏脸模式（未安装装备包）';
  const ids = Object.values(outfit).filter((v): v is string => !!v);
  if (!ids.length) return '不出外衣';
  const items = ids.map((id) => outfitCatalogData.itemsById[id]).filter(Boolean) as OutfitItem[];
  const main = items.find((x) => x.nativeSlot === 'body');
  if (main) return main.nameZh;
  return items[0]?.nameZh ?? '不出外衣';
}

function appearanceFromValues() {
  const p = profileOf(role);
  const skin = p.palettes.skin;
  const hair = p.palettes.hair;
  const eye = p.palettes.eye;
  const at = (arr: typeof skin, v: unknown, fallback = 0) => arr[clamp(Math.round(Number(v ?? fallback)), 0, arr.length - 1)]?.hex;
  const skinHex = at(skin, values.skinColor, 2) ?? V4_DEFAULT_APPEARANCE.skinHex;
  const hairHex = at(hair, values.hairColor, 1) ?? V4_DEFAULT_APPEARANCE.hairHex;
  const eyeHex = at(eye, clamp01(Number(values.eyeColor ?? 0.42)) * (eye.length - 1)) ?? V4_DEFAULT_APPEARANCE.eyeHex;
  const oldness = clamp01((Number(values.age ?? 24) - 42) / 46);
  return { skinHex, hairHex, eyeHex, beardHex: hairHex, eyebrowHex: hairHex, oldness };
}

function pickFromOptions(group: 'hair' | 'eyebrow' | 'beard' | 'tattoo', idx: unknown): string | null {
  const opts = adapter.options(group, role);
  const i = clamp(Math.round(Number(idx ?? 0)), 0, Math.max(0, opts.length - 1));
  const name = opts[i]?.name ?? opts[i]?.label;
  if (typeof name === 'string' && name && name !== 'None' && name !== '无') return name;
  return null;
}

function applyProportions() {
  if (!character) return;
  const h = clamp01(Number(values.height ?? 0.5));
  const w = clamp01(Number(values.weight ?? 0.5)) * 2 - 1;
  const b = clamp01(Number(values.build ?? 0.5)) * 2 - 1;
  character.root.scale.set(
    1 + w * 0.065 + b * 0.055,
    0.93 + h * 0.14,
    1 + w * 0.08 + b * 0.035,
  );
  character.root.updateMatrixWorld(true);
}

let opChain: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void> | void) {
  opChain = opChain.then(task).catch((err) => {
    console.error('[v4] operation failed', err);
    toast(`操作失败：${err instanceof Error ? err.message : String(err)}`, 'error');
  });
  return opChain;
}

async function applyTints(): Promise<void> {
  await materials.updateAppearance(appearanceFromValues());
}

function queueAppearance(rebuildParts = false) {
  enqueue(async () => {
    if (simMode !== 'pbr') { applyProportions(); return; }
    if (rebuildParts) {
      await character.setAppearance({
        hair: pickFromOptions('hair', values.hairType),
        beard: role === 'man' ? pickFromOptions('beard', values.beardType) : null,
        eyebrow: pickFromOptions('eyebrow', values.eyebrowType),
      });
    }
    character.setFaceValues(values);
    applyProportions();
    await applyTints();
  });
}

function queueGender(next: SkinId) {
  enqueue(async () => {
    await character.setGender(next === 'woman' ? 'female' : 'male');
    character.setFaceValues(values);
    await character.setAppearance({
      hair: pickFromOptions('hair', values.hairType),
      beard: next === 'man' ? pickFromOptions('beard', values.beardType) : null,
      eyebrow: pickFromOptions('eyebrow', values.eyebrowType),
    });
    applyProportions();
    await applyTints();
    observeCharacter();
  });
}

function queueOutfit() {
  enqueue(async () => {
    await character.setOutfit({ ...outfit });
    applyProportions();
    await applyTints();
    observeCharacter();
  });
}

function observeCharacter() {
  if (!character) return;
  const root = character.root;
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  let tris = 0, verts = 0;
  for (const m of meshes) {
    const g = m.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    verts += pos?.count ?? 0;
    tris += g.index ? g.index.count / 3 : (pos?.count ?? 0) / 3;
  }
  const el = document.getElementById('v4-status-text');
  if (el) el.textContent = `${outfitSummary()} · ${meshes.length} 网格 · ${fmtNum(Math.round(tris))} 三角面`;
}
function fmtNum(n: number): string { return n.toLocaleString('en-US'); }

function setTab(index: number, options: {emitView?: boolean} = {}) {
  const max = adapter.tabs(role).length - 1;
  activeTab = clamp(Math.round(index), 0, max);
  document.documentElement.dataset.activeTab = adapter.tabs(role)[activeTab]?.id || (activeTab === 0 ? 'body' : String(activeTab));
  if (options.emitView !== false) {
    const view: CameraView = activeTab === 0 ? 'full' : activeTab === 5 ? 'upper' : 'face';
    stage?.setView(view);
    syncViewButtons(view);
  }
  document.getElementById('v4-stage-badge')?.setAttribute('data-tab', String(activeTab));
}

function toast(message: string, kind: 'info' | 'error' | 'ok' = 'info', ms = 2600) {
  const host = document.getElementById('v4-toasts');
  if (!host) return;
  while (host.children.length >= 3) host.firstElementChild?.remove();
  const el = document.createElement('div');
  el.className = `v4-toast v4-toast--${kind}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 260); }, ms);
}

function notifyUnsupported(id: string) {
  if (noticeSeen.has(id)) return;
  noticeSeen.add(id);
  const names: Record<string, string> = {
    skinType: '皮肤贴图变体', teethType: '牙齿贴图', tattooType: '战纹', tattooColor: '战纹颜色', voice: '声线',
  };
  if (names[id]) toast(`${names[id]}已记录进方案与 FaceGen 码；当前 PBR 资产包未含对应贴图/部件`, 'info', 3400);
}

function randomizeTab(tab: number, target: Record<string, number | string>, skinId: SkinId) {
  const tabs = adapter.tabs(skinId);
  const tabId = tabs[tab]?.id;
  if (!tabId) return;
  const ci = adapter.controlIndex(skinId);
  for (const c of Object.values(ci)) {
    if (c.tab !== tabId || c.hidden || c.id === 'gender') continue;
    if (c.kind === 'slider' || c.kind === 'numeric') {
      const lo = Number(c.min ?? 0), hi = Number(c.max ?? 1);
      const step = Number(c.step ?? (c.kind === 'numeric' ? 1 : 0.01));
      const rawv = lo + Math.random() * (hi - lo);
      target[c.id] = step > 0 ? Number((Math.round(rawv / step) * step).toFixed(6)) : rawv;
      target[c.id] = clamp(Number(target[c.id]), lo, hi);
    }
  }
}

function resetTab(tab: number, target: Record<string, number | string>, skinId: SkinId) {
  const tabs = adapter.tabs(skinId);
  const tabId = tabs[tab]?.id;
  if (!tabId) return;
  const ci = adapter.controlIndex(skinId);
  const fresh = freshValues(skinId);
  for (const c of Object.values(ci)) {
    if (c.tab !== tabId || c.hidden || c.id === 'gender') continue;
    target[c.id] = fresh[c.id];
  }
}

const historyActions = {
  onRandom: () => {
    pushHistory();
    const next = copy(values);
    randomizeTab(activeTab, next, role);
    values = adapter.normalizeValues(role, next);
    lastChangeSource = 'random';
    afterStateChange('full', false);
  },
  onRandomAll: () => {
    pushHistory();
    const nextSkin: SkinId = Math.random() < 0.5 ? 'woman' : 'man';
    const snap = freshSnapshot(nextSkin);
    const oldName = charName;
    for (let t = 0; t < adapter.tabs(nextSkin).length; t++) randomizeTab(t, snap.values, nextSkin);
    snap.name = oldName;
    applySnapshot(snap);
    lastChangeSource = 'random-all';
    refreshUI();
    afterStateChange('full', true);
  },
  onReset: () => {
    pushHistory();
    const next = copy(values);
    resetTab(activeTab, next, role);
    values = adapter.normalizeValues(role, next);
    lastChangeSource = 'reset';
    afterStateChange('full', false);
  },
  onResetAll: () => {
    pushHistory();
    const snap = freshSnapshot(role);
    snap.name = charName;
    applySnapshot(snap);
    lastChangeSource = 'reset-all';
    refreshUI();
    afterStateChange('full', true);
  },
  onUndo: undo,
  onRedo: redo,
};

function undo() {
  const prev = pastSnapshots.pop();
  if (!prev) return;
  futureSnapshots.push(snapshot());
  applySnapshot(prev);
  historyCoalesce = { key: '', at: 0 };
  toast('已撤销上一步', 'info', 1400);
  refreshUI();
  afterStateChange('full', true, true);
}
function redo() {
  const next = futureSnapshots.pop();
  if (!next) return;
  pastSnapshots.push(snapshot());
  applySnapshot(next);
  historyCoalesce = { key: '', at: 0 };
  toast('已重做', 'info', 1400);
  refreshUI();
  afterStateChange('full', true, true);
}

function afterStateChange(_reason: string, rebuildEverything: boolean, skipRefresh = false) {
  persist();
  if (!skipRefresh) refreshUI();
  if (rebuildEverything) {
    enqueue(async () => {
      await character.setGender(role === 'woman' ? 'female' : 'male');
      // setGender is a no-op when the gender is unchanged, but still resets explicit hair picks.
      await character.setAppearance({
        hair: pickFromOptions('hair', values.hairType),
        beard: role === 'man' ? pickFromOptions('beard', values.beardType) : null,
        eyebrow: pickFromOptions('eyebrow', values.eyebrowType),
      });
      character.setFaceValues(values);
      await character.setOutfit({ ...outfit });
      applyProportions();
      await applyTints();
      observeCharacter();
    });
  } else {
    queueAppearance(true);
  }
}

function onFacegenChange(payload: NfgChangePayload) {
  if (lastChangeSource === 'skip') return;
  const adapted = adapter.onChange(payload, { skinId: role, values, tab: activeTab, dressed });
  if (adapted.action && ['random', 'random-all', 'reset', 'reset-all'].includes(adapted.action) && !adapted.changedId) {
    return;
  }
  const id = adapted.changedId;
  if (!id) return;
  const prevSkin = role;
  const hadDefaultName = charName === defaultName(prevSkin);
  pushHistory(id);
  role = adapted.skinId;
  if (hadDefaultName && prevSkin !== role) charName = defaultName(role);
  values = adapter.normalizeValues(role, adapted.values);
  if (adapted.profileChanged || prevSkin !== role) applyGenderMorphBaseline(role, values);
  persist();

  if (adapted.profileChanged || prevSkin !== role) {
    activeTab = clamp(activeTab, 0, adapter.tabs(role).length - 1);
    refreshUI();
    queueGender(role);
    return;
  }

  const info = adapter.controlIndex(role)[id];
  if (info?.morphKey) {
    character.setFaceValues(values);
    applyProportions();
    refreshUI();
    return;
  }
  if (id === 'hairType' || id === 'beardType' || id === 'eyebrowType') {
    queueAppearance(true);
    refreshUI();
    return;
  }
  if (['skinColor', 'hairColor', 'eyeColor', 'age'].includes(id)) {
    enqueue(async () => { character.setFaceValues(values); await applyTints(); applyProportions(); });
    refreshUI();
    return;
  }
  if (['height', 'weight', 'build'].includes(id)) {
    applyProportions();
    refreshUI();
    return;
  }
  notifyUnsupported(id);
  refreshUI();
}

function previewVoice(payload: { state?: { values?: Record<string, unknown> } }) {
  const v = (payload?.state?.values ?? values) as Record<string, number | string>;
  const voice = Math.round(Number(v.voice ?? values.voice ?? 1));
  const pitch = clamp01(Number(v.voicePitch ?? values.voicePitch ?? 0.5));
  try {
    const synth = window.speechSynthesis;
    if (!synth) { toast('当前浏览器不支持语音试听', 'info'); return; }
    synth.cancel();
    const sentence = role === 'woman'
      ? ['愿晨光照亮你的剑，旅人。', '风会记住每一个归乡的人。', '我的名字无需由血脉证明。', '盾牌背后，也是我们的家。', '愿群山为你让路。'][voice % 5]
      : ['愿你的剑永不卷刃，旅人。', '让风声替我们记住今夜的誓言。', '荣誉不在于言语，而在于选择。', '山岭会见证我们的约定。', '我听见战鼓了，是时候出发。'][voice % 5];
    const utt = new SpeechSynthesisUtterance(sentence);
    utt.lang = 'zh-CN';
    utt.pitch = 0.55 + pitch * 0.9;
    utt.rate = 0.94;
    synth.speak(utt);
    toast(`试听声线 ${voice + 1} · 音高 ${Math.round(pitch * 100)}`, 'info', 1900);
  } catch { toast('语音试听不可用', 'info'); }
}

function onWardrobeSelect(item: OutfitItem, ctx: Record<string, unknown>) {
  if (!hasEquipment()) return;
  const slot = (ctx?.slot ?? item.nativeSlot) as string;
  const nativeSlot: NativeArmorSlot | null = slot === 'shoulder' ? 'cape' : (NATIVE_ARMOR_SLOTS as readonly string[]).includes(slot) ? slot as NativeArmorSlot : item.nativeSlot;
  if (!nativeSlot) return;
  pushHistory();
  outfit = { ...outfit, [nativeSlot]: item.id };
  persist();
  refreshUI();
  queueOutfit();
  toast(`已装备 · ${item.nameZh}`, 'ok', 1700);
}

function closeWardrobe(reason?: string) {
  if (!wardrobeOpen) return;
  wardrobeOpen = false;
  try { wardrobe?.close(reason ?? 'host', { emit: false }); } catch { /* ignore */ }
  facegen?.setData({ wardrobeOpen: false });
  document.getElementById('v4-hood')?.classList.remove('is-on');
  document.documentElement.dataset.wardrobeOpen = '0';
  if (preWardrobeView) {
    stage?.setView(preWardrobeView);
    syncViewButtons(preWardrobeView);
    preWardrobeView = null;
  }
}
function openWardrobe() {
  if (!hasEquipment()) {
    toast('装备包未安装 · 当前为纯捏脸模式，安装装备包后解锁全量衣橱', 'info', 2600);
    return;
  }
  if (!wardrobeOpen) preWardrobeView = stage?.getView() ?? null;
  wardrobeOpen = true;
  wardrobe?.open();
  facegen?.setData({ wardrobeOpen: true });
  document.getElementById('v4-hood')?.classList.add('is-on');
  document.documentElement.dataset.wardrobeOpen = '1';
  // 换装时需要看到完整角色，避免保留捏脸特写镜头把身体裁掉。
  stage?.setView('full');
  syncViewButtons('full');
}

function setSimMode() {
  // The V4 library is the real PBR pipeline; this is a visible status badge,
  // not a pretend toggle back to the retired low-detail material set.
  simMode = 'pbr';
  refreshUI();
}

/* ───────────────────────── Presets / Export / Help overlays ───────────────────────── */

function openOverlay(id: 'v4-preset-layer' | 'v4-export-layer' | 'v4-help-layer', open: boolean) {
  const el = document.getElementById(id);
  if (el) el.hidden = !open;
  document.documentElement.dataset.modalOpen = open ? id : '';
  if (open) {
    const focus = el?.querySelector<HTMLElement>('button, input, [tabindex]');
    focus?.focus({ preventScroll: true });
  }
}

function renderPresets() {
  const grid = document.getElementById('v4-preset-grid');
  if (!grid) return;
  if (!hasEquipment()) {
    grid.innerHTML = '<div class="v4-preset-empty">纯捏脸模式没有加载装备搭配。</div>';
    return;
  }
  const starters = outfitCatalogData.starterOutfits;
  grid.innerHTML = starters.map((s: StarterOutfit) => {
    const accent = s.accent || '#b58e58';
    const count = s.itemCount ?? Object.values(s.slotIds ?? {}).filter(Boolean).length;
    const gender = s.recommendedGender === 'male' ? '男' : '女';
    return `<button type="button" class="v4-preset-card" data-starter-id="${htmlEsc(s.id)}" style="--accent:${htmlEsc(accent)}">
      <span class="v4-preset-medallion" aria-hidden="true">${htmlEsc((s.nameZh || '?').slice(0, 1))}</span>
      <span class="v4-preset-copy">
        <small>${htmlEsc(s.cultureLabelZh || '原版装备搭配')} · ${gender} · ${count} 件</small>
        <b>${htmlEsc(s.nameZh)}</b>
        <em>${htmlEsc(s.descriptionZh || '真实装备数据生成的角色搭配')}</em>
      </span>
      <span class="v4-preset-cta">载入 <i>→</i></span>
    </button>`;
  }).join('');
}

function applyStarter(id: string) {
  if (!hasEquipment()) {
    toast('装配预设需要装备包；当前为纯捏脸模式', 'info');
    return;
  }
  const s = outfitCatalogData.starterOutfits.find((x) => x.id === id);
  if (!s) return;
  pushHistory();
  const nextSkin: SkinId = s.recommendedGender === 'male' ? 'man' : 'woman';
  const hadDefaultName = charName === defaultName(role);
  // Outfit starters only change the wardrobe and (when needed) the body model;
  // keep the user's face edits, colours and character name.
  const snap: Snapshot = {
    skinId: nextSkin,
    values: nextSkin === role
      ? copy(values)
      : applyGenderMorphBaseline(nextSkin, adapter.switchProfile(copy(values), nextSkin) as Record<string, number | string>),
    outfit: emptyOutfit(),
    name: hadDefaultName && nextSkin !== role ? defaultName(nextSkin) : (charName || defaultName(nextSkin)),
    sim: simMode,
  };
  const slotIds = s.slotIds ?? {} as Record<string, string | null>;
  for (const slot of NATIVE_ARMOR_SLOTS) {
    const candidate = slot === 'cape' ? (slotIds.cape ?? slotIds.shoulder) : slotIds[slot];
    if (candidate && outfitCatalogData.itemsById[candidate]) snap.outfit[slot] = candidate;
  }
  applySnapshot(snap);
  setTab(0, { emitView: false });
  delete document.documentElement.dataset.activePage;
  closeWardrobe('preset');
  facegen.setData({ wardrobeOpen: false });
  openOverlay('v4-preset-layer', false);
  refreshUI();
  afterStateChange('preset', true);
  stage.setView('full');
  syncViewButtons('full');
  toast(`已载入「${s.nameZh}」· ${s.itemCount ?? ''} 件真实装备`, 'ok');
}

async function makePortraitCard(rawDataUrl: string, name: string, subline: string): Promise<string> {
  const raw = new Image();
  raw.src = rawDataUrl;
  await raw.decode();
  const c = document.createElement('canvas');
  c.width = 900; c.height = 1125;
  const g = c.getContext('2d')!;
  g.drawImage(raw, 0, 0, 900, 1125);
  // cinematic lower fade for readable typography
  const fade = g.createLinearGradient(0, 760, 0, 1125);
  fade.addColorStop(0, 'rgba(8,6,4,0)'); fade.addColorStop(.62, 'rgba(8,6,4,.68)'); fade.addColorStop(1, 'rgba(8,6,4,.96)');
  g.fillStyle = fade; g.fillRect(0, 760, 900, 365);
  // fine double frame
  g.strokeStyle = 'rgba(211,174,112,.55)'; g.lineWidth = 1.5;
  g.strokeRect(26, 26, 848, 1073); g.strokeStyle = 'rgba(211,174,112,.23)'; g.strokeRect(34, 34, 832, 1057);
  // header
  g.textAlign = 'center'; g.fillStyle = 'rgba(231,205,157,.92)';
  g.font = '500 25px Georgia, "Songti SC", "SimSun", serif';
  g.fillText('卡 拉 迪 亚 工 坊', 450, 66);
  g.fillStyle = 'rgba(193,165,115,.8)'; g.font = '11px Arial, sans-serif';
  g.fillText('C A L R A D I A   A T E L I E R', 450, 86);
  g.strokeStyle = 'rgba(205,171,112,.45)'; g.beginPath(); g.moveTo(100, 78); g.lineTo(280, 78); g.moveTo(620, 78); g.lineTo(800, 78); g.stroke();
  // name
  g.textAlign = 'left'; g.fillStyle = '#f5e4c5';
  g.font = '600 62px Georgia, "Songti SC", "SimSun", serif';
  g.fillText(name || '无名角色', 58, 1015);
  g.fillStyle = '#ccb694'; g.font = '21px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.fillText(subline.slice(0, 40), 62, 1053);
  g.fillStyle = 'rgba(198,175,138,.55)'; g.font = '10px Arial, sans-serif';
  g.fillText('CHARACTER PORTRAIT  /  CALRADIA WARDROBE  ·  REAL GAME ASSETS', 62, 1082);
  // seal
  g.strokeStyle = 'rgba(209,177,120,.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(812, 1032, 29, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(232,205,155,.9)'; g.textAlign = 'center'; g.font = '18px "Songti SC", serif'; g.fillText('工', 812, 1029); g.font = '10px "Songti SC", serif'; g.fillText('坊', 812, 1045);
  return c.toDataURL('image/png');
}

function buildFaceCodeOut() {
  const p = profileOf(role);
  // KeyWeights are indexed by native deform-key slot, never by control order.
  const ci = adapter.controlIndex(role);
  const bySlot: Array<number | undefined> = [];
  const baseline = defaultMorphValue(role);
  for (const c of Object.values(ci)) {
    if (c.morphKey && typeof c.slot === 'number') bySlot[c.slot] = clamp01(Number(values[c.id] ?? baseline));
  }
  const skinCount = p.palettes.skin.length;
  const hairCount = p.palettes.hair.length;
  const eyeCount = p.palettes.eye.length;
  const skinIdx = clamp(Math.round(Number(values.skinColor ?? 0)), 0, skinCount - 1);
  const hairIdx = clamp(Math.round(Number(values.hairColor ?? 0)), 0, hairCount - 1);
  const eyeIdx = clamp(Math.round(clamp01(Number(values.eyeColor ?? 0.42)) * (eyeCount - 1)), 0, eyeCount - 1);
  const hairOptions = adapter.options('hair', role);
  const hairIdxNative = hairOptions.findIndex((o) => o.name === pickFromOptions('hair', values.hairType));
  const eyebrowOptions = adapter.options('eyebrow', role);
  const eyebrowIdxNative = Math.max(0, eyebrowOptions.findIndex((o) => o.name === pickFromOptions('eyebrow', values.eyebrowType)));
  const beardOptions = adapter.options('beard', role);
  const beardIdxNative = role === 'man' ? Math.max(0, beardOptions.findIndex((o) => o.name === pickFromOptions('beard', values.beardType))) : 0;
  const keyWeights = Array.from({ length: FACE_GEN_DEFORM_COUNT }, (_, i) => clamp01(bySlot[i] ?? baseline));
  const code = encodeFaceGenCode({
    KeyWeights: keyWeights,
    CurrentVoice: Math.max(0, Math.round(Number(values.voice ?? 0))),
    CurrentMouthTexture: Math.max(0, Math.round(Number(values.teethType ?? 0))),
    CurrentEyebrow: eyebrowIdxNative,
    CurrentHair: Math.max(0, Math.round(Number(values.hairType ?? 0))),
    CurrentBeard: beardIdxNative,
    CurrentFaceTexture: Math.max(0, Math.round(Number(values.skinType ?? 0))),
    CurrentFaceTattoo: Math.max(0, Math.round(Number(values.tattooType ?? 0))),
    CurrentFaceTattooColorOffset1: clamp01(Number(values.tattooColor ?? 0) / Math.max(1, p.palettes.tattoo.length - 1)),
    CurrentHairColorOffset: hairIdx / Math.max(1, hairCount - 1),
    CurrentEyeColorOffset: eyeIdx / Math.max(1, eyeCount - 1),
    CurrentSkinColorOffset: skinIdx / Math.max(1, skinCount - 1),
    HeightMultiplier: clamp01(Number(values.height ?? 0.5)),
    VoicePitch: clamp01(Number(values.voicePitch ?? 0.5)),
    IsHairFlipped: false,
  });
  return { code, keyWeights, hairIdxNative, eyebrowIdxNative, beardIdxNative };
}

function exportPayload() {
  const fc = buildFaceCodeOut();
  const equipped = hasEquipment() ? { ...outfit } : emptyOutfit();
  return {
    schema: 'calradia-wardrobe/v4-character',
    version: 4,
    exportedAt: new Date().toISOString(),
    name: charName,
    skinId: role,
    gender: role === 'woman' ? 'female' : 'male',
    values: { ...values },
    outfit: equipped,
    outfitItems: Object.values(equipped).filter((x): x is string => !!x).map((id) => {
      const it = outfitCatalogData.itemsById[id];
      return it ? { id: it.id, nameZh: it.nameZh, name: it.name, type: it.type, armorValue: it.armorValue, module: it.module } : { id };
    }),
    assetMode: runtimePackages?.mode ?? (hasEquipment() ? 'full' : 'appearance-only'),
    faceCode128: fc.code,
    faceCodeDetails: {
      note: 'Bannerlord 1.5.7 FaceGen 128-bit layout; skin-specific weight/build/age are dynamic overrides and are also stored in values.',
      keyWeights63: fc.keyWeights,
      hairOptionIndex: fc.hairIdxNative, eyebrowOptionIndex: fc.eyebrowIdxNative, beardOptionIndex: fc.beardIdxNative,
      dynamic: { age: Number(values.age ?? 24), weight: clamp01(Number(values.weight ?? 0.5)), build: clamp01(Number(values.build ?? 0.5)) },
    },
    source: {
      game: 'Mount & Blade II: Bannerlord 1.5.7',
      modules: Object.keys(rawCatalog.modules ?? {}),
      packs: runtimePackages ? {
        mode: runtimePackages.mode,
        managedByPacks: runtimePackages.managedByPacks,
        appearanceVersion: runtimePackages.appearance.manifest?.version ?? null,
        equipmentVersion: runtimePackages.equipment?.manifest?.version ?? null,
      } : null,
      codec: 'calradia-wardrobe src/core/bodyProperties.ts',
    },
  };
}

async function openExportModal() {
  closeWardrobe('export');
  openOverlay('v4-export-layer', true);
  const img = document.getElementById('v4-export-img') as HTMLImageElement | null;
  const loading = document.getElementById('v4-export-loading');
  if (loading) loading.hidden = false;
  if (img) img.removeAttribute('src');
  toast('正在用真实模型与 PBR 材质渲染角色卡…', 'info', 1400);
  queueMicrotask(async () => {
    try {
      const raw = await stage.capturePortrait(900, 1125);
      const sub = hasEquipment()
        ? `${skinLabel(role)} · ${Math.round(heightCm(values.height))} cm · ${outfitSummary()}`
        : `${skinLabel(role)} · ${Math.round(heightCm(values.height))} cm · 纯捏脸模式`;
      const card = await makePortraitCard(raw, charName, sub);
      if (img) img.src = card;
      const payload = exportPayload();
      lastExport = { image: card, json: JSON.stringify(payload, null, 2), filenameBase: `${charName || 'character'}-${role}-v4` };
      const keycode = document.getElementById('v4-keycode');
      if (keycode) keycode.textContent = payload.faceCode128;
      const meta = document.getElementById('v4-export-meta');
      if (meta) {
        const weights = payload.faceCodeDetails.keyWeights63 as number[];
        const baseline = defaultMorphValue(role);
        const custom = weights.filter((w) => Math.abs(w - baseline) > 1e-4).length;
        const equipmentText = hasEquipment() ? `${Object.values(outfit).filter(Boolean).length} 件装备` : '纯捏脸模式 · 未安装装备包';
        meta.textContent = `${skinLabel(role)} · ${equipmentText} · ${weights.length} 个形变权重（${custom} 项已自定义） · 128-bit FaceGen 码`;
      }
      const facts = document.getElementById('v4-export-facts-text');
      if (facts) facts.textContent = hasEquipment()
        ? '全部 70/71 项原版可见/索引捏脸参数 · 5 个原生护甲槽可换装 · 动态 age / weight / build 也可回填。'
        : '全部 70/71 项原版可见/索引捏脸参数 · 纯捏脸模式未安装装备包（装备槽留空）· 动态 age / weight / build 也可回填。';
      if (loading) loading.hidden = true;
    } catch (err) {
      if (loading) loading.textContent = `渲染失败：${err instanceof Error ? err.message : String(err)}`;
      console.error(err);
    }
  });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a'); a.href = dataUrl; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
}

async function copyText(text: string, okMsg: string) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast(okMsg, 'ok', 1800);
  } catch { toast('复制失败，请手动选择文本', 'error'); }
}

function importCharacter(text: string) {
  let obj: any;
  try { obj = JSON.parse(text); } catch { toast('不是有效的 JSON 文件', 'error'); return; }
  const rawSkin = obj?.skinId ?? obj?.facegen?.skinId ?? obj?.gender;
  const skin: SkinId | null = rawSkin === 'woman' || rawSkin === 'female' || rawSkin === 1 || rawSkin === '1' ? 'woman'
    : rawSkin === 'man' || rawSkin === 'male' || rawSkin === 0 || rawSkin === '0' ? 'man' : null;
  const rawValues = obj?.values ?? obj?.facegen?.values ?? obj?.character?.values;
  if (!skin || !rawValues || typeof rawValues !== 'object') { toast('方案格式不符：需要 skinId 与 values', 'error'); return; }
  pushHistory();
  const next = freshValues(skin);
  for (const [k, v] of Object.entries(rawValues)) {
    if (typeof v === 'number' && Number.isFinite(v)) next[k] = v;
  }
  const nextOutfit = emptyOutfit();
  const srcOutfit = obj?.outfit ?? obj?.outfit?.slots ?? {};
  if (hasEquipment()) {
    for (const s of NATIVE_ARMOR_SLOTS) {
      const id = srcOutfit?.[s];
      if (typeof id === 'string' && outfitCatalogData.itemsById[id]) nextOutfit[s] = id;
    }
  }
  applySnapshot({ skinId: skin, values: next, outfit: nextOutfit, name: typeof obj?.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 24) : charName });
  openOverlay('v4-export-layer', false);
  refreshUI();
  afterStateChange('import', true);
  toast(hasEquipment() ? '已导入角色方案并重新装配' : '已导入捏脸方案（纯捏脸模式，不含装备）', 'ok');
}

/* ─────────────────────────────────── Boot / wire ─────────────────────────────────── */

function wireShell() {
  document.getElementById('v4-presets-btn')?.addEventListener('click', () => {
    if (!hasEquipment()) { toast('装备包未安装 · 先安装装备包后解锁全量衣橱与搭配', 'info', 2400); return; }
    renderPresets();
    openOverlay('v4-preset-layer', true);
  });
  document.getElementById('v4-export-btn')?.addEventListener('click', () => { void openExportModal(); });
  document.getElementById('v4-help-btn')?.addEventListener('click', () => openOverlay('v4-help-layer', true));
  document.getElementById('v4-hood')?.addEventListener('click', () => { if (wardrobeOpen) closeWardrobe('toolbar'); else openWardrobe(); });
  for (const btn of document.querySelectorAll<HTMLElement>('[data-view]')) {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view as CameraView;
      stage.setView(view);
      for (const b of document.querySelectorAll('[data-view]')) b.classList.toggle('is-on', b === btn);
    });
  }
  for (const layer of document.querySelectorAll<HTMLElement>('.v4-overlay')) {
    layer.addEventListener('pointerdown', (ev) => {
      if (ev.target === layer) openOverlay(layer.id as 'v4-preset-layer', false);
    });
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-close-overlay]')) {
    el.addEventListener('click', () => openOverlay(el.dataset.closeOverlay as 'v4-preset-layer', false));
  }
  document.getElementById('v4-preset-grid')?.addEventListener('click', (ev) => {
    const card = (ev.target as HTMLElement).closest<HTMLElement>('[data-starter-id]');
    if (card?.dataset.starterId) applyStarter(card.dataset.starterId);
  });
  document.getElementById('v4-export-png')?.addEventListener('click', () => {
    if (!lastExport) { toast('角色卡还未就绪', 'info'); return; }
    downloadDataUrl(lastExport.image, `${lastExport.filenameBase}.png`);
    toast('角色卡 PNG 已下载', 'ok');
  });
  document.getElementById('v4-export-json')?.addEventListener('click', () => {
    if (!lastExport) { toast('角色卡还未就绪', 'info'); return; }
    downloadBlob(new Blob([lastExport.json], { type: 'application/json' }), `${lastExport.filenameBase}.json`);
    toast('角色方案 JSON 已下载', 'ok');
  });
  document.getElementById('v4-export-copy')?.addEventListener('click', () => { if (lastExport) void copyText(JSON.parse(lastExport.json).faceCode128, '128-bit FaceGen 码已复制'); });
  document.getElementById('v4-import-file')?.addEventListener('change', async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (f) importCharacter(await f.text());
    (ev.target as HTMLInputElement).value = '';
  });
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
    if (ev.key === 'Escape') {
      if (wardrobeOpen) closeWardrobe('escape');
      else for (const id of ['v4-preset-layer', 'v4-export-layer', 'v4-help-layer'] as const) openOverlay(id, false);
    }
  });
  document.documentElement.dataset.ready = 'loading';
}

function finishBoot() {
  const loading = document.getElementById('v4-loading');
  if (loading) loading.classList.add('is-done');
  setTimeout(() => { loading?.setAttribute('style', 'display:none'); }, 380);
  document.documentElement.dataset.ready = '1';
  resolveBoot?.();
}

async function boot() {
  wireShell();
  const loadingEl = document.getElementById('v4-loading');
  const errText = document.getElementById('v4-loading-error');
  try {
    setLoading('检查本地资源包 · 捏脸包 / 装备包…', 6);
    let packages = await loadRuntimePackages({ packBase: PACK_BASE, v4Base: V4_BASE, appMajor: APP_MAJOR });
    if (packages.mode === 'missing-appearance') {
      // Developer convenience: when no ZIPs were unpacked, a full Vite dev
      // workspace still works by reading the legacy public/assets/v4 layout.
      const direct = await tryLoadDirectAssets();
      if (direct) packages = direct;
    }
    runtimePackages = packages;
    document.documentElement.dataset.packMode = packages.mode;
    document.documentElement.dataset.mode = packages.mode;
    equipmentEnabled = packages.mode === 'full' && packages.equipmentInstalled;
    if (packages.mode === 'missing-appearance') {
      showPackGate(packages);
      resolveBoot?.();
      return;
    }
    applyAssetCssVars();
    setLoading('读取游戏 1.5.7 · 全模块真实资产目录…', 10);
    const cat = packages.catalog as V4RawCatalog;
    const mods = packages.models as V4RawModelsManifest;
    const nat = packages.nativeTabs as FacegenDataFile;
    rawCatalog = cat;
    rawModels = mods;
    nativeData = nat;
    adapter = createNativeFacegenAdapter(nat, { assetBase: UI_BASE });
    outfitCatalogData = buildOutfitCatalog(rawCatalog, rawModels);
    renderPresets();
    setLoading('启动 WebGL2 渲染舞台…', 24);
    stage = new Stage($('v4-stage-viewport'));
    const renderer = (stage as unknown as { renderer: THREE.WebGLRenderer }).renderer;
    materials = new V4MaterialLibrary({
      assetsBase: V4_BASE,
      manifestUrl: `${V4_BASE}textures_v4.json`,
      hdrUrl: HDR_URL,
      textureManifest: packages.textures,
      onWarning: (msg) => { if (!noticeSeen.has(msg)) { noticeSeen.add(msg); console.warn('[PBR]', msg); } },
    });
    await materials.init(renderer);
    setLoading('装配真实模型 · PBR 法线/高光/SSS/IBL…', 48);
    character = new CharacterV4({
      materials,
      baseUrl: V4_BASE,
      catalog: rawCatalog as any,
      models: rawModels as any,
      spec: packages.facegenSpec ?? (nativeData as any),
      gender: 'female',
      outfit: emptyOutfit(),
      faceValues: undefined,
      faceValueScale: 'unit',
      faceWeightMode: 'native',
      onWarn: (msg) => { if (!noticeSeen.has(msg)) { noticeSeen.add(msg); console.warn('[CharacterV4]', msg); } },
    });
    await character.init();
    // CW3M characters face -Z; the stage camera lives on +Z. Match the PBR
    // end-to-end rig (rotate to face the lens, 0.95 scale for stage framing).
    character.root.rotation.y = Math.PI;
    character.root.scale.setScalar(0.95);
    stage.setCharacter(character.root);
    const saved = readSaved();
    if (saved) {
      // A profile saved while the equipment pack was installed must still load
      // safely in the lighter appearance-only mode.
      const restoredOutfit = emptyOutfit();
      if (hasEquipment()) {
        for (const slot of NATIVE_ARMOR_SLOTS) {
          const id = saved.outfit?.[slot];
          if (typeof id === 'string' && outfitCatalogData.itemsById[id]) restoredOutfit[slot] = id;
        }
      }
      applySnapshot({ skinId: saved.skinId, values: saved.values, outfit: restoredOutfit, name: saved.name, sim: saved.sim });
    } else {
      applySnapshot(freshSnapshot('woman'));
    }
    // Ensure a restored or imported value bag contains every current native key.
    values = adapter.normalizeValues(role, values);
    await character.setGender(role === 'woman' ? 'female' : 'male');
    await character.setAppearance({
      hair: pickFromOptions('hair', values.hairType),
      beard: role === 'man' ? pickFromOptions('beard', values.beardType) : null,
      eyebrow: pickFromOptions('eyebrow', values.eyebrowType),
    });
    character.setFaceValues(values);
    applyProportions();
    await applyTints();
    observeCharacter();

    setLoading('装载原版 FaceGen 界面与真实缩略图…', 76);
    facegen = renderNativeFacegen($('facegen-root'), {
      assetBase: UI_BASE,
      locale: 'zh',
      showScene: false,
      wardrobeOpen: false,
      canUndo: false,
      canRedo: false,
      state: { tab: 0, values, dressed },
      ...adapter.buildProps({ skinId: role, values, tab: activeTab, dressed, showScene: false }),
      ...historyActions,
      onTabChange: (p: { tab: number; tabId: string }) => {
        setTab(Number(p.tab), { emitView: true });
        document.documentElement.dataset.activeTab = p.tabId || String(p.tab);
        document.documentElement.dataset.view = activeTab === 0 ? 'full' : activeTab === 5 ? 'upper' : 'face';
      },
      onWardrobe: () => { if (wardrobeOpen) closeWardrobe('toolbar'); else openWardrobe(); },
      onVoicePreview: previewVoice,
      onBack: () => { renderPresets(); openOverlay('v4-preset-layer', true); },
      onDone: () => { void openExportModal(); },
    });
    // `adapter.buildProps` supplies tabs/state but its callback would double-adapt;
    // host callbacks above are the single owner of state changes.
    facegen.setData({ onChange: onFacegenChange, ...historyActions });

    if (hasEquipment()) {
      setLoading('装载完整换装抽屉 · 全部模块与装备…', 90);
      wardrobe = mountNativeWardrobe($('wardrobe-root'), {
        open: false,
        assetBase: UI_BASE,
        items: outfitCatalogData.items,
        moduleLabels: (rawCatalog as unknown as { moduleLabelsZh?: Record<string, string> }).moduleLabelsZh ?? {},
        equipped: equippedSet(),
        onSelect: onWardrobeSelect,
        onSlot: () => { /* slot switch is internal; host only needs item picks */ },
        // × / scrim / Esc close inside the drawer, so route them through the
        // same cleanup that restores the camera and clears the host flag.
        onClose: () => closeWardrobe('drawer'),
      });
    } else {
      wardrobe = undefined;
      setLoading('纯捏脸模式已就绪 · 安装装备包可解锁全量换装…', 92);
    }
    document.documentElement.dataset.wardrobeOpen = '0';
    document.documentElement.dataset.mode = packages.mode;
    refreshUI();
    setSimMode();
    setTab(0, { emitView: false });
    document.documentElement.dataset.activeTab = 'body';
    document.documentElement.dataset.view = 'full';
    stage.setView('full', true);
    setLoading(hasEquipment() ? '原版与 Mod 资产已就绪' : '纯捏脸模式已就绪', 100);
    persist();
    // Debug handle used by the repo's own Playwright/ego checks.
    (window as any).__atelierV4 = {
      get snapshot() { return snapshot(); },
      adapter, outfitCatalogData, rawCatalog, rawModels, nativeData, materials, character,
      runtimePackages, equipmentEnabled, hasEquipment,
      get facegen() { return facegen; }, get wardrobe() { return wardrobe; }, get stage() { return stage; },
      buildFaceCodeOut, exportPayload, applyStarter, importCharacter,
    };
    finishBoot();
    console.info('[Calradia V4] ready', {
      mode: packages.mode,
      models: Object.keys(rawModels?.models ?? {}).length,
      items: outfitCatalogData.items.length,
      packs: packages.managedByPacks,
    });
  } catch (err) {
    console.error('[Calradia V4] boot failed', err);
    document.documentElement.dataset.ready = 'error';
    if (loadingEl) loadingEl.classList.add('is-error');
    if (errText) { errText.hidden = false; errText.textContent = `启动失败：${err instanceof Error ? err.message : String(err)}`; }
    resolveBoot?.();
  }
}

void boot();
