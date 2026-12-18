// Calradia Wardrobe — production v4 material library (Three.js r187, WebGL2).
//
// Turns the material definitions in `public/assets/v4/models.json` (Bannerlord 1.5.7 tpac
// materials: shader name, raw slot maps, alphaTest, flags, extra coefficients) into the custom
// CW_* ShaderMaterials from `src/render/materials.ts`, loading converted textures through
// `public/assets/v4/textures_v4.json` → `/assets/v4/tex/<stem>.webp`.
//
// Reference shaders (Bannerlord 1.5.7 `Shaders/Sources`): faceshader_high.rs + face.rsh,
// eyeshader.rs + eye.rsh, hair_shader_aniso.rs + hair_functions.rsh, standart.rsh / pbr_metallic.rs
// + shared_pixel_functions.rsh. Research notes and visual evidence: research/render/REPORT.md,
// research/render/INTEGRATION.md, research/render/PRODUCTION_V4.md.
//
// ── Public API ──────────────────────────────────────────────────────────────────────────────
//   import { V4MaterialLibrary } from './pbrMaterials';
//
//   const lib = new V4MaterialLibrary({ appearance: { skinHex, hairHex, eyeHex, lipHex, ... } });
//   await lib.init(renderer);                       // loads studio HDR → PMREM + skin LUT; idempotent
//   const mats: THREE.Material[] = await lib.createModelMaterials(modelId, modelDef);
//                                                   // array index === material.index === submesh.material
//   await lib.updateAppearance({ hairHex: '#9b6b44' }); // re-tints created materials; loads old maps if oldness>0
//   lib.dispose();                                  // disposes materials + owned textures/env/LUT
//
// Constructor options (all optional): appearance, assetsBase, texBase, manifestUrl, hdrUrl,
// envIntensity (0.55, POC-calibrated), exposure (0.82; null = leave renderer untouched),
// normalScaleY (-1), maxAnisotropy (8), lights (defaults to stage key/rim/fill), maskColorR/G +
// maskStrength (only when you WANT `_c` double-colormap tinting), loadTexture hook (for KTX2 /
// custom cache), textureManifest object (preloaded), environment (shared PMREM), skinLut.
//
// ── v4 manifest map keys (raw Material.tex slots — NOT the v3 names) ─────────────────────────
//   faceshader_high : d=albedo, n=normal, s=raw spec/gloss/AO, c=old albedo, slot3=old normal
//                     (slot10/11 = tattoo diffuse/normal placeholders; unused here)
//   eyeshader       : d=eye_a_d, n=eye_a_n, c=eye_a_h (height), slot3=eye_a_n2 (iris normal),
//                     s=eye_a_s (R spec, G gloss, B mask — consumed as raw spec/gloss)
//   hair_shader_aniso: d=hair/beard/eyebrow albedo(RGBA), c or slot8 = hair_shift, s=hair_spec_mask
//                     (not consumed in v4.0; the shader uses hair_shift r/g for both aniso lobes)
//   pbr_shading / pbr_metallic: d=albedo, n=normal, s=raw R spec-or-metalness / G gloss / B AO,
//                     c=color mask (only loaded when mask colors are configured)
//   notexture / unknown: neutral fallback (no crash)
// Texture orientation: all textures are uploaded with flipY=false (DirectX UV origin, same as
// production assetLoader); normal maps use normalScaleY=-1 in the shader. Albedo/mask/old albedo
// are sRGB; normals, raw spec/gloss, height, hair_shift are linear data.
//
// Missing textures: a missing stem resolves to a neutral library-owned fallback (white albedo,
// flat normal, rawSpec=(0,128,255) → spec=0/gloss≈0.5/AO=1, black height, neutral shift) and
// never throws. Look at lib.getMissingStems() / lib.getStats() to audit coverage.
import * as THREE from 'three';
import { buildWardrobeEnvironment, type WardrobeEnvironment } from '../../render/environment';
import {
  createEyeMaterial,
  createHairMaterial,
  createSkinLut,
  createSkinMaterial,
  createStandardPbrMaterial,
  type LightDef,
  type RenderContext,
} from '../../render/materials';

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Manifest types (subset of public/assets/v4/models.json)
// ─────────────────────────────────────────────────────────────────────────────────────────────
export interface V4MaterialExtra {
  specularCoef?: number;
  glossCoef?: number;
  normalmapPower?: number;
  aoCoef?: number;
  exposure?: number;
  detailnormalScale?: number;
  areamapScale?: number;
  areamapAmount?: number;
  parallaxAmount?: number;
  parallaxOffset?: number;
  mipmapBias?: number;
  renderOrder?: number;
  [key: string]: number | undefined;
}

