import {POS,NEG,domainSpecs,warpedGrid,rank,surface,persistenceImage,bettiCurve,landscape,landscapeKnots} from "./math-core.mjs";
const FONT='Georgia, "Times New Roman", serif', INK='#333333', GRID='#bebebe';
const white='#ffffff', BLUE=[135,206,235], RED=[220,20,60];
const rgb=(rgb,alpha=1)=>'rgba('+rgb.map(Math.round).join(',')+','+alpha+')';
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*Math.max(0,Math.min(1,t)));
const gradient=t=>rgb(mix(BLUE,RED,t));
const heightColor=(h,max,alpha=1)=>rgb(mix([255,255,255],h<0?BLUE:RED,Math.abs(h)/(max||1)),alpha);
const dcols=['#4785b3','#dc143c','#8b62af','#3e917d'];
const DEFAULT_AZ=-58*Math.PI/180,DEFAULT_EL=24*Math.PI/180;
export function resizeCanvas(canvas){
 const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height),d=Math.min(globalThis.devicePixelRatio||1,2);
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 const ctx=canvas.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle=white;ctx.fillRect(0,0,w,h);
 return {ctx,w,h};
}
export function createOrbit(canvas,draw,{az=DEFAULT_AZ,el=DEFAULT_EL,zoom=1}={}){
 const defaults={az,el,zoom},cam={...defaults};let start=null,frame=0;const render=()=>{if(canvas.getBoundingClientRect().width>10)draw(cam)};
 function queue(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;render()})}
 const reset=()=>{Object.assign(cam,defaults);render()};
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;canvas.focus({preventScroll:true});start={x:e.clientX,y:e.clientY,az:cam.az,el:cam.el};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing'});
 canvas.addEventListener('pointermove',e=>{if(!start)return;cam.az=start.az+(e.clientX-start.x)*.009;cam.el=Math.max(-1.35,Math.min(1.35,start.el-(e.clientY-start.y)*.009));queue()});
 const end=()=>{start=null;canvas.style.cursor='grab'};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 canvas.addEventListener('wheel',e=>{if(!e.ctrlKey&&!canvas.matches(':focus'))return;e.preventDefault();cam.zoom=Math.max(.55,Math.min(2.2,cam.zoom*Math.exp(-e.deltaY*.001)));queue()},{passive:false});
 canvas.addEventListener('keydown',e=>{const step=.14;switch(e.key){case'ArrowLeft':cam.az-=step;break;case'ArrowRight':cam.az+=step;break;case'ArrowUp':cam.el=Math.min(1.35,cam.el+step);break;case'ArrowDown':cam.el=Math.max(-1.35,cam.el-step);break;case'+':case'=':cam.zoom=Math.min(2.2,cam.zoom*1.1);break;case'-':cam.zoom=Math.max(.55,cam.zoom/1.1);break;case'Home':reset();break;default:return}e.preventDefault();render()});
 canvas.style.cursor='grab';new ResizeObserver(render).observe(canvas);window.addEventListener('labchange',render);return {cam,render,reset}
}
export function exportCanvas(canvas,name){const a=document.createElement('a');a.download=name+'.png';a.href=canvas.toDataURL('image/png');a.click()}

