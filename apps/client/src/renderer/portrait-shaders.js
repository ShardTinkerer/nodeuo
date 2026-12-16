import { hairShader } from './diorama-hair-shader.js';
import { garmentShader } from './diorama-garment-shader.js';

// Orthographic portrait camera. The shadow pass and the lit pass deform
// exactly the same vertices, with no second CPU pose or world mutation.
export const portraitVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 base;
layout(location=2) in vec3 attr;
uniform vec4 camera;
uniform vec4 spin;
uniform float pan;
uniform vec3 motion;
uniform vec3 keyLight;
uniform bool shadowPass;
out vec3 local;
out vec3 view;
out vec3 albedo;
out vec3 smoothN;
out vec3 lightUV;
out vec2 uv;
flat out int kind;
vec3 rotated(vec3 p){
 return vec3(spin.x*p.x+spin.y*p.z,p.y,-spin.y*p.x+spin.x*p.z);
}
vec3 unpackN(float code){
 vec2 f=vec2(mod(code,256.),floor(code/256.))/127.5-1.;
 vec3 n=vec3(f,1.-dot(abs(f),vec2(1.)));
 if(n.z<0.) n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),f));
 return normalize(n);
}
void main(){
  kind=int(attr.z+.5);
  bool woven=kind==26||kind==27||kind==38||kind==39||kind==41;
  float code=-(woven?base.b:attr.y)-1.;
  albedo=base;
  if(woven&&code>=0.){albedo.b=floor(code/65536.)/255.;code=mod(code,65536.);}
  if(!woven)albedo*=attr.x;
  smoothN=code<0.?vec3(0.):rotated(unpackN(code));
  uv=attr.xy;
  local=position;
  vec3 p=position;
  float chest=smoothstep(.72,1.30,p.y);
  if(kind>=42&&kind<=44){
    // Move only the pigmented iris and its highlight, inside the fixed sclera.
   if(kind==42&&(base.r<.52||base.r>.93||base.g>2.*base.b)) p.x+=.00067*motion.z*(1.-motion.y);
   float delta=p.y-spin.w;
    float lid=motion.y*(1.-smoothstep(.007,.018,abs(delta)));
    p.y-=delta*lid*(kind==42?.98:1.);
    p.z+=(kind==42?-.003:.001)*lid;
  }
  p.y+=chest*.0065*motion.x;
  p.z+=chest*motion.x*(.004+.005*(1.-smoothstep(1.32,1.55,p.y)));
  p.x+=chest*motion.z*.003;
  if(kind==15&&p.z<-.1)p.z+=.011*motion.z*(1.-smoothstep(.15,.83,p.y));
  view=rotated(p);
  vec3 sun=normalize(keyLight);
  vec3 across=normalize(vec3(sun.z,0.,-sun.x));
  vec3 up=cross(sun,across);
  vec3 rel=view-vec3(0.,spin.z,0.);
  vec3 light=vec3(dot(across,rel),dot(up,rel),-dot(sun,rel))*camera.w;
  lightUV=.5+.5*light;
  vec3 q=view-vec3(0.,camera.z,0.);
  gl_Position=vec4(shadowPass?light:vec3((q.x-pan)*camera.x,(q.y-.045*q.z)*camera.y,-(q.z+.045*q.y)*camera.w),1.);
}`;

export const portraitFragment = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 local;
in vec3 view;
in vec3 albedo;
in vec3 smoothN;
in vec3 lightUV;
in vec2 uv;
flat in int kind;
uniform sampler2DShadow shadow;
uniform vec3 keyLight;
uniform vec2 lamp;
uniform float painted;
out vec4 colour;
${garmentShader}
${hairShader}
float hash(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
float noise2(vec2 p){
 vec2 f=fract(p),a=f*f*(3.-2.*f),i=floor(p);
 return mix(mix(hash(i),hash(i+vec2(1,0)),a.x),mix(hash(i+vec2(0,1)),hash(i+1.),a.x),a.y);
}
float visibility(float nl){
 vec3 sampleAt=lightUV-vec3(0.,0.,.0009+.0021*(1.-nl));
 vec2 r=vec2(1.24)/vec2(textureSize(shadow,0));
 return .25*(texture(shadow,sampleAt+vec3(r,0.))+texture(shadow,sampleAt-vec3(r,0.))+
   texture(shadow,sampleAt+vec3(-r.x,r.y,0.))+texture(shadow,sampleAt+vec3(r.x,-r.y,0.)));
}
void main(){
 vec3 geom=normalize(cross(dFdx(view),dFdy(view)));
 if(geom.z<0.)geom=-geom;
 vec3 n=length(smoothN)>.25?normalize(smoothN):geom;
 if(n.z<0.)n=-n;
 vec3 c=albedo;
 vec2 p=local.xy+local.z*vec2(.65,.27);
 float pixel=max(length(dFdx(p)),length(dFdy(p)));
 float fine=1.-smoothstep(.002,.009,pixel);
 float grain=(noise2(p*190.)-.5)*fine;
 float patina=noise2(p*24.)-.5;
 float bright=0.;
 bool skin=kind==17||kind==43||kind==44;
 bool metal=kind==16||kind==38||kind==39||kind==40;
 if(kind==38||kind==39){
   vec3 relief=garmentRelief(kind,uv,max(fwidth(uv).x,fwidth(uv).y));
   c*=relief.x;
   n=normalize(n+vec3(relief.yz,0.));
 }else if(kind==37){
   c*=1.+grain*.245+.12*patina+.068*(noise2(p*75.)-.5);
   n=normalize(n+vec3(grain*.115,patina*.06,0.));
 }else if(kind==15||kind==40){
   vec2 weave=sin(vec2(p.x+p.y,p.y-p.x)*1150.);
   c*=1.+.085*patina+fine*.058*weave.x*weave.y+grain*.14;
 }else if(kind==41){
   c*=hairPigment(uv);
 }else if(kind==27){
   vec2 strands=uv;
   c*=.98+.26*(noise2(strands*vec2(210.,25.))-.5)*fine+.15*patina;
 }else if(skin)c*=1.+grain*.062+patina*.042;
 else if(metal)c*=1.+grain*.09+.06*patina;
 vec3 sun=normalize(keyLight),eye=vec3(0,0,1);
 float facing=dot(n,sun);
 float lit=visibility(clamp(facing,0.,1.));
 float key=clamp((facing+(skin?.32:.12))/(skin?1.32:1.12),0.,1.);
 float fill=max(0.,dot(n,normalize(vec3(.58,.14,.71))));
 float edge=pow(1.-clamp(n.z,0.,1.),2.);
 float gloss=max(dot(n,normalize(sun+eye)),0.);
 float reach=pow(max(0.,dot(n,normalize(vec3(.94,.44,-.43)))),2.);
 vec3 ambient=vec3(.38,.417,.49)+vec3(.08,.084,.093)*(n.y*.5+.5);
 vec3 tone=vec3(.85,.749,.58)+lamp.x*vec3(.203,-.066,-.268);
 vec3 light=ambient+vec3(.156,.18,.208)*fill+tone*key*mix(.28,1.,lit);
 if(skin){
   float scatter=(1.-key)*(.54+.46*lit);
   light=light*.955+vec3(.112,.044,.026)*scatter+vec3(.047,.017,.007)*edge*lit;
 }
 if(metal){
    float sky=smoothstep(.12,.34,reflect(-eye,n).y);
    light*=.81+sky*.36;
    bright=(.44*pow(gloss,27.)+.55*pow(gloss,104.))*lit+.11*sky;
 }else if(kind==31)bright=.44*pow(gloss,52.)+.14;
 else if(kind==42){
   // The eye mesh has a real catchlight. Keep the iris and the white in
   // the shadow of the upper lid, instead of treating it as jewellery.
   bright=.044*pow(gloss,64.);
   if(albedo.r<.93)light*=vec3(.76,.732,.704);
 }
 else if(kind==37)bright=(.12*pow(gloss,19.)+.041*pow(gloss,5.))*lit;
 else if(skin)bright=.049*pow(gloss,23.)*lit;
 else if(kind==41)bright=(.072*pow(gloss,12.)+.014*key)*(.32+.68*lit);
 else if(kind==18||kind==19)light+=vec3(.65);
 vec3 result=c*light + vec3(1.,.89,.71)*bright;
 result+=vec3(.42,.72,.81)*reach*(metal?.67:.36)+vec3(.88,.7,.42)*edge*key*lit*.365;
 result*=.99+.08*smoothstep(.0,.35,local.y);
 result*=lamp.y;
 if(painted>.0){
 float wash=noise2(p*vec2(63.,145.)+patina*1.6)-.5;
 // Broken brush marks follow the surface and soften at gameplay scale.
 vec2 brush=p*vec2(50.,110.);
 brush.y+=brush.x*.58+noise2(p*11.)*3.;
 float tooth=noise2(brush)-.5;
 float value=dot(result,vec3(.299,.587,.114));
 float shade=1.-smoothstep(.085,.51,value);
 float accent=(skin?.42:1.)*fine;
 vec3 colourWash=mix(vec3(.81,.928,1.14),vec3(1.13,1.05,.894),smoothstep(.05,.69,value));
 vec3 glaze=result*colourWash + vec3(.022,.007,.002);
 glaze*=1.+accent*(.081*wash+.13*patina+.114*tooth);
 glaze+=accent*shade*.026*smoothstep(.08,.35,tooth);
 result=glaze;
 }
 if(metal)result=result/(vec3(1.)+max(vec3(0.),result-.68)*.66);

 colour=vec4(result,1.);
}`;

