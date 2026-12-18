/**
 * v4 full equipment / appearance catalog — pure data layer, no Three.js, no UI.
 *
 * Source of truth:
 *   public/assets/v4/catalog.json   (1300 canonical armor rows, 10 skins, 328 appearance items)
 *   public/assets/v4/models.json    (1056 exported model descriptors, keys match mesh names)
 *
 * The canonical v4 world has FIVE native armor slots: head / cape / body / hands / legs.
 * This module presents SIX wardrobe tabs by mirroring every native Cape item into the
 * `cape` and `shoulder` tabs. The item is one object, counted once in `items`, and the
 * same object reference appears in both `itemsBySlot.cape` and `itemsBySlot.shoulder`.
 * Never use itemsBySlot.*.length summed as a unique count; use `items.length` / `counts`.
 */

export const WARDROBE_SLOTS = ['head', 'cape', 'shoulder', 'body', 'hands', 'legs'] as const;
export type WardrobeSlot = (typeof WARDROBE_SLOTS)[number];

/** Slots that exist as actual ArmorComponent slots in Bannerlord 1.5.7 item XML. */
export const NATIVE_ARMOR_SLOTS = ['head', 'cape', 'body', 'hands', 'legs'] as const;
export type NativeArmorSlot = (typeof NATIVE_ARMOR_SLOTS)[number];

export const WARDROBE_SLOT_LABELS_ZH: Readonly<Record<WardrobeSlot, string>> = Object.freeze({
  head: '头盔',
  cape: '披风',
  shoulder: '肩甲',
  body: '身甲',
  hands: '手甲',
  legs: '腿甲',
});

export const NATIVE_ARMOR_SLOT_LABELS_ZH: Readonly<Record<NativeArmorSlot, string>> = Object.freeze({
  head: '头部 HeadArmor',
  cape: '披风/肩部 Cape',
  body: '身甲 BodyArmor',
  hands: '手甲 HandArmor',
  legs: '腿甲 LegArmor',
});

export const MODULE_SHORT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  Native: '原版 Native',
  SandBoxCore: '沙盒核心 SandBoxCore',
  SandBox: '沙盒 SandBox',
  StoryMode: '剧情 StoryMode',
  NavalDLC: '海战 DLC NavalDLC',
  CalradiaKingdomExpansion: 'CKE',
  AffixLoot: 'AffixLoot',
  LivingCharacters: 'LivingCharacters',
  MultipleFix: 'MultipleFix',
  Coop: 'Coop',
  CoopBattleImmersion: 'CoopBattleImmersion',
});

export const SKIN_CHOICE_KINDS = ['hair', 'eyebrow', 'beard', 'tattoo'] as const;
export type SkinChoiceKind = (typeof SKIN_CHOICE_KINDS)[number];
export const SKIN_COLOR_KEYS = ['hair', 'skin', 'eye', 'tattoo'] as const;
export type SkinColorKey = (typeof SKIN_COLOR_KEYS)[number];
export const SKIN_CHOICE_LABELS_ZH: Readonly<Record<SkinChoiceKind, string>> = Object.freeze({
  hair: '发型',
  eyebrow: '眉毛',
  beard: '胡须',
  tattoo: '纹身',
});

export type Gender = 'male' | 'female';
export type Fit = 'native' | 'cross';
export type StarterTheme =
  | 'empire' | 'vlandia' | 'battania' | 'sturgia' | 'aserai' | 'khuzait'
  | 'nord' | 'rhodok' | 'native' | 'romance';

/** Blinn-Phong-era UI colour triplet [r,g,b], each 0..1 (parser accepts out-of-range values too). */
export type RGB = [number, number, number];

// ---------------------------------------------------------------------------
// Raw JSON contracts (kept structural on purpose: unknown XML attributes stay intact)
// ---------------------------------------------------------------------------

export interface RawMeshRef {
  name: string;
  field?: string;
  category?: string;
  found?: boolean;
  guid?: string;
  assetModule?: string;
  candidateCount?: number;
  [key: string]: unknown;
}

export interface V4RawArmorItem {
  id: string;
  kind?: string;
  module: string;
  moduleKind?: string;
  file?: string;
  type: string;
  typeCanonical?: string;
  category?: string;
  nativeSlot: NativeArmorSlot;
  armorValue?: number;
  armorStatField?: string;
  wardrobeSlots?: string[];
  name?: string;
  nameZh?: string;
  nameEn?: string;
  nameRaw?: string;
  zhMissing?: boolean;
  attrs?: Record<string, unknown>;
  armor?: Record<string, unknown>;
  components?: Array<Record<string, unknown>>;
  meshRefs?: RawMeshRef[];
  equippedMesh?: string;
  additionalMaterialRefs?: unknown[];
  meshMultipliers?: unknown[];
  armorDetails?: Record<string, number | string>;
  duplicateId?: boolean;
  assetGuids?: string[];
  [key: string]: unknown;
}

export interface V4RawSkinEntry {
  name: string | null;
  named?: boolean;
  attrs?: Record<string, unknown>;
  coverTypes?: Record<string, string>;
  styleTags?: string[];
  separator?: boolean;
  [key: string]: unknown;
}

export interface V4RawSkinGroup {
  attrs?: Record<string, unknown>;
  entries: V4RawSkinEntry[];
  [key: string]: unknown;
}

