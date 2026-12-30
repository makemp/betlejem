// The people of Ultra. They have the same bones as everybody's (tools/cast.py), so they move the same way; what hangs on the
// bones is finer: hair and beards made of locks, eyes that turn, skin with pores, cloth with folds. See tools/ultra.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRESS, type Actor, type PartLook } from '../../actors/actor.ts';
import { charMaterial, url } from '../materials.ts';
import { patch, patches } from '../env.ts';
import { build, plume } from './feathers.ts';
import { clamp, noise } from '../../world/layout.ts';

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>;
type Range = [start: number, count: number];
interface Looks {
  /** which of the three kinds of skin: its folds and pores */
  age: 'young' | 'mid' | 'old';
  /** colour of the eyes */
  iris: string;
  /** hair at the root and at the tip */
  hair: [string, string];
  beard?: [string, string];
  brows?: string;
  /** how much of a smile rests on the face */
  smile?: number;
  /** how lively the skin is, and how much it shines */
  folds?: number;
  gloss?: number;
}
const DARK: [string, string] = ['#2c1e14', '#5a4130'],
  LOOKS: Record<string, Looks> = {
    shepherd: { age: 'young', iris: '#5b3a1e', hair: DARK, beard: ['#2c1e14', '#604733'] },
    elder: { age: 'old', iris: '#5d5a48', hair: ['#8b857a', '#d9d3c6'], beard: ['#8f897e', '#e2dccf'], brows: '#8d877c', smile: 0.25 },
    boy: { age: 'young', iris: '#5d3d1f', hair: ['#3a2718', '#74523a'], folds: 0.4, smile: 0.3 },
    mary: { age: 'young', iris: '#4b3420', hair: ['#3c2719', '#7a5439'], folds: 0.45, gloss: 0.9, smile: 0.32 },
    joseph: { age: 'mid', iris: '#4d3520', hair: ['#3a2a1d', '#6e533c'], beard: ['#3a2a1d', '#7a5f47'], smile: 0.2 },
    melchior: { age: 'old', iris: '#66727a', hair: ['#a39d93', '#e8e3d8'], beard: ['#a19b90', '#eeeadf'], brows: '#a09a8f' },
    caspar: { age: 'mid', iris: '#5d5b33', hair: ['#46261a', '#8e5836'], beard: ['#46261a', '#98623e'], brows: '#3a2012', folds: 0.8 },
    balthazar: { age: 'mid', iris: '#2c1a10', hair: ['#120d0b', '#2c221d'], beard: ['#120d0b', '#30251f'], folds: 0.7, gloss: 1.2 },
    angel_open: { age: 'young', iris: '#5f7a8c', hair: ['#a0764a', '#f0d09a'], brows: '#7a5c3c', folds: 0.35, smile: 0.35 },
    angel_pray: { age: 'young', iris: '#6a6a44', hair: ['#6a4a30', '#b88c5e'], brows: '#573c26', folds: 0.35, smile: 0.3 },
    watchman: { age: 'mid', iris: '#40301f', hair: ['#1d140e', '#40301f'], beard: ['#1d140e', '#463426'], brows: '#140e0a', folds: 1.15 },
    innkeeper: { age: 'mid', iris: '#574a35', hair: ['#3a2819', '#6e503a'], beard: ['#3c291b', '#7c5a3e'], folds: 1.1, gloss: 1.25 },
    woman: { age: 'young', iris: '#3a2616', hair: ['#221610', '#4c3628'], brows: '#1a110b', folds: 0.55, smile: 0.12 },
    grandmother: { age: 'old', iris: '#54503f', hair: ['#8d877d', '#cfc9bd'], brows: '#77716a', smile: 0.28 },
    baby: { age: 'young', iris: '#4a4038', hair: ['#5a3d28', '#86613f'], brows: '#7a5a42', folds: 0.1, gloss: 0.35, smile: 0.1 },
  };

