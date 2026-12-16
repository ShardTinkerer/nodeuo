// Named entries match the actual TileData label. Unnamed entries need the
// local catalogue AND the recorded metadata. Foreign artwork keeps its own
// relief or explicit override. IDs in one family may be directional variants.
const models = new Map();
const add = (profile, rows, scriptedOnly = false) => {
  for (const [id, label, fingerprint] of rows) models.set(id, { profile, label, fingerprint, scriptedOnly });
};

export function dropProfile(id) {
  return models.get(id)?.profile;
}

export function localCollection(id, meta) {
  if (
    id === 0x1014 &&
    meta?.name === '' &&
    !meta.flags &&
    !meta.flagsHi &&
    !meta.height &&
    !meta.weight &&
    !meta.layer &&
    !meta.lightIndex &&
    !meta.animId
  )
    return 'empty-tile';
  const match = models.get(id);
  if (!match?.fingerprint || meta?.name !== '') return null;
  const signature = [
    meta.height,
    meta.flags,
    meta.weight,
    meta.layer,
    meta.animId,
    meta.lightIndex,
    meta.flagsHi,
  ].join('.');
  return signature === match.fingerprint ? 'collection' : null;
}

// Transparent art is still present in the world. In particular a dark source
// can influence lighting without having any surface for the player to pick.
export function isCollectionMarker(o) {
  return (
    !o.flags &&
    !o.height &&
    !o.layer &&
    ((o.id === 0x1014 && o.exhibit === 'empty-tile' && !o.name) ||
      (o.id === 0x1018 && o.name === 'empty tile') ||
      (o.id === 0x1646 && o.name === 'dark source'))
  );
}

export function matchCollection(o) {
  const match = models.get(o.id);
  if (!match || (match.scriptedOnly && !o.serial)) return;
  if (match.profile === 'district' && !match.label)
    return o.exhibit === 'district' && !o.name ? 'district' : undefined;
  if (match.fingerprint) return o.exhibit === 'collection' ? match.profile : undefined;
  return o.name?.trim().toLowerCase() === match.label ? match.profile : undefined;
}

