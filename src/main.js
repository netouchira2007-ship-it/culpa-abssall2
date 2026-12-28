import * as THREE from 'three';
import './style.css';
import { MAP, C, obstacles, loadModels, actor, buildDungeon } from './world.js';
import { initAudio, setVolumes, play, api } from './audio.js';

const SPEED = 5, RANGE = 2.3, MAX_STAMINA = 8, SPRINT_MULTIPLIER = 1.7;
let stamina = 8, sprinting = false, sprintHeld = false;

// ===== Interface =====
document
  .querySelector('meta[name="viewport"]')
  ?.setAttribute(
    'content',
    'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
  );
const app = document.querySelector('#app') ?? document.body;
app.innerHTML = `
  <div id="hud">Vida<div id="health"><i></i></div><span id="info"></span></div>
  <button id="fullscreen-button" style="position:fixed;top:10px;right:10px;z-index:99999;background:#3b2b52;color:white;padding:15px;">TELA CHEIA</button>

  <div id="stamina-bar" style="position:fixed;top:65px;left:15px;width:150px;height:12px;background:#444;border:1px solid white;z-index:10;">
    <div id="stamina-fill" style="width:100%;height:100%;background:#20d878;"></div>
  </div>
  <div id="joystick"><div id="knob"></div></div>
  <button id="attack-button">Atacar</button>
  <button id="jump-button">PULAR</button>
  <button id="sprint-button" style="position:fixed;right:25px;bottom:120px;z-index:20;padding:18px;">Correr</button>
  <div class="acts"><button id="dodge">Esquiva</button><button id="block">Bloquear</button><button id="potion">Poção</button><button id="pause">Pausa</button></div>
  <p id="toast"></p>
  <div class="menu" id="menu"><h1>Culpa Abissal</h1><p id="status">Carregando…</p>
    <button id="new" hidden>Novo jogo</button><button id="continue" hidden>Continuar jogo</button><button id="options" hidden>Configurações</button><button id="about" hidden>Créditos</button>
    <div id="panel" hidden></div></div>
  <div id="cine" hidden><button id="skip">Pular</button><p></p></div>
  <div id="game-over"><h2>Sua culpa o consumiu</h2><button id="retry">Tentar novamente</button><button id="tomenu">Menu principal</button></div>
`;
const $ = (s) => document.querySelector(s);
const joystick = $('#joystick'),
  knob = $('#knob'),
  gameOver = $('#game-over');
  const fullscreenButton = $('#fullscreen-button');

fullscreenButton.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await app.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch (error) {
    console.error('Erro ao ativar tela cheia:', error);
  }
});

const NOTES = { 1: 'Suas pegadas ainda estão na poeira. Foi aqui que você abriu a primeira porta.', 2: 'Inscrição: “Cada porta aberta chama outra.”', 3: 'Diário: “O Guardião espera atrás da grade. Ela só cede quando os mortos silenciam.”' };
const KINDS = { m: 'Minion', w: 'Warrior', r: 'Rogue', g: 'Mage', B: 'Boss' };
const INTRO = ['Você só queria saber o que havia atrás da pedra.', 'A porta cedeu. Naquela noite, outras masmorras rasgaram campos, ruas e casas.', 'Ninguém sabe quem começou. Você sabe.', 'Desça. Encontre um jeito de fechar o que abriu.'];
const cfg = { bright: 100, gfx: 3, sens: 100, master: 80, music: 60, sfx: 80, voice: 80 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem('culpa-cfg'))); } catch {}
let cine = 0, yaw = 0, drag = null, stepT = 0;
const TYPES = {
  Minion: { model: 'Minion', hp: 3, speed: 2.8, reach: 1.3, dmg: 6, wait: 1.1, xp: 10 },
  Warrior: { model: 'Warrior', hp: 7, speed: 1.6, reach: 1.6, dmg: 14, wait: 1.8, xp: 25, armor: true },
  Rogue: { model: 'Rogue', hp: 4, speed: 2.4, reach: 1.3, dmg: 10, wait: 1.4, xp: 20, dash: true },
  Mage: { model: 'Mage', hp: 3, speed: 1.8, reach: 8, dmg: 11, wait: 2.3, xp: 25, ranged: true },
  Boss: { model: 'Warrior', hp: 40, speed: 2, reach: 2.6, dmg: 24, wait: 1.7, xp: 200, scale: 2, dash: true },
};
const RARITY = [['comum', 1, '#ddd'], ['rara', 2, '#4af'], ['épica', 3, '#c6f'], ['lendária', 5, '#fb3']];
const fresh = () => ({ dead: [], pos: null, level: 1, xp: 0, bonus: 0, potions: 2 });
const SAVE = 'cripta-save';
let data = fresh(), saved = null;
try { saved = JSON.parse(localStorage.getItem(SAVE)); } catch {}
const persist = () => { try { localStorage.setItem(SAVE, JSON.stringify(data)); } catch {} };

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
app.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0a14);
scene.fog = new THREE.Fog(0x0d0a14, 30, 52);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
scene.background.set(0x050407); scene.fog.color.set(0x050407); scene.fog.near = 6; scene.fog.far = 26;
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 70 : 55;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, [0.7, 1, 1.5, 2][cfg.gfx - 1]));
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
scene.add(new THREE.HemisphereLight(0x555a78, 0x120c0a, 1.4));
const sun = new THREE.DirectionalLight(0x8f9cc4, 0.9);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
scene.add(sun, sun.target);
const { marks, torches, lights, gate } = buildDungeon(scene);
const start = marks.find(m => m.c === 'S');

