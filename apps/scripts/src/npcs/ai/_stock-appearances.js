// Only apply a correction if the saved appearance and the currently installed
// template match both sides of the stock change. Several species share bodies,
// including chicken, crocodile and drake whelp in the old catalogue.
// Definition -> [stock name, old body, old hue, new body, new hue].
const corrections = new Map([
  ['anlorvaglem', ['a anlorvaglem', 264, 2071, 152, 2071]],
  ['anlorzen', ['a anlorzen', 48, 2071, 11, 2071]],
  ['anzuanord', ['a anzuanord', 253, 2089, 74, 2071]],
  ['ballem', ['a ballem', 21, 2079, 304, 2071]],
  ['betballem', ['a betballem', 25, 2087, 776, 2071]],
  ['bird', ['a crow', 6, 0, 6, 2305]],
  ['bloodworm', ['bloodworm', 192, 68, 287, 68]],
  ['chiikkaha', ['Chiikkaha', 87, 1173, 143, 1173]],
  ['corrupted-treefellow', ['corrupted treefellow', 205, 1149, 301, 1149]],
  ['crocodile', ['a crocodile', 208, 0, 202, 0]],
  ['crow', ['a crow', 7, 0, 6, 2305]],
  ['drake-whelp', ['a dragon whelp', 208, 1150, 60, 1150]],
  ['gnaw', ['Gnaw', 226, 68, 23, 304]],
  ['grobu', ['Grobu', 7, 68, 211, 1109]],
  ['guile', ['Guile', 78, 1150, 264, 63]],
  ['irk', ['Irk', 74, 1150, 264, 1161]],
  ['korpre', ['a korpre', 45, 2099, 51, 2071]],
  ['krampus', ['krampus', 9, 1149, 1484, 0]],
  ['krampus-minion', ['krampus minion', 205, 68, 1485, 0]],
  ['lady-jennifyr', ['Lady Jennifyr', 401, 33770, 147, 1901]],
  ['lady-marai', ['Lady Marai', 14, 1175, 147, 33]],
  ['lurg', ['Lurg', 110, 1150, 267, 1109]],
  ['malefic', ['Malefic', 36, 1175, 11, 1109]],
  ['paroxysmus-swamp-dragon', ['paroxysmus swamp dragon', 51, 1150, 799, 1155]],
  ['parrot', ['a parrot', 204, 0, 831, 0]],
  ['pixie', ['pixie', 127, 1153, 128, 1153]],
  ['putrefier', ['Putrefier', 157, 71, 40, 63]],
  ['pyre', ['Pyre', 225, 68, 832, 1161]],
  ['quagmire2', ['quagmire', 205, 1150, 789, 1150]],
  ['ratman-archer', ['ratman archer', 54, 1149, 142, 1149]],
  ['saliva', ['Saliva', 21, 1149, 30, 286]],
  ['shadow-knight', ['Shadow Knight', 78, 1150, 311, 1150]],
  ['silk', ['Silk', 78, 1153, 157, 1150]],
  ['sir-patrick', ['Sir Patrick', 400, 1149, 147, 1150]],
  ['spite', ['Spite', 78, 68, 264, 33]],
  ['szavetra', ['Szavetra', 157, 1150, 149, 1150]],
  ['tangle', ['Tangle', 205, 1173, 780, 33]],
  ['usagralem-ballem', ['a usagralem ballem', 276, 2110, 318, 2071]],
]);

export function restoreStockAppearance(mob, cfg) {
  const change = corrections.get(mob?.definitionId);
  if (!change || mob.kind !== mob.definitionId || cfg?.definitionId !== mob.definitionId) return false;

  const [name, oldBody, oldHue, body, hue] = change;
  if (cfg.name !== name || cfg.bodyId !== body || (cfg.body != null && cfg.body !== body)
      || (cfg.hue ?? 0) !== hue || mob.name !== name || mob.body !== oldBody
      || (mob.bodyId != null && mob.bodyId !== oldBody) || (mob.hue ?? 0) !== oldHue
      || (mob.hpMax != null && cfg.hp != null && mob.hpMax !== cfg.hp)) return false;

  // A pet or summon can have its original name and dye. Leave it alone even
  // when its owner is offline or the control reference has been cleared.
  if (mob.isPlayer || mob.accountName || mob.client || mob.vendorKind || mob.dead || mob.ghost
      || mob.controlled || mob.controlMaster || mob.ownerSerial || mob.bonded || mob.tamed
      || mob.stabled || mob.petCommand || mob.petLevel || mob.aiBehavior === 'pet'
      || mob.summoned || mob.summonedBy || mob._summonedFromCrystal || mob.mounted) return false;
  if (mob.bodyMod || mob.hueMod > 0 || mob.polymorph || mob.polymorphed || mob.incognito
      || mob._origBody != null || mob._origHue != null || mob._formBackup || mob.paragon) return false;

  mob.body = mob.bodyId = body;
  mob.hue = hue;
  return true;
}
