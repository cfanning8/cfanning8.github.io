import {POS,NEG,domainSpecs,warpedGrid,rank,surface,persistenceImage,bettiCurve,landscape,landscapeKnots} from "./math-core.mjs";
const font="system-ui, sans-serif";
const colors=()=>{let s=getComputedStyle(document.documentElement);return {paper:s.getPropertyValue("--plot").trim(),ink:s.getPropertyValue("--ink").trim(),muted:s.getPropertyValue("--muted").trim(),grid:s.getPropertyValue("--grid").trim(),dark:document.documentElement.dataset.theme==="dark"}};
export function resizeCanvas(canvas){const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height),d=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}let ctx=canvas.getContext("2d");ctx.setTransform(d,0,0,d,0,0);const c=colors();ctx.clearRect(0,0,w,h);ctx.fillStyle=c.paper;ctx.fillRect(0,0,w,h);return {ctx,w,h,c}}
export function createOrbit(canvas,draw,{az=-.72,el=.40,zoom=1}={}){
 const defaults={az,el,zoom},cam={...defaults};let start=null;
 const render=()=>draw(cam);
 const reset=()=>{Object.assign(cam,defaults);render()};
 canvas.addEventListener("pointerdown",e=>{if(e.button!==0)return;canvas.focus({preventScroll:true});start={x:e.clientX,y:e.clientY,az:cam.az,el:cam.el};canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing"});
 canvas.addEventListener("pointermove",e=>{if(!start)return;cam.az=start.az+(e.clientX-start.x)*.008;cam.el=Math.max(-1.35,Math.min(1.35,start.el-(e.clientY-start.y)*.008));render()});
 const end=()=>{start=null;canvas.style.cursor="grab"};canvas.addEventListener("pointerup",end);canvas.addEventListener("pointercancel",end);
 canvas.addEventListener("wheel",e=>{if(!e.ctrlKey&&!canvas.matches(":focus"))return;e.preventDefault();cam.zoom=Math.max(.55,Math.min(2.1,cam.zoom*Math.exp(-e.deltaY*.001)));render()},{passive:false});
 canvas.addEventListener("keydown",e=>{let hit=true;switch(e.key){case"ArrowLeft":cam.az-=.15;break;case"ArrowRight":cam.az+=.15;break;case"ArrowUp":cam.el=Math.min(1.35,cam.el+.12);break;case"ArrowDown":cam.el=Math.max(-1.35,cam.el-.12);break;case"+":case"=":cam.zoom=Math.min(2.1,cam.zoom*1.1);break;case"-":cam.zoom=Math.max(.55,cam.zoom/1.1);break;case"Home":reset();break;default:hit=false;}if(hit){e.preventDefault();render()}});
 canvas.style.cursor="grab";
 new ResizeObserver(render).observe(canvas);window.addEventListener("themechange",render);return {cam,render,reset};
}
export function exportCanvas(canvas,name){const a=document.createElement("a");a.download=name+".png";a.href=canvas.toDataURL("image/png");a.click()}
function projector(w,h,cam,r=3.25,zr=3){const s=Math.min(w/(r*3.25),h/(r*2.7))*cam.zoom,ca=Math.cos(cam.az),sa=Math.sin(cam.az),ce=Math.cos(cam.el),se=Math.sin(cam.el),zscale=r/(Math.max(zr,1)*1.3);
 return p=>{let x=ca*p[0]-sa*p[1],y=sa*p[0]+ca*p[1],z=p[2]*zscale;return [w*.5+x*s,h*.51+(y*se-z*ce)*s,y*ce+z*se]}
}
function line(ctx,points,color,width=1,dash=[]){if(points.length<2)return;ctx.beginPath();ctx.setLineDash(dash);ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))ctx.lineTo(p[0],p[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap="round";ctx.stroke();ctx.setLineDash([])}
function poly(ctx,points,fill,stroke,width=1){if(points.length<3)return;ctx.beginPath();ctx.moveTo(...points[0].slice(0,2));for(const p of points.slice(1))ctx.lineTo(...p.slice(0,2));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function dot(ctx,p,r,fill,stroke){ctx.beginPath();ctx.arc(p[0],p[1],r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}
function label(ctx,t,p,color,size=12,align="center"){ctx.font=size+"px "+font;ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;ctx.fillText(t,p[0],p[1])}
function gridScene(ctx,P,c,domain,r,{ticks=true,axes=true}={}){
 let corner=[[-r,-r,0],[r,-r,0],[r,r,0],[-r,r,0]].map(P);
 poly(ctx,corner,c.dark?"#33434a99":"#dee5e36b",c.grid);
 // Exact lattice geometry from the reference module, and the displayed warped grid.
 if(domain==="proper"){
  for(let i=0;i<7;i++)for(let j=0;j<7;j++){let p=warpedGrid[j*7+i];if(i<6){let q=warpedGrid[j*7+i+1];line(ctx,[P([p.x,p.y,0]),P([q.x,q.y,0])],c.grid)}if(j<6){let q=warpedGrid[(j+1)*7+i];line(ctx,[P([p.x,p.y,0]),P([q.x,q.y,0])],c.grid)}dot(ctx,P([p.x,p.y,0]),2,c.grid)}
 }else{
  for(let t=-3;t<=3;t++){line(ctx,[P([t,-r,0]),P([t,r,0])],c.grid,.8);line(ctx,[P([-r,t,0]),P([r,t,0])],c.grid,.8);}
  if(domain==="z2")for(const q of domainSpecs.z2.grid)dot(ctx,P([q.x,q.y,0]),2.2,c.muted);
 }
 if(domain==="circle"){let q=Array.from({length:129},(_,k)=>P([Math.cos(k*Math.PI/64),Math.sin(k*Math.PI/64),0]));line(ctx,q,c.accent||c.ink,2,[5,4])}
 else if(domain==="proper"){line(ctx,warpedGrid.filter(v=>v.i===v.j).map(v=>P([v.x,v.y,0])),c.muted,2,[4,4])}
 else line(ctx,[P([-r,-r,0]),P([r,r,0])],c.muted,2,[5,4]);
 if(axes){const a=P([-r,-r,0]),b=P([r,-r,0]),d=P([-r,r,0]);line(ctx,[a,b],c.muted,1.25);line(ctx,[a,d],c.muted,1.25);const u=P([0,-r-.48,0]),v=P([-r-.53,0,0]);label(ctx,domain==="circle"?"Real":(domain==="proper"?"x":"Birth"),u,c.ink);label(ctx,domain==="circle"?"Imaginary":(domain==="proper"?"y":"Death"),v,c.ink);if(ticks)for(let t of [-3,0,3]){let p=P([t,-r,0]);label(ctx,String(t),[p[0],p[1]+13],c.muted,10);p=P([-r,t,0]);label(ctx,String(t),[p[0]-13,p[1]],c.muted,10)}}
}
export function drawDiagram(canvas,cam,points,domain="r2",options={}){
 const {ctx,w,h,c}=resizeCanvas(canvas),r=domainSpecs[domain].range,zmax=Math.max(2,...points.map(p=>Math.abs(p.m))),P=projector(w,h,cam,r,zmax);
 gridScene(ctx,P,c,domain,r,{ticks:options.ticks!==false});
 const az=P([-r,-r,-zmax]),bz=P([-r,-r,zmax]);line(ctx,[az,bz],c.muted,1,[3,4]);if(options.ticks!==false){label(ctx,"Multiplicity",[bz[0],bz[1]-12],c.ink);[zmax,0,-zmax].forEach(z=>{let p=P([-r,-r,z]);label(ctx,String(z),[p[0]-16,p[1]],c.muted,10)})}
 const items=points.map(p=>({...p,a:P([p.x,p.y,0]),b:P([p.x,p.y,p.m])})).sort((a,b)=>a.b[2]-b.b[2]);
 for(const p of items){const color=p.m>0?POS:NEG;dot(ctx,p.a,3.0,c.paper,c.muted);line(ctx,[p.a,p.b],color,Math.max(3,Math.min(5,w/100)));dot(ctx,p.b,Math.max(4,Math.min(6,w/80)),color,c.dark?"#fff8":"#3334");if(options.pointLabels!==false)label(ctx,p.m>0?"+"+p.m:String(p.m),[p.b[0]+10,p.b[1]-8],c.ink,12,"left")}
 if(!points.length)label(ctx,"Zero diagram",[w/2,h*.12],c.muted,14);
}
function rgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function signedColor(v,max,alpha=1,dark=false){const t=Math.min(1,Math.abs(v)/(max||1)),a=v<0?rgb(NEG):rgb(POS),b=dark?[53,66,72]:[255,255,255];return "rgba("+a.map((x,i)=>Math.round(b[i]+(x-b[i])*Math.pow(t,.7))).join(",")+","+alpha+")"}
function clipRank(poly){let out=[];for(let i=0;i<poly.length;i++){let p=poly[i],q=poly[(i+1)%poly.length],a=p[1]-p[0],b=q[1]-q[0];if(a>=0)out.push(p);if(a*b<0){let t=a/(a-b);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])}}return out}
export function drawSurface(canvas,cam,ps,kind,sigma,power){
 const {ctx,w,h,c}=resizeCanvas(canvas),r=3.25;let cells=[],max=0;
 if(kind==="rank"){const u=[-r,...new Set(ps.map(p=>p.b).filter(x=>-r<x&&x<r)),r].sort((a,b)=>a-b),v=[-r,...new Set(ps.map(p=>p.d).filter(x=>-r<x&&x<r)),r].sort((a,b)=>a-b);for(let i=1;i<u.length;i++)for(let j=1;j<v.length;j++){let xy=clipRank([[u[i-1],v[j-1]],[u[i],v[j-1]],[u[i],v[j]],[u[i-1],v[j]]]);if(xy.length<3)continue;let x=xy.reduce((s,p)=>s+p[0],0)/xy.length,y=xy.reduce((s,p)=>s+p[1],0)/xy.length,z=rank(ps,x,y);if(z){max=Math.max(max,Math.abs(z));cells.push({pts:xy.map(p=>[...p,z]),val:z,wall:true})}}}
 else{let n=38;let arr=Array.from({length:n+1},(_,i)=>Array.from({length:n+1},(_,j)=>{let x=-r+2*r*i/n,y=-r+2*r*j/n,z=surface(ps,x,y-x,sigma,power);max=Math.max(max,Math.abs(z));return [x,y,z]}));for(let i=0;i<n;i++)for(let j=0;j<n;j++){let pts=[arr[i][j],arr[i+1][j],arr[i+1][j+1],arr[i][j+1]];cells.push({pts,val:pts.reduce((s,p)=>s+p[2],0)/4})}}
 const P=projector(w,h,cam,r,max||1);gridScene(ctx,P,c,"r2",r,{ticks:true});
 let polys=[];for(const cell of cells){let p=cell.pts.map(P);polys.push({p,val:cell.val,depth:p.reduce((z,x)=>z+x[2],0)/p.length,wall:false});if(cell.wall){for(let i=0;i<cell.pts.length;i++){const a=cell.pts[i],b=cell.pts[(i+1)%cell.pts.length],p=[a,b,[b[0],b[1],0],[a[0],a[1],0]].map(P);polys.push({p,val:cell.val,depth:p.reduce((s,v)=>s+v[2],0)/4,wall:true})}}}
 polys.sort((a,b)=>a.depth-b.depth);for(const f of polys){poly(ctx,f.p,signedColor(f.val,max,f.wall?.24:.86,c.dark),kind==="rank"?c.grid:null,.6)}
 const top=P([-r,-r,max||1]),bottom=P([-r,-r,-max||-1]);line(ctx,[bottom,top],c.muted,1,[3,3]);label(ctx,kind==="rank"?"Rank":"Density",[top[0],top[1]-12],c.ink,11);return max;
}
function frame(canvas,xrange,yrange,xname,yname){let {ctx,w,h,c}=resizeCanvas(canvas),l=55,r=20,t=25,b=49,iw=w-l-r,ih=h-t-b;const X=x=>l+(x-xrange[0])/(xrange[1]-xrange[0])*iw,Y=y=>t+(yrange[1]-y)/(yrange[1]-yrange[0])*ih;
 for(let i=0;i<=4;i++){let x=xrange[0]+i*(xrange[1]-xrange[0])/4,y=yrange[0]+i*(yrange[1]-yrange[0])/4;line(ctx,[[X(x),t],[X(x),t+ih]],c.grid,.8);line(ctx,[[l,Y(y)],[l+iw,Y(y)]],c.grid,.8);label(ctx,Number(x.toFixed(2)).toString(),[X(x),t+ih+16],c.muted,10);label(ctx,Number(y.toFixed(2)).toString(),[l-9,Y(y)],c.muted,10,"right")}
 line(ctx,[[l,t],[l,t+ih],[l+iw,t+ih]],c.muted,1.2);label(ctx,xname,[l+iw/2,h-13],c.ink,12);ctx.save();ctx.translate(13,t+ih/2);ctx.rotate(-Math.PI/2);label(ctx,yname,[0,0],c.ink,12);ctx.restore();return {ctx,w,h,c,l,t,iw,ih,X,Y}}
export function drawCurves(canvas,ps,kind,k=1){let a=-3.25,b=3.25,curves=kind==="betti"?[[1,bettiCurve(ps,a,b)]]:(k==="both"?[-1,1]:[Number(k)]).map(j=>[j,landscapeKnots(ps,a,b).map(t=>[t,landscape(ps,t,j)])]);let z=Math.max(.5,...curves.flatMap(([,p])=>p.map(v=>Math.abs(v[1]))));z*=1.12;const f=frame(canvas,[a,b],[-z,z],"Parameter",kind==="betti"?"Signed Betti value":"Landscape value");line(f.ctx,[[f.X(a),f.Y(0)],[f.X(b),f.Y(0)]],f.c.muted,1.25);
 for(const [j,pts] of curves)for(let i=1;i<pts.length;i++){const p=pts[i-1],q=pts[i];if(p[1]*q[1]<0){let t=p[0]+(q[0]-p[0])*Math.abs(p[1])/(Math.abs(p[1])+Math.abs(q[1]));line(f.ctx,[[f.X(p[0]),f.Y(p[1])],[f.X(t),f.Y(0)]],p[1]>0?POS:NEG,2.5);line(f.ctx,[[f.X(t),f.Y(0)],[f.X(q[0]),f.Y(q[1])]],q[1]>0?POS:NEG,2.5)}else line(f.ctx,[p,q].map(v=>[f.X(v[0]),f.Y(v[1])]),(p[1]+q[1])<0?NEG:POS,2.5)}
 return z;
}
export function drawImage(canvas,ps,n,sigma,power){const im=persistenceImage(ps,n,sigma,power),max=Math.max(0,...im.flat().map(Math.abs)),f=frame(canvas,[-3.25,3.25],[0,6.5],"Birth","Persistence");for(let j=0;j<n;j++)for(let i=0;i<n;i++){f.ctx.fillStyle=signedColor(im[j][i],max,1,f.c.dark);f.ctx.fillRect(f.l+i*f.iw/n,f.t+(n-1-j)*f.ih/n,f.iw/n+.15,f.ih/n+.15)}return {max,mass:im.flat().reduce((a,b)=>a+b,0)}}
function birthColor(t,lo,hi){const x=Math.min(1,Math.max(0,(t-lo)/(hi-lo||1))),a=rgb("#87ceeb"),b=rgb("#dc143c");return "#"+a.map((v,i)=>Math.round(v+x*(b[i]-v)).toString(16).padStart(2,"0")).join("")}
export function drawComplex(canvas,cam,vertices,simplices,time,dims=[true,true,true,true],labels=true){
 const {ctx,w,h,c}=resizeCanvas(canvas),P=projector(w,h,{...cam,zoom:cam.zoom*1.55},1.73,1.73),active=simplices.filter(s=>s.t<=time),lo=Math.min(...simplices.map(s=>s.t)),hi=Math.max(...simplices.map(s=>s.t));
 const p=vertices.map(P),tris=[],edges=[],nodes=[];
 for(const s of active){let dim=s.v.length-1;if(!dims[dim])continue;const a=s.v.map(i=>p[i]),col=birthColor(s.t,lo,hi),depth=a.reduce((n,v)=>n+v[2],0)/a.length;if(dim===3){for(let j=0;j<4;j++)tris.push({a:a.filter((_,i)=>i!==j),col,depth,alpha:"20"})}else if(dim===2)tris.push({a,col,depth,alpha:"50"});else if(dim===1)edges.push({a,col,depth});else nodes.push({a:a[0],col,idx:s.v[0],depth})}
 tris.sort((a,b)=>a.depth-b.depth);for(const q of tris)poly(ctx,q.a,q.col+q.alpha,q.col+"88",.8);edges.sort((a,b)=>a.depth-b.depth);for(const q of edges)line(ctx,q.a,q.col,3);nodes.sort((a,b)=>a.depth-b.depth);for(const q of nodes){dot(ctx,q.a,6.5,q.col,c.dark?"#fff9":"#37434c55");if(labels)label(ctx,String(q.idx),[q.a[0]+11,q.a[1]-11],c.ink,12,"left")}
 if(!active.length)label(ctx,"Empty complex",[w/2,h/2],c.muted,14);
}
export function drawBarcode(canvas,bars,time,maxT,dimVisible=[true,true,true,true]){
 const {ctx,w,h,c}=resizeCanvas(canvas);const shown=bars.filter(b=>dimVisible[b.dim]);let left=47,right=25,top=23,bottom=34,iw=w-left-right,ih=h-top-bottom,tmin=Math.min(0,...bars.map(b=>b.birth)),x=t=>left+(t-tmin)/(maxT+.35-tmin)*iw;const dcols=["#315f66",POS,"#8e77b3","#4296c9"];
 for(let t=tmin;t<=maxT;t++){line(ctx,[[x(t),top],[x(t),h-bottom]],c.grid,.8);label(ctx,String(t),[x(t),h-bottom+15],c.muted,11)}
 line(ctx,[[x(time),top],[x(time),h-bottom]],c.muted,1.5,[5,4]);const step=Math.min(24,ih/Math.max(shown.length,1));
 for(let i=0;i<shown.length;i++){let b=shown[i],y=top+step*(i+.5),xe=x(Number.isFinite(b.death)?b.death:maxT+.2),col=dcols[b.dim];label(ctx,"H"+b.dim,[left-10,y],c.ink,11,"right");line(ctx,[[x(b.birth),y],[xe,y]],col,Math.min(4,step*.36));dot(ctx,[x(b.birth),y],Math.min(3,step*.25),col);if(!Number.isFinite(b.death)){line(ctx,[[xe-6,y-4],[xe,y],[xe-6,y+4]],col,1.5)}else dot(ctx,[xe,y],Math.min(3,step*.25),c.paper,col)}
 if(!shown.length)label(ctx,"No intervals in selected dimensions",[w/2,h/2],c.muted,13);label(ctx,"Filtration parameter",[w/2,h-6],c.ink,11);
}
