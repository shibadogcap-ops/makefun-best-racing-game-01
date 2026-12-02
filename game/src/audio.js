// Generated WebAudio only — no audio files. The engine is two detuned
// oscillators through a lowpass whose pitch follows speed; skid noise is a
// looped noise buffer through a bandpass. Everything starts on the first
// user gesture (keydown/pointerdown wired in main.js) because browsers block
// AudioContext before that.

import { clamp } from './util.js';

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engOsc1: null,
    engOsc2: null,
    engGain: null,
    engFilter: null,
    skidGain: null,
    skidFilter: null,
    noiseBuf: null,
    started: false,
  };
}

function makeNoise(ctx, seconds = 1) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function ensureAudio(a) {
  if (a.started) {
    if (a.ctx && a.ctx.state === 'suspended') a.ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    const ctx = new AC();
    a.ctx = ctx;
    a.master = ctx.createGain();
    a.master.gain.value = 0.5;
    a.master.connect(ctx.destination);

    // Engine: saw + square an octave down, lowpassed.
    a.engFilter = ctx.createBiquadFilter();
    a.engFilter.type = 'lowpass';
    a.engFilter.frequency.value = 520;
    a.engFilter.Q.value = 1.2;
    a.engGain = ctx.createGain();
    a.engGain.gain.value = 0;
    a.engOsc1 = ctx.createOscillator();
    a.engOsc1.type = 'sawtooth';
    a.engOsc1.frequency.value = 70;
    a.engOsc2 = ctx.createOscillator();
    a.engOsc2.type = 'square';
    a.engOsc2.frequency.value = 35;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    a.engOsc1.connect(a.engFilter);
    a.engOsc2.connect(g2);
    g2.connect(a.engFilter);
    a.engFilter.connect(a.engGain);
    a.engGain.connect(a.master);
    a.engOsc1.start();
    a.engOsc2.start();

    // Skid: looped white noise through a bandpass.
    a.noiseBuf = makeNoise(ctx);
    const src = ctx.createBufferSource();
    src.buffer = a.noiseBuf;
    src.loop = true;
    a.skidFilter = ctx.createBiquadFilter();
    a.skidFilter.type = 'bandpass';
    a.skidFilter.frequency.value = 950;
    a.skidFilter.Q.value = 0.8;
    a.skidGain = ctx.createGain();
    a.skidGain.gain.value = 0;
    src.connect(a.skidFilter);
    a.skidFilter.connect(a.skidGain);
    a.skidGain.connect(a.master);
    src.start();

    a.started = true;
  } catch {
    a.started = false;
  }
}

// Per-frame: speed01 is 0..1 of top speed, throttle 0..1, drift 0..1.
export function engine(a, speed01, throttle, drift, running) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime;
  const freq = 55 + speed01 * 165 + throttle * 28;
  a.engOsc1.frequency.setTargetAtTime(freq, t, 0.06);
  a.engOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
  a.engFilter.frequency.setTargetAtTime(380 + speed01 * 900 + throttle * 200, t, 0.08);
  const vol = running ? 0.045 + speed01 * 0.075 + throttle * 0.05 : 0;
  a.engGain.gain.setTargetAtTime(vol, t, 0.09);
  const skidVol = running ? clamp(drift, 0, 1) * 0.16 : 0;
  a.skidGain.gain.setTargetAtTime(skidVol, t, 0.05);
  a.skidFilter.frequency.setTargetAtTime(750 + speed01 * 500, t, 0.1);
}

function blip(a, freq, dur, vol = 0.2, when = 0) {
  if (!a.started || !a.ctx) return;
  const ctx = a.ctx;
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g);
  g.connect(a.master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export function beep(a, final) {
  blip(a, final ? 880 : 440, final ? 0.4 : 0.16, 0.22);
}

export function jingle(a) {
  // Little rising fanfare as the lights go out.
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => blip(a, f, 0.22, 0.16, i * 0.09));
  blip(a, 1318.5, 0.5, 0.14, notes.length * 0.09);
}

export function click(a) {
  blip(a, 720, 0.06, 0.12);
}

export function finish(a) {
  const seq = [523.25, 523.25, 523.25, 659.25, 783.99, 1046.5];
  seq.forEach((f, i) => blip(a, f, i === seq.length - 1 ? 0.6 : 0.16, 0.18, i * 0.13));
}
