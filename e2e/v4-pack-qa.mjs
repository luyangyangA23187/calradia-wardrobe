import fs from 'node:fs';

// Browser verification of the standalone code bundle in three isolated install roots:
// 4190 = appearance + equipment, 4191 = appearance only, 4192 = no packs (install gate).
const root = 'D:/File/WorkSpace/dsh-im/calradia-wardrobe';
const shot = async (page, name) => page.screenshot({ path: `${root}/e2e/${name}.png` });
const out = [];
const failures = [];
const checks = [];
const rec = (name, data) => { out.push({ name, data }); console.log('PACK ' + name + ' :: ' + JSON.stringify(data)); };
const check = (ok, msg, data) => { checks.push({ ok: !!ok, msg }); if (!ok) { failures.push(msg); console.error('FAIL ' + msg + ' :: ' + JSON.stringify(data ?? null)); } else console.log('PASS ' + msg); };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-6;
const arrowRight = async (page, selector) => page.evaluate((selector) => {
  const e = document.querySelector(selector); e.focus();
  e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39, bubbles: true, cancelable: true }));
}, selector);
const waitReady = async (page, value) => page.waitForFunction((v) => document.documentElement.dataset.ready === v, value, { timeout: 60000 });
const hookErrors = async (page) => page.evaluate(() => { window.__v4errs = []; addEventListener('error', e => window.__v4errs.push(String(e.message))); addEventListener('unhandledrejection', e => window.__v4errs.push(String(e.reason))); });

const taskName = 'calradia-v4-packs';
const existing = (await listTaskSpaces()).find((s) => s.name === taskName);
const task = existing ? await useTaskSpace(taskName) : await createTaskSpace(taskName);
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

