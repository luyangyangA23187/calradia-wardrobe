import fs from 'node:fs';

// Captures final documentation screenshots and the raw 900x1125 portrait from the production bundle.
const root = 'D:/File/WorkSpace/dsh-im/calradia-wardrobe';
const task = await useTaskSpace('calradia-v4-prod');
const page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await page.goto('http://127.0.0.1:4178/?v4=showcase');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__atelierV4, undefined, { timeout: 40000 });
await page.waitForTimeout(1500);

const shot = async (name) => page.screenshot({ path: `${root}/e2e/${name}.png` });
await shot('v4-showcase-01-female-default');
await page.click('.nfg-tab[data-tab-index="1"]');
await page.waitForTimeout(1200);
await shot('v4-showcase-02-female-face');
await page.click('.nfg-tab[data-tab-index="0"]');
await page.waitForTimeout(900);
await page.click('#v4-presets-btn');
await page.waitForTimeout(500);
await shot('v4-showcase-03-presets');
const starter = await page.evaluate(() => __atelierV4.outfitCatalogData.starterOutfits[0].id);
await page.click(`.v4-preset-card[data-starter-id="${starter}"]`);
await page.waitForTimeout(2800);
await shot('v4-showcase-04-imperial-guard');

await page.click('#v4-export-btn');
await page.waitForFunction(() => {
  const img = document.getElementById('v4-export-img');
  const loading = document.getElementById('v4-export-loading');
  return !!img && img.src.startsWith('data:image/png;base64,') && !!loading && loading.hidden;
}, undefined, { timeout: 30000 });
await page.waitForTimeout(500);
const dataUrl = await page.evaluate(() => document.getElementById('v4-export-img').src);
fs.writeFileSync(`${root}/docs/preview-portrait.png`, Buffer.from(dataUrl.split(',')[1], 'base64'));
await shot('v4-showcase-05-export');
const state = await page.evaluate(() => ({
  name: __atelierV4.snapshot.name,
  starter: __atelierV4.snapshot.lastStarterId,
  outfit: __atelierV4.snapshot.outfit,
  codeLength: __atelierV4.buildFaceCodeOut().code.length,
  errs: window.__v4errs || [],
}));
console.log('SHOWCASE ' + JSON.stringify(state));
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', undefined, { timeout: 40000 });
