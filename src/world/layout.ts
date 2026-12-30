// The lie of the land: the path from the shepherds' field to the manger, and the height of everything.
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const H2 = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x: number, y: number) {
  const X = Math.floor(x),
    Y = Math.floor(y);
  let u = x - X,
    v = y - Y;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return lerp(lerp(H2(X, Y), H2(X + 1, Y), u), lerp(H2(X, Y + 1), H2(X + 1, Y + 1), u), v) * 2 - 1;
}
export function fbm(x: number, y: number, o = 4) {
  let a = 0.5,
    s = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 - 9.7;
    a *= 0.5;
  }
  return s;
}

const KEYS = [
  [6, 152, 7.2],
  [1, 130, 7.6],
  [-13, 106, 5.4],
  [-12, 86, 2.9],
  [-4, 70, 2.3],
  [6, 54, 3.8],
  [14, 36, 7.2],
  [7, 16, 10],
  [-3, -2, 12],
  [-4, -14, 12.6],
  [-3, -32, 13.1],
  [3, -50, 13.6],
  [11, -66, 13.6],
  [23, -82, 13.1],
  [30, -100, 12.6],
  [30, -119, 12.5],
];
const cr = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
export const PATH: number[][] = [];
for (let i = 0; i < KEYS.length - 1; i++) {
  const p = [KEYS[Math.max(i - 1, 0)], KEYS[i], KEYS[i + 1], KEYS[Math.min(i + 2, KEYS.length - 1)]];
  for (let k = 0; k < 20; k++) PATH.push([0, 1, 2].map((q) => cr(p[0][q], p[1][q], p[2][q], p[3][q], k / 20)));
}
PATH.push(KEYS[KEYS.length - 1]);
export function pathAt(z: number) {
  let lo = 0,
    hi = PATH.length - 1;
  if (z >= PATH[0][1]) return PATH[0];
  if (z <= PATH[hi][1]) return PATH[hi];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (PATH[m][1] > z) lo = m;
    else hi = m;
  }
  const t = (PATH[lo][1] - z) / (PATH[lo][1] - PATH[hi][1]);
  return [0, 1, 2].map((q) => lerp(PATH[lo][q], PATH[hi][q], t));
}
export function pathDist(x: number, z: number) {
  let b = 1e9,
    bi = 0;
  for (let i = 0; i < PATH.length; i += 6) {
    const d = (PATH[i][0] - x) ** 2 + (PATH[i][1] - z) ** 2;
    if (d < b) {
      b = d;
      bi = i;
    }
  }
  for (let i = Math.max(0, bi - 6); i <= Math.min(PATH.length - 1, bi + 6); i++) {
    const d = (PATH[i][0] - x) ** 2 + (PATH[i][1] - z) ** 2;
    if (d < b) b = d;
  }
  return Math.sqrt(b);
}

export const CAMP = [2, 146],
  MANGER = [30, -126.4],
  SQUARE = [4, -51],
  GATE = [-4, -13],
  STAR = [30, 118, -178];
export const streamZ = (x: number) => 70 + 7 * Math.sin(x * 0.035 + 0.4) + 2.5 * Math.sin(x * 0.11);
export const WATER = 0.95;
export const BRIDGE = { x: -4, z: streamZ(-4), w: 3.3, l: 9.5, y: 2.55, rot: -0.512 };

