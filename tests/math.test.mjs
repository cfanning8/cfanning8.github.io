import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {normalize,combine,rank,betti,surface,persistenceImage,normalMass,landscape,landscapeKnots,bettiCurve,filtrationPreset,persistence,bettiNumbers,validateFiltration} from "../assets/js/math-core.mjs";
const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol, a+" differs from "+b);
test("formal differences cancel, and the distinguished subset is zero",()=>{assert.deepEqual(combine([{x:0,y:2,m:2}],[{x:0,y:2,m:1}],-1,"r2"),[{x:0,y:2,m:1}]);assert.deepEqual(normalize([{x:1,y:1,m:3}], "r2"),[]);assert.deepEqual(normalize([{x:1,y:0,m:2}], "circle"),[]);assert.deepEqual(normalize([{x:0,y:2,m:3},{x:0,y:2,m:-3}]),[])});
const p=[{b:0,d:2,m:2},{b:1,d:3,m:-1}];
test("rank and signed Betti boundaries",()=>{assert.equal(rank(p,0,1),2);assert.equal(rank(p,0,2),0);assert.ok(Number.isNaN(rank(p,1,0)));assert.deepEqual([0,1,1.9,2,3].map(t=>betti(p,t)),[2,1,1,-1,0]);assert.deepEqual(bettiCurve([{b:0,d:2,m:-1}],-1,3),[[-1,0],[0,0],[0,-1],[2,-1],[2,0],[3,0]])});
test("surface and exact-pixel mass agree with signed Gaussian formula",()=>{const sig=.24,pow=.2,peak=2**pow/(2*Math.PI*sig**2);close(surface([{b:0,d:2,m:-1}],0,2,sig,pow),-peak);close(normalMass(-1,1),.6826894921370859,1e-12);close(normalMass(-12,12),1,1e-12);for(let n of [40,80]){const im=persistenceImage([{b:0,d:2,m:-1}],n,sig,pow,[-5,5],[-3,7]);close(im.flat().reduce((s,z)=>s+z,0),-(2**pow),1e-11);assert.ok(im.flat().every(v=>v<=0));}});
test("signed graded rank integral, including nested examples and multiplicities",()=>{assert.equal(landscape([{b:0,d:6,m:1},{b:2,d:4,m:-1}],3,1),2);assert.equal(landscape([{b:0,d:6,m:1},{b:2,d:4,m:-1}],3,-1),0);assert.equal(landscape([{b:0,d:6,m:-1},{b:2,d:4,m:1}],3,-1),-2);assert.equal(landscape([{b:0,d:2,m:2}],1,2),1);assert.equal(landscape([{b:0,d:2,m:2}],1,3),0);assert.throws(()=>landscape(p,1,0))});
test("landscape layers sum to signed tent sum and negate by opposite index",()=>{let ps=[{b:-2,d:.5,m:-2},{b:-1,d:2,m:3},{b:.1,d:2.8,m:-1},{b:1,d:3,m:2}];let n=ps.map(p=>({...p,m:-p.m}));for(let t=-3;t<=3;t+=.07){let sum=0;for(let k=-3;k<=5;k++){if(!k)continue;const v=landscape(ps,t,k);sum+=v;close(v,-landscape(n,t,-k))}close(sum,ps.reduce((a,p)=>a+p.m*Math.max(0,Math.min(t-p.b,p.d-t)),0));}const knots=landscapeKnots(ps);for(let k of [-2,-1,1,2])for(let i=1;i<knots.length;i++){let a=knots[i-1],b=knots[i];close(landscape(ps,(a+b)/2,k),(landscape(ps,a,k)+landscape(ps,b,k))/2)}});
test("tetrahedral boundary, then solid tetrahedron",()=>{let q=filtrationPreset("tetra"),bars=persistence(q.simplices);assert.deepEqual(bettiNumbers(bars,0),[4,0,0,0]);assert.deepEqual(bettiNumbers(bars,2),[1,3,0,0]);assert.deepEqual(bettiNumbers(bars,3),[1,0,1,0]);assert.deepEqual(bettiNumbers(bars,4),[1,0,0,0]);assert.ok(bars.some(b=>b.dim===2&&b.birth===3&&b.death===4));});
test("cycle is filled by cone, octahedral surface by solid",()=>{for(let [k,t,dim,death] of [["cycle",1,1,3],["octa",2,2,4]]){const bars=persistence(filtrationPreset(k).simplices);assert.equal(bettiNumbers(bars,t)[dim],1);assert.equal(bettiNumbers(bars,death)[dim],0)}});
test("invalid filtrations are rejected",()=>{assert.throws(()=>validateFiltration([{v:[0],t:0},{v:[1],t:2},{v:[0,1],t:1}]))});
test("matches independent SciPy fixtures",()=>{const f=JSON.parse(fs.readFileSync(new URL("./reference-fixtures.json",import.meta.url)));for(const q of f.cases){for(const p of q.samples){close(rank(q.ps,p.s,p.t),p.rank);close(surface(q.ps,p.s,p.t-p.s,q.sigma,q.power),p.surface,1e-10);for(const [k,v] of Object.entries(p.layers))close(landscape(q.ps,p.s,+k),v,1e-11)}const im=persistenceImage(q.ps,q.n,q.sigma,q.power);for(let j=0;j<q.n;j++)for(let i=0;i<q.n;i++)close(im[j][i],q.image[j][i],2e-11)}});

