/**
 * Wardrobe catalog built from original Bannerlord mesh assets exported from the
 * installed v1.5.7 client. `id` is both the catalog key and the model key in
 * public/assets/manifest.json; `none` means the slot is empty.
 */
export type SlotId = 'head' | 'cape' | 'shoulder' | 'body' | 'hands' | 'legs';

export interface SlotDef {
  id: SlotId;
  label: string;
  kicker: string;
  hint: string;
  defaultItem: string;
}

export interface WardrobeItem {
  id: string;
  name: string;
  caption: string;
  /** Dominant color of the original diffuse texture, used only for UI swatches. */
  swatch: string;
  accent?: string;
  weight: '轻' | '中' | '重';
  /** Null for the empty slot. */
  model: string | null;
  /** Present on pieces exported from the installed CalradiaKingdomExpansion module. */
  source?: 'official' | 'mod';
  /** Native armor rating from the mod's rho_items.xml (mod pieces only). */
  armor?: number;
}

export const SLOTS: SlotDef[] = [
  { id: 'head', label: '头饰', kicker: 'Head', hint: '王冠、兜帽与头盔', defaultItem: 'none' },
  { id: 'cape', label: '披风', kicker: 'Cloak', hint: '披肩、斗篷与伪装披挂', defaultItem: 'none' },
  { id: 'shoulder', label: '肩甲', kicker: 'Shoulders', hint: '护肩与肩部披挂', defaultItem: 'none' },
  { id: 'body', label: '上装', kicker: 'Cuirass', hint: '战袍、皮甲与礼袍', defaultItem: 'none' },
  { id: 'hands', label: '手部', kicker: 'Hands', hint: '护腕、臂甲与护手', defaultItem: 'none' },
  { id: 'legs', label: '腿装', kicker: 'Legs', hint: '战靴、胫甲与礼鞋', defaultItem: 'none' },
];

