// Calradia Wardrobe — original-material renderer prototypes (Three.js r187, WebGL2).
// This is the integration-ready core: input is a set of already-loaded THREE.Texture + options,
// output is a ShaderMaterial replicating Bannerlord's shipped shader logic.
//
// Reference shaders (Bannerlord 1.5.7 install, `Shaders\Sources` next to the game exe):
//   standart.rsh / shared_pixel_functions.rsh / faceshader_high.rs / face.rsh / forward_face_functions.rsh
//   eye.rsh / eyeshader.rs / hair_shader_aniso.rs / hair_functions.rsh / pbr_metallic.rs
import * as THREE from 'three';

export const PI = Math.PI;

export interface LightDef { dir: THREE.Vector3; color: THREE.Color; intensity: number; }
export interface RenderContext {
  /** PMREM cube texture (three r187: WebGLCubeRenderTarget.texture with prefiltered mip levels). */
  envMap: THREE.CubeTexture | THREE.Texture;
  envMaxLod: number;
  envIntensity: number;
  lights: LightDef[];
  skinLut: THREE.DataTexture;
  /** Tangent-space normal maps from the DX-authored sources: pass -1 to flip green. */
  normalScaleY: number;
  white: THREE.Texture;
  black: THREE.Texture;
}

export interface SkinTextureSet {
  albedo: THREE.Texture; orm: THREE.Texture; normal: THREE.Texture;
  oldAlbedo?: THREE.Texture; oldNormal?: THREE.Texture;
}
export interface PbrTextureSet {
  albedo: THREE.Texture; orm: THREE.Texture; normal: THREE.Texture; mask?: THREE.Texture;
}
export interface EyeTextureSet {
  albedo: THREE.Texture; height: THREE.Texture; normal: THREE.Texture; irisNormal: THREE.Texture; orm: THREE.Texture;
}
export interface HairTextureSet { albedo: THREE.Texture; shift?: THREE.Texture; }

