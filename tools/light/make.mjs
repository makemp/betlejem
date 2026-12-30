// Makes public/assets/light: the same people, animals, rocks and cloth for tablets and phones, with about a tenth of the
// triangles and a quarter to a sixteenth of the pixels. Reads only public/assets.
//   cd tools/light && npm install && npm run build            everything
//   node make.mjs chars mary joseph                           some of it (chars, props or images)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/assets'),
  OUT = path.join(IN, 'light');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [what, ...only] = process.argv.slice(2);
const pool = async (items, n, fn) => {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
};
const size = (f) => fs.statSync(f).size / 1024;
const tris = (p) => p.getIndices().getCount() / 3;

// ---- fewer triangles
/** edge collapse that minds the normals, the texture seams and (red, green of the vertex colours) the shading and the trim; `pick` limits it to some triangles, the rest stays */
function collapse(prim, target, { pick, normals = 0.6, error = 1, trim = 0 } = {}) {
  const all = prim.getIndices().getArray(),
    P = Float32Array.from(prim.getAttribute('POSITION').getArray()),
    N = Float32Array.from(prim.getAttribute('NORMAL').getArray()),
    I = [], rest = [];
  for (let i = 0; i < all.length; i += 3) (!pick || pick(all[i], all[i + 1], all[i + 2]) ? I : rest).push(all[i], all[i + 1], all[i + 2]);
  let out = Uint32Array.from(I);
  if (target * 3 < I.length)
{
    const col = prim.getAttribute('COLOR_0'), n = N.length / 3, w = col ? [normals, normals, normals, 0.3, trim] : [normals, normals, normals], A = new Float32Array(n * w.length), c = [];
    for (let i = 0; i < n; i++) { A.set(N.subarray(i * 3, i * 3 + 3), i * w.length); if (col) { col.getElement(i, c); A[i * w.length + 3] = c[0]; A[i * w.length + 4] = c[1]; } }
    out = MeshoptSimplifier.simplifyWithAttributes(out, P, 3, A, w.length, w, null, Math.floor(target) * 3, error, pick ? ['LockBorder'] : [])[0];
  }
  prim.getIndices().setArray(new Uint32Array([...out, ...rest]));
}
/** Hair, beards and leaves are loose cards. Keep some of them, wider, and with fewer bends along their length. */
function thin(prim, keep, widen, bends) {
  const I = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'),
    n = pos.getCount(), up = Int32Array.from({ length: n }, (_, i) => i),
    find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < I.length; i += 3) { up[find(I[i])] = find(I[i + 1]); up[find(I[i + 1])] = find(I[i + 2]); }
  const cards = new Map();
  for (const v of new Set(I)) { const r = find(v); if (!cards.has(r)) cards.set(r, []); cards.get(r).push(v); }
  const P = [], V = [0, 0], out = [], old = I;
  let seen = 0, kept = 0;
  const quads = !bends;
  const byCard = new Map();
  for (let i = 0; i < old.length; i += 3) { const r = find(old[i]); if (!byCard.has(r)) byCard.set(r, []); byCard.get(r).push(old[i], old[i + 1], old[i + 2]); }
  for (const [r, vs] of cards) {
    seen++;
    if (kept >= seen * keep) continue;
    kept++;
    if (quads) {   // a leaf card: grow it about its middle
      const q = vs.map((v) => pos.getElement(v, [])), c = [0, 1, 2].map((k) => q.reduce((s, x) => s + x[k], 0) / q.length);
      vs.forEach((v, i) => pos.setElement(v, q[i].map((x, k) => c[k] + (x - c[k]) * widen)));
      out.push(...byCard.get(r));
      continue;
    }
    const rung = new Map();   // a strand: pairs of points at the same distance from the root
    for (const v of vs) { uv.getElement(v, V); const k = V[1].toFixed(3); if (!rung.has(k)) rung.set(k, []); rung.get(k).push([V[0], v]); }
    const R = [...rung.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a[0] - b[0]).map((x) => x[1])).filter((l) => l.length === 2);
    if (R.length < 2) continue;
    const at = [...new Set(Array.from({ length: bends + 1 }, (_, i) => Math.round((i / bends) * (R.length - 1))))].map((i) => R[i]);
    for (const [a, b] of at) {
      const A = pos.getElement(a, []), B = pos.getElement(b, []);
      pos.setElement(a, A.map((x, k) => (x + B[k]) / 2 + ((x - B[k]) / 2) * widen));
      pos.setElement(b, B.map((x, k) => (x + A[k]) / 2 + ((x - A[k]) / 2) * widen));
    }
    // keep facing the way the card faced before: that decides which side catches the light
    const side = (a, b, c) => { const [p, q, r] = [a, b, c].map((v) => uv.getElement(v, [])); return Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])); },
      same = side(...byCard.get(r).slice(0, 3)) === side(at[0][0], at[0][1], at[1][0]);
    for (let i = 0; i + 1 < at.length; i++)
      for (const [a, b, c] of [[at[i][0], at[i][1], at[i + 1][0]], [at[i + 1][0], at[i][1], at[i + 1][1]]]) out.push(...(same ? [a, b, c] : [a, c, b]));
  }
  prim.getIndices().setArray(Uint32Array.from(out));
}

