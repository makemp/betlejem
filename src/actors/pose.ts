// Moves people from one pose to another. Every model comes with its own pose baked in, and in it no bone is turned; a pose here
// says where limbs should point instead. It is worked out once for each body, and then only blended.
import * as THREE from 'three';

export type V3 = [number, number, number];
export type Side = 'l' | 'r';
/** Directions are seen from the chest: x away from the middle, y up, z forward. Both arms can share one. */
export interface Arm {
  /** where the wrist goes, in metres from the middle of the chest, and which way the elbow points */
  at?: V3;
  pole?: V3;
  /** or the directions of the upper and lower arm */
  up?: V3;
  low?: V3;
  hand?: V3;
  palm?: V3;
  /** degrees: 0 is a flat hand, 70 a fist */
  curl?: number;
  /** the index finger stays straight */
  point?: boolean;
  /** 1: fingers side by side, as they usually are; 0: spread as wide as the model has them */
  close?: number;
}
/** two hands that do different things together */
export interface Pair {
  l: Arm;
  r: Arm;
}
export interface Legs {
  /** x away from the middle, y up, z forward; one direction for both or [left, right] */
  thigh: V3 | [V3, V3];
  calf: V3 | [V3, V3];
  foot: V3 | [V3, V3];
  /** this joint stays where it is while the rest of the body moves */
  hold?: 'foot_l' | 'foot_r' | 'calf_l' | 'calf_r' | 'ball_l' | 'ball_r';
}
/** degrees on top of the baked pose: forward, to the left, and leaning to the right */
export interface Spine {
  bend?: number;
  twist?: number;
  lean?: number;
  neck?: number;
  head?: V3;
}
/** What is left out stays as it is; `null` goes back to the baked pose. */
export interface Pose {
  legs?: Legs | null;
  spine?: Spine | null;
  l?: Arm | null;
  r?: Arm | null;
  arms?: Arm | Pair | null;
}
type Part = 'legs' | 'spine' | 'l' | 'r';
const PARTS: Part[] = ['legs', 'spine', 'l', 'r'];
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const BONES: Record<Part, string[]> = {
  legs: ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'],
  spine: ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'],
  l: [],
  r: [],
};
for (const s of ['l', 'r'] as const)
  BONES[s] = ['clavicle', 'upperarm', 'lowerarm', 'hand', ...[...FINGERS, 'thumb'].flatMap((f) => [`${f}_01`, `${f}_02`, `${f}_03`])].map((b) => `${b}_${s}`);

export type Ease = 'smooth' | 'fall' | 'start';
const EASE: Record<Ease, (k: number) => number> = {
  smooth: (k) => k * k * k * (k * (k * 6 - 15) + 10),
  /** gathers speed, like a body giving way */
  fall: (k) => (k < 0.8 ? 0.94 * (k / 0.8) ** 2 : 0.94 + 0.06 * Math.sin(((k - 0.8) / 0.2) * Math.PI * 0.5)),
  /** quick at first: a fright */
  start: (k) => 1 - (1 - k) ** 3,
};
type Turn = Map<string, THREE.Quaternion>;
interface Channel {
  /** null is the baked pose, or whatever the walk says */
  from: Turn | null;
  to: Turn | null;
  t: number;
  dur: number;
  ease: Ease;
}
const I = new THREE.Quaternion(),
  q0 = new THREE.Quaternion(),
  q1 = new THREE.Quaternion(),
  v0 = new THREE.Vector3(),
  RAD = Math.PI / 180;
const vec = (a: V3, m = 1) => new THREE.Vector3(a[0] * m, a[1], a[2]);
const turn = (from: THREE.Vector3, to: THREE.Vector3) =>
  new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
const euler = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, 'YXZ'));

export class Body {
  private ch: Record<Part, Channel>;
  /** where the hands go when nothing else is asked of them, if not where they were baked */
  own: Arm | null = null;
  private known = new WeakMap<object, Turn>();
  /** how far the hips have moved from where they were baked */
  readonly hips = new THREE.Vector3();
  private hold: { bone: string; at: THREE.Vector3; from: THREE.Vector3 } | null = null;
  private soles: Record<string, number> = {};

