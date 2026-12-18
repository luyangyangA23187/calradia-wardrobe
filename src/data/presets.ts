import { createDefaultState, normalizeCharacter, STATE_VERSION, STORAGE_KEYS, type CharacterState } from '../core/state';

export interface Preset {
  id: string;
  name: string;
  subtitle: string;
  /** Decorative accent used by preset cards. */
  accent: string;
  state: CharacterState;
  builtin?: boolean;
  /** Where the preset's visible assets come from. */
  collection?: 'official' | 'mod-cke';
  createdAt?: number;
}

function build(gender: CharacterState['gender'], name: string, mutate: (state: CharacterState) => void): CharacterState {
  const state = createDefaultState(gender);
  state.name = name;
  mutate(state);
  return normalizeCharacter(state);
}

/**
 * Eight complete looks built from v2 state keys: official FaceGen morph names,
 * original hair/beard ids, Bannerlord equipment and one CKE mod loadout.
 */
export const BUILTIN_PRESETS: Preset[] = [
  {
    id: 'builtin-frost-shieldmaiden',
    name: '霜原盾女',
    subtitle: '北境 · 王冠与鳞甲长袍',
    accent: '#8ca7b8',
    builtin: true,
    state: build('female', '瑟薇娅', (s) => {
      s.skin = 1;
      s.voice = 3;
      s.voicePitch = 42;
      s.height = 58;
      s.weight = 50;
      s.build = 56;
      Object.assign(s.face, {
        FaceWidth: 49, FaceDepth: 51, FaceRatio: 53, Cheeks: 43, CheekboneHeight: 55, CheekboneWidth: 56,
        CheekboneDepth: 53, TempleWidth: 49, JawLine: 48, FaceSharpness: 61, JawHeight: 53, CenterHeight: 52,
      });
      Object.assign(s.eyes, {
        EyeDepth: 52, EyeShape: 52, EyeToEyeDistance: 49, EyeSize: 50, EyelidHeight: 51, EyeOuterCornerHeight: 57,
        EyeInnerCornerHeight: 50, EyebrowDepth: 51, BrowMiddleHeight: 53, BrowOuterHeight: 55, color: 1,
      });
      Object.assign(s.nose, { NoseAngle: 51, NoseLength: 49, NoseBridge: 58, NoseTipHeight: 49, NoseWidth: 43, NoseDefinition: 55, NostrilScale: 43 });
      Object.assign(s.mouth, { LipThickness: 46, MouthWidth: 47, LipsFrown: 44, ChinForward: 53, ChinShape: 51, color: 1 });
      s.hair = { style: 'f-crown-braid', color: 0, beard: 'b-none' };
      s.taints = { style: 'cheek-stripes', color: 2, opacity: 76 };
      s.outfit = {
        head: 'sturgian_crown', cape: 'battania_cloak_b', shoulder: 'battania_warlord_pauldrons',
        body: 'sturgian_lamellar_gambeson', hands: 'vlandia_leather_stripes_bracers', legs: 'cav_boots',
      };
    }),
  },
  {
    id: 'builtin-imperial-tribune',
    name: '帝国保民官',
    subtitle: '帝国 · 月桂冠与板甲战靴',
    accent: '#c7a357',
    builtin: true,
    state: build('male', '马库斯', (s) => {
      s.skin = 5;
      s.voice = 1;
      s.voicePitch = 30;
      s.height = 64;
      s.weight = 53;
      s.build = 66;
      Object.assign(s.face, {
        FaceWidth: 57, FaceDepth: 53, FaceRatio: 53, Cheeks: 48, CheekboneHeight: 54, CheekboneWidth: 56,
        CheekboneDepth: 54, TempleWidth: 54, JawLine: 66, FaceSharpness: 64, JawHeight: 59, CenterHeight: 52,
        NeckSlope: 48, OldFace: 58,
      });
      Object.assign(s.eyes, {
        EyeDepth: 49, EyeShape: 45, EyeToEyeDistance: 48, EyeSize: 45, EyelidHeight: 47, EyeOuterCornerHeight: 46,
        EyebrowDepth: 55, BrowMiddleHeight: 53, BrowOuterHeight: 48, BrowInnerHeight: 52, EyeSocketSize: 55, color: 0,
      });
      Object.assign(s.nose, { NoseAngle: 52, NoseLength: 52, NoseBridge: 61, NoseTipHeight: 49, NoseWidth: 53, NoseDefinition: 58, NoseSize: 53, NoseShape: 52 });
      Object.assign(s.mouth, { LipShapeTop: 49, MouthWidth: 54, ChinForward: 58, ChinShape: 56, ChinLength: 53, LipsFrown: 43, LipThickness: 41, LipsForward: 53, color: 0 });
      s.hair = { style: 'm-short', color: 3, beard: 'b-heavy-short' };
      s.taints = { style: 'none', color: 0, opacity: 70 };
      s.outfit = {
        head: 'empire_crown', cape: 'empire_cape_a', shoulder: 'empire_plate_armor_shoulder',
        body: 'empire_plate_armor', hands: 'empire_plate_armor_gauntlets', legs: 'empire_plate_armor_boots',
      };
    }),
  },
  {
    id: 'builtin-battanian-ranger',
    name: '林间巡林客',
    subtitle: '巴旦尼亚 · 兜帽与林地披篷',
    accent: '#7f9b63',
    builtin: true,
    state: build('male', '凯尔', (s) => {
      s.skin = 4;
      s.voice = 2;
      s.voicePitch = 44;
      s.height = 57;
      s.weight = 45;
      s.build = 55;
      Object.assign(s.face, {
        FaceWidth: 51, FaceDepth: 54, FaceRatio: 54, Cheeks: 42, CheekboneHeight: 55, CheekboneWidth: 57,
        CheekboneDepth: 55, TempleWidth: 50, JawLine: 54, FaceSharpness: 63, JawHeight: 55, CenterHeight: 53,
        FaceAsymetry: 55, NeckSlope: 52, OldFace: 55,
      });
      Object.assign(s.eyes, {
        EyeDepth: 57, EyeShape: 49, EyeToEyeDistance: 50, EyeSize: 47, EyelidHeight: 50, MonolidEyes: 44,
        EyeOuterCornerHeight: 52, EyeInnerCornerHeight: 49, EyebrowDepth: 57, EyePosition: 51, BrowMiddleHeight: 53,
        BrowOuterHeight: 52, BrowInnerHeight: 52, EyeSocketSize: 55, color: 2,
      });
      Object.assign(s.nose, { NoseAngle: 53, NoseLength: 50, NoseBridge: 61, NoseTipHeight: 50, NoseWidth: 49, NoseDefinition: 56, NoseBump: 55, NoseShape: 51 });
      Object.assign(s.mouth, { LipShapeTop: 48, MouthWidth: 48, ChinForward: 52, ChinShape: 54, LipsFrown: 46, LipThickness: 39, LipsForward: 51, color: 0 });
      s.hair = { style: 'm-wavy', color: 2, beard: 'b-goatee' };
      s.taints = { style: 'tribal', color: 4, opacity: 62 };
      s.outfit = {
        head: 'battania_civil_hood', cape: 'battania_woodland_cloak', shoulder: 'battania_warlord_pauldrons',
        body: 'battania_dress_a', hands: 'khuzait_leather_armor_hand', legs: 'battania_leather_boots_a',
      };
    }),
  },
  {
    id: 'builtin-aserai-stargazer',
    name: '沙海观星贵妇',
    subtitle: '阿塞莱 · 金冠、礼袍与宫廷礼鞋',
    accent: '#d5b778',
    builtin: true,
    state: build('female', '泽娜布', (s) => {
      s.skin = 8;
      s.voice = 3;
      s.voicePitch = 54;
      s.height = 52;
      s.weight = 43;
      s.build = 36;
      Object.assign(s.face, {
        FaceWidth: 45, FaceDepth: 50, FaceRatio: 53, Cheeks: 43, CheekboneHeight: 57, CheekboneWidth: 54,
        CheekboneDepth: 53, TempleWidth: 45, JawLine: 38, FaceSharpness: 54, JawHeight: 47, CenterHeight: 52,
        OldFace: 43,
      });
      Object.assign(s.eyes, {
        EyeDepth: 49, EyeShape: 58, EyeToEyeDistance: 50, EyeSize: 57, EyelidHeight: 54, MonolidEyes: 38,
        EyeOuterCornerHeight: 59, EyeInnerCornerHeight: 48, EyebrowDepth: 48, EyePosition: 51, BrowMiddleHeight: 55,
        BrowOuterHeight: 53, BrowInnerHeight: 50, EyeSocketSize: 52, color: 4,
      });
      Object.assign(s.nose, { NoseAngle: 53, NoseLength: 47, NoseBridge: 50, NoseTipHeight: 53, NoseSize: 44, NoseWidth: 40, NoseDefinition: 51, NostrilScale: 41, NoseShape: 55 });
      Object.assign(s.mouth, { LipShapeTop: 54, MouthWidth: 46, ChinForward: 50, ChinShape: 47, ChinLength: 48, LipsFrown: 55, LipThickness: 59, LipShapeBottom: 56, color: 3 });
      s.hair = { style: 'f-back', color: 5, beard: 'b-none' };
      s.taints = { style: 'rune', color: 3, opacity: 62 };
      s.outfit = { head: 'aserai_crown', cape: 'none', shoulder: 'none', body: 'empire_dress', hands: 'none', legs: 'woman_shoe_a' };
    }),
  },
  {
    id: 'builtin-khuzait-outrider',
    name: '逐风骑手',
    subtitle: '库赛特 · 轻臂甲与马靴',
    accent: '#5ba5a2',
    builtin: true,
    state: build('female', '阿兰娜', (s) => {
      s.skin = 6;
      s.voice = 2;
      s.voicePitch = 60;
      s.height = 55;
      s.weight = 43;
      s.build = 48;
      Object.assign(s.face, {
        FaceWidth: 47, FaceDepth: 51, FaceRatio: 51, Cheeks: 43, CheekboneHeight: 56, CheekboneWidth: 58,
        CheekboneDepth: 55, TempleWidth: 47, JawLine: 41, FaceSharpness: 59, JawHeight: 47, CenterHeight: 52,
      });
      Object.assign(s.eyes, {
        EyeDepth: 50, EyeShape: 57, EyeToEyeDistance: 51, EyeSize: 52, EyelidHeight: 53, MonolidEyes: 44,
        EyeOuterCornerHeight: 59, EyeInnerCornerHeight: 48, EyebrowDepth: 50, EyePosition: 52, BrowMiddleHeight: 54,
        BrowOuterHeight: 56, BrowInnerHeight: 49, EyeSocketSize: 52, color: 2,
      });
      Object.assign(s.nose, { NoseAngle: 51, NoseLength: 47, NoseBridge: 53, NoseTipHeight: 52, NoseWidth: 43, NoseDefinition: 50, NoseSize: 45, NoseShape: 52 });
      Object.assign(s.mouth, { LipShapeTop: 50, MouthWidth: 45, ChinForward: 50, ChinShape: 49, LipsFrown: 52, LipThickness: 45, LipsForward: 50, color: 4 });
      s.hair = { style: 'f-short', color: 4, beard: 'b-none' };
      s.taints = { style: 'crimson-band', color: 0, opacity: 68 };
      s.outfit = { head: 'none', cape: 'none', shoulder: 'none', body: 'aserai_chain_tunic_a', hands: 'khuzait_leather_armor_hand', legs: 'cav_boots' };
    }),
  },
  {
    id: 'builtin-oathbound-knight',
    name: '誓约骑士',
    subtitle: '瓦兰迪亚 · 铁盔、锁甲与赤红披风',
    accent: '#aab3bf',
    builtin: true,
    state: build('male', '戈弗雷', (s) => {
      s.skin = 2;
      s.voice = 1;
      s.voicePitch = 27;
      s.height = 66;
      s.weight = 55;
      s.build = 68;
      Object.assign(s.face, {
        FaceWidth: 58, FaceDepth: 55, FaceRatio: 55, Cheeks: 47, CheekboneHeight: 54, CheekboneWidth: 57,
        CheekboneDepth: 55, TempleWidth: 55, JawLine: 67, FaceSharpness: 65, JawHeight: 60, CenterHeight: 53,
        OldFace: 64,
      });
      Object.assign(s.eyes, {
        EyeDepth: 53, EyeShape: 44, EyeToEyeDistance: 47, EyeSize: 44, EyelidHeight: 48, EyeOuterCornerHeight: 45,
        EyebrowDepth: 56, BrowMiddleHeight: 53, BrowOuterHeight: 49, BrowInnerHeight: 52, EyeSocketSize: 56, color: 1,
      });
      Object.assign(s.nose, { NoseAngle: 52, NoseLength: 51, NoseBridge: 62, NoseTipHeight: 50, NoseSize: 54, NoseWidth: 53, NoseDefinition: 58, NoseBump: 52, NoseShape: 53 });
      Object.assign(s.mouth, { LipShapeTop: 49, MouthWidth: 53, ChinForward: 59, ChinShape: 57, ChinLength: 54, LipsFrown: 44, LipThickness: 41, LipsForward: 53, color: 0 });
      s.hair = { style: 'm-slicked-short', color: 2, beard: 'b-trimmed' };
      s.taints = { style: 'none', color: 0, opacity: 70 };
      s.outfit = {
        head: 'vlandia_crown', cape: 'empire_cape_a', shoulder: 'empire_plate_armor_shoulder_b',
        body: 'vlandia_chainmail_a', hands: 'empire_plate_armor_gauntlets', legs: 'empire_plate_armor_boots',
      };
    }),
  },
  {
    id: 'builtin-rose-court',
    name: '玫瑰宫廷贵女',
    subtitle: '宫廷 · 北境帝冠与曳地长裙',
    accent: '#ca8b9d',
    builtin: true,
    state: build('female', '罗莎琳', (s) => {
      s.skin = 4;
      s.voice = 3;
      s.voicePitch = 60;
      s.height = 49;
      s.weight = 41;
      s.build = 34;
      Object.assign(s.face, {
        FaceWidth: 44, FaceDepth: 49, FaceRatio: 52, Cheeks: 48, CheekboneHeight: 54, CheekboneWidth: 51,
        CheekboneDepth: 51, TempleWidth: 45, JawLine: 35, FaceSharpness: 47, JawHeight: 45, CenterHeight: 52,
        OldFace: 42,
      });
      Object.assign(s.eyes, {
        EyeDepth: 48, EyeShape: 56, EyeToEyeDistance: 50, EyeSize: 58, EyelidHeight: 53, MonolidEyes: 40,
        EyeOuterCornerHeight: 54, EyeInnerCornerHeight: 49, EyebrowDepth: 48, EyePosition: 52, BrowMiddleHeight: 55,
        BrowOuterHeight: 54, BrowInnerHeight: 50, EyeSocketSize: 51, color: 3,
      });
      Object.assign(s.nose, { NoseAngle: 56, NoseLength: 43, NoseBridge: 49, NoseTipHeight: 56, NoseSize: 42, NoseWidth: 36, NoseDefinition: 46, NostrilScale: 37, NoseShape: 52 });
      Object.assign(s.mouth, { LipShapeTop: 56, MouthWidth: 45, ChinForward: 49, ChinShape: 45, ChinLength: 47, LipsFrown: 59, LipThickness: 63, LipShapeBottom: 58, color: 2 });
      s.hair = { style: 'f-tied-shoulder', color: 8, beard: 'b-none' };
      s.taints = { style: 'none', color: 0, opacity: 70 };
      s.outfit = { head: 'empire_crown_north', cape: 'none', shoulder: 'none', body: 'vlandian_noble_woman_dress', hands: 'none', legs: 'woman_shoe_a' };
    }),
  },
  {
    id: 'builtin-rhodok-warlord',
    name: '湖地女军阀',
    subtitle: 'CKE Mod · 军阀鳞皮甲与野猪皮斗篷',
    accent: '#b49b6c',
    builtin: true,
    collection: 'mod-cke',
    state: build('female', '薇奥拉', (s) => {
      s.skin = 2;
      s.voice = 3;
      s.voicePitch = 38;
      s.height = 62;
      s.weight = 52;
      s.build = 66;
      Object.assign(s.face, {
        FaceWidth: 53, FaceDepth: 53, FaceRatio: 54, Cheeks: 40, CheekboneHeight: 56, CheekboneWidth: 60,
        CheekboneDepth: 57, TempleWidth: 51, JawLine: 56, FaceSharpness: 65, JawHeight: 55, CenterHeight: 54,
        OldFace: 58,
      });
      Object.assign(s.eyes, {
        EyeDepth: 54, EyeShape: 49, EyeToEyeDistance: 49, EyeSize: 48, EyelidHeight: 49, EyeOuterCornerHeight: 56,
        EyeInnerCornerHeight: 49, EyebrowDepth: 55, BrowMiddleHeight: 53, BrowOuterHeight: 57, BrowInnerHeight: 50,
        EyeSocketSize: 54, color: 3,
      });
      Object.assign(s.nose, { NoseAngle: 52, NoseLength: 51, NoseBridge: 58, NoseTipHeight: 50, NoseWidth: 46, NoseDefinition: 57, NostrilScale: 45, NoseShape: 52 });
      Object.assign(s.mouth, { LipShapeTop: 47, MouthWidth: 49, ChinForward: 55, ChinShape: 54, ChinLength: 52, LipsFrown: 45, LipThickness: 43, LipsForward: 52, color: 0 });
      s.hair = { style: 'f-crown-braid', color: 3, beard: 'b-none' };
      s.taints = { style: 'cheek-stripes', color: 0, opacity: 72 };
      s.outfit = {
        head: 'rho_kings_helm', cape: 'rho_boarskin_cape', shoulder: 'rho_warlord_shoulders',
        body: 'rho_warlord_armor', hands: 'rho_warlord_bracers', legs: 'rho_warlord_boots',
      };
    }),
  },
];

export interface SavedPreset extends Preset {
  builtin: false;
  createdAt: number;
}

export function loadSavedPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.presets);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
      .filter((entry) => {
        const state = entry.state as Partial<CharacterState> | undefined;
        return state?.version === STATE_VERSION && Object.keys(state).length > 0;
      })
      .slice(0, 30)
      .map((entry, index) => ({
        id: typeof entry.id === 'string' ? entry.id : `saved-${index}-${Date.now()}`,
        name: typeof entry.name === 'string' ? entry.name.slice(0, 24) : '未命名方案',
        subtitle: typeof entry.subtitle === 'string' ? entry.subtitle.slice(0, 40) : '我的方案',
        accent: typeof entry.accent === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(entry.accent) ? entry.accent : '#c6a05a',
        state: normalizeCharacter(entry.state),
        builtin: false as const,
        createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

export function persistSavedPresets(presets: SavedPreset[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(presets.slice(0, 30)));
    return true;
  } catch {
    return false;
  }
}
