/* Atlas of Echoes — app.js (v3.1.2) — no build, no deps */
const ACCESS_CODE = "ATLAS"; // <-- change this
const STORAGE_UNLOCK = "atlas_echos_unlocked_v3";
const STORAGE_QUOTES = "atlas_echos_quotes_v3";
const STORAGE_PREFS = "atlas_echos_prefs_v3";
const STORAGE_CAPITALS = "atlas_capitals_v3";
const STORAGE_ISO2_CACHE = "atlas_iso2_cache_v3";
const STORAGE_QUOTES_SEEDED = "atlas_echos_quotes_seeded_v1";

const WORLD_W = 2048; // matches world_ink.png
const WORLD_H = 1024;

const IDLE_ALIGN_MS = 6000;
const SPOTLIGHT_MS = 15000;
const MAX_WORDS = 20;

const $ = (sel) => document.querySelector(sel);

// DOM
const canvas = $("#scene");
const ctx = canvas.getContext("2d", { alpha: true });

const lockEl = $("#lock");
const codeInput = $("#codeInput");
const unlockBtn = $("#unlockBtn");

const panel = $("#panel");
const closePanelBtn = $("#closePanel");
const pPlaceTitle = $("#pPlaceTitle");
const pQuote = $("#pQuote");
const pMeta = $("#pMeta");
const pCountry = $("#pCountry");
const pCapital = $("#pCapital");
const hoverTitle = $("#hoverTitle");

const miniDot = $("#miniDot");
const miniView = $("#miniView");
const miniMap = $("#miniMap");

const tooltip = $("#tooltip");

const toggleWanderBtn = $("#toggleWander");
const addBtn = $("#addBtn");
const modal = $("#modal");
const cancelBtn = $("#cancelBtn");
const saveBtn = $("#saveBtn");
const spotlightNowBtn = $("#spotlightNow");

const fCountrySearch = $("#fCountrySearch");
const fCountry = $("#fCountry");
const fCity = $("#fCity");
const fQuote = $("#fQuote");
const fAuthor = $("#fAuthor");
const fDate = $("#fDate");
const fEmotion = $("#fEmotion");

// Optional music UI (only if you added them in HTML)
const bgAudio = document.getElementById("bgAudio");       // <audio id="bgAudio" loop></audio>
const toggleMusicBtn = document.getElementById("toggleMusic"); // <button id="toggleMusic">

let width = 1, height = 1, dpr = 1;

let camera = { x: WORLD_W * 0.55, y: WORLD_H * 0.48, zoom: 1.05 };
let camAnim = null;

// STATE (must be declared BEFORE any state usage)
let state = {
  countries: window.ATLAS_COUNTRIES || [],
  emotions: window.ATLAS_EMOTIONS || [],
  nodes: [],
  focusCode: null,
  hoverCode: null,
  hoverNode: null,
  prefs: { wander: true, music: false },
  lastInteractAt: performance.now(),
  lastSpotlightAt: 0,
  time: performance.now(),
  mapImg: null,
  capitals: {},
  iso2Cache: {}
};

const keys = new Set();

// -----------------------------
// Utils
// -----------------------------
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function wrapX(x) { x = x % WORLD_W; if (x < 0) x += WORLD_W; return x; }
function wrapDx(dx) {
  dx = (dx + WORLD_W / 2) % WORLD_W;
  if (dx < 0) dx += WORLD_W;
  return dx - WORLD_W / 2;
}
function wordCount(s) { return ((s || "").trim().match(/\S+/g) || []).length; }

function zoomBounds() {
  const min = Math.max(height / WORLD_H, 0.70);
  const max = 3.2;
  return { min, max };
}
function clampCameraY() {
  const viewH = height / camera.zoom;
  if (viewH >= WORLD_H) camera.y = WORLD_H / 2;
  else camera.y = clamp(camera.y, viewH / 2, WORLD_H - viewH / 2);
}

function lonlatToWorld(lon, lat) {
  const x = ((lon + 180) / 360) * WORLD_W;
  const y = ((90 - lat) / 180) * WORLD_H;
  return { x, y };
}
function worldToScreen(wx, wy) {
  const dx = wrapDx(wx - camera.x);
  const dy = wy - camera.y;
  return { x: width / 2 + dx * camera.zoom, y: height / 2 + dy * camera.zoom };
}
function screenToWorld(sx, sy) {
  const dx = (sx - width / 2) / camera.zoom;
  const dy = (sy - height / 2) / camera.zoom;
  return { x: wrapX(camera.x + dx), y: clamp(camera.y + dy, 0, WORLD_H) };
}

