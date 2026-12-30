import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { LIGHT } from '../core/device.ts';
import { charMaterial } from '../core/materials.ts';
import { walkHeight, clamp, lerp, smooth, noise } from '../world/layout.ts';
import { Body, type Ease, type Pose } from './pose.ts';
import type { Beat } from './wings.ts';
const SKIN: Record<string, string> = {
  shepherd: 'ym',
  mary: 'yf',
  joseph: 'ms',
  melchior: 'os',
  caspar: 'ms',
  balthazar: 'bm',
  angel_open: 'yf',
  angel_pray: 'yf',
  elder: 'os',
  boy: 'ym',
  watchman: 'ms',
  innkeeper: 'ms',
  woman: 'yf',
  grandmother: 'of',
  baby: 'yf',
};
/** small wardrobe corrections; `dim` keeps cloth next to the Child from burning out */
export const DRESS: Record<string, Record<string, PartLook>> = {
  baby: { skin: { dim: 0.5 }, robe: { dim: 0.42 }, brows: {}, lashes: {} },
  balthazar: { skin: { dim: 2.1 } },
  mary: { veil: { dim: 0.55 } },
  innkeeper: { robe: { color: '#5a6170' } },
  boy: { robe: { color: '#6f7358' } },
  joseph: { robe: { color: '#75684a' } },
};
const HAIR: Record<string, string> = { joseph: 'short02', melchior: 'short04', boy: 'short04' };
const q0 = new THREE.Quaternion(),
  q1 = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  q3 = new THREE.Quaternion(),
  e1 = new THREE.Euler(),
  v1 = new THREE.Vector3(),
  v2 = new THREE.Vector3(),
  X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);
