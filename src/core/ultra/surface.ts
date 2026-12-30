// Ultra, first half: every material writes down what it is made of (colour, normal, gloss, movement) and leaves the lighting
// for later, when each pixel is lit exactly once however much grass was drawn behind it.
import * as THREE from 'three';
import type { Shader, UltraParts } from '../env.ts';
import { L, LAYERS, url } from '../materials.ts';

/** how the light treats a pixel; see `shade` in light.glsl.ts */
const enum Kind {
  plain,
  leaf,
  skin,
  cloth,
  hair,
  relief,
  feather,
  eye,
}
const kindOf = (key: string): Kind =>
  /^cheye/.test(key)
    ? Kind.eye
    : /^chskin/.test(key)
    ? Kind.skin
    : /^ch(hair|beard|brows)/.test(key)
      ? Kind.hair
      : /^(chcloth|animal)/.test(key)
        ? Kind.cloth
        : /^wing/.test(key)
          ? Kind.feather
          : /^fol/.test(key)
            ? Kind.leaf
            : /^(terrain|build)/.test(key)
              ? Kind.relief
              : Kind.plain;

/** what all of it needs to know about the camera, now and one picture ago */
export const V = {
  uVP: { value: new THREE.Matrix4() },
  uWasVP: { value: new THREE.Matrix4() },
  uFrame: { value: 0 },
  /** how much finer than usual textures are looked up: the smoothing over time can hold more detail than one picture */
  uBias: { value: -0.8 },
  tHgt: { value: null as THREE.DataArrayTexture | null },
};

/** a different speckle in every picture; the smoothing over time turns it into a soft edge */
export const IGN = /* glsl */ `float ign_(vec2 p){ p += 5.588238*mod(uFrame,64.); return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }`;
export const OCT = /* glsl */ `
vec2 octE(vec3 n){ n /= abs(n.x)+abs(n.y)+abs(n.z); vec2 p = n.y>=0. ? n.xz : (1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.); return p; }
vec3 octD(vec2 p){ vec3 n = vec3(p.x,1.-abs(p.x)-abs(p.y),p.y); float t = max(-n.y,0.); n.x += n.x>=0.?-t:t; n.z += n.z>=0.?-t:t; return normalize(n); }`;

