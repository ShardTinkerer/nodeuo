// Both cameras use the same right/up/forward basis. The shadow camera has
// a stable world direction and travels with the loaded patch, not the mouse.
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
const vec3 sun=vec3(-.691,.457,-.560);
uniform float night;
uniform float time;
uniform mat3 basis;
uniform vec3 eye;
uniform vec4 lens;
uniform sampler2DArray sheets;
uniform int immersed;
uniform vec3 anchor;
uniform int ghost;
uniform vec4 lamps[12];
uniform int lightCount;
uniform int riding;
uniform vec4 flash;
uniform highp sampler2D cells;
uniform int cavern;
uniform int economy;
uniform vec4 climate; // precipitation, snow, ground fog and sunset
uniform float gust;
uniform float bolt;
vec4 cell(vec2 at){return textureLod(cells,(at+32.5)/64.,0.);}
vec3 mistColour(){
 vec3 daylight=mix(vec3(.475,.545,.547),vec3(.86,.43,.236),climate.w);
 daylight=mix(daylight,vec3(.454,.535,.581),climate.z);
 return mix(daylight,vec3(.07,.122,.177),night)+vec3(.69,.85,1.)*bolt;
}
float noise2(vec2 uv);
vec3 hills(vec3 v){
 vec2 s=normalize(v.xz+vec2(.0001));
 float h=v.y;
 vec3 fog=mistColour();
 vec3 c=fog;
 float farPeak=.021+noise2(s*5.)*.122+.033*noise2(s*16.)+.011*noise2(s*54.);
 float slope=.011+.072*noise2(s*6.4)+.021*noise2(s*23.)+.009*noise2(s*145.);
 float trees=.004+.03*noise2(s*17.)+.017*noise2(s*512.);
 vec3 pine=mix(vec3(.151,.236,.214),vec3(.033,.073,.105),night);
 c=mix(c,pine,(1.-smoothstep(farPeak-.003,farPeak,h))*.21);
 c=mix(c,pine,(1.-smoothstep(slope-.002,slope,h))*.31);
 c=mix(c,pine,(1.-smoothstep(trees-.002,trees,h))*.49);
 return mix(fog,c,smoothstep(-.032,.036,h)*(1.-.72*climate.z));
}
vec3 projectSun(vec3 p){
 vec3 r=normalize(cross(sun,vec3(0.,1.,0.)));
 return vec3(dot(p,r)/32.,dot(p,cross(r,sun))/32.,-dot(p,sun)/64.);
}
vec4 project(vec3 p){
 vec3 v=transpose(basis)*(p-eye);
 return vec4(v.xy*lens.xy+vec2(0.,lens.z*v.z),v.z*1.0008-.105,v.z);
}
float noise2(vec2 uv) {return textureLod(sheets,vec3(uv/256.,0.),0.).r;}
float hedge(vec3 pos){
 vec2 uv=vec2(pos.x+pos.z*.745,pos.y+.4*pos.z);
 return .52*noise2(uv*13.)+.30*noise2(uv*34.)+.18*noise2(uv*4.6);
}
vec3 grade(vec3 v){
 v=max(v,vec3(0.));
 float grey=dot(v,vec3(.277,.616,.107));
 v=mix(vec3(grey),v,.87+.08*night);
 v=(v*(1.68*v+.345))/(v*(1.40*v+.69)+.259);
 v+=vec3(.013,.021,.022)*(1.-min(grey*2.,1.));
 if(ghost==1)v=vec3(dot(v,vec3(.299,.587,.114)))*vec3(.90,.96,1.);
 return v;
}`;
export const depthVertex =
  head +
  `
layout(location=0) in vec3 position;
layout(location=2) in vec3 material;
out vec3 local;
flat out int kind;
void main(){ local=position;kind=int(material.z+.5);gl_Position=vec4(projectSun(position),1.); }`;
export const depthFragment =
  head +
  `
in vec3 local;
flat in int kind;
void main(){if(kind==19 && hedge(local+anchor)<.455)discard;}`;
export const solidVertex =
  head +
  `