/** back to the pose a model was made in */
const HOME: Pose = { spine: null, arms: null };
/** something done in passing: a pose, how long it is held, and how long it takes to get there */
export interface Habit {
  pose: Pose;
  hold: number;
  dur?: number;
}
const part = (n: THREE.Object3D) => n.name.replace(/_\d+$/, '');
let seed = 1;
export interface PartLook {
  color?: string;
  fab?: string;
  trim?: string;
  metal?: boolean;
  style?: string;
  dim?: number;
}
export interface ActorOptions {
  still?: boolean;
  asleep?: boolean;
  see?: number;
  /** which way the baked pose looks: down, and to the left */
  pitch0?: number;
  yaw0?: number;
  /** how far the head turns, for those whose scarf would not go with it */
  turn?: number;
  /** hovers: no ground under the feet */
  fly?: boolean;
  parts?: (part: string) => boolean;
}
interface ClipSource {
  bones: string[];
  clips: Record<string, { frames: number; duration: number; q: string; y: number[] }>;
}
interface Clip {
  n: number;
  d: number;
  q: Float32Array;
  y: number[];
}
type Morphed = THREE.Mesh & { morphTargetDictionary: Record<string, number>; morphTargetInfluences: number[] };
export class Actor {
  look: Record<string, PartLook>;
  model: THREE.Object3D;
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  rest: Record<string, THREE.Vector3>;
  morphs: Morphed[];
  readonly body: Body;
  seed: number;
  talking: number;
  /** follows a recorded voice; without one the lips improvise */
  mouth: (() => number) | null = null;
  t: number;
  protected yaw: number;
  protected pitch: number;
  private tk = 0;
  private op = 0;
  constructor(
    gltf: GLTF,
    readonly name: string,
    readonly o: ActorOptions = {},
  ) {
    this.look = gltf.scene.userData.look ?? {};
    const g = (this.model = SkeletonUtils.clone(gltf.scene));
    this.root = new THREE.Group();
    this.root.userData.rides = true; // whatever is carried moves with its owner, see ultra/
    this.root.userData.actor = this;
    this.root.add(g);
    this.bones = {};
    this.rest = {};
    this.morphs = [];
    this.seed = seed++ * 7.3;
    this.talking = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.t = this.seed;
    g.traverse((node) => {
      const n = node as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> & THREE.Bone;
      if (n.isBone) {
        this.bones[n.name] = n;
        this.rest[n.name] = n.position.clone();
      }
      if (n.isMesh) {
        const p = part(n),
          l = { ...(this.look[p] ?? {}) };
        if (p === 'hair') l.style = HAIR[name] ?? 'long01';
        Object.assign(l, DRESS[name]?.[p]);
        n.material = charMaterial(p, l, SKIN[name] ?? 'ym');
        n.castShadow = LIGHT ? /robe|cape|veil|skin|turban/.test(p) : !n.material.userData.thin && p !== 'eyes';
        n.receiveShadow = true;
        if (n.isSkinnedMesh) n.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
        if (n.morphTargetDictionary) this.morphs.push(n as unknown as Morphed);
        if (o.parts && !o.parts(p)) n.visible = false;
      }
    });
    const root = this.root;
    this.body = new Body(
      this.bones,
      this.rest,
      o.fly
        ? null
        : (x, z) => {
            const c = Math.cos(root.rotation.y),
              n = Math.sin(root.rotation.y);
            return (walkHeight(root.position.x + x * c + z * n, root.position.z - x * n + z * c) - root.position.y) / root.scale.y;
          },
    );
  }
  at(x: number, z: number, ry = 0, y?: number) {
    this.root.position.set(x, y ?? walkHeight(x, z), z);
    this.root.rotation.y = ry;
    return this;
  }
  face(x: number, z: number) {
    this.root.rotation.y = Math.atan2(x - this.root.position.x, z - this.root.position.z);
    return this;
  }
  morph(k: string, v: number) {
    for (const m of this.morphs) {
      const i = m.morphTargetDictionary[k];
      if (i !== undefined) m.morphTargetInfluences[i] = v;
    }
  }
  parentQ(b: THREE.Bone, out: THREE.Quaternion) {
    out.identity();
    let p = b.parent;
    while (p && (p as THREE.Bone).isBone) {
      out.premultiply(p.quaternion);
      p = p.parent;
    }
    return out;
  }
  /** point a limb along a direction given in model space */
  aim(bone: string, child: string, dir: THREE.Vector3, w = 1) {
    const b = this.bones[bone];
    v1.copy(this.rest[child]).normalize();
    v2.copy(dir).normalize();
    q1.setFromUnitVectors(v1, v2);
    this.parentQ(b, q2).invert();
    q2.multiply(q1);
    if (w >= 1) b.quaternion.copy(q2);
    else b.quaternion.slerp(q2, w);
  }
  curl(side: 'l' | 'r', a: number) {
    const s = side === 'l' ? -1 : 1;
    for (const f of ['index', 'middle', 'ring', 'pinky'])
      for (const [k, m] of [
        ['01', 0.8],
        ['02', 1.1],
        ['03', 0.8],
      ] as const)
        this.bones[`${f}_${k}_${side}`]?.quaternion.setFromAxisAngle(Z, s * a * m);
  }
  bonePos(n: string, out: THREE.Vector3) {
    return this.bones[n].getWorldPosition(out);
  }
  headWorld(out = new THREE.Vector3()) {
    this.bones.head.getWorldPosition(out);
    out.y += 0.07;
    return out;
  }
  /** Goes to a pose in `dur` seconds; see pose.ts. */
  act(pose: Pose, dur = 1, ease: Ease = 'smooth') {
    this.body.to(pose, dur, ease);
    return this;
  }
  /** in a scene: no habits, no gestures, only what the script says */
  directed = false;
  /** looks at this, whatever everyone else looks at */
  gaze: THREE.Vector3 | null = null;
  /** what they are looking at just now, if anything; Ultra has eyes that follow */
  sees: THREE.Vector3 | null = null;
  /** what the hands do when there is nothing to do, and when there is something to say */
  habits: Habit[] = [];
  words: Pose[] = [];
  wings: Beat | null = null;
  /** a pole in the right hand, for those whose hand was made to hold one */
  pole: THREE.Object3D | null = null;
  private foot: THREE.Vector3 | null = null;
  private going: { x: number; z: number; ry: number; v: number } | null = null;
  private paces = 0;
  /** last touches in every frame, after the pose: breathing hands, a fire being warmed at */
  live: ((a: Actor, t: number, dt: number) => void) | null = null;
  /** in the middle of one of its habits */
  get busyHands() {
    return this.acting === 1;
  }
  private nextAct = 0;
  private acting = 0;
  private wordI = 0;
  private gazeK = 0;
  private listen = 0;

