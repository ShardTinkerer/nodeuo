const lazyTotGump          = () => import('../ui/gumps/trick-or-treat-gump.js').then((m) => m.TrickOrTreatGump);
const lazyVvVBattleGump    = () => import('../ui/gumps/vvv-battle-gump.js').then((m) => m.VvVBattleGump);
const lazyVvVExtraGumps    = () => import('../ui/gumps/vvv-extra-gumps.js');

export function installEventPanels(scene) {
  const pending = new Map();

  // Server replies refresh a window or change its page. Only the latest
  // reply may mount after a lazy import, even across a disconnect.
  async function showServerPanel(key, factory) {
    const ui = scene._ui;
    if (!ui) return;
    pending.set(key, factory);
    try {
      const panel = await factory();
      if (ui !== scene._ui || pending.get(key) !== factory) return panel.dispose();
      const old = ui.findGump(g => g._toggleKey === key);
      if (old) {
        if (old.type === panel.type) panel.setPosition(old.x, old.y);
        ui.removeGump(old);
      }
      panel._toggleKey = key;
      ui.addGump(panel);
    } catch (e) {
      console.error(`[gump:${key}] refresh failed:`, e);
    } finally {
      if (pending.get(key) === factory) pending.delete(key);
    }
  }

  scene._sub('ui:trick-or-treat:open', ({ payload } = {}) => {
    return showServerPanel('trick-or-treat', async () => {
      const view = payload ? JSON.parse(payload) : {};
      return new (await lazyTotGump())({ ...view, net: scene._net });
    });
  });

  scene._sub('ui:vvv:open', ({ payload }) => {
    return showServerPanel('vvv', async () => {
      const [view, side, pts, cities, ...tail] = (payload ?? '|none|0|').split('|');
      const opts = { side, points: pts | 0, cities: (cities ?? '').split(',').filter(Boolean),
        ...(tail.length ? JSON.parse(tail.join('|')) : {}), net: scene._net };
      if (view === 'members')   return new (await lazyVvVExtraGumps()).VvVMemberListGump(opts);
      if (view === 'stats')     return new (await lazyVvVExtraGumps()).VvVStatisticsGump(opts);
      if (view === 'rewards')   return new (await lazyVvVExtraGumps()).VvVRewardStoreGump(opts);
      if (view === 'missions')  return new (await lazyVvVExtraGumps()).VvVMissionBoardGump(opts);
      if (view === 'standard')  return new (await lazyVvVExtraGumps()).VvVBattleStandardGump(opts);
      return new (await lazyVvVBattleGump())(opts);
    });
  });
}
