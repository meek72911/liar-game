// Dev-only: open /gallery.html with `npm run dev:client` to eyeball the whole deck and hand layouts.
import { createRoot } from 'react-dom/client';
import { LazyMotion, domMax } from 'framer-motion';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/manrope';
import './styles.css';
import { CardBack, CardFace, HandCard, sortHand } from './Card';
import type { Card, Suit } from '../shared/types';

const deck: Card[] = (['S', 'H', 'C', 'D'] as Suit[]).flatMap((suit) => Array.from({ length: 13 }, (_, k) => ({ id: `${suit}${k + 1}`, rank: k + 1, suit })));
const params = new URLSearchParams(location.search);
const hand = (n: number) => sortHand(deck.filter((_, i) => (i * 7 + 3) % 52 < 52).sort((a, b) => ((a.rank * 31 + a.suit.charCodeAt(0)) % 53) - ((b.rank * 31 + b.suit.charCodeAt(0)) % 53)).slice(0, n));

function Row({ n, sel }: { n: number; sel: number[] }) {
  const h = hand(n);
  const rows = n > 7 ? [h.slice(0, Math.ceil(n / 2)), h.slice(Math.ceil(n / 2))] : [h];
  let k = 0;
  return <section className="hand">{rows.map((r, ri) => (
    <div key={ri} className={`handrow ${n > 7 ? 'two' : ''}`} style={{ ['--rn' as string]: Math.max(2, r.length), ['--ang' as string]: n > 7 ? '0deg' : `${Math.min(2.2, 16 / r.length).toFixed(2)}deg` }}>
      {r.map((c, i) => { const idx = k++; return <HandCard key={c.id} card={c} index={idx} i={i} n={r.length} selected={sel.includes(idx)} disabled={false} onClick={() => {}} />; })}
    </div>))}</section>;
}

createRoot(document.getElementById('root')!).render(
  <LazyMotion features={domMax} strict><div className="app" style={{ padding: 16 }}>
    {params.get('view') === 'hands' ? (
      <><Row n={5} sel={[1, 3]} /><Row n={9} sel={[2]} /><Row n={17} sel={[3, 11]} /></>
    ) : (
      <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, 1fr)', gap: 10, ['--cw' as string]: '92px' }}>
          {deck.map((c) => <div key={c.id} className="card"><CardFace card={c} /></div>)}
          <div className="card"><CardBack /></div>
        </div>
      </>
    )}
  </div></LazyMotion>,
);
