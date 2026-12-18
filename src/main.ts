import '@fontsource-variable/noto-serif-sc';
import './styles.css';
import { Stage, type CameraView } from './core/stage';
import { CharacterModel } from './core/character';
import {
  EditorStore,
  STORAGE_KEYS,
  cloneState,
  createDefaultState,
  loadCurrentState,
  normalizeCharacter,
  randomizeEverything,
  randomizeGroup,
  resetEverything,
  resetGroup,
  type CharacterState,
  type GroupId,
} from './core/state';
import {
  BEARD_STYLES,
  EYE_COLORS,
  EYE_SLIDERS,
  FACE_SLIDERS,
  HAIR_COLORS,
  LIP_COLORS,
  MOUTH_SLIDERS,
  NOSE_SLIDERS,
  SKIN_TONES,
  TABS,
  TAINT_COLORS,
  TAINT_STYLES,
  genderLabel,
  hairStylesFor,
  heightCm,
  type Gender,
  type SliderDef,
  type Swatch,
} from './data/appearance';
import { BUILTIN_PRESETS, loadSavedPresets, persistSavedPresets, type Preset, type SavedPreset } from './data/presets';
import { SLOTS, WARDROBE, findItem, type SlotId } from './data/outfits';
import { icon, slotIcon } from './ui/icons';

type GroupTab = GroupId;
type ModalKind = null | 'presets' | 'save' | 'export';

const GROUPS: GroupTab[] = ['body', 'face', 'eyes', 'nose', 'mouth', 'hair', 'taints', 'outfit'];
const SLOT_IDS: SlotId[] = SLOTS.map((s) => s.id);

const GROUP_META: Record<GroupTab, { index: string; title: string; kicker: string; description: string }> = {
  body: {
    index: '01',
    title: '体貌',
    kicker: 'Physique',
    description: '决定肤色、声线与骨架。身高、体重和身材会直接改变三维模型的整体比例。',
  },
  face: {
    index: '02',
    title: '面部轮廓',
    kicker: 'Bone Structure',
    description: '从脸宽、颧骨到下颌线，逐项雕刻卡拉迪亚人的骨相。每一格调整都会即时呈现在预览中。',
  },
  eyes: {
    index: '03',
    title: '眼睛',
    kicker: 'Eyes',
    description: '调整眼型、眼距与眼窝深浅；虹膜颜色会同步改变双眼的着色。',
  },
  nose: {
    index: '04',
    title: '鼻子',
    kicker: 'Nose',
    description: '鼻梁、鼻尖与鼻翼共同决定侧颜的立体感。可以旋转至半身或面部视角观察变化。',
  },
  mouth: {
    index: '05',
    title: '嘴部',
    kicker: 'Mouth',
    description: '塑造唇形、唇厚与嘴角弧度，并从八种唇色中选择喜欢的色调。',
  },
  hair: {
    index: '06',
    title: '发型',
    kicker: 'Hair',
    description: '从原版皮肤中选出女性十一种、男性十二种真实发式，另配十二种发色；男性还可以挑选胡须造型。',
  },
  taints: {
    index: '07',
    title: '战纹',
    kicker: 'War Paint',
    description: '彩绘会投映到真实的 FaceGen 头部表面，随骨相调整一起移动。选择纹样、颜色与浓淡，为角色添上战纹。',
  },
  outfit: {
    index: '08',
    title: '衣橱',
    kicker: 'Wardrobe',
    description: '六个装备栏位可以自由混搭，全部来自游戏原版的服装模型与贴图。头饰、披风、护肩、上装、护手、腿装各司其职。',
  },
};

const VIEW_FOR_TAB: Record<GroupTab, CameraView> = {
  body: 'full',
  face: 'face',
  eyes: 'face',
  nose: 'face',
  mouth: 'face',
  hair: 'upper',
  taints: 'face',
  outfit: 'full',
};

const VIEW_LABELS: Record<CameraView, string> = { full: '全身', upper: '半身', face: '面部' };

const app = document.querySelector<HTMLDivElement>('#app')!;

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Resolve an original UI sprite against the page, not the hashed CSS bundle. */
function originalUi(name: string): string {
  return new URL(`./assets/ui/${name}`, document.baseURI).href;
}

function safeColor(value: unknown, fallback = '#c6a05a'): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : fallback;
}

function clampNumber(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

interface UiPrefs {
  tab: GroupTab;
  slot: SlotId;
}

function loadUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ui);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiPrefs>;
      return {
        tab: GROUPS.includes(parsed.tab as GroupTab) ? (parsed.tab as GroupTab) : 'body',
        slot: SLOT_IDS.includes(parsed.slot as SlotId) ? (parsed.slot as SlotId) : 'body',
      };
    }
  } catch {
    /* storage can be blocked in privacy mode; fall back to defaults */
  }
  return { tab: 'body', slot: 'body' };
}

const uiPrefs = loadUiPrefs();
let activeTab: GroupTab = uiPrefs.tab;
let activeSlot: SlotId = uiPrefs.slot;
let outfitFilter: 'all' | 'official' | 'mod' = 'all';
let savedPresets: SavedPreset[] = loadSavedPresets();
let modalState: ModalKind = null;
let portraitDataUrl = '';
let currentView: CameraView = VIEW_FOR_TAB[activeTab];
let hasUnsavedUi = false;

const store = new EditorStore(loadCurrentState() ?? createDefaultState('female'));

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-crest" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
            <path d="M16 2.5 27 7v8.6c0 6.2-4.4 10.8-11 13.9C9.4 26.4 5 21.8 5 15.6V7l11-4.5Z" stroke="currentColor" stroke-width="1.4"/>
            <path d="m16 7 2.1 4.5 5 .7-3.6 3.5.9 5-4.4-2.4-4.4 2.4.9-5-3.6-3.5 5-.7L16 7Z" fill="currentColor" fill-opacity=".88"/>
          </svg>
        </span>
        <span class="brand-copy"><strong>卡拉迪亚工坊</strong><small>CALRADIA ATELIER</small></span>
        <span class="brand-divider"></span>
      <span class="brand-note">原版与 CKE Mod 资产 · 离线捏脸换装</span>
      </div>
      <nav class="top-actions" aria-label="主要操作">
        <button class="top-btn" type="button" data-action="open-presets">${icon('book', 17)}<span>方案库</span><span class="count-badge" id="preset-count">0</span></button>
        <button class="top-btn" type="button" data-action="open-export">${icon('image', 17)}<span>导出角色</span></button>
        <span class="top-sep" aria-hidden="true"></span>
        <button class="top-btn subtle" type="button" data-action="reset-all">${icon('reset', 16)}<span>还原默认</span></button>
        <span class="save-state" title="角色自动保存在本机浏览器中"><i></i><span id="save-indicator">本地自动保存</span></span>
      </nav>
    </header>

    <main class="workspace">
      <section class="stage-pane" aria-label="三维角色预览">
        <div id="stage-host" class="stage-host"></div>
        <div class="stage-vignette" aria-hidden="true"></div>
        <div class="stage-caption">
          <span class="live-pill"><i></i>实时预览</span>
          <strong id="preview-name"></strong>
          <span class="caption-sep">·</span>
          <span id="preview-meta"></span>
        </div>
        <div class="stage-loader" id="stage-loader">
          <span class="loader-ring" aria-hidden="true"></span>
          <div><strong>正在读取原版与 Mod 模型</strong><small>Bannerlord 1.5.7 · 原版网格 + CalradiaKingdomExpansion 资产</small></div>
        </div>
        <div class="stage-hint">${icon('info', 14)}<span>拖拽旋转　·　滚轮缩放　·　Shift + 拖拽上下平移</span></div>

        <aside class="stage-rail" aria-label="快捷工具">
          <button class="rail-btn" type="button" data-action="undo" data-tooltip="撤销  Ctrl+Z" aria-label="撤销">${icon('undo', 19)}</button>
          <button class="rail-btn" type="button" data-action="redo" data-tooltip="重做  Ctrl+Y" aria-label="重做">${icon('redo', 19)}</button>
          <span class="rail-sep"></span>
          <button class="rail-btn" type="button" data-action="random-all" data-tooltip="随机生成整个角色" aria-label="随机生成整个角色">${icon('dice', 19)}</button>
          <button class="rail-btn" type="button" data-action="reset-group" data-tooltip="还原当前页面" aria-label="还原当前页面">${icon('reset', 19)}</button>
          <span class="rail-sep"></span>
          <button class="rail-btn" type="button" data-action="toggle-auto" data-tooltip="自动旋转展示" aria-label="自动旋转展示">${icon('rotate', 19)}</button>
          <button class="rail-btn rail-outfit" type="button" data-action="jump-outfit" data-tooltip="打开衣橱换装" aria-label="打开衣橱换装">${icon('hanger', 19)}</button>
        </aside>

        <div class="view-dock" role="group" aria-label="镜头视角">
          ${(['full', 'upper', 'face'] as CameraView[]).map((v) => `<button type="button" class="view-btn" data-view="${v}">${VIEW_LABELS[v]}</button>`).join('')}
          <button type="button" class="view-btn icon-only" data-action="reset-view" aria-label="重置镜头" title="重置镜头">${icon('resetView', 15)}</button>
        </div>
      </section>

      <aside class="atelier-panel" aria-label="角色定制面板">
        <div class="panel-head">
          <div class="panel-eyebrow"><span>CHARACTER CUSTOMIZATION</span><span id="panel-step">01 / 08</span></div>
          <div class="panel-title-row">
            <h1>自定义角色</h1>
            <label class="hero-name-field">
              <span>角色名</span>
              <input id="hero-name" type="text" maxlength="18" autocomplete="off" spellcheck="false" aria-label="角色名" />
              <i aria-hidden="true"></i>
            </label>
          </div>
        </div>
        <div class="tab-rail" id="tab-rail" role="tablist" aria-label="定制类别"></div>
        <div class="panel-scroll" id="tab-content" tabindex="-1"></div>
        <footer class="panel-foot">
          <button class="foot-btn" type="button" data-action="reset-group" title="还原当前页签">${icon('reset', 16)}<span>还原本页</span></button>
          <button class="primary-btn" type="button" data-action="open-save">${icon('save', 17)}<span>保存当前方案</span><span class="primary-shine" aria-hidden="true"></span></button>
        </footer>
      </aside>
    </main>

    <div id="modal-root" class="modal-root" hidden></div>
    <div id="toast-root" class="toast-root" aria-live="polite"></div>
  </div>
