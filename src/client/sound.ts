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

function noise(dur: number, vol: number, when = 0, lo = 800, hi = 4000) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + when;
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(lo, t);
  f.frequency.exponentialRampToValueAtTime(hi, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

export type Sfx = 'place' | 'liar' | 'flip' | 'win' | 'lose' | 'turn' | 'tap' | 'select' | 'pickup' | 'deal' | 'tick' | 'achieve' | 'caught' | 'safe';
export function sfx(name: Sfx) {
  if (!on) return;
  try {
    switch (name) {
      case 'select': tone(880, 0.04, 'triangle', 0.05, 0, 1100); break;
      case 'pickup': noise(0.35, 0.22, 0, 600, 2500); noise(0.25, 0.18, 0.12, 700, 2800); tone(140, 0.25, 'sine', 0.1, 0.05, 90); break;
      case 'deal': for (let i = 0; i < 6; i++) noise(0.05, 0.14, i * 0.07, 2500, 4000); break;
      case 'tick': tone(1200, 0.03, 'square', 0.04); break;
      case 'achieve': [784, 988, 1175].forEach((f, i) => tone(f, 0.3, 'sine', 0.09, i * 0.09)); break;
      case 'caught': tone(196, 0.5, 'sawtooth', 0.09, 0, 98); tone(392, 0.15, 'square', 0.05, 0.05); break;
      case 'safe': tone(523, 0.12, 'triangle', 0.08); tone(784, 0.25, 'triangle', 0.08, 0.1); break;
      case 'tap': tone(520, 0.05, 'triangle', 0.05); break;
      case 'place': noise(0.09, 0.22, 0, 1200, 3500); tone(160, 0.1, 'triangle', 0.14, 0, 80); break;
      case 'liar': tone(110, 0.5, 'sawtooth', 0.12, 0, 55); tone(220, 0.3, 'square', 0.06, 0.02, 110); noise(0.25, 0.2, 0, 200, 2500); break;
      case 'flip': noise(0.12, 0.16, 0, 3000, 900); tone(700, 0.05, 'triangle', 0.04, 0, 1100); break;
      case 'turn': tone(660, 0.12, 'sine', 0.08); tone(880, 0.16, 'sine', 0.08, 0.12); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.1, i * 0.12)); [523, 659, 784, 1047].forEach((f) => tone(f, 0.9, 'sine', 0.06, 0.5)); noise(0.5, 0.08, 0.5, 6000, 3000); break;
      case 'lose': [392, 349, 311, 262].forEach((f, i) => tone(f, 0.4, 'triangle', 0.09, i * 0.22, f * 0.9)); break;
    }
  } catch { /* audio blocked */ }
}
