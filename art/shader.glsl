#version 300 es
// Small SDF path tracer. Scene is picked with #define SCENE n (see art/render.mjs).
precision highp float; precision highp int;
#ifndef SKIN
#define SKIN vec3(.5)
#define HAIRC vec3(.1)
#define SCRUB vec3(.1)
#endif
uniform sampler2D uPrev; uniform vec2 uRes, uOff, uFull; uniform int uFrame; uniform vec3 uBrand, uSun;
out vec4 o;
#define PI 3.14159265
uint seed; float rnd(){ seed^=seed<<13; seed^=seed>>17; seed^=seed<<5; return float(seed)/4294967296.; }
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}
float cyl(vec3 p,float h,float r,float e){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}

float molarCrown(vec3 p){
  vec3 q=p-vec3(0,.36,0);
  float t=1.-.13*smoothstep(.2,-.6,q.y); q.xz/=t;
  float d=rbox(q,vec3(.68,.5,.6),.36);
  vec3 c=vec3(abs(q.x),q.y,abs(q.z));
  d=smin(d,length(c-vec3(.35,.34,.3))-.31,.2);
  float g=min(cap(q,vec3(-.5,.66,0),vec3(.5,.66,0),.06,.06),cap(q,vec3(0,.66,-.5),vec3(0,.66,.5),.05,.05));
  return smax(d,-g,.26)*.85;
}
float molar(vec3 p){
  float d=molarCrown(p); vec3 a=vec3(abs(p.x),p.yz);
  float r=smin(cap(a,vec3(.33,0,0),vec3(.43,-1.2,.02),.31,.12),cap(a,vec3(.2,.1,0),vec3(.3,-.5,0),.36,.2),.1);
  return smin(d,r,.3)*.95;
}
// single arch crown: w half width, t half thickness, h height; kind 0 incisor 1 canine 2 premolar 3 molar
float crown(vec3 p,float w,float t,float h,int k){
  float y=clamp(p.y/h,0.,1.); vec3 q=p;
  float tw=mix(.72,1.,smoothstep(0.,.75,y)); q.x/=tw;
  if(k<2){ q.z/=mix(1.08,.62,smoothstep(.1,1.,y)); q.z+=.10*y*y; }
  if(k==1) q.y+=(abs(q.x)*.6-.04)*smoothstep(.3,.9,y);
  float r=min(w,t)*(k==0?.72:.85);
  float d=rbox(q-vec3(0,h*.5,0),vec3(w,h*.5,t),r);
  if(k==2){ d=smin(d,length(vec3(q.x,q.y-h*.86,abs(q.z)-t*.45))-w*.62,.14); }
  if(k==3){ d=smin(d,length(vec3(abs(q.x)-w*.48,q.y-h*.84,abs(q.z)-t*.45))-w*.5,.12);
            d=smax(d,-cap(q,vec3(0,h*1.06,-t*2.),vec3(0,h*1.06,t*2.),.05,.05),.18);}
  return d*.72;
}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
bool gPrimary=true;
// materials: 1 enamel 2 brand 3 sun 4 metal 5 gold-ish sun metal 6 glass brand 7 bristle white 8 soft pink-free gum(brand tint)
#if SCENE==20
float occlusal(vec3 p,float w,float t,int k){ // y points out of the jaw, x along the arch, z towards the lips
  vec3 q=p; float h=k<3?1.0:.86; float top=h;
  if(k<2){ q.z-=.10*smoothstep(0.,h,q.y); float th=t*mix(1.,.60,smoothstep(.15,h,q.y)); 
    if(k==1) q.y+=abs(q.x)*.42;
    float d=rbox(q-vec3(0,h*.5-.2,0),vec3(w,h*.5+.2,th),min(w,th)*.82);
    float scoop=length((q-vec3(0,h*.95,-t*1.15))*vec3(.8,.75,1.))-t*.62; return smax(d,-scoop,.22)*.7; }
  float d=rbox(q-vec3(0,h*.5-.25,0),vec3(w,h*.5+.2,t),min(w,t)*.72);
  if(k==2){ vec3 c=vec3(q.x,q.y-h*.80,abs(q.z)-t*.46); d=smin(d,length(c*vec3(.82,1.,1.))-w*.52,.16);
    d=smax(d,-cap(q,vec3(-w*.55,h*1.02,0),vec3(w*.55,h*1.02,0),.045,.045),.20); return d*.72; }
  vec3 c=vec3(abs(q.x)-w*.46,q.y-h*.80,abs(q.z)-t*.46); d=smin(d,length(c)-w*.43,.16);
  float g=min(cap(q,vec3(-w*.62,h*1.03,.02),vec3(w*.62,h*1.03,-.02),.05,.05),cap(q,vec3(.03,h*1.03,-t*.72),vec3(-.03,h*1.03,t*.72),.04,.04));
  return smax(d,-g,.2)*.72;
}
float placed(vec3 p,vec4 a,vec2 b,int k){ vec3 q=p; q.xy-=a.xy; float bd=length(q-vec3(0,0,.4))-1.1; if(bd>.6) return bd*.9;
  q.xy=rot(a.z)*q.xy; return occlusal(vec3(q.x,q.z,q.y),a.w,b.x,k); }
