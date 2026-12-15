// A rehearsal copies scalar combat state. Never copy a live target, account,
// inventory, owner, event listener or callback across the process boundary.
export function npcProfile(ctx, serial) {
  const m = ctx.world.mobiles.get(serial);
  if (!m || m.isPlayer || m.client || (!m.kind && !m.vendorKind))
    throw Error('Choose a creature or a merchant with a template.');
  const { hp, hpMax, str, dex, int, mana, manaMax, stam, stamMax } = m;
  const behavior = ctx.ai?.bindings?.get(serial)?.behavior;
  return {
    kind: m.vendorKind || m.kind,
    vendor: Boolean(m.vendorKind),
    behavior,
    graph: behavior?.startsWith('graph:') ? ctx.aiGraphs?.get(behavior.slice(6)) : undefined,
    hp,
    hpMax,
    str,
    dex,
    int,
    mana,
    manaMax,
    stam,
    stamMax,
  };
}

export function inspectNpc(ctx, m, { stock, hour } = {}) {
  const system = ctx.systems?.livingWorld;
  const life = system?.forecast(m.serial, stock, hour);
  const ai = ctx.ai?.inspect(m.serial);
  const target = ai?.target && !ai.target.missing ? ai.target : life?.destination;
  const route = target?.map === m.map ? ctx.ai?.previewRoute(m, target, { maxNodes: 512 }) : null;
  const equipment = [];
  for (const item of ctx.items?.childrenOf?.(ctx.world, m.serial) ?? []) {
    if (!item.layer || item.layer >= 25 || item.layer === 21) continue;
    equipment.push({ id: item.itemId, layer: item.layer, hue: item.hue, name: item.name?.slice(0, 65) });
    if (equipment.length >= 24) break;
  }
  return {
    life,
    route,
    npc: {
      serial: m.serial,
      name: m.name,
      hp: m.hp,
      hpMax: m.hpMax,
      x: m.x,
      y: m.y,
      map: m.map,
      kind: m.kind || m.vendorKind,
      mana: m.mana,
      stam: m.stam,
      equipment,
      script:
        ctx.ai?.behaviorSources?.get(ai?.behavior) ??
        (ai?.behavior?.startsWith('graph:') ? 'AI Graphs · ' + ai.behavior.slice(6) : null),
      history: ctx.ai?.diagnostics?.get(m.serial)?.history ?? [],
      behavior: ai?.behavior,
      status: ai?.status,
      lastError: ai?.lastError,
      ticks: ai?.tickCount,
      ms: ai?.lastTickMs,
      target: ai?.target?.name,
    },
  };
}
