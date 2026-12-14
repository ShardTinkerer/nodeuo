const topics = [
  ['Equipment', 'Double-click your character to open the paperdoll. Drag an item from your backpack onto your character to equip it. Drag it back to your pack to remove it.'],
  ['Targeting', 'When the cursor turns into a crosshair, select the character, object or location requested by your action. Press Escape to cancel the target.'],
  ['Skills', 'Open Skills and use the lock next to a skill to change its training direction. Lock a skill to keep its current value.'],
  ['Containers', 'Double-click your backpack to see its contents. Drag an item onto another bag to put it inside. Stay close to a chest while moving its contents.'],
  ['Getting help', 'Use the Help button to contact staff. Include where the problem occurred and what happened. Type [where to check your current location.'],
];
const pages = Object.freeze(topics.map(([title, body]) => title + '\n\n' + body));

export default function register(api) {
  if (!api.commands) return () => {};
  api.commands.register({
    name: 'tips',
    access: 'Player',
    help: '[tips — browse tips for new players.',
    run({ state }) {
      state.openMenu({
        title: 'Choose a topic',
        items: topics.map(([title]) => title),
        onResponse: (client, index) => client.showTips(pages, index),
      });
    },
  });
  return () => api.commands.unregister('tips');
}