add('altar', [
  [0x207b, '', '5.2097216.255.0.0.0.0'], // blighted grove altar
  [0x207c, '', '10.2097216.255.0.0.0.0'], // twisted weald altar
  [0x207d, '', '9.2097216.255.0.0.0.0'], // prism of light pillar
  [0x207e, '', '5.2097216.255.0.0.0.0'], // bedlam altar
  [0x32f1, '', '0.0.0.0.0.0.0'], // blighted grove altar
  [0x32f3, '', '15.8405056.5.29.0.0.0'], // twisted weald altar
  [0x32f5, '', '15.8405056.5.29.0.0.0'], // prism of light altar
  [0x35e9, '', '15.8256.255.0.0.0.0'], // shame altar
  [0x35ef, '', '14.25166400.255.1.0.0.0'], // corgul altar
]);
add('antique', [
  [0x48d2, 'gargoyle glave east'],
  [0xa33b, 'antique_sword_1_sout'],
  [0xa33d, 'antique_sword_2_sout'],
  [0xa33f, 'antique_sword_3_sout'],
]);
add('bacon', [
  [0x976, 'slab%s% of bacon'],
  [0x978, 'slice%s% of bacon'],
  [0x979, 'slice%s% of bacon'],
  [0x9f2, 'cut%s% of ribs'],
  [0x1044, 'spam'],
]);
add('badge', [
  [0x23c, 'serpent fang badge'],
  [0x23d, 'tiger claw badge'],
  [0x23e, 'dragon flame badge'],
  [0x193f, '', '1.16384.2.0.0.0.0'], // dream serpent charm
  [0x1ea7, 'worldgem bit'],
  [0x1f13, 'worldgem bit'],
  [0x2aaa, 'promo token'],
  [0x2f60, '', '15.8405056.255.29.0.0.0'], // fellowship coin
  [0x367a, '', '5.8404992.5.29.0.0.0'], // heritage token
  [0x99a7, 'vice covetous east'],
  [0x99a9, 'vice deceit east'],
  [0x99ab, 'vice despise east'],
  [0x99ad, 'vice destard east'],
  [0x99af, 'vice hythloth east'],
  [0x99b1, 'vice pride east'],
  [0x99b3, 'vice shame east'],
  [0x99b5, 'vice wrong east'],
  [0x99b7, 'virtue compassion ea'],
  [0x99b9, 'virtue honesty east'],
  [0x99bb, 'virtue honor east'],
  [0x99bd, 'virtue humility east'],
  [0x99bf, 'virtue justice east'],
  [0x99c1, 'virtue sacrifice eas'],
  [0x99c3, 'virtue spirituality'],
  [0x99c5, 'virtue valor east'],
  [0x99c7, 'sigil pvp'],
  [0xa094, 'christmas_tolken_sno'],
]);
add('bag', [
  [0x1039, 'sack of flour'],
  [0x1fff, '', '0.16384.5.0.0.0.0'], // crate for sledge
  [0x4b58, 'seed organizer east'],
  [0x9f85, 'bag of tricks 1'],
  [0xa272, 'ore_satchel_east'],
  [0xa274, 'wood_satchel_east'],
  [0xa4e3, 'feed_bags_south'],
]);
add('balance', [
  [0x1852, 'scales'],
  [0xa479, 'uneven_scales_off_ea'],
]);
add('banana', [
  [0x171e, 'banana'],
  [0x171f, 'banana%s%'],
  [0x1721, 'bananas'],
  [0x1722, 'bananas'],
]);
add('beacon', [
  [0x4724, 'lighthouse stone fra'],
  [0x472f, 'lighthouse ancient s'],
]);
add('beads', [
  [0xfd2, 'string of shells'],
  [0xfd3, 'string of shells'],
  [0x108b, 'beads'],
  [0x2f5e, '', '1.18432.1.0.0.5.0'], // jeweled filigree
]);
add('bell', [
  [0x1c12, 'bell of courage'],
  [0x4c5a, 'cowbell south'],
  [0x4c5e, 'monastery bell l sou'],
]);
add('berries', [
  [0x1727, 'bunch%es% of dates'],
  [0x2fd7, '', '1.18432.1.0.0.1.0'], // grapes of wrath
]);
add('bird', [
  [0x1e85, 'bird%s'],
  [0x2135, 'desert ostard'],
  [0x2764, 'crane'],
  [0x428a, 'chicken lizard'],
  [0x457c, 'gryphon sculpture so'],
  [0x493b, 'gryphongargoyle sout'],
  [0x493c, 'gryphongargoyle east'],
  [0xa0c0, 'bird_peacock_mount'],
  [0xa513, 'chicken south'],
]);
add('board', [
  [0xe1a, 'checkers'],
  [0xe1b, 'checkers'],
  [0xe1c, 'backgammon board'],
  [0xfa6, 'game board'],
  [0xfaa, 'mahjong game'],
]);
add('boat', [
  [0x14f3, 'ship model'],
  [0x3e96, 'prow'],
  [0x3eae, 'hatch'],
  [0x3ebb, 'rudder'],
]);
add('book', [
  [0x1c11, '', '1.16384.1.0.0.0.0'], // flints logbook
  [0x225e, '', '0.0.0.0.0.0.0'], // mastery primer
  [0x42ac, '', '0.0.0.0.0.0.0'], // a history of britannia
]);
add('bug', [
  [0x25c4, 'dread spider'],
  [0x2602, 'solen queen'],
  [0x260f, 'giant beetle'],
  [0x2cfd, 'large glowing beetl'],
  [0x2d04, 'large glowing beetl'],
  [0x3afc, '', '1.0.1.0.0.30.0'], // long claw crab
  [0x4288, 'beetle iron'],
  [0x428b, 'clockwork scorpion'],
  [0x9d7f, 'myrmidex_larve_dead'],
  [0xa335, 'crab_coconut_mount_s'],
  [0xa336, 'crab_coconut_small_s'],
]);
add('bundle', [
  [0xf42, 'arrow'],
  [0x1024, 'arrow shafts'],
  [0x102e, 'nails'],
  [0x14fd, 'lockpicks'],
  [0x1bd5, 'shafts'],
  [0x1bfc, 'crossbow bolts'],
  [0x2806, 'fukiya darts'],
]);
add('bust', [
  [0x12ca, 'bust'],
  [0x12cb, 'bust'],
  [0x2419, 'sculpture'],
  [0x241a, 'sculpture'],
  [0x241b, 'sculpture'],
  [0x2846, 'sculpture'],
  [0x2847, 'sculpture'],
  [0x2848, 'sculpture'],
  [0x2849, 'sculpture'],
  [0x32f0, '', '15.64.5.0.0.0.0'], // character statue maker
  [0x3bb3, '', '0.0.1.0.0.0.0'], // tenth anniversary sculpture
  [0x403f, 'gargoyle sculpture ('],
  [0x457a, 'mermaid sculpture so'],
  [0x494d, 'gargoyle traditional'],
  [0x494e, 'gargoyle traditional'],
  [0x4a9a, 'saint nicholas statu'],
  [0x4a9b, 'saint nicholas statu'],
  [0x9c10, 'nutcracker south'],
  [0xa499, 'sculpture_wood_even_'],
  [0xa49e, 'sculpture_wood_canes'],
  [0xa4a8, 'sculpture_wood_scept'],
]);
add('cage', [
  [0x44cf, 'lobstercage south'],
  [0xa4b2, 'dove_cage_south'],
]);
add('cane', [
  [0x2bdd, '', '0.16384.1.0.0.1.0'], // candy cane
  [0x468d, 'lollipops2 east'],
  [0x4690, 'nougatswirl east'],
  [0x9dc3, 'giant_candy_cane'],
]);
add('cards', [
  [0xfa2, 'playing cards'],
  [0xfa3, 'playing cards'],
  [0x12a5, 'tarot'],
  [0x12a6, 'tarot'],
  [0x12a7, 'tarot'],
  [0x12a8, 'tarot'],
  [0x12a9, 'tarot'],
  [0x12aa, 'tarot'],
  [0x12ab, 'deck%s% of tarot'],
  [0x12ac, 'deck%s% of tarot'],
  [0x2830, 'origami kit'],
  [0x2831, 'origami kit'],
  [0x9c14, 'legend card right'],
]);
add('carriage', [
  [0xe72, 'cannon'],
  [0x1700, 'ballista'],
  [0x4216, 'shipcannon4pound sou'],
  [0x4222, 'shipcannon48pound so'],
]);
add('chair', [
  [0x3f26, '', '0.0.255.5.0.0.0'], // chair in a ghost costume
]);
add('chest', [
  [0x1b54, 'treasure'],
  [0x2815, 'cabinet'],
  [0x2817, 'cabinet'],
  [0x2d05, 'simple elvin armoir'],
  [0x9c18, 'safe left'],
  [0xa29b, 'pie_safe_food_closed'],
  [0xa29f, 'pie_safe_dishes_open'],
]);
add('clock', [
  [0x44d5, 'clocknice frame01 so'],
  [0x44dd, 'clocksimple frame01'],
  [0x48d4, 'clockornate frame04'],
]);
add('coil', [
  [0x1877, 'silver wire'],
  [0x1878, 'gold wire'],
  [0x1879, 'copper wire'],
  [0x1db7, 'barrle hoops'],
]);
add('coral', [
  [0x3af9, '', '1.0.1.0.0.30.0'], // coral
  [0x3afb, '', '1.0.1.0.0.30.0'], // coral
]);
add('cord', [
  [0x20d, '', '1.0.5.0.0.0.0'], // acid proof rope
  [0x1374, 'bridle'],
  [0x1375, 'bridle'],
  [0x166e, 'whip'],
  [0x166f, 'whip'],
  [0x26ac, 'bolas'],
  [0x2dd7, 'elven bow stringer'],
]);
add('crystal', [
  [0x1f19, 'magical crystal'],
  [0x1f1a, 'magical crystal'],
  [0x1f1c, 'magical crystal'],
  [0x1f1e, 'magical crystal'],
  [0x1f81, 'glass'],
  [0x2add, '', '15.25165888.5.29.0.0.0'], // blue soulstone
  [0x2db3, 'relic fragment'],
  [0x2e46, 'dark glass'],
  [0x2f57, '', '1.18432.1.0.0.5.0'], // runed prism
  [0x2f5d, '', '1.18432.1.0.0.5.0'], // hollow prism
  [0x3192, 'dark sapphire'],
  [0x3193, '', '1.2049.1.0.0.1.0'], // turquoise
  [0x3194, 'perfect emerald'],
  [0x3195, '', '1.2049.1.0.0.1.0'], // ecru citrine
  [0x3196, '', '1.2049.1.0.0.1.0'], // white pearl
  [0x3197, '', '1.2049.1.0.0.1.0'], // fire ruby
  [0x3198, '', '1.2049.1.0.0.1.0'], // blue diamond
  [0x3199, 'brilliant amber'],
  [0x32f4, '', '15.25182272.5.29.0.0.0'], // red soulstone
  [0x400b, 'soul gem'],
  [0x4b80, 'nexusobject 01 south'],
  [0x4b82, 'nexusobject 02 south'],
  [0x9cdb, 'moonstone_element_a'],
  [0x9cdc, 'moonstone_element_b'],
  [0x9cdd, 'moonstone_element_c'],
  [0x9cde, 'moonstone_element_c'],
]);
add('cushion', [
  [0x163a, 'pilllow'],
  [0x295e, 'futon'],
  [0xa491, 'pillow_chalice_south'],
  [0xa493, 'pillow_tear_south'],
  [0xa495, 'pillow_moon_south'],
]);
add('desk', [
  [0x2df5, 'elven reading desk'],
  [0x9a14, 'marble bar sink fill'],
  [0x9fea, 'writing_desk_east_of'],
  [0xa2a3, 'butcher_block'],
]);
add('dragon', [
  [0x276a, 'hiryu'],
  [0x2db4, 'stydragonhead'],
  [0x428c, 'dragon faerie'],
  [0x48a8, 'dragonhead'],
  [0xa010, 'dragon_asian_mount'],
]);
add('drumstick', [
  [0x1607, 'raw chicken leg%s%'],
  [0x1608, 'chicken leg%s%'],
  [0x1609, 'raw leg%s% of lamb'],
  [0x160a, 'leg%s% of lamb'],
]);
add('dummy', [
  [0xec7, 'dress form'],
  [0x231d, '', '0.0.0.0.0.0.0'], // skull helmet
  [0x469c, 'scarecrow east'],
  [0x981c, 'traningdummyadv dumm'],
  [0x9821, 'traningdummyadv dumm'],
  [0x9f33, 'scarecrow_flaming_ea'],
]);
add('easel', [
  [0xf66, 'easel with canvas'],
  [0xf68, 'easel with canvas'],
  [0xf69, 'easel'],
  [0xf6a, 'easel with canvas'],
]);
add('eggs', [
  [0x9b4, 'eggshells'],
  [0x9b5, 'eggs'],
  [0x9b6, 'fried eggs'],
  [0x1ad4, 'nest with eggs'],
  [0x40fb, 'virtue east'],
  [0x41bf, 'egg big east'],
  [0x47e6, 'easterdragonsegg sou'],
]);
add('essence', [
  [0x23f, "protector's essense"],
  [0xf7c, 'bloodspawn'],
  [0xf82, "dragon's blood"],
  [0x1c18, 'oil flask%s%'],
  [0x2db6, 'medusablood'],
  [0x3140, '', '0.0.0.0.0.0.0'], // vvv power potion (greater)
  [0x318e, '', '1.2049.1.0.0.1.0'], // captured essence
  [0x571c, 'essence of virtue'],
  [0x5722, 'vial of vitriol'],
  [0x572c, 'goblin blood'],
  [0xa1e6, 'potion_bottle_1'],
  [0xa1e7, 'potion_bottle_2'],
]);
add('eye', [
  [0xf87, 'eye%s% of newt'],
  [0x318d, '', '1.2049.1.0.0.1.0'], // eye of the travesty
  [0x5749, 'reflective wolf eye'],
]);
add('feather', [
  [0xdfa, 'feathers'],
  [0x1020, 'feathers'],
  [0x1021, 'feathers'],
  [0x1022, 'arrow fletching'],
  [0x5726, 'fey wings'],
  [0x5737, 'elven fletching'],
  [0xa3de, 'anniversary_copper_w'],
]);
add('figure', [
  [0x20e9, 'troll frame'],
  [0x25a9, 'ophidian archmage'],
  [0x25aa, 'ophidian knight'],
  [0x25ab, 'ophidian mage'],
  [0x25ad, 'ophidian warrior'],
  [0x25f8, 'adranath'],
  [0x25fa, 'captain dasha'],
  [0x25fc, 'warlord kabur'],
  [0x260c, 'exodus overseer'],
  [0x2610, 'golem'],
  [0x276c, 'lady of the snow'],
  [0x2772, 'yomotsu elder'],
  [0x2d88, 'tormented minotaur'],
  [0x2d89, 'minotaur'],
  [0x3e4e, 'tiller man'],
  [0x428f, 'flayer'],
  [0x9db4, 'golem_aztec_off_east'],
]);
add('fish', [
  [0x3afe, '', '1.0.1.0.0.30.0'], // minoc blue fish
  [0x3aff, '', '1.0.1.0.0.30.0'], // britain crown fish
  [0x3b00, '', '1.0.1.0.0.30.0'], // red dart fish
  [0x3b01, '', '1.0.1.0.0.30.0'], // small mouth sucker fin
  [0x3b02, '', '1.0.1.0.0.30.0'], // fandancer fish
  [0x3b03, '', '1.0.1.0.0.30.0'], // golden broadtail
  [0x3b04, '', '1.0.1.0.0.30.0'], // albino courtesan fish
  [0x3b05, '', '1.0.1.0.0.30.0'], // spined scratcher fish
  [0x3b06, '', '1.0.1.0.0.30.0'], // nujelm honey fish
  [0x3b07, '', '1.0.1.0.0.30.0'], // yellow fin bluebelly
  [0x3b08, '', '1.0.1.0.0.30.0'], // vesper reef tiger
  [0x3b09, '', '1.0.1.0.0.30.0'], // spotted buccaneer
  [0x3b0a, '', '1.0.1.0.0.30.0'], // stripped flake fish
  [0x3b15, '', '1.0.1.0.0.30.0'], // full moon fish
  [0x4302, 'salmon south'],
  [0x4303, 'salmon east'],
  [0x4305, 'marlin east'],
  [0x4306, 'grouper south'],
  [0x4307, 'grouper east'],
  [0x44c3, 'barracuda south'],
  [0x44c4, 'barracuda east'],
  [0x44c5, 'mahimahi south'],
  [0x44c6, 'mahimahi east'],
  [0x44e6, 'dragonfishdrop south'],
]);
add('fold', [
  [0x2409, 'fan'],
  [0x240a, 'fan'],
  [0x240b, 'fan'],
  [0x240c, 'fan'],
  [0x2838, 'origami'],
  [0x2839, 'origami'],
  [0x283a, 'origami'],
  [0x283b, 'origami'],
  [0x283c, 'origami'],
  [0x283d, 'origami'],
  [0x4b1c, 'dragon origami east'],
  [0x4b1f, 'bunny origami south'],
]);
add('fountain', [[0x9c9c, 'turtlefountain east']]);
add('frame', [
  [0x1230, 'guillotine'],
  [0x124d, 'iron maiden'],
  [0x3f15, '', '0.0.255.0.0.0.0'], // excellent iron maiden
  [0x3f27, '', '0.0.255.0.0.0.0'], // halloween guillotine
  [0xa4ec, 'judas cradle'],
  [0xa4ed, 'stocks south'],
]);
add('frog', [
  [0x3b0d, '', '1.0.1.0.0.30.0'], // albino frog
]);
add('fruit', [
  [0xc79, 'canteloupe%s%'],
  [0x1723, 'coconut%s%'],
  [0x1725, 'coconut%s%'],
  [0x1726, 'coconut%s%'],
  [0x172a, 'lime%s%'],
  [0x172b, 'limes'],
  [0x2d4f, 'fruit bowl'],
  [0x2fd8, '', '1.18432.1.0.0.1.0'], // enchanted apple
  [0x9e86, 'plum'],
]);
add('greaves', [
  [0x9ee9, 'armor_platearms_sout'],
  [0x9eeb, 'armor_platelegs_sout'],
]);
add('hand', [[0xa471, 'hand_off_east']]);
add('hazard', [
  [0x10f4, '', '0.0.0.0.0.0.0'], // spike trap
  [0x1107, 'saw trap'],
  [0x11ac, 'floor saw'],
  [0x11c1, 'crumbling floor'],
  [0x1b71, 'hole'],
  [0x33f1, '', '0.0.0.0.0.0.0'], // goblin floor trap
  [0x4140, 'itsatrap east'],
  [0xa1cd, 'stone_trap_door'],
]);
add('heart', [
  [0x24b, 'icy heart'],
  [0xf91, "wyrm's heart%s%"],
  [0x49cc, 'beatingheart shaped'],
  [0x4a9c, 'shackled heart south'],
  [0xa481, 'heart_off_east'],
]);
add('herbs', [
  [0xc42, 'dried herbs'],
  [0x18df, 'mandrake'],
  [0x18e0, 'mandrake'],
  [0x1f0e, 'morning glory'],
  [0x1f0f, 'morning glory'],
  [0x2330, 'poinsettia'],
  [0x2331, 'poinsettia'],
  [0x2375, 'mistletoe'],
  [0x3190, '', '1.2049.1.0.0.1.0'], // parasitic plant
  [0xa11d, 'partialhue flax'],
  [0xa129, 'partialhue lilypad'],
]);
add('hide', [
  [0x1875, 'fur'],
  [0x26b1, 'scale%s'],
  [0x26b2, 'scale%s'],
  [0x26b3, 'scale%s'],
  [0x26b4, 'scale%s'],
  [0x318a, '', '1.2049.1.0.0.1.0'], // dread horn mane
  [0x573a, 'delicate scales'],
  [0x5742, 'boura pelt'],
  [0x5744, 'silver snake skin'],
]);
add('hook', [
  [0xdcf, 'fishing weight'],
  [0x1e9a, 'hook'],
  [0x4b46, 'standard fish hook e'],
  [0xa4e8, 'meathooks south'],
]);
add('horn', [
  [0x1084, '', '1.18432.1.0.0.1.0'], // gaman horns
  [0x2db7, 'abyssalhorn'],
  [0x3156, 'mangled dread horn'],
  [0x3158, 'mounted dread horn'],
  [0x315a, 'pristine dread horn'],
  [0x315c, 'horn of dread horn'],
  [0x46a0, 'horn_of_plenty east'],
  [0x5721, 'daemon claw'],
  [0x5747, 'raptor tooth'],
]);
add('house', [
  [0x2304, 'mini house'],
  [0x4be7, 'garden shed south'],
  [0x4be9, 'garden shed south'],
]);
add('ink', [[0x2d61, 'inkwell']]);
add('jelly', [
  [0x3b0e, '', '1.0.1.0.0.30.0'], // jellyfish
]);
add('jug', [
  [0x98d, 'jugs of cider'],
  [0x98e, 'jugs of cider'],
  [0x9c8, 'jug of cider'],
  [0x9f0, 'milk'],
  [0xff6, 'glass pitcher'],
  [0x24e2, 'sake'],
]);
add('kettle', [
  [0x2004, '', '0.0.5.0.0.0.0'], // battered bucket
  [0x2068, '', '5.2097216.255.0.0.0.0'], // boiling cauldron addon
  [0x24e6, 'tea set'],
  [0x24e7, 'tea set'],
  [0x9eed, 'incense_off_south'],
]);
add('key', [
  [0x21c, '', '0.16777248.255.0.0.0.0'], // blighted grove key
  [0x2002, '', '0.0.2.0.0.0.0'], // dragon flame key
]);
add('lights', [
  [0x2334, 'christmas wisps e3'],
  [0x2335, 'christmas wisps e4'],
  [0x2336, 'christmas wisps s1'],
  [0x2337, 'christmas wisps s2'],
  [0x2338, 'christmas wisps s3'],
  [0x2339, 'christmas wisps s4'],
  [0x2832, 'windchimes'],
  [0x2833, 'windchimes'],
  [0x49c2, 'dragon lamp off east'],
  [0x9d36, 'gypsylight south'],
]);
add('loaf', [
  [0x98c, 'french bread'],
  [0x103d, 'dough'],
  [0x103f, 'cookie mix'],
  [0x1422, 'beeswax'],
  [0x1426, 'beeswax'],
  [0x3189, '', '1.2049.1.0.0.1.0'], // lard of paroxysmus
]);
add('lute', [
  [0x403b, 'gargoyle musical ins'],
  [0x4c3e, 'cello south'],
]);
add('machine', [
  [0x9966, 'amalgamator'],
  [0x9a48, 'machine sewing south'],
  [0x9a96, 'machine coffee'],
  [0x9aa8, 'machine blacksmith s'],
  [0x9c1a, 'machine woodworking'],
  [0x9c2e, 'machine fletching fr'],
  [0x9cd3, 'moonpoweredmachine s'],
  [0x9d9e, 'cooking_machine'],
]);
add('marbles', [
  [0xe73, 'cannon ball'],
  [0xe74, 'cannon balls'],
  [0x2256, 'small bagball'],
  [0x2257, 'large bagball'],
  [0x2808, 'smoke bomb'],
  [0x41e5, 'cannon grapshot sout'],
  [0x4224, 'cannonballnormal sou'],
  [0x422b, 'cannonball ice south'],
  [0x44c1, 'cannonballfire south'],
  [0xa2bf, 'grape_shot_cannon_ba'],
]);
add('mask', [
  [0x4a8e, 'plague mask south'],
  [0x4a90, 'clown mask south'],
  [0x4a92, 'daemon mask south'],
  [0x4ba7, 'decorative south'],
  [0xa4ef, 'hanging mask south'],
]);
add('mat', [
  [0x4790, 'welcome mat rounded'],
  [0x4c12, 'grass tile south'],
  [0x9c73, 'rugorangetiger east'],
]);
add('mug', [
  [0x995, 'ceramic mug'],
  [0x996, 'ceramic mug'],
  [0xfa7, 'dice and cup'],
  [0x1003, 'spittoon'],
  [0x24e1, 'cups'],
  [0x284b, 'green tea'],
  [0x284c, 'green tea'],
  [0x3bba, '', '0.0.0.0.0.0.0'], // spiked egg nog
]);
add('mushroom', [
  [0xf83, "executioner's cap%"],
  [0x26b7, 'zoogi fungus'],
  [0x3191, '', '1.2049.1.0.0.1.0'], // luminescent fungi
]);
add('musicbox', [
  [0x2afd, '', '0.0.0.0.0.0.0'], // music box
]);
add('orb', [
  [0x23b, "arielle's bauble"],
  [0x2100, 'wisp'],
  [0x2269, 'poison strike'],
  [0x2d87, 'shimmering effusio'],
  [0x2d94, 'corporeal brume'],
  [0x36d2, 'explosion'],
  [0x36fe, 'explosion ball'],
  [0x4007, 'void essence'],
  [0x468a, 'crystalball east'],
  [0x468b, 'crystalballl east'],
  [0x5728, 'void core'],
  [0xa414, 'fireball'],
]);
add('paint', [[0xfc1, 'paints and brush']]);
add('pan', [
  [0x97f, 'frypan'],
  [0x9de, 'dirty frypan'],
]);
add('pawn', [
  [0xe12, 'chessmen'],
  [0xe13, 'chessmen'],
  [0xe14, 'chessmen'],
  [0xfa8, 'chess pieces'],
  [0x3584, 'game piece'],
  [0x3585, 'game piece'],
  [0x3586, 'game piece'],
  [0x3587, 'game piece'],
  [0x3588, 'game piece'],
  [0x3589, 'game piece'],
  [0x358a, 'game piece'],
  [0x358b, 'game piece'],
  [0x358c, 'game piece'],
  [0x358d, 'game piece'],
  [0x358e, 'game piece'],
  [0x358f, 'game piece'],
  [0x3590, 'game piece'],
  [0x3591, 'game piece'],
]);
add('pie', [
  [0x1040, 'pizza%s%'],
  [0x1041, 'baked pie'],
  [0x1042, 'unbaked pie'],
  [0x1083, 'uncooked pizza%s%'],
  [0x4c03, 'pieslice sliced sout'],
  [0x4c05, 'pie sliced south'],
  [0x4c0d, 'pie cooked south'],
]);
add('pipe', [
  [0x2805, 'bamboo flute'],
  [0x4c3c, 'trumpet south'],
  [0xa4e7, 'pet_whistle'],
]);
add('plane', [
  [0x102c, 'moulding planes'],
  [0x1030, 'jointing plane'],
  [0x1032, 'smoothing plane'],
  [0x14e9, 'moulding board'],
]);
add('planet', [
  [0x9cef, 'bronzeglobe frame01'],
  [0xa17c, 'orrery_2_off'],
]);
add('plate', [
  [0x991, 'tray'],
  [0x9d7, 'plate'],
  [0xe78, 'basin'],
  [0x24e8, 'wasabi'],
  [0x24eb, 'wasabi'],
  [0x284d, 'miso'],
  [0x284e, 'miso'],
  [0x284f, 'miso'],
  [0x2850, 'miso'],
]);
add('pool', [
  [0x2f3, 'patch'],
  [0x122a, 'blood'],
  [0x122c, 'blood'],
  [0x122e, 'blood'],
  [0x122f, 'blood smear'],
  [0x1d94, 'blood'],
  [0x2633, 'mound of maggots'],
  [0x3183, '', '1.2049.1.0.0.1.0'], // blight
  [0x3184, '', '1.2049.1.0.0.1.0'], // corruption
  [0x3185, '', '1.2049.1.0.0.1.0'], // scourge
  [0x3186, '', '1.2049.1.0.0.1.0'], // putrefaction
  [0x3187, '', '1.2049.1.0.0.1.0'], // taint
  [0x3188, '', '1.2049.1.0.0.1.0'], // muculent
  [0xa4e5, 'cow_patty'],
]);
add('powder', [
  [0x26b8, 'translocation powd'],
  [0x2db1, 'magical residue'],
  [0x2db2, 'enchanted essence'],
  [0x2db5, 'lichdust'],
  [0x4008, 'crystal granules'],
  [0x4009, 'crystal dust'],
  [0x423a, 'cannon powder south'],
  [0x4c09, 'gold_dust'],
  [0x573b, 'crushed glass'],
  [0x573d, 'powdered iron'],
  [0x5745, 'faery dust'],
  [0xa2be, 'powder_charge'],
  [0xa3e8, 'ethereal_sand'],
]);
add('quad', [
  [0x20d0, 'rat frame'],
  [0x20dd, 'horse frame'],
  [0x20e1, 'polar bear frame'],
  [0x20f6, 'llama'],
  [0x2124, 'horse'],
  [0x259d, 'silver steed'],
  [0x25a0, 'kirin'],
  [0x25ce, 'unicorn'],
  [0x25d0, 'dire wolf'],
  [0x25d3, 'timber wolf'],
  [0x2613, 'plague beast'],
  [0x2615, 'ridgeback'],
  [0x2617, 'skeletal mount'],
  [0x2619, 'swamp dragon'],
  [0x261b, 'plague beast lord'],
  [0x2763, 'bake kitsune'],
  [0x2d83, 'dread horn'],
  [0x2d95, 'chimera'],
  [0x2d96, 'cu sidhe'],
  [0x2d9c, '', '0.0.0.0.284.0.0'], // charger of the fallen
  [0x3ffd, 'ancient hell hound'],
  [0x40bd, 'horse'],
  [0x4214, 'rocking horse south'],
  [0x4289, 'boura'],
  [0x428d, 'dragon wolf'],
  [0x42c0, 'horse'],
  [0x42c1, 'horse'],
  [0x46f8, 'boura south'],
  [0x48e2, 'valanetinesdaypolarb'],
  [0x9e35, 'horse_unicorn_rb_sta'],
  [0x9ed5, 'windrunner_south'],
  [0xa138, 'tiger_undead_mount'],
  [0xa50f, 'cow_south'],
  [0xa554, 'war_boar_mount'],
]);
add('roast', [
  [0x9b8, 'cooked bird%s%'],
  [0x9bb, 'roast pig%s%'],
  [0x1e88, 'skinned goat'],
  [0x1e8b, 'plucked chicken'],
  [0x1e90, 'skinned deer'],
  [0x1e91, 'skinned deer'],
  [0x1e95, 'rabbit on a spit'],
  [0x1e98, 'rabbit on a spit'],
  [0x4988, 'cookedturkeypatter s'],
  [0xa0d8, 'hotdogs_south'],
]);
add('rock', [
  [0xf79, 'blackmoor'],
  [0xf89, 'obsidian'],
  [0xf8b, 'pumice'],
  [0x1884, 'millstone'],
  [0x2232, 'ant hill'],
  [0x24e3, 'zen rock garden'],
  [0x24e4, 'zen rock garden'],
  [0x24e5, 'zen rock garden'],
  [0x318b, '', '1.2049.1.0.0.1.0'], // diseased bark
  [0x318f, '', '1.2049.1.0.0.1.0'], // bark fragment
  [0x4b48, 'geode shard east'],
  [0x4b4b, 'geode whole east'],
  [0x4b4c, 'geode shard south'],
  [0x4b4f, 'geode whole south'],
  [0x572d, 'lava serpent crust'],
  [0xa1ce, 'meteorite_1'],
]);
add('rod', [
  [0x1043, 'rolling pin'],
  [0x1e2b, 'oars'],
  [0x4246, 'cannon ramrod south'],
  [0x4249, 'cannon swab east'],
]);
add('root', [
  [0x2be3, '', '0.2048.1.0.0.1.0'], // fresh ginger
]);
add('rose', [
  [0xeb0, '', '0.278592.0.0.0.0.0'], // rose in a vase
  [0x1730, '', '0.0.0.0.0.0.0'], // arielle petal
  [0x18d9, 'valentinerose dropsp'],
  [0x18da, 'valentinerose dropsp'],
]);
add('sac', [
  [0x23a, 'poisoned sacs'],
  [0x4005, 'toxic venom sac'],
]);
add('saddle', [[0xf38, 'saddle']]);
add('scope', [[0xa12c, 'telescope_south']]);
add('screen', [
  [0x24cb, 'paper screen'],
  [0x24d0, 'paper screen'],
  [0x403a, 'gargoyle floor mirro'],
  [0x469a, 'ruinedpicture east'],
  [0x4c60, 'landscape s 01 south'],
  [0x4c62, 'landscape l 02 south'],
  [0x4c64, 'landscape s 02 south'],
  [0x4c66, 'landscape l 01 south'],
  [0xa3e0, 'anniversary_copper_p'],
  [0xa3e3, 'anniversary_copper_p'],
  [0xa4ad, '', '1.0.255.0.0.0.0'], // holiday wall art3
  [0xa4b3, '', '1.0.255.0.0.0.0'], // holiday wall art1
  [0xa4b7, '', '1.0.255.0.0.0.0'], // holiday wall art2
]);
add('scroll', [
  [0x2af, 'missing_name'],
  [0x14f2, 'ship plans'],
  [0x1f23, '', '0.0.2.0.0.0.0'], // letter of introduction
  [0x2258, 'bulk order deed'],
  [0x2d51, 'arcane circle scrol'],
  [0x3bb6, '', '0.0.0.0.0.0.0'], // a map of the known world
  [0x46ae, 'gardeningscroll sout'],
  [0x46af, 'gardeningscroll east'],
  [0x46b2, 'gardeningscroll02 so'],
  [0x9d3d, 'eodon map'],
  [0xa1e4, 'star map east'],
]);
add('seahorse', [
  [0x3b10, '', '1.0.1.0.0.30.0'], // sea horse fish
  [0x4578, 'seahorse sculpture s'],
]);
add('seed', [[0x5736, 'seed of renewal']]);
add('setting', [
  [0x9a3, 'fork'],
  [0x9c2, 'spoon'],
  [0x9f4, 'fork'],
  [0x9f5, 'fork'],
  [0x9f6, 'knife'],
  [0x9f7, 'knife'],
  [0x9f8, 'spoon'],
  [0x9f9, 'spoon'],
  [0x10e8, 'small wooden spoon'],
]);
add('shell', [
  [0xfc4, 'conch shell'],
  [0xfc7, 'nautilus'],
  [0x3b13, '', '1.0.1.0.0.30.0'], // shell
  [0x5720, 'spider carapace'],
]);
add('shrimp', [
  [0x3b11, '', '1.0.1.0.0.30.0'], // brine shrimp
  [0x3b14, '', '1.0.1.0.0.30.0'], // shrimp
]);
add('shrub', [[0x2378, 'decorative topiary']]);
add('silk', [
  [0x2db8, 'clawslasherveils'],
  [0x9c48, 'foil'],
]);
add('snake', [
  [0x25c2, 'silver serpent'],
  [0x36f4, 'fire snake'],
]);
add('specimen', [
  [0x1c20, 'body'],
  [0x1cdf, 'legs'],
  [0x1cee, 'liver'],
  [0x1cef, 'entrails'],
  [0x1cf0, 'brain'],
  [0x1d1a, 'body'],
  [0x1d9f, 'torso'],
  [0x1da0, 'head'],
  [0x1da1, 'left arm'],
  [0x1da2, 'right arm'],
  [0x1da3, 'left leg'],
  [0x1da4, 'right leg'],
  [0x1f1f, 'head'],
  [0x2db9, 'raw rotworm meat'],
  [0x312d, 'severed elf ears'],
  [0x312e, 'severed elf ears'],
  [0x3130, '', '1.2048.1.0.0.1.0'], // severed human ears
  [0x318c, '', '1.2049.1.0.0.1.0'], // grizzled bones
  [0x5727, 'vile tentacles'],
  [0x5731, 'undying flesh'],
  [0x5746, 'slith tongue'],
]);
add('spectre', [
  [0x20e8, 'slime frame'],
  [0x20fa, 'reaper'],
  [0x2614, 'quagmire'],
  [0x2623, 'devourer of souls'],
  [0x2d8a, 'changeling'],
  [0x428e, 'elemental lava'],
  [0xa2d8, 'lava_elemental_statu'],
]);
add('standard', [
  [0x428, 'gruesome standard'],
  [0x98f, '', '0.0.0.0.0.0.0'], // vvv council of mages banner
  [0x2d70, 'small elven tapestr'],
  [0xa130, 'holliday_sign_south_'],
]);
add('star', [[0x27ac, 'shuriken']]);
add('sushi', [
  [0x283e, 'tray of sushi'],
  [0x2840, 'tray of sushi'],
]);
add('sweet', [
  [0x468c, 'jellybeans east'],
  [0x469d, 'taffy east'],
  [0x469e, 'wrappedcandy east'],
  [0x9a25, 'coffee pod02 south'],
]);
add('switch', [
  [0x108e, 'lever'],
  [0x108f, 'switch'],
  [0x1092, 'switch'],
  [0x2f5c, '', '1.18432.1.0.0.5.0'], // enchanted switch
  [0x2f5f, '', '1.2048.1.0.0.5.0'], // switch item
  [0x2f61, '', '1.18432.1.0.0.5.0'], // runed switch
]);
add('target', [
  [0x1e2e, 'dartboard'],
  [0x46fe, 'shipswheel mounted s'],
  [0x9bc6, 'sundial'],
  [0xa469, 'broken_shield_off_ea'],
]);
add('timer', [
  [0x1810, 'hourglass'],
  [0x1811, 'hourglass'],
  [0xa339, 'hourglass_marble_tab'],
]);
add('token', [[0x4bc6, 'pokerchips south']]);
add('tool', [
  [0x1026, 'chisels'],
  [0x1027, 'chisels'],
  [0x10e4, 'draw knife'],
  [0x10e5, 'froe'],
  [0x10e6, 'inshave'],
  [0x10e7, 'scorp'],
  [0x12b3, 'mallet and chisel'],
  [0x32f8, '', '0.0.0.0.0.0.0'], // armor engraving tool
  [0x9e7e, 'granite_hammer_east'],
  [0x9e87, 'branding_iron_south'],
  [0xa20a, 'embroidery tool'],
]);
add('totem', [
  [0x9955, 'spike head yvette so'],
  [0xa276, 'mondo totum pole_on'],
]);
add('vase', [
  [0x4042, 'gargoyle vase (south'],
  [0x9bc7, 'anniversary vase'],
  [0x9bc8, 'anniversary vase'],
  [0x9bca, 'anniversary vase b'],
]);
add('vials', [
  [0xe24, 'empty vial%s%'],
  [0x1829, 'flask stand'],
  [0x1849, 'heating stand'],
  [0x185b, 'empty vials'],
  [0x185d, 'full vials'],
]);
add('wafer', [
  [0x21b, '', '1.16384.2.0.0.0.0'], // treat for drithen
  [0x160c, 'plate of cookies'],
  [0x2be1, '', '0.18432.1.0.0.1.0'], // gingerbread cookie
  [0x2be2, '', '0.18432.1.0.0.1.0'], // ginger bread cookie
  [0x2fd6, '', '1.2048.1.0.0.0.0'], // parrot wafer
]);
add('web', [
  [0xee3, 'spiderweb'],
  [0xee4, 'spiderweb'],
  [0xee5, 'spiderweb'],
  [0xee6, 'spiderweb'],
  [0x10d2, 'small web'],
  [0x10d3, 'small web'],
  [0x10d7, 'small web'],
]);
add('wreath', [
  [0x232d, 'wreath'],
  [0x232e, 'snowflake'],
  [0x232f, 'snowflake'],
  [0xa12e, 'christmas wreath eas'],
]);
add('yarn', [
  [0x2db, '', '1.2049.1.0.0.1.0'], // blighted cotton
  [0xdf6, 'knitting'],
  [0xe1d, 'ball%s% of yarn'],
  [0xe1e, 'ball%s% of yarn'],
  [0xe1f, 'ball%s% of yarn'],
  [0x1420, 'roll%s% of string'],
  [0x1421, 'roll%s% of string'],
  [0x2001, '', '0.0.2.0.0.0.0'], // lissiths silk
  [0x4cdb, 'threads'],
]);

