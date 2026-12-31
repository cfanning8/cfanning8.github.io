/* Geometric primitives for the browser version of the supplied VTK scenes.
   Dimensions and RGBA values follow virtual_persistence_diagrams.py and
   simplicial_complexes.py. Coordinates are never flattened to screen space. */
export const CRIMSON=[220/255,20/255,60/255];
export const SKY=[135/255,206/255,235/255];
export const WHITE=[1,1,1];
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot3=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=a=>{const n=Math.hypot(...a);return n>1e-12?mul(a,1/n):[0,0,1]};
export const mix3=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*Math.max(0,Math.min(1,t)));
export const rgba=(c,a=1)=>[...c.slice(0,3),a];
export const colorHeight=(z,max,alpha=1)=>rgba(mix3(WHITE,z<0?SKY:CRIMSON,Math.abs(z)/(max||1)),alpha);
export const colorParameter=t=>rgba(mix3(SKY,CRIMSON,t));
export class Mesh {
 constructor(){this.data=[];this.transparent=0;}
 vertex(p,n,c,ambient=1){this.data.push(...p,...n,...c,ambient)}
 triangle(a,b,c,ca,cb=ca,cc=ca,ambient=1,ns=null){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,norm=Math.hypot(nx,ny,nz);if(norm<1e-12)return;const n=ns?null:[nx/norm,ny/norm,nz/norm];
  if(Math.min(ca[3],cb[3],cc[3])<.999)this.transparent++;
  this.vertex(a,ns?.[0]||n,ca,ambient);this.vertex(b,ns?.[1]||n,cb,ambient);this.vertex(c,ns?.[2]||n,cc,ambient)
 }
 polygon(points,colors,ambient=1){const cs=typeof colors[0]==='number'?points.map(()=>colors):colors;for(let i=1;i<points.length-1;i++)this.triangle(points[0],points[i],points[i+1],cs[0],cs[i],cs[i+1],ambient)}
 finish(){const data=new Float32Array(this.data);return {data,count:data.length/11,transparent:this.transparent}}
}
function ring(tangent,n=36){
 const seed=Math.abs(tangent[2])>.92?[1,0,0]:[0,0,1],u=unit(cross(tangent,seed)),v=unit(cross(tangent,u));
 return Array.from({length:n},(_,j)=>add(mul(u,Math.cos(j*2*Math.PI/n)),mul(v,Math.sin(j*2*Math.PI/n))));
}
export function tube(mesh,pts,r,colors,{sides=28,ambient=1,closed=false,cap=true}={}){
 let points=[],cs=[];const single=typeof colors[0]==='number';
 for(let i=0;i<pts.length;i++){if(i&&Math.hypot(...sub(pts[i],pts[i-1]))<1e-10)continue;points.push(pts[i]);cs.push(single?colors:colors[i])}
 if(points.length<2)return;
 if(closed&&Math.hypot(...sub(points[0],points.at(-1)))<1e-10){points.pop();cs.pop()}
 const N=points.length,dirs=[],rings=[];let priorU=null;
 for(let i=0;i<N;i++){
  const a=points[closed?(i+N-1)%N:Math.max(0,i-1)],b=points[closed?(i+1)%N:Math.min(N-1,i+1)],t=unit(sub(b,a));
  let u=priorU?sub(priorU,mul(t,dot3(priorU,t))):null;if(!u||Math.hypot(...u)<1e-5)u=ring(t,4)[0];u=unit(u);priorU=u;const v=unit(cross(t,u));
  const ns=Array.from({length:sides},(_,j)=>add(mul(u,Math.cos(2*Math.PI*j/sides)),mul(v,Math.sin(2*Math.PI*j/sides))));
  dirs.push(ns);rings.push(ns.map(n=>add(points[i],mul(n,r))));
 }
 for(let i=0;i<(closed?N:N-1);i++){const k=(i+1)%N;for(let j=0;j<sides;j++){const l=(j+1)%sides,a=rings[i][j],b=rings[i][l],c=rings[k][l],d=rings[k][j];mesh.triangle(a,b,c,cs[i],cs[i],cs[k],ambient,[dirs[i][j],dirs[i][l],dirs[k][l]]);mesh.triangle(a,c,d,cs[i],cs[k],cs[k],ambient,[dirs[i][j],dirs[k][l],dirs[k][j]])}}
 if(!closed&&cap){mesh.polygon([...rings[0]].reverse(),cs[0],ambient);mesh.polygon(rings[N-1],cs[N-1],ambient)}
}
export function sphere(mesh,center,r,col,{u=32,v=24,ambient=1}={}){
 let grid=[],ns=[];
 for(let i=0;i<=v;i++){const ph=Math.PI*i/v;for(let j=0;j<u;j++){const th=2*Math.PI*j/u,n=[Math.sin(ph)*Math.cos(th),Math.sin(ph)*Math.sin(th),Math.cos(ph)];ns.push(n);grid.push(add(center,mul(n,r)))}}
 for(let i=0;i<v;i++)for(let j=0;j<u;j++){const a=i*u+j,b=i*u+(j+1)%u,c=(i+1)*u+(j+1)%u,d=(i+1)*u+j;
  mesh.triangle(grid[a],grid[d],grid[c],col,col,col,ambient,[ns[a],ns[d],ns[c]]);mesh.triangle(grid[a],grid[c],grid[b],col,col,col,ambient,[ns[a],ns[c],ns[b]]);
 }
}
export function cone(mesh,base,tip,r,col,sides=36){
 const ns=ring(unit(sub(tip,base)),sides),v=ns.map(n=>add(base,mul(n,r)));
 for(let j=0;j<sides;j++)mesh.triangle(v[j],v[(j+1)%sides],tip,col);
 mesh.polygon([...v].reverse(),col);
}
export function makeCamera(w,h,cam,bounds,{perspective=true,pad=45,fitPoints=null}={}){
 const [a,b,c,d,e,f]=bounds,center=[(a+b)/2,(c+d)/2,(e+f)/2],span=Math.max(b-a,d-c,f-e,.1);
 const az=cam.az,el=cam.el,ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(el),se=Math.sin(el);
 const right=[-sa,ca,0],up=[-ca*se,-sa*se,ce],out=[ca*ce,sa*ce,se],dist=span*4.2;
 const raw=p=>{const q=sub(p,center),dep=dot3(q,out),distance=dist-dep,k=perspective?dist/distance:1;return [dot3(q,right)*k,dot3(q,up)*k,dep]};
 const corners=fitPoints?.length>1?fitPoints:[a,b].flatMap(x=>[c,d].flatMap(y=>[e,f].map(z=>[x,y,z])));
 const r=corners.map(raw),xs=r.map(p=>p[0]),ys=r.map(p=>p[1]);const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const s=Math.max(.01,Math.min((w-2*pad)/(maxX-minX||1),(h-2*pad)/(maxY-minY||1)))*cam.zoom;
 const offset=[(minX+maxX)/2,(minY+maxY)/2],near=dist-2*span,far=dist+2*span;
 const project=p=>{const q=raw(p);return [w/2+(q[0]-offset[0])*s,h/2-(q[1]-offset[1])*s,q[2]]};
 return {center,right,up,out,dist,near,far,offset,scale:[2*s/w,2*s/h],perspective,project,pixelScale:s};
}
