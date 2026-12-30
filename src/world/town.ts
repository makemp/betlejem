import * as THREE from 'three';
import type { Builder, Finish, P3 } from './build.ts';
import { L } from '../core/materials.ts';
import { ground, pathAt, rng, noise, addBox, addCircle, GATE, SQUARE, BRIDGE, bridgeDeck, CAMP, MANGER } from './layout.ts';
const WARM = [2.6, 1.25, 0.42],
  DIM = [0.9, 0.42, 0.15];
/** things that burn; `k` scales the light, `ox`/`oz` push it away from the wall behind */
export interface Emitter {
  x: number;
  y: number;
  z: number;
  i: number;
  r: number;
  kind: 'fire' | 'torch' | 'lamp' | 'window';
  c: [number, number, number];
  k?: number;
  ox?: number;
  oz?: number;
}
export const emitters: Emitter[] = [];
export const light = (p: THREE.Vector3, i: number, r: number, kind: Emitter['kind'], c?: [number, number, number]) => {
  const l: Emitter = { x: p.x, y: p.y, z: p.z, i, r, kind, c: c ?? [1, 0.56, 0.24] };
  emitters.push(l);
  return l;
};
const LIME = [1.12, 1.05, 0.92],
  SAND = [1.08, 0.96, 0.78],
  WHITE = [1.3, 1.24, 1.1];