`;

// ---------------------------------------------------------------------------
// Three.js stage + model
// ---------------------------------------------------------------------------
const stageHost = document.querySelector<HTMLDivElement>('#stage-host')!;
const stage = new Stage(stageHost);
const character = new CharacterModel();
stage.setCharacter(character.root);
stage.setView(currentView, true);

const tabRail = document.querySelector<HTMLDivElement>('#tab-rail')!;
const tabContent = document.querySelector<HTMLDivElement>('#tab-content')!;
const modalRoot = document.querySelector<HTMLDivElement>('#modal-root')!;
const toastRoot = document.querySelector<HTMLDivElement>('#toast-root')!;
const heroNameInput = document.querySelector<HTMLInputElement>('#hero-name')!;
const saveIndicator = document.querySelector<HTMLSpanElement>('#save-indicator')!;
const presetCountBadge = document.querySelector<HTMLSpanElement>('#preset-count')!;

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------
function renderTabRail(): void {
  const entries = [
    ...TABS.map((t) => ({
      id: t.id as GroupTab,
      label: t.label,
      ringClass: 'tab-ring--sprite',
      // The three faces are cropped from Native's original FaceGen button
      // brushes (Default / Hover / Pressed), not redrawn in CSS.
      icon: (['default', 'hover', 'active'] as const)
        .map((state) => `<img class="tab-state tab-state--${state}" src="./assets/ui/${t.id}-${state}.webp" alt="" draggable="false" />`)
        .join(''),
    })),
    { id: 'outfit' as GroupTab, label: '换装', ringClass: 'tab-ring--wardrobe', icon: `<img class="tab-clothes-icon" src="./assets/ui/clothes-on.webp" alt="" draggable="false" />` },
  ];
  tabRail.innerHTML = entries
    .map(
      (e) => `
      <button class="tab-btn ${e.id === activeTab ? 'active' : ''}" type="button" role="tab" id="tab-btn-${e.id}" aria-selected="${e.id === activeTab}" aria-controls="tab-content" data-tab="${e.id}">
        <span class="tab-ring ${e.ringClass}">${e.icon}</span>
        <span class="tab-label">${e.label}</span>
      </button>`,
    )
    .join('');
}

function sliderDisplay(group: string, key: string, value: number): string {
  if (group === 'body' && key === 'height') return `${heightCm(value)} cm`;
  return String(value);
}

function sliderRow(group: string, def: SliderDef, value: number): string {
  const id = `slider-${group}-${def.key}`;
  return `
    <div class="slider-row">
      <div class="slider-head">
        <label for="${id}">${esc(def.label)}</label>
        <output for="${id}" data-output="${group}.${def.key}">${sliderDisplay(group, def.key, value)}</output>
      </div>
      <div class="slider-shell" style="--bed:url('${originalUi('slider-bed.webp')}');--knob:url('${originalUi('slider-knob.webp')}')">
        <input id="${id}" type="range" min="0" max="100" step="1" value="${value}" data-group="${group}" data-key="${def.key}" style="--fill:${value}%" aria-label="${esc(def.label)}" />
      </div>
      <p class="slider-hint">${esc(def.hint)}</p>
    </div>`;
}

function sectionTitle(title: string, side = ''): string {
  return `<div class="field-heading"><h3>${esc(title)}</h3>${side ? `<span class="field-side">${side}</span>` : '<span class="heading-rule"></span>'}</div>`;
}

function swatchButtons(list: Swatch[], selected: number, choice: string, disabled = false): string {
  return `<div class="swatch-grid">${list
    .map(
      (sw, i) => `<button type="button" class="swatch ${i === selected ? 'selected' : ''}" style="--sw:${sw.color}" data-choice="${choice}" data-value="${i}" aria-label="${esc(sw.name)}" aria-pressed="${i === selected}" title="${esc(sw.name)}" ${disabled ? 'disabled' : ''}><span class="swatch-shine"></span></button>`,
    )
    .join('')}</div>`;
}

function tabIntro(group: GroupTab): string {
  const m = GROUP_META[group];
  return `
    <section class="tab-intro">
      <div class="intro-copy">
        <span class="intro-kicker">${m.index} <i></i> ${m.kicker.toUpperCase()}</span>
        <h2>${m.title}</h2>
        <p>${m.description}</p>
      </div>
      <div class="intro-actions">
        <button type="button" class="mini-btn" data-action="random-group" title="随机当前页签">${icon('dice', 14)}<span>随机本页</span></button>
        <button type="button" class="mini-btn" data-action="reset-group" title="还原当前页签">${icon('reset', 14)}<span>还原本页</span></button>
      </div>
    </section>`;
}

function hairThumb(tag: string, hair: string, skin: string): string {
  const t = tag.toLowerCase();
  let styleId = 'crop';
  if (t.includes('crownbraid')) styleId = 'twobraids';
  else if (t.includes('braid')) styleId = 'braid';
  else if (t.includes('pony')) styleId = 'ponytail';
  else if (t.includes('long') || t.includes('shoulder') || t.includes('viking')) styleId = 'wavy';
  else if (t.includes('tiedinback')) styleId = 'bun';
  else if (t.includes('slicked') || t.includes('tousled')) styleId = 'sidepart';
  const dark = '#2b231d';
  const shadow = '#201914';
  const cap = `<path d="M15.8 28.5c.2-11 5.3-18.4 12.2-18.4s12 7.4 12.2 18.4c-2.4-6.5-6.6-10.2-12.2-10.2s-9.8 3.7-12.2 10.2Z" fill="${hair}"/>`;
  const face = `<ellipse cx="28" cy="31.4" rx="10.8" ry="14.4" fill="${skin}"/><path d="M20 54c.8-6.6 3.8-9.8 8-10.6 4.2.8 7.2 4 8 10.6Z" fill="${dark}"/><path d="M23 30.8h3.2M29.8 30.8H33M25.5 37.4c1.6.8 3.4.8 5 0" fill="none" stroke="${shadow}" stroke-width="1.1" stroke-linecap="round" opacity=".62"/>`;
  let back = '';
  let front = '';
  let extra = '';
  switch (styleId) {
    case 'bald':
      extra = `<path d="M19 22c3-3 15-3 18 0" fill="none" stroke="${hair}" stroke-width="1.3" opacity=".32"/>`;
      break;
    case 'crop':
      front = cap;
      extra = `<path d="M17 25c3-5 7-7 11-7s8 2 11 7" fill="none" stroke="${hair}" stroke-width="1.3" opacity=".5"/>`;
      break;
    case 'sidepart':
      front = `<path d="M15.5 29c.2-12 5.6-19.7 13-19.7 7 0 11.6 6.4 12.2 16.5-3-4-7.7-5.5-14.2-4.8-4.4.5-8 3-11 8Z" fill="${hair}"/><path d="M23 13c4 2 8 6 9 12" fill="none" stroke="${shadow}" stroke-width="1" opacity=".35"/>`;
      break;
    case 'long':
      back = `<path d="M15 25c-4 9-4 20-2.8 31h31.6C45 45 45 34 41 25c-2.5-8.5-7-14-13-14s-10.5 5.5-13 14Z" fill="${hair}"/><path d="M17 34c-1 7-1 14 .4 21M39 34c1 7 1 14-.4 21" fill="none" stroke="${shadow}" stroke-width="1" opacity=".28"/>`;
      front = cap;
      break;
    case 'braid':
      back = `<path d="M15 25c-4 10-3 18-1 28l5-1c-2-8-1-17 1-26ZM41 25c4 10 3 18 1 28l-5-1c2-8 1-17-1-26Z" fill="${hair}"/>`;
      extra = `<path d="M15 39q-3.8 2.5 0 5t0 5 0 5M41 39q3.8 2.5 0 5t0 5 0 5" fill="none" stroke="${hair}" stroke-width="4.4" stroke-linecap="round"/><path d="M15 39q-3.8 2.5 0 5t0 5 0 5M41 39q3.8 2.5 0 5t0 5 0 5" fill="none" stroke="${shadow}" stroke-width="1" stroke-linecap="round" opacity=".35"/>`;
      front = cap;
      break;
    case 'ponytail':
      back = `<path d="M38 12c8 2 11 12 7 24-2 6-6 10-9 12 1-7-1-15-5-22-2-4-1-8 1-11 .8-1.4 3-3.6 6-3Z" fill="${hair}"/>`;
      front = cap;
      extra = `<circle cx="39" cy="16" r="3" fill="${shadow}" opacity=".65"/>`;
      break;
    case 'bun':
      extra = `<circle cx="28" cy="8" r="6.3" fill="${hair}"/><path d="M23 10q5-4 10 0" fill="none" stroke="${shadow}" stroke-width="1" opacity=".35"/>`;
      front = cap;
      break;
    case 'wavy':
      back = `<path d="M15 23c-5 7-5 15-2 21 1 5 5 9 4 14h22c-1-5 3-9 4-14 3-6 3-14-2-21-2.5-8-7-12-13-12s-10.5 4-13 12Z" fill="${hair}"/><path d="M17 37c-2 5 2 7 0 13M39 37c2 5-2 7 0 13M13 28c4 3-3 7 1 12M43 28c-4 3 3 7-1 12" fill="none" stroke="${shadow}" stroke-width="1.05" opacity=".3" stroke-linecap="round"/>`;
      front = `<path d="M15.5 28c0-11 5.4-18.5 12.5-18.5S40.5 17 40.5 28c-2.4-6.7-6.8-10-12.5-10s-10.1 3.3-12.5 10Z" fill="${hair}"/>`;
      break;
    case 'mohawk':
      extra = `<path d="M23 15c.5-7 2.6-11 5-11s4.5 4 5 11l1.8 10c-4.4-2.6-10-2.6-14.3 0L23 15Z" fill="${hair}"/><path d="M25 10c1.4-3 4.6-3 6 0" fill="none" stroke="${shadow}" stroke-width="1" opacity=".35"/>`;
      front = `<path d="M16 28c1.4-4.5 4-7.5 7.8-8.8-.4 5.7.1 8 1 10.5-3 0-6.2-.5-8.8-1.7ZM40 28c-1.4-4.5-4-7.5-7.8-8.8.4 5.7-.1 8-1 10.5 3 0 6.2-.5 8.8-1.7Z" fill="${hair}" opacity=".52"/>`;
      break;
    case 'twobraids':
      back = `<path d="M15 26c-3 9-3 19-1 27h7c-2-8-2-18 0-27ZM41 26c3 9 3 19 1 27h-7c2-8 2-18 0-27Z" fill="${hair}"/>`;
      extra = `<path d="M16 38q-3.4 3 0 6t0 6M40 38q3.4 3 0 6t0 6" fill="none" stroke="${hair}" stroke-width="4.8" stroke-linecap="round"/><path d="M16 38q-3.4 3 0 6t0 6M40 38q3.4 3 0 6t0 6" fill="none" stroke="${shadow}" stroke-width="1" stroke-linecap="round" opacity=".35"/>`;
      front = `<path d="M15.5 28c0-11 5.4-18.5 12.5-18.5S40.5 17 40.5 28c-2.4-6.7-6.8-10-12.5-10s-10.1 3.3-12.5 10Z" fill="${hair}"/><path d="M28 9v13" stroke="${shadow}" stroke-width="1" opacity=".3"/>`;
      break;
    default:
      front = cap;
  }
  return `<svg class="hair-svg" viewBox="0 0 56 56" aria-hidden="true">${back}${extra}${face}${front}</svg>`;
}

function taintThumb(styleId: string, color: string, opacity: number, skin: string): string {
  const o = clampNumber(opacity / 100, 0, 1);
  const face = `<ellipse cx="28" cy="29" rx="12.5" ry="16" fill="${skin}"/><path d="M20 53c1-6 4-9 8-10 4 1 7 4 8 10Z" fill="#2b231d"/><g fill="none" stroke="#3a241c" stroke-width="1.15" stroke-linecap="round" opacity=".62"><path d="M20.5 27.7q2.8-1.6 5.2.1M30.3 27.8q2.4-1.7 5.2-.1"/><path d="M24.5 36.6q3.5 1.5 7 0"/></g>`;
  let paint = '';
  const p = `fill="${color}" fill-opacity="${o}"`;
  const s = `fill="none" stroke="${color}" stroke-opacity="${o}" stroke-linecap="round" stroke-linejoin="round"`;
  switch (styleId) {
    case 'cheek-stripes':
      paint = `<path d="m17.5 31 7 5.5-1.8 2.6-7-5.5ZM38.5 31l-7 5.5 1.8 2.6 7-5.5Z" ${p}/>`;
      break;
    case 'raven-band':
      paint = `<path d="M15 25.5q13-5.5 26 0v4.7q-13-4.4-26 0Z" ${p}/>`;
      break;
    case 'rune':
      paint = `<path d="M28 12v15M23.8 17.2 28 21.5l4.2-4.3M24.5 23h7" ${s} stroke-width="2.2"/>`;
      break;
    case 'claw':
      paint = `<path d="M18.5 18 24 35M23 16l5 19M28.5 17l4 17" ${s} stroke-width="1.9"/><path d="M19 18 24.5 35" stroke="#d7b6a3" stroke-width=".8" stroke-opacity=".5"/>`;
      break;
    case 'crimson-band':
      paint = `<path d="M17.5 29.2q10.5-2.7 21 0l-.7 3.3q-9.8-2.2-19.6 0Z" ${p}/>`;
      break;
    case 'tribal':
      paint = `<path d="M15.2 29.5 22 31l3.2 5.3-5.2-2-4.8 2 1.4-4.2ZM40.8 29.5 34 31l-3.2 5.3 5.2-2 4.8 2-1.4-4.2ZM26 19.5h4l-2 3.4Z" ${p}/>`;
      break;
    case 'chin-lines':
      paint = `<path d="M25 39.5v4.7M28 40.3v5M31 39.5v4.7" ${s} stroke-width="1.9"/>`;
      break;
    default:
      paint = '';
  }
  return `<svg class="taint-svg" viewBox="0 0 56 56" aria-hidden="true">${face}${paint}</svg>`;
}

function buildBodyTab(s: CharacterState): string {
  const currentSkin = SKIN_TONES[s.skin]?.name ?? '';
  const bodySliders: SliderDef[] = [
    { key: 'height', label: '身高', hint: '从 165 cm 到 190 cm，改变角色骨架的纵向比例' },
    { key: 'weight', label: '体重', hint: '调整躯干与四肢的围度，越靠右越丰满' },
    { key: 'build', label: '身材', hint: '肩宽、肌肉与曲线：0 为纤细，100 为魁梧' },
  ];
  return `
    ${tabIntro('body')}
    <section class="field-group">
      ${sectionTitle('性别', '<span class="field-en">GENDER</span>')}
      <div class="gender-grid">
        ${(['male', 'female'] as Gender[])
          .map(
            (g) => `
          <button type="button" class="gender-card ${s.gender === g ? 'selected' : ''}" data-choice="gender" data-value="${g}" aria-pressed="${s.gender === g}">
            <span class="gender-glyph"><img src="./assets/ui/gender-${g}.webp" alt="" draggable="false" /></span>
            <span class="gender-copy"><strong>${genderLabel(g)}</strong><small>${g === 'male' ? 'MALE' : 'FEMALE'}</small></span>
            <span class="gender-check">${icon('check', 13)}</span>
          </button>`,
          )
          .join('')}
      </div>
    </section>

    <section class="field-group">
      ${sectionTitle('肤色', `<span class="field-value">${esc(currentSkin)}</span>`)}
      <div class="skin-grid">${SKIN_TONES.map((sw, i) => `<button type="button" class="swatch ${i === s.skin ? 'selected' : ''}" style="--sw:${sw.color}" data-choice="skin" data-value="${i}" aria-label="肤色 ${esc(sw.name)}" aria-pressed="${i === s.skin}" title="${esc(sw.name)}"><span class="swatch-shine"></span></button>`).join('')}</div>
      <div class="tone-scale"><span>明亮</span><i></i><span>深邃</span></div>
    </section>

    <section class="field-group">
      ${sectionTitle('声音与骨架', '<span class="field-en">VOICE & STATURE</span>')}
      <div class="voice-row">
        <div class="voice-stepper">
          <span class="stepper-label">声线</span>
          <button type="button" class="step-btn" data-action="step-voice" data-dir="-1" aria-label="上一种声线" ${s.voice <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 16)}</button>
          <strong>${s.voice}</strong>
          <button type="button" class="step-btn" data-action="step-voice" data-dir="1" aria-label="下一种声线" ${s.voice >= 4 ? 'disabled' : ''}>${icon('chevronRight', 16)}</button>
        </div>
        <button type="button" class="listen-btn" data-action="voice-preview"><img class="voice-original" src="./assets/ui/voice.webp" alt="" draggable="false" /><span>试听声线</span></button>
      </div>
      ${sliderRow('body', { key: 'voicePitch', label: '声调', hint: '从低沉到清亮；试听按钮使用浏览器内置语音合成' }, s.voicePitch)}
      <div class="slider-divider"></div>
      ${bodySliders.map((d) => sliderRow('body', d, (s as unknown as Record<string, number>)[d.key])).join('')}
    </section>`;
}

function buildFaceTab(s: CharacterState): string {
  return `
    ${tabIntro('face')}
    <section class="field-group">
      ${sectionTitle('面部比例', '<span class="field-en">PROPORTIONS</span>')}
      ${FACE_SLIDERS.slice(0, 4).map((d) => sliderRow('face', d, s.face[d.key])).join('')}
    </section>
    <section class="field-group">
      ${sectionTitle('骨相与轮廓', '<span class="field-en">BONE STRUCTURE</span>')}
      ${FACE_SLIDERS.slice(4).map((d) => sliderRow('face', d, s.face[d.key])).join('')}
    </section>`;
}

function buildEyesTab(s: CharacterState): string {
  return `
    ${tabIntro('eyes')}
    <section class="field-group">
      ${sectionTitle('虹膜色彩', `<span class="field-value">${esc(EYE_COLORS[s.eyes.color]?.name ?? '')}</span>`)}
      ${swatchButtons(EYE_COLORS, s.eyes.color, 'eye-color')}
    </section>
    <section class="field-group">
      ${sectionTitle('眼部塑形', '<span class="field-en">SHAPE</span>')}
      ${EYE_SLIDERS.map((d) => sliderRow('eyes', d, s.eyes[d.key])).join('')}
    </section>`;
}

function buildNoseTab(s: CharacterState): string {
  return `
    ${tabIntro('nose')}
    <section class="field-group">
      ${sectionTitle('鼻部塑形', '<span class="field-en">PROFILE</span>')}
      ${NOSE_SLIDERS.map((d) => sliderRow('nose', d, s.nose[d.key])).join('')}
      <div class="tip-strip">${icon('info', 15)}<span>切换至「半身」视角并左右拖动角色，可以直观看到鼻梁与鼻尖在侧面的变化。</span></div>
    </section>`;
}

function buildMouthTab(s: CharacterState): string {
  return `
    ${tabIntro('mouth')}
    <section class="field-group">
      ${sectionTitle('唇色', `<span class="field-value">${esc(LIP_COLORS[s.mouth.color]?.name ?? '')}</span>`)}
      ${swatchButtons(LIP_COLORS, s.mouth.color, 'mouth-color')}
    </section>
    <section class="field-group">
      ${sectionTitle('唇形与表情', '<span class="field-en">SHAPE</span>')}
      ${MOUTH_SLIDERS.map((d) => sliderRow('mouth', d, s.mouth[d.key])).join('')}
    </section>`;
}

function buildHairTab(s: CharacterState): string {
  const hairHex = HAIR_COLORS[s.hair.color]?.color ?? '#c6a168';
  const skinHex = SKIN_TONES[s.skin]?.color ?? '#f3d9c4';
  const female = s.gender === 'female';
  const styles = hairStylesFor(s.gender);
  return `
    ${tabIntro('hair')}
    <section class="field-group">
      ${sectionTitle('发式', `<span class="field-value">${esc(styles.find((x) => x.id === s.hair.style)?.name ?? '')}</span>`)}
      <div class="hair-grid">
        ${styles.map(
          (h) => `
          <button type="button" class="hair-card ${h.id === s.hair.style ? 'selected' : ''}" data-choice="hair-style" data-value="${h.id}" aria-pressed="${h.id === s.hair.style}">
            <span class="hair-preview">${hairThumb(h.tag, hairHex, skinHex)}</span>
            <span class="hair-copy"><strong>${esc(h.name)}</strong><small>${esc(h.caption)}</small></span>
            <span class="card-check">${icon('check', 12)}</span>
          </button>`,
        ).join('')}
      </div>
    </section>
    <section class="field-group">
      ${sectionTitle('发色', `<span class="field-value">${esc(HAIR_COLORS[s.hair.color]?.name ?? '')}</span>`)}
      ${swatchButtons(HAIR_COLORS, s.hair.color, 'hair-color')}
    </section>
    <section class="field-group ${female ? 'is-muted' : ''}">
      ${sectionTitle('胡须', `<span class="field-en">${female ? '仅男性角色可用' : 'BEARD'}</span>`)}
      <div class="pill-grid" role="group" aria-label="胡须造型">
        ${BEARD_STYLES.map(
          (b) => `<button type="button" class="pill-choice ${s.hair.beard === b.id && !female ? 'selected' : ''}" data-choice="beard" data-value="${b.id}" aria-pressed="${s.hair.beard === b.id && !female}" ${female ? 'disabled' : ''}>${esc(b.name)}</button>`,
        ).join('')}
      </div>
      ${female ? '<p class="field-note">将性别切换为男性后，即可选择胡须造型。</p>' : ''}
    </section>`;
}

function buildTaintsTab(s: CharacterState): string {
  const skinHex = SKIN_TONES[s.skin]?.color ?? '#f3d9c4';
  const colorHex = TAINT_COLORS[s.taints.color]?.color ?? '#a52e25';
  const isNone = s.taints.style === 'none';
  const current = TAINT_STYLES.find((x) => x.id === s.taints.style);
  return `
    ${tabIntro('taints')}
    <section class="field-group">
      ${sectionTitle('纹样', `<span class="field-value">${esc(current?.name ?? '')}</span>`)}
      <div class="taint-grid">
        ${TAINT_STYLES.map(
          (t) => `
          <button type="button" class="taint-card ${t.id === s.taints.style ? 'selected' : ''}" data-choice="taint-style" data-value="${t.id}" aria-pressed="${t.id === s.taints.style}">
            <span class="taint-preview">${taintThumb(t.id, colorHex, s.taints.opacity, skinHex)}</span>
            <span class="taint-copy"><strong>${esc(t.name)}</strong><small>${esc(t.caption)}</small></span>
            <span class="card-check">${icon('check', 12)}</span>
          </button>`,
        ).join('')}
      </div>
    </section>
    <section class="field-group ${isNone ? 'is-muted' : ''}">
      ${sectionTitle('纹彩', `<span class="field-value">${esc(TAINT_COLORS[s.taints.color]?.name ?? '')}</span>`)}
      ${swatchButtons(TAINT_COLORS, s.taints.color, 'taint-color', isNone)}
      ${isNone ? '<p class="field-note">先选择一种战纹，再为其调配颜色与浓淡。</p>' : ''}
    </section>
    <section class="field-group ${isNone ? 'is-muted' : ''}">
      ${sectionTitle('浓淡', '<span class="field-en">INTENSITY</span>')}
      <div class="slider-row">
        <div class="slider-head">
          <label for="slider-taints-opacity">显色浓度</label>
          <output for="slider-taints-opacity" data-output="taints.opacity">${s.taints.opacity}%</output>
        </div>
        <div class="slider-shell" style="--bed:url('${originalUi('slider-bed.webp')}');--knob:url('${originalUi('slider-knob.webp')}')">
          <input id="slider-taints-opacity" type="range" min="0" max="100" step="1" value="${s.taints.opacity}" data-group="taints" data-key="opacity" ${isNone ? 'disabled' : ''} style="--fill:${s.taints.opacity}%" aria-label="战纹显色浓度" />
        </div>
        <p class="slider-hint">让颜料像旧日刺青般隐约，或如新涂的朱砂般浓烈。</p>
      </div>
    </section>`;
}

function buildOutfitTab(s: CharacterState): string {
  const slotDef = SLOTS.find((x) => x.id === activeSlot) ?? SLOTS[0];
  const allItems = WARDROBE[activeSlot];
  const items = allItems.filter((it) => outfitFilter === 'all' || (it.source ?? 'official') === outfitFilter);
  const modCount = allItems.filter((it) => it.source === 'mod').length;
  const officialCount = allItems.length - modCount;
  const equipped = s.outfit[activeSlot];
  const equippedCount = SLOTS.filter((x) => s.outfit[x.id] !== 'none').length;
  const equippedBody = findItem('body', s.outfit.body);
  const equippedHead = findItem('head', s.outfit.head);
  return `
    ${tabIntro('outfit')}
    <div class="loadout-strip">
      <span class="loadout-label">当前搭配</span>
      <span class="loadout-chip">${esc(equippedBody.name)}</span>
      <span class="loadout-chip ghost">${equippedHead.id === 'none' ? '无头饰' : esc(equippedHead.name)}</span>
      <span class="loadout-count"><strong>${equippedCount}</strong> / 6 件</span>
    </div>
    <div class="outfit-filter-row" role="group" aria-label="按装备来源筛选">
      <span class="outfit-filter-label">装备来源</span>
      <button type="button" class="outfit-filter ${outfitFilter === 'all' ? 'active' : ''}" data-outfit-filter="all" aria-pressed="${outfitFilter === 'all'}">全部 <em>${allItems.length}</em></button>
      <button type="button" class="outfit-filter ${outfitFilter === 'official' ? 'active' : ''}" data-outfit-filter="official" aria-pressed="${outfitFilter === 'official'}">原版 <em>${officialCount}</em></button>
      <button type="button" class="outfit-filter outfit-filter--mod ${outfitFilter === 'mod' ? 'active' : ''}" data-outfit-filter="mod" aria-pressed="${outfitFilter === 'mod'}">MOD · CKE <em>${modCount}</em></button>
    </div>
    <div class="wardrobe-layout">
      <div class="slot-list" role="tablist" aria-label="装备栏位" aria-orientation="vertical">
        ${SLOTS.map(
          (sl) => `
          <button type="button" class="slot-btn ${sl.id === activeSlot ? 'active' : ''}" role="tab" aria-selected="${sl.id === activeSlot}" data-outfit-slot="${sl.id}">
            <span class="slot-icon">${slotIcon(sl.id, 21)}</span>
            <span class="slot-copy"><strong>${esc(sl.label)}</strong><small>${esc(sl.kicker)} · ${WARDROBE[sl.id].length}</small></span>
            <i class="slot-dot ${s.outfit[sl.id] !== 'none' && sl.id !== 'legs' && sl.id !== 'body' ? 'on' : ''}" aria-hidden="true"></i>
          </button>`,
        ).join('')}
      </div>
      <div class="wardrobe-main">
        <div class="wardrobe-heading">
          <div><span class="wardrobe-kicker">${esc(slotDef.kicker.toUpperCase())}</span><h3>${esc(slotDef.label)} <small>· ${esc(slotDef.hint)}</small></h3></div>
          <span class="wardrobe-count">${items.length === allItems.length ? `${items.length} 件` : `${items.length} / ${allItems.length} 件`}</span>
        </div>
        <div class="item-grid">
          ${items
            .map(
              (it) => `
            <button type="button" class="item-card ${it.id === equipped ? 'selected' : ''}" data-choice="outfit-item" data-value="${it.id}" data-source="${it.source ?? 'official'}" aria-pressed="${it.id === equipped}">
              <span class="item-orb" style="--sw:${safeColor(it.swatch)};--accent:${safeColor(it.accent, '#c9a15a')}">${slotIcon(activeSlot, 23)}</span>
              <span class="item-copy">
                <strong>${esc(it.name)}</strong>
                <small>${esc(it.caption)}</small>
                <span class="item-meta">${it.source === 'mod' ? `<i class="mod-badge">MOD · CKE</i><i>护甲 ${it.armor}</i>` : `<i>${esc(it.weight)}型</i>`}${it.id === equipped ? `<b>${icon('check', 11)}已装备</b>` : ''}</span>
              </span>
            </button>`,
            )
            .join('')}
        </div>
      </div>
    </div>`;
}

function buildTabHtml(group: GroupTab, s: CharacterState): string {
  switch (group) {
    case 'body':
      return buildBodyTab(s);
    case 'face':
      return buildFaceTab(s);
    case 'eyes':
      return buildEyesTab(s);
    case 'nose':
      return buildNoseTab(s);
    case 'mouth':
      return buildMouthTab(s);
    case 'hair':
      return buildHairTab(s);
    case 'taints':
      return buildTaintsTab(s);
    case 'outfit':
      return buildOutfitTab(s);
  }
}

function renderTab(resetScroll = false): void {
  const state = store.state;
  const previousScroll = tabContent.scrollTop;
  renderTabRail();
  tabContent.innerHTML = buildTabHtml(activeTab, state);
  tabContent.setAttribute('aria-labelledby', `tab-btn-${activeTab}`);
  tabContent.scrollTop = resetScroll ? 0 : previousScroll;
  const meta = GROUP_META[activeTab];
  const stepEl = document.querySelector<HTMLElement>('#panel-step');
  if (stepEl) stepEl.textContent = `${meta.index} / 08`;
}

function updateViewButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === currentView);
  });
}

function updateChrome(state: CharacterState): void {
  const previewName = document.querySelector<HTMLElement>('#preview-name');
  const previewMeta = document.querySelector<HTMLElement>('#preview-meta');
  if (previewName) previewName.textContent = state.name;
  if (previewMeta) previewMeta.textContent = `${genderLabel(state.gender)} · ${heightCm(state.height)} cm · ${findItem('body', state.outfit.body).name}`;
  if (document.activeElement !== heroNameInput) heroNameInput.value = state.name;
  document.querySelectorAll<HTMLButtonElement>('[data-action="undo"]').forEach((b) => (b.disabled = !store.canUndo));
  document.querySelectorAll<HTMLButtonElement>('[data-action="redo"]').forEach((b) => (b.disabled = !store.canRedo));
  presetCountBadge.textContent = String(BUILTIN_PRESETS.length + savedPresets.length);
  document.querySelector<HTMLButtonElement>('[data-action="toggle-auto"]')?.classList.toggle('active', stage.autoRotating);
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------
let saveTimer = 0;
let modelFrame = 0;

function scheduleModelRebuild(): void {
  if (modelFrame) return;
  modelFrame = requestAnimationFrame(() => {
    modelFrame = 0;
    try {
      character.rebuild(store.state);
      stage.markShadowDirty();
    } catch (err) {
      console.error('Model rebuild failed', err);
    }
  });
}

function persistNow(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.current, JSON.stringify(store.state));
    saveIndicator.textContent = '已自动保存到本机';
    saveIndicator.parentElement?.classList.add('saved');
  } catch {
    saveIndicator.textContent = '本机存储不可用';
    saveIndicator.parentElement?.classList.remove('saved');
  }
}

function scheduleSave(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    persistNow();
  }, 260);
}

function flushPendingSave(): void {
  if (!saveTimer) return;
  window.clearTimeout(saveTimer);
  saveTimer = 0;
  persistNow();
}

function saveUiPrefs(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ui, JSON.stringify({ tab: activeTab, slot: activeSlot } satisfies UiPrefs));
  } catch {
    /* ignore storage failures */
  }
  void hasUnsavedUi;
}

store.subscribe((state, meta) => {
  scheduleModelRebuild();
  scheduleSave();
  updateChrome(state);
  if (meta.kind !== 'update') renderTab(false);
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
const toastTimers = new Set<number>();
function showToast(message: string, tone: 'success' | 'info' | 'error' = 'success'): void {
  while (toastRoot.children.length >= 3) toastRoot.firstElementChild?.remove();
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `${icon(tone === 'error' ? 'info' : tone === 'info' ? 'sparkles' : 'check', 15)}<span>${esc(message)}</span>`;
  toastRoot.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const timer = window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => el.remove(), 280);
    toastTimers.delete(timer);
  }, 2600);
  toastTimers.add(timer);
}

function setTab(tab: GroupTab, moveCamera = true): void {
  if (!GROUPS.includes(tab)) return;
  activeTab = tab;
  saveUiPrefs();
  if (moveCamera) {
    currentView = VIEW_FOR_TAB[tab];
    stage.setView(currentView);
    stage.setAutoRotate(false);
    updateViewButtons();
    updateChrome(store.state);
  }
  renderTab(true);
  tabContent.scrollTo({ top: 0 });
}

function setView(view: CameraView): void {
  currentView = view;
  stage.setAutoRotate(false);
  stage.setView(view);
  updateViewButtons();
  updateChrome(store.state);
}

function applyChoice(choice: string, value: string): void {
  const s = store.state;
  let changed = false;
  switch (choice) {
    case 'gender': {
      const g: Gender = value === 'male' ? 'male' : 'female';
      if (g === s.gender) return;
      const def = createDefaultState(g);
      store.update((d) => {
        d.gender = g;
        d.voice = def.voice;
        d.voicePitch = def.voicePitch;
        d.height = def.height;
        d.weight = def.weight;
        d.build = def.build;
        d.face = cloneState(def.face);
        d.eyes = cloneState(def.eyes);
        d.nose = cloneState(def.nose);
        d.mouth = cloneState(def.mouth);
        const styles = hairStylesFor(g);
        if (!styles.some((h) => h.id === d.hair.style)) d.hair.style = def.hair.style;
        d.hair.beard = g === 'male'
          ? (BEARD_STYLES.some((b) => b.id === s.hair.beard && b.id !== 'b-none') ? s.hair.beard : def.hair.beard)
          : 'b-none';
      });
      showToast(`已切换为${genderLabel(g)}骨相与声线`, 'info');
      renderTab(false);
      return;
    }
    case 'skin': {
      const idx = clampNumber(Number(value), 0, SKIN_TONES.length - 1);
      changed = store.update((d) => { d.skin = idx; });
      break;
    }
    case 'eye-color': {
      const idx = clampNumber(Number(value), 0, EYE_COLORS.length - 1);
      changed = store.update((d) => { d.eyes.color = idx; });
      break;
    }
    case 'mouth-color': {
      const idx = clampNumber(Number(value), 0, LIP_COLORS.length - 1);
      changed = store.update((d) => { d.mouth.color = idx; });
      break;
    }
    case 'hair-style': {
      changed = store.update((d) => { d.hair.style = value; });
      break;
    }
    case 'hair-color': {
      const idx = clampNumber(Number(value), 0, HAIR_COLORS.length - 1);
      changed = store.update((d) => { d.hair.color = idx; });
      break;
    }
    case 'beard': {
      if (s.gender !== 'male') return;
      changed = store.update((d) => { d.hair.beard = value; });
      break;
    }
    case 'taint-style': {
      changed = store.update((d) => { d.taints.style = value; });
      break;
    }
    case 'taint-color': {
      if (s.taints.style === 'none') return;
      const idx = clampNumber(Number(value), 0, TAINT_COLORS.length - 1);
      changed = store.update((d) => { d.taints.color = idx; });
      break;
    }
    case 'outfit-item': {
      changed = store.update((d) => { d.outfit[activeSlot] = value; });
      break;
    }
    default:
      return;
  }
  void changed;
  renderTab(false);
}

function speakVoicePreview(): void {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    showToast('当前浏览器不支持语音试听', 'error');
    return;
  }
  try {
    synth.cancel();
    const s = store.state;
    const utter = new SpeechSynthesisUtterance('愿你的剑永不卷刃，旅人。');
    utter.lang = 'zh-CN';
    const pitchBase = s.gender === 'male' ? 0.45 : 0.95;
    const voiceShift = (s.voice - 2) * 0.11;
    utter.pitch = clampNumber(pitchBase + voiceShift + (s.voicePitch / 100) * 0.55, 0.15, 2);
    utter.rate = clampNumber(1.04 + (s.voicePitch - 50) * 0.0035 + (s.gender === 'male' ? -0.06 : 0), 0.7, 1.35);
    utter.volume = 0.95;
    const btn = document.querySelector<HTMLElement>('.listen-btn');
    btn?.classList.add('speaking');
    utter.onend = () => btn?.classList.remove('speaking');
    utter.onerror = () => btn?.classList.remove('speaking');
    synth.speak(utter);
    showToast('正在试听：愿你的剑永不卷刃，旅人。', 'info');
  } catch {
    showToast('语音试听初始化失败，请检查系统语音设置', 'error');
  }
}

function openModal(kind: Exclude<ModalKind, null>): void {
  modalState = kind;
  if (kind === 'export') {
    portraitDataUrl = '';
    renderExportLoading();
    void prepareExport();
  } else {
    renderModal();
  }
  modalRoot.hidden = false;
  modalRoot.classList.add('open');
  document.body.classList.add('modal-open');
}

function closeModal(): void {
  modalState = null;
  modalRoot.classList.remove('open');
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
  document.body.classList.remove('modal-open');
}

function modalShell(title: string, kicker: string, body: string, extraClass = ''): string {
  return `
    <div class="modal-backdrop" data-backdrop="true">
      <section class="modal-card ${extraClass}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="modal-head">
          <div><span class="modal-kicker">${kicker}</span><h2>${esc(title)}</h2></div>
          <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">${icon('close', 20)}</button>
        </header>
        ${body}
      </section>
    </div>`;
}

function presetCardHtml(p: Preset): string {
  const accent = safeColor(p.accent);
  const initial = Array.from(p.state.name || '角')[0] ?? '角';
  const isMod = p.collection === 'mod-cke';
  const subtitle = p.subtitle || `${findItem('body', p.state.outfit.body).name} · ${genderLabel(p.state.gender)}`;
  return `
    <div class="preset-card ${p.builtin ? 'builtin' : 'saved'}${isMod ? ' preset-card--mod' : ''}">
      <button type="button" class="preset-main" data-preset-id="${esc(p.id)}">
        <span class="preset-emblem" style="--accent:${accent}"><span>${esc(initial)}</span></span>
        <span class="preset-copy">
          <span class="preset-tag">${isMod ? 'MOD · CKE 馆藏预设' : p.builtin ? '原版馆藏预设' : '我的方案'}</span>
          <strong>${esc(p.name)}</strong>
          <small>${esc(subtitle)}</small>
          <em>${esc(p.state.name)} · ${genderLabel(p.state.gender)} · ${heightCm(p.state.height)} cm</em>
        </span>
      </button>
      ${p.builtin ? '' : `<button type="button" class="preset-delete" data-delete-preset="${esc(p.id)}" aria-label="删除方案 ${esc(p.name)}" title="删除方案">${icon('trash', 15)}</button>`}
    </div>`;
}

function renderPresetsModal(): void {
  const all = [...BUILTIN_PRESETS, ...savedPresets];
  const body = `
    <div class="preset-toolbar">
      <p>从一套完整的角色方案出发，或把当前的角色、妆容与整套装备存为你的私人方案。</p>
      <button type="button" class="btn btn-gold" data-action="open-save">${icon('plus', 16)}<span>另存当前角色</span></button>
    </div>
    <div class="mod-gallery-banner">
      <img src="./assets/ui/mod-amazonian-gallery.webp" alt="CalradiaKingdomExpansion 模组的原版角色插画" draggable="false" />
      <div class="mod-gallery-copy">
        <span>CKE · CALRADIA KINGDOM EXPANSION</span>
        <strong>已装 Mod 的角色资产已接入工坊</strong>
        <small>33 件真实装备模型与原贴图 · 1 套军阀预设 · 在衣橱中按来源筛选即可试穿</small>
      </div>
    </div>
    <div class="preset-section-label"><span>全部方案</span><i></i><span>${all.length} 套 · ${savedPresets.length} 套自定</span></div>
    <div class="preset-grid">${all.map(presetCardHtml).join('')}</div>
    <p class="modal-footnote">${icon('info', 13)}<span>载入方案会覆盖当前角色，但可以用撤销（Ctrl+Z）找回。自定方案只保存在这个浏览器中。</span></p>`;
  modalRoot.innerHTML = modalShell('方案库', 'PRESET LIBRARY', body, 'modal-wide');
}

function renderSaveModal(): void {
  const s = store.state;
  const defaultName = `${s.name} · 自定方案`;
  const body = `
    <form class="save-form" id="save-form" autocomplete="off">
      <label class="form-label" for="preset-name-input">方案名称</label>
      <input id="preset-name-input" class="text-input" type="text" maxlength="20" value="${esc(defaultName)}" placeholder="给这套造型起个名字" />
      <div class="save-summary">
        <div class="summary-avatar"><span>${esc(Array.from(s.name)[0] ?? '角')}</span></div>
        <div class="summary-copy">
          <strong>${esc(s.name)}</strong>
          <span>${genderLabel(s.gender)} · ${heightCm(s.height)} cm · ${esc(hairStylesFor(s.gender).find((x) => x.id === s.hair.style)?.name ?? '')}</span>
          <span>${esc(findItem('body', s.outfit.body).name)} / ${esc(findItem('head', s.outfit.head).name)} / ${esc(findItem('legs', s.outfit.legs).name)}</span>
        </div>
      </div>
      <p class="save-hint">${icon('info', 13)}<span>保存的是此刻的完整造型，之后可以随时从「方案库」重新载入或导出为 JSON。</span></p>
      <div class="form-actions">
        <button type="button" class="btn btn-stone" data-action="close-modal">取消</button>
        <button type="button" class="btn btn-gold" data-action="confirm-save">${icon('save', 16)}<span>存入方案库</span></button>
      </div>
    </form>`;
  modalRoot.innerHTML = modalShell('保存当前方案', 'SAVE LOOK', body, 'modal-small');
  window.setTimeout(() => {
    const input = document.querySelector<HTMLInputElement>('#preset-name-input');
    input?.focus();
    input?.select();
  }, 60);
}

function renderModal(): void {
  if (modalState === 'presets') renderPresetsModal();
  else if (modalState === 'save') renderSaveModal();
}

function confirmSavePreset(): void {
  const input = document.querySelector<HTMLInputElement>('#preset-name-input');
  const name = (input?.value ?? '').trim().slice(0, 20);
  if (!name) {
    input?.focus();
    input?.classList.add('invalid');
    showToast('请先给方案起一个名字', 'error');
    return;
  }
  const state = cloneState(store.state);
  const bodyItem = findItem('body', state.outfit.body);
  const headItem = findItem('head', state.outfit.head);
  const saved: SavedPreset = {
    id: `saved-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name,
    subtitle: `${genderLabel(state.gender)} · ${bodyItem.name}${headItem.id === 'none' ? '' : ` · ${headItem.name}`}`,
    accent: bodyItem.swatch,
    state,
    builtin: false,
    createdAt: Date.now(),
  };
  savedPresets = [saved, ...savedPresets].slice(0, 30);
  const persisted = persistSavedPresets(savedPresets);
  updateChrome(store.state);
  closeModal();
  showToast(persisted ? `方案「${name}」已存入方案库` : `已存入本次会话（浏览器存储不可用）`, persisted ? 'success' : 'info');
}

