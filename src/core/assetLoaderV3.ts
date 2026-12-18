import * as THREE from 'three';

/**
 * Complete-asset reader (CW3M). Geometry, tangents-space normals, UVs, morph
 * targets, textures and catalog are extracted from the installed game and CKE.
 */
export interface AssetMaterialV3 {
  name: string;
  maps: { d?: string; n?: string; s?: string; c?: string; [slot: string]: string | undefined };
  alpha?: number;
  materialType?: string;
  shader?: string;
}
export interface AssetModelV3 {
  id?: string;
  file: string;
  vertexCount: number;
  triangleCount: number;
  bytes: number;
  materials: AssetMaterialV3[];
  morphs: string[];
  morphCount?: number;
}
export interface AssetModelsV3 {
  version: number;
  generatedAt?: string;
  models: Record<string, AssetModelV3>;
  errors?: unknown[];
}
export interface AssetTextureV3 {
  file: string;
  width?: number;
  height?: number;
  bytes?: number;
  hasAlpha?: boolean;
  kind?: string;
  channels?: string[];
  source?: string;
  [key: string]: unknown;
}
export interface AssetTexturesV3 {
  version: number;
  generatedAt?: string;
  textures: Record<string, AssetTextureV3>;
}

export interface CatalogItem {
  id: string; name: string; enName: string; model: string; type: string; slot: string; slotLabel: string;
  culture: string; module: string; source: string; armor: Record<string, any>; armorValue: number | string;
  weight?: number | string; appearance?: number | string; value?: number | string; flags?: Record<string, any>;
}
export interface CatalogAppearanceEntry { id: string; model: string; index?: number; [key: string]: unknown }
export interface CatalogGenderAppearance {
  hair: CatalogAppearanceEntry[]; beards: CatalogAppearanceEntry[]; eyebrows: CatalogAppearanceEntry[];
  faces: any[]; mouths: any[]; tattoos: any[];
}
export interface CatalogV3 {
  version: number; generatedAt?: string; counts: Record<string, any>; slots: Array<{ id: string; label: string; count: number }>;
  modules: Record<string, string>; items: CatalogItem[];
  appearances: { woman: CatalogGenderAppearance; man: CatalogGenderAppearance };
  skins: { woman: Record<string, any>; man: Record<string, any> };
  skipped?: unknown[]; localization?: Record<string, any>;
  [key: string]: unknown;
}

export interface LoadedMeshV3 {
  id: string; geometry: THREE.BufferGeometry; basePositions: Float32Array; baseNormals: Float32Array;
  morphDeltas: Float32Array[]; morphIndex: Map<string, number>; materialDefs: AssetMaterialV3[];
  vertexCount: number; triangleCount: number; bytes: number; model: AssetModelV3;
}

const ASSET_ROOT = `${import.meta.env.BASE_URL}assets/v3/`;
const jsonCache = new Map<string, Promise<any>>();
function loadJson<T>(name: string): Promise<T> {
  let p = jsonCache.get(name);
  if (!p) {
    p = fetch(`${ASSET_ROOT}${name}`).then(async (res) => {
      if (!res.ok) throw new Error(`资源 ${name} 加载失败 (${res.status})`);
      return res.json();
    });
    p.catch(() => jsonCache.delete(name));
    jsonCache.set(name, p);
  }
  return p as Promise<T>;
}

let catalogPromise: Promise<CatalogV3> | null = null;
let modelsPromise: Promise<AssetModelsV3> | null = null;
let texturesPromise: Promise<AssetTexturesV3> | null = null;
export function loadCatalogV3(): Promise<CatalogV3> {
  if (!catalogPromise) catalogPromise = loadJson<CatalogV3>('catalog.json');
  return catalogPromise;
}
export function loadModelsV3(): Promise<AssetModelsV3> {
  if (!modelsPromise) modelsPromise = loadJson<AssetModelsV3>('models.json');
  return modelsPromise;
}
export function loadTexturesV3(): Promise<AssetTexturesV3> {
  if (!texturesPromise) texturesPromise = loadJson<AssetTexturesV3>('textures.json').catch((err) => {
    console.warn('[assets] textures.json 尚未生成，贴图请求会失败', err);
    return { version: 3, textures: {} } as AssetTexturesV3;
  });
  return texturesPromise;
}
export async function primeModelsV3(): Promise<AssetModelsV3> {
  return loadModelsV3();
}

export async function getTextureManifestV3(): Promise<AssetTexturesV3> { const t = await loadTexturesV3(); return t; }

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, Promise<THREE.Texture>>();
let maxAnisotropy = 8;
export function setMaxAnisotropy(value: number): void { maxAnisotropy = Math.min(16, Math.max(1, value)); }
export function textureUrl(stem: string): string { return `${ASSET_ROOT}tex/${stem}.webp`; }

