import {makeCamera} from './mesh.mjs';
import {renderMesh} from './gl-renderer.mjs';
import {makeVPDScene,makeComplexScene} from './scenes.mjs';
const FONT='STIX Two Text, Cambria Math, Georgia, serif'; let INK='#333333', GRID='#bebebe';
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
 const ctx=canvas.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);INK=document.documentElement?.dataset?.theme==='dark'?'#d5e1ee':'#333333';GRID=document.documentElement?.dataset?.theme==='dark'?'#50647c':'#d9e0e8';
 return {ctx,w,h};
}
export function createOrbit(canvas,draw,{az=DEFAULT_AZ,el=DEFAULT_EL,zoom=1}={}){
 const defaults={az,el,zoom},cam={...defaults};let start=null,frame=0;const render=()=>{const r=canvas.getBoundingClientRect();if(r.width>10&&r.height>10)draw(cam)};
 function queue(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;render()})}
 const reset=()=>{Object.assign(cam,defaults);render()};
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;canvas.focus({preventScroll:true});start={x:e.clientX,y:e.clientY,az:cam.az,el:cam.el};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing'});
 canvas.addEventListener('pointermove',e=>{if(!start)return;cam.az=start.az+(e.clientX-start.x)*.009;cam.el=Math.max(-1.35,Math.min(1.35,start.el-(e.clientY-start.y)*.009));queue()});
 const end=()=>{start=null;canvas.style.cursor='grab'};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 canvas.addEventListener('wheel',e=>{if(!canvas.matches(':focus')&&!start&&!e.ctrlKey)return;e.preventDefault();cam.zoom=Math.max(.55,Math.min(2.2,cam.zoom*Math.exp(-e.deltaY*.001)));queue()},{passive:false});
 canvas.addEventListener('keydown',e=>{const step=.14;switch(e.key){case'ArrowLeft':cam.az-=step;break;case'ArrowRight':cam.az+=step;break;case'ArrowUp':cam.el=Math.min(1.35,cam.el+step);break;case'ArrowDown':cam.el=Math.max(-1.35,cam.el-step);break;case'+':case'=':cam.zoom=Math.min(2.2,cam.zoom*1.1);break;case'-':cam.zoom=Math.max(.55,cam.zoom/1.1);break;case'Home':reset();break;default:return}e.preventDefault();render()});
 canvas.style.cursor='grab';if(typeof ResizeObserver!=='undefined')new ResizeObserver(queue).observe(canvas);else window.addEventListener('resize',queue);window.addEventListener('labchange',queue);window.addEventListener('themechange',queue);return {cam,render,reset}
}
export function exportCanvas(canvas,name){const a=document.createElement('a');a.download=name+'.png';a.href=canvas.toDataURL('image/png');a.click()}