// Use depth at two scales for contact shading and a narrow ink line. The
// empty region stays transparent for Pixi and the login backdrop.
export const plateVertex = `#version 300 es
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

export const plateFragment = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 colour;
uniform sampler2D plate;
uniform sampler2D depth;
uniform float painted;
uniform float radius;
const vec2 offsets[8]=vec2[](vec2(1,0),vec2(0,1),vec2(-1,0),vec2(0,-1),
 vec2(.707,.707),vec2(.707,-.707),vec2(-.707,.707),vec2(-.707,-.707));
void main(){
 vec4 raw=texture(plate,uv);
 if(raw.a==0.){colour=vec4(0.);return;}
 vec2 pixel=1./vec2(textureSize(plate,0));
 float d=texture(depth,uv).r;
 float line=0.,occ=0.;
 for(int i=0;i<8;i++){
   vec2 dir=offsets[i]*pixel;
   float n=texture(depth,uv+dir*1.52).r;
   float gap=d-texture(depth,uv+dir*radius).r;
   line+=smoothstep(.007,.065,abs(n-d));
   occ+=smoothstep(.0012,.012,gap)*(1.-smoothstep(.023,.126,gap));
 }
 float shadow=min(.54,occ*.078);
 float ink=painted*min(.69,.138*line);
 vec3 c=raw.rgb;
 float luma=dot(c,vec3(.26,.64,.1));
 c=mix(c,vec3(luma),.053*painted);
 c=mix(c,c*vec3(.38,.33,.32),shadow);
 c=mix(c,c*.24+vec3(.03,.018,.009),ink);
 c+=vec3(.008,.003,.002)*painted;
 colour=vec4(c,1.);
}`;
