import * as THREE from 'three';
import { patch, ultra, type Shader } from './env.ts';
import type { PartLook } from '../actors/actor.ts';
import { LIGHT } from './device.ts';
import { shiny } from './light.ts';
const BASE = import.meta.env.BASE_URL + 'assets/';
/** pictures and models have a second, lighter set: see tools/light */
export const url = (p: string) => BASE + (LIGHT && /^(chars|props|tex|skin|foliage)/.test(p) ? 'light/' : '') + p;
export const LAYERS = [
  'leafy_grass',
  'withered_grass',
  'rocky_trail',
  'dry_ground_rocks',
  'stone_pathway',
  'rock_face_03',
  'white_sandstone_blocks_02',
  'yellow_stone_wall',
  'rustic_stone_wall_02',
  'plaster_stone_wall_01',
  'clay_plaster',
  'rough_plaster_broken',
  'thatch_roof_angled',
  'weathered_planks',
  'rough_wood',
  'worn_rock_natural_01',
  'dirt_floor',
  'sparse_grass',
];
export const L = Object.fromEntries(
  [
    'grass',
    'dry',
    'trail',
    'rocky',
    'paving',
    'rock',
    'ashlar',
    'stone',
    'rubble',
    'plasterStone',
    'clay',
    'plaster',
    'thatch',
    'planks',
    'wood',
    'limestone',
    'dirt',
    'moss',
  ].map((n, i) => [n, i]),
);
let arrD: THREE.DataArrayTexture, arrN: THREE.DataArrayTexture;
const S = LIGHT ? 512 : 1024;
export async function loadArrays(aniso: number, onStep?: () => void) {
  const n = LAYERS.length,
    D = new Uint8Array(S * S * 4 * n),
    N = new Uint8Array(S * S * 4 * n);
  const px = async (f: string) => {
    const b = await createImageBitmap(await (await fetch(url('tex/' + f))).blob(), { colorSpaceConversion: 'none' });
    const c = new OffscreenCanvas(S, S),
      x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(b, 0, 0, S, S);
    b.close();
    return x.getImageData(0, 0, S, S).data;
  };
  await Promise.all(
    LAYERS.map(async (l, i) => {
      const [d, m, a] = await Promise.all([px(l + '_diff.webp'), px(l + '_nor.webp'), px(l + '_arm.webp')]);
      const o = i * S * S * 4;
      D.set(d, o);
      for (let k = 0; k < S * S * 4; k += 4) {
        N[o + k] = m[k];
        N[o + k + 1] = m[k + 1];
        N[o + k + 2] = a[k + 1];
        N[o + k + 3] = a[k];
      }
      onStep?.();
    }),
  );
  const mk = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d, S, S, n);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    if (LIGHT) t.onUpdate = () => (t.image.data = null!); // it is on the graphics chip now
    return t;
  };
  arrD = mk(D, true);
  arrN = mk(N, false);
}
const ARR = /* glsl */ `
uniform highp sampler2DArray tDiff, tNor; varying vec3 vWp, vWn;
float hh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
struct Sm { vec3 a; vec3 n; float r; float o; };
void addP(inout Sm s, float w, float l, vec2 u, vec2 dx, vec2 dy, int ax){ vec3 a = textureGrad(tDiff,vec3(u,l),dx,dy).rgb; vec4 n = textureGrad(tNor,vec3(u,l),dx,dy); vec2 t = (n.xy*2.-1.)*w; s.a += a*w; s.r += n.b*w; s.o += n.a*w; s.n += ax==0?vec3(0.,t.y,t.x):ax==1?vec3(t.x,0.,-t.y):vec3(t.x,t.y,0.); }
void tri(inout Sm s, float w, float l, float sc, vec3 p, vec3 n){ vec3 b = pow(abs(n),vec3(6.)); b /= b.x+b.y+b.z; vec3 q = p*sc, dx = dFdx(q), dy = dFdy(q);
  if(b.x>.02) addP(s,w*b.x,l,q.zy,dx.zy,dy.zy,0); if(b.y>.02) addP(s,w*b.y,l,q.xz,dx.xz,dy.xz,1); if(b.z>.02) addP(s,w*b.z,l,q.xy,dx.xy,dy.xy,2); }
void flat2(inout Sm s, float w, float l, float sc, vec3 p){ if(w<.012) return; vec2 q = p.xz*sc, q2 = mat2(.8,.6,-.6,.8)*p.xz*sc*.37+.31; float m = smoothstep(.35,.65,vn(p.xz*.23)); addP(s,w*(1.-m*.55),l,q,dFdx(q),dFdy(q),1); addP(s,w*m*.55,l,q2,dFdx(q2),dFdy(q2),1); }
`;
const arrU = (s: Shader) => {
  if (ultra.parts) Object.assign(s.uniforms, ultra.parts.uniforms);
  s.uniforms.tDiff = { value: arrD };
  s.uniforms.tNor = { value: arrN };
};
const VPOS =
  '#include <project_vertex>\n vWp = (modelMatrix*vec4(transformed,1.)).xyz; vWn = normalize(mat3(modelMatrix)*objectNormal);';