/** Radial-gaussian pre-integrated skin scattering LUT (x: N·L in [-1,1], y: curvature; R/G/B = wide→narrow diffusion). */
export function createSkinLut(width = 128, height = 64): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  const sigmaMax = [0.62, 0.36, 0.22];
  const N = 96;
  for (let y = 0; y < height; y++) {
    const curvature = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const ndl = -1 + (2 * x) / (width - 1);
      const theta = Math.acos(Math.min(1, Math.max(-1, ndl)));
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const sigma = 0.022 + curvature * sigmaMax[c];
        let sum = 0;
        for (let k = 0; k < N; k++) {
          const phi = -Math.PI + ((k + 0.5) / N) * 2 * Math.PI;
          const response = Math.max(0, Math.cos(theta + phi));
          const w = Math.exp(-(phi * phi) / (2 * sigma * sigma));
          sum += response * w;
        }
        const dphi = (2 * Math.PI) / N;
        const value = sum * dphi / (sigma * Math.sqrt(2 * Math.PI));
        data[i + c] = Math.round(Math.min(1, Math.max(0, value)) * 255);
      }
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = 'cw_skin_scattering_lut_128x64';
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */`
attribute vec3 aTangent;
attribute float aSign;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying float vSign;
varying vec2 vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  // CharacterV4's CW3M/CW2M geometries have no tangent stream yet: Three supplies (0,0,0) for a
  // missing aTangent. Do NOT normalize zero here (NaN); the fragment shader then derives the TBN
  // frame from screen-space derivatives of vWorldPos/vUv instead (cotangent frame, see cwc_tbn).
  vWorldTangent = dot(aTangent, aTangent) > 1e-12 ? normalize(mat3(modelMatrix) * aTangent) : vec3(0.0);
  vSign = aSign;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// ---- game-faithful BRDF helpers (shared_pixel_functions.rsh compute_lighting) ----
const FRAG_COMMON = /* glsl */`
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying float vSign;
varying vec2 vUv;
uniform vec3 uLightDir[3];
uniform vec3 uLightColor[3];
uniform samplerCube uEnvMap;
uniform float uEnvIntensity;   // 0 disables IBL (debug toggle)
uniform float uEnvMaxLod;
#define CWC_PI 3.141592653589793
float cwc_sat(float x) { return clamp(x, 0.0, 1.0); }
float cwc_pow5(float x) { float x2 = x * x; return x2 * x2 * x; }
// alpha = roughness^2, D uses alpha^2 (== roughness^4) exactly like the game's beckmannDistribution-equivalent GGX D.
float cwc_ggx(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / (CWC_PI * d * d);
}
// game: k = alpha * 0.5; G1 = NdotL / (NdotL * (1-k) + k); G = G1(NdotL) * G1(NdotV)
float cwc_smith(float NdotL, float NdotV, float roughness) {
  float k = roughness * roughness * 0.5;
  float gl = NdotL / (NdotL * (1.0 - k) + k);
  float gv = NdotV / (NdotV * (1.0 - k) + k);
  return gl * gv;
}
// Karis' analytic split-sum approximation (same one used by three's MeshStandardMaterial when no BRDF LUT is bound).
vec3 cwc_envBRDF(vec3 F0, float roughness, float NdotV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = roughness * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}
vec3 cwc_worldNormal() { return normalize(vWorldNormal); }
void cwc_tbn(out vec3 Nw, out vec3 Tw, out vec3 Bw) {
  Nw = normalize(vWorldNormal);
  if (dot(vWorldTangent, vWorldTangent) > 1e-10) {
    // Explicit per-vertex tangent stream (research POC geometry): game's TBN with sign.
    Tw = normalize(vWorldTangent - Nw * dot(vWorldTangent, Nw));
    Bw = normalize(cross(Nw, Tw)) * vSign;
  } else {
    // Fallback for geometries without aTangent: cotangent frame from derivatives of world position
    // and UV (Schüler / three's perturbNormal2Arb). Keeps normal mapping, eye parallax and hair
    // anisotropy working with CharacterV4's position/normal/uv-only CW3M meshes.
    vec3 dp1 = dFdx(vWorldPos);
    vec3 dp2 = dFdy(vWorldPos);
    vec2 duv1 = dFdx(vUv);
    vec2 duv2 = dFdy(vUv);
    vec3 dp2perp = cross(dp2, Nw);
    vec3 dp1perp = cross(Nw, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
    float t2 = dot(T, T), b2 = dot(B, B);
    if (t2 + b2 < 1e-16) {
      // Degenerate UV triangle (collapsed seam): pick an arbitrary orthogonal frame.
      vec3 up = abs(Nw.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      T = cross(up, Nw);
      B = cross(Nw, T);
      t2 = dot(T, T); b2 = dot(B, B);
    }
    float inv = inversesqrt(max(t2, b2));
    Tw = normalize(T * inv - Nw * dot(T * inv, Nw));
    Bw = normalize(B * inv - Nw * dot(B * inv, Nw));
  }
}
`;

// ---------------------------------------------------------------------------------------------
// 1) SKIN / BODY  (faceshader_high.rs + face.rsh + forward_face_functions.rsh)
//    d(sRGB) * tint, n (tangent, reconstructed Z), _s (R spec^2 -> F0, G gloss -> rough, B AO)
//    + pre-integrated skin scattering (curvature from fwidth(N)), back-light transmission, sheen.
// ---------------------------------------------------------------------------------------------
const SKIN_FRAG = /* glsl */`
${FRAG_COMMON}
uniform sampler2D uAlbedo;
uniform sampler2D uOrm;
uniform sampler2D uNormal;
uniform sampler2D uOldAlbedo;
uniform sampler2D uOldNormal;
uniform sampler2D uSkinLut;
uniform vec3 uTint;
uniform float uNormalStrength;
uniform float uNormalScaleY;
uniform float uOldness;
uniform float uSssEnabled;
uniform float uSssStrength;
uniform float uCurvatureScale;
uniform float uRawSpecular;   // 0 = packed ORM (R=AO,G=rough,B=spec), 1 = game raw _s (R=spec,G=gloss,B=AO)
uniform float uSpecCoef;
uniform float uGlossCoef;
uniform float uAoCoef;
void main() {
  vec3 albedo = texture2D(uAlbedo, vUv).rgb;
  if (uOldness > 0.001) albedo = mix(albedo, texture2D(uOldAlbedo, vUv).rgb, uOldness);
  albedo *= uTint;
  vec3 orm = texture2D(uOrm, vUv).rgb;
  float ao; float rough; float specRaw;
  if (uRawSpecular > 0.5) {
    // faceshader_high / face.rsh: spec.x = R*specularCoef, gloss.y = G*glossCoef, AO = B*ambientOcclusionCoef
    ao = clamp(orm.b * uAoCoef, 0.0, 1.0);
    float gloss = clamp(orm.g * uGlossCoef, 0.0, 1.0);
    rough = clamp(1.0 - gloss, 0.06, 1.0);
    specRaw = clamp(orm.r * uSpecCoef, 0.0, 1.0);
  } else {
    ao = clamp(orm.r * uAoCoef, 0.0, 1.0);
    rough = clamp(orm.g, 0.06, 1.0);
    specRaw = clamp(orm.b * uSpecCoef, 0.0, 1.0);
  }
  float spec2 = specRaw * specRaw;                    // game: specularity_info.x *= specularity_info.x (non-metal)
  vec3 nTS = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
  if (uOldness > 0.001) nTS = mix(nTS, texture2D(uOldNormal, vUv).xyz * 2.0 - 1.0, uOldness);
  vec2 nxy = nTS.xy * uNormalStrength;
  nxy.y *= uNormalScaleY;
  float nz = sqrt(max(1.0 - min(dot(nxy, nxy), 0.98), 0.0001));
  vec3 Nw; vec3 Tw; vec3 Bw; cwc_tbn(Nw, Tw, Bw);
  vec3 N = normalize(mat3(Tw, Bw, Nw) * vec3(nxy, nz));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);
  // construct_specular_color (non-metal): F0 = lerp(0.04, albedo / max(albedo.r,g,b), spec.x)
  vec3 F0 = mix(vec3(0.04), albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 0.0001), spec2);
  float glossTerm = cwc_sat((1.0 - rough) * 10.0);
  // screen-space curvature drives the multi-channel pre-integrated diffusion lookup
  float curvature = cwc_sat(length(fwidth(Nw)) * uCurvatureScale);
  vec3 direct = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(uLightDir[i]);
    vec3 lc = uLightColor[i];
    float dotNL = dot(N, L);
    float ndl = max(dotNL, 0.0);
    vec3 H = normalize(L + V);
    float NdotH = cwc_sat(dot(N, H));
    float VdotH = cwc_sat(dot(V, H));
    float D = cwc_ggx(NdotH, rough);
    float G = cwc_smith(ndl, NdotV, rough);
    // non-metal Fresnel: F0 + (max(gloss, F0) - F0) * (1 - VdotH)^5
    vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * cwc_pow5(1.0 - VdotH);
    vec3 spec = (D * G * F) / (4.0 * CWC_PI) * glossTerm;
    vec3 lut = texture2D(uSkinLut, vec2(dotNL * 0.5 + 0.5, curvature)).rgb;
    // pre-integrated diffusion: lut already includes the red wide / blue narrow sigma split; the
    // 1.25 gain compensates for averaging the Gaussian over the hemisphere (keeps lit energy equal).
    vec3 diffTerm = mix(vec3(ndl), lut * 1.25, uSssEnabled);
    vec3 diff = (albedo / CWC_PI) * cwc_sat(1.0 - 1.5 * spec2) * diffTerm;
    vec3 trans = vec3(0.0);
    if (uSssEnabled > 0.001) {
      // thin silhouette regions scatter back-light (Jensen-style transmittance)
      float thin = 0.35 + 0.65 * curvature;
      float back = pow(cwc_sat(dot(V, normalize(-L + N * 0.35))), 3.0);
      trans = albedo * vec3(1.0, 0.28, 0.13) * (back * thin * 2.2 * uSssStrength);
    }
    direct += (diff + spec * ndl + trans) * lc;
  }
  // IBL from the local HDR studio (PMREM): diffuse at max mip, specular at roughness-driven mip.
  vec3 irradiance = textureLod(uEnvMap, N, uEnvMaxLod).rgb * CWC_PI * uEnvIntensity;
  vec3 R = reflect(-V, N);
  R = normalize(mix(R, N, pow(rough, 4.0)));
  vec3 prefiltered = textureLod(uEnvMap, R, uEnvMaxLod * rough * (2.0 - rough)).rgb * uEnvIntensity;
  vec3 specIBL = prefiltered * cwc_envBRDF(F0, rough, NdotV);
  // irradiance already carries the PI factor (three getIBLIrradiance); Lambert BRDF = albedo / PI.
  vec3 ambient = irradiance * albedo * (1.0 - spec2) / CWC_PI + specIBL * ao;
  ambient *= mix(1.0, ao, 0.85);                       // B channel: ambient occlusion
  // warm grazing sheen + soft ambient blood-scatter (skin only)
  float sheen = pow(1.0 - cwc_sat(NdotV), 2.5) * 0.11;
  ambient += albedo * vec3(1.0, 0.40, 0.22) * (0.05 + sheen + 0.07 * pow(1.0 - cwc_sat(NdotV), 2.0)) * uSssEnabled * uSssStrength;
  vec3 color = direct + ambient;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSkinMaterial(ctx: RenderContext, tex: SkinTextureSet, opts: {
  tint: THREE.Color; oldness?: number; sss?: boolean; sssStrength?: number; side?: THREE.Side;
  oldTint?: THREE.Color;
  /** Pass the raw game specular map (R=specular strength, G=gloss, B=AO) instead of a repacked ORM. */
  rawSpecular?: boolean; specularCoef?: number; glossCoef?: number; aoCoef?: number; curvatureScale?: number;
  normalStrength?: number;
}) {
  const oldness = opts.oldness ?? 0;
  const mat = new THREE.ShaderMaterial({
    name: 'CW_SkinPBR',
    vertexShader: VERT,
    fragmentShader: SKIN_FRAG,
    side: opts.side ?? THREE.FrontSide,
    uniforms: {
      ...lightUniforms(ctx),
      uAlbedo: { value: tex.albedo }, uOrm: { value: tex.orm }, uNormal: { value: tex.normal },
      uOldAlbedo: { value: tex.oldAlbedo ?? ctx.white }, uOldNormal: { value: tex.oldNormal ?? ctx.white },
      uSkinLut: { value: ctx.skinLut },
      uTint: { value: opts.tint.clone() },
      uNormalStrength: { value: opts.normalStrength ?? 1.0 }, uNormalScaleY: { value: ctx.normalScaleY },
      uOldness: { value: oldness },
      uSssEnabled: { value: opts.sss === false ? 0 : 1 }, uSssStrength: { value: opts.sssStrength ?? 1.0 },
      uCurvatureScale: { value: opts.curvatureScale ?? 24.0 },
      uRawSpecular: { value: opts.rawSpecular ? 1 : 0 },
      uSpecCoef: { value: opts.specularCoef ?? 1.0 }, uGlossCoef: { value: opts.glossCoef ?? 1.0 },
      uAoCoef: { value: opts.aoCoef ?? 1.0 },
    },
  });
  mat.userData.cw = { kind: 'skin', baseEnvIntensity: ctx.envIntensity };
  return mat;
}