  protected behave(dt: number) {
    if (this.directed) return;
    this.nextAct -= dt;
    if (this.talking && this.words.length) {
      // a gesture to every phrase or so, never the same one twice in a row
      if (this.acting !== 2 || this.nextAct <= 0) {
        this.acting = 2;
        this.wordI = (this.wordI + 1 + ((Math.random() * (this.words.length - 1)) | 0)) % this.words.length;
        this.act(this.words[this.wordI], 0.55 + Math.random() * 0.25);
        this.nextAct = 1.3 + Math.random() * 1.3;
      }
    } else if (this.acting === 2) {
      this.act(HOME, 0.9);
      this.acting = 0;
      this.nextAct = 2 + Math.random() * 3;
    } else if (this.nextAct <= 0 && this.habits.length) {
      if (this.acting) {
        this.act(HOME, 1.1);
        this.acting = 0;
        this.nextAct = 2.5 + Math.random() * 5;
      } else {
        const h = this.habits[(Math.random() * this.habits.length) | 0];
        this.act(h.pose, h.dur ?? 1.1);
        this.acting = 1;
        this.nextAct = (h.dur ?? 1.1) + h.hold * (0.7 + Math.random() * 0.6);
      }
    }
  }
  /** Walks somewhere and turns to `ry` there. Returns how many seconds that takes. */
  walk(x: number, z: number, ry: number, v = 1.05) {
    this.going = { x, z, ry, v };
    return Math.hypot(x - this.root.position.x, z - this.root.position.z) / v + 0.6;
  }
  carry(pole: THREE.Object3D) {
    this.pole = pole;
    this.model.add(pole);
    // the hand was made closed; its thumb goes round the wood too
    for (const [n, q] of this.body.thumb('r', 68)) this.bones[n].quaternion.copy(q);
    return this;
  }
  /** It stands on the ground beside them and slides through the fingers when they bow or kneel. */
  private lean_() {
    const h = this.bones.hand_r,
      at = this.model.worldToLocal(h.getWorldPosition(v1)),
      // from the wrist to the middle of the fist
      grip = v2.set(0.025, 0, 0.075).applyQuaternion(this.parentQ(h, q1).multiply(h.quaternion));
    at.add(grip);
    this.foot ??= new THREE.Vector3(at.x, 0, at.z);
    const p = this.pole!;
    p.position.copy(this.foot);
    p.position.x += this.body.hips.x;
    p.position.z += this.body.hips.z;
    p.quaternion.setFromUnitVectors(Y, at.sub(p.position).normalize());
    if (this.going) p.position.y += 0.04;
  }
  private step(dt: number) {
    const w = this.going!,
      p = this.root.position,
      r = this.root.rotation,
      dx = w.x - p.x,
      dz = w.z - p.z,
      d = Math.hypot(dx, dz),
      turn = (to: number, k: number) => (r.y += Math.atan2(Math.sin(to - r.y), Math.cos(to - r.y)) * k);
    if (d > 0.03) {
      const s = Math.min(d, w.v * dt * clamp(d * 2.5, 0.25, 1));
      p.x += (dx / d) * s;
      p.z += (dz / d) * s;
      p.y = walkHeight(p.x, p.z);
      this.paces += (s / 0.62) * Math.PI;
      if (d > 0.35) turn(Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
      this.stride(this.paces, clamp(d * 3));
    } else {
      turn(w.ry, 1 - Math.exp(-dt * 4));
      this.stride(this.paces, 0);
      if (Math.abs(Math.sin((w.ry - r.y) / 2)) < 0.01) this.going = null;
    }
  }
  halt() {
    if (this.going) this.stride(0, 0);
    this.going = null;
  }
  /** nods now and then while somebody else speaks to them */
  attend(on: boolean) {
    this.listen = on ? Math.max(this.listen, 0.01) : 0;
  }

  idle(dt: number, target: THREE.Vector3 | null) {
    const t = (this.t += dt),
      b = this.bones,
      s = this.seed;
    if (!this.root.visible) return;
    const br = Math.sin(t * 1.35 + s);
    this.tk = lerp(this.tk, this.talking, Math.min(1, dt * 5));
    this.behave(dt);
    this.body.update(dt);
    if (this.going) this.step(dt);
    b.pelvis.position.copy(this.rest.pelvis).add(this.body.hips);
    // breath, and the weight going from one side to the other
    const slow = Math.sin(t * 0.31 + s),
      sway = this.o.fly ? 0 : Math.sin(t * 0.43 + s * 1.3) * (0.6 + 0.4 * Math.sin(t * 0.17 + s));
    if (!this.body.busy('spine')) for (const n of ['spine_01', 'spine_02', 'spine_03']) b[n]?.quaternion.identity();
    this.add('spine_01', 0, slow * 0.012, sway * 0.012);
    this.add('spine_02', br * 0.012 + this.tk * 0.025 * Math.sin(t * 2.1), slow * 0.022, -sway * 0.007);
    this.add('spine_03', -br * 0.016, slow * 0.012, 0);
    for (const [n, m] of [
      ['l', 1],
      ['r', -1],
    ] as const) {
      if (!this.body.busy(n)) {
        b[`clavicle_${n}`]?.quaternion.identity();
        b[`lowerarm_${n}`]?.quaternion.identity();
      }
      this.add(`clavicle_${n}`, 0, 0, m * (0.012 + br * 0.012));
      this.add(`lowerarm_${n}`, br * -0.008 + slow * 0.006, 0, 0);
    }
    this.attention(dt, t, target);
    if (this.wings) {
      // hung between the wings: the body rides on every beat and the legs trail after it
      this.wings.update(dt);
      const up = this.wings.lift;
      this.model.position.set(Math.sin(t * 0.47 + s) * 0.05, up * 0.05 + Math.sin(t * 0.7 + s) * 0.03, Math.sin(t * 0.39 + s * 2) * 0.05);
      if (!this.body.busy('legs')) for (const n of ['thigh_l', 'thigh_r', 'calf_l', 'calf_r']) b[n].quaternion.identity();
      this.add('thigh_l', Math.sin(t * 0.9 + s) * 0.05 - up * 0.025, 0, Math.sin(t * 0.6 + s) * 0.03);
      this.add('thigh_r', Math.sin(t * 0.9 + s + 0.7) * 0.05 - up * 0.025, 0, Math.sin(t * 0.6 + s) * 0.03);
      this.add('calf_l', Math.sin(t * 0.9 + s - 0.9) * 0.09 + up * 0.05, 0, 0);
      this.add('calf_r', Math.sin(t * 0.9 + s - 0.2) * 0.09 + up * 0.05, 0, 0);
    }
    this.live?.(this, t, dt);
    if (this.pole) this.lean_();
    this.face_(t);
  }
  /** turns a bone a little further */
  add(n: string, x: number, y: number, z: number) {
    this.bones[n]?.quaternion.multiply(q1.setFromEuler(e1.set(x, y, z, 'YXZ')));
  }
  /** The eyes go where the attention is, however the back is bent; the neck takes a part of the way. */
  private attention(dt: number, t: number, target: THREE.Vector3 | null) {
    const b = this.bones,
      s = this.seed;
    if (!b.head || !b.neck_01) return;
    if (!this.body.busy('spine')) {
      b.neck_01.quaternion.identity();
      b.head.quaternion.identity();
    }
    let on = 0,
      yw = 0,
      pt = 0;
    const aim = this.gaze ?? (this.o.still ? null : target);
    if (aim) {
      this.root.updateWorldMatrix(true, false);
      v1.copy(aim);
      this.root.worldToLocal(v1);
      v2.setFromMatrixPosition(b.head.matrixWorld);
      this.root.worldToLocal(v2);
      v1.sub(v2);
      const a = Math.atan2(v1.x, v1.z),
        d = Math.hypot(v1.x, v1.z);
      if (this.gaze || (Math.abs(a) < 1.9 && d < (this.o.see ?? 7))) {
        on = 1;
        const far = this.o.turn ?? 1.25;
        yw = clamp(a, -far, far) - (this.o.yaw0 ?? 0);
        pt = clamp(-Math.atan2(v1.y, d) - (this.o.pitch0 ?? 0.08), -1.15, 0.6);
      }
    }
    this.sees = on ? aim : null;
    const r = 1 - Math.exp(-dt * 3.4);
    this.gazeK += (on - this.gazeK) * r;
    if (on) {
      this.yaw += (yw - this.yaw) * r;
      this.pitch += (pt - this.pitch) * r;
    }
    if (this.listen) this.listen = (this.listen + dt / 3.6) % 1 || 0.01;
    const nod = this.tk * (Math.sin(t * 3.3) * 0.035 + Math.sin(t * 5.1 + 1) * 0.02) + (this.listen > 0.8 ? Math.sin(((this.listen - 0.8) / 0.2) * Math.PI * 2) * 0.05 : 0),
      wy = Math.sin(t * 0.37 + s) * 0.07 + Math.sin(t * 0.83 + s * 3) * 0.02,
      wp = Math.sin(t * 0.29 + s * 2) * 0.03,
      tilt = Math.sin(t * 0.5 + s) * 0.02 + this.tk * Math.sin(t * 1.7) * 0.035;
    // the pose of neck and head, with the eyes wandering
    q3.setFromEuler(e1.set(wp, wy, 0, 'YXZ'));
    b.neck_01.quaternion.multiply(q3);
    if (this.gazeK > 0.002) {
      // chest first: whatever it does, the head has to undo
      q1.copy(b.spine_01.quaternion).multiply(b.spine_02.quaternion).multiply(b.spine_03.quaternion).invert();
      q1.multiply(q2.setFromEuler(e1.set(this.pitch, this.yaw, 0, 'YXZ')));
      const far = 2 * Math.acos(Math.min(1, Math.abs(q1.w)));
      if (far > 1.25) q1.copy(q3.identity().slerp(q1, 1.25 / far));
      q2.slerpQuaternions(q0.identity(), q1, 0.42);
      b.neck_01.quaternion.slerp(q2, this.gazeK);
      b.head.quaternion.slerp(q2.invert().multiply(q1), this.gazeK);
    }
    this.add('head', nod, 0, tilt);
  }
  /** a plain walk for people whose pose is baked in */
  stride(ph: number, k: number) {
    const b = this.bones,
      s = Math.sin(ph);
    b.thigh_l.quaternion.setFromAxisAngle(X, -s * 0.42 * k);
    b.thigh_r.quaternion.setFromAxisAngle(X, s * 0.42 * k);
    b.calf_l.quaternion.setFromAxisAngle(X, Math.max(0, Math.cos(ph)) * 0.6 * k);
    b.calf_r.quaternion.setFromAxisAngle(X, Math.max(0, -Math.cos(ph)) * 0.6 * k);
    this.model.position.y = Math.abs(Math.cos(ph)) * 0.025 * k;
  }
  protected face_(t: number) {
    const s = this.seed;
    const op = this.mouth ? this.mouth() * 0.85 : this.talking ? clamp(0.28 + noise(t * 7.3, s) * 0.75 + noise(t * 15, s + 4) * 0.25) * 0.8 : 0;
    this.op = lerp(this.op, op, this.mouth ? 0.6 : 0.4);
    this.morph('open', this.op);
    if (!this.o.asleep) {
      const c = (t * 0.27 + s) % 1;
      this.morph('blink', c < 0.035 ? Math.sin((c / 0.035) * Math.PI) : 0);
    }
  }
}
function decode(c: { q: string }) {
  const s = atob(c.q),
    u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Float32Array(u.buffer);
}
export class Player extends Actor {
  private names: string[];
  private clips: Record<string, Clip>;
  phase: number;
  private idleT: number;
  private w: { idle: number; walk: number; run: number };
  speed: number;
  heading: number;
  staff: THREE.Mesh;
  private lean: number;
  /** called when a foot lands; the argument is how much of a run it is */ onStep: ((run: number) => void) | null;
  /** seconds before a foot lands that `onStep` is called, for sound that takes a while to come out */
  early = 0;
  private ahead = 0;
  turn: number;
  /** false while the crook lies somewhere else */
  holding = true;
  wet: boolean;
  carrying: boolean;
  constructor(gltf: GLTF, clips: ClipSource, crook: THREE.Mesh) {
    super(gltf, 'shepherd');
    this.names = clips.bones;
    this.clips = Object.fromEntries(
      Object.entries(clips.clips).map(([k, c]) => [k, { n: c.frames, d: c.duration, q: decode(c), y: c.y }]),
    );
    this.phase = 0;
    this.idleT = 0;
    this.w = { idle: 1, walk: 0, run: 0 };
    this.speed = 0;
    this.heading = Math.PI;
    this.staff = crook;
    this.model.add(crook);
    this.lean = 0;
    this.onStep = null;
    this.turn = 0;
    this.wet = false;
    this.carrying = false;
  }
  /** Lets go of the crook, which then belongs to the world; whoever asked moves it from there. */
  letGo() {
    if (!this.holding) return this.staff;
    this.holding = false;
    this.root.updateMatrixWorld(true);
    this.root.parent!.attach(this.staff);
    return this.staff;
  }
  grip() {
    this.holding = true;
    this.model.add(this.staff);
    this.staff.scale.setScalar(1);
  }
  private sample(c: Clip, ph: number, i: number, out: THREE.Quaternion) {
    const f = ph * c.n,
      a = Math.floor(f) % c.n,
      b = (a + 1) % c.n,
      k = f - Math.floor(f),
      A = (a * this.names.length + i) * 4,
      B = (b * this.names.length + i) * 4,
      q = c.q;
    out.set(q[A], q[A + 1], q[A + 2], q[A + 3]);
    q2.set(q[B], q[B + 1], q[B + 2], q[B + 3]);
    if (out.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
    out.set(lerp(out.x, q2.x, k), lerp(out.y, q2.y, k), lerp(out.z, q2.z, k), lerp(out.w, q2.w, k)).normalize();
    return out;
  }
  animate(dt: number, target: THREE.Vector3 | null = null) {
    const sp = this.speed,
      wr = smooth(1.9, 3.6, sp),
      mv = smooth(0.05, 0.7, sp),
      e = 1 - Math.exp(-dt * 9),
      W = this.w;
    W.idle += (1 - mv - W.idle) * e;
    W.walk += (mv * (1 - wr) - W.walk) * e;
    W.run += (mv * wr - W.run) * e;
    const f = lerp(sp / 1.45 / this.clips.walk.d, sp / 4.3 / this.clips.run.d, wr),
      p0 = this.ahead;
    this.phase = (this.phase + dt * Math.max(f, 0)) % 1;
    this.idleT = (this.idleT + (dt / this.clips.idle.d) * 0.6) % 1;
    const p1 = (this.phase + this.early * Math.max(f, 0)) % 1,
      on = (p1 - p0 + 1) % 1;
    // slowing down takes it back a little; then it waits there
    if (on < 0.5) {
      this.ahead = p1;
      if (mv > 0.3) for (const k of [0.12, 0.62]) if ((p1 - k + 1) % 1 < on) this.onStep?.(wr);
    }
    const tot = new THREE.Quaternion(),
      b = new THREE.Quaternion();
    this.names.forEach((n, i) => {
      const B = this.bones[n];
      if (!B) return;
      let w = W.idle;
      this.sample(this.clips.idle, this.idleT, i, tot);
      for (const [k, ww] of [
        ['walk', W.walk],
        ['run', W.run],
      ] as const) {
        if (ww < 0.002) continue;
        w += ww;
        this.sample(this.clips[k], this.phase, i, b);
        tot.slerp(b, ww / w);
      }
      B.quaternion.copy(tot);
    });
    const bob = this.sampleY('walk') * W.walk + this.sampleY('run') * W.run;
    this.t += dt;
    const t = this.t;
    if (!this.carrying) this.behave(dt);
    this.body.update(dt, true);
    this.bones.pelvis.position.copy(this.rest.pelvis).add(this.body.hips).y += this.body.busy('legs') ? 0 : bob;
    // the right hand always keeps the crook
    const ph = this.phase * Math.PI * 2,
      sw = Math.sin(ph + 0.4) * (W.walk * 0.3 + W.run * 0.16),
      up = W.run;
    const low = Math.max(0, -this.body.hips.y);
    if (this.holding && !this.body.busy('r')) {
      // on his knees he holds it higher up
      this.aim('upperarm_r', 'lowerarm_r', new THREE.Vector3(-0.36, -0.92 + up * 0.15 + low * 1.1, 0.16 + sw + low * 0.7));
      this.aim('lowerarm_r', 'hand_r', new THREE.Vector3(-0.1 + up * 0.05, -0.12 + Math.abs(sw) * 0.5 + up * 0.22 + low * 0.9, 1));
      this.aim('hand_r', 'middle_01_r', new THREE.Vector3(0.12, 0.02, 1));
      this.curl('r', 0.95);
    }
    if (this.carrying) {
      this.aim('upperarm_l', 'lowerarm_l', new THREE.Vector3(0.55, -0.62, 0.5));
      this.aim('lowerarm_l', 'hand_l', new THREE.Vector3(-0.25, 1, 0.15));
      this.curl('l', 0.8);
    }
    if (this.holding) {
      this.model.updateMatrixWorld(true);
      const h = this.bones.hand_r.getWorldPosition(v1);
      this.model.worldToLocal(h);
      this.staff.position.set(h.x + 0.025, Math.max(h.y - 0.015, low > 0.05 ? 1.12 : -9), h.z + 0.075);
      this.staff.rotation.set(0.05 + sw * 0.55 + up * 0.34, 0, -0.03);
    }
    this.lean = lerp(this.lean, clamp(this.turn, -1, 1) * 0.09 * W.run, e * 0.5);
    this.model.rotation.z = -this.lean;
    if (target) {
      this.root.worldToLocal(v2.copy(target));
      const y = clamp(Math.atan2(v2.x, v2.z), -0.8, 0.8);
      this.yaw = lerp(this.yaw, Math.abs(Math.atan2(v2.x, v2.z)) < 1.7 ? y : 0, dt * 4);
    } else this.yaw = lerp(this.yaw, 0, dt * 3);
    // up and down too: an angel is not at eye level
    const tilt = target ? clamp(-Math.atan2(v2.y - 1.62 - this.body.hips.y, Math.hypot(v2.x, v2.z)), -0.75, 0.4) : 0;
    this.pitch = lerp(this.pitch, tilt, Math.min(1, dt * 4));
    q2.setFromEuler(e1.set(this.pitch * 0.5, this.yaw * 0.5, 0, 'YXZ'));
    this.bones.head.quaternion.premultiply(q2);
    this.bones.neck_01.quaternion.premultiply(q2);
    this.live?.(this, t, dt);
    this.face_(t);
  }
  private sampleY(k: string) {
    const c = this.clips[k],
      f = this.phase * c.n,
      a = Math.floor(f) % c.n;
    return lerp(c.y[a], c.y[(a + 1) % c.n], f % 1);
  }
}
/** a peeled branch along some points */
function branch(points: number[][], r: number, mat: THREE.Material) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((a) => new THREE.Vector3(...a))), points.length * 6, r, 7),
    n = g.attributes.position.count;
  g.setAttribute(
    'color',
    new THREE.BufferAttribute(
      new Float32Array(n * 3).map((_, i) => [0.78, 0.58, 0.4][i % 3]),
      3,
    ),
  );
  g.setAttribute(
    'aLay',
    new THREE.BufferAttribute(
      new Float32Array(n * 2).map((_, i) => (i % 2 ? 1.6 : 14)),
      2,
    ),
  );
  const uv = g.attributes.uv,
    u = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    u[i * 3] = uv.getY(i) * 0.1;
    u[i * 3 + 1] = uv.getX(i) * 2.4;
    u[i * 3 + 2] = 1;
  }
  g.setAttribute('aUvm', new THREE.BufferAttribute(u, 3));
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** the wanderer's; it hangs from the hand, so its middle is at zero */
export const makeCrook = (mat: THREE.Material) =>
  branch(
    [
      [0, -1.12, 0],
      [0.012, -0.5, 0.006],
      [-0.008, 0.1, 0],
      [0.008, 0.58, 0],
      [0.0, 0.74, 0.0],
      [0.0, 0.86, 0.035],
      [0, 0.925, 0.115],
      [0, 0.9, 0.2],
      [0, 0.82, 0.225],
      [0, 0.765, 0.185],
    ],
    0.0155,
    mat,
  );
