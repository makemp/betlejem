// Grass, blade by blade. One patch of it travels with the camera and wraps round at its edges, so every blade stays where it
// grows; the graphics chip looks up the ground under each one. The tufts of the other settings still stand between them.
import * as THREE from 'three';
import { WIND } from '../materials.ts';
import { WATER, rng } from '../../world/layout.ts';
import { IGN, OCT } from './surface.ts';

/** two patches: a thick one round the feet, and a wide, plainer one beyond. Metres across, blades, rungs of each blade */
const NEAR = { size: 15, blades: 52000, rungs: [0, 0.3, 0.58, 0.82] },
  FAR = { size: 38, blades: 34000, rungs: [0] };

const VERTEX = /* glsl */ `
attribute vec4 aAt; attribute vec2 aLook; uniform sampler2D tLand; uniform vec4 uLand; uniform vec3 uFocus, uEye; uniform vec4 uPatch; // where the thick patch is, half its width, and whether this is it 
uniform mat4 uVP, uWasVP;
${WIND}
varying vec3 vN, vC; varying vec4 vNowC, vWasC; varying float vT;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n1(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 at = (fract(aAt.xy-uFocus.xz/SIZE+.5)-.5)*SIZE+uFocus.xz; vec4 land = texture2D(tLand,(at-uLand.xy)/uLand.zw);
  vec4 cc = projectionMatrix*viewMatrix*vec4(at.x,land.r+.3,at.y,1.); if(cc.w<-.6||abs(cc.x)>cc.w*1.08+.8||cc.y<-cc.w*1.1-1.6){ gl_Position = vec4(2.,2.,2.,1.); vN = vec3(0.,1.,0.); vC = vec3(0.); vNowC = vWasC = vec4(0.,0.,0.,1.); vT = 0.; return; }
  float far = distance(at,uEye.xz), clump = n1(at*.55), fine = n1(at*2.1+7.), lush = land.a;
  // where it grows: not on the path, in the street, on rock or in the water, and thinner as it gets further away
  float room = smoothstep(.62,.18,land.g+(fine-.5)*.5)*smoothstep(.55,.2,land.b+(fine-.5)*.3)*smoothstep(${(WATER + 0.08).toFixed(2)},${(WATER + 0.4).toFixed(2)},land.r)*(.35+.65*smoothstep(.15,.6,lush))*smoothstep(.16,.5,clump*.75+fine*.35);
  vec2 q = abs(at-uPatch.xy)/uPatch.z; float in_ = max(q.x,q.y), thin = uPatch.w>.5?mix(1.,.30,smoothstep(.35,.95,in_)):mix(1.,.55,smoothstep(12.,24.,far)), edge = uPatch.w>.5?smoothstep(1.,.8,in_):smoothstep(.78,.98,in_)*smoothstep(25.,17.,far);
  if(aAt.z>room*thin||edge<=0.){ gl_Position = vec4(2.,2.,2.,1.); vN = vec3(0.,1.,0.); vC = vec3(0.); vNowC = vWasC = vec4(0.,0.,0.,1.); vT = 0.; return; }
  float tall = (.15+.30*clump*clump+.12*aAt.w)*(.55+.75*lush)*(.35+.65*smoothstep(0.,.45,room))*edge*(1.+.45*step(.965,aLook.x)), wide = (.0034+.0026*aLook.x)*(1.+far*(uPatch.w>.5?.10:.17));
  float t = position.y, a = aLook.y*6.2831853+(n1(at*.8+3.)-.5)*2.; vec2 dir = vec2(cos(a),sin(a)), side = vec2(-dir.y,dir.x); vec3 root = vec3(at.x,land.r-.015,at.y);
  // it bends under its own weight, in the wind, and out of the shepherd's way
  float bend = (.25+.65*aLook.x*aLook.x)*tall; vec3 w = windAt(root,aAt.w)*tall*.42; vec2 away = at-uPlayer.xz; float ad = length(away); vec2 push = away/max(ad,.05)*smoothstep(.75,.12,ad)*tall;
  vec2 lean = dir*bend+w.xz+push*1.1; float k = t*t; vec3 p = root+vec3(lean.x*k,tall*t*(1.-.32*k*min(dot(lean,lean)/(tall*tall+1e-4),1.6)),lean.y*k); vec3 up = normalize(vec3(lean.x*2.*t,tall,lean.y*2.*t));
  // never edge-on, or it would flicker
  vec3 v = normalize(uEye-p), sd = vec3(side.x,0.,side.y); vec3 fn = normalize(cross(sd,up)); sd = normalize(sd+cross(up,v)*.55*(1.-abs(dot(fn,v)))*sign(dot(sd,cross(up,v))+1e-4)); p += sd*position.x*wide*(1.-t*t*.92);
  vN = normalize(mix(fn*sign(dot(fn,v)),vec3(0.,1.,0.),.55)+sd*position.x*.45); vT = t;
  vec3 dry = vec3(.235,.185,.075), green = vec3(.082,.125,.028), fresh = vec3(.105,.145,.042); vec3 c = mix(mix(dry,green,smoothstep(.2,.6,lush+(fine-.5)*.5)),fresh,aAt.w*.6*lush); c = mix(c,dry*1.15,step(.93,aLook.y)*.75); vC = c*(.75+.5*clump)*mix(.24,1.08,smoothstep(0.,.75,t));
  vec4 wp = vec4(p,1.); vNowC = uVP*wp; vWasC = uWasVP*wp; gl_Position = projectionMatrix*viewMatrix*wp;
}`;
const FRAGMENT = /* glsl */ `
layout(location = 1) out highp vec4 outA; layout(location = 2) out highp vec4 outN; layout(location = 3) out highp vec4 outM;
varying vec3 vN, vC; varying vec4 vNowC, vWasC; varying float vT; uniform float uFrame; ${IGN}${OCT}
void main(){ gl_FragColor = vec4(0.,0.,0.,1.); outA = vec4(sqrt(clamp(vC,0.,1.)),.125); outN = vec4(octE(normalize(vN)),(vNowC.xy/vNowC.w-vWasC.xy/vWasC.w)*.5); outM = vec4(mix(.75,.48,vT),0.,1.,.5); }`;

