// A small masonry kit: collects geometry for one big mesh with per-vertex texture layers.
import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { noise, smooth } from './layout.ts';
import { L } from '../core/materials.ts';
const v = new THREE.Vector3(),
  n3 = new THREE.Matrix3(),
  q = new THREE.Quaternion(),
  e = new THREE.Euler();
export type P3 = [number, number, number];
type Shade = (x: number, y: number, z: number, a?: number, b?: number) => number;
/** how a piece is finished: texture layer, scale, tint, mapping mode, wobble */
export interface Finish {
  lay?: number;
  sc?: number;
  tint?: number[];
  mode?: number;
  wob?: number;
  grad?: boolean;
  gy?: number;
  seg?: number;
  top?: Finish;
  noBottom?: boolean;
  shade?: Shade;
  rotUv?: boolean;
  uo?: number;
  vo?: number;
  bend?: number;
}
export class Builder {
  private P: number[] = [];
  private N: number[] = [];
  private C: number[] = [];
  private L: number[] = [];
  private U: number[] = [];
  private I: number[] = [];
  private m = new THREE.Matrix4();
  private st: THREE.Matrix4[] = [];
  push(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    this.st.push(this.m.clone());
    this.m.multiply(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        q.setFromEuler(e.set(rx, ry, rz, 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    return this;
  }
  pop() {
    this.m = this.st.pop()!;
    return this;
  }
  world(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }
  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, o: Finish, shade = 1, u = 0, w = 0) {
    v.set(x, y, z).applyMatrix4(this.m);
    if (o.wob) {
      const f = 0.55;
      const a = noise(v.x * f + v.y * 0.3, v.z * f + v.y * 0.4),
        b = noise(v.z * f + 40 + v.y * 0.3, v.x * f - 7 + v.y * 0.4),
        c = noise(v.x * 0.8 + 11, v.z * 0.8 + v.y * 0.7 + 5);
      v.x += a * o.wob;
      v.z += b * o.wob;
      v.y += c * o.wob * 0.7;
    }
    this.P.push(v.x, v.y, v.z);
    v.set(nx, ny, nz).applyMatrix3(n3.setFromMatrix4(this.m)).normalize();
    this.N.push(v.x, v.y, v.z);
    const t = o.tint ?? [1, 1, 1];
    this.C.push(t[0] * shade, t[1] * shade, t[2] * shade);
    this.L.push(o.lay ?? 0, o.sc ?? 0.4);
    this.U.push(u, w, o.mode ?? 0);
    return this.P.length / 3 - 1;
  }
  /** a rectangle spanned by U and V vectors from corner A */
  face(A: P3, Uv: P3, Vv: P3, o: Finish, su = 1, sv: number | number[] = 1, shade?: Shade | null) {
    const nx = Uv[1] * Vv[2] - Uv[2] * Vv[1],
      ny = Uv[2] * Vv[0] - Uv[0] * Vv[2],
      nz = Uv[0] * Vv[1] - Uv[1] * Vv[0],
      lu = Math.hypot(...Uv),
      lv = Math.hypot(...Vv),
      b = this.P.length / 3,
      vs = Array.isArray(sv) ? sv : Array.from({ length: sv + 1 }, (_, i) => i / sv),
      k = vs.length;
    for (let i = 0; i <= su; i++)
      for (let j = 0; j < k; j++) {
        const a = i / su,
          c = vs[j],
          x = A[0] + Uv[0] * a + Vv[0] * c,
          y = A[1] + Uv[1] * a + Vv[1] * c,
          z = A[2] + Uv[2] * a + Vv[2] * c;
        this.vert(
          x,
          y,
          z,
          nx,
          ny,
          nz,
          o,
          shade ? shade(x, y, z, a, c) : 1,
          (o.rotUv ? c * lv : a * lu) + (o.uo ?? 0),
          (o.rotUv ? a * lu : c * lv) + (o.vo ?? 0),
        );
      }
    for (let i = 0; i < su; i++)
      for (let j = 0; j < k - 1; j++) {
        const a = b + i * k + j;
        this.I.push(a, a + k, a + 1, a + 1, a + k, a + k + 1);
      }
  }
  /** box standing on y; `grad` darkens the foot of walls */
  box(x: number, y: number, z: number, w: number, h: number, d: number, o: Finish = {}) {
    const X = x - w / 2,
      Z = z - d / 2,
      seg = (o.seg ?? 1.3) * (LIGHT ? 1.7 : 1),
      su = o.wob ? Math.max(1, Math.round(w / seg)) : 1,
      sd = o.wob ? Math.max(1, Math.round(d / seg)) : 1;
    let sv = [0, 1];
    if (o.wob || o.grad) {
      sv = [0];
      for (const a of [0.18, 0.5, 1.0]) if (a < h * 0.7) sv.push(a / h);
      const r = Math.max(1, Math.round((h - 1) / seg));
      const l = sv[sv.length - 1];
      for (let i = 1; i <= r; i++) sv.push(l + ((1 - l) * i) / r);
    }
    const sh: Shade | null = o.grad ? (_x, yy) => 0.42 + 0.58 * smooth(-0.1, 1.1, yy - y - (o.gy ?? 0)) : null,
      ts = o.shade ?? null,
      s = sh ?? ts;
    this.face([X, y, Z + d], [w, 0, 0], [0, h, 0], o, su, sv, s);
    this.face([X + w, y, Z], [-w, 0, 0], [0, h, 0], o, su, sv, s);
    this.face([X + w, y, Z + d], [0, 0, -d], [0, h, 0], o, sd, sv, s);
    this.face([X, y, Z], [0, 0, d], [0, h, 0], o, sd, sv, s);
    const t = o.top ? { ...o, ...o.top } : o;
    this.face([X, y + h, Z + d], [w, 0, 0], [0, 0, -d], t, su, sd, ts);
    if (!o.noBottom) this.face([X, y, Z], [w, 0, 0], [0, 0, d], o, 1, 1, () => 0.5);
    return this;
  }
  /** squared timber between two points, grain along its length */
  beam(a: P3, b: P3, w = 0.16, h = w, o: Finish = {}) {
    const A = new THREE.Vector3(...a),
      B = new THREE.Vector3(...b),
      d = B.clone().sub(A),
      l = d.length();
    d.normalize();
    const up = Math.abs(d.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0),
      s = new THREE.Vector3().crossVectors(up, d).normalize(),
      t = new THREE.Vector3().crossVectors(d, s);
    const M = new THREE.Matrix4().makeBasis(s, t, d).setPosition(A);
    this.st.push(this.m.clone());
    this.m.multiply(M);
    const p = { lay: L.wood, sc: 0.8, mode: 1, tint: [0.95, 0.82, 0.68], uo: a[0] * 1.7 + a[2], ...o },
      seg = Math.max(1, Math.round(l / 0.8)),
      sg = p.bend ?? 0.02;
    const ring = (z: number) => {
      const k = 1 - 0.1 * noise(z * 1.3 + a[0] * 3, a[2]),
        ox = noise(z * 0.9 + a[0], 3) * sg,
        oy = noise(z * 0.9 + a[2], 9) * sg;
      return [
        [(-w / 2) * k + ox, (-h / 2) * k + oy],
        [(w / 2) * k + ox, (-h / 2) * k + oy],
        [(w / 2) * k + ox, (h / 2) * k + oy],
        [(-w / 2) * k + ox, (h / 2) * k + oy],
      ];
    };
    for (let f = 0; f < 4; f++) {
      const nn = [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
        ][f],
        b0 = this.P.length / 3;
      for (let i = 0; i <= seg; i++) {
        const z = (i / seg) * l,
          r = ring(z),
          c = r[f],
          c2 = r[(f + 1) % 4];
        this.vert(c[0], c[1], z, nn[0], nn[1], 0, p, 1, f * 0.2, z);
        this.vert(c2[0], c2[1], z, nn[0], nn[1], 0, p, 1, f * 0.2 + w, z);
      }
      for (let i = 0; i < seg; i++) {
        const q0 = b0 + i * 2;
        this.I.push(q0, q0 + 1, q0 + 2, q0 + 2, q0 + 1, q0 + 3);
      }
    }
    for (const [z, s2] of [
      [0, -1],
      [l, 1],
    ]) {
      const r = ring(z),
        b0 = this.P.length / 3;
      for (const c of r) this.vert(c[0], c[1], z, 0, 0, s2, p, 0.8, c[0], c[1]);
      this.I.push(...(s2 > 0 ? [b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3] : [b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2]));
    }
    this.m = this.st.pop()!;
    return this;
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, o: Finish = {}, n = 14, rows = 3, cap = true) {
    const b = this.P.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2,
          t = j / rows,
          r = r0 + (r1 - r0) * t;
        this.vert(
          x + Math.cos(a) * r,
          y + h * t,
          z + Math.sin(a) * r,
          Math.cos(a),
          (r0 - r1) / h,
          Math.sin(a),
          o,
          o.grad ? 0.45 + 0.55 * smooth(0, 1, h * t) : 1,
          (i / n) * 6.28 * r0,
          h * t,
        );
      }
    const k = n + 1;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const a = b + j * k + i;
        this.I.push(a, a + k, a + 1, a + 1, a + k, a + k + 1);
      }
    if (cap) {
      const c = this.vert(x, y + h, z, 0, 1, 0, o);
      const b2 = this.P.length / 3;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        this.vert(x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1, 0, 1, 0, o);
      }
      for (let i = 0; i < n; i++) this.I.push(c, b2 + i + 1, b2 + i);
    }
    return this;
  }
  dome(x: number, y: number, z: number, r: number, hk: number, o: Finish = {}) {
    const n = 22,
      m = 8,
      b = this.P.length / 3;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2,
          p = ((j / m) * Math.PI) / 2,
          c = Math.cos(p),
          s = Math.sin(p);
        this.vert(x + Math.cos(a) * c * r, y + s * r * hk, z + Math.sin(a) * c * r, Math.cos(a) * c, s / hk, Math.sin(a) * c, o);
      }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const a = b + j * (n + 1) + i;
        this.I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    return this;
  }
  geo(g: THREE.BufferGeometry, o: Finish = {}) {
    const G = g.index ? g.toNonIndexed() : g,
      p = G.attributes.position,
      n = G.attributes.normal,
      b = this.P.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.vert(
        p.getX(i),
        p.getY(i),
        p.getZ(i),
        n.getX(i),
        n.getY(i),
        n.getZ(i),
        o,
        o.shade ? o.shade(p.getX(i), p.getY(i), p.getZ(i)) : 1,
      );
      this.I.push(b + i);
    }
    return this;
  }
  /** `block`: cut into squares of this many metres, so that what is out of sight can be left out */
  mesh(mat: THREE.Material, block = 0) {
    const all = new THREE.Group(),
      { P, I } = this,
      parts = new Map<string, number[]>();
    if (block)
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [I[i], I[i + 1], I[i + 2]],
          at = (k: number) => Math.floor((P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3 / block),
          key = `${at(0)},${at(2)}`;
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key)!.push(a, b, c);
      }
    else parts.set('', I);
    for (const ix of parts.values()) {
      const g = new THREE.BufferGeometry(),
        // the corners this part uses, renumbered from nought
        use = block ? [...new Set(ix)] : null,
        to = use && new Map(use.map((v, i) => [v, i])),
        f = (k: string, a: number[], s: number) =>
          g.setAttribute(
            k,
            new THREE.Float32BufferAttribute(use ? use.flatMap((v) => a.slice(v * s, v * s + s)) : a, s),
          );
      f('position', P, 3);
      f('normal', this.N, 3);
      f('color', this.C, 3);
      f('aLay', this.L, 2);
      f('aUvm', this.U, 3);
      g.setIndex(to ? ix.map((v) => to.get(v)!) : ix);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      all.add(m);
    }
    return all;
  }
}
