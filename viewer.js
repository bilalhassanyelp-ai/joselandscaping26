const GIST_ID='02c8d20c85ba0218da6c871d9f914a00';
const GIST_TOKEN='PASTE_YOUR_GITHUB_TOKEN_HERE';
const GIST_FILE='results.json';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function colHtml(name,cls,urls){
  return `<div class="col ${cls}"><h3><span class="dot"></span>${name}</h3>
    <div class="cnt">${urls.length} URLs</div>
    <div class="list">${urls.map(u=>`<a class="u" href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>`).join('')||'<div class="u">—</div>'}</div>
    <button class="copy" data-urls='${esc(JSON.stringify(urls))}'>📋 Copy ${name}</button></div>`;
}

function cp(urls){navigator.clipboard.writeText(urls.join('\n')).then(()=>alert('Copied '+urls.length+' URLs'));}

async function load(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="loading"><div class="spin"></div></div>';
  try{
    const r=await fetch('https://api.github.com/gists/'+GIST_ID,{headers:{'Authorization':'Bearer '+GIST_TOKEN,'Accept':'application/vnd.github+json'}});
    const j=await r.json();
    let runs=[];
    try{const content=j.files&&j.files[GIST_FILE]&&j.files[GIST_FILE].content;if(content)runs=(JSON.parse(content).runs)||[];}catch(e){}
    if(!runs.length){c.innerHTML='<div class="empty">Abhi koi result nahi aaya.</div>';return;}
    c.innerHTML=runs.map(run=>`<div class="run">
      <div class="rhead"><span class="rdate">📅 ${esc(run.date)}</span><span class="rtot">${run.total} active</span></div>
      <div class="cols">${colHtml('JEFF','jeff',run.jeff||[])}${colHtml('ROY','roy',run.roy||[])}</div>
    </div>`).join('');
    // copy buttons — event delegation (no inline onclick)
    c.querySelectorAll('.copy').forEach(btn=>{
      btn.addEventListener('click',()=>{
        try{cp(JSON.parse(btn.dataset.urls));}catch(e){}
      });
    });
  }catch(e){c.innerHTML='<div class="empty">Load nahi hua. Refresh dabao.</div>';}
}

document.addEventListener('DOMContentLoaded',()=>{
  const rb=document.getElementById('refreshBtn');
  if(rb)rb.addEventListener('click',load);
  load();
  setInterval(load,60000);
});
