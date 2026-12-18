import * as THREE from 'three';
import {
  loadManifest,
  loadMeshAsset,
  loadTexture,
  setMaxAnisotropy,
  type AssetManifest,
  type AssetMaterial,
  type AssetTexture,
  type LoadedMeshAsset,
} from './assetLoader';
import {
  BEARD_STYLES,
  EYE_COLORS,
  HAIR_COLORS,
  LIP_COLORS,
  SKIN_TONES,
  TAINT_COLORS,
  TAINT_STYLES,
  hairStylesFor,
} from '../data/appearance';
import { SLOTS, WARDROBE, type SlotId } from '../data/outfits';
import { allMorphWeights, createDefaultState, normalizeCharacter, type CharacterState } from './state';

export interface ModelMetrics {
  ready: boolean;
  source: string;
  vertexCount: number;
  triangleCount: number;
  meshCount: number;
  textureCount: number;
  morphCount: number;
  lastBuildMs: number;
  preloaded: boolean;
}

const FEMALE_BODY = 'body_female';
const MALE_BODY = 'body_male';
const FEMALE_HEAD = 'head_female';
const MALE_HEAD = 'head_male';
const METAL_IDS = new Set([
  'empire_plate_armor', 'empire_plate_armor_boots', 'empire_plate_armor_gauntlets', 'empire_plate_armor_shoulder',
  'empire_plate_armor_shoulder_b', 'empire_crown', 'empire_crown_north', 'imperial_helmet', 'imperial_boots',
  'imperial_shoulders', 'aserai_crown', 'sturgian_crown', 'sturgia_plate_gauntlet', 'vlandia_crown',
  'vlandia_chainmail_a', 'sturgian_lamellar_gambeson', 'battania_warlord_pauldrons',
]);
const LEATHER_IDS = new Set([
  'armor_roman_padded_leather_shirt', 'aserai_chain_tunic_a', 'battania_civil_hood', 'battania_leather_boots_a',
  'khuzait_leather_armor_hand', 'vlandia_leather_stripes_bracers', 'cav_boots', 'woman_shoe_a', 'empire_plated_boots',
  'empire_plated_gauntlets',
]);
const DOUBLE_SIDED_IDS = new Set([
  'battania_civil_hood', 'empire_cape_a', 'empire_dress', 'empire_dress_b', 'battania_cloak_b', 'battania_woodland_cloak',
  'battania_dress_a', 'vlandian_noble_woman_dress', 'sturgian_crown',
]);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function makeTint(hex: string, lighten = 0): THREE.Color {
  const color = new THREE.Color(hex);
  if (lighten > 0) color.lerp(new THREE.Color('#ffffff'), lighten);
  return color;
}

function disposeGroupMaterials(group: THREE.Group): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of list) {
      const m = mat as THREE.MeshStandardMaterial;
      const owned = m.userData?.ownedMap as THREE.Texture | undefined;
      if (owned) owned.dispose();
      m.dispose();
    }
  });
}

function canvasTexture(canvas: HTMLCanvasElement, flipY = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** Original Clarity/retouched eyeball diffuse with only the iris tinted by the chosen colour. */
function makeEyeTexture(base: THREE.Texture, index: number): THREE.Texture {
  const colorHex = EYE_COLORS[index]?.color ?? EYE_COLORS[1].color;
  const [tr, tg, tb] = hexToRgb(colorHex);
  const image = base.image as CanvasImageSource & { width?: number; height?: number };
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size);
  const px = data.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x / size - 0.5;
      const dy = y / size - 0.5;
      const r = Math.hypot(dx, dy);
      if (r > 0.202) continue;
      const i = (y * size + x) * 4;
      const r0 = px[i];
      const g0 = px[i + 1];
      const b0 = px[i + 2];
      const lum = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
      // Preserve the pupil and the dark limbal ring around the iris.
      const pupil = smoothstep(0.045, 0.078, r);
      const limbal = 1 - smoothstep(0.178, 0.199, r);
      if (pupil <= 0.001 || limbal <= 0.001) continue;
      const mask = pupil * limbal;
      const brightness = 0.48 + (lum / 255) * 0.98;
      const rTint = tr * brightness;
      const gTint = tg * brightness;
      const bTint = tb * brightness;
      const saturateMix = 0.82;
      px[i] = clamp(r0 * (1 - mask * saturateMix) + rTint * mask * saturateMix, 0, 255);
      px[i + 1] = clamp(g0 * (1 - mask * saturateMix) + gTint * mask * saturateMix, 0, 255);
      px[i + 2] = clamp(b0 * (1 - mask * saturateMix) + bTint * mask * saturateMix, 0, 255);
    }
  }
  ctx.putImageData(data, 0, 0);
  const tex = canvasTexture(canvas, true);
  tex.name = `eye_tinted_${index}`;
  return tex;
}

