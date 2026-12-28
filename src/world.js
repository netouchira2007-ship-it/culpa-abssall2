import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
export const C = 4;
export const obstacles = [];
const models = {};
export async function loadModels(onProgress) {
  const names = ['Knight','Skeleton_Minion','Skeleton_Warrior','Skeleton_Rogue','Skeleton_Mage'];
  let n = 0;
  await Promise.all(names.map(async k => {
    models[k] = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${k}.glb`);
    onProgress(++n / names.length);
  }));
}
export function actor(scene, name, scale = 1) {
  const group = clone(models[name].scene);
  group.scale.setScalar(scale);
  group.traverse(o => {
    if (o.isMesh) o.castShadow = true;
    if (/Offhand|Badge|Rectangle|Spike|2H_Sword/.test(o.name)) o.visible = false;
  });
  scene.add(group);
  const mixer = new THREE.AnimationMixer(group);
  let current, locked = 0;
  return {
    group,
    get busy() { return locked > 0; },
    play(clip, once = 0) {
      if (!once && (locked > 0 || current?.getClip().name === clip)) return;
      const a = mixer.clipAction(THREE.AnimationClip.findByName(models[name].animations, clip));
      current?.fadeOut(0.12);
      a.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat).fadeIn(0.12);
      a.clampWhenFinished = true;
      a.timeScale = once ? a.getClip().duration / once : 1;
      a.play();
      current = a; locked = once;
    },
    update(dt) { locked -= dt; mixer.update(dt); },
  };
}
function stone(base) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#17141c'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) for (let x = -1; x < 4; x++) {
    g.fillStyle = `hsl(${base} 9% ${27 + Math.random() * 10}%)`;
    g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 64 + 2, 60, 60);
  }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.3})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export const MAP = `
#################
#B....#...m..g..#
#.....#.#######.#
#.....#.#p..w##.#
###G###.#...###.#
#..3....#.###...#
#.#####.#.###.###
#.#g..#...#w..r.#
#.#...#####.....#
#.#.r.....#..p..#
#.####.##.###.###
#......##...#.#.#
####.####.#...#.#
#m...#..#.#####.#
#..2...m#.......#
#S.1.####..r..m.#
#################`.trim().split('\n');
export function buildDungeon(scene) {
  const marks = [], torches = [], walls = []; let gate;
  MAP.forEach((row, j) => [...row].forEach((c, i) => {
    const x = i * C, z = j * C;
    if (c === '#') { walls.push([x, z]); obstacles.push({ x, z, w: C / 2, d: C / 2 }); return; }
    if (c !== '.') marks.push({ c, x, z, id: j * 100 + i });
    if ((i * 3 + j * 5) % 11 === 0) torches.push([x, z]);
    if (c === 'G') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(C, 6, 0.6), new THREE.MeshStandardMaterial({ color: 0x2b2522, metalness: 0.6 }));
      m.position.set(x, 3, z); scene.add(m); gate = { m, o: { x, z, w: C / 2, d: 0.3 } }; obstacles.push(gate.o);
    }
  }));
  const tex = stone(30); tex.repeat.set(MAP[0].length, MAP.length);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(MAP[0].length * C, MAP.length * C), new THREE.MeshStandardMaterial({ map: tex, color: 0x77706a }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((MAP[0].length - 1) * C / 2, 0, (MAP.length - 1) * C / 2); floor.receiveShadow = true; scene.add(floor);
  const wt = stone(220); wt.repeat.set(1, 1.5);
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(C, 6, C), new THREE.MeshStandardMaterial({ map: wt, color: 0x8a8490 }), walls.length);
  const mat = new THREE.Matrix4();
  walls.forEach(([x, z], n) => inst.setMatrixAt(n, mat.makeTranslation(x, 3, z)));
  inst.receiveShadow = true; scene.add(inst);
  const lights = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xd9772e, 30, 15); scene.add(l); return l; });
  return { marks, torches, lights, gate };
}
