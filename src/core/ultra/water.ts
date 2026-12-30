// The stream: it shows what is under it, bent and dimmed by depth, and mirrors what stands over it.
import * as THREE from 'three';
import { FOG_PARS } from '../env.ts';
import { IGN } from './surface.ts';

const VERTEX = /* glsl */ `varying vec3 vW; varying vec4 vC4; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; vC4 = projectionMatrix*viewMatrix*vec4(vW,1.); gl_Position = vC4; }`;
const FRAGMENT = /* glsl */ `
varying vec3 vW; varying vec4 vC4; uniform sampler2D tL, tV; uniform samplerCube tEnv; uniform float uEnv, uFrame, uStar; uniform mat4 uP, uCam, uIP; uniform vec3 uStarDir; ${IGN}
${FOG_PARS.replaceAll('cameraPosition', 'uEye').replace('uniform vec3 uFogCol', 'uniform vec3 uEye, uFogCol')}
float wh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float wn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }
float wv(vec2 p){ vec2 q = p+vec2(wn(p*.7+uTime*.12),wn(p*.7+9.-uTime*.1))*.8; return wn(q*vec2(1.1,2.6)+vec2(uTime*.85,0.))*.55+wn(q*vec2(2.7,5.2)+vec2(uTime*1.5,uTime*.2))*.28+wn(q*vec2(6.5,10.)+vec2(uTime*2.4,-uTime*.4))*.12; }
vec3 view(vec2 uv, float far){ vec4 p = uIP*vec4(uv*2.-1.,1.,1.); p.xyz /= p.w; return p.xyz*(far/-p.z); }
void main(){
  vec2 uv = vC4.xy/vC4.w*.5+.5; float z = vC4.w; vec3 V = normalize(uEye-vW); float calm = smoothstep(45.,8.,z), e = .035+.004*z, w0 = wv(vW.xz), wx = wv(vW.xz+vec2(e,0.)), wz = wv(vW.xz+vec2(0.,e)); vec3 n = normalize(vec3((w0-wx)/e*.10*calm,1.,(w0-wz)/e*.10*calm));
  float under = max(texture2D(tL,uv).a-z,0.); vec2 u2 = uv+n.xz*.09*clamp(under*1.4,0.,1.); vec4 b = texture2D(tL,u2); if(b.a<z) b = texture2D(tL,uv); float deep = max(b.a-z,0.);
  vec3 through = exp(-deep*vec3(1.35,.75,.68)), base = b.rgb*through*.92+vec3(.010,.022,.024)*(uEnv*.35+uDawn*1.2)*(1.-through);
  float nv = max(dot(n,V),0.), fr = .02+.98*pow(1.-nv,5.); vec3 R = reflect(-V,n); R.y = abs(R.y)+.01; R = normalize(R); vec3 sky = textureLod(tEnv,R,1.).rgb*uEnv; sky *= .55+.45*smoothstep(0.,.35,R.y);
  // follow the mirrored line of sight over the screen until it meets something
  vec3 p = view(uv,z), r = (vec4(R,0.)*uCam).xyz; vec3 mir = sky; float a = ign_(gl_FragCoord.xy), was = 0., t = .06; 
  for(int i=0;i<26;i++){ float s = t*(1.+a*.4); vec3 q = p+r*s; if(q.z>-.1) break; vec4 c = uP*vec4(q,1.); vec2 k = c.xy/c.w*.5+.5; if(any(lessThan(k,vec2(0.)))||any(greaterThan(k,vec2(1.)))) break; float d = -q.z-texture2D(tL,k).a; if(d>0.&&d<.35+(s-was)*1.2){ float lo = was, hi = s; for(int j=0;j<4;j++){ float m = (lo+hi)*.5; vec3 qm = p+r*m; vec4 cm = uP*vec4(qm,1.); vec2 km = cm.xy/cm.w*.5+.5; if(-qm.z>texture2D(tL,km).a){ hi = m; k = km; } else lo = m; } vec2 ed = smoothstep(vec2(0.),vec2(.08),k)*smoothstep(vec2(0.),vec2(.08),1.-k); mir = mix(sky,texture2D(tL,k).rgb,ed.x*ed.y); break; } was = s; t = t*1.24+.05; }
  vec3 h = normalize(V+uSunDir); float g = pow(max(dot(n,h),0.),900.)*9.; vec3 h2 = normalize(V+uStarDir); float g2 = pow(max(dot(n,h2),0.),700.)*5.*uStar;
  vec2 fq = vW.xz+n.xz*.35+vec2(uTime*.16,0.); float foam = smoothstep(.16,.0,under)*smoothstep(.36,.62,wn(fq*19.)*.55+wn(fq*47.+3.)*.45)*(.35+.65*wn(vW.xz*2.3-uTime*.1))*.22;
  vec3 c = mix(base,mir,fr)+uSunCol*g*.35+vec3(1.,.93,.78)*g2+foam*(vec3(.05,.07,.09)*uEnv*.6+uSunCol*.10);
  c = airFog(c,vW-uEye); vec4 m = texture2D(tV,uv); gl_FragColor = vec4(c*m.a+m.rgb,1.); }`;

export const makeWater = (uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ name: 'stream', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms });
