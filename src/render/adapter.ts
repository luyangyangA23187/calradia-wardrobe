// Calradia Wardrobe — adapter from the v3 asset manifest (`public/assets/v3/models.json` +
// `tex/<stem>.webp`) to the research CW_* materials in `materials.ts`.
//
// Design goals
//  - Zero changes to the production loader: the caller keeps its existing model/material pipeline and
//    only swaps the material factory (`resolve`) for this library.
//  - Bind RAW game `_s` textures directly (R=specular strength or metalness, G=gloss, B=AO) — no
//    repacking, full resolution. Coefficients from the material `extra` block are applied in-shader.
//  - Tolerate the current v3 manifest gaps: faceshader_high/eyeshader entries may list only `d`.
//    Missing companion stems are derived from the albedo stem (`head_female_a_d` → `_n`, `_s`, `_h`,
//    `_n2`) or replaced by neutral 1×1 textures so a material always builds.
//
// Usage sketch (after your existing `ctx: RenderContext` and `await buildWardrobeEnvironment(...)`):
//   const lib = new WardrobeMaterialLibrary({ ctx, texBase: '/assets/v3/tex', appearance });
//   const materials = await lib.createModel('head_female', v3models.models['head_female']);
//   // v3model.materials[i] ↔ CW material i; the order matches the CW2M submesh material indices.
//   // For a body model pass { skinLighten: 0.16, skinSide: THREE.DoubleSide } to createModel.
import * as THREE from 'three';
import {
  createSkinMaterial, createStandardPbrMaterial, createEyeMaterial, createHairMaterial,
  type RenderContext, type SkinTextureSet, type PbrTextureSet, type EyeTextureSet, type HairTextureSet,
} from './materials';

// ------------------------------------------------------------------------------------------------
// Manifest types (subset of public/assets/v3/models.json; extra keys are ignored)
// ------------------------------------------------------------------------------------------------
export interface V3Material {
  name: string;
  maps?: Record<string, string | null | undefined>;
  shader?: string;
  shaderFlags?: string[];
  flags?: string[];
  alpha?: number;
  alphaTest?: number;
  blend?: string;
  extra?: Record<string, number | undefined> & {
    specularCoef?: number; glossCoef?: number; normalmapPower?: number; aoCoef?: number;
    parallaxAmount?: number; parallaxOffset?: number; exposure?: number;
  };
  meshArgument?: number[][];
  sourceName?: string;
  guid?: string;
}
export interface V3Model { file: string; materials: V3Material[]; vertexCount?: number; triangleCount?: number; [k: string]: unknown; }
export interface V3Manifest { version?: number | string; models: Record<string, V3Model>; [k: string]: unknown; }

/** Production colour state (src/core/character.ts) reduced to what the materials need. */
export interface WardrobeAppearance {
  skinHex: string;          // SKIN_TONES[state.skin].color
  lipHex?: string;          // LIP_COLORS[state.mouth.color].color  (default '#c58c86')
  eyeHex: string;           // EYE_COLORS[state.eyes.color].color
  hairHex: string;          // HAIR_COLORS[state.hair.color].color
  beardHex?: string;        // defaults to hairHex
  eyebrowHex?: string;      // defaults to hairHex
  oldness?: number;         // 0 = young skin maps, 1 = *_old_d / *_old_n (faceshader_high g_mesh_factor2_color.a)
  hairLighten?: number;     // production: 0.12
  lipLighten?: number;      // production: 0.14
  skinHeadLighten?: number; // production: 0.14
  skinBodyLighten?: number; // production: 0.16
}
export const DEFAULT_APPEARANCE: WardrobeAppearance = {
  skinHex: '#f3d6c0', lipHex: '#c58c86', eyeHex: '#7398b6', hairHex: '#c6a168',
  oldness: 0, hairLighten: 0.12, lipLighten: 0.14, skinHeadLighten: 0.14, skinBodyLighten: 0.16,
};

/** Same semantics as makeTint() in src/core/character.ts: sRGB hex → linear THREE.Color, lerp to white. */
export function wardrobeTint(hex: string, lighten = 0): THREE.Color {
  const color = new THREE.Color(hex);
  if (lighten > 0) color.lerp(new THREE.Color('#ffffff'), lighten);
  return color;
}

