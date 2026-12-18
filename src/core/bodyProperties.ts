/**
 * BodyProperties + native FaceGen code codec — Mount & Blade II: Bannerlord 1.5.7.
 *
 * Zero dependencies; runs in the browser and in Node (BigInt). This is the
 * canonical project implementation (research/facegen/body_properties.ts is a
 * compatibility re-export).
 *
 * The XML helpers below mirror the managed reference:
 *   BodyProperties.ToString / FromString / FromXmlNode / ClampForMultiplayer
 *   StaticBodyProperties.FromXmlNode / ToString
 *   DynamicBodyProperties.ToString
 *
 * The plain 128-hex "face code" is the 512-bit static key. In addition to the
 * official managed heightMultiplier() (KeyPart8 bits 19..24), the field layout
 * below was recovered from native MBBodyProperties.ProduceNumericKeyWithParams /
 * GetParamsFromKey with the FaceGenOracle probe mod (v1.5.7):
 *   - all 63 deform weights (normalized [0,1], quantized to 4-bit nibbles);
 *   - hair / beard / eyebrow / face texture / mouth texture / tattoo / voice;
 *   - skin / hair / eye / tattoo colour offsets, voice pitch, height;
 *   - IsHairFlipped and the four 32-bit filter masks.
 * Age, weight, build and race/gender live outside this key (see REPORT.md).
 *
 * encodeFaceGenCode() reproduces ProduceNumericKeyWithParams bit-for-bit for
 * every 1.5.7 oracle vector. decodeFaceGenCode() returns the raw nibble values
 * (nibble/15); GetParamsFromKey additionally overwrites the weight/build deform
 * slots with the BodyProperties dynamic values and zeroes hide_ears when ears
 * are not hidden — see applyFaceGenDynamicOverrides() / REPORT.md.
 */
export type U64 = bigint;

export interface StaticBodyProperties {
  /** KeyPart1..KeyPart8 as unsigned 64-bit bigints. */
  readonly parts: readonly [U64, U64, U64, U64, U64, U64, U64, U64];
}
export interface DynamicBodyProperties { age: number; weight: number; build: number; }
export interface BodyProperties { dynamic: DynamicBodyProperties; static: StaticBodyProperties; }

const MASK64 = (1n << 64n) - 1n;
const ZERO = 0n;

export function getBitsValueFromKey(part: U64, startBit: number, numBits: number): number {
  const mask = (1n << BigInt(numBits)) - 1n;
  return Number((part >> BigInt(startBit)) & mask);
}

export function setBits(value: U64, startBit: number, numBits: number, newValue: number): U64 {
  const fieldMask = (((1n << BigInt(numBits)) - 1n) << BigInt(startBit)) & MASK64;
  const cleared = value & (~fieldMask & MASK64);
  return (cleared | ((BigInt(newValue) << BigInt(startBit)) & MASK64)) & MASK64;
}

export function zeroStaticBodyProperties(): StaticBodyProperties {
  return { parts: [ZERO, ZERO, ZERO, ZERO, ZERO, ZERO, ZERO, ZERO] };
}

/** Strict parse of exactly 128 hex characters (throws on malformed input). */
export function staticBodyPropertiesFromHex(key: string): StaticBodyProperties {
  if (key.length !== 128) throw new Error(`static key must be exactly 128 hex chars, got ${key.length}`);
  if (!/^[0-9a-fA-F]{128}$/.test(key)) throw new Error('static key contains non-hex characters');
  const parts: U64[] = [];
  for (let i = 0; i < 128; i += 16) parts.push(BigInt('0x' + key.slice(i, i + 16)));
  return { parts: parts as unknown as StaticBodyProperties['parts'] };
}

/**
 * StaticBodyProperties.FromXmlNode semantics: wrong length -> all-zero key.
 * Each 16-char chunk is parsed with ulong.TryParse(AllowHexSpecifier); failed
 * chunks become 0. We mirror that per-chunk fallback.
 */
