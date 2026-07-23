// Business Finder - Background Service Worker

console.log('Business Finder background loaded');

// ═══ SHARED PAGE (GitHub Gist) — result auto-send, Jeff/Roy split ═══
// ⚠️ NECHE apna naya token daalo (revoke purana!). Sirf 'gist' scope chahiye.
const GIST_ID    = '02c8d20c85ba0218da6c871d9f914a00';
const GIST_TOKEN = 'PASTE_YOUR_GITHUB_TOKEN_HERE';
const GIST_FILE  = 'results.json';
const GIST_URL   = 'https://api.github.com/gists/' + GIST_ID;

function gistHeaders() {
  return {
    'Authorization': 'Bearer ' + GIST_TOKEN,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
}

function splitJeffRoy(urls) {
  const half = Math.ceil(urls.length / 2);
  return { jeff: urls.slice(0, half), roy: urls.slice(half) };
}

async function sendToBin(urls) {
  const { jeff, roy } = splitJeffRoy(urls);
  const now = new Date();
  const stamp = now.toLocaleString('en-PK', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });
  // pehle purana data lo (neeche add karne ke liye)
  let runs = [];
  try {
    const r = await fetch(GIST_URL, { headers: gistHeaders() });
    if (r.ok) {
      const j = await r.json();
      const content = j.files && j.files[GIST_FILE] && j.files[GIST_FILE].content;
      if (content) { try { runs = (JSON.parse(content).runs) || []; } catch (e) {} }
    }
  } catch (e) {}
  // naya run SABSE UPAR (taake latest sabse pehle dikhe); viewer purane neeche dikhata hai
  runs.unshift({ date: stamp, total: urls.length, jeff, roy });
  if (runs.length > 60) runs = runs.slice(0, 60); // last 60 runs
  const res = await fetch(GIST_URL, {
    method: 'PATCH',
    headers: gistHeaders(),
    body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify({ runs }, null, 2) } } })
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return true;
}



// ─── IndexedDB ────────────────────────────────────────────────────────────────
let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) return resolve(db);
    const req = indexedDB.open('YelpScraperDB', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains('scrapedBusinesses')) {
        const s = d.createObjectStore('scrapedBusinesses', { keyPath: 'url' });
        s.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
  });
}

async function isScraped(url) {
  const d = await openDB();
  return new Promise((res, rej) => {
    const req = d.transaction(['scrapedBusinesses'], 'readonly').objectStore('scrapedBusinesses').get(url);
    req.onsuccess = () => res(!!req.result);
    req.onerror = () => rej(req.error);
  });
}

async function saveBusiness(url) {
  const d = await openDB();
  return new Promise((res, rej) => {
    const req = d.transaction(['scrapedBusinesses'], 'readwrite').objectStore('scrapedBusinesses').put({ url, timestamp: Date.now() });
    req.onsuccess = () => res();
    req.onerror = () => rej(req.error);
  });
}

