// [door <kind> [facing] [key] spawns a runtime door. Both the graphic
// and its position are sent using normal world item updates.

import {
  getAclLevel, bumpVisit,
  ACL_FRIEND, ACL_OWNER,
} from '../../items/behaviors/house-acl.js';
import { childrenOf, findBackpack } from '../../_inventory.js';
import { doorPieceFor, doorThreshold, positionDoor, ELVEN, MOON } from '../../_door-motion.js';
import { allItems, nearbyClients, sendToClientsNear } from '../../_spatial.js';
import { itemBySerial } from '../../_entities.js';
import { createItem } from '../../_items.js';
// A classic family has eight pairs, not four. Rotating a doorway
// by 90 degrees advances by eight graphics. Elven art is split across
// two ranges. Its four graphics are listed explicitly in facing order.
const DOOR_FACINGS = { south: 0, east: 1, south2: 2, east2: 3 };
const DOOR_KINDS = {
  wood:        { baseId: 0x06B5, name: 'wooden door' },
  darkwood:    { baseId: 0x06A5, name: 'dark wooden door' },
  iron:        { baseId: 0x0675, name: 'iron door' },
  metalshort:  { baseId: 0x06C5, name: 'metal door' },
  bar:         { baseId: 0x1FED, name: 'bar door' },
  stone:       { baseId: 0x0324, name: 'stone door' },
  strongwood:  { baseId: 0x06E5, name: 'strong wooden door' },
  gate:        { baseId: 0x0824, name: 'iron gate' },
  lightgate:   { baseId: 0x0839, name: 'light wooden gate' },
  rattan:      { baseId: 0x0695, name: 'rattan door' },
  elven:       { closed: ELVEN, name: 'elven door' },
  elvensecret: { closed: MOON, name: 'elven secret door', secret: true },
  medstone:    { baseId: 0x0354, name: 'medium stone door' },
  portcullis:  { closed: [0x06F5, 0x06F6, 0x06F5, 0x06F6], name: 'portcullis', portcullis: true },
};

const AUTO_CLOSE_MS = 30_000;