const V2N = 'normal = normalize((viewMatrix*vec4(nW,0.)).xyz);';
/** The ground with one sample per layer instead of two and most of its noise left out. */
const GROUND_LIGHT = /* glsl */ `
      vec3 gN = normalize(vWn); float bk = vn(vWp.xz*1.9); float mac = vMac;
      float wR = smoothstep(.32,.62,vSp.z+(bk-.5)*.35), wP = smoothstep(.30,.62,vSp.x+(bk-.5)*.5)*(1.-wR), wT = smoothstep(.35,.6,vSp.y+(bk-.5)*.35)*(1.-wR); wP *= 1.-wT; float wG = max(1.-wR-wP-wT,0.); float lu = smoothstep(.25,.75,vSp.w+(mac-.5)*.9);
      vec2 q0 = vWp.xz, dx = dFdx(q0), dy = dFdy(q0); Sm sm = Sm(vec3(0.),vec3(0.),0.,0.);
      #define LAY(w,l,s) if((w)>.03) addP(sm,w,l,q0*s,dx*s,dy*s,1);
      LAY(wG*lu,${L.moss}.,.30) LAY(wG*(1.-lu),${L.dry}.,.34) LAY(wP,${L.trail}.,.30) LAY(wT,${L.paving}.,.27)
      if(wR>.03){ vec3 an = abs(gN); if(an.y>max(an.x,an.z)*.8){ LAY(wR,${L.rock}.,.17) } else { vec2 q = (an.x>an.z?vWp.zy:vWp.xy)*.17; addP(sm,wR,${L.rock}.,q,dFdx(q),dFdy(q),an.x>an.z?0:2); } }
      vec3 gt = mix(vec3(1.05,.92,.62),vec3(.92,1.12,.58),lu); sm.a *= mix(vec3(1.),gt*1.45,wG); sm.a = mix(sm.a, sm.a*vec3(1.16,1.05,.86), wR+wP*.6+wT*.5); sm.a *= .66+.62*mac;
      float wet = smoothstep(1.9,1.0,vWp.y); sm.a *= 1.-.5*wet; diffuseColor.rgb = sm.a*mix(.45,1.,sm.o); vec3 nW = normalize(gN+sm.n*1.15);`;
