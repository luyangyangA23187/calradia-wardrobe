// Calradia Wardrobe research — local HDR → PMREM environment helper (Three.js r187).
// The HDR is a self-authored studio light rig (research/render/scripts/make_studio_hdr.py); no game
// asset is redistributed. Output envMap is a PMREM cube texture whose mip chain is sampled by the
// CW_* ShaderMaterials with textureLod(uEnvMap, dir, lod).
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export interface WardrobeEnvironment {
  /** Prefiltered PMREM cube texture; bind to RenderContext.envMap. */
  envMap: THREE.CubeTexture | THREE.Texture;
  /** Highest prefiltered mip index (r187 stores roughness levels in texture.mipmaps). */
  maxLod: number;
  /** Owns the PMREM render target; call when the renderer is disposed. */
  dispose(): void;
}

/**
 * Load an equirectangular Radiance .hdr file and prefilter it on the GPU with Three's PMREMGenerator.
 * Typical use:
 *   const env = await buildWardrobeEnvironment(renderer, '/assets/v3/env/studio_wardrobe.hdr');
 *   ctx.envMap = env.envMap; ctx.envMaxLod = env.maxLod; ctx.envIntensity = 0.9;
 *   scene.environment = env.envMap;            // lights legacy MeshStandardMaterial in the same scene
 *   renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
 */
export async function buildWardrobeEnvironment(
  renderer: THREE.WebGLRenderer,
  hdrUrl = '/staging/env/studio_wardrobe.hdr',
): Promise<WardrobeEnvironment> {
  const hdr = await new HDRLoader().loadAsync(hdrUrl);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(hdr);
  const envMap = rt.texture;
  envMap.name = 'wardrobe_studio_pmrem';
  const mips: any = (envMap as any).mipmaps;
  const maxLod = mips && mips.length ? mips.length - 1 : 5;
  (envMap as any).minFilter = THREE.LinearMipmapLinearFilter;
  hdr.dispose();
  pmrem.dispose();
  return {
    envMap: envMap as any,
    maxLod,
    dispose() { rt.dispose(); },
  };
}