// ---- people
const PEOPLE = {
  robe: 2300, cape: 1100, veil: 1000, belt: 120, sandals: 380, crown: 700, jewel: 60, band: 420, turban: 700, boots: 400, wraps: 300, hair: 1300, lashes: 200,
};
const LARGE = { angel_open: { robe: 2600 }, angel_pray: { robe: 2300 }, baby: { robe: 1500, skin: [2200, 500] }, angel_host: { robe: 520, skin: [260, 120], hair: 260, belt: 24 }, mary: { robe: 2400, cape: 1300, veil: 1300 },
  shepherd: { robe: 3400, cape: 2600, veil: 1300 } };   // always in the middle of the picture
async function person(name, as = name) {
  const f = `${IN}/chars/${name}.glb`, doc = await io.read(f), T = { ...PEOPLE, ...LARGE[as] };
  await doc.transform(dequantize());
  const look = doc.getRoot().getDefaultScene().getExtras().look ?? {};
  let before = 0, after = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const part = mesh.getName().replace(/_\d+$/, ''), joints = node.getSkin()?.listJoints().map((j) => j.getName());
    for (const p of mesh.listPrimitives()) {
      before += tris(p);
      if (part === 'beard') thin(p, 0.3, 1.8, 2);
      else if (part === 'fringe') name === 'mary' ? thin(p, 0.62, 1.4, 6) : thin(p, 0.42, 1.6, 2);
      else if (part === 'skin') {   // most of what is left goes to the face
        const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), a = [], b = [],
          head = Array.from({ length: J.getCount() }, (_, v) => { J.getElement(v, a); W.getElement(v, b); const k = b.indexOf(Math.max(...b)); return /head|neck/.test(joints[a[k]]); }),
          face = (x, y, z) => head[x] && head[y] && head[z], [hd, bd] = T.skin ?? [2900, 1100];
        collapse(p, hd, { pick: face }); collapse(p, bd, { pick: (x, y, z) => !face(x, y, z) });
      } else if (T[part]) collapse(p, T[part], { normals: 0.35, trim: look[part]?.trim ? 6 : 0 });
      compactPrimitive(p);
      after += tris(p);
    }
  }
  await doc.transform(prune({ keepAttributes: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 13 }));
  const o = `${OUT}/chars/${as}.glb`;
  await io.write(o, doc);
  console.log(as.padEnd(16), String(before).padStart(6), '->', String(after).padStart(6), 'triangles', Math.round(size(f)), '->', Math.round(size(o)), 'KB');
}