function cleanQuote(s){
  s = String(s || "").trim();
  s = s.replace(/^["“”'‘’]+/, "").replace(/["“”'‘’]+$/, "");
  return s.trim();
}

function limitWords(s, maxWords){
  const words = String(s || "").trim().split(/\s+/).filter(Boolean);
  if(words.length <= maxWords) return String(s || "").trim();
  return words.slice(0, maxWords).join(" ") + "…";
}

// -----------------------------
// Prefs
// -----------------------------
function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS);
    if (raw) state.prefs = { ...state.prefs, ...JSON.parse(raw) };
  } catch (_) {}
  syncWanderUI();
  syncMusicUI();
}
function savePrefs() {
  localStorage.setItem(STORAGE_PREFS, JSON.stringify(state.prefs));
}
function syncWanderUI() {
  if(!toggleWanderBtn) return;
  toggleWanderBtn.classList.toggle("ghost", !state.prefs.wander);
  toggleWanderBtn.textContent = state.prefs.wander ? "Wander: ON" : "Wander: OFF";
}
function syncMusicUI(){
  if(!toggleMusicBtn) return;
  toggleMusicBtn.classList.toggle("ghost", !state.prefs.music);
  toggleMusicBtn.textContent = state.prefs.music ? "Music: ON" : "Music: OFF";
}

// -----------------------------
// Music (optional)
// -----------------------------
function setMusic(on){
  state.prefs.music = !!on;
  savePrefs();
  syncMusicUI();
  if(!bgAudio) return;

  if(!state.prefs.music){
    bgAudio.pause();
    return;
  }
  if(!bgAudio.src) bgAudio.src = "assets/audio/ambient.mp3";
  bgAudio.volume = 0.35;
  bgAudio.play().catch(()=>{ /* navigateur peut bloquer sans interaction */ });
}
function initMusicUI(){
  if(toggleMusicBtn){
    toggleMusicBtn.addEventListener("click", ()=> setMusic(!state.prefs.music));
  }
  // ne force pas play si pas autorisé; juste sync UI
  syncMusicUI();
}

// -----------------------------
// Countries patch
// -----------------------------
function ensureFrance() {
  if (!state.countries.some(c => c.code === "FR")) {
    state.countries.push({ code: "FR", name: "France", lat: 46.2276, lon: 2.2137 });
  }
  state.countries.sort((a, b) => a.name.localeCompare(b.name));
}
function ensureExtraCountries() {
  const have = new Set(state.countries.map(c => c.code));
  if (!have.has("TW")) state.countries.push({ code: "TW", name: "Taiwan", lat: 23.6978, lon: 120.9605 });
  state.countries.sort((a, b) => a.name.localeCompare(b.name));
}

// -----------------------------
// Quotes storage
// -----------------------------
function loadQuotes() {
  try {
    const raw = localStorage.getItem(STORAGE_QUOTES);
    if (!raw) return {};
    const q = JSON.parse(raw);
    return q && typeof q === "object" ? q : {};
  } catch (_) { return {}; }
}
function saveQuotes(q) {
  localStorage.setItem(STORAGE_QUOTES, JSON.stringify(q));
}

// -----------------------------
// Capitals
// -----------------------------
function loadCapitals() {
  try {
    const raw = localStorage.getItem(STORAGE_CAPITALS);
    return raw ? (JSON.parse(raw) || {}) : {};
  } catch (_) { return {}; }
}
function saveCapitals(obj) {
  localStorage.setItem(STORAGE_CAPITALS, JSON.stringify(obj));
}
async function fetchCapital(code) {
  try {
    const res = await fetch(`https://restcountries.com/v3.1/alpha/${encodeURIComponent(code)}?fields=capital`);
    if (!res.ok) return null;
    let data = await res.json();
    if (Array.isArray(data)) data = data[0];
    const cap = Array.isArray(data?.capital) ? data.capital[0] : (data?.capital || "");
    return cap || null;
  } catch (_) {
    return null;
  }
}

// -----------------------------
// ISO2 cache (emoji flags fallback)
// -----------------------------
function loadIso2Cache() {
  try { return JSON.parse(localStorage.getItem(STORAGE_ISO2_CACHE) || "{}"); }
  catch (_) { return {}; }
}
function saveIso2Cache(obj) {
  localStorage.setItem(STORAGE_ISO2_CACHE, JSON.stringify(obj));
}
const ISO3_TO_ISO2 = {
  USA: "US", GBR: "GB", RUS: "RU", DEU: "DE", FRA: "FR", ESP: "ES", ITA: "IT",
  CHN: "CN", JPN: "JP", KOR: "KR", PRK: "KP", IND: "IN", BRA: "BR", CAN: "CA",
  AUS: "AU", NZL: "NZ", MEX: "MX", ARG: "AR", ZAF: "ZA",
};
async function resolveIso2(code) {
  if (!code) return null;
  const up = String(code).toUpperCase();
  if (up.length === 2) return up;
  if (up.length === 3 && ISO3_TO_ISO2[up]) return ISO3_TO_ISO2[up];

  try {
    const res = await fetch(`https://restcountries.com/v3.1/alpha/${encodeURIComponent(up)}?fields=cca2`);
    if (!res.ok) return null;
    let data = await res.json();
    if (Array.isArray(data)) data = data[0];
    const cca2 = data?.cca2 ? String(data.cca2).toUpperCase() : null;
    return (cca2 && cca2.length === 2) ? cca2 : null;
  } catch (_) {
    return null;
  }
}
function flagEmoji(iso2) {
  if (!iso2 || iso2.length !== 2) return "";
  const A = 0x1F1E6;
  const up = iso2.toUpperCase();
  if (!/^[A-Z]{2}$/.test(up)) return "";
  return String.fromCodePoint(A + up.charCodeAt(0) - 65, A + up.charCodeAt(1) - 65);
}

