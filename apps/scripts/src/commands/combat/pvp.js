// `[pvp` — unified status command across all 3 coexisting PvP systems
// (factions, VvV, ethics) and PvP arena queues.
//
//   [pvp           — full report: your faction / VvV side / ethics tier /
//                    arena status + active sigil corruption + VvV city
//                    holders + ethics power list.
//   [pvp leave     — opt out of every PvP system at once (clean slate).
//   [pvp factions  — show only the factions snapshot.
//   [pvp vvv       — show only the VvV snapshot.
//   [pvp ethics    — show only the ethics snapshot.
//
// This is a *reporting* surface. Each underlying system has its own
// join/leave commands; this command just makes the three-system mess
// legible at a glance.

function showFactions(ctx, mob, factions) {
  const rank = factions.rankOf(mob);
  const fk = mob.factionKey ?? null;
  if (!fk) { ctx.state.sendSystemMessage?.('  Factions: not enlisted'); return; }
  const cfg = factions.FACTIONS[fk];
  ctx.state.sendSystemMessage?.(
    `  Factions: ${cfg?.name ?? fk}  rank ${rank ?? '-'}  kills ${mob.factionKills ?? 0}`,
  );
}

function showVvV(ctx, mob, vvv) {
  const side = vvv.sideOf(mob);
  if (!side) { ctx.state.sendSystemMessage?.('  VvV: not signed up'); return; }
  ctx.state.sendSystemMessage?.(`  VvV side: ${side}  points: ${vvv.points(mob) ?? 0}`);
  // Cities currently held.
  try {
    const holders = vvv.VVV_CONST.CITIES
      ? vvv.VVV_CONST.CITIES.map((c) => `${c}:${vvv.holderOf(c, ctx.world) ?? '-'}`).join(' / ')
      : '(no city table)';
    ctx.state.sendSystemMessage?.(`  Cities: ${holders}`);
  } catch { /* tolerate */ }
}

function showEthics(ctx, mob, ethics) {
  const align = ethics.alignmentOf(mob);
  const tier = ethics.tierOf(mob);
  if (!align) { ctx.state.sendSystemMessage?.('  Ethics: unaligned'); return; }
  ctx.state.sendSystemMessage?.(`  Ethics: ${align}  tier ${tier ?? '-'}`);
}

function showArena(ctx, mob, arena) {
  const s = arena.status();
  ctx.state.sendSystemMessage?.(
    `  Arena: queue 1v1=${s.queue1v1.length}, 2v2=${s.queue2v2.length}, active matches=${s.matches.length}`,
  );
  ctx.state.sendSystemMessage?.(
    `  Your status: ${arena.isInMatch(mob) ? 'IN MATCH' : 'not in a match'}`,
  );
}

