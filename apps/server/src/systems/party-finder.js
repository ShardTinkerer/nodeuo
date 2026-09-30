// Short-lived player listings. The actual join is a standard UO party invite.
const LISTING_TTL_MS = 30 * 60_000;
const APPLY_COOLDOWN_MS = 30_000;
const MAX_LISTINGS = 200;

export class PartyFinder {
  constructor(world, party, { now = Date.now } = {}) {
    this.world = world;
    this.party = party;
    this.now = now;
    this.listings = new Map();
    this.lastApply = new Map();
  }

  list() {
    const now = this.now();
    for (const [serial, row] of this.listings) {
      if (row.expiresAt <= now || !this.world.mobiles.get(serial)?.client) this.listings.delete(serial);
    }
    return [...this.listings.values()].map((row) => ({ ...row }));
  }

  post(leaderSerial, activity) {
    const leader = this.world.mobiles.get(leaderSerial >>> 0);
    if (!leader?.client) return { ok: false, error: 'you must be online' };
    const description = String(activity ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim();
    if (description.length < 3 || description.length > 80) {
      return { ok: false, error: 'activity must contain 3–80 characters' };
    }
    this.list();
    if (!this.listings.has(leader.serial) && this.listings.size >= MAX_LISTINGS) {
      return { ok: false, error: 'party finder is full' };
    }
    const row = { leaderSerial: leader.serial, leaderName: String(leader.name ?? 'Adventurer'),
      activity: description, expiresAt: this.now() + LISTING_TTL_MS };
    this.listings.set(leader.serial, row);
    return { ok: true, listing: { ...row } };
  }

  close(leaderSerial) {
    return this.listings.delete(leaderSerial >>> 0);
  }

  apply(applicantSerial, leaderSerial) {
    const applicant = this.world.mobiles.get(applicantSerial >>> 0);
    const leader = this.world.mobiles.get(leaderSerial >>> 0);
    const listing = this.listings.get(leaderSerial >>> 0);
    if (!applicant?.client || !leader?.client || !listing || listing.expiresAt <= this.now()) {
      return { ok: false, error: 'listing is no longer available' };
    }
    if (applicant.serial === leader.serial) return { ok: false, error: 'this is your own listing' };
    if (this.party.partyOf(applicant.serial)) return { ok: false, error: 'leave your current party first' };
    if ((this.party.partyOf(leader.serial)?.members.length ?? 1) >= 10) {
      return { ok: false, error: 'party is full' };
    }
    const key = `${applicant.serial}:${leader.serial}`;
    if (this.now() - (this.lastApply.get(key) ?? -Infinity) < APPLY_COOLDOWN_MS) {
      return { ok: false, error: 'wait before applying again' };
    }
    this.party.invite(leader.serial, applicant.serial);
    this.lastApply.set(key, this.now());
    leader.client.sendSystemMessage?.(`${applicant.name ?? 'A player'} answered your party listing. An invitation was sent.`);
    if (this.lastApply.size > 1000) this.lastApply.clear();
    return { ok: true, listing: { ...listing } };
  }
}
