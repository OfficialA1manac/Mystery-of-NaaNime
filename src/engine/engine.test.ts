import { describe, expect, it } from 'vitest';
import { advance, answerPrologue, apply, canStart, choose, claim, lintChapter, newSave, recap, startChapter, takeTurningPoint, test, visibleChoices } from './engine';
import { LocalSaveStore, validateSave } from './save';
import { CHARACTERS, byId, characterOfToken } from '../content/characters';
import { CHAPTERS, chapterById } from '../content/chapters';
import type { SaveState } from './types';

const A = '0x1111111111111111111111111111111111111111';
const B = '0x2222222222222222222222222222222222222222';
const rai = byId('kurogane-rai');

function throughPrologue(s: SaveState, pick = 0) {
  const ch = byId(s.characterId);
  while (s.phase === 'prologue') s = answerPrologue(s, ch, ch.prologue[s.prologueIndex].answers[pick].id, 1);
  return s;
}

describe('content', () => {
  it('every character has game data, 3 prologue questions, a first chapter and turning points', () => {
    for (const c of CHARACTERS) {
      expect(c.prologue).toHaveLength(3);
      expect(chapterById(c.firstChapter)?.characterId).toBe(c.id);
      expect(c.turningPoints.length).toBeGreaterThan(0);
      expect(c.art.cutout).toMatch(/cutout\.png$/);
    }
  });
  it.each(CHAPTERS.map(c => [c.id, c]))('chapter %s lints clean', (_id, ch) => {
    expect(lintChapter(ch)).toEqual([]);
  });
  it.each(CHAPTERS.map(c => [c.id, c]))('every path through %s ends (exhaustive walk, every prologue)', (_id, chapter) => {
    const ch = byId(chapter.characterId);
    let endings = 0;
    for (let pick = 0; pick < 3; pick++) {
      const walk = (s: SaveState, depth: number): void => {
        expect(depth).toBeLessThan(60);
        const node = chapter.nodes[s.node!];
        if (node.end) { const done = advance(s, chapter, ch, 2); expect(done.completed).toContain(chapter.id); endings++; return; }
        const cs = visibleChoices(s, node);
        if (node.choices) { expect(cs.length).toBeGreaterThan(0); for (const c of cs) walk(choose(s, chapter, ch, c.id, 2), depth + 1); }
        else walk(advance(s, chapter, ch, 2), depth + 1);
      };
      walk(startChapter(throughPrologue(newSave(ch, 'echo:x', 1, A, 0), pick), chapter, ch, 1), 0);
    }
    expect(endings).toBeGreaterThan(3);
  });
  it('token ids map to characters and editions', () => {
    expect(characterOfToken(1)).toEqual({ id: 'kurogane-rai', edition: 1 });
    expect(characterOfToken(3)).toEqual({ id: 'kurogane-rai', edition: 3 });
    expect(characterOfToken(4)).toEqual({ id: 'amane-sora', edition: 1 });
    expect(characterOfToken(999)).toBeNull();
  });
});

