// Coordinates are attached to a lock. U runs across the fibres in metres,
// V follows the comb. Allow fine fibres to merge before they start to crawl.
export const hairShader = `
float fibreHash(float x){
  float t=fract(x*.1031);
  t*=t+33.33;
  return fract((t+t)*t)-.5;
}
float fibres(float u){
  float k=floor(u);
  return mix(fibreHash(k),fibreHash(k+1.),smoothstep(0.,1.,fract(u)));
}
float hairPigment(vec2 guide){
  float stepU=fwidth(guide.x)+.046*fwidth(guide.y);
  float bend=guide.x+.00044*sin(guide.y*81.+guide.x*103.)+.00026*sin(guide.y*43.-guide.x*212.);
  float clump=fibres(bend*116.)*(1.-smoothstep(.004,.016,stepU));
  float lock=fibres(bend*386.+1.28*clump)*(1.-smoothstep(.0012,.005,stepU));
  float fine=fibres(bend*972.+lock)*(1.-smoothstep(.00046,.0021,stepU));
  return .984+.28*clump+.46*lock+.49*fine;
}
`;
