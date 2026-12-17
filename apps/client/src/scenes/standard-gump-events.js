// UI adapters for standard UO sign/death/resurrection events. Kept outside
// GameScene's orchestration file so wire-specific windows stay isolated.
export function installStandardGumpEvents(scene) {
  scene._sub('ui:mastery:open', () => {
    scene._toggleGump('mastery', async () => {
      const { MasteryLearningGump } = await import('../ui/gumps/learning-gumps.js');
      return new MasteryLearningGump();
    });
  });

  scene._sub('sign:open', (info) => {
    const key = `sign:${info.serial >>> 0}`;
    const existing = scene._ui?.findGump((g) => g._toggleKey === key);
    if (existing) scene._ui.removeGump(existing);
    scene._toggleGump(key, async () => {
      const { SignGump } = await import('../ui/gumps/sign-gump.js');
      return new SignGump(info);
    });
  });

  scene._sub('ui:resurrect-offer:open', ({ caster }) => {
    scene._toggleGump('resurrect-offer', async () => {
      const { ResurrectGump } = await import('../ui/gumps/resurrect-gump.js');
      return new ResurrectGump({ net: scene._net, caster });
    });
  });

  scene._sub('ui:death:open', ({ payload } = {}) => {
    let recap = null;
    if (typeof payload === 'string' && payload.length < 2048) {
      try { recap = JSON.parse(payload); } catch { /* older server */ }
    }
    scene._toggleGump('death', async () => {
      const { DeathGump } = await import('../ui/gumps/death-gump.js');
      return new DeathGump({
        net: scene._net,
        recap,
        onMap: () => scene._toggleGump('worldmap', async () => {
          const { WorldmapGump } = await import('../ui/gumps/worldmap-gump.js');
          return new WorldmapGump();
        }),
      });
    });
  });
}
