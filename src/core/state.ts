import {
  BEARD_STYLES,
  EYE_COLORS,
  EYE_SLIDERS,
  FACE_SLIDERS,
  HAIR_COLORS,
  LIP_COLORS,
  MOUTH_SLIDERS,
  NOSE_SLIDERS,
  SKIN_TONES,
  TAINT_COLORS,
  TAINT_STYLES,
  hairStylesFor,
  type Gender,
  type TabId,
} from '../data/appearance';
import { SLOTS, WARDROBE, type SlotId } from '../data/outfits';

export type OutfitState = Record<SlotId, string>;

export interface CharacterState {
  version: 2;
  name: string;
  gender: Gender;
  skin: number;
  voice: number;
  voicePitch: number;
  height: number;
  weight: number;
  build: number;
  /** 58 original FaceGen morph weights, split by editor tab. 0–100, neutral 50. */
  face: Record<string, number>;
  eyes: Record<string, number> & { color: number };
  nose: Record<string, number>;
  mouth: Record<string, number> & { color: number };
  hair: { style: string; color: number; beard: string };
  taints: { style: string; color: number; opacity: number };
  outfit: OutfitState;
}

export type GroupId = TabId | 'outfit';

export const STORAGE_KEYS = {
  current: 'calradia-wardrobe.current.v2',
  presets: 'calradia-wardrobe.presets.v2',
  ui: 'calradia-wardrobe.ui.v2',
} as const;

export const MAX_NAME_LENGTH = 18;
export const STATE_VERSION = 2;

export function cloneState<T>(value: T): T {
  return structuredClone(value);
}

function blankSliders(defs: readonly { key: string }[]): Record<string, number> {
  return Object.fromEntries(defs.map((d) => [d.key, 50]));
}

export function createDefaultState(gender: Gender = 'female'): CharacterState {
  if (gender === 'male') {
    const face = blankSliders(FACE_SLIDERS);
    Object.assign(face, {
      FaceWidth: 53, FaceRatio: 52, Cheeks: 47, CheekboneWidth: 54, CheekboneHeight: 51, JawLine: 59,
      FaceSharpness: 57, JawHeight: 56, CenterHeight: 51, EarSize: 52,
    });
    const eyes = { ...blankSliders(EYE_SLIDERS), color: 4 };
    Object.assign(eyes, { EyeSize: 49, EyeDepth: 53, EyeSocketSize: 54, BrowMiddleHeight: 52 });
    const nose = { ...blankSliders(NOSE_SLIDERS) };
    Object.assign(nose, { NoseBridge: 55, NoseWidth: 54, NoseDefinition: 54 });
    const mouth = { ...blankSliders(MOUTH_SLIDERS), color: 0 };
    Object.assign(mouth, { ChinShape: 52, MouthWidth: 52, LipThickness: 45, LipsForward: 52, ChinForward: 51 });
    return {
      version: STATE_VERSION,
      name: '无名佣兵',
      gender: 'male',
      skin: 4,
      voice: 1,
      voicePitch: 36,
      height: 56,
      weight: 48,
      build: 56,
      face,
      eyes,
      nose,
      mouth,
      hair: { style: 'm-short', color: 3, beard: 'b-heavy-short' },
      taints: { style: 'none', color: 0, opacity: 78 },
      outfit: { head: 'none', cape: 'none', shoulder: 'none', body: 'none', hands: 'none', legs: 'none' },
    };
  }
  const face = blankSliders(FACE_SLIDERS);
  Object.assign(face, {
    FaceWidth: 46, Cheeks: 44, CheekboneHeight: 53, CheekboneWidth: 46, JawLine: 44, FaceSharpness: 52,
    CenterHeight: 50, EarSize: 47, OldFace: 45,
  });
  const eyes = { ...blankSliders(EYE_SLIDERS), color: 1 };
  Object.assign(eyes, { EyeSize: 51, EyeRoundness: 52, EyeShape: 52, EyeOuterCornerHeight: 53, EyelidHeight: 52, MonolidEyes: 42, EyebrowDepth: 49 });
  const nose = { ...blankSliders(NOSE_SLIDERS) };
  Object.assign(nose, { NoseBridge: 52, NoseLength: 47, NoseWidth: 43, NoseTipHeight: 52, NoseAngle: 54, NoseSize: 46, NostrilScale: 43 });
  const mouth = { ...blankSliders(MOUTH_SLIDERS), color: 2 };
  Object.assign(mouth, { LipThickness: 51, LipsFrown: 52, MouthWidth: 47, LipShapeTop: 51, LipShapeBottom: 50 });
  return {
    version: STATE_VERSION,
    name: '艾莉娅',
    gender: 'female',
    skin: 1,
    voice: 2,
    voicePitch: 58,
    height: 50,
    weight: 38,
    build: 38,
    face,
    eyes,
    nose,
    mouth,
    hair: { style: 'f-long', color: 0, beard: 'b-none' },
    taints: { style: 'none', color: 0, opacity: 82 },
    outfit: { head: 'none', cape: 'none', shoulder: 'none', body: 'none', hands: 'none', legs: 'none' },
  };
}

