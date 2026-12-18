/**
 * Catalog and palettes for the real-asset editor.
 * Every hair, beard and facial morph name below is taken from the installed
 * Bannerlord v1.5.7 Native module (skins.xml / character morph data).
 */
export type Gender = 'female' | 'male';
export type TabId = 'body' | 'face' | 'eyes' | 'nose' | 'mouth' | 'hair' | 'taints';

export interface SliderDef<K extends string = string> {
  key: string;
  label: string;
  hint: string;
  /** Official Bannerlord FaceGen morph name. */
  morph?: string;
  kind?: 'range' | 'scale';
  _type?: K;
}

export interface Swatch {
  name: string;
  color: string;
}

export const SKIN_TONES: Swatch[] = [
  { name: '瓷白', color: '#fff4e9' },
  { name: '象牙', color: '#f7e5d2' },
  { name: '浅杏', color: '#efd2b6' },
  { name: '暖杏', color: '#e6c0a0' },
  { name: '珍珠', color: '#efd9d0' },
  { name: '蜜桃', color: '#ecc3ac' },
  { name: '晨光', color: '#d9ae8b' },
  { name: '浅麦', color: '#caa07c' },
  { name: '暖砂', color: '#ba8f6e' },
  { name: '浅铜', color: '#a87a59' },
  { name: '赤陶', color: '#b27a5e' },
  { name: '古铜', color: '#94664d' },
  { name: '橄榄', color: '#9c8067' },
  { name: '深麦', color: '#7e5d47' },
  { name: '胡桃', color: '#684b3b' },
  { name: '乌木', color: '#4f382f' },
];

export const EYE_COLORS: Swatch[] = [
  { name: '霜灰', color: '#7a8896' },
  { name: '苍蓝', color: '#7398b6' },
  { name: '碧湖', color: '#4b8c8a' },
  { name: '榛绿', color: '#5f7a55' },
  { name: '琥珀', color: '#a57b47' },
  { name: '赤褐', color: '#84503b' },
  { name: '暗紫', color: '#79627f' },
  { name: '银白', color: '#c8d4dc' },
];

export const HAIR_COLORS: Swatch[] = [
  { name: '麦金', color: '#c6a168' },
  { name: '浅亚麻', color: '#d9c298' },
  { name: '栗棕', color: '#9b6b44' },
  { name: '深栗', color: '#704b34' },
  { name: '墨棕', color: '#402c23' },
  { name: '乌木', color: '#231d1c' },
  { name: '银灰', color: '#b9b6b0' },
  { name: '霜白', color: '#e7e1d6' },
  { name: '赤铜', color: '#a95534' },
  { name: '酒红', color: '#753a40' },
  { name: '苔黑', color: '#31372d' },
  { name: '烬金', color: '#ae9a72' },
];

export const LIP_COLORS: Swatch[] = [
  { name: '裸杏', color: '#d4a58e' },
  { name: '豆沙', color: '#c58c86' },
  { name: '蔷薇', color: '#c76a76' },
  { name: '绛红', color: '#a93b4c' },
  { name: '珊瑚', color: '#cf7768' },
  { name: '乌梅', color: '#854860' },
  { name: '浅粉', color: '#dda6ac' },
  { name: '烟褐', color: '#9a6c61' },
];

export const TAINT_COLORS: Swatch[] = [
  { name: '朱砂', color: '#c04a38' },
  { name: '炭黑', color: '#201d1b' },
  { name: '群青', color: '#3b6296' },
  { name: '赭石', color: '#a36639' },
  { name: '苔绿', color: '#526c4a' },
  { name: '骨白', color: '#e7dcc3' },
];

function s(morph: string, label: string, hint: string): SliderDef {
  return { key: morph, label, hint, morph };
}

