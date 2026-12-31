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