// ------------------------------------------------------------------------------------------------
// Shared 1×1 fallbacks (linear data textures; no colour-space conversion)
// ------------------------------------------------------------------------------------------------
function data1(name: string, r: number, g: number, b: number, a = 255): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name; t.colorSpace = THREE.NoColorSpace; t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false; t.needsUpdate = true; return t;
}
const FALLBACK = {
  flatNormal: data1('cw_fallback_flat_normal', 128, 128, 255),      // decodes to (0,0,1)
  rawSpec: data1('cw_fallback_raw_spec', 0, 128, 255),              // spec/metal=0, gloss≈0.5, AO=1
  black: data1('cw_fallback_black', 0, 0, 0, 255),                  // eye height: no parallax
  neutralShift: data1('cw_fallback_hair_shift', 128, 255, 255),     // shift.r=0.5 → tangentShift 0, mask.g=1
};

// ------------------------------------------------------------------------------------------------
// Stem resolution
// ------------------------------------------------------------------------------------------------
export interface ResolvedStems {
  albedo: string | null;
  normal: string | null;
  spec: string | null;       // raw game `_s` (R spec/metal, G gloss, B AO); eye: R spec, G gloss, B mask
  mask: string | null;       // pbr_*: double-colormap `_c`
  height: string | null;     // eyeshader: eye_a_h
  irisNormal: string | null; // eyeshader: eye_a_n2
  shift: string | null;      // hair_shader_aniso: hair_shift (maps.c)
  oldAlbedo: string | null;  // faceshader_high only, when oldness > 0
  oldNormal: string | null;
  oldness: number;
}

function mapsOf(m: V3Material, overrides?: Partial<Record<string, string | null>>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { ...(m.maps ?? {}) } as any;
  if (overrides) for (const [k, v] of Object.entries(overrides)) { if (v === null) delete out[k]; else if (v) out[k] = v; }
  return out;
}
const baseOf = (albedoStem: string): string => albedoStem.replace(/_d$/, '');

/** Which texture stems a v3 material needs, after companion derivation. Call this to build extraction manifests. */
export function resolveMapStems(m: V3Material, appearance: WardrobeAppearance = DEFAULT_APPEARANCE, overrides?: Partial<Record<string, string | null>>): ResolvedStems {
  const maps = mapsOf(m, overrides);
  const shader = (m.shader ?? '').toLowerCase();
  const lname = (m.name ?? '').toLowerCase();
  const out: ResolvedStems = { albedo: maps.d ?? null, normal: maps.n ?? null, spec: maps.s ?? null, mask: maps.c ?? null, height: maps.h ?? null, irisNormal: maps.n2 ?? null, shift: null, oldAlbedo: null, oldNormal: null, oldness: 0 };
  let base = out.albedo ? baseOf(out.albedo) : '';

  if (shader === 'eyeshader') {
    base = base || 'eye_a';
    out.albedo = out.albedo ?? base + '_d';
    out.height = out.height ?? base + '_h';
    out.normal = out.normal ?? base + '_n';
    out.irisNormal = out.irisNormal ?? base + '_n2';
    out.spec = out.spec ?? base + '_s';
    out.mask = null;
  } else if (shader === 'faceshader_high') {
    if (!out.albedo) out.albedo = lname.includes('mouth') ? 'mouth_a_d' : null;
    if (out.albedo) base = base || baseOf(out.albedo);
    out.normal = out.normal ?? (base ? base + '_n' : null);
    out.spec = out.spec ?? (base ? base + '_s' : null);
    out.mask = null;
    const old = Math.min(1, Math.max(0, appearance.oldness ?? 0));
    if (old > 0.001 && base) {
      out.oldAlbedo = maps.old_d ?? base + '_old_d';
      out.oldNormal = maps.old_n ?? base + '_old_n';
      out.oldness = old;
    }
  } else if (shader === 'hair_shader_aniso') {
    if (!out.albedo && (lname.includes('eyelash') || lname.includes('lash'))) out.albedo = 'female_eyelashes';
    out.normal = null; out.spec = null; // eyebrows_s / hair_spec_mask are not consumed yet
    out.mask = null;
    out.shift = maps.c ?? 'hair_shift';
  } else if (shader === 'pbr_shading' || shader === 'pbr_metallic' || shader === 'pbr_standart' || shader === 'standard') {
    if (out.albedo) base = base || baseOf(out.albedo);
    out.normal = out.normal ?? (base ? base + '_n' : null);
    out.spec = out.spec ?? (base ? base + '_s' : null);
  } else {
    // unknown / notexture: leave whatever the manifest lists
    out.mask = null; out.shift = null;
  }
  return out;
}

export type WardrobeRole = 'skin' | 'standard' | 'metallic' | 'eye' | 'hair' | 'fallback';

