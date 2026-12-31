const root=document.documentElement;
const prefers=matchMedia("(prefers-color-scheme: dark)");
const selector=document.querySelector("#theme-toggle");
let theme="system";
try{const v=localStorage.getItem("cf-theme");if(v==="light"||v==="dark")theme=v}catch{}
function applyTheme(){root.dataset.theme=theme==="system"?(prefers.matches?"dark":"light"):theme;if(selector)selector.value=theme;window.dispatchEvent(new Event("themechange"));}
applyTheme();
selector?.addEventListener("change",()=>{theme=selector.value;try{localStorage.setItem("cf-theme",theme)}catch{}applyTheme()});
prefers.addEventListener("change",()=>{if(theme==="system")applyTheme()});
const menu=document.querySelector("#menu-toggle"),nav=document.querySelector(".nav");
menu?.addEventListener("click",()=>{const open=nav.classList.toggle("open");menu.setAttribute("aria-expanded",String(open));});
document.querySelectorAll(".copy-citation").forEach(btn=>btn.addEventListener("click",async()=>{const val=btn.dataset.citation;try{await navigator.clipboard.writeText(val);const old=btn.textContent;btn.textContent="Copied";setTimeout(()=>btn.textContent=old,1600)}catch{const area=document.createElement("textarea");area.value=val;btn.after(area);area.select();area.focus();}}));
const search=document.querySelector("#paper-search"),kind=document.querySelector("#paper-kind");
function filterPapers(){const q=search?.value.trim().toLowerCase()||"", k=kind?.value||"all";let n=0;document.querySelectorAll(".publication-group").forEach(group=>{let count=0;group.querySelectorAll(".paper").forEach(p=>{const show=(k==="all"||p.dataset.type===k)&&(p.textContent+" "+(p.dataset.topics||"")).toLowerCase().includes(q);p.hidden=!show;if(show){n++;count++;}});group.hidden=!count;});const count=document.getElementById("paper-count");if(count)count.textContent=n+" "+(n===1?"publication":"publications");const no=document.getElementById("no-papers");if(no)no.hidden=n>0;}
search?.addEventListener("input",filterPapers);kind?.addEventListener("change",filterPapers);

// Keep section navigation in sync with scrolling.
const sectionLinks=[...document.querySelectorAll('.local-nav a[href^="#"]')];
if(sectionLinks.length){
 const sections=sectionLinks.map(a=>[a,document.getElementById(a.hash.slice(1))]).filter(([,s])=>s);
 let frame=0;
 function updateSection(){frame=0;const visible=sections.filter(([,s])=>!s.hidden&&s.getClientRects().length);if(!visible.length)return;
  const navBottom=document.querySelector('.local-nav').getBoundingClientRect().bottom;
  const threshold=Math.min(innerHeight*.45,Math.max(130,navBottom+24));
  let selected=visible[0][0];for(const [a,s] of visible)if(s.getBoundingClientRect().top<=threshold)selected=a;
  for(const [a] of sections){a.classList.toggle('active',a===selected);if(a===selected)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')}
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(updateSection)}
 window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);window.addEventListener('hashchange',schedule);
 search?.addEventListener('input',schedule);kind?.addEventListener('change',schedule);schedule();
}

// An incomplete upload must present a useful error rather than an inert lab.
window.addEventListener('load',()=>{
 const notice=document.getElementById('lab-loading');
 if(notice&&!notice.hidden&&notice.textContent.startsWith('Loading'))notice.textContent='The interactive script did not load. Check that the full assets/js folder is available and reload the page.';
});