// ---- things: how many triangles, how many pixels
const THINGS = {
  camel: [2600, 512], ox: [2600, 512], donkey: [2200, 512], sheep: [800, 512], lamb: [1000, 256],
  namaqualand_cliff_01: [2600, 512], namaqualand_cliff_02: [3600, 512], rock_face_02: [1500, 512],
  namaqualand_boulder_02: [420, 512], namaqualand_boulder_03: [420, 512], namaqualand_boulder_05: [260, 256], namaqualand_stones_01: [300, 256],
  dead_tree_trunk_02: [700, 256], dry_branches_medium_01: [450, 256], stone_fire_pit: [900, 256], treasure_chest: [1600, 256],
  brass_goblets: [1200, 128], brass_vase_02: [800, 128], brass_pot_01: [700, 128], brass_diya_lantern: [900, 128], wooden_lantern_01: [420, 128],
};
const METAL = /brass|treasure|lantern/;
async function thing(name) {
  const f = `${IN}/props/${name}.glb`;
  for (const far of name.startsWith('olive') ? [false, true] : [false]) {
    const doc = await io.read(f), root = doc.getRoot(), [want, px] = THINGS[name] ?? [420, 256];
    await doc.transform(dequantize());
    const prims = root.listMeshes().flatMap((m) => m.listPrimitives().map((p) => [m, p])), total = prims.reduce((s, [, p]) => s + tris(p), 0);
    let after = 0;
    for (const [m, p] of prims) {
      if (name.startsWith('olive')) m.getName() === 'leaves' ? (far ? thin(p, 0.13, 2.5) : thin(p, 0.42, 1.5)) : collapse(p, far ? 45 : 380);
      else collapse(p, Math.max(24, (tris(p) / total) * want));
      compactPrimitive(p);
      after += tris(p);
    }
    for (const m of root.listMaterials()) {
      m.setExtension('KHR_materials_specular', null).setExtension('KHR_materials_ior', null).setOcclusionTexture(null);
      if (!METAL.test(name)) m.setMetallicRoughnessTexture(null).setRoughnessFactor(0.92).setMetallicFactor(0);
      if (far) m.setNormalTexture(null);
    }
    await doc.transform(prune({ keepAttributes: true }), dedup());   // the leaves get their picture later, in the game
    for (const t of root.listTextures())
      t.setImage(new Uint8Array(await sharp(t.getImage()).resize(far ? 128 : name.startsWith('olive') ? 256 : px, far ? 128 : name.startsWith('olive') ? 256 : px, { fit: 'fill' }).webp({ quality: 84 }).toBuffer())).setMimeType('image/webp');
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8 }));
    const o = `${OUT}/props/${name}${far ? '_far' : ''}.glb`;
    await io.write(o, doc);
    console.log((name + (far ? ' far' : '')).padEnd(26), String(total).padStart(6), '->', String(after).padStart(6), 'triangles', Math.round(size(f)), '->', Math.round(size(o)), 'KB');
  }
}

// ---- pictures
const PX = (f) => (f === 'foliage.webp' ? 1024 : f.startsWith('tex/') ? 512 : /brow|eye|lash/.test(f) ? 256 : /hair/.test(f) ? 512 : 1024);
async function image(f) {
  const n = PX(f), s = sharp(`${IN}/${f}`).resize(n, n, { kernel: 'lanczos3' });
  await s.webp({ quality: /_nor/.test(f) ? 86 : 80, alphaQuality: 90 }).toFile(`${OUT}/${f}`);
}

for (const d of ['chars', 'props', 'tex', 'skin']) fs.mkdirSync(`${OUT}/${d}`, { recursive: true });
const list = (d, ext) => fs.readdirSync(`${IN}/${d}`).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).filter((f) => !only.length || only.includes(f));
if (!what || what === 'chars') await pool([...list('chars', '.glb'), ...(only.length ? [] : ['angel_host'])], 4, (n) => (n === 'angel_host' ? person('angel_pray', n) : person(n)));   // the host is the choir far up in the sky
if (!what || what === 'props') await pool(list('props', '.glb'), 4, thing);
if (!what || what === 'images')
  await pool(['foliage.webp', ...['tex', 'skin'].flatMap((d) => list(d, '.webp').map((f) => `${d}/${f}.webp`))], 6, image);
let sum = 0; for (const f of fs.readdirSync(OUT, { recursive: true })) { const s = fs.statSync(`${OUT}/${f}`); if (s.isFile()) sum += s.size; }
console.log('light set:', (sum / 1e6).toFixed(1), 'MB');
