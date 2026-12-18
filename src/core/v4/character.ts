/**
 * CharacterV4 — native bind-pose character assembly for the V4 asset pipeline.
 *
 * All V4 geometry (CW3M binary, `public/assets/v4/models/*.bin`) is exported in
 * Bannerlord's native bind / rest space. The rest pose is NOT a wide T-pose:
 * `human_skeleton` rest (and the exported `anim_stand` frame-0) is a natural
 * A-pose with arms ~33.5° below horizontal. We therefore place every part at
 * identity transform in that shared space — body, head, hair, eyebrows,
 * eyelashes, beard and armour line up without any manual offsets.
 *
 * Responsibilities
 *  - fetch models.json / catalog.json / facegen spec (or take injected data)
 *  - resolve gender/build armour variants (_female/_male, _converted, _converted_slim, _slim)
 *  - apply native covers_* / hair_cover_type / beard_cover_type visibility rules
 *  - load native CW3M meshes; one THREE.Mesh per submesh, geometry shared per model
 *  - 101 head face morph targets: native deform-key formula, 50 = mid slider by default
 *  - material-agnostic: materials come from an injected provider (V4MaterialLibrary)
 *
 * Morph implementation note
 *  The shipped V4 skin/hair materials from `V4MaterialLibrary` are custom
 *  THREE.ShaderMaterial instances built from hand-written GLSL without three's
 *  <morph_pars_vertex>/<morph_vertex> chunks. Setting morphTargetInfluences on
 *  those would change nothing. CharacterV4 therefore defaults to CPU morph
 *  baking (positions = base + Σ delta*weight, normals recomputed) while STILL
 *  exposing the full 101-target `geometry.morphAttributes.position` arrays for
 *  inspection/future GPU use. If every head material is morph-capable
 *  (MeshStandardMaterial & co. or a ShaderMaterial that contains morph chunks),
 *  the default 'auto' mode switches to GPU influences. Force either with
 *  `morphMode: 'cpu' | 'gpu'` in the options.
 *
 * No production files besides this module are touched by research/rig4.
 */
import * as THREE from 'three';
import type { V4Appearance, V4MaterialDef, V4ModelDef } from './pbrMaterials';

// ─────────────────────────────────────────────────────────────────────────────
// Public types (shapes of public/assets/v4/*.json and research/facegen/spec.json)
// ─────────────────────────────────────────────────────────────────────────────

export type V4Gender = 'female' | 'male';
export const V4_ARMOR_SLOTS = ['head', 'cape', 'body', 'hands', 'legs'] as const;
export type V4ArmorSlot = (typeof V4_ARMOR_SLOTS)[number];
export type V4Outfit = Partial<Record<V4ArmorSlot, string | null>>;
export type V4RequiredOutfit = Record<V4ArmorSlot, string | null>;
export type V4FaceValueScale = 'slider100' | 'unit';
export type V4FaceWeightMode = 'native' | 'centered';
export type V4MorphMode = 'auto' | 'cpu' | 'gpu';

export interface V4MaterialDefInModel extends V4MaterialDef {
  name?: string;
  index?: number;
  maps?: Record<string, string | null | undefined>;
}
export interface V4ModelRecord extends V4ModelDef {
  key?: string;
  file: string;
  vertexCount?: number;
  indexCount?: number;
  submeshCount?: number;
  morphCount?: number;
  morphs?: string[];
  submeshes?: Array<{ start: number; count: number; material: number; effectiveMaterial?: string; meshName?: string }>;
  materials: V4MaterialDefInModel[];
}
export interface V4ModelsManifest {
  models: Record<string, V4ModelRecord>;
  errors?: unknown[];
  counts?: Record<string, number>;
  [key: string]: unknown;
}

export interface V4ArmorRecord {
  id: string;
  kind?: string;
  module?: string;
  type?: string;
  nativeSlot?: string;
  equippedMesh?: string;
  armor?: Record<string, string | undefined>;
  attrs?: Record<string, string | undefined>;
  components?: Array<Record<string, string | undefined>>;
  meshRefs?: Array<{ name?: string; found?: boolean }>;
  [key: string]: unknown;
}
export interface V4CatalogSkin {
  name?: string;
  hairMeshes?: { entries?: V4SkinEntry[] };
  eyebrowMeshes?: { entries?: V4SkinEntry[] };
  beardMeshes?: { entries?: V4SkinEntry[] };
  deformKeys?: V4DeformKey[];
  [key: string]: unknown;
}
export interface V4Catalog {
  armor?: V4ArmorRecord[];
  items?: V4ArmorRecord[];
  skins?: Record<string, V4CatalogSkin>;
  [key: string]: unknown;
}

export interface V4DeformKey {
  slot: number;
  id: string;
  keyTimePoint: number;
  keyMin: number | null;
  keyMax: number | null;
  labelEn?: string;
  labelZh?: string;
  tab?: string;
  isHidden?: boolean;
  isSpecialControl?: boolean;
  shownAsGenericSlider?: boolean;
  [key: string]: unknown;
}
export interface V4SkinEntry {
  index?: number;
  name: string | null;
  attrs?: Record<string, string>;
  emptySlot?: boolean;
  hasName?: boolean;
  styleTags?: string[];
  [key: string]: unknown;
}
export interface V4SkinSpec {
  name?: string;
  deformKeys: V4DeformKey[];
  hairMeshes?: V4SkinEntry[];
  eyebrowMeshes?: V4SkinEntry[];
  beardMeshes?: V4SkinEntry[];
  hairColors?: unknown;
  skinColors?: unknown;
  [key: string]: unknown;
}
export interface V4FacegenData {
  skins: Record<string, V4SkinSpec>;
  [key: string]: unknown;
}

/** Partial<V4Appearance> colour/tint keys plus the discrete appearance picks. */
export interface V4CharacterAppearance extends Partial<V4Appearance> {
  /** Hair model id, e.g. `female_hair_l`; null = bald. */
  hair?: string | null;
  /** Beard model id or null = clean-shaven. */
  beard?: string | null;
  /** Eyebrow model id, e.g. `female_xxeyebrow_2` / `male_eyebrow_2`; null = none. */
  eyebrow?: string | null;
}

export type V4FaceValues =
  | number[]
  | Record<string, number>
  | { bySlot?: Array<number | undefined>; byId?: Record<string, number>; byTimePoint?: Record<number | string, number> };

export interface V4MaterialProvider {
  createModelMaterials(modelId: string, modelDef: V4ModelDef): Promise<THREE.Material[]> | THREE.Material[];
  updateAppearance?(patch: Partial<V4Appearance>): Promise<void> | void;
}

export interface V4SkinMask {
  head: boolean;
  body: boolean;
  hands: boolean;
  legs: boolean;
  /** Always true here: no equipment slot in the wardrobe clears native UnderwearVisible. */
  underwear: boolean;
}

export interface V4FaceCodeInput {
  code?: string | null;
  values?: V4FaceValues;
  faceValues?: V4FaceValues;
}
export interface V4FaceCodeResult {
  code: string | null;
  appliedMorphs: boolean;
  reason?: string;
}

