// Pure story engine: no DOM, no network. Every function returns a new SaveState.
import type { Chapter, CharacterDef, Choice, Condition, Effect, SaveState, Stat, StoryNode } from './types';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const RANGE: Record<string, [number, number]> = { alignment: [-100, 100], cost: [0, 100], mastery: [1, 5], bond: [-100, 100] };

export function newSave(ch: CharacterDef, tokenKey: string, edition: number, owner: string, now = Date.now()): SaveState {
  return {
    version: 1, tokenKey, characterId: ch.id, edition,
    phase: 'prologue', prologueIndex: 0, chapter: null, node: null,
    alignment: 0, cost: 0,
    mastery: Object.fromEntries(ch.powers.map(p => [p.id, 1])),
    bonds: {}, threads: {}, flags: {}, completed: [], log: [],
    owners: [{ address: owner, since: now, fromChapter: 'prologue' }],
    turningPointTakenBy: [], updatedAt: now,
  };
}

export function getStat(s: SaveState, stat: Stat): number {
  if (stat === 'alignment') return s.alignment;
  if (stat === 'cost') return s.cost;
  const [kind, id] = stat.split('.') as ['mastery' | 'bond', string];
  return kind === 'mastery' ? s.mastery[id] ?? 1 : s.bonds[id] ?? 0;
}

function setStat(s: SaveState, stat: Stat, v: number): SaveState {
  const kind = stat.split('.')[0];
  const [lo, hi] = RANGE[kind];
  const val = clamp(Math.round(v), lo, hi);
  if (stat === 'alignment') return { ...s, alignment: val };
  if (stat === 'cost') return { ...s, cost: val };
  const id = stat.slice(kind.length + 1);
  return kind === 'mastery' ? { ...s, mastery: { ...s.mastery, [id]: val } } : { ...s, bonds: { ...s.bonds, [id]: val } };
}

export function test(s: SaveState, c: Condition | undefined): boolean {
  if (!c) return true;
  if ('all' in c) return c.all.every(x => test(s, x));
  if ('any' in c) return c.any.some(x => test(s, x));
  if ('not' in c) return !test(s, c.not);
  if ('chapterDone' in c) return s.completed.includes(c.chapterDone);
  if ('flag' in c) return c.eq === undefined ? !!s.flags[c.flag] : s.flags[c.flag] === c.eq;
  if ('thread' in c) {
    const t = s.threads[c.thread];
    if (c.is === 'open') return t === 'open';
    if (c.is === 'resolved') return !!t && t !== 'open';
    return t === c.is;
  }
  const v = getStat(s, c.stat);
  switch (c.op) {
    case '>=': return v >= c.value; case '<=': return v <= c.value;
    case '>': return v > c.value; case '<': return v < c.value;
    case '==': return v === c.value; case '!=': return v !== c.value;
  }
}

export function apply(s: SaveState, effects: Effect[] | undefined, ch?: CharacterDef): SaveState {
  let out = s;
  for (const e of effects ?? []) {
    if ('stat' in e) out = setStat(out, e.stat, 'add' in e ? getStat(out, e.stat) + e.add : e.set);
    else if ('flag' in e) out = { ...out, flags: { ...out.flags, [e.flag]: e.set } };
    else if ('resolve' in e) out = { ...out, threads: { ...out.threads, [e.thread]: e.resolve } };
    else out = { ...out, threads: { ...out.threads, [e.thread]: out.threads[e.thread] && out.threads[e.thread] !== 'open' ? out.threads[e.thread] : 'open' } };
  }
  // A Cost track pushed past its break point changes the character for good.
  if (ch && out.cost >= ch.cost.breakAt && !out.flags[ch.cost.breakFlag]) out = { ...out, flags: { ...out.flags, [ch.cost.breakFlag]: true } };
  return out;
}

export function currentOwner(s: SaveState): string { return s.owners[s.owners.length - 1].address; }

/** Choices visible at a node for this save (conditions filtered). */
export function visibleChoices(s: SaveState, node: StoryNode): Choice[] {
  return (node.choices ?? []).filter(c => test(s, c.if));
}

// ---- prologue ------------------------------------------------------------------------------------

