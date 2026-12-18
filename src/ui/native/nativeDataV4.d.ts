import type {
  NativeFacegenProps,
  NfgState as NativeFacegenState,
  NfgTabDefinition as NativeFacegenTab,
  NfgChangePayload,
} from './native-facegen.js';

export type { NativeFacegenState, NativeFacegenTab };

export const NATIVE_DATA_V4_SCHEMA: 'calradia-wardrobe/native-tabs';
export const NATIVE_DATA_V4_VERSION: string;
export const DEFAULT_ASSET_BASE: '/assets/ui/native/';
export const SKIN_IDS: readonly ['man', 'woman'];
export const TAB_IDS: readonly ['body', 'face', 'eyes', 'nose', 'mouth', 'hair', 'taint'];

export type SkinId = 'man' | 'woman';
export type SkinAlias = SkinId | 'male' | 'female' | 0 | 1 | '0' | '1';
export type NfgValue = number | string | boolean;
export type NfgValueBag = Record<string, any>;

export interface NativePaletteStop { value: number; index: number; selectorIndex?: number; offset?: number; hex: string; rgb?: number[]; rgb255?: number[]; image: string | null; }
export interface NativeOption {
  value: number; index: number; name?: string | null; label?: string | { zh?: string; en?: string };
  image: string | null; emptySlot?: boolean; thumbnailExpected?: string | null;
}
export interface NativeControlInfo {
  controlId: string; id: string; key: string; tab: string;
  kind: 'cards' | 'slider' | 'numeric' | 'color' | 'grid';
  sourceWidget?: string | null;
  label: { zh: string; en: string }; labelZh: string; labelEn: string;
  morphKey: string | null; slot: number | null; groupId?: number | null;
  keyTimePoint?: number; keyMin?: number | null; keyMax?: number | null;
  paramField?: string | null; valueSemantics?: string | null;
  min?: number; max?: number; step?: number; defaultValue: number; optionMax?: number;
  optionCount?: number; optionGroup?: string; palette?: string;
  hidden?: boolean; hiddenWhenFemale?: boolean; countField?: string; voiceNames?: (string | null)[];
}

export interface NativeProfile {
  skinId: SkinId; gender: 'male' | 'female'; genderCode: '0' | '1';
  labelEn: string; labelZh: string;
  tabs: NativeFacegenTab[];
  defaultValues: Record<string, number>;
  controlIndex: Record<string, NativeControlInfo>;
  indexBySlot: Record<string, string>;
  palettes: { skin: NativePaletteStop[]; hair: NativePaletteStop[]; tattoo: NativePaletteStop[]; eye: NativePaletteStop[] };
  options: { hair: NativeOption[]; eyebrow: NativeOption[]; beard: NativeOption[]; tattoo: NativeOption[] };
  counts: {
    tabs: number; visibleControls: number; indexedControls: number; deformKeys: number; genericMorphSliders: number;
    byTab: Record<string, number>;
    palette: Record<'skin' | 'hair' | 'tattoo' | 'eye', number>;
    options: Record<'hair' | 'eyebrow' | 'beard' | 'tattoo', number>;
    thumbnailsAvailable: Record<'hair' | 'eyebrow' | 'beard' | 'tattoo', number>;
    voiceTypes: number; faceTextures: number; mouthTextures: number;
  };
}

export interface NativeTabsV4Data {
  schema: 'calradia-wardrobe/native-tabs'; schemaVersion: string; generatedAt: string;
  source: Record<string, any>; assetBase: string; defaultProfile: SkinId; tabOrder: string[];
  byGender: Record<string, SkinId>;
  tabs: NativeFacegenTab[]; defaultValues: Record<string, number>; controlIndex: Record<string, NativeControlInfo>;
  palettes: NativeProfile['palettes']; options: NativeProfile['options']; counts: NativeProfile['counts'];
  profiles: Record<SkinId, NativeProfile>;
  verification: Record<string, { ok: boolean; errors: string[] }>;
  missingAssets: any[]; notes: string[];
}