layout(location=0) in vec3 position;
layout(location=1) in vec3 base;
layout(location=2) in vec3 material;
out vec3 p;
out vec3 tint;
out vec2 skin;
flat out int kind;
void main(){
 p=position;
 if(riding==1) p=eye + basis[0]*position.x + vec3(0.,position.y,0.) + vec3(-basis[0].z,0.,basis[0].x)*position.z;
 if(riding==2) p=eye+basis*position;
 kind=int(material.z+.5);
 skin=material.xy;
 tint=kind==26||kind==27?base:base*material.x;
 if(kind==19 || kind==10){
   vec3 wp=p+anchor;
   float wind=sin(time*1.72+wp.x*.74+wp.z*.43)+.55*sin(time*2.7+wp.y*2.+wp.z*1.37);
   p.x+=gust*wind*(kind==19?.065:.018);
 }
 gl_Position=project(p);
 if(immersed==0 && (kind==24 || kind==25))gl_Position=vec4(0.,0.,2.,1.);
}`;
export const solidFragment =
  head +
  `
uniform sampler2DShadow shadowMap;
uniform sampler2DArray occlusion;
uniform float slices[12];
uniform highp sampler2D contact;
uniform vec2 approach; // distance to the avatar, original eye elevation
uniform int shadows;
in vec3 p;
in vec3 tint;
in vec2 skin;
flat in int kind;
out vec4 colour;

