/**
 * native-wardrobe.js — the host drawer opened by the original toolbar's 7th
 * button (clothes). It is presentation + callbacks only: the host passes the
 * armour list and decides what selection means.
 *
 *   import { mountNativeWardrobe } from './ui/wardrobe/native-wardrobe.js';
 *   import './ui/wardrobe/native-wardrobe.css';
 *   const wardrobe = mountNativeWardrobe(document.body, {
 *     open: false,                                       // open() shows it
 *     items: catalog.armor,                              // 1300 v4 armour records
 *     moduleLabels: catalog.moduleLabelsZh,              // optional
 *     equipped: currentOutfitIds,                        // array|Set|function(item)
 *     assetBase: '/assets/ui/native/',                   // real UI sprites
 *     onSelect(item, ctx) { … },                         // row click
 *     onSlot(slotId, ctx) { … },                         // head/cape/shoulder/body/hands/legs
 *     onClose(reason) { … },                             // × / scrim / Esc
 *   });
 *   wardrobe.open(); wardrobe.update({ equipped: nextIds }); wardrobe.close();
 *
 * Six slots: 头部 head · 披风 cape · 肩部 shoulder · 身体 body · 手部 hands · 腿部 legs.
 * In the v4 catalog cape armour exposes wardrobeSlots ['cape','shoulder'], so the
 * 肩部 tab is an alias view of those 172 items; the other five map 1:1 to nativeSlot.
 */

export const WARDROBE_SLOTS = Object.freeze([
  Object.freeze({ id: 'head', zh: '头部', en: 'Head', glyph: 'helm' }),
  Object.freeze({ id: 'cape', zh: '披风', en: 'Cape', glyph: 'cape' }),
  Object.freeze({ id: 'shoulder', zh: '肩部', en: 'Shoulder', glyph: 'shoulder', keys: ['shoulder'] }),
  Object.freeze({ id: 'body', zh: '身体', en: 'Body', glyph: 'body' }),
  Object.freeze({ id: 'hands', zh: '手部', en: 'Hands', glyph: 'glove' }),
  Object.freeze({ id: 'legs', zh: '腿部', en: 'Legs', glyph: 'boot' }),
]);
export const WARDROBE_SOURCE_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', zh: '全部', en: 'All' }),
  Object.freeze({ id: 'official', zh: '原版', en: 'Official' }),
  Object.freeze({ id: 'mod', zh: 'Mod', en: 'Mod' }),
]);
export const WARDROBE_ROW_HEIGHT = 72;
export const WARDROBE_OVERSCAN = 4;
export const WARDROBE_DEFAULT_MODULE_LABELS = Object.freeze({
  Native: '原版 Native',
  SandBoxCore: '沙盒核心',
  SandBox: '沙盒',
  NavalDLC: '海战 DLC',
  CalradiaKingdomExpansion: 'CKE Mod',
});

const SLOT_GLYPHS = {
  helm: '<path d="M12 3 4 6v5c0 5 3.4 8.2 8 10 4.6-1.8 8-5 8-10V6l-8-3Zm-5 6h10v2H7v-2Zm1 4h8c-.5 1.8-2 3.3-4 4.2C10 16.3 8.5 14.8 8 13Z"/>',
  cape: '<path d="M8 3h8l3 3-2 15-4-2H11l-4 2L5 6l3-3Zm1 5-1 9 3-1h2l3 1-1-9H9Z"/>',
  shoulder: '<path d="M3 9c2-4 5-6 9-6s7 2 9 6l-3 5-3-2v7H9v-7l-3 2-3-5Zm5 8h8v-9h-2v3h-4v-3H8v9Z"/>',
  body: '<path d="M8 3 4 5l-1 6 4 1v9h10v-9l4-1-1-6-4-2-2 3h-4L8 3Zm0 5 4 2 4-2v10H8V8Z"/>',
  glove: '<path d="M6 12V6a1.5 1.5 0 0 1 3 0v4h1V3.5a1.5 1.5 0 0 1 3 0V10h1V4.5a1.5 1.5 0 0 1 3 0V11h1V7a1.5 1.5 0 0 1 3 0v8c0 3.3-2.7 6-6 6h-3c-2.2 0-4.2-1.2-5.2-3L3 13.5a1.6 1.6 0 0 1 2.7-1.7L7 13.5V12H6Z"/>',
  boot: '<path d="M6 3h7v9l5 2.5c2 .9 3 2.3 3 4.5v2H6V3Zm2 2v4h3V5H8Zm0 6v7h10v-1c0-1.2-.5-2-1.7-2.5L11 12H8Z"/>',
};
const SVG_OPEN = '<svg class="nwv-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">';

function isObj(v) { return v !== null && typeof v === 'object'; }
function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function normText(v) { return String(v === undefined || v === null ? '' : v).trim(); }
function normalizeBase(base) {
  let b = base ? String(base) : '/assets/ui/native/';
  if (!/\/$/.test(b)) b += '/';
  return b;
}
function safeCall(fn, ...args) {
  if (typeof fn !== 'function') return;
  try { fn(...args); } catch (err) { if (typeof console !== 'undefined') console.error('[native-wardrobe] callback error:', err); }
}

