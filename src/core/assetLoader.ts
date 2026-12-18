import * as THREE from 'three';

/**
 * Reader for the CW2M v2 files produced by tools/asset-pipeline/convert_to_web.py.
 * Source geometry, UVs, official morph deltas and textures all come from the
 * installed Bannerlord v1.5.7 data. Nothing in this module invents character shapes.
 */
export interface AssetMaterial {
  name: string;
  map?: string;
  color?: string;
}

export interface AssetModel {
  file: string;
  vertexCount: number;
  triangleCount: number;
  bytes: number;
  materials: AssetMaterial[];
  morphs: string[];
}

export interface AssetTexture {
  file: string;
  width: number;
  height: number;
  hasAlpha: boolean;
  bytes: number;
}

export interface AssetManifest {
  version: number;
  source: Record<string, string>;
  generatedAt: string;
  date?: string;
  models: Record<string, AssetModel>;
  textures: Record<string, AssetTexture>;
}

export interface LoadedMeshAsset {
  id: string;
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  morphDeltas: Float32Array[];
  morphIndex: Map<string, number>;
  materialDefs: AssetMaterial[];
  vertexCount: number;
  triangleCount: number;
}

const ASSET_ROOT = `${import.meta.env.BASE_URL}assets/`;

let manifestPromise: Promise<AssetManifest> | null = null;
export function loadManifest(): Promise<AssetManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(`${ASSET_ROOT}manifest.json`, { cache: 'no-cache' }).then(async (res) => {
      if (!res.ok) throw new Error(`资源清单加载失败 (${res.status})`);
      const json = (await res.json()) as AssetManifest;
      if (json.version !== 2) throw new Error(`不支持的资源清单版本: ${String(json.version)}`);
      return json;
    });
  }
  return manifestPromise;
}

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, Promise<THREE.Texture>>();
let maxAnisotropy = 4;
export function setMaxAnisotropy(value: number): void {
  maxAnisotropy = Math.min(16, Math.max(1, value));
}

export function loadTexture(manifest: AssetManifest, stem: string): Promise<THREE.Texture> {
  const def = manifest.textures[stem];
  if (!def) return Promise.reject(new Error(`贴图不存在: ${stem}`));
  const cacheKey = `${stem}:${maxAnisotropy}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;
  const promise = textureLoader
    .loadAsync(`${ASSET_ROOT}${def.file}`)
    .then((tex) => {
      tex.name = stem;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      // TpacTool / COLLADA texture coordinates use the DirectX top-left origin,
      // so the decoded image is uploaded as-is.
      tex.flipY = false;
      tex.needsUpdate = true;
      return tex;
    });
  textureCache.set(cacheKey, promise);
  return promise;
}

const meshCache = new Map<string, Promise<LoadedMeshAsset>>();

const MAGIC = 0x4d325743; // "CW2M" read as little-endian uint32

export async function loadMeshAsset(manifest: AssetManifest, id: string): Promise<LoadedMeshAsset> {
  const def = manifest.models[id];
  if (!def) throw new Error(`模型不存在: ${id}`);
  const cached = meshCache.get(id);
  if (cached) return cached;
  const promise = (async (): Promise<LoadedMeshAsset> => {
    const res = await fetch(`${ASSET_ROOT}${def.file}`);
    if (!res.ok) throw new Error(`模型 ${id} 加载失败 (${res.status})`);
    const buffer = await res.arrayBuffer();
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== MAGIC) throw new Error(`模型 ${id} 魔数不匹配`);
    const version = view.getUint32(4, true);
    if (version !== 2) throw new Error(`模型 ${id} 版本不支持: ${version}`);
    const vertexCount = view.getUint32(8, true);
    const indexCount = view.getUint32(12, true);
    const submeshCount = view.getUint32(16, true);
    const morphCount = view.getUint32(20, true);
    // 4-byte magic + six little-endian uint32 header fields = 28 bytes.
    let offset = 28;
    const take = (byteLength: number): ArrayBuffer => {
      const slice = buffer.slice(offset, offset + byteLength);
      offset += byteLength;
      return slice;
    };
    const basePositions = new Float32Array(take(vertexCount * 12));
    const normals = new Float32Array(take(vertexCount * 12));
    const uvs = new Float32Array(take(vertexCount * 8));
    const indices = new Uint32Array(take(indexCount * 4));
    const submeshes: Array<{ start: number; count: number; material: number }> = [];
    for (let i = 0; i < submeshCount; i++) {
      submeshes.push({
        start: view.getUint32(offset, true),
        count: view.getUint32(offset + 4, true),
        material: view.getUint32(offset + 8, true),
      });
      offset += 12;
    }
    const morphDeltas: Float32Array[] = [];
    for (let m = 0; m < morphCount; m++) {
      morphDeltas.push(new Float32Array(take(vertexCount * 12)));
    }
    if (indexCount === 0 || vertexCount === 0) throw new Error(`模型 ${id} 为空`);

    const geometry = new THREE.BufferGeometry();
    geometry.name = id;
    geometry.setAttribute('position', new THREE.BufferAttribute(basePositions.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    for (const sub of submeshes) geometry.addGroup(sub.start, sub.count, sub.material);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.computeVertexNormals();
    geometry.attributes.position.needsUpdate = true;

    return {
      id,
      geometry,
      basePositions,
      morphDeltas,
      morphIndex: new Map(def.morphs.map((name, index) => [name, index])),
      materialDefs: def.materials,
      vertexCount,
      triangleCount: def.triangleCount,
    };
  })();
  meshCache.set(id, promise);
  promise.catch(() => meshCache.delete(id));
  return promise;
}

export function preloadMesh(manifest: AssetManifest, id: string): void {
  if (!manifest.models[id]) return;
  void loadMeshAsset(manifest, id).catch(() => undefined);
}
