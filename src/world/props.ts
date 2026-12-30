// Everything that is placed by hand: rocks round the grotto, the camp, market clutter, the animals.
import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { patchProp } from '../core/materials.ts';
import { flat, instanced, type Placement } from './vegetation.ts';
import { emitters } from './town.ts';
import { ground, walkHeight, addCircle, addBox, rng, streamZ, CAMP, MANGER, SQUARE, pathAt } from './layout.ts';

export const PROP_NAMES = [
  'olive1',
  'olive2',
  'camel',
  'donkey',
  'sheep',
  'lamb',
  'ox',
  'namaqualand_boulder_02',
  'namaqualand_boulder_03',
  'namaqualand_boulder_05',
  'namaqualand_cliff_01',
  'namaqualand_cliff_02',
  'namaqualand_stones_01',
  'rock_face_02',
  'dead_tree_trunk_02',
  'dry_branches_medium_01',
  'stone_fire_pit',
  'wicker_basket_01',
  'wicker_basket_02',
  'wooden_bucket_01',
  'wooden_bucket_02',
  'wooden_stool_02',
  'wooden_bowl_01',
  'wooden_lantern_01',
  'treasure_chest',
  'ceramic_vase_02',
  'ceramic_vase_04',
  'ceramic_pot',
  'brass_goblets',
  'brass_vase_02',
  'brass_pot_01',
  'brass_diya_lantern',
  'carved_wooden_plate',
] as const;
/** thinner trees for the far side of the valley; only in the light set */
export const FAR_TREES = LIGHT ? ['olive1_far', 'olive2_far'] : [];
export type PropName = (typeof PROP_NAMES)[number];
export type Props = Record<PropName, THREE.Object3D>;

interface PlaceOpts {
  s?: number;
  sy?: number;
  dy?: number;
  y?: number;
  tx?: number;
  tz?: number;
  solid?: number;
}

