// Loads every person in the story and puts them where they belong.
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { Actor, Player, makeCrook, makeSpear, makeStaff } from './actor.ts';
import { addWings, Host } from './wings.ts';
import { PRAYING, manners } from './acts.ts';
import { LIGHT } from '../core/device.ts';
import { charMaterial, url } from '../core/materials.ts';
import { CAMP, GATE, MANGER, SQUARE, addCircle } from '../world/layout.ts';

export const CHAR_NAMES = [
  'shepherd',
  'mary',
  'joseph',
  'melchior',
  'caspar',
  'balthazar',
  'angel_open',
  'angel_pray',
  'elder',
  'boy',
  'watchman',
  'innkeeper',
  'woman',
  'grandmother',
  'baby',
] as const;
export type CharName = (typeof CHAR_NAMES)[number];
/** the choir in the sky has a model of its own in the light set */
const HOST = (LIGHT ? 'angel_host' : 'angel_pray') as CharName,
  SEEN = LIGHT ? 48 : 80;

const [mx, mz] = MANGER,
  FLOOR = 12.53;
/** The floor of the stable is the origin for everything in the closing scene. */
export const stage = (x: number, z: number, y = 0) => new THREE.Vector3(mx + x, FLOOR + y, mz + z);

export class Cast {
  readonly all: Actor[] = [];
  player: Player;
  elder: Actor;
  boy: Actor;
  watchman: Actor;
  woman: Actor;
  grandmother: Actor;
  innkeeper: Actor;
  mary: Actor;
  joseph: Actor;
  baby: Actor;
  kings: Actor[];
  angel: Actor;
  inner: Actor[];
  host: Host;
  /** when set, everyone who can turn their head looks here */
  lookAt: THREE.Vector3 | null = null;

  static async load(loader: { loadAsync(u: string): Promise<GLTF> }, onStep: () => void) {
    const src = {} as Record<CharName, GLTF>;
    const [clips] = await Promise.all([
      fetch(url('clips.json')).then((r) => r.json()),
      ...[...new Set([...CHAR_NAMES, HOST])].map(async (n) => {
        src[n] = await loader.loadAsync(url(`chars/${n}.glb`));
        onStep();
      }),
    ]);
    return { src, clips };
  }

  constructor(scene: THREE.Scene, { src, clips }: Awaited<ReturnType<typeof Cast.load>>, wood: THREE.Material) {
    const add = <T extends Actor>(a: T) => {
      scene.add(a.root);
      this.all.push(a);
      return a;
    };
    const make = (n: CharName, o = {}) => add(new Actor(src[n], n, o) as Actor);
    const [cx, cz] = CAMP,
      [sx, sz] = SQUARE;

    this.player = add(new Player(src.shepherd, clips, makeCrook(wood)));

    // the living, along the road
    this.elder = make('elder', { pitch0: 0 }).at(cx - 1.35, cz - 1.75, 0.55);
    this.elder.root.position.y += 0.02;
    this.boy = make('boy', { pitch0: 0 }).at(cx + 1.95, cz - 0.8, -1.0);
    this.watchman = make('watchman').at(GATE[0] + 0.1, GATE[1] + 2.6, 0);
    this.woman = make('woman').at(sx + 2.0, sz + 1.3, 2.4);
    this.grandmother = make('grandmother').at(-6.4, -34.6, 1.45);
    this.innkeeper = make('innkeeper').at(sx + 9.2, sz - 3.2, -1.5);
    for (const a of [this.elder, this.boy, this.watchman, this.woman, this.grandmother, this.innkeeper])
      addCircle(a.root.position.x, a.root.position.z, 0.42, a.name);

    // the holy family
    const put = (a: Actor, x: number, z: number, ry: number, y = 0) => {
      a.root.position.copy(stage(x, z, y));
      a.root.rotation.y = ry;
      return a;
    };
    this.mary = put(make('mary', { still: true, pitch0: 0.66, yaw0: -0.07, turn: 0.78 }), -1.3, -0.18, Math.PI / 2 - 0.3);
    this.joseph = put(make('joseph', { still: true, pitch0: 0.52, yaw0: 0.1 }), 0.5, -1.12, -0.3);
    this.baby = make('baby', { asleep: true, still: true });
    this.baby.root.position.copy(stage(0.2, 0.13, 0.705));
    this.baby.root.rotation.set(-Math.PI / 2 + 0.2, 1.0, 0, 'YXZ');

    // the kings: seen only once the story reaches them
    this.kings = [
      put(make('melchior', { still: true, pitch0: 0.42 }), 1.62, 1.35, -2.42),
      put(make('caspar', { still: true, pitch0: 0.42, yaw0: -0.1 }), 2.75, 1.7, -2.3),
      put(make('balthazar', { still: true, pitch0: 0.47, yaw0: 0.14 }), 3.05, 0.62, -1.9),
    ];
    for (const a of this.kings) a.root.visible = false;

    // angels
    this.angel = make('angel_open', { still: true, pitch0: 0.1, fly: true });
    addWings(this.angel, 1.35);
    this.angel.root.visible = false;
    this.inner = [
      put(make('angel_pray', { still: true, fly: true, pitch0: 0.5 }), -2.75, -0.75, 1.25, 0.28),
      put(make('angel_pray', { still: true, fly: true, pitch0: 0.5 }), 2.45, -1.05, -1.15, 0.32),
      put(make('angel_open', { still: true, fly: true, pitch0: 0.2 }), -0.72, -2.75, 0.12, 0.62),
    ];
    for (const a of this.inner) {
      addWings(a, 0.82);
      a.root.visible = false;
    }
    this.mary.body.own = PRAYING;
    this.mary.act({ arms: null }, 0);
    this.watchman.carry(makeSpear(wood));
    this.joseph.carry(makeStaff(wood));
    this.host = new Host(scene, src[HOST], charMaterial, 26);
    for (const a of this.all) Object.assign(a, manners(a.name));
    this.home = new Map(this.all.map((a) => [a, { p: a.root.position.clone(), ry: a.root.rotation.y }]));
  }
  private home: Map<Actor, { p: THREE.Vector3; ry: number }>;
  /** In a scene everyone waits for the script; afterwards they go back to their own ways. */
  direct(on: boolean) {
    for (const a of this.all) a.directed = on;
  }
  /** Back to where, and how, they were at the beginning. */
  reset(...who: Actor[]) {
    for (const a of who) {
      a.halt();
      a.act({ legs: null, spine: null, arms: null }, 0);
      a.gaze = null;
      a.wings?.set(1.9, 1);
      const h = this.home.get(a)!;
      if (a === this.player) this.player.grip();
      else {
        a.root.position.copy(h.p);
        a.root.rotation.y = h.ry;
      }
    }
  }
  update(dt: number, head: THREE.Vector3 | null, eye: THREE.Vector3) {
    for (const a of this.all)
      if (a !== this.player) {
        if (!(a.model.visible = a.root.position.distanceToSquared(eye) < SEEN * SEEN)) continue;
        a.o.see = this.lookAt ? 40 : 7;
        a.idle(dt, head);
      }
  }
}