/** 20 of 58 official FaceGen facial morphs. */
export const FACE_SLIDERS = [
  s('FaceWidth', '脸宽', '调整颧骨与太阳穴处的横向宽度'),
  s('FaceDepth', '面部纵深', '决定整张脸的立体厚度'),
  s('FaceRatio', '面部比例', '调整面部的纵向长宽比例'),
  s('Cheeks', '面颊饱满', '改变苹果肌与面颊的丰满程度'),
  s('CheekboneHeight', '颧骨高度', '上移或下移颧骨在面中的位置'),
  s('CheekboneWidth', '颧骨宽度', '调整面中部的骨相轮廓'),
  s('CheekboneDepth', '颧骨深度', '让颧骨更靠前或更内收'),
  s('TempleWidth', '太阳穴宽度', '调整额角与太阳穴的宽度'),
  s('JawLine', '下颌线', '刻画耳下到下颌角的线条'),
  s('FaceSharpness', '轮廓锐度', '在圆润与利落的下颌之间取舍'),
  s('CenterHeight', '面中高度', '调整面中部的纵向位置'),
  s('HeadScaling', '头部比例', '微调头部整体比例'),
  s('FaceAsymetry', '面部不对称', '为骨相加入自然的不对称感'),
  s('JawHeight', '下颌高度', '调整下颌角的高低'),
  s('NeckSlope', '颈部斜度', '改变下颌与颈部过渡的斜度'),
  s('HideEars', '隐藏耳朵', '拉高后让双耳收进发际之后'),
  s('EarShape', '耳廓形状', '调整耳廓的外展与轮廓'),
  s('EarSize', '耳朵大小', '调整双耳的相对大小'),
  s('OldFace', '年龄感', '为面容增加风霜与纹路'),
  s('KidFace', '幼态感', '为面容增加幼态特征'),
] as const satisfies readonly SliderDef[];

/** 15 eye, brow and eye-socket morphs. */
export const EYE_SLIDERS = [
  s('EyeDepth', '眼睛深度', '让双眼更突出或更深陷'),
  s('EyeShape', '眼型', '在圆眼与细长眼之间调整'),
  s('EyeToEyeDistance', '双眼间距', '调整两眼之间的距离'),
  s('EyeSize', '眼睛大小', '调整眼裂的上下开合'),
  s('EyelidHeight', '上睑高度', '调整上眼睑抬起的高度'),
  s('MonolidEyes', '单睑程度', '调整内眼角褶与单睑特征'),
  s('EyeOuterCornerHeight', '外眼角高度', '让外眼角上扬或下垂'),
  s('EyeInnerCornerHeight', '内眼角高度', '调整内眼角的上下位置'),
  s('EyebrowDepth', '眉骨深度', '调整眉骨向前突出的程度'),
  s('EyePosition', '眼睛位置', '整体上移或下移双眼'),
  s('BrowOuterHeight', '眉尾高度', '调整眉尾的扬起程度'),
  s('BrowMiddleHeight', '眉峰高度', '调整眉峰的高低'),
  s('BrowInnerHeight', '眉头高度', '调整眉头与鼻梁的衔接'),
  s('EyeAsymetry', '双眼不对称', '加入轻微的眼部不对称特征'),
  s('EyeSocketSize', '眼窝大小', '调整眼窝在面中的范围'),
] as const satisfies readonly SliderDef[];

/** 12 nose morphs. */
export const NOSE_SLIDERS = [
  s('NoseAngle', '鼻梁角度', '调整鼻梁从眉心到鼻尖的斜度'),
  s('NoseLength', '鼻长', '调整鼻子的纵向长度'),
  s('NoseBridge', '鼻梁高度', '挺起或压低鼻梁'),
  s('NoseTipHeight', '鼻尖高度', '抬高或压低鼻尖'),
  s('NoseSize', '鼻子大小', '调整鼻部的整体量感'),
  s('NoseWidth', '鼻宽', '调整鼻梁与鼻翼的横向宽度'),
  s('NostrilHeight', '鼻翼高度', '改变鼻翼上下位置'),
  s('NoseDefinition', '鼻梁立体度', '调整鼻梁两侧的轮廓清晰度'),
  s('NostrilScale', '鼻翼大小', '调整鼻翼的外扩程度'),
  s('NoseBump', '鼻梁驼峰', '让鼻梁呈现微微起伏'),
  s('NoseAsymetry', '鼻子不对称', '给鼻子加入自然的不对称'),
  s('NoseShape', '鼻型', '调整鼻尖与鼻小柱的整体形态'),
] as const satisfies readonly SliderDef[];