float visibility(vec3 n){
 if(shadows==0)return 1.;
 vec3 at=projectSun(p+n*.025)*.5+.5;
 if(any(greaterThan(abs(at.xy-.5),vec2(.495))))return 1.;
 float stepSize=1./float(textureSize(shadowMap,0).x);
 at.z-=.00017+.00042*(1.-max(0.,dot(n,sun)));
 if(economy==1)return texture(shadowMap,at);
 vec2 o=vec2(.73,.41)*stepSize;
 float a=texture(shadowMap,at+vec3(o,0.));
 a+=texture(shadowMap,at-vec3(o,0.));
 a+=texture(shadowMap,at+vec3(o.y,-o.x,0.));
 a+=texture(shadowMap,at-vec3(o.y,-o.x,0.));
 return a*.25;
}
void main(){
 vec3 n=normalize(cross(dFdx(p),dFdy(p)));
 vec3 view=normalize(eye-p);
 float range=length(eye-p);
 // Fade through a roof or a tree between the isometric and eye cameras.
 // Ground near the bottom of the screen can be closer than the avatar.
 // Never cut below the player's gaze when the camera rises above them.
 float lift=approach.x;
 if(lift>.55 && p.y>approach.y && range<lift-.48){
   vec2 axis=gl_FragCoord.xy/lens.w-vec2(lens.y/lens.x,1.)*.5;
   float tunnel=smoothstep(.55,2.2,lift)*(.58+.16*smoothstep(.3,1.8,lift-range));
   if(length(axis)<tunnel)discard;
 }
 vec3 wp=p+anchor;
 vec3 albedo=tint;
 if(kind==19 && hedge(wp)<.455)discard;
 vec3 absn=abs(n);
 bool floorFace=absn.y>.65;
 vec2 uv=floorFace?wp.xz:vec2(absn.x>absn.z?wp.z:wp.x,-wp.y);
 vec2 raw=uv;
 if(riding!=0)raw=uv=(p-eye).xy+(p-eye).z*vec2(.737,.319);
 vec3 tangent=floorFace||absn.x<=absn.z?vec3(1.,0.,0.):vec3(0.,0.,1.);
 vec3 bitan=floorFace?vec3(0.,0.,1.):vec3(0.,-1.,0.);
 float grit=noise2(raw*67.);
 float coast=noise2(raw*.68+vec2(.51,7.));
 float wear=.48*coast+.31*noise2(raw*3.1)+.21*noise2(raw*11.);
 int layer=0;
 if(kind==3){layer=1;uv*=vec2(.224,.44);}
 if(kind==20){
   float bark=noise2(raw*vec2(23.,2.8)+wear*.12);
   albedo*=vec3(.87,.86,.75)*(.53+.81*bark+.16*grit);
   n=normalize(n+tangent*(bark-.5)*.8);
 }
 if(kind==4){layer=2;uv*=.46;}
 if(kind==8){layer=3;uv*=.48;}
 if(kind==6||kind==7){layer=4;uv*=vec2(.42,.38);}
 if(kind==11){layer=5;uv*=.48;}
 if(kind==12){layer=6;uv=uv*.39+wear*.11;}
 if(kind==21 || kind==24){layer=7;uv=uv*.33+vec2(wear,coast)*.16;}
 if(kind==25){layer=2;uv*=.52;}
 if(kind==14||kind==23){layer=8;uv=uv*.38+wear*.085;}
 if(kind==22){layer=9;uv=uv*.35+wear*.06;}
 if(layer>0){
   vec4 tex=texture(sheets,vec3(uv,layer));
   if(economy==0){
     vec2 slope=vec2(texture(sheets,vec3(uv+vec2(.005,0.),layer)).g,texture(sheets,vec3(uv+vec2(0.,.005),layer)).g)-tex.gg;
     n=normalize(n-(tangent*slope.x+bitan*slope.y)*(kind==21?1.77:1.26));
   }
   albedo*=kind==3?.56+.59*tex.r:.07+1.195*tex.r;
   albedo*=vec3(1.+.42*(tex.b-.5),1.+.38*(1.-tex.a),1.-.53*(tex.b-.5));
 }else if(kind==5||kind==13){
   albedo*=.94+.09*noise2(uv*40.)+.035*noise2(uv*3.);
 }
 float damp=1.-smoothstep(.20,.62,wear);
 if(kind==3){
   float row=floor(uv.y*8.);
   vec2 panel=fract(uv*vec2(2.,8.)+vec2(.5*mod(row,2.),0.));
   vec2 f=min(panel,1.-panel);
   float grain=noise2(raw*vec2(4.,56.)+vec2(.3,noise2(raw*3.)*.86));
   float seam=smoothstep(.002,.021,min(f.x*6.,f.y));
   float peg=1.-smoothstep(.009,.058,length((f-vec2(.037,.21))*vec2(6.,1.)));
   albedo*=.49+.53*seam-.57*peg;
   albedo*=.78+.38*grain;
 }
 vec4 ground=cell(p.xz);
 float wet=climate.x*(1.-ground.b);
 if(kind==12||kind==14||kind==22||kind==23){
   // Cross the nearest boundary only. A rough edge avoids the square
   // outline of a dirt or sand tile against grass.
   vec2 edge=fract(p.xz+.5)-.5;
   vec2 dir=abs(edge.x)>abs(edge.y)?vec2(sign(edge.x),0.):vec2(0.,sign(edge.y));
   int other=int(cell(p.xz+dir).r*255.+.5);
   float fade=smoothstep(.22,.62,max(abs(edge.x),abs(edge.y))+.22*(wear-.5)+.095*(grit-.5));
   if(other!=kind){
     vec3 soil=other==12?vec3(.42,.49,.195):other==22?vec3(.82,.655,.4):vec3(.43,.309,.18);
     albedo=mix(albedo,soil*(.58+grit*.62),fade*.72);
     if(other==2)albedo*=1.-.51*fade;
   }
 }
 if(kind==4||kind==8||kind==3||kind==21||kind==24||kind==25){
   float moss=(1.-smoothstep(.22,.45,wear*.8+grit*.2))*(.32+.54*(1.-absn.y));
   albedo=mix(albedo,albedo*vec3(.39,.64,.26),moss);
   albedo*=1.-.21*wet;
   if(kind==21 || kind==24){
     float vein=noise2(raw*vec2(2.2,12.)+wear*1.4);
     albedo*=.61+.28*vein+.39*coast+.20*grit;
     n=normalize(n+bitan*(vein-.5)*.51);
   }
 }
 if(kind>2&&kind<15&&kind!=9){
  float dirt=kind==11||kind==12?.58:.385;
  albedo*=1.08-dirt*damp;
  albedo*=.87+.23*grit;
  if(kind==3||kind==5||kind==4||kind==8){
    float streak=noise2(raw*vec2(16.,1.5));
    albedo*=mix(vec3(.60,.54,.42),vec3(1.08,1.055,1.),smoothstep(.06,.68,streak*.56+wear*.44));
    if(!floorFace)albedo*=.66+.34*smoothstep(-.05,.77,p.y+wear*.33);
  }
 }
 if(kind==15||kind==16||kind==17)albedo*=.835+.245*grit;
 if(kind==26){
   vec2 pattern=skin*vec2(12.,16.);
   pattern.x+=.5*mod(floor(pattern.y),2.);
   vec2 f=fract(pattern)-.5;
   float rim=abs(length(f*vec2(1.,.79)+vec2(0.,-.18))-.507);
   float ridge=1.-smoothstep(.0,.081,rim);
   float detail=1.-smoothstep(.23,.82,fwidth(pattern.y));
   albedo*=.81+.38*noise2(skin*13.)+detail*(f.y*.35-.36*ridge);
   albedo+=vec3(.17,.089,.036)*detail*(1.-smoothstep(0.,.068,abs(rim-.11)));
   n=normalize(n+detail*(tangent*f.x+bitan*f.y)*.24);
 }
 if(kind==27){
   float coat=noise2(skin*vec2(83.,21.)+vec2(.55*noise2(skin*14.),0.));
   albedo*=.69+.38*coat+.25*noise2(skin*6.);
 }
 if(kind==12||kind==10||kind==19) {
   albedo*=mix(vec3(.88,.77,.49),vec3(1.27,1.03,.82),coast);
   if(kind==19)albedo*=.68+.62*noise2(raw*16.);
   if(kind==12)albedo=mix(albedo,vec3(.281,.205,.132)*(.63+grit*.55),smoothstep(.48,.93,damp)*.8);
 }
 if(kind==11){
   albedo*=vec3(.88,.89,.87);
   albedo=mix(albedo,vec3(.255,.213,.143)*(.61+grit*.6),.33*damp);
 }
 if(kind==2||kind==23){
   float phase=time*.68;
   float w=noise2(wp.xz*vec2(3.2,10.)+phase)+.42*noise2(wp.xz*vec2(17.,31.)-phase);
   vec2 ripple=vec2(w-.71,noise2(wp.zx*vec2(6.,16.)-phase)-.5);
   n=normalize(n+vec3(ripple.x,0.,ripple.y)*(.24+.27*wet));
   float rim=pow(1.-clamp(dot(view,n),0.,1.),3.);
   if(kind==2){
     vec3 bed=vec3(.32,.44,.32)*(.64+.46*wear+.22*grit);
     albedo=mix(bed,vec3(.045,.209,.231),smoothstep(.02,.84,ground.g));
     albedo=mix(albedo,mistColour()*vec3(.61,.85,1.07),.091+.65*rim);
     albedo*=1.-ground.a*.67;
     float reflected=max(0.,dot(reflect(-view,n),normalize(sun-vec3(0.,.32*climate.w,0.))));
     albedo+=vec3(.9,.54,.24)*pow(reflected,110.)*(1.-night);
     albedo+=smoothstep(.99,1.32,w)*vec3(.113,.184,.17);
   }else {
     albedo=mix(vec3(.091,.165,.118),vec3(.381,.429,.169),smoothstep(.31,.77,wear+.19*(w-.61)));
     albedo+=vec3(.068,.087,.078)*rim;
   }
 }
 float ndl=max(0.,dot(n,sun));
 if(kind==28||kind==29){
   vec2 flow=kind==28?wp.zx:wp.xz;
   float crossRiver=flow.x+.089*noise2(flow*2.3)+.09*sin(wp.y*1.7+flow.x*2.);
   float fall=-wp.y-time*2.7;
   float froth=noise2(flow*3.+vec2(0.,-time*2.))+noise2(flow*9.+time*.8);
   float w=.42*noise2(vec2(crossRiver*3.,fall*.62))+.31*noise2(vec2(crossRiver*19.,fall*2.3))+.27*noise2(vec2(crossRiver*61.,fall*7.));
   float foam=mix(w,.39*froth,smoothstep(.71,.99,absn.y));
   albedo=mix(vec3(.057,.235,.252),vec3(.819,.91,.906),smoothstep(.26,.762,foam));
   ndl=.36+.39*foam;
 }
 if(kind==14&&ground.r>.006&&ground.r<.009&&ground.g>.015){
   float gleam=noise2(raw*4.+time*.46)+noise2(raw*6.-time*.6);
   albedo*=vec3(.34,.88,.872)*(.87+.61*smoothstep(1.11,1.59,gleam));
 }
 float vis=ndl>0.&&night<.995&&cavern==0?visibility(n):0.;
 vec3 ambient=mix(vec3(.39,.343,.285),vec3(.696,.755,.807),clamp(.54+n.y*.46,0.,1.));
 vec3 radiance=mix(ambient*.865,vec3(.18,.281,.412)*(.92+.22*n.y),night);
 radiance+=vec3(.966,.729,.473)*vis*ndl*(1.-night);
 radiance*=mix(vec3(1.),vec3(1.27,.693,.414),climate.w);
 radiance*=mix(vec3(1.),vec3(.62,.72,.81),climate.z*.8);
 radiance+=vec3(.66,.84,1.)*bolt;
 if(cavern==1){
   float pool=immersed==1?1./(1.+range*range*.115):.45;
   radiance=vec3(.111,.16,.223)*(.81+.22*n.y)+vec3(.826,.566,.287)*pool*(.52+.48*max(0.,dot(n,view)))*(1.-.38*night);
 }
 float spec=pow(max(0.,dot(normalize(view+sun),n)),24.);
 vec3 lamp=vec3(0.);
 for(int i=0;i<12;i++){
  if(i>=lightCount)break;
  vec3 delta=lamps[i].xyz-p;
  float d2=dot(delta,delta);
  if(d2<40.){
    float facing=max(0.,dot(n,delta*inversesqrt(d2+.0001)));
    float fade=max(0.,1.-d2/40.);
    float transmission=.045+.955*textureLod(occlusion,vec3(.5-delta.xz/13.,slices[i]),0.).r;
    float flicker=1.+.048*sin(8.7*time+lamps[i].x)+.027*sin(17.2*time+lamps[i].z);
    lamp+=mix(vec3(1.,.49,.136),vec3(.15,.80,1.),lamps[i].w)*transmission*flicker*fade*fade*(.16+.84*facing)/(1.+.23*d2);
  }
 }
 radiance+=lamp*(cavern==1?4.7:.44+night*3.21)/(1.+.38*lamp.r);
 if(flash.w!=0.) {
  vec3 d=flash.xyz-p;
  radiance+=(flash.w<0.?vec3(.29,.64,1.):vec3(1.,.51,.18))*abs(flash.w)/(1.+dot(d,d)*2.);
 }
 if(floorFace&&kind!=2&&kind!=6&&kind!=7&&kind!=10&&kind<15){
   float contactShade=texture(contact,p.xz/42.+.5).r;
   radiance*=1.-contactShade*.78*(1.-smoothstep(.28,1.32,p.y));
 }
 float puddle=wet*smoothstep(.31,.77,damp)*smoothstep(.79,.99,absn.y);
 vec3 result=albedo*radiance*(1.-.26*puddle);
 if(kind==3||kind==11||kind==14||kind==21||kind==8)
  result+=mix(mistColour(),vec3(.65,.61,.46),vis)*puddle*(.08+.31*pow(1.-clamp(dot(n,view),0.,1.),3.));
 if(kind==11||kind==4)result+=vec3(.20,.189,.151)*spec*vis*(1.-night)*damp;
 if(kind==16||kind==2)result+=vec3(.51,.54,.59)*spec*vis*(1.-night);
 if(kind==31){
   float rim=pow(1.-clamp(dot(n,view),0.,1.),3.);
   result+=vec3(.78,.89,.97)*(rim*.27+.74*spec*vis)*(1.-.85*night);
   result+=lamp*.37*(.35+rim)+albedo*.115;
 }
 if(kind==9) result=mix(result*.65+vec3(.08,.11,.13),vec3(1.34,.766,.222),night)*(.72+.38*wear);
 if(kind==1) result=albedo*1.27+vec3(.16,.09,.04);
 if(kind==32||kind==33){
   vec2 drift=vec2(.21,-.19)*time;
   float crust=noise2(raw*2.7+drift+noise2(raw*4.-drift*.7));
   float edge=1.-smoothstep(.035,.118,abs(crust-.52));
   vec3 cracks=kind==32?vec3(1.34,.46,.046):vec3(.56,.9,.09);
   result=mix(result*.31,cracks,.13+edge*.9)+pow(edge,3.)*vec3(.19,.28,.09);
 }
 if(kind==30){
   float ember=noise2(wp.xz*15.+wp.y*6.+vec2(.55,-.73)*time);
   float heat=.35+.95*smoothstep(.22,.86,ember)+.075*sin(time*6.+wp.x*21.);
   result=albedo*heat+vec3(.32,.08,.008)*heat*heat;
 }
 if(kind==18) result=albedo*(.86+.25*sin(2.4*time+wp.y*4.+noise2(raw*4.)*2.))+vec3(.06,.09,.08);
 if(immersed==1){
  float heightFog=climate.z*(1.-smoothstep(-2.,4.,p.y-eye.y+wear*1.4));
  float fog=.18*smoothstep(4.,22.,range)+.82*smoothstep(18.,31.,range);
  fog=max(fog,smoothstep(21.,25.4,max(abs(p.x),abs(p.z))));
  fog+=heightFog*(1.-fog)*smoothstep(1.,17.,range)*.86;
  if(cavern==1)result=mix(result,vec3(.004,.012,.02),smoothstep(5.,20.,range));
  else result=mix(result,fog>.37?mix(mistColour(),hills(-view),smoothstep(.37,1.,fog)):mistColour(),fog);
  vec2 q=gl_FragCoord.xy/lens.w;
  result*=1.-.265*pow(clamp(length(q-vec2(lens.y/lens.x,.99)*.5),0.,1.),2.);
 }else if(cavern==0) result=mix(result,mix(vec3(.64,.79,.84),vec3(.09,.15,.25),night),smoothstep(67.,94.,range)*.42);
 colour=vec4(grade(result),1.);
}`;
export const skyVertex =
  head +
  `