export const WARDROBE: Record<SlotId, WardrobeItem[]> = {
  head: [
    { id: 'none', name: '不戴头饰', caption: '让发型完整展现', swatch: '#4a4038', weight: '轻', model: null },
    { id: 'aserai_crown', name: '阿斯莱金冠', caption: '镂空金线编织的异域王冠', swatch: '#b99245', accent: '#e1c685', weight: '轻', model: 'aserai_crown' },
    { id: 'battania_civil_hood', name: '巴旦尼亚兜帽', caption: '林地行者的素色披头兜帽', swatch: '#6c6e5c', accent: '#a4906d', weight: '轻', model: 'battania_civil_hood' },
    { id: 'empire_crown', name: '帝国月桂冠', caption: '金叶环绕、宝石生辉的帝国皇冠', swatch: '#b79846', accent: '#e8d492', weight: '中', model: 'empire_crown' },
    { id: 'empire_crown_north', name: '北境帝冠', caption: '银白与金线相间的北境王冠', swatch: '#b9b5a5', accent: '#d6bd7b', weight: '中', model: 'empire_crown_north' },
    { id: 'imperial_helmet', name: '帝国鳞甲盔', caption: '与帝国鳞甲配套的覆首头盔', swatch: '#8d7556', accent: '#c3a46a', weight: '中', model: 'imperial_helmet' },
    { id: 'sturgian_crown', name: '斯特吉亚王冠', caption: '寒地诸王所用的节庆冠冕', swatch: '#a78c54', accent: '#d8c088', weight: '中', model: 'sturgian_crown' },
    { id: 'vlandia_crown', name: '瓦兰迪亚骑士盔', caption: '领主的封闭式铁盔', swatch: '#888887', accent: '#c0b28d', weight: '重', model: 'vlandia_crown' },
    { id: 'rho_sarge_greathelm', name: '罗多克军士巨盔', caption: '全覆式钢盔，T 字面甲与青铜铆边', swatch: '#87817a', accent: '#bfa16a', weight: '重', model: 'rho_sargeh', source: 'mod', armor: 53 },
    { id: 'rho_sarge_greathelm2', name: '罗多克精锐巨盔', caption: '军士巨盔的强化版，冠脊更高', swatch: '#938c83', accent: '#d0ae67', weight: '重', model: 'rho_sargeh2', source: 'mod', armor: 54 },
    { id: 'rho_kettle_helmet_with_leather', name: '皮衬壶盔', caption: '宽檐壶盔内缀皮衬护颈', swatch: '#7c756b', accent: '#ad956c', weight: '中', model: 'rho_kettle_leather', source: 'mod', armor: 44 },
    { id: 'rho_kettle_helmet_reinforced', name: '链甲壶盔', caption: '加固壶盔与锁子甲护颈', swatch: '#777571', accent: '#b59d74', weight: '中', model: 'rho_kettle_reinforced', source: 'mod', armor: 46 },
    { id: 'rho_kings_helm', name: '罗多克统帅盔', caption: '王冠式顶饰与整片覆面甲', swatch: '#93825c', accent: '#d7b869', weight: '重', model: 'rhodok_king', source: 'mod', armor: 44 },
    { id: 'rho_lords_helm', name: '罗多克酋长盔', caption: '酋长所用的雕饰重盔', swatch: '#8b7e67', accent: '#c8a966', weight: '重', model: 'rho_lord_helmet_c', source: 'mod', armor: 53 },
  ],
  cape: [
    { id: 'none', name: '不披斗篷', caption: '轻装简行，不额外披挂', swatch: '#4a4038', weight: '轻', model: null },
    { id: 'battania_cloak_b', name: '巴旦尼亚长披风', caption: '森林部族的厚重长披风', swatch: '#4c5138', accent: '#9a8050', weight: '中', model: 'battania_cloak_b' },
    { id: 'battania_woodland_cloak', name: '林地伪装披篷', caption: '缀满枝叶的林地伪装，边缘参差', swatch: '#4e5c37', accent: '#8a934f', weight: '轻', model: 'battania_woodland_cloak' },
    { id: 'empire_cape_a', name: '帝国将官披风', caption: '垂至脚踝的帝国绯红披风', swatch: '#7b2d2c', accent: '#c6a55c', weight: '中', model: 'empire_cape_a' },
    { id: 'rho_boarskin_mantle', name: '野猪皮兜帽', caption: '粗糙野猪皮缝成的连帽披挂', swatch: '#65533f', accent: '#a38a61', weight: '轻', model: 'rho_shoulder_cape_a', source: 'mod', armor: 10 },
    { id: 'rhodok_scale_hood', name: '罗多克鳞甲兜帽', caption: '鳞片护颈与厚布兜帽连成一体', swatch: '#6f6656', accent: '#b49a6c', weight: '中', model: 'rho_shoulder_cape_b', source: 'mod', armor: 14 },
    { id: 'rho_boarskin_cape', name: '罗多克野猪皮斗篷', caption: '保留鬃毛质感的厚重皮斗篷', swatch: '#574b3b', accent: '#9f8259', weight: '中', model: 'rho_boarskin_cape', source: 'mod', armor: 15 },
    { id: 'rho_rough_mail_cape', name: '强化林地披风', caption: '粗织披风缀有锁环与皮革', swatch: '#60604d', accent: '#a0936d', weight: '中', model: 'rho_rough_mail_cape', source: 'mod', armor: 12 },
    { id: 'rho_hunters_shawl', name: '河民围巾披肩', caption: '河地猎手束在颈肩的厚围巾', swatch: '#82735a', accent: '#c2a274', weight: '轻', model: 'rho_hunters_shawl', source: 'mod', armor: 6 },
  ],
  shoulder: [
    { id: 'none', name: '不配肩甲', caption: '保持肩部利落的轮廓', swatch: '#4a4038', weight: '轻', model: null },
    { id: 'battania_warlord_pauldrons', name: '巴旦尼亚战将肩甲', caption: '层叠皮革、毛边与青铜扣饰', swatch: '#6d5c3e', accent: '#b3975e', weight: '中', model: 'battania_warlord_pauldrons' },
    { id: 'empire_plate_armor_shoulder', name: '帝国板甲肩铠', caption: '帝国板甲的锻钢护肩', swatch: '#77797e', accent: '#c9ad70', weight: '重', model: 'empire_plate_armor_shoulder' },
    { id: 'empire_plate_armor_shoulder_b', name: '帝国板甲肩铠·仪典', caption: '金饰更加繁复的板甲护肩', swatch: '#8d806f', accent: '#d3b872', weight: '重', model: 'empire_plate_armor_shoulder_b' },
    { id: 'imperial_shoulders', name: '帝国鳞甲肩甲', caption: '鳞片与护领相连的帝国肩甲', swatch: '#8a7557', accent: '#bca16c', weight: '中', model: 'imperial_shoulders' },
    { id: 'rho_mail_gorget', name: '锁甲护领', caption: '遮盖锁骨与后颈的锁环护领', swatch: '#79756d', accent: '#bca16e', weight: '中', model: 'rho_mail_gorget', source: 'mod', armor: 14 },
    { id: 'rho_warlord_shoulders', name: '铁鳞军阀护肩', caption: '铁鳞、厚革与青铜扣钉叠成的重型护肩', swatch: '#5e5449', accent: '#c4a267', weight: '重', model: 'rho_warlord_shoulders', source: 'mod', armor: 10 },
    { id: 'rho_warlord_shoulders_b', name: '青铜军阀护肩', caption: '青铜色鳞片与雕纹革带', swatch: '#816448', accent: '#d4b16a', weight: '重', model: 'rho_warlord_shoulders_b', source: 'mod', armor: 10 },
    { id: 'rho_bronze_scale_shoulders', name: '青铜鳞片护肩', caption: '成排青铜鳞片覆盖的肩甲', swatch: '#80694b', accent: '#c9ab6d', weight: '中', model: 'rho_bronze_scale_shoulders', source: 'mod', armor: 12 },
  ],
  body: [
    { id: 'none', name: '不着外衣', caption: '保留原版角色的内衬与肤色', swatch: '#b6998a', weight: '轻', model: null },
    { id: 'armor_roman_padded_leather_shirt', name: '帝国衬垫皮衫', caption: '菱形缝线加厚的帝国棉皮战衫', swatch: '#9b876d', accent: '#5b4d3d', weight: '轻', model: 'armor_roman_padded_leather_shirt' },
    { id: 'aserai_chain_tunic_a', name: '阿斯莱锁甲长袍', caption: '锁子甲外罩沙色长衫，适应南境', swatch: '#a48c6c', accent: '#79818a', weight: '中', model: 'aserai_chain_tunic_a' },
    { id: 'battania_dress_a', name: '巴旦尼亚织纹长裙', caption: '林中氏族的手织纹样长裙', swatch: '#6e714c', accent: '#b29c6c', weight: '轻', model: 'battania_dress_a' },
    { id: 'empire_dress', name: '帝国宫廷礼袍', caption: '刺绣繁复的帝国贵妇长袍', swatch: '#8f534c', accent: '#d1b17a', weight: '轻', model: 'empire_dress' },
    { id: 'empire_dress_b', name: '帝国素色长裙', caption: '剪裁简洁、垂坠优雅的素色礼裙', swatch: '#b9a88e', accent: '#8e7a65', weight: '轻', model: 'empire_dress_b' },
    { id: 'empire_plate_armor', name: '帝国板甲胸铠', caption: '雕饰金边的帝国军团制式板甲', swatch: '#9c9ca0', accent: '#c6a65e', weight: '重', model: 'empire_plate_armor' },
    { id: 'sturgian_lamellar_gambeson', name: '斯特吉亚鳞甲袍', caption: '鳞片、皮革与厚布叠合的北境战袍', swatch: '#665a4b', accent: '#b0976f', weight: '重', model: 'sturgian_lamellar_gambeson' },
    { id: 'vlandia_chainmail_a', name: '瓦兰迪亚锁子甲', caption: '精铁环编织而成的骑士锁甲', swatch: '#7d7d7b', accent: '#c0b8a1', weight: '重', model: 'vlandia_chainmail_a' },
    { id: 'vlandian_noble_woman_dress', name: '瓦兰迪亚贵族长裙', caption: '宫廷贵妇的华美曳地长裙', swatch: '#7e4c4b', accent: '#cfaf7a', weight: '轻', model: 'vlandian_noble_woman_dress' },
    { id: 'rho_tunic_over_mail', name: '罗多克罩袍锁甲', caption: '纹章布罩袍下衬锁子甲，罗多克步卒的经典装束', swatch: '#8b7b5e', accent: '#8e4e3e', weight: '中', model: 'rhodok_tabard_a', source: 'mod', armor: 35 },
    { id: 'rho_reinforced_tabbard_mail', name: '加固罩袍锁甲', caption: '加厚棉衬与锁环叠缀，正面挡刀更稳', swatch: '#8a7a63', accent: '#b09a6e', weight: '重', model: 'rhodok_surcoat_mail', source: 'mod', armor: 52 },
    { id: 'rho_sloven_c', name: '衬棉锁甲战袍', caption: '粗棉绗缝外袍护住锁甲，湖地老兵常穿', swatch: '#8f8877', accent: '#6f7f86', weight: '中', model: 'rhodok_sloven_c', source: 'mod', armor: 40 },
    { id: 'rho_sarge_armor', name: '煮革布里甘丁', caption: '煮硬皮革覆在铆钉布面甲外', swatch: '#665341', accent: '#a98e61', weight: '重', model: 'rho_sarge_armor', source: 'mod', armor: 49 },
    { id: 'rho_sarge2_armor', name: '鳞皮革甲', caption: '一片片叠压的硬鳞皮，韧而不沉', swatch: '#6c5c48', accent: '#b3976a', weight: '中', model: 'rho_sarge2', source: 'mod', armor: 50 },
    { id: 'rho_darkscale_armor', name: '玄色鳞甲', caption: '烟熏黑鳞片与暗色衬袍', swatch: '#474746', accent: '#8a806f', weight: '重', model: 'rho_darkscale', source: 'mod', armor: 52 },
    { id: 'rho_scale_cuirass', name: '罗多克鳞甲胸甲', caption: '细密钢鳞与肩部皮带', swatch: '#6f706c', accent: '#bda36d', weight: '中', model: 'rho_plate_armor', source: 'mod', armor: 46 },
    { id: 'rho_boiled_leather_tabard', name: '煮革罩袍锁甲', caption: '红色罩袍配硬革护片', swatch: '#86443b', accent: '#c3a676', weight: '中', model: 'rho_templar_a_red', source: 'mod', armor: 44 },
    { id: 'rho_reinforced_leather_over_mail', name: '强化鳞甲锁衫', caption: '鳞皮与锁环层层加固', swatch: '#746f64', accent: '#c1a573', weight: '重', model: 'rho_tunic_ironplate_armor', source: 'mod', armor: 53 },
    { id: 'rho_warlord_armor', name: '军阀鳞皮甲', caption: '厚实鳞皮与青铜铆钉，罗多克军阀的战袍', swatch: '#6e5a42', accent: '#d0ab65', weight: '重', model: 'rho_warlord_armor', source: 'mod', armor: 47 },
    { id: 'rho_blackfish_armor', name: '河鳞战甲', caption: '深色皮鳞覆锁甲，河岸战士的称呼由此而来', swatch: '#4e524b', accent: '#9f977e', weight: '中', model: 'rho_boarskin_over_mail', source: 'mod', armor: 47 },
  ],
  hands: [
    { id: 'none', name: '不戴护手', caption: '保留原版手部与肤色', swatch: '#4a4038', weight: '轻', model: null },
    { id: 'empire_plate_armor_gauntlets', name: '帝国板甲护手', caption: '与帝国板甲配套的钢制臂甲', swatch: '#85868a', accent: '#c4a964', weight: '重', model: 'empire_plate_armor_gauntlets' },
    { id: 'empire_plated_gauntlets', name: '帝国镶饰臂甲', caption: '布面衬底上的金属护臂与手甲', swatch: '#8d8779', accent: '#c1a56d', weight: '中', model: 'empire_plated_gauntlets' },
    { id: 'khuzait_leather_armor_hand', name: '库赛特皮臂甲', caption: '草原骑手轻便耐磨的皮革臂甲', swatch: '#79634c', accent: '#b6996d', weight: '轻', model: 'khuzait_leather_armor_hand' },
    { id: 'sturgia_plate_gauntlet', name: '斯特吉亚板甲手', caption: '覆盖前臂的重型板甲护手', swatch: '#777a7e', accent: '#b9a174', weight: '重', model: 'sturgia_plate_gauntlet' },
    { id: 'vlandia_leather_stripes_bracers', name: '瓦兰迪亚皮护腕', caption: '皮革条纹与金属扣固定的护腕', swatch: '#79654e', accent: '#baa17a', weight: '轻', model: 'vlandia_leather_stripes_bracers' },
    { id: 'rho_leather_gloves', name: '野猪皮手套', caption: '粗制野猪皮缝制，耐磨灵活', swatch: '#655545', accent: '#9c815f', weight: '轻', model: 'rho_crossbow_gloves', source: 'mod', armor: 9 },
    { id: 'rho_plated_gauntlets', name: '强化鳞片手套', caption: '鳞片加固的皮手套与护腕', swatch: '#83796c', accent: '#baa370', weight: '中', model: 'rho_plate_gauntlet', source: 'mod', armor: 23 },
    { id: 'rho_warlord_bracers', name: '军阀鳞皮护手', caption: '军阀甲配套的鳞皮护手', swatch: '#6b5b46', accent: '#c2a36a', weight: '重', model: 'rho_warlord_bracers', source: 'mod', armor: 25 },
    { id: 'rho_mail_mitten', name: '钢环锁甲手套', caption: '锁环织就的连指护手', swatch: '#6c6c6b', accent: '#b7a57e', weight: '中', model: 'rho_mail_mitten', source: 'mod', armor: 24 },
  ],
  legs: [
    { id: 'none', name: '不穿外靴', caption: '保留原版角色的腿足形态', swatch: '#4a4038', weight: '轻', model: null },
    { id: 'battania_leather_boots_a', name: '巴旦尼亚皮靴', caption: '绑带紧裹的林地长皮靴', swatch: '#6e5740', accent: '#9c8058', weight: '轻', model: 'battania_leather_boots_a' },
    { id: 'cav_boots', name: '骑兵长靴', caption: '带马刺的耐用皮革战靴', swatch: '#6c5745', accent: '#b39a71', weight: '中', model: 'cav_boots' },
    { id: 'empire_plate_armor_boots', name: '帝国板甲战靴', caption: '与帝国板甲配套的钢制胫甲', swatch: '#8a8b8d', accent: '#c7aa64', weight: '重', model: 'empire_plate_armor_boots' },
    { id: 'empire_plated_boots', name: '帝国镶饰战靴', caption: '布衬与铁片交错保护的军靴', swatch: '#8b8678', accent: '#c2a56e', weight: '中', model: 'empire_plated_boots' },
    { id: 'imperial_boots', name: '帝国鳞甲靴', caption: '帝国鳞甲套装的胫甲与靴', swatch: '#8a7658', accent: '#b99c67', weight: '中', model: 'imperial_boots' },
    { id: 'woman_shoe_a', name: '宫廷礼鞋', caption: '轻巧精致的女士礼鞋', swatch: '#a18b6e', accent: '#7d6b55', weight: '轻', model: 'woman_shoe_a' },
    { id: 'rho_warlord_boots', name: '军阀鳞皮战靴', caption: '鳞皮、厚革与青铜扣件缝制的高筒靴', swatch: '#5e4e3c', accent: '#b69866', weight: '中', model: 'rho_warlord_boots', source: 'mod', armor: 26 },
    { id: 'rho_mail_chausses', name: '钢环锁甲胫甲', caption: '从脚踝护至膝下的锁甲护腿', swatch: '#70706e', accent: '#bda57b', weight: '中', model: 'rho_mail_chausses', source: 'mod', armor: 26 },
    { id: 'rho_plated_boots', name: '鳞甲胫靴', caption: '鳞片与钢带交错加固的长靴', swatch: '#746b5d', accent: '#c3a46c', weight: '重', model: 'rho_plate_boot', source: 'mod', armor: 27 },
  ],
};

export const EMPTY_ITEM: WardrobeItem = { id: 'none', name: '空栏位', caption: '', swatch: '#4a4038', weight: '轻', model: null };

export function findItem(slot: SlotId, id: string): WardrobeItem {
  return WARDROBE[slot].find((item) => item.id === id) ?? WARDROBE[slot][0];
}

export function slotLabel(slot: SlotId): string {
  return SLOTS.find((s) => s.id === slot)?.label ?? slot;
}

export function findItemEverywhere(id: string): WardrobeItem | null {
  for (const slot of SLOTS) {
    const found = WARDROBE[slot.id].find((item) => item.id === id);
    if (found) return found;
  }
  return null;
}