export function answerPrologue(s: SaveState, ch: CharacterDef, answerId: string, now = Date.now()): SaveState {
  if (s.phase !== 'prologue') throw new Error('not in prologue');
  const q = ch.prologue[s.prologueIndex];
  const a = q.answers.find(x => x.id === answerId);
  if (!a) throw new Error(`unknown answer ${answerId}`);
  let out = apply(s, a.effects, ch);
  out = { ...out, log: [...out.log, { chapter: 'prologue', node: q.id, choice: a.id, text: `${q.ask} — ${a.text}`, key: a.key ?? true, owner: currentOwner(s), at: now }] };
  const next = s.prologueIndex + 1;
  if (next < ch.prologue.length) return { ...out, prologueIndex: next, updatedAt: now };
  return { ...out, prologueIndex: next, phase: 'between', completed: [...out.completed, 'prologue'], updatedAt: now };
}

// ---- chapters ------------------------------------------------------------------------------------

export function canStart(s: SaveState, chapter: Chapter): boolean {
  return s.phase === 'between' && !s.completed.includes(chapter.id) && test(s, chapter.requires);
}

export function startChapter(s: SaveState, chapter: Chapter, ch: CharacterDef, now = Date.now()): SaveState {
  if (!canStart(s, chapter)) throw new Error(`cannot start ${chapter.id}`);
  return enter({ ...s, phase: 'chapter', chapter: chapter.id, node: chapter.start, updatedAt: now }, chapter, chapter.start, ch);
}

function enter(s: SaveState, chapter: Chapter, nodeId: string, ch: CharacterDef): SaveState {
  const node = chapter.nodes[nodeId];
  if (!node) throw new Error(`missing node ${chapter.id}/${nodeId}`);
  return apply({ ...s, node: nodeId }, node.effects, ch);
}

/** Continue from a node with no choices (next / end). */
export function advance(s: SaveState, chapter: Chapter, ch: CharacterDef, now = Date.now()): SaveState {
  const node = chapter.nodes[s.node!];
  if (node.end) return { ...s, phase: 'between', chapter: null, node: null, completed: [...s.completed, chapter.id], updatedAt: now };
  if (!node.next) throw new Error(`node ${node.id} has choices; use choose()`);
  return { ...enter(s, chapter, node.next, ch), updatedAt: now };
}

export function choose(s: SaveState, chapter: Chapter, ch: CharacterDef, choiceId: string, now = Date.now()): SaveState {
  const node = chapter.nodes[s.node!];
  const c = visibleChoices(s, node).find(x => x.id === choiceId);
  if (!c) throw new Error(`choice ${choiceId} not available at ${node.id}`);
  let out = apply(s, c.effects, ch);
  out = { ...out, log: [...out.log, { chapter: chapter.id, node: node.id, choice: c.id, text: c.text, key: !!c.key, owner: currentOwner(s), at: now }] };
  return { ...enter(out, chapter, c.to, ch), updatedAt: now };
}

// ---- ownership handoff ---------------------------------------------------------------------------

/**
 * Called whenever a wallet opens a token. A new owner continues the previous owner's save and is
 * offered one Turning Point; the same owner coming back changes nothing.
 */
export function claim(s: SaveState, owner: string, now = Date.now()): { save: SaveState; isNewOwner: boolean } {
  const last = currentOwner(s);
  if (last.toLowerCase() === owner.toLowerCase()) return { save: s, isNewOwner: false };
  const fromChapter = s.chapter ?? s.completed[s.completed.length - 1] ?? 'prologue';
  const save: SaveState = { ...s, owners: [...s.owners, { address: owner, since: now, fromChapter }], updatedAt: now };
  // Only offer the turning point between chapters, so a story in progress is never cut mid-scene.
  return { save: s.phase === 'between' ? { ...save, phase: 'turning-point' } : save, isNewOwner: true };
}

