import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { terrainMaterial } from '../core/materials.ts';
import { patch } from '../core/env.ts';
import {
  ground,
  farHeight,
  pathDist,
  pathAt,
  smooth,
  clamp,
  fbm,
  noise,
  inTown,
  nearGrotto,
  streamZ,
  WATER,
  CAMP,
  SQUARE,
} from './layout.ts';
/** the ground as a grid: corners, and how much path, paving, rock and green there is */
export interface Land {
  P: Float32Array;
  S: Float32Array;
  nx: number;
  nz: number;
  X0: number;
  X1: number;
  Z0: number;
  Z1: number;
}
export function lushness(x: number, z: number) {
  const w = smooth(34, 6, Math.abs(z - streamZ(x))) * 0.75;
  return clamp(0.58 + fbm(x * 0.02 + 7, z * 0.02, 3) * 1.5 + w - (inTown(x, z) ? 0.5 : 0));
}
export function buildTerrain(scene: THREE.Scene) {
  const X0 = -120,
    X1 = 150,
    Z0 = -172,
    Z1 = 200,
    st = 1.25,
    xs: number[] = [];
  // the light version keeps the fine grid where people walk and lets it widen towards the edges
  if (LIGHT) {
    for (let x = -25; x <= 45; x += st) xs.push(x);
    for (let w = st; xs[0] > X0; w = Math.min(w * 1.22, 9)) xs.unshift(Math.max(X0, xs[0] - w));
    for (let w = st; xs[xs.length - 1] < X1; w = Math.min(w * 1.22, 9)) xs.push(Math.min(X1, xs[xs.length - 1] + w));
  } else for (let i = 0; i <= Math.round((X1 - X0) / st); i++) xs.push(X0 + i * st);
  const nx = xs.length,
    nz = Math.round((Z1 - Z0) / st) + 1,
    P = new Float32Array(nx * nz * 3),
    N = new Float32Array(nx * nz * 3),
    S = new Float32Array(nx * nz * 4),
    I = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, k++) {
      const x = xs[i],
        z = Z0 + j * st,
        h = ground(x, z),
        e = 0.9,
        gx = (ground(x - e, z) - ground(x + e, z)) / (2 * e),
        gz = (ground(x, z - e) - ground(x, z + e)) / (2 * e),
        l = Math.hypot(gx, 1, gz);
      P.set([x, h, z], k * 3);
      N.set([gx / l, 1 / l, gz / l], k * 3);
      const d = pathDist(x, z),
        s = Math.hypot(gx, gz),
        p = pathAt(z);
      let path = smooth(3.1, 1.1, d + noise(x * 0.4, z * 0.4) * 0.8),
        town = 0;
      if (z < -11 && z > -90) {
        town = smooth(6.5, 3.5, d);
        path = Math.max(path, smooth(26, 12, Math.abs(x - p[0])) * 0.75);
      }
      town = Math.max(town, smooth(12, 8, Math.hypot(x - SQUARE[0], z - SQUARE[1])) * 0.95);
      path = Math.max(
        path,
        smooth(15, 10, nearGrotto(x, z)) * 0.95,
        smooth(6.5, 3.5, Math.hypot(x - CAMP[0], z - CAMP[1])) * 0.9,
      );
      S.set(
        [path, town, clamp(smooth(0.62, 1.05, s) + smooth(1.5, 0.4, Math.abs(z - streamZ(x)) - 1.4) * 0.35), lushness(x, z)],
        k * 4,
      );
    }
  for (let j = 0, q = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      I.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], q);
      q += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('aSplat', new THREE.BufferAttribute(S, 4));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  if (!LIGHT) scene.userData.land = { P, S, nx, nz, X0, X1, Z0, Z1 } satisfies Land; // for Ultra, which grows grass on it
  const mat = terrainMaterial(),
    m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.castShadow = true;
  m.matrixAutoUpdate = false;
  m.frustumCulled = false;
  m.userData.ground = true;
  if (LIGHT) {
    // strips across the valley, sharing one set of corners: only those in view are drawn
    const rows = 24;
    for (let j = 0; j < nz - 1; j += rows) {
      const n = Math.min(rows, nz - 1 - j),
        s = new THREE.BufferGeometry(),
        box = new THREE.Box3();
      for (const k in g.attributes) s.setAttribute(k, g.attributes[k]);
      s.setIndex(new THREE.BufferAttribute(I.slice(j * (nx - 1) * 6, (j + n) * (nx - 1) * 6), 1));
      for (let q = j * nx; q < (j + n + 1) * nx; q++) box.expandByPoint(new THREE.Vector3(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]));
      s.boundingBox = box;
      s.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const strip = new THREE.Mesh(s, mat);
      strip.receiveShadow = true;
      strip.matrixAutoUpdate = false;
      scene.add(strip);
    }
  } else scene.add(m);
  // everything beyond: hills, then mountains
  const R = 34,
    A = 128,
    fp: number[] = [],
    fs: number[] = [],
    fi: number[] = [];
  for (let r = 0; r <= R; r++)
    for (let a = 0; a <= A; a++) {
      const t = r / R,
        rad = 120 + Math.pow(t, 1.9) * 1500,
        an = (a / A) * Math.PI * 2,
        x = 15 + Math.cos(an) * rad * 0.95,
        z = 14 + Math.sin(an) * rad * 1.28;
      const inside = x > X0 + 2 && x < X1 - 2 && z > Z0 + 2 && z < Z1 - 2;
      const mt =
        smooth(190, 900, rad) * (60 + 190 * Math.max(0, fbm(x * 0.0021 + 4, z * 0.0021, 5) + 0.32)) +
        smooth(130, 400, rad) * 22 * fbm(x * 0.008, z * 0.008, 4);
      let y = (rad < 420 ? farHeight(clamp(x, -260, 290), clamp(z, -330, 360)) : 34) * (rad < 420 ? 1 : 1);
      y = rad < 420 ? y * (1 - smooth(200, 420, rad)) + 34 * smooth(200, 420, rad) : y;
      fp.push(x, inside ? y - 4 : y + mt - 1.2 * smooth(150, 120, rad), z);
      fs.push(0, 0, clamp(smooth(150, 500, rad) * 0.8 * (fbm(x * 0.01, z * 0.01, 3) + 0.6)), 0.3);
    }
  for (let r = 0; r < R; r++)
    for (let a = 0; a < A; a++) {
      const i = r * (A + 1) + a;
      fi.push(i, i + 1, i + A + 1, i + 1, i + A + 2, i + A + 1);
    }
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  f.setAttribute('aSplat', new THREE.Float32BufferAttribute(fs, 4));
  f.setIndex(fi);
  f.computeVertexNormals();
  const fm = new THREE.Mesh(f, mat);
  fm.frustumCulled = false;
  scene.add(fm);
  // the stream
  const wp: number[] = [],
    wi: number[] = [];
  for (let i = 0; i <= 150; i++) {
    const x = X0 + (i * (X1 - X0)) / 150,
      z = streamZ(x);
    wp.push(x, WATER, z - 4, x, WATER, z + 4);
    if (i < 150) {
      const q = i * 2;
      wi.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
  }
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  w.setIndex(wi);
  w.computeVertexNormals();
  const wm = patch(
    new THREE.MeshStandardMaterial({ color: 0x0a1614, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.86 }),
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vW; float wh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float wn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); } float wv(vec2 p){ return wn(p*vec2(1.2,3.)+vec2(uTime*.9,0.))+.5*wn(p*vec2(3.,6.)+vec2(uTime*1.6,uTime*.2)); }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'vec2 e_ = vec2(.05,0.); float w0 = wv(vW.xz); vec3 nw_ = normalize(vec3((w0-wv(vW.xz+e_.xy))*1.1,1.,(w0-wv(vW.xz+e_.yx))*1.1)); normal = normalize((viewMatrix*vec4(nw_,0.)).xyz); diffuseColor.rgb += smoothstep(1.12,1.38,w0)*.10;',
        );
    },
    'water',
  );
  wm.userData.water = true;
  const wmesh = new THREE.Mesh(w, wm);
  wmesh.receiveShadow = true;
  scene.add(wmesh);
  return m;
}
