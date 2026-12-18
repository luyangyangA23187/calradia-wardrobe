import fs from 'node:fs';
const root = 'D:/File/WorkSpace/dsh-im/calradia-wardrobe';
const shot = async (page, name) => { await page.screenshot({ path: `${root}/e2e/${name.endsWith('.png') ? name : name + '.png'}` }); };
const out = [];
const failures = [];
const assertions = [];
const rec = (name, data) => { out.push({ name, data }); console.log('QA2 ' + name + ' :: ' + JSON.stringify(data)); };
const check = (ok, msg, data) => { assertions.push({ ok: !!ok, msg }); if (!ok) { failures.push(msg); console.error('FAIL ' + msg + ' :: ' + JSON.stringify(data ?? null)); } else console.log('PASS ' + msg); };
const arrowRight = async (page, selector) => page.evaluate((selector) => {
  const e = document.querySelector(selector); e.focus();
  e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39, bubbles: true, cancelable: true }));
}, selector);
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-6;

const taskName = 'calradia-v4-prod';
const existing = (await listTaskSpaces()).find((s) => s.name === taskName);
const task = existing ? await useTaskSpace(taskName) : await createTaskSpace(taskName);
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:4178/?v4=prod'); await page.evaluate(() => localStorage.clear()); await page.reload();
await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__atelierV4, undefined, { timeout: 40000 });
await page.waitForTimeout(1500);
await page.evaluate(() => { window.__v4errs = []; addEventListener('error', e => window.__v4errs.push(String(e.message))); addEventListener('unhandledrejection', e => window.__v4errs.push(String(e.reason))); });
await shot(page, 'v4-prod-01-female-default');
const boot = await page.evaluate(() => { const a = __atelierV4; const r = {}; for (const [k, v] of Object.entries(a.character.getResolvedModels?.() || {})) r[k] = v?.name || v?.asset || v?.stem || String(v); return { role: a.snapshot.skinId, name: a.snapshot.name, values: { face_width: a.snapshot.values.face_width, eyeColor: a.snapshot.values.eyeColor, skinColor: a.snapshot.values.skinColor, hairColor: a.snapshot.values.hairColor, hairType: a.snapshot.values.hairType, skinType: a.snapshot.values.skinType, voice: a.snapshot.values.voice }, tab: a.facegen.getState().tab, activeTab: document.documentElement.dataset.activeTab, view: a.stage.getView(), items: a.outfitCatalogData.items.length, starters: a.outfitCatalogData.starterOutfits.length, resolved: r, lastError: a.character.lastError ?? null, ready: document.documentElement.dataset.ready, metrics: a.character.metrics }; });
rec('boot', boot);
check(boot.ready === '1' && !boot.lastError, 'boot ready without character error', boot);
check(boot.role === 'woman' && boot.name === '艾莉娅', 'fresh profile is female with default name', boot);
check(near(boot.values.face_width, 0) && boot.values.skinColor === 1 && boot.values.hairColor === 1 && boot.values.eyeColor === 0, 'fresh baseline morph=0 and native palette indices 1/1/0', boot.values);
check(boot.tab === 0 && boot.activeTab === 'body' && boot.view === 'full', 'boot lands on original body tab + full camera', boot);
check(boot.items === 1300 && boot.starters === 18, 'full 1300 item catalog and 18 starters', boot);

// 1. Face tab, real keyboard slider, undo.
await page.click('.nfg-tab[data-tab-index="1"]'); await page.waitForTimeout(1200);
await shot(page, 'v4-prod-02-female-face.png');
const faceBefore = await page.evaluate(() => ({ v: __atelierV4.snapshot.values.face_width, tab: __atelierV4.facegen.getState().tab, active: document.documentElement.dataset.activeTab, view: __atelierV4.stage.getView() }));
check(faceBefore.tab === 1 && faceBefore.active === 'face' && faceBefore.view === 'face', 'face tab selects original tab and face camera', faceBefore);
await arrowRight(page, '.nfg-page.is-active [data-nfg-control-id="face_width"]'); await page.waitForTimeout(550);
const faceAfter = await page.evaluate(() => ({ v: __atelierV4.snapshot.values.face_width, undo: document.querySelector('[data-nfg-action="undo"]').className }));
await shot(page, 'v4-prod-03-female-face-edited.png');
check(faceAfter.v > 0 && faceAfter.v < 0.1, 'ArrowRight moves the real face_width control from zero', faceAfter);
await page.click('[data-nfg-action="undo"]'); await page.waitForTimeout(550);
const faceUndo = await page.evaluate(() => ({ v: __atelierV4.snapshot.values.face_width, undo: document.querySelector('[data-nfg-action="undo"]').className, redo: document.querySelector('[data-nfg-action="redo"]').className }));
rec('faceUndo', faceUndo);
check(near(faceUndo.v, 0), 'original Undo button restores face_width', faceUndo);
check(!faceUndo.redo.includes('nfg-ext--off'), 'redo becomes available after undo', faceUndo);