export function takeTurningPoint(s: SaveState, ch: CharacterDef, id: string | null, now = Date.now()): SaveState {
  if (s.phase !== 'turning-point') throw new Error('no turning point offered');
  const owner = currentOwner(s);
  if (id === null) return { ...s, phase: 'between', turningPointTakenBy: [...s.turningPointTakenBy, owner], updatedAt: now };
  const tp = ch.turningPoints.find(t => t.id === id);
  if (!tp) throw new Error(`unknown turning point ${id}`);
  const out = apply(s, tp.effects, ch);
  return {
    ...out, phase: 'between', turningPointTakenBy: [...s.turningPointTakenBy, owner], updatedAt: now,
    log: [...out.log, { chapter: 'turning-point', node: tp.id, choice: tp.id, text: `Turning Point — ${tp.text}`, key: true, owner, at: now }],
  };
}

/** Key choices grouped by owner, for the "Previously on…" recap. */
export function recap(s: SaveState): { owner: string; entries: string[] }[] {
  const out: { owner: string; entries: string[] }[] = [];
  for (const e of s.log.filter(e => e.key)) {
    const last = out[out.length - 1];
    if (last && last.owner.toLowerCase() === e.owner.toLowerCase()) last.entries.push(e.text);
    else out.push({ owner: e.owner, entries: [e.text] });
  }
  return out;
}

/** Where the character leans, in words. */
export function alignmentWord(a: number): string {
  if (a <= -60) return 'Guardian';
  if (a <= -20) return 'Leaning Guardian';
  if (a < 20) return 'Unwritten';
  if (a < 60) return 'Leaning Usurper';
  return 'Usurper';
}

export function costShown(s: SaveState, ch: CharacterDef): number {
  return ch.cost.display === 'remaining' ? 100 - s.cost : s.cost;
}

export function fill(text: string, s: SaveState, ch: CharacterDef): string {
  const owner = currentOwner(s);
  return text
    .replace(/\{\{name\}\}/g, ch.name).replace(/\{\{title\}\}/g, ch.title)
    .replace(/\{\{owner\}\}/g, owner.startsWith('0x') ? `${owner.slice(0, 6)}…${owner.slice(-4)}` : owner)
    .replace(/\{\{cost\}\}/g, `${ch.cost.label} ${costShown(s, ch)}`);
}

/** Static checks for authored content: every link resolves, every node is reachable, every path ends. */
export function lintChapter(chapter: Chapter): string[] {
  const errs: string[] = [];
  const ids = Object.keys(chapter.nodes);
  if (!chapter.nodes[chapter.start]) errs.push(`start node "${chapter.start}" missing`);
  else if (!chapter.nodes[chapter.start].scene) errs.push('start node needs a scene (set + cast)');
  for (const [id, n] of Object.entries(chapter.nodes)) {
    if (n.id !== id) errs.push(`node key ${id} != id ${n.id}`);
    const outs = [...(n.choices ?? []).map(c => c.to), ...(n.next ? [n.next] : [])];
    if (!n.end && outs.length === 0) errs.push(`${id}: dead end (no choices, next or end)`);
    if (n.end && outs.length) errs.push(`${id}: end node also links onward`);
    for (const to of outs) if (!chapter.nodes[to]) errs.push(`${id} → missing node "${to}"`);
    const cids = (n.choices ?? []).map(c => c.id);
    if (new Set(cids).size !== cids.length) errs.push(`${id}: duplicate choice ids`);
    if (n.timer && !cids.includes(n.timer.default)) errs.push(`${id}: timer default "${n.timer.default}" is not a choice`);
    if (n.timer && (n.choices ?? []).find(c => c.id === n.timer!.default)?.if) errs.push(`${id}: timer default must not be conditional`);
    if (n.play) {
      const p = n.play;
      for (const a of p.actions) {
        if (a.choice && !cids.includes(a.choice)) errs.push(`${id}: play action "${a.at}" takes unknown choice "${a.choice}"`);
        if (a.goal && !n.next) errs.push(`${id}: play action "${a.at}" is a goal but the node has no next`);
        if (!a.choice && !a.goal && !a.effects && !a.say) errs.push(`${id}: play action "${a.at}" does nothing`);
      }
      if (p.fight?.choice && !cids.includes(p.fight.choice)) errs.push(`${id}: fight takes unknown choice "${p.fight.choice}"`);
      if (p.fight && !p.fight.choice && !n.next) errs.push(`${id}: fight needs a next node or a choice`);
      const exits = p.actions.filter(a => a.choice || a.goal).length + (p.fight ? 1 : 0);
      if (!exits) errs.push(`${id}: play node has no way to move the story on`);
      // every visible choice must be reachable in the world, or the player could be stuck
      for (const c of n.choices ?? []) if (!p.actions.some(a => a.choice === c.id) && p.fight?.choice !== c.id) errs.push(`${id}: choice "${c.id}" has no in-world action`);
      if (n.timer) errs.push(`${id}: timers are for cutscenes, not play nodes`);
      if (n.end) errs.push(`${id}: endings must be cutscenes`);
    }
  }
  // a cutscene that starts right after first-person play has no previous shot to inherit: it must stage its cast
  for (const n of Object.values(chapter.nodes)) {
    if (!n.play) continue;
    for (const to of [...(n.choices ?? []).map(c => c.to), ...(n.next ? [n.next] : [])]) {
      const m = chapter.nodes[to];
      if (m && !m.play && !m.scene?.cast) errs.push(`${to}: follows play node ${n.id}, so it needs scene.cast`);
    }
  }
  const seen = new Set<string>(); const stack = [chapter.start];
  while (stack.length) {
    const id = stack.pop()!; if (seen.has(id) || !chapter.nodes[id]) continue; seen.add(id);
    const n = chapter.nodes[id]; stack.push(...(n.choices ?? []).map(c => c.to), ...(n.next ? [n.next] : []));
  }
  for (const id of ids) if (!seen.has(id)) errs.push(`${id}: unreachable`);
  if (!ids.some(id => chapter.nodes[id].end)) errs.push('no ending');
  return errs;
}