async function getCount() {
  const d = await openDB();
  return new Promise((res, rej) => {
    const req = d.transaction(['scrapedBusinesses'], 'readonly').objectStore('scrapedBusinesses').count();
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function getAllUrls() {
  const d = await openDB();
  return new Promise((res, rej) => {
    const req = d.transaction(['scrapedBusinesses'], 'readonly').objectStore('scrapedBusinesses').getAll();
    req.onsuccess = () => res(req.result.map(r => r.url));
    req.onerror = () => rej(req.error);
  });
}

async function clearAll() {
  const d = await openDB();
  return new Promise((res, rej) => {
    const req = d.transaction(['scrapedBusinesses'], 'readwrite').objectStore('scrapedBusinesses').clear();
    req.onsuccess = () => res();
    req.onerror = () => rej(req.error);
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function toPopup(msg) { chrome.runtime.sendMessage(msg).catch(() => {}); }
function log(message) { toPopup({ action: 'logUpdate', message }); }
function status(message) { toPopup({ action: 'statusUpdate', message }); }

function sleep(ms, jitter = 0.3) {
  const v = ms * jitter;
  return new Promise(r => setTimeout(r, ms - v + Math.random() * v * 2));
}

// min..max (inclusive) ke beech random integer — random chunk sizes ke liye
function randInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

function buildHeaders(referer = 'https://www.yelp.com/') {
  return {
    'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept':          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Referer':         referer,
    'Sec-Fetch-Dest':  'document',
    'Sec-Fetch-Mode':  'navigate',
    'Sec-Fetch-Site':  'same-origin',
    'Sec-Fetch-User':  '?1',
    'Upgrade-Insecure-Requests': '1',
    'Cache-Control':   'max-age=0',
  };
}

// snippet API ke liye headers — XHR/JSON request jaisi dikhti hai
function buildSnippetHeaders(referer = 'https://www.yelp.com/') {
  return {
    'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept':          'application/json, text/javascript, */*; q=0.01',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer':         referer,
    'X-Requested-With': 'XMLHttpRequest',
    'Sec-Fetch-Dest':  'empty',
    'Sec-Fetch-Mode':  'cors',
    'Sec-Fetch-Site':  'same-origin',
  };
}

// ─── ADAPTIVE ANTI-429/403 THROTTLE ──────────────────────────────────────────
// Idea: jab sab theek ho to koi delay nahi (poori speed). Jaise hi 429/403 aaye,
// ek GLOBAL penalty badh jati hai jise har worker apni next request se pehle wait
// karta hai. Har success par penalty thoda decay hota hai. Yani load tabhi girta
// hai jab Yelp push-back kare, aur khud-ba-khud wapas speed pakad leta hai.
const Throttle = {
  penalty: 0,            // current global wait (ms) har request se pehle
  BASE_PACE: 0,          // proactive base delay (429 se pehle hi) — ramp par set hota hai
  MAX_PENALTY: 60000,    // upper cap (60s) — kabhi hamesha ke liye atakna nahi
  STEP: 4000,            // base penalty jump on first 429/403 (aggressive)
  MULT: 2.0,             // har agle block par penalty × 2 (fast escalate)
  DECAY: 700,            // har success par penalty se minus (ms) — dheere recover
  coolUntil: 0,          // hard cooldown timestamp (429 storm ke baad)
  total429: 0,           // kitne 429/403 total aaye (stats)

  // request se pehle: base pace + penalty + cooldown sab wait karo (jitter ke saath)
  async gate() {
    const now = Date.now();
    if (now < this.coolUntil) await sleep(this.coolUntil - now);
    // proactive base pacing — hamesha thoda gap (burst rokta hai)
    if (this.BASE_PACE > 0) {
      await sleep(this.BASE_PACE, 0.5); // ±50% jitter taake pattern na bane
    }
    if (this.penalty > 0) {
      const jitter = this.penalty * 0.3;
      await sleep(this.penalty - jitter + Math.random() * jitter * 2);
    }
  },
  // 429/403 hone par: penalty badhao AUR base pace bhi thoda badha do (proactive)
  penalize(retryAfterSec) {
    this.total429++;
    if (retryAfterSec && retryAfterSec > 0) {
      this.coolUntil = Math.max(this.coolUntil, Date.now() + retryAfterSec * 1000);
    }
    this.penalty = this.penalty === 0
      ? this.STEP
      : Math.min(this.MAX_PENALTY, Math.round(this.penalty * this.MULT));
    // ek 429 aaya matlab rate zyada thi — aage ke liye base pace permanently thoda upar
    this.BASE_PACE = Math.min(1200, this.BASE_PACE + 120);
  },
  // success par thoda relax (penalty decay; base pace bahut dheere girta hai)
  relax() {
    if (this.penalty > 0) this.penalty = Math.max(0, this.penalty - this.DECAY);
    // base pace ko bahut halka sa neeche laao har ~40 success par (taake over-throttle na rahe)
    if (this.BASE_PACE > 0 && Math.random() < 0.025) {
      this.BASE_PACE = Math.max(0, this.BASE_PACE - 20);
    }
  },
  reset() { this.penalty = 0; this.coolUntil = 0; this.BASE_PACE = 0; this.total429 = 0; }
};

function parseRetryAfter(res) {
  try {
    const h = res.headers && res.headers.get && res.headers.get('retry-after');
    if (!h) return 0;
    const n = parseInt(h, 10);
    if (!isNaN(n)) return n;              // seconds diya hua
    const d = Date.parse(h);              // ya HTTP-date
    if (!isNaN(d)) return Math.max(0, Math.round((d - Date.now()) / 1000));
  } catch (e) {}
  return 0;
}

async function fetchWithRetry(url, options = {}, retries = 0) {
  const MAX = 6;
  // har request adaptive gate se guzarti hai (0ms agar sab theek hai)
  await Throttle.gate();

  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(tid);

    if (res.status === 429 || res.status === 403) {
      // dono ko rate-limit maano: global penalty badhao aur retry karo
      Throttle.penalize(parseRetryAfter(res));
      if (retries >= MAX) return null;
      // per-request backoff bhi (global penalty ke upar)
      await sleep(1500 * Math.pow(2, retries) * (0.75 + Math.random() * 0.5));
      return fetchWithRetry(url, options, retries + 1);
    }
    if (res.status === 503) {
      Throttle.penalize(parseRetryAfter(res));
      if (retries >= MAX) return null;
      await sleep(2000 * (retries + 1));
      return fetchWithRetry(url, options, retries + 1);
    }
    if (res.status === 206 || res.ok) { Throttle.relax(); return res; }
    return res;
  } catch (e) {
    clearTimeout(tid);
    if (retries < 3) { await sleep(1500 * (retries + 1)); return fetchWithRetry(url, options, retries + 1); }
    return null;
  }
}

// ─── Concurrent runner with 7-consecutive-block hard stop ────────────────────
async function runConcurrentGuarded(tasks, concurrency, onProgress, onConsecBlock) {
  const results = [];
  let idx = 0, done = 0;
  let consecutiveBlocks = 0;
  let hardStop = false;

  // ── ADAPTIVE CONCURRENCY ──────────────────────────────────────────────────
  // allowedActive = is waqt kitne workers ek saath chal sakte hain.
  // 429/block par yeh ghat jata hai (load kam), success streak par wapas badhta hai.
  const MAX_ACTIVE = Math.min(concurrency, tasks.length);
  const MIN_ACTIVE = Math.max(2, Math.floor(MAX_ACTIVE / 6)); // kabhi 0 tak nahi girega
  let allowedActive = MAX_ACTIVE;
  let activeNow = 0;
  let okStreak = 0;

  async function worker() {
    while (idx < tasks.length) {
      if (hardStop) break;

      // agar is waqt allowed se zyada workers chal rahe hain to thoda ruk jao
      if (activeNow >= allowedActive) { await sleep(250 + Math.random() * 300); continue; }

      const i = idx++;
      if (i >= tasks.length) break;
      activeNow++;
      let result;
      try { result = await tasks[i](); }
      finally { activeNow--; }
      results[i] = result;
      done++;

      if (result === 'BLOCKED') {
        consecutiveBlocks++;
        okStreak = 0;
        // block aate hi concurrency aadhi kar do (fast reaction)
        allowedActive = Math.max(MIN_ACTIVE, Math.floor(allowedActive / 2));
        if (onConsecBlock) onConsecBlock(consecutiveBlocks);
        // 3+ consecutive blocks par global cooldown bhi
        if (consecutiveBlocks >= 3) {
          Throttle.coolUntil = Math.max(Throttle.coolUntil, Date.now() + 5000 * (consecutiveBlocks - 2));
        }
        if (consecutiveBlocks >= 7) { hardStop = true; break; }
      } else {
        consecutiveBlocks = 0;
        okStreak++;
        // har 20 lagataar success par concurrency 1 se badhao (recover)
        if (okStreak >= 20 && allowedActive < MAX_ACTIVE) {
          allowedActive++;
          okStreak = 0;
        }
      }

      if (onProgress) onProgress(done, tasks.length, allowedActive);
    }
  }

  await Promise.all(Array.from({ length: MAX_ACTIVE }, worker));
  return { results, hardStopped: hardStop };
}

function isYelpBlocked(html) {
  if (!html) return true;
  return html.includes('This page is not available') ||
         html.includes('you may need permission') ||
         html.includes('Request permission') ||
         html.includes('unusual activity') ||
         html.includes('Access to this page has been denied');
}

function extractSponsored(html) {
  const urls = new Set();
  const re1 = /href="\/adredir\?[^"]*redirect_url=([^&"]+)/g;
  let m;
  while ((m = re1.exec(html)) !== null) {
    try { const u = decodeURIComponent(m[1]); if (u.includes('/biz/')) urls.add(u.split('?')[0].split('#')[0]); } catch (e) {}
  }
  const re2 = /\\\/adredir\?[^"\\]*redirect_url=([^&"\\]+)/g;
  while ((m = re2.exec(html)) !== null) {
    try { const u = decodeURIComponent(m[1]); if (u.includes('/biz/')) urls.add(u.split('?')[0].split('#')[0]); } catch (e) {}
  }
  const re3 = /\/adredir\?[^"\\]*(?:(?:^|&amp;|&)(?:url|destination)=)([^&"\\]+)/g;
  while ((m = re3.exec(html)) !== null) {
    try { const u = decodeURIComponent(m[1]); if (u.includes('/biz/')) urls.add(u.split('?')[0].split('#')[0]); } catch (e) {}
  }
  return [...urls];
}

// JSON snippet response se SIRF sponsored (isAd:true) businesses ka /biz/ URL nikalo.
// businessUrl mein /adredir?...redirect_url=<encoded biz url> hota hai — usse asli URL decode karte hain.
// Organic results (isAd:false) apne aap skip ho jate hain.
// ─── SPONSORED AD EXTRACTION (maximum coverage, zero miss) ───────────────────
// adredir links Yelp ke JSON mein KAI jagah hote hain:
//   businessUrl, photoHref, snippet.readMoreUrl, cta.redirectUrl, redirectUrl,
//   dynamicUiElements ke andar nested hrefs, brand/showcase ads waghera.
// Isliye hum poore JSON ko RECURSIVELY scan karte hain — koi bhi adredir chhoote na.
// Organic results mein adredir hota hi nahi (unka /biz/ seedha hota hai), isliye
// yeh scan sirf ads pakadta hai — organic apne aap bahar reh jate hain.

function decodeAdredirBiz(str) {
  if (typeof str !== 'string') return null;
  if (str.indexOf('/adredir') === -1) return null;
  const m = /[?&]redirect_url=([^&"\'\s]+)/.exec(str);
  if (!m) return null;
  try {
    let u = decodeURIComponent(m[1]);
    // kabhi double-encoded aata hai
    if (u.indexOf('%2F') !== -1 || u.indexOf('%3A') !== -1) {
      try { u = decodeURIComponent(u); } catch (e) {}
    }
    u = u.split('?')[0].split('#')[0];
    if (u.indexOf('/biz/') === -1) return null;   // mtb_composer / brands / external skip
    if (u.indexOf('/biz_redir') !== -1) return null; // website redirect skip
    return u;
  } catch (e) { return null; }
}

// kisi bhi node (object/array/string) ke andar pehla adredir→/biz/ URL dhoondo
function deepFindBiz(node, origin) {
  let found = null;
  (function s(n) {
    if (found) return;
    if (typeof n === 'string') {
      const b = decodeAdredirBiz(n);
      if (b) found = b.startsWith('http') ? b : origin + b;
      return;
    }
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) { s(x); if (found) return; } return; }
    for (const k in n) { s(n[k]); if (found) return; }
  })(node);
  return found;
}

function extractSponsoredFromJson(json, searchUrl) {
  const urls = new Set();
  let origin = 'https://www.yelp.com';
  try { origin = new URL(searchUrl).origin; } catch (e) {}
  const abs = u => (u.startsWith('http') ? u : origin + u);

  // koi node "ad entry" lagta hai?
  const isAdLike = (o) =>
    o && typeof o === 'object' && !Array.isArray(o) && (
      o.isAd === true ||
      !!o.adBizEncid ||
      !!o.adLoggingInfo ||
      (o.searchResultBusiness && o.searchResultBusiness.isAd === true)
    );

  // ── PASS 1: har ad-jaisa entry — uske andar se biz URL nikalo.
  // NOTE: brand/showcase ads (Sephora jaise) jaan-bujh ke SKIP hote hain — unka
  // adredir /brands/... ya external site par jata hai, koi /biz/ page nahi hota.
  (function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }

    if (isAdLike(node)) {
      const u = deepFindBiz(node, origin);
      if (u) urls.add(u);
    }
    for (const k in node) walk(node[k]);
  })(json);

  // ── PASS 2: poore JSON ka string-level scan — agar koi adredir kisi aise
  // jagah para ho jo ad-entry ke bahar hai (jaise dynamicUiElements), woh bhi mile.
  (function scan(node) {
    if (node == null) return;
    if (typeof node === 'string') {
      const b = decodeAdredirBiz(node);
      if (b) urls.add(abs(b));
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(scan); return; }
    for (const k in node) scan(node[k]);
  })(json);

  return [...urls];
}

function checkRecentPhotos(html) {
  const today      = new Date(); today.setHours(0, 0, 0, 0);
  const twoDaysAgo = new Date(); twoDaysAgo.setDate(twoDaysAgo.getDate() - 2); twoDaysAgo.setHours(0, 0, 0, 0);
  // normal "uploadDate":"..." AUR escaped \"uploadDate\":\"...\" dono pakdo
  const re = /uploadDate\\?"\s*:\s*\\?"([0-9]{4}-[0-9]{2}-[0-9]{2}[^"\\]*)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const photoDate = new Date(m[1]);
      if (isNaN(photoDate)) continue;
      photoDate.setHours(0, 0, 0, 0);
      if (photoDate >= twoDaysAgo && photoDate <= today) return true;
    } catch (e) {}
  }
  return false;
}

// ─── PERMANENT MODE (groups of 1000, manual per-group buttons) ───────────────
// URLs ko 1000-1000 ke groups mein baant ke storage mein rakho. Har group ek
// button banega popup mein. User button dabaye → us group ki scraping chale
// (search → photo → cache → gist) → group 'done' mark ho jaye.
const PERM_KEY = 'bf_permanent'; // { groups: [[...1000],[...1000]], done: [false,false,...] }
const PERM_GROUP_SIZE = 1000;

async function savePermanent(urls) {
  const groups = [];
  for (let i = 0; i < urls.length; i += PERM_GROUP_SIZE) {
    groups.push(urls.slice(i, i + PERM_GROUP_SIZE));
  }
  const done = new Array(groups.length).fill(false);
  await chrome.storage.local.set({ [PERM_KEY]: { groups, done } });
  return groups.length;
}

async function loadPermanent() {
  const r = await chrome.storage.local.get(PERM_KEY);
  return r[PERM_KEY] || null;
}

async function markGroupDone(index) {
  const p = await loadPermanent();
  if (p && p.done && index < p.done.length) {
    p.done[index] = true;
    await chrome.storage.local.set({ [PERM_KEY]: p });
  }
}

// ─── Run State (PERSISTED to chrome.storage.local) ───────────────────────────
// MV3 ka service worker lambe kaam par / idle hone par MAR jata hai aur memory udd
// jati hai. Is liye:
//  • searchUrls ek baar STATIC_KEY mein save hoti hain (badalti nahi)
//  • har batch ke baad progress PROG_KEY mein save hoti hai (checkpoint)
//  • agar SW maray to chrome.alarms use ko jaga kar wahi se AUTO-RESUME karta hai
//  • block hone par status 'blocked' hota hai (manual Resume chahiye, auto nahi)
const STATIC_KEY = 'bf_run_static';     // { searchUrls }
const PROG_KEY   = 'bf_run_progress';   // { status, phase, ... }
const KEEPALIVE  = 'bf_keepalive';

let isScraping = false;

async function saveStatic(searchUrls) {
  await chrome.storage.local.set({ [STATIC_KEY]: { searchUrls } });
}
async function loadStatic() {
  const r = await chrome.storage.local.get(STATIC_KEY);
  return r[STATIC_KEY] || null;
}

// p.allBusinessUrls Set ya array dono chalega
async function saveProgress(p) {
  const safe = {
    status:               p.status,                 // 'running' | 'blocked'
    phase:                p.phase,
    startSearchBatch:     p.startSearchBatch || 0,
    startPhotoBatch:      p.startPhotoBatch  || 0,
    allBusinessUrls:      [...(p.allBusinessUrls || [])],
    newUrls:              p.newUrls || null,
    businessesWithPhotos: p.businessesWithPhotos || [],
    blocked:              p.blocked || 0,
    photoBlocked:         p.photoBlocked || 0,
    found:                p.found || 0,
    active:               p.active || 0
  };
  await chrome.storage.local.set({ [PROG_KEY]: safe });
}
async function loadProgress() {
  const r = await chrome.storage.local.get(PROG_KEY);
  const s = r[PROG_KEY];
  if (!s) return null;
  return { ...s, allBusinessUrls: new Set(s.allBusinessUrls || []) };
}
async function getRunStatus() {
  const r = await chrome.storage.local.get(PROG_KEY);
  return r[PROG_KEY] ? r[PROG_KEY].status : null;
}
async function clearRun() {
  await chrome.storage.local.remove([STATIC_KEY, PROG_KEY]);
  stopKeepalive();
}

function startKeepalive() { try { chrome.alarms.create(KEEPALIVE, { periodInMinutes: 0.5 }); } catch (e) {} }
function stopKeepalive()  { try { chrome.alarms.clear(KEEPALIVE); } catch (e) {} }

// ─── Core scraping logic (checkpoint ke saath) ───────────────────────────────
async function runScraping(init) {
  let {
    searchUrls, allBusinessUrls, newUrls, businessesWithPhotos,
    startSearchBatch, startPhotoBatch, blocked, photoBlocked, phase
  } = init;

  const PHOTO_BATCH  = 50;

  // ── PHASE 1 ────────────────────────────────────────────────────────────────
  // Chunk sizes ab RANDOM hain (fixed 500 nahi) — har chunk kabhi 150, kabhi 380...
  // taake request pattern predictable na rahe. startSearchBatch ab URL OFFSET hai
  // (kitne URLs ho chuke), na ki batch number — is se random-size resume bhi safe.
  if (phase <= 1) {
    let offset = startSearchBatch; // resume: yahan se aage
    let chunkNo = 0;
    const grandTotal = searchUrls.length;

    while (offset < grandTotal) {
      // random chunk size: 600–1000 (fixed nahi — pattern todta hai)
      const chunkSize = randInt(600, 1000);
      const batch = searchUrls.slice(offset, offset + chunkSize);
      chunkNo++;

      const doneSoFar = offset;
      const remaining = grandTotal - doneSoFar;
      const pct = Math.round(doneSoFar / grandTotal * 100);
      log(`── Chunk ${chunkNo} | URLs: ${doneSoFar}/${grandTotal} done (${pct}%) | Baaki: ${remaining} | Is chunk mein: ${batch.length}`);

      const { hardStopped } = await runConcurrentGuarded(
        batch.map(searchUrl => async () => {
          // har request se pehle bada RANDOM millisecond delay (burst rokta hai)
          await sleep(randInt(80, 400), 0);
          // /search? ko /search/snippet? mein convert karo — yeh JSON deta hai (~10x chhota)
          const snippetUrl = searchUrl.replace(/\/search\?/, '/search/snippet?');
          const response = await fetchWithRetry(snippetUrl, { headers: buildSnippetHeaders(searchUrl) });
          if (!response) { blocked++; return 'BLOCKED'; }
          if (response.ok) {
            let json;
            try { json = await response.json(); }
            catch (e) { blocked++; return 'BLOCKED'; } // JSON na mila = block/error
            if (!json || !json.searchPageProps) { blocked++; return 'BLOCKED'; }
            extractSponsoredFromJson(json, searchUrl).forEach(u => allBusinessUrls.add(u));
          }
          return 'OK';
        }),
        10,
        (done, total) => status(`URLs: ${offset + done}/${grandTotal} | Chunk ${chunkNo}: ${done}/${total} | Found: ${allBusinessUrls.size} | 429s: ${Throttle.total429}`),
        (consec) => status(`⛔ ${consec}/7 consecutive blocks...`)
      );

      if (hardStopped) {
        await saveProgress({
          status: 'blocked', phase: 1, startSearchBatch: offset, startPhotoBatch: 0,
          allBusinessUrls, newUrls: null, businessesWithPhotos: [],
          blocked, photoBlocked: 0, found: allBusinessUrls.size, active: 0
        });
        stopKeepalive();
        log(`⛔ 7 consecutive blocks — offset ${offset} par ruka`);
        log(`✅ Abhi tak ${allBusinessUrls.size} businesses safe hain`);
        log(`🔧 IP/VPN fix karo phir Resume dabao`);
        toPopup({ action: 'blocked', found: allBusinessUrls.size, active: 0, phase: 1 });
        return;
      }

      offset += batch.length;

      // ✅ CHECKPOINT — agle chunk (offset) se resume hoga agar SW maray
      await saveProgress({
        status: 'running', phase: 1, startSearchBatch: offset, startPhotoBatch: 0,
        allBusinessUrls, newUrls: null, businessesWithPhotos: [],
        blocked, photoBlocked: 0, found: allBusinessUrls.size, active: 0
      });

      if (offset < grandTotal) {
        // chunks ke beech RANDOM rest (8–15s) — server ko saans, pattern nahi
        const restMs = randInt(8000, 15000);
        const doneNow = offset;
        const remNow = grandTotal - doneNow;
        const pctNow = Math.round(doneNow / grandTotal * 100);
        log(`✅ Chunk ${chunkNo} done | ${doneNow}/${grandTotal} (${pctNow}%) | Baaki: ${remNow} | 429 total: ${Throttle.total429} | Rest ${Math.round(restMs/1000)}s...`);
        await sleep(restMs, 0.15);
      }
    }

    const urlsArray = [...allBusinessUrls];
    log(`Found: ${urlsArray.length} businesses${blocked ? ` | ⚠️ ${blocked} blocked` : ''}`);

    if (!urlsArray.length) {
      log(blocked > 0 ? '⚠️ Yelp blocked. Wait then retry.' : 'No sponsored ads found.');
      await clearRun();
      return;
    }

    // Phase 2: filter cache
    status('Filtering cache...');
    newUrls = [];
    for (let i = 0; i < urlsArray.length; i += 100) {
      const chunk   = urlsArray.slice(i, i + 100);
      const checked = await Promise.all(chunk.map(u => isScraped(u)));
      chunk.forEach((u, j) => { if (!checked[j]) newUrls.push(u); });
    }
    log(`New: ${newUrls.length} | Cached: ${urlsArray.length - newUrls.length}`);
    if (!newUrls.length) { log('All already cached.'); await clearRun(); return; }

    startPhotoBatch = 0;
    businessesWithPhotos = [];
    photoBlocked = 0;

    // ✅ CHECKPOINT — ab phase 3 se resume hoga
    await saveProgress({
      status: 'running', phase: 3, startSearchBatch: 0, startPhotoBatch: 0,
      allBusinessUrls, newUrls, businessesWithPhotos: [],
      blocked, photoBlocked: 0, found: allBusinessUrls.size, active: 0
    });
  }

  // ── PHASE 3 ────────────────────────────────────────────────────────────────
  const photoTotalBatches = Math.ceil(newUrls.length / PHOTO_BATCH);

  for (let b = startPhotoBatch; b < photoTotalBatches; b++) {
    const batch = newUrls.slice(b * PHOTO_BATCH, (b + 1) * PHOTO_BATCH);

    const { hardStopped } = await runConcurrentGuarded(
      batch.map(url => async () => {
        // photo phase mein bhi bada random ms delay
        await sleep(randInt(80, 400), 0);
        const photosUrl = url.replace('/biz/', '/biz_photos/');
        const response  = await fetchWithRetry(photosUrl, { headers: buildHeaders(url) });
        if (!response) { photoBlocked++; return 'BLOCKED'; }
        if (response.ok || response.status === 206) {
          const html = await response.text();
          if (isYelpBlocked(html)) { photoBlocked++; return 'BLOCKED'; } // block = cache na karo
          if (checkRecentPhotos(html)) businessesWithPhotos.push(url);
          await saveBusiness(url); // sirf ASAL check hone par cache
        }
        return 'OK';
      }),
      10,
      (done, total) => status(`Photos ${b + 1}/${photoTotalBatches} | ${done}/${total} | Active: ${businessesWithPhotos.length}${photoBlocked ? ` | ⚠️${photoBlocked}` : ''}`),
      (consec) => status(`⛔ Photos: ${consec}/7 consecutive blocks...`)
    );

    if (hardStopped) {
      await saveProgress({
        status: 'blocked', phase: 3, startSearchBatch: 0, startPhotoBatch: b,
        allBusinessUrls, newUrls, businessesWithPhotos,
        blocked, photoBlocked, found: allBusinessUrls.size, active: businessesWithPhotos.length
      });
      stopKeepalive();
      log(`⛔ 7 consecutive blocks — Photo Batch ${b + 1} mein ruka`);
      log(`✅ ${businessesWithPhotos.length} active businesses safe hain`);
      log(`🔧 IP/VPN fix karo phir Resume dabao`);
      toPopup({ action: 'blocked', found: allBusinessUrls.size, active: businessesWithPhotos.length, phase: 3 });
      return;
    }

    // ✅ CHECKPOINT
    await saveProgress({
      status: 'running', phase: 3, startSearchBatch: 0, startPhotoBatch: b + 1,
      allBusinessUrls, newUrls, businessesWithPhotos,
      blocked, photoBlocked, found: allBusinessUrls.size, active: businessesWithPhotos.length
    });

    log(`Photo Batch ${b + 1}/${photoTotalBatches} done | Active: ${businessesWithPhotos.length}`);
  }

  log(`Checked: ${newUrls.length} | Active: ${businessesWithPhotos.length}${photoBlocked ? ` | Blocked: ${photoBlocked}` : ''}`);
  log(`Cache: ${await getCount()}`);

  await clearRun(); // clean finish

  if (businessesWithPhotos.length > 0) {
    // Jeff/Roy split text banao (download + copy dono ke liye)
    const half = Math.ceil(businessesWithPhotos.length / 2);
    const jeff = businessesWithPhotos.slice(0, half);
    const roy  = businessesWithPhotos.slice(half);
    const stamp = new Date().toLocaleString('en-PK', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:true });
    const splitText =
      `======== ${stamp} ========\n\n` +
      `JEFF (${jeff.length})\n${jeff.join('\n')}\n\n` +
      `ROY (${roy.length})\n${roy.join('\n')}\n`;

    // download (Jeff/Roy split)
    const dataUrl = 'data:text/plain;charset=utf-8,' + encodeURIComponent(splitText);
    chrome.downloads.download({ url: dataUrl, filename: `results_${Date.now()}.txt` });
    log(`✅ Downloaded ${businessesWithPhotos.length} active (Jeff/Roy split)`);

    // copy ke liye save
    await chrome.storage.local.set({ lastResult: splitText });

    // JSONBin auto-send (GitHub viewer connect)
    try { await sendToBin(businessesWithPhotos); log(`📤 Shared page updated (Jeff/Roy)`); }
    catch (e) { log(`⚠️ Bin send fail: ${e.message}`); }
  } else {
    log('No active businesses found this run.');
  }
}

// ─── Start (fresh) ───────────────────────────────────────────────────────────
// permIndex: agar permanent-mode group hai to uska index (complete hone par done mark)
async function startScraping(searchUrls, permIndex = null) {
  if (isScraping) { log('Already running...'); return; }
  isScraping = true;
  Throttle.reset(); // naya run = fresh speed, purana penalty clear
  Throttle.BASE_PACE = 150; // halka sa proactive pace shuru se (initial burst 429 rokta hai)
  await chrome.storage.local.remove([STATIC_KEY, PROG_KEY]);
  await saveStatic(searchUrls);
  if (permIndex != null) await chrome.storage.local.set({ bf_active_perm: permIndex });
  else await chrome.storage.local.remove('bf_active_perm');
  startKeepalive();
  log(permIndex != null ? `Group ${permIndex + 1}: ${searchUrls.length} URLs` : `URLs: ${searchUrls.length}`);

  try {
    await runScraping({
      searchUrls, allBusinessUrls: new Set(), newUrls: null, businessesWithPhotos: [],
      startSearchBatch: 0, startPhotoBatch: 0, blocked: 0, photoBlocked: 0, phase: 1
    });
  } catch (e) {
    log(`⚠️ Error: ${e.message} — auto-resume try karega`);
  } finally {
    isScraping = false;
    const st = await getRunStatus();
    // permanent group agar bina block ke complete hua to 'done' mark karo
    if (st !== 'blocked') {
      const r = await chrome.storage.local.get('bf_active_perm');
      if (r.bf_active_perm != null) {
        await markGroupDone(r.bf_active_perm);
        await chrome.storage.local.remove('bf_active_perm');
        log(`✅ Group ${r.bf_active_perm + 1} done — agla button dabao`);
      }
    }
    if (st !== 'running') status(`Done — Cache: ${await getCount()}`);
    toPopup({ action: 'scrapeDone', blocked: st === 'blocked' });
  }
}

// ─── Resume (manual, blocked ke baad) ya AUTO (SW death ke baad) ──────────────
async function continueFromStorage(isManual) {
  if (isScraping) return;
  const stat = await loadStatic();
  const prog = await loadProgress();
  if (!stat || !prog) { if (isManual) log('Kuch resume karne ko nahi hai'); return; }

  isScraping = true;
  startKeepalive();
  log(`▶️ ${isManual ? 'Resuming' : 'Auto-resume'} — Phase ${prog.phase}, batch ${prog.phase === 1 ? prog.startSearchBatch : prog.startPhotoBatch}`);

  try {
    await runScraping({
      searchUrls:           stat.searchUrls,
      allBusinessUrls:      prog.allBusinessUrls,
      newUrls:              prog.newUrls,
      businessesWithPhotos: prog.businessesWithPhotos,
      startSearchBatch:     prog.startSearchBatch,
      startPhotoBatch:      prog.startPhotoBatch,
      blocked:              prog.blocked,
      photoBlocked:         prog.photoBlocked,
      phase:                prog.phase
    });
  } catch (e) {
    log(`⚠️ Error: ${e.message} — auto-resume try karega`);
  } finally {
    isScraping = false;
    const st = await getRunStatus();
    if (st !== 'running') status(`Done — Cache: ${await getCount()}`);
    toPopup({ action: 'scrapeDone', blocked: st === 'blocked' });
  }
}

// Manual Resume button: blocked status ko running bana ke chala do
async function resumeScraping() {
  const prog = await loadProgress();
  if (!prog) { log('Kuch resume karne ko nahi hai'); return; }
  if (prog.status === 'blocked') {
    await saveProgress({ ...prog, status: 'running' });
  }
  continueFromStorage(true);
}

// SW jaga to: agar status 'running' hai aur scrape nahi chal raha → khud resume
async function maybeAutoResume() {
  if (isScraping) return;
  const st = await getRunStatus();
  if (st === 'running') continueFromStorage(false);
}

// ─── Keepalive + auto-recovery: alarm har 30s SW ko jagata hai ───────────────
// Guard: agar manifest mein "alarms" permission na ho to chrome.alarms undefined
// hota hai — us case mein crash na ho, baaki sab kaam karta rahe.
if (chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === KEEPALIVE) maybeAutoResume();
  });
} else {
  console.warn('[BG] chrome.alarms unavailable — manifest mein "alarms" permission check karo');
}
chrome.runtime.onStartup.addListener(() => { maybeAutoResume(); });
// SW script load hote hi (yaani jab bhi worker zinda ho) check karo
maybeAutoResume();