function applyPresetById(id: string): void {
  const preset = [...BUILTIN_PRESETS, ...savedPresets].find((p) => p.id === id);
  if (!preset) return;
  store.replace(cloneState(preset.state));
  closeModal();
  showToast(`已载入「${preset.name}」`, 'success');
}

function deleteSavedPreset(id: string): void {
  const target = savedPresets.find((p) => p.id === id);
  if (!target) return;
  savedPresets = savedPresets.filter((p) => p.id !== id);
  persistSavedPresets(savedPresets);
  updateChrome(store.state);
  renderPresetsModal();
  showToast(`已删除方案「${target.name}」`, 'info');
}

function renderExportLoading(): void {
  const body = `
    <div class="export-loading">
      <span class="quill-spinner">${icon('camera', 28)}</span>
      <strong>正在为角色绘制肖像…</strong>
      <p>这通常只需要一瞬，请稍候。</p>
    </div>`;
  modalRoot.innerHTML = modalShell('导出角色', 'PORTRAIT & DATA', body, 'modal-mid');
}

function renderExportError(): void {
  const body = `
    <div class="export-loading error">
      <span class="quill-spinner">${icon('info', 28)}</span>
      <strong>肖像绘制没有完成</strong>
      <p>可能是浏览器暂时无法读取 WebGL 画布。你仍然可以导出方案 JSON，稍后再试一次。</p>
      <button type="button" class="btn btn-gold" data-action="retry-export">${icon('reset', 16)}<span>重新绘制</span></button>
    </div>`;
  modalRoot.innerHTML = modalShell('导出角色', 'PORTRAIT & DATA', body, 'modal-mid');
}

