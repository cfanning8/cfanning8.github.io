/* WebGL 2 depth peeling. This renderer uses the framebuffer's depth
   attachments, including for translucent meshes; no screen-space sorting. */
export const GEOMETRY_VERTEX=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
layout(location=3) in float ambient;
uniform vec3 center,rightDirection,upDirection,outDirection;
uniform vec2 offset,scale;
uniform float distanceToCenter,nearPlane,farPlane;
uniform int perspective;
out vec4 vertexColor;
void main(){
 vec3 q=position-center;
 float distanceToEye=distanceToCenter-dot(q,outDirection);
 float w=perspective==1?distanceToEye/distanceToCenter:1.0;
 float z=perspective==1?((farPlane+nearPlane)/(farPlane-nearPlane)*distanceToEye-2.0*farPlane*nearPlane/(farPlane-nearPlane))/distanceToCenter:2.0*(distanceToEye-nearPlane)/(farPlane-nearPlane)-1.0;
 gl_Position=vec4((dot(q,rightDirection)-offset.x*w)*scale.x,(dot(q,upDirection)-offset.y*w)*scale.y,z,w);
 vec3 light=normalize(outDirection-0.27*rightDirection+0.4*upDirection);
 float diffuse=abs(dot(normalize(normal),light));
 vertexColor=vec4(color.rgb*(ambient+(1.0-ambient)*diffuse),color.a);
}`;
export const PEEL_FRAGMENT=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec4 vertexColor;
uniform sampler2D previousDepth;
uniform int usePrevious;
out vec4 frag;
void main(){
 if(vertexColor.a<=0.0)discard;
 if(usePrevious==1){
   float d=texelFetch(previousDepth,ivec2(gl_FragCoord.xy),0).r;
   if(gl_FragCoord.z<=d+0.00000012)discard;
 }
 frag=vec4(vertexColor.rgb*vertexColor.a,vertexColor.a);
}`;
export const QUAD_VERTEX=`#version 300 es
precision highp float;
out vec2 uv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;
export const QUAD_FRAGMENT=`#version 300 es
precision highp float;
uniform sampler2D tex;
in vec2 uv;
out vec4 frag;
void main(){frag=texture(tex,uv);}`;
let singleton;
function shader(gl,type,src){const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh}
function program(gl,vs,fs){const p=gl.createProgram(),v=shader(gl,gl.VERTEX_SHADER,vs),f=shader(gl,gl.FRAGMENT_SHADER,fs);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
export class DepthRenderer {
 constructor(canvas){
  this.canvas=canvas;const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true,depth:false,stencil:false, powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 is unavailable.');this.gl=gl;
  this.geo=program(gl,GEOMETRY_VERTEX,PEEL_FRAGMENT);this.quad=program(gl,QUAD_VERTEX,QUAD_FRAGMENT);
  this.gloc={};for(const name of ['center','rightDirection','upDirection','outDirection','offset','scale','distanceToCenter','nearPlane','farPlane','perspective','previousDepth','usePrevious'])this.gloc[name]=gl.getUniformLocation(this.geo,name);
  this.qloc=gl.getUniformLocation(this.quad,'tex');this.vao=gl.createVertexArray();this.buffer=gl.createBuffer();
  gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  for(const [loc,size,off] of [[0,3,0],[1,3,3],[2,4,6],[3,1,10]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,44,off*4)}
  this.quadVao=gl.createVertexArray();gl.bindVertexArray(null);
  this.width=0;this.height=0;this.targets=[];this.lastMesh=null;
 }
 texture(w,h,internal,format,type){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,null);return t}
 target(w,h,depth){
  const gl=this.gl,fb=gl.createFramebuffer(),color=this.texture(w,h,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);let z=null;
  if(depth){z=this.texture(w,h,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,z,0)}
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete rendering framebuffer.');return {fb,color,z}
 }
 resize(w,h){
  if(w===this.width&&h===this.height)return;const gl=this.gl;
  for(const t of this.targets){gl.deleteFramebuffer(t.fb);gl.deleteTexture(t.color);if(t.z)gl.deleteTexture(t.z)}
  this.canvas.width=w;this.canvas.height=h;this.width=w;this.height=h;this.targets=[this.target(w,h,true),this.target(w,h,true),this.target(w,h,false)];gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 }
 render(mesh,camera,w,h,passes=12){
  const gl=this.gl;this.resize(w,h);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.disable(gl.CULL_FACE);gl.depthMask(true);
  const [t0,t1,acc]=this.targets;gl.bindFramebuffer(gl.FRAMEBUFFER,acc.fb);gl.disable(gl.BLEND);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);if(mesh!==this.lastMesh){gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);this.lastMesh=mesh}
  const uniform=()=>{const l=this.gloc;gl.uniform3fv(l.center,camera.center);gl.uniform3fv(l.rightDirection,camera.right);gl.uniform3fv(l.upDirection,camera.up);gl.uniform3fv(l.outDirection,camera.out);gl.uniform2fv(l.offset,camera.offset);gl.uniform2fv(l.scale,camera.scale);gl.uniform1f(l.distanceToCenter,camera.dist);gl.uniform1f(l.nearPlane,camera.near);gl.uniform1f(l.farPlane,camera.far);gl.uniform1i(l.perspective,camera.perspective?1:0);gl.uniform1i(l.previousDepth,0)};
  // The nearest fragment at each pixel is peeled on each pass. Accumulate
  // front to back using premultiplied alpha. Opaque fragments terminate
  // contributions at their pixels without depending on mesh submission order.
  gl.useProgram(this.geo);uniform();
  for(let i=0;i<passes;i++){
   const target=i%2?t1:t0,prev=i%2?t0:t1;
   gl.bindFramebuffer(gl.FRAMEBUFFER,target.fb);gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.useProgram(this.geo);gl.uniform1i(this.gloc.usePrevious,i===0?0:1);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,prev.z);gl.bindVertexArray(this.vao);gl.drawArrays(gl.TRIANGLES,0,mesh.count);
   gl.bindFramebuffer(gl.FRAMEBUFFER,acc.fb);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA,gl.ONE,gl.ONE_MINUS_DST_ALPHA,gl.ONE);
   gl.useProgram(this.quad);gl.uniform1i(this.qloc,0);gl.bindTexture(gl.TEXTURE_2D,target.color);gl.bindVertexArray(this.quadVao);gl.drawArrays(gl.TRIANGLES,0,3)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.useProgram(this.quad);gl.uniform1i(this.qloc,0);gl.bindTexture(gl.TEXTURE_2D,acc.color);gl.bindVertexArray(this.quadVao);gl.drawArrays(gl.TRIANGLES,0,3);gl.flush();
  return this.canvas
 }
}
export function renderMesh(ctx,mesh,camera,w,h,passes=12){
 try{
  if(!singleton)singleton=new DepthRenderer(document.createElement('canvas'));
  const pixelRatio=Math.min(2,globalThis.devicePixelRatio||1,1400/Math.max(w,h));const W=Math.max(1,Math.round(w*pixelRatio)),H=Math.max(1,Math.round(h*pixelRatio));
  const image=singleton.render(mesh,camera,W,H,passes);ctx.drawImage(image,0,0,w,h);return true;
 }catch(e){console.error('3D renderer:',e);return false}
}
