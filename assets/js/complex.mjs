import {filtrationPreset,persistence,bettiNumbers,validateFiltration,simplexKey,restrictBarcode,finiteDiagram,removeSimplex,addSimplexWithFaces} from "./math-core.mjs";
import {createOrbit,drawComplex,drawBarcode,drawDiagram,exportCanvas} from "./plots.mjs";
const $=s=>document.querySelector(s);
let data=filtrationPreset("tetra"),bars=persistence(data.simplices),time=3,dims=[true,true,true,true],barDims=[true,true,true,false],showLabels=true,timer=null;
const canvas=$("#complex"),barcode=$("#barcode"),pd=$("#homology-diagram"),slider=$("#filtration-time");
const orbit=createOrbit(canvas,cam=>drawComplex(canvas,cam,data.vertices,data.simplices,time,dims,showLabels),{az:-Math.PI*58/180,el:Math.PI*24/180});
const maxTime=()=>Math.max(4,...data.simplices.map(s=>s.t));
const status=(msg,error=false)=>{const el=$("#filtration-status");el.textContent=msg;el.classList.toggle('error',error)};
const pdOrbit=createOrbit(pd,cam=>drawDiagram(pd,cam,finiteDiagram(displayedBars(),Number($("#transfer-dimension").value)),"r2"),{az:-Math.PI*58/180,el:Math.PI*24/180});
function displayedBars(){return $("#persistence-scope").value==="full"?bars:restrictBarcode(bars,time)}
function drawPersistence(){
 const shown=displayedBars(),end=maxTime();
 drawBarcode(barcode,shown,time,end,barDims);pdOrbit.render();
 const dimension=Number($("#transfer-dimension").value);
 const essential=shown.filter(b=>b.dim===dimension&&!Number.isFinite(b.death));
 const groups=new Map();for(const b of essential)groups.set(b.birth,(groups.get(b.birth)||0)+1);
 $("#essential-intervals").textContent=essential.length?"Intervals with no observed death: "+[...groups].map(([b,n])=>"["+b+", ∞)"+(n>1?" × "+n:"")).join(", "):"No intervals at infinity.";
 const prefix=$("#persistence-scope").value!=="full";
 $("#persistence-note").textContent=prefix?"Intervals with no observed death are shown at infinity.":"Dashed line: current filtration parameter.";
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
  cell(tr,numberInput(s.t,'Birth of '+name,.25,0,8,(v,inp)=>{const old=s.t;s.t=v;try{validateFiltration(data.simplices);status('');update()}catch{ s.t=old;inp.value=old;status('A face must be born no later than any simplex containing it.',true)}}));
  const del=document.createElement('button');del.type='button';del.className='del';del.textContent='×';del.setAttribute('aria-label','Delete simplex '+name+' and its cofaces');del.title='Delete simplex and its cofaces';del.addEventListener('click',()=>{data.simplices=removeSimplex(data.simplices,s.v);status('Simplex and its cofaces removed.');update()});cell(tr,del);list.append(tr);
 });
 const vertexList=$("#vertex-rows");vertexList.replaceChildren();
 data.vertices.forEach((v,i)=>{let tr=document.createElement('tr');cell(tr,String(i));v.forEach((x,j)=>cell(tr,numberInput(x,'Vertex '+i+' '+['x','y','z'][j],.1,-5,5,(y)=>{data.vertices[i][j]=y;redraw();status('')})));vertexList.append(tr)});
}
function load(){stop();data=filtrationPreset($("#complex-preset").value);slider.min=0;slider.value=3;status('');update();orbit.reset()}
$("#complex-preset").addEventListener("change",load);slider.addEventListener("input",()=>{stop();redraw()});
$("#play-filtration").addEventListener("click",()=>{if(timer!==null){stop();return}if(+slider.value>=+slider.max)slider.value=0;$("#play-filtration").textContent="Pause";$("#play-filtration").setAttribute("aria-pressed","true");timer=setInterval(()=>{slider.value=Math.min(+slider.max,+slider.value+.05);redraw();if(+slider.value>=+slider.max)stop()},55)});
$("#reset-filtration").addEventListener("click",load);$("#complex-camera-reset").addEventListener("click",orbit.reset);
$("#export-complex").addEventListener("click",()=>exportCanvas(canvas,"simplicial-complex"));
$("#persistence-scope").addEventListener("change",drawPersistence);$("#transfer-dimension").addEventListener("change",()=>{drawPersistence();});
document.querySelectorAll("[data-dimension]").forEach(x=>x.addEventListener("change",()=>{dims[+x.dataset.dimension]=x.checked;redraw()}));
document.querySelectorAll("[data-bar-dimension]").forEach(x=>x.addEventListener("change",()=>{barDims[+x.dataset.barDimension]=x.checked;drawPersistence()}));
$("#vertex-labels").addEventListener("change",e=>{showLabels=e.target.checked;redraw()});
$("#export-barcode").addEventListener("click",()=>exportCanvas(barcode,"persistence-barcode"));
$("#export-homology-diagram").addEventListener("click",()=>exportCanvas(pd,"persistence-diagram"));
$("#add-vertex").addEventListener("click",()=>{if(data.vertices.length>=16){status('Maximum 16 vertices.',true);return}const i=data.vertices.length;const a=i*2.39996;data.vertices.push([+(1.3*Math.cos(a)).toFixed(2),+(1.3*Math.sin(a)).toFixed(2),0]);data.simplices.push({v:[i],t:Math.round(time*4)/4});status('');update()});
$("#add-simplex").addEventListener("click",()=>{try{const raw=$("#simplex-vertices").value.trim();if(!raw||!/^\d+(?:\s*[, ]\s*\d+)*$/.test(raw))throw new Error('Enter vertex numbers separated by commas or spaces.');const v=raw.split(/[ ,]+/).map(Number);data.simplices=addSimplexWithFaces(data.simplices,v,$("#simplex-birth").valueAsNumber,data.vertices.length);$("#simplex-vertices").value='';status('');update()}catch(e){status(e.message,true)}});
for(const which of ['a','b'])$("#transfer-"+which).addEventListener("click",()=>{const points=finiteDiagram(displayedBars(),Number($("#transfer-dimension").value));window.dispatchEvent(new CustomEvent('transferdiagram',{detail:{which,points}}));location.hash='virtual-persistence-diagrams'});
if(typeof ResizeObserver!=="undefined")new ResizeObserver(drawPersistence).observe(barcode);else window.addEventListener("resize",drawPersistence);
window.addEventListener("themechange",redraw);window.addEventListener("labchange",()=>{if(!$("#persistent-homology").hidden)redraw()});
populate();redraw();