export interface V4MaterialDef {
  index?: number;
  guid?: string;
  name?: string;
  shader?: string;
  shaderGuid?: string;
  maps?: Record<string, string | null | undefined>;
  blend?: string;
  alpha?: number;
  alphaTest?: number;
  shaderFlags?: string[];
  flags?: string[];
  extra?: V4MaterialExtra;
  meshArgument?: number[][];
  [key: string]: unknown;
}

export interface V4ModelDef {
  file?: string;
  materials: V4MaterialDef[];
  [key: string]: unknown;
}

export interface V4TextureManifestEntry {
  file: string;
  width?: number;
  height?: number;
  bytes?: number;
  hasAlpha?: boolean;
  channels?: number;
  kind?: string;
  source?: string;
  normalGreenFlip?: boolean;
  twoChannelRG?: boolean;
  fallback?: boolean;
}

/** texts_v4.json: 1529 `stem -> entry` + `_coverage`. Entries with `_` prefix are skipped. */
export type V4TextureManifest = Record<string, V4TextureManifestEntry | unknown>;

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Appearance (same colour semantics as src/core/character.ts makeTint + palette values)
// ─────────────────────────────────────────────────────────────────────────────────────────────
export interface V4Appearance {
  /** SKIN_TONES[state.skin].color */
  skinHex: string;
  /** LIP_COLORS[state.mouth.color].color */
  lipHex?: string;
  /** EYE_COLORS[state.eyes.color].color */
  eyeHex: string;
  /** HAIR_COLORS[state.hair.color].color */
  hairHex: string;
  beardHex?: string;
  eyebrowHex?: string;
  /** 0 = young maps, 1 = *_old_d / *_old_n (faceshader_high g_mesh_factor2_color.a). */
  oldness?: number;
  hairLighten?: number;
  lipLighten?: number;
  skinHeadLighten?: number;
  skinBodyLighten?: number;
}

export const V4_DEFAULT_APPEARANCE: Readonly<V4Appearance> = Object.freeze({
  skinHex: '#f3d6c0',
  lipHex: '#c58c86',
  eyeHex: '#7398b6',
  hairHex: '#c6a168',
  oldness: 0,
  hairLighten: 0.12,
  lipLighten: 0.14,
  skinHeadLighten: 0.14,
  skinBodyLighten: 0.16,
});

export type V4TextureUsage = 'color' | 'data';
export type V4MaterialRole = 'skin' | 'lip' | 'standard' | 'metallic' | 'eye' | 'hair' | 'fallback';
type TintRole = 'skinHead' | 'skinBody' | 'lip' | 'eye' | 'hair' | 'beard' | 'brow' | 'lash' | 'fallback';

export interface V4MaterialLibraryOptions {
  appearance?: Partial<V4Appearance>;
  /** Folder containing textures_v4.json + tex/ — default `${BASE_URL}assets/v4/`. */
  assetsBase?: string;
  /** Folder for direct `<stem>.webp` fallback when the manifest/entry is unavailable; default `${assetsBase}tex/`. */
  texBase?: string;
  manifestUrl?: string;
  /** Studio HDRI (self-authored, /assets/env/studio_wardrobe.hdr → PMREM). */
  hdrUrl?: string;
  /** Linear multiplier for custom IBL. POC calibration 0.55 (with exposure 0.82). */
  envIntensity?: number;
  /** ACES exposure applied in init(); set null to leave renderer settings untouched. */
  exposure?: number | null;
  /** -1 flips green for DirectX-authored tangent-space normals. */
  normalScaleY?: number;
  maxAnisotropy?: number;
  /** Default: stage key #ffe2bd*3.3, rim #9fb9df*2.5, fill #ffcfb0*.85. */
  lights?: LightDef[];
  /** Enable `_c` double-colormap masking only when colours are wanted (white = no-op). */
  maskColorR?: THREE.ColorRepresentation;
  maskColorG?: THREE.ColorRepresentation;
  maskStrength?: number;
  useMasks?: boolean;
  /** Custom decoder/cache hook (e.g. KTX2Loader). Return null to fall back to default WebP loading. */
  loadTexture?: (stem: string, usage: V4TextureUsage) => Promise<THREE.Texture | null>;
  /** Preloaded manifest; null disables manifest fetching; undefined (default) fetches manifestUrl. */
  textureManifest?: V4TextureManifest | null;
  /** Share an existing PMREM environment instead of loading hdrUrl. Not disposed by this library. */
  environment?: Pick<WardrobeEnvironment, 'envMap' | 'maxLod'> & { dispose?: () => void };
  /** Share a prebuilt skin scattering LUT. Not disposed by this library. */
  skinLut?: THREE.DataTexture;
  onWarning?: (message: string) => void;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Pure helpers (exported for manifests/tests)
// ─────────────────────────────────────────────────────────────────────────────────────────────
const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Same semantics as makeTint() in src/core/character.ts: sRGB hex → linear THREE.Color → lerp to white. */
export function v4Tint(hex: string | undefined, lighten = 0): THREE.Color {
  const color = new THREE.Color();
  try {
    color.set(hex ?? '#ffffff');
  } catch {
    color.set('#ffffff');
  }
  if (lighten > 0) color.lerp(new THREE.Color('#ffffff'), clamp01(lighten));
  return color;
}

/** The three directional stage lights of src/core/stage.ts (key / rim / fill), as shader inputs. */
export function createV4StageLights(): LightDef[] {
  const defs: Array<{ pos: [number, number, number]; color: string; intensity: number }> = [
    { pos: [2.1, 3.6, 3.1], color: '#ffe2bd', intensity: 3.3 }, // key
    { pos: [-2.4, 2.7, -2.6], color: '#9fb9df', intensity: 2.5 }, // rim
    { pos: [-1.6, 0.8, 2.8], color: '#ffcfb0', intensity: 0.85 }, // fill
  ];
  return defs.map((d) => ({
    dir: new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]).normalize(),
    color: new THREE.Color(d.color),
    intensity: d.intensity,
  }));
}