export interface V4RawSkinColor {
  points?: string[];
  count?: number;
  containerAttrs?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface V4RawSkinTexture {
  attrs?: Record<string, unknown>;
  styleTags?: string[];
  [key: string]: unknown;
}

export interface V4RawSkin {
  name: string;
  attrs?: Record<string, unknown>;
  gender?: string;
  race?: string;
  minScale?: string | number;
  maturity?: string;
  body?: Record<string, string>;
  hairMeshes?: V4RawSkinGroup;
  eyebrowMeshes?: V4RawSkinGroup;
  beardMeshes?: V4RawSkinGroup;
  tattooMeshes?: V4RawSkinGroup;
  tattooMaterials?: V4RawSkinGroup;
  defaultHair?: unknown;
  defaultBeard?: unknown;
  colors?: Partial<Record<SkinColorKey, V4RawSkinColor>> & Record<string, unknown>;
  faceTextures?: V4RawSkinTexture[];
  mouthTextures?: V4RawSkinTexture[];
  voices?: unknown[];
  voiceGroupAttrs?: Record<string, unknown>;
  deformKeys?: unknown[];
  constraints?: unknown;
  presets?: unknown[];
  references?: unknown[];
  [key: string]: unknown;
}

export interface V4RawModuleInfo {
  labelZh?: string;
  moduleKind?: string;
  definitions?: number;
  itemTypes?: Record<string, number>;
  armorBySlot?: Partial<Record<NativeArmorSlot, number>>;
  files?: string[];
  [key: string]: unknown;
}

export interface V4RawCatalog {
  schemaVersion?: string;
  generatedAt?: string;
  description?: string;
  counts?: Record<string, number>;
  armorSlots?: string[];
  armorBySlot?: Record<string, number>;
  modules?: Record<string, V4RawModuleInfo>;
  moduleLabelsZh?: Record<string, string>;
  armor: V4RawArmorItem[];
  items?: unknown[];
  craftedItems?: unknown[];
  appearanceItems?: Record<string, unknown>;
  appearanceAssets?: Record<string, unknown>;
  equipmentAssets?: Record<string, unknown>;
  skins?: V4RawSkin[];
  oldModelMap?: Record<string, unknown>;
  legacyV3ModelMap?: Record<string, unknown>;
  legacyV3Unmapped?: unknown[];
  modelManifest?: string;
  textureIndex?: unknown;
  missingArmorModelRefs?: unknown[];
  [key: string]: unknown;
}

export interface ModelMaterialRecord {
  index?: number;
  guid?: string;
  name?: string;
  effectiveSource?: string;
  textureRefs?: unknown[];
  maps?: Record<string, string>;
  blend?: string;
  shader?: string;
  alpha?: number;
  [key: string]: unknown;
}

export interface ModelSubmeshRecord {
  start?: number;
  count?: number;
  material?: number;
  meshGuid?: string;
  meshName?: string;
  effectiveMaterial?: string;
  [key: string]: unknown;
}

export interface ModelGroupRecord {
  [key: string]: unknown;
}

export interface ModelRecord {
  file?: string;
  key?: string;
  modelName?: string;
  guid?: string;
  module?: string;
  set?: string;
  bytes?: number;
  sha256?: string;
  format?: string;
  dae?: string;
  daeBytes?: number;
  vertexCount?: number;
  indexCount?: number;
  triangleCount?: number;
  submeshCount?: number;
  morphCount?: number;
  groupCount?: number;
  morphs?: string[];
  materials?: ModelMaterialRecord[];
  submeshes?: ModelSubmeshRecord[];
  groups?: ModelGroupRecord[];
  warnings?: string[];
  [key: string]: unknown;
}

export interface V4RawModelsManifest {
  version?: number;
  format?: string;
  binaryVersion?: number;
  generatedAt?: string;
  counts?: Record<string, number>;
  models?: Record<string, ModelRecord>;
  errors?: unknown[];
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Normalised catalog types
// ---------------------------------------------------------------------------

export interface ModuleBadge {
  module: string;
  labelZh: string;
  shortLabel: string;
  moduleKind: string;
  tone: 'native' | 'dlc' | 'official' | 'mod';
  isOfficial: boolean;
  isDlc: boolean;
  isMod: boolean;
  isNativeModule: boolean;
}

export interface ModelSummary {
  key: string;
  set: string;
  module: string;
  file: string;
  dae: string;
  bytes: number;
  daeBytes: number;
  vertexCount: number;
  indexCount: number;
  triangleCount: number;
  submeshCount: number;
  morphCount: number;
  materialNames: string[];
  materialGuids: string[];
  textureRefCount: number;
  warnings: string[];
}

export interface ItemVariants {
  /** All mesh names referenced by the XML row / resolved mesh refs (usually one). */
  names: string[];
  hasConverted: boolean;
  hasConvertedSlim: boolean;
  hasSlim: boolean;
  hasExplicitFemale: boolean;
  hasExplicitMale: boolean;
  hasUngenderedBase: boolean;
  /** null = XML omitted the attribute (native default is variations enabled). */
  hasGenderVariations: boolean | null;
  /** Mesh/name carries an intrinsically female design (dress, ladys_shoe, female_scarf …). */
  feminineDesign: boolean;
  /** Exported model keys that look female-specific, if any (v4 currently exports base meshes only). */
  femaleAssetNames: string[];
}

export interface ArmorProtection {
  head: number | null;
  body: number | null;
  arms: number | null;
  legs: number | null;
}

export type HairMode = 'visible' | 'shortened' | 'hidden';

export interface OutfitItem {
  id: string;
  kind: string;
  nameZh: string;
  nameEn: string;
  name: string;
  displayName: string;
  module: string;
  moduleKind: string;
  moduleLabelZh: string;
  moduleBadge: ModuleBadge;
  origin: 'native' | 'dlc' | 'official' | 'mod';
  isOfficial: boolean;
  isDlc: boolean;
  isMod: boolean;
  isNativeModule: boolean;
  culture: string;
  type: string;
  typeCanonical: string;
  weight: number | null;
  rawWeight: string | null;
  /** Primary wardrobe tab. Capes use `cape`; they are also listed under `shoulder`. */
  slot: WardrobeSlot;
  equipmentGroup: WardrobeSlot;
  equipmentGroupLabel: string;
  slotLabel: string;
  nativeSlot: NativeArmorSlot;
  slots: WardrobeSlot[];
  wardrobeSlots: WardrobeSlot[];
  isCapeMirror: boolean;
  armorValue: number;
  armorDetails: Record<string, number>;
  armorStatField: string;
  protection: ArmorProtection;
  coversBody: boolean;
  coversHands: boolean;
  coversLegs: boolean;
  coversHead: boolean;
  hairCoverType: string;
  beardCoverType: string;
  coversHair: boolean;
  coversBeard: boolean;
  hairMode: HairMode;
  beardMode: HairMode;
  meshRefs: RawMeshRef[];
  equippedMesh: string;
  modelKey: string;
  modelKeys: string[];
  missingModelKeys: string[];
  model: ModelSummary | null;
  modelAvailable: boolean;
  variants: ItemVariants;
  fitByGender: Record<Gender, Fit>;
  /** Convenience alias of fitByGender (same object). */
  fits: Record<Gender, Fit>;
  primaryGender: Gender;
  /** Fit for primaryGender; the other gender is usually `cross`. Use fitByGender for the active body. */
  fit: Fit;
  attrs: Record<string, unknown>;
  armor: Record<string, unknown>;
  components: Array<Record<string, unknown>>;
  additionalMaterialRefs: unknown[];
  meshMultipliers: unknown[];
  searchText: string;
  raw: V4RawArmorItem;
}

export interface ArmorModuleSummary {
  module: string;
  badge: ModuleBadge;
  total: number;
  bySlot: Record<NativeArmorSlot, number>;
}

export interface OutfitEffect {
  skinMask: number;
  visibleSkinParts: SkinPart[];
  hairCoverType: string;
  beardCoverType: string;
  coversHair: boolean;
  coversBeard: boolean;
  hairMode: HairMode;
  beardMode: HairMode;
}

export interface ResolvedOutfitSelection {
  /** Canonical armor items, unique by native slot (head/cape/body/hands/legs). */
  items: OutfitItem[];
  /** Wardrobe-slot view. `shoulder` mirrors the same cape object as `cape`. */
  bySlot: Record<WardrobeSlot, OutfitItem | null>;
  byNativeSlot: Partial<Record<NativeArmorSlot, OutfitItem>>;
}

export interface OutfitSelection extends Partial<Record<WardrobeSlot, string | null | undefined>> {}

/** Native order is head → cape → body → hands → legs; all six keys are always present. */
export type StarterSlots = Record<WardrobeSlot, string | null>;

export interface StarterPalette {
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
}

export interface StarterOutfitDefinition {
  id: string;
  nameZh: string;
  nameEn: string;
  descriptionZh: string;
  theme: StarterTheme;
  culture: string;
  cultureLabelZh: string;
  recommendedGender: Gender;
  recommendedSlim: boolean;
  accent: string;
  accentSecondary: string;
  palette: StarterPalette;
  slots: StarterSlots;
}

export interface StarterArmorTotals {
  armorValue: number;
  head: number;
  body: number;
  arms: number;
  legs: number;
}

export interface StarterOutfit extends Omit<StarterOutfitDefinition, 'slots'> {
  /** Resolved item objects; a cape appears under both cape and shoulder (same reference). */
  slots: Record<WardrobeSlot, OutfitItem | null>;
  /** Stable IDs for persistence / server-side validation. */
  slotIds: StarterSlots;
  /** Canonical selection ready for computeSkinMaskForOutfit. */
  selection: OutfitSelection;
  items: OutfitItem[];
  itemCount: number;
  filledSlots: number;
  totalArmorValue: number;
  armorTotals: StarterArmorTotals;
  skinMask: number;
  effect: OutfitEffect;
}

export interface SkinChoice extends V4RawSkinEntry {
  index: number;
  id: string;
  named: boolean;
  name: string | null;
  styleTags: string[];
  attrs: Record<string, unknown>;
  coverTypes: Record<string, string>;
  /** True for real named choices and the explicit Bald/empty slot; separators are false. */
  selectable: boolean;
  isBald: boolean;
  isNone: boolean;
  displayName: string;
}

export interface SkinChoiceGroup {
  attrs: Record<string, unknown>;
  entries: SkinChoice[];
  selectable: SkinChoice[];
  count: number;
  selectableCount: number;
}

export interface SkinTextureOption {
  name: string;
  lodMaterial: string;
  color: string;
  tags: string[];
  styleTags: string[];
  attrs: Record<string, unknown>;
}

export interface SkinDefinition {
  name: string;
  race: string;
  genderId: Gender;
  genderCode: string;
  maturity: string;
  isAdult: boolean;
  minScale: number;
  body: Record<string, string>;
  bodyMeshes: string[];
  hair: SkinChoiceGroup;
  eyebrow: SkinChoiceGroup;
  beard: SkinChoiceGroup;
  tattoo: SkinChoiceGroup;
  defaultHair: unknown;
  defaultBeard: unknown;
  colorPalette: Record<SkinColorKey, RGB[]>;
  faceTextures: SkinTextureOption[];
  mouthTextures: SkinTextureOption[];
  voices: unknown[];
  deformKeys: unknown[];
  presets: unknown[];
  raw: V4RawSkin;
}

export interface AppearanceSummary {
  total: number;
  byGroup: Record<string, number>;
  skinCount: number;
  skinOptionCounts: Record<SkinChoiceKind, { male: number; female: number }>;
}

export interface OutfitFilter {
  slot?: WardrobeSlot | 'all';
  module?: string | string[] | 'all';
  modules?: string[] | 'all';
  type?: string | 'all';
  gender?: Gender;
  fit?: Fit | 'all';
  culture?: string | 'all';
  search?: string;
  /** Alias of search. */
  q?: string;
  armorMin?: number;
  armorMax?: number;
  /** Aliases of armorMin / armorMax. */
  minArmor?: number;
  maxArmor?: number;
  /** Keep only rows whose primary mesh has an exported model descriptor. */
  hasModel?: boolean;
  withModelOnly?: boolean;
}

export interface OutfitCatalog {
  schemaVersion: string;
  generatedAt: string;
  counts: Record<string, number>;
  items: OutfitItem[];
  itemsById: Record<string, OutfitItem>;
  itemsBySlot: Record<WardrobeSlot, OutfitItem[]>;
  slotCounts: Record<WardrobeSlot, number>;
  /** 1300 — unique canonical rows. */
  canonicalCount: number;
  /** 1472 — rows after mirroring 172 capes into the shoulder tab. */
  displayEntryCount: number;
  moduleBadges: Record<string, ModuleBadge>;
  modules: ArmorModuleSummary[];
  starterOutfits: StarterOutfit[];
  starterOutfitsById: Record<string, StarterOutfit>;
  skins: SkinDefinition[];
  skinByName: Record<string, SkinDefinition>;
  appearanceSummary: AppearanceSummary;
  appearanceItems: Record<string, unknown>;
  appearanceAssets: Record<string, unknown>;
  equipmentAssets: Record<string, unknown>;
  models: Record<string, ModelRecord>;
  modelSummaries: Record<string, ModelSummary>;
  oldModelMap: Record<string, unknown>;
  rawCatalog: V4RawCatalog;
  getItem(id: string): OutfitItem | undefined;
  getItemsForSlot(slot: WardrobeSlot): OutfitItem[];
  filterItems(filter?: OutfitFilter): OutfitItem[];
  searchItems(query: string, filter?: Omit<OutfitFilter, 'search' | 'q'>): OutfitItem[];
  countBySlot(items?: readonly OutfitItem[]): Record<WardrobeSlot, number>;
  getStarterOutfit(id: string): StarterOutfit | undefined;
  getSkin(name: string): SkinDefinition | undefined;
  resolveOutfitSelection(selection: OutfitSelection): ResolvedOutfitSelection;
  computeOutfitEffect(selection: OutfitSelection): OutfitEffect;
  computeSkinMaskForOutfit(selection: OutfitSelection): number;
}

// ---------------------------------------------------------------------------
// Pure mask / cover / gender-variant logic (ported from rig integration)
// ---------------------------------------------------------------------------

export const SKIN_MASK = Object.freeze({
  NoneVisible: 0,
  HeadVisible: 1,
  BodyVisible: 0x20,
  UnderwearVisible: 0x40,
  HandsVisible: 0x80,
  LegsVisible: 0x100,
  AllVisible: 0x1e1,
});

export type SkinPart = 'head' | 'body' | 'underwear' | 'hands' | 'legs';

export const SKIN_PART_LABELS_ZH: Readonly<Record<SkinPart, string>> = Object.freeze({
  head: '头部',
  body: '身体',
  underwear: '内衣',
  hands: '手部',
  legs: '腿部',
});

export function toXmlBool(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  return String(value).trim().toLowerCase() === 'true';
}

/** ArmorComponent.MeshesMask: bits are set for skin parts NOT covered by this armor. */
export function getArmorMask(armor: Record<string, unknown> | undefined | null): number {
  const a = armor ?? {};
  let mask = 0;
  if (!toXmlBool(a.covers_head, false)) mask |= SKIN_MASK.HeadVisible;
  if (!toXmlBool(a.covers_body, false)) mask |= SKIN_MASK.BodyVisible;
  if (!toXmlBool(a.covers_hands, false)) mask |= SKIN_MASK.HandsVisible;
  if (!toXmlBool(a.covers_legs, false)) mask |= SKIN_MASK.LegsVisible;
  return mask;
}

/** Head armor does not participate in the native skin-mask AND loop. */
export function contributesToSkinMask(item: Pick<OutfitItem, 'nativeSlot'>): boolean {
  return item.nativeSlot !== 'head';
}

export function visibleSkinParts(skinMask: number): SkinPart[] {
  const parts: SkinPart[] = [];
  if (skinMask & SKIN_MASK.HeadVisible) parts.push('head');
  if (skinMask & SKIN_MASK.BodyVisible) parts.push('body');
  if (skinMask & SKIN_MASK.HandsVisible) parts.push('hands');
  if (skinMask & SKIN_MASK.LegsVisible) parts.push('legs');
  if (skinMask & SKIN_MASK.UnderwearVisible) parts.push('underwear');
  return parts;
}

/** Parse a skins.xml colour string "r, g, b" into a numeric triplet. Invalid → null. */
export function parseColorTriplet(point: string): RGB | null {
  const nums = String(point).split(',').map((p) => Number(p.trim()));
  if (nums.length !== 3 || nums.some((n) => !Number.isFinite(n))) return null;
  return [nums[0], nums[1], nums[2]];
}

/** Get the cover type between none / type1..type4 / all from an armor row. */
export function pickCoverType(items: readonly OutfitItem[], key: 'hair_cover_type' | 'beard_cover_type'): string {
  for (const item of items) {
    const value = String(item.armor[key] ?? 'none').trim().toLowerCase();
    if (value && value !== 'none' && value !== 'type0' && value !== '0') return value;
  }
  return 'none';
}

export function hairModeForCover(coverType: string): HairMode {
  const ct = String(coverType ?? 'none').trim().toLowerCase();
  if (ct === 'all') return 'hidden';
  if (ct === 'none' || ct === '' || ct === 'type0' || ct === '0') return 'visible';
  return 'shortened';
}

export interface CoverMeshEntry {
  name?: string | null;
  cover_type1?: string;
  cover_type2?: string;
  cover_type3?: string;
  cover_type4?: string;
  [key: string]: unknown;
}

/**
 * Resolve the hair/beard mesh that replaces a selected style when headgear covers it:
 * `all` → null (hide), `typeN` → entry.cover_typeN if present, else the original mesh.
 */
export function resolveCoveredMesh(entry: CoverMeshEntry | null | undefined, coverType: string): string | null {
  if (!entry) return null;
  const ct = String(coverType ?? 'none').trim().toLowerCase();
  if (ct === 'all') return null;
  if (ct === 'none' || ct === '' || ct === 'type0' || ct === '0') return entry.name || null;
  const m = /^type(\d)$/.exec(ct);
  if (m) return String(entry[`cover_type${m[1]}`] ?? '') || entry.name || null;
  return entry.name || null;
}

export interface EquipmentVariantContext {
  isFemale: boolean;
  slim?: boolean;
  /** Raw has_gender_variations; omitted means default true. */
  hasGenderVariations?: boolean;
  noSlim?: boolean;
}

export interface EquipmentVariantResolution {
  name: string;
  variant: 'explicit-gender' | 'converted' | 'converted_slim' | 'slim' | 'base';
  fallback: boolean;
}

/**
 * Native ItemObjectViewExtensions.GetMultiMeshCopyWithGenderData resolution order.
 * `hasMetamesh(name)` must test names actually present in the exported model map.
 */
export function resolveEquipmentMetamesh(
  baseMesh: string,
  ctx: EquipmentVariantContext,
  hasMetamesh: (name: string) => boolean,
): EquipmentVariantResolution {
  const slim = !!ctx.slim && !ctx.noSlim;
  const effectiveFemale = ctx.hasGenderVariations !== false && !!ctx.isFemale;
  const explicit = `${baseMesh}${effectiveFemale ? '_female' : '_male'}`;
  if (hasMetamesh(explicit)) return { name: explicit, variant: 'explicit-gender', fallback: false };
  if (effectiveFemale) {
    const converted = slim ? `${baseMesh}_converted_slim` : `${baseMesh}_converted`;
    if (hasMetamesh(converted)) return { name: converted, variant: slim ? 'converted_slim' : 'converted', fallback: false };
  } else {
    const candidate = slim ? `${baseMesh}_slim` : baseMesh;
    if (hasMetamesh(candidate)) return { name: candidate, variant: slim ? 'slim' : 'base', fallback: false };
  }
  return { name: baseMesh, variant: 'base', fallback: true };
}

// ---------------------------------------------------------------------------
// Active catalog for the convenient 1-argument computeSkinMaskForOutfit(slots)
// ---------------------------------------------------------------------------

let activeItemsById: ReadonlyMap<string, OutfitItem> = new Map();

/** Make a built/loaded catalog the default lookup used by top-level computeSkinMaskForOutfit(slots). */
export function setActiveOutfitCatalog(catalog: Pick<OutfitCatalog, 'itemsById'>): void {
  activeItemsById = new Map(Object.entries(catalog.itemsById));
}

export type OutfitLookup =
  | OutfitCatalog
  | ReadonlyMap<string, OutfitItem>
  | Readonly<Record<string, OutfitItem>>
  | undefined;

function lookupOutfitItem(source: OutfitLookup, id: string): OutfitItem | undefined {
  if (source === undefined) return activeItemsById.get(id);
  if (source instanceof Map) return source.get(id);
  if ('itemsById' in source) return (source as OutfitCatalog).itemsById[id];
  return (source as Readonly<Record<string, OutfitItem>>)[id];
}

function emptySlotRecord<T>(value: T): Record<WardrobeSlot, T> {
  return { head: value, cape: value, shoulder: value, body: value, hands: value, legs: value };
}

function normaliseSelectionId(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const id = String(value).trim();
  if (!id || id.toLowerCase() === 'none') return null;
  return id;
}

/**
 * Validate a UI outfit selection and return canonical items. Empty/null/'none' clears a
 * slot. A Cape item may be assigned to either `cape` or `shoulder` (not two different
 * capes at once). Non-cape items assigned to the wrong display tab throw an Error.
 */
export function resolveOutfitSelection(selection: OutfitSelection, source?: OutfitLookup): ResolvedOutfitSelection {
  const chosen = new Map<NativeArmorSlot, OutfitItem>();
  const bySlot = emptySlotRecord<OutfitItem | null>(null);
  for (const slot of WARDROBE_SLOTS) {
    const id = normaliseSelectionId(selection[slot]);
    if (id === null) continue;
    const item = lookupOutfitItem(source, id);
    if (!item) {
      throw new Error(
        activeItemsById.size === 0 && source === undefined
          ? `Outfit catalog is not loaded; cannot resolve "${id}" in slot "${slot}".`
          : `Unknown outfit item "${id}" in slot "${slot}".`,
      );
    }
    if (!item.slots.includes(slot)) {
      throw new Error(`Item "${id}" (${item.nativeSlot}) cannot be displayed in slot "${slot}".`);
    }
    bySlot[slot] = item;
    const previous = chosen.get(item.nativeSlot);
    if (previous && previous.id !== item.id) {
      throw new Error(`Cannot equip two different ${item.nativeSlot} items: "${previous.id}" and "${item.id}".`);
    }
    chosen.set(item.nativeSlot, item);
  }
  // The mirrored shoulder tab always aliases the canonical cape, even if only one was passed.
  bySlot.cape = bySlot.cape ?? bySlot.shoulder;
  bySlot.shoulder = bySlot.cape;
  const byNativeSlot: Partial<Record<NativeArmorSlot, OutfitItem>> = {};
  const items: OutfitItem[] = [];
  for (const slot of NATIVE_ARMOR_SLOTS) {
    const item = chosen.get(slot);
    if (item) {
      byNativeSlot[slot] = item;
      items.push(item);
    }
  }
  return { items, bySlot, byNativeSlot };
}

/**
 * Compute the native skin visibility mask AND the hair/beard cover state for a six-slot
 * selection. Head armor only affects hair/beard cover types. All other chosen armors are
 * AND-ed like native GetSkinMeshesMask (starting from AllVisible = 0x1e1).
 *
 * `source` defaults to the most recently built/loaded catalog. Pass `catalog.itemsById`
 * explicitly for deterministic multi-catalog use (or call catalog.computeOutfitEffect).
 */
export function computeOutfitEffect(selection: OutfitSelection, source?: OutfitLookup): OutfitEffect {
  const resolved = resolveOutfitSelection(selection, source);
  let skinMask: number = SKIN_MASK.AllVisible;
  for (const slot of ['cape', 'body', 'hands', 'legs'] as const) {
    const item = resolved.byNativeSlot[slot];
    if (item) skinMask &= getArmorMask(item.armor);
  }
  // Hair/beard precedence: head first, then body, cape, hands, legs.
  const ordered = ['head', 'body', 'cape', 'hands', 'legs']
    .map((slot) => resolved.byNativeSlot[slot as NativeArmorSlot])
    .filter((item): item is OutfitItem => !!item);
  const hairCoverType = pickCoverType(ordered, 'hair_cover_type');
  const beardCoverType = pickCoverType(ordered, 'beard_cover_type');
  const hairMode = hairModeForCover(hairCoverType);
  const beardMode = hairModeForCover(beardCoverType);
  return {
    skinMask,
    visibleSkinParts: visibleSkinParts(skinMask),
    hairCoverType,
    beardCoverType,
    coversHair: hairMode !== 'visible',
    coversBeard: beardMode !== 'visible',
    hairMode,
    beardMode,
  };
}

/**
 * Required convenience API: compute the skin mask for selected item IDs.
 * Reads the most recently built/loaded catalog unless a second `source` argument is given.
 */
export function computeSkinMaskForOutfit(selection: OutfitSelection, source?: OutfitLookup): number {
  return computeOutfitEffect(selection, source).skinMask;
}

/** Fit of an item for the currently selected body type. */
export function getItemFit(item: Pick<OutfitItem, 'fitByGender'>, gender: Gender): Fit {
  return item.fitByGender[gender];
}

// ---------------------------------------------------------------------------
// Search / filter helpers
// ---------------------------------------------------------------------------

export function normalizeOutfitSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_\-/\\.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Alias kept short for callers that just want the normaliser. */
export const normalizeSearchText = normalizeOutfitSearchText;

export function getOutfitItemsForSlot(items: readonly OutfitItem[], slot: WardrobeSlot): OutfitItem[] {
  return items.filter((item) => item.slots.includes(slot));
}

export function countOutfitItemsBySlot(items: readonly OutfitItem[]): Record<WardrobeSlot, number> {
  const counts = emptySlotRecord(0);
  for (const item of items) for (const slot of item.slots) counts[slot] += 1;
  return counts;
}

/**
 * Filter canonical rows. Omitting `slot` (or 'all') does not duplicate capes. Asking for
 * `shoulder` returns all 172 capes; asking for `cape` returns the same 172 objects; a full
 * unfiltered list returns 1300 unique items. `gender` + `fit` filter by fitByGender.
 */
export function filterOutfitItems(items: readonly OutfitItem[], filter: OutfitFilter = {}): OutfitItem[] {
  if (filter.slot && filter.slot !== 'all' && !WARDROBE_SLOTS.includes(filter.slot)) {
    throw new Error(`Unknown wardrobe slot "${String(filter.slot)}".`);
  }
  const slot = filter.slot && filter.slot !== 'all' ? filter.slot : null;
  const type = filter.type && filter.type !== 'all' ? filter.type.trim().toLowerCase() : null;
  const culture = filter.culture && filter.culture !== 'all' ? filter.culture.trim().toLowerCase() : null;
  const moduleList = new Set<string>();
  if (Array.isArray(filter.module)) for (const m of filter.module) moduleList.add(m);
  else if (filter.module && filter.module !== 'all') moduleList.add(filter.module);
  if (Array.isArray(filter.modules)) for (const m of filter.modules) moduleList.add(m);
  const query = normalizeOutfitSearchText(filter.search ?? filter.q ?? '');
  const minArmor = filter.armorMin ?? filter.minArmor ?? Number.NEGATIVE_INFINITY;
  const maxArmor = filter.armorMax ?? filter.maxArmor ?? Number.POSITIVE_INFINITY;
  const modelOnly = filter.hasModel === true || filter.withModelOnly === true;
  return items.filter((item) => {
    if (slot && !item.slots.includes(slot)) return false;
    if (moduleList.size > 0 && !moduleList.has(item.module)) return false;
    if (type && item.typeCanonical !== type && item.type.toLowerCase() !== type) return false;
    if (culture && item.culture.toLowerCase() !== culture) return false;
    if (filter.gender && filter.fit && filter.fit !== 'all' && item.fitByGender[filter.gender] !== filter.fit) return false;
    if (!filter.gender && filter.fit && filter.fit !== 'all' && item.fit !== filter.fit) return false;
    if (item.armorValue < minArmor || item.armorValue > maxArmor) return false;
    if (modelOnly && !item.modelAvailable) return false;
    if (query && !item.searchText.includes(query)) return false;
    return true;
  });
}

export function searchOutfitItems(
  items: readonly OutfitItem[],
  query: string,
  filter: Omit<OutfitFilter, 'search' | 'q'> = {},
): OutfitItem[] {
  return filterOutfitItems(items, { ...filter, search: query });
}

// ---------------------------------------------------------------------------
// Skin normalisation helpers
// ---------------------------------------------------------------------------

const FEMININE_DESIGN =
  /(?:^|[^a-z])(?:female|woman|women|womens|lady|ladys|ladies|dress|gown|corset|blouse|skirt|apron|empress|princess|queen|bride)(?:[^a-z]|$)/i;

function normaliseChoiceGroup(
  rawGroup: V4RawSkinGroup | undefined,
  skinName: string,
  kind: SkinChoiceKind,
): SkinChoiceGroup {
  const entries: SkinChoice[] = (rawGroup?.entries ?? []).map((entry, index) => {
    const name = entry.name ?? null;
    const named = entry.named ?? !!name;
    const styleTags = Array.isArray(entry.styleTags) ? entry.styleTags.map(String) : [];
    const isNone = !name || name.toLowerCase() === 'none';
    const isBald = isNone && styleTags.some((t) => t.toLowerCase() === 'bald');
    const selectable = named || isBald;
    const label = SKIN_CHOICE_LABELS_ZH[kind];
    let displayName: string;
    if (named && name) displayName = name;
    else if (isBald) displayName = kind === 'hair' ? '无（光头）' : `无（${label}）`;
    else displayName = `无（${label}）`;
    return {
      ...entry,
      index,
      id: `${skinName}:${kind}:${index}`,
      named,
      name,
      styleTags,
      attrs: entry.attrs ?? {},
      coverTypes: entry.coverTypes ?? {},
      selectable,
      isBald,
      isNone,
      displayName,
    };
  });
  const selectable = entries.filter((entry) => entry.selectable);
  return { attrs: rawGroup?.attrs ?? {}, entries, selectable, count: entries.length, selectableCount: selectable.length };
}

function normaliseTextureOptions(rawList: V4RawSkinTexture[] | undefined): SkinTextureOption[] {
  return (rawList ?? []).map((texture) => {
    const attrs = texture.attrs ?? {};
    return {
      name: String(attrs.name ?? ''),
      lodMaterial: String(attrs.lod_material ?? ''),
      color: String(attrs.color ?? ''),
      tags: String(attrs.tags ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      styleTags: Array.isArray(texture.styleTags) ? texture.styleTags.map(String) : [],
      attrs,
    };
  });
}

function normaliseSkin(raw: V4RawSkin): SkinDefinition {
  const body: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.body ?? {})) {
    if (typeof value === 'string') body[key] = value;
    else if (value !== undefined && value !== null) body[key] = String(value);
  }
  const bodyMeshes = Array.from(
    new Set(
      ['body_meta_mesh', 'body_meta_mesh_shoulders', 'body_meta_mesh_upperbody', 'legs_mesh', 'hands_mesh', 'face_meta_mesh', 'underwear_bottom_mesh', 'underwear_top_mesh']
        .map((key) => body[key])
        .filter((v): v is string => !!v),
    ),
  );
  const colorPalette = {} as Record<SkinColorKey, RGB[]>;
  for (const key of SKIN_COLOR_KEYS) {
    const points = raw.colors?.[key]?.points ?? [];
    colorPalette[key] = points.map(parseColorTriplet).filter((rgb): rgb is RGB => rgb !== null);
  }
  const name = String(raw.name);
  const genderCode = String(raw.gender ?? (name.includes('female') ? '1' : '0'));
  const maturity = String(raw.maturity ?? '');
  return {
    name,
    race: String(raw.race ?? 'human'),
    genderId: genderCode === '1' || name.includes('female') ? 'female' : 'male',
    genderCode,
    maturity,
    isAdult: maturity === 'adult',
    minScale: Number(raw.minScale ?? NaN),
    body,
    bodyMeshes,
    hair: normaliseChoiceGroup(raw.hairMeshes, name, 'hair'),
    eyebrow: normaliseChoiceGroup(raw.eyebrowMeshes, name, 'eyebrow'),
    beard: normaliseChoiceGroup(raw.beardMeshes, name, 'beard'),
    tattoo: normaliseChoiceGroup(raw.tattooMaterials, name, 'tattoo'),
    defaultHair: raw.defaultHair ?? null,
    defaultBeard: raw.defaultBeard ?? null,
    colorPalette,
    faceTextures: normaliseTextureOptions(raw.faceTextures),
    mouthTextures: normaliseTextureOptions(raw.mouthTextures),
    voices: raw.voices ?? [],
    deformKeys: raw.deformKeys ?? [],
    presets: raw.presets ?? [],
    raw,
  };
}

/** Selectable choices for one skin/kind (explicit bald/none options included, separators excluded). */
export function listSkinChoices(skin: SkinDefinition, kind: SkinChoiceKind): SkinChoice[] {
  return skin[kind].selectable.slice();
}

// ---------------------------------------------------------------------------
// Starter outfits — 18 verified sets (all IDs checked against the 1300-row catalog)
// ---------------------------------------------------------------------------

type StarterSeed = Omit<StarterOutfitDefinition, 'accent' | 'accentSecondary'>;

function starter(seed: StarterSeed): StarterOutfitDefinition {
  return { ...seed, accent: seed.palette.glow, accentSecondary: seed.palette.accent };
}

function six(head: string | null, cape: string | null, shoulder: string | null, body: string | null, hands: string | null, legs: string | null): StarterSlots {
  return { head, cape, shoulder, body, hands, legs };
}

export const starterOutfits: readonly StarterOutfitDefinition[] = [
  starter({
    id: 'empire_imperial_guard', nameZh: '帝国紫金禁卫', nameEn: 'Imperial Purple Guard',
    descriptionZh: '紫袍金饰的帝国重装禁卫，具装骑兵眼眶盔配重型鳞甲衬链铠。',
    theme: 'empire', culture: 'empire', cultureLabelZh: '帝国', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#2d174d', secondary: '#8b5fc7', accent: '#d9ad55', glow: '#c79bff' },
    slots: six('imperial_goggled_helmet', 'pauldron_cape_a', null, 'imperial_scale_armor', 'lamellar_plate_gauntlets', 'plated_strip_boots'),
  }),
  starter({
    id: 'empire_varangian_vow', nameZh: '帝国瓦兰吉誓卫', nameEn: 'Varangian Vow',
    descriptionZh: '皇家具装骑兵盔、护颈铜肩与帝国扎甲，北境誓言凝于深红与铁金。',
    theme: 'empire', culture: 'empire', cultureLabelZh: '帝国', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#40151c', secondary: '#8e2f36', accent: '#cfa85e', glow: '#ff8474' },
    slots: six('empire_guarded_lord_helmet', null, 'studded_imperial_neckguard', 'imperial_lamellar', 'decorated_imperial_gauntlets', 'decorated_imperial_boots'),
  }),
  starter({
    id: 'empire_purple_romance', nameZh: '帝国紫绸浪漫', nameEn: 'Purple Silk Romance',
    descriptionZh: '红色帝国连衣裙、厚围巾与编织皮护腕，暮色紫绸般的贵妇浪漫搭配。',
    theme: 'romance', culture: 'empire', cultureLabelZh: '帝国', recommendedGender: 'female', recommendedSlim: false,
    palette: { primary: '#4d2145', secondary: '#a64b74', accent: '#e3b77c', glow: '#ff9bc2' },
    slots: six('womens_headwrap_b', null, 'female_scarf', 'empire_dress_b', 'woven_leather_bracers', 'ladys_shoe'),
  }),
  starter({
    id: 'vlandia_plated_knight', nameZh: '瓦兰迪亚板甲骑士', nameEn: 'Plated Knight of Vlandia',
    descriptionZh: '侧护覆板盔配板甲衣衬链甲，肩甲与披风一体的骑士华服。',
    theme: 'vlandia', culture: 'vlandia', cultureLabelZh: '瓦兰迪亚', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#17233f', secondary: '#345b9a', accent: '#c9a45d', glow: '#7ab8ff' },
    slots: six('western_plated_helmet', null, 'noble_pauldron_with_cape', 'coat_of_plates_over_mail', 'lordly_mail_mitten', 'strapped_mail_chausses'),
  }),
  starter({
    id: 'vlandia_rose_romance', nameZh: '瓦兰迪亚玫瑰浪漫', nameEn: 'Rose of Vlandia',
    descriptionZh: '贵族丝绸连衣裙、羊毛风帽与皮手套，一杯玫瑰酒般的倾城配色。',
    theme: 'romance', culture: 'vlandia', cultureLabelZh: '瓦兰迪亚', recommendedGender: 'female', recommendedSlim: false,
    palette: { primary: '#4a1626', secondary: '#9f3f59', accent: '#e2b18a', glow: '#ff9ab3' },
    slots: six('womens_headwrap_c', null, 'female_hood', 'vlandian_noble_woman_dress', 'leather_gloves', 'ladys_shoe'),
  }),
  starter({
    id: 'battania_forest_warlord', nameZh: '巴旦尼亚森林督军', nameEn: 'Warlord of the Deep Forest',
    descriptionZh: '军阀盔羽饰、毛皮大斗篷与鳞甲，深绿林地里的奢华布面铁甲。',
    theme: 'battania', culture: 'battania', cultureLabelZh: '巴旦尼亚', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#17382b', secondary: '#2f6b4a', accent: '#c29752', glow: '#7de0a1' },
    slots: six('battanian_noble_helmet_with_feather', 'fur_cloak_c', null, 'battania_mercenary_armor', 'battania_warlord_bracers', 'battania_warlord_boots'),
  }),
  starter({
    id: 'battania_highland_huntress', nameZh: '巴旦尼亚高地女猎手', nameEn: 'Highland Huntress',
    descriptionZh: '穗饰护颊钢帽、重磅格纹围巾与村名厚连衣裙，苔藓色的山林猎装。',
    theme: 'battania', culture: 'battania', cultureLabelZh: '巴旦尼亚', recommendedGender: 'female', recommendedSlim: false,
    palette: { primary: '#263c2b', secondary: '#52734a', accent: '#bf9b66', glow: '#a9d695' },
    slots: six('battania_earmuff_helmet_a', null, 'battania_scarf_a', 'battania_female_civil_b', 'highland_gloves', 'highland_boots'),
  }),
  starter({
    id: 'sturgia_tsar_druzhina', nameZh: '斯特吉亚沙皇亲卫', nameEn: "Tsar's Druzhina",
    descriptionZh: '闭面皇家侍卫盔、链甲护肩与重型扎甲衬链甲，冰海银蓝与琥珀金。',
    theme: 'sturgia', culture: 'sturgia', cultureLabelZh: '斯特吉亚', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#142b3f', secondary: '#3c6c8c', accent: '#c9a15a', glow: '#8edbff' },
    slots: six('goggled_helmet_over_full_mail', null, 'mail_shoulders', 'northern_brass_lamellar_over_mail', 'mail_mitten_h', 'northern_plated_boots'),
  }),
  starter({
    id: 'aserai_desert_lord', nameZh: '阿塞莱沙漠领主', nameEn: 'Lord of the Dunes',
    descriptionZh: '闭面钢帽与豹皮，师匠级南方鳞甲衬锁子铠，流沙金与孔雀绿。',
    theme: 'aserai', culture: 'aserai', cultureLabelZh: '阿塞莱', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#3a2a17', secondary: '#9c6b2f', accent: '#d7b56a', glow: '#ffc66b' },
    slots: six('closed_desert_helmet_with_mail', 'leopard_pelt', null, 'aserai_full_scale_armor_on_chain', 'mail_mitten_e', 'wrapped_shoes'),
  }),
  starter({
    id: 'aserai_oasis_noblewoman', nameZh: '阿塞莱绿洲贵妇', nameEn: 'Oasis Noblewoman',
    descriptionZh: '乡村头饰、厚围巾与定制连衣裙，绿洲翡翠与落日珊瑚。',
    theme: 'aserai', culture: 'aserai', cultureLabelZh: '阿塞莱', recommendedGender: 'female', recommendedSlim: false,
    palette: { primary: '#123b34', secondary: '#2b8070', accent: '#e2a46e', glow: '#6be6ce' },
    slots: six('aserai_villager_female_headdress', null, 'female_scarf', 'fine_southern_dress', 'woven_leather_bracers', 'ladys_shoe'),
  }),
  starter({
    id: 'khuzait_khan_guard', nameZh: '库赛特可汗护卫', nameEn: "Khan's Guard",
    descriptionZh: '贵族枪骑兵盔、扎甲肩衬与可汗铜扎甲，草原青铜与薄荷绿。',
    theme: 'khuzait', culture: 'khuzait', cultureLabelZh: '库赛特', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#1b3536', secondary: '#4b7771', accent: '#c59658', glow: '#7be0d0' },
    slots: six('khuzait_noble_helmet_with_feathers', null, 'lamellar_shoulders', 'brass_lamellar_over_mail', 'mail_mitten_f', 'reinforced_suede_boots'),
  }),
  starter({
    id: 'khuzait_steppe_lancer', nameZh: '库赛特草原枪骑兵', nameEn: 'Steppe Lancer',
    descriptionZh: '重型枪骑兵盔、强化镶钉护肩与可汗夹板护腕，靛蓝与马鞍皮革色。',
    theme: 'khuzait', culture: 'khuzait', cultureLabelZh: '库赛特', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#202844', secondary: '#4d5e90', accent: '#b88f55', glow: '#9db7ff' },
    slots: six('eastern_vendel_helmet', null, 'eastern_studded_shoulders', 'khuzait_heavy_armor', 'khuzait_heavy_armor_bracer', 'eastern_leather_boots'),
  }),
  starter({
    id: 'nord_sea_king', nameZh: '诺德北海之王', nameEn: 'Sea King of the North',
    descriptionZh: '华丽文德尔盔、北方威严护肩与重型师匠级北方甲，寒海蓝灰与琥珀。',
    theme: 'nord', culture: 'nord', cultureLabelZh: '诺德', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#142c3d', secondary: '#365f74', accent: '#c59a55', glow: '#74d5e8' },
    slots: six('nord_helmet_a', null, 'nord_king_shoulder_armor', 'nord_king_armor', 'mail_mitten_d', 'hybrid_armor_boots_b'),
  }),
  starter({
    id: 'nord_northern_lady', nameZh: '诺德北境女领主', nameEn: 'Northern Lady',
    descriptionZh: '华丽文德尔盔配北方毛皮披风、编结束腰衣与翻边短靴，冰原紫与松石绿。',
    theme: 'nord', culture: 'nord', cultureLabelZh: '诺德', recommendedGender: 'female', recommendedSlim: false,
    palette: { primary: '#2b2645', secondary: '#65568c', accent: '#b7c2cd', glow: '#d6c2ff' },
    slots: six('nord_helmet_a', 'cape_norse_lady', null, 'dress_norse_lady', 'studded_arm_guards', 'nord_casual_boots'),
  }),
  starter({
    id: 'rhodok_warlord', nameZh: '罗多克皮鳞战帅', nameEn: 'Warlord of Rhodok',
    descriptionZh: '罗多克战神盔、铁鳞战帅护肩与整套皮鳞战帅铠，锈红与枪铁金。',
    theme: 'rhodok', culture: 'rhodok', cultureLabelZh: '罗多克', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#3a2019', secondary: '#794737', accent: '#c59a5c', glow: '#ff9978' },
    slots: six('rho_sarge_greathelm2', null, 'rho_warlord_shoulders', 'rho_warlord_armor', 'rho_warlord_bracers', 'rho_warlord_boots'),
  }),
  starter({
    id: 'rhodok_sergeant', nameZh: '罗多克野猪皮军士', nameEn: 'Rhodok Boar Sergeant',
    descriptionZh: '强化壶盔、野猪皮斗篷与熟皮镶钉甲，橄榄林与野猪棕的强悍军士。',
    theme: 'rhodok', culture: 'rhodok', cultureLabelZh: '罗多克', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#29301d', secondary: '#59623b', accent: '#b78d4e', glow: '#d8d582' },
    slots: six('rho_kettle_helmet_reinforced', 'rho_boarskin_cape', null, 'rho_sarge_armor', 'rho_plated_gauntlets', 'rho_plated_boots'),
  }),
  starter({
    id: 'rhodok_river_captain', nameZh: '罗多克河谷队长', nameEn: 'River Captain of Rhodok',
    descriptionZh: '罗多克指挥官盔、野猪皮兜帽与锁甲外强化鳞片，河谷青绿与河泥金。',
    theme: 'rhodok', culture: 'rhodok', cultureLabelZh: '罗多克', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#153336', secondary: '#35676a', accent: '#c09a5e', glow: '#7ee0d6' },
    slots: six('rho_kings_helm', null, 'rho_boarskin_mantle', 'rho_reinforced_leather_over_mail', 'rho_mail_mitten', 'rho_mail_chausses'),
  }),
  starter({
    id: 'native_mp_imperial_guard', nameZh: '原版联机·帝国禁卫', nameEn: 'Native Multiplayer · Imperial Guard',
    descriptionZh: '来自 Native 联机物品库的帝国眼眶盔、肩甲披风与装饰帝国臂铠，银紫与暖金。',
    theme: 'native', culture: 'neutral', cultureLabelZh: '原版联机', recommendedGender: 'male', recommendedSlim: false,
    palette: { primary: '#2f2947', secondary: '#716597', accent: '#d8b272', glow: '#c9b3ff' },
    slots: six('mp_imperial_goggled_helmet', 'mp_pauldron_cape_a', null, 'mp_imperial_scale_armor', 'mp_decorated_imperial_gauntlets', 'mp_decorated_imperial_boots'),
  }),
];

function resolveStarterOutfit(def: StarterOutfitDefinition, lookup: Readonly<Record<string, OutfitItem>>): StarterOutfit {
  const slots = emptySlotRecord<OutfitItem | null>(null);
  const selection: OutfitSelection = {};
  for (const slot of WARDROBE_SLOTS) {
    const id = def.slots[slot];
    if (!id) continue;
    const item = lookup[id];
    if (!item) throw new Error(`Starter outfit "${def.id}" references unknown item "${id}" in slot "${slot}".`);
    if (!item.slots.includes(slot)) throw new Error(`Starter outfit "${def.id}": "${id}" cannot be shown in slot "${slot}".`);
    slots[slot] = item;
    selection[slot] = id;
  }
  // Fill the mirrored cape slot on the object (slotIds keep the authored six-key shape).
  if (slots.cape && !slots.shoulder) slots.shoulder = slots.cape;
  if (slots.shoulder && !slots.cape) slots.cape = slots.shoulder;
  const effect = computeOutfitEffect(selection, lookup);
  const items: OutfitItem[] = [];
  const seen = new Set<string>();
  for (const slot of WARDROBE_SLOTS) {
    const item = slots[slot];
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      items.push(item);
    }
  }
  const armorTotals: StarterArmorTotals = { armorValue: 0, head: 0, body: 0, arms: 0, legs: 0 };
  for (const item of items) {
    armorTotals.armorValue += item.armorValue;
    armorTotals.head += item.protection.head ?? 0;
    armorTotals.body += item.protection.body ?? 0;
    armorTotals.arms += item.protection.arms ?? 0;
    armorTotals.legs += item.protection.legs ?? 0;
  }
  return {
    ...def,
    slots,
    slotIds: { ...def.slots },
    selection,
    items,
    itemCount: items.length,
    filledSlots: WARDROBE_SLOTS.filter((slot) => slots[slot] !== null).length,
    totalArmorValue: armorTotals.armorValue,
    armorTotals,
    skinMask: effect.skinMask,
    effect,
  };
}