/** 11 mouth, lip and chin morphs. */
export const MOUTH_SLIDERS = [
  s('LipShapeTop', '上唇唇形', '调整上唇唇峰与弧度'),
  s('MouthWidth', '嘴宽', '调整嘴角之间的横向宽度'),
  s('MouthPosition', '嘴部位置', '整体上移或下移嘴部'),
  s('ChinForward', '下巴前突', '让下巴更翘或更内收'),
  s('ChinShape', '下巴形状', '调整下巴尖与下颌的衔接'),
  s('ChinLength', '下巴长度', '调整下唇到下巴底部的距离'),
  s('LipsFrown', '嘴角弧度', '让嘴角上扬或下垂'),
  s('LipThickness', '嘴唇厚度', '调整双唇的饱满程度'),
  s('LipsForward', '嘴部前突', '调整双唇向前突出的程度'),
  s('LipShapeBottom', '下唇唇形', '调整下唇的弧度与轮廓'),
  s('Mouth', '嘴型', '微调静态时的嘴部形态'),
] as const satisfies readonly SliderDef[];

export interface HairStyle {
  id: string;
  name: string;
  caption: string;
  model: string;
  /** Style tag from Native/skins.xml. */
  tag: string;
}

export const FEMALE_HAIR_STYLES: HairStyle[] = [
  { id: 'f-long', model: 'female_hair_l', name: '过肩长发', caption: '垂落肩头的长直发', tag: 'LongOvershoulder' },
  { id: 'f-tied', model: 'female_hair_m', name: '束肩长发', caption: '侧分并束起的一缕', tag: 'TiedLongOverShoulder' },
  { id: 'f-shoulder', model: 'female_hair_n', name: '及肩长发', caption: '轻巧的及肩长度', tag: 'AboveShoulderLength' },
  { id: 'f-back', model: 'female_hair_o', name: '后束长发', caption: '自额前收向脑后', tag: 'TiedInBack' },
  { id: 'f-braid', model: 'female_hair_p', name: '后编发辫', caption: '垂在背后的编发', tag: 'BraidedInBack' },
  { id: 'f-tied-shoulder', model: 'female_hair_r', name: '垂肩束发', caption: '在颈后束起的及肩发', tag: 'ShoulderLengthTied' },
  { id: 'f-short', model: 'female_hair_s', name: '干练短发', caption: '来自库赛特的利落短发', tag: 'Short' },
  { id: 'f-resting', model: 'female_hair_z_a', name: '栖肩长发', caption: '自然散落在双肩', tag: 'RestingOnShoulders' },
  { id: 'f-bob', model: 'female_hair_z_b', name: '波波头', caption: '齐下颌的经典短发', tag: 'Bobbed' },
  { id: 'f-ponytail', model: 'female_hair_z_d', name: '高马尾', caption: '高高束起的马尾', tag: 'High Ponytail' },
  { id: 'f-crown-braid', model: 'female_hair_z_i', name: '王冠编发', caption: '环绕头顶的斯特吉亚长辫', tag: 'CrownBraid' },
];

export const MALE_HAIR_STYLES: HairStyle[] = [
  { id: 'm-ponytail', model: 'hair_male_g_a', name: '束发马尾', caption: '在脑后束起的马尾', tag: 'Ponytail' },
  { id: 'm-slicked-long', model: 'hair_male_g_d', name: '后梳长发', caption: '向后梳拢的及颈长发', tag: 'SlickedLong' },
  { id: 'm-tousled', model: 'hair_male_g_f', name: '蓬松乱发', caption: '不拘小节的蓬松中发', tag: 'Tousled' },
  { id: 'm-braided', model: 'hair_male_g_g', name: '编辫长发', caption: '巴旦尼亚与诺德的编辫', tag: 'BraidedAndLong' },
  { id: 'm-short', model: 'hair_male_g_h', name: '利落短发', caption: '帝国常见的短式发型', tag: 'Short' },
  { id: 'm-pageboy', model: 'hair_male_g_k', name: '页式短发', caption: '发尾内收的整齐短发', tag: 'PageBoy' },
  { id: 'm-bowl', model: 'hair_male_g_l', name: '碗盖头', caption: '轮廓圆润的短发', tag: 'Bowl' },
  { id: 'm-thin', model: 'hair_male_g_m', name: '稀疏短发', caption: '贴着头皮的薄短发', tag: 'ShortAndThin' },
  { id: 'm-slicked-short', model: 'hair_male_g_n', name: '后梳短发', caption: '露出额头的利落后梳', tag: 'SlickedShort' },
  { id: 'm-wavy', model: 'hair_male_g_o', name: '微卷短发', caption: '带一点波度的短发', tag: 'ShortWavy' },
  { id: 'm-native-braids', model: 'hair_male_g_p', name: '草原编辫', caption: '库赛特风格的编辫', tag: 'Native Braids' },
  { id: 'm-viking', model: 'hair_male_h_e', name: '维京长发', caption: '斯特吉亚与诺德的披肩长发', tag: 'Viking Hair' },
];

