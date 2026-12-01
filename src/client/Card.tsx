import { useEffect, useState } from 'react';
import { m, useReducedMotion } from 'framer-motion';
import { Card as C, RANK_LABELS, Suit } from '../shared/types';

/* ---------- Suit glyphs (own vector shapes, 100x100 box, so they match the deck's character at any size) ---------- */
const SUIT_PATH: Record<Suit, string> = {
  S: 'M50 6C28 30 8 46 14 66c4 14 24 18 33 6-1 12-5 17-12 22h30c-7-5-11-10-12-22 9 12 29 8 33-6 6-20-14-36-36-60Z',
  H: 'M50 92C16 66 4 46 12 28 20 12 42 12 50 32 58 12 80 12 88 28c8 18-4 38-38 64Z',
  D: 'M50 4C62 24 76 38 90 50 76 62 62 76 50 96 38 76 24 62 10 50 24 38 38 24 50 4Z',
  C: 'M50 6a19 19 0 0 0-14 31 19 19 0 1 0 11 33c-1 12-5 18-13 24h32c-8-6-12-12-13-24a19 19 0 1 0 11-33A19 19 0 0 0 50 6Z',
};
const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

function Suit_({ s, x, y, size, flip = false }: { s: Suit; x: number; y: number; size: number; flip?: boolean }) {
  const k = size / 100;
  return <path d={SUIT_PATH[s]} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${k})${flip ? ` rotate(180 50 50)` : ''}`} />;
}

/* ---------- Pip layouts for 2-10 (card box is 100 x 140) ---------- */
const L = 34, R = 66, M = 50;
const PIPS: Record<number, [number, number][]> = {
  2: [[M, 38], [M, 102]],
  3: [[M, 36], [M, 70], [M, 104]],
  4: [[L, 38], [R, 38], [L, 102], [R, 102]],
  5: [[L, 38], [R, 38], [M, 70], [L, 102], [R, 102]],
  6: [[L, 38], [R, 38], [L, 70], [R, 70], [L, 102], [R, 102]],
  7: [[L, 38], [R, 38], [M, 54], [L, 70], [R, 70], [L, 102], [R, 102]],
  8: [[L, 38], [R, 38], [M, 54], [L, 70], [R, 70], [M, 86], [L, 102], [R, 102]],
  9: [[L, 36], [R, 36], [L, 58], [R, 58], [M, 70], [L, 82], [R, 82], [L, 104], [R, 104]],
  10: [[L, 36], [R, 36], [M, 47], [L, 58], [R, 58], [L, 82], [R, 82], [M, 93], [L, 104], [R, 104]],
};

/** Court emblem: crown for K, tiara for Q, shield for J. Drawn around (0,0). */
function Emblem({ rank }: { rank: number }) {
  if (rank === 13) return <path d="M-15 9L-17-9-8 0 0-13 8 0 17-9 15 9Z" />;
  if (rank === 12) return <g><path d="M-14 9L-13-3-6 2 0-7 6 2 13-3 14 9Z" /><circle cx="0" cy="-12" r="3" /><circle cx="-13" cy="-8" r="2.2" /><circle cx="13" cy="-8" r="2.2" /></g>;
  return <path d="M-11-10H11V2C11 10 5 14 0 17-5 14-11 10-11 2Z" />;
}

export function CardFace({ card }: { card: C }) {
  const red = card.suit === 'H' || card.suit === 'D';
  const label = RANK_LABELS[card.rank - 1];
  const court = card.rank >= 11;
  const ace = card.rank === 1;
  return (
    <div className={`cface ${red ? 'red' : ''}`} role="img" aria-label={`${label} of ${SUIT_NAME[card.suit]}`}>
      <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid meet" aria-hidden focusable="false">
        <rect x="3.5" y="3.5" width="93" height="133" rx="7" className="keyline" />
        {/* corner indices: big rank on top, suit under it. Top-left stays readable when cards overlap in the hand */}
        <g className="idx">
          <text x="13" y="27" textAnchor="middle" className={`rk ${label === '10' ? 'ten' : ''}`}>{label}</text>
          <g><Suit_ s={card.suit} x={13} y={39.5} size={13} /></g>
        </g>
        <g className="idx" transform="rotate(180 50 70)">
          <text x="13" y="27" textAnchor="middle" className={`rk ${label === '10' ? 'ten' : ''}`}>{label}</text>
          <g><Suit_ s={card.suit} x={13} y={39.5} size={13} /></g>
        </g>
        {ace && <g><Suit_ s={card.suit} x={50} y={70} size={46} /><circle cx="50" cy="70" r="31" className="ring" /></g>}
        {!ace && !court && PIPS[card.rank].map(([x, y], i) => <Suit_ key={i} s={card.suit} x={x} y={y} size={20} flip={y > 70} />)}
        {court && (
          <g>
            <rect x="26" y="26" width="48" height="88" rx="6" className="panel" />
                        <g transform="translate(50 39) scale(.85)" className="emb"><Emblem rank={card.rank} /></g>
            <g transform="translate(50 101) rotate(180) scale(.85)" className="emb"><Emblem rank={card.rank} /></g>
            <text x="50" y="83" textAnchor="middle" className="bigrk">{label}</text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function CardBack() {
  return (
    <div className="cback" aria-hidden>
      <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" focusable="false">
        <defs>
          <linearGradient id="bk-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--bk1, #14583f)' }} /><stop offset="1" style={{ stopColor: 'var(--bk2, #082b20)' }} /></linearGradient>
          <pattern id="bk-p" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0H12M0 0V12" stroke="#c9a45c" strokeOpacity=".28" strokeWidth=".7" />
            <circle cx="6" cy="6" r=".9" fill="#c9a45c" fillOpacity=".4" />
          </pattern>
          <radialGradient id="bk-v" cx=".5" cy=".5" r=".7"><stop offset=".55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".38" /></radialGradient>
        </defs>
        <rect width="100" height="140" fill="url(#bk-g)" />
        <rect x="9" y="9" width="82" height="122" rx="4" fill="url(#bk-p)" />
        <rect width="100" height="140" fill="url(#bk-v)" />
        <rect x="9" y="9" width="82" height="122" rx="4" fill="none" stroke="#c9a45c" strokeOpacity=".8" strokeWidth="1" />
        <rect x="13" y="13" width="74" height="114" rx="2" fill="none" stroke="#c9a45c" strokeOpacity=".35" strokeWidth=".6" />
        {/* medallion with a keyhole: the club's secret */}
        <circle cx="50" cy="70" r="24" fill="#06241b" stroke="#e6c885" strokeWidth="1.2" />
        <circle cx="50" cy="70" r="20" fill="none" stroke="#c9a45c" strokeOpacity=".6" strokeWidth=".6" strokeDasharray="1.4 2.2" />
        <path d="M50 58a7 7 0 0 0-3.6 13l-3 13h13.2l-3-13A7 7 0 0 0 50 58Z" fill="#e6c885" />
        {([['S', 22, 22], ['H', 78, 22], ['D', 22, 118], ['C', 78, 118]] as [Suit, number, number][]).map(([s, x, y]) => (
          <g key={s} fill="#c9a45c" fillOpacity=".85"><Suit_ s={s} x={x} y={y} size={9} /></g>
        ))}
      </svg>
    </div>
  );
}

/** A card that can flip from back to face. */
export function FlipCard({ card, flipped, delay = 0, size = '' }: { card: C; flipped: boolean; delay?: number; size?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className={`card flip ${size}`}>
      <m.div
        className="flip-inner"
        initial={false}
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.55, delay, ease: [0.3, 0.9, 0.3, 1] }}
      >
        <div className="flip-side"><CardBack /></div>
        <div className="flip-side flip-front"><CardFace card={card} /></div>
      </m.div>
    </div>
  );
}

const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };
export const sortHand = (h: C[]) => [...h].sort((a, b) => a.rank - b.rank || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]);

export function HandCard({
  card, selected, disabled, onClick, index, i, n,
}: { card: C; selected: boolean; disabled: boolean; onClick: () => void; index: number; i: number; n: number }) {
  const reduce = useReducedMotion();
  const [fresh, setFresh] = useState(true);
  useEffect(() => { const t = setTimeout(() => setFresh(false), 1400); return () => clearTimeout(t); }, []);
  return (
    <m.button
      layout={!reduce}
      className={`card hand ${selected ? 'selected' : ''}`}
      style={{ ['--i' as string]: i, ['--rn' as string]: n, zIndex: selected ? 60 : index }}
      aria-pressed={selected}
      aria-label={`${RANK_LABELS[card.rank - 1]} of ${SUIT_NAME[card.suit]}${selected ? ', selected' : ''}`}
      onClick={() => { if (!disabled) navigator.vibrate?.(8); onClick(); }}
      disabled={disabled}
      initial={reduce ? false : { y: -260, opacity: 0, scale: 0.7 }}
      animate={{ y: selected ? -26 : 0, opacity: 1, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { y: -240, opacity: 0, scale: 0.6, transition: { duration: 0.3 } }}
      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 30, delay: fresh ? Math.min(index * 0.035, 0.6) : 0 }}
      whileTap={reduce ? undefined : { scale: 0.96 }}
    >
      <span className="fanpos"><CardFace card={card} />{selected && <span className="tick" aria-hidden>{'\u2713'}</span>}</span>
    </m.button>
  );
}