// PNG flags (more reliable than emoji on some setups)
async function fetchFlagPng(code){
  try{
    const res = await fetch(`https://restcountries.com/v3.1/alpha/${encodeURIComponent(code)}?fields=flags,cca2`);
    if(!res.ok) return null;
    let data = await res.json();
    if(Array.isArray(data)) data = data[0];
    return data?.flags?.png || null;
  }catch(_){
    return null;
  }
}

// Ensure flag mount even if HTML missing <img>
let pFlag = document.getElementById("pFlag"); // fallback text/emoji
let pFlagImg = document.getElementById("pFlagImg"); // png
function ensureFlagMount(){
  if(!pCountry) return;
  const parent = pCountry.parentElement;
  if(!parent) return;

  if(!pFlagImg){
    pFlagImg = document.createElement("img");
    pFlagImg.id = "pFlagImg";
    pFlagImg.className = "flagImg";
    pFlagImg.alt = "";
    // insert before pCountry
    parent.insertBefore(pFlagImg, pCountry);
  }

  if(!pFlag){
    pFlag = document.createElement("span");
    pFlag.id = "pFlag";
    pFlag.className = "flag";
    pFlag.textContent = "🏳️";
    parent.insertBefore(pFlag, pCountry);
  }
}

// -----------------------------
// LOCK / UNLOCK  (fixed)
// -----------------------------
function unlockFlow(){
  if(localStorage.getItem(STORAGE_UNLOCK) === "1"){
    lockEl.style.display = "none";
    return;
  }
  lockEl.style.display = "flex";
  setTimeout(()=> codeInput && codeInput.focus(), 50);
}
function tryUnlock(){
  const val = (codeInput?.value || "").trim();
  if(val === ACCESS_CODE){
    localStorage.setItem(STORAGE_UNLOCK, "1");
    lockEl.style.display = "none";

    // start music only after user interaction (unlock is a valid interaction)
    if(state.prefs.music) setMusic(true);
    return;
  }
  if(codeInput){
    codeInput.value = "";
    codeInput.placeholder = "Wrong code.";
    setTimeout(()=> codeInput.placeholder = "Code…", 900);
  }
}
function bindUnlock(){
  if(unlockBtn) unlockBtn.addEventListener("click", tryUnlock);
  if(codeInput){
    codeInput.addEventListener("keyup", (e)=>{
      if(e.key === "Enter") tryUnlock();
    });
  }
}

// -----------------------------
// Camera anim
// -----------------------------
function cameraTargetTo(x, y, zoom) {
  const start = { x: camera.x, y: camera.y, zoom: camera.zoom };
  const dx = wrapDx(x - camera.x);
  const targetX = wrapX(camera.x + dx);
  camAnim = {
    t0: performance.now(),
    dur: 520,
    start,
    target: { x: targetX, y: clamp(y, 0, WORLD_H), zoom }
  };
}
function stepCamera() {
  if (!camAnim) return;
  const t = (performance.now() - camAnim.t0) / camAnim.dur;
  const k = easeOutCubic(clamp(t, 0, 1));
  camera.x = wrapX(lerp(camAnim.start.x, camAnim.target.x, k));
  camera.y = lerp(camAnim.start.y, camAnim.target.y, k);
  camera.zoom = lerp(camAnim.start.zoom, camAnim.target.zoom, k);
  clampCameraY();
  if (t >= 1) camAnim = null;
}

// -----------------------------
// Minimap helpers
// -----------------------------
function getMiniDims() {
  const r = miniMap.getBoundingClientRect();
  return { w: r.width || 480, h: r.height || 240, left: r.left, top: r.top };
}
function miniToWorld(clientX, clientY) {
  const r = miniMap.getBoundingClientRect();
  const px = clamp(clientX - r.left, 0, r.width);
  const py = clamp(clientY - r.top, 0, r.height);
  return { x: (px / r.width) * WORLD_W, y: (py / r.height) * WORLD_H };
}