// ---- pictures
async function picture(name: string, r: THREE.WebGLRenderer, linear = false) {
  const b = await createImageBitmap(await (await fetch(url(`ultra/skin/${name}.webp`))).blob(), {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    }),
    t = new THREE.Texture(b);
  t.flipY = false;
  t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  r.initTexture(t);
  b.close();
  return t;
}

// ---- what they are made of
const lin = (c: string) => new THREE.Color(c),
  /** points come with how much light reaches them (r), and for hair with the colour (g) and the way to the tip (b) */
  points = (s: THREE.WebGLProgramParametersWithUniforms) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec3 vCc; varying vec2 vMuv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vCc = color.rgb; vMuv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCc; varying vec2 vMuv; float cavU = 1.;');
  };

function skin(map: THREE.Texture, detail: THREE.Texture, l: Looks, dim: number) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1 });
  m.color.setScalar(dim);
  return patch(
    m,
    (s) => {
      points(s);
      s.uniforms.tDet = { value: detail };
      s.uniforms.uDet = { value: new THREE.Vector2(l.folds ?? 1, l.gloss ?? 1) };
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tDet; uniform vec2 uDet; vec3 det_;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `det_ = texture2D(tDet,vMuv,uBias).rgb; float ao_ = clamp(vCc.r*1.05,0.,1.), hol_ = clamp((.5-det_.r)*3.2*uDet.x,-.5,1.);
          diffuseColor.rgb *= mix(vec3(.30,.17,.13),vec3(1.),ao_); diffuseColor.rgb *= 1.-hol_*vec3(.42,.52,.55); cavU = clamp(ao_*(1.-max(hol_,0.)*.6),0.,1.);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(1.-(.30+det_.b*.52)*uDet.y,.24,.9);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `{ vec2 e = 1.25/vec2(textureSize(tDet,0)); float far_ = smoothstep(7.,1.5,length(vViewPosition)); vec2 g = vec2(texture2D(tDet,vMuv+vec2(e.x,0.),uBias).r-texture2D(tDet,vMuv-vec2(e.x,0.),uBias).r,texture2D(tDet,vMuv+vec2(0.,e.y),uBias).r-texture2D(tDet,vMuv-vec2(0.,e.y),uBias).r)*uDet.x*far_;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMuv), uy = dFdy(vMuv); vec3 r1 = cross(py,normal), r2 = cross(normal,px); vec3 T = r1*ux.x+r2*uy.x, B = r1*ux.y+r2*uy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-16)); normal = normalize(normal-(T*g.x+B*g.y)*im*3.); }`,
        );
    },
    'chskinU',
  );
}
/** white, vein, iris and pupil, all worked out from how far it is to the middle */
function eyes(l: Looks) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.06 });
  return patch(
    m,
    (s) => {
      points(s);
      s.uniforms.uIris = { value: lin(l.iris) };
      s.uniforms.uOld = { value: l.age === 'old' ? 1 : l.age === 'mid' ? 0.5 : 0 };
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform vec3 uIris; uniform float uOld; float en_(vec2 p){ vec2 i = floor(p), g = fract(p); g = g*g*(3.-2.*g); vec4 h = fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.)))*43758.5453); return mix(mix(h.x,h.y,g.x),mix(h.z,h.w,g.x),g.y); }`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `vec2 q = (vMuv-.5)*3.6; float r = length(q), a = atan(q.y,q.x);
          float fib = en_(vec2(a*14.,r*5.))*.6+en_(vec2(a*34.,r*9.+3.))*.4, ir = r/.385;
          vec3 iris = uIris*(.35+1.25*fib)*mix(1.45,.8,smoothstep(.35,.85,ir)); iris = mix(iris,uIris*vec3(1.5,1.15,.7)*(.6+fib),smoothstep(.62,.40,ir)*.55); iris *= 1.-.85*smoothstep(.80,1.02,ir);
          float vein = smoothstep(.60,.72,en_(vec2(a*5.+en_(q*9.)*1.6,r*3.2)))*smoothstep(.45,1.25,r);
          vec3 white = mix(vec3(.70,.66,.61),vec3(.66,.42,.36),clamp(smoothstep(.55,1.35,r)*.55+vein*.28+uOld*.10,0.,1.)); white = mix(white,vec3(.62,.55,.42),uOld*.25);
          vec3 c = mix(iris,white,smoothstep(.93,1.10,ir)); c *= 1.-smoothstep(.375,.325,ir)*.985; diffuseColor.rgb = c*mix(vec3(.20,.11,.09),vec3(1.),vCc.r); cavU = vCc.r;`,
        );
    },
    'cheyeU',
  );
}
function teeth(map: THREE.Texture) {
  return patch(
    new THREE.MeshStandardMaterial({ map, roughness: 0.55 }),
    (s) => {
      points(s);
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        'if (vMuv.x > 1.5) diffuseColor.rgb = vec3(.42,.12,.11); diffuseColor.rgb *= vec3(1.15,1.02,.84)*(.22+.78*vCc.r); cavU = vCc.r*vCc.r;',
      );
    },
    'chteethU',
  );
}
function strands(map: THREE.Texture, [root, tip]: [string, string], light = 1) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6 });
  m.userData.sheer = true;
  return patch(
    m,
    (s) => {
      points(s);
      s.uniforms.uRoot = { value: lin(root).multiplyScalar(light) };
      s.uniforms.uTip = { value: lin(tip).multiplyScalar(light) };
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRoot, uTip;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `vec4 sd_ = sampledDiffuseColor; diffuseColor.rgb = mix(uRoot,uTip,clamp(vCc.b*.55+(vCc.g-.5)*1.1+(sd_.r-.6)*.9+.15,0.,1.))*(.35+.85*sd_.r)*mix(.45,1.,sd_.g)*mix(.30,1.08,vCc.r); cavU = clamp(vCc.r*mix(.45,1.,sd_.g),0.,1.);`,
        )
        // both sides of a lock are lit like the head it lies on
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    },
    'chhairU',
  );
}
function lashes(map: THREE.Texture, c: string) {
  const m = new THREE.MeshStandardMaterial({ map, color: c, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 });
  m.userData.sheer = true;
  return patch(m, (s) => (s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = diffuse;')), 'chlash');
}

/** The usual cloth, with an edge that is sewn: turned in and stitched, or embroidered with gold. */
function cloth(part: string, look: PartLook, worn: number) {
  const base = charMaterial(part, look, 'ym'),
    made = patches.get(base)!,
    m = base.clone();
  if (look.trim) m.metalness = 0;
  return patch(
    m,
    (s) => {
      made.hook?.(s);
      s.uniforms.uWorn = { value: worn };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = position;');
      const trim = /* glsl */ `float e_ = (1.-vCc.g)*12., s_ = vCc.b*6., tm = 0.; vec2 th_ = vMuv*vec2(1400.); float thread_ = .5+.5*sin(th_.x+th_.y);
        if(e_<5.4){ float k_ = max(fwidth(e_),.01), w_ = max(fwidth(s_),.01); vec2 c_ = vec2(abs(fract(s_/3.)-.5)*3.,e_-2.6); float ln_ = 0.;
          for(int i=0;i<3;i++){ float y_ = i==0?.55:i==1?4.55:4.95, h_ = i==1?.16:.11; ln_ = max(ln_,smoothstep(h_+k_,h_-k_*.3,abs(e_-y_))); }
          float d_ = abs(c_.x)/1.5+abs(c_.y)/1.62, a_ = max(k_,w_)*.8; ln_ = max(ln_,smoothstep(.09+a_,.09-a_*.3,abs(d_-.86))); ln_ = max(ln_,smoothstep(.42+a_,.42-a_*.3,length(c_*vec2(1.,.82)))); ln_ = max(ln_,smoothstep(.30+a_,.30-a_*.3,length(vec2(1.5-c_.x,abs(c_.y)-1.15))));
          tm = ln_; diffuseColor.rgb = mix(diffuseColor.rgb*(e_<5.1?.82:1.),uTrim*mix(.45,1.15,thread_)*mix(.35,1.,ao_),tm); }`;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform float uWorn; float cavU = 1.; float cn_(vec2 p){ vec2 i = floor(p), g = fract(p); g = g*g*(3.-2.*g); vec4 h = fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.)))*43758.5453); return mix(mix(h.x,h.y,g.x),mix(h.z,h.w,g.x),g.y); }')
        .replace(/float tr = smoothstep[\s\S]*?,tm\);/, trim)
        .replace(/metalnessFactor = mix\(metalnessFactor,[.\d]+,tm\); roughnessFactor = mix\(roughnessFactor,\.38,tm\);/, 'metalnessFactor = mix(metalnessFactor,.62,tm); roughnessFactor = mix(roughnessFactor,.40,tm);')
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `#include <roughnessmap_fragment>
          { vec2 bp_ = vAt.xy+vAt.zz*vec2(.7,-.4); float blot = cn_(bp_*4.1)*.6+cn_(bp_*11.7)*.4; diffuseColor.rgb *= .90+.20*blot;
            float dust = uWorn*smoothstep(.30,.02,vAt.y+(blot-.5)*.35); diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.135,.095,.060)*(.7+.6*blot),dust*.5);
            ${look.trim ? '' : 'float e_ = (1.-vCc.g)*12.; if(e_<2.2&&vCc.g>0.){ float w_ = max(fwidth(e_),.01); diffuseColor.rgb *= 1.-.30*smoothstep(.10+w_,.02,abs(e_-1.55)); float dash = step(.38,fract(vCc.b*6./.42)); diffuseColor.rgb *= 1.+.45*dash*smoothstep(.045+w_,.015,abs(e_-1.25)); diffuseColor.rgb *= mix(.93,1.,step(1.55,e_)); }'}
            cavU = clamp(vCc.r*1.1,0.,1.); }`,
        );
    },
    made.key + 'U',
  );
}
/** rubies, emeralds, sapphires and pearls: which one is kept in the points */
function gems() {
  return patch(
    new THREE.MeshStandardMaterial({ roughness: 0.07 }),
    (s) => {
      points(s);
      s.vertexShader = s.vertexShader.replace('vMuv = uv;', 'vMuv = uv; ');
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        `float g_ = vMuv.x; vec3 gem = g_>1.2 ? vec3(.80,.76,.70) : g_<.3 ? vec3(.42,.006,.018) : g_<.7 ? vec3(.008,.20,.07) : vec3(.012,.05,.40); float in_ = pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.); diffuseColor.rgb = g_>1.2 ? gem : gem*(.55+1.8*in_); cavU = 1.;`,
      );
    },
    'chgemU',
  );
}