function renderExportContent(): void {
  if (modalState !== 'export') return;
  const s = store.state;
  const body = `
    <div class="export-layout">
      <div class="portrait-frame">
        <img src="${portraitDataUrl}" alt="${esc(s.name)} 的角色肖像卡" />
        <span class="portrait-caption">900 × 1125 · PNG 角色卡</span>
      </div>
      <div class="export-side">
        <span class="modal-kicker">YOUR CHARACTER</span>
        <h3>${esc(s.name)}</h3>
        <p class="export-lede">${genderLabel(s.gender)} · ${heightCm(s.height)} cm<br />${esc(findItem('body', s.outfit.body).name)} / ${esc(findItem('head', s.outfit.head).name)}</p>
        <button type="button" class="btn btn-gold full" data-action="download-portrait">${icon('downloadCard', 18)}<span>下载角色卡 PNG</span></button>
        <button type="button" class="btn btn-stone full" data-action="download-json">${icon('download', 16)}<span>导出方案 JSON</span></button>
        <div class="export-rule"><i></i><span>或恢复之前的方案</span><i></i></div>
        <label class="btn btn-dashed full" for="import-file">${icon('upload', 16)}<span>导入方案 JSON</span></label>
        <input id="import-file" class="visually-hidden" type="file" accept=".json,application/json" />
        <p class="export-note">${icon('shield', 14)}<span>造型只保存在这台设备的浏览器里。导入、导出均不经过任何服务器。</span></p>
      </div>
    </div>`;
  modalRoot.innerHTML = modalShell('导出角色', 'PORTRAIT & DATA', body, 'modal-export');
}