// 2. Eye color real control.
await page.click('.nfg-tab[data-tab-index="2"]'); await page.waitForTimeout(1000);
await arrowRight(page, '.nfg-page.is-active [data-nfg-control-id="eyeColor"]'); await page.waitForTimeout(700);
const eyeAfter = await page.evaluate(() => ({ eyeColor: __atelierV4.snapshot.values.eyeColor, now: document.querySelector('.nfg-page.is-active [data-nfg-control-id="eyeColor"]')?.getAttribute('aria-valuenow') }));
await shot(page, 'v4-prod-04-eyes-edited.png');
check(eyeAfter.eyeColor > 0 && eyeAfter.eyeColor < .2, 'eye swatch control changes the real eyeColor value', eyeAfter);

// 3. Open real wardrobe; it must switch to full camera and equip a CKE model.
await page.click('#v4-hood'); await page.waitForTimeout(1000);
const opened = await page.evaluate(() => ({ open: __atelierV4.wardrobe.getState().open, view: __atelierV4.stage.getView(), tab: __atelierV4.facegen.getState().tab, rect: (() => { const r = document.querySelector('.nwv-layer').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })() }));
check(opened.open && opened.view === 'full' && opened.tab === 2, 'wardrobe opens while keeping the face tab and switching the camera to full', opened);
await page.click('.nwv-slot[data-nwv-slot="body"]'); await page.waitForTimeout(350);
await page.click('.nwv-source[data-nwv-source="mod"]'); await page.waitForTimeout(450);
await shot(page, 'v4-prod-05-wardrobe-mod.png');
const modRows = await page.evaluate(() => ({ count: [...document.querySelectorAll('.nwv-row')].length, ids: [...document.querySelectorAll('.nwv-row')].map(r => r.dataset.nwvId), state: __atelierV4.wardrobe.getState() }));
check(modRows.state.counts.bySource.mod === 11 && modRows.ids.includes('rho_tunic_over_mail'), 'wardrobe source=mod lists 11 real CKE body armors', { ids: modRows.ids, counts: modRows.state.counts });
await page.click('.nwv-row[data-nwv-id="rho_tunic_over_mail"]'); await page.waitForTimeout(1800);
await shot(page, 'v4-prod-06-wardrobe-equipped.png');
const equipped = await page.evaluate(() => ({ outfit: __atelierV4.snapshot.outfit, charOutfit: __atelierV4.character.getOutfit?.(), status: document.getElementById('v4-status-text').textContent, rows: [...document.querySelectorAll('.nwv-row.is-equipped, .nwv-row [class*="equipped"]')].length }));
check(equipped.outfit.body === 'rho_tunic_over_mail' && equipped.charOutfit?.body === 'rho_tunic_over_mail', 'clicking real armor equips it in state and in the Three.js character', equipped);
check(equipped.status.includes('锁甲外布罩袍') && /网格/.test(equipped.status) && /三角面/.test(equipped.status), 'status reports the real equipped mesh count', equipped);

// 4. Close wardrobe: restore face camera.
await page.click('.nwv-close-btn'); await page.waitForTimeout(650);
const closed = await page.evaluate(() => ({ open: __atelierV4.wardrobe.getState().open, view: __atelierV4.stage.getView(), active: document.documentElement.dataset.activeTab, outfit: __atelierV4.snapshot.outfit.body }));
rec('closed', closed);
check(!closed.open && closed.view === 'face' && closed.active === 'eyes', 'closing wardrobe restores the pre-wardrobe face camera', closed);

