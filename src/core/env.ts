// Sky, light and air. One number, `dawn` (0 night .. 1 sunrise), drives everything.
import * as THREE from 'three';
import { LIGHT } from './device.ts';
import { STAR, lerp, smooth } from '../world/layout.ts';
export const U = {
  // shared by every material
  uTime: { value: 0 },
  uDawn: { value: 0 },
  uStar: { value: 1 },
  uGlory: { value: 0 },
  /** animals: how frightened, and how far they lift their heads */
  uAwe: { value: new THREE.Vector2() },
  uFogCol: { value: new THREE.Color() },
  uFogGlow: { value: new THREE.Color() },
  uGlowDir: { value: new THREE.Vector3() },
  uFogDen: { value: 0.0052 },
  uSunDir: { value: new THREE.Vector3() },
  uSunCol: { value: new THREE.Color() },
  uWind: { value: 1 },
  uPlayer: { value: new THREE.Vector3() },
  uStarDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() },
};
interface Light {
  zen: number[];
  hor: number[];
  glow: number[];
  sun: [number, number, number];
  sunI: number;
  fog: number[];
  fogGlow: number[];
  den: number;
  env: number;
  dir: [number, number, number];
}
const NIGHT: Light = {
  zen: [0.012, 0.026, 0.075],
  hor: [0.055, 0.115, 0.215],
  glow: [0.2, 0.17, 0.2],
  sun: [0.52, 0.7, 1.05],
  sunI: 3.1,
  fog: [0.036, 0.07, 0.125],
  fogGlow: [0.12, 0.125, 0.165],
  den: 0.0046,
  env: 2.1,
  dir: [0.55, 0.62, 0.56],
};
const DAWN: Light = {
  zen: [0.17, 0.33, 0.66],
  hor: [0.98, 0.66, 0.42],
  glow: [2.2, 1.15, 0.5],
  sun: [1.0, 0.7, 0.42],
  sunI: 4.6,
  fog: [0.56, 0.48, 0.46],
  fogGlow: [1.5, 0.86, 0.45],
  den: 0.0038,
  env: 0.95,
  dir: [0.86, 0.23, 0.46],
};
export const skyU = {
  zen: { value: new THREE.Color() },
  hor: { value: new THREE.Color() },
  glow: { value: new THREE.Color() },
  sunDir: U.uSunDir,
  glowDir: U.uGlowDir,
  dawn: U.uDawn,
  time: U.uTime,
  starDir: U.uStarDir,
  star: U.uStar,
  glory: U.uGlory,
  stars: { value: 1 },
};
export const SKY = /* glsl */ `
uniform vec3 zen, hor, glow, sunDir, glowDir, starDir; uniform float dawn, time, star, glory, stars; varying vec3 vDir;
float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n3(p); p=p*2.07+3.1; a*=.5; } return s; }
vec3 starField(vec3 d, float sc, float th){ vec3 p = d*sc, i = floor(p), f = fract(p)-.5; float h = h31(i); if(h<th) return vec3(0.); vec3 o = vec3(h31(i+3.),h31(i+7.),h31(i+11.))-.5; float r = length(f-o*.6); float b = pow((h-th)/(1.-th),3.)*2.4+.25; float tw = .75+.25*sin(time*(1.5+4.*o.x)+h*400.); return mix(vec3(1.,.86,.7),vec3(.72,.85,1.),h31(i+5.))*b*tw*smoothstep(.13,.0,r); }
void main(){
  vec3 d = normalize(vDir); float y = max(d.y, 0.); float g = pow(max(dot(normalize(d*vec3(1.,.35,1.)), normalize(glowDir*vec3(1.,.35,1.))),0.), 3.);
  vec3 c = mix(hor, zen, 1.-pow(1.-y, 3.2)); c += glow*g*pow(1.-y, 7.)*.9;
  float cover = fb(vec3(d.xz/(y+.22)*1.15+vec2(time*.004,0.), 1.)); float cl = smoothstep(.50,.78,cover)*smoothstep(.02,.2,d.y); float mil = pow(max(1.-abs(dot(d,normalize(vec3(.62,.28,-.55)))),0.),9.);
  float nightK = (1.-dawn)*stars;
  c += nightK*(1.-cl*.85)*(starField(d,120.,.962)+starField(d,210.,.975)*.6)*smoothstep(-.02,.14,d.y)*1.3;
  c += nightK*mil*vec3(.10,.13,.21)*fb(d*7.)*smoothstep(0.,.3,d.y)*1.2;
  float md = dot(d,sunDir); // moon by night, sun at dawn
  vec3 moon = vec3(.86,.93,1.)*smoothstep(.99955,.99972,md)*3.2*(.72+.4*n3(d*95.)); c += nightK*(moon + vec3(.25,.36,.55)*pow(max(md,0.),160.)*.55 + vec3(.10,.15,.25)*pow(max(md,0.),14.)*.45);
  c += dawn*(vec3(1.,.72,.42)*(smoothstep(.9994,.9998,md)*30.+pow(max(md,0.),220.)*2.2+pow(max(md,0.),18.)*.45));
  vec3 clc = mix(mix(vec3(.035,.055,.10),vec3(.16,.2,.29),pow(max(md,0.),5.)), mix(vec3(.62,.42,.40),vec3(1.9,1.1,.62),pow(max(md*.5+.5,0.),4.)), dawn); c = mix(c, clc, cl*.72);
  // the star of Bethlehem
  vec3 sr = normalize(cross(starDir,vec3(0.,1.,0.))), su = cross(sr,starDir); vec2 q = vec2(dot(d,sr),dot(d,su)); float r = length(q), fr = step(0.,dot(d,starDir)); float pul = .92+.08*sin(time*1.7);
  float ray = exp(-abs(q.x)*620.)*exp(-abs(q.y)*(q.y<0.?11.:20.))+exp(-abs(q.y)*620.)*exp(-abs(q.x)*22.); vec2 q2 = mat2(.7071,.7071,-.7071,.7071)*q; ray += .3*(exp(-abs(q2.x)*760.)*exp(-abs(q2.y)*46.)+exp(-abs(q2.y)*760.)*exp(-abs(q2.x)*46.));
  c += fr*star*pul*(vec3(1.,.93,.78)*(exp(-r*r*52000.)*26.+ray*2.6)+vec3(.62,.72,1.)*exp(-r*24.)*.34+vec3(1.,.8,.5)*exp(-r*90.)*.9);
  c += glory*vec3(1.,.82,.5)*(pow(max(dot(d,starDir),0.),7.)*.9);
  c = mix(c, hor*.55, smoothstep(0.,-.25,d.y)); gl_FragColor = vec4(c,1.);
}`;
/** fewer octaves of cloud and one layer of stars */
const SKY_LIGHT = SKY.replace('i<5', 'i<3')
  .replace('+starField(d,210.,.975)*.6', '*1.25')
  .replace('*fb(d*7.)*', '*(.25+.5*n3(d*9.))*');