// -----------------------------
// Nodes + collision relax
// -----------------------------
function buildNodes() {
  const quotes = loadQuotes();
  state.nodes = state.countries.map(c => {
    const a = lonlatToWorld(c.lon, c.lat);
    const q = quotes[c.code] || null;
    return {
      code: c.code,
      name: c.name,
      lat: c.lat,
      lon: c.lon,
      ax: a.x, ay: a.y,
      bx: wrapX(a.x + (Math.random() * 10 - 5)),
      by: clamp(a.y + (Math.random() * 10 - 5), 0, WORLD_H),
      q,
      r: 2.2,
      phase: Math.random() * Math.PI * 2,
    };
  });
  relaxLayout(state.nodes);
}
function relaxLayout(nodes) {
  const iters = 65;
  const cell = 18;
  const repel = 0.55;
  const spring = 0.035;

  for (let iter = 0; iter < iters; iter++) {
    const grid = new Map();
    const key = (gx, gy) => `${gx},${gy}`;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const gx = Math.floor(n.bx / cell);
      const gy = Math.floor(n.by / cell);
      const k = key(gx, gy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const gx = Math.floor(a.bx / cell);
      const gy = Math.floor(a.by / cell);

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const arr = grid.get(key(gx + dx, gy + dy));
          if (!arr) continue;
          for (const j of arr) {
            if (j <= i) continue;
            const b = nodes[j];

            const ddx = wrapDx(b.bx - a.bx);
            const ddy = b.by - a.by;
            const dist2 = ddx * ddx + ddy * ddy;
            const minD = 12;
            if (dist2 < minD * minD && dist2 > 0.00001) {
              const dist = Math.sqrt(dist2);
              const push = (minD - dist) * repel * 0.5;
              const ux = ddx / dist;
              const uy = ddy / dist;

              a.bx = wrapX(a.bx - ux * push);
              a.by = clamp(a.by - uy * push, 0, WORLD_H);
              b.bx = wrapX(b.bx + ux * push);
              b.by = clamp(b.by + uy * push, 0, WORLD_H);
            }
          }
        }
      }
    }

    for (const n of nodes) {
      const dx = wrapDx(n.ax - n.bx);
      const dy = n.ay - n.by;
      n.bx = wrapX(n.bx + dx * spring);
      n.by = clamp(n.by + dy * spring, 0, WORLD_H);
    }
  }

  for (const n of nodes) {
    n.r = n.q && n.q.quote ? 3.2 : 2.2;
  }
}

// -----------------------------
// Modal selects
// -----------------------------
function populateSelects() {
  if(fEmotion){
    fEmotion.innerHTML = "";
    for (const e of state.emotions) {
      const opt = document.createElement("option");
      opt.value = e.id;
      opt.textContent = e.label;
      fEmotion.appendChild(opt);
    }
  }
  fillCountryOptions("");
}
function fillCountryOptions(filter) {
  const f = (filter || "").trim().toLowerCase();
  const prev = fCountry?.value || "";
  if(!fCountry) return;

  fCountry.innerHTML = "";
  for (const c of state.countries) {
    if (f && !c.name.toLowerCase().includes(f) && !c.code.toLowerCase().includes(f)) continue;
    const opt = document.createElement("option");
    opt.value = c.code;
    opt.textContent = `${c.name} (${c.code})`;
    fCountry.appendChild(opt);
  }
  if (prev) fCountry.value = prev;
  if (!fCountry.value && fCountry.options.length) fCountry.value = fCountry.options[0].value;
}

function openModal() {
  if(!modal) return;
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  if(fCountrySearch) fCountrySearch.value = "";
  if(fCity) fCity.value = "";
  if(fQuote) fQuote.value = "";
  if(fAuthor) fAuthor.value = "";
  if(fDate) fDate.value = "";
  if(fEmotion) fEmotion.value = "";
  fillCountryOptions("");
  fCountrySearch && fCountrySearch.focus();
}
function closeModal() {
  if(!modal) return;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
}

function validateForm() {
  const quote = (fQuote?.value || "").trim();
  if (!fCountry?.value) return { ok: false, msg: "Country is required." };
  if (!quote) return { ok: false, msg: "Quote is required." };
  if (wordCount(quote) > MAX_WORDS) return { ok: false, msg: `Quote must be ≤ ${MAX_WORDS} words.` };
  return { ok: true, msg: "" };
}

function saveForm() {
  const v = validateForm();
  if (!v.ok) { alert(v.msg); return; }

  const code = fCountry.value;
  const payload = {
    city: (fCity?.value || "").trim(),
    quote: limitWords(cleanQuote(fQuote?.value || ""), MAX_WORDS),
    author: (fAuthor?.value || "").trim(),
    date: (fDate?.value || "").trim(),
    emotion: (fEmotion?.value || "").trim() || ""
  };

  const quotes = loadQuotes();
  quotes[code] = payload;
  saveQuotes(quotes);

  const n = state.nodes.find(x => x.code === code);
  if (n) {
    n.q = payload;
    n.r = 3.2;
    relaxLayout(state.nodes);
  }
  closeModal();
  if (n) openPanel(n);
}

// -----------------------------
// Tooltip (optional; hoverTitle is main)
// -----------------------------
function setTooltip(text, x, y){
  if(!tooltip) return;
  const t = (text || "").trim();
  if(!t){
    tooltip.classList.add("hidden");
    return;
  }
  tooltip.textContent = `"${cleanQuote(t)}"`;
  tooltip.classList.remove("hidden");

  const pad = 14;
  const rect = tooltip.getBoundingClientRect();
  let tx = x + 14, ty = y + 14;
  if(tx + rect.width + pad > width) tx = width - rect.width - pad;
  if(ty + rect.height + pad > height) ty = height - rect.height - pad;
  tooltip.style.left = `${tx}px`;
  tooltip.style.top = `${ty}px`;
}

