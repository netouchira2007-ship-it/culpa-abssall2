let ctx, buses;
export function initAudio(cfg) {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  const master = ctx.createGain(); master.connect(ctx.destination);
  buses = { master, music: ctx.createGain(), sfx: ctx.createGain(), voice: ctx.createGain() };
  ['music', 'sfx', 'voice'].forEach(k => buses[k].connect(master));
  setVolumes(cfg);
  for (const f of [55, 55.6, 82.4]) tone('music', f, f, 0, 0.12);
  let beat = 0;
  setInterval(() => {
    if (api.combat) tone('music', 90, 40, 0.25, 0.5);
    else if (beat % 8 === 0) tone('music', [220, 207, 175][(beat / 8) % 3], 165, 3, 0.07);
    beat++;
  }, 500);
}
export function setVolumes(c) { if (buses) for (const k in buses) buses[k].gain.value = c[k] / 100; }
function tone(bus, from, to, time, vol, type = 'sine') {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(from, t); g.gain.setValueAtTime(vol, t);
  if (time) { o.frequency.exponentialRampToValueAtTime(to, t + time); g.gain.exponentialRampToValueAtTime(0.001, t + time); }
  o.connect(g).connect(buses[bus]); o.start(); if (time) o.stop(t + time);
}
const SOUNDS = {
  step: ['sfx', 110, 50, 0.07, 0.15], swing: ['sfx', 600, 120, 0.14, 0.12, 'triangle'],
  hit: ['sfx', 190, 40, 0.16, 0.4, 'square'], door: ['sfx', 70, 35, 1.1, 0.4, 'sawtooth'],
  click: ['sfx', 500, 350, 0.06, 0.15], hero: ['voice', 210, 120, 0.18, 0.2, 'sawtooth'],
  hurt: ['voice', 260, 90, 0.35, 0.3, 'sawtooth'], foe: ['voice', 130, 55, 0.5, 0.18, 'sawtooth'],
};
export const api = { combat: false };
export const play = n => tone(...SOUNDS[n]);
