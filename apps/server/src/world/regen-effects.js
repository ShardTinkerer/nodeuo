// Combat, mastery and script effects set deadlines directly on a mobile.
// Register those writes at the common creation/restore boundary so a
// 3-second burn cannot expire between two visits of the background cursor.
const deadlines = [
  '_bleedUntil', '_burnUntil', '_despairUntil', '_etherealBurstUntil',
  '_invigorateUntil', '_mortalStrikeUntil', '_shadowUntil', '_manaDrainUntil',
  'confidenceUntil', 'lichFormUntil',
];

// Reuse descriptors across mobiles. Only affected mobiles allocate storage.
const values = new WeakMap();
const descriptors = Object.fromEntries(deadlines.map(key => [key, {
  enumerable: true, configurable: true,
  get() { return values.get(this)?.[key]; },
  set(value) {
    let timers = values.get(this);
    if (!timers) values.set(this, timers = Object.create(null));
    timers[key] = value;
    if (value > 0) this._world?._regenEffects?.add(this.serial);
  },
}]));

export function trackRegenEffects(mob, source = mob) {
  // Capture the normalized save fields before installing the accessors.
  // A legacy transformation may already have been dropped during restore.
  for (const key of deadlines) {
    if (source[key] !== undefined) descriptors[key].set.call(mob, source[key]);
  }
  Object.defineProperties(mob, descriptors);
}

export function hasActiveRegenEffect(mob, now) {
  const timers = values.get(mob);
  return !!timers && deadlines.some(key => timers[key] > now);
}
