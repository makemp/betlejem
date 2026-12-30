import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { foliageMaterial, foliageDepth, buildMaterial, patchProp } from '../core/materials.ts';
import {
  ground,
  slope,
  pathDist,
  pathAt,
  rng,
  noise,
  fbm,
  smooth,
  inTown,
  nearGrotto,
  streamZ,
  WATER,
  CAMP,
  addCircle,
} from './layout.ts';
import { lushness } from './terrain.ts';
const T = { olive: 0, palm: 3, grassA: 4, grassB: 5, grassC: 6, bush: 7, shrubA: 8, shrubB: 9, flowA: 10, flowB: 11 };
export function buildGrass(scene: THREE.Scene) {
  // three crossing blades-cards per tuft
  const p: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  const cards = LIGHT ? 2 : 3;
  for (let q = 0; q < cards; q++) {
    const a = (q * Math.PI) / cards,
      c = Math.cos(a) * 0.55,
      s = Math.sin(a) * 0.55,
      b = q * 4;
    p.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  base.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  base.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      p.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  base.setIndex(ix);
  const mat = foliageMaterial('grass', [1.4, 1.36, 1.25]),
    C = LIGHT ? 20 : 14,
    R = rng(11),
    chunks: THREE.Mesh[] = [];
  for (let cz = -140; cz < 175; cz += C)
    for (let cx = -75; cx < 85; cx += C) {
      const A: number[] = [],
        B: number[] = [];
      const mid = pathAt(cz + C / 2)[0];
      if (Math.abs(cx + C / 2 - mid) > 62) continue;
      const near = Math.abs(cx + C / 2 - mid) < 34,
        n = LIGHT ? (near ? 670 : 0) : near ? 1050 : 380;
      for (let i = 0; i < n; i++) {
        const x = cx + R() * C,
          z = cz + R() * C,
          d = pathDist(x, z),
          s = slope(x, z),
          h = ground(x, z);
        if (h < WATER + 0.12 || s > 0.95) continue;
        const town = inTown(x, z),
          g = nearGrotto(x, z);
        if (d < (town ? 7.5 : 1.5) + noise(x * 0.5, z * 0.5) * 0.7) continue;
        if ((g < 12.5 && z > -128) || (Math.abs(x - 30) < 6.5 && z < -117)) continue;
        if (town && R() < 0.72) continue;
        if (Math.hypot(x - CAMP[0], z - CAMP[1]) < 5) continue;
        const lu = lushness(x, z),
          pn = fbm(x * 0.09, z * 0.09, 2) + 0.5;
        if (R() > 0.5 + pn * 0.9) continue;
        const v = R();
        let t = lu > 0.55 ? (v < 0.68 ? T.grassA : T.grassB) : v < 0.3 ? T.grassA : v < 0.74 ? T.grassB : T.grassC,
          sc = (t === T.grassA ? 0.86 : 0.7) * (0.65 + R() * 0.75) * (1 + smooth(1, 5, d) * 0.25) * (LIGHT ? 1.2 : 1);
        if (v > 0.985) {
          t = R() < 0.5 ? T.flowA : T.flowB;
          sc = 0.8;
        } else if (v > 0.972 && d > 3) {
          t = T.shrubA;
          sc = 0.85 + R() * 0.4;
        }
        A.push(x, h - 0.03, z, sc);
        B.push(R() * 6.28, t, lu, R());
      }
      const N = A.length / 4;
      if (!N) continue;
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.attributes.position = base.attributes.position;
      g.attributes.uv = base.attributes.uv;
      g.attributes.normal = base.attributes.normal;
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
      g.setAttribute('iVar', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
      g.instanceCount = N;
      const y = ground(cx + C / 2, cz + C / 2);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx + C / 2, y, cz + C / 2), C * 0.95);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.userData.c = g.boundingSphere.center;
      scene.add(m);
      chunks.push(m);
    }
  return {
    update(cam: THREE.Camera) {
      const f = (mat.userData.far?.value ?? 58) + 10;
      for (const m of chunks) m.visible = m.userData.c.distanceTo(cam.position) < f;
    },
    mat,
  };
}
/** one drawable piece of a model, with its transforms applied */
export interface Piece {
  geometry: THREE.BufferGeometry;
  material?: THREE.Material;
  name?: string;
  leaf?: boolean;
  depth?: THREE.Material;
}
export interface Placement {
  x: number;
  y: number;
  z: number;
  r: number;
  s: number;
  sy?: number;
  tx?: number;
  tz?: number;
}
export function instanced(scene: THREE.Scene, src: Piece[], list: Placement[], mats: (p: Piece) => THREE.Material, cell = 45) {
  // grouped into cells so off-screen groves are culled
  const out: THREE.InstancedMesh[] = [];
  const cells: Record<string, Placement[]> = {};
  for (const t of list) (cells[Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell)] ||= []).push(t);
  const M = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  for (const L of Object.values(cells))
    for (const s of src) {
      const im = new THREE.InstancedMesh(s.geometry, mats(s), L.length);
      L.forEach((t, i) => {
        e.set(t.tx ?? 0, t.r, t.tz ?? 0);
        M.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromEuler(e), new THREE.Vector3(t.s, t.sy ?? t.s, t.s));
        im.setMatrixAt(i, M);
      });
      im.castShadow = im.receiveShadow = true;
      if (s.leaf) im.customDepthMaterial = s.depth;
      im.computeBoundingSphere();
      scene.add(im);
      out.push(im);
    }
  return out;
}
export function flat(root: THREE.Object3D) {
  const out: Required<Pick<Piece, 'geometry' | 'material' | 'name'>>[] = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const n = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (n.isMesh) {
      const g = n.geometry.clone();
      for (const k in g.attributes) {
        const a = g.attributes[k];
        if ('isInterleavedBufferAttribute' in a || !(a.array instanceof Float32Array)) {
          const f = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
          g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
        }
      }
      g.applyMatrix4(n.matrixWorld);
      out.push({ geometry: g, material: n.material, name: n.name });
    }
  });
  return out;
}
/** Trees of one kind for the light version: full ones close by, thin ones beyond, and none behind the camera. */
class Grove {
  private near: THREE.InstancedMesh[];
  private far: THREE.InstancedMesh[];
  private at: { m: THREE.Matrix4; s: THREE.Sphere }[];
  private view = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  constructor(scene: THREE.Scene, near: Piece[], far: Piece[], list: Placement[], mats: (p: Piece) => THREE.Material) {
    this.at = list.map((t) => ({
      m: new THREE.Matrix4().makeRotationY(t.r).scale(new THREE.Vector3(t.s, t.s, t.s)).setPosition(t.x, t.y, t.z),
      s: new THREE.Sphere(new THREE.Vector3(t.x, t.y + 2.2 * t.s, t.z), 3.8 * t.s),
    }));
    const mk = (src: Piece[], shadow: boolean) => {
      const where = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16).setUsage(THREE.DynamicDrawUsage);
      return src.map((p) => {
        const m = new THREE.InstancedMesh(p.geometry, mats(p), list.length);
        m.instanceMatrix = where as typeof m.instanceMatrix; // trunk, limbs and leaves stand in the same places
        m.count = 0;
        m.frustumCulled = false;
        m.receiveShadow = true;
        m.castShadow = shadow;
        if (p.leaf) m.customDepthMaterial = p.depth;
        scene.add(m);
        return m;
      });
    };
    this.near = mk(near, true);
    this.far = mk(far, false);
  }
  update(cam: THREE.Camera) {
    cam.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let a = 0,
      b = 0;
    for (const t of this.at)
      if (t.s.center.distanceToSquared(cam.position) < 27 * 27) this.near[0].setMatrixAt(a++, t.m);
      else if (this.view.intersectsSphere(t.s)) this.far[0].setMatrixAt(b++, t.m);
    for (const m of this.near) m.count = a;
    for (const m of this.far) m.count = b;
    this.near[0].instanceMatrix.needsUpdate = this.far[0].instanceMatrix.needsUpdate = true;
  }
}
export function buildTrees(scene: THREE.Scene, props: Record<string, THREE.Object3D>) {
  const R = rng(5),
    leafM = foliageMaterial('tree', [1.12, 1.24, 1.02]),
    dep = foliageDepth();
  const load = (k: string) => {
    const parts: Piece[] = flat(props[k]);
    for (const p of parts) {
      if (p.name!.startsWith('leaves') || p.material!.name === 'leaves') {
        p.leaf = true;
        p.depth = dep;
        const u = p.geometry.attributes.uv;
        for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i) * 0.5);
      }
    }
    return parts;
  };
  const kinds = ['olive1', 'olive2'].map(load);
  const trees: Placement[][] = [[], []],
    put = (x: number, z: number, s: number) => {
      const y = ground(x, z);
      trees[R() < 0.5 ? 0 : 1].push({ x, y: y - 0.12, z, r: R() * 6.28, s: s * (0.9 + R() * 0.3) });
      addCircle(x, z, 0.42 * s);
    };
  const hand = [
    [9.5, 139],
    [-6.5, 133],
    [13, 122],
    [-20, 113],
    [-4.6, 97],
    [-21, 92],
    [-14, 77.5],
    [3.5, 78.5],
    [-1, 60],
    [13.5, 53],
    [6.5, 40],
    [21, 40],
    [20, 29],
    [2.5, 24],
    [14.5, 13],
    [-3, 10.5],
    [5, 1],
    [-12, 1.5],
    [18, -96],
    [41, -97.5],
  ];
  for (const [x, z] of hand) put(x, z, 1.05);
  for (let i = 0; i < 900 && trees[0].length + trees[1].length < 105; i++) {
    const z = -96 + R() * 260,
      p = pathAt(z),
      sd = R() < 0.5 ? -1 : 1,
      x = p[0] + sd * (8 + Math.pow(R(), 1.4) * 52),
      d = pathDist(x, z);
    if (
      d < 6.5 ||
      (inTown(x, z) && Math.abs(x - p[0]) < 32) ||
      nearGrotto(x, z) < 21 ||
      Math.abs(z - streamZ(x)) < 5 ||
      slope(x, z) > 0.7 ||
      Math.hypot(x - CAMP[0], z - CAMP[1]) < 12
    )
      continue;
    if ([...trees[0], ...trees[1]].some((t) => Math.hypot(t.x - x, t.z - z) < 5.2)) continue;
    put(x, z, 0.95 + R() * 0.3);
  }
  const mats = (s: Piece) =>
    s.leaf ? leafM : (s.material!.userData.done || patchProp(new THREE.Mesh(s.geometry, s.material)), s.material!);
  const groves = LIGHT ? kinds.map((k, i) => new Grove(scene, k, load(`olive${i + 1}_far`), trees[i], mats)) : [];
  if (!LIGHT) kinds.forEach((k, i) => instanced(scene, k, trees[i], mats));
  // cypress and date palms, built from cards
  type Card = (
    c: THREE.Vector3,
    u: THREE.Vector3,
    v: THREE.Vector3,
    n: THREE.Vector3,
    tile: number,
    w: number,
    h: number,
    ao: number,
    ph: number,
  ) => void;
  const cards = (fn: (card: Card) => void) => {
    const P: number[] = [],
      U: number[] = [],
      N: number[] = [],
      C: number[] = [],
      I: number[] = [];
    fn((c, u, v, n, tile, w, h, ao, ph) => {
      const b = P.length / 3,
        tx = tile % 4,
        ty = Math.floor(tile / 4);
      for (const [a, d] of [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1],
      ]) {
        P.push(c.x + u.x * a * w + v.x * d * h, c.y + u.y * a * w + v.y * d * h, c.z + u.z * a * w + v.z * d * h);
        U.push((tx + 0.01 + (a + 0.5) * 0.98) / 4, 1 - (ty + 1 - 0.005 - d * 0.985) / 4);
        N.push(n.x, n.y, n.z);
        C.push(ao * (0.6 + 0.4 * d), ph, 1, 1);
      }
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
    g.setIndex(I);
    return g;
  };
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const cyp = cards((q) => {
    for (let i = 0; i < (LIGHT ? 80 : 230); i++) {
      const t = Math.pow(R(), 0.85),
        y = 0.35 + t * 6.4,
        r = 0.62 * Math.pow(Math.sin(Math.min(1, t * 1.02 + 0.06) * Math.PI), 0.55) * (1 - t * 0.55),
        a = R() * 6.28,
        n = V(Math.cos(a), 0.25, Math.sin(a)).normalize();
      q(
        V(Math.cos(a) * r * 0.55, y - 0.4, Math.sin(a) * r * 0.55),
        V(-Math.sin(a + R() - 0.5), 0, Math.cos(a + R() - 0.5)),
        V(Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18),
        n,
        (R() * 3) | 0,
        LIGHT ? 1.05 : 0.72,
        LIGHT ? 1.4 : 1.15,
        0.5 + 0.5 * R(),
        R(),
      );
    }
  });
  const palm = cards((q) => {
    for (let i = 0; i < 40; i++) {
      const k = i / 40,
        a = i * 2.399,
        tilt = 0.95 - k * 1.75 + (R() - 0.5) * 0.2,
        c = Math.cos(tilt),
        s = Math.sin(tilt),
        h = V(Math.cos(a), 0, Math.sin(a)),
        roll = (R() - 0.5) * 0.9,
        side = V(-Math.sin(a), 0, Math.cos(a)),
        o = h
          .clone()
          .multiplyScalar(c)
          .add(V(0, s, 0)),
        up = h
          .clone()
          .multiplyScalar(-s)
          .add(V(0, c, 0))
          .multiplyScalar(Math.cos(roll))
          .addScaledVector(side, Math.sin(roll)),
        L = 3.3 - Math.abs(k - 0.45) * 1.1;
      q(
        V(0, 6.15 - k * 0.25, 0)
          .addScaledVector(o, L / 2)
          .addScaledVector(up, -0.57 * L),
        o,
        up,
        V(0, 0.9, 0).addScaledVector(h, 0.5).addScaledVector(side, 0.25).normalize(),
        T.palm,
        L,
        L,
        0.75 + 0.25 * (1 - k),
        k,
      );
    }
  });
  const trunk = new THREE.CylinderGeometry(0.13, 0.2, 6.2, 9, 14);
  {
    const a = trunk.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const y = a.getY(i),
        k = 1 + ((0.1 * (((y * 3.1) % 1) + 1)) % 1);
      a.setX(i, a.getX(i) * k + Math.sin((y + 3) * 0.3) * 0.15);
      a.setZ(i, a.getZ(i) * k);
      a.setY(i, y + 3.1);
    }
    trunk.computeVertexNormals();
    const n = a.count;
    trunk.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.75), 3));
    trunk.setAttribute(
      'aLay',
      new THREE.BufferAttribute(
        new Float32Array(n * 2).map((_, i) => (i % 2 ? 0.8 : 14)),
        2,
      ),
    );
    trunk.setAttribute('aUvm', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  }
  const cl = [
      [-11.5, -9.5],
      [3.2, -9.3],
      [-13.5, -5],
      [16, -41],
      [-13, -60],
      [14.5, -90],
      [46, -99],
      [15.5, -101],
      [-24, -24],
      [24, -58],
      [-16, 22],
      [24, 8],
    ].map(([x, z]) => ({ x, z, y: ground(x, z) - 0.1, r: R() * 6, s: 0.85 + R() * 0.4 })),
    pl = [
      [-9.8, -45],
      [11.5, -45.5],
      [-6, -62],
      [9.5, -8.8],
      [-15.6, 66],
      [6.8, 73.5],
      [19.5, -71.5],
      [36.5, -93],
    ].map(([x, z]) => ({ x, z, y: ground(x, z) - 0.1, r: R() * 6, s: 0.8 + R() * 0.35 }));
  for (const t of cl) addCircle(t.x, t.z, 0.5);
  for (const t of pl) addCircle(t.x, t.z, 0.3);
  instanced(
    scene,
    [{ geometry: cyp, leaf: true, depth: dep }],
    cl,
    () => (scene.userData.cypM ||= foliageMaterial('tree', [0.34, 0.46, 0.36])),
  );
  instanced(scene, [{ geometry: palm, leaf: true, depth: dep }, { geometry: trunk }], pl, (s) =>
    s.leaf ? (scene.userData.palmM ||= foliageMaterial('tree', [0.95, 1.05, 0.7])) : (scene.userData.bm ||= buildMaterial()),
  );
  return {
    update(cam: THREE.Camera) {
      for (const g of groves) g.update(cam);
    },
  };
}
