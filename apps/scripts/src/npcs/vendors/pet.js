import { approach, distance, eligible, face, inReach, visible } from '../ai/_pursuit.js';
import { mobileBySerial } from '../../_entities.js';
import { releasePet } from '../../_mobiles.js';
// Pet AI behavior — drives a creature whose `controlMaster` points at a
// player. Mirrors ServUO's `BaseCreature.AIType_Animal` plus the BaseAI
// command states (Follow / Stay / Attack / Guard) collapsed into one
// state machine because we don't have separate AI subclasses.
//
// State stored in the binding: `{ command, targetSerial, nextStepAt,
// nextAttackAt, fleeUntil }`. Players issue commands via the [pet
// command (typed in chat) which mutates this state. The behaviour is
// otherwise reactive: it reads `mob.controlMaster` each tick, paths to
// the master when in 'follow', stands still when in 'stay', closes
// to and attacks when in 'attack', and watches for aggressors when
// in 'guard'.
//
const FOLLOW_RANGE = 6;
const DEFENCE_RANGE = 12;
const DEFENCE_MS = 8_000;

function validTarget(api, mob, master, target) {
  return target && target !== master && target !== mob && target.controlMaster !== master.serial &&
    target.summonedBy !== master.serial && !target.mounted &&
    distance(mob, target) <= 18 && eligible(api, mob, target) && visible(api, mob, target);
}

function strike(api, ctx, pet, state, target) {
  if (!inReach(pet, target)) {
    approach(api, ctx, pet, state, target, 350);
    return;
  }
  if (ctx.now < state.nextAttackAt) return;
  const cfg = api.monsters?.get?.(pet.kind);
  state.nextAttackAt = ctx.now + (pet.attackInterval ?? cfg?.attackInterval ?? 1800);
  face(ctx, pet, target);
  api.combat.animate?.(ctx.world, pet, 0x04);
  if (api.combat.rollHit
    ? !api.combat.rollHit(ctx.world, pet, target)
    : api.combat.hitChance && Math.random() >= api.combat.hitChance(pet, target)) return;
  let amount = api.combat.rollDamage(pet, target, undefined, cfg) + (pet._petBonusDamage | 0);
  if (pet._petFireBreath && Math.random() < 0.12) amount += Math.max(5, Math.floor((pet.str | 0) / 20));
  // Go through the same protection, attribution, XP and death path as other attacks.
  const applied = api.combat.damage(ctx.world, target, amount, pet);
  if (target.hp <= 0 || target.ghost) {
    state.targetSerial = 0;
    state.route = null;
  } else if (applied > 0 && pet._petPoisonAttack && Math.random() < 0.18) {
    api.poison?.applyPoison?.(target, 1, pet);
  }
}