export interface V4ResolvedStems {
  albedo?: string;
  normal?: string;
  spec?: string;
  mask?: string;
  height?: string;
  irisNormal?: string;
  shift?: string;
  oldAlbedo?: string;
  oldNormal?: string;
}

/** Which texture stems one v4 material definition needs (raw slot keys → semantic roles). */
export function resolveV4MapStems(def: V4MaterialDef): V4ResolvedStems {
  const maps = def.maps ?? {};
  const pick = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = maps[key];
      if (typeof value === 'string' && value.trim().length > 0) return value;
    }
    return undefined;
  };
  const name = (def.name ?? '').toLowerCase();
  const role = classifyV4Shader(def);
  const albedo = pick('d');
  const base = albedo ? albedo.replace(/_(d|albedo|diffuse)$/i, '') : '';
  const out: V4ResolvedStems = { albedo };

  if (role === 'skin') {
    out.normal = pick('n') ?? (base ? `${base}_n` : undefined);
    out.spec = pick('s') ?? (base ? `${base}_s` : undefined);
    out.oldAlbedo = pick('c', 'old_d');
    out.oldNormal = pick('slot3', 'old_n') ?? (out.oldAlbedo ? `${base}_old_n` : undefined);
  } else if (role === 'eye') {
    const eyeBase = base || 'eye_a';
    out.albedo = albedo ?? `${eyeBase}_d`;
    out.height = pick('c', 'h', 'height') ?? `${eyeBase}_h`;
    out.normal = pick('n') ?? `${eyeBase}_n`;
    out.irisNormal = pick('slot3', 'n2', 'irisNormal') ?? `${eyeBase}_n2`;
    out.spec = pick('s') ?? `${eyeBase}_s`;
  } else if (role === 'hair') {
    out.albedo = albedo ?? (name.includes('lash') ? 'female_eyelashes' : undefined);
    out.shift = pick('c', 'slot8', 'hair_shift', 'hairShift') ?? 'hair_shift';
  } else if (role === 'standard' || role === 'metallic' || role === 'lip') {
    out.normal = pick('n') ?? (base ? `${base}_n` : undefined);
    out.spec = pick('s') ?? (base ? `${base}_s` : undefined);
    out.mask = role === 'lip' ? undefined : pick('c');
  } else if (role === 'fallback') {
    out.normal = pick('n');
    out.spec = pick('s');
  }
  return out;
}

