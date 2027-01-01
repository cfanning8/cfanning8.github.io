import {Mesh,tube,sphere,cone,rgba,CRIMSON,SKY,WHITE,mix3,colorHeight,colorParameter,unit} from './mesh.mjs';
import {HOMOLOGY_COLORS,domainSpecs,warpedGrid,rank,surface,persistenceImage,landscape,landscapeKnots,bettiCurve} from './math-core.mjs';
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
export function plotRange(points,domain){return domain==='r2'?Math.max(3.25,Math.ceil(Math.max(0,...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)])))+.25):3.25}
const pos=(p,z=0)=>[p.x,p.y,z],planePoint=(x,y,z=0)=>[x,y,z];
const normColor=(hex,a=1)=>rgba([parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255],a);
function diagramMesh(mesh,points,domain,r){
 const corners=[[-r,-r,0],[r,-r,0],[r,r,0],[-r,r,0]];
 mesh.polygon(corners,normColor('#A49AB8',.18));
 tube(mesh,corners,.028,normColor('#303030',.40),{closed:true,cap:false,sides:28});
 const gray=normColor('#BEBEBE',.38),node=normColor('#888888',.68);
 if(domain==='z2'){
  for(let i=-3;i<=3;i++){tube(mesh,[[i,-3,.002],[i,3,.002]],.007,gray,{sides:8});tube(mesh,[[-3,i,.002],[3,i,.002]],.007,gray,{sides:8})}
  for(const p of domainSpecs.z2.grid)sphere(mesh,pos(p,.01),.038,node,{u:16,v:12});
 }else if(domain==='proper'){
  for(let j=0;j<7;j++)for(let i=0;i<7;i++){const p=warpedGrid[j*7+i];if(i<6)tube(mesh,[pos(p,.002),pos(warpedGrid[j*7+i+1],.002)],.007,gray,{sides:8});if(j<6)tube(mesh,[pos(p,.002),pos(warpedGrid[(j+1)*7+i],.002)],.007,gray,{sides:8});sphere(mesh,pos(p,.01),.038,node,{u:16,v:12})}
 }else{
  const t=r-.15;tube(mesh,[[-t,0,.002],[t,0,.002]],.007,gray,{sides:8});tube(mesh,[[0,-t,.002],[0,t,.002]],.007,gray,{sides:8});
 }
 const curve=domain==='proper'?warpedGrid.filter(p=>p.i===p.j).map(p=>pos(p)):Array.from({length:65},(_,i)=>{const t=(r-.25)*(2*i/64-1);return [t,t,0]});
 const cc=curve.map((_,i)=>colorParameter(i/(curve.length-1)));
 tube(mesh,curve,.042,cc,{sides:28});for(const [i,j,c] of [[0,1,rgba(SKY)],[curve.length-1,curve.length-2,rgba(CRIMSON)]]){
  const p=curve[i],q=curve[j],direction=unit(p.map((x,k)=>x-q[k]));cone(mesh,p,p.map((x,k)=>x+.22*direction[k]),.095,c);
 }
 const grouped=new Map();
 for(const p of points)if(p.dim!==undefined){const key=p.x+','+p.y;const group=grouped.get(key)||[];group.push(p);grouped.set(key,group)}
 for(const p of points){if(!p.m)continue;
  const color=p.dim===undefined?(p.m<0?SKY:CRIMSON):normColor(HOMOLOGY_COLORS[p.dim]).slice(0,3),h=p.m,sign=Math.sign(h);
  const group=grouped.get(p.x+','+p.y),n=group?.length||1,i=group?.indexOf(p)||0,angle=2*Math.PI*i/n;
  const glyph=n>1?{...p,x:p.x+.10*Math.cos(angle),y:p.y+.10*Math.sin(angle)}:p;
  const z=[0,h,sign*Math.min(1,Math.abs(h))].sort((a,b)=>sign*(a-b));
  const zs=[...new Set(z)],cs=zs.map(v=>rgba(mix3(WHITE,color,Math.min(Math.abs(v),1))));
  tube(mesh,zs.map(v=>pos(glyph,v)),n>1?.047:.070,cs,{sides:36});sphere(mesh,pos(glyph,h),n>1?.066:.105,rgba(color),{u:32,v:24});
 }
}
function clip(poly,fn){let result=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],sa=fn(a),sb=fn(b);if(sa>=0)result.push(a);if(sa*sb<0){const t=sa/(sa-sb);result.push(a.map((v,j)=>v+t*(b[j]-v)))}}return result}
const half=p=>clip(p,q=>q[1]-q[0]);
function windowClip(p,r){for(let i=0;i<2;i++)for(const s of [-1,1])p=clip(p,q=>r-s*q[i]);return p}
const polygonArea=p=>Math.abs(p.reduce((s,q,i)=>{const t=p[(i+1)%p.length];return s+q[0]*t[1]-q[1]*t[0]},0))*.5;
function stepCells(ps,kind,r,sigma,power,n){
 const cells=[];
 if(kind==='rank'){
  const xs=[-r,...new Set(ps.map(p=>p.b)),r].sort((a,b)=>a-b),ys=[-r,...new Set(ps.map(p=>p.d)),r].sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++){
   const poly=half([[xs[i-1],ys[j-1]],[xs[i],ys[j-1]],[xs[i],ys[j]],[xs[i-1],ys[j]]]);if(poly.length<3||polygonArea(poly)<1e-11)continue;
   cells.push({poly,z:rank(ps,avg(poly.map(q=>q[0])),avg(poly.map(q=>q[1])))});
  }
 }else{
  const B=[-r,r],P=[0,2*r],im=persistenceImage(ps,n,sigma,power,B,P),db=2*r/n,dp=2*r/n;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
   const x=B[0]+i*db,x2=x+db,y=j*dp,y2=y+dp,poly=windowClip([[x,x+y],[x2,x2+y],[x2,x2+y2],[x,x+y2]],r);
   if(poly.length>=3&&polygonArea(poly)>1e-11)cells.push({poly,z:im[j][i]});
  }
 }
 return cells;
}
function height(z,sign=1){return z<0?-Math.max(-z,.012):z>0?Math.max(z,.012):sign*.012}
function sheetAlpha(z,sign,max){let t=Math.min(1,Math.abs(z)/(max*.08||1));t=t*t*(3-2*t);const base=1-Math.sqrt(1-.85),target=sign*z>=0?.85:.85*.15;return base+t*(target-base)}
function stepMesh(mesh,cells,kind,r,max,min){
 if(max===0&&min===0)return;
 const mag=Math.max(max,-min),mixed=max>0&&min<0,sheets=kind==='image'&&mixed?[-1,1]:[null];
 for(const sign of sheets){
  const zeroSign=sign??(max>0?1:-1),part=z=>sign===null?z:sign*Math.max(sign*z,0);
  const c=(z,raw)=>colorHeight(z,mag,sign===null?.85:sheetAlpha(raw,sign,mag));
  const hs=z=>height(z,zeroSign),edges=new Map(),key=(a,b)=>[a.map(v=>v.toFixed(9)).join(','),b.map(v=>v.toFixed(9)).join(',')].sort().join('/');
  for(const cell of cells){
   const z=part(cell.z),p=cell.poly;if(z!==0||kind==='image')mesh.polygon(p.map(q=>[...q,hs(z)]),c(z,cell.z));
   for(let j=0;j<p.length;j++){const a=p[j],b=p[(j+1)%p.length];if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-10)continue;const k=key(a,b);
    if(edges.has(k))edges.get(k).other=cell.z;else edges.set(k,{a,b,raw:cell.z,other:null})
   }
  }
  for(const {a,b,raw,other} of edges.values()){
   if(other===null&&kind==='rank')continue;
   if([0,1].some(i=>[-r,r].some(x=>Math.abs(a[i]-x)<1e-8&&Math.abs(b[i]-x)<1e-8)))continue;
   if(kind==='rank'&&Math.abs(a[0]-a[1])<1e-8&&Math.abs(b[0]-b[1])<1e-8)continue;
   const x=part(raw),y=part(other??0);if(Math.abs(x-y)<1e-10)continue;
   const zs=x*y<0?[[x,raw],[0,0],[y,other??0]]:[[x,raw],[y,other??0]];
   for(let j=1;j<zs.length;j++){const [x,s]=zs[j-1],[y,t]=zs[j],hx=x===0&&sign===null?(y<0?-.012:.012):hs(x),hy=y===0&&sign===null?(x<0?-.012:.012):hs(y);if(Math.abs(hx-hy)<1e-7)continue;
    mesh.polygon([[...a,hx],[...b,hx],[...b,hy],[...a,hy]],[c(x,s),c(x,s),c(y,t),c(y,t)])
   }
  }
 }
}
function gaussianGrid(ps,r,sigma,power){
 // The reference script uses 260 samples; use at least 120 in the
 // interactive version, increasing the resolution for narrow bandwidths.
 const n=Math.min(260,Math.max(120,Math.ceil(2*r/(Math.max(.05,sigma)*.32))));
 const dx=2*r/n,rows=[];let min=0,max=0;
 for(let i=0;i<=n;i++){const row=[];for(let j=i;j<=n;j++){const x=-r+i*dx,y=-r+j*dx,z=surface(ps,x,y-x,sigma,power);row.push([x,y,z]);min=Math.min(min,z);max=Math.max(max,z)}rows.push(row)}
 return {n,rows,min,max};
}
function gaussianMesh(mesh,{n,rows,min,max}){
 if(!min&&!max)return;
 const mag=Math.max(max,-min),mixed=min<0&&max>0,parts=mixed?[-1,1]:[max>0?1:-1];
 for(let i=0;i<n;i++)for(let j=i;j<n;j++){
  const a=rows[i][j-i],d=rows[i][j+1-i],c=rows[i+1][j-i];const triangles=j===i?[[a,c,d]]:[[a,rows[i+1][j-i-1],c],[a,c,d]];
  for(const tri of triangles){
   // Match the scalar zero-contour split in the Python renderer before
   // projecting the same complete domain onto its two signed sheets.
   let pieces=[tri];if(mixed&&tri.some(p=>p[2]>0)&&tri.some(p=>p[2]<0))pieces=[clip(tri,p=>p[2]),clip(tri,p=>-p[2])].filter(p=>p.length>=3);
   for(const piece of pieces)for(const sign of parts){
    const values=piece.map(p=>mixed?sign*Math.max(sign*p[2],0):p[2]);
    const q=piece.map((p,k)=>[p[0],p[1],height(values[k],sign)]);const colors=piece.map((p,k)=>colorHeight(values[k],mag,mixed?sheetAlpha(p[2],sign,mag):.85));mesh.polygon(q,colors);
   }
  }
 }
}
function curveMesh(mesh,curves,r){
 for(const arr of curves){let start=-1;for(let i=0;i<arr.length-1;i++){
  const active=arr[i][1]!==0||arr[i+1][1]!==0;
  if(active&&start<0)start=i;
  if(start>=0&&(!active||i===arr.length-2)){
   const end=active?i+1:i,run=arr.slice(start,end+1);tube(mesh,run.map(([t,z])=>[t,t,z]),.040,run.map(([t])=>colorParameter((t+r-.25)/(2*(r-.25)))),{sides:28});start=-1;
  }
 }}
}
export function makeVPDScene(points,domain='r2',kind=null,sigma=.24,power=.2,n=20,layer='both'){
 const mesh=new Mesh(),r=plotRange(points,domain);diagramMesh(mesh,points,domain,r);const ps=points.map(p=>({b:p.x,d:p.y,m:p.m}));let min=0,max=0;
 if(kind==='rank'||kind==='image'){const cells=stepCells(ps,kind,r,sigma,power,n);for(const c of cells){min=Math.min(min,c.z);max=Math.max(max,c.z)}stepMesh(mesh,cells,kind,r,max,min)}
 if(kind==='surface'){const grid=gaussianGrid(ps,r,sigma,power);min=grid.min;max=grid.max;gaussianMesh(mesh,grid)}
 if(kind==='betti'||kind==='landscape'){
  const a=Math.max(-r,Math.min(-r+.55,...ps.map(p=>p.b))),b=Math.min(r,Math.max(r-.55,...ps.map(p=>p.d)));
  const curves=kind==='betti'?[bettiCurve(ps,a,b)]:(layer==='both'?[-1,1]:[Number(layer)]).map(k=>landscapeKnots(ps,a,b).map(t=>[t,landscape(ps,t,k)]));
  for(const arr of curves)for(const [_,z] of arr){min=Math.min(min,z);max=Math.max(max,z)}curveMesh(mesh,curves,r)
 }
 const low=Math.min(0,min,...points.map(p=>p.m)),high=Math.max(1,max,...points.map(p=>p.m)),bounds=[-r,r,-r,r,low<0?low-.2:0,high+.2];
 return {mesh:mesh.finish(),bounds,r,passes:kind==='surface'||kind==='image'?10:12,min,max,domain};
}
function tetraVolume(p){const a=p[1].map((v,i)=>v-p[0][i]),b=p[2].map((v,i)=>v-p[0][i]),c=p[3].map((v,i)=>v-p[0][i]);return Math.abs(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))}
export function makeComplexScene(vertices,simplices,time,dims=[true,true,true,true]){
 const m=new Mesh(),lo=Math.min(0,...simplices.map(s=>s.t)),hi=Math.max(1,...simplices.map(s=>s.t)),active=simplices.filter(s=>s.t<=time),covered=new Set(),key=xs=>[...xs].sort((a,b)=>a-b).join(',');
 const color=(t,a)=>rgba(mix3(SKY,CRIMSON,(t-lo)/(hi-lo||1)),a);
 if(dims[3])for(const s of active.filter(x=>x.v.length===4)){
  const p=s.v.map(i=>vertices[i]);if(tetraVolume(p)<1e-10)continue;
  for(let j=0;j<4;j++){const v=s.v.filter((_,i)=>i!==j);covered.add(key(v));m.polygon(v.map(i=>vertices[i]),color(s.t,.10),.72)}
 }
 if(dims[2])for(const s of active.filter(x=>x.v.length===3)){if(!covered.has(key(s.v)))m.polygon(s.v.map(i=>vertices[i]),color(s.t,.20),.72)}
 if(dims[1])for(const s of active.filter(x=>x.v.length===2))tube(m,s.v.map(i=>vertices[i]),.026,color(s.t,.58),{sides:32,ambient:.58});
 if(dims[0])for(const s of active.filter(x=>x.v.length===1))sphere(m,vertices[s.v[0]],.095,color(s.t,.78),{u:36,v:28,ambient:.58});
 const min=[0,1,2].map(i=>Math.min(0,...vertices.map(v=>v[i]))),max=[0,1,2].map(i=>Math.max(0,...vertices.map(v=>v[i]))),span=Math.max(.5,...max.map((x,i)=>x-min[i]));
 const bounds=min.flatMap((x,i)=>[(x+max[i])/2-span*.60,(x+max[i])/2+span*.60]);return {mesh:m.finish(),bounds,passes:Math.min(24,Math.max(12,active.filter(s=>s.v.length>=3).length+8))};
}
