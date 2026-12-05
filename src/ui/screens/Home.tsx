import { useState } from 'react';
import { canStart, recap } from '../../engine/engine';
import { chaptersFor } from '../../content/chapters';
import { ArtFrame } from '../components/ArtFrame';
import { Tracks } from '../components/Tracks';
import type { Play } from '../App';

const short = (a: string) => (a.startsWith('0x') ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

export function Home({ play, onBack, onPrologue, onChapter, onResume }: {
  play: Play; onBack: () => void; onPrologue: () => void; onChapter: (id: string) => void; onResume: () => void;
}) {
  const { ch, save, echo } = play;
  const [tab, setTab] = useState<'story' | 'stats' | 'lore'>('story');
  const chapters = chaptersFor(ch.id);
  const history = recap(save);
  const multiOwner = save.owners.length > 1;

  return (
    <main className="screen home" style={{ ['--hue' as string]: ch.hue }}>
      <header className="bar"><button className="link" onClick={onBack}>← Characters</button>
        <span className="chip">{echo ? 'Echo' : `Edition ${save.edition}/3`}</span></header>
      <ArtFrame src={ch.art.html} title={`${ch.title} — live art`} className="hero" />
      <p className="tap-hint">Tap the art to power up · double-tap for the second power</p>
      <div className="namecard">
        <span className={`pill ${ch.rarity.toLowerCase()}`}>{ch.rarity}{ch.origin ? ' · Origin' : ''}</span>
        <h1>{ch.title}</h1>
        <p className="sub">{ch.name} · #{String(ch.number).padStart(3, '0')} · {ch.home}</p>
        <p className="tagline">{ch.tagline}</p>
      </div>

      <nav className="tabs">
        {(['story', 'stats', 'lore'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </nav>

      {tab === 'story' && (
        <section className="story">
          {multiOwner && play.isNewOwner && (
            <div className="recap">
              <h3>Previously on {ch.title}…</h3>
              {history.map((h, i) => (
                <div key={i}><p className="sub">Owner {short(h.owner)}</p><ul>{h.entries.map((e, j) => <li key={j}>{e}</li>)}</ul></div>
              ))}
            </div>
          )}
          {save.phase === 'prologue' && (
            <button className="btn primary wide" onClick={onPrologue}>{save.prologueIndex === 0 ? 'Begin the prologue' : 'Continue the prologue'}</button>
          )}
          {save.phase === 'chapter' && save.chapter && (
            <button className="btn primary wide" onClick={onResume}>Continue the chapter</button>
          )}
          {save.phase === 'between' && (
            <div className="chapters">
              {chapters.map(c => {
                const done = save.completed.includes(c.id), open = canStart(save, c);
                return (
                  <button key={c.id} className="chapter" disabled={!open} onClick={() => onChapter(c.id)}>
                    <span className="sub">{c.arc}</span><b>{c.title}</b>
                    <span className="sub">{done ? 'Completed' : open ? 'Play' : 'Locked'}</span>
                  </button>
                );
              })}
              <div className="chapter locked"><span className="sub">Arc I</span><b>The Breach</b><span className="sub">Coming with the next release</span></div>
              {echo && save.completed.length > 1 && <p className="note">That's the end of the free Echo. Own {ch.title} to keep going — and keep your choices.</p>}
            </div>
          )}
        </section>
      )}
      {tab === 'stats' && <Tracks s={save} ch={ch} />}
      {tab === 'lore' && (
        <section className="lore">
          <p>{ch.lore}</p>
          <h3>Powers</h3>
          {ch.powers.map(p => <p key={p.id}><b>{p.name}.</b> {p.summary}</p>)}
          <h3>Stats</h3>
          <div className="stats">{Object.entries(ch.stats).map(([k, v]) => <div key={k}><span>{k}</span><div className="meter"><i style={{ width: `${v}%` }} /></div><b>{v}</b></div>)}</div>
        </section>
      )}
    </main>
  );
}
