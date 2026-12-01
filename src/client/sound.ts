// Tiny synthesized sound effects (no audio files). Off switch is remembered.
let ctx: AudioContext | null = null;
let on = typeof localStorage !== 'undefined' ? localStorage.getItem('liar.sound') !== 'off' : true;

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try { localStorage.setItem('liar.sound', v ? 'on' : 'off'); } catch { /* private mode */ }
}

function ac(): AudioContext | null {
  if (!on) return null;
  const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slideTo?: number) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export type Sfx = 'place' | 'liar' | 'flip' | 'win' | 'lose' | 'turn' | 'tap';
export function sfx(name: Sfx) {
  if (!on) return;
  try {
    switch (name) {
      case 'tap': tone(520, 0.05, 'triangle', 0.05); break;
      case 'place': tone(180, 0.09, 'triangle', 0.14, 0, 90); tone(900, 0.03, 'square', 0.03); break;
      case 'liar': tone(110, 0.5, 'sawtooth', 0.12, 0, 55); tone(220, 0.3, 'square', 0.06, 0.02, 110); break;
      case 'flip': tone(700, 0.06, 'triangle', 0.06, 0, 1100); break;
      case 'turn': tone(660, 0.12, 'sine', 0.08); tone(880, 0.16, 'sine', 0.08, 0.12); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.1, i * 0.12)); break;
      case 'lose': tone(300, 0.4, 'triangle', 0.08, 0, 150); break;
    }
  } catch { /* audio blocked */ }
}
