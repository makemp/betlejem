import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LIGHT } from './core/device.ts';
import { lightenShaders } from './core/light.ts';
import { Gfx } from './core/gfx.ts';
import { Env } from './core/env.ts';
import { LAYERS, loadArrays, url } from './core/materials.ts';
import { FAR_TREES, PROP_NAMES, type Props } from './world/props.ts';
import { World } from './world/world.ts';
import { CHAR_NAMES, Cast } from './actors/cast.ts';
import { Sound } from './audio/audio.ts';
import { Ui, type Settings } from './ui/ui.ts';
import { Game } from './game/game.ts';

const KEY = 'betlejem',
  settings: Settings = { quality: 1, volume: 0.8, voices: 1, music: 1, sensitivity: 1, invert: false };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
} catch {
  /* private window */
}
let game: Game | undefined;
const ui = new Ui(settings, () => {
  game?.applySettings();
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* fine */
  }
});

/** Resolves once every texture requested so far has arrived. */
const texturesLoaded = () =>
  new Promise<void>((done) => {
    const m = THREE.DefaultLoadingManager;
    let busy = false;
    m.onStart = () => {
      busy = true;
    };
    m.onLoad = () => {
      busy = false;
    };
    const tick = () => (busy ? setTimeout(tick, 60) : done());
    setTimeout(tick, 120);
  });

async function boot() {
  lightenShaders();
  const gfx = new Gfx(document.getElementById('c') as HTMLCanvasElement),
    scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(55, gfx.aspect, 0.08, 3000);
  gfx.onresize = (a) => {
    cam.aspect = a;
    cam.updateProjectionMatrix();
  };
  const env = new Env(gfx.r, scene),
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
    props = {} as Props & Record<string, THREE.Object3D>,
    things = [...PROP_NAMES, ...FAR_TREES];
  let n = 0;
  const sound = new Sound(),
    total = LAYERS.length + things.length + CHAR_NAMES.length + (LIGHT ? 5 : 4),
    step = () => ui.progress(Math.min(1, ++n / total));
  ui.progress(0);
  const [people] = await Promise.all([
    Cast.load(loader, step),
    loadArrays(LIGHT ? 1 : 8, step),
    sound.bank.open(),
    ...things.map(async (k) => {
      props[k] = (await loader.loadAsync(url(`props/${k}.glb`))).scene;
      step();
    }),
  ]);
  const textures = texturesLoaded(),
    world = new World(scene, props);
  step();
  const cast = new Cast(scene, people, world.stone);
  step();
  game = new Game(gfx, scene, cam, env, world, cast, props, sound, ui, settings);
  await textures;
  step();
  if (import.meta.env.DEV) Object.assign(window, { game, THREE });
  await gfx.r.compileAsync(scene, cam);
  step();
  // Android may take the graphics memory of a page in the background. The light version keeps no copy, so start afresh.
  if (LIGHT) gfx.r.domElement.addEventListener('webglcontextrestored', () => location.reload());
  if (game.changing) await game.changing;
  else game.warm();
  game.title();
  let last = performance.now();
  gfx.r.setAnimationLoop((now) => {
    const dt = (now - last) / 1000;
    last = now;
    game!.update(Math.max(0, dt));
  });
  ui.loaded();
  void sound.bank.prefetch(game.opening());
  if (import.meta.env.DEV) Object.assign(window, { ready: Math.round(performance.now()) });
}
boot().catch((e) => ui.fail(e));