out vec3 ray;
void main(){
 vec2 s=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 ray=basis*vec3(s/lens.xy,1.);
 gl_Position=vec4(s,1.,1.);
}`;
export const skyFragment =
  head +
  `
in vec3 ray;
out vec4 colour;
float cloud(vec2 q){
 return .52*noise2(q)+.26*noise2(q*2.22)+.15*noise2(q*4.64)+.07*noise2(q*9.41);
}
void main(){
 vec3 v=normalize(ray);
 if(cavern==1){colour=vec4(.008,.015,.022,1.);return;}
 float h=max(v.y,0.);
 vec3 noon=mix(mistColour(),vec3(.124,.264,.378),1.-exp(-h*4.2));
 vec3 dusk=mix(vec3(.129,.177,.247),vec3(.009,.026,.067),1.-exp(-h*4.9));
 vec3 sky=mix(noon,dusk,night);
 float warm=max(0.,dot(v,sun));
 vec3 disc=normalize(mix(sun-vec3(0.,.32*climate.w,0.),vec3(.29,.415,-.82),night));
 float d=distance(v,disc);
 sky+=mix(vec3(.29,.16,.02)*pow(warm,12.),vec3(0.),night);
 vec2 p=v.xz/max(v.y+.144,.07);
 float mist=cloud(p*vec2(2.7,4.0)+vec2(time*.013,0.));
 float c=smoothstep(.3,.72,mist)*.9*smoothstep(.015,.26,h);
 vec2 starUv=v.xz/(1.+h)*210.;
 vec2 f=fract(starUv)-.5;
 float stars=step(.987,noise2(floor(starUv)+.5))*(1.-smoothstep(.02,.23,length(f)));
 sky+=night*stars*smoothstep(.045,.31,h)*.82;
 sky+=mix(vec3(.76,.49,.21),vec3(.07,.14,.23),night)*exp(-9.*d);
 sky+=vec3(1.,.452,.092)*exp(-6.3*d)*climate.w;
 float maria=noise2(v.xy*88.)*.24+noise2(v.xz*237.)*.12;
 sky=mix(sky,mix(vec3(1.58,1.42,1.21),vec3(.88,.96,1.14)-maria,night),1.-smoothstep(.041,.045,d));
 float twin=distance(v,normalize(vec3(.107,.327,-.797)));
 sky+=night*vec3(.87,.487,.273)*(.16*exp(-16.*twin)+(1.-smoothstep(.019,.021,twin))*(1.-maria));
 vec3 cloudColour=mix(vec3(1.11,1.,.83),vec3(.276,.292,.315),smoothstep(.41,.78,mist));
 cloudColour*=mix(vec3(1.),vec3(1.32,.62,.34),climate.w);
 sky=mix(sky,mix(cloudColour,vec3(.109,.151,.216),night),c);
 sky=mix(sky,mix(vec3(.20,.251,.285),vec3(.044,.075,.106),night)*(.72+mist),climate.z)+bolt;
 // A distant painted horizon hides the edge of the locally loaded patch.
 sky=mix(hills(v),sky,smoothstep(.058,.258,h));
 colour=vec4(grade(sky),1.);
}`;
export const particleVertex =
  head +
  `
