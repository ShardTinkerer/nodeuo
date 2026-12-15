// One static vertex stream. Draw on orbit/zoom/light changes only.
const vertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 base;
layout(location=2) in vec3 material;
uniform vec4 view;
uniform float night;
out vec3 colour;
out float mist;
out vec3 pos;
out float water;
void main(){
 float a=view.x, b=view.y;
 vec3 eye=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b));
 vec3 right=vec3(cos(a),0.,-sin(a));
 vec3 up=cross(eye,right);
 vec3 p=position-vec3(0.,-.5,0.);
 float d=61.-dot(p,eye);
 gl_Position=vec4(view.z*vec2(dot(p,right)/view.w,dot(p,up)),1.01*d-2.01,d);
 // Leave the near edge of a perspective projection clear of the controls.
 gl_Position.y+=.16*d*min(1.,view.w);
 vec3 day=base*material.x*vec3(1.09,1.015,.97);
 float t=material.y*max(0.,1.-max(0.,p.y-2.)*.35);
 vec3 moon=base*(vec3(.27,.40,.65)*material.x+t*vec3(1.75,1.05,.41));
 colour=mix(day,moon,night);
 if(material.z>0.5 && material.z<1.5)colour=base*(1.+.23*night);
 water=step(1.5,material.z);
 pos=position;
 mist=smoothstep(64.,91.,d)*.6;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 colour;
in float mist;
in float water;
in vec3 pos;
uniform float night;
out vec4 outColor;
void main(){
 vec3 c=colour;
 if(water>.5){
   float sea=sin(3.1*pos.x+sin(pos.z*5.))+sin(7.*pos.z-.7*pos.x);
   c+=vec3(.13,.21,.23)*smoothstep(1.52,1.92,sea);
 }
 c=mix(c,mix(vec3(.60,.78,.81),vec3(.07,.12,.25),night),mist);
 outColor=vec4(c,1.);
}`;
export function mountMesh(canvas, data) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });
  if (!gl) throw Error('WebGL 2 unavailable. Close the preview to continue playing.');
  const program = gl.createProgram(),
    buffer = gl.createBuffer();
  const release = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  try {
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertexSource],
      [gl.FRAGMENT_SHADER, fragmentSource],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, 12 * i);
    }
    const camera = gl.getUniformLocation(program, 'view'),
      night = gl.getUniformLocation(program, 'night');
    function render(yaw, pitch, zoom, dark) {
      const ratio = Math.min(
        1.6,
        window.devicePixelRatio || 1,
        2000 / Math.max(canvas.clientWidth, canvas.clientHeight, 1),
      );
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
        h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(camera, yaw, pitch, zoom * 2.13 * Math.min(1, w / h), w / h);
      gl.uniform1f(night, dark ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 9);
    }
    return { render, release };
  } catch (e) {
    release();
    throw e;
  }
}
