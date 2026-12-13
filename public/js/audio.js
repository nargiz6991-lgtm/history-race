/** Synthesised racing sounds (Web Audio API): engine, boost, countdown, correct/wrong, fireworks. */
let ctx = null, master = null, enabled = localStorage.getItem('hr_sound') !== 'off';
let engine = null;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = enabled ? 0.8 : 0; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { ac(); }
export function soundOn() { return enabled; }
export function toggleSound() {
  enabled = !enabled; localStorage.setItem('hr_sound', enabled ? 'on' : 'off');
  if (master) master.gain.setTargetAtTime(enabled ? 0.8 : 0, ctx.currentTime, 0.05);
  return enabled;
}
function noiseBuffer(sec) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function tone(freq, dur, type = 'sine', vol = 0.3, when = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

/** Continuous engine idle – rpm 0..1 */
export function startEngine() {
  const a = ac(); if (!a || engine) return;
  const out = a.createGain(); out.gain.value = 0.0; out.connect(master);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 4; lp.connect(out);
  const o1 = a.createOscillator(); o1.type = 'sawtooth';
  const o2 = a.createOscillator(); o2.type = 'square';
  const o3 = a.createOscillator(); o3.type = 'sawtooth';
  const g2 = a.createGain(); g2.gain.value = 0.35; const g3 = a.createGain(); g3.gain.value = 0.25;
  o1.connect(lp); o2.connect(g2).connect(lp); o3.connect(g3).connect(lp);
  // amplitude "firing" modulation
  const lfo = a.createOscillator(); lfo.frequency.value = 24; const lg = a.createGain(); lg.gain.value = 0.04; lfo.connect(lg).connect(out.gain);
  [o1, o2, o3, lfo].forEach((o) => o.start());
  engine = { out, lp, o1, o2, o3, lfo, rpm: 0 };
  setRpm(0.1);
  out.gain.setTargetAtTime(0.11, a.currentTime, 0.3);
}
export function setRpm(r) {
  if (!engine || !ctx) return;
  r = Math.max(0, Math.min(1, r)); engine.rpm = r;
  const f = 38 + r * 120, t = ctx.currentTime;
  engine.o1.frequency.setTargetAtTime(f, t, 0.12);
  engine.o2.frequency.setTargetAtTime(f * 2.01, t, 0.12);
  engine.o3.frequency.setTargetAtTime(f * 0.5, t, 0.12);
  engine.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.12);
  engine.lp.frequency.setTargetAtTime(500 + r * 2400, t, 0.12);
  engine.out.gain.setTargetAtTime(0.09 + r * 0.1, t, 0.15);
}
export function stopEngine() {
  if (!engine || !ctx) return;
  const e = engine; engine = null;
  e.out.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  setTimeout(() => [e.o1, e.o2, e.o3, e.lfo].forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 800);
}

/** Rev-up + turbo whoosh */
export function boostSound() {
  const a = ac(); if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
  o.type = 'sawtooth'; lp.type = 'lowpass'; lp.Q.value = 6;
  o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.55); o.frequency.exponentialRampToValueAtTime(140, t + 1.1);
  lp.frequency.setValueAtTime(600, t); lp.frequency.exponentialRampToValueAtTime(3500, t + 0.5); lp.frequency.exponentialRampToValueAtTime(900, t + 1.1);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
  o.connect(lp).connect(g).connect(master); o.start(t); o.stop(t + 1.3);
  const n = a.createBufferSource(); n.buffer = noiseBuffer(1);
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
  const ng = a.createGain(); ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.12, t + 0.2); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  n.connect(bp).connect(ng).connect(master); n.start(t); n.stop(t + 1);
  if (engine) { setRpm(1); setTimeout(() => setRpm(0.15), 1100); }
}
export function beep(go) { tone(go ? 880 : 440, go ? 0.6 : 0.25, 'square', 0.18); }
export function correctSound() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.22, i * 0.07)); boostSound(); }
export function wrongSound() { tone(160, 0.35, 'sawtooth', 0.2); tone(120, 0.45, 'sawtooth', 0.2, 0.12); }
export function clickSound() { tone(1200, 0.05, 'sine', 0.08); }
export function popSound() {
  const a = ac(); if (!a) return;
  const t = a.currentTime, n = a.createBufferSource(); n.buffer = noiseBuffer(0.6);
  const g = a.createGain(), lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
  g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  n.connect(lp).connect(g).connect(master); n.start(t);
}
export function fanfare() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.2, i * 0.15)); }