export default function register(api) {
  if (!api.commands) return () => {};
  const factions = api.systems?.factions ?? {
    FACTIONS: {},
    rankOf: () => ({ rank: '-', name: '-' }),
    leaveFaction: () => false,
  };
  const vvv = api.systems?.vvv ?? {
    sideOf: () => null,
    points: () => 0,
    citiesUnderSide: () => [],
    leave: () => false,
    VVV_CONST: { CITIES: [] },
  };
  const ethics = api.systems?.ethics ?? {
    alignmentOf: () => null,
    tierOf: () => null,
    leave: () => false,
  };
  const arena = api.systems?.pvpArena ?? {
    status: () => ({ queue1v1: [], queue2v2: [], matches: [] }),
    isInMatch: () => false,
    leave: () => false,
  };

  const onKill = ({ killer, victim }) => {
    if (victim?.isPlayer) vvv.recordKill?.(killer, victim);
  };
  api.events?.on?.('mobile:killed', onKill);
  api.commands.register({
    name: 'vvv',
    help: '[vvv join vice|virtue / leave / members / stats / missions / rewards / buy <tag> / claim / standard / capture / contest',
    access: 'Player',
    run(ctx) {
      const [action = 'battle', arg, value, extra] = ctx.args.map(a => a.toLowerCase());
      if (!vvv.panel) return ctx.state.sendSystemMessage('VvV is unavailable on this shard.');
      if (VIEWS.has(action)) return showPanel(ctx, vvv, action, arg);
      const mob = ctx.sender;
      const tell = message => ctx.state.sendSystemMessage(message);
      if (mob.ghost || mob.dead || mob.hp <= 0 || mob.client !== ctx.state || !mob.isPlayer) {
        return tell('You must be alive and in the world.');
      }
      if (action === 'join' && !value) {
        const result = vvv.signUp(mob, arg);
        if (!result.ok) {
          if (result.expiresAt) return tell('You may rejoin on ' + new Date(result.expiresAt).toISOString());
          if (result.reason === 'other-side') return tell('Your account is already enlisted with the other side.');
          if (result.reason === 'already-joined') return tell('You are already enlisted.');
          return tell('Use [vvv join vice or [vvv join virtue.');
        }
        tell(`Joined ${arg}. Opposing recruits can fight in the active Felucca battle, even while Young.`);
        return showPanel(ctx, vvv, 'battle');
      }
      if (action === 'leave' && !arg) {
        tell(vvv.leave(mob) ? 'You left VvV. Leaving your last character starts a seven-day cooldown.' : 'You are not enlisted.');
        return;
      }
      const mission = action === 'mission' && arg === 'accept' && !!value && !extra;
      if (!(mission || (action === 'buy' && arg && !value) || (['claim', 'capture', 'contest'].includes(action) && !arg))) {
        return tell('Use [vvv missions, [vvv mission accept <id>, [vvv rewards or [vvv buy <tag>.');
      }
      tell(vvv.act(mob, action, mission ? value : arg));
      if (ctx.state.supportsNodeUO?.('ui.rich-gumps')) {
        const view = { buy: 'rewards', mission: 'missions', capture: 'standard', contest: 'standard' }[action];
        showPanel(ctx, vvv, view ?? 'battle');
      }
    },
  });

  api.commands.register({
    name: 'pvp',
    help: '[pvp / [pvp factions|vvv|ethics|leave — unified PvP status across all systems.',
    access: 'Player',
    run(ctx) {
      const sub = String(ctx.args[0] ?? '').toLowerCase();
      const mob = ctx.sender;

      if (sub === 'leave') {
        try { factions.leaveFaction?.(mob, { force: true }); } catch { /* ignore */ }
        try { vvv.leave?.(mob); } catch { /* ignore */ }
        try { ethics.leave?.(mob); } catch { /* ignore */ }
        try { arena.leave(mob); } catch { /* ignore */ }
        ctx.state.sendSystemMessage?.('You have opted out of all PvP systems.');
        return;
      }

      if (sub === 'factions') { showFactions(ctx, mob, factions); return; }
      if (sub === 'vvv')      { showVvV(ctx, mob, vvv); return; }
      if (sub === 'ethics')   { showEthics(ctx, mob, ethics); return; }
      // Phase H.2 — `[pvp gump <view>` opens the rich VvV overlay.
      // Views: battle (default) / members / stats / rewards / missions / standard.
      if (sub === 'gump') {
        const view = String(ctx.args[1] ?? 'battle').toLowerCase();
        if (vvv.panel) return showPanel(ctx, vvv, view);
        const side = vvv.sideOf?.(mob) ?? 'none';
        const pts  = vvv.points?.(mob) ?? 0;
        const cities = vvv.citiesUnderSide?.(side)?.join(',') ?? '';
        ctx.state.sendSystemMessage?.(`@@OPEN_VVV_GUMP@@${view}|${side}|${pts}|${cities}`);
        return;
      }

      // Default — full report.
      ctx.state.sendSystemMessage?.(`PvP status for ${mob.name ?? '?'}:`);
      showFactions(ctx, mob, factions);
      showVvV(ctx, mob, vvv);
      showEthics(ctx, mob, ethics);
      showArena(ctx, mob, arena);
    },
  });

  return () => {
    api.commands.unregister('pvp');
    api.commands.unregister('vvv');
    api.events?.off?.('mobile:killed', onKill);
  };
}

const VIEWS = new Set(['battle', 'members', 'stats', 'rewards', 'missions', 'standard']);

function showPanel(ctx, vvv, view, page) {
  const { sender, state } = ctx;
  const tell = line => state.sendSystemMessage(line);
  if (!VIEWS.has(view)) return tell('VvV views: battle, members, stats, rewards, missions, standard.');
  const data = vvv.panel(sender, view, page);
  if (state.supportsNodeUO?.('ui.rich-gumps')) {
    // Preserve the first four fields for older clients.
    tell(`@@OPEN_VVV_GUMP@@${view}|${data.side}|${data.points}|${data.cities.join(',')}|${JSON.stringify(data)}`);
    return;
  }
  tell(`VvV — ${data.side}, ${data.points} points.`);
  if (data.side === 'none') tell('[vvv join vice or [vvv join virtue to consent to battle in Felucca, including Young characters.');
  if (data.rewards) for (const r of data.rewards) tell(`[vvv buy ${r.tag} — ${r.cost} points`);
  if (data.missions) {
    if (!data.missions.length) tell('No active siege.');
    for (const m of data.missions) {
      tell(`${m.goal} — ${m.reward} ${m.progress}`);
      if (m.active) tell('[vvv mission accept ' + m.id);
    }
  }
  if (data.members) {
    for (const m of data.members) tell(`${m.name}: ${m.kills} kills, ${m.deaths} deaths, ${m.points} points`);
    if (data.page < data.pages) tell('[vvv members ' + (data.page + 1));
  }
  if (data.stats) {
    const s = data.stats;
    tell(`${s.rank} — ${s.wins}/${s.battles} wins, ${s.kills} kills, ${s.deaths} deaths, ${s.captureSeconds}s held.`);
  }
  const s = data.status ?? data.sigil;
  if (s) {
    tell(s.city ? `${s.city} in Felucca (${s.x}, ${s.y}), owner: ${s.owner ?? 'none'}, capture: ${s.captureProgress}% by ${s.contestedBy ?? 'none'}.`
      : 'Next siege: ' + new Date(s.nextAt).toISOString());
    if (s.city) tell('Battle within 30 tiles. Use [vvv capture or [vvv contest within 5 tiles of the standard.');
    if (s.rewardAvailable) tell(`[vvv claim — ${s.pending} points`);
    tell('[vvv missions / rewards / stats / members / leave');
  }
}
