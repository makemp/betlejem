// Packs the people of Ultra for the game.   node pack.mjs IN OUT [name...]   (make.sh does it)
// Every mesh gets lists of triangles for nearby, further and far away, one after the other; where each begins is kept in extras.parts.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';
const [IN, OUT, ...only] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
/** hair is thinned by leaving out locks; they come in a random order after the ones that lie on the skin */
const LOCKS = { hair: [1, 0.5, 0.2], beard: [1, 0.5, 0.2], brows: [1, 0.4, 0] },
  CLOTH = { robe: [0.32, 0.07], cape: [0.32, 0.07], veil: [0.32, 0.08], skin: [0.35, 0.06], sandals: [0.3, 0.06], belt: [0.3, 0.06], band: [0.3, 0.08], turban: [0.3, 0.06], crown: [0.25, 0.05], jewel: [0.4, 0.1], wraps: [0.4, 0.1] },
  NEARBY = { teeth: [1, 0, 0], lashes: [1, 0.5, 0], eyes: [1, 1, 0] };
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(IN).filter((f) => f.endsWith('.glb') && (!only.length || only.includes(f.slice(0, -4))))) {
  const d = await io.read(`${IN}/${f}`), say = [], mats = d.getRoot().listScenes()[0].getExtras().mats ?? {};
  for (const m of d.getRoot().listMeshes()) {
    const p = m.listPrimitives()[0], n = m.getName(), I = Uint32Array.from(p.getIndices().getArray());
    let lists;
    if (LOCKS[n]) { const on = mats[n] ?? 0; lists = LOCKS[n].map((k) => [0, Math.floor((on + (I.length / 3 - on) * k)) * 3]); lists.push([0, Math.floor(on + (I.length / 3 - on) * (n === 'brows' ? 0 : 0.05)) * 3]); }
    else {
      const [remap] = MeshoptEncoder.reorderMesh(I, true, false), move = (a) => { const s = a.getElementSize(), from = a.getArray(), to = from.slice(); for (let i = 0; i < remap.length; i++) for (let k = 0; k < s; k++) to[remap[i] * s + k] = from[i * s + k]; a.setArray(to); };
      for (const a of p.listAttributes()) move(a); for (const t of p.listTargets()) for (const a of t.listAttributes()) move(a);
      const P = new Float32Array(p.getAttribute('POSITION').getArray()), all = [I];
      if (CLOTH[n]) for (const k of CLOTH[n]) all.push(MeshoptSimplifier.simplify(I, P, 3, Math.floor((I.length * k) / 3) * 3, k > 0.2 ? 0.02 : 0.15, n === 'skin' ? ['LockBorder'] : [])[0]);
      const k = NEARBY[n]; let o = 0; lists = all.map((l) => { const r = [o, l.length]; o += l.length; return r; }); if (k) lists = k.map((q) => [0, Math.floor((I.length * q) / 3) * 3]); else while (lists.length < 3) lists.push(lists.at(-1));
      const J = new Uint32Array(o); o = 0; for (const l of all) { J.set(l, o); o += l.length; } p.getIndices().setArray(J);
    }
    if (LOCKS[n]) p.getIndices().setArray(I);
    m.setExtras({ ...m.getExtras(), parts: lists }); say.push(`${n} ${lists.map((l) => l[1] / 3).join('/')}`);
  }
  await d.transform(dedup(), quantize({ quantizationVolume: 'scene', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeWeight: 8 }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(`${OUT}/${f}`, d); console.log(f, Math.round(fs.statSync(`${OUT}/${f}`).size / 1024), 'KB', say.join(', '));
}
