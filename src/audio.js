// Tovushlar kod bilan yaratiladi — alohida fayl kerak emas.
import { settings } from './settings.js';

let ctx = null;
let master = null;
let noiseBuffer = null;

export function initAudio() {
  if (ctx) {
    ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = settings.volume;
  master.connect(ctx.destination);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

function envelope(volume, duration) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  gain.connect(master);
  return gain;
}

export function gunshot(volume = 0.25, duration = 0.18, cutoff = 2200) {
  if (!ctx) return;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  source.connect(filter).connect(envelope(volume, duration));
  source.start();
  source.stop(ctx.currentTime + duration);
}

export function beep(frequency, volume = 0.1, duration = 0.1) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = frequency;
  osc.connect(envelope(volume, duration));
  osc.start();
  osc.stop(ctx.currentTime + duration);
}

export function setVolume(value) {
  if (master) master.gain.value = value;
}