let hero, enemies = [], shots = [], drops = [], health = 100, paused = true;
let jumpVelocity = 0, grounded = true, cooldown = 0, dodge = 0, blocking = false;
const maxHealth = () => 100 + (data.level - 1) * 15;
const toast = (t, color = '#fff') => {
  const el = $('#toast'); el.textContent = t; el.style.color = color;
  clearTimeout(toast.id); toast.id = setTimeout(() => (el.textContent = ''), 4500);
};
function collides(x, z, r = 0.4) {
  return obstacles.some(o => !o.open && Math.abs(x - o.x) < o.w + r && Math.abs(z - o.z) < o.d + r);
}
function clear(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az));
  for (let i = 1; i < n; i++) if (collides(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0)) return false;
  return true;
}
function move(c, dx, dz) {
  const p = c.group.position;
  if (!collides(p.x + dx, p.z)) p.x += dx;
  if (!collides(p.x, p.z + dz)) p.z += dz;
}
const face = (c, dx, dz) => (c.group.rotation.y = Math.atan2(dx, dz));

function refreshGate() {
  if (gate.o.open || enemies.some(e => e.t !== TYPES.Boss)) return;
  gate.o.open = true; gate.m.visible = false; play('door'); toast('Ao longe, uma grade se abre.');
}
function restart() {
  [...enemies, ...shots, ...drops].forEach(o => scene.remove(o.group ?? o.mesh));
  enemies = []; shots = []; drops = [];
  for (const m of marks) {
    if (data.dead.includes(m.id)) continue;
    if (m.c === 'p') { const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), new THREE.MeshBasicMaterial({ color: '#a22' })); mesh.position.set(m.x, 0.5, m.z); scene.add(mesh); drops.push({ mesh, potion: true, id: m.id }); }
    const t = TYPES[KINDS[m.c]]; if (!t) continue;
    const e = actor(scene, 'Skeleton_' + t.model, t.scale);
    e.group.position.set(m.x, 0, m.z);
    Object.assign(e, { t, id: m.id, hp: t.hp, cooldown: 1, stunned: 0, wind: 0 });
    e.play('Idle'); enemies.push(e);
  }
  gate.o.open = false; gate.m.visible = true;
  const p = data.pos ?? [start.x, start.z];
  hero.group.position.set(p[0], 0, p[1]); hero.group.rotation.y = Math.PI; yaw = 0;
  health = maxHealth(); cooldown = dodge = jumpVelocity = 0; grounded = true; stamina = MAX_STAMINA;
  releaseJoystick(); gameOver.style.display = 'none'; toast.seen = new Set();
  hero.play('Idle', 0.01); refreshGate();
}
function jump() { if (grounded && health > 0 && !paused) { jumpVelocity = 8; grounded = false; hero.play('Jump_Full_Short', 0.72); } }
function roll() {
  if (paused || health <= 0 || stamina < 2 || dodge > 0) return;
  stamina -= 2; dodge = 0.35; hero.play('Dodge_Forward', 0.35);
}
function drink() {
  if (paused || health <= 0 || !data.potions || health >= maxHealth()) return;
  data.potions--; health = Math.min(maxHealth(), health + 50); persist();
}
function attack() {
  if (paused || cooldown > 0 || health <= 0 || blocking || dodge > 0) return;
  cooldown = 0.45; play('swing'); play('hero'); hero.play('1H_Melee_Attack_Slice_Horizontal', 0.45);
  const h = hero.group.position, a = hero.group.rotation.y;
  for (const e of enemies) {
    const dx = e.group.position.x - h.x, dz = e.group.position.z - h.z, d = Math.hypot(dx, dz) || 1;
    if (d > RANGE + (e.t.scale ? 0.8 : 0) || (dx * Math.sin(a) + dz * Math.cos(a)) / d < 0.2) continue;
    // warriors shrug off part of a frontal hit
    const front = e.t.armor && Math.cos(e.group.rotation.y - a) < -0.5;
    play('hit'); e.hp -= (1 + (data.level - 1) * 0.3 + data.bonus * 0.5) * (front ? 0.5 : 1);
    if (!e.t.scale) { e.stunned = 0.3; e.wind = 0; e.play('Hit_A', 0.3); move(e, dx / d * 0.5, dz / d * 0.5); }
    if (e.hp <= 0) die(e);
  }
  enemies = enemies.filter(e => e.hp > 0);
  refreshGate(); clearRoom();
}
function die(e) {
  play('foe');
  data.dead.push(e.id); persist();
  e.play('Death_A', 0.9); drops.push({ group: e.group, actor: e, life: 2, corpse: true });
  data.xp += e.t.xp;
  while (data.xp >= data.level * 50) { data.xp -= data.level * 50; data.level++; health = maxHealth(); toast(`Nível ${data.level}!`, '#fd6'); }
  if (Math.random() < 0.4 || e.t.scale) {
    const potion = !e.t.scale && Math.random() < 0.5;
    const r = e.t.scale ? 3 : Math.random() < 0.6 ? 0 : Math.random() < 0.75 ? 1 : 2;
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), new THREE.MeshBasicMaterial({ color: potion ? '#f45' : RARITY[r][2] }));
    mesh.position.copy(e.group.position).y = 0.5; scene.add(mesh);
    drops.push({ mesh, potion, r });
  }
}
function clearRoom() {
  if (data.dead.includes(marks.find(m => m.c === 'B').id)) toast('A primeira fenda se fechou. Restam muitas. Fim do capítulo 1.', '#fd6');
}
function hurt(amount, from) {
  if (dodge > 0 || health <= 0) return;
  const h = hero.group.position, a = hero.group.rotation.y;
  const dx = from.x - h.x, dz = from.z - h.z;
  if (blocking && dx * Math.sin(a) + dz * Math.cos(a) > 0 && stamina > 0.5) { amount *= 0.2; stamina -= 1; }
  health -= amount; play('hurt');
  if (health <= 0) { hero.play('Death_A', 1.2); gameOver.style.display = 'grid'; }
}
// ===== Controls =====
$('#jump-button').addEventListener('pointerdown', (e) => { e.preventDefault(); jump(); });
let inputX = 0,
  inputY = 0,
  pointerId = null;