export function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  if (LIGHT)
    return patch(
      m,
      (s) => {
        arrU(s);
        const noise = ARR.slice(ARR.indexOf('float hh('), ARR.indexOf('struct Sm'));
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 aSplat; varying vec4 vSp; varying float vMac; varying vec3 vWp, vWn;\n' + noise)
          .replace('#include <project_vertex>', VPOS + ' vSp = aSplat; vMac = vn(vWp.xz*.045)*.6+vn(vWp.xz*.19)*.4;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec4 vSp; varying float vMac;\n' + ARR)
          .replace('#include <map_fragment>', GROUND_LIGHT)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(sm.r,.32,wet*.8),.25,1.);')
          .replace('#include <normal_fragment_maps>', V2N);
      },
      'terrain',
    );
  return patch(
    m,
    (s) => {
      arrU(s);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSplat; varying vec4 vSp; varying vec3 vWp, vWn;')
        .replace('#include <project_vertex>', VPOS + ' vSp = aSplat;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vSp;\n' + (ultra.parts?.arr ?? ARR))
        .replace(
          '#include <map_fragment>',
          ultra.parts?.ground ??
            /* glsl */ `
      vec3 gN = normalize(vWn); float bk = vn(vWp.xz*1.7)*.6+vn(vWp.xz*5.3)*.4; float mac = vn(vWp.xz*.045)*.6+vn(vWp.xz*.19)*.4;
      float wR = smoothstep(.32,.62,vSp.z+(bk-.5)*.35), wP = smoothstep(.30,.62,vSp.x+(bk-.5)*.55)*(1.-wR), wT = smoothstep(.35,.6,vSp.y+(bk-.5)*.4)*(1.-wR); wP *= 1.-wT; float wG = max(1.-wR-wP-wT,0.); float lu = smoothstep(.25,.75,vSp.w+(mac-.5)*.9);
      Sm sm = Sm(vec3(0.),vec3(0.),0.,0.); flat2(sm,wG*lu,${L.moss}.,.30,vWp); flat2(sm,wG*(1.-lu),${L.dry}.,.34,vWp); flat2(sm,wP,${L.trail}.,.30,vWp); flat2(sm,wT,${L.paving}.,.27,vWp); if(wR>.01) tri(sm,wR,${L.rock}.,.17,vWp,gN);
      vec3 gt = mix(vec3(1.05,.92,.62),vec3(.92,1.12,.58),lu); sm.a *= mix(vec3(1.),gt*1.45,wG); sm.a = mix(sm.a, sm.a*vec3(1.16,1.05,.86), wR+wP*.6+wT*.5); sm.a *= .66+.62*mac;
      float wet = smoothstep(1.9,1.0,vWp.y); sm.a *= 1.-.5*wet; diffuseColor.rgb = sm.a*mix(.45,1.,sm.o); vec3 nW = normalize(gN+sm.n*1.15);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(sm.r,.32,wet*.8),.25,1.);')
        .replace('#include <normal_fragment_maps>', V2N);
    },
    'terrain',
  );
}
/** walls, timber, thatch: vertex colour = tint, aLay = (layer, scale), aUvm = (u, v, mode) mode 0 triplanar, 1 uv, 2 emissive */
export function buildMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  return patch(
    m,
    (s) => {
      arrU(s);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec2 aLay; attribute vec3 aUvm; varying vec2 vLay; varying vec3 vUvm; varying vec3 vWp, vWn;',
        )
        .replace('#include <project_vertex>', VPOS + ' vLay = aLay; vUvm = aUvm;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLay; varying vec3 vUvm;\n' + (ultra.parts?.arr ?? ARR))
        .replace(
          '#include <map_fragment>',
          ultra.parts?.stone ??
            /* glsl */ `
      vec3 gN = normalize(vWn)*(gl_FrontFacing?1.:-1.); Sm sm = Sm(vec3(0.),vec3(0.),0.,0.); float ly = floor(vLay.x+.5); vec3 nW = gN; float em = 0.;
      if(vUvm.z>1.5){ sm.a = vec3(1.); sm.r = 1.; sm.o = 1.; em = 1.; }
      else if(vUvm.z>.5){ vec2 q = vUvm.xy*vLay.y, dx = dFdx(q), dy = dFdy(q); vec4 n4 = textureGrad(tNor,vec3(q,ly),dx,dy); sm.a = textureGrad(tDiff,vec3(q,ly),dx,dy).rgb; sm.r = n4.b; sm.o = n4.a; vec3 px = dFdx(vWp), py = dFdy(vWp); vec3 r1 = cross(py,gN), r2 = cross(gN,px); vec3 T = r1*dx.x+r2*dy.x, B = r1*dx.y+r2*dy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); vec2 t = n4.xy*2.-1.; nW = normalize(gN+(T*t.x+B*t.y)*im*1.1); }
      else { tri(sm,1.,ly,vLay.y,vWp,gN); nW = normalize(gN+sm.n*1.25); }
      float mc = .74+.5*(vn(vWp.xz*.31+vWp.y*.23)*.6+vn(vWp.zy*.9+vWp.x*.7)*.4); sm.a *= mix(mc,1.,em); diffuseColor.rgb = sm.a*mix(.4,1.,sm.o);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sm.r*1.02,.3,1.);')
        .replace('#include <normal_fragment_maps>', 'if(vUvm.z<1.5) ' + V2N)
        .replace(
          '#include <emissivemap_fragment>',
          'if(em>.5){ totalEmissiveRadiance = vColor.rgb*(1.-uDawn*.85); diffuseColor.rgb = vec3(.02); }',
        );
    },
    'build',
  );
}
export const WIND = /* glsl */ `
uniform float uTime, uWind; uniform vec3 uPlayer; vec3 windAt(vec3 wp, float ph){ float g = .5+.5*sin(dot(wp.xz,vec2(.17,.11))-uTime*1.05); g *= g; return vec3(sin(uTime*2.1+ph*6.28+wp.x*.7)*.35+.75*g, 0., cos(uTime*1.7+ph*5.1+wp.z*.6)*.35+.3*g)*uWind; }`;
let atlas: THREE.Texture | undefined;
const tl = new THREE.TextureLoader();
export const tex = (p: string, o: { linear?: boolean; flip?: boolean } = {}) => {
  const t = tl.load(url(p));
  t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = LIGHT ? 2 : 8;
  if (o.flip === false) t.flipY = false;
  return t;
};
export const foliageAtlas = () => {
  if (!atlas) {
    atlas = tex('foliage.webp');
    atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  }
  return atlas;
};
/** kind: 'tree' (vertex colours r=AO g=phase) or 'grass' (instanced tufts) */
export function foliageMaterial(kind: 'tree' | 'grass', tint = [1, 1, 1]) {
  const m = new THREE.MeshStandardMaterial({
    map: foliageAtlas(),
    alphaTest: kind === 'grass' ? 0.32 : 0.42,
    side: THREE.DoubleSide,
    roughness: 0.82,
    alphaToCoverage: true,
  });
  m.shadowSide = THREE.DoubleSide;
  return patch(
    m,
    (s) => {
      s.uniforms.uTint = { value: new THREE.Vector3(...tint) };
      if (kind === 'grass') {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 iPos, iVar; varying vec3 vCol;\n' + WIND)
          .replace(
            '#include <uv_vertex>',
            'float tl_ = floor(iVar.y+.5); vMapUv = vec2((mod(tl_,4.)+uv.x*.98+.01)/4., 1.-(floor(tl_/4.)+1.-uv.y*.985-.005)/4.);',
          )
          .replace(
            '#include <beginnormal_vertex>',
            'vec3 objectNormal = normalize(vec3(iVar.z*.0, 1., 0.)+vec3(position.x*.5,0.,position.z*.5));',
          )
          .replace(
            '#include <begin_vertex>',
            /* glsl */ `float cr_ = cos(iVar.x), sr_ = sin(iVar.x); vec3 wp0 = iPos.xyz; float far_ = smoothstep(uFar*.72,uFar,distance(wp0.xz,cameraPosition.xz)+iVar.w*6.); float sz = iPos.w*(1.-far_); vec3 lp = vec3(position.x*cr_-position.z*sr_, position.y, position.x*sr_+position.z*cr_)*sz; vec3 transformed = wp0+lp; float hk = position.y*position.y*iPos.w; transformed += windAt(wp0,iVar.w)*hk*.24; vec2 aw = wp0.xz-uPlayer.xz; float ad = length(aw); transformed.xz += aw/max(ad,.05)*smoothstep(.95,.1,ad)*hk*.75; transformed.y -= smoothstep(.95,.1,ad)*hk*.4;
        vCol = mix(vec3(.42,.44,.38),vec3(1.2),smoothstep(0.,.36,position.y))*mix(vec3(1.18,.98,.62),vec3(.86,1.06,.62),iVar.z)*(.72+.5*iVar.w); vCol = mix(vCol,vec3(1.18,1.14,.86)*(.8+.3*iVar.w),smoothstep(10.,38.,distance(wp0,cameraPosition))*.85);`,
          )
          .replace('#include <common>', '#include <common>\nuniform float uFar;');
        s.uniforms.uFar = { value: 58 };
        m.userData.far = s.uniforms.uFar;
        s.fragmentShader = s.fragmentShader
          .replace('#include <color_fragment>', 'diffuseColor.rgb *= vCol*uTint;')
          .replace('#include <common>', '#include <common>\nvarying vec3 vCol; uniform vec3 uTint;');
      } else {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec3 vCol;\n' + WIND)
          .replace(
            '#include <begin_vertex>',
            /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 o_ = instanceMatrix[3].xyz; float ip = fract(o_.x*.37+o_.z*.71);
        #else
          vec3 o_ = modelMatrix[3].xyz; float ip = .3;
        #endif
        transformed += windAt(o_+position*.6,color.g+ip)*.055*(.3+max(position.y,0.)*.22); vCol = vec3(color.r)*mix(vec3(1.),vec3(1.12,1.0,.84),fract(ip*7.+color.g)*.6);`,
          );
        s.fragmentShader = s.fragmentShader
          .replace('#include <color_fragment>', 'diffuseColor.rgb *= vCol*uTint;')
          .replace('#include <common>', '#include <common>\nvarying vec3 vCol; uniform vec3 uTint;');
      }
      s.fragmentShader = s.fragmentShader
        .replace('float faceDirection', 'float faceDirection')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `vec3 rdW = normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz); outgoingLight += diffuseColor.rgb*uSunCol*(pow(max(dot(rdW,uSunDir),0.),4.)*.30+.045);\n#include <opaque_fragment>`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `float nd_ = length(vViewPosition); if (nd_ < ${kind === 'grass' ? '1.6' : '3.4'} && fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))) > smoothstep(${kind === 'grass' ? '.5,1.6' : '1.3,3.4'},nd_)) discard;\n#include <alphatest_fragment>`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
        );
    },
    'fol' + kind + tint.join(),
  );
}
export function foliageDepth() {
  const m = new THREE.MeshDepthMaterial({ map: foliageAtlas(), alphaTest: 0.4, side: THREE.DoubleSide });
  return m;
}