function normalizeItem(raw, index) {
  const it = isObj(raw) ? raw : {};
  const id = it.id !== undefined && it.id !== null ? String(it.id) : '__nwv_' + index;
  const name = normText(it.nameZh || it.name || it.nameEn || it.nameRaw || id) || id;
  const nameEn = normText(it.nameEn || it.nameRaw);
  const module = normText(it.module || 'Unknown');
  const kind = it.moduleKind === 'mod' || it.moduleKind === 'official'
    ? it.moduleKind
    : (['Native', 'SandBoxCore', 'SandBox', 'NavalDLC', 'Multiplayer', 'CustomBattle', 'StoryMode'].includes(module) ? 'official' : 'mod');
  let slots = Array.isArray(it.wardrobeSlots) ? it.wardrobeSlots.slice() : [];
  if (it.nativeSlot && !slots.includes(it.nativeSlot)) slots.push(it.nativeSlot);
  slots = slots.map(String);
  const armorRaw = it.armorValue !== undefined && it.armorValue !== null ? it.armorValue : (isObj(it.armorDetails) ? Object.values(it.armorDetails)[0] : null);
  const armorNum = Number(armorRaw);
  const armor = Number.isFinite(armorNum) ? armorNum : null;
  const typeLabel = normText(it.type || it.typeCanonical || '').replace(/([a-z])([A-Z])/g, '$1 $2');
  return {
    item: it, rawIndex: index, id, name, nameEn, module, kind,
    slots, slotSet: new Set(slots), armor, typeLabel,
  };
}

/**
 * Mount the native wardrobe drawer. Returns an imperative controller.
 * @param {Element|string} root Element or CSS selector to append the layer to.
 * @param {object} [props]
 */
