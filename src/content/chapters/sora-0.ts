// DRAFT — Chapter 0 for #002 The Wonderer (Amane Sora). Runs alongside Rai's Chapter 0 from her side.
import type { Chapter } from '../../engine/types';

export const sora0: Chapter = {
  id: 'sora-0', characterId: 'amane-sora', title: 'The Girl Who Fell Upward', arc: 'Chapter 0', kind: 'written', start: 'wake',
  nodes: {
    wake: {
      id: 'wake', art: 'rest',
      text: [
        '{{name}} wakes on a wooden floor with no memory of falling asleep, because there was nothing before this to fall asleep from.',
        'Clocks cover every wall, all stopped at the same minute. In her hand is a torn page. The torn edge is still warm.',
      ],
      next: 'stones',
    },
    stones: {
      id: 'stones', art: 'power',
      text: [
        'When she stands, the broken chimney stones stand with her. They drift up off the floor and circle her slowly, like they have been waiting to be asked.',
        'It feels less like a power and more like remembering how to breathe.',
      ],
      choices: [
        { id: 'play', text: 'Spin them faster. See what they can do.', effects: [{ stat: 'mastery.gravity', add: 1 }], to: 'window' },
        { id: 'still', text: 'Let them settle. Listen to the room.', effects: [{ stat: 'alignment', add: -5 }], to: 'listen' },
      ],
    },
    listen: {
      id: 'listen', art: 'rest',
      text: ['Beneath the stopped clocks, something is ticking very quietly. It is coming from the page.'],
      effects: [{ thread: 'page-ticks', open: true }],
      next: 'window',
    },
    window: {
      id: 'window', art: 'rest',
      text: [
        'Through the dusty window she can see a lighthouse on the far cliff. Its beam is a five-point star, and every time it passes, the whole town holds still for a heartbeat.',
        'Every time but one. It never touched her.',
      ],
      choices: [
        { id: 'wait', text: 'Stay. Whoever keeps that light will come.', effects: [{ stat: 'bond.kurogane-rai', add: 10 }], to: 'arrive', key: true },
        { id: 'jump', text: 'Fold space and go look at the lighthouse up close.', hint: 'Fold · +1 Echo', effects: [{ stat: 'cost', add: 8 }, { stat: 'mastery.fold', add: 1 }], to: 'echo', key: true },
      ],
    },
    echo: {
      id: 'echo', art: 'second',
      text: [
        'She folds. For a moment she is on the cliff, wind in her face, the beam sweeping past. Then she is back on the shop floor, as if the story pulled her home.',
        'A faint copy of her stays on the cliff for a few seconds, looking back. An Echo. She is not sure it wanted to come back.',
      ],
      next: 'arrive',
    },
    arrive: {
      id: 'arrive', art: 'rest',
      text: [
        'The door opens. A young man with white hair and a navy coat covered in clouds stands in it, looking at the clocks like they hurt.',
        'His eyes have black stars in them. The page in her hand goes warm again.',
      ],
      choices: [
        { id: 'greet', text: '"You\'re the one with the star eyes. The book said you\'d come."', effects: [{ stat: 'bond.kurogane-rai', add: 10 }], to: 'page' },
        { id: 'hide', text: 'Fold the page small and hide it in her shoe.', effects: [{ flag: 'page_hidden', set: true }, { stat: 'alignment', add: 5 }], to: 'page', key: true },
      ],
    },
    page: {
      id: 'page', art: 'rest',
      text: [
        'He looks at the handwriting on the page for a long time. Something in his face closes, like a door.',
        'Then every clock starts ticking, and a man in a white coat steps out of nowhere. "Little page," he says kindly. "Come here."',
      ],
      choices: [
        { id: 'up', text: 'Grab the star-eyed boy and fall upward through the roof.', hint: 'Fold · +1 Echo', effects: [{ stat: 'cost', add: 8 }, { stat: 'bond.kurogane-rai', add: 20 }], to: 'escape', key: true },
        { id: 'stones', text: 'Throw every stone in the room at the white coat.', hint: 'Gravity Field', effects: [{ stat: 'mastery.gravity', add: 1 }, { stat: 'alignment', add: 10 }], to: 'escape', key: true },
      ],
    },
    escape: {
      id: 'escape', art: 'second',
      text: [
        'The roof folds like paper and they are through it, rising, the town shrinking below. She tells him her name — Sora — because it seems important that someone knows it.',
        'Behind them, a street turns white. In her shoe, or her hand, the page is still ticking.',
      ],
      end: { summary: 'Sora woke in the stopped clock shop, found the GateKeeper, and fell upward with him away from the man in the white coat.', nextChapter: 'arc1-breach' },
    },
  },
};