function surface(s: Shader, key: string, m: THREE.Material) {
  const kind = kindOf(key),
    was = m.userData.was as THREE.Matrix4 | undefined;
  Object.assign(s.uniforms, V);
  if (was) s.uniforms.uWasModel = { value: was };
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      `#include <common>\nuniform mat4 uVP, uWasVP${was ? ', uWasModel' : ''}; varying vec4 vNowC, vWasC;`,
    )
    .replace('#include <shadowmap_pars_vertex>', '')
    .replace('#include <shadowmap_vertex>', '')
    .replace(
      'vViewPosition = - mvPosition.xyz;',
      /* glsl */ `vViewPosition = - mvPosition.xyz;
      { vec4 w_ = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          w_ = instanceMatrix*w_;
        #endif
        vec4 o_ = ${was ? 'uWasModel' : 'modelMatrix'}*w_; w_ = modelMatrix*w_;
        #ifdef USE_SKINNING
          // last picture's bones are kept below this picture's, see remember() in index.ts
          float b_ = float(textureSize(boneTexture,0).x); b_ *= b_*.25;
          o_ = (getBoneMatrix(skinIndex.x+b_)*skinWeight.x+getBoneMatrix(skinIndex.y+b_)*skinWeight.y+getBoneMatrix(skinIndex.z+b_)*skinWeight.z+getBoneMatrix(skinIndex.w+b_)*skinWeight.w)*skinVertex;
        #endif
        vNowC = uVP*w_; vWasC = uWasVP*o_; }`,
    );
  let f = s.fragmentShader;
  f = f.slice(0, f.indexOf('#include <lights_physical_fragment>'));
  for (const c of [
    'lights_pars_begin',
    'lights_physical_pars_fragment',
    'transmission_pars_fragment',
    'shadowmap_pars_fragment',
    'envmap_common_pars_fragment',
    'envmap_physical_pars_fragment',
    'iridescence_fragment',
  ])
    f = f.replace(`#include <${c}>`, '');
  f = f
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
layout(location = 1) out highp vec4 outA; layout(location = 2) out highp vec4 outN; layout(location = 3) out highp vec4 outM;
uniform float uFrame, uBias; varying vec4 vNowC, vWasC; float gEx = ${kind === Kind.relief ? '1.' : kind === Kind.cloth ? '.35' : '.5'};
uniform vec3 uSunCol, uSunDir; uniform float uDawn, uTime;
${IGN}${OCT}
float skn_(vec2 p){ vec2 i = floor(p), g = fract(p); g = g*g*(3.-2.*g); vec4 h = fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.)))*43758.5453); return mix(mix(h.x,h.y,g.x),mix(h.z,h.w,g.x),g.y); }`,
    )
    .replace(
      '#include <alphatest_fragment>',
      m.userData.sheer
        ? 'if (diffuseColor.a < .02+.96*ign_(gl_FragCoord.xy)) discard;'
        : 'float cut_ = alphaTest_*(.45+1.1*ign_(gl_FragCoord.xy)); if (diffuseColor.a < cut_) discard;'.replace(
            'alphaTest_',
            String(Math.max(m.alphaTest, 0.0001)),
          ),
    );
  f = f
    .replace(
      '#include <map_fragment>',
      '#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D(map,vMapUv,uBias); diffuseColor *= sampledDiffuseColor;\n#endif',
    )
    .replace(
      '#include <normal_fragment_maps>',
      THREE.ShaderChunk.normal_fragment_maps.replace(
        /texture2D\(\s*normalMap,\s*vNormalMapUv\s*\)/g,
        'texture2D(normalMap,vNormalMapUv,uBias)',
      ),
    );
  // a clump of leaves is one flat card: its light and dark tell which way each leaf is turned
  const leaf =
    kind === Kind.leaf && m.alphaTest > 0
      ? /* glsl */ `
  #ifdef USE_MAP
  { float nr = smoothstep(46.,14.,length(vViewPosition)); vec3 lw = vec3(.3,.6,.1); if(nr>0.){ vec2 e = 1.6/vec2(textureSize(map,0)); float h0 = sqrt(dot(texture2D(map,vMapUv,uBias).rgb,lw)); vec2 g = vec2(sqrt(dot(texture2D(map,vMapUv+vec2(e.x,0.),uBias).rgb,lw))-h0,sqrt(dot(texture2D(map,vMapUv+vec2(0.,e.y),uBias).rgb,lw))-h0);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv); vec3 fn = normalize(cross(px,py)), r1 = cross(py,fn), r2 = cross(fn,px); vec3 T = r1*ux.x+r2*uy.x, B = r1*ux.y+r2*uy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); normal = normalize(normal-clamp((T*g.x+B*g.y)*im*3.4,-.9,.9)*nr); cav_ = mix(1.,smoothstep(.02,.34,h0),nr*.75); }${key.startsWith('folgrass') ? ' diffuseColor.rgb = max(diffuseColor.rgb,vCol*vec3(.040,.046,.016));' : ''} }
  #endif`
      : '';
  // pores and fine lines, only where one could see them
  const own = key.endsWith('U'), // from people.ts, where the skin has a picture of its pores
    skin =
    kind === Kind.skin && !own
      ? /* glsl */ `{ float nr = smoothstep(2.6,.5,length(vViewPosition)); if(nr>0.){ vec2 q = vMuv*vec2(620.); float e = .35, h0 = skn_(q)*.6+skn_(q*2.3)*.4; vec2 g = vec2(skn_(q+vec2(e,0.))*.6+skn_((q+vec2(e,0.))*2.3)*.4-h0, skn_(q+vec2(0.,e))*.6+skn_((q+vec2(0.,e))*2.3)*.4-h0)/e;
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMuv), uy = dFdy(vMuv); vec3 r1 = cross(py,normal), r2 = cross(normal,px); vec3 T = r1*ux.x+r2*uy.x, B = r1*ux.y+r2*uy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); normal = normalize(normal-(T*g.x+B*g.y)*im*.16*nr); roughnessFactor = clamp(roughnessFactor+(.5-h0)*.24*nr,.3,1.); diffuseColor.rgb *= 1.-(.5-h0)*.10*nr; } }`
      : '';
  s.fragmentShader =
    f +
    /* glsl */ `
  #ifdef USE_SHEEN
    gEx = 1.;
  #endif
  float cav_ = ${own ? 'cavU' : '1.'};
  ${m.userData.glows ? 'totalEmissiveRadiance += vec3(1.,.47,.13)*(.9+2.6*pow(abs(dot(normal,normalize(vViewPosition))),6.))*(.9+.1*sin(uTime*9.))*(1.-uDawn*.6);' : ''}
  ${skin}${leaf}
  gl_FragColor = vec4(totalEmissiveRadiance,1.);
  outA = vec4(sqrt(clamp(diffuseColor.rgb,0.,1.)),${(kind / 8).toFixed(3)});
  outN = vec4(octE(normalize((vec4(normal,0.)*viewMatrix).xyz)),(vNowC.xy/vNowC.w-vWasC.xy/vWasC.w)*.5);
  outM = vec4(roughnessFactor,metalnessFactor,${key === 'terrain' || key === 'build' ? 'sm.o' : 'cav_'},gEx);
  ${
    kind === Kind.hair
      ? // light runs along a hair: its direction goes where others keep how metallic they are
        `{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vMuv), uy = dFdy(vMuv); vec3 t_ = px*uy.x-py*ux.x; t_ = dot(t_,t_)<1e-16 ? vec3(0.,1.,0.) : normalize(t_); outM.ga = octE(normalize((vec4(t_,0.)*viewMatrix).xyz))*.5+.5; }`
      : ''
  }
}`;
}