// ---- who they are
interface Person {
  a: Actor;
  meshes: Skinned[];
  wings: { m: THREE.Mesh; g: THREE.BufferGeometry; mat: THREE.Material; own: THREE.Material }[];
  old: { m: THREE.Object3D; p: THREE.Object3D }[];
  eyes: Skinned;
  skin: Skinned;
  /** from the bone of the head to the way the face looks */
  face: THREE.Matrix3;
  smile: number;
  x: number;
  y: number;
}
const v = new THREE.Vector3(),
  c = new THREE.Vector3(),
  q = new THREE.Quaternion();

export class People {
  private all: Person[] = [];
  private child: Actor | undefined;
  private t = 0;
  private eye = new THREE.Vector3();
  private feathers = build();
  private choir: { m: THREE.InstancedMesh; g: THREE.BufferGeometry; mat: THREE.Material; own: THREE.Material; geo: THREE.BufferGeometry }[] = [];
  private constructor() {}

  static async load(scene: THREE.Scene, r: THREE.WebGLRenderer) {
    const me = new People(),
      actors: Actor[] = [];
    scene.traverse((o) => o.userData.actor && actors.push(o.userData.actor as Actor));
    const names = [...new Set(actors.map((a) => a.name))].filter((n) => LOOKS[n]),
      loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
      src: Record<string, GLTF> = {},
      pic: Record<string, THREE.Texture> = {},
      get = async (n: string, linear = false) => (pic[n] = await picture(n, r, linear));
    await Promise.all([
      ...names.map(async (n) => (src[n] = await loader.loadAsync(url(`ultra/chars/${n}.glb`)))),
      ...names.map((n) => get(n)),
      ...(['young', 'mid', 'old', 'locks'] as const).map((n) => get(n, true)),
      get('teeth'),
      get('lash'),
      get('feathers', true),
    ]);
    me.child = actors.find((a) => a.name === 'baby');
    const made: Record<string, THREE.Material> = {};
    for (const a of actors) {
      const g = src[a.name],
        l = LOOKS[a.name];
      if (!g) continue;
      const p = { a, meshes: [], wings: [], old: [], smile: l.smile ?? 0, x: 0, y: 0 } as unknown as Person;
      p.face = new THREE.Matrix3().fromArray((g.scene.userData.face as number[] | undefined) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      let bones: THREE.Skeleton | undefined;
      g.scene.traverse((node) => {
        const o = node as Skinned;
        if (!o.isSkinnedMesh) return;
        const part = o.name.replace(/_\d+$/, ''),
          look: PartLook = { ...(a.look[part] ?? {}), ...DRESS[a.name]?.[part] };
        if (a.o.parts && !a.o.parts(part)) return;
        bones ??= new THREE.Skeleton(
          o.skeleton.bones.map((b) => a.bones[b.name]),
          o.skeleton.boneInverses,
        );
        const mat = (made[`${a.name}/${part}`] ??= (() => {
            if (part === 'skin') return skin(pic[a.name], pic[l.age], l, a.name === 'baby' ? 0.5 : 1);
            if (part === 'eyes') return eyes(l);
            if (part === 'teeth') return teeth(pic.teeth);
            if (part === 'hair') return strands(pic.locks, l.hair, a.name === 'baby' ? 0.6 : 1);
            if (part === 'beard') return strands(pic.locks, l.beard ?? l.hair);
            if (part === 'brows') return strands(pic.locks, [l.brows ?? l.hair[0], l.brows ?? l.hair[0]]);
            if (part === 'lashes') return lashes(pic.lash, l.age === 'old' ? '#3a322a' : '#0d0806');
            if (part === 'jewel') return gems();
            return cloth(part, look, /^(shepherd|elder|boy|watchman|joseph)$/.test(a.name) && part !== 'veil' ? 1 : /^(innkeeper|woman|grandmother)$/.test(a.name) ? 0.5 : 0);
          })()),
          m = new THREE.SkinnedMesh(o.geometry, mat) as Skinned;
        m.name = o.name;
        m.bind(bones, new THREE.Matrix4());
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
        m.castShadow = !/eyes|teeth|lashes|brows/.test(part);
        m.receiveShadow = true;
        m.userData.done = true; // has shorter lists of its own
        if (o.morphTargetDictionary) {
          m.morphTargetDictionary = o.morphTargetDictionary;
          m.morphTargetInfluences = o.morphTargetInfluences!.map(() => 0);
        }
        lists(m, part, o.userData.parts as Range[] | undefined, me.eye);
        if (part === 'eyes') p.eyes = m;
        if (part === 'skin') p.skin = m;
        p.meshes.push(m);
      });
      a.bones.spine_03?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || patches.get(m.material as THREE.Material)?.key !== 'wing') return;
        const mat = m.material as THREE.Material;
        p.wings.push({ m, g: m.geometry, mat, own: p.wings[0]?.own ?? plume(mat, pic.feathers) });
      });
      me.all.push(p);
    }
    // the choir far up in the sky: one of them, as light as can be, drawn many times
    const one = src.angel_pray;
    if (one)
      scene.getObjectByName('choir')?.traverse((o) => {
        const m = o as THREE.InstancedMesh,
          part = m.name;
        let from: Skinned | undefined;
        one.scene.traverse((n) => (n as Skinned).isSkinnedMesh && n.name.replace(/_\d+$/, '') === part && (from = n as Skinned));
        const own = made[`angel_pray/${part}`];
        if (from && own) me.choir.push({ m, g: m.geometry, mat: m.material as THREE.Material, own, geo: stiff(from, part) });
      });
    return me;
  }

  /** Everybody changes places with their better self; the list that comes back undoes it. */
  on(eye: THREE.Vector3): () => void {
    this.eye.copy(eye);
    for (const p of this.all) {
      const g = p.a.model;
      p.old = [];
      g.traverse((o) => {
        if ((o as Skinned).isSkinnedMesh) p.old.push({ m: o, p: o.parent! });
      });
      for (const { m } of p.old) m.removeFromParent();
      for (const w of p.wings) {
        w.m.geometry = this.feathers;
        w.m.material = w.own;
      }
      for (const m of p.meshes) {
        g.add(m);
        const w = m.morphTargetInfluences,
          d = m.morphTargetDictionary;
        if (!w || !d) continue;
        // whoever sleeps goes on sleeping
        for (const was of p.a.morphs) for (const k in was.morphTargetDictionary) if (k in d) w[d[k]] = was.morphTargetInfluences[was.morphTargetDictionary[k]];
        p.a.morphs.push(m as unknown as Actor['morphs'][number]);
      }
    }
    for (const c of this.choir) {
      c.m.geometry = c.geo;
      c.m.material = c.own;
    }
    return () => {
      for (const c of this.choir) {
        c.m.geometry = c.g;
        c.m.material = c.mat;
      }
      for (const p of this.all) {
        p.a.morphs = p.a.morphs.filter((m) => !p.meshes.includes(m as unknown as Skinned));
        for (const m of p.meshes) m.removeFromParent();
        for (const w of p.wings) {
          w.m.geometry = w.g;
          w.m.material = w.mat;
        }
        // in front of whatever they carry, as before
        const had = [...p.a.model.children];
        for (const { m, p: at } of p.old) at.add(m);
        for (const o of had) if (!(o as THREE.Bone).isBone) p.a.model.add(o);
      }
    };
  }

  /** Eyes and faces, once before every picture. */
  update(time: number, eye: THREE.Vector3) {
    const dt = clamp(time - this.t, 0, 0.1);
    this.t = time;
    this.eye.copy(eye);
    const k = 1 - Math.exp(-dt * 22);
    for (const p of this.all) {
      const { a } = p;
      // the Child sleeps through it all
      if (a.o.asleep || !a.root.visible || !a.model.visible || a.root.position.distanceToSquared(eye) > 144) continue;
      const head = a.bones.head,
        child = this.child;
      let to = a.sees;
      if (!to && child && child !== a && (a.o.still || a.directed) && a.root.position.distanceToSquared(child.root.position) < 25)
        to = child.bones.head.getWorldPosition(c);
      let x = 0,
        y = 0;
      if (to) {
        head.updateWorldMatrix(true, false);
        v.copy(to).sub(head.getWorldPosition(q0)).applyQuaternion(head.getWorldQuaternion(q).invert()).applyMatrix3(p.face);
        v.y -= 0.04;
        v.z = Math.max(v.z - 0.083, 0.02);
        x = Math.atan2(v.x, v.z) / 0.4538;
        y = -Math.atan2(v.y, Math.hypot(v.x, v.z)) / 0.349;
      }
      // never quite still: every second or so they jump to something near by
      const s = a.seed,
        n = Math.floor(time * 0.85 + s) + Math.floor(time * 0.31 + s * 2) * 7,
        far = to ? 0.10 : 0.34;
      x += (noise(n * 3.7, s) - 0.5) * 2 * far;
      y += (noise(n * 5.1, s + 9) - 0.5) * far;
      p.x += (clamp(x, -0.85, 0.85) - p.x) * k;
      p.y += (clamp(y, -0.7, 1.05) - p.y) * k;
      const set = (m: Skinned, name: string, to: number) => {
        const i = m.morphTargetDictionary?.[name];
        if (i !== undefined) m.morphTargetInfluences![i] = to;
      };
      if (p.eyes) {
        set(p.eyes, 'lookx', p.x);
        set(p.eyes, 'looky', p.y);
      }
      const talk = a.talking ? 1 : 0,
        brow = clamp(noise(time * 0.7, s + 3) * 1.5 - 0.65 + talk * (noise(time * 2.3, s + 5) - 0.35) * 0.9 - p.y * 0.25, 0, 0.85),
        smile = p.smile * (0.75 + 0.5 * noise(time * 0.23, s + 7));
      for (const m of p.meshes) {
        const w = m.morphTargetInfluences,
          d = m.morphTargetDictionary;
        if (!w || !d || m === p.eyes) continue;
        // the upper lid goes down with the eye
        if (d.blink !== undefined) w[d.blink] = Math.max(w[d.blink], clamp(p.y, 0, 1) * 0.42);
        if (d.brow !== undefined) w[d.brow] = brow;
        if (d.smile !== undefined) w[d.smile] = smile;
      }
    }
  }
}
const q0 = new THREE.Vector3(),
  at = new THREE.Vector3();

