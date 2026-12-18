#!/usr/bin/env node
// Validate installed resource packs file-by-file (size + SHA-256).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);
let root = projectRoot;
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--root') root = path.resolve(rawArgs[++i] || projectRoot);
  if (rawArgs[i] === '--help' || rawArgs[i] === '-h') {
    console.log('用法: npm run packs:verify [-- --root <项目目录>]');
    process.exit(0);
  }
}
const publicDir = path.resolve(root, 'public');

function fmtBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
}
function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}
function safeFile(relative) {
  if (typeof relative !== 'string' || !relative || relative.startsWith('/') || relative.includes('\0') || /^[a-zA-Z]:/.test(relative)) return null;
  if (relative.split(/[\\/]+/).some((part) => part === '..' || part === '')) return null;
  const file = path.resolve(publicDir, relative);
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) return null;
  return file;
}

async function verifyPack(kind, required) {
  const manifestPath = path.join(publicDir, 'packs', `${kind}.json`);
  const label = kind === 'appearance' ? '捏脸包' : '装备包';
  if (!fs.existsSync(manifestPath)) {
    if (required) {
      console.error(`✗ ${label}未安装：缺少 ${path.relative(root, manifestPath)}`);
      return { ok: false, missing: true };
    }
    console.log(`- ${label}未安装（可选）：当前为纯捏脸模式。`);
    return { ok: true, missing: true };
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
  catch (err) { console.error(`✗ ${label}清单无法解析：${err instanceof Error ? err.message : String(err)}`); return { ok: false }; }
  const schemaExpected = kind === 'appearance' ? 'calradia-atelier-pack/1' : 'calradia-atelier-pack/1';
  if (manifest.schema !== schemaExpected || manifest.kind !== kind || !Array.isArray(manifest.files)) {
    console.error(`✗ ${label}清单头无效（schema/kind/files）`); return { ok: false };
  }
  const files = manifest.files;
  console.log(`\n校验 ${label} ${manifest.version || ''}：${files.length} 个文件 · 预计 ${fmtBytes(Number(manifest.totalBytes) || 0)}`);
  let checked = 0, checkedBytes = 0, failed = 0;
  const errors = [];
  const queue = files.slice();
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const entry = queue.shift();
      if (!entry || typeof entry.path !== 'string') {
        failed++; errors.push('清单项缺少 path'); continue;
      }
      const file = safeFile(entry.path);
      if (!file) { failed++; errors.push(`非法路径：${entry.path}`); continue; }
      try {
        const stat = await fs.promises.stat(file);
        if (!stat.isFile()) { failed++; errors.push(`不是文件：${entry.path}`); continue; }
        if (typeof entry.bytes === 'number' && stat.size !== entry.bytes) {
          failed++; errors.push(`大小不符：${entry.path} (期望 ${entry.bytes}，实际 ${stat.size})`); continue;
        }
        const digest = await hashFile(file);
        if (typeof entry.sha256 !== 'string' || digest !== entry.sha256.toLowerCase()) {
          failed++; errors.push(`SHA-256 不符：${entry.path}`); continue;
        }
        checked++; checkedBytes += stat.size;
        if (checked + failed > 0 && (checked + failed) % 800 === 0) {
          console.log(`  … 已校验 ${checked + failed}/${files.length}`);
        }
      } catch (err) {
        failed++; errors.push(`缺失或不可读：${entry.path} (${err?.code || (err instanceof Error ? err.message : String(err))})`);
      }
    }
  });
  await Promise.all(workers);
  const totalExpected = Number(manifest.totalBytes);
  if (Number.isFinite(totalExpected) && totalExpected > 0 && checkedBytes !== totalExpected && failed === 0) {
    failed++; errors.push(`文件大小合计不符：清单 ${totalExpected}，实际 ${checkedBytes}`);
  }
  if (failed) {
    console.error(`✗ ${label}校验失败：${checked}/${files.length} 通过，${failed} 个问题`);
    for (const e of errors.slice(0, 12)) console.error(`  - ${e}`);
    if (errors.length > 12) console.error(`  … 另有 ${errors.length - 12} 个问题`);
    return { ok: false };
  }
  console.log(`✓ ${label}通过：${checked} 个文件 · ${fmtBytes(checkedBytes)} 全部大小与 SHA-256 一致`);
  return { ok: true };
}

const appearance = await verifyPack('appearance', true);
const equipment = await verifyPack('equipment', false);
const ok = appearance.ok && equipment.ok;
console.log(ok ? `\n资源包状态正常：${appearance.missing ? '缺少必需捏脸包' : '可启动'}${equipment.missing ? '（仅捏脸模式）' : '（完整捏脸换装）'}` : '\n资源包校验未通过，请重新解压对应 ZIP 或检查磁盘空间。');
process.exitCode = ok ? 0 : 1;