export default function (api) {
  api.ai.registerBehavior({
    name: 'pet',
    initState() {
      return {
        // BUGFIX #49 (PHASE CG): pet command state used to live ONLY in
        // the per-binding state — but bindings are runtime-only, never
        // serialised. Every server restart blindly reset every pet
        // back to 'follow' even if the player had ordered them to
        // 'stay' or 'guard'. We now read `mob.petCommand` (persisted
        // via MOBILE_EXT_KEYS in persistence.js) as the source of
        // truth, with state.command kept as a transient mirror.
        command: 'follow',
        targetSerial: 0,
        nextStepAt: 0,
        nextAttackAt: 0,
        route: null,
      };
    },
    tick(ctx, mob, state) {
      if (mob.ghost || mob.hp <= 0) {
        if (mob._heardSpeech?.length) mob._heardSpeech.length = 0;
        // A spirit can follow its owner to a healer, but cannot fight,
        // guard or accept orders, even if an attacker wakes its binding.
        state.targetSerial = 0;
        const owner = mob.bonded && mob.ghost && mobileBySerial(ctx.world, mob.controlMaster);
        if (owner?.client && mob.map === owner.map
            && (mob.nodeUOWorldLayer ?? 'base') === (owner.nodeUOWorldLayer ?? 'base')) {
          approach(api, ctx, mob, state, owner, 300);
        }
        return;
      }
      // PHASE CG: sync command from persisted field if present. Mutators
      // (the [pet command + speech parser) write `mob.petCommand` so
      // both old and new instances see the same intent across restart.
      if (mob.petCommand && mob.petCommand !== state.command) {
        state.command = mob.petCommand;
      }
      // PHASE CG: drain _heardSpeech for "all <verb>" commands from the
      // master. Other speakers' chatter is filtered by the speech-push
      // gate in handlers.js (we set _speechKeywords = ['all'] when the
      // pet is bound), so this loop only sees relevant utterances.
      const queue = mob._heardSpeech;
      if (Array.isArray(queue) && queue.length > 0) {
        while (queue.length > 0) {
          const entry = queue.shift();
          if (!entry?.text || !entry.speaker) continue;
          // Only the master's speech triggers commands.
          if ((entry.speaker.serial >>> 0) !== (mob.controlMaster >>> 0)) continue;
          const lc = String(entry.text).toLowerCase().trim();
          if (!lc.startsWith('all ')) continue;
          const verb = lc.slice(4).split(/\s+/)[0];
          if (verb === 'follow' || verb === 'come') {
            mob.petCommand = state.command = 'follow';
            state.targetSerial = 0;
          } else if (verb === 'stay' || verb === 'wait' || verb === 'stop') {
            mob.petCommand = state.command = 'stay';
            state.targetSerial = 0;
          } else if (verb === 'guard') {
            mob.petCommand = state.command = 'guard';
            state.targetSerial = 0;
          } else if (verb === 'kill' || verb === 'attack') {
            // "all kill" needs a target — pet attacks the master's
            // last attacked mobile (combatant) if no explicit one.
            mob.petCommand = state.command = 'attack';
            const combatant = (entry.speaker.combatant ?? entry.speaker.client?.combatant) | 0;
            state.targetSerial = combatant >>> 0;
          } else if (verb === 'release') {
            // Speech-driven release — same effect as `[pet release`.
            // BH #13 B9 — also drop from _pets reverse index so hunger
            // tick stops naming the ex-master in "your pet is starving"
            // messages.
            releasePet(api, mob, entry.speaker);
            ctx.broadcastSpeech?.(mob, '*looks at you and wanders off*', 0x35);
            return;
          } else {
            continue;            // unknown verb — keep scanning
          }
          ctx.broadcastSpeech?.(mob, '*nods*', 0x35);
          break;
        }
      }

      const master = mob.controlMaster
        ? mobileBySerial({ world: ctx.world }, mob.controlMaster >>> 0)
        : null;

      if (!master) {
        // Master gone (logged out forever / deleted). Fall back to
        // wandering in place — caller can re-bind via [tame.
        return;
      }
      // BUGFIX #5 (PHASE AJ): when the master logs out we keep their
      // mobile in `world.mobiles` so the next login rebinds the same
      // character — but `master.client === null`. Without this guard,
      // the pet kept following the offline master's last position
      // (path-finding to a ghost), draining CPU and confusing
      // bystanders. While the master is offline, the pet idles in
      // place; on master login the pet resumes follow on the next
      // tick (master.client becomes non-null).
      if (!master.client) {
        return;
      }

      // A stay order also suppresses attacks injected by a damage wake-up.
      if (state.command === 'stay' || master.map !== mob.map ||
        (master.nodeUOWorldLayer ?? 'base') !== (mob.nodeUOWorldLayer ?? 'base')) {
        state.targetSerial = 0;
        state.route = null;
        return;
      }

      // Guard only responds to actual aggression. The old notoriety scan
      // selected unrelated passers-by and missed innocent-looking attackers.
      const following = state.command === 'follow';
      // The construct mirrors the live attack cursor while following. An
      // explicit stay, guard or attack order takes precedence over assist.
      const assist = following && mob.summoned && mob.kind === 'arcane-construct';
      const selected = assist ? master.client.combatant : following ? 0 : state.targetSerial;
      let target = selected ? mobileBySerial(ctx.world, selected) : null;
      if (!validTarget(api, mob, master, target)) target = null;
      if (!target && master._lastDamageBy && ctx.now - master._lastDamageAt < DEFENCE_MS) {
        const foe = mobileBySerial(ctx.world, master._lastDamageBy);
        if (foe && distance(mob, foe) <= DEFENCE_RANGE && validTarget(api, mob, master, foe)) target = foe;
      }
      if (state.targetSerial !== (target?.serial ?? 0)) state.route = null;
      state.targetSerial = target?.serial ?? 0;
      if (target) {
        strike(api, ctx, mob, state, target);
        return;
      }
      if (distance(mob, master) > FOLLOW_RANGE) approach(api, ctx, mob, state, master);
    },
  });

  return () => { api.ai.unregisterBehavior?.('pet'); };
}