// ---------------------------------------------------------------------------
// Build from already-parsed JSON
// ---------------------------------------------------------------------------

function numberOr(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : fallback;
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

function stringValue(value: unknown, fallback = ''): string {
  return value === undefined || value === null ? fallback : String(value);
}

function makeModuleBadge(module: string, moduleKind: string, labelZhMap: Record<string, string>, rawModules: Record<string, V4RawModuleInfo>): ModuleBadge {
  const kind = moduleKind || rawModules[module]?.moduleKind || 'official';
  const isDlc = module === 'NavalDLC';
  const isNativeModule = module === 'Native';
  const isOfficial = kind === 'official';
  const isMod = kind === 'mod';
  const tone: ModuleBadge['tone'] = isNativeModule ? 'native' : isDlc ? 'dlc' : isMod ? 'mod' : 'official';
  return {
    module,
    labelZh: labelZhMap[module] ?? rawModules[module]?.labelZh ?? module,
    shortLabel: MODULE_SHORT_LABELS[module] ?? module,
    moduleKind: kind,
    tone,
    isOfficial,
    isDlc,
    isMod,
    isNativeModule,
  };
}

function summariseModel(raw: ModelRecord | undefined, fallbackKey: string): ModelSummary | null {
  if (!raw) return null;
  const materials = Array.isArray(raw.materials) ? raw.materials : [];
  return {
    key: raw.key ?? fallbackKey,
    set: stringValue(raw.set),
    module: stringValue(raw.module),
    file: stringValue(raw.file),
    dae: stringValue(raw.dae),
    bytes: numberOr(raw.bytes, 0),
    daeBytes: numberOr(raw.daeBytes, 0),
    vertexCount: numberOr(raw.vertexCount, 0),
    indexCount: numberOr(raw.indexCount, 0),
    triangleCount: numberOr(raw.triangleCount, 0),
    submeshCount: numberOr(raw.submeshCount, 0),
    morphCount: numberOr(raw.morphCount, 0),
    materialNames: materials.map((m) => stringValue(m.name ?? '')).filter(Boolean),
    materialGuids: materials.map((m) => stringValue(m.guid)).filter(Boolean),
    textureRefCount: materials.reduce((n, m) => n + (Array.isArray(m.textureRefs) ? m.textureRefs.length : 0), 0),
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String) : [],
  };
}