// -----------------------------
// Panel
// -----------------------------
async function openPanel(n) {
  if (!n) return;
  state.focusCode = n.code;

  ensureFlagMount();

  const q = n.q || {};
  const city = (q.city || "").trim();
  const country = n.name;

  pPlaceTitle.textContent = city ? `${city} — ${country}` : `${country}`;
  pCountry.textContent = country;

  // Quote: ONLY ONE pair of quotes
  pQuote.textContent = q.quote ? `"${cleanQuote(q.quote)}"` : "—";

  // Meta
  const meta = [];
  if (q.author) meta.push(q.author);
  if (q.date) meta.push(q.date);
  if (q.emotion) meta.push(q.emotion);
  pMeta.textContent = meta.length ? meta.join(" • ") : "—";

  // Capital
  const cachedCap = state.capitals[n.code];
  pCapital.textContent = `Capital: ${cachedCap || "—"}`;
  if (!cachedCap) {
    fetchCapital(n.code).then((cap) => {
      if (!cap) return;
      state.capitals[n.code] = cap;
      saveCapitals(state.capitals);
      if (state.focusCode === n.code) pCapital.textContent = `Capital: ${cap}`;
    });
  }

  // Flag PNG first (most reliable)
  if(pFlagImg){
    pFlagImg.removeAttribute("src");
    pFlagImg.style.display = "inline-block";
    if(pFlag) pFlag.style.display = "none";
    const url = await fetchFlagPng(n.code);
    if(url){
      pFlagImg.src = url;
      pFlagImg.onerror = ()=>{
        pFlagImg.removeAttribute("src");
        pFlagImg.style.display = "none";
        if(pFlag) pFlag.style.display = "inline-block";
      };
    }else{
      // fallback to emoji
      pFlagImg.style.display = "none";
      if(pFlag) pFlag.style.display = "inline-block";
    }
  }

  // Emoji fallback (also updates iso2 cache)
  if(pFlag){
    pFlag.textContent = "🏳️";
    const code = String(n.code || "").toUpperCase();
    const cached = state.iso2Cache[code];
    if(cached){
      pFlag.textContent = flagEmoji(cached) || "🏳️";
    }else{
      resolveIso2(code).then((iso2)=>{
        if(!iso2) return;
        state.iso2Cache[code] = iso2;
        saveIso2Cache(state.iso2Cache);
        if(state.focusCode === n.code && pFlag) pFlag.textContent = flagEmoji(iso2) || "🏳️";
      });
    }
  }

  panel.classList.remove("hidden");
  panel.setAttribute("aria-hidden", "false");

  // minimap dot
  const { w: miniW, h: miniH } = getMiniDims();
  const dotX = (n.ax / WORLD_W) * miniW;
  const dotY = (n.ay / WORLD_H) * miniH;
  miniDot.style.left = `${dotX}px`;
  miniDot.style.top = `${dotY}px`;

  // minimap viewport
  const viewW = width / camera.zoom;
  const viewH = height / camera.zoom;
  const topLeftX = wrapX(camera.x - viewW / 2);
  const topLeftY = clamp(camera.y - viewH / 2, 0, WORLD_H);
  const x1 = (topLeftX / WORLD_W) * miniW;
  const y1 = (topLeftY / WORLD_H) * miniH;
  let x2 = ((topLeftX + viewW) / WORLD_W) * miniW;
  const y2 = ((topLeftY + viewH) / WORLD_H) * miniH;
  if (x2 < x1) x2 = miniW;
  miniView.style.left = `${x1}px`;
  miniView.style.top = `${y1}px`;
  miniView.style.width = `${Math.max(12, x2 - x1)}px`;
  miniView.style.height = `${Math.max(12, y2 - y1)}px`;

  // zoom to node
  const { min, max } = zoomBounds();
  cameraTargetTo(n.bx, n.by, clamp(camera.zoom * 1.06, min, Math.min(2.8, max)));
}

function closePanel() {
  panel.classList.add("hidden");
  panel.setAttribute("aria-hidden", "true");
}

// -----------------------------
// Spotlight
// -----------------------------
function pickSpotlight() {
  const filled = state.nodes.filter(n => n.q && n.q.quote);
  const pool = filled.length ? filled : state.nodes;
  return pool[Math.floor(Math.random() * pool.length)];
}
function spotlight() {
  const n = pickSpotlight();
  if (n) openPanel(n);
}

// -----------------------------
// Interaction
// -----------------------------
let pointerDown = false;
let lastX = 0, lastY = 0;
let moved = false;

function nodeScreenPos(n, idleFactor) {
  const amp = 1.0 - idleFactor;
  const t = state.time * 0.001;
  const ox = Math.sin(t * 0.7 + n.phase) * 4.0 * amp;
  const oy = Math.cos(t * 0.6 + n.phase) * 3.0 * amp;

  const wx = wrapX(n.bx + ox);
  const wy = clamp(n.by + oy, 0, WORLD_H);
  return worldToScreen(wx, wy);
}
function hitTest(mx, my) {
  const now = performance.now();
  const idle = clamp((now - state.lastInteractAt - IDLE_ALIGN_MS) / 1800, 0, 1);
  let best = null;
  let bestD = 1e9;
  for (const n of state.nodes) {
    const p = nodeScreenPos(n, idle);
    const r = (n.r + 1.0) * (0.8 + 0.5 * camera.zoom);
    const dx = p.x - mx, dy = p.y - my;
    const d = dx * dx + dy * dy;
    if (d < r * r && d < bestD) { best = n; bestD = d; }
  }
  return best;
}