  constructor(
    private bones: Record<string, THREE.Bone>,
    private rest: Record<string, THREE.Vector3>,
    /** height of the ground at a point given in model space; without it nobody stands */
    private ground: ((x: number, z: number) => number) | null,
  ) {
    const mk = (): Channel => ({ from: null, to: null, t: 1, dur: 1, ease: 'smooth' });
    this.ch = { legs: mk(), spine: mk(), l: mk(), r: mk() };
    for (const s of ['l', 'r']) {
      const y = (n: string) => this.reach(n, true).y;
      this.soles['foot_' + s] = Math.min(y('foot_' + s), 0.1);
      this.soles['ball_' + s] = Math.min(y('ball_' + s), 0.03);
      this.soles['calf_' + s] = 0.062;
    }
  }

  // ---- from words to turns
  /** A thumb lies beside a flat hand and goes round whatever a bent one holds. */
  thumb(s: Side, curl: number): Turn {
    const R = (n: string) => this.rest[`${n}_${s}`],
      along = R('middle_01').clone().normalize(),
      side = R('index_01').clone().sub(R('pinky_01'));
    side.addScaledVector(along, -side.dot(along)).normalize();
    const palm = side.clone().cross(along).multiplyScalar(s === 'l' ? -1 : 1).normalize(),
      g = THREE.MathUtils.clamp((curl - 20) / 48, 0, 1),
      out: Turn = new Map();
    let G = new THREE.Quaternion();
    for (const [b, next, x, y] of [
      ['01', '02', 0.52 - 0.02 * g, 0.16 + 0.75 * g],
      ['02', '03', 0.3 - 0.3 * g, 0.1 + 0.32 * g],
      ['03', '03', 0.16 - 0.5 * g, 0.04 + 0.12 * g],
    ] as const) {
      const to = along.clone().addScaledVector(side, x).addScaledVector(palm, y),
        q = turn(R('thumb_' + next).clone().applyQuaternion(G), to).multiply(G);
      out.set(`thumb_${b}_${s}`, G.clone().invert().multiply(q));
      G = q;
    }
    return out;
  }
  private arm(a: Arm, s: Side): Turn {
    const m = s === 'l' ? 1 : -1,
      R = (n: string) => this.rest[`${n}_${s}`],
      out: Turn = new Map(),
      set = (n: string, parent: THREE.Quaternion, g: THREE.Quaternion) => out.set(`${n}_${s}`, parent.clone().invert().multiply(g));
    let up: THREE.Vector3, low: THREE.Vector3;
    // a raised arm takes the shoulder with it
    const lift = (y: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), m * THREE.MathUtils.clamp(y + 0.15, 0, 1) * 0.42);
    let C = new THREE.Quaternion();
    if (a.at) {
      const A = R('lowerarm').length(),
        B = R('hand').length();
      C = lift((a.at[1] - 0.2) * 1.8);
      const sh = R('clavicle').clone().add(R('upperarm').clone().applyQuaternion(C)),
        v = vec(a.at, m).sub(sh),
        L = Math.min(v.length(), (A + B) * 0.995);
      v.normalize();
      const x = (A * A - B * B + L * L) / (2 * L),
        q = vec(a.pole ?? [0.6, -1, -0.3], m);
      q.addScaledVector(v, -q.dot(v)).normalize();
      up = v.clone().multiplyScalar(x).addScaledVector(q, Math.sqrt(Math.max(A * A - x * x, 0)));
      low = v.clone().multiplyScalar(L).sub(up);
    } else {
      up = vec(a.up ?? [0.44, -1, 0.02], m);
      low = vec(a.low ?? [0.3, -1, 0.24], m);
      C = lift(up.clone().normalize().y);
    }
    const U = turn(R('lowerarm').clone().applyQuaternion(C), up).multiply(C),
      W = turn(R('hand').clone().applyQuaternion(U), low).multiply(U),
      along = R('middle_01').clone().normalize(),
      // out of the palm
      pn = R('pinky_01').clone().sub(R('index_01')).cross(along).multiplyScalar(m).normalize(),
      d = a.hand ? vec(a.hand, m).normalize() : along.clone().applyQuaternion(W),
      H = turn(along.clone().applyQuaternion(W), d).multiply(W);
    let F = W;
    if (a.palm) {
      const flat = (x: THREE.Vector3) => x.addScaledVector(d, -x.dot(d)).normalize(),
        have = flat(pn.clone().applyQuaternion(H)),
        want = flat(vec(a.palm, m)),
        w = Math.atan2(have.clone().cross(want).dot(d), have.dot(want));
      H.premultiply(new THREE.Quaternion().setFromAxisAngle(d, w));
      // the forearm does half of the turning, as a real one does
      F = W.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(low.clone().normalize(), w * 0.5 * Math.max(0, d.dot(low.clone().normalize()))));
    }
    out.set(`clavicle_${s}`, C);
    set('upperarm', C, U);
    set('lowerarm', U, F);
    set('hand', F, H);
    const ax = along.clone().cross(pn).normalize(),
      bent = (v: THREE.Vector3) => Math.atan2(v.dot(pn), v.dot(along)),
      aside = (v: THREE.Vector3) => Math.atan2(v.dot(ax), v.dot(along)),
      near = a.close ?? 0.9;
    for (const f of FINGERS) {
      const c = (a.point && f === 'index' ? 6 : (a.curl ?? 25)) * RAD,
        h1 = bent(R(`${f}_02`)),
        h2 = bent(R(`${f}_03`)),
        w1 = c * 0.8,
        w2 = c * 1.9,
        d1 = w1 - h1,
        d2 = w2 - h2 - d1;
      // first beside its neighbour, then bent
      out.set(`${f}_01_${s}`, new THREE.Quaternion().setFromAxisAngle(ax, d1).multiply(new THREE.Quaternion().setFromAxisAngle(pn, aside(R(`${f}_02`)) * near * (pn.clone().cross(along).dot(ax) > 0 ? -1 : 1))));
      out.set(`${f}_02_${s}`, new THREE.Quaternion().setFromAxisAngle(ax, d2));
      out.set(`${f}_03_${s}`, new THREE.Quaternion().setFromAxisAngle(ax, d2 * 0.6));
    }
    for (const [n, q] of this.thumb(s, a.curl ?? 25)) out.set(n, q.slerp(I, 1 - near));
    return out;
  }
  private legs(a: Legs): Turn {
    const out: Turn = new Map();
    for (const s of ['l', 'r'] as const) {
      const m = s === 'l' ? 1 : -1,
        pick = (v: V3 | [V3, V3]) => vec((Array.isArray(v[0]) ? v[s === 'l' ? 0 : 1] : v) as V3, m);
      let G = new THREE.Quaternion();
      for (const [b, next, d] of [
        ['thigh', 'calf', a.thigh],
        ['calf', 'foot', a.calf],
        ['foot', 'ball', a.foot],
      ] as const) {
        const g = turn(this.rest[`${next}_${s}`].clone().applyQuaternion(G), pick(d)).multiply(G);
        out.set(`${b}_${s}`, G.clone().invert().multiply(g));
        G = g;
      }
    }
    return out;
  }
  private spine(a: Spine): Turn {
    const { bend: b = 0, twist: t = 0, lean: l = 0 } = a;
    return new Map([
      ['spine_01', euler(b * 0.4, t * 0.25, l * 0.3)],
      ['spine_02', euler(b * 0.3, t * 0.35, l * 0.35)],
      ['spine_03', euler(b * 0.3, t * 0.4, l * 0.35)],
      ['neck_01', euler(a.neck ?? 0)],
      ['head', euler(...(a.head ?? ([0, 0, 0] as V3)))],
    ]);
  }
  private work(p: Part, spec: Arm | Legs | Spine): Turn {
    const known = p === 'r' || p === 'l' ? null : this.known.get(spec);
    if (known) return known;
    const t = p === 'legs' ? this.legs(spec as Legs) : p === 'spine' ? this.spine(spec as Spine) : this.arm(spec as Arm, p);
    if (p === 'legs' || p === 'spine') this.known.set(spec, t);
    return t;
  }

  // ---- giving and following orders
  /** Goes to a pose in `dur` seconds, from wherever it is now. */
  to(pose: Pose, dur = 1, ease: Ease = 'smooth') {
    const { arms, ...rest } = pose,
      two = arms && 'l' in arms ? arms : { l: arms, r: arms },
      p: Pose = arms === undefined ? rest : { ...(two as Pair), ...rest };
    // some have a better way to hold their hands than the one they were made with
    for (const k of ['l', 'r'] as const) if (p[k] === null && this.own) p[k] = this.own;
    for (const k of PARTS) {
      const spec = p[k];
      if (spec === undefined) continue;
      const c = this.ch[k],
        idle = !c.to && this.done(c);
      if (idle && !spec) continue;
      const from: Turn | null = idle ? null : new Map(BONES[k].filter((b) => this.bones[b]).map((b) => [b, this.bones[b].quaternion.clone()]));
      if (k === 'legs') {
        const h = (spec as Legs | null)?.hold;
        this.hold = { bone: h ?? '', at: h ? this.reach(h).clone().add(this.hips) : new THREE.Vector3(), from: this.hips.clone() };
      }
      this.ch[k] = { from, to: spec ? this.work(k, spec) : null, t: 0, dur: Math.max(dur, 1e-3), ease };
    }
  }
  private done(c: Channel) {
    return c.t >= c.dur;
  }
  /** is this part following an order? */
  busy(p: Part) {
    const c = this.ch[p];
    return !!c.to || !this.done(c);
  }
  /** Turns the bones. `own` leaves what a walk has already put there; otherwise the baked pose is the ground state. */
  update(dt: number, own = false) {
    for (const p of PARTS) {
      const c = this.ch[p],
        was = this.done(c);
      c.t = Math.min(c.t + dt, c.dur);
      if (was && !c.to) {
        // back in the baked pose, and staying there
        if (c.from) {
          c.from = null;
          if (p === 'legs') this.hips.set(0, 0, 0);
          if (!own) for (const b of BONES[p]) this.bones[b]?.quaternion.identity();
        }
        continue;
      }
      const k = EASE[c.ease](c.t / c.dur);
      for (const n of BONES[p]) {
        const b = this.bones[n];
        if (!b) continue;
        const base = own ? q0.copy(b.quaternion) : q0.identity(),
          f = c.from ? (c.from.get(n) ?? I) : base,
          t = c.to ? (c.to.get(n) ?? I) : base;
        b.quaternion.copy(q1.copy(f).slerp(t, k));
      }
      if (p === 'legs') this.stand(c, k, !was);
    }
  }
  /** Keeps the lowest part of the legs on the ground. */
  private stand(c: Channel, k: number, moving: boolean) {
    const w = c.from && c.to ? 1 : c.to ? k : 1 - k,
      h = this.hold;
    if (h && moving) {
      if (h.bone && c.to) {
        const p = this.reach(h.bone);
        this.hips.x = h.at.x - p.x;
        this.hips.z = h.at.z - p.z;
      } else {
        this.hips.x = c.to ? h.from.x : h.from.x * (1 - k);
        this.hips.z = c.to ? h.from.z : h.from.z * (1 - k);
      }
    }
    let y = -1e9;
    if (!this.ground) return;
    for (const n in this.soles) {
      const p = this.reach(n);
      y = Math.max(y, this.soles[n] + this.ground(p.x + this.hips.x, p.z + this.hips.z) - p.y);
    }
    this.hips.y = y * w;
  }
  /** Where a joint of the leg is, in model space, before the hips move. */
  private reach(n: string, baked = false) {
    const s = n.slice(-1),
      out = v0.set(0, 0, 0);
    for (const b of ['ball', 'foot', 'calf', 'thigh'].slice(['ball', 'foot', 'calf', 'thigh'].indexOf(n.slice(0, -2)))) {
      out.add(this.rest[`${b}_${s}`]);
      const parent = b === 'ball' ? 'foot' : b === 'foot' ? 'calf' : b === 'calf' ? 'thigh' : null;
      if (parent && !baked) out.applyQuaternion(this.bones[`${parent}_${s}`].quaternion);
    }
    return out.add(this.rest.pelvis);
  }
}