async function prepareExport(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  try {
    portraitDataUrl = await buildPortraitDataUrl();
    renderExportContent();
  } catch (err) {
    console.warn('Portrait export failed', err);
    renderExportError();
  }
}

async function buildPortraitDataUrl(): Promise<string> {
  try {
    await document.fonts.ready;
  } catch {
    /* drawing can proceed with fallback fonts */
  }
  const W = 900;
  const H = 1125;
  const raw = await stage.capturePortrait(W, H);
  const img = new Image();
  img.src = raw;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, W, H);
  const s = store.state;

  // Pressed corners and fine gold frame.
  ctx.save();
  ctx.strokeStyle = 'rgba(224, 183, 109, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(24.5, 24.5, W - 49, H - 49);
  ctx.strokeStyle = 'rgba(224, 183, 109, 0.18)';
  ctx.lineWidth = 1;
  ctx.strokeRect(34.5, 34.5, W - 69, H - 69);
  const corner = 24;
  for (const [x, y, sx, sy] of [[24, 24, 1, 1], [W - 24, 24, -1, 1], [24, H - 24, 1, -1], [W - 24, H - 24, -1, -1]] as const) {
    ctx.fillStyle = '#0d0b09';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + sx * corner, y);
    ctx.lineTo(x, y + sy * corner);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(224,183,109,.7)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();

  // Top brand mark.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(233, 209, 167, 0.92)';
  ctx.font = '600 26px "Noto Serif SC Variable", "Microsoft YaHei", serif';
  ctx.fillText('卡 拉 迪 亚 工 坊', W / 2, 62);
  ctx.fillStyle = 'rgba(203, 165, 103, 0.65)';
  ctx.font = '500 12px "Segoe UI", "Microsoft YaHei", sans-serif';
  const spaced = 'CALRADIA ATELIER';
  ctx.fillText(spaced.split('').join('\u2009'), W / 2, 82);
  ctx.strokeStyle = 'rgba(210, 172, 103, 0.38)';
  ctx.lineWidth = 1;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * 185, 58);
    ctx.lineTo(W / 2 + side * 295, 58);
    ctx.stroke();
    ctx.save();
    ctx.translate(W / 2 + side * 172, 58);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(210, 172, 103, 0.68)';
    ctx.fillRect(-3.5, -3.5, 7, 7);
    ctx.restore();
  }

  // Bottom gradient for typography.
  const grad = ctx.createLinearGradient(0, H - 360, 0, H);
  grad.addColorStop(0, 'rgba(6, 6, 6, 0)');
  grad.addColorStop(0.55, 'rgba(6, 6, 6, 0.76)');
  grad.addColorStop(1, 'rgba(6, 6, 6, 0.97)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, H - 360, W, 360);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f2e2c5';
  ctx.font = '700 62px "Noto Serif SC Variable", "Microsoft YaHei", serif';
  ctx.fillText(s.name, 64, 1004);
  ctx.fillStyle = '#d6ae70';
  ctx.font = '500 21px "Noto Serif SC Variable", "Microsoft YaHei", serif';
  const subtitle = `${genderLabel(s.gender)}　·　${heightCm(s.height)} cm　·　${findItem('body', s.outfit.body).name}`;
  ctx.fillText(subtitle, 66, 1046);
  ctx.fillStyle = 'rgba(206, 184, 146, 0.55)';
  ctx.font = '500 11px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText('CHARACTER PORTRAIT  /  CALRADIA WARDROBE', 66, 1081);
  // Decorative rule beneath name block.
  ctx.fillStyle = 'rgba(214, 174, 112, 0.55)';
  ctx.fillRect(66, 994, 34, 2);

  // Wax-seal style seal at the lower right.
  ctx.save();
  ctx.translate(W - 108, 1020);
  ctx.strokeStyle = 'rgba(222, 183, 112, 0.68)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(222, 183, 112, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(237, 211, 163, 0.9)';
  ctx.font = '600 20px "Noto Serif SC Variable", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('工坊', 0, 1);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFilename(name: string): string {
  return (name || '角色').replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 32);
}