// ---- first person ----------------------------------------------------------------------------------

/** A clue picked up in the world: applied once per node visit, logged so later owners see it in the recap. */
export function useClue(s: SaveState, chapter: Chapter, ch: CharacterDef, at: string, now = Date.now()): SaveState {
  const node = chapter.nodes[s.node!];
  const a = node.play?.actions.find(x => x.at === at);
  if (!a?.effects) return s;
  const key = `clue:${chapter.id}:${at}`;
  if (s.flags[key]) return s;
  const out = apply({ ...s, flags: { ...s.flags, [key]: true } }, a.effects, ch);
  return { ...out, log: [...out.log, { chapter: chapter.id, node: node.id, choice: `clue:${at}`, text: `Found: ${a.label.replace(/^(Inspect|Read|Look at|Check)\s+/i, '')}`, key: false, owner: currentOwner(s), at: now }], updatedAt: now };
}

/** Actions available right now in a play node (conditions + choices that are visible). */
export function playActions(s: SaveState, node: StoryNode) {
  const visible = new Set(visibleChoices(s, node).map(c => c.id));
  return (node.play?.actions ?? []).filter(a => test(s, a.if) && (!a.choice || visible.has(a.choice)));
}

// ---- staging ---------------------------------------------------------------------------------------

/**
 * The scene on screen at a node: fields the node leaves out carry over from the previous scene
 * (a new set resets the clocks), and the node's `art` sets the playable character's power state
 * unless the cast entry sets one itself.
 */
export function resolveScene(prev: import('./types').Scene | null, node: StoryNode, mainId: string): import('./types').Scene {
  const ns = node.scene;
  const base = prev ?? { set: 'margin' as const, shot: 'wide' as const, cast: [] };
  const set = ns?.set ?? base.set;
  const merged = { ...base, ...ns, set, clocks: ns?.clocks ?? (set === base.set ? base.clocks : undefined) };
  const cast = (ns?.cast ?? base.cast ?? []).map(c => (c.id === mainId && !ns?.cast?.find(x => x.id === mainId)?.state && node.art ? { ...c, state: node.art } : c));
  return { ...merged, cast };
}

/** "[Sora] line" → speaker + line; anything else is narration. */
export function parseBeat(text: string): { speaker: string | null; line: string } {
  const m = /^\[([^\]]+)\]\s*(.*)$/.exec(text);
  return m ? { speaker: m[1], line: m[2] } : { speaker: null, line: text };
}