export default function register(api) {
  if (!api.commands || !api.protocol || !api.items) return () => {};
  const doorPiece = (id) => doorPieceFor(api,id);

  const scopedApi = (world) => ({
    ...api,
    world: world ?? api.world,
    game: world?._scriptGame ?? api.game,
    query: world?._scriptQuery ?? api.query,
  });

  api.commands.register({
    name: 'door',
    help: '[door <' + Object.keys(DOOR_KINDS).join('|') + '> [south|east|south2|east2] [key] — spawn at feet.',
    access: 'Admin',
    run(ctx) {
      const kind = String(ctx.args[0] ?? 'wood').toLowerCase();
      const cfg = DOOR_KINDS[kind];
      if (!Object.hasOwn(DOOR_KINDS, kind)) {
        ctx.state.sendSystemMessage(`Unknown door. Try: ${Object.keys(DOOR_KINDS).join(', ')}`);
        return;
      }
      // PHASE BF: facing — explicit 2nd arg, else auto-detect. Auto rule:
      // if the east neighbour tile has a closed-door / wall static, the
      // door faces SOUTH (door panel is the southern edge). Mirror for
      // the south neighbour. Default 'south' covers freestanding doors.
      const wantedFacing = String(ctx.args[1] ?? '').toLowerCase();
      let facing;
      if (Object.hasOwn(DOOR_FACINGS, wantedFacing)) {
        facing = wantedFacing;
      } else {
        facing = autoDetectFacing(api, ctx.sender) ?? 'south';
      }
      const index = DOOR_FACINGS[facing];
      const closedId = cfg.closed?.[index] ?? cfg.baseId + [0,8,2,10][index];
      const openId = cfg.portcullis ? closedId : closedId + 1;
      const mob = ctx.sender;
      // Optional 3rd arg: lock keyId (any number). Locked doors can't be
      // opened without `[key <keyId>` in inventory; matches ServUO
      // `BaseDoor.KeyValue` semantics.
      const keyArg = ctx.args[2];
      const keyId = keyArg ? Number(keyArg) | 0 : 0;
      const item = createItem(api, api.world, {
        itemId: closedId,
        x: mob.x, y: mob.y, z: mob.z, map: mob.map ?? 1,
        name: cfg.name, movable: false,
      });
      item.door = {
        closedId, openId, isOpen: false, facing,
        secret: !!cfg.secret,                 // hide art until detected
        portcullis: !!cfg.portcullis,         // no auto-close
        keyId: keyId,                          // 0 = unlocked
        locked: keyId !== 0,
      };
      // Broadcast spawn so existing clients see the door without a relog.
      const wi = api.protocol.worldItemSA?.({
        serial: item.serial, itemId: item.itemId, hue: item.hue,
        amount: 1, x: item.x, y: item.y, z: item.z, flags: 0x00,
      });
      // BUGFIX #22 (PHASE BF): the previous version broadcast `worldItemSA`
      // to EVERY connected client globally — 100 players in different
      // cities each got a packet for every door spawn / toggle / auto-
      // close. Filter to clients within 18-tile UO update range on the
      // same facet. (Same range visibility.nearbyClients uses.)
      if (wi) sendToClientsNear(api, item, wi);
      ctx.state.sendSystemMessage(`A ${cfg.name} appears.`);
    },
  });

  // PHASE LA / BUGFIX #140: register a pre-template useItem hook
  // instead of `api.templates.useItem = wrapper` (read-only ES module
  // export, threw at script init). The hook chain in templates.js
  // short-circuits on the first truthy return.
  // Auto-bind door behavior to any item whose graphic shows up in
  // housedata.doors (37 categories × 8 pieces = 296 graphics). Players
  // who double-click a static door from the map block get the same
  // open/close swap without us hand-curating a graphic table.
  const autoBindDoor = (item) => {
    if (item.door) return item.door;
    const id = item.itemId;
    if ((id === 0x6f5 || id === 0x6f6) && item.script === 'door') {
      item.door = {closedId:id, openId:id, isOpen:false, portcullis:true};
      return item.door;
    }
    let info = doorPiece(id);
    let isOpenInitially = false;
    if (!info) {
      info = doorPiece(id - 1);
      if (!info && item.script !== 'door') return null;
      isOpenInitially = info ? true : (id & 1) === 1;
    }
    const closedId = id - Number(isOpenInitially);
    const openId = closedId + 1;
    item.door = {
      closedId, openId, isOpen: isOpenInitially,
      // pieceIdx range 0..7, two slots per facing (hinge L / hinge R).
      facing: info ? ['north','south','east','west'][(info.pieceIdx >> 1) & 3] : null,
    };
    return item.door;
  };

  /** Find the door physically paired with `item` — the second leaf of
   *  a double-door entrance. ServUO uses an explicit `Link` reference
   *  per `BaseDoor.cs`; our doorgen + autoBind don't set one, so we
   *  derive it: a partner is the closest other door on an adjacent
   *  tile (±1 in x or y) with the same facing + map + z. Returns null
   *  if no partner (single-leaf door).
   *
   *  Uses `world.sectors.itemSerialsNear` so the scan is bounded by
   *  the 3×3 sector neighbourhood around the door's tile (worst case
   *  ~64 items) instead of walking all `world.items` (~113k after
   *  `[createworld`) — without this, every door click stalled the main
   *  thread for tens of ms and rapid clicks dropped FPS into the
   *  single digits. */
  const findDoorPartner = (world, item) => {
    if (!item?.door?.facing) return null;
    // ServUO `BaseDoor.Link` is set once at house deploy and dereffed
    // forever after. We approximate by pinning `door.linkSerial` to
    // the partner found on the first scan. Future clicks check the
    // pinned ref first and only fall through to the sector scan if
    // the partner despawned — pins the pair so adjacent shops with
    // same-facing doors do not shuffle on every interaction or jump to the
    // wrong side.
    const pinned = item.door.linkSerial
      ? itemBySerial({ world }, item.door.linkSerial)
      : null;
    const { x: lookOriginX, y: lookOriginY, z: lookZ } = doorThreshold(api, item);
    if (pinned && pinned !== item && !pinned.parent && pinned.map === item.map &&
        (pinned.door || pinned.script === 'door')) {
      const { x, y, z } = doorThreshold(api, pinned);
      if (Math.abs(z - lookZ) <= 1 && Math.abs(x - lookOriginX) + Math.abs(y - lookOriginY) === 1) return pinned;
    }
    // Sector neighbourhood query — bounded by 3 tiles around the door.
    // Falls back to a full walk when sectors aren't indexed (test
    // fixtures, pre-build setups).
      const candidates = world.sectors?.itemSerialsNear
        ? Array.from(world.sectors.itemSerialsNear(item.map | 0, lookOriginX, lookOriginY, 3))
          .map((s) => itemBySerial({ world }, s))
          .filter(Boolean)
        : Array.from(allItems(scopedApi(world)));
    // Mirror-pair fingerprints. A canonical UO double-door is two
    // adjacent leaves with COMPLEMENTARY hinge styles at the same
    // facing axis. Per housedata pieces[]:
    //   pieces[0] WestCCW + pieces[1] EastCW   → north-facing pair
    //   pieces[2] WestCW  + pieces[3] EastCCW  → south-facing pair
    //   pieces[4] SouthCW + pieces[5] NorthCCW → east-facing pair
    //   pieces[6] SouthCCW + pieces[7] NorthCW → west-facing pair
    // The facing STRING differs between the two leaves (WestCW vs
    // EastCCW), so the previous `partnerFacing === item.door.facing`
    // check rejected every legitimate double door, forcing each leaf to be
    // clicked separately. The fix pairs
    // by housedata pieceIdx parity instead — leaves whose pieceIdx
    // ^ 1 == partner's pieceIdx form a mirror.
    const ourInfo = doorPiece(item.door.closedId);
    const ourPiece = ourInfo?.pieceIdx;
    for (const it of candidates) {
      if (it === item || it.parent) continue;
      if (it.script !== 'door' && !it.door) continue;
      if (it.map !== item.map) continue;
      const { x: itX, y: itY, z: itZ } = doorThreshold(api, it);
      if (Math.abs(itZ - lookZ) > 1) continue;
      const dx = Math.abs(itX - lookOriginX);
      const dy = Math.abs(itY - lookOriginY);
      if (dx + dy !== 1) continue;          // strict 1-tile orthogonal
      // Mirror-piece match (preferred): housedata says the two
      // leaves are an XOR-1 pair (i.e. consecutive within the
      // 8-piece run). This is how every wood/iron/stone double-door
      // in canon UO is laid out.
      const theirInfo = doorPiece(it.door?.closedId ?? it.itemId);
      if (Number.isFinite(ourPiece) && Number.isFinite(theirInfo?.pieceIdx)
          && ourInfo.category === theirInfo.category
          && (ourPiece < 4 ? dx === 1 : dy === 1)
          && (ourPiece ^ 1) === theirInfo.pieceIdx) {
        item.door.linkSerial = it.serial;
        if (it.door) it.door.linkSerial = item.serial;
        return it;
      }
      // Fallback for doors without housedata (single-leaf custom
      // spawns, dev placements): same facing string + adjacency.
      const partnerFacing = it.door?.facing ?? autoBindDoor(it)?.facing;
      if (!ourInfo && !theirInfo && partnerFacing && item.door.facing && partnerFacing === item.door.facing) {
        item.door.linkSerial = it.serial;
        if (it.door) it.door.linkSerial = item.serial;
        return it;
      }
    }
    return null;
  };

  /** Mutate a door's open/closed state. Centralises the offset math
   *  + worldItemSA broadcast so `doorHook` and `findDoorPartner`-driven
   *  pair toggles share one code path. */
  const applyToggle = (world, item, open) => {
    // A re-open via the opposite leaf owns a new countdown.
    if (item.door._closeTimer) {
      clearTimeout(item.door._closeTimer);
      delete item.door._closeTimer;
    }
    positionDoor(scopedApi(world),item,open);
    const wi = api.protocol?.worldItemSA?.({
      serial: item.serial, itemId: item.itemId, hue: item.hue,
      amount: 1, x: item.x, y: item.y, z: item.z, flags: 0x00,
    });
    if (wi && api.ctx?.wards?.active?.size) {
      // Closed secret shelves and veiled buildings are viewer-specific.
      for (const other of nearbyClients(scopedApi(world),item)) {
        if (other.client?.sendItem) other.client.sendItem(item);
        else other.client?.send?.(wi);
      }
    } else if (wi) sendToClientsNear(scopedApi(world), item, wi);
  };

  const doorHook = (world, item, user) => {
    if (!item.door && !autoBindDoor(item)) {
      return false;
    }
    const door = item.door;
    const distance = Math.max(Math.abs(item.x - user.x), Math.abs(item.y - user.y));
    if (distance > 2) {
      user.client?.sendSystemMessage?.('That is too far away.');
      return true;
    }
    // House ACL gate — when the door is part of a placemulti with an
    // ACL, only FRIEND+ tier mobs can toggle it. Strangers see "the
    // door is sealed". Owner / co-owner / friend / GM all pass.
    // Doors WITHOUT an ACL (dungeon doors, decoration doors, multis
    // placed by the legacy admin path) are wide open — matches retail
    // ServUO where Public houses have no door gate.
    if (item._multi != null && item._multiAcl && !item._multiAcl.isPublic) {
      const access = user?.client?.account?.accessLevel ?? 'Player';
      const tier = getAclLevel(user, item._multiAcl, access);
      if (tier < ACL_FRIEND) {
        user.client?.sendSystemMessage?.('The door is sealed by an ACL ward.');
        return true;
      }
      // Owner-visit refresh — door opens reset the decay timer same as
      // sign clicks do.
      if (tier === ACL_OWNER) bumpVisit(item._multiAcl);
    }
    // Locked doors require a matching key in the user's backpack. Keys
    // are items with `key.keyId === door.keyId`. ServUO `BaseDoor.OnDoubleClick`
    // emits cliloc 501747 ("It appears to be locked.").
    if (door.locked && door.keyId) {
      const hasKey = userHasKey(api, user, door.keyId);
      if (!hasKey) {
        user.client?.sendSystemMessage?.('It appears to be locked.');
        return true;
      }
      // Open the lock for the duration of this toggle — re-locks on close.
    }
    // Secret door — first interaction reveals it (clears the flag). Not
    // a graphic swap; just no longer hidden from "[detect" / future scans.
    if (door.secret && !door.revealed) {
      door.revealed = true;
      user.client?.sendSystemMessage?.('You discover a secret door.');
    }
    if (!door.isOpen && api.ctx?.wards?.doorPermitted?.(item,user)===false) {
      user.client?.sendSystemMessage?.('A house enchantment holds the door closed.');
      return true;
    }
    const wantOpen = !door.isOpen;
    applyToggle(world, item, wantOpen);
    // Paired-leaf sync — find a partner door (the second leaf of a
    // double-door entrance) and toggle it to the same state. Without
    // this, only one leaf opened: the user clicked door A, A swung
    // open, and B stayed closed. Re-clicking the open leaf then flipped only
    // itself again. ServUO `BaseDoor.Link` handles this server-side.
    // `_doorPairToggleInFlight` short-circuits the partner's recursion
    // when applyToggle below calls back into this hook indirectly.
    if (!item._doorPairToggleInFlight) {
      const partner = findDoorPartner(world, item);
      if (partner) {
        if (!partner.door) autoBindDoor(partner);
        const acl = partner._multi != null && partner._multiAcl;
        const access = user?.client?.account?.accessLevel ?? 'Player';
        const allowed = (!acl || acl.isPublic || getAclLevel(user,acl,access) >= ACL_FRIEND)
          && (!partner.door?.locked || !partner.door.keyId || userHasKey(api,user,partner.door.keyId));
        if (partner.door && partner.door.isOpen !== wantOpen && allowed
            && (!wantOpen || api.ctx?.wards?.doorPermitted?.(partner,user)!==false)) {
          partner._doorPairToggleInFlight = true;
          try { applyToggle(world, partner, wantOpen); }
          finally { partner._doorPairToggleInFlight = false; }
        }
      }
    }
    // LOS cache invalidation — door toggle changes blocked-tile shape,
    // so cached "you can see that target" results from the prior 100 ms
    // window may now be wrong (target hidden behind a now-closed door,
    // or visible through a now-open one). Cheap: drop the whole cache.
    try { api.los?.invalidate?.(); } catch { /* advisory */ }
    // BUGFIX #17 (PHASE BA): re-look up the item by serial on the
    // close timer so a destroyed door short-circuits cleanly.
    // Portcullis stays open until manually closed (or admin retoggle) —
    // skip auto-close entirely.
    if (door.isOpen && !door.portcullis) {
      const doorSerial = item.serial;
      const timer = setTimeout(() => {
        const live = itemBySerial({ world }, doorSerial);
        if (!live || !live.door || !live.door.isOpen) return;
        applyToggle(world, live, false);
        // Also close the paired leaf so a double door snaps shut as a
        // unit on the timer (not just the one clicked).
        const partner = findDoorPartner(world, live);
        if (partner?.door?.isOpen) {
          partner._doorPairToggleInFlight = true;
          try { applyToggle(world, partner, false); }
          finally { partner._doorPairToggleInFlight = false; }
        }
      }, AUTO_CLOSE_MS);
      timer.unref?.();
      Object.defineProperty(door,'_closeTimer',{value:timer,configurable:true,writable:true,enumerable:false});
    }
    return true;
  };
  const removeDoorHook = api.templates?.addUseItemHook?.(doorHook) ?? (() => {});

  // Diagnostic: target a door, dump its current `door` payload + raw
  // tiledata flags. Useful when "the click does nothing" — output goes
  // to the player's chat AND the server log so a screenshot is enough
  // to debug remotely.
  api.commands.register({
    name: 'doorinfo',
    help: '[doorinfo — target a door (or any item) and show its door payload, flags, and runtime state.',
    access: 'Admin',
    run(ctx) {
      const req = api.targeting?.request ?? api.ctx?.handlers?.targeting?.request;
      if (!req) {
        ctx.state.sendSystemMessage('Targeting unavailable.');
        return;
      }
      ctx.state.sendSystemMessage('Target a door to inspect.');
      req(ctx.state, (picked) => {
        if (!picked || !picked.serial) {
          ctx.state.sendSystemMessage('No item selected.');
          return;
        }
        const it = itemBySerial(api, picked.serial >>> 0);
        if (!it) {
          ctx.state.sendSystemMessage(`No item at serial 0x${(picked.serial >>> 0).toString(16)}.`);
          return;
        }
        const lines = [
          `── doorinfo 0x${(it.serial >>> 0).toString(16)} ──`,
          `itemId=0x${(it.itemId | 0).toString(16)} pos=(${it.x},${it.y},${it.z}) facet=${it.map}`,
          `script='${it.script ?? '(none)'}' movable=${it.movable} isDecoration=${!!it.isDecoration}`,
        ];
        if (it.door) {
          lines.push(`door: closedId=0x${it.door.closedId.toString(16)} openId=0x${it.door.openId.toString(16)} isOpen=${it.door.isOpen} facing=${it.door.facing ?? 'null'}`);
        } else {
          lines.push('door: (no payload — autoBindDoor will derive on first click)');
        }
        for (const ln of lines) {
          ctx.state.sendSystemMessage(ln);
          api.log?.(`[doorinfo] ${ln}`);
        }
      }, { kind: 0 });
    },
  });

  // Companion command: spawn a key bound to a door's keyId. Drops in
  // the player's backpack. ServUO ships keys as `KeyType` (gold / iron /
  // copper / rusty / magic) — graphic 0x100E..0x1010 + 0x1F0F.
  api.commands.register({
    name: 'key',
    help: '[key <keyId> [gold|iron|copper|rusty|magic] — spawn a key in your backpack.',
    access: 'Admin',
    run(ctx) {
      const keyId = Number(ctx.args[0]) | 0;
      if (!keyId) { ctx.state.sendSystemMessage('Usage: [key <keyId> [type]'); return; }
      const variant = String(ctx.args[1] ?? 'iron').toLowerCase();
      const KEY_GFX = { gold: 0x1010, iron: 0x100F, copper: 0x100E, rusty: 0x1013, magic: 0x1F0F };
      const itemId = KEY_GFX[variant] ?? KEY_GFX.iron;
      const mob = ctx.sender;
      const key = api.game?.mobile?.giveItem?.(mob, {
        itemId,
        name: `${variant} key`,
        movable: true,
      }, { randomGrid: true });
      if (!key) { ctx.state.sendSystemMessage('You have no backpack.'); return; }
      key.key = { keyId };
      ctx.state.sendSystemMessage(`Spawned a ${variant} key (id ${keyId}).`);
    },
  });

  return () => {
    removeDoorHook();
    api.commands.unregister('door');
    api.commands.unregister('key');
    api.commands.unregister('doorinfo');
  };
}

