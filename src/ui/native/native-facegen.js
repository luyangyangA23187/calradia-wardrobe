/* =====================================================================
 * native-facegen.js — production-importable Bannerlord 1.5.7 FaceGen UI
 * ---------------------------------------------------------------------
 * Dependency-free ES module. Usage:
 *
 *   import { renderNativeFacegen } from './ui/native/native-facegen.js';
 *   import './ui/native/native-facegen.css';
 *
 *   const ui = renderNativeFacegen(document.getElementById('mount'), {
 *     assetBase: '/assets/ui/native/',            // copied asset folder
 *     locale: 'zh',                               // 'zh' | 'en' (zh-CN/en-US work too)
 *     state: { tab: 0, values: { ... }, dressed: true },
 *     tabs: [ bodyTab, faceTab, eyesTab, noseTab, mouthTab, hairTab, taintTab ],
 *     onChange, onTabChange, onRandom, onReset, onRandomAll, onResetAll,
 *     onUndo, onRedo, onWardrobe, onVoicePreview, onBack, onDone,
 *   });
 *
 * The module ships NO game data and NO demo sliders. Every option, label,
 * palette, count and range comes from props.tabs (see README.md). The host
 * owns the state store: user edits call onChange/onTabChange and are reflected
 * by calling ui.render(nextState) or ui.setState(nextState). If handlers are
 * omitted, the component falls back to sensible internal behaviour (local
 * value edits, deterministic resets, internal undo/redo of edits).
 * ===================================================================== */

export const VERSION = '1.0.0';

const DEFAULT_ASSET_BASE = '/assets/ui/native/';
let instanceSeq = 0;

/* ---------- static vocabulary (UI chrome only; NOT gameplay option data) ---------- */
const DEFAULT_TABS = [
  { id: 'body', icon: 'Body', layout: 'body', label: { zh: '身体', en: 'Body' } },
  { id: 'face', icon: 'Face', layout: 'rows', label: { zh: '脸', en: 'Face' } },
  { id: 'eyes', icon: 'Eyes', layout: 'rows', label: { zh: '眼睛', en: 'Eyes' } },
  { id: 'nose', icon: 'Nose', layout: 'list', label: { zh: '鼻子', en: 'Nose' } },
  { id: 'mouth', icon: 'Mouth', layout: 'rows', label: { zh: '嘴', en: 'Mouth' } },
  { id: 'hair', icon: 'Hair', layout: 'picker', label: { zh: '头发', en: 'Hair' } },
  { id: 'taint', icon: 'Taint', layout: 'picker', label: { zh: '战痕', en: 'Markings' } },
];

const CHROME = {
  zh: {
    title: '自定义角色',
    tabsAria: '外观分类',
    toolbarAria: '外观编辑工具',
    actions: { random: '随机', randomAll: '全部随机', reset: '重置本页', resetAll: '全部重置', undo: '撤销', redo: '重做', wardrobe: '换装' },
    back: '返回', done: '完成', voicePreview: '试听声音', previous: '上一个', next: '下一个', noOptions: '暂无可用选项',
  },
  en: {
    title: 'Character Customization',
    tabsAria: 'Appearance categories',
    toolbarAria: 'Appearance editing tools',
    actions: { random: 'Randomize', randomAll: 'Randomize all', reset: 'Reset this page', resetAll: 'Reset all', undo: 'Undo', redo: 'Redo', wardrobe: 'Wardrobe' },
    back: 'Back', done: 'Done', voicePreview: 'Play voice sample', previous: 'Previous', next: 'Next', noOptions: 'No options available',
  },
};

const ALIASES = {
  number: 'numeric', numberselector: 'numeric', numericselector: 'numeric', numberselectorcontrol: 'numeric', 'numeric-selector': 'numeric',
  swatch: 'color', swatches: 'color', palette: 'color', colorpalette: 'color', colorgrid: 'color', swatchgrid: 'color',
  thumbnails: 'grid', thumbnailgrid: 'grid', thumbgrid: 'grid', icongrid: 'grid', icons: 'grid',
  card: 'cards', cardselector: 'cards', radiocards: 'cards', slider: 'slider', numeric: 'numeric', color: 'color', grid: 'grid', cards: 'cards',
};
const VALID_TYPES = new Set(['cards', 'slider', 'numeric', 'color', 'grid']);

const ASSET_VARS = {
  '--nfg-panel': 'panel/character_creation_panel.png',
  '--nfg-panel-extension': 'panel/character_creation_panel_extension.png',
  '--nfg-ext-button': 'panel/character_creation_panel_extension_button.png',
  '--nfg-card': 'panel/facegen_card.png',
  '--nfg-card-selected': 'panel/facegen_card_selected.png',
  '--nfg-scroll-grad': 'panel/character_creation_scroll_gradient.png',
  '--nfg-switcher': 'panel/switcher.png',
  '--nfg-arrow': 'panel/switcher_arrow_left.png',
  '--nfg-voice-button': 'ui/VoiceSampleButton.png',
  '--nfg-slider-knob': 'slider/standart_slider_knob.png',
  '--nfg-slider-knob-hover': 'slider/standart_slider_knob_hover.png',
  '--nfg-color-box': 'panel/color_box.png',
  '--nfg-color-box-selection': 'panel/color_box_selection.png',
  '--nfg-prev': 'panel/prev_button.png',
  '--nfg-prev-hover': 'panel/prev_button_hover.png',
  '--nfg-done': 'panel/done_button_400x64.png',
  '--nfg-done-hover': 'panel/done_button_hover_400x64.png',
  '--nfg-clothes-on': 'panel/clothes_on_tint.png',
  '--nfg-clothes-off': 'panel/clothes_off_tint.png',
  '--nfg-tooltip-frame': 'tooltip/tooltip_frame.png',
};

const UI_FONT = '"NfgFiraSans", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "SimHei", Arial, sans-serif';
const TITLE_FONT = '"Palatino Linotype", "Book Antiqua", Palatino, "SimSun", "Songti SC", "Noto Serif CJK SC", Georgia, serif';