/** the list of triangles that suits how large somebody is on the screen, chosen whenever they are drawn */
function lists(m: Skinned, part: string, parts: Range[] | undefined, eye: THREE.Vector3) {
  if (!parts) return;
  const g = m.geometry,
    hair = /hair|beard|brows/.test(part),
    [near, mid] = hair ? [4.5, 13] : part === 'teeth' || part === 'eyes' || part === 'lashes' ? [4, 16] : [6, 20],
    far = () => at.setFromMatrixPosition(m.matrixWorld).distanceTo(eye),
    pick = (i: number) => g.setDrawRange(...(parts[i] ?? parts[2]));
  m.onBeforeRender = () => {
    const d = far();
    pick(d < near ? 0 : d < mid ? 1 : 2);
  };
  // a fire's shadows are soft, and drawn six times over
  m.onBeforeShadow = (_r, _o, _c, light) => pick((light as THREE.PerspectiveCamera).isPerspectiveCamera || far() > 5 ? 3 : 1);
}

/** a copy without bones, in the pose it was made in, of the shortest list of triangles only */
function stiff(m: Skinned, part: string) {
  const at = m.geometry.attributes,
    [start, all] = (m.userData.parts as Range[])[2],
    count = part === 'hair' ? Math.min(all, 12000) : all,
    was = m.geometry.index!,
    seen = new Map<number, number>(),
    I: number[] = [],
    v = new THREE.Vector3(),
    g = new THREE.BufferGeometry();
  for (let i = start; i < start + count; i++) {
    const k = was.getX(i);
    let n = seen.get(k);
    if (n === undefined) seen.set(k, (n = seen.size));
    I.push(n);
  }
  const P = new Float32Array(seen.size * 3),
    N = new Float32Array(seen.size * 3),
    T = new Float32Array(seen.size * 2),
    C = new Float32Array(seen.size * 4);
  m.updateWorldMatrix(true, true);
  m.skeleton.bones[0].parent?.updateWorldMatrix(true, true);
  m.skeleton.update();
  for (const [k, n] of seen) {
    m.applyBoneTransform(k, v.fromBufferAttribute(at.position, k));
    P.set([v.x, v.y, v.z], n * 3);
    N.set([at.normal.getX(k), at.normal.getY(k), at.normal.getZ(k)], n * 3);
    T.set([at.uv.getX(k), at.uv.getY(k)], n * 2);
    C.set([at.color.getX(k), at.color.getY(k), at.color.getZ(k), 1], n * 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(T, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 4));
  g.setIndex(I);
  return g;
}