import {restrictBarcode,finiteDiagram,removeSimplex,addSimplexWithFaces} from "../assets/js/math-core.mjs";
test("prefix barcodes agree with independent reduction at each filtration value",()=>{
 for(const key of ["tetra","cycle","octa"]){
  const {simplices}=filtrationPreset(key);
  const bars=persistence(simplices);
  for(const t of [0,.5,1,1.5,2,3,4]){
   assert.deepEqual(restrictBarcode(bars,t),persistence(simplices.filter(s=>s.t<=t)),key+" "+t);
  }
 }
});
test("finite transfer preserves coordinates and multiplicity, omits essential classes and other dimensions",()=>{
 const bars=[{dim:1,birth:.25,death:2.75},{dim:1,birth:.25,death:2.75},{dim:1,birth:1,death:Infinity},{dim:0,birth:0,death:1}];
 assert.deepEqual(finiteDiagram(bars,1),[{x:.25,y:2.75,m:2}]);
 assert.deepEqual(finiteDiagram(bars,2),[]);
});
test("adding tetrahedron inserts its faces and rejects later faces without mutating input",()=>{
 const original=[{v:[0],t:0},{v:[1],t:0},{v:[2],t:0},{v:[3],t:0}];
 const next=addSimplexWithFaces(original,[3,2,1,0],2,4);
 assert.equal(next.length,15);assert.ok(validateFiltration(next));assert.equal(original.length,4);
 assert.throws(()=>addSimplexWithFaces([{v:[0],t:2}],[0,1],1,2));
 assert.throws(()=>addSimplexWithFaces(original,[0,0],2,4));
});
test("deleting a face removes all cofaces while keeping the remaining filtration valid",()=>{
 const {simplices}=filtrationPreset("tetra");const remaining=removeSimplex(simplices,[0,1]);
 assert.equal(remaining.length,11);assert.ok(validateFiltration(remaining));assert.ok(remaining.every(s=>!(s.v.includes(0)&&s.v.includes(1))));
});

test('additional examples are valid simplicial filtrations',()=>{
 for(const key of ['triangle','square','annulus','suspension']){
  const d=filtrationPreset(key);
  assert.equal(validateFiltration(d.simplices),true);
 }
 assert.deepEqual(bettiNumbers(persistence(filtrationPreset('annulus').simplices),3),[1,1,0,0]);
 assert.deepEqual(bettiNumbers(persistence(filtrationPreset('suspension').simplices),3),[1,0,1,0]);
});
test('random Vietoris–Rips filtration uses simplex diameters and includes every face',()=>{
 let state=123;
 const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
 for(const key of ['random-square','random-ball','random-circle','random-sphere']){
  const d=filtrationPreset(key,{count:6,maxDimension:2,random});
  assert.equal(d.vertices.length,6);assert.equal(d.simplices.length,41);
  assert.equal(validateFiltration(d.simplices),true);
  for(const s of d.simplices){
   let r=0;
   for(const i of s.v)for(const j of s.v)r=Math.max(r,Math.hypot(...d.vertices[i].map((x,k)=>x-d.vertices[j][k])));
   assert.equal(s.t,r);
  }
 }
});
