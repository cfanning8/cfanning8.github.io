// Numerical routines adapted from the supplied virtual_persistence_diagrams.py.
// A point is {x,y,m}; m is a signed integer. Diagonal points are zero.
export const POS="#dc143c";
export const NEG="#87ceeb";
export const HOMOLOGY_COLORS=["#4785b3","#dc143c","#8b62af","#3e917d"];
export function warp(i,j){const s=1+.48*Math.hypot(i,j)**1.7;return [s*i,s*j];}
const scale=3/Math.max(...Array.from({length:49},(_,k)=>warp(k%7-3,Math.floor(k/7)-3)).flat().map(Math.abs));
export const warpedGrid=Array.from({length:49},(_,k)=>{const i=k%7-3,j=Math.floor(k/7)-3;const [x,y]=warp(i,j).map(v=>v*scale);return {i,j,x,y};});
export const domainSpecs={
 r2:{label:"ℝ² relative to Δ",desc:"Euclidean plane with its diagonal",intervals:true,grid:null,range:3.25,initial:[[-2,.5],[-1,1.5],[.5,2],[1.5,2.7]]},
 z2:{label:"ℤ² relative to Δℤ",desc:"Integer lattice with its diagonal",intervals:true,grid:Array.from({length:49},(_,k)=>({x:k%7-3,y:Math.floor(k/7)-3})),range:3.25,initial:[[-2,0],[-1,1],[0,2],[1,3]]},
 circle:{label:"ℂ relative to S¹",desc:"Complex plane with the unit circle as distinguished subset",intervals:false,grid:null,range:3.25,initial:[[0,0],[2.05,.45],[-.60,2.10],[-2.05,-.65]]},
 proper:{label:"Warped discrete space relative to Δ",desc:"A finite displayed portion of a warped discrete space",intervals:false,grid:warpedGrid,range:3.25,initial:[[-2,-1],[-1,1],[1,2],[2,0]].map(([i,j])=>warp(i,j).map(v=>v*scale))}
};
export function isDistinguished(p,domain){return domain==="circle"?Math.abs(Math.hypot(p.x,p.y)-1)<1e-8:Math.abs(p.x-p.y)<1e-8;}
export function normalize(points,domain="r2"){
 const map=new Map();
 for(const p of points){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isSafeInteger(p.m))throw new Error("Use finite coordinates and integer multiplicities.");if(!p.m||isDistinguished(p,domain))continue;const x=+p.x.toFixed(10),y=+p.y.toFixed(10),key=x+","+y;const prev=map.get(key)||{x,y,m:0};prev.m+=p.m;map.set(key,prev)}
 return [...map.values()].filter(p=>p.m!==0);
}
export const combine=(a,b,sign,domain)=>normalize([...a,...b.map(p=>({...p,m:sign*p.m}))],domain);
export function intervals(points){return normalize(points,"r2").map(p=>{if(p.y<p.x)throw new Error("Interval vectorizations require birth ≤ death.");return {b:p.x,d:p.y,m:p.m}})}
export function rank(ps,s,t){if(t<s)return NaN;return ps.reduce((z,p)=>z+(p.b<=s&&t<p.d?p.m:0),0)}
export const betti=(ps,t)=>rank(ps,t,t);
export function surface(ps,u,v,sigma=.24,power=.2){if(!(sigma>0&&power>0))throw new Error("Bandwidth and weight power must be positive.");let z=0;for(const p of ps){let c=p.d-p.b;z+=p.m*c**power/(2*Math.PI*sigma*sigma)*Math.exp(-((u-p.b)**2+(v-c)**2)/(2*sigma*sigma))}return z}
// Integrate the standard normal density with 8-point Gauss–Legendre
// quadrature over subintervals of length <= 1. Tails beyond +/- 12
// are below floating-point relevance for the plotted values.
const glx=[.1834346424956498,.525532409916329,.7966664774136267,.9602898564975363];
const glw=[.362683783378362,.3137066458778873,.2223810344533745,.1012285362903763];
export function normalMass(lo,hi){lo=Math.max(lo,-12);hi=Math.min(hi,12);if(hi<=lo)return 0;let z=0,n=Math.ceil((hi-lo)/1),h=(hi-lo)/n/2;for(let i=0;i<n;i++){let c=lo+(2*i+1)*h;for(let j=0;j<4;j++)z+=glw[j]*(Math.exp(-.5*(c-h*glx[j])**2)+Math.exp(-.5*(c+h*glx[j])**2))*h;}return z/Math.sqrt(2*Math.PI)}
export function persistenceImage(ps,n=20,sigma=.24,power=.2,rangeB=[-3.25,3.25],rangeP=[0,6.5]){
 const out=Array.from({length:n},()=>Array(n).fill(0)),db=(rangeB[1]-rangeB[0])/n,dp=(rangeP[1]-rangeP[0])/n;
 for(const p of ps){const c=p.d-p.b,w=p.m*c**power;const mass=(i,min,step,center)=>normalMass((min+i*step-center)/sigma,(min+(i+1)*step-center)/sigma);let b=Array.from({length:n},(_,i)=>mass(i,rangeB[0],db,p.b)),v=Array.from({length:n},(_,i)=>mass(i,rangeP[0],dp,c));for(let j=0;j<n;j++)for(let i=0;i<n;i++)out[j][i]+=w*b[i]*v[j]}
 return out;
}
// Graded signed rank integral, NOT a difference of classical landscapes.
export function landscape(ps,t,k=1){
 if(!Number.isInteger(k)||!k)throw new Error("Landscape index must be a nonzero integer.");
 const bands=ps.map(p=>[Math.max(0,Math.min(t-p.b,p.d-t)),p.m]).sort((a,b)=>b[0]-a[0]);let sum=0,z=0;
 for(let i=0;i<bands.length;i++){sum+=bands[i][1];const width=bands[i][0]-(bands[i+1]?.[0]||0);if(k>0&&sum>=k)z+=width;else if(k<0&&sum<=k)z-=width}return z;
}
export function landscapeKnots(ps,a=-3.25,c=3.25){
 const ts=new Set([a,c]);const put=t=>{if(a<t&&t<c)ts.add(t)};
 for(const p of ps){put(p.b);put(p.d);put((p.b+p.d)/2)}
 for(const p of ps)for(const q of ps){const t=(p.b+q.d)/2;if(p.b<=t&&t<=(p.b+p.d)/2&&(q.b+q.d)/2<=t&&t<=q.d)put(t)}
 return [...ts].sort((x,y)=>x-y)
}
export function bettiCurve(ps,a=-3.25,c=3.25){let t=[a,...new Set(ps.flatMap(p=>[p.b,p.d]).filter(x=>a<x&&x<c)),c].sort((x,y)=>x-y);let out=[[a,betti(ps,a)]];for(let i=1;i<t.length;i++){let prev=t[i-1],now=t[i],left=betti(ps,(prev+now)/2);out.push([now,left]);let right=betti(ps,now);if(left!==right)out.push([now,right]);}return out}
// Finite simplicial filtrations, with F2 persistence via column reduction.
export const simplexKey=v=>[...v].sort((a,b)=>a-b).join(",");
export const faces=v=>v.length<=1?[]:v.map((_,i)=>v.filter((__,j)=>i!==j));
export function validateFiltration(simplices){const m=new Map(simplices.map(s=>[simplexKey(s.v),s.t]));if(m.size!==simplices.length)throw new Error("Repeated simplex.");for(const s of simplices){if(!Number.isFinite(s.t))throw new Error("Birth times must be finite.");for(const v of faces(s.v)){let t=m.get(simplexKey(v));if(t===undefined||t>s.t)throw new Error("Every face must appear no later than its simplex.")}}return true}
export function persistence(simplices){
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
export const bettiNumbers=(bars,t)=>[0,1,2,3].map(k=>bars.filter(b=>b.dim===k&&b.birth<=t&&t<b.death).length);
export function filtrationPreset(key,options={}){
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
export function restrictBarcode(bars,t){return bars.filter(b=>b.birth<=t).map(b=>({...b,death:b.death<=t?b.death:Infinity}))}
export function finiteDiagram(bars,dimension){
 const groups=new Map();for(const b of bars){if(b.dim!==dimension||!Number.isFinite(b.death)||!(b.birth<b.death))continue;const key=b.birth+','+b.death;if(!groups.has(key))groups.set(key,{x:b.birth,y:b.death,m:0});groups.get(key).m++}
 return [...groups.values()];
}
export function removeSimplex(simplices,vertices){
 return simplices.filter(s=>!vertices.every(v=>s.v.includes(v)));
}
export function addSimplexWithFaces(simplices,vertices,birth,vertexCount){
 if(!Number.isFinite(birth)||birth<0||birth>8)throw new Error('Birth must be between 0 and 8.');
 if(!vertices.length||vertices.length>4||new Set(vertices).size!==vertices.length||vertices.some(v=>!Number.isInteger(v)||v<0||v>=vertexCount))throw new Error('Enter one to four distinct existing vertex numbers.');
 const next=simplices.map(s=>({v:[...s.v],t:s.t})),map=new Map(next.map(s=>[simplexKey(s.v),s]));
 const simplex=vertices.slice().sort((a,b)=>a-b);if(map.has(simplexKey(simplex)))throw new Error('This simplex already exists.');
 function insert(v){const key=simplexKey(v);if(map.has(key)){if(map.get(key).t>birth)throw new Error('A face has a later birth time.');return}
  for(const f of faces(v))insert(f);const item={v,t:birth};next.push(item);map.set(key,item)}
 insert(simplex);validateFiltration(next);return next;
}
