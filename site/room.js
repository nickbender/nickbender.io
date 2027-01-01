// A desk, a window, and a record collection. No libraries.
//
// The scene is an illustration cut into layers, the way an animated film is: a
// painted background, and cels for whatever moves. Each layer is a small mesh, so
// he can breathe, type, blink and nod to whatever is playing. A light map turns
// day into night. The records stand on his shelves as part of the picture; the one
// you pick comes off the shelf in 3D, and its disc goes onto the player behind him.
//
// The back of the sleeve is the real <main> element. Where the browser has
// HTML-in-Canvas it is drawn into the scene as a texture; everywhere else the
// same element is laid over the sleeve with a matrix3d.

import drawing from './covers.js';
import { waves } from './waves.js';

const root = document.documentElement;
const $ = id => document.getElementById(id);
const canvas = $('stage'), notes = $('notes'), shelf = $('shelf'), deck = $('deck');
const turn = $('turn'), away = $('away'), nowPlaying = $('now'), stopper = $('stop'), wave = $('wave');
const sections = [...notes.querySelectorAll('section')];
// The whole room needs some space to start with, but once you are in it, a browser bar, a notch of zoom or a smaller window doesn't throw you out
const roomy = matchMedia('(min-width: 1020px) and (min-height: 560px)'), cramped = matchMedia('(max-width: 879px), (max-height: 439px)');
const NOTES = 720; // CSS size of the notes when they are on a sleeve
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------- The records ----------
const FONT = '"Schibsted Grotesk", sans-serif';
// label: [paper, ink]
const RECORDS = {
  home:        { label: ['#d5503a', '#f6ecd4'] },
  uceem:       { label: ['#223f6a', '#f4ead4'] },
  a10:         { label: ['#ece6da', '#17161a'] },
  ibm:         { label: ['#ff4f86', '#fff3da'] },
  mylife:      { label: ['#8f7cc9', '#fbeee4'] },
  huckleberry: { label: ['#f39a83', '#14263f'] },
  wistia:      { label: ['#74c3ec', '#17375e'] },
};
function set(x, size, color, weight = 700, spacing = -6, face = null) { x.font = `${weight} ${size}px ${face ? `"${face}"` : FONT}`; x.fillStyle = color; x.letterSpacing = spacing + 'px'; }
const ids = sections.map(s => s.dataset.r), COUNT = ids.length;
const papers = sections.map(s => hex(getComputedStyle(s).getPropertyValue('--paper').trim()));

// ---------- The picture ----------
// Everything is placed in the illustration's own pixels, 1449 tall.
const PIC = [2900, 1449], WIDE = 2900;
const LAYERS = { // where each cel sits
  body: [1235, 568, 1936, 1308], head: [1452, 321, 1742, 732],
};
const SCREEN = [[750.5, 535], [1187.5, 563], [1199, 828.5], [769, 908]], LAPTOP = [[444.5, 901.5], [612, 864.5], [663, 1026.5], [502.5, 1092.5]];

// Where each sleeve stands: left edge, the shelf it sits on, size. Then the same as a
// quad, following the picture's perspective.
const PLACES = [[1940, 499, 214], [2264, 498, 212], [2484, 498, 212], [2264, 1112, 214], [2484, 1112, 214], [2264, 1420, 214], [2484, 1420, 214]];
const lean = (x, y) => [x, 506 + (y - 506) * (1 + 1.65e-4 * (x - 2497))];
const QUADS = PLACES.map(([x, y, w]) => [lean(x, y - w), lean(x + w, y - w), lean(x + w, y), lean(x, y)]);
const PLAYER = [2362, 690, 2640, 806];

// The hands, as pieces on one sheet: where each belongs in the picture, where it is on the sheet, and the knuckle it turns on. R is his right; 0 the palm, 1 to 3 fingers, C the cuff over it.
const SHEET = [512, 305], RAD = Math.PI / 180, HANDS = {
  R0: [1104, 947, 1292, 1052, 0, 0, 1252, 996], R3: [1052, 971, 1106, 1022, 190, 0, 1100, 982],
  R2: [1052, 955, 1134, 1040, 246, 0, 1122, 972], R1: [1070, 962, 1154, 1047, 330, 0, 1138, 982],
  L0: [1122, 997, 1302, 1128, 0, 107, 1268, 1080], RC: [1216, 930, 1315, 1033, 182, 107, 0, 0],
  LC: [1261, 1027, 1323, 1149, 283, 107, 0, 0], L3: [1070, 1011, 1166, 1083, 347, 107, 1156, 1025],
  L2: [1068, 1028, 1166, 1093, 0, 240, 1158, 1047], L1: [1083, 1055, 1174, 1108, 100, 240, 1166, 1077],
};

// ---------- The camera ----------
// Matched to the picture: eye level at y 506, in metres. The player is on the shelf behind him.
const FOCAL = 2400, EYE = [0, 0, 0], PITCH = 0, LEAN = 0, CX = 1288, CY = 506, FLAT = 1.529;
const PLATTER = [1.3515, -0.2352, -2.683], DISC = 0.08729, HALF = DISC / 0.955, THICK = 0.012;
const PIVOT = [1.4658, -0.2237, -2.714], AX = [1, 0, 0], AY = [0.475, 0, -0.88], ARM = 0.124; // across the player, and away from us
const [cp, sp] = [1, 0];
let slots = ids.map(() => [0, 0, -3]);

const VERT = `#version 300 es
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0.,1.); }`;

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }`;


// The covers are drawn in covers.js. This lays them on paper: the line wavers, colour
// pools and thins, the tooth of the sheet shows through, corners wear.
const COVER = `#version 300 es
precision highp float; uniform vec2 size; uniform sampler2D title; uniform int id; out vec4 o;
${NOISE}
void main(){ vec2 p=gl_FragCoord.xy, u=p/size, s=vec2(float(id)*13.7,float(id)*5.1);
  vec2 w=vec2(noise(p/38.+s),noise(p/38.+s+40.))-.5, f=vec2(noise(p/7.+s),noise(p/7.+s+80.))-.5; vec2 q=(p+w*6.+f*.9)/size;
  vec3 c=texture(title,vec2(q.x,1.-q.y)).rgb; float lum=dot(c,vec3(.3,.6,.1));
  float pool=fbm(p/150.+s), brush=noise(vec2(p.x/90.+p.y/420.,p.y/5.)+s), tooth=noise(p/2.3+s);
  c*=.90+.20*pool; c=mix(c,c*c*1.15+c*.12,.35*smoothstep(.50,.72,pool)); c+=(brush-.5)*.03; c+=(tooth-.5)*mix(.035,.075,smoothstep(.1,.5,lum));
  c=mix(c,vec3(.93,.87,.74),.28*smoothstep(.93,1.0,tooth*.55+fbm(p/20.+s)*.75)); // dry brush
  vec2 e=min(u,1.-u); float worn=smoothstep(.022,.0,min(e.x,e.y)+.030*(noise(p/16.+s)-.35)); c=mix(c,vec3(.90,.83,.69),worn*.35);
  c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.94)*vec3(1.,.975,.93); o=vec4(clamp(c,0.,1.),1.); }`;

const CAMERA = `
uniform vec2 res, centre; uniform float S;
const float CP=${cp.toFixed(6)}, SP=${sp.toFixed(6)};
const vec3 EYE=vec3(${EYE.map(v => v.toFixed(3))});
vec3 ray(vec2 px){ vec2 p=(px-centre)/S; return normalize(vec3(p.x, p.y*CP-SP, -p.y*SP-CP)); }`;

const SCENE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; out vec4 o;
uniform sampler2D back; uniform sampler2DArray covers,labels;
uniform vec3 sPos[3]; uniform mat3 sR[3]; uniform vec4 sInfo[3]; uniform vec3 sPaper[3]; // info: half size, layer, has notes, still on the shelf
uniform vec3 dPos[2]; uniform mat3 dR[2]; uniform vec4 dInfo[2];                        // info: radius, layer, spin, on
uniform vec4 sFlex[3]; uniform vec2 sSmear[3]; uniform int boilN; uniform float boilK; // bend across, bend down, twist, pushed perspective; which drawing this is, and how loose
uniform int sleeves; uniform vec4 lift; uniform float liftK; uniform vec3 arm,armTip;
uniform float night; uniform vec4 card; uniform float cardK; uniform int aa;
${CAMERA}${NOISE}
const float CL=${Math.cos(LEAN).toFixed(6)}, SL=${Math.sin(LEAN).toFixed(6)};
const vec3 SHINE=normalize(vec3(-.35,.80,.45)), INK=vec3(.17,.10,.07);
float line(float d,float w,float f){ return smoothstep(w+f,w-f,abs(d)); }
vec3 desk(){ return mix(vec3(.94,.90,.82),vec3(.86,.66,.48),night); }   // the light where the player stands
vec3 hand(){ return mix(vec3(1.,.985,.95),vec3(.80,.74,.70),night); }   // and on whatever is held up close
vec3 vinyl(vec2 q,vec2 qx,vec2 qy,vec3 v,mat3 R,vec4 info,float foot,vec3 mul){
  float r=length(q), cs=cos(info.z), sn=sin(info.z); mat2 turn=mat2(cs,-sn,sn,cs); vec2 m=turn*q; if(v.z<0.) m.x=-m.x; float ma=atan(m.y,m.x);
  if(r<.345){ vec3 c=textureGrad(labels,vec3(m/.345*.5+.5,info.y),turn*qx/.69,turn*qy/.69).rgb*mul; return mix(c,INK,line(r-.345,.006,foot)); }
  vec3 c=vec3(.115,.105,.110)*mix(vec3(1.),mul,.6);
  // grooves: a few drawn rings, never quite closed, going round with the record
  float n=26., i=floor(r*n), f=fract(r*n)-.5, on=step(.42,fract(hash(vec2(i,3.))*7.+ma*.159*(1.+floor(hash(vec2(i,9.))*2.)))); c+=vec3(.070,.064,.062)*on*line(f,.09,foot*n)*step(.39,r)*step(r,.96);
  for(int j=0;j<2;j++) c=mix(c,vec3(.060,.052,.052),line(r-(j==0?.555:.735),.008,foot));
  // the shine: two brushed wedges that stay where the light is
  vec2 e=q/r; vec3 H=normalize(SHINE*R+v), tg=vec3(-e.y,e.x,0.); float x=dot(tg,H)+(noise(vec2(r*17.,2.))-.5)*.035+.012*sin(ma+1.), w=foot*1.5+.004;
  float band=smoothstep(.372,.372+w,r)*smoothstep(.965,.965-w,r); vec3 hi=mix(vec3(.62,.60,.58),vec3(.72,.50,.32),night);
  c=mix(c,hi*.62,band*smoothstep(.125+w,.125-w,abs(x))); c=mix(c,hi*1.22,band*smoothstep(.045+w,.045-w,abs(x+.012))*step(.40,r)); c=mix(c,hi*.55,band*line(x-.185,.012,w)*.8);
  return mix(c,INK*.7,smoothstep(1.-.006-foot*1.6,1.-foot*.4,r));
}
vec2 proj(vec3 w){ w-=EYE; float d=-w.y*SP-w.z*CP; return centre+S*vec2(w.x,w.y*CP-w.z*SP)/d; }
float stick(vec2 g,vec2 a,vec2 b,float r){ vec2 p=g-a,d=b-a; return length(p-d*clamp(dot(p,d)/dot(d,d),0.,1.))-r; }
void over(inout vec4 c,vec3 q,float a){ c=vec4(q*a,a)+c*(1.-a); }
void armAt(vec2 g,inout vec4 c){
  float k=S/2400.*.62, f=.6; vec2 a=proj(arm), b=proj(armTip), d=normalize(b-a), n=vec2(-d.y,d.x); if(n.y<0.) n=-n; vec3 mul=desk(); float ink=max(.8,k*2.4);
  over(c,vec3(.10,.05,.03),.32*smoothstep(f,-f,stick(g-vec2(5.,-7.)*k,a,b,3.2*k)));
  vec4 P[4]; vec3 col[4]; float r[4];
  P[0]=vec4(a-vec2(0.,8.*k),a); r[0]=7.5; col[0]=vec3(.70,.67,.60); P[1]=vec4(a-d*20.*k,b-d*9.*k); r[1]=3.1; col[1]=vec3(.88,.86,.80);
  P[2]=vec4(a-d*24.*k,a-d*37.*k); r[2]=9.; col[2]=vec3(.78,.57,.25); P[3]=vec4(b-d*19.*k,b); r[3]=5.; col[3]=vec3(.24,.21,.21);
  for(int i=0;i<4;i++){ float s=stick(g,P[i].xy,P[i].zw,r[i]*k); over(c,INK,smoothstep(ink+f,ink-f,s)); vec3 q=col[i]*mul; float u=dot(g-P[i].xy,n)/(r[i]*k); q=mix(q,q*vec3(.72,.68,.68),smoothstep(-.05,-.25,u)); q=mix(q,q+.16,smoothstep(.25,.05,abs(u-.45))); over(c,q,smoothstep(f,-f,s)); }
}
float slab(vec2 g,vec4 b,float r){ vec2 q=abs(g-(b.xy+b.zw)*.5)-(b.zw-b.xy)*.5+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
// A sleeve is a thin sheet that gives: z = bend across, bend down and a twist. Rays meet that surface exactly.
// Near things are drawn a little too near while it turns, the way you would push it with a pencil.
bool sheet(int i,vec2 px,inout vec4 c,inout float best){
  vec3 rd=ray(px); float H=sInfo[i].x; vec4 fl=sFlex[i]; vec3 zs=vec3(1.,1.,1./fl.w), a=((EYE-sPos[i])*zs)*sR[i]/H, d=(rd*zs)*sR[i]/H; float t0=-dot(a,d)/dot(d,d); a+=d*t0;
  float tn=1e4; vec3 p=vec3(0.), eye=a-d*t0; float sd=0.;
  float A=-(fl.x*d.x*d.x+fl.y*d.y*d.y+fl.z*d.x*d.y), B=d.z-(2.*fl.x*a.x*d.x+2.*fl.y*a.y*d.y+fl.z*(a.x*d.y+a.y*d.x)), C0=a.z-(fl.x*(a.x*a.x-.35)+fl.y*(a.y*a.y-.35)+fl.z*a.x*a.y);
  for(int s=0;s<2;s++){ float th=s==0?.030:-.030, C=C0-th; vec2 t=vec2(1e4); if(abs(A)<1e-5) t.x=-C/B; else { float q=B*B-4.*A*C; if(q>0.){ q=-.5*(B+(B<0.?-1.:1.)*sqrt(q)); t=vec2(q/A,C/q); } }
    for(int j=0;j<2;j++){ float tj=j==0?t.x:t.y; vec3 h=a+d*tj; if(max(abs(h.x),abs(h.y))<=1.&&tj<tn){ tn=tj; p=h; sd=s==0?1.:-1.; } } }
  for(int s=0;s<4;s++){ bool ax=s<2; float w=(s==0||s==2)?1.:-1., t=ax?(w-a.x)/d.x:(w-a.y)/d.y; vec3 h=a+d*t; float z=h.z-(fl.x*(h.x*h.x-.35)+fl.y*(h.y*h.y-.35)+fl.z*h.x*h.y); if(abs(z)<=.030&&abs(ax?h.y:h.x)<=1.&&t<tn){ tn=t; p=h; sd=0.; } }
  float far=tn+t0; if(tn>9e3||far<0.||far>=best) return false; best=far;
  vec2 uv=p.xy*.5+.5, sq=p.xy+float(boilN)*vec2(3.7,9.1); float f=far/S/H, mm=1.-max(abs(p.x),abs(p.y)); vec3 al;
  float w=.0080+f*1.6+boilK*(.004+.016*noise(sq*2.2)), ink=smoothstep(w,w-.0008,mm+(noise(p.xy*4.)-.5)*.004)*.95;
  if(sd==0.){ c=vec4(mix(vec3(.90,.83,.70),INK,.25*boilK)*hand(),1.); return true; }
  // cel light from the window: one hard edge that travels over the bend as it turns, broken up like a loaded brush
  vec3 N=normalize(sR[i]*vec3(-(2.*fl.x*p.x+fl.z*p.y),-(2.*fl.y*p.y+fl.z*p.x),1.))*sd; float lam=dot(N,normalize(vec3(-.50,.30,.80)))+boilK*(noise(sq*1.7)-.5)*.05, st=(noise(vec2((p.x*.8+p.y)*13.,float(boilN)*3.+p.x*1.5))-.5)*.13*boilK;
  vec3 mul=hand()*mix(vec3(.66,.60,.66),vec3(1.),smoothstep(.565,.58,lam+st)); mul*=1.+.26*boilK*smoothstep(.945,.955,lam+st*.5);
  // how far the picture moves from one pixel to the next, worked out from the surface itself
  vec3 fn=vec3(-(2.*fl.x*p.x+fl.z*p.y),-(2.*fl.y*p.y+fl.z*p.x),1.), dx=(ray(px+vec2(1.,0.))*zs)*sR[i], dy=(ray(px+vec2(0.,1.))*zs)*sR[i]; float reach=dot(fn,p-eye);
  vec2 gx=(eye+dx*reach/dot(fn,dx)-p).xy*.5, gy=(eye+dy*reach/dot(fn,dy)-p).xy*.5;
  if(sd>0.) al=textureGrad(covers,vec3(uv,sInfo[i].y),gx,gy).rgb*mul;
  else {
    vec2 bu=vec2(1.-uv.x,1.-uv.y); al=sPaper[i]*(1.+(noise(uv*vec2(30.,260.))-.5)*.018+(noise(uv*420.)-.5)*.022);
    if(sInfo[i].z>.5){
      vec4 tx=textureGrad(back,bu,gx*.66,gy*.66);
      if(liftK>.001){ // the lettering under the pointer comes up off the card
        vec2 lo=lift.xy,hi=lift.zw,mid=(lo+hi)*.5; vec2 inb=step(lo,bu)*step(bu,hi); tx*=1.-inb.x*inb.y*step(.02,liftK);
        float z=liftK; vec2 up=vec2(-.0015,-.0070)*z; vec2 at=(bu-mid-up)/(1.+.045*z)+mid;
        vec2 ia=step(lo,at)*step(at,hi); vec4 u4=textureGrad(back,at,gx*.66,gy*.66)*ia.x*ia.y; tx=tx*(1.-u4.a)+u4;
      }
      al=al*(1.-tx.a)+tx.rgb;
    }
    al*=mix(mul,vec3(1.,.985,.95),.45*(1.-boilK*.6));
  }
  c=vec4(mix(al,INK,ink),1.); return true;
}
void shadeAt(vec2 px,inout vec4 c){
  float best=1e4, k=res.y/900.; vec2 wob=boilK>0.?(vec2(noise(px/(46.*k)+float(boilN)*5.3),noise(px/(46.*k)+float(boilN)*8.9+40.))-.5)*3.2*k*boilK:vec2(0.); vec3 rd=ray(px+wob); c=vec4(0.);
  // a flat, hard edged shadow under what is held up
  if(cardK>0.) over(c,vec3(.10,.05,.05),cardK*.46*smoothstep(1.2,-1.2,slab(px-vec2(9.,-11.)*k*cardK,card,3.*k)));
  // a record on its way down darkens the platter under it
  { float t=${(PLATTER[1]).toFixed(5)}/rd.y; if(t>0.) for(int i=0;i<2;i++) if(dInfo[i].w>.5&&dPos[i].y>${(PLATTER[1] + 0.004).toFixed(4)}){ vec3 P=rd*t; float up=dPos[i].y-(0.)-1.*(${(PLATTER[1]).toFixed(5)}); vec2 q=P.xz-dPos[i].xz-vec2(.10,.05)*up; vec3 w=P-vec3(${PLATTER.map(v => v.toFixed(5)).join(',')}); float on=step(length(w.xz),.099); over(c,vec3(.08,.04,.03),on*.42*smoothstep(.006+up*.10,-.006-up*.10,length(q)-dInfo[i].x)*smoothstep(.30,.05,up)); } }
  bool high=false;
  for(int i=0;i<2;i++) if(dInfo[i].w>.5){
    vec3 a=(EYE-dPos[i])*dR[i], b=rd*dR[i]; float t=-a.z/b.z; vec2 q=(a+b*t).xy/dInfo[i].x; float r=length(q); vec3 bx=ray(px+wob+vec2(1.,0.))*dR[i], by=ray(px+wob+vec2(0.,1.))*dR[i]; vec2 qx=(a-bx*a.z/bx.z).xy/dInfo[i].x-q, qy=(a-by*a.z/by.z).xy/dInfo[i].x-q;
    if(t>0.&&t<best&&r<1.&&r>.022){ best=t+.034; high=dPos[i].y>${(PLATTER[1] + 0.02).toFixed(4)}; float near=smoothstep(.10,.0,dPos[i].y-(0.)-1.*(${PLATTER[1].toFixed(5)})); c=vec4(vinyl(q,qx,qy,-b,dR[i],dInfo[i],t/S/dInfo[i].x/max(abs(b.z),.2),mix(hand(),desk(),near)),1.); }
  }
  if(!high) armAt(px,c);
  for(int i=0;i<sleeves;i++){
    // the sleeve itself, or failing that drawn motion: the edge it is leaving behind drags out in strokes of uneven length
    vec2 v=sSmear[i]; float h=0.;
    for(int k0=0;k0<3;k0++){
      if(k0==1){ if(dot(v,v)<=4.) break; vec2 n=normalize(vec2(-v.y,v.x)); h=smoothstep(.30,.85,noise(vec2(dot(px,n)/(13.*k),float(boilN)*7.)))*1.1; if(h<=.04) break; }
      vec4 q=c; float far=best; if(sheet(i,px+wob+v*h*(k0==1?.45:1.),q,far)){ if(k0==0){ c=q; best=far; } else c=vec4(q.rgb*vec3(.96,.92,.90),1.); break; }
    }
  }
}
void main(){
  vec2 g=gl_FragCoord.xy; vec4 sum=vec4(0.), c;
  // a loop, not four calls in a row: Direct3D copies out every call, and took over a minute to compile them
  for(int i=0;i<aa;i++){ vec2 at=aa==4?(i==0?vec2(-.125,-.375):i==1?vec2(.375,-.125):i==2?vec2(.125,.375):vec2(-.375,.125)):(i==0?vec2(-.25):vec2(.25)); shadeAt(g+at,c); sum+=c; }
  sum/=float(aa);
  o=sum;
}`;

