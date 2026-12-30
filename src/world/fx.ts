import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { U } from '../core/env.ts';
import { rng, MANGER } from './layout.ts';
import { emitters, type Emitter } from './town.ts';
const ADD = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendEquation: THREE.AddEquation,
};
/** few real lights follow the many flames that matter most right now */
export class LightPool {
  private L: { p: THREE.PointLight; e: Emitter | null; k: number }[];
  constructor(scene: THREE.Scene, n = 7) {
    this.L = Array.from({ length: n }, () => {
      const p = new THREE.PointLight(0xffa050, 0, 12, 1.3);
      scene.add(p);
      return { p, e: null, k: 0 };
    });
  }
  update(dt: number, t: number, focus: THREE.Vector3, cam: THREE.Vector3) {
    const s = emitters
      .map((e): [Emitter, number, number] => {
        const d = Math.min(
          Math.hypot(e.x - focus.x, e.y - focus.y, e.z - focus.z),
          Math.hypot(e.x - cam.x, e.y - cam.y, e.z - cam.z) * 1.15,
        );
        return [e, (((e.i + 6) * e.r) / (4 + d * d)) * (this.L.some((l) => l.e === e) ? 1.35 : 1), d];
      })
      .filter((a) => a[2] < 62)
      .sort((a, b) => b[1] - a[1])
      .slice(0, this.L.length)
      .map((a) => a[0]);
    for (const l of this.L) {
      if (l.e && !s.includes(l.e)) {
        l.k -= dt * 3;
        if (l.k <= 0) {
          l.e = null;
          l.k = 0;
        }
      } else if (l.e) l.k = Math.min(1, l.k + dt * 2.5);
    }
    for (const e of s)
      if (!this.L.some((l) => l.e === e)) {
        const f = this.L.find((l) => !l.e);
        if (f) {
          f.e = e;
          f.k = 0;
        }
      }
    for (const l of this.L) {
      const e = l.e;
      if (!e) {
        l.p.intensity = 0;
        continue;
      }
      const f =
        e.kind === 'window'
          ? 1
          : 0.86 + 0.1 * Math.sin(t * 11 + e.x * 9) * Math.sin(t * 7.3 + e.z) + 0.06 * Math.sin(t * 23 + e.x);
      l.p.position.set(
        e.x + (e.ox ?? 0) + (e.kind === 'fire' ? Math.sin(t * 9) * 0.05 : 0),
        e.y + (e.kind === 'fire' ? 0.75 + Math.sin(t * 13) * 0.04 : 0.05),
        e.z + (e.oz ?? 0),
      );
      l.p.color.setRGB(...e.c);
      l.p.distance = e.r;
      l.p.intensity = e.i * 0.52 * f * l.k * (e.k ?? 1);
    }
  }
}
const BB = /* glsl */ `vec4 bill(vec3 c, vec2 q, float cyl){ vec4 v = viewMatrix*vec4(c,1.); if(cyl>.5){ vec3 up = (viewMatrix*vec4(0.,1.,0.,0.)).xyz; vec3 r = normalize(cross(up,vec3(0.,0.,1.))); v.xyz += r*q.x+up*q.y; } else v.xy += q; return v; }`;
type Attr = [name: string, data: number[], size: number];
export class Fx {
  /** strength of the beam from the star, and of the rays around the Child */
  readonly beamK = { value: 0.55 };
  readonly rayK = { value: 0 };
  constructor(scene: THREE.Scene) {
    const list = emitters.filter((e) => ['fire', 'torch', 'lamp'].includes(e.kind)),
      SZ: Record<string, number[]> = { fire: [1.15, 1.5], torch: [0.34, 0.62], lamp: [0.1, 0.2] };
    const mk = (n: number, attrs: Attr[], vs: string, fs: string, extra: { uniforms?: Record<string, THREE.IUniform> } = {}) => {
      const g = new THREE.InstancedBufferGeometry(),
        q = new THREE.PlaneGeometry(1, 1);
      g.index = q.index;
      g.attributes.position = q.attributes.position;
      g.attributes.uv = q.attributes.uv;
      for (const [k, a, s] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), s));
      g.instanceCount = n;
      const m = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          uniforms: { ...U, ...(extra.uniforms ?? {}) },
          vertexShader: BB + vs,
          fragmentShader: fs,
          ...ADD,
        }),
      );
      m.frustumCulled = false;
      m.renderOrder = 5;
      scene.add(m);
      return m;
    };
    mk(
      list.length,
      [
        ['iP', list.flatMap((e) => [e.x, e.y - (e.kind === 'fire' ? 0.28 : 0.1), e.z, e.x * 3.1 + e.z]), 4],
        ['iS', list.flatMap((e) => SZ[e.kind]), 2],
      ],
      `attribute vec4 iP; attribute vec2 iS; varying vec2 vU; varying float vPh; void main(){ vU = uv; vPh = iP.w; gl_Position = projectionMatrix*bill(iP.xyz,vec2(position.x*iS.x,(position.y+.5)*iS.y),1.); }`,
      /* glsl */ `varying vec2 vU; varying float vPh; uniform float uTime; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p = vU*2.-1.; float t = uTime*1.5+vPh; float y = vU.y; float w = n(vec2(p.x*1.6+vPh,y*2.6-t*2.2))*.6+n(vec2(p.x*3.6,y*5.-t*3.6))*.4; float x = p.x+(w-.5)*1.1*y; float body = 1.-smoothstep(.0,.62*(1.-y*.85)*smoothstep(-.06,.16,y),abs(x)); float f = body*smoothstep(1.,.35,y+(w-.5)*.9); f = pow(clamp(f*1.5,0.,1.),1.35); vec3 c = mix(vec3(1.4,.20,.02),vec3(2.6,1.0,.18),smoothstep(.15,.6,f)); c = mix(c,vec3(3.6,2.4,1.0),smoothstep(.55,1.,f)); gl_FragColor = vec4(c*f*.55,1.); }`,
    );
    const gl = [...list, ...emitters.filter((e) => e.kind === 'window')];
    mk(
      gl.length,
      [
        ['iP', gl.flatMap((e) => [e.x, e.y + 0.12, e.z, e.x * 3.1 + e.z]), 4],
        [
          'iS',
          gl.flatMap((e) =>
            e.kind === 'fire' ? [5.5, 0.16] : e.kind === 'torch' ? [3.0, 0.2] : e.kind === 'lamp' ? [1.7, 0.2] : [2.4, 0.1],
          ),
          2,
        ],
      ],
      `attribute vec4 iP; attribute vec2 iS; varying vec2 vU; varying float vK; uniform float uTime,uDawn; void main(){ vU = uv*2.-1.; vK = iS.y*(.9+.1*sin(uTime*9.+iP.w))*(1.-uDawn*.7); vec4 v = bill(iP.xyz,position.xy*iS.x,0.); v.z += .5; vK *= smoothstep(140.,20.,-v.z); gl_Position = projectionMatrix*v; }`,
      `varying vec2 vU; varying float vK; void main(){ float r = 1.-min(length(vU),1.); gl_FragColor = vec4(vec3(1.,.50,.18)*r*r*r*vK*1.6,1.); }`,
    );
    // sparks over the camp fire + dust and fireflies around the wanderer
    const R = rng(3),
      F = emitters.find((e) => e.kind === 'fire')!,
      ns = 46;
    mk(
      ns,
      [['iP', Array.from({ length: ns }, () => [R(), R(), R(), R()]).flat(), 4]],
      `attribute vec4 iP; uniform vec3 uO; uniform float uTime; varying float vA; varying vec2 vU; void main(){ vU = uv*2.-1.; float t = fract(uTime*(.18+iP.w*.2)+iP.x); vec3 p = uO+vec3((iP.y-.5)*.6+sin(uTime*1.3+iP.x*30.)*.35*t, t*3.4, (iP.z-.5)*.6+cos(uTime*1.1+iP.y*30.)*.35*t); vA = (1.-t)*smoothstep(0.,.08,t); gl_Position = projectionMatrix*bill(p,position.xy*.026,0.); }`,
      `varying float vA; varying vec2 vU; void main(){ float r = 1.-min(length(vU),1.); gl_FragColor = vec4(vec3(5.,1.6,.3)*r*vA,1.); }`,
      { uniforms: { uO: { value: new THREE.Vector3(F.x, F.y, F.z) } } },
    );
    const nm = LIGHT ? 70 : 170;
    mk(
      nm,
      [['iP', Array.from({ length: nm }, () => [R(), R(), R(), R()]).flat(), 4]],
      `attribute vec4 iP; uniform float uTime,uDawn; varying vec4 vC; varying vec2 vU; void main(){ vU = uv*2.-1.; vec3 B = vec3(26.,7.,26.), c = cameraPosition; vec3 p = iP.xyz*B+vec3(sin(uTime*.31+iP.w*40.)*.9+uTime*.12,sin(uTime*.47+iP.x*50.)*.5,cos(uTime*.27+iP.y*60.)*.9); p = mod(p-c+B*.5,B)-B*.5+c; float d = distance(p,c); float fire = step(.80,iP.w); float bl = pow(.5+.5*sin(uTime*(1.2+iP.x)+iP.y*40.),5.); vC = mix(vec4(vec3(.55,.68,.95)*.12*(1.-uDawn)+vec3(1.6,1.0,.5)*uDawn*.5,1.), vec4(vec3(1.5,1.9,.45)*bl*1.3*(1.-uDawn),1.), fire); vC.rgb *= smoothstep(13.,5.,d)*smoothstep(.5,1.6,d); gl_Position = projectionMatrix*bill(p,position.xy*mix(.022,.05,fire),0.); }`,
      `varying vec4 vC; varying vec2 vU; void main(){ float r = 1.-min(length(vU),1.); gl_FragColor = vec4(vC.rgb*r*r,1.); }`,
    );
    // light falling from the star on to the roof
    mk(
      3,
      [['iP', [0, 9, 0.16, 0, 1.2, 3.2, 0.3, 1, -1.0, 4.6, 0.24, 2], 4]],
      `attribute vec4 iP; uniform vec3 uA,uB; varying vec2 vU; varying float vK; void main(){ vU = uv; vK = iP.z; vec3 c = mix(uA,uB,uv.y); c.x += iP.x*(1.-uv.y); vec4 v = viewMatrix*vec4(c,1.); v.x += position.x*mix(iP.y,iP.y*.08,uv.y); vK *= smoothstep(6.,26.,-v.z); gl_Position = projectionMatrix*v; }`,
      `varying vec2 vU; varying float vK; uniform float uTime,uK; void main(){ float x = 1.-abs(vU.x*2.-1.); float s = .8+.2*sin(vU.x*23.+uTime*.4)*sin(vU.x*51.-uTime*.27); gl_FragColor = vec4(vec3(.85,.88,1.)*pow(max(x,0.),2.2)*s*vK*uK*smoothstep(0.,.05,vU.y)*mix(1.,.25,vU.y)*.55,1.); }`,
      {
        uniforms: {
          uA: { value: new THREE.Vector3(MANGER[0], 14, MANGER[1] + 1) },
          uB: { value: new THREE.Vector3(MANGER[0], 96, MANGER[1] - 34) },
          uK: this.beamK,
        },
      },
    );
    mk(
      7,
      [['iP', Array.from({ length: 7 }, (_, i) => [i * 0.9 + 0.3, 0.35 + R() * 0.5, 5 + R() * 4, R()]).flat(), 4]],
      `attribute vec4 iP; uniform vec3 uO; varying vec2 vU; varying float vK; uniform float uTime; void main(){ vU = uv; vK = .5+.5*sin(uTime*.5+iP.w*30.); float a = iP.x+uTime*.03; vec3 d = normalize(vec3(cos(a),.55+iP.w*.6,sin(a)*.7)); vec4 v0 = viewMatrix*vec4(uO,1.), v1 = viewMatrix*vec4(uO+d*iP.z,1.); vec2 dir = normalize(v1.xy-v0.xy+1e-4), n = vec2(-dir.y,dir.x); vec4 v = mix(v0,v1,uv.y); v.xy += n*position.x*mix(.05,iP.y*2.2,uv.y); gl_Position = projectionMatrix*v; }`,
      `varying vec2 vU; varying float vK; uniform float uK; void main(){ float x = 1.-abs(vU.x*2.-1.); gl_FragColor = vec4(vec3(1.,.80,.48)*max(x,0.)*max(x,0.)*pow(max(1.-vU.y,0.),1.6)*vK*uK*.24*smoothstep(.0,.22,vU.y),1.); }`,
      { uniforms: { uO: { value: new THREE.Vector3(MANGER[0], 13.45, MANGER[1]) }, uK: this.rayK } },
    );
  }
}