/** Kept as one export for older imports; gender selection filters by prefix. */
export const HAIR_STYLES: HairStyle[] = [...FEMALE_HAIR_STYLES, ...MALE_HAIR_STYLES];

export interface BeardStyle {
  id: string;
  name: string;
  caption: string;
  model: string;
  tag: string;
}

export const BEARD_STYLES: BeardStyle[] = [
  { id: 'b-none', name: '无须', caption: '保持干净的下颌', model: '', tag: 'None' },
  { id: 'b-thin', name: '细髭', caption: '库赛特式的纤细唇髭', model: 'beards_c_k', tag: 'ThinMustache' },
  { id: 'b-goatee', name: '山羊胡', caption: '轻盈收敛的颏须', model: 'beards_c_o', tag: 'LightGoatee' },
  { id: 'b-heavy-short', name: '浓密短须', caption: '沿下颌生长的厚实短须', model: 'beards_c_a', tag: 'HeavyShortBeard' },
  { id: 'b-trimmed', name: '修整短络腮', caption: '修剪整齐的短络腮胡', model: 'beards_c_s', tag: 'TrimmedDutch' },
  { id: 'b-medium', name: '中长络腮', caption: '自然垂落的中长络腮胡', model: 'beards_c_y', tag: 'MediumDutch' },
  { id: 'b-long', name: '长须', caption: '阿斯莱与诺德式长须', model: 'beards_c_d', tag: 'LongBeard' },
];

export interface TaintStyle {
  id: string;
  name: string;
  caption: string;
}

export const TAINT_STYLES: TaintStyle[] = [
  { id: 'none', name: '无战纹', caption: '保持素净的面容' },
  { id: 'cheek-stripes', name: '双颊战纹', caption: '两道斜贯面颊的部落印记' },
  { id: 'raven-band', name: '鸦翼眼带', caption: '横贯双眼的暗色战带' },
  { id: 'rune', name: '额间符文', caption: '刻在眉心的古老祝祷' },
  { id: 'claw', name: '战痕', caption: '一道越过眼睑的旧日伤痕' },
  { id: 'crimson-band', name: '赤色横纹', caption: '横过鼻梁的战士涂装' },
  { id: 'tribal', name: '靛蓝部落纹', caption: '从颧骨延伸至下颌的图腾' },
  { id: 'chin-lines', name: '下巴竖纹', caption: '肃穆而克制的仪礼纹样' },
];

export interface TabDef {
  id: TabId;
  label: string;
  kicker: string;
  icon: string;
}

export const TABS: TabDef[] = [
  { id: 'body', label: '体貌', kicker: 'Body', icon: './ui/tab-body.png' },
  { id: 'face', label: '面部', kicker: 'Face', icon: './ui/tab-face.png' },
  { id: 'eyes', label: '眼睛', kicker: 'Eyes', icon: './ui/tab-eyes.png' },
  { id: 'nose', label: '鼻子', kicker: 'Nose', icon: './ui/tab-nose.png' },
  { id: 'mouth', label: '嘴部', kicker: 'Mouth', icon: './ui/tab-mouth.png' },
  { id: 'hair', label: '发型', kicker: 'Hair', icon: './ui/tab-hair.png' },
  { id: 'taints', label: '战纹', kicker: 'Taints', icon: './ui/tab-taint.png' },
];

export function hairStylesFor(gender: Gender): HairStyle[] {
  return gender === 'female' ? FEMALE_HAIR_STYLES : MALE_HAIR_STYLES;
}

export function genderLabel(gender: Gender): string {
  return gender === 'female' ? '女性' : '男性';
}

export function heightCm(height: number): number {
  return Math.round(165 + (height / 100) * 25);
}

/** Slider values used while sculpting; all are 0–100, 50 is the original neutral shape. */
export const DEFAULT_SKIN = 0;
export const DEFAULT_VOICE = 2;