if(canvas){
  canvas.addEventListener("pointerdown", (e) => {
    pointerDown = true;
    moved = false;
    lastX = e.clientX; lastY = e.clientY;
    state.lastInteractAt = performance.now();
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    const mx = e.clientX, my = e.clientY;

    if (pointerDown) {
      const dx = mx - lastX;
      const dy = my - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      lastX = mx; lastY = my;
      state.lastInteractAt = performance.now();
      camera.x = wrapX(camera.x - dx / camera.zoom);
      camera.y = camera.y - dy / camera.zoom;
      clampCameraY();
    } else {
      const hit = hitTest(mx, my);
      state.hoverNode = hit || null;
      state.hoverCode = hit ? hit.code : null;

      if (hit && hit.q && hit.q.quote) setTooltip(hit.q.quote, mx, my);
      else setTooltip("", mx, my);
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    pointerDown = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }
    if (!moved) {
      const hit = hitTest(e.clientX, e.clientY);
      if (hit) openPanel(hit);
    }
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.lastInteractAt = performance.now();

    const zoomFactor = Math.exp(-e.deltaY * 0.0042);
    const { min, max } = zoomBounds();
    const newZoom = clamp(camera.zoom * zoomFactor, min, max);

    const before = screenToWorld(e.clientX, e.clientY);
    camera.zoom = newZoom;
    const after = screenToWorld(e.clientX, e.clientY);
    camera.x = wrapX(camera.x + wrapDx(before.x - after.x));
    camera.y = camera.y + (before.y - after.y);
    clampCameraY();
  }, { passive: false });
}

// minimap
if(miniMap){
  miniMap.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    state.lastInteractAt = performance.now();
    const w = miniToWorld(e.clientX, e.clientY);
    cameraTargetTo(w.x, w.y, camera.zoom);
  });

  miniMap.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.lastInteractAt = performance.now();

    const anchor = miniToWorld(e.clientX, e.clientY);
    const zoomFactor = Math.exp(-e.deltaY * 0.0042);
    const { min, max } = zoomBounds();
    const newZoom = clamp(camera.zoom * zoomFactor, min, max);

    camera.x = anchor.x;
    camera.y = anchor.y;
    camera.zoom = newZoom;
    clampCameraY();
  }, { passive: false });
}

// keyboard
window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D"].includes(k)) {
    keys.add(k);
    state.lastInteractAt = performance.now();
    e.preventDefault();
  }
  if (k === "Escape") {
    if (!modal?.classList.contains("hidden")) closeModal();
    else if (!panel?.classList.contains("hidden")) closePanel();
  }
}, { passive: false });

window.addEventListener("keyup", (e) => { keys.delete(e.key); });

function keyboardStep(dt) {
  if (keys.size === 0) return;
  const base = 420;
  const speed = (base / camera.zoom) * (dt / 1000);
  if (keys.has("ArrowLeft") || keys.has("a") || keys.has("A")) camera.x = wrapX(camera.x - speed);
  if (keys.has("ArrowRight") || keys.has("d") || keys.has("D")) camera.x = wrapX(camera.x + speed);
  if (keys.has("ArrowUp") || keys.has("w") || keys.has("W")) camera.y -= speed;
  if (keys.has("ArrowDown") || keys.has("s") || keys.has("S")) camera.y += speed;
  clampCameraY();
}

