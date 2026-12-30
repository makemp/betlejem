// Ultra, second half: what is done to the picture after the surfaces have been written down. One string per pass, in the order
// they run: half, bounce, settle, smooth, mist, light, air, resolve, lens, finish.
import { FOG_PARS, SKY } from '../env.ts';
import { IGN, OCT } from './surface.ts';

/** lights that reach a pixel: the first three have shadows of their own */
export const LIGHTS = 22;

const HEAD = /* glsl */ `
varying vec2 vUv; uniform sampler2D tD, tA, tN, tM; uniform mat4 uIP, uCam; uniform vec2 uPx; uniform float uFrame; ${IGN}${OCT}
vec3 viewAt(vec2 uv, float z){ vec4 p = uIP*vec4(vec3(uv,z)*2.-1.,1.); return p.xyz/p.w; }
/** a point in view space from how far away it is */
vec3 viewFar(vec2 uv, float far){ vec4 p = uIP*vec4(uv*2.-1.,1.,1.); p.xyz /= p.w; return p.xyz*(far/-p.z); }
`;
const SHADOWS = /* glsl */ `
uniform sampler2D tS0, tS1, tS2, tTop; uniform mat4 uS0, uS1, uS2, uTop; uniform vec4 uSr; // half-width of each map in metres
vec2 vog(int i, int n, float a){ float r = sqrt((float(i)+.5)/float(n)), t = float(i)*2.39996323+a; return vec2(cos(t),sin(t))*r; }
bool within(vec3 c, float m){ return all(greaterThan(c,vec3(m,m,0.)))&&all(lessThan(c,vec3(1.-m,1.-m,1.))); }
/** moonlight or sunlight at a point in the air: one look, no softness */
float sunAt(vec3 p){ vec3 c = (uS0*vec4(p,1.)).xyz; if(within(c,.01)) return step(c.z,texture2D(tS0,c.xy).r); c = (uS1*vec4(p,1.)).xyz; if(within(c,.01)) return step(c.z,texture2D(tS1,c.xy).r); c = (uS2*vec4(p,1.)).xyz; if(within(c,.004)) return step(c.z,texture2D(tS2,c.xy).r); return 1.; }
/** the further away what casts it, the softer the shadow */
float soft(sampler2D t, vec3 c, float half_, float range, float a){
  float s = 0., n = 0.; for(int i=0;i<6;i++){ float d = texture2D(t,c.xy+vog(i,6,a)*.34/(2.*half_)).r; if(d<c.z){ s += d; n += 1.; } }
  if(n<.5) return 1.; float w = clamp((c.z-s/n)*range*.030,.012,.42)/(2.*half_), v = 0.; w = max(w,1.1/2048.);
  for(int i=0;i<8;i++) v += step(c.z,texture2D(t,c.xy+vog(i,8,a+1.7)*w).r); return v/8.;
}
float sunShadow(vec3 p, vec3 n, vec3 l, float a){
  float g = sqrt(max(1.-dot(n,l)*dot(n,l),0.)); float edge = .02+.03*fract(a*3.7);
  vec3 c = (uS0*vec4(p+n*(.010+.028*g)+l*.012,1.)).xyz; if(within(c,edge)) return soft(tS0,c,uSr.x,189.,a);
  c = (uS1*vec4(p+n*(.03+.075*g)+l*.03,1.)).xyz; if(within(c,edge)) return soft(tS1,c,uSr.y,189.,a);
  c = (uS2*vec4(p+n*(.12+.30*g)+l*.15,1.)).xyz; if(within(c,.004)){ float v = 0.; for(int i=0;i<6;i++) v += step(c.z,texture2D(tS2,c.xy+vog(i,6,a)*.22/uSr.z).r); return v/6.; } return 1.;
}
`;
const LAMPS = /* glsl */ `
uniform vec4 uLp[${LIGHTS}], uLc[${LIGHTS}]; uniform int uLn; uniform samplerCube tC0, tC1, tC2; uniform vec4 uCk[3]; // near, far, strength, softness
float reach(float d, float far, float decay){ float f = 1./max(pow(d,decay),.01); if(far>0.){ float q = d/far; q *= q; q = clamp(1.-q*q,0.,1.); f *= q*q; } return f; }
float cubeZ(float m, vec4 k){ return k.y*(m-k.x)/(m*(k.y-k.x)); }
float cubeAt(int i, vec3 v){ vec3 a = abs(v); float m = max(a.x,max(a.y,a.z)); vec4 k = uCk[i]; if(m<k.x||m>k.y||k.z<=0.) return 1.; float z = cubeZ(m*.985-.02,k), d = i==0?textureLod(tC0,v,0.).r:i==1?textureLod(tC1,v,0.).r:textureLod(tC2,v,0.).r; return mix(1.,step(z,d),k.z); }
float cubeSoft(int i, vec3 v, vec3 n, float a){ vec4 k = uCk[i]; if(k.z<=0.) return 1.; float d = length(v); v += n*(.012+d*.006); vec3 w = v/d, t = normalize(cross(w,abs(w.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), b = cross(w,t); float s = 0.; const int N = 5; for(int j=0;j<N;j++){ float r = sqrt((float(j)+.5)/float(N)), q = float(j)*2.39996323+a; s += cubeAt(i,v+(t*cos(q)+b*sin(q))*r*k.w*(.35+d*.16)); } return s/float(N); }
`;
const NOISE = /* glsl */ `uniform highp sampler3D tNoise;`;