function buildVariants(raw: V4RawArmorItem, meshNames: string[]): ItemVariants {
  const names = Array.from(new Set(meshNames.filter(Boolean)));
  const hasConverted = names.some((n) => /_converted(?:_slim)?$/.test(n));
  const hasConvertedSlim = names.some((n) => /_converted_slim$/.test(n));
  const hasSlim = names.some((n) => /_slim$/.test(n));
  const hasExplicitFemale = names.some((n) => /_female(?:$|_)/.test(n));
  const hasExplicitMale = names.some((n) => /_male(?:$|_)/.test(n));
  const hasUngenderedBase = names.some(
    (n) => !/_(?:female|male)(?:$|_)/.test(n) && !/_converted(?:_slim)?$/.test(n) && !/_slim$/.test(n),
  );
  const hgv = raw.armor?.has_gender_variations;
  const hasGenderVariations = hgv === undefined || hgv === null ? null : toXmlBool(hgv, true);
  const designText = [raw.id, raw.nameEn, raw.equippedMesh, ...names].filter(Boolean).join(' ');
  const feminineDesign = FEMININE_DESIGN.test(designText);
  const femaleAssetNames = names.filter((n) => /_female(?:$|_)|_converted(?:_slim)?$|_slim$/.test(n));
  return {
    names,
    hasConverted,
    hasConvertedSlim,
    hasSlim,
    hasExplicitFemale,
    hasExplicitMale,
    hasUngenderedBase,
    hasGenderVariations,
    feminineDesign,
    femaleAssetNames,
  };
}

