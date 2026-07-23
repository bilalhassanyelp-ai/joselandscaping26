const $ = id => document.getElementById(id);
const msg = (action, data={}) => new Promise(r => {
  try {
    chrome.runtime.sendMessage({action,...data}, resp => {
      // SW abhi jaga nahi ya band — lastError ko chup-chaap handle karo
      if (chrome.runtime.lastError) { r(null); return; }
      r(resp);
    });
  } catch (e) { r(null); }
});

function parseYelpUrls(t){ if(!t||!t.trim())return[]; return t.replace(/\r/g,'').split('\n').map(l=>l.trim())
  .filter(l=>l.startsWith('http')&&(l.includes('yelp.com')||l.includes('yelp.co.uk')||l.includes('yelp.com.au'))); }
function parseAnyUrls(t){ if(!t)return[]; return [...new Set(t.replace(/\r/g,'').split('\n')
  .map(l=>l.trim().split('?')[0].split('#')[0]).filter(l=>l.startsWith('http')))]; }

document.addEventListener('DOMContentLoaded', async () => {
  const scrapeBtn=$('scrapeBtn'), urlInput=$('urlInput'), urlCount=$('urlCount'), logEl=$('log'),
    statusEl=$('status'), cacheCount=$('cacheCount'), fileInput=$('fileInput'), fileName=$('fileName'),
    addBulkBtn=$('addBulkBtn'), exportBtn=$('exportBtn'), clearDbBtn=$('clearDbBtn'),
    blockedBanner=$('blockedBanner'), blockMsg=$('blockMsg'), resumeBtn=$('resumeBtn'),
    foundBig=$('foundBig'), heroSub=$('heroSub'), live=$('live'),
    cBatch=$('cBatch'), cBlocked=$('cBlocked'), cCache=$('cCache'),
    pLbl=$('pLbl'), pPct=$('pPct'), pBar=$('pBar');
  let fileUrls=[];

  const openTab=$('openTab');
  if(new URLSearchParams(location.search).get('tab')==='1'){document.body.classList.add('tab-mode');openTab.style.display='none';}
  openTab.addEventListener('click',e=>{e.preventDefault();chrome.tabs.create({url:chrome.runtime.getURL('popup.html?tab=1')});});

  const appendLog=m=>{logEl.textContent+=m+'\n';logEl.scrollTop=logEl.scrollHeight;};
  const clearLog=()=>logEl.textContent='';
  const setStatus=m=>statusEl.textContent='● '+m;
  const setRunning=on=>{scrapeBtn.disabled=on;scrapeBtn.innerHTML=on?'<span class="spinner"></span>Running...':'🚀 Start';live.style.display=on?'flex':'none';};
  const refreshCount=async()=>{const r=await msg('getCount');if(r){cacheCount.textContent=`(${r.count.toLocaleString()})`;cCache.textContent=r.count>999?(r.count/1000).toFixed(1)+'k':r.count;}};

  function applyStatus(s){
    setStatus(s);
    const found=s.match(/Found:\s*(\d+)/i); if(found)foundBig.textContent=(+found[1]).toLocaleString();
    const blk=s.match(/Blocked:\s*(\d+)/i); if(blk)cBlocked.textContent=blk[1];
    const batch=s.match(/(?:Batch|Photos)\s*(\d+)\/(\d+)/i);
    if(batch){cBatch.textContent=batch[1]+'/'+batch[2];pLbl.textContent='Batch '+batch[1]+'/'+batch[2];
      const pct=Math.round(batch[1]/batch[2]*100);pPct.textContent=pct+'%';pBar.style.width=pct+'%';}
    const a=s.match(/Active:\s*(\d+)/i);
    if(a){foundBig.textContent=(+a[1]).toLocaleString();heroSub.textContent='active businesses found';}
    else{const inb=s.match(/\|\s*(\d+)\/(\d+)\s*\|/);if(inb)heroSub.textContent=`processing ${inb[1]}/${inb[2]}`;}
  }

  function showBlocked(found,active,phase){
    setRunning(false);
    blockMsg.innerHTML=`7 consecutive blocks — ${phase===1?`Search: ${found||0} mile`:`Photo: ${active||0} active safe`}.<br><b>IP/VPN fix karo phir Resume.</b>`;
    blockedBanner.style.display='block'; heroSub.textContent='⛔ blocked — fix IP & resume';
  }
  const hideBlocked=()=>blockedBanner.style.display='none';

  chrome.runtime.onMessage.addListener(req=>{
    if(req.action==='logUpdate') appendLog(req.message);
    if(req.action==='statusUpdate') applyStatus(req.message);
    if(req.action==='blocked'){setRunning(false);showBlocked(req.found,req.active,req.phase);}
    if(req.action==='scrapeDone'){setRunning(false);if(!req.blocked)hideBlocked();refreshCount();heroSub.textContent='✅ done';
      if(permMode&&permMode.style.display!=='none')renderGroups();}
  });

  const running=await msg('isRunning');
  if(running&&running.running){setRunning(true);setStatus('Running in background...');}
  const hasResume=await msg('hasResume');
  if(hasResume&&hasResume.has)showBlocked(hasResume.found||0,hasResume.active||0,hasResume.phase||1);
  await refreshCount();

  urlInput.addEventListener('input',()=>{urlCount.textContent=`${parseYelpUrls(urlInput.value).length} URLs`;});
  // URLs auto-save/restore band — har baar manually daalni hain

  scrapeBtn.addEventListener('click',async()=>{const urls=parseYelpUrls(urlInput.value);
    if(!urls.length){alert('No valid Yelp URLs found');return;}
    hideBlocked();setRunning(true);clearLog();setStatus('Starting...');foundBig.textContent='0';
    await msg('startScrape',{urls});});

  resumeBtn.addEventListener('click',async()=>{hideBlocked();setRunning(true);appendLog('▶️ Resuming...');setStatus('Resuming...');await msg('resumeScrape');});

  // ─── MODE SWITCHING (Temporary / Permanent) ───────────────────────────────
  const tabTemp=$('tabTemp'), tabPerm=$('tabPerm'), tempMode=$('tempMode'), permMode=$('permMode');
  const permInput=$('permInput'), permCount=$('permCount'), savePermBtn=$('savePermBtn'),
        permGroups=$('permGroups'), clearPermBtn=$('clearPermBtn');

  function showMode(which){
    if(which==='perm'){tabPerm.classList.add('active');tabTemp.classList.remove('active');
      permMode.style.display='block';tempMode.style.display='none';renderGroups();}
    else{tabTemp.classList.add('active');tabPerm.classList.remove('active');
      tempMode.style.display='block';permMode.style.display='none';}
  }
  tabTemp.addEventListener('click',()=>showMode('temp'));
  tabPerm.addEventListener('click',()=>showMode('perm'));

  permInput.addEventListener('input',()=>{permCount.textContent=`${parseYelpUrls(permInput.value).length} URLs`;});

  savePermBtn.addEventListener('click',async()=>{
    const urls=parseYelpUrls(permInput.value);
    if(!urls.length){alert('No valid Yelp URLs');return;}
    const r=await msg('savePermanent',{urls});
    appendLog(`💾 Saved ${urls.length} URLs → ${r.groups} groups (1000 each)`);
    permInput.value='';permCount.textContent='0 URLs';
    renderGroups();
  });

  clearPermBtn.addEventListener('click',async()=>{
    if(!confirm('Clear all permanent groups?'))return;
    await msg('clearPermanent');renderGroups();appendLog('🗑 Permanent cleared');
  });

  async function renderGroups(){
    const p=await msg('getPermanent');
    if(!p||!p.groups){permGroups.innerHTML='';clearPermBtn.style.display='none';return;}
    clearPermBtn.style.display=p.groups>0?'block':'none';
    let html='';
    for(let i=0;i<p.groups;i++){
      const done=p.done[i];
      html+=`<button class="groupBtn${done?' done':''}" data-idx="${i}"${done?' disabled':''}>
        <span class="gnum">Group ${i+1}</span>
        <span class="gsize">${p.sizes[i]} URLs${done?' ✓':''}</span></button>`;
    }
    permGroups.innerHTML=html;
    permGroups.querySelectorAll('.groupBtn:not(.done)').forEach(btn=>{
      btn.addEventListener('click',async()=>{
        const idx=+btn.dataset.idx;
        hideBlocked();setRunning(true);clearLog();setStatus('Starting group '+(idx+1)+'...');foundBig.textContent='0';
        appendLog(`▶️ Group ${idx+1} processing...`);
        await msg('runPermanentGroup',{index:idx});
      });
    });
  }

  fileInput.addEventListener('change',()=>{const f=fileInput.files&&fileInput.files[0];
    if(!f){fileUrls=[];fileName.textContent='';addBulkBtn.disabled=true;return;}
    const rd=new FileReader();rd.onload=()=>{fileUrls=parseAnyUrls(String(rd.result));
      fileName.textContent=`${f.name} — ${fileUrls.length} URLs`;addBulkBtn.disabled=!fileUrls.length;};
    rd.onerror=()=>{fileName.textContent='Could not read file';fileUrls=[];addBulkBtn.disabled=true;};rd.readAsText(f);});

  addBulkBtn.addEventListener('click',async()=>{if(!fileUrls.length){alert('Choose a .txt file first');return;}
    addBulkBtn.disabled=true;addBulkBtn.textContent='Adding...';
    const r=await msg('addUrls',{urls:fileUrls});cacheCount.textContent=`(${r.total.toLocaleString()})`;
    appendLog(`✅ Cached: ${r.added} | Total: ${r.total}`);setStatus(`Cache: ${r.total}`);
    fileUrls=[];fileInput.value='';fileName.textContent='';addBulkBtn.textContent='+ Add to Cache';addBulkBtn.disabled=true;refreshCount();});

  exportBtn.addEventListener('click',async()=>{const r=await msg('exportCache');
    if(!r||!r.urls.length){alert('Cache is empty');return;}
    const b=new Blob([r.urls.join('\n')],{type:'text/plain'});const a=document.createElement('a');
    a.href=URL.createObjectURL(b);a.download=`cache_export_${Date.now()}.txt`;a.click();appendLog(`📤 Exported: ${r.urls.length}`);});

  const copyBtn=document.getElementById('copyResultBtn');
  if(copyBtn) copyBtn.addEventListener('click',async()=>{
    const r=await msg('getLastResult');
    if(!r||!r.text){alert('Abhi koi result nahi');return;}
    try{await navigator.clipboard.writeText(r.text);const o=copyBtn.textContent;copyBtn.textContent='✅ Copied!';
      setTimeout(()=>copyBtn.textContent=o,1500);}catch(e){alert('Copy fail');}
  });
  const viewerBtn=document.getElementById('viewerBtn');
  if(viewerBtn) viewerBtn.addEventListener('click',()=>chrome.tabs.create({url:chrome.runtime.getURL('viewer.html')}));

  clearDbBtn.addEventListener('click',async()=>{if(!confirm('Clear all cached data?'))return;
    try{await msg('clearCache');clearLog();hideBlocked();setStatus('Cleared');cacheCount.textContent='(0)';
      cCache.textContent='0';foundBig.textContent='0';cBlocked.textContent='0';cBatch.textContent='–';
      pBar.style.width='0%';pPct.textContent='0%';setTimeout(refreshCount,300);}catch(e){setStatus('Failed');}});
});