// ---- what people do with their legs
export const TALL_KNEEL: Legs = { thigh: [0.1, -1, 0.14], calf: [0.02, -0.12, -1], foot: [0, -0.5, -1], hold: 'ball_l' };
export const LOW_KNEEL: Legs = { thigh: [0.16, -0.62, 1], calf: [0.02, -0.3, -1], foot: [0, -0.35, -1], hold: 'calf_l' };
/** a step back from something, knees giving */
export const BRACE: Legs = {
  thigh: [[0.14, -1, 0.42], [0.16, -1, -0.2]],
  calf: [[0.04, -1, -0.2], [0.05, -1, -0.62]],
  foot: [[0.2, -0.45, 1], [0.35, -0.6, 1]],
  hold: 'foot_l',
};
/** the left foot stays, the right knee goes down behind it */
export const ONE_KNEE: Legs = {
  thigh: [[0.18, -0.14, 1], [0.1, -1, 0.02]],
  calf: [[0.02, -1, 0.02], [0.02, -0.1, -1]],
  foot: [[0.1, -0.45, 1], [0, -0.6, -1]],
  hold: 'foot_l',
};
/** the other foot follows, and the weight comes to rest on both knees */
export const BOTH_KNEES: Legs = { ...TALL_KNEEL, hold: 'calf_r' };