// ---- relief: the height maps that came with the textures, followed along the line of sight
/** how deep each layer is, in metres */
const DEEP: Partial<Record<keyof typeof L, number>> = {
  grass: 0.05,
  dry: 0.05,
  trail: 0.05,
  rocky: 0.05,
  paving: 0.034,
  rock: 0.16,
  ashlar: 0.045,
  stone: 0.055,
  rubble: 0.06,
  plasterStone: 0.03,
  clay: 0.008,
  plaster: 0.022,
  thatch: 0.05,
  planks: 0.012,
  wood: 0,
  limestone: 0.06,
  dirt: 0.03,
  moss: 0.05,
};
const deep = LAYERS.map((_, i) => (DEEP[Object.keys(L)[i]] ?? 0).toFixed(3)).join();
const ARR = /* glsl */ `
uniform highp sampler2DArray tDiff, tNor, tHgt; varying vec3 vWp, vWn; const float DEEP[18] = float[18](${deep});
float hh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
struct Sm { vec3 a; vec3 n; float r; float o; }; vec3 dPx, dPy;
void addP(inout Sm s, float w, float l, vec2 u, vec2 dx, vec2 dy, int ax){ vec3 a = textureGrad(tDiff,vec3(u,l),dx,dy).rgb; vec4 n = textureGrad(tNor,vec3(u,l),dx,dy); vec2 t = (n.xy*2.-1.)*w; s.a += a*w; s.r += n.b*w; s.o += n.a*w; s.n += ax==0?vec3(0.,t.y,t.x):ax==1?vec3(t.x,0.,-t.y):vec3(t.x,t.y,0.); }
void tri(inout Sm s, float w, float l, float sc, vec3 p, vec3 n){ vec3 b = pow(abs(n),vec3(6.)); b /= b.x+b.y+b.z; vec3 q = p*sc, dx = dPx*sc, dy = dPy*sc;
  if(b.x>.02) addP(s,w*b.x,l,q.zy,dx.zy,dy.zy,0); if(b.y>.02) addP(s,w*b.y,l,q.xz,dx.xz,dy.xz,1); if(b.z>.02) addP(s,w*b.z,l,q.xy,dx.xy,dy.xy,2); }
void flat2(inout Sm s, float w, float l, float sc, vec3 p){ if(w<.012) return; vec2 q = p.xz*sc, q2 = mat2(.8,.6,-.6,.8)*p.xz*sc*.37+.31, dx = dPx.xz*sc, dy = dPy.xz*sc; mat2 r = mat2(.8,.6,-.6,.8)*.37; float m = smoothstep(.35,.65,vn(p.xz*.23)); addP(s,w*(1.-m*.55),l,q,dx,dy,1); addP(s,w*m*.55,l,q2,r*dx,r*dy,1); }
vec2 on(vec3 p, int ax){ return ax==0?p.zy:ax==1?p.xz:p.xy; }
float hgt(float l, vec3 p, float sc, int ax){ return textureGrad(tHgt,vec3(on(p,ax)*sc,l),on(dPx,ax)*sc,on(dPy,ax)*sc).r; }
float micro_ = 1.;
/** where the line of sight really meets the surface, and whether the moon gets there past its neighbours */
vec3 relief(float l, float sc, vec3 p, vec3 n, int ax){
  float far = length(vViewPosition), k = smoothstep(17.,8.,far), D = DEEP[int(l+.5)]*k; if(D<.002) return p;
  vec3 v = normalize(cameraPosition-p); float c = max(dot(v,n),.16); vec3 st = -(v-n*dot(v,n))/c*D; int N = int(mix(15.,6.,c)*(.5+.5*k)+.5); float dt = 1./float(N), t = dt*ign_(gl_FragCoord.xy), h = 1., was = 1., d0 = 0.;
  for(int i=0;i<16;i++){ if(i>N) break; h = 1.-hgt(l,p+st*t,sc,ax); if(h<=t) break; was = h-t; d0 = t; t += dt; }
  float u = clamp(was/max(was+t-h,1e-4),0.,1.); t = min(mix(d0,t,u),1.); vec3 hit = p+st*t;
  vec3 ls = uSunDir; float lc = dot(ls,n); if(lc>.02){ vec3 lt = (ls-n*lc)/max(lc,.22)*D; float h0 = 1.-t, sh = 0.; for(int i=1;i<=3;i++){ float q = (float(i)-.5+.8*ign_(gl_FragCoord.yx+7.))/3.*(1.-h0); sh = max(sh,(hgt(l,hit+lt*q,sc,ax)-h0-q)/max(q,.06)); } micro_ = 1.-clamp(sh*1.5,0.,1.)*k; }
  return hit; }
`;
const GROUND = /* glsl */ `
      float fine_ = exp2(uBias); dPx = dFdx(vWp)*fine_; dPy = dFdy(vWp)*fine_; vec3 gN = normalize(vWn), rp = vWp; float bk = vn(vWp.xz*1.7)*.6+vn(vWp.xz*5.3)*.4; float mac = vn(vWp.xz*.045)*.6+vn(vWp.xz*.19)*.4;
      float wR = smoothstep(.32,.62,vSp.z+(bk-.5)*.35), wP = smoothstep(.30,.62,vSp.x+(bk-.5)*.55)*(1.-wR), wT = smoothstep(.35,.6,vSp.y+(bk-.5)*.4)*(1.-wR);
      // earth and grass settle between the stones first
      if(length(vViewPosition)<30.){ float e = 4.*wP*(1.-wP); if(e>.03) wP = smoothstep(.22,.78,wP+(hgt(${L.trail}.,vWp,.30,1)-.5)*e*.9); e = 4.*wT*(1.-wT); if(e>.03) wT = smoothstep(.22,.78,wT+(hgt(${L.paving}.,vWp,.27,1)-.5)*e*.9); }
      wP *= 1.-wT; float wG = max(1.-wR-wP-wT,0.); float lu = smoothstep(.25,.75,vSp.w+(mac-.5)*.9);
      if(wR>.5){ vec3 an = abs(gN); rp = relief(${L.rock}.,.17,vWp,gN,an.y>max(an.x,an.z)?1:an.x>an.z?0:2); } else if(wT>max(wP,wG)) rp = relief(${L.paving}.,.27,vWp,gN,1); else if(wP>wG) rp = relief(${L.trail}.,.30,vWp,gN,1); else rp = relief(lu>.5?${L.moss}.:${L.dry}.,lu>.5?.30:.34,vWp,gN,1);
      Sm sm = Sm(vec3(0.),vec3(0.),0.,0.); flat2(sm,wG*lu,${L.moss}.,.30,rp); flat2(sm,wG*(1.-lu),${L.dry}.,.34,rp); flat2(sm,wP,${L.trail}.,.30,rp); flat2(sm,wT,${L.paving}.,.27,rp); if(wR>.01) tri(sm,wR,${L.rock}.,.17,rp,gN);
      vec3 gt = mix(vec3(1.05,.92,.62),vec3(.92,1.12,.58),lu); sm.a *= mix(vec3(1.),gt*1.45,wG); sm.a = mix(sm.a, sm.a*vec3(1.16,1.05,.86), wR+wP*.6+wT*.5); sm.a *= .66+.62*mac;
      float wet = smoothstep(1.9,1.0,vWp.y); sm.a *= 1.-.5*wet; diffuseColor.rgb = sm.a*mix(.62,1.,sm.o); vec3 nW = normalize(gN+sm.n*1.3); gEx = micro_;`;
