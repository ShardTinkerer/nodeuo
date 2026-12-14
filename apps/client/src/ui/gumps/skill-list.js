import { skillClientIndexHasAction, skillNameFromClientIndex } from '../../shared/skill-ids.js';

// Classic snapshots and updates carry tenths. Keep integers until display,
// especially for gains of 0.1 and the distinction between base and modified.
export function skillPoints(value) {
  return ((value ?? 0) / 10).toFixed(1);
}

export class SkillList {
  skills = new Map();
  openingBase = new Map();
  rows = [];
  selectedId = null;
  query = '';
  sort = 'alpha';
  filter = 'all';
  pins = new Set();

  snapshot(skills) {
    this.skills.clear();
    for (const skill of skills) this.update(skill);
    for (const id of this.openingBase.keys()) {
      if (!this.skills.has(id)) this.openingBase.delete(id);
    }
  }

  update(skill) {
    const { id } = skill;
    const previous = this.skills.get(id);
    const name = previous?.name ?? skillNameFromClientIndex(id);
    const entry = {
      name, key: name.toLowerCase(), usable: skillClientIndexHasAction(id),
      value: 0, lock: 0, cap: 1000, ...previous, ...skill,
    };
    entry.base ??= entry.value;
    if (!this.openingBase.has(id)) this.openingBase.set(id, entry.base);
    this.skills.set(id, entry);
  }

  refresh() {
    const query = this.query.trim().toLowerCase();
    let total = 0, base = 0;
    this.rows = [];
    for (const skill of this.skills.values()) {
      total += skill.value;
      base += skill.base;
      if (query && !skill.key.includes(query)) continue;
      if (this.filter === 'trained' && !skill.base) continue;
      if (this.filter === 'pinned' && !this.pins.has(skill.id)) continue;
      this.rows.push(skill);
    }
    const field = this.sort;
    this.rows.sort((a, b) => {
      const diff = field === 'alpha' ? 0 : b[field] - a[field];
      return diff || a.name.localeCompare(b.name) || a.id - b.id;
    });
    this.total = total;
    this.base = base;
    if (!this.rows.some(s => s.id === this.selectedId)) this.selectedId = this.rows[0]?.id ?? null;
  }

  gain(skill) {
    return skill.base - this.openingBase.get(skill.id);
  }
}
