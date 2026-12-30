import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Actor, PartLook } from './actor.ts';
import { LIGHT } from '../core/device.ts';
import { patch } from '../core/env.ts';
let geo: THREE.BufferGeometry | undefined, tex: THREE.Texture;
/** One pair of wings, or a whole choir's: how fast and how hard they beat. Changes take a moment, as with anything heavy. */
export class Beat {
  /** where in the beat they are, how wide it is (1 is a hover), and how high they are held */
  readonly u = { value: new THREE.Vector3(Math.random() * 6, 1, 0) };
  rate = 1.9;
  power = 1;
  raise = 0;
  private r = 1.9;
  update(dt: number) {
    const k = 1 - Math.exp(-dt * 2.4),
      v = this.u.value;
    this.r += (this.rate - this.r) * k;
    v.x += this.r * dt;
    v.y += (this.power - v.y) * k;
    v.z += (this.raise - v.z) * k;
  }
  /** at once, for a cut */
  set(rate: number, power: number, raise = 0) {
    this.rate = this.r = rate;
    this.power = this.u.value.y = power;
    this.raise = this.u.value.z = raise;
  }
  /** the body goes up when the wings go down */
  get lift() {
    return Math.cos(this.u.value.x - 0.5) * this.u.value.y;
  }
}
function featherTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const x = c.getContext('2d')!,
    g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#fff');
  g.addColorStop(1, '#efe4cc');
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(32, 254);
  x.bezierCurveTo(6, 232, 2, 150, 7, 70);
  x.bezierCurveTo(10, 28, 22, 6, 32, 2);
  x.bezierCurveTo(46, 8, 58, 40, 58, 90);
  x.bezierCurveTo(60, 160, 54, 232, 32, 254);
  x.fill();
  x.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 90; i++) {
    const y = 250 - i * 2.75;
    x.strokeStyle = i % 3 ? 'rgba(170,150,120,.16)' : 'rgba(255,255,255,.5)';
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(32, y);
    x.lineTo(2, y - 22);
    x.moveTo(32, y);
    x.lineTo(62, y - 22);
    x.stroke();
  }
  x.strokeStyle = 'rgba(190,170,135,.9)';
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(32, 254);
  x.lineTo(32, 10);
  x.stroke();
  x.globalCompositeOperation = 'destination-out';
  for (const [y, s] of [
    [70, 1],
    [120, -1],
    [165, 1],
  ]) {
    x.beginPath();
    x.moveTo(32 + s * 30, y);
    x.lineTo(32 + s * 10, y + 9);
    x.lineTo(32 + s * 30, y + 6);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function build() {
  const bends = LIGHT ? 2 : 5;
  const P: number[] = [],
    N: number[] = [],
    UV: number[] = [],
    S: number[] = [],
    I: number[] = [];
  const arm = new THREE.CatmullRomCurve3(
    [
      [0.05, 0, -0.1],
      [0.34, 0.34, -0.26],
      [0.72, 0.62, -0.3],
      [1.06, 0.6, -0.26],
      [1.24, 0.44, -0.22],
    ].map((a) => new THREE.Vector3(...a)),
  );
  const feather = (t: number, len: number, wid: number, ang: number, dz: number, bend: number) => {
    const o = arm.getPoint(t),
      d = new THREE.Vector3(Math.sin(ang), -Math.cos(ang), 0),
      s = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0),
      b = P.length / 3;
    for (let i = 0; i <= bends; i++) {
      const k = i / bends;
      for (const e of [-1, 1]) {
        const p = o
          .clone()
          .addScaledVector(d, len * k)
          .addScaledVector(s, e * wid * 0.5);
        p.z += dz - bend * k * k * 0.22;
        P.push(p.x, p.y, p.z);
        N.push(0, 0.1, 1);
        UV.push(e * 0.5 + 0.5, k);
        S.push(t);
      }
    }
    for (let i = 0; i < bends; i++) {
      const q = b + i * 2;
      I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
  };
  for (let i = 0; i < 13; i++) {
    const k = i / 12;
    feather(0.52 + k * 0.48, 1.12 + 0.34 * Math.sin(k * 2.4), 0.155, 0.05 + k * 0.95, -0.02 - k * 0.012, 0.9);
  }
  for (let i = 0; i < 14; i++) {
    const k = i / 13;
    feather(0.06 + k * 0.52, 0.78 + k * 0.32, 0.15, -0.12 + k * 0.2, -0.005, 0.7);
  }
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 20; i++) {
      const k = (i + r * 0.5) / 20;
      feather(
        0.03 + k * 0.96,
        (0.5 - r * 0.115) * (0.8 + 0.5 * k),
        0.12 - r * 0.012,
        -0.1 + k * k * 0.95,
        0.018 + r * 0.017,
        0.4,
      );
    }
  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(S, 1));
  geo.setIndex(I);
  tex = featherTex();
}
function material(beat: Beat) {
  return patch(
    new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.4,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.8,
      emissive: 0xffe2b0,
      emissiveIntensity: 0.16,
    }),
    (s) => {
      s.uniforms.uBeat = beat.u;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aT; uniform vec3 uBeat;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
    #ifdef USE_INSTANCING
      float wp_ = instanceMatrix[3].x*1.7+instanceMatrix[3].z;
    #else
      float wp_ = 0.;
    #endif
    wp_ += uBeat.x; float fl = sin(wp_)*.20*uBeat.y+.05+uBeat.z, a1 = fl*(1.+aT*.7)+sin(wp_-1.1)*.16*uBeat.y*aT; float ca = cos(a1), sa = sin(a1); transformed.xy = vec2(transformed.x*ca-transformed.y*sa, transformed.x*sa+transformed.y*ca); transformed.z -= sin(wp_-.7)*.12*uBeat.y*aT;`,
        );
    },
    'wing',
  );
}
function wingGeo(beat: Beat): [THREE.BufferGeometry, THREE.Material] {
  if (!geo) build();
  return [geo!, material(beat)];
}
export function addWings(actor: Actor, s = 1.15) {
  const beat = (actor.wings = new Beat()),
    [g, m] = wingGeo(beat),
    b = actor.bones.spine_03;
  for (const k of [1, -1]) {
    const w = new THREE.Mesh(g, m);
    w.scale.set(k * s, s, s);
    w.position.set(k * 0.04, 0.1, -0.075);
    w.rotation.x = 0.12;
    w.castShadow = true;
    w.frustumCulled = false;
    b.add(w);
  }
}
/** a distant choir: static bind-pose angels drawn with instancing */
export interface Hovering {
  x: number;
  y: number;
  z: number;
  ry: number;
  s?: number;
  /** leaning into a turn, and forward */
  roll?: number;
  pitch?: number;
}
export class Host {
  readonly g = new THREE.Group();
  private parts: [THREE.InstancedMesh, THREE.Matrix4][] = [];
  items: Hovering[] = [];
  readonly beat = new Beat();
  constructor(
    scene: THREE.Scene,
    gltf: GLTF,
    charMat: (part: string, look: PartLook, skin: string) => THREE.Material,
    n: number,
  ) {
    scene.add(this.g);
    this.g.name = 'choir';
    const src = gltf.scene;
    src.updateMatrixWorld(true);
    const look = src.userData.look ?? {};
    const [wg, wm] = wingGeo(this.beat);
    src.traverse((node) => {
      const m = node as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const p = m.name.replace(/_\d+$/, '');
      if (!['robe', 'skin', 'hair', 'belt'].includes(p)) return;
      const g = new THREE.BufferGeometry(),
        a = m.geometry.attributes,
        nV = a.position.count,
        P = new Float32Array(nV * 3),
        v = new THREE.Vector3();
      m.skeleton.update();
      for (let i = 0; i < nV; i++) {
        v.fromBufferAttribute(a.position, i);
        m.applyBoneTransform(i, v);
        P.set([v.x, v.y, v.z], i * 3);
      }
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      for (const k of ['normal', 'uv', 'color']) g.setAttribute(k, a[k]);
      g.setIndex(m.geometry.index);
      const im = new THREE.InstancedMesh(g, charMat(p, { ...(look[p] ?? {}), style: 'long01' }, 'yf'), n);
      im.frustumCulled = false;
      im.name = p; // Ultra gives them its own
      this.g.add(im);
      this.parts.push([im, new THREE.Matrix4()]);
    });
    for (const k of [1, -1]) {
      const im = new THREE.InstancedMesh(wg, wm, n);
      im.frustumCulled = false;
      this.g.add(im);
      this.parts.push([
        im,
        new THREE.Matrix4().compose(
          new THREE.Vector3(k * 0.04, 1.86, -0.11),
          new THREE.Quaternion(),
          new THREE.Vector3(k * 1.2, 1.2, 1.2),
        ),
      ]);
    }
    this.g.visible = false;
  }
  update(dt: number, t: number) {
    if (!this.g.visible) return;
    this.beat.update(dt);
    const M = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      s = new THREE.Vector3(),
      p = new THREE.Vector3(),
      e = new THREE.Euler(),
      T = new THREE.Matrix4();
    this.items.forEach((a, i) => {
      // each on a small path of its own, riding up on every beat
      const up = Math.cos(this.beat.u.value.x + a.x * 1.7 + a.z - 0.5) * this.beat.u.value.y;
      p.set(a.x + Math.sin(t * 0.4 + i) * 0.45, a.y + Math.sin(t * 0.8 + i * 1.9) * 0.3 + up * 0.09, a.z + Math.cos(t * 0.33 + i * 2.1) * 0.4);
      e.set(0.08 + (a.pitch ?? 0) + Math.sin(t * 0.5 + i) * 0.05, a.ry + Math.sin(t * 0.27 + i * 1.3) * 0.2, (a.roll ?? 0) + Math.sin(t * 0.4 + i + 1.2) * 0.09, 'YXZ');
      s.setScalar(a.s ?? 1);
      M.compose(p, q.setFromEuler(e), s);
      for (const [im, o] of this.parts) im.setMatrixAt(i, T.multiplyMatrices(M, o));
    });
    for (const [im] of this.parts) {
      im.count = this.items.length;
      im.instanceMatrix.needsUpdate = true;
    }
  }
}
