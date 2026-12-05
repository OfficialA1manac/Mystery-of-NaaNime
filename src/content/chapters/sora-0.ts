// DRAFT — Chapter 0 for #002 The Wonderer (Amane Sora). The same night as Rai's Chapter 0, from her side.
import type { Chapter } from '../../engine/types';

const RAI = 'kurogane-rai', SORA = 'amane-sora';

export const sora0: Chapter = {
  id: 'sora-0', characterId: SORA, title: 'The Girl Who Fell Upward', arc: 'Chapter 0', kind: 'written', start: 'wake',
  nodes: {
    wake: {
      id: 'wake', art: 'rest',
      scene: { set: 'clockshop', shot: 'wide', cast: [{ id: SORA, pos: 'center' }] },
      text: [
        '{{name}} wakes on a wooden floor.',
        'She doesn\'t remember falling asleep. There was nothing before this to fall asleep from.',
        'Clocks on every wall, all stopped at the same minute. In her hand, a torn page. The torn edge is still warm.',
      ],
      next: 'stones',
    },
    stones: {
      id: 'stones', art: 'power',
      scene: { set: 'clockshop', shot: 'medium', cast: [{ id: SORA, pos: 'center', state: 'power' }], focus: SORA },
      text: [
        'When she stands, the broken chimney stones stand with her.',
        'They lift off the floor and circle her, slowly, like they\'ve been waiting to be asked.',
        'It doesn\'t feel like a power. It feels like remembering how to breathe.',
      ],
      choices: [
        { id: 'play', text: 'Spin them faster.', hint: 'Gravity Field', effects: [{ stat: 'mastery.gravity', add: 1 }], to: 'window' },
        { id: 'still', text: 'Let them settle. Listen.', effects: [{ stat: 'alignment', add: -5 }], to: 'listen' },
      ],
    },
    listen: {
      id: 'listen', art: 'rest',
      scene: { set: 'clockshop', shot: 'close', focus: SORA },
      text: [
        'Under the silence of the stopped clocks, something is ticking. Very quietly.',
        'It\'s coming from the page.',
      ],
      effects: [{ thread: 'page-ticks', open: true }],
      next: 'window',
    },
    window: {
      id: 'window', art: 'rest',
      scene: { set: 'harbour', shot: 'wide', cast: [{ id: SORA, pos: 'center' }] },
      text: [
        'Through the dusty window: a lighthouse on the far cliff.',
        'Its beam is a five-point star. Every time it passes, the whole town holds still for a heartbeat.',
        'Every time but one. It never touched her.',
      ],
      timer: { seconds: 14, default: 'wait' },
      choices: [
        { id: 'wait', text: 'Stay. Whoever keeps that light will come.', effects: [{ stat: 'bond.kurogane-rai', add: 10 }], to: 'arrive', key: true },
        { id: 'jump', text: 'Fold space. Go look.', hint: 'Fold · +1 Echo', effects: [{ stat: 'cost', add: 8 }, { stat: 'mastery.fold', add: 1 }], to: 'echo', key: true },
      ],
    },
    echo: {
      id: 'echo', art: 'second',
      scene: { set: 'gatehouse', shot: 'wide', cast: [{ id: SORA, pos: 'center', state: 'second' }] },
      text: [
        'She folds. Wind in her face. The beam sweeps past, close enough to touch.',
        'Then she\'s back on the shop floor, as if the story pulled her home.',
        'On the cliff, a faint copy of her stays a few seconds longer, looking back. An Echo.',
        'She isn\'t sure it wanted to come back.',
      ],
      next: 'arrive',
    },
    arrive: {
      id: 'arrive', art: 'rest',
      scene: { set: 'clockshop', shot: 'wide', cast: [{ id: SORA, pos: 'right' }, { id: RAI, pos: 'left' }] },
      text: [
        'The door opens.',
        'White hair. A navy coat covered in clouds. He looks at the clocks like they hurt.',
        'His eyes have black stars in them. The page in her hand goes warm again.',
      ],
      timer: { seconds: 12, default: 'greet' },
      choices: [
        { id: 'greet', text: '"You\'re the one with the star eyes."', effects: [{ stat: 'bond.kurogane-rai', add: 10 }], to: 'page' },
        { id: 'hide', text: 'Hide the page in your shoe.', effects: [{ flag: 'page_hidden', set: true }, { stat: 'alignment', add: 5 }], to: 'page', key: true },
      ],
    },
    page: {
      id: 'page', art: 'rest',
      scene: { clocks: 'running', set: 'clockshop', shot: 'medium', cast: [{ id: SORA, pos: 'right' }, { id: RAI, pos: 'left' }], focus: RAI },
      text: [
        'He stares at the handwriting for a long time. Something in his face closes, like a door.',
        'Then every clock starts ticking at once.',
        '[White Coat] Little page. Come here.',
      ],
      timer: { seconds: 8, default: 'up' },
      choices: [
        { id: 'up', text: 'Grab him. Fall upward.', hint: 'Fold · +1 Echo', effects: [{ stat: 'cost', add: 8 }, { stat: 'bond.kurogane-rai', add: 20 }], to: 'escape', key: true },
        { id: 'stones', text: 'Throw every stone at the white coat.', hint: 'Gravity Field', effects: [{ stat: 'mastery.gravity', add: 1 }, { stat: 'alignment', add: 10 }], to: 'barrage', key: true },
      ],
    },
    barrage: {
      id: 'barrage', art: 'power',
      scene: { clocks: 'running', set: 'clockshop', shot: 'medium', cast: [{ id: SORA, pos: 'right', state: 'power' }, { id: RAI, pos: 'left' }], focus: SORA },
      text: [
        'Every stone in the room answers at once.',
        'They hit the white coat like a storm — and pass through him, turning to static where they touch.',
        '[Rai] Up. Now!',
      ],
      next: 'escape',
    },
    escape: {
      id: 'escape', art: 'second',
      scene: { set: 'sky', shot: 'wide', cast: [{ id: SORA, pos: 'right', state: 'second' }, { id: RAI, pos: 'left', state: 'power' }] },
      text: [
        'The roof folds like paper and they\'re through it. Rising. The town shrinking below.',
        '[Sora] Sora. My name is Sora.',
        'It seems important that someone knows it.',
        'Below them, a street turns white. The page is still ticking.',
      ],
      end: { summary: 'Sora woke in the stopped clock shop, found the GateKeeper, and fell upward with him away from the man in the white coat.', nextChapter: 'arc1-breach' },
    },
  },
};