// 5. Gender switch: male gets balanced default morphs, default male name, keeps outfit and custom color.
await page.click('.nfg-tab[data-tab-index="0"]'); await page.waitForTimeout(750);
await page.evaluate(() => document.querySelector('.nfg-page.is-active [data-nfg-control-id="gender"] button[data-nfg-value="0"]').click());
await page.waitForTimeout(2500);
const male = await page.evaluate(() => { const a = __atelierV4; return { role: a.snapshot.skinId, name: a.snapshot.name, face_width: a.snapshot.values.face_width, cheekbone_width: a.snapshot.values.cheekbone_width, eyeColor: a.snapshot.values.eyeColor, skinColor: a.snapshot.values.skinColor, outfit: a.snapshot.outfit.body, tab: a.facegen.getState().tab, active: document.documentElement.dataset.activeTab, errs: window.__v4errs, gender: a.snapshot.values.gender }; });
rec('maleSwitch', male);
check(male.role === 'man' && male.name === '马库斯' && male.gender === 0, 'female→male updates role and auto default name', male);
check(near(male.face_width, .5) && near(male.cheekbone_width, .5), 'female→male resets morphs to male .5 baseline', male);
check(male.eyeColor > 0 && male.skinColor === 1 && male.outfit === 'rho_tunic_over_mail', 'gender switch preserves chosen colors and worn outfit', male);
await page.click('.v4-btn[data-view="full"]'); await page.waitForTimeout(750);
await shot(page, 'v4-prod-07-male-default-full.png');
await page.click('.nfg-tab[data-tab-index="1"]'); await page.waitForTimeout(1100);
await shot(page, 'v4-prod-08-male-default-face.png');

// 6. Customize male face (0.5→0.51), then same-gender starter must keep face, only change outfit.
await arrowRight(page, '.nfg-page.is-active [data-nfg-control-id="face_width"]'); await page.waitForTimeout(550);
const customized = await page.evaluate(() => ({ face_width: __atelierV4.snapshot.values.face_width, role: __atelierV4.snapshot.skinId }));
check(Math.abs(customized.face_width - .51) < .012, 'male face_width ArrowRight moves from .5 midpoint', customized);
await page.click('#v4-presets-btn'); await page.waitForTimeout(450); await shot(page, 'v4-prod-09-presets.png');
const firstStarter = await page.evaluate(() => document.querySelector('.v4-preset-card')?.dataset.starterId);
await page.click('.v4-preset-card[data-starter-id="' + firstStarter + '"]'); await page.waitForTimeout(2400);
await shot(page, 'v4-prod-10-starter-male-same-gender.png');
const afterStarterSame = await page.evaluate(() => { const a = __atelierV4; return { name: a.snapshot.name, role: a.snapshot.skinId, face_width: a.snapshot.values.face_width, eyeColor: a.snapshot.values.eyeColor, skinColor: a.snapshot.values.skinColor, outfit: a.snapshot.outfit, tab: a.facegen.getState().tab, active: document.documentElement.dataset.activeTab, view: a.stage.getView(), hidden: document.getElementById('v4-preset-layer').hidden, status: document.getElementById('v4-status-text').textContent, errs: window.__v4errs }; });
rec('afterStarterSameGender', afterStarterSame);
check(afterStarterSame.role === 'man' && afterStarterSame.name === '马库斯', 'same-gender starter does not rename player', afterStarterSame);
check(Math.abs(afterStarterSame.face_width - .51) < .012 && afterStarterSame.eyeColor === male.eyeColor && afterStarterSame.skinColor === 1, 'same-gender starter preserves custom face, eyes and skin', afterStarterSame);
check(afterStarterSame.outfit.body === 'imperial_scale_armor' && afterStarterSame.outfit.head === 'imperial_goggled_helmet' && afterStarterSame.outfit.legs === 'plated_strip_boots', 'starter equips its real armor set', afterStarterSame);
check(afterStarterSame.tab === 0 && afterStarterSame.active === 'body' && afterStarterSame.view === 'full' && afterStarterSame.hidden, 'starter returns to original body page and full camera', afterStarterSame);

