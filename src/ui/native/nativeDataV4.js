/**
 * nativeDataV4.js — adapter between public/assets/v4/native_tabs.json and
 * renderNativeFacegen() from native-facegen.js (which is NOT modified).
 *
 * The renderer store is a flat bag of values keyed by control id. Those ids are
 * identical to the spec semantics (`face_width`, `eyeColor`, `hairType`, ...):
 *   - deform sliders / numeric / sliders : number (0..1 float, age 3..128 int, ...)
 *   - colors                              : integer palette index (0..n-1)
 *   - cards / grids / icon lists          : integer option index
 *
 * Usage:
 *   import { renderNativeFacegen } from './src/ui/native/native-facegen.js';
 *   import { createNativeFacegenAdapter } from './src/ui/native/nativeDataV4.js';
 *   const data = await (await fetch('/assets/v4/native_tabs.json')).json();
 *   const adapter = createNativeFacegenAdapter(data);
 *   let skinId = 'man';
 *   let values = adapter.defaults(skinId);
 *   let ui = renderNativeFacegen(root, {
 *     ...adapter.buildProps({ skinId, values, tab: 0, locale: 'zh', onChange: handle }),
 *     onWardrobe: () => wardrobe.open(),
 *   });
 *   function handle(e) {
 *     const r = adapter.onChange(e, { skinId, values, tab: ui.getState().tab, dressed: ui.getState().dressed });
 *     skinId = r.skinId; values = r.values;
 *     if (r.profileChanged) ui.setData({ tabs: adapter.tabs(skinId), state: r.state });
 *   }
 *
 * No DOM, no module-level state: every function is pure except for the small
 * instance returned by createNativeFacegenAdapter (which only closes over data).
 */

export const NATIVE_DATA_V4_SCHEMA = 'calradia-wardrobe/native-tabs';
export const NATIVE_DATA_V4_VERSION = '4.0.0';
export const DEFAULT_ASSET_BASE = '/assets/ui/native/';
export const SKIN_IDS = Object.freeze(['man', 'woman']);
export const TAB_IDS = Object.freeze(['body', 'face', 'eyes', 'nose', 'mouth', 'hair', 'taint']);

function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function isFiniteNumber(n) { return typeof n === 'number' && Number.isFinite(n); }
function clone(v) {
  if (v === undefined) return undefined;
  if (typeof structuredClone === 'function') { try { return structuredClone(v); } catch (_) { /* fall through */ } }
  return JSON.parse(JSON.stringify(v));
}
function sameValue(a, b) { return a === b || String(a) === String(b); }
function decimals(n) {
  const s = String(n);
  if (s.includes('e-')) return Math.min(12, Number(s.split('e-')[1]) || 0);
  const p = s.split('.');
  return p[1] ? p[1].length : 0;
}

/** Normalize any accepted gender/skin alias. Falls back to the data default. */
export function normalizeSkinId(input, data) {
  if (input !== undefined && input !== null) {
    const raw = String(input).trim();
    const lower = raw.toLowerCase();
    if (lower === '1' || lower === 'female' || lower === 'woman' || lower === 'w') return 'woman';
    if (lower === '0' || lower === 'male' || lower === 'man' || lower === 'm') return 'man';
    if (data && data.profiles && hasOwn(data.profiles, raw)) return raw;
  }
  return (data && data.defaultProfile) || 'man';
}

/** The renderer's gender card values are 0 (male) / 1 (female). */
export function skinIdForGender(gender) {
  return Number(gender) === 1 || gender === 'female' || gender === 'woman' ? 'woman' : 'man';
}
export function genderForSkinId(skinId) {
  return normalizeSkinId(skinId) === 'woman' ? 1 : 0;
}

function roundToStep(c, value) {
  const min = Number(c.min) || 0;
  const max = hasOwn(c, 'max') ? Number(c.max) : min;
  const step = Number(c.step) > 0 ? Number(c.step) : 1;
  let n = Number(value);
  if (!Number.isFinite(n)) n = Number(c.defaultValue);
  if (!Number.isFinite(n)) n = min;
  n = Math.min(Math.max(n, min), max);
  const steps = Math.round((n - min) / step);
  const rounded = min + steps * step;
  const dec = Math.min(12, Math.max(decimals(step), decimals(min)));
  return Math.min(Math.max(Number(rounded.toFixed(dec)), min), max);
}