/** Walk container children for a key item with matching keyId. */
function userHasKey(api, mob, keyId) {
  const pack = findBackpack(api, mob);
  if (!pack) return false;
  for (const it of childrenOf(api, pack)) {
    if (it.key && (it.key.keyId | 0) === (keyId | 0)) return true;
  }
  return false;
}

/**
 * PHASE BF: auto-detect door facing based on adjacent walls. We scan the
 * four cardinal neighbours via `api.landProvider.staticsAt` (or the
 * runtime door registry — both the static disk wall and a freshly
 * spawned door count as "wall here"). The rule:
 *
 *   wall E or W → door panel runs E-W → facing 'south'
 *   wall N or S → door panel runs N-S → facing 'east'
 *   nothing → default 'south'
 *
 * Static "wall-ish" detection: any static with FLAG_IMPASSABLE on the
 * neighbour tile counts as a jamb. Doors don't count (FLAG_DOOR is
 * passable per movement.js convention).
 */
function autoDetectFacing(api, mob) {
  const lp = api.landProvider;
  if (!lp || !lp.staticsAt) return null;
  const FLAG_IMPASSABLE = 1 << 6;
  const FLAG_DOOR       = 1 << 29;
  const wallish = (dx, dy) => {
    const arr = lp.staticsAt(mob.map ?? 1, mob.x + dx, mob.y + dy);
    if (!arr || arr.length === 0) return false;
    for (const s of arr) {
      const td = api.tileData?.flagsFor?.(s.tileId) | 0;
      if ((td & FLAG_IMPASSABLE) && !(td & FLAG_DOOR)) return true;
    }
    return false;
  };
  const e = wallish(1, 0);
  const w = wallish(-1, 0);
  const n = wallish(0, -1);
  const s = wallish(0, 1);
  if (e || w) return 'south';
  if (n || s) return 'east';
  return null;
}
