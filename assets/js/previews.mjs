import {createOrbit,drawDiagram,drawComplex} from "./plots.mjs";
import {filtrationPreset} from "./math-core.mjs";
const example=[{x:-2,y:.5,m:2},{x:-1,y:1.5,m:-1},{x:.5,y:2,m:1},{x:1.5,y:2.7,m:-2}];
for(const canvas of document.querySelectorAll("[data-preview]")){
 const render=cam=>{if(canvas.dataset.preview==="vpd")drawDiagram(canvas,cam,example,"r2",{ticks:canvas.id==="hero-canvas",pointLabels:false});else{const d=filtrationPreset("tetra");drawComplex(canvas,cam,d.vertices,d.simplices,3,[true,true,true,false],false)}};
 if(canvas.id==="hero-canvas")createOrbit(canvas,render,{az:-58*Math.PI/180,el:24*Math.PI/180,zoom:1});else{let cam={az:-58*Math.PI/180,el:24*Math.PI/180,zoom:1};new ResizeObserver(()=>render(cam)).observe(canvas);window.addEventListener("themechange",()=>render(cam))}
}