function line(ctx,points,color,width=1,dash=[]){if(points.length<2)return;ctx.beginPath();ctx.setLineDash(dash);ctx.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))ctx.lineTo(p[0],p[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();ctx.setLineDash([])}
function poly(ctx,points,fill,stroke=null,width=.8){if(points.length<3)return;ctx.beginPath();ctx.moveTo(...points[0].slice(0,2));for(const p of points.slice(1))ctx.lineTo(...p.slice(0,2));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function dot(ctx,p,r,fill,stroke=null){ctx.beginPath();ctx.arc(p[0],p[1],Math.max(.4,r),0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.8;ctx.stroke()}}
function text(ctx,t,p,color=INK,size=13,align='center'){ctx.font=size+'px '+FONT;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(t,p[0],p[1])}
function gradientLine(ctx,a,b,c1,c2,width){if(Math.hypot(b[0]-a[0],b[1]-a[1])<.001)return;const g=ctx.createLinearGradient(a[0],a[1],b[0],b[1]);g.addColorStop(0,c1);g.addColorStop(1,c2);line(ctx,[a,b],g,width)}
function arrow(ctx,a,b,color,width){let dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<.01)return;dx/=len;dy/=len;const l=width*3.6;poly(ctx,[b,[b[0]-l*dx+width*1.25*dy,b[1]-l*dy-width*1.25*dx],[b[0]-l*dx-width*1.25*dy,b[1]-l*dy+width*1.25*dx]],color)}
function ticks(r){const step=Math.max(1,Math.ceil(r/4));let a=[];for(let i=-Math.floor(r/step)*step;i<=r;i+=step)a.push(i);return a}
function axes(ctx,P,r,bounds,cam,{ticks:show=true,domain='r2',zlabel='Multiplicity'}={}){
 const z=bounds[4],zh=bounds[5],xSide=Math.cos(cam.az)>=0?r:-r,ySide=Math.sin(cam.az)>=0?r:-r;
 const xa=P([-r,ySide,z]),xb=P([r,ySide,z]),ya=P([xSide,-r,z]),yb=P([xSide,r,z]);
 const zX=xSide,zY=-ySide,za=P([zX,zY,z]),zb=P([zX,zY,zh]);
 line(ctx,[xa,xb],INK,.85);line(ctx,[ya,yb],INK,.85);line(ctx,[za,zb],INK,.85);
 if(!show)return;
 const pad=10;
 for(const t of ticks(r)){const a=P([t,ySide,z]),b=P([xSide,t,z]);line(ctx,[a,[a[0],a[1]+4]],INK,.8);text(ctx,String(t),[a[0],a[1]+pad],INK,11);line(ctx,[b,[b[0]+4,b[1]+2]],INK,.8);text(ctx,String(t),[b[0]+12,b[1]+pad*.6],INK,11)}
 let zs=Math.max(1,Math.ceil((zh-z)/7));
 for(let t=Math.ceil(z/zs)*zs;t<=zh;t+=zs){let p=P([zX,zY,t]);line(ctx,[p,[p[0]+5,p[1]]],INK,.8);text(ctx,String(t),[p[0]+9,p[1]],INK,11,'left')}
 const xmid=P([0,ySide,z]),ymid=P([xSide,0,z]),zmid=P([zX,zY,(z+zh)/2]);
 text(ctx,domain==='proper'?'x':'Birth',[xmid[0],xmid[1]+24],INK,13);
 text(ctx,domain==='proper'?'y':'Death',[ymid[0]+24,ymid[1]+17],INK,13);
 ctx.save();ctx.translate(zmid[0]+30,zmid[1]);ctx.rotate(-Math.PI/2);text(ctx,zlabel,[0,0],INK,14);ctx.restore();
}

// One cached mesh per canvas. Camera motion only changes the viewing
// transformation; it never rebuilds the geometry.
const cache=new WeakMap(),painted=new WeakMap();
function sceneFor(canvas,key,make){const prior=cache.get(canvas);if(prior?.key===key)return prior.scene;const scene=make();cache.set(canvas,{key,scene});return scene}
function showScene(canvas,ctx,scene,w,h,camera){
 const success=renderMesh(ctx,scene.mesh,camera,w,h,scene.passes);
 if(canvas.dataset)canvas.dataset.renderState=success?'ready':'unavailable';
 if(!success){text(ctx,'3D rendering requires WebGL 2.',[w/2,h/2],INK,15);text(ctx,'The editor and persistence calculations remain available.',[w/2,h/2+22],INK,11)}
 return success
}
export function drawDiagram(canvas,cam,points,domain='r2',options={}){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;
 const key=JSON.stringify([points,domain]);const scene=sceneFor(canvas,key,()=>makeVPDScene(points,domain));
 const pad=options.ticks===false?Math.min(12,w*.035):Math.min(46,w*.13,h*.14),camera=makeCamera(w,h,cam,scene.bounds,{pad});
 if(showScene(canvas,ctx,scene,w,h,camera))axes(ctx,camera.project,scene.r,scene.bounds,cam,{ticks:options.ticks!==false,domain,zlabel:'Multiplicity'});
}
export function drawVector(canvas,cam,points,domain,kind,sigma,power,n,layer){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;
 const key=JSON.stringify([points,domain,kind,sigma,power,n,layer]);const scene=sceneFor(canvas,key,()=>makeVPDScene(points,domain,kind,sigma,power,n,layer));
 const camera=makeCamera(w,h,cam,scene.bounds,{pad:Math.min(46,w*.13,h*.14)});
 if(showScene(canvas,ctx,scene,w,h,camera))axes(ctx,camera.project,scene.r,scene.bounds,cam,{domain,zlabel:'Value'});
 return Math.max(scene.max,-scene.min);
}
export function drawComplex(canvas,cam,vertices,simplices,time,dims=[true,true,true,true],labels=false){
 const rect=canvas.getBoundingClientRect(),key=JSON.stringify([vertices,simplices,simplices.filter(s=>s.t<=time).length,dims]);
 const paintKey=JSON.stringify([key,cam,labels,rect.width,rect.height,document.documentElement?.dataset?.theme,globalThis.devicePixelRatio||1]);
 if(painted.get(canvas)===paintKey)return;
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;painted.set(canvas,paintKey);const scene=sceneFor(canvas,key,()=>makeComplexScene(vertices,simplices,time,dims));
 const camera=makeCamera(w,h,cam,scene.bounds,{perspective:false,pad:Math.min(48,w*.13,h*.14),fitPoints:vertices});
 if(showScene(canvas,ctx,scene,w,h,camera)&&labels){
  for(const s of simplices){if(s.v.length===1&&s.t<=time&&dims[0]){const p=camera.project(vertices[s.v[0]]);text(ctx,s.v[0],[p[0]+12,p[1]-11],INK,13,'left')}}
 }
}
export function drawBarcode(canvas,bars,time,maxT,dimVisible=[true,true,true,true]){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;const shown=bars.filter(b=>dimVisible[b.dim]),left=37,right=17,top=18,bottom=35,iw=w-left-right,ih=h-top-bottom,T=Math.max(1,maxT),X=t=>left+t/(T+.32)*iw;
 for(let t=0;t<=T;t+=Math.max(1,Math.ceil(T/7))){line(ctx,[[X(t),top],[X(t),h-bottom]],GRID,.7);text(ctx,t,[X(t),h-bottom+13],INK,11)}
 line(ctx,[[X(time),top],[X(time),h-bottom]],'#98a5b3',1,[4,4]);
 const step=Math.min(23,ih/Math.max(1,shown.length));for(let i=0;i<shown.length;i++){const b=shown[i],y=top+step*(i+.5),end=X(Number.isFinite(b.death)?b.death:T+.21),c=dcols[b.dim];text(ctx,'H'+b.dim,[left-8,y],INK,11,'right');line(ctx,[[X(b.birth),y],[end,y]],c,Math.min(3,Math.max(.75,step*.36)));dot(ctx,[X(b.birth),y],Math.min(2.5,step*.25),c);if(Number.isFinite(b.death))dot(ctx,[end,y],Math.min(2.5,step*.25),document.documentElement?.dataset?.theme==='dark'?'#142131':white,c);else arrow(ctx,[end-8,y],[end,y],c,1.6)}
 line(ctx,[[left,h-bottom],[w-right,h-bottom]],INK,.9);text(ctx,'Filtration parameter',[left+iw/2,h-7],INK,12);if(!shown.length)text(ctx,'No intervals',[w/2,h/2],'#77828e',12);
}