layout(location=0) in vec3 position;
layout(location=1) in vec3 colour;
layout(location=2) in vec2 properties;
out vec4 glow;
void main(){
 gl_Position=project(position);
 gl_PointSize=clamp(properties.x*lens.w*lens.y*.5/max(.22,gl_Position.w),1.,256.);
 glow=vec4(colour,properties.y*smoothstep(.12,.48,gl_Position.w));
}`;
export const particleFragment =
  head +
  `
in vec4 glow;
out vec4 colour;
void main(){
 float t=max(0.,1.-length(gl_PointCoord-.5)*2.);
 colour=vec4(grade(mix(glow.rgb,vec3(1.),t*t*t*.55))*t*t*glow.a,0.);
}`;
export const haloVertex =
  head +
  `
flat out float arcane;
void main(){
 vec4 lamp=lamps[gl_VertexID];
 arcane=lamp.w;
 gl_Position=project(lamp.xyz);
 gl_Position.z-=.004;
 gl_PointSize=clamp(lens.w*lens.y*1.9/max(gl_Position.w,.1),2.,340.);
}`;
export const haloFragment =
  head +
  `
flat in float arcane;
out vec4 colour;
void main(){
 float r=length(gl_PointCoord-.5)*2.;
 float alpha=pow(max(0.,1.-r),3.)*(.055+.42*max(night,float(cavern))+.19*arcane);
 vec3 glow=mix(vec3(1.,.51,.13),vec3(.05,.70,1.),arcane);
 colour=vec4(grade(glow)*alpha,0.);
}`;

// Camera-relative instances use world-space seeds. They do not consume
// the combat particle budget and are depth tested against solid geometry.
export const weatherVertex =
  head +
  `