export interface CharacterV4Options {
  /** Folder containing models.json, catalog.json, models/ — default `${BASE_URL}assets/v4/`. */
  baseUrl?: string;
  /** FaceGen spec URL; default `<baseUrl>/../../research/facegen/spec.json`. Injected `spec` wins. */
  specUrl?: string;
  /** Preloaded JSON (skips fetch). */
  catalog?: V4Catalog;
  models?: V4ModelsManifest;
  spec?: V4FacegenData;
  /** Material source, e.g. a V4MaterialLibrary instance (it has createModelMaterials/updateAppearance). */
  materials?: V4MaterialProvider;
  /** Alias for `materials` (a V4MaterialLibrary instance can be passed directly). */
  materialLibrary?: V4MaterialProvider;

  gender?: V4Gender;
  /** Slim body build: selects `_slim` / `_converted_slim` armour variants. Default false. */
  slim?: boolean;
  outfit?: V4Outfit;
  hair?: string | null;
  beard?: string | null;
  eyebrow?: string | null;
  appearance?: Partial<V4Appearance>;
  faceValues?: V4FaceValues;
  /** How numeric values are interpreted: 0–100 sliders (default, UI) or normalized 0–1. */
  faceValueScale?: V4FaceValueScale;
  /**
   * native (default): weight = (keyMax-keyMin)*s + keyMin  (TAOM/native deform-key formula).
   *   s=0.5 is the key-range midpoint — zero for symmetric keys, non-zero for asymmetric ones.
   * centered: weight = (s-0.5)*(keyMax-keyMin) — forces 50 → 0 for every key.
   */
  faceWeightMode?: V4FaceWeightMode;
  morphMode?: V4MorphMode;
  /** Called for every diagnostic (unknown model, missing armour id, face-code notice, …). */
  onWarn?: (message: string) => void;
}

interface BuiltModel {
  id: string;
  def: V4ModelRecord;
  geometry: THREE.BufferGeometry;
  meshes: THREE.Mesh[];
  materials: THREE.Material[];
  ownsMaterials: boolean;
  basePositions: Float32Array;
  morphDeltas: Float32Array[];
  materialNames: string[];
}

type LayerKey = 'skinBody' | 'skinHands' | 'skinFeet' | 'head' | 'hair' | 'beard' | 'eyebrow' | `equip.${V4ArmorSlot}`;

const SOURCE_SPEC_KEYS: Record<V4Gender, string> = { female: 'woman', male: 'man' };
const FALLBACK_SPEC_KEYS: Record<V4Gender, string[]> = { female: ['woman', 'female', 'man'], male: ['man', 'male', 'woman'] };
const V4_APPEARANCE_KEYS: (keyof V4Appearance)[] = [
  'skinHex', 'lipHex', 'eyeHex', 'hairHex', 'beardHex', 'eyebrowHex', 'oldness',
  'hairLighten', 'lipLighten', 'skinHeadLighten', 'skinBodyLighten',
];

