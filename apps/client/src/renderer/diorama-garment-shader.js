// Both the portrait camera and the world renderer use the garment's own
// coordinates. A turn, a breath or a streaming rebase never moves the weave.
// x is the albedo gain, yz the tangent and bitangent normal offsets.
export const garmentShader = `
vec3 garmentRelief(int kind, vec2 uv, float pixel){
  bool links=kind==38;
  vec2 pitch=links?vec2(.018,.012):vec2(.036,.028);
  float span=pixel/min(pitch.x,pitch.y);
  float detail=1.-smoothstep(.22,.84,span);
  if(detail<.001)return vec3(.87,0.,0.);
  vec2 p=uv/pitch;
  p.x+=.5*mod(floor(p.y),2.);
  vec2 f=fract(p)-.5;
  float aa=.036+.48*min(.65,span);
  if(links){
    // Neighbouring rows tilt alternate links so the dark openings retain
    // their shape even where four links meet.
    float slope=mod(floor(p.y),2.)-.5;
    f.x+=slope*f.y*.49;
    vec2 v=f*vec2(1.16,.83);
    float d=length(v);
    float rim=d-.36;
    float link=1.-smoothstep(.072-aa,.095+aa,abs(rim));
    vec2 normal=v/max(.012,d);
    float arc=clamp(rim*10.,-1.,1.);
    float shine=dot(normal,vec2(-.37,.7))*arc;
    float shade=.423+link*(.735+.50*shine);
    return vec3(mix(.87,shade,detail),detail*link*arc*normal*.69);
  }
  // Light catches the raised lower lip, while the top sits under the
  // preceding scale. Offset every other row, preserving a dark recess.
  float seam=abs(f.x)-.466;
  float edge=f.y+.44-.95*f.x*f.x;
  float interior=smoothstep(-aa,aa,edge)*(1.-smoothstep(-aa,aa,seam));
  float bead=1.-smoothstep(.017,.068+aa,abs(edge-.076));
  float shade=.43+interior*(.482-.34*f.y+.39*bead);
  return vec3(mix(.87,shade,detail),detail*interior*vec2(.719*f.x,-.181+.42*bead));
}
`;