function raw(x: number, z: number) {
  const p = pathAt(z),
    dx = x - p[0],
    ad = Math.abs(dx);
  let h = p[2];
  const wild = smooth(5, 34, ad);
  h +=
    wild * (fbm(x * 0.016 + 3.1, z * 0.016, 4) * 9 + fbm(x * 0.06, z * 0.06, 3) * 1.6) +
    fbm(x * 0.11 + 9, z * 0.11, 3) * 0.55 * smooth(1.6, 5, ad);
  h += smooth(38, 120, ad) * (20 + 16 * fbm(x * 0.011 - 5, z * 0.011, 3));
  h += smooth(160, 215, z) * 16 + (ad > 8 ? 0 : 0);
  // terraces below the town
  const terr = smooth(50, 38, z) * smooth(-8, 4, z) * smooth(4, 9, ad) * smooth(46, 30, ad);
  if (terr > 0) {
    const s = 1.5,
      q = h / s,
      f = q - Math.floor(q);
    h = lerp(h, (Math.floor(q) + smooth(0.42, 0.58, f)) * s, terr * 0.9);
  }
  // the town shelf
  const town = smooth(-6, -14, z) * smooth(-92, -80, z) * smooth(46, 34, ad);
  h = lerp(h, p[2] + fbm(x * 0.05, z * 0.05, 2) * 0.25, town);
  // stream bed
  const sd = Math.abs(z - streamZ(x));
  if (sd < 26) {
    const bank = WATER - 0.95 + Math.pow(Math.max(sd - 1.3, 0), 1.35) * 0.36;
    h = Math.min(h, lerp(bank, h, smooth(9, 26, sd)));
    if (sd < 2) h = Math.min(h, WATER - 0.55 - 0.3 * (1 - sd / 2));
  }
  // a causeway up to either end of the bridge
  if (sd < 16) h = Math.max(h, lerp(h, 2.27, smooth(3.6, 2, ad * 0.87) * smooth(2.5, 3.9, sd) * smooth(16, 9, sd)));
  // the grotto: a flat apron ringed by cliffs, with a notch for the stable
  if (z < -90) {
    const ex = (x - 30) / 15.5,
      ez = (z + 111) / 15.5,
      e = Math.hypot(ex, ez),
      north = smooth(-101, -114, z),
      notch = Math.max(Math.abs(x - 30) - 5.4, -132.6 - z);
    const flat = Math.min((e - 1) * 15 + noise(x * 0.13, z * 0.13) * 3.2 + noise(x * 0.37, z * 0.37) * 1.1, notch);
    let c = 12.5 + smooth(0.2, 5.5 + 1.6 * noise(x * 0.2, z * 0.2), flat) * (10.5 + 7 * fbm(x * 0.07, z * 0.07, 3)) * north;
    if (flat < 0) c = 12.5;
    h = lerp(
      h,
      Math.max(c, lerp(h, c, smooth(24, 14, Math.hypot(x - 30, z + 108)))),
      smooth(-90, -101, z) * smooth(60, 34, Math.abs(x - 30)),
    );
    if (flat < 0) h = lerp(h, 12.5, smooth(-92, -100, z));
  }
  return h;
}
const X0 = -170,
  Z0 = -230,
  NX = 401,
  NZ = 481; // 1 m grid used for gameplay and placement
const HF = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) HF[j * NX + i] = raw(X0 + i, Z0 + j);
{
  // soften the track itself a little so feet sit well
  const c = HF.slice();
  for (let j = 1; j < NZ - 1; j++)
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i,
        z = Z0 + j,
        x = X0 + i;
      if (z < 156 && z > -120 && Math.abs(x - pathAt(z)[0]) < 5)
        HF[k] = (c[k] * 2 + c[k - 1] + c[k + 1] + c[k - NX] + c[k + NX]) / 6;
    }
}
export function ground(x: number, z: number) {
  const fx = clamp(x - X0, 0, NX - 1.001),
    fz = clamp(z - Z0, 0, NZ - 1.001),
    i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * NX + i;
  return lerp(lerp(HF[k], HF[k + 1], u), lerp(HF[k + NX], HF[k + NX + 1], u), v);
}
export const farHeight = (x: number, z: number) => raw(x, z);
export function slope(x: number, z: number) {
  return Math.hypot(ground(x + 0.8, z) - ground(x - 0.8, z), ground(x, z + 0.8) - ground(x, z - 0.8)) / 1.6;
}
// where feet stand: the terrain, or the deck of the bridge
export function walkHeight(x: number, z: number) {
  const dx = x - BRIDGE.x,
    dz = z - BRIDGE.z,
    c = Math.cos(BRIDGE.rot),
    s = Math.sin(BRIDGE.rot),
    lx = dx * c - dz * s,
    lz = dx * s + dz * c;
  let h = ground(x, z);
  if (Math.abs(lx) < BRIDGE.w / 2 && Math.abs(lz) < BRIDGE.l / 2) h = Math.max(h, bridgeDeck(lz));
  return h;
}
export const bridgeDeck = (lz: number) => BRIDGE.y + 0.42 * Math.cos((clamp(lz / (BRIDGE.l / 2), -1, 1) * Math.PI) / 2) - 0.28;
export const inTown = (x: number, z: number) => z < -8 && z > -86 && Math.abs(x - pathAt(z)[0]) < 34;
export const nearGrotto = (x: number, z: number) => Math.hypot(x - 30, z + 113);

