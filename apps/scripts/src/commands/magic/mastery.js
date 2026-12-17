// Browse the live spell catalogue and use the same dispatcher as the
// spellbook, including target cursors, cooldowns and mana costs.
const SCHOOLS = ['bard', 'melee', 'caster', 'ranged', 'tame'];
const normalize = value => String(value).toLowerCase().replace(/[\s-]/g, '');

export default function register(api) {
  if (!api.commands) return () => {};
  api.commands.register({
    name: 'mastery', access: 'Player',
    help: '[mastery list <bard|melee|caster|ranged|tame> | learn <name> | use <name> | gump',
    run({ state, sender }, args = []) {
      const say = text => state.sendSystemMessage(text);
      const action = (args[0] ?? 'list').toLowerCase();
      if (action === 'gump') return say('@@OPEN_MASTERY_GUMP@@');
      const selector = args.slice(1).join(' ').trim().toLowerCase();
      const catalogue = api.systems?.spells;
      const lessons = api.systems?.masteryAbilities;
      if (!catalogue?.spellsBySchool || !lessons?.masteryLesson) return say('Mastery lessons are unavailable.');
      const entries = [...catalogue.spellsBySchool('mastery'), ...catalogue.spellsBySchool('bard-mastery')]
        .map(def => ({ def, lesson: lessons.masteryLesson(sender, def) }))
        .filter(row => row.lesson);
      function describe(def, lesson) {
        say(`Mastery (${lesson.school}) #${def.id} ${def.name} | ${lesson.cost} mana | ${lesson.status} | ${lesson.hint}`);
      }
      if (action === 'list') {
        const school = selector || 'bard';
        if (!SCHOOLS.includes(school)) return say(`Choose a school: ${SCHOOLS.join(', ')}.`);
        say(`[mastery list ${school} — [mastery learn <id> or [mastery use <id>. Web: [mastery gump`);
        for (const row of entries) if (row.lesson.school === school) describe(row.def, row.lesson);
        return;
      }
      const row = entries.find(({ def }) => String(def.id) === selector || normalize(def.name) === normalize(selector));
      if (!row || (action !== 'learn' && action !== 'use')) return say('Use [mastery list <school>, learn <id> or use <id>.');
      if (state.mobile !== sender || sender.ghost || sender.dead || !(sender.hp > 0)) return say('You must be alive.');
      const { def, lesson } = row;
      if (action === 'learn' && lesson.status === 'Learn') {
        const unlocked = new Set(sender.masteryUnlocked ?? []);
        unlocked.add(lesson.tag);
        sender.masteryUnlocked = unlocked;
        api.world.markEntityProperties?.(sender, 'mobile');
        say(`You have learned ${def.name}.`);
        return describe(def, lessons.masteryLesson(sender, def));
      }
      if (action !== 'use' || !lesson.usable) return describe(def, lesson);
      const dispatch = api.ctx?.handlers?.dispatchCast;
      if (!dispatch) return say('Mastery casting is unavailable.');
      dispatch(state, def.id);
    },
  });
  return () => api.commands.unregister('mastery');
}
