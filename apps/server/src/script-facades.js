// Narrow extensions of engine modules exposed to content scripts.
export function createScriptItemsFacade(items, world, properties) {
  return Object.freeze({
    ...items,
    invalidateProps(serial) {
      const key = serial >>> 0;
      let nudged = 0;
      for (const state of world.propertyObservers?.(key) ?? []) {
        if (!state?.ctx?.propertyProvider) continue;
        try {
          const result = state.ctx.propertyProvider(key, state);
          if (!result?.entries) continue;
          properties.nudge(state, key, properties.computeHash(result.entries));
          nudged++;
        } catch { /* one stale observer must not block the mutation */ }
      }
      return nudged;
    },
  });
}

export function createScriptQuestsFacade(questSystem) {
  return Object.freeze({
    ...questSystem,
    register: questSystem.registerQuest,
    has: (id) => !!questSystem.getQuest(id),
  });
}