const keys = {};
const sprintButton = $('#sprint-button');
const staminaFill = $('#stamina-fill');

function readJoystick(event) {
  const r = joystick.getBoundingClientRect();
  const max = 45;
  let x = event.clientX - r.left - r.width / 2;
  let y = event.clientY - r.top - r.height / 2;
  const d = Math.hypot(x, y);
  if (d > max) {
    x *= max / d;
    y *= max / d;
  }
  inputX = x / max;
  inputY = y / max;
  knob.style.transform = `translate(${x}px, ${y}px)`;
}
function releaseJoystick() {
  pointerId = null;
  inputX = 0;
  inputY = 0;
  knob.style.transform = '';
}
joystick.addEventListener('pointerdown', (e) => {
  pointerId = e.pointerId;
  joystick.setPointerCapture(pointerId);
  readJoystick(e);
});
joystick.addEventListener('pointermove', (e) => {
  if (e.pointerId === pointerId) readJoystick(e);
});
joystick.addEventListener('pointerup', releaseJoystick);
joystick.addEventListener('pointercancel', releaseJoystick);

$('#attack-button').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  attack();
});
sprintButton.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sprintHeld = true;
});

sprintButton.addEventListener('pointerup', () => {
  sprintHeld = false;
});

sprintButton.addEventListener('pointercancel', () => {
  sprintHeld = false;
});