export interface NativeAdapterContext {
  skinId?: SkinAlias; values?: NfgValueBag; tab?: number | string; dressed?: boolean;
}
export interface NativeAdapterResult {
  skinId: SkinId; values: NfgValueBag; state: NativeFacegenState; tab: number; dressed: boolean;
  profileChanged: boolean; genderChanged: boolean; changedId: string | null; action: string | null; value: unknown;
}
export interface NativeAdapterBuildArgs extends Omit<NativeFacegenProps, 'tabs' | 'state' | 'onChange' | 'assetBase'> {
  skinId?: SkinAlias; values?: NfgValueBag; tab?: number | string; dressed?: boolean; assetBase?: string;
  onChange?: ((event: NfgChangePayload) => void) | ((adapted: NativeAdapterResult) => void);
  autoAdaptOnChange?: boolean;
}
export interface NativeDataV4Adapter {
  readonly data: NativeTabsV4Data; readonly schema: string; readonly version: string;
  readonly defaultAssetBase: string; readonly defaultProfile: SkinId; readonly profiles: Record<SkinId, NativeProfile>;
  profile(skinId?: SkinAlias): NativeProfile; getProfile(skinId?: SkinAlias): NativeProfile;
  cloneProfile(skinId?: SkinAlias): NativeProfile;
  tabs(skinId?: SkinAlias): NativeFacegenTab[]; getTabs(skinId?: SkinAlias): NativeFacegenTab[];
  defaults(skinId?: SkinAlias): Record<string, number>; getDefaultValues(skinId?: SkinAlias): Record<string, number>;
  controlIndex(skinId?: SkinAlias): Record<string, NativeControlInfo>; getControlIndex(skinId?: SkinAlias): Record<string, NativeControlInfo>;
  controlInfo(controlId: string, skinId?: SkinAlias): NativeControlInfo | null;
  palette(name: 'skin' | 'hair' | 'tattoo' | 'eye', skinId?: SkinAlias): NativePaletteStop[];
  paletteFor(name: 'skin' | 'hair' | 'tattoo' | 'eye', skinId?: SkinAlias): NativePaletteStop[];
  options(name: 'hair' | 'eyebrow' | 'beard' | 'tattoo', skinId?: SkinAlias): NativeOption[];
  optionsFor(name: 'hair' | 'eyebrow' | 'beard' | 'tattoo', skinId?: SkinAlias): NativeOption[];
  counts(skinId?: SkinAlias): NativeProfile['counts'];
  normalizeSkinId(input?: SkinAlias | string | null): SkinId;
  resolveSkin(skinId: SkinAlias | undefined, values?: NfgValueBag): SkinId;
  normalizeValues(skinId: SkinAlias | undefined, values?: NfgValueBag): NfgValueBag;
  sanitize(skinId: SkinAlias | undefined, values?: NfgValueBag): NfgValueBag;
  switchProfile(values: NfgValueBag, nextSkinId: SkinAlias): NfgValueBag;
  stateFor(skinId: SkinAlias | undefined, values?: NfgValueBag, extra?: { tab?: number | string; dressed?: boolean }): NativeFacegenState;
  buildState(skinId: SkinAlias | undefined, values?: NfgValueBag, extra?: { tab?: number | string; dressed?: boolean }): NativeFacegenState;
  buildProps(args?: NativeAdapterBuildArgs): NativeFacegenProps;
  onChange(event: NfgChangePayload, context?: NativeAdapterContext): NativeAdapterResult;
  applyChange(event: NfgChangePayload, context?: NativeAdapterContext): NativeAdapterResult;
}

export function normalizeSkinId(input?: SkinAlias | string | null, data?: { defaultProfile?: SkinId; profiles?: Record<string, unknown> }): SkinId;
export function skinIdForGender(gender: number | string): SkinId;
export function genderForSkinId(skinId: SkinAlias | string): 0 | 1;
export function createNativeFacegenAdapter(data: NativeTabsV4Data | unknown, options?: { assetBase?: string }): NativeDataV4Adapter;
export default createNativeFacegenAdapter;
