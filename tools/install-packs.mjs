#!/usr/bin/env node
// Extract the appearance / equipment ZIPs into <root>/public with streaming
// DEFLATE so a 1.2 GB pack never has to be held in memory.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Unzip, UnzipInflate } from 'fflate';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);
let root = projectRoot;
const zips = [];
let appearanceOnly = false;
for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === '--root') { root = path.resolve(rawArgs[++i] || projectRoot); continue; }
  if (a === '--appearance-only') { appearanceOnly = true; continue; }
  if (a === '--help' || a === '-h') {
    console.log('用法: npm run packs:install [-- 资源包.zip ...]');
    console.log('      node tools/install-packs.mjs --appearance-only   # 已装完整版时退回纯捏脸');
    console.log('不带 ZIP 参数时自动安装 release/ 或项目根目录里的两个官方资源包。');
    process.exit(0);
  }
  if (a.startsWith('--')) continue;
  zips.push(path.resolve(a));
}
root = path.resolve(root);

const packageNames = ['calradia-atelier-appearance-4.0.0.zip', 'calradia-atelier-equipment-4.0.0.zip'];
const selected = zips.length ? zips : [...new Set(packageNames.flatMap((name) => [path.join(root, 'release', name), path.join(root, name), path.join(projectRoot, 'release', name), path.join(projectRoot, name)]))].filter((p) => fs.existsSync(p));
if (!selected.length) {
  console.error('找不到资源包 ZIP。请把两个 ZIP 放在项目根目录或 release/ 下，或用 npm run packs:install -- <zip路径> 指定。');
  console.error('需要：calradia-atelier-appearance-4.0.0.zip（必需） / calradia-atelier-equipment-4.0.0.zip（可选）。');
  process.exit(1);
}

const publicDir = path.join(root, 'public');
function safeRelative(name) {
  const normalized = name.replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.includes('\0')) return null;
  if (!normalized.startsWith('public/')) return null;
  const parts = normalized.split('/');
  if (parts.some((p) => p === '..' || p === '')) return null;
  return normalized.slice('public/'.length);
}
function fmtBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function extractZip(zipPath) {
  const zipBytes = fs.statSync(zipPath).size;
  console.log(`\n解压 ${path.basename(zipPath)} (${fmtBytes(zipBytes)}) → ${publicDir}`);
  return new Promise((resolve, reject) => {
    let failure = null;
    let files = 0;
    let dirs = 0;
    let written = 0;
    let readBytes = 0;
    let lastReport = Date.now();
    const unzipper = new Unzip();
    unzipper.register(UnzipInflate);
    unzipper.onfile = (file) => {
      if (failure) return;
      const normalized = String(file.name || '').replace(/\\/g, '/');
      if (normalized.endsWith('/')) { dirs++; return; }
      const rel = safeRelative(normalized);
      if (rel === null) { failure = new Error(`ZIP 含有不安全的或不在 public/ 下的路径：${normalized}`); return; }
      const dest = path.resolve(publicDir, rel);
      if (dest !== publicDir && !dest.startsWith(publicDir + path.sep)) { failure = new Error(`拒绝写出目录外路径：${normalized}`); return; }
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
      } catch (err) { failure = err; return; }
      const part = `${dest}.part`;
      let fd;
      try { fd = fs.openSync(part, 'w'); } catch (err) { failure = err; return; }
      file.ondata = (err, chunk, final) => {
        if (failure) { try { fs.closeSync(fd); } catch { /* ignore */ } return; }
        if (err) { failure = err; try { fs.closeSync(fd); } catch { /* ignore */ } return; }
        try {
          if (chunk && chunk.length) { fs.writeSync(fd, chunk); written += chunk.length; }
          if (final) {
            fs.closeSync(fd);
            fs.renameSync(part, dest);
            files++;
            if (Date.now() - lastReport > 3000) {
              lastReport = Date.now();
              const pct = zipBytes ? Math.min(99, Math.round(readBytes / zipBytes * 100)) : 0;
              console.log(`  … 已解压 ${files} 个文件 / ${fmtBytes(written)} (${pct}%)`);
            }
          }
        } catch (e) { failure = e; try { fs.closeSync(fd); } catch { /* ignore */ } }
      };
      try { file.start(); } catch (err) { failure = err; }
    };
    try {
      const fd = fs.openSync(zipPath, 'r');
      const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
      let n;
      while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
        readBytes += n;
        unzipper.push(new Uint8Array(buf.buffer, buf.byteOffset, n), false);
        if (failure) break;
      }
      if (!failure) unzipper.push(new Uint8Array(0), true);
      fs.closeSync(fd);
      if (failure) throw failure;
      console.log(`完成：${files} 个文件，解压 ${fmtBytes(written)}（跳过 ${dirs} 个目录条目）`);
      resolve({ files, written });
    } catch (err) {
      reject(err);
    }
  });
}

try {
  fs.mkdirSync(publicDir, { recursive: true });
  if (appearanceOnly) {
    const appManifest = path.join(publicDir, 'packs', 'appearance.json');
    if (!fs.existsSync(appManifest)) {
      console.error('无法切换到纯捏脸：还没有安装必需的捏脸包。');
      process.exitCode = 2;
      process.exit();
    }
    // 保留已解压文件，仅撤下装备包清单；下次启动会按纯捏脸模式读取。
    const eqManifest = path.join(publicDir, 'packs', 'equipment.json');
    if (fs.existsSync(eqManifest)) { fs.unlinkSync(eqManifest); console.log('已撤下装备包清单，保留已解压的装备文件（不占额外空间）。'); }
    console.log('已切换为纯捏脸模式：刷新或重新打开页面即可。重新安装装备包可恢复完整版。');
    process.exit();
  }
  for (const zip of selected) await extractZip(zip);
  const hasAppearance = fs.existsSync(path.join(publicDir, 'packs', 'appearance.json'));
  const hasEquipment = fs.existsSync(path.join(publicDir, 'packs', 'equipment.json'));
  console.log('\n安装完成：');
  console.log(`  捏脸包：${hasAppearance ? '已就绪（必需）' : '未安装（必需！）'}`);
  console.log(`  装备包：${hasEquipment ? '已就绪（解锁全量衣橱）' : '未安装（可选，只影响换装）'}`);
  console.log('下一步：npm run packs:verify 校验文件，然后 npm start 启动。');
  if (!hasAppearance) {
    console.error('警告：没有找到 public/packs/appearance.json，必需捏脸包尚未安装。');
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`\n资源包安装失败：${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