export function loadTextureV3(stem: string, options: { srgb?: boolean } = {}): Promise<THREE.Texture> {
  const key = stem;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const p = loadTexturesV3().then(async (manifest) => {
    const def = manifest.textures[stem];
    const url = textureUrl(stem);
    if (!def) throw new Error(`贴图尚未生成: ${stem}`);
    const tex = await textureLoader.loadAsync(url);
    tex.name = stem;
    tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    // COLLADA / TpacTool UVs use the DirectX top-left origin.
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  });
  textureCache.set(key, p);
  p.catch(() => textureCache.delete(key));
  return p;
}

const meshCache = new Map<string, Promise<LoadedMeshV3>>();
const MAGIC_V3 = 0x4d335743; // "CW3M" little endian

export async function loadMeshV3(id: string): Promise<LoadedMeshV3> {
  const cached = meshCache.get(id);
  if (cached) return cached;
  const p = (async (): Promise<LoadedMeshV3> => {
    const manifest = await primeModelsV3();
    return parseMeshBuffer(id, manifest.models[id]);
  })();
  meshCache.set(id, p);
  p.catch(() => meshCache.delete(id));
  return p;
}

export async function loadMeshBuffer(id: string, def: AssetModelV3): Promise<LoadedMeshV3> {
  const cached = meshCache.get(id);
  if (cached) return cached;
  const p = parseMeshBuffer(id, def);
  meshCache.set(id, p);
  p.catch(() => meshCache.delete(id));
  return p;
}

async function parseMeshBuffer(id: string, def: AssetModelV3): Promise<LoadedMeshV3> {
  if (!def) throw new Error(`模型不存在: ${id}`);
  const url = `${ASSET_ROOT}${def.file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`模型 ${id} 加载失败 (${res.status})`);
  const buffer = await res.arrayBuffer();
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC_V3) throw new Error(`模型 ${id} CW3M 魔数不匹配`);
  const version = view.getUint32(4, true);
  if (version !== 3) throw new Error(`模型 ${id} 版本不支持: ${version}`);
  const vertexCount = view.getUint32(8, true);
  const indexCount = view.getUint32(12, true);
  const submeshCount = view.getUint32(16, true);
  const morphCount = view.getUint32(20, true);
  // magic (4 bytes) + six uint32 fields = 28 bytes.
  let offset = 28;
  const align4 = () => { offset = (offset + 3) & ~3; };
  const take = (byteLength: number): ArrayBuffer => {
    align4();
    const slice = buffer.slice(offset, offset + byteLength);
    offset += byteLength;
    align4();
    return slice;
  };
  const basePositions = new Float32Array(take(vertexCount * 12));
  const baseNormals = new Float32Array(take(vertexCount * 12));
  const uvs = new Float32Array(take(vertexCount * 8));
  const indices = new Uint32Array(take(indexCount * 4));
  const submeshes: Array<{ start: number; count: number; material: number }> = [];
  for (let i = 0; i < submeshCount; i++) {
    submeshes.push({ start: view.getUint32(offset, true), count: view.getUint32(offset + 4, true), material: view.getUint32(8 + offset, true) });
    offset += 12;
  }
  const morphDeltas: Float32Array[] = [];
  for (let m = 0; m < morphCount; m++) {
    const bytes = take(vertexCount * 12);
    morphDeltas.push(new Float32Array(bytes));
  }
  if (indexCount === 0 || vertexCount === 0) throw new Error(`模型 ${id} 为空`);
  // verify consumed bytes agree (allow trailing padding)
  if (offset > buffer.byteLength) throw new Error(`模型 ${id} 数据被截断`);
  const geometry = new THREE.BufferGeometry();
  geometry.name = id;
  geometry.setAttribute('position', new THREE.BufferAttribute(basePositions.slice(), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(baseNormals.slice(), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  for (const sub of submeshes) geometry.addGroup(sub.start, sub.count, sub.material);
  geometry.boundingBox = new THREE.Box3().setFromArray(basePositions);
  geometry.boundingSphere = new THREE.Sphere(); geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
  return {
    id, geometry, basePositions, baseNormals, morphDeltas,
    morphIndex: new Map(def.morphs.map((name, index) => [`${index}:${name}`, index])),
    materialDefs: def.materials, vertexCount, triangleCount: def.triangleCount || indexCount / 3, bytes: buffer.byteLength, model: def,
  };
}

export function warmMesh(id: string): void { void loadMeshV3(id).catch(() => undefined); }