sprintButton.addEventListener('pointerleave', () => {
  sprintHeld = false;
});
window.addEventListener('mousedown', (e) => {
  if (
    e.button === 0 &&
    !e.target.closest('#attack-button, #joystick, #game-over, button, .menu')
  ) {
    attack();
  }
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;

  if (e.code === 'Space') {
    e.preventDefault();

    jump();
  }
});

window.addEventListener('keyup', (e) => (keys[e.code] = false));
window.addEventListener('contextmenu', (e) => e.preventDefault());


$('#dodge').onpointerdown = roll;
$('#potion').onpointerdown = drink;
const block = $('#block');
block.onpointerdown = () => (keys.block = true);
block.onpointerup = block.onpointercancel = block.onpointerleave = () => (keys.block = false);
addEventListener('mousedown', e => { if (e.button === 2) keys.block = true; });
addEventListener('mouseup', e => { if (e.button === 2) keys.block = false; });
addEventListener('keydown', e => {
  if (e.code === 'KeyK' || e.code === 'ShiftLeft') roll();
  if (e.code === 'KeyQ') drink();
  if (e.code === 'Escape') setPaused(true);
});
$('#retry').onclick = () => { Object.assign(data, { dead: [], pos: null }); persist(); restart(); setPaused(false); };
$('#tomenu').onclick = () => { Object.assign(data, { dead: [], pos: null }); persist(); restart(); setPaused(true); };
function setPaused(p) { paused = p; $('#menu').hidden = !p; releaseJoystick(); for (const k in keys) keys[k] = false; }
const panel = $('#panel');
function apply() {
  renderer.domElement.style.filter = `brightness(${cfg.bright}%)`;
  sun.castShadow = cfg.gfx > 1;
  const size = cfg.gfx > 3 ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  setVolumes(cfg); resize();
}
const show = v => (v === undefined ? '' : ['Baixa', 'Média', 'Alta', 'Ultra'][v - 1]);
let backup;
const closePanel = () => { panel.hidden = true; $('#menu').classList.remove('sub'); };
$('#options').onclick = () => {
  backup = { ...cfg }; panel.hidden = false; $('#menu').classList.add('sub');
  panel.innerHTML = [['bright','Brilho',50,150],['gfx','Gráficos',1,4],['sens','Sensibilidade da câmera',30,250],['master','Volume geral',0,100],['music','Música',0,100],['sfx','Efeitos',0,100],['voice','Vozes',0,100]]
    .map(([k, n, min, max]) => `<label>${n}: <b>${k === 'gfx' ? show(cfg[k]) : cfg[k]}</b><input type="range" data-k="${k}" min="${min}" max="${max}" value="${cfg[k]}"></label>`).join('')
    + (document.fullscreenEnabled ? '<button id="full">Tela cheia</button>' : '') + '<button id="ok">Salvar e aplicar</button><button id="back">Voltar</button>';
};
panel.onclick = e => {
  const id = e.target.id;
  if (id === 'full') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (id === 'back') { Object.assign(cfg, backup); apply(); closePanel(); }
  if (id === 'ok') { try { localStorage.setItem('culpa-cfg', JSON.stringify(cfg)); } catch {} closePanel(); }
};
$('#about').onclick = () => { panel.hidden = !panel.hidden; panel.textContent = 'Culpa Abissal. Modelos 3D: KayKit, de Kay Lousberg (CC0). Motor: Three.js.'; };
$('#menu').addEventListener('click', e => { if (e.target.tagName === 'BUTTON') { initAudio(cfg); play('click'); } });
function endCine() { cine = 0; $('#cine').hidden = true; setPaused(false); toast(NOTES[1]); }
function nextLine() { if (cine >= INTRO.length) return endCine(); $('#cine p').textContent = INTRO[cine++]; }
$('#skip').onclick = endCine;
$('#cine').onclick = e => { if (e.target.id !== 'skip') nextLine(); };
$('#continue').onclick = () => setPaused(false);
$('#new').onclick = () => { data = fresh(); persist(); restart(); $('#continue').disabled = false; $('#menu').hidden = true; panel.hidden = true; $('#cine').hidden = false; nextLine(); };
const canvas = renderer.domElement;
canvas.style.touchAction = 'none';
canvas.addEventListener('pointerdown', e => (drag = { id: e.pointerId, x: e.clientX }));
addEventListener('pointermove', e => { if (drag?.id === e.pointerId) { yaw -= (e.clientX - drag.x) * 0.008 * cfg.sens / 100; drag.x = e.clientX; } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (drag?.id === e.pointerId) drag = null; });

