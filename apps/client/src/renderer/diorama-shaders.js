// Both cameras use the same right/up/forward basis. The shadow camera has
// a stable world direction and travels with the loaded patch, not the mouse.
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
const vec3 sun=vec3(-.691,.457,-.560);
const vec3 horizon=vec3(.69,.656,.573);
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
 v=mix(vec3(grey),v,.755+.105*night);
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
flat out int kind;
void main(){
 p=position;
 if(riding==1) p=eye + basis[0]*position.x + vec3(0.,position.y,0.) + vec3(-basis[0].z,0.,basis[0].x)*position.z;
 if(riding==2) p=eye+basis*position;
 kind=int(material.z+.5);
 tint=base*material.x;
 gl_Position=project(p);
}`;
export const solidFragment =
  head +
  `
uniform sampler2DShadow shadowMap;
uniform highp sampler2D contact;
uniform int shadows;
in vec3 p;
in vec3 tint;
flat in int kind;
out vec4 colour;

float visibility(vec3 n){
 if(shadows==0)return 1.;
 vec3 at=projectSun(p+n*.025)*.5+.5;
 if(any(greaterThan(abs(at.xy-.5),vec2(.495))))return 1.;
 float stepSize=1./float(textureSize(shadowMap,0).x);
 at.z-=.00017+.00042*(1.-max(0.,dot(n,sun)));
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
 if(kind==3){layer=1;uv*=.42;}
 if(kind==20){
   float bark=noise2(raw*vec2(23.,2.8)+wear*.12);
   albedo*=vec3(.87,.86,.75)*(.53+.81*bark+.16*grit);
   n=normalize(n+tangent*(bark-.5)*.8);
 }
 if(kind==4){layer=2;uv*=.46;}
 if(kind==8){layer=3;uv*=.48;}
 if(kind==6||kind==7){layer=4;uv*=vec2(.42,.38);}
 if(kind==11){layer=5;uv*=.49;}
 if(kind==12){layer=6;uv*=.53;}
 if(layer>0){
   vec3 tex=texture(sheets,vec3(uv,layer)).rgb;
   vec2 slope=vec2(texture(sheets,vec3(uv+vec2(.005,0.),layer)).g,texture(sheets,vec3(uv+vec2(0.,.005),layer)).g)-tex.gg;
   n=normalize(n-(tangent*slope.x+bitan*slope.y)*1.08);
   albedo*=.07+1.195*tex.r;
   albedo*=.89+.215*tex.b;
 }else if(kind==5||kind==14||kind==13){
   albedo*=.94+.09*noise2(uv*40.)+.035*noise2(uv*3.);
 }
 float damp=1.-smoothstep(.20,.62,wear);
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
 if(kind==12||kind==10||kind==19) {
   albedo*=mix(vec3(.88,.77,.49),vec3(1.27,1.03,.82),coast);
   if(kind==19)albedo*=.68+.62*noise2(raw*16.);
   if(kind==12)albedo=mix(albedo,vec3(.281,.205,.132)*(.63+grit*.55),smoothstep(.48,.93,damp)*.8);
 }
 if(kind==11){
   albedo*=vec3(.88,.89,.87);
   albedo=mix(albedo,vec3(.255,.213,.143)*(.61+grit*.6),.33*damp);
 }
 if(kind==2){
   float phase=time*.7;
   float w=sin(wp.x*3.+phase+sin(wp.z*6.))+sin(wp.z*7.-phase);
   float rim=pow(1.-clamp(dot(view,n),0.,1.),3.);
   albedo=mix(albedo,vec3(.61,.83,.88),.17+.55*rim);
   albedo+=smoothstep(1.52,1.96,w)*vec3(.13,.25,.3);
 }
 float ndl=max(0.,dot(n,sun));
 float vis=ndl>0.&&night<.995?visibility(n):0.;
 vec3 ambient=mix(vec3(.39,.343,.285),vec3(.696,.755,.807),clamp(.54+n.y*.46,0.,1.));
 vec3 radiance=mix(ambient*.865,vec3(.18,.281,.412)*(.92+.22*n.y),night);
 radiance+=vec3(.966,.729,.473)*vis*ndl*(1.-night);
 float spec=pow(max(0.,dot(normalize(view+sun),n)),24.);
 vec3 lamp=vec3(0.);
 for(int i=0;i<12;i++){
  if(i>=lightCount)break;
  vec3 delta=lamps[i].xyz-p;
  float d2=dot(delta,delta);
  if(d2<40.){
    float facing=max(0.,dot(n,delta*inversesqrt(d2+.0001)));
    float fade=max(0.,1.-d2/40.);
    lamp+=mix(vec3(1.,.55,.19),vec3(.15,.80,1.),lamps[i].w)*fade*fade*(.16+.84*facing)/(1.+.26*d2);
  }
 }
 radiance+=lamp*(.44+night*3.21);
 if(flash.w!=0.) {
  vec3 d=flash.xyz-p;
  radiance+=(flash.w<0.?vec3(.29,.64,1.):vec3(1.,.51,.18))*abs(flash.w)/(1.+dot(d,d)*2.);
 }
 if(floorFace&&kind!=2&&kind!=6&&kind!=7&&kind!=10&&kind<15){
   float contactShade=texture(contact,p.xz/42.+.5).r;
   radiance*=1.-contactShade*.78*(1.-smoothstep(.28,1.32,p.y));
 }
 vec3 result=albedo*radiance;
 if(kind==11||kind==4)result+=vec3(.20,.189,.151)*spec*vis*(1.-night)*damp;
 if(kind==16||kind==2)result+=vec3(.41,.44,.49)*spec*vis*(1.-night);
 if(kind==9) result=mix(result*.65+vec3(.08,.11,.13),vec3(1.34,.766,.222),night)*(.72+.38*wear);
 if(kind==1) result=albedo*1.27+vec3(.16,.09,.04);
 if(kind==18) result=albedo*(.86+.25*sin(2.4*time+wp.y*4.+noise2(raw*4.)*2.))+vec3(.06,.09,.08);
 if(immersed==1){
  float fog=.34*smoothstep(2.,16.,range)+.66*smoothstep(10.,19.,range);
  result=mix(result,mix(horizon,vec3(.08,.145,.215),night),fog);
  vec2 q=gl_FragCoord.xy/lens.w;
  result*=1.-.265*pow(clamp(length(q-vec2(lens.y/lens.x,.99)*.5),0.,1.),2.);
 }else result=mix(result,mix(vec3(.64,.79,.84),vec3(.09,.15,.25),night),smoothstep(67.,94.,range)*.42);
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
 float h=max(v.y,0.);
 vec3 noon=mix(horizon,vec3(.184,.254,.303),1.-exp(-h*4.2));
 vec3 dusk=mix(vec3(.129,.177,.247),vec3(.009,.026,.067),1.-exp(-h*4.9));
 vec3 sky=mix(noon,dusk,night);
 float warm=max(0.,dot(v,sun));
 vec3 disc=normalize(mix(sun,vec3(.29,.415,-.82),night));
 float d=distance(v,disc);
 sky+=mix(vec3(.29,.16,.02)*pow(warm,12.),vec3(0.),night);
 vec2 p=v.xz/max(v.y+.144,.07);
 float mist=cloud(p*vec2(2.7,4.0));
 float c=smoothstep(.3,.72,mist)*.9*smoothstep(.015,.26,h);
 vec2 starUv=v.xz/(1.+h)*210.;
 vec2 f=fract(starUv)-.5;
 float stars=step(.987,noise2(floor(starUv)+.5))*(1.-smoothstep(.02,.23,length(f)));
 sky+=night*stars*smoothstep(.045,.31,h)*.82;
 sky+=mix(vec3(.76,.49,.21),vec3(.07,.14,.23),night)*exp(-9.*d);
 sky=mix(sky,vec3(1.25,1.19,1.01),1.-smoothstep(.041,.045,d));
 vec3 cloudColour=mix(vec3(1.11,1.,.83),vec3(.276,.292,.315),smoothstep(.41,.78,mist));
 sky=mix(sky,mix(cloudColour,vec3(.109,.151,.216),night),c);
 // A distant painted horizon hides the edge of the locally loaded patch.
 float ridge=.025+.20*cloud(v.xz*4.6)+.024*noise2(v.xz*45.);
 sky=mix(sky,mix(vec3(.57,.665,.703),vec3(.070,.128,.236),night),.88*(1.-smoothstep(ridge-.003,ridge+.001,h)));
 float ridge2=.02+.117*cloud(v.zx*8.)+.017*noise2(v.xz*131.);
 sky=mix(sky,mix(vec3(.33,.51,.49),vec3(.036,.103,.155),night),.9*(1.-smoothstep(ridge2-.002,ridge2,h)));
 float trees=.035+.027*noise2(v.xz*640.)+.021*noise2(v.xz*44.);
 sky=mix(sky,mix(vec3(.239,.269,.23),vec3(.033,.073,.105),night),.92*(1.-smoothstep(trees-.004,trees,h)));
 sky=mix(sky,mix(horizon,vec3(.08,.145,.215),night),1.-smoothstep(-.067,.106,v.y));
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
 float alpha=pow(max(0.,1.-r),3.)*(.055+.42*night+.19*arcane);
 vec3 glow=mix(vec3(1.,.51,.13),vec3(.05,.70,1.),arcane);
 colour=vec4(grade(glow)*alpha,0.);
}`;
