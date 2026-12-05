// The character's live NFT art (the same interactive file the NFT uses), driven by the story.
import { useEffect, useRef } from 'react';
import type { ArtState } from '../../engine/types';

const LEVEL: Record<ArtState, number> = { rest: 0, power: 1, second: 2 };

export function ArtFrame({ src, state, title, interactive = true, className = '' }: {
  src: string; state?: ArtState; title: string; interactive?: boolean; className?: string;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);
  const want = useRef<ArtState | undefined>(state);
  want.current = state;

  const send = () => {
    const w = ref.current?.contentWindow;
    if (w && loaded.current && want.current) w.postMessage({ naanime: 'level', level: LEVEL[want.current] }, '*');
  };
  useEffect(send, [state]);

  return (
    <div className={`art ${className}`}>
      <iframe
        ref={ref}
        src={src}
        title={title}
        loading="eager"
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
        onLoad={() => { loaded.current = true; setTimeout(send, 150); }}
      />
    </div>
  );
}
