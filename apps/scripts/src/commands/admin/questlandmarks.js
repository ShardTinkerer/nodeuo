// A narrow additive migration for existing shards. Never rebuild a facet,
// replace shard-specific records or run unrelated world content handlers.
// A shard operator can choose an individual set, or approve all four.
const SETS = new Map([
  ['haochi', 'haochis-trials'],
  ['dungeons', 'xml-dungeon-landmarks'],
  ['weald', 'twisted-weald'],
  ['exodus', 'exodus-summoning-altar'],
]);

export default function register(api) {
  if (!api.commands) return () => {};
  const help = '[questlandmarks apply [haochi|dungeons|weald|exodus] — add missing quest landmarks on an existing world.';
  api.commands.register({
    name: 'questlandmarks', access: 'Admin', help,
    run({state}, args) {
      const say = message => state.sendSystemMessage(message);
      const [action, choice] = args;
      if (action !== 'apply' || args.length > 2 || (choice && !SETS.has(choice))) {
        say(help);
        say('Omit the set name to install all four. This does not wipe the world.');
        return;
      }
      if (!api.world?._createWorldDone) {
        say('Create the world first. No quest landmarks were added.');
        return;
      }
      let added = 0;
      for (const [name, id] of SETS) {
        if (choice && choice !== name) continue;
        const seed = api.systems?.worldContentSeeds?.get(id);
        if (!seed) { say(name + ' is unavailable. Check the script registry.'); continue; }
        try {
          const result = seed.apply();
          added += result.added ?? 0;
          say(name + ' — added ' + (result.added ?? 0) + ', failed ' + (result.failed ?? 0));
        } catch (error) {
          api.log?.('[questlandmarks] ' + id + ' failed: ' + error.message);
          say(name + ' failed. Check the server log before retrying.');
        }
      }
      if (!added) return;
      const refresh = api.ctx?.handlers?.refreshSurroundings;
      if (typeof refresh === 'function') for (const mob of api.game.allMobiles()) {
        if (!mob.client) continue;
        try { refresh(mob.client); }
        catch (error) { api.log?.('[questlandmarks] refresh failed: ' + error.message); }
      }
      if (!api.persistence?.requestSave) {
        say('Landmarks added in memory. Save the world before restarting.');
        return;
      }
      const failed = error => {
        api.log?.('[questlandmarks] save failed: ' + error.message);
        say('Save failed. The new landmarks remain in memory. Save again before restarting.');
      };
      try {
        const save = api.persistence.requestSave(api.world,api.persistence.saveDir);
        save?.catch?.(failed);
        say('World save requested.');
      } catch (error) { failed(error); }
    },
  });
  return () => api.commands.unregister('questlandmarks');
}