const STONE = /* glsl */ `
      float fine_ = exp2(uBias); dPx = dFdx(vWp)*fine_; dPy = dFdy(vWp)*fine_; vec3 gN = normalize(vWn)*(gl_FrontFacing?1.:-1.); Sm sm = Sm(vec3(0.),vec3(0.),0.,0.); float ly = floor(vLay.x+.5); vec3 nW = gN; float em = 0.;
      if(vUvm.z>1.5){ sm.a = vec3(1.); sm.r = 1.; sm.o = 1.; em = 1.; }
      else if(vUvm.z>.5){ vec2 q = vUvm.xy*vLay.y, dx = dFdx(q)*fine_, dy = dFdy(q)*fine_; vec4 n4 = textureGrad(tNor,vec3(q,ly),dx,dy); sm.a = textureGrad(tDiff,vec3(q,ly),dx,dy).rgb; sm.r = n4.b; sm.o = n4.a; vec3 r1 = cross(dPy,gN), r2 = cross(gN,dPx); vec3 T = r1*dx.x+r2*dy.x, B = r1*dx.y+r2*dy.y; float im = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); vec2 t = n4.xy*2.-1.; nW = normalize(gN+(T*t.x+B*t.y)*im*1.2); }
      else { vec3 an = abs(gN); vec3 rp = relief(ly,vLay.y,vWp,gN,an.y>max(an.x,an.z)?1:an.x>an.z?0:2); tri(sm,1.,ly,vLay.y,rp,gN); nW = normalize(gN+sm.n*1.4); }
      float mc = .74+.5*(vn(vWp.xz*.31+vWp.y*.23)*.6+vn(vWp.zy*.9+vWp.x*.7)*.4); sm.a *= mix(mc,1.,em); diffuseColor.rgb = sm.a*mix(.6,1.,sm.o); gEx = micro_;`;

export const parts: UltraParts = { surface, arr: ARR, ground: GROUND, stone: STONE, uniforms: V };

/** Only Ultra needs the heights, so they are fetched when it is first chosen. */
export async function loadHeights() {
  if (V.tHgt.value) return;
  const S = 1024,
    n = LAYERS.length,
    D = new Uint8Array(S * S * n);
  await Promise.all(
    LAYERS.map(async (l, i) => {
      const b = await createImageBitmap(await (await fetch(url(`ultra/hgt/${l}.webp`))).blob(), { colorSpaceConversion: 'none' }),
        c = new OffscreenCanvas(S, S),
        x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(b, 0, 0, S, S);
      b.close();
      const d = x.getImageData(0, 0, S, S).data;
      for (let k = 0, o = i * S * S; k < S * S; k++) D[o + k] = d[k * 4];
    }),
  );
  const t = new THREE.DataArrayTexture(D, S, S, n);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  V.tHgt.value = t;
}