function sanitizeControlValue(control, raw) {
  if (!control) return raw;
  if (control.kind === 'slider' || control.kind === 'numeric') {
    const use = raw === undefined ? control.defaultValue : raw;
    return roundToStep(control, use);
  }
  const tabOptions = control.options;
  if (Array.isArray(tabOptions)) {
    if (raw !== undefined && tabOptions.some((o) => sameValue(o.value, raw))) {
      const hit = tabOptions.find((o) => sameValue(o.value, raw));
      return hit.value;
    }
    return control.defaultValue;
  }
  // cards/grid/color controls carry defaultValue + optionMax in controlIndex.
  if (raw !== undefined) {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      const max = Number.isFinite(Number(control.optionMax)) ? Number(control.optionMax) : n;
      return Math.min(Math.max(Math.round(n), 0), max);
    }
  }
  return control.defaultValue;
}

function tabIndexOf(tab, tabs) {
  if (typeof tab === 'number' && Number.isFinite(tab)) {
    const i = Math.trunc(tab);
    return i >= 0 && i < tabs.length ? i : 0;
  }
  const s = String(tab === undefined || tab === null ? '' : tab);
  if (/^\d+$/.test(s)) {
    const i = Number(s);
    return i >= 0 && i < tabs.length ? i : 0;
  }
  const idx = tabs.findIndex((t) => t.id === s || t.icon === s || t.labelEn === s);
  return idx >= 0 ? idx : 0;
}

function assertData(data) {
  if (!data || typeof data !== 'object' || !data.profiles || typeof data.profiles !== 'object') {
    throw new TypeError('[nativeDataV4] expected parsed native_tabs.json with profiles.man/profiles.woman');
  }
  if (!data.profiles.man || !data.profiles.woman) {
    throw new TypeError('[nativeDataV4] native_tabs.json is missing profiles.man or profiles.woman');
  }
  for (const sid of SKIN_IDS) {
    const p = data.profiles[sid];
    if (!Array.isArray(p.tabs) || !p.controlIndex || !p.defaultValues) {
      throw new TypeError('[nativeDataV4] profile "' + sid + '" needs tabs[], controlIndex{}, defaultValues{}');
    }
    if (p.tabs.length !== 7) throw new TypeError('[nativeDataV4] profile "' + sid + '" must have 7 tabs');
  }
  return data;
}

/**
 * Create an immutable-per-call adapter around the generated native_tabs.json.
 * @param {object} data parsed native_tabs.json
 * @param {{assetBase?: string}} [options]
 */