const CUT = `#version 300 es
precision highp float; uniform sampler2D art,shape; out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float a=texelFetch(shape,p,0).r; o=vec4(texelFetch(art,p,0).rgb*a,a); }`;

// ---------- The painted layers ----------
// One little mesh shader for all of them. "kind" picks how a layer moves.
const PAINT_V = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec2 uv; out vec2 st,at;
uniform vec4 box,view; uniform vec2 res; uniform int kind; uniform vec4 pose; uniform vec2 quad[4]; 
void main(){
  st=uv; vec2 p=mix(box.xy,box.zw,uv); at=p;
  if(kind==1){ // body: the chest and shoulders rise with each breath
    float up=smoothstep(1290.,820.,p.y)*smoothstep(1250.,1480.,p.x); p.y-=pose.x*up*3.4; p.x+=pose.x*(p.x-1650.)*.0045*up; }
  if(kind==2){ // head: carried by the shoulders, turning on the neck
    vec2 c=vec2(1668.,676.), q=p-c; float a=pose.y, s=sin(a), k=cos(a); p=c+vec2(q.x*k-q.y*s,q.x*s+q.y*k)+vec2(0.,-pose.x*3.2+pose.z); }
  if(kind==3){ // a solid piece of a hand: turned at its knuckle, then with the whole hand at the wrist
    st=mix(quad[2],quad[3],uv); for(int i=0;i<2;i++){ vec2 q=p-quad[i]; float a=i==0?pose.x:pose.y, c=cos(a), s=sin(a); p=quad[i]+vec2(c*q.x+s*q.y,c*q.y-s*q.x); } at=p; }
  if(kind==7){ // a sleeve on the shelf, drawn with room around it for its outline
    st=uv*1.36-.18; vec2 q=st, m=vec2(.5,1.); q=m+(q-m)*(1.+.07*pose.x); q.y-=.035*pose.x; p=mix(mix(quad[0],quad[1],q.x),mix(quad[3],quad[2],q.x),q.y); at=p; }
  if(kind==4){ // screens: a quad, bowed like the glass
    vec2 a=mix(quad[0],quad[1],uv.x), b=mix(quad[3],quad[2],uv.x); a.y+=pose.x*4.*uv.x*(1.-uv.x); b.y+=pose.y*4.*uv.x*(1.-uv.x); p=mix(a,b,uv.y); at=p; }
  vec2 s=(p*view.x+view.yz)/res; gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.);
}`;
const PAINT_F = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; in vec2 st,at; out vec4 o;
uniform sampler2D art,mask,nightMap; uniform highp sampler2DArray covers; uniform int kind,layer; uniform float night,time,beat; uniform vec4 view,birds,call;
${NOISE}
vec3 lightAt(vec2 p){ return mix(vec3(1.),texture(nightMap,p/vec2(${WIDE}.,1449.)).rgb*2.5,night); }
float limb(vec2 p,vec2 a,vec2 b,float w0,float w1){ vec2 d=b-a; float h=clamp(dot(p-a,d)/dot(d,d),0.,1.); return smoothstep(.55,-.55,length(p-a-d*h)-mix(w0,w1,h)); }
float bird(vec2 p,float f,float g){ // a body and two jointed wings: the tip trails behind the arm
  float body=limb(p,vec2(-3.6,.5),vec2(3.4,-.3),.7,1.25); p.x=abs(p.x); vec2 a=vec2(.6,-.4), e=a+7.*vec2(cos(f),-sin(f)), t=e+9.*vec2(cos(g),-sin(g));
  return max(body,max(limb(p,a,e,1.25,1.),limb(p,e,t,1.,.25))); }
// His eyelid, in the pixels of the head picture: skin comes down over the eye with the lash line on its edge, and the lower lid rises a little to meet it.
vec3 blink(vec3 c,vec2 p,float b){
  float x=p.x, up=197.7+pow((x-71.)/23.,2.)*4.5, lo=213.4-pow((x-73.5)/19.5,2.)*10.5, shut=210.2-pow((x-75.)/19.,2.)*6.5;
  float lash=mix(up,shut,b), low=mix(lo+1.8,shut,b*b), in1=smoothstep(56.,58.5,x)*smoothstep(95.5,93.,x);
  vec3 skin=mix(texture(art,vec2(66.,219.5)/vec2(290.,411.)).rgb,texture(art,vec2(89.,219.5)/vec2(290.,411.)).rgb,smoothstep(62.,92.,x)), lid=skin*mix(vec3(.90,.83,.80),vec3(.98,.95,.93),smoothstep(up,shut,p.y));
  float cover=smoothstep(up-3.,up-1.6,p.y)*smoothstep(lash+.5,lash-.5,p.y), under=smoothstep(low-.5,low+.5,p.y)*smoothstep(lo+3.2,lo+1.6,p.y);
  float on=smoothstep(0.,.12,b); c=mix(c,lid,cover*in1*on); c=mix(c,skin,under*in1*on);
  float w=mix(1.9,.9,smoothstep(74.,95.,x))*mix(1.,.82,b)*smoothstep(55.5,60.,x); c=mix(c,vec3(.15,.07,.05),smoothstep(w+.6,w-.6,abs(p.y-lash))*in1*on);
  if(x<22.5&&p.y>196.&&p.y<216.){ float y=mix(199.,214.,b); c=mix(c,skin*.93,smoothstep(.42,.6,c.g)*smoothstep(y+.8,y-.8,p.y)*on); } // the far eye, just past the bridge of his nose
  return c;
}
void main(){
  if(kind==0){
    vec2 p=at; vec3 m=texture(mask,p/vec2(${WIDE}.,1449.)).rgb; float f=floor(time*8.)/8.;
    // the speakers, redrawn a dozen times a second while something plays: the box stretches up off the shelf, the cones push out
    float spk=0.; if(beat>=0.&&at.x>2230.&&at.y>560.&&at.y<830.){ spk=1.;
      for(int i=0;i<2;i++){ vec4 b=i==0?vec4(2254.,589.,2387.,794.):vec4(2609.,592.,2742.,812.); float in1=smoothstep(b.x-9.,b.x,p.x)*smoothstep(b.z+9.,b.z,p.x)*smoothstep(b.y-12.,b.y-3.,p.y)*step(p.y,b.w), up=(b.w-p.y)/(b.w-b.y); p.y+=in1*up*beat*3.4; p.x+=in1*((i==0?-1.:1.)*beat*up*.9+(noise(vec2(p.y/26.,f*31.))-.5)*1.1); } }
    for(int i=0;i<4;i++){ vec3 w=i==0?vec3(2305.,731.,34.):i==1?vec3(2690.,746.,35.):i==2?vec3(2303.,635.,17.):vec3(2692.,642.,18.); vec2 d=p-w.xy; p-=d*.15*max(beat,0.)*smoothstep(w.z,w.z*.35,length(d)); }
    p+=m.b*vec2(sin(f*1.3+p.y*.05),cos(f*1.7+p.x*.06))*2.4; vec3 c=texture(art,p/vec2(${WIDE}.,1449.)).rgb;
    if(spk>0.) for(int i=0;i<4;i++){ vec3 w=i==0?vec3(2305.,731.,34.):i==1?vec3(2690.,746.,35.):i==2?vec3(2303.,635.,17.):vec3(2692.,642.,18.); vec2 d=at-w.xy+vec2(0.,(i<2?.3:.8)*3.4*beat); float r=length(d)+(noise(d/9.+f*13.)-.5)*1.6, an=atan(d.y,d.x), on=smoothstep(.40,.52,noise(vec2(an*1.9+float(i)*4.,floor(time*12.)*3.1)));
      c=mix(c,vec3(.62,.56,.50),smoothstep(1.3,.5,abs(r-w.z*(.60+.14*beat)))*on*beat*.75); c=mix(c,vec3(.09,.06,.055),smoothstep(1.5,.6,abs(r-w.z*(.76+.12*beat)))*(1.-on*.6)*beat*.9); } // a loose light line and a dark one ride out with the cone
    if(m.r>.003){ // open sky, seen through the branches: light moving over the cloud, a few birds, stars after dark
      float drift=noise(vec2(at.x/210.+time*.045,at.y/80.)); vec3 s=c*(1.+.09*(smoothstep(.35,.65,drift)-.5)*(1.-night));
      for(int i=0;i<5;i++){ float k=float(i); vec2 b=birds.xy+vec2(-k*44.+k*k*4.,(mod(k,2.)*2.-1.)*k*11.+4.*sin(time*.7+k)); float n=floor(time*14.)/14., w=n*(9.5+.5*k)+k*1.9, go=smoothstep(-.35,.15,sin(n*.8+k*1.3)), f=mix(.16,.12+.78*sin(w),go), t=mix(-.12,-.18+.85*sin(w-1.),go); b.y+=1.6*sin(w)*go; // beats in bursts, then glides
        s=mix(s,vec3(.36,.28,.27),bird((at-b)/(1.05-.09*k),f,t)*birds.z); }
      if(night>0.){ vec2 g=at/23., n=floor(g); float h=hash(n); vec2 w=fract(g)-.25-.5*vec2(hash(n+3.),hash(n+8.)); s+=step(.83,h)*smoothstep(.10*h,.02,length(w))*night*2.6*(.6+.4*sin(time*1.6+h*80.))*smoothstep(420.,60.,at.y); }
      c=mix(c,s,m.r); }
    if(birds.w>0.&&m.g>.02) for(int i=0;i<6;i++){ // autumn: now and then a leaf lets go, rocking as it falls
      float k=float(i), T=time/(11.+1.7*k)+k*.37, n=floor(T), u=fract(T)*2.6, h=hash(vec2(k,n)), f1=floor(time*12.)/12., a=f1*(1.5+h)+k*2.;
      if(u<1.){ vec2 q=at-vec2(mix(270.,960.,h)+34.*sin(a)-60.*u,mix(-20.,820.,u)+9.*cos(a*2.)); float r=.9*cos(a)+h*3., cs=cos(r), sn=sin(r); q=vec2(cs*q.x+sn*q.y,cs*q.y-sn*q.x)/(1.35+.5*h);
        float v=(q.x+13.)/26., tip=min(v,1.-v), wide=7.4*pow(max(v,0.),.55)*pow(max(1.-v,0.),1.15)*1.7*(.3+.7*abs(sin(a*.9+h))); q.y+=.012*q.x*q.x; float e=max(wide-abs(q.y)-3.*step(tip,0.),1.3-max(abs(q.y),(-q.x-19.)*.5+max(0.,q.x+11.))), on=smoothstep(-.7,.3,e); // it turns edge on as it rocks
        vec3 lf=mix(vec3(.93,.64,.18),vec3(.80,.42,.13),hash(vec2(n,k+3.))); lf=mix(lf,vec3(.30,.17,.08),max(smoothstep(1.1,.4,e),.55*smoothstep(.8,.2,abs(q.y)))); c=mix(c,lf,on*m.g); } }
    vec3 l=lightAt(at);
    if(night>0.&&m.g>.5&&l.r>1.3){ vec2 w=floor(at/vec2(62.,70.)); l=mix(l,vec3(.30,.32,.5),.85*step(.80,noise(vec2(hash(w)*90.,time*.035+hash(w+4.)*50.)))); } // somebody goes to bed
    o=vec4(c*l,1.); return;
  }
  if(kind==7||kind==8){ // things you can pick up: ink, a paper-coloured rim, and little strokes when they want attention
    vec2 h=(st-.5)*2.; float sz=210., n=(noise(st*5.+float(layer)*9.)-.5); vec2 b=kind==7?vec2(1.):vec2(1.); vec2 e=abs(h)-b; float d=(length(max(e,0.))+min(max(e.x,e.y),0.))*sz*.5; // picture pixels outside the edge
    vec3 L=lightAt(clamp(at,vec2(0.),vec2(${WIDE}.,1449.))); o=vec4(0.);
    if(kind==7){
      float sh=smoothstep(1.,-1.,max(abs(h.x-.07)-1.,abs(h.y-.01)-1.)*sz*.5); o=vec4(vec3(.10,.06,.06)*.55*sh,.55*sh);
      float rim=call.x*7.+n*2.6*call.x; vec3 rc=mix(vec3(1.,.96,.82),vec3(1.,.86,.55),night); float a=smoothstep(1.,-1.,d-rim)*step(.02,call.x); o=mix(o,vec4(rc,1.),a);
      vec2 q=st+(vec2(noise(st.yy*3.+float(layer)*7.),noise(st.xx*3.+float(layer)*5.))-.5)*.008; vec3 c=texture(covers,vec3(q.x,1.-q.y,float(layer))).rgb; c*=mix(L,vec3(max(L.r,max(L.g,L.b))),.35)*mix(vec3(.97,.94,.88),vec3(1.25,1.15,1.05),night); c*=mix(1.,.86,step(.90,q.x+q.y*.10)); 
      float in1=smoothstep(.8,-.8,d); o=mix(o,vec4(c,1.),in1); o=mix(o,vec4(.13,.075,.06,1.),smoothstep(2.6,1.2,abs(d+.8)));
    }
    // three short strokes off the top corner
    for(int i=0;i<3;i++){ float a=(kind==7?-.35:-.95)-float(i)*.42; vec2 dir=vec2(cos(a),sin(a)), q=(h-vec2(.98,-.98))*sz*.5; if(kind==8) q=(at-vec2(2548.,684.)); float g=6., u=dot(q,dir)-10.-g*call.y, v=abs(dot(q,vec2(-dir.y,dir.x))); float len=(i==1?20.:14.)*call.y; float a2=smoothstep(2.6,1.4,v)*step(0.,u)*step(u,len)*step(.05,call.y); o=mix(o,vec4(mix(vec3(.16,.09,.07),vec3(1.,.88,.6),night),1.),a2); }
    return;
  }
  vec4 t=texture(art,st); if(kind==2&&call.x>0.) t.rgb=blink(t.rgb/max(t.a,.004),st*vec2(290.,411.),call.x)*t.a; if(kind==4){ vec2 w=fwidth(st), e=min(st,1.-st)/w; float a=smoothstep(0.,1.6,min(e.x,e.y)); o=vec4(t.rgb*mix(vec3(.95,.94,.92),vec3(1.),night)*a,a); } else o=vec4(t.rgb*lightAt(at),t.a);
  if(kind==5){ // steam off the coffee
    vec2 q=st; float f=floor(time*12.)/12.; float a=0.; for(int i=0;i<2;i++){ float k=float(i), x=.42+.2*k+.13*sin(q.y*5.+f*1.1+k*2.)*(1.-q.y)+.05*sin(q.y*11.-f*1.7+k); a+=smoothstep(.055+.05*(1.-q.y),.0,abs(q.x-x))*smoothstep(1.,.80,q.y)*smoothstep(.02,.55,q.y)*(.55+.45*noise(vec2(q.y*4.+f*1.2,k*9.))); } a*=.34; o=vec4(mix(vec3(1.,.97,.92),vec3(.95,.86,.80),night)*a,a); }
  if(kind==6){ // dust in the window light
    vec2 g=at/64.; float a=0.; for(int i=0;i<2;i++){ vec2 q=g*(1.+.6*float(i))+vec2(time*.05,-time*.035+float(i)*5.); vec2 n=floor(q); float h=hash(n+float(i)*17.); vec2 w=fract(q)-.5-.35*vec2(sin(time*.3+h*30.),cos(time*.23+h*50.)); a+=step(.62,h)*smoothstep(.045,.0,length(w))*(.5+.5*sin(time*.8+h*60.)); }
    float beam=smoothstep(90.,-40.,abs(at.y-(at.x*.52+190.)-120.))*smoothstep(700.,900.,at.x)*smoothstep(1500.,1200.,at.x); a*=.5*beam*(1.-night); o=vec4(vec3(1.,.92,.72)*a,a*.0); }
}`;