/** Idle life for the animals, done in the vertex shader: breathing, a slow turn of the head. */
const animalHook =
  (len: number, k = 1, lift = false) =>
  (s: { vertexShader: string; fragmentShader: string }) => {
    if (lift)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n diffuseColor.rgb = pow(diffuseColor.rgb, vec3(.75))*vec3(.95,.86,.76)+vec3(.012,.010,.008);',
      );
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uAwe;').replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
    #ifdef USE_INSTANCING
      float ph_ = instanceMatrix[3].x*2.3+instanceMatrix[3].z*1.7;
    #else
      float ph_ = modelMatrix[3].x*2.3+modelMatrix[3].z*1.7;
    #endif
    float hd_ = smoothstep(${(len * 0.42).toFixed(3)},${(len * 0.95).toFixed(3)},position.z); float body_ = 1.-hd_;
    transformed.x *= 1.+.018*sin(uTime*1.7+ph_)*body_*smoothstep(.2,.5,position.y);
    float turn_ = sin(uTime*.43+ph_)*sin(uTime*.19+ph_*2.); transformed.x += hd_*turn_*${(len * 0.11 * k).toFixed(3)}; transformed.y += hd_*(sin(uTime*.57+ph_*1.3)*${(len * 0.05 * k).toFixed(3)}+uAwe.y*${(len * 0.13 * k).toFixed(3)});
    // a fright: a few stiff little hops, everyone in their own time
    transformed.y += uAwe.x*pow(abs(sin(uTime*7.+ph_*3.)),2.)*(.10+.05*sin(ph_*5.))*(.6+.4*sin(position.z*6.+uTime*14.+ph_));`,
    );
  };
const ANIMALS: Partial<Record<PropName, [number, string, number]>> = {
  camel: [1.39, '#e9d3ae', 0.7],
  donkey: [0.84, '#ffffff', 1],
  sheep: [0.65, '#fff4e2', 1],
  lamb: [0.32, '#fff8ea', 1],
  ox: [1.28, '#f2dcc4', 0.7],
};
const ROCK_TINT: Partial<Record<PropName, string>> = {
  namaqualand_cliff_01: '#fff0d2',
  namaqualand_cliff_02: '#fff0d2',
  rock_face_02: '#ffeccc',
  namaqualand_boulder_02: '#b9d2ea',
  namaqualand_boulder_03: '#b9d2ea',
  namaqualand_boulder_05: '#b9d2ea',
  ceramic_vase_02: '#c98f63',
  ceramic_vase_04: '#b98a66',
};

export function preparePropMaterials(props: Props) {
  for (const name of PROP_NAMES) {
    if (name.startsWith('olive')) continue;
    const a = ANIMALS[name];
    if (a)
      patchProp(props[name], {
        hook: animalHook(a[0], a[2], name === 'donkey'),
        key: 'animal' + name,
        tint: a[1],
        rough: 0.92,
        each: (m: THREE.MeshPhysicalMaterial) => {
          m.metalness = 0;
          m.clearcoat = 0;
        },
      });
    else patchProp(props[name], { tint: ROCK_TINT[name] });
  }
}

export function placeProps(scene: THREE.Scene, props: Props) {
  const lists = new Map<PropName, Placement[]>();
  const put = (n: PropName, x: number, z: number, r = 0, o: PlaceOpts = {}) => {
    const y = (o.y ?? ground(x, z)) + (o.dy ?? 0),
      s = o.s ?? 1;
    if (!lists.has(n)) lists.set(n, []);
    lists.get(n)!.push({ x, y, z, r, s, sy: o.sy, tx: o.tx, tz: o.tz });
    if (o.solid) addCircle(x, z, o.solid);
  };
  const R = rng(77),
    [cx, cz] = CAMP,
    [mx, mz] = MANGER,
    [sx, sz] = SQUARE;

  // ---- the grotto: weathered limestone around a level apron, the stable leaning against it
  put('namaqualand_cliff_02', mx - 1, mz - 8.2, 0, { s: 1.25, sy: 1.3, dy: -1.2 });
  put('namaqualand_cliff_02', mx + 17.5, mz + 6, -Math.PI / 2 - 0.15, { s: 1.05, sy: 1.15, y: 11.2 });
  put('namaqualand_cliff_02', mx - 17.5, mz + 7, Math.PI / 2 + 0.1, { s: 1.05, sy: 1.1, y: 11.0 });
  put('namaqualand_cliff_01', mx + 9.5, mz - 2.6, -0.55, { s: 1.5, y: 11.9 });
  put('namaqualand_cliff_01', mx - 9.8, mz - 2.2, 0.55, { s: 1.45, y: 11.9 });
  put('rock_face_02', mx + 6.6, mz + 1.2, -0.7, { s: 1.35, y: 12.3 });
  put('rock_face_02', mx - 5.4, mz + 0.6, 0.5, { s: 1.3, y: 12.3 });
  for (const [x, z, s, r] of [
    [-7.6, 5.4, 1.1, 0.4],
    [8.8, 4.6, 1.2, 2],
    [-12.5, 11, 1.4, 1.2],
    [13.5, 15, 1.3, 3],
    [-10.5, 21, 1.1, 5],
    [11.8, 23, 1.2, 0.8],
  ])
    put('namaqualand_boulder_03', mx + x, mz + z, r, { s, dy: -0.15, solid: 1.25 * s });
  for (const [x, z, s, r] of [
    [-5.9, 6.6, 0.9, 1],
    [6.4, 6.4, 0.8, 2.6],
    [10.6, 8, 1, 4],
    [-9.8, 14.6, 1, 0.3],
    [-13.2, 17, 1.4, 2],
  ])
    put('namaqualand_boulder_02', mx + x, mz + z, r, { s, dy: -0.05, solid: 0.8 * s });

  // ---- stones along the way
  for (let i = 0; i < 46; i++) {
    const z = -96 + R() * 246,
      p = pathAt(z),
      sd = R() < 0.5 ? -1 : 1,
      off = 3 + Math.pow(R(), 1.5) * 20,
      x = p[0] + sd * off;
    if ((z < -6 && z > -92) || Math.abs(z - streamZ(x)) < 3 || Math.hypot(x - cx, z - cz) < 9) continue;
    const k = R(),
      s = 0.7 + R() * 0.9,
      big = k < 0.35 && off > 4.6;
    put(big ? 'namaqualand_boulder_03' : k < 0.65 ? 'namaqualand_boulder_02' : 'namaqualand_boulder_05', x, z, R() * 6.28, {
      s,
      dy: -0.12 * s,
      solid: big ? 1.2 * s : k < 0.65 ? 0.7 * s : 0,
    });
  }
  for (let i = 0; i < 26; i++) {
    const x = -26 + i * 2 + R() * 1.4,
      z = streamZ(x) + (R() < 0.5 ? -1 : 1) * (1.5 + R() * 1.2);
    if (Math.abs(x + 4) < 4) continue;
    put(R() < 0.3 ? 'namaqualand_boulder_02' : 'namaqualand_boulder_05', x, z, R() * 6.28, { s: 0.5 + R() * 0.8, dy: -0.1 });
  }

  // ---- the shepherds' camp
  put('stone_fire_pit', cx, cz, 0.4, { dy: 0.1 });
  put('dead_tree_trunk_02', cx - 1.7, cz - 1.5, 0.72, { s: 0.72, dy: -0.02 });
  addBox(cx - 1.7, cz - 1.5, 1.4, 0.3, 0.72, 0.6);
  put('wooden_stool_02', cx + 1.95, cz - 0.75, 1, { s: 2.1 });
  put('wicker_basket_01', cx - 3.4, cz + 0.9, 0.6, { s: 1.4 });
  put('ceramic_pot', cx - 3.6, cz - 0.1, 1.3, { s: 0.8 });
  put('wooden_bowl_01', cx + 1.0, cz - 1.3, 0);
  put('wooden_bucket_02', cx + 3.6, cz - 1.8, 0, { solid: 0.35 });
  put('dry_branches_medium_01', cx + 2.9, cz + 1.7, 0.7);
  put('dry_branches_medium_01', cx + 3.2, cz + 1.4, 2.2, { dy: 0.12 });
  for (const [x, z, r] of [
    [9.2, 143, 2.2],
    [10.6, 146.4, 4.1],
    [12.4, 141.2, 0.7],
    [8.4, 150.6, 5.2],
    [14, 147.5, 2.6],
    [15.6, 150.5, 3.6],
    [17.6, 148.6, 0.5],
    [13.4, 152.4, 1.4],
    [16.8, 153.2, 5.5],
    [-6.5, 139, 3.4],
    [-9.4, 142, 1.2],
    [-8.2, 136.4, 5],
    [6.6, 135.5, 1.9],
    [-11.5, 146, 2.9],
    [11.4, 134.4, 4.4],
  ])
    put('sheep', x, z, r, { s: 0.92 + R() * 0.2, solid: 0.5 });
  for (const [x, z, r] of [
    [8.6, 144.2, 1.4],
    [16.4, 151.4, 2.2],
    [-7.4, 140.4, 0.2],
  ])
    put('lamb', x, z, r, { s: 1.15 });

  // ---- the lamb that strayed waits beside this trunk (see quest)
  put('dead_tree_trunk_02', -18.4, streamZ(-18.4) + 6.3, 0.3, { s: 1.0 });

  // ---- household clutter in town
  const jar: PropName[] = ['ceramic_vase_02', 'ceramic_vase_04', 'ceramic_pot'];
  const cluster = (x: number, z: number, n: number, sp = 0.55) => {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28,
        d = sp * Math.sqrt(R()),
        k = jar[(R() * 3) | 0];
      put(k, x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.28, {
        s: k === 'ceramic_pot' ? 1.1 + R() * 0.3 : 1.7 + R() * 1.0,
      });
    }
  };
  cluster(sx + 9.7, sz - 7.4, 5);
  cluster(sx - 9.4, sz + 4.6, 4);
  cluster(-7.2, -26.4, 4);
  cluster(1.6, -27.4, 3);
  cluster(-7.0, -36.0, 3);
  cluster(2.0, -35.9, 4);
  cluster(sx + 5.4, sz + 1.5, 3, 0.35);
  put('wooden_bucket_01', sx + 2.3, sz + 1.0, 1);
  put('wooden_bucket_02', sx + 10.0, sz + 1.6, 0, { solid: 0.35 });
  put('wicker_basket_01', sx + 9.9, sz + 0.6, 0.5, { s: 1.6 });
  put('wicker_basket_02', sx - 9.2, sz + 3.2, 1, { s: 1.7 });
  put('wicker_basket_01', -7.1, -28.0, 1.2, { s: 1.5 });
  put('donkey', sx - 7.6, sz + 7.6, 1.9, { solid: 0.8 });

  // ---- inside and around the stable
  put('ox', mx - 2.05, mz - 2.1, 0.72, { y: 12.53, solid: 0.9 });
  put('donkey', mx + 2.25, mz - 2.0, -0.78, { y: 12.53, solid: 0.8 });
  put('wooden_bucket_01', mx + 3.1, mz + 0.6, 0.4, { y: 12.53, s: 1.1 });
  put('wicker_basket_01', mx - 3.0, mz + 1.5, 0.9, { y: 12.53, s: 1.4 });
  put('ceramic_pot', mx - 3.1, mz + 0.7, 0.2, { y: 12.53, s: 0.9 });
  put('wooden_bowl_01', mx - 2.55, mz + 0.95, 0.2, { y: 12.53 });
  put('sheep', mx - 3.9, mz + 5.6, 2.3, { solid: 0.5 });
  put('sheep', mx - 5.1, mz + 4.8, 1.6, { solid: 0.5 });
  put('lamb', mx - 3.4, mz + 6.5, 2.7, { s: 1.1 });
  for (const [x, z, r] of [
    [9.2, 9.4, -2.3],
    [11.6, 7.2, -1.9],
    [12.6, 11.4, -2.6],
  ])
    put('camel', mx + x, mz + z, r, { solid: 1.1 });

  // ---- a lantern under every hanging lamp
  for (const e of emitters) if (e.kind === 'lamp') put('wooden_lantern_01', e.x, e.z, e.x * 3, { y: e.y - 0.16, s: 0.95 });

  /** small things need not be drawn from the next hill */
  const near: { m: THREE.InstancedMesh; r: number }[] = [];
  for (const [n, l] of lists)
    for (const m of instanced(scene, flat(props[n]), l, (s) => s.material!, n.includes('cliff') ? 500 : 30)) {
      const big = /boulder|camel|ox|trunk/.test(n);
      if (!/cliff|rock_face/.test(n)) near.push({ m, r: (LIGHT ? (big ? 62 : 30) : big ? 95 : 55) + m.boundingSphere!.radius });
      if (LIGHT) m.castShadow = big || /cliff|rock_face|sheep|donkey/.test(n);
    }
  return near;
}

/** A single movable instance (the lost lamb). */
export function propObject(props: Props, n: PropName, x = 0, z = 0) {
  const g = new THREE.Group();
  for (const p of flat(props[n])) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(x, walkHeight(x, z), z);
  return g;
}
