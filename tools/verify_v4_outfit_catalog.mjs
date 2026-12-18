#!/usr/bin/env node
/**
 * Verify the pure v4 outfit catalog against the deployed v4 JSON snapshots.
 * Run: node tools/verify_v4_outfit_catalog.mjs
 * Node 24 strips erasable TypeScript types natively; no build step is needed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = pathToFileURL(path.join(root, 'src/core/v4/outfitCatalog.ts')).href;
const mod = await import(moduleUrl);
const {
  WARDROBE_SLOTS, WARDROBE_SLOT_LABELS_ZH, SKIN_MASK, buildOutfitCatalog,
  computeSkinMaskForOutfit, computeOutfitEffect, getArmorMask, filterOutfitItems,
  normalizeOutfitSearchText, resolveEquipmentMetamesh, resolveCoveredMesh,
  hairModeForCover, parseColorTriplet, listSkinChoices,
} = mod;

const rawCatalog = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/v4/catalog.json'), 'utf8'));
const rawModels = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/v4/models.json'), 'utf8'));
const catalog = buildOutfitCatalog(rawCatalog, rawModels);
const checks = [];
const ok = (name, detail = '') => { checks.push(name); console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`); };

// --- Canonical coverage, uniqueness, shape ---------------------------------
assert.equal(catalog.canonicalCount, 1300);
assert.equal(catalog.items.length, 1300);
assert.equal(new Set(catalog.items.map((x) => x.id)).size, 1300);
assert.equal(Object.keys(catalog.itemsById).length, 1300);
assert.equal(rawCatalog.armor.length, 1300);
ok('canonical 1300 unique items', 'no omitted or duplicate IDs');

const expectedSlots = { head: 492, cape: 172, shoulder: 172, body: 478, hands: 78, legs: 80 };
assert.deepEqual(catalog.slotCounts, expectedSlots);
assert.deepEqual(Object.fromEntries(WARDROBE_SLOTS.map((s) => [s, catalog.itemsBySlot[s].length])), expectedSlots);
assert.equal(WARDROBE_SLOTS.length, 6);
for (const slot of WARDROBE_SLOTS) assert.equal(catalog.countBySlot()[slot], expectedSlots[slot]);
assert.equal(Object.values(catalog.slotCounts).reduce((a, b) => a + b, 0), 1472);
assert.equal(catalog.displayEntryCount, 1472);
ok('six wardrobe tabs', JSON.stringify(catalog.slotCounts));

// Every cape is the SAME object in cape and shoulder, not a duplicate row.
assert.deepEqual(catalog.itemsBySlot.cape.map((x) => x.id), catalog.itemsBySlot.shoulder.map((x) => x.id));
for (let i = 0; i < 172; i++) {
  assert.equal(catalog.itemsBySlot.cape[i], catalog.itemsBySlot.shoulder[i]);
  assert.equal(catalog.itemsBySlot.cape[i].nativeSlot, 'cape');
  assert.deepEqual(catalog.itemsBySlot.cape[i].slots, ['cape', 'shoulder']);
  assert.equal(catalog.itemsBySlot.cape[i].slot, 'cape');
  assert.equal(catalog.itemsBySlot.cape[i].isCapeMirror, true);
}
for (const item of catalog.items) {
  assert.ok(WARDROBE_SLOTS.includes(item.slot));
  assert.ok(item.slots.includes(item.slot));
  assert.equal(item.equipmentGroup, item.slot);
  assert.equal(catalog.itemsById[item.id], item);
  assert.equal(typeof item.nameZh, 'string');
  assert.ok(item.nameZh.length > 0);
  assert.equal(typeof item.nameEn, 'string');
  assert.ok(item.nameEn.length > 0);
  assert.ok(['Native', 'SandBoxCore', 'NavalDLC', 'CalradiaKingdomExpansion'].includes(item.module));
  assert.ok(['official', 'mod'].includes(item.moduleKind));
  assert.ok(['native', 'official', 'dlc', 'mod'].includes(item.origin));
  assert.equal(typeof item.armorValue, 'number');
  assert.ok(item.armorValue >= 0);
  assert.equal(typeof item.armorDetails, 'object');
  assert.equal(typeof item.attrs, 'object');
  assert.equal(typeof item.armor, 'object');
  assert.equal(typeof item.weight, 'number');
  assert.ok(item.weight !== null && item.weight >= 0);
  assert.ok(WARDROBE_SLOTS.includes(item.equipmentGroup));
  assert.equal(WARDROBE_SLOT_LABELS_ZH[item.slot], item.slotLabel);
  assert.ok(Array.isArray(item.meshRefs) && item.meshRefs.length >= 1);
  assert.ok(item.meshRefs.every((ref) => typeof ref.name === 'string' && ref.name.length > 0));
  assert.equal(typeof item.moduleBadge.shortLabel, 'string');
  assert.equal(typeof item.moduleBadge.labelZh, 'string');
  assert.ok(item.moduleBadge.labelZh.length > 0);
  assert.ok(item.fitByGender && item.fitByGender === item.fits);
  assert.ok(['native', 'cross'].includes(item.fitByGender.male));
  assert.ok(['native', 'cross'].includes(item.fitByGender.female));
  assert.ok(['male', 'female'].includes(item.primaryGender));
  assert.equal(item.fit, item.fitByGender[item.primaryGender]);
  assert.ok(!('has_gender_variations' in item.armor) || typeof item.armor.has_gender_variations === 'string');
  assert.ok(item.variants.hasGenderVariations === null || typeof item.variants.hasGenderVariations === 'boolean');
  assert.equal(item.variants.hasGenderVariations, item.armor.has_gender_variations === undefined ? null : item.armor.has_gender_variations === 'true');
  assert.ok(item.model && item.modelAvailable);
  assert.equal(item.modelKey, item.equippedMesh);
  assert.ok(item.modelKeys.includes(item.modelKey));
  assert.equal(item.modelKeys.length, 1);
  assert.equal(item.missingModelKeys.length, 0);
  assert.ok(item.variants.names.length > 0);
  assert.equal(item.model.materialNames.length > 0, true);
  assert.equal(typeof item.searchText, 'string');
  assert.equal(item.searchText, normalizeOutfitSearchText(item.searchText));
  assert.equal(typeof item.hairCoverType, 'string');
  assert.equal(typeof item.beardCoverType, 'string');
  assert.equal(item.coversHair, item.hairMode !== 'visible');
  assert.equal(item.coversBeard, item.beardMode !== 'visible');
}
ok('item schema fields', 'names / module / armor / attrs / meshRefs / model / fit / coverage present on all rows');

// --- Modules and badges -----------------------------------------------------
const expectedModules = { Native: 509, SandBoxCore: 668, NavalDLC: 90, CalradiaKingdomExpansion: 33 };
assert.deepEqual(Object.fromEntries(catalog.modules.filter((m) => m.total > 0).map((m) => [m.module, m.total])), expectedModules);
assert.equal(Object.values(expectedModules).reduce((a, b) => a + b, 0), 1300);
assert.equal(catalog.moduleBadges.Native.tone, 'native');
assert.equal(catalog.moduleBadges.NavalDLC.tone, 'dlc');
assert.equal(catalog.moduleBadges.CalradiaKingdomExpansion.tone, 'mod');
assert.equal(catalog.moduleBadges.Native.labelZh, '原版 Native');
assert.equal(catalog.moduleBadges.SandBoxCore.labelZh, '沙盒核心 SandBoxCore');
assert.equal(catalog.moduleBadges.NavalDLC.labelZh, '海战 DLC NavalDLC');
assert.equal(catalog.moduleBadges.CalradiaKingdomExpansion.shortLabel, 'CKE');
assert.equal(catalog.modules.find((m) => m.module === 'CalradiaKingdomExpansion').bySlot.cape, 9);
assert.equal(catalog.modules.find((m) => m.module === 'NavalDLC').total, 90);
assert.equal(catalog.getItem('rho_tunic_over_mail').moduleBadge.labelZh, '卡拉迪亚王国扩张 CKE（Mod）');
assert.equal(catalog.getItem('rho_tunic_over_mail').nameZh, '锁甲外布罩袍');
assert.equal(catalog.getItem('imperial_scale_armor').nameZh, '重型鳞甲衬链铠');
assert.equal(catalog.getItem('imperial_scale_armor').module, 'SandBoxCore');
ok('module splits / Chinese labels / badges', JSON.stringify(expectedModules));

// --- Model manifest linkage -------------------------------------------------
assert.equal(Object.keys(catalog.models).length, 1056);
assert.equal(Object.keys(catalog.modelSummaries).length, 1056);
assert.equal(typeof rawModels.counts.models, 'number');
assert.equal(catalog.items.filter((x) => x.modelAvailable).length, 1300);
assert.equal(new Set(catalog.items.map((x) => x.modelKey)).size, 781);
assert.equal(catalog.getItem('imperial_scale_armor').model.submeshCount, catalog.modelSummaries[catalog.getItem('imperial_scale_armor').modelKey].submeshCount);
assert.ok(catalog.getItem('imperial_scale_armor').model.materialNames.length >= 1);
ok('model map resolution', '1300 armor rows → 781 exported armor models; manifest 1056 models');

// --- Fit classification is total and non-destructive -----------------------
const fitCounts = { male: { native: 0, cross: 0 }, female: { native: 0, cross: 0 } };
for (const item of catalog.items) {
  fitCounts.male[item.fitByGender.male] += 1;
  fitCounts.female[item.fitByGender.female] += 1;
  if (item.variants.hasConverted || item.variants.hasConvertedSlim || item.variants.hasSlim) {
    assert.ok(item.variants.femaleAssetNames.length > 0);
  }
}
assert.equal(fitCounts.male.native + fitCounts.male.cross, 1300);
assert.equal(fitCounts.female.native + fitCounts.female.cross, 1300);
assert.equal(fitCounts.female.cross > 0, true);
assert.equal(catalog.items.some((x) => x.variants.hasConverted || x.variants.hasConvertedSlim), false, 'v4 shipped no converted/slim meshes');
assert.equal(catalog.items.find((x) => x.id === 'vlandian_noble_woman_dress').fitByGender.female, 'native');
assert.equal(catalog.items.find((x) => x.id === 'vlandian_noble_woman_dress').fitByGender.male, 'cross');
assert.equal(catalog.items.find((x) => x.id === 'imperial_goggled_helmet').variants.hasGenderVariations, false);
assert.equal(catalog.items.find((x) => x.id === 'imperial_goggled_helmet').fitByGender.female, 'native', 'has_gender_variations=false means one unisex/base asset is available to both');
assert.equal(catalog.items.find((x) => x.id === 'imperial_goggled_helmet').fitByGender.male, 'native');
assert.equal(catalog.items.find((x) => x.id === 'vlandian_noble_woman_dress').primaryGender, 'female');
assert.equal(catalog.items.find((x) => x.id === 'imperial_goggled_helmet').primaryGender, 'male');
ok('gender/body fit', JSON.stringify(fitCounts));

// --- Filters, search --------------------------------------------------------
const moduleCounts = Object.fromEntries(
  Object.keys(expectedModules).map((m) => [m, filterOutfitItems(catalog.items, { module: m }).length]),
);
assert.deepEqual(moduleCounts, expectedModules);
assert.equal(catalog.filterItems({ module: ['CalradiaKingdomExpansion', 'NavalDLC'] }).length, 123);
assert.equal(catalog.filterItems({ slot: 'shoulder' }).length, 172);
assert.equal(catalog.filterItems({ slot: 'cape' }).length, 172);
assert.equal(catalog.filterItems({ slot: 'all' }).length, 1300);
assert.equal(new Set(catalog.filterItems({ slot: 'all' }).map((x) => x.id)).size, 1300);
assert.equal(catalog.filterItems({ slot: 'head', module: 'Native' }).length, 203);
assert.equal(catalog.filterItems({ type: 'HeadArmor', module: 'NavalDLC' }).length, 27);
assert.equal(catalog.filterItems({ culture: 'rhodok' }).length, 33);
assert.equal(catalog.filterItems({ culture: 'nord' }).length, 73);
assert.equal(catalog.filterItems({ culture: 'Culture.nord' }).length, 0, 'normalised cultures intentionally drop the Culture. prefix');
assert.equal(catalog.filterItems({ hasModel: true }).length, 1300);
assert.equal(catalog.filterItems({ weather: true }).length, 1300); // unknown keys are ignored
const femaleNative = catalog.filterItems({ gender: 'female', fit: 'native' }).length;
const femaleCross = catalog.filterItems({ gender: 'female', fit: 'cross' }).length;
assert.equal(femaleNative, fitCounts.female.native);
assert.equal(femaleCross, fitCounts.female.cross);
assert.equal(femaleNative + femaleCross, 1300);
assert.equal(catalog.filterItems({ gender: 'male', fit: 'native' }).length, fitCounts.male.native);
assert.ok(catalog.filterItems({ armorMin: 50, armorMax: 60 }).every((x) => x.armorValue >= 50 && x.armorValue <= 60));
assert.ok(catalog.searchItems('rho_warlord').some((x) => x.id === 'rho_warlord_armor'));
assert.ok(catalog.searchItems('罗多克战神盔').some((x) => x.id === 'rho_sarge_greathelm2'));
assert.ok(catalog.searchItems('IMPERIAL SCALE ARMOR').some((x) => x.id === 'imperial_scale_armor'));
assert.ok(catalog.searchItems('imperial_scale_armor').some((x) => x.id === 'imperial_scale_armor'));
assert.ok(catalog.searchItems('scale', { module: 'SandBoxCore', slot: 'body' }).length > 0);
assert.ok(catalog.searchItems('zzzz-no-such-armor-zzzz').length === 0);
assert.ok(catalog.searchItems('dress', { gender: 'female', fit: 'native' }).some((x) => x.id === 'empire_dress_b'));
ok('filter/search API', `module counts ok; female native=${femaleNative}, cross=${femaleCross}; male native=${fitCounts.male.native}, cross=${fitCounts.male.cross}`);

// --- Star outfits -----------------------------------------------------------
assert.equal(catalog.starterOutfits.length, 18);
assert.equal(catalog.starterOutfits.length, mod.starterOutfits.length);
assert.equal(Object.keys(catalog.starterOutfitsById).length, 18);
assert.equal(new Set(catalog.starterOutfits.map((x) => x.id)).size, 18);
const usedTabs = new Set();
const usedIds = new Set();
let romanceCount = 0;
const themeCounts = {};
for (const outfit of catalog.starterOutfits) {
  assert.deepEqual(Object.keys(outfit.slotIds).sort(), [...WARDROBE_SLOTS].sort());
  assert.deepEqual(Object.keys(outfit.slots).sort(), [...WARDROBE_SLOTS].sort());
  assert.equal(Object.keys(outfit.slots).length, 6);
  let total = 0;
  for (const slot of WARDROBE_SLOTS) {
    const id = outfit.slotIds[slot];
    if (id === null) {
      if (slot === 'cape' || slot === 'shoulder') {
        // A cape authored on one tab is mirrored onto the other tab in the resolved slots.
        assert.equal(outfit.slots[slot], outfit.slots[slot === 'cape' ? 'shoulder' : 'cape']);
      } else {
        assert.equal(outfit.slots[slot], null);
      }
      continue;
    }
    const item = catalog.getItem(id);
    assert.ok(item, `${outfit.id}.${slot}: missing ${id}`);
    assert.ok(item.slots.includes(slot), `${outfit.id}.${slot}: wrong slot for ${id}`);
    assert.equal(outfit.slots[slot], item);
    assert.equal(outfit.selection[slot], id);
    total += item.armorValue;
    usedTabs.add(slot);
    usedIds.add(id);
  }
  assert.equal(outfit.totalArmorValue, total);
  assert.equal(outfit.armorTotals.armorValue, total);
  assert.equal(outfit.slots.cape, outfit.slots.shoulder, 'resolved cape and shoulder alias same object/null');
  assert.equal(outfit.filledSlots, WARDROBE_SLOTS.filter((s) => outfit.slots[s] !== null).length);
  assert.ok(outfit.filledSlots >= 5);
  assert.equal(outfit.itemCount, outfit.items.length);
  assert.equal(new Set(outfit.items.map((x) => x.id)).size, outfit.items.length);
  assert.equal(outfit.effect.skinMask, catalog.computeSkinMaskForOutfit(outfit.selection));
  assert.equal(outfit.skinMask, outfit.effect.skinMask);
  assert.equal(catalog.computeOutfitEffect(outfit.selection).skinMask, outfit.skinMask);
  assert.ok(outfit.palette.primary.startsWith('#'));
  assert.ok(outfit.palette.secondary.startsWith('#'));
  assert.ok(outfit.palette.accent.startsWith('#'));
  assert.ok(outfit.palette.glow.startsWith('#'));
  assert.equal(outfit.accent, outfit.palette.glow);
  assert.equal(outfit.accentSecondary, outfit.palette.accent);
  assert.ok(['male', 'female'].includes(outfit.recommendedGender));
  assert.equal(outfit.recommendedSlim, false);
  assert.ok(outfit.descriptionZh.length > 0);
  assert.equal(catalog.getStarterOutfit(outfit.id), outfit);
  themeCounts[outfit.theme] = (themeCounts[outfit.theme] ?? 0) + 1;
  if (outfit.theme === 'romance') romanceCount += 1;
}
assert.equal(romanceCount >= 2, true);
assert.deepEqual([...usedTabs].sort(), [...WARDROBE_SLOTS].sort());
assert.ok(usedIds.size >= 60);
for (const theme of ['empire', 'vlandia', 'battania', 'sturgia', 'aserai', 'khuzait', 'nord', 'rhodok', 'native', 'romance']) {
  assert.ok((themeCounts[theme] ?? 0) >= 1, `missing starter theme ${theme}`);
}
assert.ok(catalog.starterOutfits.some((x) => x.items.some((i) => i.module === 'CalradiaKingdomExpansion')));
assert.ok(catalog.starterOutfits.some((x) => x.items.some((i) => i.module === 'NavalDLC')));
assert.ok(catalog.starterOutfits.some((x) => x.items.some((i) => i.module === 'Native')));
const empireGuard = catalog.getStarterOutfit('empire_imperial_guard');
assert.equal(empireGuard.totalArmorValue, 161);
assert.deepEqual(empireGuard.slotIds, {
  head: 'imperial_goggled_helmet', cape: 'pauldron_cape_a', shoulder: null,
  body: 'imperial_scale_armor', hands: 'lamellar_plate_gauntlets', legs: 'plated_strip_boots',
});
assert.equal(catalog.getStarterOutfit('rhodok_warlord').totalArmorValue, 162);
assert.equal(catalog.getStarterOutfit('nord_sea_king').totalArmorValue, 157);
ok('18 starter outfits × 6 slots', `themes=${JSON.stringify(themeCounts)}; unique items used=${usedIds.size}; tabs covered=${usedTabs.size}/6`);

// --- Mask / hair-cover / selection semantics -------------------------------
assert.equal(computeSkinMaskForOutfit({}), SKIN_MASK.AllVisible);
assert.equal(catalog.computeSkinMaskForOutfit({ head: 'imperial_goggled_helmet' }), SKIN_MASK.AllVisible, 'head is not in skin-mask AND');
assert.equal(getArmorMask({}), SKIN_MASK.HeadVisible | SKIN_MASK.BodyVisible | SKIN_MASK.HandsVisible | SKIN_MASK.LegsVisible);
const armorOnly = catalog.getItem('imperial_scale_armor');
const expectedMask = SKIN_MASK.AllVisible & getArmorMask(armorOnly.armor);
assert.equal(catalog.computeSkinMaskForOutfit({ body: armorOnly.id }), expectedMask);
assert.equal(armorOnly.coversBody, true);
assert.equal(expectedMask & SKIN_MASK.BodyVisible, 0, 'fixture body armor covers body');
const capeItem = catalog.getItem('pauldron_cape_a');
assert.equal(capeItem.nativeSlot, 'cape');
assert.equal(catalog.computeSkinMaskForOutfit({ shoulder: capeItem.id }), SKIN_MASK.AllVisible & getArmorMask(capeItem.armor));
assert.equal(catalog.computeSkinMaskForOutfit({ body: armorOnly.id, shoulder: capeItem.id }), expectedMask & getArmorMask(capeItem.armor));
assert.deepEqual(catalog.resolveOutfitSelection({ shoulder: capeItem.id }).bySlot.cape, capeItem);
assert.deepEqual(catalog.resolveOutfitSelection({ cape: capeItem.id }).bySlot.shoulder, capeItem);
assert.deepEqual(catalog.resolveOutfitSelection({ cape: capeItem.id, shoulder: capeItem.id }).items.map((x) => x.id), [capeItem.id]);
assert.deepEqual(catalog.resolveOutfitSelection({ cape: null, shoulder: 'none', head: '', body: undefined }).items, []);
assert.throws(() => catalog.resolveOutfitSelection({ cape: 'pauldron_cape_a', shoulder: 'leopard_pelt' }), /two different cape/);
assert.throws(() => catalog.resolveOutfitSelection({ body: 'imperial_goggled_helmet' }), /cannot be displayed/);
assert.throws(() => catalog.resolveOutfitSelection({ body: 'no_such_item_xyz' }), /Unknown outfit item/);
assert.equal(computeOutfitEffect({}).visibleSkinParts.includes('body'), true);
assert.equal(catalog.computeOutfitEffect({ body: 'imperial_scale_armor' }).visibleSkinParts.includes('body'), false);
const hiddenHairHead = catalog.items.find((x) => x.nativeSlot === 'head' && x.hairMode === 'hidden');
assert.ok(hiddenHairHead, 'fixture head hiding hair');
const headEffect = catalog.computeOutfitEffect({ head: hiddenHairHead.id });
assert.equal(headEffect.coversHair, true);
assert.equal(headEffect.hairMode, 'hidden');
assert.equal(headEffect.hairCoverType, 'all');
const shortHairHead = catalog.items.find((x) => x.nativeSlot === 'head' && x.hairMode === 'shortened');
assert.ok(shortHairHead);
assert.equal(catalog.computeOutfitEffect({ head: shortHairHead.id }).hairMode, 'shortened');
const beardHeads = catalog.items.filter((x) => x.nativeSlot === 'head' && x.coversBeard);
assert.ok(beardHeads.length > 0);
assert.equal(catalog.computeOutfitEffect({ head: beardHeads[0].id }).coversBeard, true);
assert.equal(hairModeForCover('none'), 'visible');
assert.equal(hairModeForCover('all'), 'hidden');
assert.equal(hairModeForCover('type2'), 'shortened');
ok('skin mask / hair & beard cover / outfit resolution', `head hair modes: hidden=${catalog.items.filter((x) => x.nativeSlot === 'head' && x.hairMode === 'hidden').length}, shortened=${catalog.items.filter((x) => x.nativeSlot === 'head' && x.hairMode === 'shortened').length}, visible=${catalog.items.filter((x) => x.nativeSlot === 'head' && x.hairMode === 'visible').length}; beard-covering head=${beardHeads.length}`);

assert.equal(resolveCoveredMesh({ name: 'hair_a', cover_type1: 'hair_a_type1', cover_type4: 'hair_a_type4' }, 'type1'), 'hair_a_type1');
assert.equal(resolveCoveredMesh({ name: 'hair_a', cover_type1: 'hair_a_type1' }, 'type3'), 'hair_a');
assert.equal(resolveCoveredMesh({ name: 'hair_a' }, 'all'), null);
assert.equal(resolveCoveredMesh({ name: 'hair_a' }, 'none'), 'hair_a');
assert.equal(resolveCoveredMesh(null, 'none'), null);
const has = (...names) => (name) => names.includes(name);
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: true }, has('arm_female', 'arm_converted')), { name: 'arm_female', variant: 'explicit-gender', fallback: false });
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: true }, has('arm_converted')), { name: 'arm_converted', variant: 'converted', fallback: false });
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: true, slim: true }, has('arm_converted_slim')), { name: 'arm_converted_slim', variant: 'converted_slim', fallback: false });
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: false, slim: true }, has('arm_slim')), { name: 'arm_slim', variant: 'slim', fallback: false });
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: true }, has()), { name: 'arm', variant: 'base', fallback: true });
assert.deepEqual(resolveEquipmentMetamesh('arm', { isFemale: true, hasGenderVariations: false }, has('arm_female')), { name: 'arm', variant: 'base', fallback: true });
assert.deepEqual(parseColorTriplet('0.89, 0.89, 0.69'), [0.89, 0.89, 0.69]);
assert.equal(parseColorTriplet('nope'), null);
ok('pure variant / covered-mesh helpers', 'native resolution order + color parser');

// --- Skins & appearance -----------------------------------------------------
assert.equal(catalog.skins.length, 10);
assert.equal(catalog.appearanceSummary.skinCount, 10);
for (const name of ['man', 'woman', 'kid_1_male', 'kid_1_female', 'kid_2_male', 'kid_2_female', 'kid_3_male', 'kid_3_female', 'toddler_male', 'toddler_female']) {
  assert.ok(catalog.getSkin(name), `skin ${name}`);
  assert.equal(catalog.skinByName[name], catalog.getSkin(name));
}
const man = catalog.getSkin('man');
const woman = catalog.getSkin('woman');
assert.equal(man.genderId, 'male');
assert.equal(woman.genderId, 'female');
assert.equal(man.race, 'human');
assert.equal(man.isAdult, true);
assert.equal(woman.isAdult, true);
assert.equal(man.body.face_meta_mesh, 'head_male_a');
assert.equal(woman.body.face_meta_mesh, 'head_xxfemale_a');
assert.equal(man.hair.entries.length, 32);
assert.equal(woman.hair.entries.length, 36);
assert.ok(man.hair.selectableCount >= 29);
assert.ok(woman.hair.selectableCount >= 30);
assert.equal(man.eyebrow.entries.length, 10);
assert.equal(woman.eyebrow.entries.some((e) => e.name === 'female_xxeyebrow_2'), true);
assert.ok(woman.hair.entries.filter((e) => e.name && e.name.startsWith('add_xx_female_hair_')).length >= 10);
assert.equal(man.beard.entries.length, 45);
assert.equal(woman.beard.entries.length, 1);
assert.equal(man.beard.entries.some((e) => e.name === 'beards_c_k'), true);
assert.ok(woman.tattoo.entries.some((e) => e.name && e.name.includes('xx')));
assert.ok(man.tattoo.entries.length > 0);
assert.deepEqual(Object.keys(man.colorPalette), ['hair', 'skin', 'eye', 'tattoo']);
assert.equal(man.colorPalette.hair.length, 32);
assert.equal(man.colorPalette.skin.length, 24);
assert.equal(man.colorPalette.eye.length, 20);
assert.equal(man.colorPalette.tattoo.length, 20);
assert.ok(man.faceTextures.length === 4);
assert.ok(woman.faceTextures.length >= 4);
assert.ok(man.mouthTextures.length === 6);
assert.ok(man.bodyMeshes.includes('body_male_a'));
assert.ok(man.bodyMeshes.includes('head_male_a'));
assert.ok(woman.bodyMeshes.includes('head_xxfemale_a'));
for (const skin of catalog.skins) {
  for (const kind of mod.SKIN_CHOICE_KINDS) {
    const group = skin[kind];
    assert.equal(group.count, group.entries.length);
    assert.equal(group.selectableCount, group.selectable.length);
    assert.ok(group.selectable.every((e) => e.selectable));
    assert.deepEqual(listSkinChoices(skin, kind).map((e) => e.id), group.selectable.map((e) => e.id));
    for (const e of group.entries) {
      assert.equal(e.index >= 0 && e.index < group.entries.length, true);
      assert.equal(typeof e.id, 'string');
      assert.equal(typeof e.displayName, 'string');
      assert.ok(Array.isArray(e.styleTags));
    }
  }
  for (const c of Object.values(skin.colorPalette)) assert.ok(c.every((rgb) => rgb.length === 3 && rgb.every(Number.isFinite)));
}
assert.equal(catalog.appearanceSummary.total, 328);
assert.equal(Object.values(catalog.appearanceSummary.byGroup).reduce((a, b) => a + b, 0), 328);
assert.equal(Object.keys(catalog.appearanceItems).length, 328);
assert.ok(Object.keys(catalog.appearanceAssets).length > 0);
assert.ok(Object.keys(catalog.equipmentAssets).length > 0);
assert.ok(Object.keys(catalog.oldModelMap).length === 1056);
ok('skins + appearance closure', `appearance items=${catalog.appearanceSummary.total}, groups=${JSON.stringify(catalog.appearanceSummary.byGroup)}, options=${JSON.stringify(catalog.appearanceSummary.skinOptionCounts)}`);

// Print exact option counts as a machine-readable line for reports.
console.log('SKIN_COUNTS ' + JSON.stringify({
  skins: catalog.skins.map((s) => ({
    name: s.name, hairEntries: s.hair.count, hairSelectable: s.hair.selectableCount,
    eyebrowEntries: s.eyebrow.count, eyebrowSelectable: s.eyebrow.selectableCount,
    beardEntries: s.beard.count, beardSelectable: s.beard.selectableCount,
    tattooEntries: s.tattoo.count, tattooSelectable: s.tattoo.selectableCount,
    hairColors: s.colorPalette.hair.length, skinColors: s.colorPalette.skin.length,
    eyeColors: s.colorPalette.eye.length, tattooColors: s.colorPalette.tattoo.length,
    faceTextures: s.faceTextures.length, mouthTextures: s.mouthTextures.length,
  })),
}));

// --- JSON loaders -----------------------------------------------------------
const calls = [];
const fakeFetch = async (url) => {
  calls.push(String(url));
  const file = String(url).endsWith('/models.json') ? 'public/assets/v4/models.json' : 'public/assets/v4/catalog.json';
  return { ok: true, status: 200, async json() { return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')); } };
};
const loaded = await mod.loadOutfitCatalog({ baseUrl: 'https://example.test/game/', fetchImpl: fakeFetch });
assert.deepEqual(calls, ['https://example.test/game/assets/v4/catalog.json', 'https://example.test/game/assets/v4/models.json']);
assert.equal(loaded.canonicalCount, 1300);
assert.equal(loaded.starterOutfits.length, 18);
assert.equal(computeSkinMaskForOutfit(empireGuard.selection), empireGuard.skinMask, 'active catalog set by last load');
assert.equal(mod.resolveV4AssetUrl('assets/v4/catalog.json', '/sub/'), '/sub/assets/v4/catalog.json');
assert.equal(mod.resolveV4AssetUrl('assets/v4/catalog.json', '/'), '/assets/v4/catalog.json');
assert.equal(mod.resolveV4AssetUrl('https://cdn.example/x.json', '/'), 'https://cdn.example/x.json');
assert.equal(mod.resolveV4AssetUrl('/assets/v4/catalog.json'), '/assets/v4/catalog.json');
ok('loadOutfitCatalog(fetch) + URL resolution', calls.join(' , '));

// Ensure pure normalized items survive JSON serialisation (no circular references).
const serialized = JSON.stringify(catalog.items);
assert.ok(serialized.length > 100000);
assert.equal(JSON.parse(serialized).length, 1300);
ok('JSON-serialisable items', `${serialized.length} chars`);

console.log('\nSUMMARY ' + JSON.stringify({
  checks: checks.length,
  canonical: catalog.canonicalCount,
  slotCounts: catalog.slotCounts,
  displayEntryCount: catalog.displayEntryCount,
  modules: Object.fromEntries(catalog.modules.filter((m) => m.total > 0).map((m) => [m.module, m.total])),
  models: Object.keys(catalog.models).length,
  starterOutfits: catalog.starterOutfits.length,
  uniqueStarterItems: usedIds.size,
  fit: fitCounts,
  themes: themeCounts,
  appearanceItems: catalog.appearanceSummary.total,
  skins: catalog.skins.length,
}));
console.log(`ALL PASS — ${checks.length} check groups`);
