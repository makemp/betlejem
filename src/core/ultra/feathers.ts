// Wings one can look at from close by: long flight feathers, and four rows of shorter ones that cover where they grow from.
// They hang on the same bone and beat to the same time as the ones in actors/wings.ts.
import * as THREE from 'three';
import { patch, patches } from '../env.ts';

const arm = new THREE.CatmullRomCurve3(
  [
    [0.05, 0, -0.1],
    [0.34, 0.34, -0.26],
    [0.72, 0.62, -0.3],
    [1.06, 0.6, -0.26],
    [1.24, 0.44, -0.22],
  ].map((a) => new THREE.Vector3(...a)),
);
/** the same every time, and without disturbing anybody else's chance */
const chance = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function build() {
  const P: number[] = [],
    N: number[] = [],
    UV: number[] = [],
    S: number[] = [],
    C: number[] = [],
    I: number[] = [],
    ACROSS = [-1, -0.28, 0.28, 1];
  let id = 0;
  /** `t` along the arm, which way it points, how far in front it lies, and which of the eight pictures it has */
  const feather = (t: number, len: number, wid: number, ang: number, dz: number, bend: number, pic: number, side: number, along: number) => {
    const r = chance(++id) - 0.5,
      q = chance(id + 500) - 0.5,
      a = ang + r * 0.05,
      o = arm.getPoint(t),
      d = new THREE.Vector3(Math.sin(a), -Math.cos(a), 0),
      s = new THREE.Vector3(Math.cos(a), Math.sin(a), 0),
      b = P.length / 3,
      L = len * (1 + q * 0.07),
      tilt = 0.16 * side + r * 0.1;
    for (let i = 0; i <= along; i++) {
      const k = i / along,
        // narrow where it grows out of the arm, or the edge of the wing looks like a saw
        root = Math.min(1, 0.3 + k * 3.2),
        rise = Math.min(1, 0.45 + k * 2);
      for (const e of ACROSS) {
        const p = o
          .clone()
          .addScaledVector(d, L * k)
          .addScaledVector(s, e * wid * 0.5 * root + k * k * r * 0.05);
        // hollow like a spoon, each lying a little over the next
        p.z += dz * side * rise + side * (0.1 * wid * (1 - e * e)) + e * wid * 0.5 * tilt - bend * k * k * 0.2 + q * 0.006;
        P.push(p.x, p.y, p.z);
        const n = new THREE.Vector3(0, 0, side)
          .addScaledVector(s, e * 0.42 * side - tilt)
          .addScaledVector(d, bend * k * 0.35 * side)
          .normalize();
        N.push(n.x, n.y, n.z);
        UV.push((pic + 0.03 + (e * 0.5 + 0.5) * 0.94) / 8, 0.004 + k * 0.992);
        S.push(t);
        // darker where it goes under the next row
        C.push(0.42 + 0.58 * Math.min(1, k * 1.5), 0.5 + r, k, 1);
      }
    }
    const w = ACROSS.length;
    for (let i = 0; i < along; i++)
      for (let j = 0; j < w - 1; j++) {
        const v = b + i * w + j;
        I.push(v, v + 1, v + w, v + w, v + 1, v + w + 1);
      }
  };
  for (let i = 0; i < 13; i++) {
    const k = i / 12;
    feather(0.52 + k * 0.48, 1.12 + 0.34 * Math.sin(k * 2.4), 0.15, 0.05 + k * 0.95, -0.02 - k * 0.012, 0.9, i % 2, 1, 9);
  }
  for (let i = 0; i < 16; i++) {
    const k = i / 15;
    feather(0.05 + k * 0.53, 0.78 + k * 0.32, 0.145, -0.12 + k * 0.2, -0.005, 0.7, 2 + (i % 2), 1, 7);
  }
  const rows: [number, number, number, number, number, number][] = [
    // how many, how long, how wide, how far in front, which picture, how finely bent
    [24, 0.54, 0.115, 0.014, 2, 5],
    [28, 0.4, 0.1, 0.03, 4, 4],
    [32, 0.28, 0.085, 0.046, 4, 4],
    [36, 0.18, 0.07, 0.06, 6, 3],
    [40, 0.11, 0.056, 0.07, 6, 3],
  ];
  for (const side of [1, -1])
    rows.forEach(([n, len, wid, dz, pic, along], r) => {
      if (side < 0 && r > 3) return;
      for (let i = 0; i < n; i++) {
        const k = (i + (r % 2) * 0.5) / n;
        feather(0.02 + k * 0.975, len * (0.8 + 0.5 * k), wid, -0.1 + k * k * 0.95, dz, 0.4, pic + (i % 2), side, along);
      }
    });
  // the arm itself, under its down
  const b0 = P.length / 3,
    ringN = 10,
    alongN = 22;
  for (let i = 0; i <= alongN; i++) {
    const t = i / alongN,
      o = arm.getPoint(t),
      d = arm.getTangent(t),
      u = new THREE.Vector3(0, 0, 1).cross(d).normalize(),
      f = new THREE.Vector3().crossVectors(d, u),
      r = 0.05 * (1 - 0.5 * t) * Math.sqrt(Math.min(1, (1 - t) * 9 + 0.05));
    for (let j = 0; j <= ringN; j++) {
      const a = (j / ringN) * Math.PI * 2,
        n = new THREE.Vector3().addScaledVector(u, Math.cos(a)).addScaledVector(f, Math.sin(a));
      const p = o.clone().addScaledVector(n, r);
      P.push(p.x, p.y, p.z);
      N.push(n.x, n.y, n.z);
      UV.push((6.3 + 0.4 * Math.abs((j / ringN) * 2 - 1)) / 8, 0.3 + ((i % 6) / 6) * 0.5);
      S.push(t);
      C.push(0.95, 0.5, 0, 1);
    }
  }
  for (let i = 0; i < alongN; i++)
    for (let j = 0; j < ringN; j++) {
      const v = b0 + i * (ringN + 1) + j;
      I.push(v, v + ringN + 1, v + 1, v + 1, v + ringN + 1, v + ringN + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(S, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
  g.setIndex(I);
  return g;
}

/** made of the old material, so that it beats in the same way */
export function plume(old: THREE.Material, map: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({
    map,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.7,
    color: 0xfffaf2,
    emissive: 0xfff0dc,
    emissiveIntensity: 0.3,
  });
  const beat = patches.get(old)!.hook!;
  return patch(
    m,
    (s) => {
      beat(s);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec3 vCc; varying vec2 vMuv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vCc = color.rgb; vMuv = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCc; varying vec2 vMuv; float cavU = 1.; vec3 wing_ = vec3(1.);')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `float hf_ = sampledDiffuseColor.g, fu_ = abs(fract(vMuv.x*8.)*2.-1.);
          // each feather is lit along its middle and dim at its edges, dark where it goes under the next, bright at its tip
          wing_ = vec3(clamp((sampledDiffuseColor.r-.62)*2.6+.42,.2,1.1)*mix(.72,1.08,hf_)*mix(1.04,.62,smoothstep(.35,1.,fu_))*(.80+.36*vCc.g))*mix(vec3(.30,.27,.27),vec3(1.),vCc.r*vCc.r)*mix(vec3(1.),vec3(1.10,1.05,.96),smoothstep(.72,1.,vCc.b));
          diffuseColor.rgb = diffuse*min(wing_,vec3(1.)); cavU = mix(.45,1.,vCc.r)*mix(.8,1.,hf_)*mix(1.,.7,smoothstep(.5,1.,fu_));`,
        )
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= wing_*wing_;')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `{ vec2 e = 1.2/vec2(textureSize(map,0)); float nr = smoothstep(9.,2.,length(vViewPosition)); vec2 g = vec2(texture2D(map,vMuv+vec2(e.x,0.),uBias).g-texture2D(map,vMuv-vec2(e.x,0.),uBias).g,texture2D(map,vMuv+vec2(0.,e.y),uBias).g-texture2D(map,vMuv-vec2(0.,e.y),uBias).g)*nr;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMuv), uy = dFdy(vMuv); vec3 r1 = cross(py,normal), r2 = cross(normal,px); vec3 T = r1*ux.x+r2*uy.x, B = r1*ux.y+r2*uy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-16)); normal = normalize(normal-(T*g.x+B*g.y)*im*2.4); }`,
        );
    },
    'wingU',
  );
}