// ---- props and people
export interface PropFinish {
  tint?: string;
  rough?: number;
  cast?: boolean;
  keepAlpha?: boolean;
  key?: string;
  hook?: (s: Shader) => void;
  each?: (m: THREE.MeshPhysicalMaterial, n: THREE.Mesh) => void;
}
export function patchProp(root: THREE.Object3D, o: PropFinish = {}) {
  root.traverse((node) => {
    const n = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    if (!n.isMesh) return;
    n.castShadow = o.cast ?? true;
    n.receiveShadow = true;
    const a = n.material;
    if (a.userData.done) return;
    a.userData.done = true;
    if (o.tint) a.color.multiply(new THREE.Color(o.tint));
    if (o.rough != null) a.roughness = o.rough;
    if (o.each) o.each(a, n);
    if (a.transparent && !o.keepAlpha) {
      a.depthWrite = false;
    }
    if (a.metalnessMap) shiny(a);
    patch(a, o.hook, o.key ?? '');
  });
  return root;
}
const FAB: Record<string, [texture: string, repeat: number, roughness: number, brightness: number]> = {
  linen: ['rough_linen', 3.2, 0.95, 0.27],
  hessian: ['hessian_230', 4, 1, 0.3],
  fleece: ['curly_teddy_natural', 3.6, 1, 0.62],
  wool: ['wool_boucle', 4.5, 0.95, 0.22],
  velvet: ['velour_velvet', 3, 0.8, 0.16],
  jacquard: ['floral_jacquard', 2.2, 0.62, 0.045],
  leather: ['brown_leather', 3, 0.6, 0.055],
};
const fabT: Record<string, [THREE.Texture, THREE.Texture]> = {};
const fabric = (n: string) =>
  (fabT[n] ||= (() => {
    const [f, sc] = FAB[n],
      d = tex(`tex/${f}_diff.webp`),
      m = tex(`tex/${f}_nor.webp`, { linear: true });
    d.repeat.set(sc, sc);
    m.repeat.set(sc, sc);
    return [d, m] as [THREE.Texture, THREE.Texture];
  })());
