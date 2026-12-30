// People far away do not need every triangle, and their shadows never do. Each character's list of triangles gets two shorter
// lists appended, and every time one is drawn the part that suits its size on the screen is chosen.
import * as THREE from 'three';
// @ts-expect-error three brings this along without a description
import { MeshoptSimplifier as Simplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

type Range = [start: number, count: number];
interface Slim {
  first: THREE.BufferAttribute;
  all: THREE.BufferAttribute;
  parts: Range[];
}
const made = new WeakMap<THREE.BufferGeometry, Slim>();

function slim(g: THREE.BufferGeometry): Slim | null {
  const old = made.get(g);
  if (old) return old;
  const first = g.index,
    at = g.attributes.position;
  if (!first || first.count < 6000) return null;
  const P = new Float32Array(at.count * 3),
    I = Uint32Array.from(first.array as ArrayLike<number>);
  for (let i = 0; i < at.count; i++) P.set([at.getX(i), at.getY(i), at.getZ(i)], i * 3);
  const lists = [I];
  for (const k of [0.3, 0.08])
    lists.push(Simplifier.simplify(I, P, 3, Math.floor((I.length * k) / 3) * 3, 0.02, ['LockBorder'])[0]);
  const Kind = first.array.constructor as Uint16ArrayConstructor,
    n = lists.reduce((s, l) => s + l.length, 0),
    all = new Kind(n),
    parts: Range[] = [];
  let o = 0;
  for (const l of lists) {
    all.set(l, o);
    parts.push([o, l.length]);
    o += l.length;
  }
  const s = { first, all: new THREE.BufferAttribute(all, 1), parts };
  made.set(g, s);
  return s;
}
const at = new THREE.Vector3();

/** Prepares one character's mesh; what comes back undoes it. */
export function thin(m: THREE.SkinnedMesh, eye: THREE.Vector3): (() => void) | null {
  const g = m.geometry,
    s = slim(g);
  if (!s) return null;
  if (g.index !== s.all) g.setIndex(s.all);
  const pick = (i: number) => g.setDrawRange(...s.parts[i]),
    far = () => at.setFromMatrixPosition(m.matrixWorld).distanceTo(eye);
  m.onBeforeRender = () => {
    const d = far();
    pick(d < 9 ? 0 : d < 26 ? 1 : 2);
  };
  m.onBeforeShadow = () => pick(far() < 6 ? 1 : 2);
  return () => {
    m.onBeforeRender = m.onBeforeShadow = () => {};
    if (g.index !== s.first) g.setIndex(s.first);
    g.setDrawRange(0, Infinity);
  };
}
/**
 * Walls and rocks throw the same shadow with a quarter of their triangles: nothing is moved by more than a centimetre. This
 * matters most for firelight, whose shadows are drawn six times over.
 */
export function lean(m: THREE.Mesh): (() => void) | null {
  const g = m.geometry,
    first = g.index;
  if (!first || first.count < 18000 || Array.isArray(m.material) || g.groups.length > 1) return null;
  let s = made.get(g);
  if (!s) {
    const at = g.attributes.position,
      P = new Float32Array(at.count * 3),
      I = Uint32Array.from(first.array as ArrayLike<number>);
    for (let i = 0; i < at.count; i++) P.set([at.getX(i), at.getY(i), at.getZ(i)], i * 3);
    const big = m.getWorldScale(new THREE.Vector3()).x || 1,
      few = Simplifier.simplify(I, P, 3, Math.floor(I.length * 0.08) * 3, 0.01 / big, ['ErrorAbsolute'])[0] as Uint32Array,
      all = new (first.array.constructor as Uint32ArrayConstructor)(I.length + few.length);
    all.set(I);
    all.set(few, I.length);
    s = {
      first,
      all: new THREE.BufferAttribute(all, 1),
      parts: [
        [0, I.length],
        [I.length, few.length],
      ],
    };
    made.set(g, s);
  }
  const { all, parts } = s,
    start = s.first,
    was = m.onBeforeRender;
  if (g.index !== all) g.setIndex(all);
  g.setDrawRange(...parts[0]);
  m.onBeforeRender = (...a) => {
    g.setDrawRange(...parts[0]);
    was.apply(m, a);
  };
  m.onBeforeShadow = () => g.setDrawRange(...parts[1]);
  return () => {
    m.onBeforeRender = was;
    m.onBeforeShadow = () => {};
    if (g.index !== start) g.setIndex(start);
    g.setDrawRange(0, Infinity);
  };
}
export const ready = Simplifier.ready as Promise<void>;
