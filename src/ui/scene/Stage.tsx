// Cinematic stage: animated backdrop, full-body cast cut-outs, power effects and a camera that frames
// wide / medium / close shots with smooth moves between them.
import { useEffect, useRef, useState } from 'react';
import type { ArtState, CastMember, Scene, Shot } from '../../engine/types';
import { byId } from '../../content/characters';
import { drawSet } from './backdrop';

const POS = { left: 0.27, center: 0.5, right: 0.73 } as const;
const SCALE: Record<Shot, number> = { wide: 1, medium: 1.75, close: 2.9 };
const FLOOR = 0.9;      // feet line, fraction of stage height
const CHAR_H = 0.7;     // character height in a wide shot, fraction of stage height (solo)
const DUO_H = 0.6;      // two characters share the frame: a little smaller so neither is cut off
const SECOND_HUE: Record<string, number> = { 'kurogane-rai': 268, 'amane-sora': 30 };

export function Stage({ scene, running = false }: { scene: Scene; running?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 390, h: 844 });
  const setRef = useRef(scene.set); setRef.current = scene.set;
  const runRef = useRef(running); runRef.current = running;

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext('2d')!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr);
    let raf = 0; const t0 = performance.now();
    const loop = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSet(ctx, setRef.current, size.w, size.h, (now - t0) / 1000, { running: runRef.current });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  // camera: put the focal point at (50%, 42%) of the screen
  const cast = scene.cast ?? [];
  const shot = scene.shot ?? 'wide';
  const s = SCALE[shot];
  // a wide shot frames everyone, centred; medium and close shots frame the focus character
  const focus = shot === 'wide' ? null : cast.find(c => c.id === scene.focus) ?? cast[0];
  const fx = focus ? POS[focus.pos ?? 'center'] : 0.5;
  const H = cast.length > 1 ? DUO_H : CHAR_H;
  const charTop = FLOOR - H;
  const fy = shot === 'wide' ? 0.52 : shot === 'medium' ? charTop + H * 0.3 : charTop + H * 0.1;
  const tx = size.w * (0.5 - fx * s), ty = size.h * (0.42 - fy * s);
  const bg = 1 + (s - 1) * 0.18; // backdrop moves less than the cast: parallax

  return (
    <div className="stage-cine" ref={wrap}>
      <div className="cam bg" style={{ transform: `translate(${size.w * (0.5 - fx * bg)}px, ${size.h * (0.45 - 0.45 * bg)}px) scale(${bg})` }}>
        <canvas ref={canvas} style={{ width: size.w, height: size.h }} />
      </div>
      <div className="cam drift">
        <div className="cam" style={{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
          {cast.map(m => <Actor key={m.id} m={m} w={size.w} h={size.h} ch_h={h_px(size.h, H)} />)}
        </div>
      </div>
      <div className="vignette" />
    </div>
  );
}

const h_px = (h: number, frac: number) => h * frac;

function Actor({ m, w, h, ch_h }: { m: CastMember; w: number; h: number; ch_h: number }) {
  const ch = byId(m.id);
  const state: ArtState = m.state ?? 'rest';
  const left = w * POS[m.pos ?? 'center'];
  const hue = state === 'second' ? SECOND_HUE[m.id] ?? ch.hue : ch.hue;
  if (!ch?.art.cutout) return null;
  return (
    <div className={`actor ${state}`} style={{ left, top: h * FLOOR - ch_h, height: ch_h, ['--aura' as string]: `hsl(${hue} 100% 62%)` }}>
      <div className="aura" />
      {state === 'second' && m.id === 'amane-sora' && <>
        <img className="ghost g1" src={ch.art.cutout} alt="" />
        <img className="ghost g2" src={ch.art.cutout} alt="" />
      </>}
      <img className="body" src={ch.art.cutout} alt={`${ch.title} — ${ch.name}`} draggable={false} />
      {state === 'power' && ch.rocks?.length ? <Orbit rocks={ch.rocks} size={ch_h} /> : null}
      {state !== 'rest' && <Sparks />}
    </div>
  );
}

/** Stones circling on a tilted ring, passing behind and in front of her. */
function Orbit({ rocks, size }: { rocks: string[]; size: number }) {
  const refs = useRef<(HTMLImageElement | null)[]>([]);
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    const loop = (now: number) => {
      const t = (now - t0) / 1000;
      refs.current.forEach((el, i) => {
        if (!el) return;
        const ring = i % 3, a = t * (0.9 - ring * 0.2) + i * 2.1;
        const rx = size * (0.26 + ring * 0.07), ry = size * 0.05, y = size * (0.3 + ring * 0.2);
        const z = Math.sin(a);
        el.style.transform = `translate(${Math.cos(a) * rx}px, ${y + z * ry}px) scale(${0.75 + 0.25 * (z + 1) / 2}) rotate(${t * 40 + i * 50}deg)`;
        el.style.zIndex = z > 0 ? '3' : '0';
        el.style.opacity = String(0.75 + 0.25 * z);
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [size]);
  return <>{rocks.map((r, i) => <img key={r} ref={el => { refs.current[i] = el; }} className="rock" src={r} alt="" style={{ width: size * (0.06 + (i % 3) * 0.015) }} />)}</>;
}

function Sparks() {
  return <div className="sparks">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.37) % 2.4}s`, animationDuration: `${1.8 + (i % 4) * 0.4}s` }} />)}</div>;
}
