// Both cameras use the same right/up/forward basis. The shadow camera has
// a stable world direction and travels with the loaded patch, not the mouse.
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
const vec3 sun=vec3(-.4866643,.6488857,-.5840);
const vec3 horizon=vec3(.99,.823,.622);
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
vec3 projectSun(vec3 p){
 vec3 r=normalize(cross(sun,vec3(0.,1.,0.)));
 return vec3(dot(p,r)/32.,dot(p,cross(r,sun))/32.,-dot(p,sun)/64.);
}
vec4 project(vec3 p){
 vec3 v=transpose(basis)*(p-eye);
 return vec4(v.xy*lens.xy+vec2(0.,lens.z*v.z),v.z*1.0008-.105,v.z);
}
float noise2(vec2 uv) {return textureLod(sheets,vec3(uv/256.,0.),0.).r;}
vec3 grade(vec3 v){
 v=max(v,vec3(0.));
 v=v/(1.+.14*v)*1.12;
 if(ghost==1)v=vec3(dot(v,vec3(.299,.587,.114)))*vec3(.90,.96,1.);
 return v;
}`;
export const depthVertex =
  head +
  `
layout(location=0) in vec3 position;
void main(){ gl_Position=vec4(projectSun(position),1.); }`;
export const depthFragment = `#version 300 es
precision highp float;
void main(){}`;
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
 kind=int(material.z+.5);
 tint=base*material.x;
 gl_Position=project(p);
}`;
export const solidFragment =
  head +
  `
uniform sampler2DShadow shadowMap;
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
 vec3 absn=abs(n);
 bool floorFace=absn.y>.65;
 vec2 uv=floorFace?wp.xz:vec2(absn.x>absn.z?wp.z:wp.x,-wp.y);
 vec3 tangent=floorFace||absn.x<=absn.z?vec3(1.,0.,0.):vec3(0.,0.,1.);
 vec3 bitan=floorFace?vec3(0.,0.,1.):vec3(0.,-1.,0.);
 int layer=0;
 if(kind==3){layer=1;uv*=.42;}
 if(kind==4){layer=2;uv*=.46;}
 if(kind==8){layer=3;uv*=.48;}
 if(kind==6||kind==7){layer=4;uv*=vec2(.42,.38);}
 if(kind==11){layer=5;uv*=.49;}
 if(kind==12){layer=6;uv*=.53;}
 if(layer>0){
   vec3 tex=texture(sheets,vec3(uv,layer)).rgb;
   vec2 slope=vec2(texture(sheets,vec3(uv+vec2(.005,0.),layer)).g,texture(sheets,vec3(uv+vec2(0.,.005),layer)).g)-tex.gg;
   n=normalize(n-(tangent*slope.x+bitan*slope.y)*.65);
   albedo*=.34+.91*tex.r;
   albedo*=.94+.115*tex.b;
 }else if(kind==5||kind==14||kind==13){
   albedo*=.94+.09*noise2(uv*40.)+.035*noise2(uv*3.);
 }
 if(kind==12||kind==10||kind==13) {
  float patchValue=noise2(wp.xz*.19);
  albedo*=mix(vec3(.82,.92,1.),vec3(1.13,1.05,.84),patchValue);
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
 vec3 ambient=mix(vec3(.48,.379,.32),vec3(.72,.80,.89),clamp(.54+n.y*.46,0.,1.));
 vec3 radiance=mix(ambient*.83,vec3(.21,.32,.54)*(.92+.22*n.y),night);
 radiance+=vec3(.69,.58,.40)*vis*ndl*(1.-night);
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
 radiance+=lamp*(.24+night*3.4);
 vec3 result=albedo*radiance;
 if(kind==16||kind==2)result+=vec3(.41,.44,.49)*spec*vis*(1.-night);
 if(kind==9) result=mix(result*.8+vec3(.08,.14,.19),vec3(1.27,.83,.348),night);
 if(kind==1) result=albedo*1.27+vec3(.16,.09,.04);
 if(kind==18) result=albedo*(1.17+.16*sin(2.4*time+wp.y*4.))+.16;
 if(immersed==1){
  float fog=.22*smoothstep(3.,16.,range)+.78*smoothstep(11.,20.,range);
  result=mix(result,mix(horizon,vec3(.11,.19,.32),night),fog);
  vec2 q=gl_FragCoord.xy/lens.w;
  result*=1.-.088*pow(clamp(length(q-vec2(lens.y/lens.x,.99)*.5),0.,1.),2.);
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
 vec3 noon=mix(horizon,vec3(.195,.51,.77),1.-exp(-h*4.2));
 vec3 dusk=mix(vec3(.114,.205,.35),vec3(.012,.036,.113),1.-exp(-h*4.9));
 vec3 sky=mix(noon,dusk,night);
 float warm=max(0.,dot(v,sun));
 vec3 disc=normalize(mix(sun,vec3(.29,.415,-.82),night));
 float d=distance(v,disc);
 sky+=mix(vec3(.29,.16,.02)*pow(warm,12.),vec3(0.),night);
 vec2 p=v.xz/max(v.y+.144,.07);
 float mist=cloud(p*vec2(2.7,4.0));
 float c=smoothstep(.43,.75,mist)*.78*smoothstep(.015,.26,h);
 vec2 starUv=v.xz/(1.+h)*210.;
 vec2 f=fract(starUv)-.5;
 float stars=step(.987,noise2(floor(starUv)+.5))*(1.-smoothstep(.02,.23,length(f)));
 sky+=night*stars*smoothstep(.045,.31,h)*.82;
 sky+=mix(vec3(.76,.49,.21),vec3(.07,.14,.23),night)*exp(-9.*d);
 sky=mix(sky,vec3(1.25,1.19,1.01),1.-smoothstep(.041,.045,d));
 sky=mix(sky,mix(vec3(.99,.92,.79),vec3(.135,.19,.32),night),c);
 // A distant painted horizon hides the edge of the locally loaded patch.
 float ridge=.025+.20*cloud(v.xz*4.6)+.024*noise2(v.xz*45.);
 sky=mix(sky,mix(vec3(.57,.665,.703),vec3(.070,.128,.236),night),.88*(1.-smoothstep(ridge-.003,ridge+.001,h)));
 float ridge2=.02+.117*cloud(v.zx*8.)+.017*noise2(v.xz*131.);
 sky=mix(sky,mix(vec3(.33,.51,.49),vec3(.036,.103,.155),night),.9*(1.-smoothstep(ridge2-.002,ridge2,h)));
 sky=mix(sky,mix(horizon,vec3(.11,.19,.32),night),1.-smoothstep(-.075,.062,v.y));
 colour=vec4(grade(sky),1.);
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
