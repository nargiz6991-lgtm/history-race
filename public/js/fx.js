/** Fireworks (2D canvas particles) and confetti for the victory ceremony. */
import { popSound } from './audio.js';

export class Fireworks {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.parts = []; this.rockets = []; this.on = false;
    this._frame = this._frame.bind(this);
    this._resize = () => { const r = window.devicePixelRatio || 1; this.c.width = this.c.clientWidth * r; this.c.height = this.c.clientHeight * r; this.g.setTransform(r, 0, 0, r, 0, 0); };
    window.addEventListener('resize', this._resize);
  }
  start(seconds = 12) {
    this._resize(); this.on = true; this.until = performance.now() + seconds * 1000;
    if (!this.raf) this.raf = requestAnimationFrame(this._frame);
  }
  stop() { this.on = false; }
  _launch() {
    const w = this.c.clientWidth, h = this.c.clientHeight;
    this.rockets.push({ x: w * (0.15 + Math.random() * 0.7), y: h, vx: (Math.random() - 0.5) * 2, vy: -(h * 0.011 + Math.random() * 4), hue: Math.random() * 360 });
  }
  _explode(r) {
    popSound();
    const n = 70 + (Math.random() * 50) | 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, s = 2 + Math.random() * 4.5;
      this.parts.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, hue: r.hue + Math.random() * 40 - 20 });
    }
  }
  _frame(now) {
    const g = this.g, w = this.c.clientWidth, h = this.c.clientHeight;
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    if (this.on && now < this.until && Math.random() < 0.06) this._launch();
    for (const r of this.rockets) {
      r.x += r.vx; r.y += r.vy; r.vy += 0.09;
      g.fillStyle = `hsl(${r.hue},100%,70%)`; g.fillRect(r.x, r.y, 3, 6);
      if (r.vy >= -0.5) { r.dead = true; this._explode(r); }
    }
    this.rockets = this.rockets.filter((r) => !r.dead);
    for (const p of this.parts) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012;
      g.fillStyle = `hsla(${p.hue},100%,${55 + p.life * 20}%,${Math.max(0, p.life)})`;
      g.beginPath(); g.arc(p.x, p.y, 2.2, 0, Math.PI * 2); g.fill();
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    if (this.on && now < this.until || this.parts.length || this.rockets.length) this.raf = requestAnimationFrame(this._frame);
    else { this.raf = null; g.clearRect(0, 0, w, h); }
  }
}

export function confetti(container, n = 120) {
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i'); d.className = 'confetti';
    d.style.left = Math.random() * 100 + '%';
    d.style.background = `hsl(${Math.random() * 360},95%,60%)`;
    d.style.animationDelay = Math.random() * 1.5 + 's';
    d.style.animationDuration = 2.5 + Math.random() * 2 + 's';
    container.appendChild(d); setTimeout(() => d.remove(), 6000);
  }
}
