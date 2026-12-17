// The membership record on each mobile survives both full and incremental
// saves. Rebuild the shared roster once, after the world is loaded.
import { guildMessage } from '@uo/protocol';

const INVITE_TTL = 5 * 60_000;

function cleanName(value) {
  const name = String(value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ');
  return name.length <= 48 && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '\u2019.-]*$/u.test(name) ? name : '';
}

export class GuildRegistry {
  constructor(world, now = Date.now) {
    this.world = world;
    this.now = now;
    this.byName = new Map();
    this.byKey = new Map();
    this.invitations = new WeakMap();
    for (const mob of world.mobiles.values()) {
      const row = mob._guildMembership;
      if (!row || !cleanName(row.name)) continue;
      const guild = this.getOrCreate(row.name);
      guild.members.add(mob.serial);
      if (row.leader && !guild.leader) {
        guild.leader = mob.serial;
        guild.charter = String(row.charter ?? '').slice(0, 144);
      }
      mob._guild = guild;
    }
    for (const guild of this.byName.values()) {
      if (!guild.leader) this._promote(guild);
    }
  }

  getOrCreate(value) {
    const name = cleanName(value);
    if (!name) return null;
    const key = name.toLowerCase();
    let guild = this.byKey.get(key);
    if (!guild) {
      guild = { name, members: new Set(), leader: null, charter: '' };
      this.byName.set(name, guild);
      this.byKey.set(key, guild);
    }
    return guild;
  }

  guildOf(mobileSerial) {
    return this.world.mobiles.get(mobileSerial)?._guild ?? null;
  }

  invite(leader, target) {
    const guild = this.guildOf(leader);
    const mob = this.world.mobiles.get(target);
    if (!guild || guild.leader !== leader || !mob?.client || !mob.isPlayer || mob._guild) return false;
    this.invitations.set(mob, { guild, leader, expires: this.now() + INVITE_TTL });
    return true;
  }

  // Player commands must use this path. Scripts can still populate rosters
  // through join() when seeding a world or restoring trusted content.
  requestJoin(serial, value) {
    const name = cleanName(value);
    const mob = this.world.mobiles.get(serial);
    if (!name || !mob) return 'Use a guild name of up to 48 letters, digits, spaces or punctuation.';
    const guild = this.byKey.get(name.toLowerCase());
    if (mob._guild && mob._guild !== guild) return 'Leave your current guild first.';
    if (guild && !guild.members.has(serial)) {
      const invitation = this.invitations.get(mob);
      if (invitation?.guild !== guild || invitation.leader !== guild.leader || invitation.expires <= this.now()) {
        return 'Ask the guild leader for an invitation.';
      }
    }
    this.join(serial, name);
    return '';
  }

  setCharter(serial, text) {
    const guild = this.guildOf(serial);
    if (!guild || guild.leader !== serial) return false;
    guild.charter = String(text ?? '').replace(/[|;\s]+/gu, ' ').trim().slice(0, 144);
    this._saveMember(this.world.mobiles.get(serial), guild);
    return true;
  }

  _saveMember(mob, guild) {
    const leader = guild?.leader === mob.serial;
    mob._guildMembership = guild ? { name: guild.name, leader, charter: leader ? guild.charter : undefined } : undefined;
    if (this.world.mobiles.has(mob.serial)) this.world.markEntityProperties?.(mob, 'mobile');
  }

  _promote(guild) {
    guild.leader = guild.members.values().next().value;
    this._saveMember(this.world.mobiles.get(guild.leader), guild);
  }

  join(mobileSerial, guildName) {
    const mob = this.world.mobiles.get(mobileSerial);
    if (!mob) return;
    const guild = this.getOrCreate(guildName);
    if (!guild || mob._guild === guild) return;
    if (mob._guild) this.leave(mobileSerial);
    guild.members.add(mobileSerial);
    guild.leader ??= mobileSerial;
    mob._guild = guild;
    this.invitations.delete(mob);
    this._saveMember(mob, guild);
  }

  leave(mobileSerial, departing = null) {
    const mob = departing ?? this.world.mobiles.get(mobileSerial);
    const guild = mob?._guild;
    if (!guild) return;
    guild.members.delete(mobileSerial);
    mob._guild = undefined;
    this._saveMember(mob, null);
    if (!guild.members.size) {
      this.byName.delete(guild.name);
      this.byKey.delete(guild.name.toLowerCase());
    } else if (guild.leader === mobileSerial) this._promote(guild);
  }

  /** Broadcast a chat line to every member of the speaker's guild. */
  chat(speakerSerial, text) {
    const g = this.guildOf(speakerSerial);
    if (!g) return;
    const speaker = this.world.mobiles.get(speakerSerial);
    if (!speaker) return;
    const bytes = guildMessage({ name: speaker.name, text });
    for (const s of g.members) {
      const m = this.world.mobiles.get(s);
      if (m?.client) m.client.send(bytes);
    }
  }
}