/** half the size, with distance and normal side by side: what the next passes look things up in */
export const HALF = /* glsl */ `${HEAD}
void main(){ ivec2 q = ivec2(gl_FragCoord.xy)*2; q += ivec2(int(mod(uFrame,2.)),int(mod(floor(uFrame*.5),2.))); q = min(q,textureSize(tD,0)-1); float z = texelFetch(tD,q,0).r; vec2 uv = (vec2(q)+.5)*uPx; gl_FragColor = z>=1. ? vec4(1e4,0.,0.,1.) : vec4(-viewAt(uv,z).z,texelFetch(tN,q,0).xy,1.); }`;

/** last picture's light at half size, for the bounce to pick up */
export const DIM = /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.); for(int i=0;i<4;i++){ vec3 s = texture2D(t,vUv+(vec2(float(i&1),float(i>>1))-.5)*px).rgb; c += min(s,vec3(9.)); } gl_FragColor = vec4(c*.25,1.); }`;

/**
 * Light that has already hit something, and the places it does not reach. Each pixel looks along a line on the screen in both
 * directions and keeps 32 slices of the sky above it, crossing off the ones that are covered; what covers them lends its colour.
 */
export const BOUNCE = /* glsl */ `${HEAD} uniform sampler2D tH, tW; uniform mat4 uP;
float bits(uint v){ v = v-((v>>1)&0x55555555u); v = (v&0x33333333u)+((v>>2)&0x33333333u); return float((((v+(v>>4))&0x0F0F0F0Fu)*0x01010101u)>>24); }
void main(){
  vec4 h = texture2D(tH,vUv); if(h.x>300.){ gl_FragColor = vec4(0.,0.,0.,1.); return; }
  vec3 p = viewFar(vUv,h.x), v = normalize(-p), n = normalize((vec4(octD(h.yz),0.)*uCam).xyz); p += n*.004*h.x;
  float a = ign_(gl_FragCoord.xy), b = fract(a*7.13+.618*mod(uFrame,16.)), R = clamp(h.x*.55,1.1,7.); vec2 vel = texture2D(tN,vUv).zw;
  vec3 sum = vec3(0.); float open = 0.; const int S = 2, K = 6;
  for(int s=0;s<S;s++){
    float ph = (float(s)+a)*3.14159265/float(S); vec2 om = vec2(cos(ph),sin(ph)); vec3 dir = vec3(om,0.), od = dir-dot(dir,v)*v, ax = normalize(cross(dir,v)); vec3 pn = n-ax*dot(n,ax); float pl = max(length(pn),1e-3), cn = clamp(dot(pn,v)/pl,-1.,1.), an = sign(dot(od,pn))*acos(cn);
    uint mask = 0u; vec2 st = om*vec2(uP[0][0],uP[1][1])*.5*R/h.x;
    for(int side=0;side<2;side++){ float sg = side==0?1.:-1.;
      for(int k=0;k<K;k++){ float f = (float(k)+b)/float(K); f = f*f+.006; vec2 u = vUv+st*sg*f; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) break; vec4 q = textureLod(tH,u,0.); if(q.x>300.) continue;
        vec3 d = viewFar(u,q.x)-p; float dl = length(d); if(dl<1e-3) continue; vec3 w = d/dl, bk = normalize(d-v*(.18+.05*h.x)); vec2 fb = vec2(acos(clamp(dot(w,v),-1.,1.)),acos(clamp(dot(bk,v),-1.,1.)));
        fb = clamp((sg*-fb-an+1.5707963)/3.14159265,0.,1.); fb = sg>0.?fb.yx:fb; uint i0 = uint(fb.x*32.), c = uint(ceil((fb.y-fb.x)*32.)); uint m = c>0u?((0xFFFFFFFFu>>(32u-min(c,32u)))<<min(i0,31u)):0u; float fresh = bits(m&~mask)/32.; mask |= m*uint(dl<R*1.4);
        if(fresh>0.){ vec3 qn = normalize((vec4(octD(q.yz),0.)*uCam).xyz); sum += texture2D(tW,u-vel).rgb*fresh*max(dot(n,w),0.)*(.25+.75*max(dot(qn,-w),0.)); } } }
    open += 1.-bits(mask)/32.;
  }
  gl_FragColor = vec4(sum*3.2/float(S),clamp(open/float(S)*1.02,0.,1.)); }`;

/** carry the noisy result over from one picture to the next */
export const SETTLE = /* glsl */ `${HEAD} uniform sampler2D tH, tNow, tWas, tHw; uniform float uCut;
void main(){ vec4 c = texture2D(tNow,vUv); vec2 u = vUv-texture2D(tN,vUv).zw; float z = texture2D(tH,vUv).x, zw = texture2D(tHw,u).x; vec4 lo = c, hi = c; for(int i=0;i<4;i++){ vec4 s = texture2D(tNow,vUv+(vec2(float(i&1),float(i>>1))*2.-1.)*uPx*3.); lo = min(lo,s); hi = max(hi,s); }
  float k = uCut>.5||any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))||abs(zw-z)>z*.09+.05 ? 1. : .085; vec4 w = texture2D(tWas,u); w = mix(w,clamp(w,lo-.15,hi+.15),.5); gl_FragColor = mix(w,c,k); }`;
/** and smooth what is left without crossing an edge */
export const SMOOTH = /* glsl */ `${HEAD} uniform sampler2D tH, t; uniform vec2 d;
void main(){ vec4 h = texture2D(tH,vUv), c = texture2D(t,vUv); vec3 n = octD(h.yz); float w = 1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 u = vUv+d*(float(i)+.0); vec4 q = texture2D(tH,u); float k = exp(-abs(q.x-h.x)/(.022*h.x+.02))*pow(max(dot(octD(q.yz),n),0.),6.)*exp(-float(i*i)*.09); c += texture2D(t,u)*k; w += k; } gl_FragColor = c/w; }`;

/** Air that can be seen: moonbeams between the branches, a glow round every fire, mist that lies in the hollows. */
export const MIST = /* glsl */ `${HEAD}${SHADOWS}${LAMPS}${NOISE} uniform sampler2D tH, tLand; uniform vec4 uLand; uniform vec3 uSunCol, uSunDir, uEye; uniform float uDawn, uTime, uGlory; uniform vec4 uMist;
float ph(float c, float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5); }
float dens(vec3 p){ float land = texture2D(tLand,(p.xz-uLand.xy)/uLand.zw).r, h = max(p.y-land,0.); vec3 q = p*vec3(.055,.11,.055)+vec3(uTime*.010,0.,uTime*.006); float n = texture(tNoise,q).r*.65+texture(tNoise,q*2.7+.3).r*.35; float low = smoothstep(9.,1.2,p.y); return uMist.x*exp(-h*.10)+uMist.y*exp(-h*mix(.85,.50,low))*smoothstep(.34,.70,n)*(.35+1.5*low); }
void main(){
  float z = texture2D(tH,vUv).x; vec3 vd = viewFar(vUv,1.), rd = mat3(uCam)*vd; float L = min(z,95.), a = ign_(gl_FragCoord.xy); vec3 dir = normalize(rd); float len = length(rd);
  float c = dot(dir,uSunDir); vec3 sun = uSunCol*(.10*ph(c,.72)+.055*ph(c,.15)+.02)*mix(1.,.55,uDawn); vec3 sum = vec3(0.); float T = 1.; const int N = 16;
  for(int i=0;i<N;i++){ float u = (float(i)+a)/float(N), t = L*u*u, dt = L*2.*u/float(N)*len; vec3 p = uEye+rd*t; float d = dens(p), sh = sunAt(p); vec3 s = sun*sh; 
    for(int j=0;j<uLn&&j<9;j++){ vec3 v = p-uLp[j].xyz; float r = length(v); if(r>uLp[j].w) continue; float k = reach(max(r,.6),uLp[j].w,uLc[j].w); if(j<3) k *= cubeAt(j,v); s += uLc[j].rgb*k*.024; }
    sum += T*s*d*dt; T *= exp(-d*dt*.75); if(T<.02) break; }
  gl_FragColor = vec4(sum*uMist.z,T); }`;

/** clouds let more light through where they are thin on the side of the moon, and glow along their edges */
const CLOUD = /* glsl */ `{ vec2 to = normalize(sunDir.xz/(sunDir.y+.22)*1.15-cq+1e-4); float t1 = fb(wq+vec3(to*.10,0.)), t2 = fb(wq+vec3(to*.24,0.)); float through = exp(-(smoothstep(.42,.80,t1)*1.5+smoothstep(.42,.80,t2)*.9+cl*.5)); float near_ = pow(max(md,0.),6.);
  vec3 lit_ = mix(vec3(.040,.060,.105)+vec3(.23,.29,.42)*through*(.35+1.3*near_),mix(vec3(.50,.34,.34),vec3(2.1,1.15,.62),through*(.35+.65*pow(max(md*.5+.5,0.),3.))),dawn); c = mix(c,lit_,cl*.80); }`;

/** Everything is lit here, once. */
export const LIGHT = /* glsl */ `${HEAD}${SHADOWS}${LAMPS} uniform sampler2D tE, tG, tH; uniform samplerCube tEnv; uniform float uEnv, uLod; uniform mat4 uP; uniform vec3 uSunL, uSunI; uniform vec4 uKeyP, uKeyC;
#define PI_ 3.14159265
${SKY.replace(/void main\(\)\{[\s\S]*$/, '').replace('varying vec3 vDir;', '')}
vec3 skyAt(vec3 vDir){ ${SKY.match(/void main\(\)\{([\s\S]*)\}\s*$/)![1]
  .replace(/gl_FragColor = vec4\(c,1\.\);/, 'return c;')
  .replace(
    /float cover = [^;]*;/,
    'vec2 cq = d.xz/(y+.22)*1.15+vec2(time*.004,0.); vec3 wq = vec3(cq,1.); wq.xy += (vec2(n3(wq*1.7),n3(wq*1.7+5.))-.5)*.55; float cover = fb(wq);',
  )
  .replace(/c = mix\(c, clc, cl\*\.72\);/, CLOUD)} }
float D_(float nh, float a2){ float d = nh*nh*(a2-1.)+1.; return a2/(PI_*d*d); }
float V_(float nl, float nv, float a2){ return .5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),1e-4); }
int kind; vec3 N, W, alb, f0, hair; float rough, metal, ex, nv, cave;
/** what one light does to this pixel; sh is how much of it arrives */
vec3 shade(vec3 l, vec3 col, float sh){
  float nl = dot(N,l); vec3 h = normalize(W+l); float nh = max(dot(N,h),0.), vh = max(dot(W,h),0.), r2 = rough*rough, a2 = max(r2*r2,.0008), fr = pow(1.-vh,5.); vec3 d, s = vec3(0.);
  if(kind==1){ float b = pow(max(dot(-W,l),0.),5.); d = vec3(max((nl+.25)/1.25,0.)*.9+.05)+vec3(1.,1.12,.42)*(.42*max(-nl,0.)+b*1.1); d *= .35+.65*cave; }
  else if(kind==6) d = vec3(max((nl+.35)/1.35,0.)+.45*max(-nl,0.)+.35*pow(max(dot(-W,l),0.),4.));
  else if(kind==2){ vec3 w = vec3(.30,.16,.11); d = max((nl+w)/((1.+w)*(1.+w)),0.); d = mix(d,d*vec3(1.05,.98,.96),1.-abs(nl)); sh = mix(sh,pow(sh,.7),.6); }
  else if(kind==3||kind==4) d = vec3(max((nl+.18)/1.39,0.));
  else d = vec3(max(nl,0.));
  if(nl>0.&&kind!=4){ s = (f0+(1.-f0)*fr)*(D_(nh,a2)*V_(nl,nv,a2)*nl); if(kind==2){ float b2 = max(a2*.18,.002); s = s*.75+(f0+(1.-f0)*fr)*(D_(nh,b2)*V_(nl,nv,b2)*nl)*.25; } }
  if(kind==4){ vec3 t = normalize(hair-N*dot(hair,N)*.6), t1 = normalize(t+N*.10), t2 = normalize(t-N*.14); float q1 = dot(t1,h), q2 = dot(t2,h); s = (vec3(.018)*pow(max(1.-q1*q1,0.),52.)+alb*.38*pow(max(1.-q2*q2,0.),15.))*max(nl+.15,0.)*.8; }
  if(kind==3) s += (alb*.7+.02)*ex*pow(1.-nv,3.)*max(nl*.6+.4,0.)*.34;
  return (d*alb*(1.-metal)/PI_+s)*col*sh; }