export function makeTurf(uniforms: Record<string, THREE.IUniform>) {
  const focus = new THREE.Vector3(),
    group = new THREE.Group(),
    thick = new THREE.Vector4(0, 0, NEAR.size / 2, 1),
    wide = new THREE.Vector4(0, 0, NEAR.size / 2, 0),
    here = new THREE.Vector3();
  const patch = ({ size, blades, rungs }: typeof NEAR, at: THREE.Vector3, where: THREE.Vector4) => {
    // a blade: rungs that run together at the tip
    const P: number[] = [],
      I: number[] = [];
    for (const t of rungs) P.push(-1, t, 0, 1, t, 0);
    P.push(0, 1, 0);
    for (let i = 0; i < rungs.length - 1; i++) {
      const a = i * 2;
      I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    I.push(rungs.length * 2 - 2, rungs.length * 2 - 1, rungs.length * 2);
    const g = new THREE.InstancedBufferGeometry(),
      R = rng(41),
      roots = new Float32Array(blades * 4).map(() => R()),
      look = new Float32Array(blades * 2).map(() => R());
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(roots, 4));
    g.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 2));
    g.instanceCount = blades;
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'turf',
        vertexShader: `#define SIZE ${size.toFixed(1)}\n` + VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.DoubleSide,
        uniforms: { ...uniforms, uFocus: { value: at }, uPatch: { value: where } },
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = where.w ? 1 : 2;
    m.userData.solid = true;
    group.add(m);
  };
  patch(NEAR, here, thick);
  patch(FAR, focus, wide);
  return {
    mesh: group,
    /** both patches lie in front of the camera, where they are seen */
    update(eye: THREE.Vector3, dir: THREE.Vector3) {
      focus.copy(dir).setY(0).normalize();
      here
        .copy(focus)
        .multiplyScalar(NEAR.size * 0.42)
        .add(eye);
      focus.multiplyScalar(FAR.size * 0.4).add(eye);
      thick.x = wide.x = here.x;
      thick.y = wide.y = here.z;
    },
  };
}
