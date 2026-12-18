/**
 * Runtime resource packs for the lightweight distribution.
 *
 * The private workspace can still use the complete public/assets tree directly
 * (no public/packs markers -> legacy full-assets development mode). Packaged
 * builds read public/packs/*.json, assemble only the installed resources and
 * let the UI degrade to pure FaceGen when the optional equipment pack is absent.
 */

export const PACK_SCHEMA = 'calradia-atelier-pack/1';
export const EQUIPMENT_SCHEMA = 'calradia-atelier-equipment/1';

export interface ResourcePackFile {
  path: string;
  bytes: number;
  sha256: string;
}

export interface ResourcePackManifest {
  schema: string;
  kind: 'appearance' | 'equipment';
  name: string;
  nameEn?: string;
  version: string;
  appVersion: string;
  gameVersion: string;
  required: boolean;
  description: string;
  summary: Record<string, unknown>;
  totalBytes: number;
  generatedAt?: string;
  files: ResourcePackFile[];
}

export type PackProbeStatus = 'installed' | 'missing' | 'invalid' | 'unreachable';

export interface PackProbe {
  kind: 'appearance' | 'equipment';
  status: PackProbeStatus;
  installed: boolean;
  manifest: ResourcePackManifest | null;
  message?: string;
}

export type RuntimeMode = 'full' | 'appearance-only' | 'missing-appearance';

export interface RuntimePackages {
  mode: RuntimeMode;
  appearanceInstalled: boolean;
  equipmentInstalled: boolean;
  /** True when public/packs/appearance.json existed with a matching app version. */
  managedByPacks: boolean;
  appearance: PackProbe;
  equipment: PackProbe;
  catalog: any;
  models: any;
  textures: Record<string, any>;
  nativeTabs: any;
  facegenSpec: any;
  equipmentData: any | null;
  issues: string[];
}

export interface RuntimePackageOptions {
  /** Absolute directory URL ending with a slash, e.g. new URL('./packs/', location.href).href */
  packBase: string;
  /** Absolute directory URL ending with a slash, e.g. new URL('./assets/v4/', location.href).href */
  v4Base: string;
  appMajor?: string;
  fetchImpl?: typeof fetch;
}

interface ProbedJson {
  ok: boolean;
  status: number;
  missing: boolean;
  data?: any;
  message?: string;
}