/** little shadows no map can hold: under a pebble, a strap, a blade of grass */
float close_(vec3 p, vec3 l, float a, float len){ vec3 e = p+l*len; vec4 c0 = uP*vec4(p,1.), c1 = uP*vec4(e,1.); vec3 s0 = c0.xyz/c0.w*.5+.5, s1 = c1.xyz/c1.w*.5+.5; for(int i=0;i<9;i++){ vec3 q = mix(s0,s1,(float(i)+a)/9.); if(any(lessThan(q.xy,vec2(0.)))||any(greaterThan(q.xy,vec2(1.)))) break; float zs = -viewAt(q.xy,texture2D(tD,q.xy).r).z, zq = -viewAt(q.xy,q.z).z; float d = zq-zs; if(d>.004*zq+.004&&d<.10+.02*zq) return smoothstep(.2,1.,float(i)/9.)*.8; } return 1.; }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy); float z = texelFetch(tD,q,0).r;
  if(z>=1.){ gl_FragColor = vec4(skyAt(mat3(uCam)*viewFar(vUv,1.)),1e4); return; }
  vec3 pv = viewAt(vUv,z), p = (uCam*vec4(pv,1.)).xyz; vec4 A = texelFetch(tA,q,0), M = texelFetch(tM,q,0); kind = int(A.a*8.+.5); alb = A.rgb*A.rgb; rough = clamp(M.r,.05,1.); metal = kind==4?0.:M.g; cave = M.b; ex = kind==4?0.:M.a; hair = kind==4?octD(M.ga*2.-1.):vec3(0.,1.,0.); N = octD(texelFetch(tN,q,0).xy);
  W = normalize(uCam[3].xyz-p); nv = clamp(dot(N,W),0.,1.); if(nv<.06&&kind!=1){ N = normalize(N+W*(.06-nv)); nv = .06; } nv = max(nv,.02); f0 = mix(vec3(kind==2?.028:.04),alb,metal); float a = ign_(gl_FragCoord.xy)*6.2831853;
  // bounce and shade, gathered from the four nearest half-size points that lie on the same surface
  vec4 g = vec4(0.); float gw = 0.; { vec2 hs = vec2(textureSize(tH,0)), u = vUv*hs-.5, i0 = floor(u), f = u-i0; for(int i=0;i<4;i++){ vec2 o = vec2(float(i&1),float(i>>1)); ivec2 t = clamp(ivec2(i0+o),ivec2(0),ivec2(hs)-1); float w = (o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y)+.01; vec4 h = texelFetch(tH,t,0); w *= exp(-abs(h.x+pv.z)/(.02*-pv.z+.02))*(.15+max(dot(octD(h.yz),N),0.))+1e-4; g += texelFetch(tG,t,0)*w; gw += w; } g /= gw; }
  float ao = (kind==1?mix(1.,g.a,.75):g.a)*mix(1.,cave,.7);
  // how much sky is above: a look down on the world from far overhead
  float up = 0.; for(int i=0;i<5;i++){ vec2 o = vog(i,5,a); vec3 c = (uTop*vec4(p+N*.35+vec3(0.,.45+float(i)*.26,0.),1.)).xyz; up += within(c,.002)?step(c.z,texture2D(tTop,c.xy+o*(1.2+float(i)*.56)/uSr.w*.5).r):1.; } up = mix(kind==1?.45:.36,1.,up/5.);
  vec3 col = texelFetch(tE,q,0).rgb;
  // moon or sun
  { float nl = dot(N,uSunL), sh = 0.; if(nl>-.35||kind==1){ sh = sunShadow(p,N,uSunL,a); if(sh>0.&&-pv.z<45.) sh *= mix(close_(pv+(vec4(N,0.)*uCam).xyz*.004*-pv.z,(vec4(uSunL,0.)*uCam).xyz,fract(a*.159155+.5),.16+.018*-pv.z),1.,smoothstep(25.,45.,-pv.z)); if(kind==5) sh *= ex; } col += shade(uSunL,uSunI,sh); }
  // fires, lamps, windows, and the Child
  for(int i=0;i<uLn;i++){ vec3 v = uLp[i].xyz-p; float d = length(v); if(d>uLp[i].w) continue; float k = reach(d,uLp[i].w,uLc[i].w); if(k<.0005) continue; float sh = i<3?cubeSoft(i,-v,N,a+float(i)):1.; col += shade(v/d,uLc[i].rgb*k,sh)*mix(1.,.55+.45*ao,step(2.5,float(i))); }
  { vec3 v = uKeyP.xyz-p; float d = length(v); if(uKeyC.r+uKeyC.g>0.&&(uKeyP.w<=0.||d<uKeyP.w)) col += shade(v/d,uKeyC.rgb*reach(d,uKeyP.w,uKeyC.w),1.); }
  // the sky, where it can be seen from here, and what the surroundings send back
  vec3 am = textureLod(tEnv,N,uLod).rgb*uEnv, da = alb*(1.-metal); float vis = ao*up; vec3 deep = max(vec3(vis),(((2.0404*da-.3324)*vis+(-4.7951*da+.6417))*vis+(2.7552*da+.6903))*vis); col += da*am*deep; if(kind==1) col += da*am*.25*vis; if(kind==3) col += am*(alb*.5+.02)*ex*pow(1.-nv,3.)*vis;
  col += da*g.rgb*1.25;
  vec3 R = normalize(mix(reflect(-W,N),N,rough*rough*rough*rough)); vec4 e = rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float e4 = min(e.x*e.x,exp2(-9.28*nv))*e.x+e.y; vec2 ab = vec2(-1.04,1.04)*e4+e.zw; float so = clamp(pow(nv+vis,exp2(-16.*rough-1.))-1.+vis,0.,1.);
  if(kind!=4) col += textureLod(tEnv,R,uLod*rough*(2.-rough)).rgb*uEnv*(f0*ab.x+ab.y)*so*(kind==1?.5:1.);
  gl_FragColor = vec4(col,-pv.z); }`; // with how far away it is, which the next pass may not look up in the depth it draws over

/** distance, haze and mist over what has been lit */
export const AIR = /* glsl */ `${HEAD} uniform sampler2D tL, tV, tH;
${FOG_PARS.replaceAll('cameraPosition', 'uEye').replace('uniform vec3 uFogCol', 'uniform vec3 uEye, uFogCol')}
vec4 mistAt(vec2 uv, float far){ vec2 hs = vec2(textureSize(tH,0)), u = uv*hs-.5, i0 = floor(u), f = u-i0; vec4 s = vec4(0.); float sw = 0.; for(int i=0;i<4;i++){ vec2 o = vec2(float(i&1),float(i>>1)); ivec2 t = clamp(ivec2(i0+o),ivec2(0),ivec2(hs)-1); float w = ((o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y)+.01)*exp(-abs(min(texelFetch(tH,t,0).x,120.)-min(far,120.))/(.06*min(far,120.)+.1))+1e-4; s += texelFetch(tV,t,0)*w; sw += w; } return s/sw; }
void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec4 l = texelFetch(tL,q,0); vec3 c = l.rgb; if(l.a<9e3) c = airFog(c,mat3(uCam)*viewFar(vUv,l.a)); vec4 m = mistAt(vUv,l.a); gl_FragColor = vec4(c*m.a+m.rgb,1.); }`;

/** Many slightly different pictures become one: edges without steps, detail finer than a pixel, no shimmer. */
export const RESOLVE = /* glsl */ `varying vec2 vUv; uniform sampler2D tC, tN, tD, tWas; uniform vec2 uIn, uOut, uJit; uniform float uCut; uniform mat4 uTurn;
vec3 sq(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 un(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),2e-3); }
vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 cy(vec3 c){ float t = c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
vec3 was(vec2 uv){ vec2 p = uv*uOut, c = floor(p-.5)+.5, f = p-c, w0 = f*(-.5+f*(1.-.5*f)), w1 = 1.+f*f*(-2.5+1.5*f), w2 = f*(.5+f*(2.-1.5*f)), w3 = f*f*(-.5+.5*f), w12 = w1+w2, a = (c-1.)/uOut, b = (c+w2/w12)/uOut, d = (c+2.)/uOut;
  vec4 r = vec4(texture2D(tWas,vec2(b.x,a.y)).rgb,1.)*w12.x*w0.y+vec4(texture2D(tWas,vec2(a.x,b.y)).rgb,1.)*w0.x*w12.y+vec4(texture2D(tWas,b).rgb,1.)*w12.x*w12.y+vec4(texture2D(tWas,vec2(d.x,b.y)).rgb,1.)*w3.x*w12.y+vec4(texture2D(tWas,vec2(b.x,d.y)).rgb,1.)*w12.x*w3.y; return max(r.rgb/r.a,0.); }
void main(){ vec2 pp = vUv*uIn; ivec2 i = ivec2(floor(pp+uJit)), top = ivec2(uIn)-1; vec3 s = vec3(0.), m1 = s, m2 = s; float w = 0., zc = 2., near_ = 0.; ivec2 at = i;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q = clamp(i+ivec2(x,y),ivec2(0),top); vec3 c = yc(sq(texelFetch(tC,q,0).rgb)); vec2 d = vec2(i+ivec2(x,y))+.5-uJit-pp; float k = exp(-dot(d,d)*2.3); s += c*k; w += k; near_ = max(near_,k); m1 += c; m2 += c*c; float z = texelFetch(tD,q,0).r; if(z<zc){ zc = z; at = q; } }
  s /= w; m1 /= 9.; vec3 sd = sqrt(max(m2/9.-m1*m1,0.)); vec2 v = texelFetch(tN,at,0).zw; if(zc>=1.){ vec4 t = uTurn*vec4(vUv*2.-1.,1.,1.); v = vUv-(t.xy/t.w*.5+.5); }
  vec2 u = vUv-v; if(uCut>.5||any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))){ gl_FragColor = vec4(un(max(cy(s),0.)),1.); return; }
  float mv = length(v*uOut); vec3 h = yc(sq(was(u))), e = sd*mix(1.55,.95,clamp(mv*.25,0.,1.))+.0015, c = h-m1, q = abs(c/e); float o = max(q.x,max(q.y,q.z)); if(o>1.) h = m1+c/o;
  float k = mix(.035,.11,near_)+clamp(mv*.004,0.,.05); vec3 r = mix(h,s,k); gl_FragColor = vec4(un(max(cy(r),0.)),1.); }`;

/** The lens: what is out of focus melts. First at half size with how far out of focus each point is, then gathered. */
export const BLUR = /* glsl */ `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 uOut; uniform mat4 uIP; uniform vec4 uLens; // focus, strength, largest circle, sharp zone
float circle(float z){ float d = z-uLens.x; d = sign(d)*max(abs(d)-uLens.w,0.); return clamp(d/max(z,.05)*uLens.y,-1.,1.); }
void main(){ vec2 o = .5/uOut; vec4 s = vec4(0.); for(int i=0;i<4;i++){ vec2 u = vUv+(vec2(float(i&1),float(i>>1))*2.-1.)*o; float zd = texture2D(tD,u).r; vec4 p = uIP*vec4(0.,0.,zd*2.-1.,1.); float c = circle(-p.z/p.w); if(zd>=1.) c *= smoothstep(.3,.9,uLens.y); // stars are points: they melt only when the lens is wide open
    vec3 k = texture2D(tC,u).rgb; s += vec4(k/(1.+max(k.r,max(k.g,k.b))*.25),c)*.25; } gl_FragColor = s; }`;
export const LENS = /* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform vec4 uLens; uniform float uFrame; ${IGN}
void main(){ vec4 c = texture2D(t,vUv); float R = uLens.z, a = ign_(gl_FragCoord.xy)*2.4; vec3 s = c.rgb*.6; float w = .6, fg = 0.; const int N = 44; for(int i=0;i<N;i++){ float r = sqrt((float(i)+.5)/float(N)), q = float(i)*2.39996323+a; vec2 o = vec2(cos(q),sin(q))*r*R; vec4 k = texture2D(t,vUv+o*px); float cs = k.a>c.a?min(abs(k.a),max(abs(c.a),0.)):abs(k.a); float b = smoothstep(r-.12,r+.06,cs); s += k.rgb*b; w += b; if(k.a<0.) fg += b; }
  gl_FragColor = vec4(s/w*1.,max(abs(c.a),clamp(fg/float(N)*2.6,0.,1.))); }`;

