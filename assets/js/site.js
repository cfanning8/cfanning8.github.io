const root=document.documentElement;
let theme;
try{theme=localStorage.getItem("cf-theme")}catch{}
if(theme==="dark"||theme==="light")root.dataset.theme=theme;
const themeButton=document.querySelector("#theme-toggle");
function updateThemeLabel(){if(!themeButton)return;const dark=root.dataset.theme==="dark";themeButton.textContent=dark?"☀":"☾";themeButton.setAttribute("aria-label",dark?"Use light theme":"Use dark theme");}
updateThemeLabel();
themeButton?.addEventListener("click",()=>{root.dataset.theme=root.dataset.theme==="dark"?"light":"dark";try{localStorage.setItem("cf-theme",root.dataset.theme)}catch{}updateThemeLabel();window.dispatchEvent(new Event("themechange"));});
const menu=document.querySelector("#menu-toggle"),nav=document.querySelector(".nav");
menu?.addEventListener("click",()=>{const open=nav.classList.toggle("open");menu.setAttribute("aria-expanded",String(open));});
document.querySelectorAll(".copy-citation").forEach(btn=>btn.addEventListener("click",async()=>{const val=btn.dataset.citation;try{await navigator.clipboard.writeText(val);const old=btn.textContent;btn.textContent="Copied";setTimeout(()=>btn.textContent=old,1600)}catch{const area=document.createElement("textarea");area.value=val;btn.after(area);area.select();area.focus();}}));
const search=document.querySelector("#paper-search"),kind=document.querySelector("#paper-kind");
function filterPapers(){const q=search?.value.trim().toLowerCase()||"", k=kind?.value||"all";let n=0;document.querySelectorAll(".publication-group").forEach(group=>{let count=0;group.querySelectorAll(".paper").forEach(p=>{const show=(k==="all"||p.dataset.type===k)&&(p.textContent+" "+(p.dataset.topics||"")).toLowerCase().includes(q);p.hidden=!show;if(show){n++;count++;}});group.hidden=!count;});const count=document.getElementById("paper-count");if(count)count.textContent=n+" "+(n===1?"publication":"publications");const no=document.getElementById("no-papers");if(no)no.hidden=n>0;}
search?.addEventListener("input",filterPapers);kind?.addEventListener("change",filterPapers);