function fitProfile(variants: ItemVariants, hasModel: boolean): { fitByGender: Record<Gender, Fit>; primaryGender: Gender; fit: Fit } {
  // A missing model is not wearable in this real-asset app; both body types are marked cross.
  // (The v4 snapshot has no missing armor models — this is just a safe fallback.)
  const v = variants;
  const femaleHasAsset =
    v.hasExplicitFemale || v.hasConverted || v.hasSlim || v.feminineDesign || v.hasGenderVariations === false;
  const maleHasAsset = !v.feminineDesign && !(v.hasExplicitFemale && !v.hasExplicitMale && !v.hasUngenderedBase);
  const fitByGender: Record<Gender, Fit> = {
    male: hasModel && (maleHasAsset || !v.feminineDesign) && !(v.feminineDesign && !v.hasExplicitMale) ? 'native' : 'cross',
    female: hasModel && femaleHasAsset ? 'native' : 'cross',
  };
  let primaryGender: Gender = 'male';
  if (fitByGender.female === 'native' && fitByGender.male === 'cross') primaryGender = 'female';
  return { fitByGender, primaryGender, fit: fitByGender[primaryGender] };
}

export function buildOutfitCatalog(rawCatalog: V4RawCatalog, rawModelsManifest: V4RawModelsManifest): OutfitCatalog {
  if (!rawCatalog || !Array.isArray(rawCatalog.armor)) throw new Error('Invalid v4 catalog: missing armor[] array.');
  const rawModels: Record<string, ModelRecord> = rawModelsManifest?.models ?? {};
  const rawModules: Record<string, V4RawModuleInfo> = rawCatalog.modules ?? {};
  const labelZhMap: Record<string, string> = rawCatalog.moduleLabelsZh ?? {};

  const modelSummaries: Record<string, ModelSummary> = {};
  for (const [key, record] of Object.entries(rawModels)) {
    const summary = summariseModel(record, key);
    if (summary) modelSummaries[key] = summary;
  }

  // Module badges: known modules from catalog plus any module appearing on a row.
  const badges: Record<string, ModuleBadge> = {};
  for (const module of Object.keys(labelZhMap)) {
    badges[module] = makeModuleBadge(module, rawModules[module]?.moduleKind ?? 'official', labelZhMap, rawModules);
  }
  for (const [module, info] of Object.entries(rawModules)) {
    if (!badges[module]) badges[module] = makeModuleBadge(module, info.moduleKind ?? 'official', labelZhMap, rawModules);
  }
  for (const row of rawCatalog.armor) {
    if (!badges[row.module]) badges[row.module] = makeModuleBadge(row.module, row.moduleKind ?? 'official', labelZhMap, rawModules);
  }

  const items: OutfitItem[] = rawCatalog.armor.map((row) => {
    const badge = badges[row.module];
    const attrs = row.attrs ?? {};
    const armor = row.armor ?? {};
    const refs = Array.isArray(row.meshRefs) ? row.meshRefs : [];
    const meshNames: string[] = [];
    if (row.equippedMesh) meshNames.push(row.equippedMesh);
    for (const ref of refs) if (ref?.name) meshNames.push(String(ref.name));
    if (attrs.mesh) meshNames.push(String(attrs.mesh));
    const uniqueMeshNames = Array.from(new Set(meshNames));
    const modelKeys = uniqueMeshNames.filter((name) => !!rawModels[name]);
    const missingModelKeys = uniqueMeshNames.filter((name) => !rawModels[name]);
    const modelKey = modelKeys[0] ?? row.equippedMesh ?? uniqueMeshNames[0] ?? '';
    const modelSummary = modelKeys.length > 0 ? modelSummaries[modelKeys[0]] ?? null : null;
    const modelAvailable = modelSummary !== null;
    const variants = buildVariants(row, uniqueMeshNames);
    const fit = fitProfile(variants, modelAvailable);
    const nativeSlot = row.nativeSlot;
    const slots: WardrobeSlot[] = nativeSlot === 'cape' ? ['cape', 'shoulder'] : [nativeSlot];
    const armorDetails: Record<string, number> = {};
    for (const [key, value] of Object.entries(row.armorDetails ?? {})) {
      const n = numberOrNull(value);
      if (n !== null) armorDetails[key] = n;
    }
    const armorValue = numberOr(row.armorValue, 0);
    const protection: ArmorProtection = {
      head: armorDetails.head_armor ?? null,
      body: armorDetails.body_armor ?? null,
      arms: armorDetails.arm_armor ?? null,
      legs: armorDetails.leg_armor ?? null,
    };
    const hairCoverType = stringValue(armor.hair_cover_type, 'none').trim().toLowerCase() || 'none';
    const beardCoverType = stringValue(armor.beard_cover_type, 'none').trim().toLowerCase() || 'none';
    const hairMode = hairModeForCover(hairCoverType);
    const beardMode = hairModeForCover(beardCoverType);
    const nameZh = stringValue(row.nameZh ?? row.name ?? row.id);
    const nameEn = stringValue(row.nameEn ?? row.name ?? row.id);
    const typeCanonical = stringValue(row.typeCanonical ?? String(row.type ?? '').toLowerCase()).toLowerCase();
    const rawWeightValue = attrs.weight ?? row.weight;
    const rawWeight = rawWeightValue === undefined || rawWeightValue === null ? null : String(rawWeightValue);
    const culture = stringValue(attrs.culture ?? armor.culture ?? 'neutral')
      .replace(/^Culture\./i, '')
      .trim() || 'neutral';
    const searchText = normalizeOutfitSearchText([
      row.id,
      nameZh,
      nameEn,
      row.name ?? '',
      row.module,
      badge.labelZh,
      badge.shortLabel,
      row.type,
      typeCanonical,
      nativeSlot,
      hairCoverType,
      beardCoverType,
      culture,
      armorValue,
      stringValue(attrs.material_type ?? armor.material_type ?? ''),
      ...uniqueMeshNames,
    ].join(' '));
    const item: OutfitItem = {
      id: row.id,
      kind: stringValue(row.kind, 'Item'),
      nameZh,
      nameEn,
      name: stringValue(row.name ?? nameZh),
      displayName: nameZh || nameEn || row.id,
      module: row.module,
      moduleKind: badge.moduleKind,
      moduleLabelZh: badge.labelZh,
      moduleBadge: badge,
      origin: badge.tone === 'native' || badge.tone === 'official' || badge.tone === 'dlc' || badge.tone === 'mod' ? badge.tone : 'official',
      isOfficial: badge.isOfficial,
      isDlc: badge.isDlc,
      isMod: badge.isMod,
      isNativeModule: badge.isNativeModule,
      culture,
      type: stringValue(row.type),
      typeCanonical,
      weight: numberOrNull(rawWeightValue),
      rawWeight,
      slot: nativeSlot,
      equipmentGroup: nativeSlot,
      equipmentGroupLabel: WARDROBE_SLOT_LABELS_ZH[nativeSlot],
      slotLabel: WARDROBE_SLOT_LABELS_ZH[nativeSlot],
      nativeSlot,
      slots,
      wardrobeSlots: Array.isArray(row.wardrobeSlots) ? (row.wardrobeSlots as WardrobeSlot[]) : slots.slice(),
      isCapeMirror: nativeSlot === 'cape',
      armorValue,
      armorDetails,
      armorStatField: stringValue(row.armorStatField),
      protection,
      coversBody: toXmlBool(armor.covers_body, false),
      coversHands: toXmlBool(armor.covers_hands, false),
      coversLegs: toXmlBool(armor.covers_legs, false),
      coversHead: toXmlBool(armor.covers_head, false),
      hairCoverType,
      beardCoverType,
      coversHair: hairMode !== 'visible',
      coversBeard: beardMode !== 'visible',
      hairMode,
      beardMode,
      meshRefs: refs.map((ref) => ({ ...ref })),
      equippedMesh: stringValue(row.equippedMesh ?? attrs.mesh ?? uniqueMeshNames[0] ?? ''),
      modelKey,
      modelKeys,
      missingModelKeys,
      model: modelSummary,
      modelAvailable,
      variants,
      fitByGender: fit.fitByGender,
      fits: fit.fitByGender,
      primaryGender: fit.primaryGender,
      fit: fit.fit,
      attrs,
      armor,
      components: Array.isArray(row.components) ? row.components : [],
      additionalMaterialRefs: Array.isArray(row.additionalMaterialRefs) ? row.additionalMaterialRefs : [],
      meshMultipliers: Array.isArray(row.meshMultipliers) ? row.meshMultipliers : [],
      searchText,
      raw: row,
    };
    return item;
  });

  const itemsById: Record<string, OutfitItem> = {};
  for (const item of items) itemsById[item.id] = item;
  // Each tab needs its OWN array. `emptySlotRecord([])` would share one array across all
  // six tabs, making every filter return the whole catalog.
  const itemsBySlot: Record<WardrobeSlot, OutfitItem[]> = {
    head: [], cape: [], shoulder: [], body: [], hands: [], legs: [],
  };
  for (const item of items) for (const slot of item.slots) itemsBySlot[slot].push(item);
  const slotCounts = emptySlotRecord(0);
  for (const slot of WARDROBE_SLOTS) slotCounts[slot] = itemsBySlot[slot].length;

  const moduleSummaries: ArmorModuleSummary[] = Object.entries(badges)
    .map(([module, badge]) => {
      const grouped = items.filter((item) => item.module === module);
      const bySlot: Record<NativeArmorSlot, number> = { head: 0, cape: 0, body: 0, hands: 0, legs: 0 };
      for (const item of grouped) bySlot[item.nativeSlot] += 1;
      return { module, badge, total: grouped.length, bySlot };
    })
    .filter((entry) => entry.total > 0 || rawModules[entry.module] !== undefined)
    .sort((a, b) => {
      const order = ['Native', 'SandBoxCore', 'SandBox', 'StoryMode', 'NavalDLC', 'CalradiaKingdomExpansion'];
      const ai = order.indexOf(a.module);
      const bi = order.indexOf(b.module);
      return (ai === -1 ? order.length : ai) - (bi === -1 ? order.length : bi) || a.module.localeCompare(b.module);
    });

  const skins: SkinDefinition[] = (rawCatalog.skins ?? []).map(normaliseSkin);
  const skinByName: Record<string, SkinDefinition> = {};
  for (const skin of skins) skinByName[skin.name] = skin;
  const byGroup: Record<string, number> = {};
  for (const definition of Object.values(rawCatalog.appearanceItems ?? {})) {
    const group = stringValue((definition as { group?: unknown } | null)?.group, 'unknown');
    byGroup[group] = (byGroup[group] ?? 0) + 1;
  }
  const optionCount = (skinName: string, kind: SkinChoiceKind): number => skinByName[skinName]?.[kind].selectableCount ?? 0;
  const skinOptionCounts = {} as Record<SkinChoiceKind, { male: number; female: number }>;
  for (const kind of SKIN_CHOICE_KINDS) {
    skinOptionCounts[kind] = { male: optionCount('man', kind), female: optionCount('woman', kind) };
  }
  // The appearance-only pack ships no armor. Keep the module usable so the
  // pure FaceGen workspace can share the same character and export pipeline.
  const starterResolved = Object.keys(itemsById).length === 0
    ? []
    : starterOutfits.map((definition) => resolveStarterOutfit(definition, itemsById));
  const starterOutfitsById: Record<string, StarterOutfit> = {};
  for (const outfit of starterResolved) starterOutfitsById[outfit.id] = outfit;

  const catalog: OutfitCatalog = {
    schemaVersion: stringValue(rawCatalog.schemaVersion),
    generatedAt: stringValue(rawCatalog.generatedAt),
    counts: rawCatalog.counts ?? {},
    items,
    itemsById,
    itemsBySlot,
    slotCounts,
    canonicalCount: items.length,
    displayEntryCount: itemsBySlot.head.length + itemsBySlot.cape.length + itemsBySlot.shoulder.length + itemsBySlot.body.length + itemsBySlot.hands.length + itemsBySlot.legs.length,
    moduleBadges: badges,
    modules: moduleSummaries,
    starterOutfits: starterResolved,
    starterOutfitsById,
    skins,
    skinByName,
    appearanceSummary: {
      total: Object.keys(rawCatalog.appearanceItems ?? {}).length,
      byGroup,
      skinCount: skins.length,
      skinOptionCounts,
    },
    appearanceItems: rawCatalog.appearanceItems ?? {},
    appearanceAssets: rawCatalog.appearanceAssets ?? {},
    equipmentAssets: rawCatalog.equipmentAssets ?? {},
    models: rawModels,
    modelSummaries,
    oldModelMap: rawCatalog.oldModelMap ?? {},
    rawCatalog,
    getItem(id: string): OutfitItem | undefined {
      return itemsById[id];
    },
    getItemsForSlot(slot: WardrobeSlot): OutfitItem[] {
      return itemsBySlot[slot] ?? [];
    },
    filterItems(filter: OutfitFilter = {}): OutfitItem[] {
      return filterOutfitItems(items, filter);
    },
    searchItems(query: string, filter: Omit<OutfitFilter, 'search' | 'q'> = {}): OutfitItem[] {
      return filterOutfitItems(items, { ...filter, search: query });
    },
    countBySlot(list: readonly OutfitItem[] = items): Record<WardrobeSlot, number> {
      return countOutfitItemsBySlot(list);
    },
    getStarterOutfit(id: string): StarterOutfit | undefined {
      return starterOutfitsById[id];
    },
    getSkin(name: string): SkinDefinition | undefined {
      return skinByName[name];
    },
    resolveOutfitSelection(selection: OutfitSelection): ResolvedOutfitSelection {
      return resolveOutfitSelection(selection, itemsById);
    },
    computeOutfitEffect(selection: OutfitSelection): OutfitEffect {
      return computeOutfitEffect(selection, itemsById);
    },
    computeSkinMaskForOutfit(selection: OutfitSelection): number {
      return computeOutfitEffect(selection, itemsById).skinMask;
    },
  };
  setActiveOutfitCatalog(catalog);
  return catalog;
}