// 7. Export real 128-bit code and portrait; only one morph should be custom vs male .5 baseline.
await page.click('#v4-export-btn'); await page.waitForTimeout(3000); await shot(page, 'v4-prod-11-export.png');
const exp = await page.evaluate(() => { const p = __atelierV4.exportPayload(); const ws = p.faceCodeDetails.keyWeights63; const base = __atelierV4.snapshot.skinId === 'man' ? .5 : 0; return { srcLen: document.getElementById('v4-export-img')?.src?.length, loadingHidden: document.getElementById('v4-export-loading')?.hidden, meta: document.getElementById('v4-export-meta')?.textContent, code: p.faceCode128, codeLen: p.faceCode128.length, custom: ws.filter(w => Math.abs(w - base) > 1e-4).length, weightsCount: ws.length, firstWeights: ws.slice(0, 12), payload: { name: p.name, role: p.skinId, gender: p.gender, codeLen: p.faceCode128.length, items: p.outfitItems.length, values: Object.keys(p.values).length, eq: p.outfit, codeParses: /^[0-9a-fA-F]+$/.test(p.faceCode128) }, errs: window.__v4errs }; });
rec('export', exp);
check(exp.srcLen > 500000 && exp.loadingHidden === true, 'portrait card was rendered from real Three.js stage', { srcLen: exp.srcLen, loadingHidden: exp.loadingHidden });
check(exp.codeLen === 128 && exp.payload.codeLen === 128 && exp.payload.codeParses, 'export contains a real 128-hex FaceGen key', exp.payload);
check(exp.custom === 1 && exp.weightsCount === 63, 'export custom-morph count is measured against the new per-gender baseline', { custom: exp.custom, weights: exp.weightsCount, meta: exp.meta });
check(exp.meta?.includes('63 个形变权重') && exp.meta?.includes('1 项已自定义'), 'export metadata reports 63 weights / 1 customized', exp.meta);

// 8. Close export, cross-gender starter resets morph baseline + name, keeps real outfit selection.
await page.click('[data-close-overlay="v4-export-layer"]'); await page.waitForTimeout(350);
await page.click('#v4-presets-btn'); await page.waitForTimeout(500);
const femaleStarter = await page.evaluate(() => { const s = __atelierV4.outfitCatalogData.starterOutfits.find(x => x.recommendedGender !== 'male'); return s ? s.id : null; });
await page.click('.v4-preset-card[data-starter-id="' + femaleStarter + '"]'); await page.waitForTimeout(2600);
await shot(page, 'v4-prod-12-starter-female-cross-gender.png');
const afterStarterOther = await page.evaluate(() => { const a = __atelierV4; const s = a.outfitCatalogData.starterOutfits.find(x => x.id === a.snapshot.lastStarterId) || a.outfitCatalogData.starterOutfits.find(x => x.recommendedGender !== 'male'); return { starter: s.id, recommended: s.recommendedGender, skinId: a.snapshot.skinId, name: a.snapshot.name, face_width: a.snapshot.values.face_width, cheekbone_width: a.snapshot.values.cheekbone_width, eyeColor: a.snapshot.values.eyeColor, skinColor: a.snapshot.values.skinColor, outfit: a.snapshot.outfit, tab: a.facegen.getState().tab, active: document.documentElement.dataset.activeTab, view: a.stage.getView(), errs: window.__v4errs }; });
rec('afterStarterOtherGender', afterStarterOther);
check(afterStarterOther.skinId === 'woman' && afterStarterOther.name === '艾莉娅', 'cross-gender starter switches model + auto name', afterStarterOther);
check(near(afterStarterOther.face_width, 0) && near(afterStarterOther.cheekbone_width, 0), 'cross-gender starter resets morphs to female base baseline', afterStarterOther);
check(!!afterStarterOther.outfit.body, 'cross-gender starter still equips real armor', afterStarterOther.outfit);
check((afterStarterOther.errs || []).length === 0, 'no uncaught browser errors across the complete run', afterStarterOther.errs);

const passedAssertions = assertions.filter((a) => a.ok).length;
fs.writeFileSync(`${root}/e2e/v4-qa-prod.json`, JSON.stringify({ passed: passedAssertions, assertions: assertions.length, steps: out.length, failures, assertionResults: assertions, results: out, time: new Date().toISOString() }, null, 2));
console.log(`QA2 SUMMARY assertions=${passedAssertions}/${assertions.length} steps=${out.length} failures=${failures.length}`);
if (failures.length) throw new Error('QA failed: ' + failures.join(' | '));
