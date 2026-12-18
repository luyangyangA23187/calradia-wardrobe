/* Type declarations for native-facegen.js (Bannerlord 1.5.7 FaceGen UI module). */

export declare const VERSION: string;

export type NfgLocale = 'zh' | 'en' | (string & {});
export type NfgValue = string | number;
export type NfgLocalizedText = string | Partial<Record<'zh' | 'zh-CN' | 'cn' | 'en' | 'en-US' | string, string>>;

export interface NfgLocalized {
  label?: NfgLocalizedText;
  labelZh?: NfgLocalizedText;
  labelEn?: NfgLocalizedText;
}

export interface NfgBaseControl extends NfgLocalized {
  id?: string;
  type?: 'cards' | 'slider' | 'numeric' | 'color' | 'grid' | string;
  /** Alias of type. */
  kind?: string;
  /** If `type` is omitted, a string `format` is treated as the control type (e.g. 'numberSelector'); a function is the display formatter. */
  format?: string | ((value: number, control: NfgNumericControl | NfgSliderControl, locale: string) => string | number);
  disabled?: boolean;
  [key: string]: unknown;
}

export interface NfgOption {
  value: NfgValue;
  label?: NfgLocalizedText;
  labelZh?: NfgLocalizedText;
  labelEn?: NfgLocalizedText;
  /** cards: glyph image path relative to assetBase; color: optional pre-tinted image; grid: thumbnail path relative to assetBase. */
  icon?: string;
  image?: string;
  color?: string;
  hex?: string;
  glyphOffsetY?: number;
  yOffset?: number;
}

export interface NfgCardsControl extends NfgBaseControl {
  type: 'cards';
  options: Array<NfgOption | string>;
  defaultValue?: NfgValue;
  value?: NfgValue;
}
export interface NfgSliderControl extends NfgBaseControl {
  type: 'slider';
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  value?: number;
  displayOffset?: number;
  format?: (value: number, control: NfgSliderControl, locale: string) => string | number;
}
export interface NfgNumericControl extends NfgBaseControl {
  type: 'numeric' | 'numberSelector' | 'number' | string;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  value?: number;
  displayOffset?: number;
  format?: (value: number, control: NfgNumericControl, locale: string) => string | number;
  /** true or an object; adds the 48x48 VoiceSampleButton beside a Body selector. */
  preview?: boolean | { label?: NfgLocalizedText; hint?: NfgLocalizedText };
}
export interface NfgColorControl extends NfgBaseControl {
  type: 'color' | 'swatch' | 'swatches' | 'palette' | string;
  options?: Array<NfgOption | string>;
  colors?: Array<NfgOption | string>;
  swatches?: Array<NfgOption | string>;
  palette?: Array<NfgOption | string>;
  defaultValue?: NfgValue;
  value?: NfgValue;
  defaultIndex?: number;
}
export interface NfgGridControl extends NfgBaseControl {
  type: 'grid' | 'thumbnails' | 'thumbGrid' | string;
  options?: Array<NfgOption | string>;
  images?: string[];
  imagePattern?: string | ((index: number) => string);
  count?: number;
  optionLabel?: (index: number) => NfgLocalizedText | undefined;
  defaultValue?: NfgValue;
  value?: NfgValue;
  defaultIndex?: number;
}
export type NfgControl = NfgCardsControl | NfgSliderControl | NfgNumericControl | NfgColorControl | NfgGridControl | NfgBaseControl;

export interface NfgTabDefinition extends NfgLocalized {
  id?: string;
  label?: NfgLocalizedText;
  /** FaceGen tab icon base name: Body | Face | Eyes | Nose | Mouth | Hair | Taint. Defaults by tab index. */
  icon?: 'Body' | 'Face' | 'Eyes' | 'Nose' | 'Mouth' | 'Hair' | 'Taint' | string;
  /** body: cards/color/numeric/sliders; rows|list: optional numeric rows + sliders; picker: colors + grid(s). */
  layout?: 'body' | 'rows' | 'list' | 'picker';
  controls: NfgControl[];
}

