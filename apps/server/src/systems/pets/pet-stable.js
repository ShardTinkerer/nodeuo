// Pet stable — 30-day rental for tamed creatures. Mirrors ServUO
// `Scripts/Mobiles/AI/AnimalTrainer.cs` stable mechanic.
//
// API:
//   stable.deposit(stableMob, master, pet)  // remove from world, store
//   stable.withdraw(stableMob, master, slot)// recall a stabled pet
//   stable.list(master)                     // who's stabled?
//
// Manual and logout boarding share the persisted `master.stabled` array.
// The caller handles removal, AI bindings and client notifications.

const SLOTS_DEFAULT = 5;
const MAX_AGE = 30 * 86_400_000;

function entries(master) {
  master.stabled ??= master._stable ?? [];
  // Keep the legacy in-memory API pointing at the same slots. Only
  // "stabled" is part of the persisted character schema.
  master._stable = master.stabled;
  return master.stabled;
}

function changed(master) {
  master._world?.markEntityProperties?.(master, 'mobile');
}

export const stable = {
  /** @param {{slots?:number}} cfg */
  deposit(stableMob, master, pet, _cfg = {}) {
    if (!pet || pet.controlMaster !== master.serial) {
      return { ok: false, reason: 'not-yours' };
    }
    if (pet.summoned || pet.summonedUntil || pet.summonedBy || pet.ghost || pet.hp <= 0) {
      return { ok: false, reason: 'not-stableable' };
    }
    // destroyMobile cascades to every contained item. Keep loaded animals
    // in the world, including during automatic boarding on logout.
    if (pet._world?._childrenByParent?.get(pet.serial)?.size) {
      return { ok: false, reason: 'carrying-items' };
    }
    const slots = entries(master);
    if (slots.length >= (_cfg.slots ?? master.stableSlots ?? SLOTS_DEFAULT)) {
      return { ok: false, reason: 'no-slots' };
    }
    // BH #10 #8 — drop the stored `slot` field. Splice reindexes the
    // array but the persisted slot value would lie, causing UI / save
    // round-trip mismatches. Use the array index everywhere.
    const snapshot = {
      serial: pet.serial, kind: pet.kind, definitionId: pet.definitionId,
      name: pet.name, body: pet.bodyId ?? pet.body, hue: pet.hue,
      str: pet.str, dex: pet.dex, int: pet.int, map: pet.map, notoriety: pet.notoriety,
      controlMaster: master.serial, controlled: true, controlSlots: pet.controlSlots,
      _followerCost: pet._followerCost ?? pet.controlSlots ?? 1,
      hp: pet.hp, hpMax: pet.hpMax, mana: pet.mana, manaMax: pet.manaMax,
      stam: pet.stam, stamMax: pet.stamMax,
      hunger: pet.hunger, loyalty: pet.loyalty,
      bonded: pet.bonded ?? false, tameSince: pet.tameSince,
      lineage: pet.lineage, nextBreedingAt: pet.nextBreedingAt,
      skills: pet.skills, armor: pet.armor, resists: pet.resists, attackInterval: pet.attackInterval,
      petXp: pet.petXp, petLevel: pet.petLevel,
      _origPetHpMax: pet._origPetHpMax, _origPetStr: pet._origPetStr,
      petTrainingAbilities: pet.petTrainingAbilities, _petTrainingBaseline: pet._petTrainingBaseline,
      _petBonusDamage: pet._petBonusDamage, _petCaster: pet._petCaster,
      _petFireBreath: pet._petFireBreath, _petPoisonAttack: pet._petPoisonAttack,
      stabledAt: Date.now(),
    };
    slots.push(snapshot);
    changed(master);
    const slot = slots.length - 1;
    // Mark the mob as stabled — caller broadcasts removeEntity.
    pet._stabled = true;
    return { ok: true, slot };
  },

  withdraw(_stableMob, master, slot) {
    const slots = entries(master);
    if (!slots[slot]) {
      return { ok: false, reason: 'empty-slot' };
    }
    const snap = slots.splice(slot, 1)[0];
    changed(master);
    // 30-day expiry — past that, return value is "lost" (ServUO releases pets).
    if (snap.stabledAt != null && Date.now() - snap.stabledAt >= MAX_AGE) {
      return { ok: false, reason: 'lost', snapshot: snap };
    }
    return { ok: true, snapshot: snap };
  },

  list(master) {
    return [...entries(master)];
  },

  /** Sweep expired pets (caller decides what to do with `lost` returns). */
  sweepExpired(master) {
    const slots = entries(master);
    const now = Date.now();
    const lost = [];
    for (let i = slots.length - 1; i >= 0; i--) {
      const snap = slots[i];
      if (snap.stabledAt != null && now - snap.stabledAt >= MAX_AGE) lost.unshift(...slots.splice(i, 1));
    }
    if (lost.length) changed(master);
    return lost;
  },
};