export function mountNativeWardrobe(root, props = {}) {
  if (typeof root === 'string') root = document.querySelector(root);
  if (!root || root.nodeType !== 1) throw new Error('[native-wardrobe] mountNativeWardrobe(root, props): root must be an Element or selector');

  let config = { ...props };
  let assetBase = normalizeBase(config.assetBase);
  let locale = config.locale === 'en' ? 'en' : 'zh';
  let slots = normalizeSlots(config.slots);
  let sourceFilters = WARDROBE_SOURCE_FILTERS.slice();
  let moduleLabels = { ...WARDROBE_DEFAULT_MODULE_LABELS, ...(isObj(config.moduleLabels) ? config.moduleLabels : {}) };
  let equipped = normalizeEquipped(config.equipped !== undefined ? config.equipped : config.equippedIds);
  let records = [];
  let bySlot = new Map();
  let filtered = [];
  let totalBySlot = new Map();
  let countsBySource = { all: 0, official: 0, mod: 0 };
  let state = {
    open: config.open !== false,
    slot: validSlotId(config.slot) || slots[0].id,
    source: validSource(config.source) || 'all',
    query: typeof config.query === 'string' ? config.query : '',
  };
  let destroyed = false;
  let expanded = false;
  let lastFocus = null;
  let rafToken = 0;
  let visibleRows = [];
  let rowByIndex = new Map();
  const uid = 'nwv' + Math.random().toString(36).slice(2, 9);
  const ROW_H = WARDROBE_ROW_HEIGHT;
  const OVERSCAN = WARDROBE_OVERSCAN;
  const layer = document.createElement('div');
  layer.className = 'nwv-layer';
  layer.hidden = true;
  layer.setAttribute('data-nwv-root', '');
  root.appendChild(layer);

  let els = {};

  function txt(key) {
    const zh = {
      close: '关闭', closeAria: '关闭衣柜', titleMain: '衣柜', titleSub: '· Wardrobe',
      kicker: 'ORIGINAL TOOLBAR · SLOT 7', desc: '原版左工具条第 7 按钮呼出的宿主抽屉 · 六槽装备',
      searchPlaceholder: '搜索本槽位装备（中文名 / 英文名 / 模块）', clearAria: '清空搜索',
      slotAria: '装备槽位', sourceAria: '来源筛选', listAria: '装备列表',
      all: '全部', official: '原版', mod: 'Mod', armor: '护甲', equipped: '已装备',
      emptyTitle: '此条件下没有装备', emptyHint: '请更换槽位、来源筛选或清空搜索词。',
      hoverKey: '悬停预览', hoverIdle: '将指针移到装备行上查看完整名称与模块。',
      loading: '正在读取装备…', hint: '虚拟滚动', escHint: 'Esc 关闭', selectHint: '点击装备触发 onSelect',
    };
    const en = {
      close: 'Close', closeAria: 'Close wardrobe', titleMain: 'Wardrobe', titleSub: '· Equipment',
      kicker: 'ORIGINAL TOOLBAR · SLOT 7', desc: 'Host drawer opened by the 7th toolbar button · six armour slots',
      searchPlaceholder: 'Search this slot (Chinese / English / module)', clearAria: 'Clear search',
      slotAria: 'Equipment slots', sourceAria: 'Source filter', listAria: 'Equipment list',
      all: 'All', official: 'Official', mod: 'Mod', armor: 'ARM', equipped: 'Equipped',
      emptyTitle: 'No equipment matches', emptyHint: 'Try another slot, source filter or clear the search.',
      hoverKey: 'Hover preview', hoverIdle: 'Point at a row to preview its full name and module.',
      loading: 'Loading equipment…', hint: 'virtual scroll', escHint: 'Esc to close', selectHint: 'Click a row to trigger onSelect',
    };
    return (locale === 'en' ? en : zh)[key] || key;
  }

  function slotName(s, l = locale) {
    if (isObj(s)) return normText(l === 'en' ? (s.en || s.zh) : (s.zh || s.en)) || String(s.id);
    const hit = slots.find((x) => x.id === s);
    return hit ? (locale === 'en' ? hit.en : hit.zh) : String(s);
  }
  function sourceName(s) {
    const hit = sourceFilters.find((x) => x.id === s);
    return hit ? txt(hit.id) : s;
  }
  function validSlotId(id) {
    return slots.some((s) => s.id === id) ? id : null;
  }
  function validSource(id) {
    return sourceFilters.some((s) => s.id === id) ? id : null;
  }
  function normalizeSlots(input) {
    if (!Array.isArray(input) || !input.length) return WARDROBE_SLOTS.map((s) => ({ ...s }));
    const out = [];
    for (const s of input) {
      if (typeof s === 'string') {
        const base = WARDROBE_SLOTS.find((x) => x.id === s);
        if (base) out.push({ ...base });
      } else if (isObj(s) && s.id) {
        const base = WARDROBE_SLOTS.find((x) => x.id === s.id) || {};
        out.push({ ...base, ...s, id: String(s.id), zh: s.zh || base.zh || s.id, en: s.en || base.en || s.id, glyph: s.glyph || base.glyph || 'body' });
      }
    }
    return out.length ? out : WARDROBE_SLOTS.map((s) => ({ ...s }));
  }
  function normalizeEquipped(v) {
    if (typeof v === 'function') return v;
    if (v instanceof Set) return new Set(Array.from(v, (x) => String(x)));
    if (Array.isArray(v)) return new Set(v.map((x) => String(isObj(x) ? (x.id !== undefined ? x.id : x) : x)));
    if (isObj(v)) {
      // Accept {slot: itemId} or { equippedIds: [...] } or { head: {id} } maps.
      if (Array.isArray(v.equippedIds)) return new Set(v.equippedIds.map(String));
      const vals = [];
      for (const x of Object.values(v)) {
        if (x === null || x === undefined || x === '') continue;
        if (isObj(x)) { if (x.id !== undefined) vals.push(String(x.id)); }
        else vals.push(String(x));
      }
      return new Set(vals);
    }
    return new Set();
  }
  function isEquipped(rec) {
    if (rec.item && rec.item.equipped === true) return true;
    if (typeof equipped === 'function') { try { return !!equipped(rec.item, state); } catch (_) { return false; } }
    return equipped instanceof Set ? equipped.has(rec.id) : false;
  }
  function moduleLabel(module) { return moduleLabels[module] || module; }

  function rebuildIndex() {
    const rawItems = Array.isArray(config.items) ? config.items
      : (isObj(config.catalog) && Array.isArray(config.catalog.armor) ? config.catalog.armor : []);
    records = rawItems.map(normalizeItem);
    for (const rec of records) {
      rec.moduleLabel = moduleLabel(rec.module);
      rec.search = [rec.name, rec.nameEn, rec.item.nameRaw, rec.id, rec.module, rec.moduleLabel, rec.typeLabel].filter(Boolean).join(' ').toLowerCase();
    }
    bySlot = new Map();
    totalBySlot = new Map();
    for (const s of slots) {
      const keys = Array.isArray(s.keys) && s.keys.length ? s.keys : [s.id];
      const arr = records.filter((rec) => keys.some((k) => rec.slotSet.has(k)));
      bySlot.set(s.id, arr);
      totalBySlot.set(s.id, arr.length);
    }
    if (!validSlotId(state.slot)) state.slot = slots[0].id;
  }

  function computeFiltered() {
    const slotArr = bySlot.get(state.slot) || [];
    const q = state.query.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const afterQuery = tokens.length ? slotArr.filter((rec) => tokens.every((t) => rec.search.includes(t))) : slotArr;
    const c = { all: afterQuery.length, official: 0, mod: 0 };
    for (const rec of afterQuery) c[rec.kind === 'mod' ? 'mod' : 'official'] += 1;
    countsBySource = c;
    filtered = state.source === 'all' ? afterQuery : afterQuery.filter((rec) => (state.source === 'mod' ? rec.kind === 'mod' : rec.kind !== 'mod'));
  }

  function assetUrl(rel) { return assetBase + rel; }
  function applyAssetVars() {
    layer.style.setProperty('--nwv-panel-img', 'url("' + assetUrl('panel/character_creation_panel.png') + '")');
    layer.style.setProperty('--nwv-done-hover-img', 'url("' + assetUrl('panel/done_button_hover_400x64.png') + '")');
    layer.style.setProperty('--nwv-card-img', 'url("' + assetUrl('panel/facegen_card.png') + '")');
    layer.style.setProperty('--nwv-card-selected-img', 'url("' + assetUrl('panel/facegen_card_selected.png') + '")');
  }

  function buildShell() {
    applyAssetVars();
    layer.setAttribute('data-locale', locale);
    layer.innerHTML = [
      '<div class="nwv-scrim" data-nwv-close="scrim" aria-hidden="true"></div>',
      '<aside class="nwv-drawer" role="dialog" aria-modal="true" aria-labelledby="' + uid + '-title" aria-describedby="' + uid + '-desc" tabindex="-1">',
      '  <header class="nwv-head">',
      '    <div class="nwv-kicker">' + esc(txt('kicker')) + '</div>',
      '    <div class="nwv-title-row"><h2 class="nwv-title" id="' + uid + '-title">' + esc(txt('titleMain')) + ' <span class="nwv-title-sub">' + esc(txt('titleSub')) + '</span></h2>',
      '      <button type="button" class="nwv-close-btn" data-nwv-close="button" aria-label="' + esc(txt('closeAria')) + '"><span class="nwv-close-x" aria-hidden="true"></span><span class="nwv-close-label">' + esc(txt('close')) + '</span></button></div>',
      '    <p class="nwv-desc" id="' + uid + '-desc">' + esc(txt('desc')) + '</p>',
      '    <img class="nwv-rule" alt="" aria-hidden="true" src="' + esc(assetUrl('panel/stone_divider.png')) + '">',
      '  </header>',
      '  <nav class="nwv-slots" role="tablist" aria-label="' + esc(txt('slotAria')) + '"></nav>',
      '  <div class="nwv-toolbar">',
      '    <div class="nwv-sources" role="group" aria-label="' + esc(txt('sourceAria')) + '"></div>',
      '    <label class="nwv-search"><svg class="nwv-search-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 1 0 4.65 13.38l4.23 4.24 1.42-1.42-4.24-4.23A7.5 7.5 0 0 0 10.5 3Zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11Z"/></svg>',
      '      <input class="nwv-input" type="search" autocomplete="off" spellcheck="false" aria-label="' + esc(txt('searchPlaceholder')) + '" placeholder="' + esc(txt('searchPlaceholder')) + '">',
      '      <button class="nwv-clear" type="button" aria-label="' + esc(txt('clearAria')) + '" hidden>×</button>',
      '    </label>',
      '  </div>',
      '  <div class="nwv-summary" aria-live="polite"><span class="nwv-summary-main"></span><span class="nwv-summary-equip"></span></div>',
      '  <div class="nwv-list-wrap">',
      '    <div class="nwv-scroll" role="listbox" tabindex="0" aria-label="' + esc(txt('listAria')) + '"><div class="nwv-spacer"><div class="nwv-rows"></div></div></div>',
      '    <div class="nwv-empty" hidden><div class="nwv-empty-ico" aria-hidden="true">' + SVG_OPEN + SLOT_GLYPHS.helm + '</svg></div><div class="nwv-empty-title">' + esc(txt('emptyTitle')) + '</div><div class="nwv-empty-hint">' + esc(txt('emptyHint')) + '</div></div>',
      '  </div>',
      '  <footer class="nwv-foot">',
      '    <div class="nwv-hover"><span class="nwv-hover-k">' + esc(txt('hoverKey')) + '</span><span class="nwv-hover-v">' + esc(txt('hoverIdle')) + '</span></div>',
      '    <div class="nwv-foot-note"><span class="nwv-foot-total"></span><span class="nwv-foot-keys">' + esc(txt('selectHint')) + ' · ' + esc(txt('escHint')) + '</span></div>',
      '  </footer>',
      '</aside>',
    ].join('\n');
    els = {
      scrim: layer.querySelector('.nwv-scrim'),
      drawer: layer.querySelector('.nwv-drawer'),
      slots: layer.querySelector('.nwv-slots'),
      sources: layer.querySelector('.nwv-sources'),
      search: layer.querySelector('.nwv-search'),
      input: layer.querySelector('.nwv-input'),
      clear: layer.querySelector('.nwv-clear'),
      summaryMain: layer.querySelector('.nwv-summary-main'),
      summaryEquip: layer.querySelector('.nwv-summary-equip'),
      scroll: layer.querySelector('.nwv-scroll'),
      spacer: layer.querySelector('.nwv-spacer'),
      rows: layer.querySelector('.nwv-rows'),
      empty: layer.querySelector('.nwv-empty'),
      hoverV: layer.querySelector('.nwv-hover-v'),
      footTotal: layer.querySelector('.nwv-foot-total'),
      footKeys: layer.querySelector('.nwv-foot-keys'),
      title: layer.querySelector('.nwv-title'),
      desc: layer.querySelector('.nwv-desc'),
      kicker: layer.querySelector('.nwv-kicker'),
      imgRule: layer.querySelector('.nwv-rule'),
      closeLabel: layer.querySelector('.nwv-close-label'),
      closeBtn: layer.querySelector('.nwv-close-btn'),
      emptyTitle: layer.querySelector('.nwv-empty-title'),
      emptyHint: layer.querySelector('.nwv-empty-hint'),
      hoverK: layer.querySelector('.nwv-hover-k'),
    };
    bindEvents();
  }

  function bindEvents() {
    layer.addEventListener('click', onClick);
    layer.addEventListener('input', onInput);
    layer.addEventListener('scroll', onScroll, true);
    layer.addEventListener('mouseover', onHover);
    layer.addEventListener('mouseleave', onLeave, true);
    layer.addEventListener('focusin', onFocusIn);
    layer.addEventListener('keydown', onKeyDown);
  }

  function renderChrome() {
    // locale-dependent static chrome in case update({locale}) was called
    layer.setAttribute('data-locale', locale);
    els.kicker.textContent = txt('kicker');
    els.title.innerHTML = esc(txt('titleMain')) + ' <span class="nwv-title-sub">' + esc(txt('titleSub')) + '</span>';
    els.desc.textContent = txt('desc');
    els.input.setAttribute('placeholder', txt('searchPlaceholder'));
    els.input.setAttribute('aria-label', txt('searchPlaceholder'));
    els.clear.setAttribute('aria-label', txt('clearAria'));
    els.closeBtn.setAttribute('aria-label', txt('closeAria'));
    els.closeLabel.textContent = txt('close');
    els.scroll.setAttribute('aria-label', txt('listAria'));
    els.hoverK.textContent = txt('hoverKey');
    els.emptyTitle.textContent = txt('emptyTitle');
    els.emptyHint.textContent = txt('emptyHint');
    els.footKeys.textContent = txt('selectHint') + ' · ' + txt('escHint');
    els.imgRule.src = assetUrl('panel/stone_divider.png');
    // slots
    els.slots.innerHTML = slots.map((s) => {
      const active = s.id === state.slot;
      const glyph = SLOT_GLYPHS[s.glyph] || SLOT_GLYPHS.body;
      return '<button type="button" class="nwv-slot' + (active ? ' is-active' : '') + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-nwv-slot="' + esc(s.id) + '" title="' + esc(slotName(s) + ' · ' + (totalBySlot.get(s.id) || 0) + ' ' + (locale === 'en' ? 'items' : '件')) + '">'
        + SVG_OPEN + glyph + '</svg><span class="nwv-slot-text"><span class="nwv-slot-zh">' + esc(slotName(s)) + '</span><span class="nwv-slot-n">' + (totalBySlot.get(s.id) || 0) + '</span></span></button>';
    }).join('');
    // source filter
    els.sources.innerHTML = sourceFilters.map((s) => {
      const active = s.id === state.source;
      return '<button type="button" class="nwv-source' + (active ? ' is-active' : '') + '" data-nwv-source="' + esc(s.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(txt(s.id)) + '<span class="nwv-source-n">' + (countsBySource[s.id] || 0) + '</span></button>';
    }).join('');
    if (els.input.value !== state.query) els.input.value = state.query;
    els.clear.hidden = !state.query;
    // summary
    const q = state.query.trim();
    const slotLabel = slotName(state.slot);
    els.summaryMain.textContent = locale === 'en'
      ? slotLabel + ' · showing ' + filtered.length + ' of ' + countsBySource.all + (q ? ' matches' : ' items')
      : slotLabel + ' · 当前显示 ' + filtered.length + ' / ' + countsBySource.all + (q ? ' 条匹配' : ' 条');
    let equippedInView = 0;
    for (const rec of filtered) if (isEquipped(rec)) equippedInView += 1;
    els.summaryEquip.textContent = locale === 'en' ? equippedInView + ' equipped in view' : '其中已装备 ' + equippedInView + ' 件';
    els.footTotal.textContent = locale === 'en'
      ? records.length + ' armour items · ' + filtered.length + ' shown'
      : '共 ' + records.length + ' 件护甲 · 本槽位 ' + (totalBySlot.get(state.slot) || 0) + ' 件';
  }

  function setHover(rec) {
    if (!rec) {
      els.hoverV.textContent = txt('hoverIdle');
      els.hoverV.classList.remove('is-active');
      return;
    }
    let equip = '';
    try { equip = isEquipped(rec) ? ' · ' + txt('equipped') : ''; } catch (_) {}
    els.hoverV.textContent = rec.name + (rec.nameEn && rec.nameEn !== rec.name ? '  /  ' + rec.nameEn : '') + '  ·  ' + rec.moduleLabel + (rec.armor !== null ? '  ·  ' + txt('armor') + ' ' + rec.armor : '') + equip;
    els.hoverV.classList.add('is-active');
  }

  function rowMarkup(rec, index) {
    const equippedNow = isEquipped(rec);
    const top = index * ROW_H + 3;
    const h = ROW_H - 6;
    const glyph = SLOT_GLYPHS[slots.find((s) => s.id === state.slot)?.glyph || 'body'] || SLOT_GLYPHS.body;
    const modClass = rec.kind === 'mod' ? 'nwv-badge--mod' : 'nwv-badge--official';
    const title = rec.name + ' · ' + rec.moduleLabel + (rec.armor !== null ? ' · ' + txt('armor') + ' ' + rec.armor : '') + (equippedNow ? ' · ' + txt('equipped') : '');
    return '<button type="button" class="nwv-row' + (equippedNow ? ' is-equipped' : '') + '" role="option" aria-selected="' + (equippedNow ? 'true' : 'false') + '" data-nwv-index="' + index + '" data-nwv-id="' + esc(rec.id) + '" title="' + esc(title) + '" style="top:' + top + 'px;height:' + h + 'px" tabindex="-1">'
      + '<span class="nwv-row-main"><span class="nwv-row-ico" aria-hidden="true">' + SVG_OPEN + glyph + '</svg></span>'
      + '<span class="nwv-row-text"><span class="nwv-item-name">' + esc(rec.name) + '</span>'
      + '<span class="nwv-item-meta"><span class="nwv-badge ' + modClass + '">' + esc(rec.moduleLabel) + '</span>'
      + (rec.typeLabel ? '<span class="nwv-type">' + esc(rec.typeLabel) + '</span>' : '')
      + (equippedNow ? '<span class="nwv-equip-tag">' + esc(txt('equipped')) + '</span>' : '')
      + '</span></span></span>'
      + '<span class="nwv-row-side"><span class="nwv-armor"' + (rec.armor === null ? ' hidden' : '') + '><span class="nwv-armor-label">' + esc(txt('armor')) + '</span><span class="nwv-armor-num">' + (rec.armor === null ? '' : esc(String(rec.armor))) + '</span></span>'
      + '<span class="nwv-chev" aria-hidden="true">›</span></span>'
      + '</button>';
  }

  function renderWindow(force = false) {
    if (!els.scroll) return;
    const n = filtered.length;
    els.spacer.style.height = (n * ROW_H) + 'px';
    if (!n) { els.rows.innerHTML = ''; visibleRows = []; rowByIndex = new Map(); els.empty.hidden = false; return; }
    els.empty.hidden = true;
    const st = els.scroll.scrollTop || 0;
    const h = els.scroll.clientHeight || 480;
    const start = Math.max(0, Math.floor(st / ROW_H) - OVERSCAN);
    const end = Math.min(n, Math.ceil((st + h) / ROW_H) + OVERSCAN);
    if (!force && start === visibleRows.start && end === visibleRows.end) return;
    visibleRows = { start, end };
    let html = '';
    rowByIndex = new Map();
    for (let i = start; i < end; i += 1) {
      const rec = filtered[i];
      html += rowMarkup(rec, i);
      rowByIndex.set(i, rec);
    }
    els.rows.innerHTML = html;
  }

  function render(opts = {}) {
    if (destroyed) return;
    if (opts.resetScroll && els.scroll) els.scroll.scrollTop = 0;
    computeFiltered();
    renderChrome();
    visibleRows = {};
    renderWindow(true);
    layer.hidden = !state.open;
    layer.setAttribute('data-open', state.open ? 'true' : 'false');
    layer.setAttribute('data-slot', state.slot);
    layer.setAttribute('data-source', state.source);
  }

  function open(patch) {
    if (destroyed) return api;
    if (patch && typeof patch === 'object') return update({ ...patch, open: true });
    if (!state.open) {
      state.open = true;
      if (document.activeElement && typeof document.activeElement.focus === 'function') lastFocus = document.activeElement;
      render({});
      // measure after unhide; focus the drawer so Esc works even without pointer.
      requestAnimationFrame(() => { if (!destroyed && state.open) { renderWindow(true); try { els.drawer.focus({ preventScroll: true }); } catch (_) {} } });
    }
    return api;
  }
  function close(reason, opts = {}) {
    if (destroyed) return api;
    if (!state.open && opts.force !== true) return api;
    state.open = false;
    layer.hidden = true;
    layer.setAttribute('data-open', 'false');
    if (opts.emit !== false) safeCall(config.onClose, reason || 'api', snapshot());
    if (opts.restoreFocus !== false && lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (_) {}
    }
    return api;
  }

  function onClick(ev) {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    const closeEl = target.closest('[data-nwv-close]');
    if (closeEl && layer.contains(closeEl)) {
      const reason = closeEl.getAttribute('data-nwv-close') === 'scrim' ? 'scrim' : 'button';
      if (reason === 'scrim' && config.closeOnScrim === false) return;
      close(reason);
      return;
    }
    const slotEl = target.closest('[data-nwv-slot]');
    if (slotEl && layer.contains(slotEl)) {
      const next = slotEl.getAttribute('data-nwv-slot');
      if (validSlotId(next) && next !== state.slot) {
        state.slot = next;
        setHover(null);
        render({ resetScroll: true });
        safeCall(config.onSlot, next, { slot: next, source: state.source, state: snapshot() });
      }
      return;
    }
    const srcEl = target.closest('[data-nwv-source]');
    if (srcEl && layer.contains(srcEl)) {
      const next = srcEl.getAttribute('data-nwv-source');
      if (validSource(next) && next !== state.source) {
        state.source = next;
        setHover(null);
        render({ resetScroll: true });
        safeCall(config.onSourceChange, next, { source: next, slot: state.slot, state: snapshot() });
      }
      return;
    }
    if (target.closest('.nwv-clear')) {
      state.query = '';
      setHover(null);
      render({ resetScroll: true });
      try { els.input.focus(); } catch (_) {}
      safeCall(config.onQueryChange, '', { query: '', state: snapshot() });
      return;
    }
    const rowEl = target.closest('.nwv-row');
    if (rowEl && layer.contains(rowEl)) {
      const idx = Number(rowEl.getAttribute('data-nwv-index'));
      const rec = rowByIndex.get(idx);
      if (!rec) return;
      safeCall(config.onSelect, rec.item, {
        item: rec.item, index: idx, id: rec.id, name: rec.name, module: rec.module,
        moduleKind: rec.kind, armorValue: rec.armor, slot: state.slot, source: state.source,
        equipped: safeIsEquipped(rec), state: snapshot(),
      });
      if (config.closeOnSelect) close('select');
    }
  }
  function safeIsEquipped(rec) {
    try { return isEquipped(rec); } catch (_) { return false; }
  }
  function onInput(ev) {
    if (ev.target !== els.input) return;
    const next = typeof ev.target.value === 'string' ? ev.target.value : '';
    if (next === state.query) return;
    state.query = next;
    setHover(null);
    render({ resetScroll: true });
    safeCall(config.onQueryChange, next, { query: next, state: snapshot() });
  }
  function onScroll(ev) {
    if (ev.target !== els.scroll || destroyed) return;
    if (rafToken) return;
    rafToken = requestAnimationFrame(() => {
      rafToken = 0;
      if (!destroyed) renderWindow(false);
    });
  }
  function recFromEvent(ev) {
    const t = ev.target instanceof Element ? ev.target.closest('.nwv-row') : null;
    if (!t || !layer.contains(t)) return null;
    return rowByIndex.get(Number(t.getAttribute('data-nwv-index'))) || null;
  }
  function onHover(ev) {
    if (!els.rows.contains(ev.target)) return;
    const rec = recFromEvent(ev);
    if (rec) setHover(rec);
  }
  function onLeave(ev) {
    if (ev.target === els.rows || ev.target === els.scroll) setHover(null);
  }
  function onFocusIn(ev) {
    if (ev.target instanceof Element && ev.target.classList.contains('nwv-row')) {
      const rec = rowByIndex.get(Number(ev.target.getAttribute('data-nwv-index')));
      if (rec) setHover(rec);
    }
  }
  function onKeyDown(ev) {
    if (ev.key === 'Escape') {
      if (config.closeOnEsc === false) return;
      ev.preventDefault();
      ev.stopPropagation();
      close('escape');
      return;
    }
    if (ev.key === 'Tab' && state.open) {
      const focusables = Array.from(els.drawer.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]), [tabindex="0"]')).filter((el) => el.offsetParent !== null || el === els.scroll);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (ev.shiftKey && (document.activeElement === first || document.activeElement === els.drawer)) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      return;
    }
    // Simple roving activation inside the virtual list: ArrowUp / ArrowDown / Enter.
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (document.activeElement === els.input) return;
      ev.preventDefault();
      const cur = document.activeElement instanceof Element && document.activeElement.classList.contains('nwv-row')
        ? Number(document.activeElement.getAttribute('data-nwv-index')) : (ev.key === 'ArrowDown' ? -1 : filtered.length);
      const next = Math.min(filtered.length - 1, Math.max(0, cur + (ev.key === 'ArrowDown' ? 1 : -1)));
      if (next >= 0 && next < filtered.length) {
        els.scroll.scrollTop = Math.max(0, next * ROW_H - els.scroll.clientHeight / 2 + ROW_H / 2);
        renderWindow(true);
        requestAnimationFrame(() => {
          const el = els.rows.querySelector('.nwv-row[data-nwv-index="' + next + '"]');
          if (el) { el.focus({ preventScroll: true }); setHover(filtered[next]); }
        });
      }
    } else if (ev.key === 'Enter' && document.activeElement instanceof Element && document.activeElement.classList.contains('nwv-row')) {
      ev.preventDefault();
      document.activeElement.click();
    }
  }

  function snapshot() {
    return {
      open: state.open, slot: state.slot, source: state.source, query: state.query,
      locale, slotLabel: slotName(state.slot),
      counts: { total: records.length, totalBySlot: Object.fromEntries(totalBySlot), bySource: { ...countsBySource }, filtered: filtered.length, shownRows: visibleRows.end ? visibleRows.end - visibleRows.start : 0 },
    };
  }

  function update(patch = {}) {
    if (destroyed || !isObj(patch)) return api;
    let rebuild = false;
    let resetScroll = false;
    let chrome = false;
    if ('items' in patch || 'catalog' in patch) { config.items = patch.items; config.catalog = patch.catalog; rebuild = true; resetScroll = true; }
    if ('moduleLabels' in patch) { moduleLabels = { ...WARDROBE_DEFAULT_MODULE_LABELS, ...(isObj(patch.moduleLabels) ? patch.moduleLabels : {}) }; rebuild = true; }
    if ('equipped' in patch || 'equippedIds' in patch) equipped = normalizeEquipped('equipped' in patch ? patch.equipped : patch.equippedIds);
    if ('slots' in patch) { slots = normalizeSlots(patch.slots); rebuild = true; resetScroll = true; }
    if ('slot' in patch) {
      const next = validSlotId(patch.slot);
      if (next && next !== state.slot) { state.slot = next; resetScroll = true; }
      else if (!next && patch.slot !== undefined) { resetScroll = true; }
    }
    if ('source' in patch) { const next = validSource(patch.source); if (next && next !== state.source) { state.source = next; resetScroll = true; } }
    if ('query' in patch) { const q = typeof patch.query === 'string' ? patch.query : ''; if (q !== state.query) { state.query = q; resetScroll = true; } }
    if ('locale' in patch) { const l = patch.locale === 'en' ? 'en' : 'zh'; if (l !== locale) { locale = l; chrome = true; } }
    if ('assetBase' in patch) { assetBase = normalizeBase(patch.assetBase); buildShell(); chrome = true; els.input.value = state.query; resetScroll = true; }
    // callbacks (so the host can supply them later)
    for (const key of ['onSelect', 'onClose', 'onSlot', 'onSourceChange', 'onQueryChange']) if (key in patch) config[key] = patch[key];
    for (const key of ['closeOnEsc', 'closeOnScrim', 'closeOnSelect', 'title']) if (key in patch) config[key] = patch[key];
    if (rebuild) rebuildIndex();
    let openChanged = false;
    if ('open' in patch) {
      const nextOpen = !!patch.open;
      if (nextOpen !== state.open) {
        openChanged = true;
        if (nextOpen && document.activeElement && typeof document.activeElement.focus === 'function') lastFocus = document.activeElement;
      }
      state.open = nextOpen;
    }
    if (patch.tab && !('slot' in patch)) { /* no-op: tab is not part of this API */ }
    if (chrome && els.title) { /* rendered in renderChrome */ }
    render({ resetScroll: resetScroll || rebuild });
    if (openChanged) {
      if (state.open) requestAnimationFrame(() => { if (!destroyed && state.open) { renderWindow(true); try { els.drawer.focus({ preventScroll: true }); } catch (_) {} } });
      else if (lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function' && patch.restoreFocus !== false) {
        try { lastFocus.focus({ preventScroll: true }); } catch (_) {}
      }
    }
    return api;
  }

  function setSlot(id, opts = {}) {
    const next = validSlotId(id);
    if (!next || next === state.slot) return false;
    state.slot = next; setHover(null); render({ resetScroll: true });
    if (opts.emit !== false) safeCall(config.onSlot, next, { slot: next, source: state.source, state: snapshot() });
    return true;
  }
  function setSource(id, opts = {}) {
    const next = validSource(id);
    if (!next || next === state.source) return false;
    state.source = next; setHover(null); render({ resetScroll: true });
    if (opts.emit !== false) safeCall(config.onSourceChange, next, { source: next, slot: state.slot, state: snapshot() });
    return true;
  }
  function setQuery(q, opts = {}) {
    const next = typeof q === 'string' ? q : '';
    if (next === state.query) return false;
    state.query = next; setHover(null); render({ resetScroll: true });
    if (opts.emit !== false) safeCall(config.onQueryChange, next, { query: next, state: snapshot() });
    return true;
  }
  function refresh() { if (!destroyed) { computeFiltered(); visibleRows = {}; renderWindow(true); } return api; }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafToken) cancelAnimationFrame(rafToken);
    layer.remove();
    els = {}; records = []; filtered = []; visibleRows = {}; rowByIndex = new Map();
  }

  const api = {
    root, layer, version: '1.0.0',
    open, close,
    toggle(patch) { return state.open ? close('api', { emit: false }) : open(patch); },
    update, refresh, destroy,
    setSlot, setSource, setQuery,
    getState: snapshot,
    getStateSnapshot: snapshot,
    get items() { return records.map((r) => r.item); },
  };

  buildShell();
  rebuildIndex();
  render({});
  layer.hidden = !state.open;
  if (state.open) {
    requestAnimationFrame(() => { if (!destroyed && state.open) { renderWindow(true); try { els.drawer.focus({ preventScroll: true }); } catch (_) {} } });
  }
  return api;
}

export default mountNativeWardrobe;