/** colour, sharpness and grain; the same grade as every other setting, from the same numbers */
export const FINISH = /* glsl */ `varying vec2 vUv; uniform sampler2D tC, tB, tF; uniform float expo, bloom, dawn, fade, time, aspect, white, bars, sat, uSharp, uSoft; uniform vec3 tint; uniform vec2 uOut;
vec3 aces(vec3 x){ const mat3 a = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); } vec3 sq(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 un(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),2e-3); }
void main(){ vec2 e = 1./uOut, q = vUv-.5; vec3 m = sq(texture2D(tC,vUv).rgb), n = sq(texture2D(tC,vUv+vec2(0.,e.y)).rgb), s = sq(texture2D(tC,vUv-vec2(0.,e.y)).rgb), w = sq(texture2D(tC,vUv-vec2(e.x,0.)).rgb), o = sq(texture2D(tC,vUv+vec2(e.x,0.)).rgb); vec3 lo = min(m,min(min(n,s),min(w,o))), hi = max(m,max(max(n,s),max(w,o))); vec3 am = sqrt(clamp(min(lo,1.-hi)/max(hi,1e-3),0.,1.)); vec3 k = -am*uSharp; vec3 c = un(clamp((m+(n+s+w+o)*k)/(1.+4.*k),lo*.9,hi*1.1+.002));
  if(uSoft>0.){ vec4 f = texture2D(tF,vUv); f.rgb = f.rgb/max(1.-max(f.r,max(f.g,f.b))*.25,.02); c = mix(c,f.rgb,smoothstep(.04,.22,f.a)*uSoft); }
  c += texture2D(tB,vUv).rgb*bloom; float v = dot(q*vec2(min(aspect,1.7),1.15),q*vec2(min(aspect,1.7),1.15)); c *= 1.-smoothstep(.12,.95,v)*.62; c = c*expo+white*vec3(1.,.93,.8)*1.6; c = aces(c);
  float l = dot(c,vec3(.2126,.7152,.0722)); c = mix(vec3(l),c,sat); vec3 sh = mix(vec3(.90,1.0,1.10),vec3(1.0,.97,1.02),dawn), hg = mix(vec3(1.05,1.,.93),vec3(1.06,1.,.90),dawn); c *= mix(sh,hg,smoothstep(.05,.65,l)); c = mix(c, c*c*(3.-2.*c), .22); c *= tint;
  c = pow(max(c,0.),vec3(1./2.2)); c += (h(vUv*913.)-.5)*.016; float b = bars*.115; c *= step(b,vUv.y)*step(vUv.y,1.-b); gl_FragColor = vec4(c*(1.-fade),1.); }`;
