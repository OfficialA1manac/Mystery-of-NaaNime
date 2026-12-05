// DRAFT — Chapter 0 for #001 The Fool (Kurogane Rai). Ends where Arc I "The Breach" begins.
import type { Chapter } from '../../engine/types';

export const rai0: Chapter = {
  id: 'rai-0', characterId: 'kurogane-rai', title: 'The Light That Counts Crossings', arc: 'Chapter 0', kind: 'written', start: 'gatehouse',
  nodes: {
    gatehouse: {
      id: 'gatehouse', art: 'rest',
      text: [
        'The Gatehouse never sleeps, so neither does {{name}}.',
        'From the lamp room he watches the five-point beam sweep the Margin. Every story that crosses into Kanon passes through that light, and he feels each one like a coin dropped into a jar.',
        'Tonight the jar is quiet. Then, at 3:12 a.m., something crosses that never touched the light at all.',
      ],
      next: 'feel',
    },
    feel: {
      id: 'feel', art: 'rest',
      text: ['It lands somewhere in the old harbour district of Minamisato. Not through a gate. Around one. Nothing has ever done that.'],
      choices: [
        { id: 'go-now', text: 'Go now. Whatever it is, it should not exist.', effects: [{ stat: 'alignment', add: -5 }], to: 'harbour', key: true },
        { id: 'foresight', text: 'Look ahead first — read where this night is going.', hint: 'Sapphire Gate · fatigue', effects: [{ stat: 'mastery.time', add: 1 }], to: 'foresight' },
      ],
    },
    foresight: {
      id: 'foresight', art: 'power',
      text: [
        'Blue light fills his eyes. Futures fan out like pages in wind.',
        'In most of them he finds a girl on the floor of a stopped clock shop — his father\'s shop. In one of them, a man in a white coat finds her first.',
      ],
      effects: [{ flag: 'saw_white_coat', set: true }],
      next: 'harbour',
    },
    harbour: {
      id: 'harbour', art: 'rest',
      text: [
        'Minamisato at night smells of salt and diesel. The clock shop has been boarded up for four years. He has not set foot inside since the winter it went quiet.',
        'The door is open. Every clock on the wall is still stopped at 3:12.',
      ],
      choices: [
        { id: 'enter', text: 'Go in.', to: 'shop' },
        { id: 'kai', text: 'Call Kai first. He lives two streets away.', effects: [{ stat: 'bond.minato-kai', add: 10 }, { thread: 'kai-secret', open: true }], to: 'kai', key: true },
      ],
    },
    kai: {
      id: 'kai', art: 'rest',
      text: [
        'Kai answers on the first ring, as if he was awake waiting. He goes quiet when Rai says "the shop."',
        '"Don\'t go in alone," Kai says. Then, too fast: "I mean — it\'s late." He hangs up before Rai can ask what he meant.',
      ],
      next: 'shop',
    },
    shop: {
      id: 'shop', art: 'rest',
      text: [
        'A girl is sitting in the middle of the floor where the workbench used to be. Short dark hair, a red shirt, a torn page held against her chest like it might fly away.',
        'The stones of the broken chimney are hanging in the air around her, perfectly still, as if gravity forgot them.',
        '"You\'re the one with the star eyes," she says. "The book said you\'d come."',
      ],
      choices: [
        { id: 'book', text: '"What book?"', to: 'book' },
        { id: 'stop', text: 'Stop time and take the page from her hand.', hint: 'Sapphire Gate', if: { stat: 'alignment', op: '>=', value: -20 }, effects: [{ stat: 'alignment', add: 15 }, { stat: 'bond.amane-sora', add: -20 }], to: 'stop', key: true },
        { id: 'sit', text: 'Sit down across from her and wait.', effects: [{ stat: 'bond.amane-sora', add: 15 }, { stat: 'alignment', add: -5 }], to: 'book', key: true },
      ],
    },
    stop: {
      id: 'stop', art: 'power',
      text: [
        'The world goes blue and silent. Rai reaches for the page —',
        'and the girl is not there. She is behind him, mid-blink, inside his stopped time. "That\'s rude," she says. Nothing has ever moved in his Stillpoint before.',
      ],
      effects: [{ flag: 'sora_ignores_stillpoint', set: true }],
      next: 'book',
    },
    book: {
      id: 'book', art: 'rest',
      text: [
        '"A children\'s book," she says. "About a girl who falls upward. It was never finished." She turns the page over. Rai knows the handwriting before he can stop himself.',
        'His mother\'s.',
      ],
      choices: [
        { id: 'truth', text: 'Tell her who wrote it.', effects: [{ stat: 'bond.amane-sora', add: 10 }, { thread: 'quiet-night', open: true }], to: 'redactor', key: true },
        { id: 'lie', text: 'Say nothing. Ask her name instead.', effects: [{ flag: 'hid_mother', set: true }], to: 'redactor' },
        { id: 'rewrite', text: 'Make the page fiction again — send it back where it came from.', hint: 'Violet Ascension · costs a memory', effects: [{ stat: 'cost', add: 10 }, { stat: 'mastery.rewrite', add: 1 }, { stat: 'alignment', add: 20 }], to: 'refuse', key: true },
      ],
    },
    refuse: {
      id: 'refuse', art: 'second',
      text: [
        'Violet light. He reaches into the page to unwrite it, and it refuses him — the first thing in four years that has.',
        'Something leaves him instead: the sound of his mother laughing in the kitchen. He knows he had it a moment ago. He cannot remember what it sounded like.',
      ],
      next: 'redactor',
    },
    redactor: {
      id: 'redactor', art: 'rest',
      text: [
        'Every stopped clock in the shop starts ticking at once.',
        'In the doorway stands a man in a long white coat spattered with red ink. White hair. Eyes like empty rings. "GateKeeper," he says pleasantly. "I\'ll take the girl and the page. You can go back to counting coins."',
      ],
      choices: [
        { id: 'fight', text: 'Step between them. Blue, then violet.', hint: 'Both forms', effects: [{ stat: 'bond.amane-sora', add: 15 }, { stat: 'cost', add: 5 }], to: 'flee', key: true },
        { id: 'run', text: 'Grab her hand. "Can you fall upward with two?"', effects: [{ stat: 'bond.amane-sora', add: 20 }, { stat: 'alignment', add: -5 }], to: 'flee', key: true },
        { id: 'ask', text: '"Who sent you?"', to: 'ask' },
      ],
    },
    ask: {
      id: 'ask', art: 'power',
      text: [
        '"An editor," the man says, and smiles as if that is a joke. "My name is Shirogane. You won\'t remember it. People don\'t."',
        'He raises a sword shaped like a pen nib, and the shop wall behind Rai turns to white static.',
      ],
      effects: [{ flag: 'knows_kyo', set: true }],
      next: 'flee',
    },
    flee: {
      id: 'flee', art: 'second',
      text: [
        'The roof of the clock shop folds like paper. The girl — "Sora," she shouts, "my name is Sora!" — pulls them both upward through it, and Minamisato drops away beneath their feet.',
        'Behind them a whole street goes white and silent. Ahead, the Gatehouse beam sweeps the sky, and for the first time in four years Rai is not the one deciding who crosses.',
      ],
      end: { summary: 'Rai found Sora in his father\'s shop, saw his mother\'s handwriting on her page, and escaped a Redactor in a white coat.', nextChapter: 'arc1-breach' },
    },
  },
};