const MAP = LIGHT ? 1024 : 2048; // shadow map
export const FOG_PARS = /* glsl */ `
uniform vec3 uFogCol, uFogGlow, uGlowDir, uSunDir, uSunCol; uniform float uFogDen, uTime, uDawn;
vec3 airFog(vec3 col, vec3 v){ float d = length(v); vec3 rd = v/max(d,.001); float k = .045; float a = rd.y*k; float hf = exp(-max(cameraPosition.y-9.,-6.)*k); float od = uFogDen*hf*(abs(a)>1e-4 ? (1.-exp(-d*a))/a : d); float f = 1.-exp(-max(od,0.)*(1.+d*.0035)); vec3 fc = mix(uFogCol, uFogGlow, pow(max(dot(normalize(rd*vec3(1.,.4,1.)),normalize(uGlowDir*vec3(1.,.4,1.))),0.),4.)*.9); return mix(col, fc, clamp(f,0.,.97)); }
`;
/** What the Ultra picture changes in the materials; null for every other setting. Filled in by ultra/index.ts. */
export interface UltraParts {
  /** writes the surface down instead of lighting it */
  surface: (s: Shader, key: string, m: THREE.Material) => void;
  /** texture functions, ground and masonry with real relief */
  arr: string;
  ground: string;
  stone: string;
  uniforms: Record<string, THREE.IUniform>;
}
export const ultra: { parts: UltraParts | null } = { parts: null };
/** how each material was made, so that one can be copied together with its shader */
export const patches = new WeakMap<THREE.Material, { hook?: ((s: Shader) => void) | null; key: string }>();
export const viewToWorld = '(vec4(-vViewPosition,0.)*viewMatrix).xyz';
/** adds shared uniforms + atmospheric fog; `hook(shader)` may edit further */
export type Shader = THREE.WebGLProgramParametersWithUniforms;
export function patch<M extends THREE.Material>(mat: M, hook?: ((s: Shader) => void) | null, key = ''): M {
  patches.set(mat, { hook, key });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    hook?.(s);
    if (ultra.parts && key !== 'water') return ultra.parts.surface(s, key, mat);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FOG_PARS)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = airFog(gl_FragColor.rgb, ${viewToWorld});`);
  };
  mat.customProgramCacheKey = () => (ultra.parts ? 'u' + (mat.userData.was ? 'm' : '') + (mat.userData.sheer ? 's' : '') + (mat.userData.glows ? 'g' : '') : 'p') + key;
  (mat as M & { fog: boolean }).fog = false;
  return mat;
}
/** Lets a light's shadow follow `focus` in steps of whole texels, so that edges stay still. */
export function aim(light: THREE.DirectionalLight, r: number, map: number, focus: THREE.Vector3, far = 95) {
  const t = light.target.position,
    st = (r * 2) / map,
    L = U.uSunDir.value;
  ax.crossVectors(L, THREE.Object3D.DEFAULT_UP).normalize();
  ay.crossVectors(ax, L);
  const a = Math.round(focus.dot(ax) / st) * st,
    b = Math.round(focus.dot(ay) / st) * st,
    c = focus.dot(L);
  t.copy(ax).multiplyScalar(a).addScaledVector(ay, b).addScaledVector(L, c);
  light.position.copy(t).addScaledVector(L, far);
  light.target.updateMatrixWorld();
}
const ax = new THREE.Vector3(),
  ay = new THREE.Vector3();
export class Env {
  dawn = 0;
  readonly sun: THREE.DirectionalLight;
  private r = 0;
  private baked = -1;
  private rt?: THREE.WebGLRenderTarget;
  private sky: THREE.Mesh;
  private envScene: THREE.Scene;
  private pmrem: THREE.PMREMGenerator;
  constructor(
    renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
  ) {
    const geo = new THREE.SphereGeometry(1, 48, 32),
      mk = (st: number) =>
        new THREE.ShaderMaterial({
          uniforms: { ...skyU, stars: { value: st } },
          side: THREE.BackSide,
          depthWrite: false,
          depthTest: true,
          fragmentShader: LIGHT ? SKY_LIGHT : SKY,
          vertexShader:
            'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position = p.xyww; }',
        });
    this.sky = new THREE.Mesh(geo, mk(1));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = LIGHT ? 4 : -10; // last, it is only worked out where nothing hides it
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    const e = new THREE.Mesh(geo, mk(0));
    e.scale.setScalar(10);
    e.material.vertexShader =
      'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }';
    e.frustumCulled = false;
    this.envScene.add(e);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const s = (this.sun = new THREE.DirectionalLight(0xffffff, 1));
    s.castShadow = true;
    s.shadow.mapSize.set(MAP, MAP);
    const c = s.shadow.camera;
    c.near = 1;
    c.far = 190;
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.045;
    s.shadow.radius = 2.2;
    scene.add(s, s.target);
    this.size(LIGHT ? 22 : 34);
    this.set(0, true);
  }
  size(r: number) {
    if (this.r === r) return;
    this.r = r;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.updateProjectionMatrix();
  }
  set(k: number, force = false) {
    this.dawn = k;
    const C = (c: THREE.Color, a: number[], b: number[]) =>
      c.setRGB(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
    U.uDawn.value = k;
    C(skyU.zen.value, NIGHT.zen, DAWN.zen);
    C(skyU.hor.value, NIGHT.hor, DAWN.hor);
    C(skyU.glow.value, NIGHT.glow, DAWN.glow);
    C(U.uFogCol.value, NIGHT.fog, DAWN.fog);
    C(U.uFogGlow.value, NIGHT.fogGlow, DAWN.fogGlow);
    U.uFogDen.value = lerp(NIGHT.den, DAWN.den, k);
    // the moon sets and the sun rises: cross over at half-way, dimmed
    const dip = Math.abs(k - 0.5) * 2,
      src = k < 0.5 ? NIGHT : DAWN;
    U.uSunDir.value.set(...src.dir).normalize();
    if (k >= 0.5) ((U.uSunDir.value.y = lerp(0.06, 0.23, (k - 0.5) * 2)), U.uSunDir.value.normalize());
    this.sun.color.setRGB(...src.sun);
    this.sun.intensity = src.sunI * smooth(0, 0.8, dip);
    U.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    U.uGlowDir.value.set(0.86, 0.1, 0.46).normalize();
    this.scene.environmentIntensity = lerp(NIGHT.env, DAWN.env, k);
    U.uStar.value = lerp(1, 0.4, k);
    if (force || Math.abs(k - this.baked) > (LIGHT ? 0.14 : 0.07) || (k === 1 && this.baked !== 1)) {
      this.baked = k;
      const old = this.rt;
      this.rt = this.pmrem.fromScene(this.envScene, 0.02);
      this.scene.environment = this.rt.texture;
      old?.dispose();
    }
  }
  update(cam: THREE.Camera, focus: THREE.Vector3) {
    U.uStarDir.value.set(STAR[0] - cam.position.x, STAR[1] - cam.position.y * 0.5, STAR[2] - cam.position.z).normalize();
    aim(this.sun, this.r, MAP, focus);
  }
}
