// Runs cutscenes: scripts are plain async functions that await time, camera moves and captions.
import * as THREE from 'three';
type V3 = [number, number, number];
export interface Shot {
  from: V3;
  look: V3;
  to?: V3;
  lookTo?: V3;
  fov?: number;
  fovTo?: number;
  dur: number;
  ease?: 'smooth' | 'linear' | 'out';
}
interface Task {
  t: number;
  dur: number;
  step?: (k: number) => void;
  done: () => void;
}
const EASE = { smooth: (k: number) => k * k * (3 - 2 * k), linear: (k: number) => k, out: (k: number) => 1 - (1 - k) ** 3 };

export class Director {
  private tasks: Task[] = [];
  private cur: { s: Shot; t: number } | null = null;
  active = false;
  skipping = false;
  shake = 1;
  onCut: () => void = () => {};
  /** what the camera is looking at */
  readonly target = new THREE.Vector3();
  constructor(readonly cam: THREE.PerspectiveCamera) {}

  async play(script: (d: Director) => Promise<void>) {
    this.active = true;
    this.skipping = false;
    try {
      await script(this);
    } finally {
      this.active = false;
      this.skipping = false;
      this.cur = null;
      this.tasks = [];
    }
  }
  /** Finish everything at once: tweens land on their last value, waits return. */
  skip() {
    if (!this.active || this.skipping) return;
    this.skipping = true;
    this.flush();
  }
  private flush() {
    while (this.tasks.length) {
      const l = this.tasks;
      this.tasks = [];
      for (const k of l) {
        k.step?.(1);
        k.done();
      }
    }
  }
  clear() {
    this.cur = null;
  }
  get filming() {
    return !!this.cur;
  }
  wait(sec: number) {
    return this.tween(sec);
  }
  tween(dur: number, step?: (k: number) => void, ease: keyof typeof EASE = 'smooth') {
    const f = step && ((k: number) => step(EASE[ease](k)));
    if (this.skipping || !this.active) {
      f?.(1);
      return Promise.resolve();
    }
    return new Promise<void>((done) => {
      this.tasks.push({ t: 0, dur, step: f, done });
    });
  }
  /** Cut to a shot; resolves when its move ends, but the camera keeps it until the next one. */
  shot(s: Shot) {
    this.cur = { s, t: 0 };
    this.onCut();
    return this.wait(s.dur);
  }

  update(dt: number, t: number) {
    const l = this.tasks;
    this.tasks = [];
    for (const k of l) {
      k.t += dt;
      const q = Math.min(1, k.t / k.dur);
      k.step?.(q);
      if (q >= 1) k.done();
      else this.tasks.push(k);
    }
    const c = this.cur;
    if (!c) return;
    c.t += dt;
    const s = c.s,
      k = EASE[s.ease ?? 'smooth'](Math.min(1, c.t / s.dur)),
      m = (a: V3, b: V3 | undefined) => a.map((v, i) => v + ((b ?? a)[i] - v) * k) as V3,
      p = m(s.from, s.to),
      q = m(s.look, s.lookTo),
      h = 0.012 * this.shake;
    this.cam.position.set(p[0] + Math.sin(t * 0.83) * h, p[1] + Math.sin(t * 1.13 + 1) * h, p[2] + Math.cos(t * 0.71) * h);
    this.target.fromArray(q);
    this.cam.lookAt(q[0] + Math.sin(t * 0.57 + 2) * h * 1.4, q[1] + Math.cos(t * 0.69) * h * 1.2, q[2]);
    const f = (s.fov ?? 40) + ((s.fovTo ?? s.fov ?? 40) - (s.fov ?? 40)) * k;
    if (f !== this.cam.fov) {
      this.cam.fov = f;
      this.cam.updateProjectionMatrix();
    }
  }
}