const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
function projection(w,h,cam,bounds,perspective=true,pad=48,fitPoints=null){
 const [a,b,c,d,e,f]=bounds,center=[(a+b)/2,(c+d)/2,(e+f)/2],span=Math.max(b-a,d-c,f-e,.1);
 const az=cam.az,el=cam.el,ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(el),se=Math.sin(el),dist=span*3.8;
 function raw([X,Y,Z]){
  const x=X-center[0],y=Y-center[1],z=Z-center[2];
  const depth=x*ca*ce+y*sa*ce+z*se;
  const factor=perspective?dist/Math.max(dist*.4,dist-depth):1;
  return [(-sa*x+ca*y)*factor,(-ca*se*x-sa*se*y+ce*z)*factor,depth,factor];
 }
 const corners=fitPoints?.length>1?fitPoints.map(raw):[a,b].flatMap(x=>[c,d].flatMap(y=>[e,f].map(z=>raw([x,y,z]))));
 const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const s=Math.max(.1,Math.min((w-2*pad)/(maxX-minX||1),(h-2*pad)/(maxY-minY||1)))*cam.zoom;
 const X0=(minX+maxX)/2,Y0=(minY+maxY)/2;
 function P(p){const v=raw(p);return [w/2+(v[0]-X0)*s,h/2-(v[1]-Y0)*s,v[2],s*v[3]]}
 return P;
}
function line(ctx,points,color,width=1,dash=[]){if(points.length<2)return;ctx.beginPath();ctx.setLineDash(dash);ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))ctx.lineTo(p[0],p[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();ctx.setLineDash([])}
function poly(ctx,points,fill,stroke=null,width=.8){if(points.length<3)return;ctx.beginPath();ctx.moveTo(...points[0].slice(0,2));for(const p of points.slice(1))ctx.lineTo(...p.slice(0,2));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function dot(ctx,p,r,fill,stroke=null){ctx.beginPath();ctx.arc(p[0],p[1],Math.max(.4,r),0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.8;ctx.stroke()}}
function text(ctx,t,p,color=INK,size=13,align='center'){ctx.font=size+'px '+FONT;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(t,p[0],p[1])}
function gradientLine(ctx,a,b,c1,c2,width){if(Math.hypot(b[0]-a[0],b[1]-a[1])<.001)return;const g=ctx.createLinearGradient(a[0],a[1],b[0],b[1]);g.addColorStop(0,c1);g.addColorStop(1,c2);line(ctx,[a,b],g,width)}
function arrow(ctx,a,b,color,width){let dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<.01)return;dx/=len;dy/=len;const l=width*3.6;poly(ctx,[b,[b[0]-l*dx+width*1.25*dy,b[1]-l*dy-width*1.25*dx],[b[0]-l*dx-width*1.25*dy,b[1]-l*dy+width*1.25*dx]],color)}
const rangeFor=points=>Math.max(3.25,Math.ceil(Math.max(0,...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)])))+.25);
function xyBounds(r,points,values=[]){
 const nums=[0,1,...points.map(p=>p.m),...values];const lo=Math.min(...nums),hi=Math.max(...nums);
 return [-r,r,-r,r,lo<0?lo-.2:0,hi+.2];
}
function ticks(r){const step=Math.max(1,Math.ceil(r/4));let a=[];for(let i=-Math.floor(r/step)*step;i<=r;i+=step)a.push(i);return a}
function axes(ctx,P,r,bounds,cam,{ticks:show=true,domain='r2',zlabel='Multiplicity'}={}){
 const z=bounds[4],zh=bounds[5],xSide=Math.cos(cam.az)>=0?r:-r,ySide=Math.sin(cam.az)>=0?r:-r;
 const xa=P([-r,ySide,z]),xb=P([r,ySide,z]),ya=P([xSide,-r,z]),yb=P([xSide,r,z]);
 const zX=xSide,zY=-ySide,za=P([zX,zY,z]),zb=P([zX,zY,zh]);
 line(ctx,[xa,xb],INK,.85);line(ctx,[ya,yb],INK,.85);line(ctx,[za,zb],INK,.85);
 if(!show)return;
 const pad=12;
 for(const t of ticks(r)){const a=P([t,ySide,z]),b=P([xSide,t,z]);line(ctx,[a,[a[0],a[1]+4]],INK,.8);text(ctx,String(t),[a[0],a[1]+pad],INK,11);line(ctx,[b,[b[0]+4,b[1]+2]],INK,.8);text(ctx,String(t),[b[0]+12,b[1]+pad*.6],INK,11)}
 let zs=Math.max(1,Math.ceil((zh-z)/7));
 for(let t=Math.ceil(z/zs)*zs;t<=zh;t+=zs){let p=P([zX,zY,t]);line(ctx,[p,[p[0]+5,p[1]]],INK,.8);text(ctx,String(t),[p[0]+9,p[1]],INK,11,'left')}
 const xmid=P([0,ySide,z]),ymid=P([xSide,0,z]),zmid=P([zX,zY,(z+zh)/2]);
 text(ctx,domain==='circle'?'Real':domain==='proper'?'x':'Birth',[xmid[0],xmid[1]+27],INK,14);
 text(ctx,domain==='circle'?'Imaginary':domain==='proper'?'y':'Death',[ymid[0]+28,ymid[1]+19],INK,14);
 ctx.save();ctx.translate(zmid[0]+30,zmid[1]);ctx.rotate(-Math.PI/2);text(ctx,zlabel,[0,0],INK,14);ctx.restore();
}
function plane(ctx,P,r,domain){
 const points=[[-r,-r,0],[r,-r,0],[r,r,0],[-r,r,0]].map(P);
 poly(ctx,points,'rgba(164,154,184,.13)','rgba(48,48,48,.32)',.8);
 if(domain==='z2'){for(const t of ticks(r)){line(ctx,[P([t,-r,0]),P([t,r,0])],'#bebebe70',.65);line(ctx,[P([-r,t,0]),P([r,t,0])],'#bebebe70',.65)}for(const p of domainSpecs.z2.grid)dot(ctx,P([p.x,p.y,0]),1.8,'#888888aa')}
 else if(domain==='proper'){for(let i=0;i<7;i++)for(let j=0;j<7;j++){const p=warpedGrid[j*7+i];if(i<6){let q=warpedGrid[j*7+i+1];line(ctx,[P([p.x,p.y,0]),P([q.x,q.y,0])],'#bebebe70',.65)}if(j<6){let q=warpedGrid[(j+1)*7+i];line(ctx,[P([p.x,p.y,0]),P([q.x,q.y,0])],'#bebebe70',.65)}dot(ctx,P([p.x,p.y,0]),1.9,'#888888aa')}}
 else{line(ctx,[P([-r,0,0]),P([r,0,0])],'#bebebe55',.65);line(ctx,[P([0,-r,0]),P([0,r,0])],'#bebebe55',.65)}
 let arr=domain==='circle'?Array.from({length:120},(_,i)=>[Math.cos(2*Math.PI*i/119),Math.sin(2*Math.PI*i/119),0]):domain==='proper'?warpedGrid.filter(p=>p.i===p.j).map(p=>[p.x,p.y,0]):Array.from({length:64},(_,i)=>{let t=(r-.25)*(2*i/63-1);return [t,t,0]});
 const n=arr.length;
 for(let i=1;i<n;i++){let t=(i-.5)/(n-1);if(domain==='circle')t=1-Math.abs(2*t-1);let a=P(arr[i-1]),b=P(arr[i]);line(ctx,[a,b],gradient(t),Math.max(1.7,.084*(a[3]+b[3])/2))}
 if(domain!=='circle'){const a=P(arr[0]),b=P(arr[1]),z=P(arr[n-1]),y=P(arr[n-2]);arrow(ctx,b,a,NEG,2.1);arrow(ctx,y,z,POS,2.1)}
}
function pins(ctx,P,points,sign,labels=false){
 const ordered=points.filter(p=>Math.sign(p.m)===sign).map(p=>({...p,depth:P([p.x,p.y,p.m/2])[2]})).sort((a,b)=>a.depth-b.depth);
 for(const p of ordered){const a=P([p.x,p.y,0]),b=P([p.x,p.y,p.m]),m=P([p.x,p.y,sign*Math.min(1,Math.abs(p.m))]);const color=sign>0?POS:NEG,width=Math.max(2,.14*(a[3]+b[3])/2);
  gradientLine(ctx,a,m,'#fff',color,width);if(Math.abs(p.m)>1)line(ctx,[m,b],color,width);
  dot(ctx,b,Math.max(2.5,.105*b[3]),color);if(labels)text(ctx,(sign>0?'+':'')+p.m,[b[0]+7,b[1]-7],INK,11,'left')
 }
}
export function drawDiagram(canvas,cam,points,domain='r2',options={}){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;const r=domain==='r2'?rangeFor(points):3.25,bounds=xyBounds(r,points),P=projection(w,h,cam,bounds,true,Math.min(44,w*.1));
 axes(ctx,P,r,bounds,cam,{ticks:options.ticks!==false,domain});
 pins(ctx,P,points,-1,options.pointLabels===true);plane(ctx,P,r,domain);pins(ctx,P,points,1,options.pointLabels===true);
 if(!points.length)text(ctx,'Zero diagram',[w/2,20],'#777777',12)
}
function clipHalf(poly){const out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],a=p[1]-p[0],b=q[1]-q[0];if(a>=0)out.push(p);if(a*b<0){let t=a/(a-b);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])}}return out}
function clipWindow(poly,r){for(let coord of [0,1])for(let sign of [-1,1]){const out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],a=r-sign*p[coord],b=r-sign*q[coord];if(a>=0)out.push(p);if(a*b<0){const t=a/(a-b);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])}}poly=out}return poly}
function cellsFor(ps,kind,r,sigma,power,n){
 let cells=[],curves=[],max=0;const verts=poly=>poly.map(p=>[p[0],p[1]]);
 if(kind==='rank'){
  const xs=[-r,...new Set(ps.map(p=>p.b)),r].sort((a,b)=>a-b),ys=[-r,...new Set(ps.map(p=>p.d)),r].sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++){let p=clipHalf([[xs[i-1],ys[j-1]],[xs[i],ys[j-1]],[xs[i],ys[j]],[xs[i-1],ys[j]]]);if(p.length<3)continue;const z=rank(ps,avg(p.map(q=>q[0])),avg(p.map(q=>q[1])));if(Number.isFinite(z))cells.push({p,z});}
 }else if(kind==='image'){
  const birth=[-r+.25,r-.25],persist=[0,2*(r-.25)],im=persistenceImage(ps,n,sigma,power,birth,persist),db=(birth[1]-birth[0])/n,dp=persist[1]/n;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){const x=birth[0]+i*db, x2=x+db,y=j*dp,y2=y+dp;const p=clipWindow([[x,x+y],[x2,x2+y],[x2,x2+y2],[x,x+y2]],r);if(p.length>=3)cells.push({p,z:im[j][i]})}
 }else if(kind==='surface'){
  const k=68,dx=2*r/k,grid=[];
  for(let i=0;i<=k;i++)for(let j=i;j<=k;j++)grid.push([i,j,-r+i*dx,-r+j*dx]);
  for(let i=0;i<k;i++)for(let j=i;j<k;j++){const p=clipHalf([[-r+i*dx,-r+j*dx],[-r+(i+1)*dx,-r+j*dx],[-r+(i+1)*dx,-r+(j+1)*dx],[-r+i*dx,-r+(j+1)*dx]]);if(p.length<3)continue;const points=p.map(([x,y])=>[x,y,surface(ps,x,y-x,sigma,power)]);let z=avg(points.map(v=>v[2]));cells.push({p,points,z});}
 }
 max=Math.max(0,...cells.flatMap(c=>c.points?c.points.map(p=>Math.abs(p[2])):[Math.abs(c.z)]));return {cells,max};
}
let cachedKey='',cachedCells;
function cellMesh(ps,kind,r,sigma,power,n){const key=JSON.stringify([ps,kind,r,sigma,power,n]);if(cachedKey!==key){cachedKey=key;cachedCells=cellsFor(ps,kind,r,sigma,power,n)}return cachedCells}
function drawSurfaceCells(ctx,P,cells,max,kind){
 const polys=[],edgeMap=new Map();const edgeKey=(a,b)=>[a.map(v=>v.toFixed(9)).join(','),b.map(v=>v.toFixed(9)).join(',')].sort().join('/');
 for(const cell of cells){let xyz=cell.points||cell.p.map(p=>[...p,cell.z]);let vs=xyz.map(P);if(kind==='surface'&&Math.abs(cell.z)<max*1e-5)continue;
  if(kind==='surface'||cell.z!==0)polys.push({v:vs,z:cell.z,depth:avg(vs.map(p=>p[2])),surface:true});
  if(kind!=='surface')for(let i=0;i<cell.p.length;i++){let a=cell.p[i],b=cell.p[(i+1)%cell.p.length],key=edgeKey(a,b);const previous=edgeMap.get(key);if(previous){previous.other=cell.z}else edgeMap.set(key,{a,b,z:cell.z,other:0})}
 }
 for(const e of edgeMap.values()){if(Math.abs(e.z-e.other)<1e-10)continue;const stops=e.z*e.other<0?[e.z,0,e.other]:[e.z,e.other];for(let i=1;i<stops.length;i++){const a=stops[i-1],b=stops[i],v=[P([...e.a,a]),P([...e.b,a]),P([...e.b,b]),P([...e.a,b])];const z=(a+b)/2;polys.push({v,z,depth:avg(v.map(p=>p[2])),surface:false,low:a,high:b})}}
 polys.sort((a,b)=>a.depth-b.depth);
 for(const f of polys){const col=heightColor(f.z,max,kind==='surface'?.92:.85);if(f.surface)poly(ctx,f.v,col,kind==='surface'?col:null,.55);else{const a=f.v[0],b=f.v[3];let g=heightColor(f.z,max,.78);if(Math.hypot(a[0]-b[0],a[1]-b[1])>.01){g=ctx.createLinearGradient(a[0],a[1],b[0],b[1]);g.addColorStop(0,heightColor(f.low,max,.85));g.addColorStop(1,heightColor(f.high,max,.85))}poly(ctx,f.v,g)}}
}
export function drawVector(canvas,cam,points,domain,kind,sigma,power,n,layer){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return 0;
 const r=domain==='r2'?rangeFor(points):3.25,ps=points.map(p=>({b:p.x,d:p.y,m:p.m})),isCurve=kind==='betti'||kind==='landscape';
 let curves=[],cells=[],max=0,vals=[];
 if(isCurve){const a=-r+.3,b=r-.3;
  curves=kind==='betti'?[bettiCurve(ps,a,b)]:(layer==='both'?[-1,1]:[Number(layer)]).map(k=>landscapeKnots(ps,a,b).map(t=>[t,landscape(ps,t,k)]));vals=curves.flatMap(arr=>arr.map(p=>p[1]));max=Math.max(0,...vals.map(Math.abs));
 }else{({cells,max}=cellMesh(ps,kind,r,sigma,power,n));vals=cells.flatMap(c=>c.points?c.points.map(p=>p[2]):[c.z])}
 const bounds=xyBounds(r,points,vals),P=projection(w,h,cam,bounds,true,Math.min(46,w*.1));axes(ctx,P,r,bounds,cam,{domain,zlabel:'Value'});
 pins(ctx,P,points,-1);plane(ctx,P,r,domain);
 if(isCurve){for(const curve of curves){for(let i=1;i<curve.length;i++){const a=curve[i-1],b=curve[i];if(!a[1]&&!b[1])continue;const u=P([a[0],a[0],a[1]]),v=P([b[0],b[0],b[1]]);gradientLine(ctx,u,v,gradient((a[0]+r)/(2*r)),gradient((b[0]+r)/(2*r)),Math.max(1.7,.08*(u[3]+v[3])/2))}}}
 else drawSurfaceCells(ctx,P,cells,max,kind);
 pins(ctx,P,points,1);return max;
}
function simplexColor(t,lo,hi){return mix(BLUE,RED,(t-lo)/(hi-lo||1))}
export function drawComplex(canvas,cam,vertices,simplices,time,dims=[true,true,true,true],labels=false){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;
 if(!vertices.length){text(ctx,'Empty complex',[w/2,h/2]);return}
 let min=[0,1,2].map(i=>Math.min(...vertices.map(v=>v[i]))),max=[0,1,2].map(i=>Math.max(...vertices.map(v=>v[i])));const span=Math.max(...max.map((v,i)=>v-min[i]),.5);
 const bounds=min.flatMap((v,i)=>[(v+max[i])/2-span*.62,(v+max[i])/2+span*.62]);
 const P=projection(w,h,cam,bounds,false,Math.min(44,w*.12),vertices),lo=Math.min(0,...simplices.map(s=>s.t)),hi=Math.max(1,...simplices.map(s=>s.t));
 const draw=[];
 for(const s of simplices){if(s.t>time||!dims[s.v.length-1])continue;const dim=s.v.length-1,pts=s.v.map(i=>P(vertices[i])),color=simplexColor(s.t,lo,hi);const depth=avg(pts.map(p=>p[2]));
  if(dim===3){for(let j=0;j<4;j++){const face=pts.filter((_,i)=>i!==j);draw.push({dim:2,pts:face,color,alpha:.10,depth:avg(face.map(p=>p[2]))})}}
  else draw.push({dim,pts,color,alpha:[.78,.58,.20][dim],depth,label:s.v[0]});
 }
 draw.sort((a,b)=>a.depth-b.depth);
 for(const o of draw){const pts=o.pts,scale=avg(pts.map(p=>p[3]));if(o.dim===2)poly(ctx,pts,rgb(o.color,o.alpha));else if(o.dim===1)line(ctx,pts,rgb(o.color,o.alpha),Math.max(2,scale*.052));else{const p=pts[0],radius=Math.max(4,.095*scale);const g=ctx.createRadialGradient(p[0]-radius*.28,p[1]-radius*.33,radius*.08,p[0],p[1],radius);g.addColorStop(0,rgb(mix(o.color,[255,255,255],.40),o.alpha));g.addColorStop(1,rgb(o.color.map(c=>c*.62),o.alpha));dot(ctx,p,radius,g);if(labels)text(ctx,o.label,[p[0]+radius+7,p[1]-radius],INK,12,'left')}}
 if(!draw.length)text(ctx,'Empty complex',[w/2,h/2],'#777777');
}
export function drawBarcode(canvas,bars,time,maxT,dimVisible=[true,true,true,true]){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;const shown=bars.filter(b=>dimVisible[b.dim]),left=37,right=17,top=18,bottom=35,iw=w-left-right,ih=h-top-bottom,T=Math.max(1,maxT),X=t=>left+t/(T+.32)*iw;
 for(let t=0;t<=T;t+=Math.max(1,Math.ceil(T/7))){line(ctx,[[X(t),top],[X(t),h-bottom]],'#e3e6ea',.7);text(ctx,t,[X(t),h-bottom+13],INK,11)}
 line(ctx,[[X(time),top],[X(time),h-bottom]],'#98a5b3',1,[4,4]);
 const step=Math.min(23,ih/Math.max(1,shown.length));for(let i=0;i<shown.length;i++){const b=shown[i],y=top+step*(i+.5),end=X(Number.isFinite(b.death)?b.death:T+.21),c=dcols[b.dim];text(ctx,'H'+b.dim,[left-8,y],INK,11,'right');line(ctx,[[X(b.birth),y],[end,y]],c,Math.min(3,Math.max(.75,step*.36)));dot(ctx,[X(b.birth),y],Math.min(2.5,step*.25),c);if(Number.isFinite(b.death))dot(ctx,[end,y],Math.min(2.5,step*.25),white,c);else arrow(ctx,[end-8,y],[end,y],c,1.6)}
 line(ctx,[[left,h-bottom],[w-right,h-bottom]],INK,.9);text(ctx,'Filtration parameter',[left+iw/2,h-7],INK,12);if(!shown.length)text(ctx,'No intervals',[w/2,h/2],'#77828e',12);
}
export function drawPersistenceDiagram(canvas,bars,maxT,dimVisible=[true,true,true,true]){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;const selected=bars.filter(b=>dimVisible[b.dim]),T=Math.max(1,maxT),size=Math.max(30,Math.min(w-80,h-70)),L=(w-size)/2,top=(h-size)/2+5,base=top+size,scale=size/T;
 const X=x=>L+x*scale,Y=y=>base-y*scale,infY=top-15;
 for(let t=0;t<=T;t+=Math.max(1,Math.ceil(T/6))){line(ctx,[[X(t),top],[X(t),base]],'#e3e6ea',.65);line(ctx,[[L,Y(t)],[L+size,Y(t)]],'#e3e6ea',.65);text(ctx,t,[X(t),base+13],INK,10);text(ctx,t,[L-9,Y(t)],INK,10,'right')}
 line(ctx,[[L,base],[L+size,top]],'#9aa7b5',1.1,[4,4]);line(ctx,[[L,top],[L,base],[L+size,base]],INK,.8);line(ctx,[[L,infY],[L+size,infY]],'#adb6c0',.7,[3,3]);text(ctx,'∞',[L-9,infY],INK,12,'right');text(ctx,'Birth',[L+size/2,base+27],INK,12);ctx.save();ctx.translate(L-29,top+size/2);ctx.rotate(-Math.PI/2);text(ctx,'Death',[0,0],INK,12);ctx.restore();
 // Draw concentric disks when different dimensions have the same coordinates.
 const groups=new Map();for(const b of selected){const key=[b.birth,b.death].join('/');if(!groups.has(key))groups.set(key,{birth:b.birth,death:b.death,counts:new Map()});const counts=groups.get(key).counts;counts.set(b.dim,(counts.get(b.dim)||0)+1)}
 for(const g of groups.values()){const x=X(g.birth),y=Number.isFinite(g.death)?Y(g.death):infY,counts=[...g.counts].sort((a,b)=>a[0]-b[0]);const r=4+Math.min(4,Math.log2(Math.max(...counts.map(c=>c[1]))));
  for(let j=0;j<counts.length;j++)dot(ctx,[x,y],r+2.8*(counts.length-j-1),dcols[counts[j][0]],white);
  if(counts.some(c=>c[1]>1)){const label=counts.length===1?String(counts[0][1]):counts.map(c=>'H'+c[0]+':'+c[1]).join(' ');const left=x>L+size*.70;text(ctx,label,[x+(left?-1:1)*(r+2.8*(counts.length-1)+4),y-8],INK,10,left?'right':'left')}
 }
}