export interface NfgState {
  /** Active tab index (0..6) or tab id. */
  tab?: number | string;
  /** Flat bag keyed by control id. Sliders/selectors use indexes/numbers, cards use their option value. */
  values?: Record<string, unknown>;
  /** Clothing state for the clothes toolbar icon (true = dressed, shows clothes_off action icon). */
  dressed?: boolean;
}

export interface NfgChangePayload {
  /** Control id; null for bulk internal fallback changes (undo/redo). */
  id: string | null;
  value?: NfgValue;
  previousValue?: NfgValue;
  control?: NfgControl;
  tabId?: string;
  tabIndex?: number;
  state: NfgState;
  previousState?: NfgState | null;
  action?: string | null;
  [key: string]: unknown;
}
export interface NfgTabChangePayload {
  tab: number;
  tabIndex: number;
  tabId: string;
  previousTab: number;
  previousTabId: string;
  state: NfgState;
}
export interface NfgActionPayload {
  action: string;
  state: NfgState;
  tab: number;
  tabId: string;
  dressed?: boolean;
}
export interface NfgVoicePreviewPayload {
  id: string;
  value: unknown;
  control?: NfgNumericControl;
  state: NfgState;
}

export interface NativeFacegenProps {
  /** Folder containing panel/, slider/, tabs/, thumbs/, swatches/, tooltip/, fonts/. Default '/assets/ui/native/'. */
  assetBase?: string;
  locale?: NfgLocale;
  /** Title text; defaults to 自定义角色 (zh) / Character Customization (en). */
  title?: NfgLocalizedText;
  state?: NfgState;
  tabs?: NfgTabDefinition[];
  /** Draw the neutral placeholder backdrop behind the 1920x1080 FaceGen stage (default true). Set false to use your own 3D scene behind it. */
  showScene?: boolean;
  /** When true the wardrobe toolbar button gets `.is-open` (host-controlled drawer state). */
  wardrobeOpen?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onChange?: (payload: NfgChangePayload) => void;
  onTabChange?: (payload: NfgTabChangePayload) => void;
  onRandom?: (payload: NfgActionPayload) => void;
  onRandomAll?: (payload: NfgActionPayload) => void;
  onReset?: (payload: NfgActionPayload) => void;
  onResetAll?: (payload: NfgActionPayload) => void;
  onUndo?: (payload: NfgActionPayload) => void;
  onRedo?: (payload: NfgActionPayload) => void;
  onWardrobe?: (payload: NfgActionPayload) => void;
  onVoicePreview?: (payload: NfgVoicePreviewPayload) => void;
  onBack?: (payload: NfgActionPayload) => void;
  onDone?: (payload: NfgActionPayload) => void;
  [key: string]: unknown;
}

export interface NativeFacegenInstance {
  readonly root: Element;
  readonly version: string;
  /** External-store render. Merges the supplied state over the current one, then refreshes everything. */
  render(nextState: NfgState): NativeFacegenInstance;
  setState(nextState: NfgState): NativeFacegenInstance;
  getState(): Required<NfgState>;
  /** Programmatic tab switch; emits onTabChange. Returns true when the active tab changed. */
  setTab(tab: number | string, options?: { emit?: boolean }): boolean;
  setHistory(flag: { canUndo?: boolean; canRedo?: boolean }): NativeFacegenInstance;
  /** Replace data/config in place: tabs, state, locale, title, assetBase, showScene, wardrobeOpen, canUndo/canRedo, callbacks. */
  setData(patch: Partial<NativeFacegenProps>): NativeFacegenInstance;
  refresh(): NativeFacegenInstance;
  destroy(): void;
}

export declare function renderNativeFacegen(root: Element, props?: NativeFacegenProps): NativeFacegenInstance;
export default renderNativeFacegen;
