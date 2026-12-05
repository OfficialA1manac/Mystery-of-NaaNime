// DRAFT — Chapter 0 for #001 The Fool (Kurogane Rai). Ends where Arc I "The Breach" begins.
// Each string in `text` is one beat on screen. "[Name] line" is spoken dialogue (subtitle with speaker).
import type { Chapter } from '../../engine/types';

const RAI = 'kurogane-rai', SORA = 'amane-sora';

export const rai0: Chapter = {
  id: 'rai-0', characterId: RAI, title: 'The Light That Counts Crossings', arc: 'Chapter 0', kind: 'written', start: 'gatehouse',
  nodes: {
    gatehouse: {
      id: 'gatehouse', art: 'rest',
      scene: { set: 'gatehouse', shot: 'wide', cast: [{ id: RAI, pos: 'center' }] },
      text: [
        'The Gatehouse never sleeps. So neither does {{name}}.',
        'Every story that crosses into Kanon passes through the lighthouse beam. He feels each one land, like a coin dropped into a jar.',
        'Tonight the jar is quiet.',
      ],
      next: 'feel',
    },
    feel: {
      id: 'feel', art: 'rest',
      scene: { set: 'gatehouse', shot: 'close', focus: RAI },
      text: [
        '3:12 a.m.',
        'Something crosses that never touched the light at all.',
        '[Rai] …That\'s not possible.',
      ],
      timer: { seconds: 12, default: 'go-now' },
      choices: [
        { id: 'go-now', text: 'Go now.', hint: 'Whatever it is, it should not exist', effects: [{ stat: 'alignment', add: -5 }], to: 'harbour', key: true },
        { id: 'foresight', text: 'Read the future first.', hint: 'Sapphire Gate · fatigue', effects: [{ stat: 'mastery.time', add: 1 }], to: 'foresight' },
      ],
    },
    foresight: {
      id: 'foresight', art: 'power',
      scene: { set: 'gatehouse', shot: 'close', cast: [{ id: RAI, pos: 'center', state: 'power' }], focus: RAI },
      text: [
        'Blue fire fills his eyes. Futures fan out like pages in the wind.',
        'In most of them, a girl on the floor of a stopped clock shop. His father\'s shop.',
        'In one of them, a man in a white coat finds her first.',
      ],
      effects: [{ flag: 'saw_white_coat', set: true }],
      next: 'harbour',
    },
    harbour: {
      id: 'harbour', art: 'rest',
      scene: { set: 'harbour', shot: 'wide', cast: [{ id: RAI, pos: 'center' }] },
      text: [
        'Minamisato. Salt, diesel and fog.',
        'The clock shop has been boarded up for four years. He has not stepped inside since the winter the house went quiet.',
        'The door is open.',
      ],
      choices: [
        { id: 'enter', text: 'Go in.', to: 'shop' },
        { id: 'kai', text: 'Call Kai first.', hint: 'He lives two streets away', effects: [{ stat: 'bond.minato-kai', add: 10 }, { thread: 'kai-secret', open: true }], to: 'kai', key: true },
      ],
    },
    kai: {
      id: 'kai', art: 'rest',
      scene: { set: 'harbour', shot: 'close', focus: RAI },
      text: [
        'Kai answers on the first ring. Like he was awake. Waiting.',
        '[Kai] Don\'t go in alone.',
        '[Kai] I mean — it\'s late. Just… be careful.',
        'He hangs up before Rai can ask what he meant.',
      ],
      next: 'shop',
    },
    shop: {
      id: 'shop', art: 'rest',
      scene: { set: 'clockshop', shot: 'wide', cast: [{ id: RAI, pos: 'left' }, { id: SORA, pos: 'right', state: 'power' }] },
      text: [
        'Every clock on the wall is stopped at 3:12.',
        'A girl sits where the workbench used to be, a torn page held to her chest. Chimney stones hang in the air around her, as if gravity forgot them.',
        '[Sora] You\'re the one with the star eyes.',
        '[Sora] The book said you\'d come.',
      ],
      timer: { seconds: 15, default: 'book' },
      choices: [
        { id: 'book', text: '"What book?"', to: 'book' },
        { id: 'stop', text: 'Stop time. Take the page.', hint: 'Sapphire Gate', if: { stat: 'alignment', op: '>=', value: -20 }, effects: [{ stat: 'alignment', add: 15 }, { stat: 'bond.amane-sora', add: -20 }], to: 'stop', key: true },
        { id: 'sit', text: 'Sit down across from her. Wait.', effects: [{ stat: 'bond.amane-sora', add: 15 }, { stat: 'alignment', add: -5 }], to: 'book', key: true },
      ],
    },
    stop: {
      id: 'stop', art: 'power',
      scene: { set: 'clockshop', shot: 'medium', cast: [{ id: RAI, pos: 'left', state: 'power' }, { id: SORA, pos: 'right' }], focus: RAI },
      text: [
        'The world goes blue and silent. The stones stop mid-spin. Dust hangs like stars.',
        'Rai reaches for the page —',
        '— and she isn\'t there. She\'s behind him. Moving. Inside his Stillpoint.',
        '[Sora] That\'s rude.',
      ],
      effects: [{ flag: 'sora_ignores_stillpoint', set: true }],
      next: 'book',
    },
    book: {
      id: 'book', art: 'rest',
      scene: { set: 'clockshop', shot: 'medium', cast: [{ id: RAI, pos: 'left' }, { id: SORA, pos: 'right' }], focus: SORA },
      text: [
        '[Sora] A children\'s book. About a girl who falls upward. It was never finished.',
        'She turns the page over. He knows the handwriting before he can stop himself.',
        'His mother\'s.',
      ],
      timer: { seconds: 15, default: 'lie' },
      choices: [
        { id: 'truth', text: 'Tell her who wrote it.', effects: [{ stat: 'bond.amane-sora', add: 10 }, { thread: 'quiet-night', open: true }], to: 'redactor', key: true },
        { id: 'lie', text: 'Say nothing.', hint: 'Ask her name instead', effects: [{ flag: 'hid_mother', set: true }], to: 'redactor' },
        { id: 'rewrite', text: 'Unwrite the page.', hint: 'Violet Ascension · costs a memory', effects: [{ stat: 'cost', add: 10 }, { stat: 'mastery.rewrite', add: 1 }, { stat: 'alignment', add: 20 }], to: 'refuse', key: true },
      ],
    },
    refuse: {
      id: 'refuse', art: 'second',
      scene: { set: 'clockshop', shot: 'close', cast: [{ id: RAI, pos: 'left', state: 'second' }, { id: SORA, pos: 'right' }], focus: RAI },
      text: [
        'Violet light. He reaches into the page to unwrite it.',
        'It refuses him. The first thing in four years that has.',
        'Something leaves him instead: the sound of his mother laughing in the kitchen.',
        'He had it a moment ago. He can\'t remember what it sounded like.',
      ],
      next: 'redactor',
    },
    redactor: {
      id: 'redactor', art: 'rest',
      scene: { clocks: 'running', set: 'clockshop', shot: 'wide', cast: [{ id: RAI, pos: 'left' }, { id: SORA, pos: 'right' }] },
      text: [
        'Every stopped clock in the shop starts ticking at once.',
        'A man stands in the doorway. Long white coat, spattered with red ink. Eyes like empty rings.',
        '[White Coat] GateKeeper. I\'ll take the girl and the page.',
        '[White Coat] You can go back to counting coins.',
      ],
      timer: { seconds: 10, default: 'ask' },
      choices: [
        { id: 'fight', text: 'Step between them.', hint: 'Blue, then violet', effects: [{ stat: 'bond.amane-sora', add: 15 }, { stat: 'cost', add: 5 }], to: 'clash', key: true },
        { id: 'run', text: '"Can you fall upward with two?"', effects: [{ stat: 'bond.amane-sora', add: 20 }, { stat: 'alignment', add: -5 }], to: 'flee', key: true },
        { id: 'ask', text: '"Who sent you?"', to: 'ask' },
      ],
    },
    clash: {
      id: 'clash', art: 'second',
      scene: { clocks: 'running', set: 'clockshop', shot: 'medium', cast: [{ id: RAI, pos: 'left', state: 'second' }, { id: SORA, pos: 'right', state: 'power' }], focus: RAI },
      text: [
        'Blue — the white coat freezes mid-step. Violet — the doorway becomes a painting of a doorway.',
        'It holds for three heartbeats. Then white static eats the paint from the inside.',
        '[Sora] Hold on to me!',
      ],
      next: 'flee',
    },
    ask: {
      id: 'ask', art: 'power',
      scene: { clocks: 'running', set: 'clockshop', shot: 'close', focus: RAI },
      text: [
        '[White Coat] An editor.',
        'He smiles, like that\'s a joke.',
        '[White Coat] My name is Shirogane. You won\'t remember it. People don\'t.',
        'He raises a sword shaped like a pen nib. The wall behind Rai turns to white static.',
      ],
      effects: [{ flag: 'knows_kyo', set: true }],
      next: 'flee',
    },
    flee: {
      id: 'flee', art: 'second',
      scene: { set: 'sky', shot: 'wide', cast: [{ id: RAI, pos: 'left', state: 'power' }, { id: SORA, pos: 'right', state: 'second' }] },
      text: [
        'The roof folds like paper. She pulls them both up through it.',
        '[Sora] Sora! My name is Sora!',
        'Minamisato drops away beneath their feet. Behind them, a whole street goes white and silent.',
        'For the first time in four years, the GateKeeper is not the one deciding who crosses.',
      ],
      end: { summary: 'Rai found Sora in his father\'s shop, saw his mother\'s handwriting on her page, and escaped a Redactor in a white coat.', nextChapter: 'arc1-breach' },
    },
  },
};