/* ---------- tiny helpers ---------- */
function isZhLocale(locale) { return String(locale || 'zh').toLowerCase().startsWith('zh'); }
function chromeFor(locale) { return isZhLocale(locale) ? CHROME.zh : CHROME.en; }
function esc(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
function sameValue(a, b) { return a === b || (a != null && b != null && String(a) === String(b)); }
function cssUrl(url) { return 'url("' + String(url).replace(/"/g, '\\"') + '")'; }
function normalizeBase(base) {
  let b = base === undefined || base === null ? DEFAULT_ASSET_BASE : String(base);
  b = b.replace(/\\/g, '/');
  if (!b.endsWith('/')) b += '/';
  return b;
}
function pickLocale(value, locale, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    const wanted = [locale, String(locale).toLowerCase(), String(locale).toLowerCase().split('-')[0], isZhLocale(locale) ? 'zh' : 'en', isZhLocale(locale) ? 'cn' : null, 'en', 'zh'];
    for (const key of wanted) {
      if (key && typeof value[key] === 'string' && value[key].length) return value[key];
    }
    for (const v of Object.values(value)) if (typeof v === 'string' && v.length) return v;
  }
  return fallback;
}
function labelOf(obj, locale, fallback) {
  const direct = pickLocale(obj && obj.label, locale, undefined);
  if (direct !== undefined) return direct;
  if (obj && obj.labelZh !== undefined && isZhLocale(locale)) { const z = pickLocale(obj.labelZh, locale, undefined); if (z !== undefined) return z; }
  if (obj && obj.labelEn !== undefined && !isZhLocale(locale)) { const e = pickLocale(obj.labelEn, locale, undefined); if (e !== undefined) return e; }
  if (obj && obj.labelZh !== undefined) { const z = pickLocale(obj.labelZh, locale, undefined); if (z !== undefined) return z; }
  if (obj && obj.labelEn !== undefined) { const e = pickLocale(obj.labelEn, locale, undefined); if (e !== undefined) return e; }
  return fallback !== undefined ? fallback : (obj && obj.id !== undefined ? String(obj.id) : '');
}
function countDecimals(n) {
  const s = String(n);
  if (s.includes('e-')) return Math.min(12, Number(s.split('e-')[1]) || 0);
  const parts = s.split('.');
  return parts[1] ? parts[1].length : 0;
}

/* ---------- control normalisation ---------- */
function normalizeType(type) {
  const raw = String(type === undefined || type === null ? '' : type).trim();
  return ALIASES[raw.toLowerCase()] || raw;
}

function normalizeControl(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') throw new Error('[native-facegen] control ' + fallbackId + ' must be an object');
  const rawType = raw.type !== undefined ? raw.type : (raw.kind !== undefined ? raw.kind : (typeof raw.format === 'string' ? raw.format : undefined));
  const type = normalizeType(rawType);
  if (!VALID_TYPES.has(type)) throw new Error('[native-facegen] control "' + fallbackId + '" has unsupported type "' + rawType + '" (expected cards|slider|numeric|color|grid)');
  const id = raw.id !== undefined && raw.id !== null ? String(raw.id) : fallbackId;
  const base = { id, type, label: raw.label, labelZh: raw.labelZh, labelEn: raw.labelEn, disabled: !!raw.disabled };

  if (type === 'slider' || type === 'numeric') {
    let min = Number(raw.min !== undefined ? raw.min : 0);
    let max = Number(raw.max !== undefined ? raw.max : (type === 'slider' ? 1 : 100));
    if (!Number.isFinite(min)) min = 0;
    if (!Number.isFinite(max)) max = min;
    if (max < min) { const t = min; min = max; max = t; }
    let step = Number(raw.step !== undefined ? raw.step : (type === 'slider' ? 0.01 : 1));
    if (!Number.isFinite(step) || step <= 0) step = 1;
    const c = {
      ...base, min, max, step,
      format: typeof raw.format === 'function' ? raw.format : null,
      displayOffset: Number(raw.displayOffset !== undefined ? raw.displayOffset : 0) || 0,
      preview: raw.preview === true || (raw.preview && typeof raw.preview === 'object') ? raw.preview : null,
    };
    const dv = raw.defaultValue !== undefined ? raw.defaultValue : (raw.value !== undefined ? raw.value : (type === 'slider' ? min + (max - min) * 0.5 : min));
    c.defaultValue = snapValue(c, dv);
    return c;
  }

  if (type === 'cards') {
    const rawOptions = Array.isArray(raw.options) ? raw.options : [];
    const options = rawOptions.map((o, i) => {
      if (typeof o === 'string') return { value: i, label: o, icon: null, glyphOffsetY: 0 };
      const opt = o && typeof o === 'object' ? o : {};
      let label = opt.label;
      if (label === undefined && (opt.labelZh !== undefined || opt.labelEn !== undefined)) label = { zh: opt.labelZh, en: opt.labelEn };
      return {
        value: opt.value !== undefined ? opt.value : i,
        label,
        icon: opt.icon !== undefined ? opt.icon : (opt.image !== undefined ? opt.image : null),
        glyphOffsetY: Number(opt.glyphOffsetY !== undefined ? opt.glyphOffsetY : (opt.yOffset !== undefined ? opt.yOffset : 0)) || 0,
      };
    });
    const c = { ...base, options, format: null };
    c.defaultValue = sanitizeValue(c, raw.defaultValue !== undefined ? raw.defaultValue : (raw.value !== undefined ? raw.value : (options[0] ? options[0].value : undefined)));
    return c;
  }

  if (type === 'color') {
    const rawOptions = raw.options !== undefined ? raw.options : (raw.colors !== undefined ? raw.colors : (raw.swatches !== undefined ? raw.swatches : raw.palette));
    const options = (Array.isArray(rawOptions) ? rawOptions : []).map((o, i) => {
      if (typeof o === 'string') return { value: i, color: o, image: null, label: undefined };
      const opt = o && typeof o === 'object' ? o : {};
      return {
        value: opt.value !== undefined ? opt.value : i,
        color: opt.color !== undefined ? opt.color : (opt.hex !== undefined ? opt.hex : '#888888'),
        image: opt.image !== undefined ? opt.image : null,
        label: opt.label,
      };
    });
    const c = { ...base, options, format: null };
    c.defaultValue = sanitizeValue(c, raw.defaultValue !== undefined ? raw.defaultValue : (raw.value !== undefined ? raw.value : (raw.defaultIndex !== undefined ? raw.defaultIndex : (options[0] ? options[0].value : 0))));
    return c;
  }

  // grid
  let options = [];
  if (Array.isArray(raw.options)) {
    options = raw.options.map((o, i) => {
      if (typeof o === 'string') return { value: i, image: o, label: undefined };
      const opt = o && typeof o === 'object' ? o : {};
      return { value: opt.value !== undefined ? opt.value : i, image: opt.image, label: opt.label };
    });
  } else if (raw.imagePattern !== undefined || Array.isArray(raw.images) || typeof raw.imagePattern === 'function') {
    const images = Array.isArray(raw.images) ? raw.images : null;
    const pattern = raw.imagePattern;
    const count = Number(raw.count !== undefined ? raw.count : (images ? images.length : 0));
    for (let i = 0; i < count; i++) {
      let image;
      if (images) image = images[i];
      else if (typeof pattern === 'function') image = pattern(i);
      else image = String(pattern).replace(/\{i\}/g, String(i)).replace(/\{index\}/g, String(i));
      const label = typeof raw.optionLabel === 'function' ? raw.optionLabel(i) : undefined;
      options.push({ value: i, image, label });
    }
  }
  const c = { ...base, options, format: null };
  c.defaultValue = sanitizeValue(c, raw.defaultValue !== undefined ? raw.defaultValue : (raw.value !== undefined ? raw.value : (raw.defaultIndex !== undefined ? raw.defaultIndex : (options[0] ? options[0].value : 0))));
  return c;
}

function roundToStep(value, c) {
  const step = c.step > 0 ? c.step : 1;
  const rounded = c.min + Math.round((value - c.min) / step) * step;
  const dec = Math.min(12, Math.max(countDecimals(step), countDecimals(c.min)));
  return clamp(Number(rounded.toFixed(dec)), c.min, c.max);
}
function snapValue(c, raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return clamp(Number(c.defaultValue) || c.min, c.min, c.max);
  return roundToStep(clamp(n, c.min, c.max), c);
}
function sanitizeValue(c, raw) {
  if (c.type === 'slider' || c.type === 'numeric') return snapValue(c, raw);
  const opts = c.options || [];
  for (const o of opts) if (sameValue(o.value, raw)) return o.value;
  return c.defaultValue;
}

function normalizeTabs(input) {
  const source = Array.isArray(input) && input.length ? input.slice(0, 7) : DEFAULT_TABS;
  return source.map((t, i) => {
    const base = DEFAULT_TABS[i] || DEFAULT_TABS[6];
    const raw = t && typeof t === 'object' ? t : {};
    const id = raw.id !== undefined && raw.id !== null ? String(raw.id) : base.id;
    const tab = {
      id,
      icon: raw.icon || base.icon,
      layout: ['body', 'rows', 'list', 'picker'].includes(raw.layout) ? raw.layout : base.layout,
      label: raw.label !== undefined ? raw.label : { zh: raw.labelZh !== undefined ? raw.labelZh : pickLocale(base.label, 'zh', base.id), en: raw.labelEn !== undefined ? raw.labelEn : pickLocale(base.label, 'en', base.id) },
      labelZh: raw.labelZh, labelEn: raw.labelEn,
      controls: [],
    };
    const controls = Array.isArray(raw.controls) ? raw.controls : [];
    tab.controls = controls.map((c, ci) => normalizeControl(c, tab.id + '-' + ci));
    return tab;
  });
}
function indexControls(tabs) {
  const controlMap = new Map();
  const controlTab = new Map();
  tabs.forEach((tab, ti) => tab.controls.forEach((c) => {
    if (controlMap.has(c.id)) throw new Error('[native-facegen] duplicate control id "' + c.id + '"');
    controlMap.set(c.id, c);
    controlTab.set(c.id, ti);
  }));
  return { controlMap, controlTab };
}

/* ---------- font injection (one @font-face per asset base) ---------- */
const fontStyles = new Map();
function ensureFont(assetBase, assetUrl) {
  if (typeof document === 'undefined') return;
  const existing = fontStyles.get(assetBase);
  const url = assetUrl('fonts/FiraSansExtraCondensed-Regular-latin.woff2');
  if (existing && existing.isConnected) return;
  const style = document.createElement('style');
  style.setAttribute('data-nfg-font', assetBase);
  style.textContent = '@font-face{font-family:"NfgFiraSans";font-style:normal;font-weight:400;font-display:swap;src:url("' + url.replace(/"/g, '\\"') + '") format("woff2");}';
  document.head.appendChild(style);
  fontStyles.set(assetBase, style);
}

/* =====================================================================
 * renderNativeFacegen
 * ===================================================================== */
export function renderNativeFacegen(root, props = {}) {
  if (!root || root.nodeType !== 1) throw new Error('[native-facegen] renderNativeFacegen(root, props): root must be an Element');
  const uid = 'nfg' + (++instanceSeq);
  const previousStyleAttr = root.getAttribute('style');
  let config = { ...props };
  let assetBase = normalizeBase(config.assetBase);
  let locale = config.locale ? String(config.locale) : 'zh';
  let chrome = chromeFor(locale);
  let tabs;
  let controlMap;
  let controlTab;
  let state;
  let historyExplicit = typeof config.canUndo === 'boolean' || typeof config.canRedo === 'boolean';
  let historyFlags = { canUndo: config.canUndo === true, canRedo: config.canRedo === true };
  let undoStack = [];
  let redoStack = [];
  let ac = null;
  let resizeObs = null;
  let rafId = 0;
  let hintEl = null;
  let drag = null;
  let closed = false;
  let els = {};

  function assetUrl(rel) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/|\.\.?\/)/i.test(rel)) return rel;
    return assetBase + rel;
  }
  function resolveImage(rel) { return assetUrl(String(rel)); }

  function normalizeState(input, prev) {
    const src = input && typeof input === 'object' ? input : {};
    const prevValues = prev && prev.values ? prev.values : {};
    const srcValues = src.values && typeof src.values === 'object' ? src.values : {};
    const merged = { ...prevValues, ...srcValues };
    const values = {};
    for (const [id, c] of controlMap) values[id] = sanitizeValue(c, Object.prototype.hasOwnProperty.call(merged, id) ? merged[id] : c.defaultValue);
    // keep unknown external values untouched so a host can store extra props in the same bag
    for (const [id, val] of Object.entries(merged)) if (!controlMap.has(id) && !(prev && prev.values && id in prev.values && !(id in srcValues) && false)) values[id] = val;
    const tabInput = src.tab !== undefined ? src.tab : (prev ? prev.tab : 0);
    return { tab: tabIndexOf(tabInput), values, dressed: src.dressed !== undefined ? !!src.dressed : (prev ? prev.dressed !== false : true) };
  }
  function tabIndexOf(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return clamp(Math.trunc(value), 0, tabs.length - 1);
    const s = String(value);
    if (/^\d+$/.test(s)) return clamp(Number(s), 0, tabs.length - 1);
    const idx = tabs.findIndex((t) => t.id === s);
    return idx >= 0 ? idx : 0;
  }
  function snapshotState() {
    return { tab: state.tab, values: { ...state.values }, dressed: state.dressed !== false };
  }
  function tabAt(index) { return tabs[clamp(index, 0, tabs.length - 1)]; }
  function hintText(control, kind, fallback) {
    if (control && control.preview && typeof control.preview === 'object') {
      const t = pickLocale(control.preview[kind], locale, undefined);
      if (t !== undefined) return t;
    }
    return fallback;
  }

  /* ---------- formatting ---------- */
  function formatNumeric(c, value) {
    if (c && typeof c.format === 'function') {
      try {
        const out = c.format(value, c, locale);
        if (out !== undefined && out !== null) return String(out);
      } catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] numeric format() failed:', err); }
    }
    const n = Number(value);
    const shown = c && c.displayOffset ? n + c.displayOffset : n;
    return String(Math.round(shown * 1e6) / 1e6);
  }
  function sliderText(c, value) { return formatNumeric(c, value); }

  /* ---------- emits ---------- */
  function emitChange(c, value, previousValue, extra) {
    if (typeof config.onChange !== 'function') return;
    const ti = controlTab.get(c.id);
    try {
      config.onChange({ id: c.id, value, previousValue, control: c, tabId: tabAt(ti).id, tabIndex: ti, state: snapshotState(), ...(extra || {}) });
    } catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] onChange callback threw:', err); }
  }
  function emitBulk(action, prevState) {
    if (typeof config.onChange !== 'function') return;
    try { config.onChange({ id: null, action, state: snapshotState(), previousState: prevState }); }
    catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] onChange callback threw:', err); }
  }

  /* ---------- state mutations ---------- */
  function setControlValue(id, rawValue, opts = {}) {
    const c = controlMap.get(id);
    if (!c) return false;
    const next = sanitizeValue(c, rawValue);
    const prev = state.values[id];
    if (sameValue(prev, next)) return false;
    if (!historyExplicit) {
      undoStack.push(snapshotState());
      if (undoStack.length > 200) undoStack.shift();
      redoStack = [];
    }
    state.values[id] = next;
    syncUI();
    if (opts.emit !== false) emitChange(c, next, prev);
    return true;
  }

  function pushInternalHistory() {
    if (historyExplicit) return;
    undoStack.push(snapshotState());
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
  }
  function randomValueFor(c) {
    if (c.type === 'slider') return snapValue(c, c.min + Math.random() * (c.max - c.min));
    if (c.type === 'numeric') {
      const steps = Math.max(0, Math.round((c.max - c.min) / (c.step > 0 ? c.step : 1)));
      return snapValue(c, c.min + Math.round(Math.random() * steps) * (c.step > 0 ? c.step : 1));
    }
    if (!c.options || !c.options.length) return c.defaultValue;
    return c.options[Math.floor(Math.random() * c.options.length)].value;
  }

  function fallbackAction(action) {
    const isUndo = action === 'undo', isRedo = action === 'redo';
    if (isUndo) {
      const snap = undoStack.pop();
      if (!snap) return false;
      redoStack.push({ tab: state.tab, values: { ...state.values }, dressed: state.dressed });
      state = normalizeState(snap, state);
      syncUI(); refreshScrollbars(); emitBulk('undo', null);
      return true;
    }
    if (isRedo) {
      const snap = redoStack.pop();
      if (!snap) return false;
      undoStack.push({ tab: state.tab, values: { ...state.values }, dressed: state.dressed });
      state = normalizeState(snap, state);
      syncUI(); refreshScrollbars(); emitBulk('redo', null);
      return true;
    }
    if (action === 'wardrobe') { syncUI(); return true; }
    if (action === 'back' || action === 'done') return true;
    const list = action === 'random' || action === 'reset'
      ? tabs[state.tab].controls
      : (action === 'randomAll' || action === 'resetAll') ? tabs.flatMap((t) => t.controls) : null;
    if (!list) return false;
    const prevState = snapshotState();
    pushInternalHistory();
    const isReset = action === 'reset' || action === 'resetAll';
    const changed = [];
    for (const c of list) {
      if (c.disabled) continue;
      const next = isReset ? c.defaultValue : randomValueFor(c);
      if (!sameValue(state.values[c.id], next)) { changed.push({ c, next, prev: state.values[c.id] }); state.values[c.id] = next; }
    }
    if (!changed.length) { undoStack.pop(); return false; }
    syncUI();
    for (const ch of changed) emitChange(ch.c, ch.next, ch.prev, { action });
    if (!changed.length) { /* no-op */ } else if (prevState && typeof config.onChange !== 'function') { /* internal state only */ }
    return true;
  }

  /* ---------- rendering markup ---------- */
  function glyphOf(o) { return o && o.icon ? resolveImage(o.icon) : null; }
  function optionAriaLabel(c, base, o, idx) {
    if (o && o.label !== undefined) {
      const l = pickLocale(o.label, locale, undefined);
      if (l !== undefined) return l;
    }
    return base + ' ' + (idx + 1);
  }

  function buildNumericCore(c, label) {
    const valueText = formatNumeric(c, state.values[c.id]);
    return '<button class="nfg-arrow nfg-arrow--left" type="button" data-nfg-step="-1" aria-label="' + esc(chrome.previous + ': ' + label) + '"></button>'
      + '<span class="nfg-numeric-display" aria-live="polite">' + esc(valueText) + '</span>'
      + '<button class="nfg-arrow nfg-arrow--right" type="button" data-nfg-step="1" aria-label="' + esc(chrome.next + ': ' + label) + '"></button>';
  }

  function buildVoiceZone(c) {
    const label = labelOf(c, locale);
    let preview = '';
    if (c.preview) {
      const pl = hintText(c, 'label', chrome.voicePreview);
      const ph = hintText(c, 'hint', pl);
      preview = '<button class="nfg-voice-sample" type="button" data-nfg-voice-preview="' + esc(c.id) + '" data-nfg-hint="' + esc(ph) + '" aria-label="' + esc(pl) + '"></button>';
    }
    return '<div class="nfg-voice-zone">'
      + '<div class="nfg-numeric nfg-numeric--voice" role="group" aria-label="' + esc(label) + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="numeric">'
      + '<span class="nfg-numeric-caption" aria-hidden="true">' + esc(label) + '</span>'
      + buildNumericCore(c, label)
      + '</div>' + preview + '</div>';
  }

  function buildTypeRow(c, tabIndex, ci) {
    const label = labelOf(c, locale);
    const labelId = uid + '-lbl-' + tabIndex + '-' + ci;
    return '<div class="nfg-type-row">'
      + '<span class="nfg-label nfg-type-label" id="' + labelId + '">' + esc(label) + '</span>'
      + '<div class="nfg-numeric nfg-numeric--type" role="group" aria-labelledby="' + labelId + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="numeric">'
      + buildNumericCore(c, label)
      + '</div></div>';
  }

  function buildCardsZone(c) {
    const label = labelOf(c, locale);
    const btns = (c.options || []).map((o, idx) => {
      const g = glyphOf(o);
      const optLabel = pickLocale(o.label, locale, label + ' ' + (idx + 1));
      const glyphHtml = g
        ? '<img class="nfg-glyph" src="' + esc(g) + '" alt="" draggable="false">'
        : '<span class="nfg-glyph-fallback">' + esc(optLabel) + '</span>';
      return '<button class="nfg-card" type="button" role="radio" aria-checked="false" aria-label="' + esc(optLabel) + '" data-nfg-value="' + esc(String(o.value)) + '" style="--nfg-glyph-y:' + Number(o.glyphOffsetY || 0) + 'px"' + (c.disabled ? ' disabled' : '') + '>' + glyphHtml + '</button>';
    }).join('');
    return '<div class="nfg-cards-zone"><div class="nfg-label nfg-zone-label">' + esc(label) + '</div>'
      + '<div class="nfg-cards-row" role="radiogroup" aria-label="' + esc(label) + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="cards">' + btns + '</div></div>';
  }

  function buildSwatchGrid(c) {
    const label = labelOf(c, locale);
    const btns = (c.options || []).map((o, idx) => {
      let chip;
      if (o.image) {
        const u = resolveImage(o.image);
        chip = '<span class="nfg-swatch-color has-image" style="' + esc('--nfg-swatch-img:' + cssUrl(u)) + '"></span>';
      } else {
        chip = '<span class="nfg-swatch-color" style="background-color:' + esc(o.color || '#888888') + '"></span>';
      }
      return '<button class="nfg-swatch" type="button" role="radio" aria-checked="false" aria-label="' + esc(optionAriaLabel(c, label, o, idx)) + '" data-nfg-value="' + esc(String(o.value)) + '"' + (c.disabled ? ' disabled' : '') + '>' + chip + '<span class="nfg-swatch-selection"></span></button>';
    }).join('');
    return '<div class="nfg-swatch-grid" role="radiogroup" aria-label="' + esc(label) + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="color">' + btns + '</div>';
  }

  function buildColorZone(c) {
    const label = labelOf(c, locale);
    return '<div class="nfg-color-zone"><div class="nfg-label nfg-zone-label">' + esc(label) + '</div>' + buildSwatchGrid(c) + '</div>';
  }

  function buildThumbButtons(c) {
    const label = labelOf(c, locale);
    if (!c.options || !c.options.length) return '<span class="nfg-thumb-empty">' + esc(chrome.noOptions) + '</span>';
    return c.options.map((o, idx) => {
      const img = o.image ? '<img src="' + esc(resolveImage(o.image)) + '" alt="" draggable="false">' : '';
      return '<button class="nfg-thumb" type="button" role="radio" aria-checked="false" aria-label="' + esc(optionAriaLabel(c, label, o, idx)) + '" data-nfg-value="' + esc(String(o.value)) + '"' + (c.disabled ? ' disabled' : '') + '>' + img + '</button>';
    }).join('');
  }

  function buildScrollHost(c) {
    return '<div class="nfg-scroll-host">'
      + '<div class="nfg-scroll-view"><div class="nfg-thumb-grid" role="radiogroup" aria-label="' + esc(labelOf(c, locale)) + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="grid">' + buildThumbButtons(c) + '</div></div>'
      + '<div class="nfg-scroll-grad is-bottom"></div>'
      + '<div class="nfg-scrollbar" aria-hidden="true"><span class="nfg-track"><span class="nfg-handle"></span></span></div>'
      + '</div>';
  }

  function buildSliderRow(c, tabIndex, ci) {
    const label = labelOf(c, locale);
    const labelId = uid + '-slbl-' + tabIndex + '-' + ci;
    const v = state.values[c.id];
    const frac = c.max > c.min ? (Number(v) - c.min) / (c.max - c.min) : 0;
    return '<div class="nfg-prop-row" data-nfg-row="' + esc(c.id) + '">'
      + '<span class="nfg-label nfg-prop-label" id="' + labelId + '">' + esc(label) + '</span>'
      + '<div class="nfg-prop-slider-area">'
      + '<div class="nfg-slider" role="slider" tabindex="' + (c.disabled ? '-1' : '0') + '" aria-labelledby="' + labelId + '" aria-valuemin="' + esc(c.min) + '" aria-valuemax="' + esc(c.max) + '" aria-valuenow="' + esc(v) + '" data-nfg-control-id="' + esc(c.id) + '" data-nfg-control-type="slider" style="--nfg-p:' + frac + '"' + (c.disabled ? ' aria-disabled="true"' : '') + '>'
      + '<img class="nfg-slider-canvas" src="' + esc(assetUrl('slider/standart_slider_canvas.png')) + '" alt="" draggable="false">'
      + '<span class="nfg-slider-fill-clip"><img class="nfg-slider-fill" src="' + esc(assetUrl('slider/standart_slider_fill.png')) + '" alt="" draggable="false"></span>'
      + '<img class="nfg-slider-frame" src="' + esc(assetUrl('slider/standart_slider_frame.png')) + '" alt="" draggable="false">'
      + '<span class="nfg-slider-handle" aria-hidden="true"></span>'
      + '</div></div></div>';
  }

  function buildScrollChrome(withTop) {
    return (withTop ? '<div class="nfg-scroll-grad is-top"></div>' : '')
      + '<div class="nfg-scroll-grad is-bottom"></div>'
      + '<div class="nfg-scrollbar" aria-hidden="true"><span class="nfg-track"><span class="nfg-handle"></span></span></div>';
  }

  function buildBodyPage(tab, tabIndex) {
    let html = '';
    let sliders = [];
    const flush = () => {
      if (!sliders.length) return;
      html += '<div class="nfg-prop-list nfg-body-prop-list" role="group" aria-label="' + esc(labelOf(tab, locale)) + '">' + sliders.join('') + '</div>';
      sliders = [];
    };
    tab.controls.forEach((c, ci) => {
      if (c.type === 'slider') { sliders.push(buildSliderRow(c, tabIndex, ci)); return; }
      flush();
      if (c.type === 'cards') html += buildCardsZone(c);
      else if (c.type === 'color') html += buildColorZone(c);
      else if (c.type === 'numeric') html += buildVoiceZone(c);
    });
    flush();
    return '<div class="nfg-scroll-host">'
      + '<div class="nfg-scroll-view"><div class="nfg-body-content">' + html + '</div></div>'
      + '<div class="nfg-scroll-grad is-bottom"></div>'
      + '<div class="nfg-scrollbar" aria-hidden="true"><span class="nfg-track"><span class="nfg-handle"></span></span></div>'
      + '</div>';
  }

  function buildSlidersPage(tab, tabIndex) {
    const numericRows = [];
    const sliderRows = [];
    tab.controls.forEach((c, ci) => {
      if (c.type === 'numeric') numericRows.push(buildTypeRow(c, tabIndex, ci));
      else if (c.type === 'slider') sliderRows.push(buildSliderRow(c, tabIndex, ci));
    });
    return '<div class="nfg-scroll-host">'
      + '<div class="nfg-scroll-view"><div class="nfg-type-flow">' + numericRows.join('')
      + '<div class="nfg-prop-list" role="group" aria-label="' + esc(labelOf(tab, locale)) + '">' + sliderRows.join('') + '</div>'
      + '</div></div>'
      + buildScrollChrome(true)
      + '</div>';
  }

  function buildPickerPage(tab, tabIndex) {
    const colors = tab.controls.filter((c) => c.type === 'color');
    const grids = tab.controls.filter((c) => c.type === 'grid');
    let html = '<div class="nfg-picker-page">';
    for (const c of colors) html += '<div class="nfg-picker-color">' + buildSwatchGrid(c) + '</div>';
    if (colors.length) html += '<img class="nfg-stone-rule nfg-rule-thick" src="' + esc(assetUrl('panel/stone_divider.png')) + '" alt="" draggable="false">';
    grids.forEach((c, i) => {
      if (i > 0) html += '<div class="nfg-rule-thin-wrap"><img class="nfg-stone-rule nfg-rule-thin" src="' + esc(assetUrl('panel/stone_divider_thin.png')) + '" alt="" draggable="false"></div>';
      html += '<div class="nfg-picker-grid">' + buildScrollHost(c) + '</div>';
    });
    html += '</div>';
    return html;
  }

  function buildPage(tab, tabIndex) {
    let body;
    if (tab.layout === 'body') body = buildBodyPage(tab, tabIndex);
    else if (tab.layout === 'picker') body = buildPickerPage(tab, tabIndex);
    else body = buildSlidersPage(tab, tabIndex);
    return '<section class="nfg-page" id="' + uid + '-page-' + tabIndex + '" role="tabpanel" aria-labelledby="' + uid + '-tab-' + tabIndex + '" data-tab-index="' + tabIndex + '" data-tab-id="' + esc(tab.id) + '">' + body + '</section>';
  }

  function buildTabsMarkup() {
    return tabs.map((t, i) => {
      const label = labelOf(t, locale, chrome.tabs ? chrome.tabs[t.id] : t.id);
      const b = assetBase + 'tabs/' + t.icon + 'Btn';
      return '<button class="nfg-tab" type="button" role="tab" id="' + uid + '-tab-' + i + '" aria-controls="' + uid + '-page-' + i + '" aria-selected="false" tabindex="-1" aria-label="' + esc(label) + '" data-tab-index="' + i + '" data-nfg-hint="' + esc(label) + '">'
        + '<img class="nfg-tab-img nfg-tab-img--idle" src="' + esc(b + '1.png') + '" alt="" draggable="false">'
        + '<img class="nfg-tab-img nfg-tab-img--hover" src="' + esc(b + '2.png') + '" alt="" draggable="false">'
        + '<img class="nfg-tab-img nfg-tab-img--pressed" src="' + esc(b + '3.png') + '" alt="" draggable="false">'
        + '</button>';
    }).join('');
  }

  function railButton(action, iconRel, hint, extraClass, flip, marginTop) {
    const img = iconRel
      ? '<img src="' + esc(assetUrl(iconRel)) + '" alt="" draggable="false">'
      : '<span class="nfg-clothes-icon" aria-hidden="true"></span>';
    return '<button class="nfg-ext ' + (extraClass || '') + '" type="button" data-nfg-action="' + action + '" data-nfg-hint="' + esc(hint) + '" aria-label="' + esc(hint) + '" style="margin-top:' + marginTop + 'px">' + img + '</button>';
  }

  function buildRail() {
    const a = chrome.actions;
    return railButton('random', 'panel/button_random.png', a.random, '', false, 50)
      + railButton('randomAll', 'panel/button_random_all.png', a.randomAll, '', false, 8)
      + railButton('reset', 'panel/button_reset.png', a.reset, '', false, 30)
      + railButton('resetAll', 'panel/button_reset_all.png', a.resetAll, '', false, 8)
      + railButton('undo', 'panel/button_undo.png', a.undo, '', false, 40)
      + railButton('redo', 'panel/button_undo.png', a.redo, 'nfg-ext--flip', true, 8)
      + railButton('wardrobe', null, a.wardrobe, 'nfg-ext--wardrobe is-dressed', false, 40);
  }

  function titleText() {
    if (typeof config.title === 'string') return config.title;
    if (config.title && typeof config.title === 'object') return pickLocale(config.title, locale, chrome.title);
    return chrome.title;
  }

  function buildSkeleton() {
    const title = titleText();
    const sceneHidden = config.showScene === false;
    root.innerHTML = '<div class="nfg-viewport"><div class="nfg-stage' + (sceneHidden ? ' nfg-stage--bare' : '') + '">'
      + (sceneHidden ? '' : '<div class="nfg-scene" aria-hidden="true"></div>')
      + '<div class="nfg-rail" role="toolbar" aria-label="' + esc(chrome.toolbarAria) + '" aria-orientation="vertical">' + buildRail() + '</div>'
      + '<section class="nfg-panel" aria-label="' + esc(title) + '">'
      + '<h1 class="nfg-panel-title">' + esc(title) + '</h1>'
      + '<div class="nfg-tab-bar" role="tablist" aria-label="' + esc(chrome.tabsAria) + '">' + buildTabsMarkup() + '</div>'
      + '<div class="nfg-pages">' + tabs.map((t, i) => buildPage(t, i)).join('') + '</div>'
      + '<div class="nfg-actions" role="group">'
      + '<button class="nfg-action nfg-action--back" type="button" data-nfg-action="back" data-nfg-hint="' + esc(chrome.back) + '" aria-label="' + esc(chrome.back) + '"></button>'
      + '<button class="nfg-action nfg-action--done" type="button" data-nfg-action="done"><span>' + esc(chrome.done) + '</span></button>'
      + '</div>'
      + '<div class="nfg-bottom-fade" aria-hidden="true"></div>'
      + '</section>'
      + '<div class="nfg-tooltip" role="tooltip" hidden><div class="nfg-tooltip-rule"></div><div class="nfg-tooltip-body"></div><div class="nfg-tooltip-rule"></div></div>'
      + '</div></div>';

    els = {
      viewport: root.querySelector('.nfg-viewport'),
      stage: root.querySelector('.nfg-stage'),
      rail: root.querySelector('.nfg-rail'),
      panel: root.querySelector('.nfg-panel'),
      tabBar: root.querySelector('.nfg-tab-bar'),
      pagesEl: root.querySelector('.nfg-pages'),
      tabs: Array.from(root.querySelectorAll('.nfg-tab')),
      pages: Array.from(root.querySelectorAll('.nfg-page')),
      tooltip: root.querySelector('.nfg-tooltip'),
      tooltipBody: root.querySelector('.nfg-tooltip-body'),
      actionBack: root.querySelector('[data-nfg-action="back"]'),
      actionDone: root.querySelector('[data-nfg-action="done"]'),
      controlEls: new Map(),
      undoBtn: root.querySelector('[data-nfg-action="undo"]'),
      redoBtn: root.querySelector('[data-nfg-action="redo"]'),
      wardrobeBtn: root.querySelector('.nfg-ext--wardrobe'),
    };
    root.querySelectorAll('[data-nfg-control-id]').forEach((el) => { els.controlEls.set(el.getAttribute('data-nfg-control-id'), el); });
  }

  /* ---------- asset variables + font ---------- */
  function applyAssetVars() {
    for (const [name, rel] of Object.entries(ASSET_VARS)) root.style.setProperty(name, cssUrl(assetUrl(rel)));
    root.style.setProperty('--nfg-ui-font', UI_FONT);
    root.style.setProperty('--nfg-title-font', TITLE_FONT);
    root.classList.add('nfg-root');
    ensureFont(assetBase, assetUrl);
  }

  /* ---------- responsiveness ---------- */
  function fit() {
    if (!els.stage) return;
    const h = root.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1080) || 1080;
    const k = h / 1080;
    els.stage.style.transform = 'scale(' + Number(k.toFixed(6)) + ')';
    if (els.viewport) els.viewport.style.height = '';
  }
  function refreshScrollbars() {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.nfg-scroll-host').forEach((host) => {
      const view = host.querySelector(':scope > .nfg-scroll-view');
      const bar = host.querySelector(':scope > .nfg-scrollbar');
      if (!view || !bar) return;
      const page = host.closest('.nfg-page');
      if (page && !page.classList.contains('is-active')) return;
      const clientH = view.clientHeight, scrollH = view.scrollHeight;
      if (!clientH || scrollH <= clientH + 1) { bar.hidden = true; return; }
      bar.hidden = false;
      const trackH = bar.clientHeight;
      const handle = bar.querySelector('.nfg-handle');
      if (!handle || !trackH) return;
      const hh = Math.max(24, Math.round((clientH / scrollH) * trackH));
      handle.style.height = hh + 'px';
      const maxScroll = scrollH - clientH;
      handle.style.top = Math.round((maxScroll > 0 ? view.scrollTop / maxScroll : 0) * (trackH - hh)) + 'px';
    });
  }
  function onResize() {
    fit();
    refreshScrollbars();
  }

  /* ---------- tooltip ---------- */
  function hideHint() { hintEl = null; if (els.tooltip) els.tooltip.hidden = true; }
  function showHint(target) {
    if (!els.tooltip || !els.stage || target === hintEl) return;
    const text = target.getAttribute('data-nfg-hint');
    if (!text) { hideHint(); return; }
    hintEl = target;
    els.tooltipBody.textContent = text;
    els.tooltip.hidden = false;
    const sr = els.stage.getBoundingClientRect();
    if (!sr.width) return;
    const k = sr.width / 1920;
    const r = target.getBoundingClientRect();
    const tw = els.tooltip.offsetWidth, th = els.tooltip.offsetHeight;
    let left = (r.left - sr.left) / k + r.width / (2 * k) - tw / 2;
    left = clamp(left, 8, Math.max(8, 1920 - tw - 8));
    let top = (r.bottom - sr.top) / k + 8;
    if (top + th > 1080 - 8) top = (r.top - sr.top) / k - th - 8;
    els.tooltip.style.left = Math.round(left) + 'px';
    els.tooltip.style.top = Math.round(Math.max(8, top)) + 'px';
  }

  /* ---------- sync to state ---------- */
  function syncUI() {
    if (!els.stage) return;
    const tabIdx = state.tab;
    els.stage.setAttribute('data-tab', String(tabIdx));
    els.tabs.forEach((b, i) => {
      const on = i === tabIdx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    els.pages.forEach((p, i) => p.classList.toggle('is-active', i === tabIdx));
    tabs.forEach((tab) => {
      for (const c of tab.controls) {
        const el = els.controlEls.get(c.id);
        if (!el) continue;
        const value = state.values[c.id];
        if (c.type === 'slider') {
          const frac = c.max > c.min ? (Number(value) - c.min) / (c.max - c.min) : 0;
          el.style.setProperty('--nfg-p', String(clamp(frac, 0, 1)));
          el.setAttribute('aria-valuenow', String(value));
          el.setAttribute('aria-valuetext', sliderText(c, value));
        } else if (c.type === 'numeric') {
          const d = el.querySelector('.nfg-numeric-display');
          if (d) d.textContent = formatNumeric(c, value);
          el.querySelectorAll('[data-nfg-step]').forEach((btn) => {
            const delta = Number(btn.getAttribute('data-nfg-step'));
            btn.disabled = delta < 0 ? Number(value) <= c.min + 1e-9 : Number(value) >= c.max - 1e-9;
          });
        } else if (c.type === 'cards' || c.type === 'color' || c.type === 'grid') {
          el.querySelectorAll('[data-nfg-value]').forEach((btn) => {
            const on = sameValue(btn.getAttribute('data-nfg-value'), value);
            btn.classList.toggle('is-selected', on);
            if (btn.getAttribute('role') === 'radio') btn.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        }
      }
    });
    const canUndo = historyExplicit ? historyFlags.canUndo : undoStack.length > 0;
    const canRedo = historyExplicit ? historyFlags.canRedo : redoStack.length > 0;
    if (els.undoBtn) els.undoBtn.disabled = !canUndo;
    if (els.redoBtn) els.redoBtn.disabled = !canRedo;
    if (els.wardrobeBtn) {
      els.wardrobeBtn.classList.toggle('is-dressed', state.dressed !== false);
      els.wardrobeBtn.classList.toggle('is-open', config.wardrobeOpen === true);
    }
    if (els.actionBack) els.actionBack.setAttribute('aria-label', chrome.back);
    if (els.actionDone) { els.actionDone.setAttribute('aria-label', chrome.done); const sp = els.actionDone.querySelector('span'); if (sp) sp.textContent = chrome.done; }
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => { rafId = 0; refreshScrollbars(); });
  }

  /* ---------- user interaction helpers ---------- */
  function sliderApplyPointer(e, d) {
    if (!d || !d.el || !d.el.isConnected) { drag = null; return; }
    const c = controlMap.get(d.id);
    if (!c) return;
    const rect = d.el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const p = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    setControlValue(d.id, c.min + p * (c.max - c.min));
  }
  function activateTab(index) {
    if (index < 0 || index >= tabs.length) return false;
    if (index === state.tab) return false;
    const prevIndex = state.tab;
    state.tab = index;
    hideHint();
    syncUI();
    if (typeof config.onTabChange === 'function') {
      try {
        config.onTabChange({ tab: index, tabIndex: index, tabId: tabs[index].id, previousTab: prevIndex, previousTabId: tabs[prevIndex].id, state: snapshotState() });
      } catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] onTabChange callback threw:', err); }
    }
    return true;
  }
  function activateAction(action) {
    const callbacks = { random: config.onRandom, randomAll: config.onRandomAll, reset: config.onReset, resetAll: config.onResetAll, undo: config.onUndo, redo: config.onRedo };
    const a = chrome.actions;
    if (action === 'undo' || action === 'redo') {
      const can = historyExplicit ? (action === 'undo' ? historyFlags.canUndo : historyFlags.canRedo) : (action === 'undo' ? undoStack.length > 0 : redoStack.length > 0);
      if (!can) return;
    }
    const cb = callbacks[action];
    if (typeof cb === 'function') {
      try { cb({ action, state: snapshotState(), tab: state.tab, tabId: tabs[state.tab].id }); }
      catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] ' + action + ' callback threw:', err); }
      return;
    }
    fallbackAction(action);
  }
  function onStageClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const tabBtn = t.closest('.nfg-tab');
    if (tabBtn && els.stage.contains(tabBtn)) { activateTab(Number(tabBtn.getAttribute('data-tab-index'))); return; }

    const stepBtn = t.closest('[data-nfg-step]');
    if (stepBtn && els.stage.contains(stepBtn)) {
      const wrap = stepBtn.closest('[data-nfg-control-id]');
      if (!wrap) return;
      const c = controlMap.get(wrap.getAttribute('data-nfg-control-id'));
      if (!c || c.type !== 'numeric' || c.disabled) return;
      const delta = Number(stepBtn.getAttribute('data-nfg-step')) * c.step;
      setControlValue(c.id, Number(state.values[c.id]) + delta, { action: null });
      return;
    }

    const previewBtn = t.closest('[data-nfg-voice-preview]');
    if (previewBtn && els.stage.contains(previewBtn)) {
      const id = previewBtn.getAttribute('data-nfg-voice-preview');
      const c = controlMap.get(id);
      if (typeof config.onVoicePreview === 'function') {
        try { config.onVoicePreview({ id, value: state.values[id], control: c, state: snapshotState() }); }
        catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] onVoicePreview callback threw:', err); }
      }
      return;
    }

    const valBtn = t.closest('[data-nfg-value]');
    if (valBtn && els.stage.contains(valBtn)) {
      const wrap = valBtn.closest('[data-nfg-control-id]');
      if (!wrap) return;
      const id = wrap.getAttribute('data-nfg-control-id');
      const c = controlMap.get(id);
      if (!c || c.disabled) return;
      if (c.type === 'cards' || c.type === 'color' || c.type === 'grid') {
        let chosen = valBtn.getAttribute('data-nfg-value');
        for (const o of c.options || []) if (sameValue(o.value, chosen)) { chosen = o.value; break; }
        setControlValue(id, chosen, { action: 'pick' });
      }
      return;
    }

    const actionBtn = t.closest('[data-nfg-action]');
    if (actionBtn && els.stage.contains(actionBtn)) {
      const action = actionBtn.getAttribute('data-nfg-action');
      if (action === 'back' || action === 'done') {
        const cb = action === 'back' ? config.onBack : config.onDone;
        if (typeof cb === 'function') {
          try { cb({ action, state: snapshotState(), tab: state.tab, tabId: tabs[state.tab].id }); }
          catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] ' + action + ' callback threw:', err); }
        }
        return;
      }
      if (action === 'wardrobe') {
        if (typeof config.onWardrobe === 'function') {
          try { config.onWardrobe({ action: 'wardrobe', state: snapshotState(), tab: state.tab, tabId: tabs[state.tab].id, dressed: state.dressed !== false }); }
          catch (err) { if (typeof console !== 'undefined') console.error('[native-facegen] onWardrobe callback threw:', err); }
        } else fallbackAction('wardrobe');
        return;
      }
      if (action) activateAction(action);
    }
  }
  function bindEvents(signal) {
    const stage = els.stage;
    stage.addEventListener('click', onStageClick, { signal });
    stage.addEventListener('mouseover', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-nfg-hint]') : null;
      if (t) showHint(t); else hideHint();
    }, { signal });
    stage.addEventListener('mouseleave', hideHint, { signal });
    stage.addEventListener('focusin', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-nfg-hint]') : null;
      if (t) showHint(t);
    }, { signal });

    // scrollbar updates for any scrollable view (events do not bubble, use capture)
    els.pagesEl.addEventListener('scroll', (e) => {
      if (e.target && e.target.classList && e.target.classList.contains('nfg-scroll-view')) refreshScrollbars();
    }, { capture: true, passive: true, signal });

    // slider pointer dragging
    els.pagesEl.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const el = e.target && e.target.closest ? e.target.closest('.nfg-slider') : null;
      if (!el) return;
      const c = controlMap.get(el.getAttribute('data-nfg-control-id'));
      if (!c || c.type !== 'slider' || c.disabled) return;
      e.preventDefault();
      drag = { el, id: c.id, pointerId: e.pointerId };
      el.classList.add('is-dragging');
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is optional */ }
      try { el.focus({ preventScroll: true }); } catch (err) { /* older browsers */ }
      hideHint();
      sliderApplyPointer(e, drag);
    }, { signal });

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (drag.pointerId !== undefined && e.pointerId !== undefined && drag.pointerId !== e.pointerId) return;
        sliderApplyPointer(e, drag);
      }, { signal });
      const endDrag = (e) => {
        if (!drag) return;
        if (drag.pointerId !== undefined && e.pointerId !== undefined && drag.pointerId !== e.pointerId) return;
        const d = drag; drag = null;
        if (d.el && d.el.classList) d.el.classList.remove('is-dragging');
        if (d.el && d.el.releasePointerCapture) { try { d.el.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ } }
      };
      window.addEventListener('pointerup', endDrag, { signal });
      window.addEventListener('pointercancel', endDrag, { signal });
      window.addEventListener('resize', onResize, { signal });
    }

    // slider keyboard support (role=slider must be operable without a pointer)
    els.pagesEl.addEventListener('keydown', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('.nfg-slider') : null;
      if (!el) return;
      const c = controlMap.get(el.getAttribute('data-nfg-control-id'));
      if (!c || c.disabled) return;
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const cur = Number(state.values[c.id]);
      let next = cur;
      if (e.key === 'Home') next = c.min;
      else if (e.key === 'End') next = c.max;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = cur - c.step;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = cur + c.step;
      else if (e.key === 'PageDown') next = cur - c.step * 10;
      else if (e.key === 'PageUp') next = cur + c.step * 10;
      setControlValue(c.id, next);
    }, { signal });

    // roving tab focus + vertical toolbar navigation (as in the original keyboard visuals)
    els.tabBar.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      let idx = state.tab;
      if (e.key === 'ArrowLeft') idx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'ArrowRight') idx = (idx + 1) % tabs.length;
      else if (e.key === 'Home') idx = 0;
      else idx = tabs.length - 1;
      activateTab(idx);
      if (els.tabs[idx]) els.tabs[idx].focus();
    }, { signal });
    els.rail.addEventListener('keydown', (e) => {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      const items = Array.from(els.rail.querySelectorAll('.nfg-ext')).filter((b) => !b.disabled);
      const cur = items.indexOf(document.activeElement);
      if (cur < 0) return;
      e.preventDefault();
      let next = cur;
      if (e.key === 'ArrowUp') next = (cur - 1 + items.length) % items.length;
      else if (e.key === 'ArrowDown') next = (cur + 1) % items.length;
      else if (e.key === 'Home') next = 0;
      else next = items.length - 1;
      items[next].focus();
    }, { signal });
  }

  /* ---------- rebuild ---------- */
  function rebuildAll() {
    if (ac) ac.abort();
    ac = new AbortController();
    hintEl = null;
    drag = null;
    chrome = chromeFor(locale);
    applyAssetVars();
    buildSkeleton();
    fit();
    bindEvents(ac.signal);
    syncUI();
    requestAnimationFrame(refreshScrollbars);
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (!closed) { fit(); refreshScrollbars(); } }).catch(() => {});
    }
  }

  /* ---------- init ---------- */
  tabs = normalizeTabs(config.tabs);
  { const maps = indexControls(tabs); controlMap = maps.controlMap; controlTab = maps.controlTab; }
  state = normalizeState(config.state, null);
  rebuildAll();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => { if (!closed) onResize(); });
    resizeObs.observe(root);
  }

  /* ---------- public API ---------- */
  const api = {
    root,
    version: VERSION,
    /** External-store render: replace/merge state and refresh DOM. */
    render(nextState) { if (closed) return api; state = normalizeState(nextState, state); hideHint(); syncUI(); refreshScrollbars(); return api; },
    setState(nextState) { return api.render(nextState); },
    getState() { return snapshotState(); },
    setTab(tab, options) {
      if (closed) return false;
      return activateTab(tabIndexOf(tab), options);
    },
    /** Provide undo/redo availability when the host owns history. */
    setHistory(flag) {
      if (flag && typeof flag === 'object') {
        if (typeof flag.canUndo === 'boolean') historyFlags.canUndo = flag.canUndo;
        if (typeof flag.canRedo === 'boolean') historyFlags.canRedo = flag.canRedo;
        if (typeof flag.canUndo === 'boolean' || typeof flag.canRedo === 'boolean') historyExplicit = true;
      }
      syncUI();
      return api;
    },
    /** Update data/config in place: {tabs, state, locale, title, assetBase, showScene, wardrobeOpen, canUndo, canRedo, ...callbacks}. */
    setData(patch) {
      if (closed || !patch || typeof patch !== 'object') return api;
      if ('canUndo' in patch || 'canRedo' in patch) {
        historyExplicit = true;
        if (typeof patch.canUndo === 'boolean') historyFlags.canUndo = patch.canUndo;
        if (typeof patch.canRedo === 'boolean') historyFlags.canRedo = patch.canRedo;
      }
      if ('locale' in patch) locale = patch.locale ? String(patch.locale) : 'zh';
      if ('assetBase' in patch) assetBase = normalizeBase(patch.assetBase);
      if ('tabs' in patch) {
        const nextTabs = normalizeTabs(patch.tabs);
        const maps = indexControls(nextTabs);
        tabs = nextTabs;
        controlMap = maps.controlMap;
        controlTab = maps.controlTab;
      }
      if ('title' in patch) config.title = patch.title;
      if ('showScene' in patch) config.showScene = patch.showScene;
      if ('wardrobeOpen' in patch) config.wardrobeOpen = patch.wardrobeOpen;
      for (const key of ['onChange', 'onTabChange', 'onRandom', 'onReset', 'onRandomAll', 'onResetAll', 'onUndo', 'onRedo', 'onWardrobe', 'onVoicePreview', 'onBack', 'onDone']) {
        if (key in patch) config[key] = patch[key];
      }
      state = normalizeState(patch.state && typeof patch.state === 'object' ? { ...state, ...patch.state } : state, state);
      rebuildAll();
      return api;
    },
    refresh() { if (!closed) { fit(); refreshScrollbars(); } return api; },
    destroy() {
      if (closed) return;
      closed = true;
      if (ac) ac.abort();
      if (resizeObs) resizeObs.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      root.classList.remove('nfg-root');
      if (previousStyleAttr === null) root.removeAttribute('style'); else root.setAttribute('style', previousStyleAttr);
      root.innerHTML = '';
      els = {};
    },
  };
  return api;
}

export default renderNativeFacegen;