function downloadPortrait(): void {
  if (!portraitDataUrl) return;
  const a = document.createElement('a');
  a.href = portraitDataUrl;
  a.download = `卡拉迪亚工坊-${safeFilename(store.state.name)}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('角色卡 PNG 已开始下载');
}

function downloadJson(): void {
  const payload = {
    app: 'calradia-wardrobe',
    version: 1,
    exportedAt: new Date().toISOString(),
    state: store.state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, `卡拉迪亚工坊-${safeFilename(store.state.name)}-方案.json`);
  showToast('方案 JSON 已开始下载');
}

async function importJsonFile(file: File): Promise<void> {
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('文件过大');
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    let candidate: unknown = parsed;
    if (parsed && typeof parsed === 'object' && 'state' in parsed) candidate = (parsed as { state?: unknown }).state;
    if (!candidate || typeof candidate !== 'object' || !('face' in candidate) || !('outfit' in candidate)) throw new Error('格式不符');
    const next = normalizeCharacter(candidate);
    store.replace(next);
    closeModal();
    showToast(`已导入「${next.name}」的角色方案`);
  } catch (err) {
    console.warn('Import failed', err);
    showToast('导入失败：请选择由卡拉迪亚工坊导出的方案 JSON', 'error');
  }
}

function handleAction(action: string, el: HTMLElement): void {
  switch (action) {
    case 'undo':
      if (store.undo()) showToast('已撤销上一步', 'info');
      break;
    case 'redo':
      if (store.redo()) showToast('已重做', 'info');
      break;
    case 'random-all': {
      store.replace(randomizeEverything(store.state));
      currentView = 'full';
      stage.setView('full');
      stage.setAutoRotate(false);
      updateViewButtons();
      updateChrome(store.state);
      tabContent.scrollTop = 0;
      showToast('已随机生成一名新角色');
      break;
    }
    case 'random-group':
      store.replace(randomizeGroup(store.state, activeTab));
      showToast(`已随机「${GROUP_META[activeTab].title}」`);
      break;
    case 'reset-group':
      store.replace(resetGroup(store.state, activeTab));
      showToast(`已还原「${GROUP_META[activeTab].title}」的默认设置`, 'info');
      break;
    case 'reset-all':
      store.replace(resetEverything(store.state));
      currentView = 'full';
      stage.setView('full');
      stage.setAutoRotate(false);
      updateViewButtons();
      updateChrome(store.state);
      showToast('已还原当前性别的默认形象', 'info');
      break;
    case 'toggle-auto': {
      stage.setAutoRotate(!stage.autoRotating);
      updateChrome(store.state);
      showToast(stage.autoRotating ? '自动旋转已开启，再点一次可停下' : '自动旋转已关闭', 'info');
      break;
    }
    case 'jump-outfit':
      setTab('outfit');
      currentView = 'full';
      stage.setView('full');
      updateViewButtons();
      break;
    case 'step-voice': {
      const dir = Number(el.dataset.dir) >= 0 ? 1 : -1;
      const next = clampNumber(store.state.voice + dir, 1, 4);
      if (next === store.state.voice) return;
      store.update((d) => { d.voice = next; });
      renderTab(false);
      break;
    }
    case 'voice-preview':
      speakVoicePreview();
      break;
    case 'open-presets':
      openModal('presets');
      break;
    case 'open-save':
      openModal('save');
      break;
    case 'open-export':
      openModal('export');
      break;
    case 'confirm-save':
      confirmSavePreset();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'retry-export':
      portraitDataUrl = '';
      renderExportLoading();
      void prepareExport();
      break;
    case 'download-portrait':
      downloadPortrait();
      break;
    case 'download-json':
      downloadJson();
      break;
    case 'reset-view':
      setView('full');
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// DOM events
// ---------------------------------------------------------------------------
app.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  if (target.dataset.backdrop === 'true' && target === event.target) {
    closeModal();
    return;
  }
  const tabButton = target.closest<HTMLElement>('[data-tab]');
  if (tabButton?.dataset.tab) {
    setTab(tabButton.dataset.tab as GroupTab);
    return;
  }
  const viewButton = target.closest<HTMLElement>('[data-view]');
  if (viewButton?.dataset.view) {
    setView(viewButton.dataset.view as CameraView);
    return;
  }
  const slotButton = target.closest<HTMLElement>('[data-outfit-slot]');
  if (slotButton?.dataset.outfitSlot) {
    activeSlot = slotButton.dataset.outfitSlot as SlotId;
    saveUiPrefs();
    renderTab(false);
    return;
  }
  const filterButton = target.closest<HTMLElement>('[data-outfit-filter]');
  if (filterButton?.dataset.outfitFilter) {
    outfitFilter = filterButton.dataset.outfitFilter as typeof outfitFilter;
    tabContent.scrollTop = 0;
    renderTab(false);
    return;
  }
  const presetDelete = target.closest<HTMLElement>('[data-delete-preset]');
  if (presetDelete?.dataset.deletePreset) {
    deleteSavedPreset(presetDelete.dataset.deletePreset);
    return;
  }
  const presetMain = target.closest<HTMLElement>('[data-preset-id]');
  if (presetMain?.dataset.presetId) {
    applyPresetById(presetMain.dataset.presetId);
    return;
  }
  const choice = target.closest<HTMLElement>('[data-choice]');
  if (choice?.dataset.choice && choice.dataset.value !== undefined) {
    if ((choice as HTMLButtonElement).disabled) return;
    applyChoice(choice.dataset.choice, choice.dataset.value);
    return;
  }
  const actionEl = target.closest<HTMLElement>('[data-action]');
  if (actionEl?.dataset.action) {
    handleAction(actionEl.dataset.action, actionEl);
  }
});

app.addEventListener('input', (event) => {
  const target = event.target as HTMLElement;
  if (target === heroNameInput) {
    const value = heroNameInput.value;
    store.update((d) => { d.name = value; }, { coalesceKey: 'hero-name' });
    return;
  }
  if (target.id === 'preset-name-input') {
    target.classList.remove('invalid');
    return;
  }
  if (target instanceof HTMLInputElement && target.type === 'range' && target.dataset.group && target.dataset.key) {
    const group = target.dataset.group;
    const key = target.dataset.key;
    const value = clampNumber(Number(target.value), 0, 100);
    target.style.setProperty('--fill', `${value}%`);
    const out = target.closest('.slider-row')?.querySelector<HTMLOutputElement>('output');
    if (out) out.textContent = group === 'taints' && key === 'opacity' ? `${value}%` : sliderDisplay(group, key, value);
    store.update(
      (d) => {
        if (group === 'body') (d as unknown as Record<string, number>)[key] = value;
        else (d[group as 'face' | 'eyes' | 'nose' | 'mouth' | 'taints'] as unknown as Record<string, number>)[key] = value;
      },
      { coalesceKey: `slider.${group}.${key}` },
    );
  }
});

app.addEventListener('change', (event) => {
  const target = event.target as HTMLElement;
  if (target instanceof HTMLInputElement && target.id === 'import-file') {
    const file = target.files?.[0];
    target.value = '';
    if (file) void importJsonFile(file);
  }
});

heroNameInput.addEventListener('blur', () => {
  const trimmed = heroNameInput.value.trim();
  if (trimmed && trimmed !== store.state.name) {
    store.update((d) => { d.name = trimmed; });
  }
  heroNameInput.value = store.state.name;
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modalState) {
    event.preventDefault();
    closeModal();
    return;
  }
  if (modalState === 'save' && event.key === 'Enter') {
    event.preventDefault();
    confirmSavePreset();
    return;
  }
  const el = event.target as HTMLElement | null;
  const typing = !!el && (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  const mod = event.ctrlKey || event.metaKey;
  if (mod && !typing && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) { if (store.redo()) showToast('已重做', 'info'); }
    else if (store.undo()) showToast('已撤销上一步', 'info');
  } else if (mod && !typing && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    if (store.redo()) showToast('已重做', 'info');
  }
});

// Double-clicking the canvas resets the camera inside Stage; keep the dock in sync.
stage.renderer.domElement.addEventListener('dblclick', () => {
  currentView = 'full';
  updateViewButtons();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushPendingSave();
  }
});
window.addEventListener('beforeunload', flushPendingSave);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
renderTab(true);
updateViewButtons();
updateChrome(store.state);
character.rebuild(store.state);
stage.markShadowDirty();
if (document.fonts?.ready) {
  void document.fonts.ready.then(() => {
    // Canvas labels and the 2D UI both benefit from a layout pass after the CJK face loads.
    try { stage.resize(); } catch { /* noop */ }
  });
}
void bootCharacter();

async function bootCharacter(): Promise<void> {
  const loader = document.querySelector<HTMLDivElement>('#stage-loader');
  try {
    await character.init(store.state);
    stage.markShadowDirty();
    app.classList.add('assets-ready');
    if (loader) loader.hidden = true;
  } catch (err) {
    console.error('[atelier] original assets failed to load', err);
    app.classList.add('assets-error');
    if (loader) {
      loader.classList.add('failed');
      const title = loader.querySelector('strong');
      const detail = loader.querySelector('small');
      if (title) title.textContent = '原版模型加载失败';
      if (detail) detail.textContent = err instanceof Error ? err.message : String(err);
    }
    showToast('原版模型加载失败，请确认资源目录完整', 'error');
  }
}

// Small debug surface used by the browser QA scripts and helpful in devtools.
(window as unknown as { __atelier?: unknown }).__atelier = {
  store,
  stage,
  character,
  openModal,
  closeModal,
  setTab,
  setView,
  buildPortraitDataUrl,
  get activeTab() { return activeTab; },
  get activeSlot() { return activeSlot; },
  get outfitFilter() { return outfitFilter; },
  get savedPresets() { return savedPresets; },
};
