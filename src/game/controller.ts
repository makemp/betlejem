// Third-person walking and the camera that follows.
import * as THREE from 'three';
import type { Player } from '../actors/actor.ts';
import type { Input } from './input.ts';
import {
  clamp,
  collide,
  ground,
  lerp,
  nearGrotto,
  inTown,
  pathDist,
  rayBlocked,
  slope,
  smooth,
  streamZ,
  walkHeight,
  BRIDGE,
  MANGER,
  WATER,
} from '../world/layout.ts';

const WALK = 1.6,
  JOG = 3.9,
  RUN = 5.6,
  turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class Controller {
  yaw = 0;
  pitch = 0.12;
  dist = 3.5;
  private d = 3.5;
  readonly pos = new THREE.Vector3();
  private eye = new THREE.Vector3();
  enabled = true;
  blockedEdge = false;
  private zoom = 3.5;
  idle = 0;
  constructor(
    readonly player: Player,
    readonly input: Input,
    readonly cam: THREE.PerspectiveCamera,
  ) {}

  place(x: number, z: number, heading: number) {
    this.pos.set(x, walkHeight(x, z), z);
    this.player.heading = heading;
    this.player.speed = 0;
    this.yaw = heading + Math.PI;
    this.sync(1);
    this.d = this.dist;
    this.eye.set(0, 0, 0);
  }
  private sync(k: number) {
    const p = this.player.root;
    p.position.x = this.pos.x;
    p.position.z = this.pos.z;
    p.position.y = lerp(p.position.y, this.pos.y, k);
    p.rotation.y = this.player.heading;
  }

  update(dt: number) {
    const p = this.player,
      i = this.input,
      look = i.look(),
      ax = this.enabled ? i.axis() : { x: 0, y: 0 };
    if (this.enabled) {
      this.yaw -= look.x;
      this.pitch = clamp(this.pitch + look.y, -0.55, 1.15);
      this.zoom = clamp(this.zoom + look.wheel * 0.25, 2.0, 5.5);
      this.dist = lerp(this.dist, this.zoom, 1 - Math.exp(-dt * 8));
    }
    const mag = Math.min(1, Math.hypot(ax.x, ax.y));
    this.idle = mag ? 0 : this.idle + dt;
    let want = 0;
    if (mag) {
      const a = this.yaw + Math.PI + Math.atan2(-ax.x, ax.y);
      const s = i.stick,
        lean = Math.hypot(s.x, s.y);
      // one thumb is enough to walk a bend: the view swings round with the stick
      if (lean && !i.looking) this.yaw -= s.x * dt * 1.1;
      if (lean) want = s.run ? RUN : lerp(WALK, JOG, smooth(0.35, 0.8, lean));
      else want = i.held.has('ShiftLeft') || i.held.has('ShiftRight') ? RUN : i.held.has('KeyC') ? WALK : JOG;
      const d = Math.atan2(Math.sin(a - p.heading), Math.cos(a - p.heading));
      p.turn = lerp(p.turn ?? 0, clamp(d * 1.6, -1, 1), 1 - Math.exp(-dt * 6));
      p.heading = turnTo(p.heading, a, 1 - Math.exp(-dt * (p.speed < 0.5 ? 14 : 9)));
      want *= lerp(1, 0.35, clamp((Math.abs(d) - 0.6) / 1.6));
    } else p.turn = lerp(p.turn ?? 0, 0, 1 - Math.exp(-dt * 6));
    const wet = ground(this.pos.x, this.pos.z) < WATER - 0.12 && this.pos.y < WATER;
    if (wet) want = Math.min(want, 1.5);
    p.wet = wet;
    p.speed = lerp(p.speed, want, 1 - Math.exp(-dt * (want > p.speed ? 6 : 9)));
    if (p.speed < 0.03) p.speed = 0;
    if (p.speed) {
      const step = p.speed * dt,
        nx = Math.sin(p.heading) * step,
        nz = Math.cos(p.heading) * step,
        q = { x: this.pos.x + nx, z: this.pos.z + nz };
      collide(q, 0.33);
      collide(q, 0.33);
      // too steep to climb: slide along the contour instead
      const h0 = this.pos.y,
        h1 = walkHeight(q.x, q.z),
        run = Math.hypot(q.x - this.pos.x, q.z - this.pos.z),
        onBridge = h1 > ground(q.x, q.z) + 0.1;
      if (run > 1e-5 && (h1 - h0) / run > 1.15 && !onBridge && slope(q.x, q.z) > 0.95) {
        const gx = ground(q.x + 0.5, q.z) - ground(q.x - 0.5, q.z),
          gz = ground(q.x, q.z + 0.5) - ground(q.x, q.z - 0.5),
          l = Math.hypot(gx, gz) || 1,
          dot = (nx * gx + nz * gz) / l;
        q.x = this.pos.x + nx - (gx / l) * dot;
        q.z = this.pos.z + nz - (gz / l) * dot;
        p.speed *= 0.9;
      }
      const out = Math.max(pathDist(q.x, q.z) - 44, q.z - 172, q.x < BRIDGE.x - 60 ? 1 : 0);
      this.blockedEdge = out > 0 && nearGrotto(q.x, q.z) > 30;
      if (!this.blockedEdge) {
        this.pos.x = q.x;
        this.pos.z = q.z;
      }
    }
    this.pos.y = walkHeight(this.pos.x, this.pos.z);
    this.sync(1 - Math.exp(-dt * 16));
  }

  /** ground under the feet, for the sound of it */
  surface(): 'grass' | 'gravel' | 'stone' | 'straw' | 'water' {
    const { x, z } = this.pos;
    if (this.player.wet) return 'water';
    if (Math.abs(x - MANGER[0]) < 3.7 && z < MANGER[1] + 5.8 && z > MANGER[1] - 5) return 'straw';
    if (inTown(x, z) || (Math.abs(z - streamZ(x)) < 4.6 && pathDist(x, z) < 2)) return 'stone';
    return pathDist(x, z) < 1.9 || nearGrotto(x, z) < 13 || (z > 140 && Math.hypot(x - 2, z - 146) < 5) ? 'gravel' : 'grass';
  }

  camera(dt: number, t: number) {
    const p = this.player.root.position,
      c = Math.cos(this.pitch),
      dir = new THREE.Vector3(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c),
      right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const T = new THREE.Vector3(p.x, p.y + 1.52, p.z);
    if (this.eye.lengthSq() === 0) this.eye.copy(T);
    this.eye.lerp(T, 1 - Math.exp(-dt * 14));
    const o = this.eye.clone().addScaledVector(right, 0.42 * Math.min(1, this.d / 2.4));
    const want =
      this.dist *
      Math.max(
        0.12,
        rayBlocked(
          o.x,
          o.y,
          o.z,
          o.x + dir.x * (this.dist + 0.25),
          o.y + dir.y * (this.dist + 0.25),
          o.z + dir.z * (this.dist + 0.25),
        ),
      );
    this.d = want < this.d ? lerp(this.d, want, 1 - Math.exp(-dt * 22)) : lerp(this.d, want, 1 - Math.exp(-dt * 3.5));
    this.cam.position.copy(o).addScaledVector(dir, this.d);
    this.cam.position.y = Math.max(this.cam.position.y, ground(this.cam.position.x, this.cam.position.z) + 0.28);
    const run = clamp((this.player.speed - 3) / 3);
    const bob = Math.sin(this.player.phase * Math.PI * 4) * 0.012 * run;
    this.cam.position.y += bob + Math.sin(t * 0.6) * 0.006;
    this.cam.lookAt(o.x - dir.x * 4, o.y - dir.y * 4 + 0.05, o.z - dir.z * 4);
    const fov = 56 + run * 5;
    if (Math.abs(this.cam.fov - fov) > 0.05) {
      this.cam.fov = lerp(this.cam.fov, fov, 1 - Math.exp(-dt * 4));
      this.cam.updateProjectionMatrix();
    }
    this.player.model.visible = this.d > 0.75;
  }
}