/** Classify a v3 material to the matching CW factory (exposed for tests/HUD). */
export function classifyMaterial(m: V3Material): WardrobeRole {
  const shader = (m.shader ?? '').toLowerCase();
  const lname = (m.name ?? '').toLowerCase();
  if (shader === 'faceshader_high' || shader === 'pbr_face' || lname.includes('eye_mat') && shader === 'faceshader_high') return 'skin';
  if (shader === 'eyeshader') return 'eye';
  if (shader === 'hair_shader_aniso') return 'hair';
  if (shader === 'pbr_metallic') return 'metallic';
  if (shader === 'pbr_shading' || shader === 'pbr_standart' || shader === 'standard' || shader === 'notexture') {
    // faceshader_high can also carry the mouth material (mouth_mat): raw spec workflow, lip tint.
    return 'standard';
  }
  return 'fallback';
}

// ------------------------------------------------------------------------------------------------
// Library
// ------------------------------------------------------------------------------------------------
export interface WardrobeMaterialLibraryOptions {
  ctx: RenderContext;
  /** Folder serving `<stem>.webp` (e.g. '/assets/v3/tex' in production, '/public-assets/v3/tex' in the POC). */
  texBase: string;
  appearance?: WardrobeAppearance;
  /** Optional replacement for loading one stem (e.g. KTX2Loader / bundled staging textures). Return null to use default WebP. */
  loadTexture?: (stem: string, usage: 'color' | 'data') => Promise<THREE.Texture | null>;
  /** Per-stem URL overrides, e.g. { hair_shift: '/staging/hair/hair_shift.openrgb.webp' }. */
  stemUrls?: Record<string, string>;
  maxAnisotropy?: number;
  /** Debug: append `?raw=1`? Not used. */
  crossOrigin?: string;
}
export interface CreateMaterialOptions {
  appearance?: WardrobeAppearance;
  /** Override or add map stems for this material (map key → stem), e.g. { h: 'eye_a_h', s: 'eye_a_s' }. */
  mapOverrides?: Partial<Record<string, string | null>>;
  /** True for body_female/body_male: uses the production 0.16 skin lightening and DoubleSide. */
  isBody?: boolean;
  skinSide?: THREE.Side;
  /** Armour `_c` colormap tints (only applied when the material has a mask stem). */
  maskColorR?: THREE.Color; maskColorG?: THREE.Color; maskStrength?: number;
  /** hair_beard uses a different diffuse alpha threshold if the material lacks alphaTest. */
  alphaCutoffFallback?: number;
}
export interface CreateModelOptions extends CreateMaterialOptions { modelId?: string; }

export class WardrobeMaterialLibrary {
  readonly ctx: RenderContext;
  readonly texBase: string;
  appearance: WardrobeAppearance;
  private opts: WardrobeMaterialLibraryOptions;
  private cache = new Map<string, Promise<THREE.Texture>>();

  constructor(opts: WardrobeMaterialLibraryOptions) {
    this.opts = opts; this.ctx = opts.ctx; this.texBase = opts.texBase.replace(/\/+$/, '');
    this.appearance = { ...DEFAULT_APPEARANCE, ...(opts.appearance ?? {}) };
  }

  /** Load (or reuse) one stem. Colour stems are sRGB, data stems linear; flipY=false (DirectX UV origin). */
  texture(stem: string, usage: 'color' | 'data', wrap: 'repeat' | 'clamp' = 'clamp'): Promise<THREE.Texture> {
    const key = `${stem}|${usage}|${wrap}`;
    const hit = this.cache.get(key); if (hit) return hit;
    const p = (async (): Promise<THREE.Texture> => {
      let custom: THREE.Texture | null = null;
      if (this.opts.loadTexture) custom = await this.opts.loadTexture(stem, usage);
      if (custom) return this.configure(custom, usage, wrap);
      let tex: THREE.Texture;
      if (this.opts.stemUrls && this.opts.stemUrls[stem]) {
        tex = await new THREE.TextureLoader().loadAsync(this.opts.stemUrls[stem]);
      } else {
        const url = `${this.texBase}/${stem}.webp`;
        tex = await new THREE.TextureLoader().loadAsync(url);
      }
      return this.configure(tex, usage, wrap);
    })();
    this.cache.set(key, p);
    p.catch(() => { this.cache.delete(key); });
    return p;
  }
  private configure(tex: THREE.Texture, usage: 'color' | 'data', wrap: 'repeat' | 'clamp'): THREE.Texture {
    tex.flipY = false;
    tex.colorSpace = usage === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = wrap === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(this.opts.maxAnisotropy ?? 8, 16);
    tex.needsUpdate = true;
    return tex;
  }
  /** Soft lookup: null when a stem cannot be loaded (so the factory can use its 1×1 fallback). */
  private async texOrNull(stem: string | null, usage: 'color' | 'data', wrap: 'repeat' | 'clamp' = 'clamp'): Promise<THREE.Texture | null> {
    if (!stem) return null;
    try { return await this.texture(stem, usage, wrap); } catch (e) { console.warn(`[CW] texture missing: ${stem}`, e); return null; }
  }