export function staticBodyPropertiesFromHexReference(key: string): StaticBodyProperties {
  if (key.length !== 128) return zeroStaticBodyProperties();
  const parts: U64[] = [];
  for (let i = 0; i < 128; i += 16) {
    const chunk = key.slice(i, i + 16);
    parts.push(/^[0-9a-fA-F]{16}$/.test(chunk) ? BigInt('0x' + chunk) : ZERO);
  }
  return { parts: parts as unknown as StaticBodyProperties['parts'] };
}

export function staticBodyPropertiesToHex(s: StaticBodyProperties): string {
  return s.parts.map((p) => (p & MASK64).toString(16).toUpperCase().padStart(16, '0')).join('');
}

export function replaceStaticPart(s: StaticBodyProperties, index1: number, value: U64): StaticBodyProperties {
  const parts = [...s.parts] as U64[];
  parts[index1 - 1] = value & MASK64;
  return { parts: parts as unknown as StaticBodyProperties['parts'] };
}

/** DynamicBodyProperties.Default = (20, .5, .5). */
export function defaultDynamicBodyProperties(): DynamicBodyProperties {
  return { age: 20, weight: 0.5, build: 0.5 };
}
/** BodyProperties.Default = age 20, weight 0, build 0, all-zero key. */
export function defaultBodyProperties(): BodyProperties {
  return { dynamic: { age: 20, weight: 0, build: 0 }, static: zeroStaticBodyProperties() };
}

function formatNumber(value: number, decimals: number): string {
  // Approximates .NET "0.##"/"0.####": fixed point then strip trailing zeros.
  let s = Number.isFinite(value) ? value.toFixed(decimals) : '0';
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0' || s === '') s = '0';
  return s;
}

/** Faithful DynamicBodyProperties.ToString (includes trailing space). */
export function dynamicBodyPropertiesToString(d: DynamicBodyProperties): string {
  return `age="${formatNumber(d.age, 2)}" weight="${formatNumber(d.weight, 4)}" build="${formatNumber(d.build, 4)}" `;
}

/**
 * Faithful BodyProperties.ToString: exactly like the game it has two spaces
 * before key= and two spaces before /> (both child ToString()s end in a space
 * and the parent adds another separator).
 */
export function bodyPropertiesToString(p: BodyProperties): string {
  return '<BodyProperties version="4" ' + dynamicBodyPropertiesToString(p.dynamic) + ' ' +
    'key="' + staticBodyPropertiesToHex(p.static) + '" ' + ' />';
}

/** Single-spaced canonical XML accepted by the game's FromString (for files/UI). */
export function bodyPropertiesToXml(p: BodyProperties): string {
  return '<BodyProperties version="4" ' + dynamicBodyPropertiesToString(p.dynamic).trimEnd() +
    ' key="' + staticBodyPropertiesToHex(p.static) + '" />';
}

/** The plain 128-character code. */
export function bodyPropertiesCode(p: BodyProperties): string {
  return staticBodyPropertiesToHex(p.static);
}

export function bodyPropertiesToJson(p: BodyProperties): { _data: string } {
  return { _data: bodyPropertiesToString(p) };
}

function parseAttributes(attrText: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) out[m[1]] = m[2] !== undefined ? m[2] : m[3];
  return out;
}

function parseNumberAttr(attrs: Record<string, string>, name: string, fallback: number): number {
  if (!(name in attrs)) return fallback;
  const n = Number(attrs[name]);
  return Number.isFinite(n) ? n : 0; // float.TryParse failure writes 0
}

function fromXmlNodeLike(_nodeName: string, attrs: Record<string, string>): { value: BodyProperties; ok: boolean } {
  const age = parseNumberAttr(attrs, 'age', 30);
  const weight = parseNumberAttr(attrs, 'weight', 0.5);
  const build = parseNumberAttr(attrs, 'build', 0.5);
  if (!('key' in attrs)) throw new Error('missing key attribute');
  const ok = attrs.key.length === 128;
  if (!ok) {
    // C#: bodyProperties = default(BodyProperties); return false;
    return { value: { dynamic: { age: 0, weight: 0, build: 0 }, static: zeroStaticBodyProperties() }, ok: false };
  }
  const s = ok ? staticBodyPropertiesFromHexReference(attrs.key) : zeroStaticBodyProperties();
  return { value: { dynamic: { age, weight, build }, static: s }, ok };
}