let strands: THREE.CanvasTexture | undefined;
function strandTex() {
  if (strands) return strands;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  let s = 7;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 15; i++) {
      const a = k * 64 + 6 + R() * 52,
        l = 256 * (0.62 + R() * 0.38),
        b = a + (R() - 0.5) * 22;
      const g = Math.round(150 + R() * 105);
      x.strokeStyle = `rgb(${g},${g},${g})`;
      x.lineWidth = 2.6 + R() * 2.4;
      x.beginPath();
      x.moveTo(a, 256);
      x.quadraticCurveTo((a + b) / 2 + (R() - 0.5) * 10, 256 - l / 2, Math.min(k * 64 + 60, Math.max(k * 64 + 4, b)), 256 - l);
      x.stroke();
    }
  strands = new THREE.CanvasTexture(c);
  strands.flipY = false;
  strands.colorSpace = THREE.SRGBColorSpace;
  return strands;
}
const cache: Record<string, THREE.MeshStandardMaterial> = {};
export function charMaterial(part: string, look: PartLook | undefined, skin: string): THREE.MeshStandardMaterial {
  const key = part + JSON.stringify(look ?? 0) + skin;
  if (cache[key]) return cache[key];
  const col =
    look?.color ??
    {
      skin: '#ffffff',
      eyes: '#ffffff',
      brows: '#2a1c12',
      lashes: '#120c08',
      beard: '#2a1c12',
      fringe: '#2a1c12',
      hair: '#6a4a30',
      belt: '#5a3a22',
      sandals: '#5a3a24',
      band: '#2a1e16',
      crown: '#e2ab45',
      jewel: '#a01028',
    }[part] ??
    '#998877';
  let m: THREE.MeshStandardMaterial,
    fab: string | null = null;
  if (part === 'skin')
    m = new THREE.MeshStandardMaterial({ map: tex(`skin/${skin}.webp`, { flip: false }), color: col, roughness: 0.58 });
  else if (part === 'eyes') m = shiny(new THREE.MeshStandardMaterial({ map: tex('skin/eye.webp', { flip: false }), roughness: 0.12 }));
  else if (part === 'brows' || part === 'lashes')
    m = new THREE.MeshStandardMaterial({
      map: tex(part === 'brows' ? 'skin/brow.webp' : 'skin/lash.webp', { flip: false }),
      color: col,
      transparent: true,
      depthWrite: false,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  else if (part === 'hair')
    m = new THREE.MeshStandardMaterial({
      map: tex(`skin/hair_${look?.style ?? 'long01'}.webp`, { flip: false }),
      color: col,
      alphaTest: 0.35,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.55,
    });
  else if (part === 'beard' || part === 'fringe')
    m = new THREE.MeshStandardMaterial({
      map: strandTex(),
      color: col,
      alphaTest: 0.4,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.7,
    });
  else if (part === 'crown' || part === 'jewel' || look?.metal)
    m = shiny(
      new THREE.MeshStandardMaterial({
        color: col,
        metalness: part === 'jewel' ? 0.1 : 1,
        roughness: part === 'jewel' ? 0.12 : 0.3,
        side: THREE.DoubleSide,
      }),
    );
  else {
    fab = look?.fab ?? (['belt', 'sandals', 'band'].includes(part) ? 'leather' : 'linen');
    const [d, n] = fabric(fab);
    const dyed = new THREE.Color(col);
    {
      const h = dyed.getHSL({ h: 0, s: 0, l: 0 });
      dyed.setHSL(h.h, h.s * 0.66, h.l * 1.02);
    }
    const cloth = (m = new (LIGHT ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)({
      map: d,
      normalMap: n,
      color: dyed,
      side: THREE.DoubleSide,
      roughness: FAB[fab][2],
      normalScale: new THREE.Vector2(0.9, 0.9),
    }));
    if (cloth instanceof THREE.MeshPhysicalMaterial && (fab === 'velvet' || fab === 'wool' || fab === 'fleece')) {
      cloth.sheen = 1;
      cloth.sheenRoughness = 0.45;
      cloth.sheenColor = new THREE.Color(col).multiplyScalar(fab === 'velvet' ? 0.9 : 0.35);
    }
    if (fab === 'jacquard') m.metalness = 0.25;
  }
  const trim = look?.trim ? new THREE.Color(look.trim) : null;
  patch(
    m,
    (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec3 vCc; varying vec2 vMuv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vCc = color.rgb; vMuv = uv;');
      if (fab) {
        // what is worn on top stays on top: a sleeve that comes a finger's breadth through a cloak is not seen
        s.uniforms.uOver = { value: { cape: 0.055, veil: 0.062, band: 0.08 }[part] ?? 0 };
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uOver;')
          .replace(
            '#include <project_vertex>',
            '#include <project_vertex>\n vec4 ov_ = projectionMatrix * vec4(mvPosition.xyz * (1. - uOver / max(length(mvPosition.xyz), .3)), 1.); gl_Position.z = ov_.z / ov_.w * gl_Position.w;',
          );
      }
      if (trim) s.uniforms.uTrim = { value: trim };
      if (fab) s.uniforms.uCloth = { value: new THREE.Vector2(FAB[fab][3], fab === 'jacquard' ? 0.75 : 0.55) };
      let f = `float ao_ = clamp(vCc.r*1.08,0.,1.); `;
      if (fab)
        f += `float lm = dot(diffuseColor.rgb/max(diffuse,vec3(.004)),vec3(.3333)); diffuseColor.rgb = diffuse*mix(1.,clamp(lm/uCloth.x,.35,1.7),uCloth.y);`;
      if (part === 'hair') f += `diffuseColor.rgb = diffuse*clamp(dot(sampledDiffuseColor.rgb,vec3(.3333))*6.,.12,1.9);`;
      if (part === 'brows') f += 'diffuseColor.rgb = diffuse;';
      f +=
        part === 'beard' || part === 'fringe'
          ? 'diffuseColor.rgb *= vCc.r*1.05;'
          : 'diffuseColor.rgb *= mix(vec3(.16,.12,.12),vec3(1.),ao_);';
      if (trim)
        f += `float tr = smoothstep(.55,.60,vCc.g)*(1.-smoothstep(.965,.985,vCc.g)); vec2 tq = vMuv*46.; float pt = step(.42,fract(tq.x+tq.y))*step(.42,fract(tq.x-tq.y)); float ln = step(vCc.g,.64)+step(.92,vCc.g); float tm = tr*max(pt*.85+.15,min(ln,1.)); diffuseColor.rgb = mix(diffuseColor.rgb,uTrim*mix(.35,1.,ao_),tm);`;
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vCc; varying vec2 vMuv;' + (trim ? 'uniform vec3 uTrim;' : '') + (fab ? 'uniform vec2 uCloth;' : ''),
        )
        .replace('#include <color_fragment>', f);
      if (trim)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor,${LIGHT ? '.35' : '.9'},tm); roughnessFactor = mix(roughnessFactor,.38,tm);`,
        );
      if (part === 'skin')
        s.fragmentShader = s.fragmentShader.replace(
          '#include <lights_fragment_end>',
          '#include <lights_fragment_end>\n reflectedLight.directDiffuse += diffuseColor.rgb*vec3(.20,.065,.035)*dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(diffuseColor.rgb,vec3(.33)),.05)*.6;',
        );
    },
    // garments of every kind share their shader; only these parts have lines of their own
    'ch' + (fab ? 'cloth' : part === 'fringe' ? 'beard' : ['skin', 'hair', 'brows', 'beard'].includes(part) ? part : '') + (trim ? 'T' : ''),
  );
  if (part === 'brows' || part === 'lashes') m.userData.thin = true;
  if (look?.dim) m.color.multiplyScalar(look.dim);
  return (cache[key] = m);
}