// -----------------------------
// Draw
// -----------------------------
function drawBackground() {
  if (!state.mapImg) return;
  const img = state.mapImg;
  const scale = camera.zoom;
  const sx = width / 2 - (camera.x * scale);
  const sy = height / 2 - (camera.y * scale);

  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.imageSmoothingEnabled = true;

  ctx.drawImage(img, sx, sy, WORLD_W * scale, WORLD_H * scale);
  ctx.drawImage(img, sx - WORLD_W * scale, sy, WORLD_W * scale, WORLD_H * scale);
  ctx.drawImage(img, sx + WORLD_W * scale, sy, WORLD_W * scale, WORLD_H * scale);

  // subtle lat/lon
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = "rgba(231,224,213,0.12)";
  ctx.lineWidth = 1;

  const stepLon = 30;
  for (let lon = -180; lon <= 180; lon += stepLon) {
    const xw = ((lon + 180) / 360) * WORLD_W;
    const p1 = worldToScreen(xw, 0);
    const p2 = worldToScreen(xw, WORLD_H);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  const stepLat = 30;
  for (let lat = -60; lat <= 60; lat += stepLat) {
    const yw = ((90 - lat) / 180) * WORLD_H;
    const p1 = worldToScreen(0, yw);
    const p2 = worldToScreen(WORLD_W, yw);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }

  ctx.restore();
}

function drawLinks(idleFactor) {
  if (camera.zoom < 0.55) return;
  ctx.save();
  ctx.strokeStyle = "rgba(231,224,213,0.12)";
  ctx.lineWidth = 1;

  const radius = 110 * camera.zoom;
  const nodes = state.nodes;

  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const pa = nodeScreenPos(a, idleFactor);
    if (pa.x < -200 || pa.x > width + 200 || pa.y < -200 || pa.y > height + 200) continue;

    let nearest = [];
    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const b = nodes[j];
      const pb = nodeScreenPos(b, idleFactor);
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < radius) nearest.push({ pb, d });
    }
    nearest.sort((u, v) => u.d - v.d);
    nearest = nearest.slice(0, 2);
    for (const n of nearest) {
      ctx.globalAlpha = 0.20 * (1 - clamp(n.d / radius, 0, 1));
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(n.pb.x, n.pb.y); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawNodes(idleFactor) {
  ctx.save();

  // focus glow
  if (state.focusCode) {
    const f = state.nodes.find(x => x.code === state.focusCode);
    if (f) {
      const p = worldToScreen(f.bx, f.by);
      const R = 260 * (0.85 + 0.35 * camera.zoom);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
      g.addColorStop(0.0, "rgba(231,224,213,0.22)");
      g.addColorStop(0.35, "rgba(231,224,213,0.14)");
      g.addColorStop(1.0, "rgba(231,224,213,0.0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const n of state.nodes) {
    const p = nodeScreenPos(n, idleFactor);
    if (p.x < -140 || p.x > width + 140 || p.y < -140 || p.y > height + 140) continue;

    const isFocus = state.focusCode === n.code;
    const isHover = state.hoverCode === n.code;

    const hasQuote = n.q && n.q.quote;
    const r = n.r * (0.9 + 0.45 * camera.zoom);

    ctx.globalAlpha = hasQuote ? 0.70 : 0.30;
    ctx.fillStyle = "rgba(231,224,213,0.90)";
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();

    if (isHover || isFocus) {
      ctx.globalAlpha = isFocus ? 0.35 : 0.22;
      ctx.strokeStyle = "rgba(231,224,213,0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2); ctx.stroke();
    }

    if (hasQuote && camera.zoom > 1.45) {
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = "rgba(231,224,213,0.92)";
      ctx.font = `14px ${getComputedStyle(document.documentElement).getPropertyValue("--serif").trim()}`;
      ctx.fillText(cleanQuote(n.q.quote), p.x + 10, p.y - 10);
    }
  }

  ctx.restore();
}

// -----------------------------
// Hover Title (center top)
// -----------------------------
function updateHoverTitle() {
  if (!hoverTitle) return;
  const n = state.hoverNode;
  if (!n) { hoverTitle.classList.remove("on"); return; }

  const txt = (n.q && n.q.quote) ? cleanQuote(n.q.quote) : "";
  hoverTitle.textContent = txt ? `"${txt}"` : `${n.name} — No quote yet (click + Add)`;
  hoverTitle.classList.add("on");
}

// -----------------------------
// Loop
// -----------------------------
function loop() {
  const t = performance.now();
  const dt = t - state.time;
  state.time = t;

  stepCamera();
  keyboardStep(dt);

  const idle = clamp((t - state.lastInteractAt - IDLE_ALIGN_MS) / 1800, 0, 1);

  if (state.prefs.wander && (t - state.lastSpotlightAt > SPOTLIGHT_MS)) {
    state.lastSpotlightAt = t;
    spotlight();
  }

  ctx.clearRect(0, 0, width, height);
  drawBackground();
  drawLinks(idle);
  drawNodes(idle);

  if (!panel.classList.contains("hidden")) {
    const { w: miniW, h: miniH } = getMiniDims();
    const viewW = width / camera.zoom;
    const viewH = height / camera.zoom;
    const topLeftX = wrapX(camera.x - viewW / 2);
    const topLeftY = clamp(camera.y - viewH / 2, 0, WORLD_H);
    const x1 = (topLeftX / WORLD_W) * miniW;
    const y1 = (topLeftY / WORLD_H) * miniH;
    let x2 = ((topLeftX + viewW) / WORLD_W) * miniW;
    const y2 = ((topLeftY + viewH) / WORLD_H) * miniH;
    if (x2 < x1) x2 = miniW;
    miniView.style.left = `${x1}px`;
    miniView.style.top = `${y1}px`;
    miniView.style.width = `${Math.max(12, x2 - x1)}px`;
    miniView.style.height = `${Math.max(12, y2 - y1)}px`;
  }

  updateHoverTitle();
  requestAnimationFrame(loop);
}

// -----------------------------
// Resize
// -----------------------------
function resize() {
  dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);

// -----------------------------
// Seed quotes from raw txt (optional)
// -----------------------------
function stripDiacritics(s){
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function normName(s){
  return stripDiacritics(String(s || ""))
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/['’]/g, "")
    .replace(/[().,:]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function normalizeDateFrToEn(raw){
  const s = String(raw || "").trim();
  if(!s) return "";
  const low = s.toLowerCase();
  if(low.includes("traditionnel")) return "Traditional";
  if(low.includes("moderne")) return "Modern";
  if(low.includes("années") || low.includes("annees")){
    const m = low.match(/ann[eé]es?\s+(\d{4})/);
    if(m) return `${m[1].slice(0,3)}0s`;
    return "20th century";
  }
  if(low.includes("siècle") || low.includes("siecle")){
    const m = low.match(/(\d+)\s*(?:eme|ème)?\s*si[eè]cle/);
    const c = m ? m[1] : "";
    const approx = low.includes("c.") || low.includes("env") ? "c. " : "";
    if(low.includes("avant") || low.includes("bce") || low.includes("j.-c")) return `${approx}${c}th century BCE`;
    if(c) return `${approx}${c}th century`;
    return "Unknown";
  }
  return s.replace(/\(.*?\)/g, "").trim();
}
function parseQuotesRaw(text){
  const lines = String(text || "").split(/\r?\n/);
  const entries = [];
  let i = 0;

  while(i < lines.length){
    while(i < lines.length && !lines[i].trim()) i++;
    if(i >= lines.length) break;

    const country = lines[i].trim();
    i++;

    let quoteLines = [];
    while(i < lines.length && lines[i].trim() && !/^auteur\s*:/i.test(lines[i]) && !/^author\s*:/i.test(lines[i])){
      quoteLines.push(lines[i].trim());
      i++;
    }
    const quote = quoteLines.join(" ").replace(/\s+/g, " ").trim();

    let author = "";
    if(i < lines.length && (/^auteur\s*:/i.test(lines[i]) || /^author\s*:/i.test(lines[i]))){
      author = lines[i].split(":").slice(1).join(":").trim();
      i++;
    }

    let date = "";
    if(i < lines.length && /^date\s*:/i.test(lines[i])){
      date = lines[i].split(":").slice(1).join(":").trim();
      i++;
    }

    entries.push({ country, quote, author, date });
    while(i < lines.length && lines[i].trim()) i++;
  }

  return entries;
}
function findCountryCodeByName(countryLabel){
  const target = normName(countryLabel);
  const ALIAS = {
    "cote divoire": "cote divoire",
    "cote d ivoire": "cote divoire",
    "côte divoire": "cote divoire",
    "congo democratic republic of the": "democratic republic of the congo",
    "congo republic of the": "republic of the congo",
    "myanmar burma": "myanmar",
    "taiwan province de chine": "taiwan",
    "korea north": "north korea",
    "korea south": "south korea",
    "united states of america": "united states",
  };
  const wanted = ALIAS[target] ? normName(ALIAS[target]) : target;

  for(const c of state.countries){
    if(normName(c.name) === wanted) return c.code;
  }
  for(const c of state.countries){
    const n = normName(c.name);
    if(n.includes(wanted) || wanted.includes(n)) return c.code;
  }
  return null;
}
async function seedQuotesFromRawIfNeeded(){
  if(localStorage.getItem(STORAGE_QUOTES_SEEDED) === "1") return;

  try{
    const res = await fetch(`data/quotes_raw.txt?v=${Date.now()}`);
    if(!res.ok) return;

    const raw = await res.text();
    const entries = parseQuotesRaw(raw);
    const quotes = loadQuotes();

    for(const e of entries){
      const code = findCountryCodeByName(e.country);
      if(!code) continue;

      quotes[code] = {
        city: "",
        quote: limitWords(cleanQuote(e.quote), MAX_WORDS),
        author: (e.author || "").trim(),
        date: normalizeDateFrToEn(e.date),
        emotion: ""
      };
    }

    saveQuotes(quotes);
    localStorage.setItem(STORAGE_QUOTES_SEEDED, "1");
  }catch(_){}
}

// -----------------------------
// Map load
// -----------------------------
async function loadMap() {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = "assets/img/world_ink.png";
  });
}

// -----------------------------
// Buttons binding (guarded)
// -----------------------------
if(toggleWanderBtn){
  toggleWanderBtn.addEventListener("click", () => {
    state.prefs.wander = !state.prefs.wander;
    state.lastSpotlightAt = performance.now();
    syncWanderUI();
    savePrefs();
  });
}
if(addBtn) addBtn.addEventListener("click", openModal);
if(cancelBtn) cancelBtn.addEventListener("click", closeModal);
if(saveBtn) saveBtn.addEventListener("click", saveForm);
if(spotlightNowBtn) spotlightNowBtn.addEventListener("click", spotlight);
if(closePanelBtn) closePanelBtn.addEventListener("click", closePanel);
if(fCountrySearch) fCountrySearch.addEventListener("input", () => fillCountryOptions(fCountrySearch.value));

// -----------------------------
// Init
// -----------------------------
async function init() {
  resize();

  state.capitals = loadCapitals();
  state.iso2Cache = loadIso2Cache();

  loadPrefs();
  initMusicUI();

  bindUnlock();
  unlockFlow();

  ensureFrance();
  ensureExtraCountries();

  state.mapImg = await loadMap();

  // optional seeding (only if file exists)
  await seedQuotesFromRawIfNeeded();

  buildNodes();
  populateSelects();

  setTimeout(() => {
    if (state.prefs.wander) {
      state.lastSpotlightAt = performance.now();
      spotlight();
    }
  }, 550);

  requestAnimationFrame(loop);
}

init().catch(err => {
  console.error(err);
  alert("Init error. Check DevTools Console.");
});