/** All 58 official morph names and the weight for the current character. */
export function allMorphWeights(state: CharacterState): Record<string, number> {
  return { ...state.face, ...state.eyes, ...state.nose, ...state.mouth };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function indexIn(value: unknown, length: number, fallback: number): number {
  return numberIn(value, fallback, 0, Math.max(0, length - 1));
}

function idIn<T extends string>(value: unknown, ids: readonly T[], fallback: T): T {
  return typeof value === 'string' && ids.includes(value as T) ? (value as T) : fallback;
}

/** Never trust persisted / imported data: rebuild it on top of a clean default. */
export function normalizeCharacter(input: unknown): CharacterState {
  const raw = isRecord(input) ? input : {};
  const gender: Gender = raw.gender === 'male' ? 'male' : 'female';
  const base = createDefaultState(gender);
  base.name = typeof raw.name === 'string' ? raw.name.trim().slice(0, MAX_NAME_LENGTH) || base.name : base.name;
  base.skin = indexIn(raw.skin, SKIN_TONES.length, base.skin);
  base.voice = numberIn(raw.voice, base.voice, 1, 4);
  base.voicePitch = numberIn(raw.voicePitch, base.voicePitch, 0, 100);
  base.height = numberIn(raw.height, base.height, 0, 100);
  base.weight = numberIn(raw.weight, base.weight, 0, 100);
  base.build = numberIn(raw.build, base.build, 0, 100);

  const faceRaw = isRecord(raw.face) ? raw.face : {};
  for (const { key } of FACE_SLIDERS) base.face[key] = numberIn(faceRaw[key], base.face[key], 0, 100);

  const eyesRaw = isRecord(raw.eyes) ? raw.eyes : {};
  for (const { key } of EYE_SLIDERS) base.eyes[key] = numberIn(eyesRaw[key], base.eyes[key], 0, 100);
  base.eyes.color = indexIn(eyesRaw.color, EYE_COLORS.length, base.eyes.color);

  const noseRaw = isRecord(raw.nose) ? raw.nose : {};
  for (const { key } of NOSE_SLIDERS) base.nose[key] = numberIn(noseRaw[key], base.nose[key], 0, 100);

  const mouthRaw = isRecord(raw.mouth) ? raw.mouth : {};
  for (const { key } of MOUTH_SLIDERS) base.mouth[key] = numberIn(mouthRaw[key], base.mouth[key], 0, 100);
  base.mouth.color = indexIn(mouthRaw.color, LIP_COLORS.length, base.mouth.color);

  const hairRaw = isRecord(raw.hair) ? raw.hair : {};
  const styles = hairStylesFor(gender);
  base.hair.style = idIn(hairRaw.style, styles.map((s) => s.id), base.hair.style);
  base.hair.color = indexIn(hairRaw.color, HAIR_COLORS.length, base.hair.color);
  base.hair.beard = gender === 'male' ? idIn(hairRaw.beard, BEARD_STYLES.map((s) => s.id), base.hair.beard) : 'b-none';

  const taintsRaw = isRecord(raw.taints) ? raw.taints : {};
  base.taints.style = idIn(taintsRaw.style, TAINT_STYLES.map((s) => s.id), base.taints.style);
  base.taints.color = indexIn(taintsRaw.color, TAINT_COLORS.length, base.taints.color);
  base.taints.opacity = numberIn(taintsRaw.opacity, base.taints.opacity, 0, 100);

  const outfitRaw = isRecord(raw.outfit) ? raw.outfit : {};
  for (const slot of SLOTS) {
    base.outfit[slot.id] = idIn(outfitRaw[slot.id], WARDROBE[slot.id].map((i) => i.id), slot.defaultItem);
  }
  return base;
}

export function randomSlider(mean = 50, spread = 12): number {
  const u = Math.max(0.0001, Math.random());
  const v = Math.max(0.0001, Math.random());
  const gaussian = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  // Keep randomized faces plausible: most sculpture values stay within 25–75.
  return Math.round(Math.min(84, Math.max(16, mean + gaussian * spread)));
}

export function pickIndex(length: number): number {
  return Math.floor(Math.random() * length);
}

export function randomizeGroup(state: CharacterState, group: GroupId): CharacterState {
  const next = cloneState(state);
  const pick = <T>(values: readonly T[]): T => values[pickIndex(values.length)];
  switch (group) {
    case 'body': {
      next.skin = pickIndex(SKIN_TONES.length);
      next.voice = 1 + pickIndex(4);
      next.voicePitch = randomSlider(50, 16);
      next.height = randomSlider(next.gender === 'male' ? 58 : 48, 12);
      next.weight = randomSlider(next.gender === 'male' ? 49 : 43, 12);
      next.build = randomSlider(next.gender === 'male' ? 56 : 40, 12);
      break;
    }
    case 'face': {
      for (const { key } of FACE_SLIDERS) next.face[key] = randomSlider(50, key === 'FaceAsymetry' ? 10 : 11);
      if (next.gender === 'male') next.face.JawLine = randomSlider(60, 9);
      else next.face.JawLine = randomSlider(43, 9);
      break;
    }
    case 'eyes': {
      for (const { key } of EYE_SLIDERS) next.eyes[key] = randomSlider(50, 10);
      next.eyes.color = pickIndex(EYE_COLORS.length);
      break;
    }
    case 'nose': {
      for (const { key } of NOSE_SLIDERS) next.nose[key] = randomSlider(50, 10);
      break;
    }
    case 'mouth': {
      for (const { key } of MOUTH_SLIDERS) next.mouth[key] = randomSlider(50, 9);
      next.mouth.color = pickIndex(LIP_COLORS.length);
      break;
    }
    case 'hair': {
      const styles = hairStylesFor(next.gender);
      next.hair.style = pick(styles).id;
      next.hair.color = pickIndex(HAIR_COLORS.length);
      if (next.gender === 'male') next.hair.beard = pick(BEARD_STYLES).id;
      else next.hair.beard = 'b-none';
      break;
    }
    case 'taints': {
      next.taints.style = pick(TAINT_STYLES).id;
      next.taints.color = pickIndex(TAINT_COLORS.length);
      next.taints.opacity = randomSlider(76, 11);
      break;
    }
    case 'outfit': {
      for (const slot of SLOTS) {
        const items = WARDROBE[slot.id];
        const optional = slot.id === 'head' || slot.id === 'cape' || slot.id === 'shoulder' || slot.id === 'hands' || slot.id === 'legs';
        const index = optional && Math.random() < 0.22 ? 0 : 1 + pickIndex(Math.max(1, items.length - 1));
        next.outfit[slot.id] = items[Math.min(index, items.length - 1)].id;
      }
      break;
    }
  }
  return normalizeCharacter(next);
}

export function randomizeEverything(state: CharacterState): CharacterState {
  const gender: Gender = Math.random() < 0.5 ? 'female' : 'male';
  let next = createDefaultState(gender);
  next.name = state.name;
  next = randomizeGroup(next, 'body');
  next = randomizeGroup(next, 'face');
  next = randomizeGroup(next, 'eyes');
  next = randomizeGroup(next, 'nose');
  next = randomizeGroup(next, 'mouth');
  next = randomizeGroup(next, 'hair');
  next = randomizeGroup(next, 'outfit');
  if (Math.random() < 0.65) next.taints.style = 'none';
  else {
    next.taints.style = TAINT_STYLES[1 + pickIndex(TAINT_STYLES.length - 1)].id;
    next.taints.color = pickIndex(TAINT_COLORS.length);
  }
  return normalizeCharacter(next);
}

export function resetGroup(state: CharacterState, group: GroupId): CharacterState {
  const defaults = createDefaultState(state.gender);
  const next = cloneState(state);
  switch (group) {
    case 'body': {
      next.skin = defaults.skin;
      next.voice = defaults.voice;
      next.voicePitch = defaults.voicePitch;
      next.height = defaults.height;
      next.weight = defaults.weight;
      next.build = defaults.build;
      break;
    }
    case 'face':
      next.face = defaults.face;
      break;
    case 'eyes':
      next.eyes = defaults.eyes;
      break;
    case 'nose':
      next.nose = defaults.nose;
      break;
    case 'mouth':
      next.mouth = defaults.mouth;
      break;
    case 'hair':
      next.hair = defaults.hair;
      break;
    case 'taints':
      next.taints = defaults.taints;
      break;
    case 'outfit':
      next.outfit = defaults.outfit;
      break;
  }
  return next;
}

export function resetEverything(state: CharacterState): CharacterState {
  const defaults = createDefaultState(state.gender);
  defaults.name = state.name;
  return defaults;
}

export type StateListener = (state: CharacterState, meta: { kind: 'update' | 'undo' | 'redo' | 'replace' | 'hydrate' }) => void;

export class EditorStore {
  private current: CharacterState;
  private past: CharacterState[] = [];
  private future: CharacterState[] = [];
  private listeners = new Set<StateListener>();
  private lastCoalesceKey = '';
  private lastCoalesceAt = 0;
  private readonly historyLimit = 72;

  constructor(initial: CharacterState) {
    this.current = normalizeCharacter(initial);
  }

  get state(): CharacterState {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get historySize(): number {
    return this.past.length;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(mutator: (draft: CharacterState) => void, options: { coalesceKey?: string } = {}): boolean {
    const prev = this.current;
    const draft = cloneState(prev);
    mutator(draft);
    const next = normalizeCharacter(draft);
    if (JSON.stringify(next) === JSON.stringify(prev)) return false;
    const now = Date.now();
    const coalesce = Boolean(
      options.coalesceKey && options.coalesceKey === this.lastCoalesceKey && now - this.lastCoalesceAt < 1000,
    );
    if (!coalesce) {
      this.past.push(prev);
      if (this.past.length > this.historyLimit) this.past.shift();
    }
    this.future = [];
    this.lastCoalesceKey = options.coalesceKey ?? '';
    this.lastCoalesceAt = now;
    this.current = next;
    this.emit('update');
    return true;
  }

  replace(next: CharacterState, options: { record?: boolean } = {}): void {
    const normalized = normalizeCharacter(next);
    if (JSON.stringify(normalized) === JSON.stringify(this.current)) return;
    if (options.record !== false) {
      this.past.push(this.current);
      if (this.past.length > this.historyLimit) this.past.shift();
    }
    this.future = [];
    this.resetCoalescing();
    this.current = normalized;
    this.emit('replace');
  }

  hydrate(next: CharacterState): void {
    this.current = normalizeCharacter(next);
    this.past = [];
    this.future = [];
    this.resetCoalescing();
    this.emit('hydrate');
  }

  undo(): boolean {
    const prev = this.past.pop();
    if (!prev) return false;
    this.future.unshift(this.current);
    this.current = prev;
    this.resetCoalescing();
    this.emit('undo');
    return true;
  }

  redo(): boolean {
    const next = this.future.shift();
    if (!next) return false;
    this.past.push(this.current);
    this.current = next;
    this.resetCoalescing();
    this.emit('redo');
    return true;
  }

  private resetCoalescing(): void {
    this.lastCoalesceKey = '';
    this.lastCoalesceAt = 0;
  }

  private emit(kind: 'update' | 'undo' | 'redo' | 'replace' | 'hydrate'): void {
    for (const listener of this.listeners) listener(this.current, { kind });
  }
}

/** Load current state from browser storage, returning null when nothing usable exists. */
export function loadCurrentState(storage: Pick<Storage, 'getItem'> = localStorage): CharacterState | null {
  try {
    const raw = storage.getItem(STORAGE_KEYS.current);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== STATE_VERSION) return null;
    return normalizeCharacter(parsed);
  } catch {
    return null;
  }
}
