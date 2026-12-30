// The Ultra picture, for computers with a strong graphics chip. It draws the same world with the same numbers as gfx.ts, but
// first writes down every surface (surface.ts), then lights each pixel once (light.glsl.ts). What that buys: shadows across the
// whole valley and from every fire, light that bounces, mist with moonbeams, stones with real depth, a camera with a lens.
import * as THREE from 'three';
import type { Gfx } from '../gfx.ts';
import { U, aim, patch, patches, skyU, ultra, type Env } from '../env.ts';
import type { World } from '../../world/world.ts';
import { emitters, type Emitter } from '../../world/town.ts';
import type { Land } from '../../world/terrain.ts';
import { CAMP, inTown, nearGrotto, pathDist } from '../../world/layout.ts';
import { V, loadHeights, parts } from './surface.ts';
import { makeTurf } from './turf.ts';
import { makeWater } from './water.ts';
import { lean, ready as thinReady, thin } from './thin.ts';
import { People } from './people.ts';
import { AIR, BLUR, BOUNCE, DIM, FINISH, HALF, LENS, LIGHT, LIGHTS, MIST, RESOLVE, SETTLE, SMOOTH } from './light.glsl.ts';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }';
type Uniforms = Record<string, THREE.IUniform>;
/** layers: solid things, what glows in the air above them, and what stands in the way of a fire's light */
const SOLID = 0,
  AIRY = 1,
  NEAR = 2;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** evenly scattered points, for shaking the camera by less than a pixel */
const halton = (i: number, b: number) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

/** a flame with a shadow map of its own */
interface Torch {
  light: THREE.PointLight;
  e: Emitter | null;
  k: number;
}
export interface Lens {
  focus: number;
  strength: number;
}

export class Ultra {
  /** set by the game: where to focus, and how open the lens is (0 for none) */
  readonly lens: Lens = { focus: 5, strength: 0 };
  readonly mist = { value: new THREE.Vector4(0.0014, 0.028, 1, 0) };
  /** How many pixels are really worked out, in millions. The rest of a large screen is filled in from the pictures before. */
  budget = 1.55;
  private density = 0.8;
  private r: THREE.WebGLRenderer;
  private frame = 0;
  private cut = 3;
  private w = 0;
  private h = 0;
  private W = 0;
  private H = 0;
  private rt = {} as Record<
    'g' | 'half' | 'halfWas' | 'dim' | 'raw' | 'gi' | 'giWas' | 'tmp' | 'mist' | 'lit' | 'air' | 'now' | 'was' | 'blur' | 'lens',
    THREE.WebGLRenderTarget
  >;
  private b: THREE.WebGLRenderTarget[] = [];
  private m: Record<string, THREE.ShaderMaterial> = {};
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private qs = new THREE.Scene();
  private qc = new THREE.Camera();
  private c: Uniforms;
  private sun1 = new THREE.DirectionalLight(0xffffff, 0);
  private sun2 = new THREE.DirectionalLight(0xffffff, 0);
  private top = new THREE.DirectionalLight(0xffffff, 0);
  private torches: Torch[] = [];
  private wasV = new THREE.Matrix4();
  private wasP = new THREE.Matrix4();
  private P = new THREE.Matrix4();
  private iP = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private wasEye = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private wasDir = new THREE.Vector3();
  private sunWas = new THREE.Vector3();
  private farAt = new THREE.Vector3(1e9, 0, 0);
  private movers: { m: THREE.Mesh; was: THREE.Matrix4; own: THREE.Material; first: THREE.Material | THREE.Material[] }[] = [];
  private skins = new Set<THREE.Skeleton>();
  private undo: (() => void)[] = [];
  private focus = 5;
  private turf: ReturnType<typeof makeTurf>;
  private stream: THREE.ShaderMaterial;

  static async create(gfx: Gfx, scene: THREE.Scene, env: Env, world: World) {
    const [people] = await Promise.all([
      // without them it is still Ultra, with the people everybody has
      People.load(scene, gfx.r).catch((e) => (console.error('no finer people', e), null)),
      loadHeights(),
      thinReady,
    ]);
    return new Ultra(gfx, scene, env, world, people);
  }

