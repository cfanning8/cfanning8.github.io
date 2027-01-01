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

// Match anchor offsets to the actual sticky header and section navigation.
const localNav=document.querySelector('.local-nav');
const sectionLinks=[...document.querySelectorAll('.local-nav a[href^="#"]')];
if(sectionLinks.length){
 const sections=sectionLinks.map(a=>[a,document.getElementById(a.hash.slice(1))]).filter(([,s])=>s);
 let frame=0,clicked=null;
 function offset(){
  const header=document.querySelector('.site-header').getBoundingClientRect().height;
  const style=getComputedStyle(localNav);
  const horizontal=style.position==='sticky'&&style.flexDirection!=='column';
  return header+(horizontal?localNav.getBoundingClientRect().height+10:0)+16;
 }
 function layout(){root.style.scrollPaddingTop=offset()+'px'}
 function activate(selected){for(const [a] of sections){a.classList.toggle('active',a===selected);if(a===selected)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')}}
 function updateSection(){frame=0;layout();const visible=sections.filter(([,s])=>!s.hidden&&s.getClientRects().length);if(!visible.length)return;
  const threshold=offset()+8;
  if(clicked&&Math.abs(scrollY-clicked.y)<3){activate(clicked.a);return}
  clicked=null;
  let selected=visible[0][0];for(const [a,s] of visible)if(s.getBoundingClientRect().top<=threshold)selected=a;
  if(scrollY+innerHeight>=document.documentElement.scrollHeight-3)selected=visible.at(-1)[0];
  activate(selected)
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(updateSection)}
 function select(a,s,push=true){if(s.hidden)return;layout();if(push)history.pushState(null,'',a.hash);s.scrollIntoView({behavior:'instant',block:'start'});clicked={a,y:scrollY};activate(a)}
 for(const [a,s] of sections)a.addEventListener('click',e=>{e.preventDefault();select(a,s)});
 window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',()=>{clicked=null;schedule()});
 window.addEventListener('hashchange',()=>{const match=sections.find(([a])=>a.hash===location.hash);if(match)select(...match,false);else schedule()});
 search?.addEventListener('input',()=>{clicked=null;schedule()});kind?.addEventListener('change',()=>{clicked=null;schedule()});
 layout();const initial=sections.find(([a])=>a.hash===location.hash);if(initial)select(...initial,false);else schedule();
}
// An incomplete upload must present a useful error rather than an inert lab.
window.addEventListener('load',()=>{
 const notice=document.getElementById('lab-loading');
 if(notice&&!notice.hidden&&notice.textContent.startsWith('Loading'))notice.textContent='The interactive script did not load. Check that the full assets/js folder is available and reload the page.';
});