// ---------------------------------------------------------------------------------------------
// 2) STANDARD PBR: mouth / armour  (standart.rsh + shared_pixel_functions.rsh compute_lighting)
//    Game raw `_s`: R=specular strength (or metalness for pbr_metallic), G=gloss, B=AO (standart.rsh:1148-1207).
//    Pass rawSpecular:true + specularCoef/glossCoef/aoCoef to bind the raw WebP directly; otherwise bind a
//    repacked ORM (R=AO, G=roughness, B=spec). Optional double-colormap mask (_c) multiplies albedo by
//    mix(1, color, sqrt(mask.r/g)) — the tint multiplier applied to a `multiply` colormap texture.
// ---------------------------------------------------------------------------------------------
const STANDARD_FRAG = /* glsl */`
${FRAG_COMMON}
uniform sampler2D uAlbedo;
uniform sampler2D uOrm;
uniform sampler2D uNormal;
uniform sampler2D uMask;
uniform vec3 uTint;
uniform vec3 uMaskColorR;
uniform vec3 uMaskColorG;
uniform float uMaskStrength;
uniform float uAlphaCutoff;
uniform float uNormalStrength;
uniform float uNormalScaleY;
uniform float uUseMetallic;
uniform float uRawSpecular;   // 0 = packed ORM, 1 = game raw _s (R=spec/metal,G=gloss,B=AO)
uniform float uSpecCoef;
uniform float uGlossCoef;
uniform float uAoCoef;
void main() {
  vec4 albedoSample = texture2D(uAlbedo, vUv);
  if (albedoSample.a < uAlphaCutoff) discard;
  vec3 albedo = albedoSample.rgb * uTint;
  #ifdef CW_MASK
    vec4 mk = texture2D(uMask, vUv);
    albedo *= mix(vec3(1.0), uMaskColorR, sqrt(cwc_sat(mk.r)) * uMaskStrength);
    albedo *= mix(vec3(1.0), uMaskColorG, sqrt(cwc_sat(mk.g)) * uMaskStrength);
  #endif
  vec3 orm = texture2D(uOrm, vUv).rgb;
  float ao; float rough; float specRaw;
  if (uRawSpecular > 0.5) {
    ao = clamp(orm.b * uAoCoef, 0.0, 1.0);
    float gloss = clamp(orm.g * uGlossCoef, 0.0, 1.0);
    rough = clamp(1.0 - gloss, 0.045, 1.0);
    specRaw = clamp(orm.r * uSpecCoef, 0.0, 1.0);   // spec strength, or metalness when uUseMetallic
  } else {
    ao = clamp(orm.r * uAoCoef, 0.0, 1.0);
    rough = clamp(orm.g, 0.045, 1.0);
    specRaw = clamp(orm.b * uSpecCoef, 0.0, 1.0);
  }
  vec3 nTS = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
  vec2 nxy = nTS.xy * uNormalStrength; nxy.y *= uNormalScaleY;
  nxy = clamp(nxy, vec2(-0.985), vec2(0.985));
  float nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0001));
  vec3 Nw; vec3 Tw; vec3 Bw; cwc_tbn(Nw, Tw, Bw);
  vec3 N = normalize(mat3(Tw, Bw, Nw) * vec3(nxy, nz));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);
  vec3 F0; float brdfRough; float diffuseWeight; float specScale;
  if (uUseMetallic > 0.5) {
    // pbr_metallic.rs (USE_METALLIC_WORKFLOW 1): F0=lerp(.04, albedo, metalness); alpha=(0.5+rough*0.5)^2
    float metal = specRaw;
    F0 = mix(vec3(0.04), albedo, metal);
    brdfRough = 0.5 + rough * 0.5;
    diffuseWeight = 1.0 - metal;
    specScale = cwc_sat((1.0 - rough) * 10.0);
  } else {
    float spec2 = specRaw * specRaw;
    F0 = mix(vec3(0.04), albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 0.0001), spec2);
    brdfRough = rough;
    diffuseWeight = cwc_sat(1.0 - 1.5 * spec2);
    specScale = cwc_sat((1.0 - rough) * 10.0);
  }
  vec3 direct = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(uLightDir[i]); vec3 lc = uLightColor[i];
    float ndl = cwc_sat(dot(N, L));
    vec3 H = normalize(L + V);
    float NdotH = cwc_sat(dot(N, H)); float VdotH = cwc_sat(dot(V, H));
    float D = cwc_ggx(NdotH, brdfRough);
    float G = cwc_smith(ndl, NdotV, brdfRough);
    vec3 F;
    if (uUseMetallic > 0.5) F = F0 + (vec3(1.0) - F0) * cwc_pow5(1.0 - VdotH);
    else F = F0 + (max(vec3(1.0 - rough), F0) - F0) * cwc_pow5(1.0 - VdotH);
    vec3 spec = (D * G * F) / (4.0 * CWC_PI) * specScale;
    vec3 diff = (albedo / CWC_PI) * diffuseWeight;
    direct += (diff + spec) * ndl * lc;
  }
  vec3 irradiance = textureLod(uEnvMap, N, uEnvMaxLod).rgb * CWC_PI * uEnvIntensity;
  vec3 R = reflect(-V, N); R = normalize(mix(R, N, pow(rough, 4.0)));
  vec3 prefiltered = textureLod(uEnvMap, R, uEnvMaxLod * rough * (2.0 - rough)).rgb * uEnvIntensity;
  vec3 specIBL = prefiltered * cwc_envBRDF(F0, rough, NdotV);
  vec3 ambient = irradiance * albedo * diffuseWeight / CWC_PI + specIBL * ao;
  ambient = ambient * mix(1.0, ao, 0.85);
  vec3 color = direct + ambient;
  gl_FragColor = vec4(color, albedoSample.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createStandardPbrMaterial(ctx: RenderContext, tex: PbrTextureSet, opts: {
  tint?: THREE.Color; alphaCutoff?: number; side?: THREE.Side; metallic?: boolean; mask?: THREE.Texture;
  maskColorR?: THREE.Color; maskColorG?: THREE.Color; maskStrength?: number;
  rawSpecular?: boolean; specularCoef?: number; glossCoef?: number; aoCoef?: number; normalStrength?: number;
}) {
  const mat = new THREE.ShaderMaterial({
    name: opts.metallic ? 'CW_StandardPBR_Metallic' : 'CW_StandardPBR_Specular',
    vertexShader: VERT, fragmentShader: STANDARD_FRAG,
    side: opts.side ?? THREE.FrontSide,
    defines: tex.mask ? { CW_MASK: '' } : {},
    uniforms: {
      ...lightUniforms(ctx),
      uAlbedo: { value: tex.albedo }, uOrm: { value: tex.orm }, uNormal: { value: tex.normal },
      uMask: { value: tex.mask ?? ctx.white },
      uTint: { value: (opts.tint ?? new THREE.Color(1, 1, 1)).clone() },
      uMaskColorR: { value: (opts.maskColorR ?? new THREE.Color(1, 1, 1)).clone() },
      uMaskColorG: { value: (opts.maskColorG ?? new THREE.Color(1, 1, 1)).clone() },
      uMaskStrength: { value: opts.maskStrength ?? 1.0 },
      uAlphaCutoff: { value: opts.alphaCutoff ?? 0.0 },
      uNormalStrength: { value: opts.normalStrength ?? 1.0 }, uNormalScaleY: { value: ctx.normalScaleY },
      uUseMetallic: { value: opts.metallic ? 1 : 0 },
      uRawSpecular: { value: opts.rawSpecular ? 1 : 0 },
      uSpecCoef: { value: opts.specularCoef ?? 1.0 }, uGlossCoef: { value: opts.glossCoef ?? 1.0 },
      uAoCoef: { value: opts.aoCoef ?? 1.0 },
    },
  });
  mat.userData.cw = { kind: 'standard', baseEnvIntensity: ctx.envIntensity };
  return mat;
}

// ---------------------------------------------------------------------------------------------
// 3) EYE  (eye.rsh + eyeshader.rs): UV zoom about centre with REPEAT wrap, height parallax,
//    primary normal (eye_a_n -> wet sclera/cornea) for specular, secondary normal (eye_a_n2 iris)
//    for diffuse, F0=mix(.04,1,spec) from eye_a_s R, roughness=1-gloss.
// ---------------------------------------------------------------------------------------------
const EYE_FRAG = /* glsl */`
${FRAG_COMMON}
uniform sampler2D uAlbedo;
uniform sampler2D uHeight;
uniform sampler2D uNormal;
uniform sampler2D uIrisNormal;
uniform sampler2D uOrm;
uniform vec3 uTint;
uniform vec3 uIrisColor;
uniform float uIrisMix;
uniform float uZoom;
uniform float uParallax;
uniform float uNormalStrength;
uniform float uNormalScaleY;
vec3 cwc_reconNormal(vec2 xy) {
  float l2 = min(dot(xy, xy), 0.985);
  return vec3(xy, sqrt(max(1.0 - l2, 0.0001)));
}
void main() {
  vec3 Nw; vec3 Tw; vec3 Bw; cwc_tbn(Nw, Tw, Bw);
  mat3 TBN = mat3(Tw, Bw, Nw);
  vec3 V = normalize(cameraPosition - vWorldPos);
  // eye.rsh:11  In.tex_coord.xy = ((uv * 2 - 1) * 1.20) * 0.5 - 0.5   (valid because eye maps use repeat wrapping)
  vec2 uvw = ((vUv * 2.0 - 1.0) * uZoom) * 0.5 - 0.5;
  float h = texture2D(uHeight, uvw).r;
  vec3 eyeSpaceV = normalize(vec3(dot(Tw, V), dot(Bw, V), dot(Nw, V)));
  vec2 puv = uvw - eyeSpaceV.xy * h * uParallax;
  vec2 nxy = (texture2D(uNormal, puv).xy * 2.0 - 1.0) * uNormalStrength;
  nxy.y *= uNormalScaleY; nxy = clamp(nxy, vec2(-0.9), vec2(0.9));
  vec3 N = normalize(TBN * cwc_reconNormal(nxy));
  vec2 ixy = (texture2D(uIrisNormal, puv).xy * 2.0 - 1.0) * uNormalStrength;
  ixy.y *= uNormalScaleY; ixy = clamp(ixy, vec2(-0.9), vec2(0.9));
  vec3 N2 = normalize(TBN * cwc_reconNormal(ixy));
  vec3 baseAlb = texture2D(uAlbedo, puv).rgb * uTint;
  // iris tint (same palette as production's makeEyeTexture). Measured on eye_a_d (512²):
  // pupil radius ≈0.072, iris outer limbal ring ≈0.156; the mask uses the un-parallaxed UV so it
  // stays locked to the iris while the pupil shifts with view.
  // game's zoomed UV is centred on -0.5 (equivalent to +0.5 only through REPEAT wrap), so wrap before measuring.
  float rr = length(fract(uvw) - 0.5);
  float pupil = smoothstep(0.060, 0.080, rr);
  float limbal = 1.0 - smoothstep(0.140, 0.160, rr);
  float irisMask = pupil * limbal * uIrisMix;
  float lum = dot(baseAlb, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = uIrisColor * (0.45 + lum * 6.0);
  vec3 albedo = mix(baseAlb, mix(baseAlb * 0.55, tinted, 0.88), irisMask);
  vec3 orm = texture2D(uOrm, uvw).rgb;
  float specRaw = clamp(orm.r, 0.0, 1.0);
  float rough = clamp(1.0 - orm.g, 0.03, 1.0);
  vec3 F0 = mix(vec3(0.04), vec3(1.0), specRaw);     // eye.rsh: lerp(0.04, 1, spec.x) — no squaring for eyes
  float NdotV = max(dot(N, V), 0.001);
  vec3 direct = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(uLightDir[i]); vec3 lc = uLightColor[i];
    vec3 H = normalize(L + V);
    float ndlSpec = cwc_sat(dot(N, L));
    float ndlDiff = cwc_sat(dot(N2, L));               // diffuse uses the iris/secondary normal
    float NdotH = cwc_sat(dot(N, H)); float VdotH = cwc_sat(dot(V, H));
    float D = cwc_ggx(NdotH, rough);
    float G = cwc_smith(ndlSpec, NdotV, rough);
    vec3 F = F0 + (vec3(1.0) - F0) * cwc_pow5(1.0 - VdotH);
    vec3 spec = (D * G * F) / (4.0 * CWC_PI);
    vec3 diff = albedo / CWC_PI;
    direct += (diff * ndlDiff + spec * ndlSpec) * lc;
  }
  vec3 irradiance = textureLod(uEnvMap, N2, uEnvMaxLod).rgb * CWC_PI * uEnvIntensity;
  vec3 R = reflect(-V, N);
  vec3 prefiltered = textureLod(uEnvMap, R, uEnvMaxLod * rough * (2.0 - rough)).rgb * uEnvIntensity;
  vec3 specIBL = prefiltered * cwc_envBRDF(F0, rough, NdotV);
  vec3 color = direct + irradiance * albedo / CWC_PI + specIBL;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEyeMaterial(ctx: RenderContext, tex: EyeTextureSet, opts: {
  tint?: THREE.Color; irisColor: THREE.Color; irisMix?: number; zoom?: number; parallax?: number;
}) {
  const mat = new THREE.ShaderMaterial({
    name: 'CW_EyePBR',
    vertexShader: VERT, fragmentShader: EYE_FRAG,
    uniforms: {
      ...lightUniforms(ctx),
      uAlbedo: { value: tex.albedo }, uHeight: { value: tex.height }, uNormal: { value: tex.normal },
      uIrisNormal: { value: tex.irisNormal }, uOrm: { value: tex.orm },
      uTint: { value: (opts.tint ?? new THREE.Color(1, 1, 1)).clone() },
      uIrisColor: { value: opts.irisColor.clone() }, uIrisMix: { value: opts.irisMix ?? 1.0 },
      uZoom: { value: opts.zoom ?? 1.2 }, uParallax: { value: opts.parallax ?? 0.125 },
      uNormalStrength: { value: 1.0 }, uNormalScaleY: { value: ctx.normalScaleY },
    },
  });
  mat.userData.cw = { kind: 'eye', baseEnvIntensity: ctx.envIntensity };
  return mat;
}

// ---------------------------------------------------------------------------------------------
// 4) HAIR / EYEBROWS / BEARDS / EYELASHES  (hair_shader_aniso.rs + hair_functions.rsh)
//    albedo alpha cutout * tint, two shifted anisotropic lobes driven by hair_shift.r/g (uv*0.2 / uv*7),
//    wrapped diffuse with scatter colour. Tangents: world bipormal = strand/fur direction.
// ---------------------------------------------------------------------------------------------
const HAIR_FRAG = /* glsl */`
${FRAG_COMMON}
uniform sampler2D uAlbedo;
uniform sampler2D uShift;
uniform vec3 uTint;
uniform float uAlphaCutoff;
uniform float uHairGloss;
uniform float uHairSpecCoef;
uniform float uAnisoStrength;
uniform float uFurAxis;       // 0 = bitangent (game's TBN[1], default), 1 = tangent
uniform float uSheen;
float cwc_anisoTerm(vec3 T, vec3 H, float exponent) {
  float d = dot(T, H);
  return smoothstep(-1.0, 0.0, d) * pow(sqrt(max(1.0 - d * d, 0.0)), exponent);
}
void main() {
  vec4 tex = texture2D(uAlbedo, vUv);
  float alpha = tex.a;
  if (alpha < uAlphaCutoff) discard;
  vec3 albedo = tex.rgb * uTint;
  vec3 Nw; vec3 Tw; vec3 Bw; cwc_tbn(Nw, Tw, Bw);
  vec3 N = Nw;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = max(dot(N, V), 0.001);
  vec3 fur = uFurAxis < 0.5 ? Bw : Tw;
  float shiftRaw = texture2D(uShift, vUv * 0.2).r;
  float tangentShift = shiftRaw * 2.0 - 1.0;
  float secondMask = texture2D(uShift, vUv * 7.0).g;
  float p = pow(2.0, 10.0 * uHairGloss);
  float lumTint = clamp(dot(uTint, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  // base specular color: 4 * albedo * lerp(3, 1, luminance(mesh_factor_color)) for a fresh (non-grey) hairstyle
  vec3 specCol = albedo * 4.0 * mix(3.0, 1.0, lumTint);
  vec3 scatterColor = mix(vec3(0.992, 0.808, 0.518), normalize(albedo + vec3(1e-5)), 0.5);
  vec3 direct = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(uLightDir[i]); vec3 lc = uLightColor[i];
    float ndl = cwc_sat(dot(N, L));
    float ndlWrapped = cwc_sat((dot(N, L) + 0.2) / 1.2);
    vec3 H = normalize(L + V);
    float warp = (2.0 * secondMask - 1.0) * (-0.2);
    vec3 T1 = normalize(fur + N * (warp + tangentShift * 0.46));
    vec3 T2 = normalize(fur + N * (warp + tangentShift * 0.511872));
    float s1 = cwc_anisoTerm(T1, H, p * 4.0 * 0.13) * 5.8;
    float s2 = cwc_anisoTerm(T2, H, p * 4.0 * 0.0153) * 5.8;
    vec3 spec = (specCol * s1 + specCol * s2 * secondMask) * (uHairSpecCoef * 0.05 * uAnisoStrength);
    vec3 scatterLight = clamp(scatterColor + vec3(ndl), 0.0, 1.0);
    vec3 diff = albedo * scatterLight * ndlWrapped / CWC_PI;
    direct += (diff + spec * (ndl / CWC_PI)) * lc;
  }
  vec3 irradiance = textureLod(uEnvMap, N, uEnvMaxLod).rgb * CWC_PI * uEnvIntensity;
  vec3 ambient = irradiance * albedo * (0.85 / CWC_PI);
  // soft sheen on strands so hair doesn't go flat between highlights (IBL only)
  vec3 R = reflect(-V, normalize(N + fur * 0.35));
  vec3 prefiltered = textureLod(uEnvMap, R, uEnvMaxLod * (1.0 - 0.45 * uHairGloss) * (0.6)).rgb * uEnvIntensity;
  ambient += prefiltered * mix(vec3(1.0), albedo * 3.0 + 0.15, 0.5) * uSheen * pow(1.0 - cwc_sat(NdotV), 2.0);
  vec3 color = direct + ambient;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createHairMaterial(ctx: RenderContext, tex: HairTextureSet, opts: {
  tint: THREE.Color; alphaCutoff: number; gloss?: number; specCoef?: number; furAxis?: 'bitangent' | 'tangent';
  sheen?: number; anisoStrength?: number; side?: THREE.Side;
}) {
  const mat = new THREE.ShaderMaterial({
    name: 'CW_HairAniso',
    vertexShader: VERT, fragmentShader: HAIR_FRAG,
    side: opts.side ?? THREE.DoubleSide,
    alphaToCoverage: true,
    uniforms: {
      ...lightUniforms(ctx),
      uAlbedo: { value: tex.albedo }, uShift: { value: tex.shift ?? ctx.white },
      uTint: { value: opts.tint.clone() },
      uAlphaCutoff: { value: opts.alphaCutoff },
      uHairGloss: { value: opts.gloss ?? 0.9 }, uHairSpecCoef: { value: opts.specCoef ?? 0.7 },
      uAnisoStrength: { value: opts.anisoStrength ?? 1.0 },
      uFurAxis: { value: opts.furAxis === 'tangent' ? 1 : 0 },
      uSheen: { value: opts.sheen ?? 0.10 },
    },
  });
  mat.userData.cw = { kind: 'hair', baseEnvIntensity: ctx.envIntensity };
  return mat;
}

function lightUniforms(ctx: RenderContext) {
  const dirs: THREE.Vector3[] = [], cols: THREE.Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const l = ctx.lights[i] ?? { dir: new THREE.Vector3(0, 1, 0), color: new THREE.Color(0, 0, 0), intensity: 0 };
    dirs.push(l.dir.clone().normalize());
    cols.push(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity));
  }
  return {
    uLightDir: { value: dirs }, uLightColor: { value: cols },
    uEnvMap: { value: ctx.envMap }, uEnvIntensity: { value: ctx.envIntensity }, uEnvMaxLod: { value: ctx.envMaxLod },
  };
}