#endif
vec2 map(vec3 p){
#if SCENE==20
  p.yz=rot(TILT)*p.yz; float d=placed(p,T0,S0,K0);

  return vec2(d,TINT);
#endif
#if SCENE==30 // one tooth through four treatments; PROG runs 0 to 1
  #define SS(a,b) smoothstep(a,b,PROG)
  float tl=mix(mix(.22,.88,SS(.17,.28)),.16,SS(.42,.53)); tl=mix(tl,-.12,SS(.68,.80));
  vec3 q=p; q.yz=rot(tl)*q.yz; q.xz=rot(.42+PROG*6.2832)*q.xz; q.y-=.17;
  vec2 res=vec2(1e3,1.);
  float cav=SS(.23,.31), prep=SS(.47,.55), down=SS(.69,.79)*3.4, up=(1.-SS(.77,.91))*3.6;
  if(PROG<.80){ vec3 t=q+vec3(0,down,0); float d=1e3; bool cavIn=false;
    if(prep<.999){ d=molar(t);
      if(cav>.001){ vec3 c=(t-vec3(.02,.95+.35*(1.-cav),.0)); float f=length(c*vec3(1.,1.25,1.15)+.05*sin(t.zxy*7.))-.36; cavIn=-f>d-.012; d=smax(d,-f,.04)*.9;
        vec3 g=t-vec3(0,(1.-SS(.30,.41))*2.3,0); float f2=length((g-vec3(.02,.95,.0))*vec3(1.,1.25,1.15)+.05*sin(g.zxy*7.))-.36; res=U(res,vec2((max(f2+.012,molar(g)+.035)+prep*1.2)*.6,3.)); } }
    if(prep>.001){ vec3 a=vec3(abs(t.x),t.yz); float b=rbox(t-vec3(0,.22,0),vec3(.46-.08*t.y,.42,.4-.08*t.y),.2);
      b=smin(smin(b,cap(a,vec3(.33,-.1,0),vec3(.43,-1.2,.02),.31,.12),.2),rbox(t-vec3(0,-.12,0),vec3(.55,.17,.49),.165),.2); d=mix(d,b,prep)*.8; }
    if(d<res.x) res=vec2(d,(cavIn&&prep<.5)?16.:1.);
    float foam=1.-SS(.05,.19);
    if(foam>.001&&length(q-vec3(0,.4,0))<1.6){ float fo=1e3; for(int i=0;i<34;i++){ float fi=float(i)+.5, yy=1.-1.35*fi/34., ph=fi*2.399963, rr=sqrt(1.-yy*yy); vec3 c=vec3(.70*rr*cos(ph),.34+.56*yy,.62*rr*sin(ph)); fo=smin(fo,length(q-c)-(.10+.085*fract(fi*.618))*clamp(foam*2.2-fract(fi*.37)*1.2,0.,1.)+.001,.06); } res=U(res,vec2(fo*.9,3.)); }
  }
  if(PROG>.50){ float lift=(1.-SS(.52,.65))*2.9+SS(.67,.75)*(1.-SS(.84,.93))*.5; vec3 c=q-vec3(0,lift,0); float cr=molarCrown(c);
    cr=smax(cr,-rbox(c-vec3(0,.1,0),vec3(.5,.45,.42),.2),.05); cr=smax(cr,-(c.y+.03),.06); res=U(res,vec2(cr*.8,3.)); }
  if(PROG>.74){ vec3 c=q+vec3(0,up,0); c.xz=rot(up*5.)*c.xz; float y=c.y; float rr=.33-.12*smoothstep(-.2,-1.5,y);
    float an=atan(c.z,c.x)/(2.*PI), th=abs(fract(y/.17+an)-.5)*2.; float sc=length(c.xz)-rr-.055*smoothstep(.25,.8,th); sc=smax(sc,abs(y+.83)-.72,.08);
    float nk=cap(c,vec3(0,.45,0),vec3(0,-.02,0),.27,.22); res=U(res,vec2(min(nk,sc*.55),4.)); }
  return res;
#elif SCENE==0  // arch sunrise
  vec3 q=p; q.x=abs(q.x); float R=3.0; vec2 res=vec2(1e3,1.);
  float W[7]=float[7](8.6,6.9,7.8,7.4,7.2,10.4,9.9);
  float ang=0.; float tot=58.2; float span=PI*.5;
  for(int i=0;i<7;i++){
    float a=W[i]/tot*span; float m=ang+a*.5; ang+=a;
    vec3 r=q; r.xy=rot(-m)*r.xy; r.y-=R;   // rotate tooth up to +y
    int k=i<2?0:(i==2?1:(i<5?2:3));
    float w=R*1.14*a*.5*1.07, h=(i==0?1.5:i==1?1.34:i==2?1.5:i<5?1.3:1.2);
    float t=(i<3?.34:i<5?.42:.5);
    float bd=length(r-vec3(0,.7,0))-1.2;
    if(bd>.5) res.x=min(res.x,bd*.9); else { float d=crown(r,w,t,h,k); if(d<res.x) res.x=d; }
  }
  if(!gPrimary) res=U(res,vec2(length(p)-2.15,9.));
  return res;
#elif SCENE==1 // toothbrush
  vec3 q=p; q.xy=rot(-.62)*q.xy; q.xz=rot(.5)*q.xz; q.y-=.1;
  float b=q.y; 
  float hw=mix(.17,.125,smoothstep(-.2,.9,b))+.05*smoothstep(-.2,-1.4,b);
  vec3 h=q; h.z+=.10*sin(b*1.3+.4);
  float d=rbox(h-vec3(0,-.55,0),vec3(hw,1.65,.12),.115);
  float head=rbox(q-vec3(0,1.35,-.07),vec3(.25,.56,.085),.08); d=smin(d,head,.25);
  vec2 res=vec2(d*.85,2.);
  vec3 g=h-vec3(0,-.95,.1); res=U(res,vec2(rbox(g,vec3(.085,.5,.05),.045),3.));
  vec3 t=q-vec3(0,1.35,.2); vec2 s=vec2(.145,.165); vec2 id=clamp(round(t.xy/s),vec2(-1,-3),vec2(1,3));
  t.xy-=id*s; float bh=.2+.05*abs(id.y)/3.; float br=cyl(t.xzy-vec3(0,bh*.5,0),bh,.062,.025);
  res=U(res,vec2(br*.9,(abs(id.y)>2.5||abs(id.y)<.5)?3.:7.));
  return res;
#elif SCENE==2 // filling
  vec3 q=p; q.yz=rot(.72)*q.yz; q.xz=rot(.42)*q.xz; q.y+=.05;
  float m=molar(q); 
  float f=length((q-vec3(.02,.95,.0))*vec3(1.,1.25,1.15)+.05*sin(q.zxy*7.))-.36;
  float hole=smax(m,-f,.04);
  float fill=max(f+.012,m+.035);
  return U(vec2(hole*.9,1.),vec2(fill*.75,3.));
#elif SCENE==3 // crown cap lifting off
  vec3 q=p; q.yz=rot(-.34)*q.yz; q.xz=rot(.55)*q.xz; q.y+=.25;
  vec3 b=q; float prep=rbox(b-vec3(0,.22,0),vec3(.46-.08*b.y,.42,.4-.08*b.y),.2);
  vec3 a=vec3(abs(b.x),b.yz);
  float r=cap(a,vec3(.33,-.1,0),vec3(.43,-1.2,.02),.31,.12); 
  float base=smin(smin(prep,r,.2),rbox(b-vec3(0,-.12,0),vec3(.55,.17,.49),.165),.2);
  vec3 c=q-vec3(.0,.78,0); c.xy=rot(.16)*c.xy; float cr=molarCrown(c);
  cr=smax(cr,-(rbox(c-vec3(0,.1,0),vec3(.5,.45,.42),.2)),.05);
  cr=smax(cr,-(c.y+.03),.06);
  return U(vec2(base*.8,1.),vec2(cr*.85,3.));
#elif SCENE==4 // implant
  vec3 q=p; q.yz=rot(-.22)*q.yz; q.xy=rot(.22)*q.xy; q.xz=rot(.55)*q.xz; q.y-=.28;
  float cr=molarCrown(q-vec3(0,.28,0)); cr=smax(cr,-(q.y-.2),.1);
  float neck=cap(q,vec3(0,.3,0),vec3(0,-.02,0),.26,.21);
  float y=q.y; float rr=.31-.11*smoothstep(-.2,-1.5,y);
  float an=atan(q.z,q.x)/(2.*PI); float th=abs(fract(y/.17+an)-.5)*2.;
  float sc=length(q.xz)-rr-.055*smoothstep(.25,.8,th);
  sc=smax(sc,abs(y+.83)-.72,.08);
  return U(vec2(cr,1.),vec2(min(neck,sc*.55),4.));
#elif SCENE==5 // aligner
  vec3 q=p; q.yz=rot(.8)*q.yz; q.xz=rot(.3)*q.xz; q.z+=.28; q.y+=.02;
  vec3 s=vec3(abs(q.x),q.yz); float d=1e3;
  for(int i=0;i<7;i++){ float u=(float(i)+.5)/7.; float a=u*1.62; 
    vec2 c=vec2(sin(a)*1.02,1.-cos(a)*1.0)*vec2(1.08,1.5); c.y=c.y-1.2; c=vec2(c.x,c.y);
    vec2 tn=normalize(vec2(cos(a)*1.08,sin(a)*1.5));
    vec3 r=vec3(s.x-c.x,s.y,s.z-c.y); r.xz=vec2(dot(r.xz,tn),dot(r.xz,vec2(-tn.y,tn.x)));
    float w=i<1?.2:i<3?.17:i<5?.19:.23; float t=i<3?.15:i<5?.2:.25;
    d=smin(d,rbox(r,vec3(w,.3-.015*float(i),t),.12),.07); }
  float shell=abs(d+.02)-.028; shell=smax(shell,q.y-.0-.12,.03); 
  return vec2(shell*.8,6.);
#elif SCENE==6 // emergency: bandaged tooth
  vec3 q=p; q.yz=rot(-.2)*q.yz; q.xy=rot(-.16)*q.xy; q.xz=rot(.42)*q.xz; q.y-=.16;
  float m=molar(q);
  vec3 b=q-vec3(0,.3,0); b.xy=rot(.72)*b.xy; vec3 c=q-vec3(0,.3,0); c.xy=rot(-.72)*c.xy;
  float s1=smax(smax(m-.045,abs(b.y)-.17,.04),abs(b.x)-.62,.1); s1=smax(s1,-q.z+.1,.02);
  float s2=smax(smax(m-.085,abs(c.y)-.17,.04),abs(c.x)-.62,.1); s2=smax(s2,-q.z+.1,.02);
  vec2 res=U(vec2(m,1.),vec2(min(s1,s2)*.9,3.));
  return res;
#elif SCENE==7 // mirror + molar
  vec3 q=p; q.xy=rot(.6)*q.xy; q.xz=rot(-.25)*q.xz; 
  float han=cap(q,vec3(0,-1.9,0),vec3(0,-.1,0),.1,.07);
  float grip=cyl(q-vec3(0,-1.35,0),.55,.135,.05)-.01*sin(q.y*70.)*step(abs(q.y+1.35),.5);
  vec3 h=q-vec3(0,.72,.12); h.yz=rot(.3)*h.yz; 
  float disc=cyl(h.xzy,.06,.66,.05); float rim=max(disc,-cyl(h.xzy-vec3(0,.07,0),.04,.58,.01));
  float gl=cyl(h.xzy-vec3(0,.012,0),.02,.585,.005);
  float nk=cap(q,vec3(0,-.12,0),vec3(0,.16,.02),.07,.055);
  vec2 res=U(vec2(min(min(han,nk),rim),4.),vec2(gl,10.));
  res=U(res,vec2(grip*.7,2.));
  if(!gPrimary){ // a molar behind the camera, seen only in the glass
    vec3 n=vec3(0,0,1); n.yz=n.yz*rot(.3); n.xz=n.xz*rot(-.25); n.xy=n.xy*rot(.6);
    vec3 C=vec3(0,.72,.13); C.xz=C.xz*rot(-.25); C.xy=C.xy*rot(.6);
    vec3 R=reflect(vec3(0,0,-1),n); vec3 x=normalize(cross(vec3(0,1,0),R)), y=cross(R,x);
    vec3 t=p-C-R*3.; t=vec3(dot(t,x),dot(t,y),-dot(t,R)); t.xz=rot(.4)*t.xz; res=U(res,vec2(molar(t/.4+vec3(0,-.08,0))*.4,1.)); }
  return res;
#elif SCENE==9 // team figure
  vec3 q=p; q.xz=rot(TURN)*q.xz; vec3 a=vec3(abs(q.x),q.yz);
  // body
  float body=smin(cap(a,vec3(0,-1.25,0),vec3(.62,-1.28,0),.46,.36),cap(a,vec3(.62,-1.28,0),vec3(.82,-2.6,.05),.36,.34),.2);
  body=smin(body,rbox(q-vec3(0,-2.2,0),vec3(.78,1.1,.5),.45),.3);
  float neck=cap(q,vec3(0,-.5,-.02),vec3(0,-1.1,-.04),.27,.3);
  float vee=max(abs(q.x)*1.0+(-.62-q.y)*.62-.12,-q.z); // neckline
  float coat=smax(body,-(max(abs(q.x)-.33-(q.y+.95)*.28, -q.z)),.05);
  vec2 res=COAT==1?U(vec2(coat,13.),vec2(body+.045,14.)):vec2(smax(body,-max(abs(q.x)*1.1-(q.y+1.28)*.9,-q.z),.05),14.);
  res=U(res,vec2(COAT==1?neck:min(neck,body+.05),11.));
  // head
  vec3 h=q-vec3(0,.2,0); float head=(length(h/vec3(.76,.86,.78))-1.)*.74;
  head=smin(head,length((h-vec3(0,-.36,.12))/vec3(.56,.48,.56))*.5-.5,.2);
  head=smin(head,length((vec3(abs(h.x),h.yz)-vec3(.77,-.06,-.04))/vec3(.6,1.,.8))*.6-.105,.06);
  head=smin(head,length((h-vec3(0,-.13,.79))/vec3(.8,1.,.9))*.8-.082,.07);
  res=U(res,vec2(head*.9,11.));
  // eyes, brows, smile
  vec3 e=vec3(abs(h.x),h.yz); res=U(res,vec2(length((e-vec3(.27,.04,.70))/vec3(.82,1.15,.6))*.6-.054,15.));
  res=U(res,vec2((cap(e,vec3(.18,.285,.735),vec3(.37,.285,.655),.027,.02)),12.));
  vec3 m=h-vec3(0,-.20,.70); float ml=smax(abs(length(m.xy)-.25)-.027,m.y+.09,.03); ml=max(max(ml,abs(head)-.02),-h.z); res=U(res,vec2(ml*.8,15.));
  if(GLASS==1){ vec3 g=vec3(abs(h.x)-.275,h.y-.03,h.z-.83+h.x*h.x*.45); float gg=length(vec2(rbox(vec3(g.xy,0),vec3(.2,.165,.1),.1),g.z))-.022; gg=min(gg,cap(vec3(abs(h.x),h.yz),vec3(.47,.06,.74),vec3(.78,.02,.1),.02,.02)); gg=min(gg,cap(h,vec3(-.08,.06,.83),vec3(.08,.06,.83),.02,.02)); res=U(res,vec2(gg*.7,15.)); }
  // hair
  float sk=(length((h-vec3(0,.07,-.06))/vec3(.86,.94,.88))-1.)*.82; float hd;
  float cut=h.y-.30+.0*h.x; float front=smin(h.z-.12,-(h.y-.43-.07*cos(h.x*3.4+.5)),.1);
  if(HAIR==0){ // long, side part
    hd=smax(sk,smin(front,-(h.y-.40+.30*abs(h.x+.18)),.06),.06); float l=cap(vec3(abs(h.x),h.yz),vec3(.6,.2,-.2),vec3(.68,-1.05,-.05),.3,.22); l=smax(l,h.z-.32,.1); hd=smin(hd,l,.16); hd=smin(hd,rbox(h-vec3(0,-.4,-.5),vec3(.66,.8,.3),.28),.2);
  } else if(HAIR==1){ // short crop with volume
    hd=smax(sk+.02,smax(front,-(h.y+.02+.5*max(h.z,0.)),.08),.05); hd=smin(hd,length((h-vec3(.1,.72,.22))/vec3(1.5,.75,1.1))*.75-.3,.22);
  } else if(HAIR==2){ // curls in a round shape
    vec3 o=h-vec3(0,.30,-.16); float c=length(o)-.86;
    if(c<.35){ for(int i=0;i<150;i++){ float fi=float(i)+.5; float yy=1.-2.*fi/150.; float ph=fi*2.399963; float rr=sqrt(1.-yy*yy); c=smin(c,length(o-.88*vec3(rr*cos(ph),yy,rr*sin(ph)))-.125,.035); } } else c-=.15;
    hd=smax(c,front,.12);
  } else if(HAIR==3){ // bun
    hd=smax(sk+.01,smax(front,-(h.y+.25+.8*max(h.z,0.)),.08),.05); hd=smin(hd,length(h-vec3(0,1.04,-.2))-.34,.08);
  } else { // short + beard
    hd=smax(sk+.03,smax(front,-(h.y+.05+.5*max(h.z,0.)),.08),.05);
    float bd=(length((h-vec3(0,-.36,.13))/vec3(.62,.54,.6))*.55-.55); bd=smax(bd,h.y+.17-.9*h.x*h.x,.07); bd=smax(bd,-(length((m+vec3(0,.17,0))/vec3(1.,.5,1.))-.24)*.6,.04); hd=min(hd,bd);
  }
  res=U(res,vec2(hd*.75,12.));
  return res;
#else // sun
  return vec2(length(p)-1.6,3.);
#endif
}
vec3 nrm(vec3 p){vec2 e=vec2(.0012,-.0012);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
vec3 env(vec3 d){
  vec3 c=mix(vec3(.36,.46,.43),vec3(.90,.95,.94),smoothstep(-.9,.7,d.y))*.56;
  c+=vec3(1.,.97,.92)*6.2*smoothstep(.80,.90,dot(d,normalize(vec3(-.55,.75,.5))));
  c+=vec3(1.,.97,.92)*1.7*smoothstep(.86,.95,dot(d,normalize(vec3(.95,-.1,.25))));
  c+=vec3(.86,1.,.96)*2.0*smoothstep(.88,.95,dot(d,normalize(vec3(-.9,.0,-.3))));
  return c;
}
float march(vec3 ro,vec3 rd,float tmax,float sgn,out float m){
  float t=.004; m=0.;
  for(int i=0;i<260;i++){vec2 h=map(ro+rd*t);h.x*=sgn;if(h.x<.0006*(1.+t*.1)){m=h.y;return t;}t+=h.x;if(t>tmax)break;}
  return -1.;
}
vec3 cosDir(vec3 n){float u=rnd()*2.-1.,a=rnd()*2.*PI;float s=sqrt(1.-u*u);return normalize(n*1.0001+vec3(s*cos(a),s*sin(a),u));}
void main(){
  seed=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(uFrame)*26699u|1u; rnd();rnd();rnd();
  vec2 uv=(gl_FragCoord.xy+uOff+vec2(rnd(),rnd())-uFull*.5)/uFull.y;
  float D=14., F=VIEW; 
  vec3 ro=vec3(0,CAMY,D), ta=vec3(CENTER,0); vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f);
  vec3 rd=normalize(f*D+r*uv.x*F+u*uv.y*F);
  vec3 col=vec3(0),th=vec3(1); float alpha=1.; bool onlyT=true; float sgn=1.; float rough=0.;
  for(int b=0;b<7;b++){
    gPrimary=(b==0); float m; float t=march(ro,rd,40.,sgn,m);
    if(t<0.){ if(b==0){alpha=0.;break;} if(onlyT){alpha=.8;} col+=th*min(env(rd),vec3(6.)); break; }
    vec3 p=ro+rd*t; vec3 n=nrm(p)*sgn;
    if(m>8.5&&m<9.5){ col+=th*uSun*1.5; onlyT=false; break; }
    vec3 alb=vec3(.885,.885,.87); float F0=.06; rough=.12; bool metal=false;
    if(m>1.5&&m<2.5){alb=uBrand;rough=.2;} else if(m>2.5&&m<3.5){alb=uSun;rough=.28;}
    else if(m>3.5&&m<4.5){alb=vec3(.80,.83,.87);metal=true;rough=.24;}
    else if(m>4.5&&m<5.5){alb=mix(uSun,vec3(1.,.82,.4),.35);metal=true;rough=.2;}
    else if(m>6.5&&m<7.5){alb=vec3(.94);rough=.6;}
    else if(m>15.5){alb=mix(vec3(.885,.885,.87),vec3(.30,.19,.12),.8);rough=.5;}
    else if(m>10.5){ rough=m<11.5?.4:.35; if(m<11.5)alb=SKIN;else if(m<12.5)alb=HAIRC;else if(m<13.5)alb=vec3(.9);else if(m<14.5)alb=SCRUB;else{alb=vec3(.03,.035,.06);rough=.1;} F0=.035; }
    else if(m>9.5){alb=vec3(.80,.92,1.);metal=true;rough=.005;}
    float c=abs(dot(n,-rd));
    if(m>5.5&&m<6.5){ // brand-tinted clear plastic
      float eta=sgn>0.?1./1.22:1.22; float fr=.04+.96*pow(1.-c,5.); vec3 tr=refract(rd,n,eta);
      if(sgn<0.) th*=exp(-t*(1.-mix(uSun,vec3(.35,1.,.78),.5))*9.);
      if(rnd()<fr||dot(tr,tr)<.1){ rd=reflect(rd,n); if(sgn>0.)onlyT=false; ro=p+n*.003; }
      else { rd=normalize(tr+cosDir(n)*.02); ro=p-n*.004; sgn=-sgn; }
      continue;
    }
    onlyT=false;
    vec3 sn=normalize(n+rough*rough*1.4*cosDir(n)*sqrt(rnd()));
    if(metal){ th*=alb+(1.-alb)*pow(1.-c,5.); rd=reflect(rd,sn); if(dot(rd,n)<0.) rd=reflect(rd,n); }
    else { float fr=F0+(1.-F0)*pow(1.-c,5.)*.8; if(rnd()<fr){ rd=reflect(rd,sn); if(dot(rd,n)<0.) rd=reflect(rd,n);} else { th*=alb; rd=cosDir(n);} }
    ro=p+n*.003;
    if(b>2){float q=max(th.x,max(th.y,th.z)); if(rnd()>q)break; th/=q;}
  }
  col=min(col,vec3(8.));
  vec4 prev=texelFetch(uPrev,ivec2(gl_FragCoord.xy),0);
  o=prev+vec4(col*alpha,alpha);
}
