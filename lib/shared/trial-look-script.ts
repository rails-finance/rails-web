// The heading trial's flags before the first paint (ui-jobs 1193; trial-look.ts).

export const TRIAL_KEY = "rails-heading-trial";

/** Sets the two flags before the first paint, and the theme to dark where none
 *  was chosen yet (next-themes reads the same key after this script). The dark
 *  page's browser bar takes the ground's colour. */
export const TRIAL_LOOK_SCRIPT = `(function(){try{var d=document.documentElement.dataset,q=new URLSearchParams(location.search),s=JSON.parse(localStorage.getItem('${TRIAL_KEY}')||'{}'),l=q.get('look')||s.look,g=q.get('ground')||s.ground;d.look=l==='today'?'today':'new';d.ground=g==='blue'?'blue':'black';localStorage.setItem('${TRIAL_KEY}',JSON.stringify({look:d.look,ground:d.ground}));if(!localStorage.getItem('theme'))localStorage.setItem('theme','dark');var bar=function(){document.querySelectorAll('meta[name="theme-color"][media*="dark"]').forEach(function(m){m.content=d.ground==='black'?'#000000':'#171b24'})};bar();document.addEventListener('DOMContentLoaded',bar)}catch(e){}})()`;
