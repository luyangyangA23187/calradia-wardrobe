# CharacterV4 — integration handoff (ready to import)

Module: [`src/core/v4/character.ts`](../../src/core/v4/character.ts) (only production-source file added). Self-test: `node research/rig4/selftest.mjs` → **72/72 passed**, evidence in `research/rig4/selftest-result.json`.

```ts
import * as THREE from 'three';
import { CharacterV4 } from './core/v4/character';
import type { V4MaterialProvider } from './core/v4/character';

const mats = new V4MaterialLibrary();          // has createModelMaterials(modelId, def) + updateAppearance?(patch)
await mats.init(renderer);                     // V4MaterialLibrary handles alphaTest / texture loading itself
const ch = new CharacterV4({ materialLibrary: mats, gender: 'female' });
stage.add(ch.root);                            // root is a THREE.Group; ch.root.position/rotation/scale are yours
await ch.init();                               // async fetch of catalog.json, models.json, spec.json + build
await ch.setOutfit({ body: 'sturgia_cavalry_armor', head: 'mp_aserai_civil_d_hscarf' });
await ch.setGender('male'); await ch.setSlim(true);
await ch.setAppearance({ hair: 'female_hair_l', eyebrow: 'female_xxeyebrow_2', skinHex: '#...' });
ch.setFaceValues({ face_width: 65, nose_size: 40 });   // 0–100 sliders (also array / byId / byTimePoint / bySlot)
ch.update(dt);                                 // no-op (rest A-pose is static); call for forward compatibility
// teardown: ch.dispose()
```

Options: `baseUrl` (default `${BASE_URL}assets/v4/`), `specUrl`, or inject preloaded `{catalog, models, spec}`. `materials` is an alias of `materialLibrary`. `faceValueScale: 'slider100' | 'unit'`. `faceWeightMode: 'native' | 'centered'` (default native). `morphMode: 'auto' | 'cpu' | 'gpu'` (default auto: custom ShaderMaterial provider → CPU bake; built-in materials → GPU morph targets; GPU needs custom provider that sets `morphTargets` on its material). Diagnostics callback is **`onWarn?: (message: string) => void`**; accumulated messages are in `ch.notices`.

Layer groups (`ch.root.children` keyed by `ch.parts`): **`skinBody, skinHands, skinFeet, head, hair, beard, eyebrow, equipment`**, where `ch.parts.equipment` is `{ head, cape, body, hands, legs }` (each a `THREE.Group`). `ch.parts.head` holds all head submeshes (skin / eyes / mouth / eyelashes) via per-submesh `drawRange`. `ch.object` is an alias of `ch.root`. Outfit slots: `head|cape|body|hands|legs`.

| method | purpose |
|---|---|
| `init(): Promise<this>` | load JSON, build default look |
| `setOutfit(patch)`, `updateOutfit(patch)`, `setOutfitSlot(slot,id|null)`, `setGender('male'\|'female')`, `setSlim(bool)`, `setBodyBuild({slim})`, `setAppearance(patch)` | async, diffed rebuilds |
| `setFaceValues(values)`, `setFaceFromValues(values)`, `setFaceFromCode(input, values?)` | head morphs; `setFaceFromCode` returns `{code, appliedMorphs, reason?}` |
| `getResolvedModels()` | `{head, headSubmeshes[], body, hands, feet, hair, beard, eyebrow, headArmor, bodyArmor, handsArmor, legsArmor, cape}` |
| `getSkinMask()` | `{head, body, hands, legs, underwear}` visibility flags |
| `getName/setName`, `getGender/isSlim/getOutfit/getAppearance`, `getFaceCode`, `getSkinSpec`, `getDeformKeys`, `getMorphNames`, `getMorphWeights`, `getResolvedMorphMode`, `dispose` | |
| pure helpers | `pickArmorVariantId(models, armorRecord, gender, slim, log?)`, `computeSkinMask(catalog, outfit)`, `resolveFaceMorphWeights(skinSpec, values, scale, mode)`, `getArmorAttr(record,key)` |

Rules implemented from decompiled native code:
- Armor variant: `isFemale = gender==='female' && has_gender_variations !== 'false'`; try `<base>_female` (isFemale) / `<base>_male`; then `_converted_slim`/`_converted` if isFemale else `_slim`/base; fallback base. (native `ItemObjectViewExtensions.cs:42-72`).
- Skin mask: start all visible; AND each equipped armor slot's mask (`covers_head/body/hands/legs` true → that bit false). In `applyMask()`: `skinBody.visible=mask.body`, `skinHands=mask.hands`, `skinFeet=mask.legs`, and `head` plus `hair`/`beard`/`eyebrow` groups `visible=mask.head`. `underwear` never cleared.
- Hair: `hair_cover_type=all` → hidden; `type1..4` → `<hair>_typeN` when present (else keep).
- Head submeshes: one shared CW3M geometry with `drawRange` per submesh; material indices per submesh; 101 morph targets (Basis + 100).
- Morph weights: `weight[keyTimePoint] = s*(keyMax−keyMin)+keyMin`, `s = value/100` (native). `centered`: `(s−0.5)*(max−min)`.
- `setFaceFromCode` does **not** decode face codes; without `values` it applies none and reports a notice.

Known gaps / data issues:
1. **v4 `models.json` contains no `_slim` / `_converted` / `_converted_slim` model ids**; everything resolves to base meshes. Variant selector is unit-tested with synthetic models only. Re-export the TPAC slim/gender variants to make gender & slim switching physical.
2. Real outfit coverage tested on `sturgia_cavalry_armor` (covers_body true hides body; belt clipping control reproduced without mask), `fine_southern_dress` (covers_body=false keeps body).
3. `Beard` cover path is implemented but was not exercised against real v4 beard assets (no resolved beard candidate in test).
4. A pre-existing project typecheck error remains outside this module: `src/core/assetLoaderV3.ts(105,5): error TS6133: 'modelsCacheValue' is declared but its value is never read.` `character.ts` itself typechecks clean.
5. `update(dt)` is a no-op: native rest A-pose only, no skeletal animation.
