// Small world-space finishes shared by the installed art packs. All
// values are lighting multipliers. Keep the underlying sheets and dyes.
export const surfaceFinishes = `
vec3 dockBoards(vec2 raw,float fine,float grit) {
  float line=raw.y*4.;
  float lane=floor(line);
  float width=fract(line);
  // Every fifth stringer is offset. Adjacent runs share the same grain
  // direction, but have different board lengths and nail positions.
  float lengthUnits=2.+floor(3.*noise2(vec2(lane*13.,.37)));
  float along=(raw.x+mod(lane*3.,5.)-.5)/lengthUnits;
  float seed=noise2(vec2(lane,floor(along))*vec2(1.71,17.1));
  float joint=abs(fract(along)-.5)*lengthUnits;
  float end=.5*lengthUnits-joint;
  float edge=min(width,1.-width);
  float cut=min(end,.25*edge);
  float seam=1.-smoothstep(.001,.013,cut+.003*(grit-.5));
  float rim=1.-smoothstep(.003,.018,abs(cut-.011));
  vec2 nail=vec2(end-.062,.25*edge-.051);
  float pin=1.-smoothstep(.007,.021,length(nail));
  float fibres=sin(43.*width+3.*sin(seed*30.+raw.x*1.22));
  float tone=.84+.324*seed+fine*(.044*fibres+.14*rim-.583*seam-.565*pin);
  return vec3(tone)*mix(vec3(.94,.88,.84),vec3(.99,1.04,1.13),seed);
}

vec3 ironGlaze(float damp,float weather,float grain,float angle) {
  float film=weather*(.71+.29*damp);
  float edge=pow(1.-clamp(angle,0.,1.),3.);
  return vec3(.129,.156,.174)*film*(.153+.847*edge)*(.55+.45*grain);
}
`;
