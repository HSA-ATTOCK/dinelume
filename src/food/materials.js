// Surfaces: every food gets fine mottling, bumps and browning worked out on the graphics card.
import * as T from 'three'
export const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+vec3(.1,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return n3(p)*.55+n3(p*2.1+3.)*.29+n3(p*4.3+7.)*.16;}`
export const PAT = {
  none: '',
  leaf: `float lv=abs(vQ.y*2.-1.); float side=abs(fract(vQ.x*7.-lv*1.6)-.5)*2.; float vein=max(smoothstep(.1,.0,lv),smoothstep(.2,.0,side)*.55*smoothstep(1.,.3,lv)); col=mix(col,col*1.55+vec3(.05,.07,.02),vein*.6); hgt-=vein*.35;`,
  lemon: `float r=length(vP.xy),a=atan(vP.y,vP.x); if(abs(vP.z)>.112){float s=abs(fract(a/6.2832*10.)-.5)*2.; float mem=smoothstep(.86,.97,s+.1*smoothstep(.3,.0,r)); float fl=n3(vec3(a*26.,r*4.,1.)); vec3 flesh=mix(vec3(.98,.72,.06),vec3(1.,.9,.36),fl); col=mix(flesh,vec3(1.,.95,.74),max(mem,smoothstep(.8,.86,r))); col=mix(col,vec3(1.,.74,.03),smoothstep(.93,.96,r)); hgt=fl*.7-mem*.4; rgh=.22;}`,
  tomato: `float r=length(vP.xz),a=atan(vP.z,vP.x); if(abs(vP.y)>.09){float w=.5+.5*cos(a*5.+.6*sin(a*2.)); float ch=smoothstep(.12,.34,w)*smoothstep(.22,.32,r)*smoothstep(.82,.74,r); vec3 jelly=mix(vec3(.72,.1,.03),vec3(.95,.34,.1),n3(vP*9.)); float sd=smoothstep(.2,.1,length(fract(vP.xz*6.5)-.5+.18*(n3(floor(vP.xz*6.5).xyy*3.)-.5))); jelly=mix(jelly,vec3(.98,.8,.42),sd*.8); col=mix(vec3(.86,.16,.08),jelly,ch); col=mix(col,vec3(.95,.5,.36),smoothstep(.2,.05,r)*.6); hgt=sd*ch; rgh=mix(.3,.1,ch);}`,
  pickle: `float r=length(vP.xz),a=atan(vP.z,vP.x); if(abs(vP.y)>.06&&r<.95){float w=.5+.5*cos(a*3.); col=mix(vec3(.62,.68,.22),vec3(.42,.52,.1),w*smoothstep(.75,.4,r)); float sd=smoothstep(.25,.12,length(fract(vP.xz*5.)-.5)); col=mix(col,vec3(.85,.82,.5),sd*w*step(r,.66)); } rgh=.22;`,
  strawberry: `if(vP.y<.93&&vColor.r>.6&&vColor.g<.3){float a=atan(vP.z,vP.x),y=vP.y*6.; float row=floor(y); vec2 c=vec2(fract(a/6.2832*13.+mod(row,2.)*.5)-.5,fract(y)-.5); float d=length(c*vec2(.55,.42)*2.4); float sd=smoothstep(.2,.12,d); hgt=smoothstep(.1,.5,d)*1.4+sd*.6; col=mix(col*(.75+.4*smoothstep(.1,.5,d)),vec3(.95,.72,.25),sd); col=mix(col,vec3(1.,.55,.45),smoothstep(.72,.98,vP.y)*.6);}`,
  pizza: `float r=length(vP.xz); float crust=smoothstep(.82,.87,r); float m=fbm(vP*9.+vS*9.); vec3 ch=mix(vec3(.95,.5,.1),vec3(.96,.7,.3),m); ch=mix(ch,vec3(.7,.13,.03),smoothstep(.56,.68,n3(vP*7.+20.+vS*5.))); ch=mix(ch,vec3(.55,.22,.06),smoothstep(.72,.84,n3(vP*15.+5.+vS))*.75); vec3 cr=mix(vec3(.78,.4,.12),vec3(.45,.17,.04),fbm(vP*7.+vS*3.)); cr=mix(cr,vec3(.13,.06,.03),smoothstep(.66,.78,n3(vP*9.+30.+vS*7.))*.8); col=mix(ch,cr,max(crust,step(vP.y,.03))); hgt=m*1.6; rgh=mix(.27,.75,crust);`,
  swirl: `float r=length(vP.xz),a=atan(vP.z,vP.x); float sp=abs(fract(a/6.2832+r*1.15+.06*n3(vP*5.))-.5)*2.; float cr=smoothstep(.2,.08,abs(sp-.5))*smoothstep(.22,.34,r)*smoothstep(.95,.8,r); float oil=smoothstep(.6,.72,n3(vP*6.)); col=mix(col,col*vec3(1.3,.75,.35),oil*.5); col=mix(col,vec3(1.,.93,.8),cr*.95); hgt+=cr*.8;`,
  hammer: `vec2 hq=vec2(atan(vP.z,vP.x)*7.,vP.y*8.); vec2 hi=floor(hq); float hd=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),c=hi+o; vec2 p=o+vec2(h3(vec3(c,1.)),h3(vec3(c,5.)))*.6+.2-fract(hq); hd=min(hd,dot(p,p));} hgt=-sqrt(hd)*.8*smoothstep(1.2,1.5,length(vP.xz)); float st=fbm(vP*2.5); col=mix(col,col*vec3(.45,.35,.32),smoothstep(.45,.75,st)); rgh+=.18*st;`,
  steel: `float st=n3(vec3(vP.y*60.,atan(vP.z,vP.x)*2.,1.)); hgt=st*.15; rgh+=.12*fbm(vP*3.);`,
  grill: `float g=sin(vP.x*8.5+vP.y*2.5+n3(vP*3.+vS)*2.2); float gr=smoothstep(.45,.95,g)*smoothstep(-.3,.3,vP.y+vP.z*.5+.1); col=mix(col,vec3(.045,.022,.016),gr*.88); float fl=smoothstep(.7,.76,n3(vP*17.+vS)); col=mix(col,vec3(.2,.3,.07),fl*.75); col=mix(col,vec3(.8,.3,.1),smoothstep(.74,.8,n3(vP*14.+40.))*.6);`,
  bread: `float b=n3(vP*vec3(3.4,1.,3.4)+vec3(4.,0.,0.)+vS); float sp=smoothstep(.56,.76,n3(vP*vec3(6.5,2.,6.5)+vS*3.)); col=mix(col,vec3(.62,.25,.05),smoothstep(.4,.75,b)*.7); col=mix(col,vec3(.16,.07,.03),sp*smoothstep(.42,.7,b+.15)*.9); float ht=smoothstep(.79,.83,n3(vP*21.+vS)); col=mix(col,vec3(.16,.34,.07),ht*step(.0,vP.y)*.8);`,
  bun: `col=mix(col,col*vec3(.62,.46,.36),smoothstep(.1,.75,vP.y)*smoothstep(.2,.8,fbm(vP*2.)+.25)*step(.0,vP.y));`,
  crumb: `float cr=fbm(vP*9.+vS); col=mix(col*.45,col*1.5,cr); hgt=cr*2.; float g=smoothstep(.6,.9,sin(vP.x*9.))*step(.12,vP.y); col=mix(col,vec3(.03,.015,.01),g*.8);`,
  shroom: `float r=length(vP.xy); float gl=smoothstep(.2,.9,abs(sin(atan(vP.y+.1,vP.x)*30.)))*smoothstep(.62,.55,r)*smoothstep(.3,.4,r)*step(-.1,vP.y); col=mix(col,vec3(.5,.3,.2),gl*.6); col=mix(col,vec3(.55,.36,.22),smoothstep(.3,.75,vP.y)*.7);`,
  glass: `float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.4); diffuseColor.a=mix(GA,.75,fr);`,
  mangoflesh: `float fb=n3(vec3(vP.x*3.,vP.y*18.,vP.z*3.)); col=mix(col,vec3(1.,.8,.2),fb*.5); hgt=fb*.6;`,
  paneer: `float ed=max(abs(vP.x),max(abs(vP.y)*1.2,abs(vP.z)))*.5+max(min(abs(vP.x),abs(vP.z)),abs(vP.y)*1.1)*.5; col=mix(col,vec3(.93,.45,.13),smoothstep(.42,.56,ed+.12*fbm(vP*4.+vS))*.9); col=mix(col,vec3(.07,.03,.02),smoothstep(.56,.64,ed+.1*(n3(vP*5.+vS)-.4))*.85);`,
  crown: '', sauce: `float o=smoothstep(.55,.75,n3(vP*5.+vS)); col=mix(col,col*vec3(1.25,.8,.45),o*.4);`,
}
// One liquid splash: a thin wall of sauce that climbs out of the dish and breaks into points.
export const tip = (a, R, H, t) => { const s = pw(.5 + .5 * Math.cos(a * 13 + 1.3 * Math.sin(a * 2)), 5), h = t * H * (.4 + .06 * Math.sin(a * 5) + s * (.46 + .22 * Math.sin(a * 3 + 1) + .12 * Math.sin(a * 7))); const r = R * (.74 + .52 * t + .16 * s * t); return [Math.cos(a) * r, h, Math.sin(a) * r] }
const pw = Math.pow
const CROWN = `uniform float uT,uR,uH;
vec3 crown(float a,float v){float s=pow(.5+.5*cos(a*13.+1.3*sin(a*2.)),5.);float h=uT*uH*(.4+.06*sin(a*5.)+s*(.46+.22*sin(a*3.+1.)+.12*sin(a*7.)));
float r=uR*(mix(1.02,.74,smoothstep(0.,.3,v))+(.52+.16*s)*uT*v*v)+.05*sin(a*5.+v*5.)*v*(1.-v); return vec3(cos(a)*r,h*pow(v,.9),sin(a)*r);}`

export function surface(o = {}) {
  const { a = '#fff', b = a, rough = .6, metal = 0, scale = 2, bump = .03, char = 0, cscale = 2.2, glow = .12, pat = 'none', clear = 0, opacity = 1, side = T.FrontSide, env = 1 } = o
  const m = new T.MeshStandardMaterial({ color: '#fff', roughness: rough, metalness: metal, vertexColors: true, side, envMapIntensity: env, transparent: clear > 0, opacity, depthWrite: clear === 0 })
  const u = { uA: { value: new T.Color(a) }, uB: { value: new T.Color(b) }, uF: { value: new T.Vector4(scale, bump, char, cscale) }, uG: { value: glow }, uT: { value: 0 }, uR: { value: 1 }, uH: { value: 1 } }
  m.userData.u = u; m.userData.look = { pat, rough, metal, clear }
  m.customProgramCacheKey = () => pat + clear
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;varying vec2 vQ;varying float vS;${pat === 'crown' ? CROWN : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvP=position;vQ=uv;\n#ifdef USE_INSTANCING\nvS=float(gl_InstanceID)*1.37;\n#else\nvS=0.;\n#endif\n${pat === 'crown' ? 'transformed=crown(uv.x*6.28318,uv.y);vP=transformed;' : ''}`)
    if (pat === 'crown') s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `float ca=uv.x*6.28318,cv=max(uv.y,.01);vec3 c0=crown(ca,cv);vec3 objectNormal=normalize(cross(crown(ca+.01,cv)-c0,crown(ca,cv+.01)-c0));`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;varying vec2 vQ;varying float vS;uniform vec3 uA,uB;uniform vec4 uF;uniform float uG;\n#define GA ${(clear || 1).toFixed(2)}\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hgt=fbm(vP*uF.x*2.5+vS); float rgh=roughness;
        vec3 col=diffuseColor.rgb*mix(uA,uB,smoothstep(.3,.7,fbm(vP*uF.x+vS)));
        ${PAT[pat]}
        if(uF.z>0.){float ck=fbm(vP*uF.w+vS*2.+7.);float c=smoothstep(.72-.3*uF.z,.84-.22*uF.z,ck);col=mix(col,vec3(.05,.022,.015),c*.92);rgh=mix(rgh,.75,c);hgt+=c*.4;}
        diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 r1=cross(dy,normal),r2=cross(normal,dx);float dt=dot(dx,r1);
        vec3 g=sign(dt)*(dFdx(hgt)*r1+dFdy(hgt)*r2)*uF.y; normal=normalize(abs(dt)*normal-g);}`)
      .replace('#include <emissivemap_fragment>', `{float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.); totalEmissiveRadiance+=diffuseColor.rgb*uG*(.35+rim);}`)
  }
  return m
}
const D = T.DoubleSide
export const looks = {
  rice: () => surface({ a: '#fffaf0', b: '#f3e6cb', rough: .42, glow: .16, bump: .01 }),
  meat: () => surface({ a: '#ffffff', b: '#b5502a', rough: .34, scale: 1.8, bump: .09, char: .55, glow: .1 }),
  paneer: () => surface({ b: '#f1cf93', rough: .45, pat: 'paneer', bump: .012 }),
  butter: () => surface({ b: '#fff0b5', rough: .22, glow: .28, bump: .01 }),
  mango: () => surface({ rough: .2, pat: 'mangoflesh', glow: .25, bump: .02 }),
  leaf: () => surface({ b: '#c9e08a', rough: .46, pat: 'leaf', side: D, bump: .03, glow: .22 }),
  herb: () => surface({ b: '#cfe79a', rough: .5, side: D, bump: .03, glow: .24 }),
  onion: () => surface({ b: '#ffeef7', rough: .2, glow: .2, bump: .01 }),
  crisp: () => surface({ b: '#d98a3c', rough: .4, side: D, bump: .03 }),
  shiny: () => surface({ b: '#ffd9c8', rough: .16, side: D, bump: .008, glow: .12 }),
  lemon: () => surface({ rough: .35, pat: 'lemon', bump: .014, glow: .24 }),
  wedge: () => surface({ b: '#fff2b0', rough: .25, side: D, bump: .04, glow: .24, scale: 4 }),
  tomato: () => surface({ rough: .2, pat: 'tomato', bump: .02, glow: .12 }),
  pickle: () => surface({ rough: .25, pat: 'pickle', bump: .02, glow: .15 }),
  spice: () => surface({ b: '#c98c5c', rough: .6, side: D, bump: .05, scale: 4 }),
  nut: () => surface({ b: '#fff0cf', rough: .45, bump: .02, glow: .18 }),
  petal: () => surface({ b: '#ffc2d6', rough: .5, side: D, bump: .01, glow: .25 }),
  pepperoni: () => surface({ a: '#fff', b: '#c8705c', rough: .3, scale: 4, bump: .02, glow: .05 }),
  dark: () => surface({ b: '#8a7f90', rough: .18, bump: .01 }),
  shroom: () => surface({ rough: .5, pat: 'shroom', bump: .02, glow: .18 }),
  strawberry: () => surface({ rough: .2, pat: 'strawberry', bump: .05, glow: .14, side: D }),
  grill: () => surface({ a: '#fff', b: '#9c5a34', rough: .42, pat: 'grill', scale: 4, bump: .08 }),
  steel: () => surface({ a: '#fff', rough: .22, metal: 1, pat: 'steel', bump: .01, glow: 0 }),
  bread: () => surface({ b: '#fff', rough: .42, pat: 'bread', bump: .05, glow: .07 }),
  bun: () => surface({ rough: .3, pat: 'bun', bump: .012, glow: .1, scale: 5 }),
  patty: () => surface({ rough: .42, pat: 'crumb', bump: .07 }),
  cheese: () => surface({ b: '#ffe19a', rough: .26, side: D, bump: .01, glow: .25 }),
  lettuce: () => surface({ b: '#e8f5a8', rough: .4, side: D, bump: .05, glow: .24, scale: 4 }),
  pizza: () => surface({ rough: .3, pat: 'pizza', side: D, bump: .035, glow: .1 }),
  jamun: () => surface({ b: '#b98a5a', rough: .14, bump: .008, scale: 2, glow: .06 }),
  ice: () => surface({ rough: .06, pat: 'glass', clear: .34, bump: .03, env: 2.4, glow: .25 }),
  chip: () => surface({ b: '#ffd98a', rough: .45, bump: .03, scale: 4, glow: .16 }),
}
export const liquid = (c, b, o = {}) => surface({ a: c, b: b ?? c, rough: .2, bump: .012, glow: .26, side: D, scale: 1.6, env: .75, ...o })
export const drops = (c, b) => surface({ a: c, b: b ?? c, rough: .12, bump: 0, glow: .3, scale: .5 })
export const glass = () => surface({ rough: .04, pat: 'glass', clear: .05, bump: 0, side: T.DoubleSide, env: 1.5, glow: 0 })
