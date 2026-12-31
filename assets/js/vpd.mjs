import {domainSpecs,normalize,combine,intervals,warpedGrid} from "./math-core.mjs";
import {createOrbit,drawDiagram,drawVector,exportCanvas} from "./plots.mjs";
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
function refresh(){result=getResult();$("#diagram-title").textContent=opLabel();let n=result.reduce((s,p)=>s+Math.abs(p.m),0),positive=result.filter(p=>p.m>0).reduce((s,p)=>s+p.m,0),negative=n-positive;$("#diagram-result").textContent=result.length?result.map(p=>(p.m>0?"+":"")+p.m+" · ("+Number(p.x.toFixed(3))+", "+Number(p.y.toFixed(3))+")").join("  ;  "):"0 (empty support)";$("#support-count").textContent=result.length+" support "+(result.length===1?"point":"points")+" · total +"+positive+" / −"+negative;$("#domain-description").textContent=domainSpecs[domain].desc;orbit.render();showVectorControls();orb2.render();}
function buildRows(){
 table.replaceChildren();const grid=domain==="proper"?warpedGrid:null;$("#coordinate-heading").textContent=grid?"Grid point":domain==="circle"?"Real":"Birth";$("#death-heading").textContent=grid?"":domain==="circle"?"Imaginary":"Death";
 state[which].forEach((p,i)=>{
  let tr=document.createElement("tr");
  function cell(){let d=document.createElement("td");tr.append(d);return d}
  function numeric(field,d){let v=document.createElement("input");v.type="number";v.value=+p[field].toFixed(5);v.step=field==="m"||domain==="z2"?"1":"0.1";v.setAttribute("aria-label",which.toUpperCase()+" point "+(i+1)+" "+({x:domain==="circle"?"real coordinate":"birth",y:domain==="circle"?"imaginary coordinate":"death",m:"multiplicity"}[field]));v.addEventListener("change",()=>{let value=v.valueAsNumber;if(!Number.isFinite(value)||field==="m"&&(!Number.isInteger(value)||Math.abs(value)>128)||field!=="m"&&(Math.abs(value)>(domain==="r2"?8:3)||domain==="z2"&&!Number.isInteger(value))){v.value=+p[field].toFixed(5);setStatus(field==="m"?"Use an integer between −128 and 128.":(domain==="r2"?"Use coordinates in [−8, 8].":"Use valid coordinates in [−3, 3]."),true);return}
   let q={...p,[field]:value};if(domainSpecs[domain].intervals&&q.x>q.y){v.value=+p[field].toFixed(5);setStatus("Birth must not exceed death.",true);return}Object.assign(p,q);setStatus("");refresh()});d.append(v)}
  if(grid){let s=document.createElement("select");s.setAttribute("aria-label",which.toUpperCase()+" point "+(i+1)+" grid vertex");grid.forEach((q,j)=>{let opt=new Option("("+q.i+", "+q.j+")",j);if(Math.hypot(q.x-p.x,q.y-p.y)<1e-7)opt.selected=true;s.add(opt)});s.addEventListener("change",()=>{let q=grid[+s.value];p.x=q.x;p.y=q.y;refresh()});let d=cell();d.colSpan=2;d.append(s)}
  else{numeric("x",cell());numeric("y",cell())}
  numeric("m",cell());
  let del=document.createElement("button");del.type="button";del.className="del";del.textContent="×";del.setAttribute("aria-label","Remove "+which.toUpperCase()+" point "+(i+1));del.addEventListener("click",()=>{state[which].splice(i,1);buildRows();refresh()});cell().append(del);table.append(tr)
 });
}
function showVectorControls(){let valid=domainSpecs[domain].intervals;$("#vector-disabled").hidden=valid;$("#vector-content").hidden=!valid;$("#gaussian-options").hidden=!(kind==="surface"||kind==="image");$("#image-options").hidden=kind!=="image";$("#landscape-options").hidden=kind!=="landscape";$("#vector-camera-reset").hidden=false;}
const descriptions={
 rank:["Signed rank function","ρ(s,t) = ∑ mᵢ · 1{bᵢ ≤ s ≤ t < dᵢ}","For s ≤ t, the sum of the signed multiplicities of the intervals containing s and t."],
 surface:["Signed persistence surface","S(u,v) = ∑ mᵢ (dᵢ−bᵢ)ᵖ φσ(u−bᵢ, v−(dᵢ−bᵢ))","Here φσ is the centered isotropic Gaussian density. The coordinates are birth and persistence."],
 image:["Signed persistence image","Iⱼₖ = ∫pixel S(u,v) du dv","The integral of the persistence surface over a rectangle in birth–persistence coordinates."],
 betti:["Signed Betti curve","β(t) = ρ(t,t)","The signed count of intervals containing t."],
 landscape:["Signed persistence landscape","λₖ(t) = ∫₀∞ 1{ρ(t−h,t+h) ≥ k} dh, k > 0","For negative k, integrate −1 over the region where ρ(t−h,t+h) ≤ k."]
};
function renderVector(cam){
 if(!domainSpecs[domain].intervals)return;
 const desc=descriptions[kind];
 $("#vector-title").textContent=desc[0];$("#vector-formula").textContent=desc[1];$("#vector-explanation").textContent=desc[2];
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
