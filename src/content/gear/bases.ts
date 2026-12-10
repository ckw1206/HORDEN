/**
 * `content/gear/bases` — the 15 base items (`20-equipment.md` §2). One per (slot, class,
 * weapon type) (`R-23.11`); a universal slot has one base with no class.
 */

import type { BaseItemDef } from "./types";

export const BASE_ITEMS: readonly BaseItemDef[] = [
  {
    id: "windthread_longbow",
    displayName: "Windthread Longbow",
    nameZhHant: "風弦長弓",
    slot: "weapon",
    classId: "archer",
    weaponType: "bow",
  },
  {
    id: "ranger_leafcap",
    displayName: "Ranger's Leafcap",
    nameZhHant: "遊俠葉帽",
    slot: "hat",
    classId: "archer",
  },
  {
    id: "feathermail_jerkin",
    displayName: "Feathermail Jerkin",
    nameZhHant: "羽甲短衫",
    slot: "top",
    classId: "archer",
  },
  {
    id: "fernstride_leggings",
    displayName: "Fernstride Leggings",
    nameZhHant: "蕨行護腿",
    slot: "pants",
    classId: "archer",
  },
  {
    id: "emberwood_staff",
    displayName: "Emberwood Staff",
    nameZhHant: "燼木法杖",
    slot: "weapon",
    classId: "mage",
    weaponType: "staff",
  },
  {
    id: "starlit_circlet",
    displayName: "Starlit Circlet",
    nameZhHant: "星輝頭環",
    slot: "hat",
    classId: "mage",
  },
  {
    id: "ashweave_robe",
    displayName: "Ashweave Robe",
    nameZhHant: "灰織法袍",
    slot: "robe",
    classId: "mage",
  },
  {
    id: "ironroot_sword_shield",
    displayName: "Ironroot Sword & Shield",
    nameZhHant: "鐵根刃盾",
    slot: "weapon",
    classId: "warrior",
    weaponType: "sword_shield",
  },
  {
    id: "dawnsplitter_greatsword",
    displayName: "Dawnsplitter Greatsword",
    nameZhHant: "破曉巨劍",
    slot: "weapon",
    classId: "warrior",
    weaponType: "greatsword",
  },
  {
    id: "bramblehelm",
    displayName: "Bramblehelm",
    nameZhHant: "荊棘盔",
    slot: "hat",
    classId: "warrior",
  },
  {
    id: "thornplate_cuirass",
    displayName: "Thornplate Cuirass",
    nameZhHant: "棘板胸甲",
    slot: "top",
    classId: "warrior",
  },
  {
    id: "bouldershin_greaves",
    displayName: "Bouldershin Greaves",
    nameZhHant: "磐石脛甲",
    slot: "pants",
    classId: "warrior",
  },
  { id: "wildgrip_gloves", displayName: "Wildgrip Gloves", nameZhHant: "野握手套", slot: "gloves" },
  {
    id: "moonbead_earring",
    displayName: "Moonbead Earring",
    nameZhHant: "月珠耳環",
    slot: "earring",
  },
  {
    id: "emberheart_pendant",
    displayName: "Emberheart Pendant",
    nameZhHant: "燼心墜飾",
    slot: "necklace",
  },
];