// With no graphics card behind the page every frame would be worked out by the processor, so it gets the flat version instead: a painted
// still of the room and real pictures of the covers, everything in its place, nothing redrawn. ?flat shows it anywhere, ?flat=0 never.
const flatly = new URLSearchParams(location.search).get('flat'), memo = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
const card = flatly === '' || (flatly === null && memo('flat')) ? null : canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: flatly !== '0' });
const chip = card ? (x => card.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : card.RENDERER))(card.getExtension('WEBGL_debug_renderer_info')) : 'flat';
const flat = !card || (flatly !== '0' && /swiftshader|basic render|llvmpipe|software/i.test(chip));
const gl = flat ? new Proxy({}, { get: () => () => null }) : card; // the flat version asks it for nothing
let calm = flat || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Compiled in the background where the browser can. If that drags on, the page as written is better than a blank one
const GIVE_UP = 10000, later = gl?.getExtension('KHR_parallel_shader_compile');
async function program(fs, vs = VERT) {
  const p = gl.createProgram(), made = [], from = performance.now();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); made.push(s);
  }
  gl.linkProgram(p);
  while (later && !gl.getProgramParameter(p, later.COMPLETION_STATUS_KHR)) { if (gl.isContextLost() || performance.now() - from > GIVE_UP) throw new Error('The drawing took too long to get ready'); await new Promise(r => setTimeout(r, 16)); }
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(made.map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
function texture(unit, target = gl.TEXTURE_2D, mips = true) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const af = mips && gl.getExtension('EXT_texture_filter_anisotropic');
  if (af) gl.texParameteri(target, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}
const UNIT = { covers: 0, labels: 1, back: 2, title: 3, art: 4, mask: 6, nightMap: 7 };

// ---------- Counting ----------
// Visits are counted by the script in index.html; these say which records, tracks and links people chose. No script, no counting.
const count = (what, name) => { try { window.umami?.track(what, { name }); } catch {} };
document.addEventListener('click', e => { const a = e.target.closest?.('a[href]:not([href^="#"])'); if (a) count('Link', a.textContent.trim()); });

// ---------- Sound ----------
const sound = {
  buffers: {}, waiting: {}, lost: {}, node: null,
  worker() { return this._w ??= Object.assign(new Worker(new URL('band.js', import.meta.url), { type: 'module' }), { onmessage: ({ data: { id, l, r } }) => { this.buffers[id] = [l, r]; this.waiting[id]?.forEach(f => f()); delete this.waiting[id]; } }); },
  // A track with a data-src plays that recording; without one, band.js composes a stand-in
  load(id) {
    if (this.buffers[id]) return Promise.resolve();
    const { src } = notes.querySelector(`[data-track="${id}"]`).dataset;
    if (src && !this.lost[id]) { this.buffers[id] = { src }; return Promise.resolve(); } // nothing is fetched until it is asked for
    return new Promise(done => { if (this.waiting[id]) this.waiting[id].push(done); else { this.waiting[id] = [done]; this.worker().postMessage({ id, sr: 44100 }); } });
  },
  unlock() {
    this.ctx ??= new AudioContext();
    if (!this.out) {
      this.out = this.ctx.createGain(); this.out.gain.value = 0.8; this.ear = this.ctx.createAnalyser(); this.ear.fftSize = 256; this.out.connect(this.ear).connect(this.ctx.destination); this.bins = new Uint8Array(128);
      // Two players, so the old song can fade while the new one gets ready. A phone only lets a page start music from a tap,
      // so both are started by this one, with nothing on them yet; after that they may play when the needle lands.
      this.pair = [0, 1].map(() => {
        const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.tap = this.ctx.createMediaElementSource(el); el.play().catch(() => {});
        el.onended = () => { if (el === this.el) this.ended?.(el.on); };
        el.onpause = el.onplay = () => { if (el === this.el && !el.ended) this.elsewhere?.(el.on, el.paused); }; // from a lock screen, headphones or a phone call
        el.onerror = () => { const was = el.on; if (!was || this.lost[was]) return; this.lost[was] = true; delete this.buffers[was]; this.load(was); };
        return el;
      });
    }
    this.ctx.resume();
  },
  // The next song loads on whichever player is free and waits at its first note. It is never started early and wound back:
  // a phone is slow to wind back, and you hear the opening twice.
  ready(id) { const rec = this.buffers[id]; if (!rec?.src) return; this.el = this.pair.find(e => e !== this.el) ?? this.pair[0]; this.el.pause(); this.el.on = id; this.el.src = rec.src; this.el.play().catch(() => {}); this.el.pause(); this.asked = performance.now(); },
  has(id) { const rec = this.buffers[id]; return !!rec && (!rec.src || (this.el.on === id && (this.el.readyState > 2 || performance.now() - this.asked > 4000))); }, // some phones load nothing until told to play
  // The needle touching down. No surface noise under the music.
  needle() {
    const c = this.ctx, sr = c.sampleRate;
    if (!this.thump) { this.thump = c.createBuffer(1, sr * 0.3, sr); const t = this.thump.getChannelData(0); for (let i = 0; i < t.length; i++) t[i] = Math.sin(i / sr * 6.283 * 62) * Math.exp(-i / 2200) * 0.12; }
    const t = c.createBufferSource(); t.buffer = this.thump; t.connect(this.out); t.start();
  },
  start(id, again) { // again: the needle never left the record
    this.stop(0.05); if (!again) this.needle();
    const g = this.ctx.createGain(), rec = this.buffers[id], now = this.ctx.currentTime; g.gain.setValueAtTime(again ? 0 : 1, now); if (again) g.gain.linearRampToValueAtTime(1, now + 0.25); g.connect(this.out);
    if (rec.src) {
      const { el } = this, turn = el.turn = (el.turn ?? 0) + 1; el.tap.disconnect(); el.tap.connect(g); el.play().catch(() => {});
      this.node = { g, n: { stop: at => setTimeout(() => { if (el.on === id && el.turn === turn) el.pause(); }, Math.max(0, at - this.ctx.currentTime) * 1000) } }; return;
    }
    const [l, r] = rec, b = this.ctx.createBuffer(2, l.length, 44100);
    b.copyToChannel(l, 0); b.copyToChannel(r, 1);
    const n = this.ctx.createBufferSource(); n.buffer = b; n.loop = true;
    n.connect(g); n.start(this.ctx.currentTime + 0.55); this.node = { n, g };
  },
  stop(t = 0.18) {
    for (const k of ['node']) { if (!this[k]) continue; const { n, g } = this[k], c = this.ctx.currentTime; g.gain.cancelScheduledValues(c); g.gain.setValueAtTime(g.gain.value, c); g.gain.linearRampToValueAtTime(0, c + t); n.stop(c + t + 0.02); this[k] = null; }
  },
  level() { if (!this.node) return 0; this.ear.getByteFrequencyData(this.bins); return (this.bins[0] + this.bins[1] + this.bins[2]) / 765; },
};

// Asked for before anything else, so the pictures come down while the shaders compile. Unpacked off the main thread where that is allowed.
const picture = async name => {
  const url = new URL(`art/${name}.webp`, import.meta.url), how = { colorSpaceConversion: 'none' };
  try { const a = await fetch(url); if (!a.ok) throw 0; return await createImageBitmap(await a.blob(), how); } catch { const i = new Image(); i.src = url; await i.decode(); return createImageBitmap(i, how); }
};
const season = window.season ?? 'winter', cels = ['body', 'hands', 'head'];

// The painted still for this season and hour, up only once it has arrived
const wall = document.createElement('div'); wall.id = 'still';
async function still() {
  const i = new Image(), dark = matchMedia('(prefers-color-scheme: dark)').matches; i.src = new URL(`art/flat-${season}-${dark ? 'night' : 'day'}.webp`, import.meta.url); await i.decode(); wall.style.backgroundImage = `url(${i.src})`;
}

async function main() {
  if (!window.OffscreenCanvas) return plain(); // the page as written is already complete
  const pictures = flat ? still() : Promise.all(['room', 'mask', 'dusk', `window-${season}`, `glass-${season}`, ...cels.flatMap(n => [`${n}-colour`, `${n}-shape`])].map(async n => [n, await picture(n)])), shaders = flat ? [{ u: {} }, { u: {} }, { u: {} }, { u: {} }] : Promise.all([program(COVER), program(SCENE), program(PAINT_F, PAINT_V), program(CUT)]);
  pictures.catch(() => {}); shaders.catch?.(() => {}); // both are waited for below
  await Promise.all([`700 40px ${FONT}`, ...ids.slice(1).map(id => `400 40px "t-${id}"`)].map(f => document.fonts.load(f, 'a').catch(() => {})));

  const [cover, scene, cel, cut] = await shaders;
  for (const pr of [cover, scene, cel]) { gl.useProgram(pr.p); for (const [n, u] of Object.entries(UNIT)) if (pr.u[n]) gl.uniform1i(pr.u[n], u); }
  const blank = gl.createVertexArray(); gl.bindVertexArray(blank);
  const fb = gl.createFramebuffer(), ART = 1024, LAB = 512;

  const covers = texture(UNIT.covers, gl.TEXTURE_2D_ARRAY); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.RGBA8, ART, ART, COUNT);
  texture(UNIT.labels, gl.TEXTURE_2D_ARRAY); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, LAB, LAB, COUNT);
  const backTex = texture(UNIT.back); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.generateMipmap(gl.TEXTURE_2D);
  const titleTex = texture(UNIT.title, gl.TEXTURE_2D, false);
  const blankCanvas = size => { const c = new OffscreenCanvas(size, size); return [c, c.getContext('2d')]; };

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  if (!flat) ids.forEach((id, i) => { // the round labels
    const [c, x] = blankCanvas(LAB), [paper, ink] = RECORDS[id].label, s = LAB, side = sections[i].getAttribute('aria-label');
    x.translate(0, s); x.scale(1, -1);
    x.fillStyle = paper; x.fillRect(0, 0, s, s); x.strokeStyle = ink; x.lineWidth = 3;
    x.beginPath(); x.arc(s / 2, s / 2, s * 0.445, 0, 7); x.stroke();
    // off centre on purpose: a label has to look different as it goes round
    x.save(); x.beginPath(); x.arc(s / 2, s / 2, s * 0.445, 0, 7); x.clip(); x.fillStyle = ink; x.fillRect(0, s * 0.60, s, s); x.restore();
    x.textAlign = 'center'; set(x, id === 'huckleberry' ? 44 : 58, ink, 400, 0, i ? `t-${id}` : null); if (!i) x.font = `700 54px ${FONT}`; x.fillText(id === 'a10' || id === 'huckleberry' ? side.toUpperCase() : side, s / 2, s * 0.345, s * 0.70);
    set(x, 36, paper, 700, -1); x.fillText('Side A', s / 2, s * 0.745);
    x.fillStyle = '#111'; x.beginPath(); x.arc(s / 2, s / 2, s * 0.034, 0, 7); x.fill();
    gl.activeTexture(gl.TEXTURE0 + UNIT.labels); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
  });
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

  function paint(i, u = {}) {
    gl.useProgram(cover.p);
    gl.activeTexture(gl.TEXTURE0 + UNIT.title); gl.bindTexture(gl.TEXTURE_2D, titleTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawing(ids[i]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, covers, 0, i);
    gl.viewport(0, 0, ART, ART); gl.uniform2f(cover.u.size, ART, ART); gl.uniform1i(cover.u.id, i);
    for (const [k, v] of Object.entries(u)) Array.isArray(v) ? gl[`uniform${v.length}fv`](cover.u[k], v) : gl.uniform1f(cover.u[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------- The layers ----------
  // Each cel is a plain picture and its shape a second one in black and white, put together on the graphics card, colour already
  // multiplied by shape. Anything that repaints a cel has to divide that out first, or its soft edges turn into a grey line.
  // What is outside the window is painted four times, and the calendar picks. window-* covers that part of the room; glass-* says
  // where there is open sky (red), glass (green) and something that sways (blue).
  const PANE = [232, 0], bits = Object.fromEntries(await pictures ?? []);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const hang = (img, unit = UNIT.art, mips = true) => { const t = texture(unit, gl.TEXTURE_2D, mips); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); if (mips) gl.generateMipmap(gl.TEXTURE_2D); return t; };
  const cutOut = name => { // the picture, inside its shape
    const { width: w, height: h } = bits[`${name}-colour`], colour = hang(bits[`${name}-colour`], UNIT.art, false), shape = hang(bits[`${name}-shape`], UNIT.title, false), t = texture(UNIT.back);
    gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(cut.p); gl.uniform1i(cut.u.art, UNIT.art); gl.uniform1i(cut.u.shape, UNIT.title); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.generateMipmap(gl.TEXTURE_2D); gl.deleteTexture(colour); gl.deleteTexture(shape); gl.bindTexture(gl.TEXTURE_2D, backTex); return t;
  };
  const art = flat ? {} : { plate: null, ...Object.fromEntries(cels.map(n => [n, cutOut(n)])) }; if (!flat) art.plate = hang(bits.room);
  const inset = (img, x, y) => gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, img); if (!flat) { inset(bits[`window-${season}`], ...PANE); gl.generateMipmap(gl.TEXTURE_2D);
  hang(bits.mask, UNIT.mask, false); inset(bits[`glass-${season}`], PANE[0] / 2, PANE[1] / 2); hang(bits.dusk, UNIT.nightMap, false); }

  // A grid to bend, shared by every layer
  const N = 24, grid = [], tri = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) grid.push(i / N, j / N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; tri.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
  const mesh = gl.createVertexArray(); gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grid), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tri), gl.STATIC_DRAW); gl.bindVertexArray(blank);

  // ---------- What is on his screens ----------
  // An orchestrator and the agents it hands work to, going round forever
  const GLASS = 0.8; // drawn no bigger than it is ever seen, and in plain memory: reading it back off the graphics card eight times a second is what stutters
  const [glass, g] = (() => { const c = new OffscreenCanvas(1100 * GLASS, 700 * GLASS), x = c.getContext('2d', { willReadFrequently: true }); x.scale(GLASS, GLASS); return [c, x]; })();
  const AGENTS = ['research', 'interface', 'backend', 'tests', 'review', 'docs'], STATE = { wait: '#5b6478', run: '#f2b45c', done: '#7fca8f', ask: '#c79bf0' };
  const PLAN = [ // agent, starts, takes, waits for
    [0, 1, 11], [1, 9, 20], [2, 11, 22], [3, 26, 15], [5, 30, 12], [4, 42, 9]], LOOP = 58;
  const SAID = [[0, 'plan: split into 6 tasks'], [1, 'research started'], [6, 'research: 4 sources read'], [9, 'interface started'], [11, 'backend started'], [12, 'research done'], [17, 'backend: schema agreed'], [21, 'interface: asks a question'], [23, 'answered, carrying on'], [26, 'tests started'], [30, 'docs started'], [33, 'backend done'], [36, 'tests: 1 failing, fixing'], [41, 'tests all passing'], [42, 'review started'], [47, 'review: 2 notes'], [51, 'review approved'], [53, 'ready for a person'], [56, 'merged']];
  function session(t) {
    const s = t % LOOP, F = (n, w = 500) => { g.font = `${w} ${n}px ${FONT}`; }, box = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.fillStyle = '#20222e'; g.fillRect(0, 0, 1100, 700); g.fillStyle = '#2a2d3b'; g.fillRect(0, 0, 1100, 62); g.fillStyle = '#1a1c26'; g.fillRect(730, 62, 370, 638);
    const run = PLAN.filter(([, a, d]) => s >= a && s < a + d).length, fin = PLAN.filter(([, a, d]) => s >= a + d).length;
    F(30, 700); g.fillStyle = '#f3ead8'; g.textAlign = 'left'; g.fillText('Orchestrator', 28, 42); F(26); g.fillStyle = '#a9afc0'; g.textAlign = 'right'; g.fillText(`${run} running, ${fin} of 6 done`, 1072, 41); g.textAlign = 'left';
    const at = k => [270 + (k % 2) * 232, 92 + (k >> 1) * 178], hub = [112, 352];
    for (const [k, a, d] of PLAN) { // threads out to the agents, with something travelling along the busy ones
      const [x, y] = at(k), on = s >= a, busy = on && s < a + d, m = [x - 26, y + 70], c = [[hub[0] + 62, hub[1]], [hub[0] + 130, hub[1]], [m[0] - 60 - (k % 2) * 200, m[1] - (k % 2 ? 84 : 0)], [m[0] + 26, m[1] - (k % 2 ? 84 : 0)]];
      g.strokeStyle = busy ? '#f2b45c' : on ? '#54705f' : '#3a3e4f'; g.lineWidth = busy ? 5 : 3.5; g.beginPath(); g.moveTo(...c[0]); g.bezierCurveTo(...c[1], ...c[2], ...c[3]); g.stroke();
      if (busy) for (const o of [0, 0.5]) { const u = (s * 0.55 + o + k * 0.13) % 1, v = 1 - u, p = [0, 1].map(i => v * v * v * c[0][i] + 3 * v * v * u * c[1][i] + 3 * v * u * u * c[2][i] + u * u * u * c[3][i]); g.fillStyle = '#ffe0a6'; g.beginPath(); g.arc(...p, 7, 0, 7); g.fill(); }
    }
    g.fillStyle = '#f2b45c'; g.beginPath(); g.arc(...hub, 58 + 3 * Math.sin(s * 3), 0, 7); g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1; g.beginPath(); g.arc(...hub, 46, 0, 7); g.fill(); F(26, 800); g.fillStyle = '#2b1d10'; g.textAlign = 'center'; g.fillText('plan', hub[0], hub[1] + 9); g.textAlign = 'left';
    for (const [k, a, d] of PLAN) {
      const [x, y] = at(k), u = Math.min(1, Math.max(0, (s - a) / d)), ask = k === 1 && s > 21 && s < 23, st = s < a ? 'wait' : ask ? 'ask' : u >= 1 ? 'done' : 'run';
      box(x, y, 212, 146, 14, st === 'run' ? '#3a3b48' : st === 'ask' ? '#43395a' : '#2e3140'); g.fillStyle = STATE[st]; g.beginPath(); g.arc(x + 28, y + 36, st === 'run' ? 9 + 2 * Math.sin(s * 5 + k) : 9, 0, 7); g.fill();
      F(29, 700); g.fillStyle = st === 'wait' ? '#8890a3' : '#f3ead8'; g.fillText(AGENTS[k], x + 48, y + 46); F(23); g.fillStyle = '#a9afc0'; g.fillText({ wait: 'waiting', run: 'working', done: 'done', ask: 'needs an answer' }[st], x + 20, y + 88);
      box(x + 20, y + 110, 172, 11, 5.5, '#1d1f2a'); if (u > 0) box(x + 20, y + 110, Math.max(11, 172 * Math.floor(u * 24) / 24), 11, 5.5, STATE[st]);
    }
    const log = SAID.filter(([a]) => s >= a).slice(-10); F(23);
    log.forEach(([a, w], i) => { const y = 108 + i * 47, n = i === log.length - 1 ? Math.floor((s - a) * 26) : 99; g.fillStyle = '#5b6478'; g.fillText(String(Math.floor(a)).padStart(2, '0'), 752, y); g.fillStyle = i === log.length - 1 ? '#f3ead8' : '#a9afc0'; g.fillText(w.slice(0, n), 794, y); });
    box(748, 628, 332, 48, 10, '#2a2d3b'); F(23); const ask = s < 21 ? '' : s < 23 ? 'use the simpler one' : s > 53 && s < 56 ? 'looks good, ship it' : ''; const typed = ask.slice(0, Math.floor((s - (s < 23 ? 21 : 53)) * 12)); g.fillStyle = '#f3ead8'; g.fillText(typed, 764, 660); if (s % 1 < 0.55) g.fillRect(766 + g.measureText(typed).width, 640, 3, 26);
  }
  session(0); const glassTex = hang(glass);
  // Mochine, on the top shelf. The faces follow the character's own guide: eyes and mouth as [x, y, w, h],
  // swapped whole, never scaled or faded, moving only by whole pixels.
  const mo = (() => {
    const P = 0.636, up = x => [[x, 2.909, P, P], [x + P, 2.273, P, P], [x + 2 * P, 2.909, P, P]], EYES = [[5.5, 2.273, P, 1.273], [7.5, 2.273, P, 1.273]], SMILE = [[4.864, 4.637, P, P], [8.137, 4.637, P, P], [5.5, 5.273, 2.637, P]];
    const face = (eyes, dx = 0) => {
      const w = 292, h = 200, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), k = h / 6.364, X = v => w / 2 + (v - 6.8185 + dx * P) * k, Y = v => (v - 0.908) * k;
      x.fillStyle = '#1b231c'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgb(140 245 106 / 0.07)'; for (let j = 0; j < 10; j++) for (let i = -8; i < 9; i++) x.fillRect(w / 2 + i * P * k + 2, j * P * k + 2, P * k - 4, P * k - 4);
      x.fillStyle = '#8cf56a'; for (const [a, b, ww, hh] of [...eyes, ...SMILE]) x.fillRect(X(a), Y(b), ww * k + 0.6, hh * k + 0.6);
      x.fillStyle = 'rgb(235 250 240 / 0.09)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(96, 0); x.lineTo(20, h); x.lineTo(0, h); x.fill(); return hang(c);
    };
    return { rest: face(EYES), blink: face([[5.5, 2.909, P, P], [7.5, 2.909, P, P]]), wink: face([...up(4.864), EYES[1]]), look1: face(EYES, -1), look2: face(EYES, -2) };
  })();
  const MO = [[2557.93, 134.2], [2614.98, 128.44], [2614.98, 167.65], [2557.93, 173.08]];
  // Once in a long while he looks over at the desk, back at you, blinks, and winks. Times in seconds.
  const MO_TURN = [[0, 'look1'], [0.07, 'look2'], [0.9, 'look1'], [0.97, 'rest'], [1.6, 'blink'], [1.71, 'rest'], [2.3, 'wink'], [2.75, 'rest']];
  const page = (() => { // the laptop: a plan with things getting ticked off
    const c = new OffscreenCanvas(700, 760), x = c.getContext('2d'); x.fillStyle = '#f6f0e2'; x.fillRect(0, 0, 700, 760); x.fillStyle = '#e6dcc8'; x.fillRect(0, 0, 700, 58); x.fillRect(0, 58, 150, 702);
    for (let i = 0; i < 7; i++) { x.fillStyle = i === 1 ? '#c9b48e' : '#d3c6ac'; x.beginPath(); x.roundRect(24, 92 + i * 46, 60 + (i * 37) % 48, 14, 7); x.fill(); }
    x.fillStyle = '#4b3a2c'; x.font = `800 52px ${FONT}`; x.fillText('This Week', 190, 140);
    ['Give context', 'Hand off the work', 'Read what comes back', 'Say what is wrong', 'Say what is good', 'Go outside'].forEach((s, i) => { const y = 214 + i * 84; x.strokeStyle = '#8a6a48'; x.lineWidth = 5; x.beginPath(); x.roundRect(192, y - 30, 36, 36, 7); if (i < 3) { x.fillStyle = '#8fae72'; x.fill(); } x.stroke(); x.fillStyle = i < 3 ? '#9a8a74' : '#4b3a2c'; x.font = `600 36px ${FONT}`; x.fillText(s, 252, y); });
    return hang(c);
  })();

  // ---------- Light or dark ----------
  // Follows the device, and changes when it does
  const dusk = matchMedia('(prefers-color-scheme: dark)'); let night = dusk.matches;
  function setLights(to) { night = to; root.classList.toggle('night', night); if (flat) still(); wake(); }

  // ---------- The notes as a live texture ----------
  const canDraw = !flat && 'texElementSubImage2D' in WebGL2RenderingContext.prototype && 'content' in HTMLCanvasElement.prototype;
  let live = false, tw = 0, tries = 0;
  function upload() {
    const w = Math.round(NOTES * Math.min(2, Math.max(1.25, devicePixelRatio || 1)));
    gl.activeTexture(gl.TEXTURE0 + UNIT.back); gl.bindTexture(gl.TEXTURE_2D, backTex);
    if (w !== tw) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, w, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    while (gl.getError()) { /* clear anything older */ }
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, notes, { width: w, height: w }); // throws until it has painted once
    if (gl.getError()) throw new Error('element upload failed');
    gl.generateMipmap(gl.TEXTURE_2D);
    tw = w; live = true; notes.style.transform = ''; notes.style.opacity = ''; wake();
  }
  function giveUp() { tries = 99; canvas.onpaint = null; live = false; canvas.after(notes); notes.classList.add('over'); }
  if (canDraw) canvas.onpaint = e => {
    if (notes.parentNode !== canvas) return;
    if (live && !e.changedElements?.length) return;
    try { upload(); } catch (err) { if (++tries > 20) { console.info('Notes laid over the sleeve instead:', err.message); giveUp(); } else canvas.requestPaint(); }
  };

  // ---------- Layout ----------
  let near = null, pulling = false, touched = false, tipped = false;
  let rows = null, low = 0, W, H, S, X0, Y0, wide, dpr = 1, big, ledge, view = [1, 0, 0], open, full;
  const project = (w, out = {}) => { out.x = X0 - S * w[0] / w[2]; out.y = Y0 + S * w[1] / w[2]; out.d = -w[2]; return out; };
  const unproject = (x, y, d) => [(x - X0) / S * d, (Y0 - y) / S * d, -d];
  const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); };
  function layout() {
    wide = roomy.matches || (!!wide && !cramped.matches); rows = null;
    root.classList.add('gl'); root.classList.toggle('wide', wide); root.classList.toggle('flat', flat);
    $('controls').hidden = shelf.hidden = deck.hidden = false; (wide ? $('controls').parentNode : $('room')).append(nowPlaying);
    if (canDraw && tries <= 20 && wide && notes.parentNode !== canvas) { canvas.append(notes); notes.classList.remove('over'); canvas.requestPaint(); }
    if (!wide) { if (notes.previousElementSibling !== $('crate')) { $('crate').after(notes); live = false; tw = 0; } notes.classList.remove('over'); notes.style.cssText = ''; }
    else if (notes.parentNode !== canvas) notes.classList.add('over');
    W = canvas.clientWidth; H = canvas.clientHeight;
    size();
    if (wide) { // the whole room to look at; with a sleeve in hand, him and the shelves stay in view beside it
      const side = Math.min(H * 0.80, W * 0.405), edge = Math.max(24, W * 0.022), s = Math.max(H / PIC[1], W / 2860), y = Math.min(0, (H - PIC[1] * s) * 0.75), left = v => Math.min(0, Math.max(W - WIDE * s, v));
      full = [s, left(W - 2790 * s), y]; open = [s, left(edge + side + 8 - 1440 * s), y]; big = { x: edge + side / 2, y: Math.max(18 + side / 2, (H - 62) / 2), side };
    } else {
      const s = Math.max(H / PIC[1], W / (W > H * 1.5 ? 2700 : 1460)); open = full = [s, Math.min(0, Math.max(W - WIDE * s, W - 2748 * s)), Math.min(0, (H - PIC[1] * s) * 0.6)];
      big = { x: W / 2, y: H * 0.47, side: Math.min(W * 0.74, H * 0.80) };
      // Him, his desk and the window to begin with: the records are already in a row under the picture. Then over to the shelf you picked from, with the player in view. The picture frames itself, so there is nothing to drag.
      if (W <= H * 2.2) { const f = Math.max(H / PIC[1], W / 2208), c = W / 960; full = [f, W - 2208 * f, (H - PIC[1] * f) / 2]; open = [c, W - 2818 * c, 0]; rows = [H / 2 - 690 * c, H / 2 - 1030 * c]; }
    }
    aim(); wake();
  }
  // The picture slides across when the sleeve is put aside, and the 3D camera goes with it
  function aim() {
    const k = pan * pan * (3 - 2 * pan); if (rows) open[2] = lerp(...rows, low * low * (3 - 2 * low)); view = open.map((v, i) => lerp(v, full[i], k));
    const over = view[0] * 1.012; view = [over, Math.min(0, Math.max(W - WIDE * over, view[1] + tx * -16)), Math.min(0, Math.max(H - PIC[1] * over, view[2] + ty * -5))];
    S = FOCAL * view[0]; X0 = CX * view[0] + view[1]; Y0 = CY * view[0] + view[2];
    big.half = HALF; big.d = HALF * S / (big.side / 2); big.pos = unproject(big.x, big.y, big.d);
    slots = PLACES.map(([, , w], i) => { const q = QUADS[i], x = (q[0][0] + q[1][0]) / 2, y = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4; return unproject(x * view[0] + view[1], y * view[0] + view[2], HALF * 2 * FOCAL / w); });
    const put = (el, x0, y0, x1, y1) => Object.assign(el.style, { left: x0 * view[0] + view[1] + 'px', top: y0 * view[0] + view[2] + 'px', width: (x1 - x0) * view[0] + 'px', height: (y1 - y0) * view[0] + 'px' }); // real buttons sit exactly over what is painted
    QUADS.forEach((q, i) => put(shelf.children[i], q[0][0], Math.min(q[0][1], q[1][1]), q[1][0], Math.max(q[2][1], q[3][1]))); put(deck, ...PLAYER);
  }

  // ---------- What is where ----------
  let cur = 0, from = null, next = null, face = 1, yaw = Math.PI, vel = 0; // face: 0 cover, 1 notes
  let wanted = null, playing = null, rested = null, armed = 0, motor = 0, spin = [0, 0], hover = -1, over = null, liftK = 0, lift = [0, 0, 0, 0], groove = 0.56, along = 0;
  let px = 0, py = 0, tx = 0, ty = 0, last = 0, T = 9, awake = 0, lit = 0, clockT = 0, aside = true, down = 1, pan = 1, stowed = true, linger = 0;
  const pull = new Float32Array(COUNT), here = new Float32Array(COUNT).fill(1), DONE = 3.7;
  // Changing a record. T runs the new one: sleeve off the shelf from 1.3, disc out, disc down.
  // With nothing in hand (always, on a phone) that starts at once, while the old disc goes home on its own clock.
  let home = 9; const leaves = () => (wide ? 2.2 : 1.86), lands = () => (wide ? 3.05 : 2.62), over2 = () => (wide ? 3.4 : 3.05);
  const wake = (ms = 700) => { awake = Math.max(awake, performance.now() + ms); };

  let shown = 0;
  const show = i => { shown = i; sections.forEach((s, k) => { s.hidden = k !== i; }); root.classList.toggle('home', i === 0); root.classList.remove('early'); };
  function select(i, play = true) {
    wake();
    if (i === cur && next === null) { if (aside && wide) { setAside(false); if (play && !quiet && !playing && !wanted) cue(buttons()[0].dataset.track); } else if (play) toggle(); else if (wide) flip(1); return; }
    if (T < over2()) { next = [i, play]; halt(); return; } // finish the one in hand first, quickly
    unlift(); halt(); stowed = aside || !wide; if (aside && wide) down = 0; from = cur; cur = i; next = null; count('Record', sections[i].getAttribute('aria-label')); T = calm ? 9 : wide || pan < 0.4 ? (stowed ? 1.3 : 0) : 0.75; /* a phone looks over at the shelf first */ home = stowed ? 0 : 9; face = 1; along = 0; aside = false;
    if (calm) { from = null; yaw = Math.PI; down = pan = 0; low = i > 4 ? 1 : 0; if (!wide) { aside = true; pan = down = 1; } } if (calm || !wide) show(i);
    mark(i);
    if (play && !quiet) cue(sections[i].querySelector('.play').dataset.track); else label();
  }
  const buttons = () => [...sections[cur].querySelectorAll('.play')];
  const nameOf = id => notes.querySelector(`[data-track="${id}"]`).textContent;
  // The song's own shape, inked in as it plays; press or drag along it to move the needle
  let inked = null, held = null;
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, length = () => { const id = playing ?? rested; return (id && sound.buffers[id]?.src && sound.el.duration) || 0; };
  function ink() {
    const id = playing ?? rested; wave.hidden = !id || !waves[id] || !sound.buffers[id]?.src; if (wave.hidden) { inked = null; return; }
    if (inked !== id) {
      inked = id; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
      const d = [...waves[id]].map((v, i) => { const x = 3 + i * 5, h = 1.4 + (v / 9) ** 1.7 * 16 + rnd() * 1.2, t = rnd() * 1.3, y = 20 + rnd() * 1.4; return `M${(x - t).toFixed(1)} ${(y - h).toFixed(1)}L${(x + t).toFixed(1)} ${(y + h).toFixed(1)}`; }).join('');
      wave.innerHTML = `<svg viewBox="0 0 231 40" aria-hidden="true"><path d="${d}"/></svg><svg viewBox="0 0 231 40" aria-hidden="true"><path d="${d}"/></svg>`;
    }
    const at = held ?? Math.min(along, 1), s = length(), v = Math.round(at * 100); wave.style.setProperty('--at', `${(at * 100).toFixed(1)}%`);
    if (wave.ariaValueNow !== `${v}`) { wave.setAttribute('aria-valuenow', v); wave.setAttribute('aria-valuetext', `${clock(at * s)} of ${clock(s)}`); }
  }
  function seek(at) { const s = length(); if (!s) return; along = Math.max(0, Math.min(at, 0.995)); sound.el.currentTime = along * s; ink(); wake(1500); }
  const spotOn = e => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  wave.onpointerdown = e => { wave.setPointerCapture(e.pointerId); held = spotOn(e); ink(); };
  wave.onpointermove = e => { if (held !== null) { held = spotOn(e); ink(); } };
  wave.onpointerup = () => { if (held === null) return; const at = held; held = null; seek(at); };
  wave.onpointercancel = () => { held = null; ink(); };
  wave.onkeydown = e => { const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (by && length()) { e.preventDefault(); seek(along + by / length()); } };
  function label() {
    const on = wanted ?? playing;
    notes.querySelectorAll('.play').forEach(b => b.setAttribute('aria-pressed', b.dataset.track === on));
    const held = playing ?? rested; stopper.textContent = held ? nameOf(held) : wanted ? `Loading ${sections[cur].getAttribute('aria-label')}` : ''; stopper.setAttribute('aria-label', `${on ? 'Pause' : 'Resume'} ${stopper.textContent}`); stopper.classList.toggle('on', !!on); nowPlaying.hidden = !on && !rested; ink();
    deck.textContent = deck.title = on ? 'Pause' : rested ? 'Resume' : 'Play';
    turn.textContent = face ? 'See the Cover' : 'See the Tracks'; turn.hidden = aside; away.textContent = aside ? (cur ? `Back to ${sections[cur].getAttribute('aria-label')}` : 'How I Build') : 'Put It Back'; root.classList.toggle('looking', aside);
  }
  let quiet = false; // pause the music and it stays off as you look through the records, until you press play
  function pause() { const id = playing ?? wanted; if (!id) return; quiet = true; rested = id; sound.stop(); playing = wanted = null; label(); wake(1500); }
  function resume() { if (!rested) return; quiet = false; sound.unlock(); if (along > 0) { playing = rested; sound.start(playing, true); } else wanted = rested; rested = null; label(); wake(); }
  sound.elsewhere = (id, off) => { if (off && playing === id) pause(); else if (!off && rested === id) resume(); };
  function cue(id) { quiet = false; sound.unlock(); sound.stop(); playing = rested = null; wanted = id; along = 0; sound.load(id); sound.ready(id); label(); wake(); }
  sound.ended = id => { if (playing !== id) return; const all = buttons(), n = all.findIndex(b => b.dataset.track === id), to = all[(n + 1) % all.length].dataset.track; cue(to); if (document.hidden && sound.buffers[to]?.src) { playing = to; wanted = null; sound.start(to); label(); } }; // a side plays through, and carries on in a pocket
  function halt() { sound.stop(); playing = wanted = rested = null; label(); wake(); }
  function toggle() { if (playing || wanted) pause(); else if (rested) resume(); else cue(buttons()[0].dataset.track); }
  function flip(to = 1 - face) { if (to !== face) vel += to ? -2.4 : 2.4; face = to; unlift(); label(); if (calm) { yaw = Math.PI * face; vel = 0; } wake(1500); }
  function setAside(to = !aside) { aside = to; if (!to) face = 1; unlift(); label(); if (calm) down = pan = aside ? 1 : 0; wake(1500); }
  const unlift = () => { over?.classList.remove('on'); over = null; };

  // ---------- Movement ----------
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const io = t => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
  // What moves is drawn, not tweened: a pose is taken, held for a twelfth of a second (a twenty-fourth in the fast parts), then taken again.
  const pose = { T: 9, yaw: Math.PI, home: 9, down: 1, held: 0, n: 0, k: 0 }, flex = { x: 0, vx: 0, y: 0, vy: 0, z: 0, vz: 0 }, was = {};
  const moving = () => T < DONE || home < 1 || Math.abs(vel) > 0.03 || down % 1 > 0 || Math.abs(flex.x) + Math.abs(flex.y) + Math.abs(flex.z) > 0.006;
  function takePose(dt) {
    // the card gives: it lags behind what turns or throws it, and shivers a little when it stops
    const fly = (wide && T > 1.35 && T < 2.15 ? Math.sin(Math.PI * (T - 1.35) / 0.8) : 0) - (down % 1 > 0 ? (aside ? -1 : 1) * Math.sin(Math.PI * down) * 0.7 : 0), spring = (a, v, to) => { for (let k = 0; k < 4; k++) { flex[v] += ((to - flex[a]) * 260 - flex[v] * 11) * dt / 4; flex[a] += flex[v] * dt / 4; } };
    spring('x', 'vx', Math.max(-0.24, Math.min(0.24, vel * 0.030)) + fly * 0.05); spring('y', 'vy', fly * 0.15); spring('z', 'vz', Math.max(-0.10, Math.min(0.10, vel * 0.012)) - fly * 0.08);
    const go = moving(), quick = Math.abs(vel) > 4.5 || Math.abs(fly) > 0.45;
    if (!go) { Object.assign(pose, { T, yaw, home, down, k: 0, fx: 0, fy: 0, fz: 0 }); return; }
    if ((pose.held += dt) < (quick ? 1 / 24 : 1 / 12) - 0.004) return;
    Object.assign(pose, { T, yaw, home, down, held: 0, n: (pose.n + 1) % 61, k: Math.min(1, Math.abs(vel) * 0.3 + Math.abs(fly) * 1.4 + Math.abs(flex.x) * 5 + (T < DONE - 0.6 ? 0.35 : 0)), fx: flex.x, fy: flex.y, fz: flex.z });
  }
  const seg = (a, b) => io(clamp01((pose.T - a) / (b - a)));            // eased progress through part of the timeline
  const path = (p, t) => p[0].map((_, i) => { const u = 1 - t; return u * u * u * p[0][i] + 3 * u * u * t * p[1][i] + 3 * u * t * t * p[2][i] + t * t * t * p[3][i]; });
  const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
  // Rotation as rows: tilt back by b, turn by a, roll by c
  const rot = (b, a, r = 0) => { const [c, n, C, N, u, w] = [Math.cos(a), Math.sin(a), Math.cos(-b), Math.sin(-b), Math.cos(r), Math.sin(r)]; const m = [[c, 0, n], [N * n, C, -N * c], [-C * n, N, C * c]]; return r ? m.map(q => [q[0] * u + q[1] * w, -q[0] * w + q[1] * u, q[2]]) : m; };
  const mul = (R, v) => R.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);

  // A sleeve somewhere between its place on the ledge (0) and your hands (1).
  function sleeveAt(i, h, turnBy, coming = true, k = 0) {
    const s = slots[i], b = lerp(LEAN * (1 - k), 0, h), z = big.d;
    const from = add(s, [0, 0.030 * k, 0.16 * k]), rise = -s[2] * 0.10; // up off the ledge first, then toward you
    const p = path([from, add(from, coming ? [0, rise, 0.4] : [0, rise * 0.6, 0.5]), add(big.pos, coming ? [0, -0.02, -z * 0.55] : [0, -0.05, -z * 0.75]), big.pos], h);
    const near = h ** 6, edge = Math.abs(Math.sin(turnBy)) ** 1.3; // step back while turning so the near edge doesn't lunge at you
    return { pos: add(p, [0, 0, -1], edge * 0.16 * near * (z / 0.5)), half: HALF, h, b, R: rot(b, turnBy, (coming ? 0.07 : -0.07) * Math.sin(Math.PI * h) * (1 - edge)) };
  }
  // A record on its way from inside a sleeve (0) to the platter (1): out of the side
  // nearest the desk, over the player, then straight down onto the spindle.
  function discAt(s, t, short = false) {
    const side = short ? (s.pos[0] / s.pos[2] > PLATTER[0] / PLATTER[2] ? 1 : -1) : Math.sign(s.R[0][0]) || 1, out = mul(s.R, [side * s.half, 0, 0]); // short: always toward the player
    const p = path([s.pos, add(s.pos, out, short ? 2.3 : 2.9), add(PLATTER, short ? [0, 0.16, 0.42] : [0, 0.05, 0.95]), PLATTER], t), lay = ramp(short ? 0.42 : 0.30, 0.94, t), y = Math.asin(Math.max(-1, Math.min(1, s.R[0][2] * side)));
    return { pos: p, r: DISC, R: rot(lerp(s.b, FLAT, lay), y * (1 - ramp(0.1, 0.5, t)), 0.16 * Math.sin(Math.PI * lay)) };
  }
  // A sleeve pulled a little way off its shelf (0 to 1), kept inside the frame
  function nearShelf(i, k) {
    const c = project(slots[i]), d = c.d * (1 - 0.2 * k), r = HALF * S / d;
    return { pos: unproject(lerp(c.x, Math.min(c.x, W - r - 6), k), c.y - r * 0.10 * k, d), half: HALF, h: 0, b: LEAN, R: rot(0, 0, -0.035 * k) };
  }

  const hub = [-0.1134, -0.021], dc = Math.hypot(...hub), theta = Math.atan2(hub[1], hub[0]); // from the pivot to the spindle
  function armNow() { // up, across, down
    const at = g => theta + Math.acos(Math.max(-1, Math.min(1, (ARM * ARM + dc * dc - g * g) / (2 * ARM * dc)))), play = at(groove / 0.6 * DISC), rest = at(DISC * 1.12), up = Math.min(ramp(0, 0.24, armed), 1 - ramp(0.76, 1, armed)), a = lerp(rest, play, io(clamp01((armed - 0.16) / 0.62)));
    const bob = playing ? 0.0004 * Math.sin(spin[0] + 0.8) : 0, h = lerp(0.0, -0.0075, ramp(0.7, 1, armed)) + 0.016 * up + bob, c = Math.cos(a) * ARM, s = Math.sin(a) * ARM;
    return [PIVOT, [PIVOT[0] + AX[0] * c + AY[0] * s, PIVOT[1] + h, PIVOT[2] + AX[2] * c + AY[2] * s]];
  }

  // ---------- Him ----------
  const STROKE = [-5, -8.5, 1.6, 0.6, 0];
  const him = { breath: 0, head: 0, headTo: 0, dip: 0, push: 0, floor: 0, held: 0, blink: 9, shut: 0, slow: 1, nextBlink: 2, typing: true, swap: 4, tap: 0, finger: [[0, 0, 0], [0, 0, 0]], stroke: [null, null], wrist: [0, 0], wristTo: [0, 0], bird: 14, mo: -18 };
  function live1(dt) { // one tick of being a person
    const t = clockT, e = k => 1 - Math.exp(-dt * k), r = Math.random;
    him.breath = 0.5 - 0.5 * Math.cos(t * 1.45) + 0.06 * Math.sin(t * 0.6);
    if ((him.swap -= dt) < 0) { him.typing = !him.typing; him.swap = him.typing ? 2.5 + r() * 6 : 0.8 + r() * 2.6; him.headTo = him.typing ? (r() - 0.4) * 0.012 : r() < 0.35 ? -0.034 : 0.012 + r() * 0.012; if (Math.abs(him.headTo - him.head) > 0.02) him.nextBlink = Math.min(him.nextBlink, 0.08); } // stops to read, sometimes glances at the laptop
    him.head += (him.headTo - him.head) * e(3.2);
    // A blink: the lid drops fast, rests a moment, and lifts more slowly. Often one goes with a turn of the head.
    if ((him.nextBlink -= dt) < 0) { him.blink = 0; him.slow = r() < 0.15 ? 1.7 : 0.9 + r() * 0.25; him.nextBlink = r() < 0.12 ? 0.42 : 2.4 + r() * 4.4; }
    him.blink += dt / him.slow; { const b = him.blink, s = x => x * x * (3 - 2 * x); him.shut = b < 0.09 ? s(b / 0.09) : b < 0.135 ? 1 : b < 0.33 ? 1 - s((b - 0.135) / 0.195) : 0; }
    // Typing, twelve drawings a second: a finger comes up, strikes, settles; the hands take turns, overlap, and shift about on the wrist
    if ((him.tap -= dt) < 0) { him.tap = 1 / 12; for (const k of [0, 1]) {
      const f = him.finger[k], q = him.stroke[k];
      if (q) { f[q.f] = STROKE[q.t] * q.by; if (++q.t >= STROKE.length) him.stroke[k] = null; }
      else if (him.typing && r() < 0.62) him.stroke[k] = { f: r() < 0.42 ? 0 : r() < 0.7 ? 1 : 2, t: 0, by: 0.75 + r() * 0.4 };
      if (r() < 0.10) him.wristTo[k] = him.typing ? -3.6 + r() * 4.2 : 0; him.wrist[k] += Math.max(-1.1, Math.min(1.1, him.wristTo[k] - him.wrist[k]));
    } }
    // the speakers follow the low end of what is really playing, held on each drawing
    { const lv = playing ? sound.level() : 0; him.floor += (lv - him.floor) * e(3.6); him.push = Math.max(him.push * Math.exp(-dt * 9), clamp01((lv - him.floor) * 9)); if ((him.held += dt) > 1 / 12) { him.held = 0; him.dip = Math.round(him.push * 4) / 4; } }
    if ((him.mo += dt) > 3) him.mo = -45 - r() * 45;
    if ((him.bird -= dt) < -26) him.bird = 25 + r() * 40;
  }

  function sprite(tex, kind, box, set) {
    const u = cel.u; gl.activeTexture(gl.TEXTURE0 + UNIT.art); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.kind, kind); gl.uniform4fv(u.box, box); set?.(u); gl.drawElements(gl.TRIANGLES, tri.length, gl.UNSIGNED_SHORT, 0);
  }
  let shownAt = -9, deckOver = 0;
  function picture2(K) {
    const u = cel.u, nod = him.head; gl.useProgram(cel.p); gl.bindVertexArray(mesh);
    if (clockT - shownAt > 0.12 || clockT < shownAt) { shownAt = clockT; session(clockT + 13); gl.activeTexture(gl.TEXTURE0 + UNIT.art); gl.bindTexture(gl.TEXTURE_2D, glassTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, glass); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform4f(u.view, view[0] * K, view[1] * K, view[2] * K, 0); gl.uniform1f(u.night, +night); gl.uniform1f(u.time, clockT);
    gl.uniform4f(u.birds, 180 - him.bird * 38, 150 + Math.sin(clockT * 0.2) * 20, night ? 0 : 1, season === 'autumn' ? 1 : 0); const me = [him.breath, nod, 0, 0];
    gl.uniform1f(u.beat, playing ? him.dip : -1); gl.disable(gl.BLEND); sprite(art.plate, 0, [0, 0, WIDE, PIC[1]]); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const glassy = (q, a, b) => u => { gl.uniform2fv(u.quad, q.flat()); gl.uniform4f(u.pose, a, b, 0, 0); }; sprite(glassTex, 4, [0, 0, 1, 1], glassy(SCREEN, 7, -5)); sprite(page, 4, [0, 0, 1, 1], glassy(LAPTOP, 0, 0));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // the records, and what they do to be noticed
    QUADS.map((q, i) => [q, i]).sort((a, b) => pull[a[1]] - pull[b[1]]).forEach(([q, i]) => { if (!here[i]) return; const k = pull[i]; /* the one you lift goes over its neighbours */ sprite(art.hands, 7, [0, 0, 1, 1], u => { gl.uniform2fv(u.quad, q.flat()); gl.uniform1i(u.layer, i); gl.uniform4f(u.pose, k, 0, 0, 0); gl.uniform4f(u.call, Math.max(k, 0.2), Math.max(0, k * 2.5 - 1.5), 0, 0); }); });
    const np = deckOver; if (np > 0.02) sprite(art.hands, 8, [2560, 600, 2760, 760], u => gl.uniform4f(u.call, 0, np, 0, 0));
    sprite(mo[MO_TURN.findLast(([t]) => him.mo >= t)?.[1] ?? 'rest'], 4, [0, 0, 1, 1], glassy(MO, 0, 0));
const part = (n, f = 0) => { const [x0, y0, x1, y1, ax, ay, kx, ky] = HANDS[n], k = n[0] === 'R' ? 0 : 1, wrist = HANDS[n[0] + '0'], turn = n[1] === 'C' ? 0 : him.wrist[k];
      sprite(art.hands, 3, [x0, y0, x1, y1], u => { gl.uniform2fv(u.quad, [kx, ky, wrist[6], wrist[7], ax / SHEET[0], ay / SHEET[1], (ax + x1 - x0) / SHEET[0], (ay + y1 - y0) / SHEET[1]]); gl.uniform4f(u.pose, f ? him.finger[k][f - 1] * RAD : 0, turn * RAD, 0, 0); }); };
    part('R0'); part('R3', 3); part('R2', 2); part('R1', 1); sprite(art.body, 1, LAYERS.body, u => gl.uniform4fv(u.pose, me)); part('RC');
    part('L0'); part('L3', 3); part('L2', 2); part('L1', 1); part('LC');
    sprite(art.head, 2, LAYERS.head, u => { gl.uniform4fv(u.pose, me); gl.uniform4f(u.call, him.shut, 0, 0, 0); });
    sprite(art.hands, 5, [560, 905, 700, 1100]); if (!night) sprite(art.hands, 6, [0, 0, 1700, PIC[1]]);
    gl.bindVertexArray(blank);
  }

  // The flat version of a frame: slide the still to where the camera would be, and hold up the sleeve
  const sleeve = document.createElement('div'); sleeve.id = 'sleeve'; if (flat) { canvas.before(wall); canvas.after(sleeve); }
  function lay() {
    wall.style.backgroundSize = `${WIDE * view[0]}px ${PIC[1] * view[0]}px`; wall.style.backgroundPosition = `${view[1]}px ${view[2]}px`;
    const up = wide && pose.down < 0.5; sleeve.hidden = !up; if (!wide) return;
    if (up) { Object.assign(sleeve.style, { left: big.x - big.side / 2 + 'px', top: big.y - big.side / 2 + 'px', width: big.side + 'px', height: big.side + 'px', backgroundColor: getComputedStyle(sections[cur]).getPropertyValue('--paper'), backgroundImage: face ? 'none' : `url(${new URL(`art/cover-${ids[cur]}.webp`, import.meta.url)})` }); }
    place(sleeveAt(cur, up ? 1 : 0, yaw, true), up ? 1 : 0);
  }

  function draw() {
    if (flat) return lay();
    const { T, yaw, home, down } = pose;
    const old = from !== null && (stowed ? home < 1 : T < 2), sleeves = [], discs = [];
    // the new record: into your hands on a wide screen, just off the shelf and back on a phone
    const h = wide ? seg(1.35, 2.15) * (1 - io(down)) : 0, up = wide ? 0 : ramp(1.3, 1.62, T) * (1 - ramp(2.5, 3.0, T));
    const y = T < 2.62 ? 0.42 * Math.sin(Math.PI * clamp01((T - 1.35) / 0.95)) : yaw, mine = wide ? sleeveAt(cur, h, y, true) : nearShelf(cur, up);
    if (h > 0.0005 || up > 0.0005) sleeves.push([mine, cur, 0]);
    if (T > leaves() - 0.08) discs.push([discAt(mine, io(clamp01((T - leaves()) / (lands() - leaves()))), !wide), cur, 0]);
    // the old one: record back into its sleeve, sleeve back to the shelf
    if (old) {
      if (stowed) { const s = nearShelf(from, Math.sin(Math.PI * Math.min(1, home)) ** 0.6 * 0.45); if (home > 0) sleeves.push([s, from, 0]); discs.push([discAt(s, 1 - io(clamp01(home / 0.86)), true), from, 1]); }
      else {
        const hh = 1 - seg(1.05, 1.85), s = sleeveAt(from, hh, Math.PI * (1 - seg(0.95, 1.6)), false); if (hh > 0) sleeves.push([s, from, 0]);
        if (T < 1.06) discs.push([discAt(s, 1 - io(clamp01((T - 0.28) / 0.77))), from, 1]);
      }
    }
    for (let i = 0; i < COUNT; i++) here[i] = sleeves.some(s => s[1] === i) ? 0 : 1;

    const K = canvas.width / W, u = scene.u;
    gl.viewport(0, 0, canvas.width, canvas.height); picture2(K); gl.useProgram(scene.p);
    gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform2f(u.centre, X0 * K, canvas.height - Y0 * K); gl.uniform1f(u.S, S * K);
    const pos = [], R = [], info = [], paper = [], bent = [], smear = []; for (const i in was) if (here[i]) delete was[i];
    for (let i = 0; i < 3; i++) { const s = sleeves[i]; if (!s) { bent.push(0, 0, 0, 1); smear.push(0, 0); pos.push(0, 0, 0); R.push(1, 0, 0, 0, 1, 0, 0, 0, 1); info.push(1, 0, 0, 0); paper.push(0, 0, 0); } else { pos.push(...s[0].pos); R.push(...s[0].R.flat()); info.push(s[0].half, s[1], live && s[1] === shown ? 1 : 0, s[2]);
      const side = Math.abs(s[0].R[0][2]), mid = Math.sin(Math.PI * clamp01(s[0].h)), own = s[1] === cur ? 1 : -0.7; bent.push(pose.k ? pose.fx * own : 0, pose.k ? pose.fy * own : 0, pose.k ? pose.fz * own : 0, 1 + 0.75 * side * side + 0.5 * mid);
      const c = project(s[0].pos), w = was[s[1]], near = w && w.n !== pose.n ? [(c.x - w.x), (c.y - w.y)] : w?.v ?? [0, 0]; if (!w || w.n !== pose.n) was[s[1]] = { x: c.x, y: c.y, n: pose.n, v: near }; const L = Math.hypot(...near), r1 = HALF * S / c.d, m = pose.k && L > 34 && r1 > 70 ? Math.min(1.1, r1 * 0.55 / L) * K : 0; smear.push(near[0] * m, -near[1] * m); paper.push(...papers[s[1]]); } }
    gl.uniform4fv(u.sFlex, bent); gl.uniform2fv(u.sSmear, smear); gl.uniform1i(u.boilN, pose.n); gl.uniform1f(u.boilK, pose.k); gl.uniform1i(u.sleeves, Math.min(3, sleeves.length)); gl.uniform3fv(u.sPos, pos); gl.uniformMatrix3fv(u.sR, true, R); gl.uniform4fv(u.sInfo, info); gl.uniform3fv(u.sPaper, paper);
    const dp = [], dr = [], di = [];
    for (let i = 0; i < 2; i++) { const d = discs[i]; if (d) { dp.push(...d[0].pos); dr.push(...d[0].R.flat()); di.push(d[0].r, d[1], spin[d[2]], 1); } else { dp.push(0, 0, 0); dr.push(1, 0, 0, 0, 1, 0, 0, 0, 1); di.push(1, 0, 0, 0); } }
    gl.uniform3fv(u.dPos, dp); gl.uniformMatrix3fv(u.dR, true, dr); gl.uniform4fv(u.dInfo, di);
    const [p0, p1] = armNow(); gl.uniform3fv(u.arm, p0); gl.uniform3fv(u.armTip, p1);
    gl.uniform4fv(u.lift, lift); gl.uniform1f(u.liftK, liftK);
    const f = (x0, y0, x1, y1) => [x0 * K, canvas.height - y1 * K, x1 * K, canvas.height - y0 * K]; gl.uniform1f(u.night, +night);
    const seen = wide && h > 0.6 ? mine : null, c = seen && project(seen.pos), r = seen && HALF * S / c.d; gl.uniform4fv(u.card, seen ? f(c.x - r * Math.max(0.05, Math.abs(seen.R[0][0])), c.y - r, c.x + r * Math.max(0.05, Math.abs(seen.R[0][0])), c.y + r) : [0, 0, 0, 0]); gl.uniform1f(u.cardK, ramp(0.6, 1, seen ? h : 0));
    gl.uniform1i(u.aa, K >= 1.5 ? 2 : 4);
    // only drawn where something in 3D can be: the player, and a box round each sleeve and record in the air
    const boxes = [], at = (x, y) => [x * view[0] + view[1], y * view[0] + view[2]], m = 24 * H / 900, add4 = b => { // boxes that touch become one, so no edge is laid down twice
      for (let i = 0; i < boxes.length; i++) { const o = boxes[i]; if (b[0] <= o[2] + 2 && b[2] >= o[0] - 2 && b[1] <= o[3] + 2 && b[3] >= o[1] - 2) { boxes.splice(i, 1); return add4([Math.min(b[0], o[0]), Math.min(b[1], o[1]), Math.max(b[2], o[2]), Math.max(b[3], o[3])]); } }
      boxes.push(b);
    }, onto = w => { const d = -w[1] * sp - w[2] * cp; return [X0 + S * w[0] / d, Y0 - S * (w[1] * cp - w[2] * sp) / d, d]; };
    add4([...at(2380, 640), ...at(2650, 750)]);
    sleeves.forEach(([q], i) => {
      const b = [1e9, 1e9, -1e9, -1e9], [vx, vy] = [Math.abs(smear[i * 2]) * 1.1 / K, Math.abs(smear[i * 2 + 1]) * 1.1 / K], deep = bent[i * 4 + 3], sag = 0.04 + Math.abs(bent[i * 4]) + Math.abs(bent[i * 4 + 1]) + Math.abs(bent[i * 4 + 2]);
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-sag, sag]) { const v = mul(q.R, [x, y, z]), [px, py] = onto([0, 1, 2].map(j => q.pos[j] - EYE[j] + v[j] * q.half * (j === 2 ? deep : 1))); b[0] = Math.min(b[0], px); b[1] = Math.min(b[1], py); b[2] = Math.max(b[2], px); b[3] = Math.max(b[3], py); }
      add4([b[0] - vx - m, b[1] - vy - m, b[2] + vx + m, b[3] + vy + m]);
    });
    discs.forEach(([q]) => { const [x, y, d] = onto(q.pos.map((v, j) => v - EYE[j])), r1 = q.r * S / Math.max(0.05, d - q.r) + m; add4([x - r1, y - r1, x + r1, y + r1]); });
    gl.enable(gl.SCISSOR_TEST);
    for (const [x0, y0, x1, y1] of boxes) { const l = Math.max(0, Math.floor(x0 * K)), t = Math.max(0, Math.floor(y0 * K)), w = Math.min(canvas.width, Math.ceil(x1 * K)) - l, v = Math.min(canvas.height, Math.ceil(y1 * K)) - t; if (w > 0 && v > 0) { gl.scissor(l, canvas.height - t - v, w, v); gl.drawArrays(gl.TRIANGLES, 0, 3); } }
    gl.disable(gl.SCISSOR_TEST);
    if (wide) place(mine, h);
  }

  // Where the notes land on screen, as a matrix from element pixels to canvas
  let M = null;
  function place(s, h) {
    const { R, half, pos } = s, facing = h > 0.98 && down < 0.01 && Math.abs(pose.fx || 0) + Math.abs(pose.fz || 0) < 0.03 && shown === cur && R[2][2] * cp + R[1][2] * sp < -0.6;
    const e = 2 * half / NOTES, z = -0.031 * half, rel = pos.map((v, i) => v - EYE[i]);
    const row = (a, b, c) => { const n = [0, 1, 2].map(j => a * R[0][j] + b * R[1][j] + c * R[2][j]); return [-e * n[0], -e * n[1], half * (n[0] + n[1]) + z * n[2] + a * rel[0] + b * rel[1] + c * rel[2]]; };
    const X = row(1, 0, 0), Y = row(0, cp, -sp), D = row(0, -sp, -cp);
    const sx = D.map((v, i) => v * X0 + S * X[i]), sy = D.map((v, i) => v * Y0 - S * Y[i]), n = D[2];
    M = facing ? new DOMMatrix([sx[0], sy[0], 0, D[0], sx[1], sy[1], 0, D[1], 0, 0, n, 0, sx[2], sy[2], 0, D[2]].map(v => v / n)) : null;
    if (live) { try { if (M) canvas.updateElementGeometry?.(notes, { canvasTransform: M }); else canvas.clearElementGeometry?.(notes); } catch { /* the pointer code below does not depend on it */ } }
    else if (notes.parentNode !== canvas) { if (M) notes.style.transform = M; notes.style.opacity = M ? 1 : 0; notes.style.pointerEvents = M ? '' : 'none'; }
  }

  // ---------- Time ----------
  function advance(dt) {
    const ease = k => 1 - Math.exp(-dt * k), on = wanted ?? playing, seat = on ?? rested; // seat: whose groove the needle is over, turning or not
    const hold = !stowed && from !== null && T >= 0.27 && T < 0.3 && armed > 0.02; // nobody lifts a record from under the needle
    if (T < DONE + 1 && !hold) T += dt * (next ? 3.2 : 1.12);
    if (home < 1 && armed < 0.25 && T > 1.15) home = Math.min(1, home + dt * 1.75); // the needle is up, so the old disc can go
    if (T > 1.32 && shown !== cur) show(cur);
    if (from !== null && (stowed ? home === 1 : T > 2.2)) from = null;
    if (next && T >= over2()) { const [i, play] = next; next = null; T = DONE + 1; from = null; if (i !== cur) select(i, play); else if (play) toggle(); }
    // On a phone, once the record is turning (or you've asked for quiet), hold on it a moment, then step back to the whole room
    if (!wide && !aside && !next && T >= DONE && home === 1 && !wanted) { if ((linger += dt) > 3) setAside(true); } else linger = 0;
    if (!calm) clockT += dt;
    down += ((aside ? 1 : 0) - down) * ease(4.5); if (Math.abs((aside ? 1 : 0) - down) < 0.002) down = aside ? 1 : 0;
    pan += ((aside ? 1 : 0) - pan) * ease(aside && !wide ? 1.5 : 2.6); { const to = cur > 4 ? 1 : 0; low += (to - low) * ease(3.2); if (Math.abs(to - low) < 0.002) low = to; } deckOver += ((deckHot ? 1 : 0) - deckOver) * ease(10);
    if (!calm) live1(dt); tx += (px - tx) * ease(4); ty += (py - ty) * ease(4); aim();
    if (T < 2.62) { yaw = 0; vel = -2.4; } else { for (let k = 0; k < 4; k++) { vel += (((aside || down > 0.3 ? 0 : Math.PI * face + (tipped && !face ? 0.16 : 0)) - yaw) * 58 - vel * 11.6) * dt / 4; yaw += vel * dt / 4; } }
    pulling = false; for (let i = 0; i < COUNT; i++) { const to = next !== null ? 0 : i === hover ? 1 : wide && !calm ? coax(i) : 0; pull[i] += (to - pull[i]) * ease(i === hover ? 9 : 7); if (Math.abs(to - pull[i]) > 0.004) pulling = true; if (pull[i] < 0.003) pull[i] = 0; }
    takePose(dt);
    liftK += ((over ? 1 : 0) - liftK) * ease(16); if (liftK < 0.002) liftK = 0;
    // the platter turns only while something is playing, or about to
    const landed = T > lands() + 0.05;
    motor += ((landed && on ? 1 : 0) - motor) * ease(on ? 2.6 : 1.8); if (motor < 0.002) motor = 0;
    spin[0] -= dt * 3.49 * motor; if (from === null || (stowed && home === 0)) spin[1] = spin[0];
    if (seat) { const n = buttons().findIndex(b => b.dataset.track === seat), last = Math.max(1, buttons().length - 1), to = lerp(0.565, 0.32, n / Math.max(last, 2)) - Math.min(along, 1) * 0.035; if (armed < 0.1) groove = to; else groove += (to - groove) * ease(2.5); if (playing) { const e = sound.el; along = sound.buffers[playing].src && e.duration ? e.currentTime / e.duration : along + dt / 45; ink(); } }
    armed = clamp01(armed + dt * (seat && landed ? (wide ? 0.85 : 1.5) : stowed ? -4 : -1.7));
    if (wanted && armed === 1 && sound.has(wanted)) { playing = wanted; wanted = null; sound.start(playing); label(); }
  }
  const busy = () => T < DONE + 1 || home < 1 || low % 1 > 0 || down % 1 > 0 || Math.abs(pan - (aside ? 1 : 0)) > 0.002 || armed % 1 > 0 || liftK % 1 > 0.004 || pulling || Math.abs(vel) > 1e-3 || moving() || Math.abs(px - tx) + Math.abs(py - ty) > 2e-3;

  const late = []; let drawn = 0, deckHot = false;
  const meter = new URLSearchParams(location.search).has('fps') && Object.assign(document.createElement('pre'), { id: 'meter' }), gaps = []; if (meter) document.body.append(meter); // nickbender.io/?fps
  function frame(now) {
    requestAnimationFrame(frame);
    const gap = now - last; last = now; if (gap > 1000) return;
    if (!lit) { lit = now; root.classList.add('lit'); window.ready?.(); }
    // The picture is always drawn in full. The records move in poses, 12 to 24 a second, so 30 frames or even 15 still show all of it.
    // Below about 10 it isn't motion any more: then he holds still and records change at once, as for anyone who asks for less motion.
    if (calm || window.room.steady || now - lit < 3000 || !busy()) late.length = 0;
    else { late.push(gap); if (late.length > 24) { const mid = [...late].sort((a, b) => a - b)[12]; late.length = 0; if (mid > 95) { calm = true; him.shut = 0; } } }
    if (!window.room.steady) advance(Math.max(0, Math.min(0.1, gap / 1000)));
    // Drawn on twos when only the breeze and the record are moving; at full rate for anything you touched
    if (now > awake && !busy()) { if (calm && !playing) return; if (now - drawn < 40) return; }
    drawn = now; const from = performance.now(); draw();
    if (meter && busy()) { gaps.push([gap, performance.now() - from]); if (gaps.length > 90) /* only what is moving: at rest the browser slows itself down */ { const n = gaps.length, by = i => gaps.map(q => q[i]).sort((a, b) => a - b), t = by(0), c = by(1); meter.textContent = [`${Math.round(1000 / t[n >> 1])} fps while moving, slowest ${Math.round(t[n - 1])} ms`, `script ${c[n >> 1].toFixed(1)} ms, slowest ${c[n - 1].toFixed(1)} ms`, `${canvas.width} x ${canvas.height}, ${calm ? 'still, ' : ''}screen scale ${devicePixelRatio}`, `ready after ${(lit / 1000).toFixed(1)} s`, chip].join('\n'); gaps.length = 0; } }
  }

  // ---------- Input ----------
  // Pointer to notes by hand: undo the projection, then look the element up in
  // the notes' own layout. Doesn't rely on the browser hit testing a drawing.
  function under(e) {
    if (!M) return null;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const { a, b, m14: g, c, d, m24: h, e: tx0, f: ty0, m44: w } = M; // solve the 2D projective map
    const A = a - x * g, B = c - x * h, C = x * w - tx0, D2 = b - y * g, E = d - y * h, F = y * w - ty0, det = A * E - B * D2;
    const u = (C * E - B * F) / det, v = (A * F - C * D2) / det;
    if (u < 0 || v < 0 || u > NOTES || v > NOTES) return null;
    for (const el of sections[cur].querySelectorAll('a, button')) {
      const [l, t, w2, h2] = boxOf(el); if (u > l - 6 && u < l + w2 + 6 && v > t - 6 && v < t + h2 + 6) return { el, on: true };
    }
    return { on: true };
  }
  function boxOf(el) { let l = 0, t = 0; const w = el.offsetWidth, h = el.offsetHeight; for (let n = el; n && n !== notes; n = n.offsetParent) { l += n.offsetLeft; t += n.offsetTop; } return [l, t, w, h]; }
  function raise(el) {
    if (el === over) return; unlift(); if (!el) return;
    const [l, t, w, h] = boxOf(el); over = el; lift = [(l - 3) / NOTES, (t - 1) / NOTES, (l + w + 3) / NOTES, (t + h + 2) / NOTES];
    wake();
  }
  // What can be picked up answers as the pointer comes near, and the records stir once, one after another, when you arrive (and once more if nobody touches anything)
  document.documentElement.addEventListener('pointerleave', () => { near = null; wake(); });
  for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { touched = true; });
  function coax(i) {
    const c = [0, 1].map(j => QUADS[i].reduce((a, q) => a + q[j], 0) / 4 * view[0] + view[j + 1]), w = (QUADS[i][1][0] - QUADS[i][0][0]) * view[0], t = (performance.now() - lit) / 1000;
    const close = near ? clamp01(1.9 - Math.hypot(near[0] - c[0], near[1] - c[1]) / w) * 0.45 : 0, stir = touched || !aside ? 0 : Math.max(...[1.4, 16].map(s => Math.sin(Math.PI * clamp01((t - s - i * 0.13) / 0.5)))) * 0.7;
    return Math.max(close, stir);
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return; near = [e.clientX, e.clientY];
    if (!calm) { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; } wake();
    tipped = wide && !calm && !face && e.target === canvas && onSleeve(e); if (wide && !live) canvas.style.cursor = !face && e.target === canvas && onSleeve(e) ? 'pointer' : '';
    if (!wide || !live) return;
    const inside = e.target === canvas || canvas.contains(e.target), hit = inside ? under(e) : null;
    raise(hit?.el ?? null); canvas.style.cursor = hit?.el || (inside && !hit && onSleeve(e)) ? 'pointer' : '';
  });
  const onSleeve = e => { if (aside) return false; const r = big.side / 2; return Math.abs(e.clientX - big.x) < r && Math.abs(e.clientY - big.y) < r; };
  canvas.addEventListener('click', e => {
    if (!wide) return;
    const hit = under(e);
    if (live && hit?.el) { // act on what is drawn there, whichever element the browser thinks was clicked
      if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); act(hit.el); }
    } else if (aside) { /* just the picture */ }
    else if (!hit && onSleeve(e)) flip();
  }, true);
  function act(el) {
    if (el.dataset.track) { const id = el.dataset.track; if (playing === id || wanted === id) pause(); else if (rested === id) resume(); else { cue(id); count('Track', nameOf(id)); } }
    else el.click(); // a real link click, so new tabs and mail behave as usual
  }
  notes.addEventListener('click', e => { const b = e.target.closest?.('.play'); if (b && !(live && e.isTrusted && e.detail)) { const s = ids.indexOf(b.closest('section').dataset.r); if (s === cur) act(b); } });
  notes.addEventListener('focusin', e => { if (wide && aside) setAside(false); else if (wide && !face) flip(1); if (live && e.target.matches?.(':focus-visible')) raise(e.target); });
  notes.addEventListener('focusout', unlift);
  turn.onclick = () => flip(); away.onclick = () => setAside();
  deck.onclick = () => toggle(); deck.onpointerenter = () => { deckHot = true; wake(); }; deck.onpointerleave = () => { deckHot = false; wake(); };
  // On a phone the records are also laid out under the picture, to flick through and press; the notes for the one you pick are right below.
  const spot = i => (i ? sections[i].querySelector('.where').textContent.split(',')[0] : 'How I Build'), crate = $('crate'), onward = document.createElement('button'), top = () => scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  const thumb = i => Object.assign(new Image(), { src: `art/thumb-${ids[i]}.webp`, alt: '', width: 192, height: 192 });
  onward.id = 'onward'; onward.type = 'button'; notes.after(onward);
  [...crate.children].forEach((b, i) => { b.onclick = () => select(i); });
  onward.onclick = () => { select((shown + 1) % COUNT); top(); };
  canvas.addEventListener('click', () => { if (!wide) setAside(); }); // or press the picture to go in or back
  function mark(i) {
    [...shelf.children, ...crate.children].forEach((b, k) => b.setAttribute('aria-current', k % COUNT === i));
    const b = crate.children[i], n = (i + 1) % COUNT, words = document.createElement('span'), t = document.createElement('b'); crate.scrollTo({ left: b.offsetLeft - (crate.clientWidth - b.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
    t.textContent = sections[n].getAttribute('aria-label'); words.append(t, n ? sections[n].querySelector('.where').textContent : spot(0)); onward.replaceChildren(thumb(n), words);
  }

  ids.forEach((id, i) => {
    const b = document.createElement('button'); b.type = 'button';
    b.setAttribute('aria-label', `${sections[i].getAttribute('aria-label')}, ${spot(i)}`); b.dataset.tip = `${sections[i].getAttribute('aria-label')}\n${i ? sections[i].querySelector('.where').textContent : spot(0)}`;
    b.onpointerenter = e => { if (e.pointerType === 'mouse') { hover = i; sound.load(sections[i].querySelector('.play').dataset.track); } wake(1200); }; b.onpointerleave = () => { hover = -1; wake(1500); };
    b.onfocus = () => { if (b.matches(':focus-visible')) hover = i; wake(1200); }; b.onblur = () => { hover = -1; wake(1500); };
    b.onclick = () => { hover = -1; select(i); };
    shelf.append(b);
  });

  Object.values(bits).forEach(b => b.close());
  { const home = sections[0], card = $('card'); for (const q of ['h1', '.role', '.line', '.reach']) card.append(home.querySelector(q).cloneNode(true)); }
  if (!flat) for (let i = 0; i < COUNT; i++) paint(i);
  gl.activeTexture(gl.TEXTURE0 + UNIT.covers); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  layout(); show(0); mark(0); setLights(night); label();
  let sizing; addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(layout, 80); });
  dusk.addEventListener('change', e => setLights(e.matches));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && playing) sound.ctx.resume(); wake(); });
  canvas.addEventListener('webglcontextlost', () => { sound.ctx && sound.stop(); memo('at', aside ? '' : cur); fall(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') pause(); });
  stopper.onclick = toggle;
  window.room = { select, flip, setAside, lights: setLights, him, step: dt => { advance(dt); }, draw, steady: false, get state() { return { live, T, cur, shown, face, yaw, playing, wanted, rested, along, motor, armed, calm, aside, down, lit: !!lit, M: !!M, over: over?.textContent }; } };
  const at = memo('at'); memo('at', ''); // back from a graphics reset: the record you had out
  if (at) select(+at, false); else if (window.early) select(window.early, false);
  last = performance.now(); requestAnimationFrame(frame);
}

function plain() { // anything unexpected: back to the page as written
  root.classList.remove('gl', 'wide', 'home', 'lit', 'early', 'night'); window.ready?.(); $('controls').hidden = shelf.hidden = deck.hidden = true;
  $('room').after(notes); nowPlaying.hidden = true; $('crate')?.remove(); $('onward')?.remove(); notes.style.cssText = ''; sections.forEach(s => { s.hidden = false; });
}
function fall() { // the graphics card gave out or never got going: start again, flat the second time
  const n = +memo('lost') + 1; memo('lost', n); if (!lost || flat || n > 3 || memo('lost') !== `${n}`) return plain();
  if (n > 1 || !root.classList.contains('lit')) memo('flat', 1); location.reload();
}
const lost = flatly === null;
main().catch(err => { console.error(err); fall(); });