try {
  // ---------- A. No packs: the install gate must be clear and actionable. ----------
  await page.goto('http://127.0.0.1:4192/?v4=packs-empty');
  await waitReady(page, 'pack-gate');
  await page.waitForTimeout(800);
  await shot(page, 'pack-gate-empty');
  const gate = await page.evaluate(() => {
    const loading = document.getElementById('v4-loading');
    const cards = [...document.querySelectorAll('.v4-gate-pack')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
    const v = window.__atelierV4;
    return {
      ready: document.documentElement.dataset.ready, packMode: document.documentElement.dataset.packMode,
      gate: v?.gate === true, mode: v?.packages?.mode, appearance: v?.packages?.appearance?.status,
      equipment: v?.packages?.equipment?.status, issues: v?.packages?.issues,
      loadingVisible: !!loading && !loading.hidden && loading.classList.contains('is-pack-gate'),
      h1: document.querySelector('.v4-gate h1')?.textContent, cards,
      steps: [...document.querySelectorAll('.v4-gate-steps li')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      retry: !!document.getElementById('v4-pack-retry'), canvas: !!document.querySelector('#v4-stage-viewport canvas'),
      characterAbsent: v?.character === undefined,
      overflowX: document.documentElement.scrollWidth > innerWidth,
    };
  });
  rec('gate', gate);
  check(gate.ready === 'pack-gate' && gate.gate && gate.mode === 'missing-appearance', 'empty root shows install gate before loading 3D', gate);
  check(gate.appearance === 'missing' && gate.equipment === 'missing' && gate.cards.length === 2, 'gate probes both packs as missing', gate);
  check(gate.loadingVisible && gate.h1.includes('先安装捏脸资源包') && gate.steps.length === 3 && gate.retry, 'gate explains install steps and offers retry', gate);
  check(gate.characterAbsent && !gate.canvas, 'no FaceGen / 3D character is booted without appearance pack', { canvas: gate.canvas, characterAbsent: gate.characterAbsent });
  check(!gate.overflowX, 'gate fits 1920 wide without horizontal scroll', gate.overflowX);

  // ---------- B. Appearance pack only: all FaceGen controls work, outfit UI is gated. ----------
  await page.goto('http://127.0.0.1:4191/?v4=packs-appearance');
  await waitReady(page, '1');
  await page.waitForTimeout(1800);
  await hookErrors(page);
  await shot(page, 'pack-appearance-01-default');
  const appBoot = await page.evaluate(() => {
    const v = window.__atelierV4, p = v.runtimePackages;
    return {
      ready: document.documentElement.dataset.ready, mode: document.documentElement.dataset.mode,
      packMode: p.mode, managedByPacks: p.managedByPacks, appearanceInstalled: p.appearanceInstalled,
      equipmentInstalled: p.equipmentInstalled, appearanceStatus: p.appearance.status, equipmentStatus: p.equipment.status,
      hasEquipment: v.hasEquipment(), equipmentEnabled: v.equipmentEnabled, wardrobe: v.wardrobe ?? null,
      items: v.outfitCatalogData.items.length, starters: v.outfitCatalogData.starterOutfits.length,
      models: Object.keys(v.rawModels.models || {}).length, textureManifest: p.textures?.manifest?.id ?? p.textures?.id ?? Object.keys(p.textures || {}).length,
      facegen: { tab: v.facegen.getState().tab, visibleTabs: document.querySelectorAll('.nfg-tab').length, activePage: document.querySelector('.nfg-page.is-active')?.dataset.nfgPage },
      controls: document.querySelectorAll('.nfg-page.is-active [data-nfg-control-id]').length,
      hoodDisabled: document.getElementById('v4-hood')?.disabled, presetsDisabled: document.getElementById('v4-presets-btn')?.disabled,
      simText: document.getElementById('v4-sim')?.textContent, status: document.getElementById('v4-status-text')?.textContent,
      characterError: v.character.lastError ?? null, lastError: v.lastLoadError ?? null,
      outfit: v.snapshot.outfit, name: v.snapshot.name,
      extraUi: { wardrobeRootHidden: document.getElementById('wardrobe-root')?.hidden, presetCount: v.outfitCatalogData.starterOutfits.length },
    };
  });
  rec('appearanceBoot', appBoot);
  check(appBoot.ready === '1' && appBoot.mode === 'appearance-only' && appBoot.managedByPacks, 'appearance-only mode boots from the appearance pack', appBoot);
  check(appBoot.appearanceInstalled && !appBoot.equipmentInstalled && appBoot.equipmentStatus === 'missing', 'runtime sees appearance installed / equipment missing', appBoot);
  check(appBoot.items === 0 && appBoot.starters === 0 && !appBoot.hasEquipment && !appBoot.equipmentEnabled && !appBoot.wardrobe, 'no equipment catalog or wardrobe API exists in FaceGen-only mode', appBoot);
  check(appBoot.hoodDisabled && appBoot.presetsDisabled && appBoot.simText.includes('纯捏脸') && appBoot.status.includes('纯捏脸模式'), 'outfit entry points are disabled and labeled FaceGen-only', appBoot);
  check(appBoot.characterError == null && appBoot.controls > 0 && appBoot.facegen.visibleTabs === 7, 'real FaceGen UI renders seven tabs with active controls', appBoot.facegen);
  check(appBoot.models > 0 && Object.values(appBoot.outfit).every(x => x === null), 'real face assets load while outfit is empty', { models: appBoot.models, outfit: appBoot.outfit });

  await page.click('.nfg-tab[data-tab-index="1"]'); await page.waitForTimeout(1300);
  await shot(page, 'pack-appearance-02-face');
  await arrowRight(page, '.nfg-page.is-active [data-nfg-control-id="face_width"]'); await page.waitForTimeout(650);
  const appEdit = await page.evaluate(() => ({ face_width: __atelierV4.snapshot.values.face_width, undoClass: document.querySelector('[data-nfg-action="undo"]')?.className, active: document.documentElement.dataset.activeTab, view: __atelierV4.stage.getView(), errs: window.__v4errs }));
  await shot(page, 'pack-appearance-03-face-edited');
  check(appEdit.face_width > 0 && appEdit.face_width < .1 && appEdit.active === 'face' && appEdit.view === 'face', 'FaceGen slider edits a real morph in appearance-only mode', appEdit);
  check((appEdit.errs || []).length === 0, 'no uncaught browser errors after FaceGen edit', appEdit.errs);

  await page.click('#v4-export-btn');
  await page.waitForFunction(() => { const img = document.getElementById('v4-export-img'); const l = document.getElementById('v4-export-loading'); return !!img && img.src.startsWith('data:image/png;base64,') && !!l && l.hidden; }, undefined, { timeout: 30000 });
  await page.waitForTimeout(900);
  await shot(page, 'pack-appearance-04-export');
  const appExport = await page.evaluate(() => {
    const p = __atelierV4.exportPayload();
    return { meta: document.getElementById('v4-export-meta')?.textContent, facts: document.getElementById('v4-export-facts-text')?.textContent, assetMode: p.assetMode, outfit: p.outfit,
      sourcePacks: p.source?.packs, codeLen: p.faceCode128?.length, codeHex: /^[0-9a-f]+$/i.test(p.faceCode128 || ''), keys: Object.keys(p).sort(), srcLen: document.getElementById('v4-export-img')?.src?.length, errs: window.__v4errs };
  });
  rec('appearanceExport', appExport);
  check(appExport.assetMode === 'appearance-only' && appExport.outfit && Object.values(appExport.outfit).every(x => x === null), 'appearance export stays clothing-free', appExport.outfit);
  check(appExport.codeLen === 128 && appExport.codeHex && appExport.srcLen > 250000, 'appearance-only export renders a real card and 128-hex key', { codeLen: appExport.codeLen, codeHex: appExport.codeHex, srcLen: appExport.srcLen });
  check(appExport.sourcePacks?.managedByPacks === true && appExport.sourcePacks?.mode === 'appearance-only', 'export source records managed appearance pack and mode', appExport.sourcePacks);

  // ---------- C. Full pack: original UI + real wardrobe + real export. ----------
  await page.goto('http://127.0.0.1:4190/?v4=packs-full');
  await waitReady(page, '1');
  await page.waitForTimeout(1900);
  await hookErrors(page);
  await shot(page, 'pack-full-01-default');
  const fullBoot = await page.evaluate(() => {
    const v = window.__atelierV4, p = v.runtimePackages;
    return { ready: document.documentElement.dataset.ready, mode: document.documentElement.dataset.mode, packMode: p.mode, managedByPacks: p.managedByPacks,
      appearanceInstalled: p.appearanceInstalled, equipmentInstalled: p.equipmentInstalled, appearanceStatus: p.appearance.status, equipmentStatus: p.equipment.status,
      items: v.outfitCatalogData.items.length, starters: v.outfitCatalogData.starterOutfits.length, models: Object.keys(v.rawModels.models || {}).length,
      hasEquipment: v.hasEquipment(), equipmentEnabled: v.equipmentEnabled, hoodDisabled: document.getElementById('v4-hood')?.disabled,
      characterError: v.character.lastError ?? null, errs: window.__v4errs || [],
      resourceOrigin: [...new Set(performance.getEntriesByType('resource').map(e => { try { return new URL(e.name).origin; } catch { return ''; } }))],
      resourceCounts: {
        assetRequests: performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname.startsWith('/assets/')).length,
        manifestAppearance: performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname === '/packs/appearance.json').length,
        manifestEquipment: performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname === '/packs/equipment.json').length,
      },
      facegen: { tab: v.facegen.getState().tab, visibleTabs: document.querySelectorAll('.nfg-tab').length, controls: document.querySelectorAll('.nfg-page.is-active [data-nfg-control-id]').length },
    };
  });
  rec('fullBoot', fullBoot);
  check(fullBoot.ready === '1' && fullBoot.mode === 'full' && fullBoot.managedByPacks, 'full mode boots from installed appearance + equipment packs', fullBoot);
  check(fullBoot.appearanceInstalled && fullBoot.equipmentInstalled && fullBoot.appearanceStatus === 'installed' && fullBoot.equipmentStatus === 'installed', 'runtime probes both managed packs as installed', fullBoot);
  check(fullBoot.items === 1300 && fullBoot.starters === 18 && fullBoot.models === 1056 && fullBoot.characterError == null, 'full catalog: 1300 armors / 18 starters / 1056 real mesh definitions / no character error', fullBoot);
  check(fullBoot.hasEquipment && fullBoot.equipmentEnabled && fullBoot.hoodDisabled === false, 'wardrobe is enabled only in full mode', fullBoot);
  check(fullBoot.resourceCounts.assetRequests > 0 && fullBoot.resourceCounts.manifestAppearance > 0 && fullBoot.resourceCounts.manifestEquipment > 0, 'full mode probes both pack manifests and loads the unpacked assets', fullBoot.resourceCounts);
  check(fullBoot.facegen.visibleTabs === 7 && fullBoot.facegen.controls > 0 && fullBoot.facegen.tab === 0, 'original 7-tab FaceGen panel is active at boot', fullBoot.facegen);

  await page.click('.nfg-tab[data-tab-index="1"]'); await page.waitForTimeout(1200);
  await shot(page, 'pack-full-02-face');
  await arrowRight(page, '.nfg-page.is-active [data-nfg-control-id="face_width"]'); await page.waitForTimeout(650);
  const fullEdit = await page.evaluate(() => ({ face_width: __atelierV4.snapshot.values.face_width, tab: __atelierV4.facegen.getState().tab, view: __atelierV4.stage.getView(), errs: window.__v4errs || [] }));
  await shot(page, 'pack-full-03-face-edited');
  check(fullEdit.face_width > 0 && fullEdit.face_width < .1 && fullEdit.view === 'face' && (fullEdit.errs || []).length === 0, 'FaceGen slider works in full mode', fullEdit);
  await page.click('[data-nfg-action="undo"]'); await page.waitForTimeout(500);
  const undoVal = await page.evaluate(() => __atelierV4.snapshot.values.face_width);
  check(near(undoVal, 0), 'Undo restores FaceGen value in full mode', { undoVal });

  await page.click('#v4-hood'); await page.waitForTimeout(900);
  await page.click('.nwv-slot[data-nwv-slot="body"]'); await page.waitForTimeout(300);
  await page.click('.nwv-source[data-nwv-source="mod"]'); await page.waitForTimeout(450);
  await shot(page, 'pack-full-04-wardrobe-mod');
  const modRows = await page.evaluate(() => ({ open: __atelierV4.wardrobe.getState().open, view: __atelierV4.stage.getView(), ids: [...document.querySelectorAll('.nwv-row')].map(r => r.dataset.nwvId), counts: __atelierV4.wardrobe.getState().counts }));
  check(modRows.open && modRows.view === 'full' && modRows.counts.bySource.mod === 11 && modRows.ids.includes('rho_tunic_over_mail'), 'wardrobe lists the 11 real CKE body armors in full mode', modRows);
  await page.click('.nwv-row[data-nwv-id="rho_tunic_over_mail"]'); await page.waitForTimeout(1900);
  await shot(page, 'pack-full-05-wardrobe-equipped');
  const fullEq = await page.evaluate(() => ({ state: __atelierV4.snapshot.outfit, character: __atelierV4.character.getOutfit?.(), status: document.getElementById('v4-status-text')?.textContent, open: __atelierV4.wardrobe.getState().open, errs: window.__v4errs || [] }));
  rec('fullEquipped', fullEq);
  check(fullEq.state.body === 'rho_tunic_over_mail' && fullEq.character?.body === 'rho_tunic_over_mail', 'real CKE armor is equipped in state and Three.js character', fullEq);
  check(fullEq.status.includes('锁甲外布罩袍') && /网格/.test(fullEq.status) && /三角面/.test(fullEq.status), 'status strip reports real mesh/triangle data', fullEq.status);
  await page.click('.nwv-close-btn'); await page.waitForTimeout(600);
  const closed = await page.evaluate(() => ({ open: __atelierV4.wardrobe.getState().open, view: __atelierV4.stage.getView(), active: document.documentElement.dataset.activeTab }));
  check(!closed.open && closed.view === 'face' && closed.active === 'face', 'closing wardrobe restores the current FaceGen tab camera', closed);

  await page.click('#v4-export-btn');
  await page.waitForFunction(() => { const img = document.getElementById('v4-export-img'); const l = document.getElementById('v4-export-loading'); return !!img && img.src.startsWith('data:image/png;base64,') && !!l && l.hidden; }, undefined, { timeout: 30000 });
  await page.waitForTimeout(1000);
  await shot(page, 'pack-full-06-export');
  const fullExport = await page.evaluate(() => {
    const p = __atelierV4.exportPayload();
    return { meta: document.getElementById('v4-export-meta')?.textContent, facts: document.getElementById('v4-export-facts-text')?.textContent, assetMode: p.assetMode, outfit: p.outfit,
      sourcePacks: p.source?.packs, modules: p.source?.modules, codeLen: p.faceCode128?.length, codeStart: p.faceCode128?.slice(0, 24),
      payloadKeys: Object.keys(p).sort(), srcLen: document.getElementById('v4-export-img')?.src?.length, errs: window.__v4errs || [] };
  });
  rec('fullExport', fullExport);
  check(fullExport.assetMode === 'full' && fullExport.outfit.body === 'rho_tunic_over_mail', 'full export records the worn armor and assetMode=full', fullExport);
  check(fullExport.sourcePacks?.managedByPacks === true && fullExport.sourcePacks?.mode === 'full' && fullExport.codeLen === 128, 'full export records packs provenance and a real 128-hex key', { sourcePacks: fullExport.sourcePacks, codeLen: fullExport.codeLen });
  check((fullExport.errs || []).length === 0, 'no uncaught browser errors during the whole full-mode run', fullExport.errs);
} finally {
  const passed = checks.filter(c => c.ok).length;
  fs.writeFileSync(`${root}/e2e/v4-pack-qa.json`, JSON.stringify({ passed, assertions: checks.length, failures, assertionsResults: checks, results: out, time: new Date().toISOString() }, null, 2));
  console.log(`PACK-QA SUMMARY assertions=${passed}/${checks.length} steps=${out.length} failures=${failures.length}`);
  if (failures.length) throw new Error('PACK QA failed: ' + failures.join(' | '));
}
