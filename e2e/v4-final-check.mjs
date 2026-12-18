// Final smoke test of the working project served on the documented URL (4178).
const taskName = 'calradia-v4-packs';
const task = (await listTaskSpaces()).find((s) => s.name === taskName) ? await useTaskSpace(taskName) : await createTaskSpace(taskName);
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:4178/?v4=final');
await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__atelierV4, undefined, { timeout: 60000 });
await page.waitForTimeout(1700);
await page.evaluate(() => { window.__v4finalerrs = []; addEventListener('error', e => window.__v4finalerrs.push(String(e.message))); addEventListener('unhandledrejection', e => window.__v4finalerrs.push(String(e.reason))); });
const boot = await page.evaluate(() => {
  const v = window.__atelierV4, p = v.runtimePackages;
  const scripts = [...document.scripts].map(s => new URL(s.src || location.href).pathname);
  const styles = [...document.styleSheets].map(s => s.href ? new URL(s.href).pathname : 'inline');
  return { url: location.href, ready: document.documentElement.dataset.ready, mode: document.documentElement.dataset.mode, managedByPacks: p.managedByPacks,
    appearanceInstalled: p.appearanceInstalled, equipmentInstalled: p.equipmentInstalled, items: v.outfitCatalogData.items.length, starters: v.outfitCatalogData.starterOutfits.length,
    models: Object.keys(v.rawModels.models || {}).length, controls: document.querySelectorAll('.nfg-page.is-active [data-nfg-control-id]').length,
    characterError: v.character.lastError ?? null, errs: window.__v4finalerrs, scripts, styles,
    assetsFromSameOrigin: [...new Set(performance.getEntriesByType('resource').map(e => { try { return new URL(e.name).origin; } catch { return ''; } }))],
  };
});
console.log('FINAL ' + JSON.stringify(boot));
if (boot.ready !== '1' || boot.mode !== 'full' || !boot.managedByPacks || boot.items !== 1300 || boot.starters !== 18 || boot.models !== 1056 || boot.characterError || boot.controls < 1) throw new Error('Final root smoke check failed');
await page.screenshot({ path: 'D:/File/WorkSpace/dsh-im/calradia-wardrobe/e2e/final-root-4178.png' });
await page.evaluate(() => localStorage.clear());