/**
 * Paints the optional war-paint layer (a 2D mask). It is projected onto the
 * original head surface at runtime, so it follows the FaceGen morph positions.
 */
function paintTaintCanvas(styleId: string, colorHex: string, opacity: number): HTMLCanvasElement | null {
  if (styleId === 'none') return null;
  const W = 512;
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = clamp(opacity / 100, 0, 1);
  ctx.fillStyle = colorHex;
  ctx.strokeStyle = colorHex;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const X = (meters: number): number => ((meters + 0.125) / 0.25) * W;
  const Y = (height: number): number => ((1.8 - height) / 0.32) * H;
  const line = (x1: number, y1: number, x2: number, y2: number, width: number): void => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(X(x1), Y(y1));
    ctx.lineTo(X(x2), Y(y2));
    ctx.stroke();
  };
  const curve = (points: number[][], width: number): void => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(X(points[0][0]), Y(points[0][1]));
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      ctx.quadraticCurveTo(X(points[i][0]), Y(points[i][1]), X(mx), Y(my));
    }
    const last = points[points.length - 1];
    ctx.lineTo(X(last[0]), Y(last[1]));
    ctx.stroke();
  };
  const mirrored = (): void => {
    ctx.save();
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  };
  switch (styleId) {
    case 'cheek-stripes': {
      const width = W * 0.031;
      for (const side of [1, -1]) {
        ctx.save();
        if (side < 0) { ctx.translate(W, 0); ctx.scale(-1, 1); }
        line(0.066, 1.648, 0.04, 1.588, width);
        line(0.076, 1.62, 0.058, 1.566, width * 0.8);
        ctx.restore();
      }
      mirrored();
      line(0.066, 1.648, 0.04, 1.588, width);
      line(0.076, 1.62, 0.058, 1.566, width * 0.8);
      ctx.restore();
      break;
    }
    case 'raven-band': {
      ctx.lineWidth = W * 0.115;
      ctx.beginPath();
      ctx.moveTo(X(-0.09), Y(1.681));
      ctx.quadraticCurveTo(X(0), Y(1.694), X(0.09), Y(1.681));
      ctx.stroke();
      // Worn streaks let skin show through like dry pigment.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 0.46;
      for (let i = 0; i < 32; i++) {
        const px = 30 + ((i * 173) % 455);
        const py = 231 + ((i * 53) % 30);
        ctx.fillStyle = '#000';
        ctx.fillRect(px, py, 3 + ((i * 17) % 11), 1 + (i % 3));
      }
      break;
    }
    case 'rune': {
      const cx = 0;
      const cy = 1.738;
      const s = 0.019;
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * s * 1.0;
        const y0 = cy + (i === 1 ? 0.018 : 0.004);
        line(cx + ox, y0, cx + ox, y0 + s * 1.05, 4.5);
        line(cx + ox - s * 0.42, y0 + s * 0.25, cx + ox, y0 + s * 0.7, 4.5);
        line(cx + ox + s * 0.42, y0 + s * 0.25, cx + ox, y0 + s * 0.7, 4.5);
      }
      ctx.beginPath();
      ctx.arc(X(0), Y(cy + s * 0.53), 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'claw': {
      ctx.lineWidth = 10;
      line(-0.073, 1.712, -0.036, 1.603, 10);
      line(-0.057, 1.722, -0.022, 1.622, 8);
      line(-0.04, 1.713, -0.012, 1.641, 6);
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        line(-0.065 + 0.035 * t, 1.686 - 0.075 * t, -0.034 + 0.035 * t, 1.672 - 0.075 * t, 3);
      }
      break;
    }
    case 'crimson-band': {
      ctx.lineWidth = W * 0.066;
      ctx.beginPath();
      ctx.moveTo(X(-0.084), Y(1.663));
      ctx.quadraticCurveTo(X(0), Y(1.648), X(0.084), Y(1.663));
      ctx.stroke();
      ctx.lineWidth = W * 0.021;
      ctx.beginPath();
      ctx.moveTo(X(-0.06), Y(1.64));
      ctx.quadraticCurveTo(X(0), Y(1.629), X(0.06), Y(1.64));
      ctx.stroke();
      break;
    }
    case 'tribal': {
      for (const side of [1, -1]) {
        ctx.save();
        if (side < 0) { ctx.translate(W, 0); ctx.scale(-1, 1); }
        curve([[0.045, 1.642], [0.075, 1.632], [0.086, 1.61], [0.079, 1.584], [0.064, 1.56], [0.051, 1.535]], 10);
        ctx.beginPath();
        ctx.moveTo(X(0.048), Y(1.607));
        ctx.quadraticCurveTo(X(0.072), Y(1.604), X(0.078), Y(1.573));
        ctx.lineWidth = 9;
        ctx.stroke();
        curve([[0.063, 1.548], [0.067, 1.573], [0.076, 1.584]], 7);
        ctx.beginPath();
        ctx.arc(X(0.09), Y(1.66), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(X(0.056), Y(1.591), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(X(0.059), Y(1.543), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'chin-lines': {
      line(-0.016, 1.584, -0.013, 1.555, 6);
      line(0, 1.588, 0, 1.547, 6);
      line(0.016, 1.584, 0.013, 1.555, 6);
      ctx.lineWidth = 4.5;
      line(-0.053, 1.598, -0.035, 1.58, 4.5);
      line(0.053, 1.598, 0.035, 1.58, 4.5);
      break;
    }
    default:
      return null;
  }
  return canvas;
}

/**
 * Real-asset character assembled from Bannerlord v1.5.7 files.
 * - official body & head mesh with 58 original FaceGen morph targets
 * - official hair, beard and wearable meshes and their original diffuse textures
 * The only synthetic surface is the optional 2D war-paint projection.
 */
export class CharacterModel {
  readonly root = new THREE.Group();
  private readonly rig = new THREE.Group();
  private manifest: AssetManifest | null = null;
  private desired: CharacterState = createDefaultState('female');
  private sequence = 0;
  private initialized = false;
  private preloaded = false;
  private lastError: string | null = null;

  private headMesh: THREE.Mesh | null = null;
  private headAsset: LoadedMeshAsset | null = null;
  private raycastMesh: THREE.Mesh | null = null;
  private readonly eyeTextures = new Map<number, THREE.Texture>();
  private readonly baseTextures = new Map<string, THREE.Texture>();

  metrics: ModelMetrics = {
    ready: false,
    source: 'Mount & Blade II Bannerlord 1.5.7',
    vertexCount: 0,
    triangleCount: 0,
    meshCount: 0,
    textureCount: 0,
    morphCount: 58,
    lastBuildMs: 0,
    preloaded: false,
  };
  onError?: (message: string) => void;
  onReady?: () => void;

  constructor(initial?: CharacterState) {
    this.root.name = 'character-root';
    this.rig.name = 'real-asset-rig';
    // Source DAE is Z-up / faces +Y. CW2M already converts to Y-up, front = -Z.
    this.rig.rotation.y = Math.PI;
    this.root.add(this.rig);
    if (initial) this.desired = normalizeCharacter(initial);
  }

  async init(initial?: CharacterState): Promise<void> {
    if (initial) this.desired = normalizeCharacter(initial);
    setMaxAnisotropy(8);
    this.manifest = await loadManifest();
    this.initialized = true;
    await this.applyState(this.desired);
    if (!this.metrics.ready) throw new Error(this.lastError ?? '原版模型未能应用');
    this.onReady?.();
    // Warm the cache after the first frame so every hair / garment switch is immediate.
    void this.warmCache();
  }

  rebuild(state: CharacterState): void {
    this.desired = normalizeCharacter(state);
    if (!this.initialized) return;
    void this.applyState(this.desired).catch((err: unknown) => {
      console.error('[atelier] asset apply failed', err);
      this.onError?.(err instanceof Error ? err.message : String(err));
    });
  }

  private async warmCache(): Promise<void> {
    const manifest = this.manifest;
    if (!manifest) return;
    const jobs: Promise<unknown>[] = [];
    for (const id of Object.keys(manifest.models)) jobs.push(loadMeshAsset(manifest, id));
    for (const stem of Object.keys(manifest.textures)) {
      jobs.push(loadTexture(manifest, stem).then((tex) => {
        if (this.isHairMaterial(stem)) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.needsUpdate = true;
        }
      }));
    }
    const settled = await Promise.allSettled(jobs);
    const failed = settled.filter((r) => r.status === 'rejected');
    if (failed.length) console.warn('[atelier] some assets could not be preloaded', failed.slice(0, 3));
    this.preloaded = true;
    this.metrics.preloaded = true;
    // A slider might have moved while textures were still decoding.
    this.rebuild(this.desired);
  }

  private isHairMaterial(stem: string): boolean {
    return stem === 'female_hair' || stem === 'male_hair' || stem.startsWith('beards_');
  }

  private computeRig(state: CharacterState): { x: number; y: number; z: number } {
    const heightMeters = 1.65 + (state.height / 100) * 0.25;
    return {
      y: heightMeters / 1.82,
      x: 0.965 + state.build * 0.00105 + state.weight * 0.00035,
      z: 0.965 + state.weight * 0.0013 + state.build * 0.00035,
    };
  }

  private hairModelFor(state: CharacterState): string {
    return hairStylesFor(state.gender).find((h) => h.id === state.hair.style)?.model ?? (state.gender === 'male' ? 'hair_male_g_h' : 'female_hair_l');
  }

  private beardModelFor(state: CharacterState): string | null {
    if (state.gender !== 'male' || state.hair.beard === 'b-none') return null;
    return BEARD_STYLES.find((b) => b.id === state.hair.beard)?.model ?? null;
  }

  private outfitModelsFor(state: CharacterState): Array<{ slot: SlotId; id: string; model: string }> {
    const out: Array<{ slot: SlotId; id: string; model: string }> = [];
    for (const slot of SLOTS) {
      const item = WARDROBE[slot.id].find((entry) => entry.id === state.outfit[slot.id]);
      if (item?.model) out.push({ slot: slot.id, id: item.id, model: item.model });
    }
    return out;
  }

  private async applyState(state: CharacterState): Promise<void> {
    const manifest = this.manifest;
    if (!manifest) return;
    const seq = ++this.sequence;
    const t0 = performance.now();
    const bodyId = state.gender === 'male' ? MALE_BODY : FEMALE_BODY;
    const headId = state.gender === 'male' ? MALE_HEAD : FEMALE_HEAD;
    const hairId = this.hairModelFor(state);
    const beardId = this.beardModelFor(state);
    const worn = this.outfitModelsFor(state);

    let body: LoadedMeshAsset;
    let head: LoadedMeshAsset;
    let hair: LoadedMeshAsset | null;
    let beard: LoadedMeshAsset | null = null;
    let hands: LoadedMeshAsset;
    let feet: LoadedMeshAsset;
    let outfits: Array<{ slot: SlotId; id: string; asset: LoadedMeshAsset }> = [];
    try {
      [body, head, hair, hands, feet] = await Promise.all([
        loadMeshAsset(manifest, bodyId),
        loadMeshAsset(manifest, headId),
        hairId ? loadMeshAsset(manifest, hairId) : Promise.resolve(null),
        loadMeshAsset(manifest, state.gender === 'male' ? 'hands_male' : 'hands_female'),
        loadMeshAsset(manifest, state.gender === 'male' ? 'feet_male' : 'feet_female'),
      ]);
      if (beardId) beard = await loadMeshAsset(manifest, beardId);
      outfits = (await Promise.all(worn.map(async (w) => ({ ...w, asset: await loadMeshAsset(manifest, w.model) }))));
    } catch (err) {
      console.error('[atelier] mesh loading failed', err);
      this.lastError = `原版模型加载失败：${err instanceof Error ? err.message : String(err)}`;
      this.onError?.(this.lastError);
      return;
    }
    if (seq !== this.sequence) return;

    const assets: LoadedMeshAsset[] = [body, head, hands, feet];
    if (hair) assets.push(hair);
    if (beard) assets.push(beard);
    for (const o of outfits) assets.push(o.asset);

    const stems = new Set<string>();
    for (const a of assets) for (const d of a.materialDefs) if (d.map) stems.add(d.map);
    const textures = new Map<string, THREE.Texture>();
    await Promise.all(
      [...stems].map(async (stem) => {
        try {
          const tex = await loadTexture(manifest, stem);
          if (this.isHairMaterial(stem)) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.needsUpdate = true;
          }
          textures.set(stem, tex);
          if (stem === 'eye_a_d') this.baseTextures.set(stem, tex);
        } catch (err) {
          console.warn(`[atelier] texture ${stem} unavailable`, err);
        }
      }),
    );
    if (seq !== this.sequence) return;

    disposeGroupMaterials(this.rig);
    this.rig.clear();
    this.headMesh = null;
    this.raycastMesh = null;
    this.rig.rotation.set(0, Math.PI, 0);
    const rigScale = this.computeRig(state);
    this.rig.scale.set(rigScale.x, rigScale.y, rigScale.z);

    const skinHex = SKIN_TONES[state.skin]?.color ?? '#f3d6c0';

    const bodyMat = body.materialDefs.map((def) => {
      const map = def.map ? textures.get(def.map) : undefined;
      const mat = new THREE.MeshStandardMaterial({
        name: def.name,
        map: map ?? null,
        color: makeTint(skinHex, 0.16),
        roughness: 0.62,
        metalness: 0.0,
        envMapIntensity: 0.32,
        side: THREE.DoubleSide,
      });
      return mat;
    });
    const bodyMesh = new THREE.Mesh(body.geometry, bodyMat);
    bodyMesh.name = 'official-body';
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.rig.add(bodyMesh);
    for (const [part, name] of [[hands, 'official-hands'], [feet, 'official-feet']] as const) {
      const partMesh = new THREE.Mesh(part.geometry, bodyMat);
      partMesh.name = name;
      partMesh.castShadow = true;
      partMesh.receiveShadow = true;
      this.rig.add(partMesh);
    }

    const headMats = head.materialDefs.map((def) => this.makeHeadMaterial(def, textures, state, skinHex));
    const headMesh = new THREE.Mesh(head.geometry, headMats);
    headMesh.name = 'official-head';
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.rig.add(headMesh);
    this.headMesh = headMesh;
    this.headAsset = head;
    this.raycastMesh = new THREE.Mesh(head.geometry);
    this.updateHeadMorph(state);
    this.applyTaint(state);

    if (hair) {
      const hairMats = this.makeHairMaterials(hair, 'hair', textures, state);
      const hairMesh = new THREE.Mesh(hair.geometry, hairMats);
      hairMesh.name = `official-hair:${hairId}`;
      hairMesh.castShadow = true;
      hairMesh.receiveShadow = true;
      this.rig.add(hairMesh);
    }
    if (beard) {
      const beardMats = this.makeHairMaterials(beard, 'beard', textures, state);
      const beardMesh = new THREE.Mesh(beard.geometry, beardMats);
      beardMesh.name = `official-beard:${beardId}`;
      beardMesh.castShadow = true;
      beardMesh.receiveShadow = true;
      this.rig.add(beardMesh);
    }
    for (const o of outfits) {
      const mats = o.asset.materialDefs.map((def) => this.makeOutfitMaterial(o.id, def, textures));
      const mesh = new THREE.Mesh(o.asset.geometry, mats);
      mesh.name = `official-outfit:${o.id}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.rig.add(mesh);
    }

    let vertices = 0;
    let triangles = 0;
    let meshes = 0;
    for (const a of assets) {
      vertices += a.vertexCount;
      triangles += a.triangleCount;
      meshes += 1;
    }
    this.metrics = {
      ready: true,
      source: 'Mount & Blade II Bannerlord 1.5.7 · 原版模型与贴图',
      vertexCount: vertices,
      triangleCount: triangles,
      meshCount: meshes,
      textureCount: new Set([...stems].filter((s) => textures.has(s))).size,
      morphCount: 58,
      lastBuildMs: performance.now() - t0,
      preloaded: this.preloaded,
    };
  }

  private makeHeadMaterial(def: AssetMaterial, textures: Map<string, THREE.Texture>, state: CharacterState, skinHex: string): THREE.Material {
    const name = def.name.toLowerCase();
    const base = def.map ? textures.get(def.map) : undefined;
    if (name.includes('eye_mat')) {
      let eyeTex = this.eyeTextures.get(state.eyes.color);
      if (!eyeTex && base) {
        eyeTex = makeEyeTexture(base, state.eyes.color);
        eyeTex.anisotropy = 8;
        this.eyeTextures.set(state.eyes.color, eyeTex);
      }
      return new THREE.MeshStandardMaterial({
        name: def.name,
        map: eyeTex ?? base ?? null,
        color: eyeTex ? 0xffffff : makeTint(EYE_COLORS[state.eyes.color]?.color ?? '#7398b6'),
        roughness: 0.17,
        metalness: 0.0,
        envMapIntensity: 0.65,
      });
    }
    if (name.includes('mouth_mat')) {
      return new THREE.MeshStandardMaterial({
        name: def.name,
        map: base ?? null,
        color: makeTint(LIP_COLORS[state.mouth.color]?.color ?? '#c58c86', 0.14),
        roughness: 0.48,
        metalness: 0.0,
        envMapIntensity: 0.25,
      });
    }
    if (name.includes('eyelash')) {
      // The external lash atlas is not packed in the mesh; drawing these open
      // cards solid black reads as heavy eyeliner. The official skin texture
      // already carries the lash line, so leave the cards hidden.
      return new THREE.MeshStandardMaterial({
        name: def.name,
        visible: false,
      });
    }
    return new THREE.MeshStandardMaterial({
      name: def.name,
      map: base ?? null,
      color: makeTint(skinHex, base ? 0.14 : 0),
      roughness: 0.56,
      metalness: 0.0,
      envMapIntensity: 0.35,
    });
  }

  private makeHairMaterials(asset: LoadedMeshAsset, role: 'hair' | 'beard', textures: Map<string, THREE.Texture>, state: CharacterState): THREE.Material[] {
    const tint = makeTint(HAIR_COLORS[state.hair.color]?.color ?? '#c6a168');
    // Hair looks naturally a little lighter than a flat multiply of the gray strand sheet.
    tint.lerp(new THREE.Color('#ffffff'), 0.12);
    return asset.materialDefs.map((def) => {
      const base = def.map ? textures.get(def.map) : undefined;
      return new THREE.MeshStandardMaterial({
        name: def.name,
        map: base ?? null,
        color: base ? tint : new THREE.Color(role === 'hair' ? '#6e4e2e' : '#35261e'),
        roughness: 0.64,
        metalness: 0.0,
        alphaTest: base ? 0.36 : 0,
        alphaToCoverage: Boolean(base),
        side: THREE.DoubleSide,
        envMapIntensity: 0.35,
      });
    });
  }

  private makeOutfitMaterial(id: string, def: AssetMaterial, textures: Map<string, THREE.Texture>): THREE.Material {
    const map = def.map ? textures.get(def.map) : undefined;
    const textureInfo = def.map ? (this.manifest?.textures[def.map] as AssetTexture | undefined) : undefined;
    const hasAlpha = Boolean(textureInfo?.hasAlpha) || def.name.toLowerCase().includes('alpha');
    const metallic = METAL_IDS.has(id);
    const leathery = LEATHER_IDS.has(id);
    return new THREE.MeshStandardMaterial({
      name: def.name,
      map: map ?? null,
      color: map ? 0xffffff : makeTint(def.color ?? '#8a7a66'),
      roughness: metallic ? 0.47 : leathery ? 0.64 : 0.83,
      metalness: metallic ? 0.28 : leathery ? 0.04 : 0.0,
      envMapIntensity: metallic ? 1.05 : 0.45,
      side: DOUBLE_SIDED_IDS.has(id) || hasAlpha ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: hasAlpha ? 0.38 : 0,
      alphaToCoverage: hasAlpha,
    });
  }

  private updateHeadMorph(state: CharacterState): void {
    const mesh = this.headMesh;
    const asset = this.headAsset;
    if (!mesh || !asset) return;
    const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = attr.array as Float32Array;
    out.set(asset.basePositions);
    const weights = allMorphWeights(state);
    for (const [name, index] of asset.morphIndex) {
      const weight = weights[name] ?? 50;
      const t = (weight - 50) / 50;
      if (Math.abs(t) < 0.0001) continue;
      const delta = asset.morphDeltas[index];
      if (!delta) continue;
      for (let i = 0; i < out.length; i++) out[i] += delta[i] * t;
    }
    attr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    (mesh.geometry.getAttribute('normal') as THREE.BufferAttribute).needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }

  /** Project the optional war-paint mask onto the real morphed head surface. */
  private applyTaint(state: CharacterState): void {
    if (!this.headMesh || !this.raycastMesh) return;
    const styleId = TAINT_STYLES.some((t) => t.id === state.taints.style) ? state.taints.style : 'none';
    if (styleId === 'none') return;
    const color = TAINT_COLORS[state.taints.color]?.color ?? '#c04a38';
    const canvas = paintTaintCanvas(styleId, color, state.taints.opacity);
    if (!canvas) return;

    const W = 30;
    const H = 38;
    const count = (W + 1) * (H + 1);
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const xMin = -0.123;
    const xMax = 0.123;
    const yTop = 1.802;
    const yBottom = 1.48;
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, 1);
    this.raycastMesh.updateMatrixWorld(true);
    for (let iy = 0; iy <= H; iy++) {
      for (let ix = 0; ix <= W; ix++) {
        const i = iy * (W + 1) + ix;
        const u = ix / W;
        const v = iy / H;
        const x = xMin + (xMax - xMin) * u;
        const y = yTop - (yTop - yBottom) * v;
        origin.set(x, y, -0.6);
        raycaster.set(origin, direction);
        raycaster.near = 0;
        raycaster.far = 1.2;
        const hits = raycaster.intersectObject(this.raycastMesh, false);
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = hits.length ? hits[0].point.z - 0.0022 : 0.02;
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = 1 - v;
      }
    }
    const indices: number[] = [];
    for (let iy = 0; iy < H; iy++) {
      for (let ix = 0; ix < W; ix++) {
        const a = iy * (W + 1) + ix;
        const b = a + 1;
        const c = a + (W + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const tex = canvasTexture(canvas, true);
    tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({
      name: 'war-paint-projection',
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    mat.userData.ownedMap = tex;
    const overlay = new THREE.Mesh(geo, mat);
    overlay.name = `war-paint:${styleId}`;
    overlay.renderOrder = 3;
    overlay.frustumCulled = false;
    this.rig.add(overlay);
  }

  dispose(): void {
    this.sequence++;
    disposeGroupMaterials(this.rig);
    this.rig.clear();
    for (const tex of this.eyeTextures.values()) tex.dispose();
    this.eyeTextures.clear();
  }
}
