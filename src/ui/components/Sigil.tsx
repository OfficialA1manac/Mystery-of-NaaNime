// A character's emblem: their pupil sigil, drawn as a vector mark. Menus show this instead of NFT images.
export function Sigil({ kind, hue, size = 64 }: { kind: string; hue: number; size?: number }) {
  const c = `hsl(${hue} 95% 64%)`, soft = `hsl(${hue} 95% 64% / .18)`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${kind} sigil`} className="sigil">
      <circle cx="50" cy="50" r="46" fill={soft} stroke={c} strokeWidth="2" />
      {kind === 'star' && (
        <path d="M50 14 L59.4 37.1 L84.2 38.9 L65.2 55 L71.2 79.1 L50 66 L28.8 79.1 L34.8 55 L15.8 38.9 L40.6 37.1 Z" fill={c} />
      )}
      {kind === 'spiral' && (
        <path d="M50 50 m0 0 a4 4 0 0 1 8 0 a8 8 0 0 1 -16 0 a12 12 0 0 1 24 0 a16 16 0 0 1 -32 0 a20 20 0 0 1 40 0 a24 24 0 0 1 -48 0 a28 28 0 0 1 56 0"
          fill="none" stroke={c} strokeWidth="5" strokeLinecap="round" />
      )}
      {kind !== 'star' && kind !== 'spiral' && <circle cx="50" cy="50" r="14" fill={c} />}
    </svg>
  );
}