  private constructor(
    private gfx: Gfx,
    private scene: THREE.Scene,
    private env: Env,
    private world: World,
    private people: People | null,
  ) {
    this.r = gfx.r;
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
    const land = scene.userData.land as Land,
      vec = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
    for (const [l, map, far] of [
      [this.sun1, 2048, 190],
      [this.sun2, 2048, 700],
      [this.top, 2048, 200],
    ] as const) {
      l.castShadow = true;
      l.shadow.mapSize.set(map, map);
      l.shadow.camera.near = 1;
      l.shadow.camera.far = far;
      l.shadow.autoUpdate = false;
    }
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 12); // dark: it only draws the shadow, uLc has the light
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.camera.near = 0.3;
      light.shadow.camera.layers.set(NEAR);
      light.shadow.autoUpdate = false;
      this.torches.push({ light, e: null, k: 0 });
    }
    const v = (value: unknown = null) => ({ value });
    this.c = {
      ...V,
      ...U,
      ...skyU,
      tD: v(),
      tE: v(),
      tA: v(),
      tN: v(),
      tM: v(),
      tH: v(),
      uIP: v(this.iP),
      uP: v(this.P),
      uCam: v(new THREE.Matrix4()),
      uPx: v(new THREE.Vector2()),
      uEye: v(this.eye),
      uCut: v(0),
      tS0: v(),
      tS1: v(),
      tS2: v(),
      tTop: v(),
      uS0: v(env.sun.shadow.matrix),
      uS1: v(this.sun1.shadow.matrix),
      uS2: v(this.sun2.shadow.matrix),
      uTop: v(this.top.shadow.matrix),
      uSr: v(new THREE.Vector4(NEAR_R, MID_R, FAR_R, TOP_R)),
      tC0: v(),
      tC1: v(),
      tC2: v(),
      uCk: v(vec(3)),
      uLp: v(vec(LIGHTS)),
      uLc: v(vec(LIGHTS)),
      uLn: v(0),
      uKeyP: v(new THREE.Vector4()),
      uKeyC: v(new THREE.Vector4()),
      uSunL: U.uSunDir,
      uSunI: U.uSunCol,
      tEnv: v(),
      uEnv: v(1),
      uLod: v(6),
      tLand: v(landTexture(land)),
      uLand: v(new THREE.Vector4(land.X0 - STEP / 2, land.Z0 - STEP / 2, land.nx * STEP, land.nz * STEP)),
      tNoise: v(noiseTexture()),
      uMist: this.mist,
      uOut: v(new THREE.Vector2()),
      uIn: v(new THREE.Vector2()),
      uJit: v(new THREE.Vector2()),
      uTurn: v(new THREE.Matrix4()),
      uLens: v(new THREE.Vector4()),
    };
    this.c.tL = v();
    this.c.tV = v();
    this.turf = makeTurf(this.c);
    this.stream = makeWater(this.c);
    const F = gfx.final.uniforms;
    const mk = (name: string, fs: string, own: Uniforms = {}, o: THREE.ShaderMaterialParameters = {}) => {
      // each pass gets only what its text asks for
      const u: Uniforms = {},
        all: Uniforms = { ...this.c, ...own };
      for (const k in all) if (new RegExp(`\\b${k}\\b`).test(fs)) u[k] = all[k];
      this.m[name] = new THREE.ShaderMaterial({
        name,
        vertexShader: VS,
        fragmentShader: fs,
        uniforms: u,
        depthTest: false,
        depthWrite: false,
        ...o,
      });
    };
    mk('half', HALF);
    mk('dim', DIM, { t: v(), px: v(new THREE.Vector2()) });
    mk('bounce', BOUNCE, { tW: v() });
    mk('settle', SETTLE, { tNow: v(), tWas: v(), tHw: v(), uPx: v(new THREE.Vector2()) });
    mk('smooth', SMOOTH, { t: v(), d: v(new THREE.Vector2()) });
    mk('mist', MIST);
    mk('light', LIGHT, { tG: v() });
    mk('air', AIR);
    mk('resolve', RESOLVE, { tC: v(), tWas: v() });
    mk('blur', BLUR, { tC: v() });
    mk('lens', LENS, { t: v(), px: v(new THREE.Vector2()) });
    mk('finish', FINISH, { ...F, tC: v(), tB: v(), tF: v(), uSharp: v(0.13), uSoft: v(0) });
  }

  // ---- on and off
  /** Changes every material over. The caller sees to it that they are compiled before anyone looks. */
  on() {
    const { scene, env, r } = this,
      u = this.undo;
    ultra.parts = parts;
    if (this.people) u.push(this.people.on(this.eye));
    const type = r.shadowMap.type;
    r.shadowMap.type = THREE.BasicShadowMap; // bare depth: the softness is worked out in light.glsl.ts
    u.push(() => (r.shadowMap.type = type));
    const lights = [this.sun1, this.sun2, this.top, ...this.torches.map((t) => t.light)];
    for (const l of lights) scene.add(l);
    const redraw = () =>
      scene.traverse((o) => {
        const l = o as THREE.PointLight;
        if (l.isLight && l.castShadow) l.shadow.needsUpdate = true;
      });
    redraw();
    u.push(redraw);
    scene.add(this.sun1.target, this.sun2.target, this.top.target, this.turf.mesh);
    u.push(() => {
      for (const l of lights) l.removeFromParent();
      this.turf.mesh.removeFromParent();
      for (const t of [this.sun1, this.sun2, this.top]) t.target.removeFromParent();
    });
    // the ground cannot stand between the manger and anything
    const seen0 = this.world.child.shadow.camera.layers;
    seen0.set(NEAR);
    u.push(() => seen0.set(SOLID));
    const half = env.sun.shadow.camera.right;
    env.size(NEAR_R);
    u.push(() => env.size(half));
    const seen = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((o as THREE.PointLight).isLight) {
        o.layers.enable(AIRY);
        return;
      }
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material,
        glow = mat instanceof THREE.ShaderMaterial;
      if (m.userData.solid) return;
      if (mat.userData.water) {
        m.material = this.stream;
        u.push(() => (m.material = mat));
      }
      if (glow || mat.userData.water) {
        // the sky is worked out together with the light
        o.layers.set(mat.side === THREE.BackSide ? 5 : AIRY);
        u.push(() => o.layers.set(SOLID));
        return;
      }
      // a fire's light is stopped by people, walls and things, not by grass or leaves
      if (m.castShadow && !m.customDepthMaterial && !m.userData.ground) {
        o.layers.enable(NEAR);
        u.push(() => o.layers.set(SOLID));
      }
      // what hides the most is drawn first; the ground, dear because of its relief, only where it shows
      const order = m.userData.ground
        ? 3
        : m.geometry instanceof THREE.InstancedBufferGeometry
          ? 2
          : m.customDepthMaterial
            ? 1
            : 0;
      if (order) {
        const first = m.renderOrder;
        m.renderOrder = order;
        u.push(() => (m.renderOrder = first));
      }
      if (!seen.has(mat)) {
        seen.add(mat);
        // lit from inside: only the lanterns have glass
        mat.userData.glows = /_glass$/.test(mat.name);
        if (mat.transparent) {
          // soft edges are scattered dots here, which the smoothing over time makes soft again
          mat.userData.sheer = true;
          mat.transparent = false;
          const depth = mat.depthWrite;
          mat.depthWrite = true;
          u.push(() => {
            mat.userData.sheer = false;
            mat.transparent = true;
            mat.depthWrite = depth;
          });
        }
      }
      const s = (o as THREE.SkinnedMesh).skeleton;
      if (s) {
        this.remember(this.share1(o as THREE.SkinnedMesh));
        // strands of hair would fall out, so those stay as they are
        const back = mat.alphaTest > 0 || mat.userData.sheer || m.userData.done ? null : thin(o as THREE.SkinnedMesh, this.eye);
        if (back) u.push(back);
      } else {
        if (rides(o)) this.follow(m);
        const back = m.castShadow && !m.customDepthMaterial && !m.userData.ground && !(mat.alphaTest > 0) ? lean(m) : null;
        if (back) u.push(back);
      }
    });
    for (const m of seen) m.needsUpdate = true;
    u.push(() => seen.forEach((m) => (m.needsUpdate = true)));
    // straight down, once: nothing big ever moves
    const top = this.top,
      c = top.shadow.camera;
    c.left = c.bottom = -TOP_R;
    c.right = c.top = TOP_R;
    top.target.position.set(TOP_AT[0], 0, TOP_AT[1]);
    top.position.set(TOP_AT[0], 100, TOP_AT[1] + 0.01);
    top.shadow.needsUpdate = true;
    this.sizeOf(this.sun1, MID_R);
    this.sizeOf(this.sun2, FAR_R);
    this.farAt.set(1e9, 0, 0);
    this.w = 0;
    this.cut = 3;
  }
  off() {
    ultra.parts = null;
    for (const m of this.movers) {
      m.m.material = m.first;
      m.own.dispose();
    }
    this.movers = [];
    for (const s of this.skins) delete (s as { update?: unknown }).update;
    this.skins.clear();
    for (const f of this.undo.splice(0).reverse()) f();
    for (const t of [...Object.values(this.rt), ...this.b]) t.dispose();
    this.rt = {} as typeof this.rt;
    this.b = [];
  }
  private sizeOf(l: THREE.DirectionalLight, r: number) {
    const c = l.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.updateProjectionMatrix();
  }
  /** Shirt, cloak and skin come with a skeleton each, all moving alike. One will do: the others need not be sent every time. */
  private share1(m: THREE.SkinnedMesh) {
    const s = m.skeleton,
      same = [...this.skins].find(
        (k) =>
          k.bones.length === s.bones.length &&
          k.bones.every(
            (b, i) =>
              b === s.bones[i] && k.boneInverses[i].elements.every((e, j) => Math.abs(e - s.boneInverses[i].elements[j]) < 1e-5),
          ),
      );
    if (!same) return s;
    m.skeleton = same;
    this.undo.push(() => (m.skeleton = s));
    return same;
  }
  /** keeps the bones of the last picture in the lower half of the same texture, so movement is known exactly */
  private remember(s: THREE.Skeleton) {
    if (this.skins.has(s)) return;
    this.skins.add(s);
    const size = Math.max(4, Math.ceil(Math.sqrt(s.bones.length * 4) / 4) * 4),
      n = size * size * 4;
    if ((s.boneMatrices?.length ?? 0) !== n * 2) {
      s.boneTexture?.dispose();
      s.boneMatrices = new Float32Array(n * 2);
      s.boneTexture = new THREE.DataTexture(s.boneMatrices, size, size * 2, THREE.RGBAFormat, THREE.FloatType);
    }
    const all = s.boneMatrices!;
    let first = true;
    s.update = () => {
      if (!first) all.copyWithin(n, 0, n);
      THREE.Skeleton.prototype.update.call(s);
      if (first) all.copyWithin(n, 0, n);
      first = false;
    };
  }
  /** stiff things that somebody carries: a staff, a lamb, a pair of wings */
  private follow(m: THREE.Mesh) {
    const src = m.material as THREE.Material,
      made = patches.get(src);
    if (!made) return;
    const own = src.clone();
    own.userData.was = new THREE.Matrix4().copy(m.matrixWorld);
    patch(own, made.hook, made.key);
    this.movers.push({ m, was: own.userData.was, own, first: src });
    m.material = own;
  }

  // ---- size
  private resize(W: number, H: number) {
    this.density = Math.min(1, Math.max(0.45, Math.sqrt((this.budget * 1e6) / (W * H))));
    V.uBias.value = Math.log2(this.density) - 0.45;
    const w = Math.max(2, Math.round((W * this.density) / 2) * 2),
      h = Math.max(2, Math.round((H * this.density) / 2) * 2);
    if (w === this.w && h === this.h && W === this.W && H === this.H) return;
    for (const t of [...Object.values(this.rt), ...this.b]) t.dispose();
    Object.assign(this, { w, h, W, H });
    const mk = (a: number, b: number, o: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        ...o,
      });
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType),
      dot = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const,
      g = mk(w, h, { ...dot, count: 4, depthBuffer: true, depthTexture: depth }),
      a = w / 2,
      b = h / 2;
    for (const i of [1, 3]) g.textures[i].type = THREE.UnsignedByteType;
    const air = mk(w, h, { ...dot, depthBuffer: true, depthTexture: depth }),
      wide = { ...dot, type: THREE.FloatType } as const;
    this.rt = {
      g,
      air,
      half: mk(a, b, wide),
      halfWas: mk(a, b, wide),
      dim: mk(a, b),
      raw: mk(a, b, dot),
      gi: mk(a, b),
      giWas: mk(a, b),
      tmp: mk(a, b),
      mist: mk(a, b),
      lit: mk(w, h),
      now: mk(W, H),
      was: mk(W, H),
      blur: mk(W / 2, H / 2),
      lens: mk(W / 2, H / 2),
    };
    this.b = [];
    for (let i = 0, x = W / 2, y = H / 2; i < 6; i++, x /= 2, y /= 2) this.b.push(mk(x, y));
    this.cut = 2;
  }

  // ---- every picture
  private blit(name: string, to: THREE.WebGLRenderTarget | null, set?: Record<string, unknown>) {
    const m = this.m[name];
    for (const k in set) m.uniforms[k].value = set[k];
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.autoClear = false;
    this.r.render(this.qs, this.qc);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const { r, gfx, env, c } = this;
    r.info.reset();
    this.resize(gfx.w, gfx.h);
    const { rt, w, h, W, H } = this;
    this.frame++;
    if (cam.parent === null) cam.updateMatrixWorld();
    cam.getWorldPosition(this.eye);
    cam.getWorldDirection(this.dir);
    // a cut: nothing in the last picture is of any use to this one
    if (this.eye.distanceTo(this.wasEye) > 1.2 || this.dir.dot(this.wasDir) < 0.9) this.cut = Math.max(this.cut, 1);
    c.uCut.value = this.cut > 0 ? 1 : 0;

    // shake by less than a pixel
    const clean = this.keepP.copy(cam.projectionMatrix),
      cleanI = this.keepI.copy(cam.projectionMatrixInverse),
      n = (this.frame % 16) + 1,
      jx = halton(n, 2) - 0.5,
      jy = halton(n, 3) - 0.5;
    V.uVP.value.multiplyMatrices(clean, cam.matrixWorldInverse);
    V.uWasVP.value.multiplyMatrices(this.wasP, this.wasV);
    V.uFrame.value = this.frame % 1024;
    // turning on the spot, for the sky
    const T = c.uTurn.value as THREE.Matrix4;
    T.copy(this.wasV).setPosition(0, 0, 0).premultiply(this.wasP);
    T.multiply(this.rot.copy(cam.matrixWorld).setPosition(0, 0, 0)).multiply(cleanI);
    cam.projectionMatrix.elements[8] -= (2 * jx) / w;
    cam.projectionMatrix.elements[9] -= (2 * jy) / h;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.P.copy(cam.projectionMatrix);
    this.iP.copy(cam.projectionMatrixInverse);
    (c.uCam.value as THREE.Matrix4).copy(cam.matrixWorld);
    (c.uPx.value as THREE.Vector2).set(1 / w, 1 / h);
    (c.uIn.value as THREE.Vector2).set(w, h);
    (c.uOut.value as THREE.Vector2).set(W, H);
    (c.uJit.value as THREE.Vector2).set(jx, jy);

    this.people?.update(time, this.eye);
    this.shadows();
    this.lights();
    this.turf.update(this.eye, this.dir);

    // 1. what there is
    r.autoClear = true;
    cam.layers.set(SOLID);
    r.shadowMap.autoUpdate = true;
    r.setRenderTarget(rt.g);
    r.render(scene, cam);
    gfx.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    for (const m of this.movers) m.was.copy(m.m.matrixWorld);
    const map = (l: THREE.DirectionalLight | THREE.PointLight) => l.shadow.map?.depthTexture ?? null;
    c.tD.value = rt.g.depthTexture;
    [c.tE.value, c.tA.value, c.tN.value, c.tM.value] = rt.g.textures;
    this.share({
      tS0: map(env.sun),
      tS1: map(this.sun1),
      tS2: map(this.sun2),
      tTop: map(this.top),
      tC0: map(this.world.child),
      tC1: map(this.torches[0].light),
      tC2: map(this.torches[1].light),
      tH: rt.half.texture,
      tL: rt.lit.texture,
      tV: rt.mist.texture,
    });

    // 2. at half size: how light bounces, and the air
    this.blit('half', rt.half);
    (this.m.dim.uniforms.px.value as THREE.Vector2).set(1 / w, 1 / h);
    this.blit('dim', rt.dim, { t: rt.lit.texture });
    this.blit('bounce', rt.raw, { tW: rt.dim.texture });
    [rt.gi, rt.giWas] = [rt.giWas, rt.gi];
    (this.m.settle.uniforms.uPx.value as THREE.Vector2).set(2 / w, 2 / h);
    this.blit('settle', rt.gi, { tNow: rt.raw.texture, tWas: rt.giWas.texture, tHw: rt.halfWas.texture });
    const d = this.m.smooth.uniforms.d.value as THREE.Vector2;
    d.set(2 / w, 0);
    this.blit('smooth', rt.tmp, { t: rt.gi.texture });
    d.set(0, 2 / h);
    this.blit('smooth', rt.raw, { t: rt.tmp.texture });
    this.blit('mist', rt.mist);

    // 3. light, then the air in front of it, then what glows in the air
    const e = scene.environment!;
    this.blit('light', rt.lit, {
      tG: rt.raw.texture,
      tEnv: e,
      uEnv: scene.environmentIntensity,
      uLod: Math.max(1, e.mipmaps.length - 1),
    });
    this.blit('air', rt.air);
    cam.layers.set(AIRY);
    const auto = scene.matrixWorldAutoUpdate;
    r.shadowMap.autoUpdate = false;
    scene.matrixWorldAutoUpdate = false;
    r.setRenderTarget(rt.air);
    r.render(scene, cam);
    scene.matrixWorldAutoUpdate = auto;
    r.shadowMap.autoUpdate = true;
    cam.layers.set(SOLID);

    // 4. over time, through the lens, on to the screen
    [rt.now, rt.was] = [rt.was, rt.now];
    this.blit('resolve', rt.now, { tC: rt.air.texture, tWas: rt.was.texture });
    const open = this.lens.strength > 0.02;
    this.focus = this.cut ? this.lens.focus : this.focus + (this.lens.focus - this.focus) * 0.12;
    if (open) {
      (c.uLens.value as THREE.Vector4).set(this.focus, this.lens.strength, H * 0.0115, 0.05 + this.focus * 0.07);
      this.blit('blur', rt.blur, { tC: rt.now.texture });
      (this.m.lens.uniforms.px.value as THREE.Vector2).set(2 / W, 2 / H);
      this.blit('lens', rt.lens, { t: rt.blur.texture });
    }
    gfx.bloom(rt.now, this.b);
    this.blit('finish', null, {
      tC: rt.now.texture,
      tB: this.b[0].texture,
      tF: rt.lens.texture,
      uSoft: open ? 1 : 0,
      time: time % 10,
      aspect: gfx.aspect,
    });

    [rt.half, rt.halfWas] = [rt.halfWas, rt.half];
    cam.projectionMatrix.copy(clean);
    cam.projectionMatrixInverse.copy(cleanI);
    this.wasP.copy(clean);
    this.wasV.copy(cam.matrixWorldInverse);
    this.wasEye.copy(this.eye);
    this.wasDir.copy(this.dir);
    if (this.cut) this.cut--;
  }
  private keepP = new THREE.Matrix4();
  private keepI = new THREE.Matrix4();
  private rot = new THREE.Matrix4();
  /** gives every pass the same texture under the same name */
  private share(o: Uniforms | Record<string, unknown>) {
    for (const k in o) this.c[k].value = o[k];
  }

  /** Three maps for the moon: sharp near by and every time, middling every other time, the whole valley now and then. */
  private shadows() {
    const f = this.at,
      L = U.uSunDir.value,
      turned = L.distanceToSquared(this.sunWas) > 1e-7;
    aim(
      this.env.sun,
      NEAR_R,
      2048,
      f
        .copy(this.dir)
        .multiplyScalar(NEAR_R * 0.72)
        .add(this.eye),
    );
    if (this.cut || this.frame % 2 === 0) {
      f.copy(this.dir)
        .setY(0)
        .normalize()
        .multiplyScalar(MID_R * 0.6)
        .add(this.eye);
      aim(this.sun1, MID_R, 2048, f);
      this.sun1.shadow.needsUpdate = true;
    }
    f.copy(this.dir)
      .setY(0)
      .normalize()
      .multiplyScalar(FAR_R * 0.45)
      .add(this.eye);
    if (f.distanceTo(this.farAt) > 30 || (turned && this.frame % 6 === 0)) {
      this.farAt.copy(f);
      if (!turned || this.frame % 6 === 0) this.sunWas.copy(L);
      aim(this.sun2, FAR_R, 2048, f, 350);
      this.sun2.shadow.needsUpdate = true;
    }
  }
  private at = new THREE.Vector3();

  /** The two flames that matter most get shadows; all others within sight still give light. */
  private lights() {
    const lp = this.c.uLp.value as THREE.Vector4[],
      lc = this.c.uLc.value as THREE.Vector4[],
      ck = this.c.uCk.value as THREE.Vector4[],
      t = U.uTime.value,
      eye = this.eye,
      put = (i: number, p: THREE.PointLight, near: number, k: number, soft: number, at = p.position) => {
        lp[i].set(at.x, at.y, at.z, p.distance || 1e3);
        lc[i].set(...pale(p.color, p.intensity), p.decay);
        ck[i]?.set(near, p.distance || p.shadow.camera.far, k, soft);
      };
    const { child, key } = this.world;
    put(0, child, child.shadow.camera.near, child.intensity > 0 ? 1 : 0, 0.05);
    (this.c.uKeyP.value as THREE.Vector4).set(key.position.x, key.position.y, key.position.z, key.distance);
    (this.c.uKeyC.value as THREE.Vector4).set(...pale(key.color, key.intensity), key.decay);
    const P = U.uPlayer.value,
      list = emitters
        .map((e) => {
          const dc = Math.hypot(e.x - eye.x, e.y - eye.y, e.z - eye.z),
            d = Math.min(dc, Math.hypot(e.x - P.x, e.y - P.y, e.z - P.z)),
            ahead = (e.x - eye.x) * this.dir.x + (e.y - eye.y) * this.dir.y + (e.z - eye.z) * this.dir.z;
          return { e, dc, d, ahead, s: ((e.i + 6) * e.r) / (4 + d * d) };
        })
        // behind the camera and out of reach
        .filter((a) => a.dc < 95 && a.ahead > -a.e.r)
        .sort((a, b) => b.s - a.s);
    const best = list
      .filter((a) => a.e.kind !== 'window' && a.d < 26)
      .slice(0, 2)
      .map((a) => a.e);
    this.torches.forEach((o, i) => {
      const keep = o.e && best.includes(o.e);
      o.k = Math.min(1, Math.max(0, o.k + (keep ? 0.06 : -0.08)));
      if (!keep && (o.k <= 0 || this.cut || !o.e)) {
        o.e = best.find((e) => !this.torches.some((q) => q.e === e)) ?? null;
        o.k = this.cut ? 1 : 0;
      }
      const l = o.light;
      if (!o.e) {
        lp[i + 1].set(0, 0, 0, 0.001);
        ck[i + 1].set(0, 1, 0, 0);
        lc[i + 1].set(0, 0, 0, 1);
        return;
      }
      // the flame moves with its shadow, so both are settled only when the map is drawn: each every other time
      flame(o.e, t, this.spare);
      if (this.cut || (this.frame + i) % 2 === 0) {
        l.position.copy(this.spare.position);
        l.distance = this.spare.distance;
        l.shadow.camera.near = o.e.kind === 'fire' ? 0.42 : 0.3;
        l.shadow.needsUpdate = true;
      }
      put(i + 1, this.spare, l.shadow.camera.near, o.k, o.e.kind === 'fire' ? 0.11 : 0.05, l.position);
    });
    let n = 3;
    for (const a of list) {
      if (n >= LIGHTS) break;
      if (this.torches.some((o) => o.e === a.e)) continue;
      flame(a.e, t, this.spare);
      this.spare.intensity *= smooth(95, 70, a.dc);
      put(n++, this.spare, 0, 0, 0);
    }
    this.c.uLn.value = n;
  }
  private spare = new THREE.PointLight();

  /** the picture is about to jump somewhere else */
  jump() {
    this.cut = Math.max(this.cut, 2);
  }
  /** what to compile ahead of time, and where it is drawn */
  target() {
    this.resize(this.gfx.w, this.gfx.h);
    return this.rt.g;
  }
}