/** Joseph's; this one and the spear stand on the ground */
export const makeStaff = (mat: THREE.Material) =>
  branch(
    [
      [0, 0, 0],
      [0.01, 0.4, 0.008],
      [-0.006, 0.8, -0.006],
      [0.004, 1.15, 0],
      [-0.012, 1.42, 0.01],
      [0.014, 1.62, 0.004],
    ],
    0.0165,
    mat,
  );
/** the watchman's, with a leaf of iron */
export function makeSpear(mat: THREE.Material) {
  const o = branch(
      [
        [0, 0, 0],
        [0.004, 0.7, 0.002],
        [-0.003, 1.4, 0],
        [0, 1.98, 0],
      ],
      0.0145,
      mat,
    ),
    leaf = new THREE.LatheGeometry(
      [
        [0.0165, 0],
        [0.0165, 0.07],
        [0.011, 0.09],
        [0.034, 0.15],
        [0.03, 0.2],
        [0.001, 0.34],
      ].map((a) => new THREE.Vector2(...a)),
      10,
    ),
    // round where it holds the shaft, flat where it is a blade
    a = leaf.attributes.position;
  for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.1) a.setZ(i, a.getZ(i) * 0.24);
  leaf.computeVertexNormals();
  leaf.setAttribute('color', new THREE.BufferAttribute(new Float32Array(a.count * 3).map((_, i) => (i % 3 ? 0 : 1)), 3));
  // hammered, not polished: a mirror would show the dark sky and leave only two bright edges
  const m = charMaterial('crown', { color: '#75736d' }, 'ym') as THREE.MeshStandardMaterial;
  m.metalness = 0.35;
  m.roughness = 0.62;
  const iron = new THREE.Mesh(leaf, m);
  iron.position.y = 1.95;
  iron.castShadow = true;
  o.add(iron);
  return o;
}
