// All high-frequency terms are gated by the local pixel footprint. Albedo
// stays in the same display space as the original material sheets.
export const surfaceLight = `
uniform sampler2D planar;
uniform vec3 optics; // water elevation, draw mode (off/read/write), exposure
vec3 reflectedDetail(vec3 base,vec2 warp){
  if(optics.y!=1.||abs(p.y-optics.x)>.093)return base;
  vec2 uv=gl_FragCoord.xy*vec2(lens.x/lens.y,1.)/lens.w+warp;
  vec4 hit=textureLod(planar,uv,0.);
  vec2 edge=min(uv,1.-uv);
  return base*(1.-hit.a*smoothstep(0.,.04,min(edge.x,edge.y)))+
    hit.rgb*smoothstep(0.,.04,min(edge.x,edge.y));
}
// GGX normal distribution with Schlick Fresnel and Smith visibility.
vec3 glint(vec3 n,vec3 v,vec3 l,vec3 f,float rough){
  vec3 h=normalize(v+l);
  float nl=max(0.,dot(n,l)), nv=max(.035,dot(n,v)), nh=max(0.,dot(n,h));
  float a=rough*rough, a2=a*a, den=nh*nh*(a2-1.)+1.;
  float k=(1.+rough)*(1.+rough)*.125;
  float d=a2/(3.14159*den*den+.00001);
  vec3 fresnel=mix(f,vec3(1.),pow(clamp(1.-dot(h,v),0.,1.),5.));
  return fresnel*min(5.,d*nl/(4.*mix(nv,1.,k)*mix(nl,1.,k)));
}
float shafts(vec3 v,float distanceToSurface){
  // March only the visible interval towards the eye. Shadow comparisons
  // distinguish foliage gaps, slits and solid roofs even from indoors.
  if(shadows==0||economy!=0||night>.86||distanceToSurface<1.6||optics.y==2.)return 0.;
  float facing=max(0.,dot(v,sun));
  float span=min(14.,distanceToSurface);
  vec3 stepRay=projectSun(v*span/6.)*.5;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  vec3 at=projectSun(eye)*.5+.5+stepRay*jitter;
  float lit=0.;
  for(int j=0;j<6;j++){
    if(all(lessThan(abs(at.xy-.5),vec2(.498))))lit+=textureLod(shadowMap,at,0.);
    at+=stepRay;
  }
  return (lit/6.)*span*(.0011+.0105*facing*facing+.003*climate.z)*(1.-night);
}
`;
