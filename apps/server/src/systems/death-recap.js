// Bounded, server-authoritative death summary. It is deliberately carried
// over ordinary UO speech for every client; the browser death gump can also
// show the same snapshot when its optional rich UI was negotiated.
const WINDOW_MS = 120_000;
const MAX_SOURCES = 3;

function safeName(value, fallback) {
  const text = String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  return (text || fallback).slice(0, 32);
}

export function buildDeathRecap(victim, killer = null, now = Date.now()) {
  const sources = new Map();
  for (const entry of victim?.damageEntries ?? []) {
    if (!Number.isFinite(entry?.lastDamageAt)
        || entry.lastDamageAt < now - WINDOW_MS || entry.lastDamageAt > now + 5_000) continue;
    const damage = Math.max(0, Math.floor(Number(entry.totalDamage) || 0));
    if (!damage) continue;
    const serial = Number(entry.attackerSerial) >>> 0;
    const current = sources.get(serial);
    if (current) current.damage += damage;
    else sources.set(serial, { name: safeName(entry.attackerName, 'Unknown'), damage });
  }
  const topSources = [...sources.values()]
    .sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name))
    .slice(0, MAX_SOURCES);
  return {
    killer: safeName(killer?.name, 'Unknown'),
    lastDamageType: safeName(victim?._lastDamageTypeName, ''),
    topSources,
  };
}

export function deathRecapMessages(recap) {
  const lastHit = recap.lastDamageType ? ` (${recap.lastDamageType})` : '';
  const lines = [`Death recap: last blow by ${recap.killer}${lastHit}.`];
  if (recap.topSources.length) {
    lines.push(`Recent damage: ${recap.topSources.map((row) => `${row.name} ${row.damage}`).join(', ')}.`);
  }
  return lines;
}
