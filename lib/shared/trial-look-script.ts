// The heading trial's flags before the first paint (ui-jobs 1193; trial-look.ts).

export const TRIAL_KEY = "rails-heading-trial";

/** Sets the two flags before the first paint. */
export const TRIAL_LOOK_SCRIPT = `(function(){try{var d=document.documentElement.dataset,q=new URLSearchParams(location.search),s=JSON.parse(localStorage.getItem('${TRIAL_KEY}')||'{}'),l=q.get('look')||s.look,g=q.get('ground')||s.ground;d.look=l==='today'?'today':'new';d.ground=g==='blue'?'blue':'black';localStorage.setItem('${TRIAL_KEY}',JSON.stringify({look:d.look,ground:d.ground}))}catch(e){}})()`;
