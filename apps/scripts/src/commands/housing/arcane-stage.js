// All six views share one short-lived reply token. Both classic and
// negotiated clients use the same commands and the same server checks.
const guide = {
  prism: 'Paint a stained-glass window and align its sunbeam with a rune.',
  clockwork: 'Link a trigger, conditions and timed effects. Trade patterns on scrolls.',
  demesne: 'Enter the galleries behind a house portal and edit their rooms.',
  epochs: 'Explore a harbour in two eras. Invite a partner or practise solo.',
  observatory: 'Track two moons, the comet and eclipse. Distil stellar ink.',
  theatre: 'Direct a play or buy a seat at a nearby performance.',
};
export default function register(api) {
  for (const [name, help] of Object.entries(guide)) {
    api.commands.register({
      name,
      access: 'Player',
      help: '[' + name + ' — ' + help,
      run({ state }) {
        const stage = api.systems.arcaneStage;
        if (!stage) return state.sendSystemMessage('The arcane stage is unavailable on this shard.');
        stage.open(state, name, api.gumps);
      },
    });
  }
  return () => {
    for (const name of Object.keys(guide)) api.commands.unregister(name);
  };
}
