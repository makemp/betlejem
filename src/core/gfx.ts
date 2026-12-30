// Renderer and post: MSAA HDR -> ambient occlusion -> bloom -> filmic grade (that slightly overripe 2006 RPG bloom).
import * as THREE from 'three';
import { LIGHT } from './device.ts';
import type { Ultra } from './ultra/index.ts';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const qs = new THREE.Scene();
qs.add(quad);
const qc = new THREE.Camera();
const pass = (fs: string, uniforms: Record<string, THREE.IUniform>, o: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...o });
export class Gfx {
  onresize: ((aspect: number) => void) | null = null;
  readonly r: THREE.WebGLRenderer;
  scale: number;
  levels: number;
  w = 0;
  h = 0;
  aspect = 1;
  stats = { calls: 0, tris: 0 };
  readonly final: THREE.ShaderMaterial;
  /** draws instead of everything below when the player has chosen it */
  ultra: Ultra | null = null;
  private ao: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private main: THREE.WebGLRenderTarget;
  private a1: THREE.WebGLRenderTarget;
  private a2: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget[] = [];
  private rts: THREE.WebGLRenderTarget[] = [];
  constructor(canvas: HTMLCanvasElement) {
    const r = (this.r = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.info.autoReset = false;
    this.scale = Math.min(devicePixelRatio, 1.5);
    this.levels = LIGHT ? 5 : 6;
    this.ao = pass(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tD; uniform mat4 iP, P; uniform vec2 px; uniform float t;
      vec3 vp(vec2 u){ float z = texture2D(tD,u).r; vec4 p = iP*vec4(u*2.-1.,z*2.-1.,1.); return p.xyz/p.w; }
      void main(){ vec3 p = vp(vUv); if(p.z<-160.){ gl_FragColor=vec4(1.); return; } vec3 dx = vp(vUv+vec2(px.x,0.))-p, dx2 = p-vp(vUv-vec2(px.x,0.)), dy = vp(vUv+vec2(0.,px.y))-p, dy2 = p-vp(vUv-vec2(0.,px.y)); if(abs(dx2.z)<abs(dx.z)) dx=dx2; if(abs(dy2.z)<abs(dy.z)) dy=dy2; vec3 n = normalize(cross(dx,dy));
        float a = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832, occ = 0.; float R = clamp(-p.z*.05,.22,1.1), sr = R*P[1][1]*.5/-p.z; const int N = 11;
        for(int i=0;i<N;i++){ float f = (float(i)+.5)/float(N), an = a+f*6.2832*2.76; vec2 u = vUv+vec2(cos(an)*P[0][0]/P[1][1],sin(an))*sr*f; vec3 v = vp(u)-p; float d2 = dot(v,v); occ += max(dot(v,n)-.02-.0012*-p.z,0.)/(d2+.012)*smoothstep(R*R*1.7,0.,d2)*R; }
        gl_FragColor = vec4(clamp(1.-occ*1.35/float(N)*2.2,0.,1.), -p.z, 0., 1.); }`,
      {
        tD: { value: null },
        iP: { value: new THREE.Matrix4() },
        P: { value: new THREE.Matrix4() },
        px: { value: new THREE.Vector2() },
        t: { value: 0 },
      },
    );
    this.blur = pass(
      /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec2 c = texture2D(t,vUv).rg; float s = c.r, w = 1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q = texture2D(t,vUv+d*float(i)).rg; float k = exp(-abs(q.g-c.g)/(.03*c.g+.05)*2.)*exp(-float(i*i)*.1); s += q.r*k; w += k; } gl_FragColor = vec4(s/w,c.g,0.,1.); }`,
      { t: { value: null }, d: { value: new THREE.Vector2() } },
    );
    this.down = pass(
      /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(float x,float y){ vec3 c = min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(60.)); if(first>.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.35,1.6,l)*.85+.10; c /= 1.+l*.06; } return c; }
      void main(){ vec3 e = s(0.,0.); vec3 r = e*.125+(s(-2.,2.)+s(2.,2.)+s(-2.,-2.)+s(2.,-2.))*.03125+(s(0.,2.)+s(-2.,0.)+s(2.,0.)+s(0.,-2.))*.0625+(s(-1.,1.)+s(1.,1.)+s(-1.,-1.)+s(1.,-1.))*.125; gl_FragColor = vec4(max(r,0.),1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } },
    );
    this.up = pass(
      /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 r = texture2D(t,vUv).rgb*4.; r += (texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*2.; r += texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb; gl_FragColor = vec4(r/16.*k,1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } },
      { blending: THREE.AdditiveBlending, transparent: true },
    );
    this.final = pass(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tC, tB, tA; uniform float expo, bloom, dawn, fade, time, aspect, white, bars, sat; uniform vec3 tint;
      vec3 aces(vec3 x){ const mat3 a = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
      void main(){ vec3 c = texture2D(tC,vUv).rgb; 
#ifndef LITE
        vec2 ao = texture2D(tA,vUv).rg; c *= mix(1.,mix(.18,1.,ao.r),exp(-ao.g*.014));
#endif
        c += texture2D(tB,vUv).rgb*bloom; vec2 q = vUv-.5; float v = dot(q*vec2(min(aspect,1.7),1.15),q*vec2(min(aspect,1.7),1.15)); c *= 1.-smoothstep(.12,.95,v)*.62; c = c*expo+white*vec3(1.,.93,.8)*1.6; c = aces(c);
        float l = dot(c,vec3(.2126,.7152,.0722)); c = mix(vec3(l),c,sat); vec3 sh = mix(vec3(.90,1.0,1.10),vec3(1.0,.97,1.02),dawn), hi = mix(vec3(1.05,1.,.93),vec3(1.06,1.,.90),dawn); c *= mix(sh,hi,smoothstep(.05,.65,l)); c = mix(c, c*c*(3.-2.*c), .22); c *= tint;
        c = pow(max(c,0.),vec3(1./2.2)); c += (h(vUv*913.)-.5)*.018; float b = bars*.115; c *= step(b,vUv.y)*step(vUv.y,1.-b); gl_FragColor = vec4(c*(1.-fade),1.); }`,
      {
        tC: { value: null },
        tB: { value: null },
        tA: { value: null },
        expo: { value: 1.25 },
        bloom: { value: LIGHT ? 0.71 : 0.62 }, // the light version has no half-size step to add up
        dawn: { value: 0 },
        fade: { value: 0 },
        time: { value: 0 },
        aspect: { value: 1 },
        white: { value: 0 },
        bars: { value: 0 },
        sat: { value: 1.14 },
        tint: { value: new THREE.Color(1, 1, 1) },
      },
      LIGHT ? { defines: { LITE: '' } } : {},
    );
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.w = Math.max(2, Math.round(w * this.scale));
    this.h = Math.max(2, Math.round(h * this.scale));
    this.r.setPixelRatio(this.scale);
    this.r.setSize(w, h, false);
    this.aspect = w / h;
    for (const t of this.rts) t.dispose();
    const small = LIGHT && this.r.extensions.has('EXT_color_buffer_float'); // half the memory traffic of half floats
    const mk = (a: number, b: number, o: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), {
        type: THREE.HalfFloatType,
        ...(small ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : {}),
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        ...o,
      });
    if (LIGHT) {
      this.main = mk(this.w, this.h, { samples: 2, depthBuffer: true });
      this.b = [];
      for (let i = 0, k = 4; i < this.levels; i++, k *= 2) this.b.push(mk(this.w / k, this.h / k));
      this.rts = [this.main, ...this.b];
      this.onresize?.(this.aspect);
      return;
    }
    this.main = mk(this.w, this.h, {
      samples: 4,
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(this.w, this.h, THREE.UnsignedIntType),
    });
    this.a1 = mk(this.w / 2, this.h / 2);
    this.a2 = mk(this.w / 2, this.h / 2);
    this.b = [];
    for (let i = 0, a = this.w / 2, b = this.h / 2; i < this.levels; i++, a /= 2, b /= 2) this.b.push(mk(a, b));
    this.rts = [this.main, this.a1, this.a2, ...this.b];
    this.onresize?.(this.aspect);
  }
  private blit(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) {
    quad.material = m;
    this.r.setRenderTarget(t);
    this.r.autoClear = false;
    this.r.render(qs, qc);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    if (this.ultra) return this.ultra.render(scene, cam, time);
    const r = this.r;
    r.info.reset();
    r.autoClear = true;
    r.setRenderTarget(this.main);
    r.render(scene, cam);
    this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    if (!LIGHT) this.occlude(cam);
    this.bloom(this.main, this.b);
    const f = this.final.uniforms;
    f.tC.value = this.main.texture;
    f.tB.value = this.b[0].texture;
    f.tA.value = LIGHT ? null : this.a1.texture;
    f.time.value = time % 10;
    f.aspect.value = this.aspect;
    this.blit(this.final, null);
  }
  /** what is bright spills over: smaller and smaller copies, added back up into the first */
  bloom(src: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget[]) {
    b.forEach((t, i) => {
      const d = this.down.uniforms;
      d.t.value = src.texture;
      d.px.value.set(1 / src.width, 1 / src.height);
      d.first.value = i ? 0 : 1;
      this.blit(this.down, t);
      src = t;
    });
    for (let i = this.levels - 1; i > 0; i--) {
      const u = this.up.uniforms;
      u.t.value = b[i].texture;
      u.px.value.set(1 / b[i].width, 1 / b[i].height);
      u.k.value = [0, 0.85, 0.8, 0.78, 0.75, 0.7][LIGHT ? i + 1 : i];
      this.blit(this.up, b[i - 1]);
    }
  }
  /** where the light has trouble reaching: worked out from depth at half size, then blurred along both axes */
  private occlude(cam: THREE.PerspectiveCamera) {
    const a = this.ao.uniforms;
    a.tD.value = this.main.depthTexture;
    a.P.value.copy(cam.projectionMatrix);
    a.iP.value.copy(cam.projectionMatrixInverse);
    a.px.value.set(2 / this.w, 2 / this.h);
    this.blit(this.ao, this.a1);
    const b = this.blur.uniforms;
    b.t.value = this.a1.texture;
    b.d.value.set(2 / this.w, 0);
    this.blit(this.blur, this.a2);
    b.t.value = this.a2.texture;
    b.d.value.set(0, 2 / this.h);
    this.blit(this.blur, this.a1);
  }
}
