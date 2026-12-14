// SeasonManager — per-tile foliage/static graphic remap by season.
// Mirrors CUO `Game/Managers/SeasonManager.cs`.
//
// Server pushes 0xBC Season (kind, cursor). We track the active season
// and expose exact static/land remaps generated from CUO's seasons.txt
// defaults. This avoids destructive broad foliage-to-stump replacement.

import { bus } from '../core/event-bus.js';
import { SEASON_STATIC_REMAP, SEASON_LAND_REMAP } from '../data/season-data.js';

export const Season = Object.freeze({
  Spring: 0, Summer: 1, Fall: 2, Winter: 3, Desolation: 4,
});

class SeasonManager {
  constructor() {
    this.season = Season.Summer;
    this._installed = false;
  }

  install() {
    if (this._installed) return;
    this._installed = true;
    bus.on('atmosphere:season', (info) => {
      // Only a shard season packet changes the tile set. DeathScreen
      // greys the loaded world without tearing down and streaming it twice.
      if (info && Number.isFinite(info.season) && info.season !== this.season) {
        this.season = Math.max(0, Math.min(4, info.season | 0));
        bus.emit('season:changed', { season: this.season });
      }
    });
  }

  /** Return the graphic to actually paint for `id` given current season.
   *  Falls back to `id` itself when no remap applies. */
  remapStatic(id) {
    const raw = id | 0;
    return SEASON_STATIC_REMAP[this.season]?.[raw] ?? raw;
  }

  remapLand(id) {
    const raw = id | 0;
    return SEASON_LAND_REMAP[this.season]?.[raw] ?? raw;
  }

  /** Canonical season changes are art remaps, not broad hue washes. */
  hueTint(_id) {
    return 0;
  }
}

export const seasonManager = new SeasonManager();