// Server-created decorations and rewards share art with the map. Route only
// matching serial-bearing items through this list, leaving static props alone.
const scripted = (profile, rows) => add(profile, rows, true);
scripted('district', [[0x2d4a, 'decorative acorn']]);
scripted('burger', [[0xa0da, 'hamburgers']]);
scripted('beekeeper', [[0xc44, 'beekeeper']]);
scripted('bird', [
  [0x205d, 'cursor'],
  [0x205e, 'cursor'],
]);
scripted('blacktile', [[0x490, 'blacktile']]);
scripted('district', [
  [0x2f1, 'patch'],
  [0x2f2, 'patch'],
  [0x37a, 'dagges'],
  [0x37d, 'dagges'],
  [0x41f, 'gruesome standard'],
  [0x420, 'gruesome standard'],
  [0x433, 'curtain rod'],
  [0x434, 'curtain rod'],
  [0x8cc, 'edging'],
  [0x8cd, 'edging'],
  [0x8ce, 'edging'],
  [0x91b, 'bees'],
  [0x970, 'stew'],
  [0x971, 'stew'],
  [0x977, 'slab%s% of bacon'],
  [0x992, 'tray'],
  [0x997, 'ceramic mug'],
  [0x9a4, 'fork'],
  [0x9a5, 'knife'],
  [0x9a6, 'knife'],
  [0x9a7, 'glass pitcher'],
  [0x9bd, 'silverware'],
  [0x9be, 'silverware'],
  [0x9c3, 'spoon'],
  [0x9ca, 'ceramic mug'],
  [0x9d4, 'silverware'],
  [0x9d5, 'silverware'],
  [0x9e2, 'frypan'],
  [0xafa, ''],
  [0xc31, 'sheets'],
  [0xc32, 'sheets'],
  [0xc33, 'sheets'],
  [0xc34, 'sheets'],
  [0xc35, 'sheets'],
  [0xc36, 'sheets'],
  [0xc41, 'dried herbs'],
  [0xdf7, 'knitting'],
  [0xe8b, 'cannon'],
  [0xe8c, 'cannon'],
  [0xe8d, 'cannon'],
  [0xe8e, 'cannon'],
  [0xe94, 'cannon'],
  [0xe95, 'cannon'],
  [0xe96, 'cannon'],
  [0xf37, 'saddle'],
  [0xf40, 'arrows'],
  [0xf41, 'arrows'],
  [0xf67, 'easel'],
  [0xfa4, 'checkers'],
  [0xfa5, 'checkers'],
  [0xfad, 'backgammon game'],
  [0xff7, 'glass pitcher'],
  [0xfff, 'pewter mug'],
  [0x1000, 'pewter mug'],
  [0x1001, 'pewter mug'],
  [0x1002, 'pewter mug'],
  [0x102d, 'moulding planes'],
  [0x102f, 'nails'],
  [0x1031, 'jointing plane'],
  [0x1033, 'smoothing plane'],
  [0x1095, 'lever'],
  [0x112b, 'fitting'],
  [0x112f, 'fitting'],
  [0x1153, 'magical sparkles'],
  [0x1154, 'magical sparkles'],
  [0x1156, 'magical sparkles'],
  [0x11b1, 'floor saw'],
  [0x1245, 'guillotine'],
  [0x124b, 'iron maiden'],
  [0x126b, 'block'],
  [0x126c, 'block'],
  [0x126d, 'block'],
  [0x126e, 'block'],
  [0x126f, 'block'],
  [0x1270, 'block'],
  [0x1271, 'block'],
  [0x1272, 'block'],
  [0x1273, 'block'],
  [0x1274, 'block'],
  [0x1275, 'block'],
  [0x1276, 'block'],
  [0x1277, 'block'],
  [0x1278, 'block'],
  [0x1279, 'block'],
  [0x127a, 'block'],
  [0x127b, 'block'],
  [0x127c, 'block'],
  [0x12e2, 'curtain sash'],
  [0x1370, 'brush'],
  [0x1371, 'brush'],
  [0x1372, 'brush'],
  [0x1373, 'brush'],
  [0x14e3, 'chaos'],
  [0x14e4, 'chaos'],
  [0x14e5, 'chaos'],
  [0x14e6, 'chaos'],
  [0x14ea, 'moulding board'],
  [0x14fb, 'lockpick%s%'],
  [0x14fe, 'lockpicks'],
  [0x1500, 'plough'],
  [0x1501, 'plough'],
  [0x1502, 'plough'],
  [0x1503, 'plough'],
  [0x1505, 'harrow'],
  [0x1507, 'harrow'],
  [0x1536, 'gold belt'],
  [0x1720, 'banana%s%'],
  [0x1813, 'hourglass'],
  [0x184a, 'heating stand'],
  [0x184c, 'heating stand'],
  [0x184e, 'heating stand'],
  [0x1851, 'scales'],
  [0x185c, 'empty vials'],
  [0x185e, 'full vials'],
  [0x1865, 'dishing stump'],
  [0x1871, 'beef carcass'],
  [0x1872, 'beef carcass'],
  [0x1873, 'sheep carcass'],
  [0x188a, 'millstones'],
  [0x1920, 'flour mill'],
  [0x1926, 'flour mill'],
  [0x192c, 'flour mill'],
  [0x1ad3, 'donuts'],
  [0x1cdd, 'arm'],
  [0x1cde, 'body'],
  [0x1ce0, 'torso'],
  [0x1ce1, 'head'],
  [0x1ce2, 'leg'],
  [0x1ce3, 'body part'],
  [0x1ce5, 'arm'],
  [0x1ce7, 'legs'],
  [0x1ce8, 'torso'],
  [0x1ce9, 'head'],
  [0x1cea, 'body part'],
  [0x1ceb, 'legs'],
  [0x1ced, 'heart'],
  [0x1e16, 'raw fish'],
  [0x1e18, 'raw fish'],
  [0x1e1b, 'fish heads'],
  [0x1e2f, 'dartboard'],
  [0x1e33, 'dartboard w/knives'],
  [0x1e5d, 'ankh of sacrifice'],
  [0x1e84, 'bird'],
  [0x1e87, 'chicken'],
  [0x1e89, 'skinned goat'],
  [0x1e8c, "pig's feet"],
  [0x1e8d, "pig's feet"],
  [0x1e8e, "pig's head"],
  [0x1e8f, "pig's head"],
  [0x1e9b, 'hook'],
  [0x1e9c, 'pullies'],
  [0x1ec0, 'pickpocket dip'],
  [0x1ed3, 'target'],
  [0x1ed6, 'target'],
  [0x1f11, 'morning glory'],
  [0x1f7d, 'glass of cider'],
  [0x1f83, 'glass'],
  [0x1f89, 'glass of milk'],
  [0x1f8f, 'glass of wine'],
  [0x1f91, 'glass of water'],
  [0x1f93, 'glass of water'],
  [0x1fa3, 'wave'],
  [0x1fbc, 'wave'],
  [0x20d2, 'corpser frame'],
  [0x24e9, 'wasabi'],
  [0x3423, 'rock'],
  [0x3426, 'rock'],
  [0x3427, 'rock'],
  [0x3429, 'rock'],
  [0x34ac, 'rock'],
  [0x3660, ''],
  [0x3e93, 'hatch'],
  [0x3e9a, 'prow'],
  [0x3ebc, 'rudder'],
]);
scripted('figure', [
  [0x2079, 'cursor'],
  [0x20e0, 'orc frame'],
  [0x3e50, 'tiller man'],
]);
scripted('fizzle', [[0x3735, 'fizzle']]);
scripted('hazard', [
  [0x1130, 'dart trap'],
  [0x11c5, 'crumbling floor'],
]);
scripted('memorial', [
  [0x1185, 'memorial to gwenno'],
  [0x1186, 'memorial to gwenno'],
  [0x1187, 'memorial to gwenno'],
  [0x1188, 'memorial to gwenno'],
  [0x1189, 'memorial to gwenno'],
]);
scripted('pool', [
  [0x122b, 'blood'],
  [0x122d, 'blood'],
  [0x1cd9, 'blood'],
  [0x1d12, 'blood'],
]);
scripted('quad', [
  [0x205f, 'cursor'],
  [0x2061, 'cursor lltap02_lgt.'],
]);
scripted('roast', [[0x9bc, 'roast pig%s%']]);
scripted('scroll', [
  [0x2d57, 'summon fey scroll'],
  [0x2d58, 'summon fiend scroll'],
  [0x2d9e, 'nether bolt'],
  [0x2d9f, 'healing stone'],
  [0x2da0, 'purge magic'],
  [0x2da1, 'enchant'],
  [0x2da2, 'sleep'],
  [0x2da3, 'eagle strike'],
  [0x2da4, 'animated weapon'],
  [0x2da5, 'stone form'],
  [0x2da6, 'spell trigger'],
  [0x2da7, 'mass sleep'],
  [0x2da8, 'cleansing winds'],
  [0x2da9, 'bombard'],
]);
scripted('sigil', [[0x1519, '', '0.0.0.0.0.0.0']]);
scripted('web', [
  [0x10d4, 'small web'],
  [0x10d5, 'small web'],
  [0x10d6, 'small web'],
]);