// ─── Message Handler ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (req.action === 'startScrape') { startScraping(req.urls); sendResponse({ ok: true }); }
  if (req.action === 'resumeScrape') { resumeScraping(); sendResponse({ ok: true }); }

  if (req.action === 'hasResume') {
    (async () => {
      const r = await chrome.storage.local.get(PROG_KEY);
      const s = r[PROG_KEY];
      const blocked = !!(s && s.status === 'blocked');
      sendResponse({ has: blocked, found: blocked ? s.found : 0, active: blocked ? s.active : 0, phase: blocked ? s.phase : 1 });
    })();
    return true;
  }

  if (req.action === 'isRunning') {
    (async () => {
      const st = await getRunStatus();
      sendResponse({ running: isScraping || st === 'running' });
    })();
    return true;
  }

  if (req.action === 'getCount') {
    getCount().then(c => sendResponse({ count: c })); return true;
  }
  // permanent search URLs
  if (req.action === 'saveSearchUrls') {
    chrome.storage.local.set({ savedSearchUrls: req.text || '' }, () => sendResponse({ ok: true })); return true;
  }
  if (req.action === 'getSearchUrls') {
    chrome.storage.local.get('savedSearchUrls', d => sendResponse({ text: d.savedSearchUrls || '' })); return true;
  }
  // copy last result (Jeff/Roy split text)
  if (req.action === 'getLastResult') {
    chrome.storage.local.get('lastResult', d => sendResponse({ text: d.lastResult || '' })); return true;
  }
  // ─── PERMANENT MODE handlers ───────────────────────────────────────────────
  // saare permanent URLs save karo → groups ban jayenge
  if (req.action === 'savePermanent') {
    (async () => {
      const count = await savePermanent(req.urls || []);
      sendResponse({ ok: true, groups: count });
    })(); return true;
  }
  // permanent groups ka status lo (buttons banane ke liye)
  if (req.action === 'getPermanent') {
    (async () => {
      const p = await loadPermanent();
      if (!p) { sendResponse({ groups: 0, sizes: [], done: [] }); return; }
      sendResponse({
        groups: p.groups.length,
        sizes: p.groups.map(g => g.length),
        done: p.done
      });
    })(); return true;
  }
  // ek specific group process karo (button dabane par)
  if (req.action === 'runPermanentGroup') {
    (async () => {
      const p = await loadPermanent();
      if (!p || req.index == null || req.index >= p.groups.length) {
        sendResponse({ ok: false, error: 'invalid group' }); return;
      }
      const urls = p.groups[req.index];
      sendResponse({ ok: true, count: urls.length });
      // scraping start karo is group ki (index yaad rakho taake done mark ho)
      startScraping(urls, req.index);
    })(); return true;
  }
  // permanent data clear
  if (req.action === 'clearPermanent') {
    chrome.storage.local.remove(PERM_KEY, () => sendResponse({ ok: true })); return true;
  }

  if (req.action === 'addUrls') {
    (async () => {
      let added = 0;
      for (const url of req.urls) { await saveBusiness(url); added++; }
      sendResponse({ added, total: await getCount() });
    })(); return true;
  }
  if (req.action === 'exportCache') {
    (async () => { sendResponse({ urls: await getAllUrls() }); })(); return true;
  }
  if (req.action === 'clearCache') {
    (async () => { await clearAll(); await chrome.storage.local.remove([STATIC_KEY, PROG_KEY]); stopKeepalive(); sendResponse({ total: await getCount() }); })();
    return true;
  }
  return true;
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') console.log('Business Finder installed');
  else if (details.reason === 'update') console.log('Business Finder updated to', chrome.runtime.getManifest().version);
});