  /** Build the CW material for one v3 material definition. */
  async create(m: V3Material, opts: CreateMaterialOptions = {}): Promise<THREE.Material> {
    const app: WardrobeAppearance = { ...this.appearance, ...(opts.appearance ?? {}) };
    const role = classifyMaterial(m);
    const st = resolveMapStems(m, app, opts.mapOverrides);
    const extra = m.extra ?? {};
    const shader = (m.shader ?? '').toLowerCase();
    const lname = (m.name ?? '').toLowerCase();
    const flags = new Set([...(m.flags ?? []), ...(m.shaderFlags ?? [])].map((s) => s.toLowerCase()));
    const doubleSided = flags.has('two_sided') || flags.has('twosided') || flags.has('two-sided');
    const specCoef = extra.specularCoef ?? 1, glossCoef = extra.glossCoef ?? 1, aoCoef = extra.aoCoef ?? 1;

    if (role === 'skin') {
      const albedo = await this.texOrNull(st.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(m, app);
      const isLips = lname.includes('mouth');
      if (isLips) {
        // face shader also drives mouth_mat (pbr_shading in faceshader_high.rs): lip tint from the palette.
        const set: PbrTextureSet = {
          albedo,
          normal: (await this.texOrNull(st.normal, 'data')) ?? FALLBACK.flatNormal,
          orm: (await this.texOrNull(st.spec, 'data')) ?? FALLBACK.rawSpec,
        };
        return createStandardPbrMaterial(this.ctx, set, {
          tint: wardrobeTint(app.lipHex ?? '#c58c86', app.lipLighten ?? 0.14),
          alphaCutoff: m.alphaTest ?? 0.039, side: THREE.DoubleSide, rawSpecular: true,
          specularCoef: specCoef, glossCoef: glossCoef, aoCoef: aoCoef, normalStrength: extra.normalmapPower ?? 1,
        });
      }
      const isBody = opts.isBody === true;
      const set: SkinTextureSet = {
        albedo,
        normal: (await this.texOrNull(st.normal, 'data')) ?? FALLBACK.flatNormal,
        orm: (await this.texOrNull(st.spec, 'data')) ?? FALLBACK.rawSpec,
      };
      if (st.oldness > 0.001) {
        set.oldAlbedo = (await this.texOrNull(st.oldAlbedo, 'color')) ?? undefined;
        set.oldNormal = (await this.texOrNull(st.oldNormal, 'data')) ?? undefined;
      }
      return createSkinMaterial(this.ctx, set, {
        tint: wardrobeTint(app.skinHex, isBody ? (app.skinBodyLighten ?? 0.16) : (app.skinHeadLighten ?? 0.14)),
        sss: true, side: opts.skinSide ?? (isBody ? THREE.DoubleSide : THREE.FrontSide),
        oldness: set.oldAlbedo ? st.oldness : 0,
        rawSpecular: true, specularCoef: specCoef, glossCoef: glossCoef, aoCoef: aoCoef,
        normalStrength: extra.normalmapPower ?? 1,
      });
    }

    if (role === 'eye') {
      const albedo = await this.texOrNull(st.albedo, 'color', 'repeat');
      if (!albedo) return this.fallbackMaterial(m, app);
      const set: EyeTextureSet = {
        albedo,
        height: (await this.texOrNull(st.height, 'data', 'repeat')) ?? FALLBACK.black,
        normal: (await this.texOrNull(st.normal, 'data', 'repeat')) ?? FALLBACK.flatNormal,
        irisNormal: (await this.texOrNull(st.irisNormal, 'data', 'repeat')) ?? FALLBACK.flatNormal,
        orm: (await this.texOrNull(st.spec, 'data', 'repeat')) ?? FALLBACK.rawSpec,
      };
      return createEyeMaterial(this.ctx, set, {
        irisColor: wardrobeTint(app.eyeHex), irisMix: 1.0, zoom: 1.2, parallax: (extra.parallaxAmount && extra.parallaxAmount > 0) ? extra.parallaxAmount : 0.125,
      });
    }

    if (role === 'hair') {
      const isLash = lname.includes('eyelash') || lname.includes('lash');
      const albedo = await this.texOrNull(st.albedo, 'color', 'repeat');
      if (!albedo) return this.fallbackMaterial(m, app);
      const shift = (await this.texOrNull(st.shift, 'data', 'repeat')) ?? FALLBACK.neutralShift;
      let tint: THREE.Color;
      if (isLash) tint = new THREE.Color(1, 1, 1);
      else {
        const isBeard = lname.includes('beard') || lname.includes('moustache');
        const isBrow = lname.includes('brow');
        const hex = isBeard ? (app.beardHex ?? app.hairHex) : isBrow ? (app.eyebrowHex ?? app.hairHex) : app.hairHex;
        tint = wardrobeTint(hex, app.hairLighten ?? 0.12);
      }
      const set: HairTextureSet = { albedo, shift };
      return createHairMaterial(this.ctx, set, {
        tint,
        alphaCutoff: m.alphaTest ?? opts.alphaCutoffFallback ?? (isLash ? 0.588 : 0.3),
        gloss: isLash ? 0 : glossCoef, specCoef: isLash ? 0 : specCoef, furAxis: 'bitangent',
        sheen: isLash ? 0.02 : 0.10, anisoStrength: isLash ? 0 : 1.0,
        side: isLash ? THREE.DoubleSide : THREE.DoubleSide,
      });
    }

    if (role === 'standard' || role === 'metallic') {
      if (shader === 'notexture') return this.fallbackMaterial(m, app);
      const albedo = await this.texOrNull(st.albedo, 'color');
      if (!albedo) return this.fallbackMaterial(m, app);
      const isLips = shader === 'pbr_shading' && lname.includes('mouth');
      const metallic = role === 'metallic';
      const set: PbrTextureSet = {
        albedo,
        normal: (await this.texOrNull(st.normal, 'data')) ?? FALLBACK.flatNormal,
        orm: (await this.texOrNull(st.spec, 'data')) ?? FALLBACK.rawSpec,
      };
      let mask: THREE.Texture | undefined;
      if (!metallic && !isLips) mask = (await this.texOrNull(st.mask, 'data')) ?? undefined;
      if (mask) set.mask = mask;
      return createStandardPbrMaterial(this.ctx, set, {
        tint: isLips ? wardrobeTint(app.lipHex ?? '#c58c86', app.lipLighten ?? 0.14) : new THREE.Color(1, 1, 1),
        alphaCutoff: isLips ? (m.alphaTest ?? 0.039) : (m.alphaTest ?? 0),
        side: (isLips || doubleSided) ? THREE.DoubleSide : (opts.skinSide ?? THREE.FrontSide),
        metallic, rawSpecular: true, specularCoef: specCoef, glossCoef: glossCoef, aoCoef: aoCoef,
        normalStrength: extra.normalmapPower ?? 1,
        maskColorR: opts.maskColorR ?? new THREE.Color(1, 1, 1), maskColorG: opts.maskColorG ?? new THREE.Color(1, 1, 1),
        maskStrength: mask ? (opts.maskStrength ?? 1) : 0,
      });
    }

    return this.fallbackMaterial(m, app);
  }

  /** Build materials for every materialDef of a model, preserving manifest order. */
  async createModel(modelId: string, model: V3Model, opts: CreateModelOptions = {}): Promise<THREE.Material[]> {
    const lower = modelId.toLowerCase();
    const isBody = opts.isBody ?? (lower.startsWith('body_') || lower.startsWith('hands_') || lower.startsWith('feet_'));
    const out: THREE.Material[] = [];
    for (const m of model.materials ?? []) {
      const mat = await this.create(m, { ...opts, isBody });
      mat.name = m.name || mat.name;
      out.push(mat);
    }
    return out;
  }

  private fallbackMaterial(m: V3Material, app: WardrobeAppearance): THREE.Material {
    const c = classifyMaterial(m);
    const mat = new THREE.MeshStandardMaterial({
      name: `CW_Fallback:${m.name}`,
      color: c === 'hair' ? wardrobeTint(app.hairHex, 0.1) : c === 'skin' ? wardrobeTint(app.skinHex, 0.14) : new THREE.Color(0xcfc7bd),
      roughness: 0.7, metalness: 0.0,
    });
    mat.userData.cw = { kind: 'fallback', reason: `no albedo stem for shader=${m.shader ?? '?'}` };
    return mat;
  }

  /** Release loaded textures (call when the library is discarded). Shared FALLBACK textures are not disposed. */
  dispose(): void { for (const p of this.cache.values()) p.then((t) => t.dispose()).catch(() => {}); this.cache.clear(); }
}
