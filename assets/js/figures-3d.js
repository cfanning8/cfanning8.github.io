(function(){'use strict';const modules={};try{
modules["lab.mjs"]=(function(){
const tabs=[...document.querySelectorAll('[data-lab]')];
let active='';
function show(){
 const key=location.hash.slice(1)==='persistent-homology'?'persistent-homology':'virtual-persistence-diagrams';
 if(active===key)return;
 active=key;
 for(const tab of tabs){const selected=tab.dataset.lab===key;tab.setAttribute('aria-current',selected?'page':'false');document.getElementById(tab.dataset.lab).hidden=!selected}
 window.dispatchEvent(new Event('labchange'));
}
window.addEventListener('hashchange',show);show();

return {};
})();
modules["math-core.mjs"]=(function(){
// Numerical routines adapted from the supplied virtual_persistence_diagrams.py.
// A point is {x,y,m}; m is a signed integer. Diagonal points are zero.
const POS="#dc143c";
const NEG="#87ceeb";
const HOMOLOGY_COLORS=["#4785b3","#dc143c","#8b62af","#3e917d"];
function warp(i,j){const s=1+.48*Math.hypot(i,j)**1.7;return [s*i,s*j];}
const scale=3/Math.max(...Array.from({length:49},(_,k)=>warp(k%7-3,Math.floor(k/7)-3)).flat().map(Math.abs));
const warpedGrid=Array.from({length:49},(_,k)=>{const i=k%7-3,j=Math.floor(k/7)-3;const [x,y]=warp(i,j).map(v=>v*scale);return {i,j,x,y};});
const domainSpecs={
 r2:{label:"ℝ² relative to Δ",desc:"Euclidean plane with its diagonal",intervals:true,grid:null,range:3.25,initial:[[-2,.5],[-1,1.5],[.5,2],[1.5,2.7]]},
 z2:{label:"ℤ² relative to Δℤ",desc:"Integer lattice with its diagonal",intervals:true,grid:Array.from({length:49},(_,k)=>({x:k%7-3,y:Math.floor(k/7)-3})),range:3.25,initial:[[-2,0],[-1,1],[0,2],[1,3]]},
 circle:{label:"ℂ relative to S¹",desc:"Complex plane with the unit circle as distinguished subset",intervals:false,grid:null,range:3.25,initial:[[0,0],[2.05,.45],[-.60,2.10],[-2.05,-.65]]},
 proper:{label:"Warped discrete space relative to Δ",desc:"A finite displayed portion of a warped discrete space",intervals:false,grid:warpedGrid,range:3.25,initial:[[-2,-1],[-1,1],[1,2],[2,0]].map(([i,j])=>warp(i,j).map(v=>v*scale))}
};
function isDistinguished(p,domain){return domain==="circle"?Math.abs(Math.hypot(p.x,p.y)-1)<1e-8:Math.abs(p.x-p.y)<1e-8;}
function normalize(points,domain="r2"){
 const map=new Map();
 for(const p of points){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isSafeInteger(p.m))throw new Error("Use finite coordinates and integer multiplicities.");if(!p.m||isDistinguished(p,domain))continue;const x=+p.x.toFixed(10),y=+p.y.toFixed(10),key=x+","+y;const prev=map.get(key)||{x,y,m:0};prev.m+=p.m;map.set(key,prev)}
 return [...map.values()].filter(p=>p.m!==0);
}
const combine=(a,b,sign,domain)=>normalize([...a,...b.map(p=>({...p,m:sign*p.m}))],domain);
function intervals(points){return normalize(points,"r2").map(p=>{if(p.y<p.x)throw new Error("Interval vectorizations require birth ≤ death.");return {b:p.x,d:p.y,m:p.m}})}
function rank(ps,s,t){if(t<s)return NaN;return ps.reduce((z,p)=>z+(p.b<=s&&t<p.d?p.m:0),0)}
const betti=(ps,t)=>rank(ps,t,t);
function surface(ps,u,v,sigma=.24,power=.2){if(!(sigma>0&&power>0))throw new Error("Bandwidth and weight power must be positive.");let z=0;for(const p of ps){let c=p.d-p.b;z+=p.m*c**power/(2*Math.PI*sigma*sigma)*Math.exp(-((u-p.b)**2+(v-c)**2)/(2*sigma*sigma))}return z}
// Integrate the standard normal density with 8-point Gauss–Legendre
// quadrature over subintervals of length <= 1. Tails beyond +/- 12
// are below floating-point relevance for the plotted values.
const glx=[.1834346424956498,.525532409916329,.7966664774136267,.9602898564975363];
const glw=[.362683783378362,.3137066458778873,.2223810344533745,.1012285362903763];
function normalMass(lo,hi){lo=Math.max(lo,-12);hi=Math.min(hi,12);if(hi<=lo)return 0;let z=0,n=Math.ceil((hi-lo)/1),h=(hi-lo)/n/2;for(let i=0;i<n;i++){let c=lo+(2*i+1)*h;for(let j=0;j<4;j++)z+=glw[j]*(Math.exp(-.5*(c-h*glx[j])**2)+Math.exp(-.5*(c+h*glx[j])**2))*h;}return z/Math.sqrt(2*Math.PI)}
function persistenceImage(ps,n=20,sigma=.24,power=.2,rangeB=[-3.25,3.25],rangeP=[0,6.5]){
 const out=Array.from({length:n},()=>Array(n).fill(0)),db=(rangeB[1]-rangeB[0])/n,dp=(rangeP[1]-rangeP[0])/n;
 for(const p of ps){const c=p.d-p.b,w=p.m*c**power;const mass=(i,min,step,center)=>normalMass((min+i*step-center)/sigma,(min+(i+1)*step-center)/sigma);let b=Array.from({length:n},(_,i)=>mass(i,rangeB[0],db,p.b)),v=Array.from({length:n},(_,i)=>mass(i,rangeP[0],dp,c));for(let j=0;j<n;j++)for(let i=0;i<n;i++)out[j][i]+=w*b[i]*v[j]}
 return out;
}
// Graded signed rank integral, NOT a difference of classical landscapes.
function landscape(ps,t,k=1){
 if(!Number.isInteger(k)||!k)throw new Error("Landscape index must be a nonzero integer.");
 const bands=ps.map(p=>[Math.max(0,Math.min(t-p.b,p.d-t)),p.m]).sort((a,b)=>b[0]-a[0]);let sum=0,z=0;
 for(let i=0;i<bands.length;i++){sum+=bands[i][1];const width=bands[i][0]-(bands[i+1]?.[0]||0);if(k>0&&sum>=k)z+=width;else if(k<0&&sum<=k)z-=width}return z;
}
function landscapeKnots(ps,a=-3.25,c=3.25){
 const ts=new Set([a,c]);const put=t=>{if(a<t&&t<c)ts.add(t)};
 for(const p of ps){put(p.b);put(p.d);put((p.b+p.d)/2)}
 for(const p of ps)for(const q of ps){const t=(p.b+q.d)/2;if(p.b<=t&&t<=(p.b+p.d)/2&&(q.b+q.d)/2<=t&&t<=q.d)put(t)}
 return [...ts].sort((x,y)=>x-y)
}
function bettiCurve(ps,a=-3.25,c=3.25){let t=[a,...new Set(ps.flatMap(p=>[p.b,p.d]).filter(x=>a<x&&x<c)),c].sort((x,y)=>x-y);let out=[[a,betti(ps,a)]];for(let i=1;i<t.length;i++){let prev=t[i-1],now=t[i],left=betti(ps,(prev+now)/2);out.push([now,left]);let right=betti(ps,now);if(left!==right)out.push([now,right]);}return out}
// Finite simplicial filtrations, with F2 persistence via column reduction.
const simplexKey=v=>[...v].sort((a,b)=>a-b).join(",");
const faces=v=>v.length<=1?[]:v.map((_,i)=>v.filter((__,j)=>i!==j));
function validateFiltration(simplices){const m=new Map(simplices.map(s=>[simplexKey(s.v),s.t]));if(m.size!==simplices.length)throw new Error("Repeated simplex.");for(const s of simplices){if(!Number.isFinite(s.t))throw new Error("Birth times must be finite.");for(const v of faces(s.v)){let t=m.get(simplexKey(v));if(t===undefined||t>s.t)throw new Error("Every face must appear no later than its simplex.")}}return true}
function persistence(simplices){
 validateFiltration(simplices);
 const sorted=[...simplices].sort((a,b)=>a.t-b.t||a.v.length-b.v.length||simplexKey(a.v).localeCompare(simplexKey(b.v)));
 const idx=new Map(sorted.map((s,i)=>[simplexKey(s.v),i])),reduced=[],pivot=new Map(),positive=new Set(),bars=[];
 for(let j=0;j<sorted.length;j++){
  const c=new Set(faces(sorted[j].v).map(f=>idx.get(simplexKey(f))));
  while(c.size){let p=Math.max(...c);if(!pivot.has(p))break;for(const i of reduced[pivot.get(p)]){if(c.has(i))c.delete(i);else c.add(i)}}
  reduced[j]=c;
  if(!c.size){positive.add(j);continue;}
  const p=Math.max(...c);pivot.set(p,j);positive.delete(p);
  if(sorted[p].t<sorted[j].t)bars.push({dim:sorted[p].v.length-1,birth:sorted[p].t,death:sorted[j].t});
 }
 for(const j of positive)bars.push({dim:sorted[j].v.length-1,birth:sorted[j].t,death:Infinity});
 return bars.sort((a,b)=>a.dim-b.dim||a.birth-b.birth||a.death-b.death)
}
const bettiNumbers=(bars,t)=>[0,1,2,3].map(k=>bars.filter(b=>b.dim===k&&b.birth<=t&&t<b.death).length);
function filtrationPreset(key,options={}){
 let vertices,simplices=[],add=(v,t)=>simplices.push({v,t});
 if(key==="tetra"){
  vertices=[[-1.06,-.72,-.55],[1.06,-.72,-.55],[0,1.1,-.55],[0,0,1.2]];
  vertices.forEach((_,i)=>add([i],0));for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)add([i,j],(i===0?1:2));
  for(let i=0;i<4;i++)add([0,1,2,3].filter(j=>j!==i),3);add([0,1,2,3],4);
 }else if(key==="cycle"){
  vertices=Array.from({length:6},(_,i)=>[1.22*Math.cos(i*Math.PI/3),1.22*Math.sin(i*Math.PI/3),0]);vertices.push([0,0,.65]);vertices.forEach((_,i)=>add([i],i===6?2:0));
  for(let i=0;i<6;i++)add([i,(i+1)%6],1);
  for(let i=0;i<6;i++)add([i,6],2);
  for(let i=0;i<6;i++)add([i,(i+1)%6,6],3);
 }else if(key.startsWith("random-")){
  const count=Math.min(12,Math.max(4,Math.round(options.count||9))),dim=options.maxDimension===2?2:3;
  const rand=options.random||Math.random;
  vertices=Array.from({length:count},()=>{
   if(key==="random-square")return [2.4*(rand()-.5),2.4*(rand()-.5),0];
   const a=2*Math.PI*rand();
   if(key==="random-circle")return [1.2*Math.cos(a),1.2*Math.sin(a),0];
   const z=2*rand()-1,r=1.2*(key==="random-ball"?Math.cbrt(rand()):1),q=Math.sqrt(1-z*z);
   return [r*q*Math.cos(a),r*q*Math.sin(a),r*z];
  });
  const distance=(i,j)=>Math.hypot(...vertices[i].map((x,k)=>x-vertices[j][k]));
  // Vietoris--Rips filtration: each simplex enters at its diameter.
  function expand(v,start,t){if(v.length)add(v,t);if(v.length===dim+1)return;
   for(let i=start;i<count;i++){let d=t;for(const j of v)d=Math.max(d,distance(i,j));expand([...v,i],i+1,d)}
  }
  expand([],0,0);
 }else if(key==="triangle"||key==="square"){
  const n=key==="triangle"?3:4;vertices=Array.from({length:n},(_,i)=>[1.2*Math.cos(2*Math.PI*i/n),1.2*Math.sin(2*Math.PI*i/n),0]);
  vertices.forEach((_,i)=>add([i],0));for(let i=0;i<n;i++)add([i,(i+1)%n],1);
  if(n===4)add([0,2],2);for(let i=1;i<n-1;i++)add([0,i,i+1],3);
 }else if(key==="annulus"){
  const n=4;vertices=[1.45,.60].flatMap(r=>Array.from({length:n},(_,i)=>[r*Math.cos(2*Math.PI*i/n),r*Math.sin(2*Math.PI*i/n),0]));
  vertices.forEach((_,i)=>add([i],0));
  for(let i=0;i<n;i++){let j=(i+1)%n;add([i,j],1);add([i+n,j+n],1);add([i,i+n],2);add([i,j+n],2);add([i,j,j+n],3);add([i,i+n,j+n],3)}
 }else if(key==="suspension"){
  const n=5;vertices=Array.from({length:n},(_,i)=>[1.2*Math.cos(2*Math.PI*i/n),1.2*Math.sin(2*Math.PI*i/n),0]);vertices.push([0,0,1.3],[0,0,-1.3]);vertices.forEach((_,i)=>add([i],0));
  for(let i=0;i<n;i++){let j=(i+1)%n;add([i,j],1);for(const a of [n,n+1]){add([i,a],2);add([i,j,a],3)}}
 }else{
  vertices=[[1.2,0,0],[-1.2,0,0],[0,1.2,0],[0,-1.2,0],[0,0,1.2],[0,0,-1.2],[0,0,0]];
  for(let i=0;i<6;i++)add([i],0);add([6],3);
  for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)if(Math.floor(i/2)!==Math.floor(j/2))add([i,j],1);
  for(let i=0;i<2;i++)for(let j=2;j<4;j++)for(let k=4;k<6;k++)add([i,j,k],2);
  for(let i=0;i<6;i++)add([i,6],3);
  for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)if(Math.floor(i/2)!==Math.floor(j/2))add([i,j,6],3);
  for(let i=0;i<2;i++)for(let j=2;j<4;j++)for(let k=4;k<6;k++)add([i,j,k,6],4);
 }
 return {vertices,simplices};
}

// The persistence module restricted to the sublevel set at time t.
// Classes alive at t have no observed death in this restricted filtration.
function restrictBarcode(bars,t){return bars.filter(b=>b.birth<=t).map(b=>({...b,death:b.death<=t?b.death:Infinity}))}
function finiteDiagram(bars,dimension){
 const groups=new Map();for(const b of bars){if(b.dim!==dimension||!Number.isFinite(b.death)||!(b.birth<b.death))continue;const key=b.birth+','+b.death;if(!groups.has(key))groups.set(key,{x:b.birth,y:b.death,m:0});groups.get(key).m++}
 return [...groups.values()];
}
function removeSimplex(simplices,vertices){
 return simplices.filter(s=>!vertices.every(v=>s.v.includes(v)));
}
function addSimplexWithFaces(simplices,vertices,birth,vertexCount){
 if(!Number.isFinite(birth)||birth<0||birth>8)throw new Error('Birth must be between 0 and 8.');
 if(!vertices.length||vertices.length>4||new Set(vertices).size!==vertices.length||vertices.some(v=>!Number.isInteger(v)||v<0||v>=vertexCount))throw new Error('Enter one to four distinct existing vertex numbers.');
 const next=simplices.map(s=>({v:[...s.v],t:s.t})),map=new Map(next.map(s=>[simplexKey(s.v),s]));
 const simplex=vertices.slice().sort((a,b)=>a-b);if(map.has(simplexKey(simplex)))throw new Error('This simplex already exists.');
 function insert(v){const key=simplexKey(v);if(map.has(key)){if(map.get(key).t>birth)throw new Error('A face has a later birth time.');return}
  for(const f of faces(v))insert(f);const item={v,t:birth};next.push(item);map.set(key,item)}
 insert(simplex);validateFiltration(next);return next;
}

return {POS,NEG,HOMOLOGY_COLORS,warp,warpedGrid,domainSpecs,isDistinguished,normalize,combine,intervals,rank,betti,surface,normalMass,persistenceImage,landscape,landscapeKnots,bettiCurve,simplexKey,faces,validateFiltration,persistence,bettiNumbers,filtrationPreset,restrictBarcode,finiteDiagram,removeSimplex,addSimplexWithFaces};
})();
modules["vector-formulas.mjs"]=(function(){
const vectorFormulas={"rank":"<span class=\"katex\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><mi>ρ</mi><mo stretchy=\"false\">(</mo><mi>s</mi><mo separator=\"true\">,</mo><mi>t</mi><mo stretchy=\"false\">)</mo><mo>=</mo><msub><mo>∑</mo><mi>i</mi></msub><msub><mi>m</mi><mi>i</mi></msub><msub><mn mathvariant=\"bold\">1</mn><mrow><mo stretchy=\"false\">{</mo><msub><mi>b</mi><mi>i</mi></msub><mo>≤</mo><mi>s</mi><mo>≤</mo><mi>t</mi><mo>&lt;</mo><msub><mi>d</mi><mi>i</mi></msub><mo stretchy=\"false\">}</mo></mrow></msub></mrow><annotation encoding=\"application/x-tex\">\\rho(s,t)=\\sum_i m_i\\mathbf{1}_{\\{b_i\\le s\\le t&lt;d_i\\}}</annotation></semantics></math></span>","surface":"<span class=\"katex\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><mi>S</mi><mo stretchy=\"false\">(</mo><mi>u</mi><mo separator=\"true\">,</mo><mi>v</mi><mo stretchy=\"false\">)</mo><mo>=</mo><msub><mo>∑</mo><mi>i</mi></msub><msub><mi>m</mi><mi>i</mi></msub><mo stretchy=\"false\">(</mo><msub><mi>d</mi><mi>i</mi></msub><mo>−</mo><msub><mi>b</mi><mi>i</mi></msub><msup><mo stretchy=\"false\">)</mo><mi>p</mi></msup><msub><mi>ϕ</mi><mi>σ</mi></msub><mo stretchy=\"false\">(</mo><mi>u</mi><mo>−</mo><msub><mi>b</mi><mi>i</mi></msub><mo separator=\"true\">,</mo><mi>v</mi><mo>−</mo><mo stretchy=\"false\">(</mo><msub><mi>d</mi><mi>i</mi></msub><mo>−</mo><msub><mi>b</mi><mi>i</mi></msub><mo stretchy=\"false\">)</mo><mo stretchy=\"false\">)</mo></mrow><annotation encoding=\"application/x-tex\">S(u,v)=\\sum_i m_i(d_i-b_i)^p\\phi_\\sigma(u-b_i,v-(d_i-b_i))</annotation></semantics></math></span>","image":"<span class=\"katex\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><msub><mi>I</mi><mrow><mi>j</mi><mi>k</mi></mrow></msub><mo>=</mo><msub><mo>∫</mo><mrow><mi mathvariant=\"normal\">p</mi><mi mathvariant=\"normal\">i</mi><mi mathvariant=\"normal\">x</mi><mi mathvariant=\"normal\">e</mi><mi mathvariant=\"normal\">l</mi></mrow></msub><mi>S</mi><mo stretchy=\"false\">(</mo><mi>u</mi><mo separator=\"true\">,</mo><mi>v</mi><mo stretchy=\"false\">)</mo><mtext> </mtext><mi>d</mi><mi>u</mi><mtext> </mtext><mi>d</mi><mi>v</mi></mrow><annotation encoding=\"application/x-tex\">I_{jk}=\\int_{\\mathrm{pixel}} S(u,v)\\,du\\,dv</annotation></semantics></math></span>","betti":"<span class=\"katex\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><mi>β</mi><mo stretchy=\"false\">(</mo><mi>t</mi><mo stretchy=\"false\">)</mo><mo>=</mo><mi>ρ</mi><mo stretchy=\"false\">(</mo><mi>t</mi><mo separator=\"true\">,</mo><mi>t</mi><mo stretchy=\"false\">)</mo></mrow><annotation encoding=\"application/x-tex\">\\beta(t)=\\rho(t,t)</annotation></semantics></math></span>","landscape":"<span class=\"katex\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><msub><mi>λ</mi><mi>k</mi></msub><mo stretchy=\"false\">(</mo><mi>t</mi><mo stretchy=\"false\">)</mo><mo>=</mo><msubsup><mo>∫</mo><mn>0</mn><mi mathvariant=\"normal\">∞</mi></msubsup><msub><mn mathvariant=\"bold\">1</mn><mrow><mo stretchy=\"false\">{</mo><mi>ρ</mi><mo stretchy=\"false\">(</mo><mi>t</mi><mo>−</mo><mi>h</mi><mo separator=\"true\">,</mo><mi>t</mi><mo>+</mo><mi>h</mi><mo stretchy=\"false\">)</mo><mo>≥</mo><mi>k</mi><mo stretchy=\"false\">}</mo></mrow></msub><mtext> </mtext><mi>d</mi><mi>h</mi><mo separator=\"true\">,</mo><mspace width=\"1em\"/><mi>k</mi><mo>&gt;</mo><mn>0</mn></mrow><annotation encoding=\"application/x-tex\">\\lambda_k(t)=\\int_0^\\infty \\mathbf{1}_{\\{\\rho(t-h,t+h)\\ge k\\}}\\,dh,\\quad k&gt;0</annotation></semantics></math></span>"};

return {vectorFormulas};
})();
modules["mesh.mjs"]=(function(){
/* Geometric primitives for the browser version of the supplied VTK scenes.
   Dimensions and RGBA values follow virtual_persistence_diagrams.py and
   simplicial_complexes.py. Coordinates are never flattened to screen space. */
const CRIMSON=[220/255,20/255,60/255];
const SKY=[135/255,206/255,235/255];
const WHITE=[1,1,1];
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot3=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const n=Math.hypot(...a);return n>1e-12?mul(a,1/n):[0,0,1]};
const mix3=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*Math.max(0,Math.min(1,t)));
const rgba=(c,a=1)=>[...c.slice(0,3),a];
const colorHeight=(z,max,alpha=1)=>rgba(mix3(WHITE,z<0?SKY:CRIMSON,Math.abs(z)/(max||1)),alpha);
const colorParameter=t=>rgba(mix3(SKY,CRIMSON,t));
class Mesh {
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
function tube(mesh,pts,r,colors,{sides=28,ambient=1,closed=false,cap=true}={}){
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
function sphere(mesh,center,r,col,{u=32,v=24,ambient=1}={}){
 let grid=[],ns=[];
 for(let i=0;i<=v;i++){const ph=Math.PI*i/v;for(let j=0;j<u;j++){const th=2*Math.PI*j/u,n=[Math.sin(ph)*Math.cos(th),Math.sin(ph)*Math.sin(th),Math.cos(ph)];ns.push(n);grid.push(add(center,mul(n,r)))}}
 for(let i=0;i<v;i++)for(let j=0;j<u;j++){const a=i*u+j,b=i*u+(j+1)%u,c=(i+1)*u+(j+1)%u,d=(i+1)*u+j;
  mesh.triangle(grid[a],grid[d],grid[c],col,col,col,ambient,[ns[a],ns[d],ns[c]]);mesh.triangle(grid[a],grid[c],grid[b],col,col,col,ambient,[ns[a],ns[c],ns[b]]);
 }
}
function cone(mesh,base,tip,r,col,sides=36){
 const ns=ring(unit(sub(tip,base)),sides),v=ns.map(n=>add(base,mul(n,r)));
 for(let j=0;j<sides;j++)mesh.triangle(v[j],v[(j+1)%sides],tip,col);
 mesh.polygon([...v].reverse(),col);
}
function makeCamera(w,h,cam,bounds,{perspective=true,pad=45,fitPoints=null}={}){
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

return {CRIMSON,SKY,WHITE,unit,mix3,rgba,colorHeight,colorParameter,Mesh,tube,sphere,cone,makeCamera};
})();
modules["gl-renderer.mjs"]=(function(){
/* WebGL 2 depth peeling. This renderer uses the framebuffer's depth
   attachments, including for translucent meshes; no screen-space sorting. */
const GEOMETRY_VERTEX=`#version 300 es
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
const PEEL_FRAGMENT=`#version 300 es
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
const QUAD_VERTEX=`#version 300 es
precision highp float;
out vec2 uv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;
const QUAD_FRAGMENT=`#version 300 es
precision highp float;
uniform sampler2D tex;
in vec2 uv;
out vec4 frag;
void main(){frag=texture(tex,uv);}`;
let singleton;
function shader(gl,type,src){const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh}
function program(gl,vs,fs){const p=gl.createProgram(),v=shader(gl,gl.VERTEX_SHADER,vs),f=shader(gl,gl.FRAGMENT_SHADER,fs);gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p}
class DepthRenderer {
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
function renderMesh(ctx,mesh,camera,w,h,passes=12){
 try{
  if(!singleton)singleton=new DepthRenderer(document.createElement('canvas'));
  const pixelRatio=Math.min(2,globalThis.devicePixelRatio||1,1400/Math.max(w,h));const W=Math.max(1,Math.round(w*pixelRatio)),H=Math.max(1,Math.round(h*pixelRatio));
  const image=singleton.render(mesh,camera,W,H,passes);ctx.drawImage(image,0,0,w,h);return true;
 }catch(e){console.error('3D renderer:',e);return false}
}

return {GEOMETRY_VERTEX,PEEL_FRAGMENT,QUAD_VERTEX,QUAD_FRAGMENT,DepthRenderer,renderMesh};
})();
modules["scenes.mjs"]=(function(){
const {Mesh,tube,sphere,cone,rgba,CRIMSON,SKY,WHITE,mix3,colorHeight,colorParameter,unit}=modules["mesh.mjs"];
const {HOMOLOGY_COLORS,domainSpecs,warpedGrid,rank,surface,persistenceImage,landscape,landscapeKnots,bettiCurve}=modules["math-core.mjs"];
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
function plotRange(points,domain){return domain==='r2'?Math.max(3.25,Math.ceil(Math.max(0,...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)])))+.25):3.25}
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
function makeVPDScene(points,domain='r2',kind=null,sigma=.24,power=.2,n=20,layer='both'){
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
function makeComplexScene(vertices,simplices,time,dims=[true,true,true,true]){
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

return {plotRange,makeVPDScene,makeComplexScene};
})();
modules["plots.mjs"]=(function(){
const {makeCamera}=modules["mesh.mjs"];
const {renderMesh}=modules["gl-renderer.mjs"];
const {makeVPDScene,makeComplexScene}=modules["scenes.mjs"];
const FONT='STIX Two Text, Cambria Math, Georgia, serif'; let INK='#333333', GRID='#bebebe';
const white='#ffffff', BLUE=[135,206,235], RED=[220,20,60];
const rgb=(rgb,alpha=1)=>'rgba('+rgb.map(Math.round).join(',')+','+alpha+')';
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*Math.max(0,Math.min(1,t)));
const gradient=t=>rgb(mix(BLUE,RED,t));
const heightColor=(h,max,alpha=1)=>rgb(mix([255,255,255],h<0?BLUE:RED,Math.abs(h)/(max||1)),alpha);
const {HOMOLOGY_COLORS}=modules["math-core.mjs"];
const dcols=HOMOLOGY_COLORS;
const DEFAULT_AZ=-58*Math.PI/180,DEFAULT_EL=24*Math.PI/180;
function resizeCanvas(canvas){
 const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height),d=Math.min(globalThis.devicePixelRatio||1,2);
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 const ctx=canvas.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);INK=document.documentElement?.dataset?.theme==='dark'?'#d5e1ee':'#333333';GRID=document.documentElement?.dataset?.theme==='dark'?'#50647c':'#d9e0e8';
 return {ctx,w,h};
}
function createOrbit(canvas,draw,{az=DEFAULT_AZ,el=DEFAULT_EL,zoom=1}={}){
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
function exportCanvas(canvas,name){const a=document.createElement('a');a.download=name+'.png';a.href=canvas.toDataURL('image/png');a.click()}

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
function drawDiagram(canvas,cam,points,domain='r2',options={}){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;
 const key=JSON.stringify([points,domain]);const scene=sceneFor(canvas,key,()=>makeVPDScene(points,domain));
 const pad=options.ticks===false?Math.min(12,w*.035):Math.min(46,w*.13,h*.14),camera=makeCamera(w,h,cam,scene.bounds,{pad});
 if(showScene(canvas,ctx,scene,w,h,camera))axes(ctx,camera.project,scene.r,scene.bounds,cam,{ticks:options.ticks!==false,domain,zlabel:'Multiplicity'});
}
function drawVector(canvas,cam,points,domain,kind,sigma,power,n,layer){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;
 const key=JSON.stringify([points,domain,kind,sigma,power,n,layer]);const scene=sceneFor(canvas,key,()=>makeVPDScene(points,domain,kind,sigma,power,n,layer));
 const camera=makeCamera(w,h,cam,scene.bounds,{pad:Math.min(46,w*.13,h*.14)});
 if(showScene(canvas,ctx,scene,w,h,camera))axes(ctx,camera.project,scene.r,scene.bounds,cam,{domain,zlabel:'Value'});
 return Math.max(scene.max,-scene.min);
}
function drawComplex(canvas,cam,vertices,simplices,time,dims=[true,true,true,true],labels=false){
 const rect=canvas.getBoundingClientRect(),key=JSON.stringify([vertices,simplices,simplices.filter(s=>s.t<=time).length,dims]);
 const paintKey=JSON.stringify([key,cam,labels,rect.width,rect.height,document.documentElement?.dataset?.theme,globalThis.devicePixelRatio||1]);
 if(painted.get(canvas)===paintKey)return;
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;painted.set(canvas,paintKey);const scene=sceneFor(canvas,key,()=>makeComplexScene(vertices,simplices,time,dims));
 const camera=makeCamera(w,h,cam,scene.bounds,{perspective:false,pad:Math.min(48,w*.13,h*.14),fitPoints:vertices});
 if(showScene(canvas,ctx,scene,w,h,camera)&&labels){
  for(const s of simplices){if(s.v.length===1&&s.t<=time&&dims[0]){const p=camera.project(vertices[s.v[0]]);text(ctx,s.v[0],[p[0]+12,p[1]-11],INK,13,'left')}}
 }
}
function drawBarcode(canvas,bars,time,maxT,dimVisible=[true,true,true,true]){
 const {ctx,w,h}=resizeCanvas(canvas);if(w<10||h<10)return;const shown=bars.filter(b=>dimVisible[b.dim]),left=19,right=17,top=18,bottom=35,iw=w-left-right,ih=h-top-bottom,T=Math.max(1,maxT),X=t=>left+t/(T+.32)*iw;
 for(let t=0;t<=T;t+=Math.max(1,Math.ceil(T/7))){line(ctx,[[X(t),top],[X(t),h-bottom]],GRID,.7);text(ctx,t,[X(t),h-bottom+13],INK,11)}
 line(ctx,[[X(time),top],[X(time),h-bottom]],'#98a5b3',1,[4,4]);
 const step=Math.min(23,ih/Math.max(1,shown.length));for(let i=0;i<shown.length;i++){const b=shown[i],y=top+step*(i+.5),end=X(Number.isFinite(b.death)?b.death:T+.21),c=dcols[b.dim];line(ctx,[[X(b.birth),y],[end,y]],c,Math.min(3,Math.max(.75,step*.36)));dot(ctx,[X(b.birth),y],Math.min(2.5,step*.25),c);if(Number.isFinite(b.death))dot(ctx,[end,y],Math.min(2.5,step*.25),document.documentElement?.dataset?.theme==='dark'?'#142131':white,c);else arrow(ctx,[end-8,y],[end,y],c,1.6)}
 line(ctx,[[left,h-bottom],[w-right,h-bottom]],INK,.9);text(ctx,'Filtration parameter',[left+iw/2,h-7],INK,12);if(!shown.length)text(ctx,'No intervals',[w/2,h/2],'#77828e',12);
}

return {resizeCanvas,createOrbit,exportCanvas,drawDiagram,drawVector,drawComplex,drawBarcode};
})();
modules["vpd.mjs"]=(function(){
const {domainSpecs,normalize,combine,intervals,warpedGrid}=modules["math-core.mjs"];
const {vectorFormulas}=modules["vector-formulas.mjs"];
const {createOrbit,drawDiagram,drawVector,exportCanvas}=modules["plots.mjs"];
const $=s=>document.querySelector(s);
let domain="r2",which="a",op="diff",state={},result=[],kind="rank";
const canvas=$("#diagram"),vcanvas=$("#vectorization"),table=$("#point-rows");
let sigma=.24,power=.2,resolution=20,layer="both";
function setStatus(s,error=false){let el=$("#point-status");el.textContent=s;el.classList.toggle("error",error)}
function seed(){let p=domainSpecs[domain].initial;state={a:[{x:p[0][0],y:p[0][1],m:2},{x:p[1][0],y:p[1][1],m:1},{x:p[2][0],y:p[2][1],m:2}],b:[{x:p[1][0],y:p[1][1],m:2},{x:p[2][0],y:p[2][1],m:1},{x:p[3][0],y:p[3][1],m:2}]};}
seed();
const orbit=createOrbit(canvas,cam=>drawDiagram(canvas,cam,result,domain));
let orb2=createOrbit(vcanvas,cam=>renderVector(cam));
function getResult(){return op==="a"?normalize(state.a,domain):op==="b"?normalize(state.b,domain):combine(state.a,state.b,op==="diff"?-1:1,domain)}
function opLabel(){return {a:"A",b:"B",diff:"A − B",sum:"A + B"}[op]}
function refresh(){result=getResult();$("#diagram-title").textContent=opLabel();$("#domain-description").textContent=domainSpecs[domain].desc;orbit.render();showVectorControls();orb2.render();}
function buildRows(){
 table.replaceChildren();const grid=domain==="proper"?warpedGrid:null;$("#coordinate-heading").textContent=grid?"Grid point":"Birth";$("#death-heading").textContent=grid?"":"Death";
 state[which].forEach((p,i)=>{
  let tr=document.createElement("tr");
  function cell(){let d=document.createElement("td");tr.append(d);return d}
  function numeric(field,d){let v=document.createElement("input");v.type="number";v.value=+p[field].toFixed(5);v.step=field==="m"||domain==="z2"?"1":"0.1";v.setAttribute("aria-label",which.toUpperCase()+" point "+(i+1)+" "+({x:"birth",y:"death",m:"multiplicity"}[field]));v.addEventListener("change",()=>{let value=v.valueAsNumber;if(!Number.isFinite(value)||field==="m"&&(!Number.isInteger(value)||Math.abs(value)>128)||field!=="m"&&(Math.abs(value)>(domain==="r2"?8:3)||domain==="z2"&&!Number.isInteger(value))){v.value=+p[field].toFixed(5);setStatus(field==="m"?"Use an integer between −128 and 128.":(domain==="r2"?"Use coordinates in [−8, 8].":"Use valid coordinates in [−3, 3]."),true);return}
   let q={...p,[field]:value};if(domainSpecs[domain].intervals&&q.x>q.y){v.value=+p[field].toFixed(5);setStatus("Birth must not exceed death.",true);return}Object.assign(p,q);setStatus("");refresh()});d.append(v)}
  if(grid){let s=document.createElement("select");s.setAttribute("aria-label",which.toUpperCase()+" point "+(i+1)+" grid vertex");grid.forEach((q,j)=>{let opt=new Option("("+q.i+", "+q.j+")",j);if(Math.hypot(q.x-p.x,q.y-p.y)<1e-7)opt.selected=true;s.add(opt)});s.addEventListener("change",()=>{let q=grid[+s.value];p.x=q.x;p.y=q.y;refresh()});let d=cell();d.colSpan=2;d.append(s)}
  else{numeric("x",cell());numeric("y",cell())}
  numeric("m",cell());
  let del=document.createElement("button");del.type="button";del.className="del";del.textContent="×";del.setAttribute("aria-label","Remove "+which.toUpperCase()+" point "+(i+1));del.addEventListener("click",()=>{state[which].splice(i,1);buildRows();refresh()});cell().append(del);table.append(tr)
 });
}
function showVectorControls(){let valid=domainSpecs[domain].intervals||domain==="proper"&&result.every(p=>p.x<=p.y);$("#vector-panel").hidden=!valid;$("#gaussian-options").hidden=!(kind==="surface"||kind==="image");$("#image-options").hidden=kind!=="image";$("#landscape-options").hidden=kind!=="landscape";$("#vector-camera-reset").hidden=false;}
const descriptions={
 rank:["Signed rank function","ρ(s,t) = ∑ mᵢ · 1{bᵢ ≤ s ≤ t < dᵢ}","For s ≤ t, the sum of the signed multiplicities of the intervals containing s and t."],
 surface:["Signed persistence surface","S(u,v) = ∑ mᵢ (dᵢ−bᵢ)ᵖ φσ(u−bᵢ, v−(dᵢ−bᵢ))","Here φσ is the centered isotropic Gaussian density. The coordinates are birth and persistence."],
 image:["Signed persistence image","Iⱼₖ = ∫pixel S(u,v) du dv","The integral of the persistence surface over a rectangle in birth–persistence coordinates."],
 betti:["Signed Betti curve","β(t) = ρ(t,t)","The signed count of intervals containing t."],
 landscape:["Signed persistence landscape","λₖ(t) = ∫₀∞ 1{ρ(t−h,t+h) ≥ k} dh, k > 0","For negative k, integrate −1 over the region where ρ(t−h,t+h) ≤ k."]
};
function renderVector(cam){
 if(!(domainSpecs[domain].intervals||domain==="proper"&&result.every(p=>p.x<=p.y)))return;
 const desc=descriptions[kind];
 $("#vector-title").textContent=desc[0];$("#vector-formula").innerHTML=vectorFormulas[kind];$("#vector-explanation").textContent=desc[2];
 drawVector(vcanvas,cam,result,domain,kind,sigma,power,resolution,layer);
 $("#vector-status").textContent=kind==="landscape"?("Index "+(layer==="both"?"−1 and +1":layer)):kind==="image"?(resolution+" × "+resolution+" pixels"):"";
 vcanvas.style.cursor="grab";
}
$("#domain").addEventListener("change",e=>{domain=e.target.value;seed();setStatus("");buildRows();orbit.reset();refresh()});
document.querySelectorAll("[data-operation]").forEach(b=>b.addEventListener("click",()=>{op=b.dataset.operation;document.querySelectorAll("[data-operation]").forEach(p=>p.setAttribute("aria-pressed",String(p===b)));refresh()}));
document.querySelectorAll("[data-editor]").forEach(b=>b.addEventListener("click",()=>{which=b.dataset.editor;document.querySelectorAll("[data-editor]").forEach(p=>p.setAttribute("aria-pressed",String(p===b)));setStatus("");buildRows()}));
$("#add-point").addEventListener("click",()=>{if(state[which].length>=128){setStatus("Maximum 128 entries per diagram.",true);return}let q=domainSpecs[domain].initial[0];state[which].push({x:q[0],y:q[1],m:1});buildRows();refresh();setStatus("")});
$("#clear-diagram").addEventListener("click",()=>{state[which]=[];buildRows();refresh();setStatus("")});
$("#reset-diagrams").addEventListener("click",()=>{seed();buildRows();refresh();setStatus("")});
$("#camera-reset").addEventListener("click",orbit.reset);
$("#export-diagram").addEventListener("click",()=>exportCanvas(canvas,"virtual-persistence-diagram"));
$("#vector-kind").addEventListener("change",e=>{kind=e.target.value;showVectorControls();orb2.render()});
$("#sigma").addEventListener("change",e=>{sigma=Math.min(1.5,Math.max(.05,e.target.valueAsNumber||.24));e.target.value=sigma;orb2.render()});
$("#weight").addEventListener("change",e=>{power=Math.min(3,Math.max(.05,e.target.valueAsNumber||.2));e.target.value=power;orb2.render()});
$("#resolution").addEventListener("change",e=>{resolution=Math.min(48,Math.max(4,Math.round(e.target.valueAsNumber||20)));e.target.value=resolution;orb2.render()});
$("#landscape-index").addEventListener("change",e=>{layer=e.target.value;orb2.render()});
$("#vector-camera-reset").addEventListener("click",orb2.reset);
$("#export-vector").addEventListener("click",()=>exportCanvas(vcanvas,kind));
buildRows();refresh();

window.addEventListener("transferdiagram",e=>{
 const {which:target,points}=e.detail;
 if(domain!=="r2"){domain="r2";$("#domain").value="r2";seed()}
 // Preserve the other diagram and every finite interval; the diagram itself
 // remains unscaled when the plot expands beyond its initial window.
 state[target]=points.map(p=>({...p}));which=target;op=target;
 document.querySelectorAll("[data-editor]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.editor===which)));
 document.querySelectorAll("[data-operation]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.operation===op)));
 buildRows();setStatus("Finite intervals imported into diagram "+target.toUpperCase()+".");refresh();
});

return {};
})();
modules["complex.mjs"]=(function(){
const {filtrationPreset,persistence,bettiNumbers,validateFiltration,simplexKey,restrictBarcode,finiteDiagram,removeSimplex,addSimplexWithFaces}=modules["math-core.mjs"];
const {createOrbit,drawComplex,drawBarcode,drawDiagram,exportCanvas}=modules["plots.mjs"];
const $=s=>document.querySelector(s);
let data=filtrationPreset("tetra"),bars=persistence(data.simplices),time=3,dims=[true,true,true,true],barDims=[true,true,true,false],showLabels=false,timer=null;
const canvas=$("#complex"),barcode=$("#barcode"),pd=$("#homology-diagram"),slider=$("#filtration-time");
const orbit=createOrbit(canvas,cam=>drawComplex(canvas,cam,data.vertices,data.simplices,time,dims,showLabels),{az:-Math.PI*58/180,el:Math.PI*24/180});
const maxTime=()=>Math.max(4,...data.simplices.map(s=>s.t));
const status=(msg,error=false)=>{const el=$("#filtration-status");el.textContent=msg;el.classList.toggle('error',error)};
const pdOrbit=createOrbit(pd,cam=>drawDiagram(pd,cam,barDims.flatMap((on,dim)=>on?finiteDiagram(displayedBars(),dim).map(p=>({...p,dim})):[]),"r2"),{az:-Math.PI*58/180,el:Math.PI*24/180});
function displayedBars(){return $("#persistence-scope").value==="full"?bars:restrictBarcode(bars,time)}
function drawPersistence(){
 const shown=displayedBars(),end=maxTime();
 drawBarcode(barcode,shown,time,end,barDims);pdOrbit.render();

}
function redraw(){
 time=Number(slider.value);$("#time-output").value=time.toFixed(2);$("#time-output").textContent=time.toFixed(2);
 const counts=[0,1,2,3].map(k=>data.simplices.filter(s=>s.t<=time&&s.v.length===k+1).length);
 $("#complex-count").textContent=counts[0]+" vertices · "+counts[1]+" edges · "+counts[2]+" triangles · "+counts[3]+" tetrahedra";
 bettiNumbers(bars,time).forEach((n,k)=>$("#betti-"+k).textContent=String(n));orbit.render();drawPersistence();
}
function stop(){if(timer!==null){clearInterval(timer);timer=null}$("#play-filtration").textContent="Play";$("#play-filtration").setAttribute("aria-pressed","false")}
function update(){bars=persistence(data.simplices);slider.max=maxTime();slider.value=Math.min(Number(slider.value),maxTime());populate();redraw()}
function cell(tr,value){const td=document.createElement('td');if(typeof value==='string')td.textContent=value;else td.append(value);tr.append(td);return td}
function numberInput(value,label,step,min,max,action){const inp=document.createElement('input');inp.type='number';inp.step=step;inp.min=min;inp.max=max;inp.value=value;inp.setAttribute('aria-label',label);inp.addEventListener('change',()=>{const v=inp.valueAsNumber;if(!Number.isFinite(v)||v<min||v>max){inp.value=value;status('Enter a value from '+min+' to '+max+'.',true);return}action(v,inp)});return inp}
function populate(){
 const list=$("#birth-rows");list.replaceChildren();
 [...data.simplices].sort((a,b)=>a.v.length-b.v.length||simplexKey(a.v).localeCompare(simplexKey(b.v))).forEach(s=>{
  const tr=document.createElement('tr');const name='{'+s.v.join(', ')+'}';cell(tr,name);
  cell(tr,numberInput(s.t,'Birth of '+name,'any',0,8,(v,inp)=>{const old=s.t;s.t=v;try{validateFiltration(data.simplices);status('');update()}catch{ s.t=old;inp.value=old;status('A face must be born no later than any simplex containing it.',true)}}));
  const del=document.createElement('button');del.type='button';del.className='del';del.textContent='×';del.setAttribute('aria-label','Delete simplex '+name+' and its cofaces');del.title='Delete simplex and its cofaces';del.addEventListener('click',()=>{data.simplices=removeSimplex(data.simplices,s.v);status('Simplex and its cofaces removed.');update()});cell(tr,del);list.append(tr);
 });
 const vertexList=$("#vertex-rows");vertexList.replaceChildren();
 data.vertices.forEach((v,i)=>{let tr=document.createElement('tr');cell(tr,String(i));v.forEach((x,j)=>cell(tr,numberInput(x,'Vertex '+i+' '+['x','y','z'][j],.1,-5,5,(y)=>{data.vertices[i][j]=y;redraw();status('')})));vertexList.append(tr)});
}
let original=structuredClone(data),initialTime=3;
function install(){slider.min=0;slider.max=maxTime();slider.value=initialTime;status('');update();orbit.reset()}
function load(){stop();const key=$("#complex-preset").value;const random=key.startsWith("random-");$("#random-settings").hidden=!random;
 const count=Math.min(12,Math.max(4,Math.round($("#random-count").valueAsNumber||9)));$("#random-count").value=count;
 data=filtrationPreset(key,{count,maxDimension:+$("#random-maxdim").value});original=structuredClone(data);initialTime=random?1.0:3;install()}
function restore(){stop();data=structuredClone(original);install()}
$("#complex-preset").addEventListener("change",load);$("#regenerate-complex").addEventListener("click",load);slider.addEventListener("input",()=>{stop();redraw()});
$("#play-filtration").addEventListener("click",()=>{if(timer!==null){stop();return}if(+slider.value>=+slider.max)slider.value=0;$("#play-filtration").textContent="Pause";$("#play-filtration").setAttribute("aria-pressed","true");timer=setInterval(()=>{slider.value=Math.min(+slider.max,+slider.value+.05);redraw();if(+slider.value>=+slider.max)stop()},55)});
$("#reset-filtration").addEventListener("click",restore);$("#complex-camera-reset").addEventListener("click",orbit.reset);
$("#export-complex").addEventListener("click",()=>exportCanvas(canvas,"simplicial-complex"));
$("#persistence-scope").addEventListener("change",drawPersistence);
document.querySelectorAll("[data-dimension]").forEach(x=>x.addEventListener("change",()=>{dims[+x.dataset.dimension]=x.checked;redraw()}));
document.querySelectorAll("[data-bar-dimension]").forEach(x=>x.addEventListener("change",()=>{barDims[+x.dataset.barDimension]=x.checked;drawPersistence()}));
$("#export-barcode").addEventListener("click",()=>exportCanvas(barcode,"persistence-barcode"));
$("#export-homology-diagram").addEventListener("click",()=>exportCanvas(pd,"persistence-diagram"));
$("#add-vertex").addEventListener("click",()=>{if(data.vertices.length>=16){status('Maximum 16 vertices.',true);return}const i=data.vertices.length;const a=i*2.39996;data.vertices.push([+(1.3*Math.cos(a)).toFixed(2),+(1.3*Math.sin(a)).toFixed(2),0]);data.simplices.push({v:[i],t:Math.round(time*4)/4});status('');update()});
$("#add-simplex").addEventListener("click",()=>{try{const raw=$("#simplex-vertices").value.trim();if(!raw||!/^\d+(?:\s*[, ]\s*\d+)*$/.test(raw))throw new Error('Enter vertex numbers separated by commas or spaces.');const v=raw.split(/[ ,]+/).map(Number);data.simplices=addSimplexWithFaces(data.simplices,v,$("#simplex-birth").valueAsNumber,data.vertices.length);$("#simplex-vertices").value='';status('');update()}catch(e){status(e.message,true)}});

if(typeof ResizeObserver!=="undefined")new ResizeObserver(drawPersistence).observe(barcode);else window.addEventListener("resize",drawPersistence);
window.addEventListener("themechange",redraw);window.addEventListener("labchange",()=>{if(!$("#persistent-homology").hidden)redraw()});
populate();redraw();

return {};
})();
const loading=document.getElementById('lab-loading');if(loading)loading.hidden=true;
}catch(error){console.error('Interactive figures could not initialize:',error);const loading=document.getElementById('lab-loading');if(loading)loading.textContent='The interactive figures could not initialize. Please reload the page.';} })();