function adult(a) {
  a.head ??= a.group.getObjectByName('head');
  a.head?.scale.setScalar(0.55);
  const k = a.t?.scale ?? 1; a.group.scale.set(0.9 * k, 1.12 * k, 0.9 * k);
}
let previous = 0;
function loop(ms) {
  const dt = Math.min((ms - previous) / 1000, 0.05); previous = ms;
  const h = hero.group.position;
  if (!paused) {
    cooldown -= dt; dodge -= dt;
    if (health > 0) {
      let x = inputX + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      let y = inputY + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
      const force = Math.hypot(x, y);
      if (force > 1) { x /= force; y /= force; }
      const walking = force > 0.1;
      blocking = !!(keys.block || keys.KeyL) && dodge <= 0;
      sprinting = walking && !blocking && stamina > 0 && !!(sprintHeld || keys.ControlLeft || keys.ControlRight);
      stamina = sprinting ? Math.max(0, stamina - dt) : Math.min(MAX_STAMINA, stamina + dt * 0.8);
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const mx = x * c + y * sn, mz = y * c - x * sn;
      if (walking && grounded && (stepT -= dt) <= 0) { stepT = sprinting ? 0.27 : 0.4; play('step'); }
      const near = enemies.find(e => e.group.position.distanceTo(h) < 6);
      api.combat = !!near;
      // camera eases behind the fight, or behind the hero when walking forward
      const goal = near ? Math.atan2(h.x - near.group.position.x, h.z - near.group.position.z) : walking && y < -0.3 ? Math.atan2(-mx, -mz) : yaw;
      if (!drag) yaw += Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw)) * dt * 1.5;
      if (walking) face(hero, mx, mz);
      const speed = blocking ? 2 : sprinting ? SPEED * SPRINT_MULTIPLIER : SPEED;
      if (dodge > 0) move(hero, Math.sin(hero.group.rotation.y) * 12 * dt, Math.cos(hero.group.rotation.y) * 12 * dt);
      else if (walking) move(hero, mx * speed * dt, mz * speed * dt);
      hero.play(blocking ? 'Blocking' : walking ? (sprinting ? 'Running_A' : 'Walking_A') : 'Idle');
      if (!grounded) {
        jumpVelocity -= 22 * dt; h.y += jumpVelocity * dt;
        if (h.y <= 0) { h.y = 0; grounded = true; }
      }
      for (const m of marks) if (NOTES[m.c] && !toast.seen.has(m.c) && Math.hypot(h.x - m.x, h.z - m.z) < 3) { toast.seen.add(m.c); toast(NOTES[m.c]); data.pos = [m.x, m.z]; persist(); }
      for (const e of enemies) {
        const p = e.group.position, dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz) || 1;
        e.cooldown -= dt; e.stunned -= dt;
        if (e.stunned > 0) continue;
        if (d > 14 || !clear(h.x, h.z, p.x, p.z)) { e.play('Idle'); e.wind = 0; continue; }
        if (e.wind > 0) {
          e.wind -= dt;
          if (e.wind <= 0) {
            if (e.t.ranged) {
              const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0x8cf }));
              mesh.position.set(p.x, 1, p.z); scene.add(mesh);
              shots.push({ mesh, vx: dx / d * 7, vz: dz / d * 7, life: 2, dmg: e.t.dmg });
            } else if (d < e.t.reach + 0.4) hurt(e.t.dmg, p);
          }
          continue;
        }
        face(e, dx, dz);
        const flee = e.t.ranged && d < 4;
        if (d > e.t.reach || flee) {
          const burst = e.t.dash && d < 5 && e.cooldown <= 0 ? 2.6 : 1;
          const v = (flee ? -1 : 1) * e.t.speed * burst * dt / d;
          move(e, dx * v, dz * v); e.play('Running_A');
        } else if (e.cooldown <= 0) {
          play('foe'); e.cooldown = e.t.wait; e.wind = 0.45;
          e.play(e.t.ranged ? 'Spellcast_Shoot' : '1H_Melee_Attack_Slice_Diagonal', 0.8);
        } else e.play('Idle');
      }
      for (const s of shots) {
        s.life -= dt; s.mesh.position.x += s.vx * dt; s.mesh.position.z += s.vz * dt;
        const p = s.mesh.position;
        if (Math.hypot(p.x - h.x, p.z - h.z) < 0.6 && h.y < 0.8) { hurt(s.dmg, p); s.life = 0; }
        if (collides(p.x, p.z, 0.1)) s.life = 0;
        if (s.life <= 0) scene.remove(s.mesh);
      }
      shots = shots.filter(s => s.life > 0);
    }
    for (const d of drops) {
      if (d.corpse) { d.actor.update(dt); if ((d.life -= dt) <= 0) { scene.remove(d.group); d.gone = true; } continue; }
      d.mesh.rotation.y += dt * 3;
      if (Math.hypot(d.mesh.position.x - h.x, d.mesh.position.z - h.z) < 1) {
        if (d.potion) { data.potions++; toast('Poção de vida', '#f67'); }
        else {
          const [name, value, color] = RARITY[d.r];
          if (value > data.bonus) { data.bonus = value; toast(`Espada ${name} equipada (+${value})`, color); }
          else toast(`Espada ${name}: a sua é melhor ou igual`, color);
        }
        persist(); if (d.id) data.dead.push(d.id);
        persist(); scene.remove(d.mesh); d.gone = true;
      }
    }
    drops = drops.filter(d => !d.gone);
    [hero, ...enemies].forEach(a => { a.update(dt); adult(a); });
  }
  torches.sort((a, b) => Math.hypot(a[0] - h.x, a[1] - h.z) - Math.hypot(b[0] - h.x, b[1] - h.z));
  lights.forEach((l, i) => { const t = torches[i]; l.position.set(t[0], 3.5, t[1]); l.intensity = 26 + Math.sin(ms / 90 + t[0]) * 5; });
  // pull the camera in until no wall sits between it and the hero
  const orbit = cine ? ms / 4000 : yaw, ox = Math.sin(orbit), oz = Math.cos(orbit);
  let dist = 0.5;
  while (dist < 4.6 && !collides(h.x + ox * (dist + 0.25), h.z + oz * (dist + 0.25), 0.25)) dist += 0.25;
  camera.position.set(h.x + ox * dist, 3.8 + (4.6 - dist) * 0.45, h.z + oz * dist);
  camera.lookAt(h.x - ox * 1.5, 1.2, h.z - oz * 1.5);
  sun.position.set(h.x + 4, 14, h.z + 8); sun.target.position.copy(h);
  staminaFill.style.width = `${Math.max(0, stamina / MAX_STAMINA) * 100}%`;
  $('#health i').style.width = `${Math.max(health, 0) / maxHealth() * 100}%`;
  $('#potion').textContent = `Poção ${data.potions}`;
  $('#info').textContent = `Nível ${data.level}  XP ${data.xp}/${data.level * 50}  ☠${enemies.length}  Espada +${data.bonus}`;
  renderer.render(scene, camera);
}
apply();
loadModels(p => ($('#status').textContent = `Carregando ${Math.round(p * 100)}%`)).then(() => {
  hero = actor(scene, 'Knight');
  const shrink = a => a.group.traverse(o => { if (o.isBone && o.name === 'head') o.scale.setScalar(0.65); });
  shrink(hero);
  if (saved) data = { ...fresh(), ...saved };
  restart();
  $('#status').textContent = 'Você abriu a primeira porta.';
  for (const id of ['new','continue','options','about']) $('#' + id).hidden = false;
  $('#continue').disabled = !saved;
  renderer.setAnimationLoop(loop);
}).catch(e => { console.error(e); $('#status').textContent = 'Falha ao carregar os modelos. Recarregue a página.'; });