const WALLS = [
  { lay: L.ashlar, sc: 0.34, tint: LIME },
  { lay: L.plasterStone, sc: 0.26, tint: [1.12, 1.04, 0.9] },
  { lay: L.stone, sc: 0.32, tint: SAND },
  { lay: L.plaster, sc: 0.3, tint: [1.5, 1.0, 0.8] },
  { lay: L.clay, sc: 0.3, tint: [1.45, 1.38, 1.22] },
  { lay: L.rubble, sc: 0.3, tint: [1.15, 1.08, 0.95] },
];
type Rng = () => number;
function windowAt(b: Builder, x: number, y: number, z: number, w: number, h: number, lit: number[] | null, R: Rng) {
  // z: wall plane, facing +z
  b.face(
    [x - w / 2, y, z + 0.012],
    [w, 0, 0],
    [0, h, 0],
    lit ? { mode: 2, tint: lit } : { lay: L.planks, sc: 0.5, tint: [0.09, 0.08, 0.07] },
  );
  const o = { lay: L.limestone, sc: 0.5, tint: [1.0, 0.95, 0.84] };
  b.box(x - w / 2 - 0.07, y - 0.05, z + 0.05, 0.14, h + 0.1, 0.16, o);
  b.box(x + w / 2 + 0.07, y - 0.05, z + 0.05, 0.14, h + 0.1, 0.16, o);
  b.box(x, y + h, z + 0.06, w + 0.36, 0.16, 0.2, o);
  b.box(x, y - 0.13, z + 0.08, w + 0.4, 0.1, 0.26, o);
  b.box(x, y, z + 0.03, 0.035, h, 0.035, { lay: L.planks, sc: 1, tint: [0.35, 0.26, 0.18] });
  b.box(x, y + h * 0.5, z + 0.03, w, 0.035, 0.035, { lay: L.planks, sc: 1, tint: [0.35, 0.26, 0.18] });
  if (R() < 0.6)
    for (const s of [-1, 1]) {
      b.push(x + s * (w / 2 + 0.02), y, z + 0.14, s * (-0.5 - R() * 0.9));
      b.box(s * w * 0.27, 0, 0, w * 0.54, h, 0.035, { lay: L.planks, sc: 0.9, tint: [0.62, 0.5, 0.38] });
      b.pop();
    }
}
function doorAt(
  b: Builder,
  x: number,
  y: number,
  z: number,
  R: Rng,
  o: { w?: number; h?: number; tint?: number[]; arch?: boolean } = {},
) {
  const w = o.w ?? 1.0,
    h = o.h ?? 2.05,
    st = { lay: L.limestone, sc: 0.45, tint: [1.04, 0.97, 0.85] };
  b.box(x, y, z + 0.03, w, h, 0.06, { lay: L.planks, sc: 0.62, tint: o.tint ?? [0.66, 0.47, 0.32] });
  for (const k of [0.35, 1.55]) b.box(x, y + k, z + 0.07, w, 0.09, 0.02, { lay: L.planks, sc: 1.2, tint: [0.28, 0.22, 0.18] });
  if (o.arch) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * (i + 0.5)) / n,
        r = w / 2 + 0.13;
      b.push(x + Math.cos(a) * r, y + h - 0.02 + Math.sin(a) * r, z + 0.07, 0, 0, a - Math.PI / 2);
      b.box(0, -0.14, 0, ((Math.PI * r) / n) * 1.02, 0.28, 0.2, { ...st, tint: st.tint.map((t) => t * (0.88 + R() * 0.2)) });
      b.pop();
    }
    b.face([x - w / 2, y + h, z + 0.02], [w, 0, 0], [0, (w / 2) * 0.98, 0], { lay: L.planks, sc: 0.6, tint: [0.2, 0.15, 0.1] });
  } else b.box(x, y + h, z + 0.08, w + 0.62, 0.26, 0.24, st);
  for (const s of [-1, 1])
    for (let k = 0; k < 4; k++)
      b.box(x + s * (w / 2 + 0.12), y + (k * h) / 4, z + 0.07, 0.24 + (k % 2) * 0.06, h / 4 - 0.012, 0.2, {
        ...st,
        tint: st.tint.map((t) => t * (0.86 + R() * 0.24)),
      });
  b.box(x, y - 0.2, z + 0.32, w + 0.7, 0.2, 0.66, { ...st, wob: 0.02 });
}
export interface HouseOptions {
  wall?: number;
  door?: boolean;
  dx?: number;
  arch?: boolean;
  lit?: number;
  lamp?: boolean;
  awning?: boolean;
  upper?: boolean;
  dome?: boolean;
  stairs?: boolean;
  off?: number;
}
export function house(b: Builder, x: number, z: number, rot: number, w: number, d: number, h: number, o: HouseOptions = {}) {
  const R = rng((x * 73 + z * 131 + 9999) | 0),
    c = Math.cos(rot),
    s = Math.sin(rot);
  let y = 1e9,
    yh = -1e9;
  for (const [a, e] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [0, 1],
  ]) {
    const g = ground(x + ((a * w) / 2) * c + ((e * d) / 2) * s, z - ((a * w) / 2) * s + ((e * d) / 2) * c);
    y = Math.min(y, g);
    yh = Math.max(yh, g);
  }
  const fy = ground(x + (d / 2) * s * 1.1, z + (d / 2) * c * 1.1),
    base = fy - y + 0.02;
  const W = { ...WALLS[o.wall ?? (R() * WALLS.length) | 0] };
  W.tint = W.tint.map((t, i) => t * (0.86 + R() * 0.22) * (i === 2 ? 0.97 : 1));
  const wob = 0.07;
  b.push(x, y - 0.4, z, rot);
  const H = h + 0.4 + base,
    par = 0.5 + R() * 0.25,
    roof = { lay: L.dirt, sc: 0.3, tint: [1.0, 0.92, 0.8] };
  b.box(0, 0, 0, w, H, d, { ...W, wob, grad: true, gy: 0.4 + base, top: roof, noBottom: true });
  const cap = { lay: L.limestone, sc: 0.4, tint: [1.0, 0.94, 0.82], wob };
  const P = (x_: number, z_: number, w_: number, d_: number, y_ = H, p = par) => {
    b.box(x_, y_ - 0.02, z_, w_, p, d_, { ...W, wob, noBottom: true });
    b.box(x_, y_ + p - 0.03, z_, w_ + 0.07, 0.08, d_ + 0.07, cap);
  };
  P(0, d / 2 - 0.13, w, 0.26);
  P(0, -d / 2 + 0.13, w, 0.26);
  P(w / 2 - 0.13, 0, 0.26, d - 0.5);
  P(-w / 2 + 0.13, 0, 0.26, d - 0.5);
  if (R() < 0.75)
    for (let i = 0, n = Math.floor(w / 0.85); i < n; i++) {
      const vx = -w / 2 + ((i + 0.5) * w) / n;
      b.beam([vx, H - 0.32, d / 2 - 0.1], [vx, H - 0.34 + R() * 0.03, d / 2 + 0.3 + R() * 0.16], 0.12, 0.12, {
        tint: [0.62, 0.48, 0.36],
      });
    }
  const fl = 0.4 + base;
  if (o.door !== false) {
    const dx = o.dx ?? (R() - 0.5) * (w - 2.6);
    doorAt(b, dx, fl, d / 2 + 0.03, R, {
      arch: o.arch ?? R() < 0.45,
      tint: [
        [0.62, 0.45, 0.3],
        [0.36, 0.44, 0.46],
        [0.55, 0.32, 0.22],
      ][(R() * 3) | 0],
    });
    for (const k of [-1, 1]) {
      const wx = dx + k * (1.6 + R() * 0.6);
      if (Math.abs(wx) < w / 2 - 0.5) {
        const lit = R() < (o.lit ?? 0.5);
        windowAt(b, wx, fl + 1.15 + R() * 0.15, d / 2 + 0.03, 0.5, 0.62, lit ? WARM : null, R);
        if (lit && R() < 0.6) light(b.world(wx, fl + 1.4, d / 2 + 0.8), 5, 7, 'window');
      }
    }
    if (o.lamp ?? R() < 0.4) {
      const lx = dx + (R() < 0.5 ? -0.95 : 0.95),
        p = b.world(lx, fl + 2.12, d / 2 + 0.34);
      b.beam([lx, fl + 2.45, d / 2], [lx, fl + 2.45, d / 2 + 0.4], 0.05);
      Object.assign(light(p, 9, 9, 'lamp'), { ox: Math.sin(rot) * 0.45, oz: Math.cos(rot) * 0.45 });
    }
    if (o.awning ?? R() < 0.32) {
      const aw = 2.6 + R(),
        a0 = fl + 2.62,
        tc = [
          [
            [0.95, 0.32, 0.22],
            [1.2, 1.1, 0.9],
          ],
          [
            [0.35, 0.5, 0.62],
            [1.15, 1.1, 0.95],
          ],
          [
            [0.95, 0.68, 0.3],
            [0.8, 0.4, 0.2],
          ],
        ][(R() * 3) | 0];
      const n = 8;
      for (let i = 0; i < n; i++) {
        const t = tc[i % 2],
          X = dx - aw / 2 + (i * aw) / n;
        b.face(
          [X, a0 - 0.55, d / 2 + 1.75],
          [aw / n, 0, 0],
          [0, 0.35, -0.85],
          { lay: L.clay, sc: 0.8, tint: t, wob: 0.05 },
          1,
          2,
        );
        b.face([X, a0 - 0.2, d / 2 + 0.9], [aw / n, 0, 0], [0, 0.2, -0.88], { lay: L.clay, sc: 0.8, tint: t, wob: 0.05 }, 1, 2);
        b.face([X, a0 - 0.75, d / 2 + 1.76], [aw / n, 0, 0], [0, 0.2, -0.01], { lay: L.clay, sc: 0.8, tint: t, wob: 0.05 });
      }
      for (const k of [-1, 1])
        b.beam([dx + k * (aw / 2 - 0.05), fl - 0.2, d / 2 + 1.72], [dx + k * (aw / 2 - 0.05), a0 - 0.52, d / 2 + 1.72], 0.08);
    }
  }
  if (h > 3.6)
    for (let i = 0; i < 2; i++)
      if (R() < 0.75) windowAt(b, (i ? 1 : -1) * w * 0.26, fl + h - 1.35, d / 2 + 0.03, 0.46, 0.58, R() < 0.3 ? WARM : null, R);
  for (const k of [-1, 1])
    if (R() < 0.7) {
      b.push((k * w) / 2, 0, 0, (k * Math.PI) / 2);
      windowAt(b, (R() - 0.5) * d * 0.4, fl + 1.3 + R() * 0.5, 0.03, 0.44, 0.55, R() < 0.35 ? WARM : null, R);
      b.pop();
    }
  if (o.upper ?? R() < 0.45) {
    const uw = w * (0.45 + R() * 0.15),
      ud = d * (0.5 + R() * 0.3),
      ux = ((R() < 0.5 ? -1 : 1) * (w - uw)) / 2,
      uz = -(d - ud) / 2,
      uh = 2.2 + R() * 0.5;
    b.box(ux, H - 0.02, uz, uw, uh, ud, { ...W, wob, top: roof, noBottom: true });
    b.push(ux, 0, uz);
    P(0, ud / 2 - 0.11, uw, 0.22, H + uh, 0.32);
    P(0, -ud / 2 + 0.11, uw, 0.22, H + uh, 0.32);
    P(uw / 2 - 0.11, 0, 0.22, ud - 0.4, H + uh, 0.32);
    P(-uw / 2 + 0.11, 0, 0.22, ud - 0.4, H + uh, 0.32);
    windowAt(b, 0, H + 0.85, ud / 2 + 0.03, 0.5, 0.62, R() < 0.5 ? DIM : null, R);
    b.pop();
  } else if (o.dome ?? R() < 0.4)
    b.dome((R() - 0.5) * w * 0.2, H - 0.05, -d * 0.05, Math.min(w, d) * 0.36, 0.8, { lay: L.clay, sc: 0.3, tint: WHITE });
  if (o.stairs ?? R() < 0.35) {
    const n = 11,
      sd = R() < 0.5 ? -1 : 1;
    for (let i = 0; i < n; i++)
      b.box(sd * (w / 2 + 0.5), 0, d / 2 - 0.3 - (i * (d - 0.6)) / n, 1.0, 0.4 + base + ((i + 1) * h) / n, (d - 0.6) / n + 0.02, {
        ...W,
        wob: 0.03,
        noBottom: true,
      });
    addBox(x + sd * (w / 2 + 0.5) * c, z - sd * (w / 2 + 0.5) * s, 0.55, d / 2, rot, 1.2);
  }
  b.pop();
  const cl = addBox(x, z, w / 2 + 0.05, d / 2 + 0.05, rot, h + 1);
  cl.y0 = y;
  return { y: fy };
}
const stoneWall = (
  b: Builder,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  h: number,
  t = 0.55,
  o: Finish & { even?: boolean; free?: boolean } = {},
) => {
  const l = Math.hypot(x1 - x0, z1 - z0),
    n = Math.max(1, Math.round(l / 2)),
    rot = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n,
      x = x0 + (x1 - x0) * a,
      z = z0 + (z1 - z0) * a,
      y = Math.min(
        ground(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n),
        ground(x0 + ((x1 - x0) * (i + 1)) / n, z0 + ((z1 - z0) * (i + 1)) / n),
      );
    const hh = h * (o.even ? 1 : 0.8 + 0.35 * noise(x * 0.5, z * 0.5));
    b.push(x, y - 0.35, z, rot);
    b.box(0, 0, 0, l / n + 0.06, hh + 0.35, t, {
      lay: L.rubble,
      sc: 0.42,
      tint: [1.12, 1.05, 0.92],
      wob: 0.09,
      seg: 0.7,
      grad: true,
      gy: 0.35,
      noBottom: true,
      ...o,
    });
    b.pop();
  }
  if (!o.free) addBox((x0 + x1) / 2, (z0 + z1) / 2, l / 2, t / 2 + 0.05, rot, h);
};
export function buildTown(b: Builder) {
  // ---- the gate
  const g = pathAt(GATE[1]),
    gx = g[0],
    gz = GATE[1],
    gy = ground(gx, gz),
    A = { lay: L.ashlar, sc: 0.32, tint: LIME, wob: 0.06, grad: true, gy: 0.4, noBottom: true };
  for (const s of [-1, 1]) {
    const x = gx + s * 3.35;
    b.push(x, gy - 0.4, gz);
    b.box(0, 0, 0, 2.7, 6.1, 2.8, { ...A, top: { lay: L.dirt } });
    for (const [mx, mz] of [
      [-1.05, 1.15],
      [0, 1.15],
      [1.05, 1.15],
      [-1.05, -1.15],
      [0, -1.15],
      [1.05, -1.15],
      [-1.1, 0],
      [1.1, 0],
    ])
      b.box(mx, 6.08, mz, 0.62, 0.6, 0.5, { ...A, grad: false });
    b.pop();
    addBox(x, gz, 1.4, 1.45, 0, 6);
    const p = new THREE.Vector3(x - s * 0.1, gy + 2.55, gz + 1.72);
    Object.assign(light(p, 17, 17, 'torch'), { oz: 1.5 });
    b.beam([p.x, p.y - 0.75, gz + 1.4], [p.x, p.y - 0.1, p.z], 0.07);
  }
  {
    const sh = new THREE.Shape();
    sh.moveTo(-2.1, 0);
    sh.lineTo(-2.1, 5.2);
    sh.lineTo(2.1, 5.2);
    sh.lineTo(2.1, 0);
    sh.lineTo(1.62, 0);
    sh.lineTo(1.62, 2.5);
    sh.absarc(0, 2.5, 1.62, 0, Math.PI, false);
    sh.lineTo(-1.62, 0);
    const e = new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelEnabled: false, curveSegments: 14 });
    b.push(gx, gy - 0.05, gz - 0.85);
    b.geo(e, { lay: L.ashlar, sc: 0.32, tint: LIME });
    for (let i = 0; i < 11; i++) {
      const a = (Math.PI * (i + 0.5)) / 11;
      b.push(Math.cos(a) * 1.82, 2.5 + Math.sin(a) * 1.82, 0.85, 0, 0, a - Math.PI / 2);
      b.box(0, -0.21, 0, 0.53, 0.42, 1.86, {
        lay: L.limestone,
        sc: 0.4,
        tint: [1.08 - (i % 2) * 0.12, 1.0 - (i % 2) * 0.11, 0.88 - (i % 2) * 0.1],
      });
      b.pop();
    }
    for (let i = -2; i <= 2; i++) b.box(i * 0.92, 5.2, 0.85, 0.5, 0.5, 1.5, { ...A, grad: false });
    b.pop();
  }
  for (const s of [-1, 1]) {
    let x = gx + s * 4.6,
      z = gz;
    for (let i = 0; i < 5; i++) {
      const nx = x + s * 6.4,
        nz = z - (i > 1 ? 1.6 : 0.2) * (i > 2 ? 1.6 : 1);
      stoneWall(b, x, z, nx, nz, 3.1, 0.8, { lay: L.ashlar, sc: 0.32, tint: LIME, even: true, seg: 1.2 });
      for (let k = 0; k < 4; k++) {
        const a = (k + 0.5) / 4,
          mx = x + (nx - x) * a,
          mz = z + (nz - z) * a;
        b.push(mx, ground(mx, mz) + 2.9, mz);
        b.box(0, 0, 0, 0.8, 0.72, 0.6, { ...A, grad: false });
        b.pop();
      }
      x = nx;
      z = nz;
    }
  }
  // ---- houses along the street, front rows then a skyline behind
  const H: [number, number, number, number, number, HouseOptions][] = [
    [-1, -21, 6.6, 5.4, 3.1, { lamp: true }],
    [1, -22.5, 7.2, 5.8, 4.4, { wall: 1, arch: true, lamp: true, upper: false }],
    [-1, -30, 7.4, 6, 4.5, { wall: 0, awning: true, upper: false }],
    [1, -32, 6.2, 5.6, 3.0, { dome: true, upper: false, wall: 4 }],
    [-1, -39, 6, 5.4, 3.2, { stairs: true }],
    [1, -73, 6.6, 5.4, 3.2, { off: 1.2 }],
    [-1, -70.5, 6.6, 6, 3.4, { dome: true, upper: false, off: 1 }],
    [-1, -80, 6, 5.2, 3, { off: 1.5 }],
  ];
  const front = (sd: number, z: number, w: number, d: number, h: number, o: HouseOptions) => {
    const p = pathAt(z),
      q = pathAt(z - 1.5),
      r = pathAt(z + 1.5),
      t = Math.atan2(q[0] - r[0], -(q[1] - r[1])),
      off = 4.4 + (o.off ?? 0) + d / 2,
      nx = Math.cos(t) * sd,
      nz = Math.sin(t) * sd;
    house(b, p[0] + nx * off, z + nz * off, Math.atan2(-nx, -nz), w, d, h, o);
  };
  for (const a of H) front(...a);
  // the square: inn to the east, houses west and south
  const [sx, sz] = SQUARE;
  house(b, sx + 14.2, sz - 3.5, -Math.PI / 2 - 0.1, 10.5, 7, 4.8, {
    wall: 1,
    arch: true,
    lit: 1,
    upper: false,
    lamp: true,
    awning: true,
    dx: 0,
    stairs: true,
  });
  house(b, sx - 13.2, sz + 1.5, Math.PI / 2, 7.5, 6, 3.2, { wall: 2, dome: true, upper: false, lit: 0.9 });
  house(b, sx - 11.2, sz - 9, Math.PI / 2 - 0.5, 6.5, 5.6, 4.4, { wall: 4, upper: false });
  house(b, sx + 11.8, sz + 8.6, -Math.PI / 2 + 0.55, 6.4, 5.6, 3.1, { wall: 0, upper: true });
  for (const [x, z, r, w, d, h, o] of [
    [-19, -28, 1.3, 7, 6, 4.2, {}],
    [-20, -37, 1.6, 6, 6, 5.2, { dome: true, upper: false }],
    [15.5, -25, -1.5, 7, 6, 5, {}],
    [17, -36, -1.7, 7, 7, 3.6, { upper: true }],
    [-21, -53, 1.5, 8, 6, 4.6, { upper: true }],
    [31, -52, -1.5, 8, 7, 5.4, { dome: true, upper: false }],
    [31, -64, -1.4, 7, 6, 3.6, { upper: true }],
    [-16, -76, 1.2, 7, 6, 4.4, {}],
    [-4, -88, 0.4, 7, 6, 3.6, { dome: true, upper: false }],
    [27, -42, -1.2, 6, 6, 4, {}],
    [-28, -44, 1.5, 7, 6, 3.4, { dome: true, upper: false }],
    [-29, -31, 1.2, 6, 6, 4, {}],
  ] as [number, number, number, number, number, number, HouseOptions][])
    house(b, x, z, r, w, d, h, { lit: 0.55, ...o });
  // ---- the well
  {
    const x = sx + 3.6,
      z = sz + 0.5,
      y = ground(x, z);
    b.push(x, y, z);
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 12; i++) {
        const a = ((i + (r % 2) * 0.5) / 12) * 6.2832;
        b.push(Math.cos(a) * 0.98, r * 0.24 - 0.1, Math.sin(a) * 0.98, -a + Math.PI / 2);
        b.box(0, 0, 0, 0.52, 0.235, 0.3, {
          lay: L.limestone,
          sc: 0.5,
          tint: [1.1, 1.02, 0.88].map((t) => t * (0.82 + ((i * 7 + r * 5) % 10) * 0.03)),
          wob: 0.02,
        });
        b.pop();
      }
    b.cyl(0, 0.45, 0, 0.85, 0.85, 0.02, { mode: 2, tint: [0.002, 0.004, 0.008] }, 16, 1);
    for (const s of [-1, 1]) b.beam([s * 1.02, 0, 0], [s * 0.98, 2.35, 0], 0.15);
    b.beam([-1.25, 2.3, 0], [1.25, 2.34, 0], 0.15);
    b.beam([-0.8, 1.75, 0], [0.8, 1.75, 0], 0.11, 0.11);
    b.beam([0.1, 0.9, 0], [0.1, 1.75, 0], 0.025);
    b.pop();
    addCircle(x, z, 1.2);
  }
  // ---- terraces and field walls
  for (const [x0, z0, x1, z1, h] of [
    [-3, 21, -22, 24, 0.8],
    [14.5, 25, 34, 21, 0.9],
    [21, 39, 40, 36, 0.8],
    [-8, 34, -30, 38, 0.8],
    [-9, 9, -26, 11, 0.9],
    [12, 7, 32, 5, 0.8],
  ])
    stoneWall(b, x0, z0, x1, z1, h, 0.55);
  {
    const cx = 15,
      cz = 150,
      r = 6.4;
    for (let i = 0; i < 11; i++) {
      const a0 = 3.35 + i * 0.44,
        a1 = a0 + 0.44;
      stoneWall(b, cx + Math.cos(a0) * r, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, cz + Math.sin(a1) * r, 0.95, 0.5);
    }
  }
  // ---- the bridge
  {
    const B = BRIDGE;
    b.push(B.x, 0, B.z, B.rot);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const z = -B.l / 2 + ((i + 0.5) * B.l) / n,
        y = bridgeDeck(z),
        t = Math.abs(z) / (B.l / 2),
        under = Math.max(y - 0.5 - t * t * 2.4, -1);
      b.box(0, under, z, B.w, y - under, B.l / n + 0.02, {
        lay: L.ashlar,
        sc: 0.4,
        tint: LIME.map((c) => c * (0.86 + ((i * 7) % 5) * 0.05)),
        wob: 0.03,
        top: { lay: L.paving, sc: 0.3, tint: [1.1, 1.02, 0.9] },
      });
      for (const s of [-1, 1])
        b.box(s * (B.w / 2 - 0.1), y - 0.05, z, 0.34, 0.58, B.l / n + 0.01, {
          lay: L.rubble,
          sc: 0.45,
          tint: [1.1, 1.03, 0.9],
          wob: 0.04,
        });
    }
    b.pop();
    const c = Math.cos(B.rot),
      s = Math.sin(B.rot);
    for (const k of [-1, 1]) addBox(B.x + k * (B.w / 2 - 0.05) * c, B.z - k * (B.w / 2 - 0.05) * s, 0.2, B.l / 2, B.rot, 1);
  }
}
export function buildStable(b: Builder) {
  const [mx, mz] = MANGER,
    y = 12.5;
  b.push(mx, y, mz);
  const T = { tint: [0.92, 0.76, 0.58] },
    F = 4.6,
    K = -4.4,
    HW = 3.7,
    EV = 3.0,
    RG = 5.5;
  for (const z of [F, 0.1, K]) {
    for (const s of [-1, 1]) {
      b.beam([s * HW, -0.3, z], [s * HW, EV, z], 0.26, 0.26, T);
      b.beam([s * HW, EV - 1.0, z], [s * (HW - 1.05), EV + 0.02, z], 0.14, 0.14, T);
      b.beam([s * (HW + 0.95), EV - 0.42, z], [0, RG, z], 0.2, 0.2, T);
    }
    b.beam([-HW - 0.35, EV, z], [HW + 0.35, EV + 0.03, z], 0.24, 0.24, T);
    b.beam([0, EV, z], [0, RG, z], 0.18, 0.18, T);
    if (z !== 0.1) for (const s of [-1, 1]) b.beam([0, EV + 0.9, z], [s * 1.5, EV + 1.38, z], 0.12, 0.12, T);
  }
  b.beam([0, RG + 0.02, K - 0.6], [0, RG + 0.06, F + 0.9], 0.22, 0.22, T);
  for (const s of [-1, 1]) {
    b.beam([s * HW, EV + 0.1, K - 0.5], [s * HW, EV + 0.12, F + 0.7], 0.2, 0.2, T);
    for (let i = 1; i < 3; i++) {
      const t = i / 3;
      b.beam(
        [s * HW * (1 - t), EV + 0.1 + (RG - EV) * t * 0.97, K - 0.5],
        [s * HW * (1 - t), EV + 0.12 + (RG - EV) * t * 0.97, F + 0.7],
        0.11,
        0.11,
        T,
      );
    }
  }
  // thatch, laid in overlapping courses
  for (const s of [-1, 1])
    for (let c = 0; c < 6; c++) {
      const t0 = c / 6 - 0.02,
        t1 = (c + 1) / 6 + 0.035,
        ex = HW + 1.25,
        sl = (RG + 0.28 - (EV - 0.62)) / ex;
      const x0 = s * ex * (1 - t0),
        x1 = s * ex * (1 - t1),
        y0 = EV - 0.5 + ex * t0 * sl,
        y1 = EV - 0.5 + ex * t1 * sl,
        zA = K - 0.7,
        zB = F + 1.15,
        th = 0.2,
        o = {
          lay: L.thatch,
          sc: 0.42,
          mode: 1,
          tint: [2.5 - (c % 2) * 0.25, 1.95 - (c % 2) * 0.2, 1.12],
          wob: 0.1,
          vo: c * 0.37,
          uo: s * 3,
        },
        D: P3 = [x1 - x0, y1 - y0, 0],
        Z = zB - zA;
      const lift = 0.16;
      if (s > 0) {
        b.face([x0, y0 + lift, zB], [0, 0, -Z], [D[0], D[1] - 0.06, 0], o, 14, 2);
        b.face([x0, y0 - 0.04, zB], [0, 0, -Z], [0, th, 0], { ...o, tint: [1.7, 1.25, 0.7] }, 14, 1);
        b.face([x0, y0 - 0.05, zA], [0, 0, Z], [D[0], D[1], 0], { ...o, tint: [0.95, 0.7, 0.42] }, 6, 1);
      } else {
        b.face([x0, y0 + lift, zA], [0, 0, Z], [D[0], D[1] - 0.06, 0], o, 14, 2);
        b.face([x0, y0 - 0.04, zA], [0, 0, Z], [0, th, 0], { ...o, tint: [1.7, 1.25, 0.7] }, 14, 1);
        b.face([x0, y0 - 0.05, zB], [0, 0, -Z], [D[0], D[1], 0], { ...o, tint: [0.95, 0.7, 0.42] }, 6, 1);
      }
      const a: P3 = s > 0 ? [x1, y1 - 0.06, zB] : [x0, y0 - 0.05, zB],
        u: P3 = s > 0 ? [x0 - x1, y0 - y1, 0] : [x1 - x0, y1 - y0, 0];
      b.face(a, u, [0, th + 0.02, 0], { ...o, sc: 0.9, rotUv: true, tint: [1.9, 1.4, 0.8] }, 3, 1);
    }
  // low walls and boards at the sides, straw floor
  for (const s of [-1, 1]) {
    b.box(s * (HW + 0.35), -0.3, 0.1, 0.6, 1.75, F - K - 0.2, {
      lay: L.rubble,
      sc: 0.42,
      tint: [1.15, 1.06, 0.92],
      wob: 0.1,
      seg: 0.7,
      grad: true,
      gy: 0.3,
    });
    for (let i = 0; i < 9; i++)
      if ((i * 5 + (s > 0 ? 2 : 0)) % 7) {
        const z = K + 0.4 + (i * (F - K - 0.8)) / 9 + 0.4;
        b.beam([s * (HW + 0.1), 1.4, z], [s * (HW + 0.06), EV - 0.02 - (i % 3) * 0.08, z], 0.05, ((F - K) / 9) * 0.93, {
          lay: L.planks,
          sc: 0.55,
          tint: [0.85, 0.7, 0.54],
        });
      }
    addBox(mx + s * (HW + 0.35), mz + 0.1, 0.35, (F - K) / 2, 0, 3);
  }
  b.box(0, -0.3, K - 0.15, 2 * HW, 3.4, 0.5, { lay: L.rock, sc: 0.3, tint: [0.95, 0.85, 0.72], wob: 0.3, seg: 0.7 });
  addBox(mx, mz + K - 0.1, HW, 0.4, 0, 3);
  for (const s of [-1, 1]) addCircle(mx + s * HW, mz + F, 0.28);
  b.face(
    [-HW, 0.03, F + 1.4],
    [HW * 2, 0, 0],
    [0, 0, K - F - 1.4],
    { lay: L.thatch, sc: 0.5, mode: 1, tint: [1.9, 1.42, 0.78], wob: 0.05 },
    10,
    12,
    (x, yy, z) => 0.65 + 0.35 * noise(x * 1.3, z * 1.3),
  );
  // the manger
  {
    b.push(0, 0, 0, 1.0);
    const P = { lay: L.planks, sc: 0.7, tint: [1.0, 0.8, 0.58] };
    for (const z of [-0.62, 0.62]) {
      b.beam([-0.46, 0, z], [0.34, 0.84, z], 0.09, 0.09, T);
      b.beam([0.46, 0, z], [-0.34, 0.84, z], 0.09, 0.09, T);
    }
    b.beam([0, 0.42, -0.66], [0, 0.42, 0.66], 0.07, 0.07, T);
    for (const s of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const a = 0.16 + k * 0.13;
        b.beam([s * (0.1 + a * 0.62), 0.42 + a * 0.86, -0.74], [s * (0.1 + a * 0.62), 0.42 + a * 0.86, 0.74], 0.035, 0.125, {
          ...P,
          mode: 1,
          tint: [1.0 - k * 0.08, 0.8 - k * 0.06, 0.58 - k * 0.04],
        });
      }
    for (const z of [-0.7, 0.7]) b.box(0, 0.5, z, 0.62, 0.32, 0.035, P);
    b.push(0, 0.5, 0);
    for (const [hx, hz, r, h] of [
      [0, 0, 0.4, 0.22],
      [0, 0.42, 0.34, 0.17],
      [0, -0.42, 0.34, 0.25],
      [0.12, 0.2, 0.3, 0.2],
      [-0.12, -0.15, 0.32, 0.2],
    ])
      b.dome(hx, 0, hz, r, h / r, { lay: L.thatch, sc: 1.1, tint: [2.7, 2.1, 1.2], wob: 0.1 });
    const Q = rng(8);
    for (let i = 0; i < 90; i++) {
      const x = (Q() - 0.5) * 0.8,
        z = (Q() - 0.5) * 1.4,
        a = Q() * 6.28,
        l = 0.1 + Q() * 0.16;
      b.beam([x, 0.13 + Q() * 0.05, z], [x + Math.cos(a) * l, 0.12 + Q() * 0.12, z + Math.sin(a) * l], 0.007, 0.007, {
        lay: L.thatch,
        tint: [2.8, 2.2, 1.2],
        bend: 0.05,
      });
    }
    b.pop();
    b.pop();
    addCircle(mx, mz, 0.85, 'manger');
  }
  for (const [x, z, r, h] of [
    [-2.5, -3.2, 1.15, 0.75],
    [2.6, -3.1, 1.2, 0.85],
    [-0.3, -3.6, 1.4, 0.5],
    [3.0, 2.6, 0.5, 0.32],
    [-3.0, 3.0, 0.55, 0.3],
  ])
    b.dome(x, -0.02, z, r, h / r, { lay: L.thatch, sc: 0.55, tint: [2.5, 1.9, 1.05], wob: 0.22 }); // hay
  b.pop();
  light(new THREE.Vector3(mx - 2.0, y + 2.35, mz + 4.6), 20, 13, 'lamp');
  light(new THREE.Vector3(mx + 2.0, y + 2.35, mz + 4.6), 20, 13, 'lamp');
  light(new THREE.Vector3(mx + 1.6, y + 2.35, mz - 2.6), 13, 10, 'lamp');
  b.push(mx, y, mz);
  for (const [x, z] of [
    [-2, 4.6],
    [2, 4.6],
    [1.6, -2.6],
  ])
    b.beam([x, 2.6, z], [x, EV + (z < 0 ? 0.6 : 0), z], 0.015);
  b.pop();
}
export function buildCamp(b: Builder) {
  const [x, z] = CAMP,
    y = ground(x, z);
  light(new THREE.Vector3(x, y + 0.32, z), 14, 19, 'fire');
  addCircle(x, z, 0.85);
  b.push(x, y, z);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.2;
    b.beam([Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42], [-Math.cos(a) * 0.08, 0.36, -Math.sin(a) * 0.08], 0.085, 0.085, {
      tint: [0.34, 0.24, 0.18],
    });
  }
  b.pop();
  // a brushwood lean-to with a hide over it
  b.push(x - 5.6, ground(x - 5.6, z + 2) - 0.05, z + 2.4, 1.15);
  for (const s of [-1.5, 0, 1.5]) {
    b.beam([s, 0, 0.9], [s, 2.0, -0.55], 0.08);
    b.beam([s, 0, -1.1], [s, 1.95, -0.5], 0.08);
  }
  b.beam([-1.8, 1.96, -0.52], [1.8, 1.92, -0.52], 0.08);
  b.face(
    [-1.75, 0.05, 0.98],
    [3.5, 0, 0],
    [0, 1.98, -1.5],
    { lay: L.thatch, sc: 0.8, mode: 1, tint: [1.15, 0.85, 0.52], wob: 0.2 },
    8,
    6,
  );
  b.face(
    [1.75, 0.05, 0.97],
    [-3.5, 0, 0],
    [0, 1.98, -1.5],
    { lay: L.thatch, sc: 0.8, mode: 1, tint: [0.7, 0.5, 0.32], wob: 0.2 },
    8,
    6,
  );
  b.pop();
  addBox(x - 5.6, z + 2.4, 1.7, 0.9, 1.15, 1.5);
}