/** BodyProperties.FromXmlNode (element defaults 30/.5/.5; invalid -> default object). */
export function bodyPropertiesFromXmlNodeLike(attrsIn: Record<string, string>): { value: BodyProperties; ok: boolean } {
  return fromXmlNodeLike('BodyProperties', attrsIn);
}

/**
 * BodyProperties.FromString. Returns null where C# returns false.
 * Requires the literal (case-insensitive) "<BodyProperties " or
 * "<BodyPropertiesMax " prefix. `version` is ignored. Key length != 128 (or
 * bad hex) yields an all-zero static key but still returns an object (matches
 * managed code, which ignores FromXmlNode's bool).
 */
export function parseBodyProperties(text: string | null | undefined): BodyProperties | null {
  if (typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  if (!(lower.startsWith('<bodyproperties ') || lower.startsWith('<bodypropertiesmax '))) return null;
  const open = /^\s*<([A-Za-z_][\w.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/.exec(text);
  if (!open) return null;
  const name = open[1].toLowerCase();
  if (name !== 'bodyproperties' && name !== 'bodypropertiesmax') return null;
  // Well-formedness approximation: the root must be self-closed or closed by a matching end tag.
  const selfClosed = /\/\s*>$/.test(open[0]);
  if (!selfClosed) {
    const rest = text.slice(open[0].length);
    const close = new RegExp(`</${name}\\s*>\\s*$`, 'i');
    if (!close.test(rest)) return null;
    if (rest.trim().slice(0, rest.trim().length - (rest.trim().match(close) as RegExpMatchArray)[0].length).trim() !== '') return null;
  } else if (text.slice(open[0].length).trim() !== '') return null;
  const attrs = parseAttributes(open[2]);
  fromXmlNodeLike(name, attrs); // keep the reference's first parse behaviour
  const staticProps = attrs.key !== undefined && attrs.key.length === 128
    ? staticBodyPropertiesFromHexReference(attrs.key) : zeroStaticBodyProperties();
  const dynamic = {
    age: parseNumberAttr(attrs, 'age', 20),
    weight: parseNumberAttr(attrs, 'weight', 0),
    build: parseNumberAttr(attrs, 'build', 0),
  };
  return { dynamic, static: staticProps };
}

export function parseBodyPropertiesJson(obj: unknown): BodyProperties | null {
  if (typeof obj !== 'object' || obj === null) return null;
  const data = (obj as { _data?: unknown })._data;
  return typeof data === 'string' ? parseBodyProperties(data) : null;
}

/** Strict convenience constructor from the raw key (only the code is required). */
export function bodyPropertiesFromCode(key: string, age = 20, weight = 0, build = 0): BodyProperties {
  return { dynamic: { age, weight, build }, static: staticBodyPropertiesFromHex(key) };
}

/** Height = KeyPart8 bits 19..24 / 63.0 (the only field decoded in managed code). */
export function heightMultiplier(p: BodyProperties): number {
  return getBitsValueFromKey(p.static.parts[7], 19, 6) / 63;
}

/** Helper (not a managed API): overwrite KeyPart8 bits19..24 from a [0,1] fraction. */
export function withHeightFraction(p: BodyProperties, fraction: number): BodyProperties {
  const f = Math.min(1, Math.max(0, fraction));
  const bits = Math.trunc(f * 63);
  return { dynamic: p.dynamic, static: replaceStaticPart(p.static, 8, setBits(p.static.parts[7], 19, 6, bits)) };
}

export function withDynamic(p: BodyProperties, patch: Partial<DynamicBodyProperties>): BodyProperties {
  return { dynamic: { ...p.dynamic, ...patch }, static: p.static };
}

/**
 * AI-text entry point: find a real BodyProperties tag (or a bare 128-hex key)
 * inside arbitrary prose and return the verified projection (age/weight/build
 * and height). Full slider vectors require the native GetParamsFromKey call.
 */
export function extractBodyProperties(text: string | null | undefined): BodyProperties | null {
  if (typeof text !== 'string') return null;
  const tag = /<BodyProperties(?:Max)?\b[^>]*?\/>/i.exec(text) ??
    /<BodyProperties(?:Max)?\b[^>]*?>[\s\S]*?<\/BodyProperties(?:Max)?\s*>/i.exec(text);
  if (tag) {
    const got = parseBodyProperties(tag[0]);
    if (got) return got;
  }
  const bare = /(?:^|[^0-9A-Fa-f])([0-9A-Fa-f]{128})(?![0-9A-Fa-f])/.exec(text);
  if (bare) return bodyPropertiesFromCode(bare[1].toUpperCase());
  return null;
}

/**
 * BodyProperties.ClampForMultiplayer — faithfully reproduces a v1.5.7 bug:
 * when height is outside [.25,.75], the modified KeyPart8 is passed as the
 * 7th constructor argument (KeyPart7) and the ORIGINAL KeyPart8 is passed as
 * the 8th. So KeyPart7 becomes a copy of modified KeyPart8 (old KeyPart7 is
 * lost) while KeyPart8/height is unchanged.
 */
export function clampForMultiplayer(p: BodyProperties): BodyProperties {
  const age = Math.min(128, Math.max(22, p.dynamic.age));
  const dynamic: DynamicBodyProperties = { age, weight: 0.5, build: 0.5 };
  let s = p.static;
  const value = getBitsValueFromKey(s.parts[7], 19, 6) / 63;
  if (value < 0.25 || value > 0.75) {
    const newValue = Math.trunc(0.5 * 63); // 31
    const keyPart = setBits(s.parts[7], 19, 6, newValue);
    s = replaceStaticPart(s, 7, keyPart); // KeyPart7 gets the bits; KeyPart8 stays original.
  }
  return { dynamic, static: s };
}

/** Semantically intended height clamp: writes KeyPart8 (not the managed bug path). */
export function clampForMultiplayerFixed(p: BodyProperties): BodyProperties {
  const age = Math.min(128, Math.max(22, p.dynamic.age));
  const dynamic: DynamicBodyProperties = { age, weight: 0.5, build: 0.5 };
  let s = p.static;
  const value = getBitsValueFromKey(s.parts[7], 19, 6) / 63;
  if (value < 0.25 || value > 0.75) s = replaceStaticPart(s, 8, setBits(s.parts[7], 19, 6, 31));
  return { dynamic, static: s };
}

/** Read-only projection into FaceGenerationParams concepts for which managed code has fields. */
export function toSliderModel(p: BodyProperties): {
  age: number; weight: number; build: number; heightMultiplier: number; heightBits: number;
} {
  const heightBits = getBitsValueFromKey(p.static.parts[7], 19, 6);
  return { age: p.dynamic.age, weight: p.dynamic.weight, build: p.dynamic.build, heightMultiplier: heightBits / 63, heightBits };
}

// ===========================================================================
// Native 512-bit FACE_GEN_CODE layout (recovered by FaceGenOracle, v1.5.7)
// ===========================================================================

/** Number of deform-key weights decoded from the key (`KeyWeights[0..62]`). */
export const FACE_GEN_DEFORM_COUNT = 63;

/**
 * LSB bit offset of each 4-bit deform nibble, indexed by native deform index
 * (the index used by FaceGenerationParams.KeyWeights and MBBodyProperties
 * deform-key enumeration). The order follows native index, NOT KeyTimePoint.
 */
export const FACE_GEN_DEFORM_BIT_OFFSETS: readonly number[] = [
  384, 388, 392, 396, 400, 404, 408, 412, 416, 420, 424, 428, 432, 436, 440, 444,
  320, 324, 328, 332, 336, 340, 344, 348, 352, 356, 360, 364, 368, 372, 376, 380,
  256, 260, 264, 268, 272, 276, 280, 284, 288, 292, 296, 300, 304, 308, 312, 316,
  192, 196, 200, 204, 208, 212, 216, 220, 224, 228, 232, 236, 240, 244, 248,
];

/**
 * Key-backed FaceGenerationParams fields. Numbers are in code units:
 * categorical fields are the raw XML-list indices; six-bit continuous fields are
 * the bit value (0..63, i.e. fraction*63); KeyWeights are normalized 0..1.
 * Filter masks are native `int` bit patterns. Native GetParamsFromKey clears
 * bit 31 and returns only 31 bits (0..2147483647); see encodeFaceGenCode().
 */
export interface FaceGenCodeFields {
  CurrentVoice: number;
  CurrentMouthTexture: number;
  CurrentEyebrow: number;
  CurrentHair: number;
  CurrentBeard: number;
  CurrentFaceTexture: number;
  CurrentFaceTattoo: number;
  CurrentFaceTattooColorOffset1: number;
  CurrentHairColorOffset: number;
  CurrentEyeColorOffset: number;
  CurrentSkinColorOffset: number;
  HeightMultiplier: number;
  VoicePitch: number;
  IsHairFlipped: boolean;
  TattooFilter: number;
  FaceTextureFilter: number;
  HairFilter: number;
  BeardFilter: number;
  KeyWeights: number[];
}

/** Encoder input: any subset of the fields plus the 63 deform weights. */
export type FaceGenCodeInput = Omit<Partial<FaceGenCodeFields>, 'KeyWeights'> & {
  KeyWeights: ArrayLike<number>;
};

/** All fields at a neutral middle state (continuous values 0.5 → bits 31). */
export function defaultFaceGenCodeFields(): FaceGenCodeFields {
  return {
    CurrentVoice: 0,
    CurrentMouthTexture: 0,
    CurrentEyebrow: 0,
    CurrentHair: 0,
    CurrentBeard: 0,
    CurrentFaceTexture: 0,
    CurrentFaceTattoo: 0,
    CurrentFaceTattooColorOffset1: 0.5,
    CurrentHairColorOffset: 0.5,
    CurrentEyeColorOffset: 0.5,
    CurrentSkinColorOffset: 0.5,
    HeightMultiplier: 0.5,
    VoicePitch: 0.5,
    IsHairFlipped: false,
    TattooFilter: 0,
    FaceTextureFilter: 0,
    HairFilter: 0,
    BeardFilter: 0,
    KeyWeights: new Array<number>(FACE_GEN_DEFORM_COUNT).fill(0.5),
  };
}

/**
 * Deform weight → 4-bit nibble. The native build rounds ties downward
 * (0.5 → 7, not 8); `ceil(w*15 - 0.5)` matches all 5040 oracle samples.
 */
export function quantizeDeformWeight(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError('deform weight must be a finite number');
  const nibble = Math.ceil(value * 15 - 0.5);
  return Math.min(15, Math.max(0, nibble));
}

/**
 * [0,1] fraction → 6-bit value. Native code computes the product in float32
 * and truncates: Math.trunc(fround(fround(value) * 63f)). All oracle combos
 * (including 0.6031746 → 38) round-trip only with the float32 product.
 */
export function quantizeFaceGenUnit63(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError('continuous FaceGen value must be a finite number');
  const n = Math.trunc(Math.fround(Math.fround(value) * 63));
  return Math.min(63, Math.max(0, n));
}

function faceGenIntField(value: number | undefined, fallback: number, bits: number, name: string): number {
  const v = Math.trunc(value ?? fallback);
  if (!Number.isFinite(v)) throw new TypeError(`${name} must be a finite number`);
  const max = (1 << bits) - 1;
  if (v < 0 || v > max) throw new RangeError(`${name} must be in 0..${max}, got ${value}`);
  return v;
}

function faceGenUint32Field(value: number | undefined, name: string): number {
  const v = Math.trunc(value ?? 0);
  if (!Number.isFinite(v) || v < -0x80000000 || v > 0xffffffff) {
    throw new RangeError(`${name} must be a 32-bit integer, got ${value}`);
  }
  return v >>> 0;
}

/**
 * Encode FaceGen state → canonical 128-character uppercase hex code.
 * Bit-identical to MBBodyProperties.ProduceNumericKeyWithParams on all v1.5.7
 * oracle vectors. Unused/reserved key bits are emitted as zero (same as a
 * freshly-created FaceGenerationParams). Weight, build, age, race and gender
 * are NOT part of this key and are therefore ignored.
 *
 * Filter masks are the raw 32-bit pattern of the managed `int` fields. The
 * filters are packed in two 64-bit pairs: (TattooFilter low, FaceTextureFilter
 * high) and (HairFilter low, BeardFilter high). v1.5.7 native has a verified
 * quirk: when a LOW-WORD filter has bit 31 set, that sign bit is ALSO OR-ed
 * into bit 31 of the HIGH-WORD filter (e.g. HairFilter=-1 sets global bit 191
 * in addition to bits 128..159). GetParamsFromKey then masks bit 31 off all
 * four decoded values, so valid filter masks are 31-bit (0..2147483647) and
 * negative inputs are lossy native states. Reproducing the quirk is required
 * for bit-exact encoding of every FaceGenerationParams.int value.
 */
export function encodeFaceGenCode(input: FaceGenCodeInput): string {
  if (input.KeyWeights.length < FACE_GEN_DEFORM_COUNT) {
    throw new RangeError(`KeyWeights must have at least ${FACE_GEN_DEFORM_COUNT} entries`);
  }
  let raw = 0n;
  const put = (low: number, bits: number, value: number): void => {
    raw |= (BigInt(value) & ((1n << BigInt(bits)) - 1n)) << BigInt(low);
  };

  put(0, 3, faceGenIntField(input.CurrentVoice, 0, 3, 'CurrentVoice'));
  put(6, 3, faceGenIntField(input.CurrentMouthTexture, 0, 3, 'CurrentMouthTexture'));
  put(12, 4, faceGenIntField(input.CurrentEyebrow, 0, 4, 'CurrentEyebrow'));
  if (input.IsHairFlipped ?? false) put(18, 1, 1);
  put(19, 6, quantizeFaceGenUnit63(input.HeightMultiplier ?? 0.5));
  put(25, 6, quantizeFaceGenUnit63(input.VoicePitch ?? 0.5));

  const tattooFilter = faceGenUint32Field(input.TattooFilter, 'TattooFilter');
  const faceTextureFilter = faceGenUint32Field(input.FaceTextureFilter, 'FaceTextureFilter');
  const hairFilter = faceGenUint32Field(input.HairFilter, 'HairFilter');
  const beardFilter = faceGenUint32Field(input.BeardFilter, 'BeardFilter');
  put(64, 32, tattooFilter);
  put(96, 32, faceTextureFilter | (tattooFilter & 0x80000000));
  put(128, 32, hairFilter);
  put(160, 32, beardFilter | (hairFilter & 0x80000000));

  for (let i = 0; i < FACE_GEN_DEFORM_COUNT; i++) {
    const w = input.KeyWeights[i];
    if (typeof w !== 'number' || !Number.isFinite(w)) {
      throw new TypeError(`KeyWeights[${i}] must be a finite number`);
    }
    put(FACE_GEN_DEFORM_BIT_OFFSETS[i], 4, quantizeDeformWeight(w));
  }

  put(448, 6, faceGenIntField(input.CurrentHair, 0, 6, 'CurrentHair'));
  put(454, 6, faceGenIntField(input.CurrentBeard, 0, 6, 'CurrentBeard'));
  put(460, 3, faceGenIntField(input.CurrentFaceTexture, 0, 3, 'CurrentFaceTexture'));
  put(466, 6, quantizeFaceGenUnit63(input.CurrentFaceTattooColorOffset1 ?? 0.5));
  put(472, 6, faceGenIntField(input.CurrentFaceTattoo, 0, 6, 'CurrentFaceTattoo'));
  put(478, 6, quantizeFaceGenUnit63(input.CurrentHairColorOffset ?? 0.5));
  put(490, 6, quantizeFaceGenUnit63(input.CurrentEyeColorOffset ?? 0.5));
  put(496, 6, quantizeFaceGenUnit63(input.CurrentSkinColorOffset ?? 0.5));

  return raw.toString(16).toUpperCase().padStart(128, '0');
}

/**
 * Decode a real 128-hex face code into raw key-backed FaceGen fields.
 * Throws on malformed keys (the game's BodyProperties.FromString is more
 * permissive and would produce an all-zero static key — parse first with
 * parseBodyProperties() when consuming arbitrary user text).
 *
 * KeyWeights are nibble/15. The native GetParamsFromKey() additionally
 * replaces the skin's weight/build slots with dynamic weight/build and zeroes
 * its hide_ears slot when called with earsHidden=false; use
 * applyFaceGenDynamicOverrides() to reproduce that UI-facing result. Race and
 * gender are supplied by the caller (never stored in the key).
 */
export function decodeFaceGenCode(key: string): FaceGenCodeFields {
  const hex = key.trim();
  if (!/^[0-9a-fA-F]{128}$/.test(hex)) throw new Error('FaceGen code must be exactly 128 hex characters');
  const raw = BigInt('0x' + hex);
  const get = (low: number, bits: number): number => Number((raw >> BigInt(low)) & ((1n << BigInt(bits)) - 1n));
  const getU32 = (low: number): number => Number((raw >> BigInt(low)) & 0xffffffffn) >>> 0;
  return {
    CurrentVoice: get(0, 3),
    CurrentMouthTexture: get(6, 3),
    CurrentEyebrow: get(12, 4),
    IsHairFlipped: get(18, 1) === 1,
    HeightMultiplier: get(19, 6) / 63,
    VoicePitch: get(25, 6) / 63,
    // GetParamsFromKey returns only the low 31 bits of each filter mask. In
    // particular the duplicated sign bit described on encodeFaceGenCode() is
    // cleared here, matching the native decoded values (oracle.v5 flagDecodes).
    TattooFilter: getU32(64) & 0x7fffffff,
    FaceTextureFilter: getU32(96) & 0x7fffffff,
    HairFilter: getU32(128) & 0x7fffffff,
    BeardFilter: getU32(160) & 0x7fffffff,
    CurrentHair: get(448, 6),
    CurrentBeard: get(454, 6),
    CurrentFaceTexture: get(460, 3),
    CurrentFaceTattooColorOffset1: get(466, 6) / 63,
    CurrentFaceTattoo: get(472, 6),
    CurrentHairColorOffset: get(478, 6) / 63,
    CurrentEyeColorOffset: get(490, 6) / 63,
    CurrentSkinColorOffset: get(496, 6) / 63,
    KeyWeights: FACE_GEN_DEFORM_BIT_OFFSETS.map((low) => get(low, 4) / 15),
  };
}

/**
 * Reproduce the two dynamic overrides observed in native GetParamsFromKey for
 * a given skin's deform-key metadata (`deformKeys.map(k => k.id)`):
 * weight/build slots receive BodyProperties.weight/build rather than their
 * nibble/15 values. (hide_ears is zeroed when ears are not hidden; that is a UI
 * detail intentionally left to the caller, see REPORT.md.)
 */
export function applyFaceGenDynamicOverrides(
  fields: FaceGenCodeFields,
  deformIds: readonly string[],
  dynamic: Pick<DynamicBodyProperties, 'weight' | 'build'>,
): FaceGenCodeFields {
  const weights = [...fields.KeyWeights];
  for (let i = 0; i < deformIds.length && i < weights.length; i++) {
    if (deformIds[i] === 'weight') weights[i] = dynamic.weight;
    else if (deformIds[i] === 'build') weights[i] = dynamic.build;
  }
  return { ...fields, KeyWeights: weights };
}