// ---- colliders: circles and oriented boxes on the ground plane
export interface Collider {
  x: number;
  z: number;
  r: number;
  tag?: string;
  off?: boolean;
  box: boolean;
  hw: number;
  hd: number;
  c: number;
  s: number;
  h: number;
  y0?: number;
}
export const colliders: Collider[] = [];
export const addCircle = (x: number, z: number, r: number, tag?: string) => {
  const c: Collider = { x, z, r, tag, box: false, hw: r, hd: r, c: 1, s: 0, h: 0 };
  colliders.push(c);
  return c;
};
export const addBox = (x: number, z: number, hw: number, hd: number, rot: number, h = 5, tag?: string) => {
  const c: Collider = { x, z, hw, hd, c: Math.cos(rot), s: Math.sin(rot), h, box: true, r: Math.hypot(hw, hd), tag };
  colliders.push(c);
  return c;
};
export function collide(p: { x: number; z: number }, rad: number) {
  for (const c of colliders) {
    if (c.off) continue;
    const dx = p.x - c.x,
      dz = p.z - c.z,
      R = c.r + rad;
    if (dx * dx + dz * dz > R * R) continue;
    if (!c.box) {
      const d = Math.hypot(dx, dz) || 1e-4;
      p.x = c.x + (dx / d) * R;
      p.z = c.z + (dz / d) * R;
      continue;
    }
    const lx = dx * c.c - dz * c.s,
      lz = dx * c.s + dz * c.c,
      px = c.hw + rad - Math.abs(lx),
      pz = c.hd + rad - Math.abs(lz);
    if (px <= 0 || pz <= 0) continue;
    let ox = 0,
      oz = 0;
    if (px < pz) ox = Math.sign(lx || 1) * px;
    else oz = Math.sign(lz || 1) * pz;
    p.x += ox * c.c + oz * c.s;
    p.z += -ox * c.s + oz * c.c;
  }
}
export function rayBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  // first obstruction between two points, as a 0..1 fraction
  const n = Math.ceil(Math.hypot(bx - ax, bz - az, by - ay) / 0.16);
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      x = lerp(ax, bx, t),
      y = lerp(ay, by, t),
      z = lerp(az, bz, t);
    if (y < ground(x, z) + 0.25) return (i - 1) / n;
    for (const c of colliders) {
      if (!c.box || c.off || c.h < 1.8) continue;
      const dx = x - c.x,
        dz = z - c.z;
      if (dx * dx + dz * dz > (c.r + 0.3) ** 2) continue;
      const lx = dx * c.c - dz * c.s,
        lz = dx * c.s + dz * c.c;
      if (Math.abs(lx) < c.hw + 0.2 && Math.abs(lz) < c.hd + 0.2 && y < (c.y0 ?? ground(c.x, c.z)) + c.h) return (i - 1) / n;
    }
  }
  return 1;
}