export function createNativeFacegenAdapter(data, options = {}) {
  assertData(data);
  const baseAssetBase = options.assetBase || DEFAULT_ASSET_BASE;

  function profileOf(skinId) {
    return data.profiles[normalizeSkinId(skinId, data)];
  }
  function tabs(skinId) {
    return clone(profileOf(skinId).tabs);
  }
  function defaults(skinId) {
    return { ...profileOf(skinId).defaultValues };
  }
  function controlIndex(skinId) {
    return profileOf(skinId).controlIndex;
  }
  function controlInfo(controlId, skinId) {
    return profileOf(skinId).controlIndex[controlId] || null;
  }
  function palette(name, skinId) {
    return clone(profileOf(skinId).palettes[name] || []);
  }
  function optionsList(name, skinId) {
    return clone(profileOf(skinId).options[name] || []);
  }
  function counts(skinId) {
    return clone(profileOf(skinId).counts);
  }
  function profile(skinId) {
    return clone(profileOf(skinId));
  }

  /**
   * Clamp/sanitize a flat renderer values bag for a profile. Unknown keys are
   * kept so the host can carry extra state in the same object.
   */
  function normalizeValues(skinId, values) {
    const sid = normalizeSkinId(skinId, data);
    const p = data.profiles[sid];
    const src = values && typeof values === 'object' ? values : {};
    const out = { ...src };
    for (const [cid, ci] of Object.entries(p.controlIndex)) {
      const has = hasOwn(src, cid) && src[cid] !== undefined && src[cid] !== null;
      out[cid] = sanitizeControlValue(ci, has ? src[cid] : undefined);
    }
    return out;
  }

  /** Convert values from a different profile after a gender switch. */
  function switchProfile(values, nextSkinId) {
    const sid = normalizeSkinId(nextSkinId, data);
    const p = data.profiles[sid];
    const out = normalizeValues(sid, values && typeof values === 'object' ? values : {});
    out.gender = genderForSkinId(sid);
    // Explicitly reset hidden/gender-specific controls through the target
    // profile's sanitizer (e.g. female beardType is hidden and becomes 0).
    for (const [cid, ci] of Object.entries(p.controlIndex)) {
      if (ci.hidden) out[cid] = ci.defaultValue;
    }
    return out;
  }

  /** Which profile should render for the current skinId + values? */
  function resolveSkin(skinId, values) {
    if (values && values.gender !== undefined && values.gender !== null) {
      const g = String(values.gender).toLowerCase();
      if (g === '0' || g === '1' || g === 'male' || g === 'female' || g === 'man' || g === 'woman') {
        return skinIdForGender(values.gender);
      }
    }
    return normalizeSkinId(skinId, data);
  }

  /**
   * Build renderer state {tab, values, dressed}. `tab` accepts an index, a tab
   * id ('body', 'face', ...), or is omitted (0 / previous context).
   */
  function stateFor(skinId, values, extra = {}) {
    const sid = normalizeSkinId(skinId, data);
    const tabsArr = data.profiles[sid].tabs;
    const merged = values && typeof values === 'object' ? values : {};
    return {
      tab: extra.tab === undefined ? tabIndexOf(merged.tab, tabsArr) : tabIndexOf(extra.tab, tabsArr),
      values: normalizeValues(sid, merged),
      dressed: extra.dressed === undefined ? true : !!extra.dressed,
    };
  }

  /**
   * Build all props accepted by renderNativeFacegen. Extra props (locale,title,
   * showScene, canUndo, canRedo and all callbacks) are passed through unchanged.
   * If onChange is supplied it is called with the raw renderer payload; use
   * adapter.onChange(payload, ctx) inside it (or pass `autoAdaptOnChange` here).
   */
  function buildProps(args = {}) {
    const {
      skinId, values, tab, dressed, assetBase, autoAdaptOnChange, onChange, ...rest
    } = args;
    const sid = normalizeSkinId(skinId, data);
    const props = {
      ...rest,
      assetBase: assetBase || baseAssetBase,
      tabs: tabs(sid),
      state: stateFor(sid, values, { tab, dressed }),
    };
    if (typeof onChange === 'function') {
      if (autoAdaptOnChange) props.onChange = (event) => onChange(onChangePayload(event, { skinId: sid, values, tab, dressed }));
      else props.onChange = onChange;
    }
    return props;
  }

  function onChangePayload(event, context = {}) {
    const ctx = context || {};
    const startSkin = normalizeSkinId(ctx.skinId, data);
    const startValues = ctx.values && typeof ctx.values === 'object' ? ctx.values : defaults(startSkin);
    let incoming = { ...startValues };
    const hasState = event && event.state && typeof event.state === 'object';
    if (hasState && event.state.values && typeof event.state.values === 'object') incoming = { ...incoming, ...event.state.values };
    if (event && event.id !== undefined && event.id !== null && event.value !== undefined) incoming[event.id] = event.value;
    const targetSkin = resolveSkin(startSkin, incoming);
    const profileChanged = targetSkin !== startSkin;
    const nextValues = profileChanged ? switchProfile(incoming, targetSkin) : normalizeValues(startSkin, incoming);
    const tabInput = hasState && event.state.tab !== undefined ? event.state.tab : ctx.tab;
    const state = {
      tab: tabIndexOf(tabInput, data.profiles[targetSkin].tabs),
      values: nextValues,
      dressed: hasState && event.state.dressed !== undefined ? !!event.state.dressed : (ctx.dressed === undefined ? true : !!ctx.dressed),
    };
    return {
      skinId: targetSkin,
      values: { ...nextValues },
      state,
      tab: state.tab,
      dressed: state.dressed,
      profileChanged,
      genderChanged: profileChanged,
      changedId: event && event.id !== undefined ? event.id : null,
      action: event && event.action ? event.action : null,
      value: event ? event.value : undefined,
    };
  }

  /** Convenience for the very common buildProps({onChange}) wiring. */
  function onChange(event, context) { return onChangePayload(event, context); }

  return {
    data,
    schema: data.schema,
    version: data.schemaVersion || NATIVE_DATA_V4_VERSION,
    defaultAssetBase: baseAssetBase,
    profile: profileOf,
    getProfile: profileOf,
    cloneProfile: profile,
    tabs,
    getTabs: tabs,
    defaults,
    getDefaultValues: defaults,
    controlIndex,
    getControlIndex: controlIndex,
    controlInfo,
    palette,
    paletteFor: palette,
    options: optionsList,
    optionsFor: optionsList,
    counts,
    normalizeSkinId: (input) => normalizeSkinId(input, data),
    resolveSkin,
    normalizeValues,
    sanitize: normalizeValues,
    switchProfile,
    stateFor,
    buildState: stateFor,
    buildProps,
    onChange: onChangePayload,
    applyChange: onChangePayload,
    get defaultProfile() { return data.defaultProfile || 'man'; },
    get profiles() { return data.profiles; },
  };
}

export default createNativeFacegenAdapter;