out vec2 uv;
out vec3 light;
float rand(float x){return fract(sin(x*43.157)*7543.557);}
void main(){
 float k=float(gl_InstanceID)+1.;
 vec3 seed=vec3(rand(k),rand(k+5.33),rand(k+7.61));
 bool rain=climate.x>0.;
 vec3 extent=cavern==1?vec3(11.,5.,11.):vec3(19.,10.,19.);
 float fall=rain?10.:cavern==1?.11:1.04;
 vec3 drift=vec3((rain?1.27:.29)*gust*time,-fall*time,.077*time);
 if(!rain)drift.x+=sin(time*1.35+k)*.45;
 vec3 centre=mod(seed*extent+drift-eye-anchor,extent)-extent*.5;
 float d=length(centre);
 float fade=(1.-smoothstep(extent.x*.32,extent.x*.51,d))*smoothstep(.5,1.45,d);
 vec3 pos=centre+eye;
 if(cavern==0 && cell(pos.xz).b>.5)fade=0.;
 uv=vec2((gl_VertexID&1)==0?-1.:1.,gl_VertexID<2?-1.:1.);
 float size=rain?.005:cavern==1?.018:.035;
 pos+=basis[0]*uv.x*size+(rain?vec3(-.022*gust,.155,0.):basis[1]*size)*uv.y;
 gl_Position=project(pos);
 light=(cavern==1?vec3(.35,.25,.13):rain?vec3(.17,.21,.23):vec3(.68,.75,.81))*fade*(1.-night*.55);
}`;
export const weatherFragment =
  head +
  `
in vec2 uv;
in vec3 light;
out vec4 colour;
void main(){colour=vec4(light*max(0.,1.-dot(uv,uv)),0.);}`;
