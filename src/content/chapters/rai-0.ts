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
      play: {
        zone: 'gatehouse', objective: 'Something crossed without the light. Decide how to follow it.',
        actions: [
          { at: 'logbook', label: 'Read the crossing log', effects: [{ flag: 'read_log', set: true }],
            say: ['Every crossing for four years, in my own handwriting.', 'Tonight: nothing. But I felt it land — down in Minamisato.'] },
          { at: 'photo', label: 'Look at the photo', effects: [{ flag: 'family_photo', set: true }, { thread: 'quiet-night', open: true }],
            say: ['Mom, Dad, Hana. And me, before the white hair.', 'I keep it face down most nights.'] },
          { at: 'lamp', label: 'Read the future in the light', power: 'power', choice: 'foresight' },
          { at: 'stairs', label: 'Go down to Minamisato', choice: 'go-now' },
        ],
      },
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
        'The clock shop has been boarded up for four years. The door is open.',
      ],
      play: {
        zone: 'harbour', objective: 'Get to the clock shop at the end of the street.',
        actions: [
          { at: 'poster', label: 'Read the poster', effects: [{ flag: 'saw_poster', set: true }],
            say: ['MISSING — The Kurogane Family. Four years of rain on it.', 'Nobody in town looks at it anymore. Nobody but Kai.'] },
          { at: 'phone', label: 'Call Kai', choice: 'kai' },
          { at: 'shop-door', label: 'Go into the clock shop', choice: 'enter' },
        ],
      },
      choices: [
        { id: 'enter', text: 'Go in.', to: 'shop-enter' },
        { id: 'kai', text: 'Call Kai first.', hint: 'He lives two streets away', effects: [{ stat: 'bond.minato-kai', add: 10 }, { thread: 'kai-secret', open: true }], to: 'kai', key: true },
      ],
    },
    kai: {
      id: 'kai', art: 'rest',
      scene: { set: 'harbour', shot: 'close', cast: [{ id: RAI, pos: 'center' }], focus: RAI },
      text: [
        'Kai answers on the first ring. Like he was awake. Waiting.',
        '[Kai] Don\'t go in alone.',
        '[Kai] I mean — it\'s late. Just… be careful.',
        'He hangs up before Rai can ask what he meant.',
      ],
      next: 'shop-enter',
    },
    'shop-enter': {
      id: 'shop-enter', art: 'rest',
      scene: { set: 'clockshop', shot: 'wide', cast: [{ id: RAI, pos: 'left' }, { id: SORA, pos: 'right', state: 'power' }] },
      text: ['Every clock on the wall is stopped at 3:12.'],
      play: {
        zone: 'clockshop', objective: 'Someone is inside. Find out who.',
        actions: [
          { at: 'workbench', label: 'Look at the workbench', effects: [{ flag: 'dad_tools', set: true }],
            say: ['Dad\'s tools, exactly where he left them. Dust in the shape of his hands.'] },
          { at: 'bookshelf', label: 'Check the bookshelf', effects: [{ flag: 'emi_books', set: true }, { stat: 'cost', add: -2 }],
            say: ['Mom\'s books. One spine is blank — the one she never finished.', 'I remember her reading it to Hana. I remember. Good.'] },
          { at: 'sora', label: 'Talk to the girl', goal: true },
        ],
      },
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
        { id: 'shelf', text: '"There\'s a book on that shelf with no title."', hint: 'Found: the unfinished book', if: { flag: 'emi_books' }, effects: [{ stat: 'bond.amane-sora', add: 20 }, { thread: 'author', open: true }], to: 'redactor', key: true },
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
        { id: 'fight', text: 'Step between them.', hint: 'Fight · blue, then violet', effects: [{ stat: 'bond.amane-sora', add: 15 }], to: 'clash-fight', key: true },
        { id: 'run', text: '"Can you fall upward with two?"', effects: [{ stat: 'bond.amane-sora', add: 20 }, { stat: 'alignment', add: -5 }], to: 'flee', key: true },
        { id: 'ask', text: '"Who sent you?"', to: 'ask' },
      ],
    },
    'clash-fight': {
      id: 'clash-fight', art: 'power',
      scene: { set: 'clockshop', shot: 'wide', clocks: 'running', cast: [{ id: RAI, pos: 'left', state: 'power' }, { id: SORA, pos: 'right', state: 'power' }] },
      text: ['The white coat splits into three. Static where his edges should be.'],
      play: {
        zone: 'clockshop', objective: 'Stop the Redactors. Sapphire Gate freezes them; Violet Ascension unwrites one, at a cost.',
        actions: [],
        fight: { enemies: 3 },
        spawn: [0, 1.5, 0],
      },
      next: 'clash',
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