/** Map a v4 material's shader name + name to a material family. */
export function classifyV4Shader(def: V4MaterialDef): V4MaterialRole {
  const shader = (def.shader ?? '').trim().toLowerCase();
  const name = (def.name ?? '').toLowerCase();
  if (shader === 'eyeshader') return 'eye';
  if (shader === 'faceshader_high' || shader === 'pbr_face') return name.includes('mouth') ? 'lip' : 'skin';
  if (shader === 'hair_shader_aniso') return 'hair';
  if (shader === 'pbr_metallic') return 'metallic';
  if (shader === 'pbr_shading' || shader === 'pbr_standart' || shader === 'standard') {
    return name.includes('mouth') ? 'lip' : 'standard';
  }
  if (shader === 'notexture') return 'fallback';
  // Unknown shader: render as opaque dielectric if it has an albedo, otherwise neutral fallback.
  return def.maps && typeof def.maps.d === 'string' && def.maps.d.length > 0 ? 'standard' : 'fallback';
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Library
// ─────────────────────────────────────────────────────────────────────────────────────────────
interface FallbackSet {
  white: THREE.DataTexture;
  black: THREE.DataTexture;
  flatNormal: THREE.DataTexture;
  rawSpec: THREE.DataTexture;
  neutralShift: THREE.DataTexture;
}

interface MaterialRecord {
  material: THREE.Material;
  role: V4MaterialRole;
  tintRole: TintRole;
  oldAlbedoStem?: string;
  oldNormalStem?: string;
  oldLoaded: boolean;
}

export interface V4LibraryStats {
  initialized: boolean;
  manifest: 'complete' | 'incomplete' | 'missing' | 'preloaded';
  modelsBuilt: number;
  materialsBuilt: number;
  loadedStems: number;
  missingStems: number;
  missing: string[];
}

function withTrailingSlash(value: string): string {
  return value.endsWith('/') ? value : `${value}/`;
}

function makeDataTexture(name: string, size: number, rgba: [number, number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = name;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export class V4MaterialLibrary {
  readonly texBase: string;
  readonly assetsBase: string;
  readonly manifestUrl: string;
  readonly hdrUrl: string;
  appearance: V4Appearance;

  private readonly opts: V4MaterialLibraryOptions;
  private readonly maskColorR: THREE.Color;
  private readonly maskColorG: THREE.Color;
  private readonly maskStrength: number;
  private readonly useMasks: boolean;

  private ctx: RenderContext | null = null;
  private initPromise: Promise<void> | null = null;
  private env: (Pick<WardrobeEnvironment, 'envMap' | 'maxLod'> & { dispose?: () => void }) | null = null;
  private ownsEnv = false;
  private maxAnisotropy = 8;

  private fallbacks: FallbackSet | null = null;
  private manifest: V4TextureManifest | null = null;
  private readonly textureCache = new Map<string, Promise<THREE.Texture | null>>();
  private readonly ownedTextures = new Set<THREE.Texture>();
  private readonly loadedStems = new Set<string>();
  private readonly missingStems = new Set<string>();
  private readonly warned = new Set<string>();

  private readonly modelCache = new Map<string, Promise<THREE.Material[]>>();
  private readonly records: MaterialRecord[] = [];

  constructor(opts: V4MaterialLibraryOptions = {}) {
    this.opts = opts;
    this.appearance = { ...V4_DEFAULT_APPEARANCE, ...(opts.appearance ?? {}) };
    const base = (import.meta.env.BASE_URL as string | undefined) ?? '/';
    const assets = withTrailingSlash(opts.assetsBase ?? `${withTrailingSlash(base)}assets/v4/`);
    this.assetsBase = assets;
    this.texBase = withTrailingSlash(opts.texBase ?? `${assets}tex/`);
    this.manifestUrl = opts.manifestUrl ?? `${assets}textures_v4.json`;
    this.hdrUrl = opts.hdrUrl ?? `${withTrailingSlash(base)}assets/env/studio_wardrobe.hdr`;
    this.maskColorR = opts.maskColorR !== undefined ? new THREE.Color(opts.maskColorR) : new THREE.Color(1, 1, 1);
    this.maskColorG = opts.maskColorG !== undefined ? new THREE.Color(opts.maskColorG) : new THREE.Color(1, 1, 1);
    this.maskStrength = opts.maskStrength ?? 1;
    this.useMasks = opts.useMasks ?? (opts.maskColorR !== undefined || opts.maskColorG !== undefined || opts.maskStrength !== undefined);
  }

  /** PMREM environment texture in use (valid after init) — optionally assign to scene.environment. */
  get envMap(): THREE.CubeTexture | THREE.Texture | null {
    return this.env?.envMap ?? null;
  }

  /** True once init() resolved. createModelMaterials() needs this. */
  get ready(): boolean {
    return this.ctx !== null;
  }

  /** Load studio HDR → PMREM, skin LUT and the texture manifest. Idempotent; safe to await repeatedly. */
  async init(renderer: THREE.WebGLRenderer): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.setup(renderer).catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  private async setup(renderer: THREE.WebGLRenderer): Promise<void> {
    this.maxAnisotropy = Math.max(1, Math.min(this.opts.maxAnisotropy ?? 8, renderer.capabilities.getMaxAnisotropy()));
    if (this.opts.exposure !== null) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = this.opts.exposure ?? 0.82;
    }

    const fallbacks: FallbackSet = {
      white: makeDataTexture('v4_fallback_white', 1, [255, 255, 255, 255]),
      black: makeDataTexture('v4_fallback_black', 1, [0, 0, 0, 255]),
      flatNormal: makeDataTexture('v4_fallback_flat_normal', 128, [128, 128, 255, 255]),
      rawSpec: makeDataTexture('v4_fallback_raw_spec', 128, [0, 128, 255, 255]),
      neutralShift: makeDataTexture('v4_fallback_hair_shift', 128, [128, 255, 255, 255]),
    };
    for (const t of Object.values(fallbacks)) this.ownedTextures.add(t);
    this.fallbacks = fallbacks;

    const manifestPromise = this.fetchManifest();
    let env: Pick<WardrobeEnvironment, 'envMap' | 'maxLod'> & { dispose?: () => void };
    if (this.opts.environment) {
      env = this.opts.environment;
      this.ownsEnv = false;
    } else {
      const built = await buildWardrobeEnvironment(renderer, this.hdrUrl);
      env = built;
      this.ownsEnv = true;
    }
    this.env = env;
    this.manifest = await manifestPromise;

    const skinLut = this.opts.skinLut ?? createSkinLut();
    if (!this.opts.skinLut) this.ownedTextures.add(skinLut);

    this.ctx = {
      envMap: env.envMap,
      envMaxLod: env.maxLod,
      envIntensity: this.opts.envIntensity ?? 0.55,
      lights: this.opts.lights ?? createV4StageLights(),
      skinLut,
      normalScaleY: this.opts.normalScaleY ?? -1,
      white: fallbacks.white,
      black: fallbacks.black,
    };
  }

  private async fetchManifest(): Promise<V4TextureManifest | null> {
    if (this.opts.textureManifest !== undefined) return this.opts.textureManifest;
    try {
      const res = await fetch(this.manifestUrl, { cache: 'no-cache' });
      if (!res.ok) return null;
      const json: unknown = await res.json();
      return json && typeof json === 'object' ? (json as V4TextureManifest) : null;
    } catch (err) {
      this.warn(`texture manifest unavailable (${this.manifestUrl}): ${String(err)}`);
      return null;
    }
  }

  private manifestComplete(): boolean {
    if (!this.manifest) return false;
    const cov = (this.manifest as Record<string, unknown>)._coverage;
    return !!cov && typeof cov === 'object' && (cov as Record<string, unknown>).complete === true;
  }

  private warn(message: string): void {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    if (this.opts.onWarning) this.opts.onWarning(message);
    else console.warn(`[V4MaterialLibrary] ${message}`);
  }

  /** URL + strictness for one stem. During generation the manifest may be incomplete — then we try the direct URL. */
  private resolveUrl(stem: string): { url: string; strict: boolean } | null {
    const manifest = this.manifest;
    if (manifest && Object.prototype.hasOwnProperty.call(manifest, stem)) {
      const entry = manifest[stem];
      if (entry && typeof entry === 'object' && typeof (entry as V4TextureManifestEntry).file === 'string' && (entry as V4TextureManifestEntry).file.length > 0) {
        const file = (entry as V4TextureManifestEntry).file.replace(/^\/+/, '');
        return { url: `${this.assetsBase}${file}`, strict: true };
      }
    }
    if (this.manifestComplete()) return null; // complete manifest does not know this stem → missing.
    return { url: `${this.texBase}${stem}.webp`, strict: false };
  }

  private getTexture(stem: string | undefined, usage: V4TextureUsage): Promise<THREE.Texture | null> {
    if (!stem) return Promise.resolve(null);
    const key = `${stem}|${usage}`;
    const hit = this.textureCache.get(key);
    if (hit) return hit;
    const promise = this.loadTexture(stem, usage);
    this.textureCache.set(key, promise);
    return promise;
  }

  private async loadTexture(stem: string, usage: V4TextureUsage): Promise<THREE.Texture | null> {
    const resolved = this.resolveUrl(stem);
    if (!resolved) {
      this.missingStems.add(stem);
      return null;
    }
    try {
      let tex: THREE.Texture | null = null;
      if (this.opts.loadTexture) tex = await this.opts.loadTexture(stem, usage);
      if (tex) {
        // Caller-supplied cache: usable immediately, ownership stays with the caller.
      } else {
        tex = await new THREE.TextureLoader().loadAsync(resolved.url);
        this.ownedTextures.add(tex);
      }
      tex.name = stem;
      // All v4 WebPs share one UV convention (flipY=false). The manifest's `flipY:true` on
      // head_female_x25_d / head_female_x4_n / head_female_x10_s records that the *conversion*
      // already flipped those three payloads; consumers must NOT flip them again here.
      tex.flipY = false;
      tex.colorSpace = usage === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.maxAnisotropy;
      if ((tex as unknown as { isCompressedTexture?: boolean }).isCompressedTexture !== true) {
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
      }
      tex.needsUpdate = true;
      this.loadedStems.add(stem);
      return tex;
    } catch (err) {
      this.missingStems.add(stem);
      if (resolved.strict) this.warn(`texture failed to load: ${stem} (${resolved.url}): ${String(err)}`);
      return null;
    }
  }

  /**
   * Build (or reuse) the material array for one model definition.
   * The returned array is indexed by `material.index` (dense 0..n-1 in the shipped v4 catalog), which is
   * exactly what `submesh.material` references. Materials for the same modelId are shared/cached so
   * `updateAppearance()` can re-tint every instance in place.
   */
  async createModelMaterials(modelId: string, modelDef: V4ModelDef): Promise<THREE.Material[]> {
    if (!this.ctx) throw new Error('[V4MaterialLibrary] init(renderer) must resolve before createModelMaterials()');
    const cached = this.modelCache.get(modelId);
    if (cached) return cached;
    const promise = this.buildModelMaterials(modelId, modelDef);
    this.modelCache.set(modelId, promise);
    try {
      return await promise;
    } catch (err) {
      this.modelCache.delete(modelId);
      throw err;
    }
  }

  private async buildModelMaterials(modelId: string, modelDef: V4ModelDef): Promise<THREE.Material[]> {
    const defs = [...(modelDef.materials ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const out: THREE.Material[] = [];
    for (const def of defs) {
      const material = await this.createMaterial(modelId, def);
      material.name = def.name || material.name;
      const index = typeof def.index === 'number' ? def.index : out.length;
      if (index >= 0 && index < 256) {
        // Fill any (currently nonexistent in v4) hole with a safe neutral so submesh indices never hit undefined.
        while (out.length < index) out.push(this.makeHoleFiller(modelId, out.length));
        out[index] = material;
      } else {
        out.push(material);
      }
    }
    return out;
  }

  private makeHoleFiller(modelId: string, index: number): THREE.Material {
    const mat = new THREE.MeshStandardMaterial({ name: `V4_MaterialGap:${modelId}[${index}]`, color: new THREE.Color('#808080'), roughness: 0.8, metalness: 0 });
    this.records.push({ material: mat, role: 'fallback', tintRole: 'fallback', oldLoaded: false });
    return mat;
  }

  private tintFor(role: TintRole): THREE.Color {
    const app = this.appearance;
    switch (role) {
      case 'skinHead':
        return v4Tint(app.skinHex, app.skinHeadLighten ?? 0.14);
      case 'skinBody':
        return v4Tint(app.skinHex, app.skinBodyLighten ?? 0.16);
      case 'lip':
        return v4Tint(app.lipHex ?? '#c58c86', app.lipLighten ?? 0.14);
      case 'eye':
        return v4Tint(app.eyeHex ?? '#7398b6');
      case 'hair':
        return v4Tint(app.hairHex, app.hairLighten ?? 0.12);
      case 'beard':
        return v4Tint(app.beardHex ?? app.hairHex, app.hairLighten ?? 0.12);
      case 'brow':
        return v4Tint(app.eyebrowHex ?? app.hairHex, app.hairLighten ?? 0.12);
      case 'lash':
        return v4Tint('#ffffff');
      case 'fallback':
        return v4Tint(app.skinHex, 0.14);
    }
  }

  private fallbackMaterial(def: V4MaterialDef, role: V4MaterialRole, tintRole: TintRole): THREE.Material {
    const app = this.appearance;
    const isHair = role === 'hair';
    const isSkin = role === 'skin' || role === 'lip';
    const base = isSkin ? v4Tint(app.skinHex, role === 'lip' ? 0.14 : 0.14) : isHair ? v4Tint(app.hairHex, app.hairLighten ?? 0.12) : new THREE.Color('#cfc7bd');
    const mat = new THREE.MeshStandardMaterial({
      name: `V4_Fallback:${def.name ?? def.shader ?? 'material'}`,
      color: base,
      roughness: 0.7,
      metalness: 0.0,
    });
    mat.userData.cw = { kind: 'fallback', reason: `no albedo texture for shader=${def.shader ?? '?'}` };
    this.records.push({ material: mat, role: 'fallback', tintRole, oldLoaded: false });
    return mat;
  }

  private async createMaterial(modelId: string, def: V4MaterialDef): Promise<THREE.Material> {
    const ctx = this.ctx;
    const fallbacks = this.fallbacks;
    if (!ctx || !fallbacks) throw new Error('[V4MaterialLibrary] not initialized');
    const role = classifyV4Shader(def);
    const stems = resolveV4MapStems(def);
    const extra = def.extra ?? {};
    const specCoef = extra.specularCoef ?? 1;
    const glossCoef = extra.glossCoef ?? 1;
    const aoCoef = extra.aoCoef ?? 1;
    const normalStrength = extra.normalmapPower ?? 1;
    const flags = new Set<string>([...(def.flags ?? []), ...(def.shaderFlags ?? [])].map((s) => s.toLowerCase()));
    const twoSided = flags.has('two_sided') || flags.has('twosided') || flags.has('two-sided');
    const lname = (def.name ?? '').toLowerCase();
    const app = this.appearance;

    if (role === 'skin') {
      const albedo = await this.getTexture(stems.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(def, role, /^(body_|hands_|feet_)/.test(modelId.toLowerCase()) ? 'skinBody' : 'skinHead');
      const normal = (await this.getTexture(stems.normal, 'data')) ?? fallbacks.flatNormal;
      const orm = (await this.getTexture(stems.spec, 'data')) ?? fallbacks.rawSpec;
      const isBody = /^(body_|hands_|feet_)/.test(modelId.toLowerCase());
      const oldness = clamp01(app.oldness ?? 0);
      let oldAlbedo: THREE.Texture | undefined;
      let oldNormal: THREE.Texture | undefined;
      if (oldness > 0.001 && stems.oldAlbedo) {
        oldAlbedo = (await this.getTexture(stems.oldAlbedo, 'color')) ?? undefined;
        if (oldAlbedo) oldNormal = (await this.getTexture(stems.oldNormal, 'data')) ?? fallbacks.flatNormal;
      }
      const tintRole: TintRole = isBody ? 'skinBody' : 'skinHead';
      const mat = createSkinMaterial(ctx, { albedo, normal, orm, oldAlbedo, oldNormal }, {
        tint: this.tintFor(tintRole),
        sss: true,
        side: isBody || twoSided ? THREE.DoubleSide : THREE.FrontSide,
        oldness: oldAlbedo ? oldness : 0,
        rawSpecular: true,
        specularCoef: specCoef,
        glossCoef,
        aoCoef,
        normalStrength,
      });
      this.records.push({
        material: mat,
        role,
        tintRole,
        oldAlbedoStem: stems.oldAlbedo,
        oldNormalStem: stems.oldNormal,
        oldLoaded: !!oldAlbedo,
      });
      return mat;
    }

    if (role === 'eye') {
      const albedo = await this.getTexture(stems.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(def, role, 'eye');
      const tex = {
        albedo,
        height: (await this.getTexture(stems.height, 'data')) ?? fallbacks.black,
        normal: (await this.getTexture(stems.normal, 'data')) ?? fallbacks.flatNormal,
        irisNormal: (await this.getTexture(stems.irisNormal, 'data')) ?? fallbacks.flatNormal,
        orm: (await this.getTexture(stems.spec, 'data')) ?? fallbacks.rawSpec,
      };
      const parallax = extra.parallaxAmount !== undefined && extra.parallaxAmount > 0 ? extra.parallaxAmount : 0.125;
      const mat = createEyeMaterial(ctx, tex, {
        irisColor: this.tintFor('eye'),
        irisMix: 1.0,
        zoom: 1.2,
        parallax,
      });
      this.records.push({ material: mat, role, tintRole: 'eye', oldLoaded: false });
      return mat;
    }

    if (role === 'hair') {
      const albedo = await this.getTexture(stems.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(def, role, 'hair');
      const shift = (await this.getTexture(stems.shift, 'data')) ?? fallbacks.neutralShift;
      const isLash = lname.includes('eyelash') || lname.includes('lash');
      const isBeard = lname.includes('beard') || lname.includes('moustache') || lname.includes('mustache');
      const isBrow = lname.includes('brow');
      const tintRole: TintRole = isLash ? 'lash' : isBeard ? 'beard' : isBrow ? 'brow' : 'hair';
      // NB: many eyelash materials in the v4 manifest have alphaTest: 0 (no alpha_test shader flag) while
      // their `alpha` carries the real cutout (e.g. xxeyelash_mat: alpha 0.5882353). A literal 0 cutoff
      // makes the lash cards render as opaque dark sheets, so for lashes fall back to `alpha`/0.588.
      let alphaCutoff = def.alphaTest ?? (isLash ? 0.5882353 : 0.3);
      if (isLash && !(alphaCutoff > 0)) alphaCutoff = def.alpha && def.alpha > 0 ? def.alpha : 0.5882353;
      const mat = createHairMaterial(ctx, { albedo, shift }, {
        tint: this.tintFor(tintRole),
        alphaCutoff,
        gloss: isLash ? 0 : glossCoef,
        specCoef: isLash ? 0 : specCoef,
        furAxis: 'bitangent',
        sheen: isLash ? 0.02 : 0.10,
        anisoStrength: isLash ? 0 : 1.0,
        side: THREE.DoubleSide,
      });
      mat.alphaTest = alphaCutoff;
      this.records.push({ material: mat, role, tintRole, oldLoaded: false });
      return mat;
    }

    if (role === 'lip' || role === 'standard' || role === 'metallic') {
      const albedo = await this.getTexture(stems.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(def, role, role === 'lip' ? 'lip' : 'fallback');
      const normal = (await this.getTexture(stems.normal, 'data')) ?? fallbacks.flatNormal;
      const orm = (await this.getTexture(stems.spec, 'data')) ?? fallbacks.rawSpec;
      const isLip = role === 'lip';
      let mask: THREE.Texture | undefined;
      if (!isLip && this.useMasks && stems.mask) mask = (await this.getTexture(stems.mask, 'color')) ?? undefined;
      const alphaCutoff = isLip ? (def.alphaTest ?? 0.039) : (def.alphaTest ?? 0);
      const tintRole: TintRole = isLip ? 'lip' : 'fallback';
      const tint = isLip ? this.tintFor('lip') : new THREE.Color(1, 1, 1);
      const mat = createStandardPbrMaterial(ctx, { albedo, normal, orm, mask }, {
        tint,
        alphaCutoff,
        side: isLip || twoSided ? THREE.DoubleSide : THREE.FrontSide,
        metallic: role === 'metallic',
        rawSpecular: true,
        specularCoef: specCoef,
        glossCoef,
        aoCoef,
        normalStrength,
        maskColorR: this.maskColorR,
        maskColorG: this.maskColorG,
        maskStrength: mask ? this.maskStrength : 0,
      });
      mat.alphaTest = alphaCutoff;
      this.records.push({ material: mat, role, tintRole, oldLoaded: false });
      return mat;
    }

    return this.fallbackMaterial(def, role, 'fallback');
  }

  /**
   * Merge a new appearance patch and update all already-created materials in place. Async only because
   * raising oldness from 0 lazily loads the old albedo/normal maps for skin materials.
   */
  async updateAppearance(patch: Partial<V4Appearance>): Promise<void> {
    this.appearance = { ...this.appearance, ...patch };
    const oldness = clamp01(this.appearance.oldness ?? 0);
    for (const rec of this.records) {
      // 1) tint. Standard/metallic armour without a tint role has tintRole 'fallback' but role !== 'fallback' → leave white.
      if (rec.tintRole !== 'fallback' || rec.role === 'fallback') {
        const color = this.tintFor(rec.tintRole);
        const shader = rec.material as THREE.ShaderMaterial;
        const value = (rec.tintRole === 'eye' ? shader.uniforms?.uIrisColor?.value : shader.uniforms?.uTint?.value) as THREE.Color | undefined;
        if (value && value.isColor) value.copy(color);
        else {
          const standard = rec.material as THREE.MeshStandardMaterial;
          if (standard.isMeshStandardMaterial) standard.color.copy(color);
        }
      }
      // 2) oldness for skin materials
      if (rec.role === 'skin') {
        const shader = rec.material as THREE.ShaderMaterial;
        if (!rec.oldAlbedoStem) continue;
        if (oldness > 0.001) {
          if (!rec.oldLoaded) {
            const oldA = await this.getTexture(rec.oldAlbedoStem, 'color');
            if (oldA) {
              const oldN = (rec.oldNormalStem ? await this.getTexture(rec.oldNormalStem, 'data') : null) ?? this.fallbacks?.flatNormal;
              if (shader.uniforms?.uOldAlbedo && oldN) {
                shader.uniforms.uOldAlbedo.value = oldA;
                shader.uniforms.uOldNormal.value = oldN;
                rec.oldLoaded = true;
              }
            }
          }
          if (shader.uniforms?.uOldness) shader.uniforms.uOldness.value = rec.oldLoaded ? oldness : 0;
        } else if (shader.uniforms?.uOldness) {
          shader.uniforms.uOldness.value = 0;
        }
      }
    }
  }

  /** Stems requested by materials so far that could not be resolved to a texture. */
  getMissingStems(): string[] {
    return [...this.missingStems].sort();
  }

  getStats(): V4LibraryStats {
    let manifest: V4LibraryStats['manifest'];
    if (this.opts.textureManifest !== undefined && this.manifest) manifest = 'preloaded';
    else if (!this.manifest) manifest = 'missing';
    else manifest = this.manifestComplete() ? 'complete' : 'incomplete';
    return {
      initialized: this.ctx !== null,
      manifest,
      modelsBuilt: this.modelCache.size,
      materialsBuilt: this.records.length,
      loadedStems: this.loadedStems.size,
      missingStems: this.missingStems.size,
      missing: this.getMissingStems(),
    };
  }

  /** Dispose every material built here, owned textures/fallbacks/LUT, and the owned PMREM env. */
  dispose(): void {
    for (const rec of this.records) rec.material.dispose();
    this.records.length = 0;
    this.modelCache.clear();
    this.textureCache.clear();
    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures.clear();
    if (this.ownsEnv && this.env && typeof this.env.dispose === 'function') this.env.dispose();
    this.env = null;
    this.ownsEnv = false;
    this.fallbacks = null;
    this.ctx = null;
    this.initPromise = null;
    this.loadedStems.clear();
    this.missingStems.clear();
    this.warned.clear();
  }
}

/** Convenience factory: create + init in one await. */
export async function createV4MaterialLibrary(renderer: THREE.WebGLRenderer, opts: V4MaterialLibraryOptions = {}): Promise<V4MaterialLibrary> {
  const lib = new V4MaterialLibrary(opts);
  await lib.init(renderer);
  return lib;
}