async function fetchJson(url: string, fetcher: typeof fetch): Promise<ProbedJson> {
  try {
    const response = await fetcher(url, { cache: 'no-store' });
    if (!response.ok) {
      return { ok: false, status: response.status, missing: response.status === 404, message: `HTTP ${response.status}` };
    }
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      // Vite's dev SPA fallback and some static hosts answer missing files with index.html.
      return { ok: false, status: response.status, missing: true, message: '响应不是 JSON（文件未安装）' };
    }
    const data = await response.json();
    return { ok: true, status: response.status, missing: false, data };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      missing: false,
      message: `无法读取 ${url}：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function validateManifest(kind: 'appearance' | 'equipment', data: any, appMajor: string): string | null {
  if (!data || typeof data !== 'object') return '清单不是有效 JSON 对象';
  if (data.schema !== PACK_SCHEMA) return `不支持的资源包格式：${String(data.schema ?? '缺失')}`;
  if (data.kind !== kind) return `资源包类型不匹配：需要 ${kind}，实际 ${String(data.kind)}`;
  if (!Array.isArray(data.files) || data.files.length === 0) return '清单没有文件列表';
  const version = String(data.appVersion ?? data.version ?? '');
  const major = version.split('.')[0];
  if (!version || (appMajor && major !== appMajor)) return `资源包版本 ${version || '未知'} 与当前工坊 ${appMajor}.x 不匹配`;
  return null;
}

function baseProbe(kind: 'appearance' | 'equipment'): PackProbe {
  return { kind, status: 'missing', installed: false, manifest: null };
}

function mergeCoverage(appCov: any, eqCov: any, merged: Record<string, any>): Record<string, any> {
  const a = appCov || {};
  const e = eqCov || {};
  const stems = Object.keys(merged).filter((key) => !key.startsWith('_'));
  const out: Record<string, any> = { ...a };
  if (!eqCov) {
    // Older or hand-made equipment payloads without coverage metadata: every
    // stem still has a real WebP or a declared neutral fallback.
    out.neededUniqueStems = stems.length;
    out.converted = stems.length;
    out.convertedReal = stems.length - (a.fallbackStems || []).length;
    out.complete = stems.length > 0;
    out.totalBytes = stems.reduce((sum, stem) => sum + Number(merged[stem]?.bytes || 0), 0);
    return out;
  }
  out.neededUniqueStems = Number(a.neededUniqueStems || 0) + Number(e.neededUniqueStems || 0);
  out.converted = Number(a.converted || 0) + Number(e.converted || 0);
  out.convertedReal = Number(a.convertedReal || 0) + Number(e.convertedReal || 0);
  out.fallbackCount = (a.fallbackStems || []).length + (e.fallbackStems || []).length;
  out.missing = [...(a.missing || []), ...(e.missing || [])];
  out.fallbackStems = [...(a.fallbackStems || []), ...(e.fallbackStems || [])];
  out.fallbackDetails = [...(a.fallbackDetails || []), ...(e.fallbackDetails || [])];
  out.pending = [];
  out.totalBytes = stems.reduce((sum, stem) => sum + Number(merged[stem]?.bytes || 0), 0);
  out.modelsTotal = Number(a.modelsTotal || 0) + Number(e.modelsTotal || 0);
  out.modelsFullyCovered = Number(a.modelsFullyCovered || 0) + Number(e.modelsFullyCovered || 0);
  out.modelsFullyReal = Number(a.modelsFullyReal || 0) + Number(e.modelsFullyReal || 0);
  out.mapsTotal = Number(a.mapsTotal || 0) + Number(e.mapsTotal || 0);
  out.mapsResolved = Number(a.mapsResolved || 0) + Number(e.mapsResolved || 0);
  const bySource: Record<string, number> = {};
  for (const source of new Set([...Object.keys(a.bySource || {}), ...Object.keys(e.bySource || {})])) {
    bySource[source] = Number(a.bySource?.[source] || 0) + Number(e.bySource?.[source] || 0);
  }
  out.bySource = bySource;
  const byKind: Record<string, number> = {};
  for (const kind of new Set([...Object.keys(a.byKind || {}), ...Object.keys(e.byKind || {})])) {
    byKind[kind] = Number(a.byKind?.[kind] || 0) + Number(e.byKind?.[kind] || 0);
  }
  out.byKind = byKind;
  out.realCoveragePct = out.converted ? Math.round((10000 * out.convertedReal) / out.converted) / 100 : 100;
  out.complete = Boolean(a.complete) && Boolean(e.complete) && out.converted === stems.length;
  return out;
}

/**
 * Probe and load resource packs. Never throws for a missing or corrupt pack;
 * the caller renders a gate from the returned state. Throws only for unexpected
 * programming errors while assembling already validated data.
 */
export async function loadRuntimePackages(options: RuntimePackageOptions): Promise<RuntimePackages> {
  const fetcher = options.fetchImpl ?? fetch;
  const appMajor = options.appMajor ?? '4';
  const packBase = options.packBase.endsWith('/') ? options.packBase : `${options.packBase}/`;
  const v4Base = options.v4Base.endsWith('/') ? options.v4Base : `${options.v4Base}/`;
  const appearance = baseProbe('appearance');
  const equipment = baseProbe('equipment');
  const issues: string[] = [];
  const fail: RuntimePackages = {
    mode: 'missing-appearance',
    appearanceInstalled: false,
    equipmentInstalled: false,
    managedByPacks: false,
    appearance,
    equipment,
    catalog: null,
    models: null,
    textures: {},
    nativeTabs: null,
    facegenSpec: null,
    equipmentData: null,
    issues,
  };

  const appManifestProbe = await fetchJson(`${packBase}appearance.json`, fetcher);
  if (!appManifestProbe.ok) {
    appearance.status = appManifestProbe.missing ? 'missing' : 'unreachable';
    appearance.message = appManifestProbe.missing ? '未安装捏脸包' : appManifestProbe.message;
    if (!appManifestProbe.missing) issues.push(`捏脸包清单读取失败：${appManifestProbe.message || '网络错误'}`);
    return fail;
  }
  fail.managedByPacks = true;
  const appManifestError = validateManifest('appearance', appManifestProbe.data, appMajor);
  if (appManifestError) {
    appearance.status = 'invalid';
    appearance.message = appManifestError;
    issues.push(`捏脸包清单无效：${appManifestError}`);
    return fail;
  }
  appearance.manifest = appManifestProbe.data as ResourcePackManifest;
  appearance.status = 'invalid';
  appearance.installed = false;

  // Independent probes: an equipment pack can be present even when appearance is missing.
  const eqManifestProbe = await fetchJson(`${packBase}equipment.json`, fetcher);
  let eqManifest: ResourcePackManifest | null = null;
  if (eqManifestProbe.ok) {
    const err = validateManifest('equipment', eqManifestProbe.data, appMajor);
    if (err) {
      equipment.status = 'invalid';
      equipment.message = err;
      issues.push(`装备包清单无效：${err}`);
    } else {
      eqManifest = eqManifestProbe.data as ResourcePackManifest;
      equipment.manifest = eqManifest;
      equipment.status = 'missing';
    }
  } else if (!eqManifestProbe.missing) {
    equipment.status = 'unreachable';
    equipment.message = eqManifestProbe.message;
    issues.push(`装备包清单读取失败：${eqManifestProbe.message || '网络错误'}`);
  }

  const [catalogProbe, modelsProbe, texturesProbe, tabsProbe, specProbe] = await Promise.all([
    fetchJson(`${v4Base}catalog.json`, fetcher),
    fetchJson(`${v4Base}models.json`, fetcher),
    fetchJson(`${v4Base}textures_v4.json`, fetcher),
    fetchJson(`${v4Base}native_tabs.json`, fetcher),
    fetchJson(`${v4Base}facegen-spec.json`, fetcher),
  ]);
  const failedParts: string[] = [];
  for (const [label, probe] of [
    ['catalog.json', catalogProbe],
    ['models.json', modelsProbe],
    ['textures_v4.json', texturesProbe],
    ['native_tabs.json', tabsProbe],
    ['facegen-spec.json', specProbe],
  ] as const) {
    if (!probe.ok) failedParts.push(`${label}（${probe.message || '缺失'}）`);
  }
  if (failedParts.length) {
    appearance.status = 'invalid';
    appearance.message = `捏脸包不完整，缺少 ${failedParts.join('、')}`;
    issues.push(appearance.message);
    return fail;
  }
  if (!catalogProbe.data?.armor || !modelsProbe.data?.models || !texturesProbe.data || !tabsProbe.data || !specProbe.data) {
    appearance.status = 'invalid';
    appearance.message = '捏脸包数据文件结构无效，请重新安装。';
    issues.push(appearance.message);
    return fail;
  }

  appearance.status = 'installed';
  appearance.installed = true;
  appearance.message = undefined;
  const catalog = catalogProbe.data;
  const models = modelsProbe.data;
  const textures: Record<string, any> = { ...texturesProbe.data };
  const nativeTabs = tabsProbe.data;
  const facegenSpec = specProbe.data;

  let mergedEquipment: any | null = null;
  if (eqManifest) {
    const eqDataProbe = await fetchJson(`${v4Base}equipment.json`, fetcher);
    if (!eqDataProbe.ok || eqDataProbe.data?.schema !== EQUIPMENT_SCHEMA) {
      const reason = !eqDataProbe.ok ? eqDataProbe.message || '文件缺失' : `格式不匹配（${String(eqDataProbe.data?.schema ?? '缺失')}）`;
      equipment.status = 'invalid';
      equipment.installed = false;
      equipment.message = `装备包清单存在，但 equipment.json 无法使用：${reason}。已切换为纯捏脸模式。`;
      issues.push(equipment.message);
    } else {
      const eqData = eqDataProbe.data;
      const validShape =
        Array.isArray(eqData.armor) && Array.isArray(eqData.items) && Array.isArray(eqData.craftedItems) &&
        eqData.models && typeof eqData.models === 'object' && eqData.textures && typeof eqData.textures === 'object';
      if (!validShape) {
        equipment.status = 'invalid';
        equipment.installed = false;
        equipment.message = '装备包数据文件结构无效，已切换为纯捏脸模式。';
        issues.push(equipment.message);
      } else {
        mergedEquipment = eqData;
        equipment.status = 'installed';
        equipment.installed = true;
        equipment.message = undefined;
      }
    }
  }

  if (mergedEquipment) {
    const eqData = mergedEquipment;
    const originalCounts = catalog.counts || {};
    catalog.armor = eqData.armor;
    catalog.items = eqData.items;
    catalog.craftedItems = eqData.craftedItems;
    catalog.equipmentAssets = eqData.equipmentAssets || {};
    if (eqData.modelManifest) catalog.modelManifest = eqData.modelManifest;
    if (eqData.textureIndex) catalog.textureIndex = eqData.textureIndex;
    catalog.counts = {
      ...originalCounts,
      ...(eqData.counts || {}),
      armor: eqData.armor.length,
      items: eqData.items.length,
      craftedItems: eqData.craftedItems.length,
      packagedAppearanceOnly: false,
    };
    catalog.packagedWith = { appearancePack: appearance.manifest?.version, equipmentPack: equipment.manifest?.version };
    const appModelCount = Number(models.counts?.models ?? Object.keys(models.models).length);
    models.models = { ...models.models, ...eqData.models };
    models.counts = {
      ...(models.counts || {}),
      models: Object.keys(models.models).length,
      appearanceModels: appModelCount,
      equipmentModels: Object.keys(eqData.models).length,
      packagedAppearanceOnly: false,
    };
    const appCov = textures._coverage;
    delete textures._packaging;
    for (const [stem, entry] of Object.entries(eqData.textures || {})) {
      if (!stem.startsWith('_')) textures[stem] = entry;
    }
    textures._coverage = mergeCoverage(appCov, eqData._coverage, textures);
    textures._packaging = {
      appearancePack: appearance.manifest?.version,
      equipmentPack: equipment.manifest?.version,
      mode: 'full',
    };
  } else {
    if (textures._coverage && typeof textures._coverage === 'object') {
      // Ensure the single-pack coverage uses only the included entries and stays complete.
      const cov = textures._coverage;
      const stems = Object.keys(textures).filter((key) => !key.startsWith('_'));
      cov.neededUniqueStems = stems.length;
      cov.converted = stems.length;
      cov.totalBytes = stems.reduce((sum, stem) => sum + Number(textures[stem]?.bytes || 0), 0);
      cov.complete = stems.length > 0 && cov.converted === stems.length;
    }
    if (catalog.armor?.length !== 0) {
      // Defensive: a trimmed appearance pack should not carry armor rows.
      issues.push('捏脸包携带了意外的装备数据；将忽略未安装的装备。');
      catalog.armor = [];
      catalog.items = [];
      catalog.craftedItems = [];
      catalog.equipmentAssets = {};
    }
  }

  return {
    mode: equipment.installed ? 'full' : 'appearance-only',
    appearanceInstalled: true,
    equipmentInstalled: equipment.installed,
    managedByPacks: true,
    appearance,
    equipment,
    catalog,
    models,
    textures,
    nativeTabs,
    facegenSpec,
    equipmentData: mergedEquipment,
    issues,
  };
}

/** Human-readable status for the HUD tooltip and test diagnostics. */
export function describeRuntimePackages(state: RuntimePackages): string {
  if (state.mode === 'missing-appearance') return '等待安装捏脸包';
  if (state.mode === 'appearance-only') return '捏脸包已安装 · 纯捏脸模式（装备包未安装）';
  return '捏脸包 + 装备包已安装 · 完整捏脸换装模式';
}