function isObject(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null;
}
function boolAttr(v: string | boolean | undefined): boolean {
  return v === true || v === 'true' || v === 'True' || v === '1';
}
function truthyAttr(v: string | undefined | null): boolean {
  if (v == null) return false;
  const s = String(v).trim().toLowerCase();
  return s !== '' && s !== 'false' && s !== '0' && s !== 'none';
}
function warnString(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers (exported for tests / other modules)
// ─────────────────────────────────────────────────────────────────────────────

/** Reads an XML attribute of an armour piece from whichever catalog copy carries it. */
export function getArmorAttr(record: V4ArmorRecord | null | undefined, key: string): string | undefined {
  if (!record) return undefined;
  const a = record.armor?.[key];
  if (a !== undefined) return a;
  if (Array.isArray(record.components)) {
    for (const c of record.components) {
      if (String(c?.tag ?? '').toLowerCase() === 'armor' && c[key] !== undefined) return c[key];
    }
  }
  return record.attrs?.[key];
}

/**
 * Native variant order (ItemObjectViewExtensions.GetMultiMeshCopyWithGenderData):
 *   The caller passes `isFemale = (gender === female) && has_gender_variations`
 *   (ArmorComponent.MultiMeshHasGenderVariations defaults to true when absent).
 *   1. explicit `<base>_female` if isFemale, else `<base>_male`;
 *   2. isFemale → slim ? `<base>_converted_slim` : `<base>_converted`;
 *      else      → slim ? `<base>_slim` : `<base>`;
 *   3. final fallback `<base>`.
 */
export function pickArmorVariantId(
  models: Record<string, V4ModelRecord>,
  record: V4ArmorRecord,
  gender: V4Gender,
  slim: boolean,
): { base: string; candidates: string[]; modelId: string | null } {
  const base = String(record.equippedMesh ?? getArmorAttr(record, 'mesh') ?? record.attrs?.mesh ?? '').trim();
  if (!base) return { base: '', candidates: [], modelId: null };
  const hasGenderVariations = getArmorAttr(record, 'has_gender_variations') === undefined
    ? true // ArmorComponent.MultiMeshHasGenderVariations default = true
    : boolAttr(getArmorAttr(record, 'has_gender_variations'));
  const isFemale = gender === 'female' && hasGenderVariations;
  const candidates: string[] = [`${base}_${isFemale ? 'female' : 'male'}`];
  if (isFemale) candidates.push(slim ? `${base}_converted_slim` : `${base}_converted`);
  else candidates.push(slim ? `${base}_slim` : base);
  if (candidates[candidates.length - 1] !== base) candidates.push(base);
  const modelId = candidates.find((c) => !!models[c]) ?? null;
  return { base, candidates, modelId };
}

/**
 * SkinMask equivalent: start with everything visible, then let each equipped
 * armour piece clear the body/hands/legs/head bits it covers. Absent covers_*
 * attributes are false (never default-true). Head armor only hides hair/beard
 * on this data (no catalog armour has covers_head).
 */
export function computeSkinMask(
  catalog: V4Catalog | null | undefined,
  outfit: V4Outfit,
  lookup?: (id: string) => V4ArmorRecord | null | undefined,
): V4SkinMask {
  const mask: V4SkinMask = { head: true, body: true, hands: true, legs: true, underwear: true };
  for (const slot of V4_ARMOR_SLOTS) {
    const id = outfit[slot];
    if (!id) continue;
    const rec = lookup ? lookup(id) : catalog?.armor?.find((a) => a.id === id) ?? null;
    if (!rec) continue;
    if (truthyAttr(getArmorAttr(rec, 'covers_head'))) mask.head = false;
    if (truthyAttr(getArmorAttr(rec, 'covers_body'))) mask.body = false;
    if (truthyAttr(getArmorAttr(rec, 'covers_hands'))) mask.hands = false;
    if (truthyAttr(getArmorAttr(rec, 'covers_legs'))) mask.legs = false;
  }
  return mask;
}

function parseFaceInput(skin: V4SkinSpec, values: V4FaceValues | null | undefined, valueScale: V4FaceValueScale): Map<number, number> {
  const out = new Map<number, number>();
  const keys = skin?.deformKeys ?? [];
  if (values == null) return out;
  if (Array.isArray(values)) {
    const n = Math.min(values.length, keys.length);
    for (let i = 0; i < n; i++) {
      const v = values[i];
      if (typeof v === 'number' && Number.isFinite(v)) out.set(i, v);
    }
    return out;
  }
  if (typeof values !== 'object') return out;
  const obj = values as Record<string, unknown>;
  if ('bySlot' in obj || 'byId' in obj || 'byTimePoint' in obj) {
    const bySlot = obj.bySlot;
    if (Array.isArray(bySlot)) {
      for (let i = 0; i < Math.min(bySlot.length, keys.length); i++) {
        const v = bySlot[i];
        if (typeof v === 'number' && Number.isFinite(v)) out.set(i, v);
      }
    }
    const byId = obj.byId;
    if (isObject(byId)) {
      for (const [id, v] of Object.entries(byId)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const idx = keys.findIndex((k) => k.id === id);
        if (idx >= 0) out.set(idx, v);
      }
    }
    const byTp = obj.byTimePoint;
    if (isObject(byTp)) {
      for (const [tp, v] of Object.entries(byTp)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const idx = keys.findIndex((k) => Number(k.keyTimePoint) === Number(tp));
        if (idx >= 0) out.set(idx, v);
      }
    }
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (/^\d+$/.test(k)) {
      const idx = Number(k);
      if (idx >= 0 && idx < keys.length) out.set(idx, v);
      continue;
    }
    const idx = keys.findIndex((d) => d.id === k);
    if (idx >= 0) out.set(idx, v);
  }
  void valueScale;
  return out;
}

/**
 * Native deform-key → 101-channel morph weight table.
 *
 * Channel mapping is by `keyTimePoint` (== index into model.morphs), NOT by
 * name: woman face_ratio (tp3) → FaceRatio, cheeks (tp4) → Cheeks,
 * center_height (tp10) → CenterHeight, eye_socket_size (tp53) → EyeSocketSize,
 * mouth (tp55) → Mouth; man's lip_shape_concave_convex (tp55) is the same
 * native channel. The last four keys (weight/build/height/age, null min/max)
 * are body controls, not morphs, and are skipped. `Basis` (0) stays 0.
 */
export function resolveFaceMorphWeights(
  skin: V4SkinSpec,
  morphCount: number,
  values: V4FaceValues | null | undefined,
  options: { valueScale?: V4FaceValueScale; weightMode?: V4FaceWeightMode } = {},
): Float32Array {
  const valueScale = options.valueScale ?? 'slider100';
  const weightMode = options.weightMode ?? 'native';
  const weights = new Float32Array(Math.max(0, morphCount));
  const provided = parseFaceInput(skin, values, valueScale);
  const keys = skin?.deformKeys ?? [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const tp = Number(k.keyTimePoint);
    if (!Number.isFinite(tp) || tp < 1 || tp >= weights.length) continue;
    if (k.keyMin == null || k.keyMax == null) continue; // body controls: weight/build/height/age
    const min = Number(k.keyMin);
    const max = Number(k.keyMax);
    if (!Number.isFinite(min) || !Number.isFinite(max)) continue;
    const raw = provided.has(i) ? provided.get(i)! : (valueScale === 'unit' ? 0.5 : 50);
    let s = valueScale === 'unit' ? raw : raw / 100;
    if (!Number.isFinite(s)) continue;
    s = Math.min(1, Math.max(0, s));
    const weight = weightMode === 'centered' ? (s - 0.5) * (max - min) : (min + (max - min) * s);
    if (Number.isFinite(weight)) weights[tp] = weight;
  }
  return weights;
}

// ─────────────────────────────────────────────────────────────────────────────
// Three helpers
// ─────────────────────────────────────────────────────────────────────────────

interface ParsedBinary {
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  morphDeltas: Float32Array[];
  submeshes: Array<{ start: number; count: number; material: number }>;
  vertexCount: number;
  morphCount: number;
}

function parseCw3m(buffer: ArrayBuffer, id: string): ParsedBinary {
  const bytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  const magic = String.fromCharCode(...bytes);
  if (magic !== 'CW3M') throw new Error(`[CharacterV4] ${id}: CW3M magic mismatch (got "${magic}")`);
  const view = new DataView(buffer);
  const version = view.getUint32(4, true);
  if (version !== 3) throw new Error(`[CharacterV4] ${id}: unsupported CW3M version ${version}`);
  const vertexCount = view.getUint32(8, true);
  const indexCount = view.getUint32(12, true);
  const submeshCount = view.getUint32(16, true);
  const morphCount = view.getUint32(20, true);
  let offset = 28; // magic + version + 5 uint32 (last field reserved)
  const align4 = () => { offset = (offset + 3) & ~3; };
  const take = (byteLength: number): ArrayBuffer => {
    align4();
    if (offset + byteLength > buffer.byteLength) throw new Error(`[CharacterV4] ${id}: truncated CW3M buffer`);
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
  align4();
  for (let i = 0; i < submeshCount; i++) {
    submeshes.push({
      start: view.getUint32(offset, true),
      count: view.getUint32(offset + 4, true),
      material: view.getUint32(offset + 8, true),
    });
    offset += 12;
  }
  align4();
  const morphDeltas: Float32Array[] = [];
  for (let m = 0; m < morphCount; m++) morphDeltas.push(new Float32Array(take(vertexCount * 12)));
  if (vertexCount === 0 || indexCount === 0) throw new Error(`[CharacterV4] ${id}: empty CW3M mesh`);

  const geometry = new THREE.BufferGeometry();
  geometry.name = id;
  geometry.setAttribute('position', new THREE.BufferAttribute(basePositions.slice(), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(baseNormals.slice(), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs.slice(), 2));
  geometry.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
  geometry.boundingBox = new THREE.Box3().setFromArray(basePositions);
  geometry.boundingSphere = new THREE.Sphere();
  geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
  if (morphCount > 0) {
    geometry.morphAttributes.position = morphDeltas.map((d) => new THREE.BufferAttribute(d, 3));
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.normal = undefined as unknown as THREE.BufferAttribute[];
    delete geometry.morphAttributes.normal;
  }
  return { geometry, basePositions, morphDeltas, submeshes, vertexCount, morphCount };
}

function materialSupportsMorphs(mat: THREE.Material): boolean {
  const anyMat = mat as any;
  if (anyMat.isMeshStandardMaterial || anyMat.isMeshPhysicalMaterial || anyMat.isMeshLambertMaterial
    || anyMat.isMeshPhongMaterial || anyMat.isMeshBasicMaterial || anyMat.isMeshToonMaterial
    || anyMat.isMeshMatcapMaterial || anyMat.isMeshNormalMaterial) return true;
  if (anyMat.isShaderMaterial) return /morph_pars_vertex|morphTarget|morph_vertex/.test(String(anyMat.vertexShader ?? ''));
  return false;
}

function fallbackMaterialColor(def: V4MaterialDefInModel): number {
  const n = String(def.name ?? '').toLowerCase();
  if (/lash|brow|hair|beard/.test(n)) return 0x4b3325;
  if (/eye/.test(n)) return 0xded9d0;
  if (/mouth|lip|teeth|tongue/.test(n)) return 0xa35f58;
  if (/underwear/.test(n)) return 0xc9c1b3;
  if (/head|body|skin/.test(n)) return 0xe6bea0;
  return 0x8b96a4;
}

// ─────────────────────────────────────────────────────────────────────────────
// CharacterV4
// ─────────────────────────────────────────────────────────────────────────────

export class CharacterV4 {
  /** Add this Group to the stage scene. Identity transform, native bind A-pose. */
  readonly root = new THREE.Group();
  /** Alias of `root` (v3 callers use `ch.object`). */
  get object(): THREE.Group { return this.root; }

  readonly parts: {
    skinBody: THREE.Group;
    skinHands: THREE.Group;
    skinFeet: THREE.Group;
    head: THREE.Group;
    hair: THREE.Group;
    beard: THREE.Group;
    eyebrow: THREE.Group;
    equipment: Record<V4ArmorSlot, THREE.Group>;
  };

  /** Human-readable diagnostics accumulated since construction. */
  readonly notices: string[] = [];

  private readonly opts: CharacterV4Options;
  private provider: V4MaterialProvider | undefined;
  private baseUrl: string;
  private specUrl: string;

  private models!: V4ModelsManifest;
  private catalog!: V4Catalog;
  private spec!: V4FacegenData;
  private dataLoaded = false;
  private initialized = false;

  private gender: V4Gender = 'female';
  private slim = false;
  private outfit: V4RequiredOutfit = { head: null, cape: null, body: null, hands: null, legs: null };
  private look: { hair: string | null; beard: string | null; eyebrow: string | null } & Partial<V4Appearance> = {
    hair: null, beard: null, eyebrow: null,
  };
  private faceValues: V4FaceValues | null = null;
  private faceCode: string | null = null;
  private valueScale: V4FaceValueScale;
  private weightMode: V4FaceWeightMode;
  private requestedMorphMode: V4MorphMode;
  private resolvedMorphMode: 'cpu' | 'gpu' = 'cpu';
  private headWeights: Float32Array<ArrayBufferLike> = new Float32Array(101);

  private built = new Map<THREE.Group, BuiltModel>();
  private layerToken: Record<string, number> = {};
  private noticesSet = new Set<string>();
  private colorQueue: Promise<void> = Promise.resolve();

  private characterName = '';

  constructor(options: CharacterV4Options = {}) {
    this.opts = options;
    this.provider = options.materials ?? options.materialLibrary;
    const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    this.baseUrl = options.baseUrl ?? `${envBase}assets/v4/`;
    if (!this.baseUrl.endsWith('/')) this.baseUrl += '/';
    const loc = (globalThis as unknown as { location?: { href?: string } }).location?.href ?? 'http://localhost/';
    this.specUrl = options.specUrl ?? new URL('../../research/facegen/spec.json', new URL(this.baseUrl, loc)).toString();
    this.gender = options.gender ?? 'female';
    this.slim = options.slim ?? false;
    this.valueScale = options.faceValueScale ?? 'slider100';
    this.weightMode = options.faceWeightMode ?? 'native';
    this.requestedMorphMode = options.morphMode ?? 'auto';
    this.faceValues = options.faceValues ?? null;

    this.root.name = 'CharacterV4';
    this.parts = {
      skinBody: this.makeGroup('skin.body'),
      skinHands: this.makeGroup('skin.hands'),
      skinFeet: this.makeGroup('skin.feet'),
      head: this.makeGroup('head'),
      hair: this.makeGroup('hair'),
      beard: this.makeGroup('beard'),
      eyebrow: this.makeGroup('eyebrow'),
      equipment: {
        head: this.makeGroup('equipment.head'),
        cape: this.makeGroup('equipment.cape'),
        body: this.makeGroup('equipment.body'),
        hands: this.makeGroup('equipment.hands'),
        legs: this.makeGroup('equipment.legs'),
      },
    };
    this.root.add(this.parts.skinBody, this.parts.skinHands, this.parts.skinFeet, this.parts.head,
      this.parts.hair, this.parts.beard, this.parts.eyebrow,
      ...V4_ARMOR_SLOTS.map((s) => this.parts.equipment[s]));
  }

  // ── small utilities ───────────────────────────────────────────────────────

  private makeGroup(name: string): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    return g;
  }

  private warn(message: string, onceKey?: string): void {
    if (onceKey) {
      if (this.noticesSet.has(onceKey)) return;
      this.noticesSet.add(onceKey);
    }
    this.notices.push(message);
    this.opts.onWarn?.(message);
  }

  private joinUrl(url: string): string {
    if (/^(https?:|file:|data:|blob:)/.test(url) || url.startsWith('/')) return url;
    return this.baseUrl + url;
  }

  private async fetchJson(url: string): Promise<any> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`[CharacterV4] HTTP ${res.status} loading ${url}`);
    return res.json();
  }

  private layerKeyFor(slot: V4ArmorSlot): LayerKey { return `equip.${slot}` as LayerKey; }
  private groupFor(key: LayerKey): THREE.Group {
    if (key === 'skinBody') return this.parts.skinBody;
    if (key === 'skinHands') return this.parts.skinHands;
    if (key === 'skinFeet') return this.parts.skinFeet;
    if (key === 'head') return this.parts.head;
    if (key === 'hair') return this.parts.hair;
    if (key === 'beard') return this.parts.beard;
    if (key === 'eyebrow') return this.parts.eyebrow;
    return this.parts.equipment[key.slice(6) as V4ArmorSlot];
  }

  private bump(key: LayerKey): number {
    this.layerToken[key] = (this.layerToken[key] ?? 0) + 1;
    return this.layerToken[key];
  }
  private isCurrent(key: LayerKey, token: number): boolean { return this.layerToken[key] === token; }

  private disposeBuilt(b: BuiltModel): void {
    for (const mesh of b.meshes) {
      if (mesh.geometry !== b.geometry) mesh.geometry.dispose();
    }
    b.geometry.dispose();
    if (b.ownsMaterials) for (const m of b.materials) m.dispose();
  }

  /**
   * One draw-range view per submesh, sharing the master geometry's attribute
   * buffers (so CPU morph baking / GPU attribute uploads are not duplicated).
   * three r187 has no per-Mesh drawRange; it lives on BufferGeometry.
   */
  private makeSubmeshGeometry(master: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = master.name;
    for (const attr of ['position', 'normal', 'uv'] as const) {
      const a = master.getAttribute(attr);
      if (a) g.setAttribute(attr, a);
    }
    if (master.index) g.setIndex(master.index);
    if (master.morphAttributes.position) g.morphAttributes.position = master.morphAttributes.position;
    g.morphTargetsRelative = master.morphTargetsRelative;
    if (master.boundingBox) g.boundingBox = master.boundingBox.clone();
    if (master.boundingSphere) g.boundingSphere = master.boundingSphere.clone();
    g.drawRange = { start, count };
    return g;
  }

  private commitLayer(key: LayerKey, token: number, built: BuiltModel | null): boolean {
    if (!this.isCurrent(key, token)) {
      if (built) this.disposeBuilt(built);
      return false;
    }
    const group = this.groupFor(key);
    const old = this.built.get(group);
    for (const child of [...group.children]) group.remove(child);
    if (old) {
      for (const mesh of old.meshes) this.root.remove(mesh); // not attached directly; harmless
      this.disposeBuilt(old);
      this.built.delete(group);
    }
    if (built) {
      for (const mesh of built.meshes) group.add(mesh);
      this.built.set(group, built);
    }
    return true;
  }

  private makeFallbackMaterials(def: V4ModelRecord): THREE.Material[] {
    return (def.materials ?? []).map((m) => {
      const mat = new THREE.MeshStandardMaterial({
        name: `V4Preview:${m.name ?? def.key ?? def.file}`,
        color: fallbackMaterialColor(m),
        roughness: 0.62,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const at = Number(m.alphaTest ?? 0);
      if (at > 0) mat.alphaTest = at;
      return mat;
    });
  }

  private async buildModel(modelId: string): Promise<BuiltModel> {
    const def = this.models.models[modelId];
    if (!def) throw new Error(`[CharacterV4] model "${modelId}" is not in models.json`);
    if (!def.file) throw new Error(`[CharacterV4] model "${modelId}" has no binary file`);
    if (!this.dataLoaded) throw new Error('[CharacterV4] call init() first');
    const buffer = await this.fetchBuffer(this.joinUrl(def.file), modelId);
    const parsed = parseCw3m(buffer, modelId);
    const ownsMaterials = !this.provider;
    let materials: THREE.Material[];
    if (this.provider) {
      materials = await this.provider.createModelMaterials(modelId, def);
    } else {
      materials = this.makeFallbackMaterials(def);
    }
    const materialNames: string[] = [];
    const meshes: THREE.Mesh[] = [];
    for (let i = 0; i < parsed.submeshes.length; i++) {
      const sub = parsed.submeshes[i];
      const mat = materials[sub.material] ?? materials[i];
      const matName = String(def.submeshes?.[i]?.effectiveMaterial ?? def.materials?.[sub.material]?.name ?? `material${sub.material}`);
      materialNames.push(matName);
      if (!mat) {
        this.warn(`[CharacterV4] ${modelId}: no material at index ${sub.material} for submesh ${i}; submesh skipped`);
        continue;
      }
      const mesh = new THREE.Mesh(this.makeSubmeshGeometry(parsed.geometry, sub.start, sub.count), mat);
      mesh.name = `${modelId}#${i}:${matName}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData = { ...(mesh.userData ?? {}), v4Model: modelId, submesh: i, materialName: matName };
      // Mesh.updateMorphTargets() has just created these arrays for the 101-channel head.
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0);
      meshes.push(mesh);
    }
    return {
      id: modelId, def, geometry: parsed.geometry, meshes, materials, ownsMaterials,
      basePositions: parsed.basePositions, morphDeltas: parsed.morphDeltas, materialNames,
    };
  }

  private async fetchBuffer(url: string, modelId: string): Promise<ArrayBuffer> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`[CharacterV4] HTTP ${res.status} loading ${modelId} binary (${url})`);
    return res.arrayBuffer();
  }

  private async buildModelSafe(modelId: string | null): Promise<BuiltModel | null> {
    if (!modelId) return null;
    try {
      return await this.buildModel(modelId);
    } catch (err) {
      this.warn(`[CharacterV4] failed to build ${modelId}: ${warnString(err)}`, `build:${modelId}`);
      return null;
    }
  }

  // ── data loading / init ───────────────────────────────────────────────────

  /** Loads catalogs and builds the initial character. Safe to await multiple times. */
  async init(): Promise<this> {
    if (this.initialized) return this;
    const [catalog, models, spec] = await Promise.all([
      this.opts.catalog ? Promise.resolve(this.opts.catalog) : this.fetchJson(this.joinUrl('catalog.json')),
      this.opts.models ? Promise.resolve(this.opts.models) : this.fetchJson(this.joinUrl('models.json')),
      this.opts.spec ? Promise.resolve(this.opts.spec) : this.fetchJson(this.specUrl),
    ]);
    this.catalog = catalog;
    this.models = models;
    this.spec = spec;
    if (!models?.models) throw new Error('[CharacterV4] models.json has no `models` map');
    if (!spec?.skins) throw new Error('[CharacterV4] facegen spec has no `skins` map');
    this.dataLoaded = true;

    this.gender = this.opts.gender ?? 'female';
    this.slim = this.opts.slim ?? false;
    this.outfit = { head: null, cape: null, body: null, hands: null, legs: null, ...(this.opts.outfit ?? {}) };
    this.faceValues = this.opts.faceValues ?? null;
    if (this.opts.appearance) this.look = { ...this.look, ...this.opts.appearance };
    this.look.hair = this.opts.hair !== undefined ? this.normalizePick(this.opts.hair, 'hair') : this.defaultHair(this.gender);
    this.look.beard = this.opts.beard !== undefined ? this.normalizePick(this.opts.beard, 'beard') : null;
    this.look.eyebrow = this.opts.eyebrow !== undefined ? this.normalizePick(this.opts.eyebrow, 'eyebrow') : this.defaultEyebrow(this.gender);

    this.recomputeMorphWeights();
    await Promise.all([
      this.rebuildSkin(),
      this.rebuildHead(),
      this.rebuildHair(),
      this.rebuildBeard(),
      this.rebuildEyebrow(),
      ...V4_ARMOR_SLOTS.map((s) => this.rebuildEquipment(s)),
    ]);
    this.applyMask();
    this.applyFaceValuesToHead();
    this.flushAppearanceColors();
    this.initialized = true;
    this.root.userData.characterName = this.characterName;
    return this;
  }

  // ── lookup helpers ────────────────────────────────────────────────────────

  private lookupSkinSpec(): V4SkinSpec | null {
    const keys = FALLBACK_SPEC_KEYS[this.gender];
    for (const k of keys) {
      if (this.spec?.skins?.[k]) return this.spec.skins[k];
    }
    return null;
  }

  private defaultHair(gender: V4Gender): string | null {
    const skin = this.spec?.skins?.[SOURCE_SPEC_KEYS[gender]];
    for (const h of skin?.hairMeshes ?? []) {
      if (h && h.name && this.models?.models?.[h.name]) return h.name;
    }
    return null;
  }

  private defaultEyebrow(gender: V4Gender): string | null {
    const skin = this.spec?.skins?.[SOURCE_SPEC_KEYS[gender]];
    for (const h of skin?.eyebrowMeshes ?? []) {
      if (h && h.name && this.models?.models?.[h.name]) return h.name;
    }
    return null;
  }

  /** null/empty → null; a model id missing from models.json → warn and return null. */
  private normalizePick(value: string | null | undefined, kind: 'hair' | 'beard' | 'eyebrow'): string | null {
    if (value == null || value === '' || value === 'none' || value === 'bald') return null;
    if (this.models?.models?.[value]) return value;
    this.warn(`[CharacterV4] ${kind} model "${value}" is not in models.json — ignoring`, `pick:${kind}:${value}`);
    return null;
  }

  private findArmor(id: string | null | undefined): V4ArmorRecord | null {
    if (!id) return null;
    const list = this.catalog?.armor ?? [];
    return list.find((a) => a.id === id) ?? null;
  }

  private getMask(): V4SkinMask {
    return computeSkinMask(this.catalog, this.outfit, (id) => this.findArmor(id));
  }

  private getCurrentHairEntry(): V4SkinEntry | null {
    const skin = this.getSkinSpec();
    const cur = this.look.hair;
    if (!cur) return null;
    return (skin?.hairMeshes ?? []).find((h) => h?.name === cur) ?? null;
  }

  private getCurrentBeardEntry(): V4SkinEntry | null {
    const skin = this.getSkinSpec();
    const cur = this.look.beard;
    if (!cur) return null;
    return (skin?.beardMeshes ?? []).find((h) => h?.name === cur) ?? null;
  }

  /**
   * Equipment.HairCoverType: the head slot decides; if there is no head item
   * AND no body item, native falls back to Type4; any body item or no cover
   * attribute means none. TypeN substitutes the hair entry's `cover_typeN`
   * variant; `all` removes hair entirely. Without a variant we keep the hair
   * (conservative) rather than silently hiding a valid style.
   */
  private resolveHairModel(): string | null {
    const cur = this.look.hair;
    if (!cur) return null;
    const headRec = this.findArmor(this.outfit.head);
    const bodyRec = this.findArmor(this.outfit.body);
    let cover = String(getArmorAttr(headRec, 'hair_cover_type') ?? '').toLowerCase();
    if (!headRec) cover = bodyRec ? 'none' : (bodyRec === null ? 'type4' : 'none');
    if (cover === 'all') return null;
    const m = /^type([1-4])$/.exec(cover);
    if (!m) return cur;
    const alt = this.getCurrentHairEntry()?.attrs?.[`cover_type${m[1]}`];
    if (alt && this.models.models[alt]) return alt;
    return cur;
  }

  private resolveBeardModel(): string | null {
    const cur = this.look.beard;
    if (!cur) return null;
    const headRec = this.findArmor(this.outfit.head);
    const cover = String(getArmorAttr(headRec, 'beard_cover_type') ?? '').toLowerCase();
    if (cover === 'all') return null;
    const m = /^type([1-4])$/.exec(cover);
    if (!m) return cur;
    const alt = this.getCurrentBeardEntry()?.attrs?.[`cover_type${m[1]}`];
    if (alt && this.models.models[alt]) return alt;
    return cur;
  }

  // ── layer rebuilds ────────────────────────────────────────────────────────

  private async rebuildSkin(): Promise<void> {
    const key: LayerKey = 'skinBody';
    void key;
    const g = this.gender;
    const bTok = this.bump('skinBody');
    const hTok = this.bump('skinHands');
    const fTok = this.bump('skinFeet');
    const [body, hands, feet] = await Promise.all([
      this.buildModelSafe(`body_${g}_a`),
      this.buildModelSafe(`hands_${g}_a`),
      this.buildModelSafe(`feet_${g}_a`),
    ]);
    this.commitLayer('skinBody', bTok, body);
    this.commitLayer('skinHands', hTok, hands);
    this.commitLayer('skinFeet', fTok, feet);
    this.applyMask();
  }

  private async rebuildHead(): Promise<void> {
    const token = this.bump('head');
    const id = this.gender === 'female' ? 'head_xxfemale_a' : 'head_male_a';
    const built = await this.buildModelSafe(id);
    if (built) {
      for (const mesh of built.meshes) {
        const mn = String(mesh.userData.materialName ?? '').toLowerCase();
        let part: 'headSkin' | 'eyes' | 'mouth' | 'eyelashes' = 'headSkin';
        if (mn.includes('lash')) part = 'eyelashes';
        else if (mn.includes('eye')) part = 'eyes';
        else if (mn.includes('mouth') || mn.includes('teeth') || mn.includes('tongue')) part = 'mouth';
        mesh.userData.headPart = part;
      }
    }
    const committed = this.commitLayer('head', token, built);
    if (!committed || !built) return;
    // decide morph implementation for the newly committed head
    if (this.requestedMorphMode === 'cpu' || this.requestedMorphMode === 'gpu') {
      this.resolvedMorphMode = this.requestedMorphMode;
    } else {
      const headMats = built.meshes.map((m) => m.material as THREE.Material);
      this.resolvedMorphMode = headMats.length > 0 && headMats.every(materialSupportsMorphs) ? 'gpu' : 'cpu';
    }
    if (this.resolvedMorphMode === 'cpu') {
      for (const mesh of built.meshes) if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0);
      this.bakeMorphPositions();
    } else {
      this.pushMorphInfluences();
    }
  }

  private async rebuildHair(): Promise<void> {
    const token = this.bump('hair');
    const id = this.resolveHairModel();
    const built = id ? await this.buildModelSafe(id) : null;
    this.commitLayer('hair', token, built);
  }

  private async rebuildBeard(): Promise<void> {
    const token = this.bump('beard');
    const id = this.resolveBeardModel();
    const built = id ? await this.buildModelSafe(id) : null;
    this.commitLayer('beard', token, built);
  }

  private async rebuildEyebrow(): Promise<void> {
    const token = this.bump('eyebrow');
    const id = this.look.eyebrow;
    const built = id ? await this.buildModelSafe(id) : null;
    this.commitLayer('eyebrow', token, built);
  }

  private async rebuildEquipment(slot: V4ArmorSlot): Promise<void> {
    const key = this.layerKeyFor(slot);
    const token = this.bump(key);
    const record = this.findArmor(this.outfit[slot]);
    let built: BuiltModel | null = null;
    if (record) {
      const picked = pickArmorVariantId(this.models.models, record, this.gender, this.slim);
      if (picked.modelId) {
        built = await this.buildModelSafe(picked.modelId);
      } else {
        this.warn(`[CharacterV4] outfit.${slot}: "${this.outfit[slot]}" → no model among [${picked.candidates.join(', ')}]`);
      }
    } else if (this.outfit[slot]) {
      // allow a raw model id as a convenience (e.g. test-only pieces)
      const raw = this.models.models[this.outfit[slot] as string];
      if (raw) built = await this.buildModelSafe(this.outfit[slot] as string);
      else this.warn(`[CharacterV4] outfit.${slot}: unknown armour/item id "${this.outfit[slot]}"`);
    }
    const committed = this.commitLayer(key, token, built);
    if (committed) this.applyMask();
  }

  // ── visibility / masking ──────────────────────────────────────────────────

  private applyMask(): void {
    if (!this.parts) return;
    const mask = this.getMask();
    this.parts.skinBody.visible = mask.body;
    this.parts.skinHands.visible = mask.hands;
    this.parts.skinFeet.visible = mask.legs;
    this.parts.head.visible = mask.head;
    this.parts.hair.visible = mask.head;
    this.parts.beard.visible = mask.head;
    this.parts.eyebrow.visible = mask.head;
  }

  // ── face morphs ───────────────────────────────────────────────────────────

  private recomputeMorphWeights(): void {
    const skin = this.getSkinSpec();
    const def = this.models?.models?.[this.gender === 'female' ? 'head_xxfemale_a' : 'head_male_a'];
    const morphCount = Math.max(def?.morphs?.length ?? def?.morphCount ?? 101, 101);
    if (!skin) {
      this.headWeights = new Float32Array(morphCount);
      return;
    }
    this.headWeights = resolveFaceMorphWeights(skin, morphCount, this.faceValues, {
      valueScale: this.valueScale,
      weightMode: this.weightMode,
    });
  }

  private applyFaceValuesToHead(): void {
    if (this.resolvedMorphMode === 'cpu') this.bakeMorphPositions();
    else this.pushMorphInfluences();
  }

  private bakeMorphPositions(): void {
    const head = this.built.get(this.parts.head);
    if (!head || head.morphDeltas.length === 0) return;
    const pos = head.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    arr.set(head.basePositions);
    const weights = this.headWeights;
    const n = arr.length;
    const count = Math.min(weights.length, head.morphDeltas.length);
    for (let m = 1; m < count; m++) {
      const w = weights[m];
      if (!w) continue;
      const d = head.morphDeltas[m];
      for (let i = 0; i < n; i++) arr[i] += d[i] * w;
    }
    pos.needsUpdate = true;
    head.geometry.computeVertexNormals();
    const normal = head.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (normal) normal.needsUpdate = true;
    head.geometry.computeBoundingSphere();
    for (const mesh of head.meshes) mesh.geometry.boundingSphere = head.geometry.boundingSphere;
  }

  private pushMorphInfluences(): void {
    const head = this.built.get(this.parts.head);
    if (!head) return;
    const geomMorphCount = head.geometry.morphAttributes.position?.length ?? 0;
    if (geomMorphCount === 0) return;
    for (const mesh of head.meshes) {
      let infl = mesh.morphTargetInfluences;
      if (!infl) {
        infl = new Array(geomMorphCount).fill(0);
        mesh.morphTargetInfluences = infl;
      }
      for (let i = 0; i < infl.length; i++) infl[i] = this.headWeights[i] ?? 0;
    }
  }

  // ── appearance colours ────────────────────────────────────────────────────

  private flushAppearanceColors(): void {
    const provider = this.provider;
    if (!provider?.updateAppearance) return;
    const patch: Partial<V4Appearance> = {};
    let hasAny = false;
    for (const k of V4_APPEARANCE_KEYS) {
      const v = (this.look as Record<string, unknown>)[k];
      if (v !== undefined) { (patch as Record<string, unknown>)[k] = v; hasAny = true; }
    }
    if (!hasAny) return;
    this.colorQueue = this.colorQueue.then(async () => {
      try {
        await provider.updateAppearance?.(patch);
      } catch (err) {
        this.warn(`[CharacterV4] material appearance update failed: ${warnString(err)}`, 'appearance');
      }
    });
  }

  // ── public state / API ────────────────────────────────────────────────────

  /** Current character display name (stored on root.userData.characterName). */
  getName(): string { return this.characterName; }
  setName(name: string): void {
    this.characterName = String(name ?? '');
    this.root.userData.characterName = this.characterName;
  }

  getGender(): V4Gender { return this.gender; }
  isSlim(): boolean { return this.slim; }
  getOutfit(): V4RequiredOutfit { return { ...this.outfit }; }
  getAppearance(): Readonly<typeof this.look> { return { ...this.look }; }
  getSkinMask(): V4SkinMask { return this.getMask(); }
  getResolvedMorphMode(): 'cpu' | 'gpu' { return this.resolvedMorphMode; }
  getFaceCode(): string | null { return this.faceCode; }
  getSkinSpec(): V4SkinSpec | null { return this.lookupSkinSpec(); }
  getDeformKeys(): V4DeformKey[] { return [...(this.getSkinSpec()?.deformKeys ?? [])]; }
  getMorphNames(): string[] {
    const def = this.models?.models?.[this.gender === 'female' ? 'head_xxfemale_a' : 'head_male_a'];
    return [...(def?.morphs ?? [])];
  }
  /** Copy of the 101 channel influences actually computed for the current face. */
  getMorphWeights(): Float32Array { return this.headWeights.slice(); }
  /** Names of all currently displayed models (for diagnostics/UI). */
  getResolvedModels(): Record<string, string | string[] | null> {
    const names = (key: LayerKey): string | null => this.built.get(this.groupFor(key))?.id ?? null;
    const head = this.built.get(this.parts.head);
    return {
      head: head?.id ?? null,
      headSubmeshes: head?.materialNames ?? [],
      body: names('skinBody'),
      hands: names('skinHands'),
      feet: names('skinFeet'),
      hair: names('hair'),
      beard: names('beard'),
      eyebrow: names('eyebrow'),
      headArmor: names('equip.head'),
      cape: names('equip.cape'),
      bodyArmor: names('equip.body'),
      handsArmor: names('equip.hands'),
      legsArmor: names('equip.legs'),
    };
  }

  /** Per-frame hook (kept for a uniform stage loop). Offline assembly needs no ticking. */
  update(_deltaSeconds: number): void { /* nothing to simulate: static native bind pose */ }

  /**
   * Replace the 5-slot outfit. Missing slots become empty (unequipped).
   * Values are catalog item ids (e.g. `sturgia_cavalry_armor`, `fine_southern_dress`)
   * or, as a convenience, raw V4 model ids present in models.json.
   */
  async setOutfit(outfit: V4Outfit): Promise<void> {
    this.outfit = { head: null, cape: null, body: null, hands: null, legs: null, ...outfit };
    await this.refreshOutfitDependent();
  }

  /** Merge a partial patch into the current outfit. */
  async updateOutfit(patch: V4Outfit): Promise<void> {
    await this.setOutfit({ ...this.outfit, ...patch });
  }

  private async refreshOutfitDependent(): Promise<void> {
    await Promise.all([
      ...V4_ARMOR_SLOTS.map((s) => this.rebuildEquipment(s)),
      this.rebuildHair(),
      this.rebuildBeard(),
    ]);
    this.applyMask();
  }

  async setOutfitSlot(slot: V4ArmorSlot, id: string | null): Promise<void> {
    await this.updateOutfit({ [slot]: id } as V4Outfit);
  }

  /**
   * Change gender. Hair/eyebrow are reset to that gender's defaults and beard
   * to clean-shaven (call setAppearance afterwards to choose explicit styles).
   */
  async setGender(gender: V4Gender): Promise<void> {
    if (gender !== 'female' && gender !== 'male') return;
    if (gender === this.gender) return;
    this.gender = gender;
    this.look.hair = this.defaultHair(gender);
    this.look.beard = null;
    this.look.eyebrow = this.defaultEyebrow(gender);
    this.recomputeMorphWeights();
    await Promise.all([
      this.rebuildSkin(),
      this.rebuildHead(),
      this.rebuildHair(),
      this.rebuildBeard(),
      this.rebuildEyebrow(),
      ...V4_ARMOR_SLOTS.map((s) => this.rebuildEquipment(s)),
    ]);
    this.applyMask();
  }

  /** Toggle slim body build (`_slim` / `_converted_slim` armour variants). */
  async setSlim(slim: boolean): Promise<void> {
    if (this.slim === !!slim) return;
    this.slim = !!slim;
    await Promise.all(V4_ARMOR_SLOTS.map((s) => this.rebuildEquipment(s)));
    this.applyMask();
  }
  async setBodyBuild(build: { slim?: boolean }): Promise<void> {
    if (build && build.slim !== undefined) await this.setSlim(build.slim);
  }

  /**
   * Update appearance. Discrete picks (`hair` / `beard` / `eyebrow`: model id or null)
   * rebuild the corresponding layer; colour/tint keys (skinHex, hairHex, eyeHex,
   * eyebrowHex, beardHex, lipHex, oldness, …) are forwarded to the material
   * provider's `updateAppearance(patch)`.
   */
  async setAppearance(patch: V4CharacterAppearance): Promise<void> {
    if (!patch || typeof patch !== 'object') return;
    const hairChanged = Object.prototype.hasOwnProperty.call(patch, 'hair');
    const beardChanged = Object.prototype.hasOwnProperty.call(patch, 'beard');
    const eyebrowChanged = Object.prototype.hasOwnProperty.call(patch, 'eyebrow');
    if (hairChanged) {
      const v = patch.hair;
      if (v === null) this.look.hair = null;
      else if (typeof v === 'string' && this.models?.models?.[v]) this.look.hair = v;
      else if (typeof v === 'string') this.warn(`[CharacterV4] hair model "${v}" is not in models.json — ignoring`, `pick:hair:${v}`);
    }
    if (beardChanged) {
      const v = patch.beard;
      if (v === null) this.look.beard = null;
      else if (typeof v === 'string' && this.models?.models?.[v]) this.look.beard = v;
      else if (typeof v === 'string') this.warn(`[CharacterV4] beard model "${v}" is not in models.json — ignoring`, `pick:beard:${v}`);
    }
    if (eyebrowChanged) {
      const v = patch.eyebrow;
      if (v === null) this.look.eyebrow = null;
      else if (typeof v === 'string' && this.models?.models?.[v]) this.look.eyebrow = v;
      else if (typeof v === 'string') this.warn(`[CharacterV4] eyebrow model "${v}" is not in models.json — ignoring`, `pick:eyebrow:${v}`);
    }
    for (const k of V4_APPEARANCE_KEYS) {
      const v = (patch as Record<string, unknown>)[k];
      if (v !== undefined) (this.look as Record<string, unknown>)[k] = v;
    }
    this.flushAppearanceColors();
    const jobs: Promise<void>[] = [];
    if (hairChanged) jobs.push(this.rebuildHair());
    if (beardChanged) jobs.push(this.rebuildBeard());
    if (eyebrowChanged) jobs.push(this.rebuildEyebrow());
    if (jobs.length) { await Promise.all(jobs); this.applyMask(); }
  }

  /**
   * Drive the 101 face morph channels from deform-key slider values.
   * - `number[]`: indexed by `skin.deformKeys[].slot` (63 entries; missing entries = default).
   * - record: `{ face_width: 36, eye_size: 72, … }` keyed by deform-key id, numeric slot keys,
   *   or `{ bySlot, byId, byTimePoint }`.
   * Defaults are 50 (0–100 scale, default) / 0.5 (`faceValueScale:'unit'`).
   * Values are clamped to their 0–100 range. See resolveFaceMorphWeights() for the formula.
   */
  setFaceValues(values: V4FaceValues | null | undefined): void {
    this.faceValues = values ?? null;
    this.recomputeMorphWeights();
    if (this.initialized) this.applyFaceValuesToHead();
  }

  /** Alias used by some callers. */
  setFaceFromValues(values: V4FaceValues | null | undefined): void { this.setFaceValues(values); }

  /**
   * Accepts a Bannerlord 128-hex BodyProperties face code for bookkeeping.
   * IMPORTANT: a face code cannot be decoded into the 54 face sliders / 101
   * morph channels statically — the remaining 512-bit mapping lives in
   * TaleWorlds.Native.dll (see research/facegen/REPORT.md). Supply the
   * finalized morph values as the second argument (or `{ code, values }`) to
   * apply a face; otherwise morphs stay untouched and a notice is emitted.
   */
  setFaceFromCode(input: string | V4FaceCodeInput | null | undefined, values?: V4FaceValues): V4FaceCodeResult {
    let text = '';
    let vals = values;
    if (typeof input === 'string') text = input;
    else if (input && typeof input === 'object') {
      text = String(input.code ?? '');
      vals = input.values ?? input.faceValues ?? values;
    }
    let code: string | null = null;
    const attr = /key\s*=\s*["']([0-9A-Fa-f]{128})["']/.exec(text);
    if (attr) code = attr[1];
    else {
      const bare = /(?:^|[^0-9A-Fa-f])([0-9A-Fa-f]{128})(?:$|[^0-9A-Fa-f])/.exec(text);
      if (bare) code = bare[1];
    }
    this.faceCode = code;
    this.root.userData.faceCode = code;
    let applied = false;
    if (vals !== undefined) {
      this.setFaceValues(vals);
      applied = true;
    }
    if (!applied) {
      this.warn(
        '[CharacterV4] face code stored, but Bannerlord 1.5.7 face codes cannot be decoded to morph sliders in JS; call setFaceValues()/setFaceFromCode(code, values) with the finalized face values.',
        'facecode',
      );
    } else if (!code) {
      this.warn('[CharacterV4] setFaceFromCode: no 128-hex face code found in input (morph values were still applied).');
    }
    return {
      code,
      appliedMorphs: applied,
      reason: applied ? (code ? undefined : 'no 128-hex face code found; values applied anyway') : 'face code contains no morph slider values',
    };
  }

  /** Releases GPU geometry owned by this instance (library materials stay alive). */
  dispose(): void {
    for (const group of this.built.keys()) {
      for (const child of [...group.children]) group.remove(child);
    }
    for (const b of this.built.values()) this.disposeBuilt(b);
    this.built.clear();
    for (const child of [...this.root.children]) this.root.remove(child);
    if (this.root.parent) this.root.parent.remove(this.root);
    this.initialized = false;
    this.dataLoaded = false;
  }
}
