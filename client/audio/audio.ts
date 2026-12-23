import { settings } from '../settings';

/** Every sound is synthesised, so there is nothing to download. */
let context: AudioContext | null = null, master: GainNode, noise: AudioBuffer;

/** Browsers only allow sound after a click; call this from one. */
export function unlockAudio() {
  if (context) return void context.resume();
  try { context = new AudioContext(); } catch { return; }
  master = context.createGain();
  master.connect(context.destination);
  noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

interface Tone { from: number; to?: number; type?: OscillatorType; length: number; gain: number; delay?: number }
function tone({ from, to = from, type = 'sine', length, gain, delay = 0 }: Tone) {
  if (!context) return;
  const t = context.currentTime + delay, o = context.createOscillator(), g = context.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(master); o.start(t); o.stop(t + length);
}
function hiss(frequency: number, length: number, gain: number, sweep = 1) {
  if (!context) return;
  const t = context.currentTime, s = context.createBufferSource(), f = context.createBiquadFilter(), g = context.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.setValueAtTime(frequency, t); f.frequency.exponentialRampToValueAtTime(frequency * sweep, t + length);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 0.5, length);
}
const bell = (note: number, gain: number, delay = 0) => { tone({ from: note, length: 1.4, gain, delay }); tone({ from: note * 2.76, length: 0.7, gain: gain * 0.4, delay }); tone({ from: note * 5.4, length: 0.3, gain: gain * 0.2, delay }); };

const SOUNDS = {
  swing: () => hiss(1400, 0.09, 0.22, 0.5),
  shoot: () => { tone({ from: 620, to: 220, type: 'triangle', length: 0.1, gain: 0.12 }); hiss(2600, 0.06, 0.12); },
  hit: () => { tone({ from: 190, to: 70, type: 'triangle', length: 0.1, gain: 0.25 }); hiss(900, 0.06, 0.2); },
  cast: () => { hiss(700, 0.25, 0.25, 3); tone({ from: 300, to: 640, length: 0.18, gain: 0.1 }); },
  blast: () => { hiss(320, 0.4, 0.5, 0.4); tone({ from: 130, to: 40, length: 0.35, gain: 0.35 }); },
  gold: () => { tone({ from: 1250, length: 0.07, gain: 0.06, type: 'triangle' }); tone({ from: 1870, length: 0.12, gain: 0.06, type: 'triangle', delay: 0.05 }); },
  level: () => [523, 659, 784, 1047].forEach((n, i) => tone({ from: n, length: 0.3, gain: 0.1, type: 'triangle', delay: i * 0.07 })),
  kill: () => { bell(330, 0.2); bell(494, 0.16, 0.14); },
  death: () => { bell(220, 0.22); bell(165, 0.2, 0.25); },
  tower: () => { SOUNDS.blast(); bell(147, 0.25, 0.2); },
  win: () => [262, 330, 392, 523, 659].forEach((n, i) => bell(n, 0.16, i * 0.16)),
  lose: () => [330, 262, 220, 165].forEach((n, i) => bell(n, 0.16, i * 0.28)),
  ping: () => { tone({ from: 880, length: 0.16, gain: 0.14 }); tone({ from: 1175, length: 0.25, gain: 0.12, delay: 0.1 }); },
  click: () => tone({ from: 480, to: 380, type: 'triangle', length: 0.05, gain: 0.08 }),
  buy: () => { SOUNDS.gold(); hiss(500, 0.1, 0.1); },
  denied: () => tone({ from: 160, to: 120, type: 'square', length: 0.1, gain: 0.05 }),
};
export type Sound = keyof typeof SOUNDS;
const lastPlayed: Partial<Record<Sound, number>> = {};

/** `nearness` from 0 to 1 fades sounds that happen far from the camera. */
export function play(sound: Sound, nearness = 1) {
  if (!context || nearness <= 0.03 || settings.volume <= 0) return;
  const now = performance.now();
  if (now - (lastPlayed[sound] ?? 0) < 45) return;
  lastPlayed[sound] = now;
  master.gain.value = settings.volume * nearness;
  SOUNDS[sound]();
}