describe('engine', () => {
  it('prologue moves leanings, logs key answers and unlocks chapter 0', () => {
    let s = newSave(rai, '14:0xc:1', 1, A, 0);
    expect(canStart(s, chapterById('rai-0')!)).toBe(false);
    s = answerPrologue(s, rai, 'wrote', 1);
    s = answerPrologue(s, rai, 'rewrite', 2);
    s = answerPrologue(s, rai, 'fool', 3);
    expect(s.phase).toBe('between');
    expect(s.alignment).toBe(-20);
    expect(s.cost).toBe(5);
    expect(s.mastery.rewrite).toBe(2);
    expect(s.flags.believes).toBe('wrote');
    expect(s.log.filter(e => e.key)).toHaveLength(3);
    expect(canStart(s, chapterById('rai-0')!)).toBe(true);
  });

  it('clamps stats to their ranges', () => {
    let s = newSave(rai, 'k', 1, A, 0);
    s = apply(s, [{ stat: 'alignment', add: 500 }, { stat: 'cost', add: -50 }, { stat: 'mastery.time', add: 9 }, { stat: 'bond.x', set: -400 }]);
    expect([s.alignment, s.cost, s.mastery.time, s.bonds.x]).toEqual([100, 0, 5, -100]);
  });

  it('pushing the cost track past its break point changes the character for good', () => {
    let s = apply(newSave(rai, 'k', 1, A, 0), [{ stat: 'cost', add: 70 }], rai);
    expect(s.flags.rai_hollowed).toBe(true);
    s = apply(s, [{ stat: 'cost', add: -50 }], rai);
    expect(s.flags.rai_hollowed).toBe(true);
  });

  it('conditions gate choices', () => {
    const ch = chapterById('rai-0')!;
    let s = startChapter(throughPrologue(newSave(rai, 'k', 1, A, 0), 1), ch, rai, 1);
    s = advance(s, ch, rai); s = choose(s, ch, rai, 'go-now'); s = choose(s, ch, rai, 'enter');
    expect(visibleChoices(s, ch.nodes.shop).map(c => c.id)).toContain('stop');
    const guardian = apply(s, [{ stat: 'alignment', set: -80 }]);
    expect(visibleChoices(guardian, ch.nodes.shop).map(c => c.id)).not.toContain('stop');
    expect(() => choose(guardian, ch, rai, 'stop')).toThrow();
    expect(test(s, { any: [{ flag: 'nope' }, { not: { stat: 'cost', op: '>', value: 99 } }] })).toBe(true);
  });

  it('a new owner continues the story, gets one turning point, and sees a recap by owner', () => {
    const ch = chapterById('rai-0')!;
    let s = throughPrologue(newSave(rai, '14:0xc:1', 1, A, 0));
    expect(claim(s, A.toUpperCase().replace('0X', '0x')).isNewOwner).toBe(false);
    const c = claim(s, B, 5);
    expect(c.isNewOwner).toBe(true);
    s = c.save;
    expect(s.phase).toBe('turning-point');
    expect(s.owners.map(o => o.address)).toEqual([A, B]);
    expect(() => startChapter(s, ch, rai)).toThrow();
    s = takeTurningPoint(s, rai, 'any-cost', 6);
    expect(s.phase).toBe('between');
    expect(s.flags.any_cost).toBe(true);
    expect(s.turningPointTakenBy).toEqual([B]);
    const r = recap(s);
    expect(r.map(x => x.owner)).toEqual([A, B]);
    expect(r[0].entries).toHaveLength(3);
    expect(r[1].entries[0]).toMatch(/^Turning Point/);
  });

  it('a sale mid-chapter never interrupts the scene', () => {
    const ch = chapterById('rai-0')!;
    let s = startChapter(throughPrologue(newSave(rai, 'k', 1, A, 0)), ch, rai, 1);
    s = claim(s, B, 2).save;
    expect(s.phase).toBe('chapter');
    expect(s.owners).toHaveLength(2);
  });
});

describe('saves', () => {
  it('round-trips through storage and rejects junk', async () => {
    const m = new Map<string, string>();
    const store = new LocalSaveStore({ getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) });
    const s = throughPrologue(newSave(rai, '14:0xc:2', 2, A, 0));
    await store.save(s);
    expect(await store.load('14:0xc:2')).toEqual(s);
    m.set('naanime.save.bad', '{"version":9}');
    expect(await store.load('bad')).toBeNull();
    expect(validateSave({})).toBe(false);
  });
});

describe('staging', () => {
  it('carries scene fields over, applies the node art to the playable character, resets clocks on a new set', async () => {
    const { resolveScene, parseBeat } = await import('./engine');
    const ch = chapterById('rai-0')!;
    let sc = resolveScene(null, ch.nodes.gatehouse, 'kurogane-rai');
    expect(sc).toMatchObject({ set: 'gatehouse', shot: 'wide' });
    sc = resolveScene(sc, ch.nodes.feel, 'kurogane-rai');
    expect(sc.shot).toBe('close');
    expect(sc.cast?.map(c => c.id)).toEqual(['kurogane-rai']);
    sc = resolveScene(sc, ch.nodes.redactor, 'kurogane-rai');
    expect(sc.clocks).toBe('running');
    sc = resolveScene(sc, ch.nodes.ask, 'kurogane-rai');
    expect(sc.clocks).toBe('running');
    expect(sc.cast?.find(c => c.id === 'kurogane-rai')?.state).toBe('power');
    sc = resolveScene(sc, ch.nodes.flee, 'kurogane-rai');
    expect(sc.set).toBe('sky');
    expect(sc.clocks).toBeUndefined();
    expect(parseBeat('[Sora] Hi.')).toEqual({ speaker: 'Sora', line: 'Hi.' });
    expect(parseBeat('Rain.')).toEqual({ speaker: null, line: 'Rain.' });
  });
  it('every scene uses characters that have cut-outs', () => {
    for (const c of CHAPTERS) for (const n of Object.values(c.nodes)) for (const m of n.scene?.cast ?? []) expect(byId(m.id)?.art.cutout).toBeTruthy();
  });
});