const NEAR_R = 11,
  MID_R = 42,
  FAR_R = 170,
  TOP_R = 172,
  /** the middle of the valley */
  TOP_AT = [8, 10],
  STEP = 1.25;

/** Light that has been round a room loses some of its colour; here it is followed only once, so a little is taken off instead. */
function pale(c: THREE.Color, i: number): [number, number, number] {
  const l = (c.r * 0.35 + c.g * 0.5 + c.b * 0.15) * 0.16;
  return [(c.r * 0.84 + l) * i, (c.g * 0.84 + l) * i, (c.b * 0.84 + l) * i];
}
/** as LightPool in fx.ts moves its lights, so a fire looks the same whoever draws it */
function flame(e: Emitter, t: number, l: THREE.PointLight) {
  const f =
      e.kind === 'window' ? 1 : 0.86 + 0.1 * Math.sin(t * 11 + e.x * 9) * Math.sin(t * 7.3 + e.z) + 0.06 * Math.sin(t * 23 + e.x),
    fire = e.kind === 'fire';
  l.position.set(
    e.x + (e.ox ?? 0) + (fire ? Math.sin(t * 9) * 0.05 : Math.sin(t * 7 + e.x) * 0.012),
    e.y + (fire ? 0.75 + Math.sin(t * 13) * 0.04 : 0.05),
    e.z + (e.oz ?? 0) + (fire ? Math.cos(t * 7.7) * 0.04 : 0),
  );
  l.color.setRGB(...e.c);
  l.distance = e.r;
  l.decay = 1.3;
  l.intensity = e.i * 0.52 * f * (e.k ?? 1);
}
/** carried by somebody, or able to walk off */
function rides(o: THREE.Object3D) {
  if (o.userData.rides) return true;
  for (let p = o.parent; p; p = p.parent) if ((p as THREE.Bone).isBone || p.userData.rides) return true;
  return false;
}
/** height, path, town and green for every corner of the ground */
function landTexture(l: Land) {
  const d = new Uint16Array(l.nx * l.nz * 4),
    H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < l.nx * l.nz; i++) {
    d[i * 4] = H(l.P[i * 3 + 1]);
    d[i * 4 + 1] = H(l.S[i * 4]);
    // no grass where people live: the same places the tufts in vegetation.ts keep clear of
    const x = l.P[i * 3],
      z = l.P[i * 3 + 2],
      bare =
        (nearGrotto(x, z) < 13 && z > -129) ||
        (Math.abs(x - 30) < 7.5 && z < -116) ||
        Math.hypot(x - CAMP[0], z - CAMP[1]) < 5 ||
        (inTown(x, z) && pathDist(x, z) < 8.5);
    d[i * 4 + 2] = H(bare ? 1 : Math.max(l.S[i * 4 + 1], l.S[i * 4 + 2]));
    d[i * 4 + 3] = H(l.S[i * 4 + 3]);
  }
  const t = new THREE.DataTexture(d, l.nx, l.nz, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** soft lumps without an edge anywhere, for the mist */
function noiseTexture() {
  const S = 32,
    d = new Uint8Array(S ** 3),
    grid = (n: number) => {
      const g = Float32Array.from({ length: n ** 3 }, () => Math.random()),
        at = (x: number, y: number, z: number) => g[(((z % n) + n) % n) * n * n + (((y % n) + n) % n) * n + (((x % n) + n) % n)];
      return (x: number, y: number, z: number) => {
        const X = Math.floor(x),
          Y = Math.floor(y),
          Z = Math.floor(z),
          s = (v: number) => v * v * (3 - 2 * v),
          u = s(x - X),
          v = s(y - Y),
          w = s(z - Z),
          l = (a: number, b: number, k: number) => a + (b - a) * k,
          f = (q: number) => l(l(at(X, Y, q), at(X + 1, Y, q), u), l(at(X, Y + 1, q), at(X + 1, Y + 1, q), u), v);
        return l(f(Z), f(Z + 1), w);
      };
    },
    a = grid(4),
    b = grid(8),
    c = grid(16);
  for (let z = 0, i = 0; z < S; z++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++, i++)
        d[i] = 255 * (0.55 * a(x / 8, y / 8, z / 8) + 0.3 * b(x / 4, y / 4, z / 4) + 0.15 * c(x / 2, y / 2, z / 2));
  const t = new THREE.Data3DTexture(d, S, S, S);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
