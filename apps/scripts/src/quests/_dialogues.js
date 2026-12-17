// Quest-giver dialogue trees — registered through the
// `quest-conversation` engine. Each `kind` matches an NPC kind we
// spawn (Uzeraan, Morganna, Emino, Haochi, BardMaster, etc.) so the
// runtime maps a click on the NPC → conversation.
//
// Designed to be data-only — every tree is a flat list of `nodes` with
// `id`, `text`, optional `choices` / `keywords`, optional onEnter.

import { gatherMLProgress } from './_gather.js';
import { FIELD_ROUTES } from './_fieldwork.js';

export default function register(api) {
  const reg = api.systems?.questConversation?.registerConversation
    ?? api.questConversation?.registerConversation;
  if (!reg) {
    api.log?.('quests/_dialogues: questConversation engine missing');
    return () => {};
  }

  // ---------------------------------------------------------------------
  //  Helper to grant the quest when the player picks "accept".
  // ---------------------------------------------------------------------
  function grantQuest(ctx, questId) {
    const offer = api.systems?.mlQuests?.offer ?? api.mlQuests?.offer;
    if (!offer) return;
    const result = offer(ctx.playerState.mobile ?? ctx.playerState, questId);
    if (result?.ok) ctx.playerState.sendSystemMessage?.('Quest accepted: ' + result.def.title + '. See [mlquest guide ' + questId + '.');
    else if (result?.reason === 'already-completed') ctx.playerState.sendSystemMessage?.('You have already completed this quest.');
    else if (result?.reason === 'reward-pending') ctx.playerState.sendSystemMessage?.('Claim your previous reward first.');
  }

  // A return conversation can only satisfy the objective offered here.
  // Recheck the player's backpack even if a journal window is still open.
  function report(ctx, id, keyword) {
    const ml = api.mlQuests ?? api.systems?.mlQuests;
    const mob = ctx.playerState.mobile ?? ctx.playerState;
    const row = mob.mlQuests?.find(q => q.id === id && !q.turnedIn);
    const def = ml?.getQuest?.(id);
    if (!row || !def || !ctx.npc?.serial) return false;
    gatherMLProgress(api, mob, row, def);
    for (const goal of def.objectives) {
      const key = goal.type === 'collect' ? goal.itemType : goal.kind;
      if (goal.type !== 'talk' && (row.progress[goal.type + ':' + key] ?? 0) < (goal.count ?? 1)) return false;
    }
    ml.trackTalk(mob, ctx.npc.serial, keyword, id);
    return row.completed;
  }

  // =====================================================================
  //  Uzeraan — Haven tutorial Human starter
  // =====================================================================
  reg('Uzeraan', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Welcome to Haven, traveler. Dark times have come upon us — orcs raid the eastern shore, and the Mana Crystal has been stolen. Will you help me?",
        choices: [
          { key: 'accept', text: 'I will help.', next: 'accepted' },
          { key: 'decline', text: 'Not today.',  next: 'farewell' },
          { key: 'orcs',    text: 'Tell me about the orcs.', next: 'lore-orcs' },
          { key: 'thank you', text: 'I have recovered the crystal. Thank you.',
            next: ctx => report(ctx, 'uzeraan-turmoil', 'thank you') ? 'report' : 'reminder' },
        ],
      },
      { id: 'accepted',
        text: FIELD_ROUTES['uzeraan-turmoil'].hint,
        onEnter: (ctx) => grantQuest(ctx, 'uzeraan-turmoil'),
        terminal: true,
      },
      { id: 'farewell',
        text: "Then walk in peace. Return when you have a stout heart.",
        terminal: true,
      },
      { id: 'report', text: 'Haven owes you a debt. Claim your reward with [mlquest turn uzeraan-turmoil.', terminal: true },
      { id: 'reminder', text: 'I still need the crystal and news of the five Orc Bombers.', terminal: true },
      { id: 'lore-orcs',
        text: "They came from the moors when the new moon turned blood-red. Their shaman-priest Goug-Khan leads them. Do not engage him alone.",
        nextDefault: 'greet',
      },
    ],
  });

  // =====================================================================
  //  Morganna — Necromancer trainer (Dark Tides)
  // =====================================================================
  reg('Morganna', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Hush, child. The plague spreads. The Lich Lord stirs in his tomb. Tell me — do you know fear?",
        choices: [
          { key: 'accept',  text: 'I will face the lich.', next: 'accepted' },
          { key: 'decline', text: 'I will not.',           next: 'farewell' },
          { key: 'plague',  text: 'What is this plague?',   next: 'lore-plague' },
          { key: 'lich',    text: 'Tell me about the lich.', next: 'lore-lich' },
        ],
      },
      { id: 'accepted',
        text: FIELD_ROUTES['dark-tides'].hint,
        onEnter: (ctx) => grantQuest(ctx, 'dark-tides'),
        terminal: true,
      },
      { id: 'farewell',
        text: "The shadows will remember your refusal.",
        terminal: true,
      },
      { id: 'lore-plague',
        text: "Born of dark magic. The wells run black, and the dead walk by night.",
        nextDefault: 'greet',
      },
      { id: 'lore-lich',
        text: "He was once a paladin. Now he is what we fight against. His phylactery is hidden in the deep crypt.",
        nextDefault: 'greet',
      },
    ],
  });

  // =====================================================================
  //  Emino — Samurai Empire tutorial
  // =====================================================================
  reg('Emino', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Bow, gaijin. The Honor Sword has been stolen by outcasts. Will you reclaim it for my house?",
        choices: [
          { key: 'accept',   text: 'I shall.', next: 'accepted' },
          { key: 'decline',  text: 'I cannot.', next: 'farewell' },
          { key: 'sword',    text: 'Tell me of the sword.', next: 'lore-sword' },
          { key: 'outcasts', text: 'Who are the outcasts?', next: 'lore-outcasts' },
        ],
      },
      { id: 'accepted',
        text: FIELD_ROUTES['eminos-undertaking'].hint,
        onEnter: (ctx) => grantQuest(ctx, 'eminos-undertaking'),
        terminal: true,
      },
      { id: 'farewell',
        text: "Then leave. The sword will return on the back of a worthier hand.",
        terminal: true,
      },
      { id: 'lore-sword',
        text: "Forged a thousand years ago by Master Hidenobu. It cuts iron as if it were paper.",
        nextDefault: 'greet',
      },
      { id: 'lore-outcasts',
        text: "Samurai who broke their bushido. Dishonored, exiled, and now bandits.",
        nextDefault: 'greet',
      },
    ],
  });

  // =====================================================================
  //  Haochi — Bushido master (Haochi's Trials)
  // =====================================================================
  reg('Haochi', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "You wish to walk the Way of the Warrior? You must complete three trials: Discipline, Courage, Honor.",
        choices: [
          { key: 'accept',  text: 'I am ready.',  next: 'accepted' },
          { key: 'decline', text: 'Not yet.',      next: 'farewell' },
          { key: 'trials',  text: 'What trials?',  next: 'lore-trials' },
        ],
      },
      { id: 'accepted',
        text: "Slay five Oni for Discipline. Slay five Fan Dancers for Courage. Then visit the Shrine of Honor.",
        onEnter: (ctx) => grantQuest(ctx, 'haochis-trials'),
        terminal: true,
      },
      { id: 'farewell',
        text: "Return when your blade is sharp.",
        terminal: true,
      },
      { id: 'lore-trials',
        text: "Discipline: master your fear. Courage: face what you fear. Honor: do not strike a fallen foe.",
        nextDefault: 'greet',
      },
    ],
  });

  // =====================================================================
  //  Bard Master — generic mastery quest giver
  // =====================================================================
  reg('BardMaster', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Have you come to learn a Mastery? Each is taught by a different score. Which calls to you?",
        choices: [
          { key: 'inspire',     text: 'Inspire',     next: ctx => report(ctx, 'bard-mastery-inspire', 'inspire') ? 'played' : 'q-inspire' },
          { key: 'invigorate',  text: 'Invigorate',  next: ctx => report(ctx, 'bard-mastery-invigorate', 'invigorate') ? 'played' : 'q-invigorate' },
          { key: 'resilience',  text: 'Resilience',  next: ctx => report(ctx, 'bard-mastery-resilience', 'resilience') ? 'played' : 'q-resilience' },
          { key: 'perseverance',text: 'Perseverance',next: ctx => report(ctx, 'bard-mastery-perseverance', 'perseverance') ? 'played' : 'q-perseverance' },
          { key: 'tribulation', text: 'Tribulation', next: ctx => report(ctx, 'bard-mastery-tribulation', 'tribulation') ? 'played' : 'q-tribulation' },
          { key: 'despair',     text: 'Despair',     next: ctx => report(ctx, 'bard-mastery-despair', 'despair') ? 'played' : 'q-despair' },
        ],
      },
      { id: 'played', text: 'You found the score and played it well. Claim your mastery from the quest journal.', terminal: true },
      ...['inspire','invigorate','resilience','perseverance','tribulation','despair'].map((s) => ({
        id: `q-${s}`,
        text: FIELD_ROUTES['bard-mastery-' + s].hint,
        onEnter: (ctx) => grantQuest(ctx, `bard-mastery-${s}`),
        terminal: true,
      })),
    ],
  });

  // =====================================================================
  //  Tribal Shaman — Eodon main quest
  // =====================================================================
  reg('TribalShaman', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Stranger from the gate. The Myrmidex devour our valley. Will you stand with the Seven Tribes?",
        choices: [
          { key: 'accept',   text: 'I will fight.',     next: 'accepted' },
          { key: 'decline',  text: 'I cannot help.',     next: 'farewell' },
          { key: 'tribes',   text: 'Tell me of the tribes.', next: 'lore-tribes' },
          { key: 'myrmidex', text: 'What are the Myrmidex?', next: 'lore-myrmidex' },
        ],
      },
      { id: 'accepted',
        text: FIELD_ROUTES['eodon-tribesfolk'].hint,
        onEnter: (ctx) => grantQuest(ctx, 'eodon-tribesfolk'),
        terminal: true,
      },
      { id: 'farewell',
        text: "Then the Myrmidex will reach your moonstone next. Walk on.",
        terminal: true,
      },
      { id: 'lore-tribes',
        text: "Barako, Uraban, Jukari, Sakkhra, Kurak, Upa, Tigersclaw — seven peoples, seven gods.",
        nextDefault: 'greet',
      },
      { id: 'lore-myrmidex',
        text: "Insectoid swarmers from beneath the volcano. Their queen lays a thousand eggs each moon.",
        nextDefault: 'greet',
      },
    ],
  });

  // =====================================================================
  //  Librarian — Britain Library collector
  // =====================================================================
  reg('Librarian', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Welcome to the Library of Britain. We seek rare tomes — bring five, and you shall be honored.",
        choices: [
          { key: 'donate', text: 'I will gather them.', next: 'accepted' },
          { key: 'leave',  text: 'Maybe later.',         next: 'farewell' },
        ],
      },
      { id: 'accepted',
        text: FIELD_ROUTES['britain-library-collector'].hint,
        onEnter: (ctx) => grantQuest(ctx, 'britain-library-collector'),
        terminal: true,
      },
      { id: 'farewell', text: "The shelves wait patiently.", terminal: true },
    ],
  });

  // =====================================================================
  //  Mint Master — Magincia Mint collector
  // =====================================================================
  reg('MintMaster', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "The mint runs low. Donate a thousand iron ingots and you shall wear the cloak of generosity.",
        choices: [
          { key: 'donate', text: 'I will help.', next: 'accepted' },
          { key: 'leave',  text: 'Another day.',  next: 'farewell' },
        ],
      },
      { id: 'accepted',
        text: "Bring 1000 iron ingots in your backpack. Use [mlquest turn magincia-mint-collector to donate them.",
        onEnter: (ctx) => grantQuest(ctx, 'magincia-mint-collector'),
        terminal: true,
      },
      { id: 'farewell', text: "The forges wait.", terminal: true },
    ],
  });

  // =====================================================================
  //  Solen Naturalist — hive research
  // =====================================================================
  reg('SolenNaturalist', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: 'I need three intact Solen eggs for my research. Look for red or black Solen warriors.',
        choices: [
          { key: 'accept', text: 'I will collect them.', next: 'accepted' },
          { key: 'leave', text: 'Perhaps later.', next: 'farewell' },
        ],
      },
      { id: 'accepted', terminal: true,
        text: 'Keep all three eggs in your backpack. Use [mlquest turn study-of-the-solen-hive to submit them.',
        onEnter: (ctx) => grantQuest(ctx, 'study-of-the-solen-hive'),
      },
      { id: 'farewell', text: 'Watch your step in the tunnels.', terminal: true },
    ],
  });

  // =====================================================================
  //  Naturalist — Cloak of Humility virtue quest
  // =====================================================================
  reg('Naturalist', {
    entry: 'greet',
    nodes: [
      { id: 'greet',
        text: "Few seek the path of Humility. It is found not by power, but by service. Will you walk it?",
        choices: [
          { key: 'accept',  text: 'Show me the path.', next: 'accepted' },
          { key: 'decline', text: 'I am not ready.',    next: 'farewell' },
        ],
      },
      { id: 'accepted',
        text: "Speak the word 'humble' before me when you have served five strangers in need.",
        onEnter: (ctx) => grantQuest(ctx, 'cloak-of-humility'),
        keywords: ['humble'],
        nextDefault: 'finish',
      },
      { id: 'finish',
        text: "You wear the lessons of those you helped. Take this cloak. Wear it without pride.",
        terminal: true,
      },
      { id: 'farewell', text: "Walk well. The path waits.", terminal: true },
    ],
  });

  for (const [kind, id, text, keyword] of [
    ['MadAlchemist', 'heartwood-mad-scientist', 'My last experiment has started singing. Five mandrake roots should quiet it. Will you help?'],
    ['TreeKeeper', 'heartwood-tree-friend', 'The reapers have taken our young trees. Bring me three living saplings and I will plant them here.'],
    ['WitchSherry', 'witch-apprentice', 'An imp made off with my potion. A clever apprentice could bring it back.', 'apprentice'],
    ['ArchmageAcolyte', 'the-summoning', 'A fiend slipped through the circle. Help me close the breach before more follow.'],
    ['Hierophant', 'the-ritual', 'The gargoyles carried off four pieces of our altar. Will you restore it?', 'place the shards'],
    ['CovenantRunner', 'exodus-encounter', 'The Covenant needs a hand steady enough to turn the core key and a blade strong enough to stop Exodus.'],
  ]) {
    reg(kind, { entry: 'greet', nodes: [
      { id: 'greet', text, choices: [
        { key: 'accept', text: 'I will help.', next: 'accepted' },
        ...(keyword ? [{ key: keyword, text: keyword === 'apprentice' ? 'Your apprentice has the potion.' : 'Place the shards.',
          next: ctx => report(ctx, id, keyword) ? 'report' : 'reminder' }] : []),
        { key: 'decline', text: 'Perhaps later.', next: 'farewell' },
      ] },
      { id: 'accepted', text: FIELD_ROUTES[id].hint, onEnter: ctx => grantQuest(ctx, id), terminal: true },
      { id: 'report', text: 'Thank you. Claim your reward with [mlquest turn ' + id + '.', terminal: true },
      { id: 'reminder', text: FIELD_ROUTES[id].hint, terminal: true },
      { id: 'farewell', text: 'Safe travels.', terminal: true },
    ] });
  }
  api.log?.('quests/_dialogues: registered 16 conversation trees');
  return () => {};
}