// ---------------------------------------------------------------------------
// Fetch loader (browser / Vite BASE_URL aware)
// ---------------------------------------------------------------------------

export const V4_CATALOG_PATH = 'assets/v4/catalog.json';
export const V4_MODELS_PATH = 'assets/v4/models.json';

function defaultBaseUrl(): string {
  const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;
  return env?.BASE_URL || '/';
}

export function resolveV4AssetUrl(path: string, baseUrl?: string): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(path)) return path;
  const base = baseUrl ?? defaultBaseUrl();
  return `${base.endsWith('/') ? base : `${base}/`}${path.replace(/^\/+/, '')}`;
}

export interface LoadOutfitCatalogOptions {
  /** Vite base URL; defaults to import.meta.env.BASE_URL or '/'. */
  baseUrl?: string;
  catalogUrl?: string;
  modelsUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export async function loadOutfitCatalog(options: LoadOutfitCatalogOptions = {}): Promise<OutfitCatalog> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') throw new Error('loadOutfitCatalog requires global fetch or options.fetchImpl.');
  const catalogUrl = options.catalogUrl ?? resolveV4AssetUrl(V4_CATALOG_PATH, options.baseUrl);
  const modelsUrl = options.modelsUrl ?? resolveV4AssetUrl(V4_MODELS_PATH, options.baseUrl);
  const init: RequestInit = options.signal ? { signal: options.signal } : {};
  const [catalogResponse, modelsResponse] = await Promise.all([fetchFn(catalogUrl, init), fetchFn(modelsUrl, init)]);
  if (!catalogResponse.ok) throw new Error(`Failed to load v4 catalog (${catalogResponse.status}) from ${catalogUrl}`);
  if (!modelsResponse.ok) throw new Error(`Failed to load v4 models (${modelsResponse.status}) from ${modelsUrl}`);
  const [catalogJson, modelsJson] = await Promise.all([
    catalogResponse.json() as Promise<V4RawCatalog>,
    modelsResponse.json() as Promise<V4RawModelsManifest>,
  ]);
  return buildOutfitCatalog(catalogJson, modelsJson);
}
