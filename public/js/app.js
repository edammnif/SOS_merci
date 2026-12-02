/* ------------------------------------------------------------------
   app.js — profil, langues, navigation, scan, choix, progression.
   Aucun serveur : tout reste dans le navigateur (localStorage).
------------------------------------------------------------------- */
{
const { ICON, CATALOG, BUS_PRICE, DEMO, MILESTONES, QUOTES, FACTS, STEPS, thanks, AVATARS } = window.SOS;
const { t, L } = window.I18N;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r3 = n => Math.round(n * 1000) / 1000;
const num = n => (Number.isInteger(r3(n)) ? String(r3(n)) : r3(n).toFixed(3).replace('.', ','));
const fmt = n => `${num(n)} ${t('dt')}`;
const big = n => Math.round(n).toLocaleString('fr-FR');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ================= serveur (API) ================= */
let ME = null;                    // { user, donations, groups } quand on est connecté
let STATS = null, IMPACT = null;
async function api(method, url, body) {
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  let data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error(data.error || 'server'); e.status = r.status; e.data = data; throw e; }
  return data;
}
async function loadMe() { try { ME = await api('GET', '/api/me'); } catch (e) { ME = null; } return ME; }
const myName = () => (ME ? ME.user.name : '');
const ERR = { name: 'errName', email: 'errEmail', password: 'errPw', 'email-taken': 'errTaken', credentials: 'errCreds', 'too-many': 'errMany', code: 'badCode' };
const errText = e => t(ERR[e.message] || 'errServer');
const dateOf = s => { try { return new Date(String(s).replace(' ', 'T') + 'Z').toLocaleDateString(I18N.get() === 'ar' ? 'ar-TN' : I18N.get() === 'en' ? 'en-GB' : 'fr-FR'); } catch (e) { return s; } };

/* ================= petits effets ================= */
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('on'), 2600);
}
function countUp(el, to, suffix = '', ms = 1400) {
  if (reduced) { el.textContent = big(to) + suffix; return; }
  const t0 = performance.now();
  const tick = now => {
    const p = Math.min(1, (now - t0) / ms), e = 1 - (1 - p) ** 3;
    el.textContent = big(to * e) + suffix;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function confetti() {
  if (reduced) return;
  const c = $('#confetti'), x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const cols = ['#00AEEF', '#0077CC', '#0E0868', '#C82A45', '#F5B700'];
  const P = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
    s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * 5) | 0]
  }));
  let n = 0;
  (function frame() {
    x.clearRect(0, 0, c.width, c.height);
    P.forEach(p => {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
    });
    if (++n < 160) requestAnimationFrame(frame); else x.clearRect(0, 0, c.width, c.height);
  })();
}

/* ================= langues ================= */
function renderLangMenus() {
  const cur = I18N.get();
  $('#langCode').textContent = I18N.langs.find(l => l.id === cur).code;
  $('#langMenu').innerHTML = I18N.langs.map(l => `<button type="button" role="menuitemradio" aria-checked="${l.id === cur}" data-lang="${l.id}" lang="${l.id}">${l.name}${l.id === cur ? ' ✓' : ''}</button>`).join('');
  $('#wLangs').innerHTML = I18N.langs.map(l => `<button type="button" class="${l.id === cur ? 'on' : ''}" data-lang="${l.id}" lang="${l.id}">${l.name}</button>`).join('');
}
function setLang(l) {
  I18N.set(l);
  renderLangMenus();
  renderStatic();
  if (!$('#welcome').hidden) renderAuth(false);
  if (ME) api('PATCH', '/api/me', { lang: l }).catch(() => {});
  route(true);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-lang]');
  if (b) { setLang(b.dataset.lang); $('#langMenu').hidden = true; $('#langBtn').setAttribute('aria-expanded', 'false'); return; }
  if (e.target.closest('#langBtn')) {
    const m = $('#langMenu'); m.hidden = !m.hidden; $('#langBtn').setAttribute('aria-expanded', String(!m.hidden)); return;
  }
  if (!e.target.closest('.langwrap')) $('#langMenu').hidden = true;
});

/* ================= compte : connexion, inscription, profil ================= */
let authMode = 'register', authMsg = '', pickedAvatar = AVATARS[0], pendingScan = null, showPw = false;

function openAuth(mode, msg = '') {
  authMode = mode; authMsg = msg; showPw = false;
  pickedAvatar = ME ? ME.user.avatar : pickedAvatar;
  renderAuth(true);
  $('#welcome').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => { const f = $('#authBox input'); f && f.focus(); }, 60);
}
function closeAuth() { $('#welcome').hidden = true; document.body.style.overflow = ''; }

function renderAuth(fresh) {
  const keep = id => (!fresh && $('#' + id) ? $('#' + id).value : '');
  const vals = { aName: keep('aName') || (authMode === 'profile' && ME ? ME.user.name : ''), aEmail: keep('aEmail'), aPw: keep('aPw'), aPw2: keep('aPw2') };
  const avatars = `<fieldset class="avatars"><legend>${t('avatarL')}</legend><div class="avgrid">${AVATARS.map(a =>
    `<button type="button" class="av ${a === pickedAvatar ? 'on' : ''}" data-av="${a}" aria-pressed="${a === pickedAvatar}" aria-label="${a}">${ICON[a]}</button>`).join('')}</div></fieldset>`;
  const pwType = showPw ? 'text' : 'password';
  let html;
  if (authMode === 'profile' && ME) {
    html = `<h2 id="authTitle">${t('profT')}</h2>
      <p class="muted">${esc(t('emailShown', { email: ME.user.email }))}</p>
      <form id="authForm" class="aform" novalidate>
        <label class="fl"><span>${t('nameL')}</span><input id="aName" maxlength="40" autocomplete="nickname" value="${esc(vals.aName)}"></label>
        ${avatars}
        <p class="aerr" id="aErr" role="alert"></p>
        <button class="btn" type="submit">${t('save')}</button>
      </form>
      <div class="arow"><button class="link" type="button" id="logoutBtn">${t('logout')}</button>${ME.isAdmin ? '<a class="link" href="/admin.html">Administration</a>' : ''}<button class="link" type="button" id="closeAuth">${t('close')}</button></div>`;
  } else {
    const up = authMode === 'register';
    html = `<div class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="register" aria-selected="${up}" class="${up ? 'on' : ''}">${t('signUp')}</button>
        <button type="button" role="tab" data-tab="login" aria-selected="${!up}" class="${!up ? 'on' : ''}">${t('signIn')}</button>
      </div>
      <h2 id="authTitle">${up ? t('upT') : t('inT')}</h2>
      ${authMsg ? `<p class="anote">${esc(authMsg)}</p>` : `<p class="muted">${up ? t('upD') : t('inD')}</p>`}
      <form id="authForm" class="aform" novalidate>
        ${up ? `<label class="fl"><span>${t('nameL')}</span><input id="aName" maxlength="40" autocomplete="given-name" placeholder="${esc(t('namePh'))}" value="${esc(vals.aName)}"></label>` : ''}
        <label class="fl"><span>${t('emailL')}</span><input id="aEmail" type="email" dir="ltr" autocomplete="email" placeholder="${esc(t('emailPh'))}" value="${esc(vals.aEmail)}"></label>
        <label class="fl"><span>${t('pwL')}</span><span class="pw"><input id="aPw" type="${pwType}" dir="ltr" autocomplete="${up ? 'new-password' : 'current-password'}" placeholder="${up ? esc(t('pwPh')) : ''}" value="${esc(vals.aPw)}"><button type="button" id="pwToggle" class="pwt">${showPw ? t('hide') : t('show')}</button></span></label>
        ${up ? `<label class="fl"><span>${t('confirmL')}</span><input id="aPw2" type="${pwType}" dir="ltr" autocomplete="new-password" value="${esc(vals.aPw2)}"></label>${avatars}<p class="src">${t('dataNote')}</p>` : ''}
        <p class="aerr" id="aErr" role="alert"></p>
        <button class="btn" type="submit" id="aSubmit">${up ? t('signUp') : t('signIn')}</button>
      </form>
      <button class="link" type="button" id="browse">${t('browse')}</button>
      <p class="src">${t('proto')}</p>`;
  }
  $('#authBox').innerHTML = html;
}

$('#authBox').addEventListener('click', async e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { authMode = tab.dataset.tab; renderAuth(false); return; }
  const av = e.target.closest('[data-av]');
  if (av) { pickedAvatar = av.dataset.av; renderAuth(false); return; }
  if (e.target.closest('#pwToggle')) { showPw = !showPw; renderAuth(false); return; }
  if (e.target.closest('#browse')) { try { sessionStorage.setItem('sos-browse', '1'); } catch (x) {} pendingScan = null; closeAuth(); return; }
  if (e.target.closest('#closeAuth')) { closeAuth(); return; }
  if (e.target.closest('#logoutBtn')) {
    try { await api('POST', '/api/logout', {}); } catch (x) {}
    ME = null; closeAuth(); renderMe(); renderStatic(); toast(t('loggedOut')); route(true);
  }
});

$('#authBox').addEventListener('submit', async e => {
  e.preventDefault();
  const err = msg => { $('#aErr').textContent = msg; };
  const btn = e.target.querySelector('[type=submit]');
  const name = $('#aName') ? $('#aName').value.trim() : '';
  try {
    btn.disabled = true;
    if (authMode === 'profile') {
      if (name.length < 2) return err(t('errName'));
      ME = await api('PATCH', '/api/me', { name, avatar: pickedAvatar, lang: I18N.get() });
      closeAuth(); renderMe(); renderStatic(); toast(t('profSaved')); route(true);
      return;
    }
    const email = $('#aEmail').value.trim(), pw = $('#aPw').value;
    if (authMode === 'register') {
      if (name.length < 2) return err(t('errName'));
      if (!/^\S+@\S+\.\S{2,}$/.test(email)) return err(t('errEmail'));
      if (pw.length < 8) return err(t('errPw'));
      if (pw !== $('#aPw2').value) return err(t('errMismatch'));
      ME = await api('POST', '/api/register', { name, email, password: pw, avatar: pickedAvatar, lang: I18N.get() });
    } else {
      if (!email || !pw) return err(t('errCreds'));
      ME = await api('POST', '/api/login', { email, password: pw });
    }
    closeAuth(); renderMe(); renderStatic();
    toast(t('welcomeUser', { name: ME.user.name }));
    if (pendingScan) { const r = pendingScan; location.hash = 'scanner'; submitDonation(r); }
    else route(true);
  } catch (x) {
    err(errText(x));
  } finally { btn.disabled = false; }
});

$('#welcome').addEventListener('keydown', e => { if (e.key === 'Escape') closeAuth(); });
$('#welcome').addEventListener('click', e => { if (e.target.id === 'welcome') closeAuth(); });

function renderMe() {
  $('#meBtn').innerHTML = ME ? `<span class="meav">${ICON[ME.user.avatar] || ICON.stylo}</span><span class="mename">${esc(ME.user.name)}</span>` : '';
  $('#meBtn').setAttribute('aria-label', t('profT'));
  $('#signInBtn').hidden = !!ME;
}
$('#meBtn').addEventListener('click', () => openAuth('profile'));
$('#signInBtn').addEventListener('click', () => openAuth('login'));
document.addEventListener('click', e => { const b = e.target.closest('[data-auth]'); if (b && !b.closest('#authBox')) openAuth(b.dataset.auth); });

/* ================= navigation ================= */
const VIEWS = ['accueil', 'scanner', 'progression', 'operation'];
let currentView = null;
function route(langChange) {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'accueil';
  const changed = v !== currentView; currentView = v;
  VIEWS.forEach(n => ($('#v-' + n).hidden = n !== v));
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  if (changed) scrollTo({ top: 0, behavior: 'instant' });
  if (v === 'progression') renderProgress();
  if (v === 'scanner' && (!scanBusy || (langChange === true && scanStep === 'upload'))) renderUpload();
  if (v === 'operation' && changed) countUp($('.why-num'), 60000, '+');
}
addEventListener('hashchange', () => route(false));

/* ================= textes qui dépendent de la langue et du profil ================= */
function renderStatic() {
  I18N.apply();
  const n = myName();
  $('#hello').hidden = !n; $('#hello').textContent = n ? t('hello', { name: n }) : '';
  $('#heroPic .rh') && ($('#heroPic .rh').textContent = I18N.get() === 'ar' ? 'المتجر' : I18N.get() === 'en' ? 'SUPERMARKET' : 'SUPERMARCHÉ');
  renderQuotes(); renderFacts(); renderSteps(); renderMe(); renderHeroTexts();
}

/* ================= ACCUEIL ================= */
const HERO_ITEMS = [
  { id: 'cahier',   tip: 'tipCahier',   pos: 'left:2%;top:6%',      depth: 0.7, delay: 0 },
  { id: 'stylo',    tip: 'tipStylo',    pos: 'right:4%;top:2%',     depth: 1.1, delay: -1.5 },
  { id: 'livre',    tip: 'tipLivre',    pos: 'left:0;bottom:10%',   depth: 0.9, delay: -3 },
  { id: 'cartable', tip: 'tipCartable', pos: 'right:0;bottom:22%',  depth: 1.3, delay: -2 },
  { id: 'bus',      tip: 'tipBus',      pos: 'left:34%;bottom:-2%', depth: 0.5, delay: -4 }
];
function renderHero() {
  $('#heroPic').innerHTML = `
    <div class="receipt" dir="ltr" aria-hidden="true">
      <div class="rh">SUPERMARCHÉ</div>
      <div class="rl"><span>1 CAHIER</span><span>2.900</span></div>
      <div class="rl"><span>1 LAIT</span><span>1.450</span></div>
      <div class="rl"><span>1 PAIN</span><span>0.200</span></div>
      <div class="rl don"><span>1 DON VOLONTAI</span><span>1.000</span></div>
      <div class="rl rt"><span>TOTAL</span><span>5.550</span></div>
    </div>
    ${HERO_ITEMS.map(h => `<button type="button" class="float ${h.id === 'bus' ? 'bus' : ''}" data-id="${h.id}" data-depth="${h.depth}" data-tip="${h.tip}"
        style="${h.pos};animation-delay:${h.delay}s"><span class="fi"><span class="fx">${ICON[h.id]}</span></span><span class="tip"></span></button>`).join('')}
    <p class="hint"></p>`;
  initHeroMotion();
}
function renderHeroTexts() {
  document.querySelectorAll('#heroPic .float').forEach(b => { b.querySelector('.tip').textContent = t(b.dataset.tip); b.setAttribute('aria-label', t(b.dataset.tip)); });
  const h = $('#heroPic .hint'); if (h) h.textContent = t('heroHint');
}

/* les objets suivent la souris (ou le doigt, ou l'inclinaison du téléphone) et s'écartent quand on s'approche */
function initHeroMotion() {
  const pic = $('#heroPic'), rec = pic.querySelector('.receipt');
  const fl = [...pic.querySelectorAll('.float')].map(el => ({ el, fi: el.querySelector('.fi'), fx: el.querySelector('.fx'), d: +el.dataset.depth, x: 0, y: 0, r: 0 }));

  // clic / toucher : petit saut, le bus part faire un tour
  fl.forEach(f => f.el.addEventListener('click', () => {
    const cls = f.el.dataset.id === 'bus' ? 'drive' : 'pop';
    f.fx.classList.remove('pop', 'drive'); void f.fx.offsetWidth; f.fx.classList.add(cls);
    f.el.classList.add('show'); clearTimeout(f.t); f.t = setTimeout(() => f.el.classList.remove('show'), 2200);
  }));
  if (reduced) return;

  let nx = 0, ny = 0, px = null, py = null, rx = 0, ry = 0, raf = 0;
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
  addEventListener('pointermove', e => {
    if (pic.offsetParent === null) return;
    const b = pic.getBoundingClientRect();
    if (e.clientY < b.top - 200 || e.clientY > b.bottom + 200) { px = py = null; nx = ny = 0; return kick(); }
    nx = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width - 0.5) * 2));
    ny = Math.max(-1, Math.min(1, ((e.clientY - b.top) / b.height - 0.5) * 2));
    px = e.clientX; py = e.clientY; kick();
  }, { passive: true });
  pic.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') { px = py = null; kick(); } });
  if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    addEventListener('deviceorientation', e => {
      if (e.gamma == null || px !== null) return;
      nx = Math.max(-1, Math.min(1, e.gamma / 60)); ny = Math.max(-1, Math.min(1, (e.beta - 40) / 60)); kick();
    });
  }
  function step() {
    raf = 0; let moving = false;
    fl.forEach(f => {
      let tx = -nx * 10 * f.d, ty = -ny * 7 * f.d;              // parallaxe : chaque objet à sa profondeur
      if (px !== null) {                                           // le curseur repousse les objets proches
        const b = f.el.getBoundingClientRect();
        const dx = b.left + b.width / 2 - px, dy = b.top + b.height / 2 - py, dist = Math.hypot(dx, dy) || 1, R = 90;
        if (dist < R) { const push = ((R - dist) / R) * 20; tx += (dx / dist) * push; ty += (dy / dist) * push; }
      }
      const tr = nx * 5 * f.d;
      f.x += (tx - f.x) * 0.06; f.y += (ty - f.y) * 0.06; f.r += (tr - f.r) * 0.06;
      if (Math.abs(tx - f.x) > 0.2 || Math.abs(ty - f.y) > 0.2 || Math.abs(tr - f.r) > 0.2) moving = true;
      f.fi.style.transform = `translate(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px) rotate(${f.r.toFixed(1)}deg)`;
    });
    const trx = -ny * 4, try_ = nx * 6;                          // le ticket s'incline en 3D
    rx += (trx - rx) * 0.06; ry += (try_ - ry) * 0.06;
    if (Math.abs(trx - rx) > 0.1 || Math.abs(try_ - ry) > 0.1) moving = true;
    rec.style.transform = `translate(-50%,-50%) rotate(-3deg) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    if (moving) kick();
  }
}
let qi = 0, qTimer = null;
function renderQuotes() {
  const lang = I18N.get();
  $('#quotes').innerHTML = QUOTES.map((q, i) => `
    <figure class="quote${i === qi ? ' on' : ''}" style="margin:0">
      <div class="ar" dir="rtl" lang="ar">${q.ar}</div>
      ${lang === 'ar' ? '' : `<p>« ${L(q.tr)} »</p>`}<small>${L(q.src)}</small>
    </figure>`).join('');
  $('#qdots').innerHTML = QUOTES.map((_, i) => `<button type="button" aria-label="${i + 1}" class="${i === qi ? 'on' : ''}"></button>`).join('');
  document.querySelectorAll('#qdots button').forEach((b, i) => b.addEventListener('click', () => showQuote(i)));
}
function showQuote(i) {
  qi = i;
  document.querySelectorAll('.quote').forEach((q, k) => q.classList.toggle('on', k === i));
  document.querySelectorAll('#qdots button').forEach((b, k) => b.classList.toggle('on', k === i));
}
let factsCounted = false;
function renderFacts() {
  $('#facts').innerHTML = FACTS.map(f => `<div class="fact"><b data-n="${f.n}" data-s="${f.suffix}">${factsCounted ? big(f.n) + f.suffix : '0'}</b><span>${L(f.label)}</span></div>`).join('');
}
function renderSteps() {
  $('#steps').innerHTML = STEPS.map(s => `<li><b>${L(s.t)}</b>${L(s.d)}</li>`).join('');
}
function initHome() {
  renderHero();
  if (!reduced) qTimer = setInterval(() => showQuote((qi + 1) % QUOTES.length), 5500);
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting || factsCounted) return;
    factsCounted = true;
    e.target.querySelectorAll('b[data-n]').forEach(b => countUp(b, +b.dataset.n, b.dataset.s));
    io.unobserve(e.target);
  }), { threshold: 0.3 });
  io.observe($('#facts'));
}

/* ================= SCANNER ================= */
let scanBusy = false, scanStep = 'upload';
const stage = () => { scrollTo({ top: 0, behavior: 'instant' }); return $('#scanStage'); };

function renderUpload() {
  scanStep = 'upload';
  stage().innerHTML = `
    <h1>${t('btnScan')}</h1>
    <p class="muted">${t('scanHelp')}</p>
    <label class="drop" id="drop">
      <svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg>
      <b>${t('dropT')}</b>
      <span class="muted">${t('dropD')}</span>
      <input type="file" accept="image/*" capture="environment" id="file" hidden>
    </label>
    <p style="text-align:center;margin-top:14px"><button class="link" id="sample" type="button">${t('sample')}</button></p>
    <div class="privacy"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg><span>${t('privacy')}</span></div>`;
  const drop = $('#drop');
  $('#file').addEventListener('change', e => e.target.files[0] && startScan(e.target.files[0], false));
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) startScan(f, false); });
  $('#sample').addEventListener('click', async () => {
    const blob = await (await fetch('assets/ticket-exemple.jpg')).blob();
    startScan(blob, true);
  });
}

// prépare l'image : agrandit/réduit puis passe en niveaux de gris contrastés
function prepImage(url) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.min(1800, Math.max(1200, img.width)), h = Math.round(img.height * w / img.width);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        let g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        g = Math.max(0, Math.min(255, (g - 128) * 1.5 + 140));
        p[i] = p[i + 1] = p[i + 2] = g;
      }
      x.putImageData(d, 0, 0); ok(c);
    };
    img.onerror = ko; img.src = url;
  });
}

async function waitTesseract(ms = 8000) {
  const t0 = Date.now();
  while (!window.Tesseract) { if (Date.now() - t0 > ms) throw new Error('no-tesseract'); await new Promise(r => setTimeout(r, 200)); }
  return window.Tesseract;
}

async function runOCR(canvas, onP) {
  const T = await waitTesseract();
  let started = false;
  const job = T.recognize(canvas, 'fra', { logger: m => {
    if (m.status === 'recognizing text') { started = true; onP(m.progress); }
    else if ($('#sPct')) $('#sPct').textContent = t('loadingReader');
  } });
  // chien de garde : si la lecture n'a pas commencé en 30 s, on abandonne (90 s au total)
  const watchdog = new Promise((_, ko) => {
    setTimeout(() => !started && ko(new Error('no-start')), 30000);
    setTimeout(() => ko(new Error('timeout')), 90000);
  });
  const res = await Promise.race([job, watchdog]);
  return res.data.text;
}

async function startScan(file, isSample) {
  scanBusy = true; scanStep = 'reading';
  const url = URL.createObjectURL(file);
  stage().innerHTML = `
    <div class="scanning">
      <div class="shot"><img src="${url}" alt=""><div class="laser"></div></div>
      <div><h2>${t('reading')}</h2>
        <p class="muted">${t('readingD')}</p>
        <div class="pbar"><i id="sBar"></i></div><small class="muted" id="sPct">${t('prep')}</small></div>
    </div>`;
  const setP = p => { $('#sBar').style.width = Math.round(p * 100) + '%'; $('#sPct').textContent = Math.round(p * 100) + ' %'; };
  let text = null;
  try {
    const canvas = await prepImage(url);
    setP(0.05);
    text = await runOCR(canvas, p => setP(0.05 + p * 0.95));
  } catch (e) {
    console.warn('OCR indisponible :', e.message);
    // secours pour la démo : texte OCR réel enregistré du ticket d'exemple
    if (isSample && window.SAMPLE_OCR) { text = window.SAMPLE_OCR; toast(t('fallback')); }
  }
  URL.revokeObjectURL(url);
  if (text === null) { scanBusy = false; return renderManual(); }
  await new Promise(r => setTimeout(r, reduced ? 0 : 500));
  await handleResult(SOSParser.parseReceipt(text));
  scanBusy = false;
}

async function handleResult(r) {
  scanStep = 'result';
  if (r.status === 'no-donation') return renderState('warn', ICON.sos, t('noDonT'), t('noDonD'),
    `<a class="btn" href="#operation">${t('howBtn')}</a><button class="btn ghost" data-act="retry">${t('other')}</button>`);
  if (r.status === 'unreadable') return renderState('warn', ICON.sos, t('unreadT'), t('unreadD', { amount: `<b>${fmt(r.total)}</b>` }),
    `<button class="btn" data-act="retry">${t('retake')}</button>`);
  if (!ME) {
    // don trouvé, mais il faut un compte pour l'enregistrer : on le garde en attente
    pendingScan = r;
    renderState('', ICON.coeur, `<span dir="ltr">${fmt(r.total)}</span>`, t('loginToScan'),
      `<button class="btn" data-auth="register">${t('signUp')}</button><button class="btn ghost" data-auth="login">${t('signIn')}</button>`);
    openAuth('register', t('loginToScan'));
    return;
  }
  return submitDonation(r);
}

async function submitDonation(r) {
  pendingScan = null;
  try {
    const d = await api('POST', '/api/donations', { ticketId: r.ticket.id, amount: r.total });
    await loadMe();
    const don = (ME && ME.donations.find(x => x.id === d.id)) || { id: d.id, amount: d.amount };
    renderThanks(don, r);
  } catch (e) {
    if (e.status === 409) return renderState('warn', ICON.sos, t('dupT'),
      e.data.mine ? t('dupMine', { date: esc(dateOf(e.data.date)) }) : t('dupD', { date: esc(dateOf(e.data.date)) }),
      `<span class="idline">${esc(t('ticketLine', { n: r.ticket.ticket, date: r.ticket.date }))}</span><br><a class="btn" href="#progression">${t('btnProg')}</a><button class="btn ghost" data-act="retry">${t('other')}</button>`);
    if (e.status === 401) { ME = null; renderMe(); pendingScan = r; return openAuth('login', t('loginToScan')); }
    renderState('warn', ICON.sos, t('errServer'), '', `<button class="btn" data-act="retry">${t('other')}</button>`);
  }
}

function renderThanks(don, r) {
  scanStep = 'thanks';
  const th = thanks(don.amount), n = myName();
  stage().innerHTML = `
    <div class="state">
      <div class="big-ic heart">${ICON.coeur}</div>
      <span class="idline">${esc(t('ticketLine', { n: r.ticket.ticket, date: r.ticket.date }))} · ${esc(t('donLines', { n: r.lines.length }))}</span>
      <div class="amount" dir="ltr">${num(don.amount)}<small> ${t('dt')}</small></div>
      ${n ? `<p class="hello">${esc(t('thanksName', { name: n }))}</p>` : ''}
      <h2 class="thank-title">${L(th.title)}</h2>
      <p class="narrow" style="margin-inline:auto">${L(th.text)}</p>
      <p><b>${t('chooseNow')}</b></p>
      <div class="actions" style="justify-content:center">
        <button class="btn" id="goAlloc">${t('chooseMe')}</button>
        <button class="btn ghost" id="goGroup">${t('toGroup')}</button>
      </div>
      <div id="gArea"></div>
    </div>`;
  confetti();
  $('#goAlloc').addEventListener('click', () => allocateDonation(don));
  $('#goGroup').addEventListener('click', () => groupPicker(don));
}

function allocateDonation(don) {
  renderAllocator(don.amount, async alloc => {
    try {
      const res = await api('POST', `/api/donations/${don.id}/allocate`, alloc);
      await loadMe(); scanBusy = false;
      renderImpact(res.alloc, don.amount, t('yourGift'));
    } catch (e) { toast(errText(e)); }
  });
}

function groupPicker(don) {
  const gs = ME ? ME.groups : [];
  $('#gArea').innerHTML = `<form class="groupbox" id="gForm">
    <label><b>${t('pick')}</b><br><select id="gSel">${gs.map(g => `<option value="${g.id}">${esc(g.name)} (${fmt(g.pot)})</option>`).join('')}<option value="new">${t('newPot')}</option></select></label>
    <input id="gNew" maxlength="40" placeholder="${esc(t('newPotPh'))}" ${gs.length ? 'hidden' : ''}>
    <button class="btn" type="submit">${t('addToPot', { amount: fmt(don.amount) })}</button></form>`;
  $('#gSel').addEventListener('change', e => ($('#gNew').hidden = e.target.value !== 'new'));
  $('#gForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      let gid = $('#gSel').value;
      if (gid === 'new') {
        const name = $('#gNew').value.trim(); if (name.length < 2) return $('#gNew').focus();
        gid = (await api('POST', '/api/groups', { name })).id;
      }
      const g = await api('POST', `/api/donations/${don.id}/group`, { groupId: Number(gid) });
      await loadMe();
      toast(t('addedToast', { amount: fmt(don.amount), name: g.name }));
      location.hash = 'progression';
    } catch (x) { toast(errText(x)); }
  });
}

function renderState(kind, icon, title, text, actions) {
  stage().innerHTML = `<div class="state ${kind}"><div class="big-ic">${icon}</div><h2>${title}</h2><p class="narrow" style="margin-inline:auto">${text}</p><div class="actions" style="justify-content:center">${actions}</div></div>`;
  stage().querySelectorAll('[data-act=retry]').forEach(b => b.addEventListener('click', renderUpload));
}

function renderManual() {
  scanStep = 'manual';
  stage().innerHTML = `<div class="state warn"><div class="big-ic">${ICON.sos}</div>
    <h2>${t('manualT')}</h2>
    <p class="narrow" style="margin-inline:auto">${t('manualD')}</p>
    <form class="manual" id="man">
      <label>${t('mTicket')} <input id="mT" inputmode="numeric" required placeholder="32817"></label>
      <label>${t('mDate')} <input id="mD" required placeholder="02/12/2026" dir="ltr"></label>
      <label>${t('mAmount')} <input id="mA" inputmode="decimal" required placeholder="1.000" dir="ltr"></label>
      <button class="btn" type="submit">${t('validate')}</button>
      <button class="link" type="button" data-act="retry">${t('retryPhoto')}</button>
    </form></div>`;
  stage().querySelector('[data-act=retry]').addEventListener('click', renderUpload);
  $('#man').addEventListener('submit', e => {
    e.preventDefault();
    const a = parseFloat($('#mA').value.replace(',', '.'));
    const text = `Magasin manuel\n${$('#mD').value}\nTicket No ${$('#mT').value.replace(/\D/g, '')}\n1 DON VOLONTAIRE ${isFinite(a) ? a.toFixed(3) : '0'}`;
    handleResult(SOSParser.parseReceipt(text));
  });
}

/* ---------- répartiteur : où va mon argent ---------- */
function renderAllocator(budget, onDone, title = t('allocT')) {
  scanStep = 'alloc';
  const cnt = {}; CATALOG.forEach(c => (cnt[c.id] = 0));
  let bus = 0;
  const spent = () => r3(CATALOG.reduce((s, c) => s + cnt[c.id] * c.price, 0) + bus);
  const left = () => r3(budget - spent());

  stage().innerHTML = `<div class="alloc">
    <h2>${title}</h2>
    <p class="muted" style="text-align:center">${t('demoPrices')}</p>
    <div class="wallet"><div><span>${t('left')}</span><br><b id="left" dir="ltr">${fmt(budget)}</b></div><div class="wbar"><i id="wbar" style="width:100%"></i></div></div>
    <div class="pick">
      ${CATALOG.map(c => `<div class="item" data-id="${c.id}"><div class="ic">${ICON[c.id]}</div>
        <div><b>${L(c.name)}</b><small>${t('perUnit', { price: fmt(c.price) })}</small></div>
        <div class="step" dir="ltr"><button type="button" data-d="-1" aria-label="${t('remove')} ${esc(L(c.name))}">−</button><output>0</output><button type="button" data-d="1" aria-label="${t('add')} ${esc(L(c.name))}">+</button></div></div>`).join('')}
      <div class="item busi" data-id="bus"><div class="ic">${ICON.bus}</div>
        <div><b>${t('busT')}</b><small>${t('busD', { price: `${big(BUS_PRICE)} ${t('dt')}` })}</small></div>
        <div class="step" dir="ltr"><button type="button" data-d="-1" aria-label="${t('remove')} 1 ${t('dt')}">−</button><output>0</output><button type="button" data-d="1" aria-label="${t('add')} 1 ${t('dt')}">+</button></div></div>
    </div>
    <div class="confirm">
      <button class="btn ghost sm" id="allBus" type="button">${t('allBus')}</button>
      <button class="btn ghost sm" id="sosPick" type="button">${t('sosPick')}</button>
    </div>
    <div class="confirm"><button class="btn" id="ok" type="button">${t('confirm')}</button></div>
    <p class="muted" style="text-align:center;font-size:14px" id="restNote"></p>
  </div>`;

  const refresh = () => {
    const l = left();
    $('#left').textContent = fmt(l);
    $('#wbar').style.width = (budget ? (l / budget) * 100 : 0) + '%';
    document.querySelectorAll('.item').forEach(el => {
      const id = el.dataset.id, c = CATALOG.find(x => x.id === id);
      const n = id === 'bus' ? bus : cnt[id];
      el.querySelector('output').textContent = id === 'bus' ? fmt(bus) : n;
      el.querySelector('[data-d="-1"]').disabled = n <= 0;
      el.querySelector('[data-d="1"]').disabled = l <= 0 || (id !== 'bus' && c.price > l);
      el.classList.toggle('sel', n > 0);
    });
    $('#restNote').textContent = l > 0 ? t('restNote', { amount: fmt(l) }) : t('allSpent');
  };
  stage().querySelectorAll('.item').forEach(el => el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = +b.dataset.d, id = el.dataset.id;
    if (id === 'bus') bus = r3(Math.max(0, bus + d * Math.min(1, d > 0 ? left() : bus)));
    else cnt[id] = Math.max(0, cnt[id] + d);
    const o = el.querySelector('output'); o.classList.remove('bump'); void o.offsetWidth; o.classList.add('bump');
    refresh();
  }));
  $('#allBus').addEventListener('click', () => { bus = r3(bus + left()); refresh(); });
  const finish = () => onDone({ items: { ...cnt }, bus, free: left() });
  $('#sosPick').addEventListener('click', () => { CATALOG.forEach(c => (cnt[c.id] = 0)); bus = 0; finish(); });
  $('#ok').addEventListener('click', finish);
  refresh();
}

function recapList(a) {
  const li = CATALOG.filter(c => a.items[c.id]).map(c => `<li>${a.items[c.id]} × ${L(c.name)}</li>`);
  if (a.bus) li.push(`<li>${t('forBus', { amount: fmt(a.bus) })}</li>`);
  if (a.free) li.push(`<li>${t('sosChoice', { amount: fmt(a.free) })}</li>`);
  return `<ul class="recap">${li.join('')}</ul>`;
}

function renderImpact(a, amount, who) {
  scanStep = 'impact';
  const drops = [];
  CATALOG.forEach(c => { for (let i = 0; i < Math.min(a.items[c.id], 6); i++) drops.push(c.id); });
  if (a.bus || a.free) drops.push('coeur');
  const busPct = (a.bus / BUS_PRICE) * 100;
  stage().innerHTML = `<div class="state">
    <h2>${t('impactT', { who })}</h2>
    <div class="impact" dir="ltr">${drops.slice(0, 14).map((id, i) => `<div class="drop-it" style="--x:${(i % 2 ? 1 : -1) * (30 + (i * 23) % 90)}px;animation-delay:${i * 0.22}s">${ICON[id]}</div>`).join('')}
      <div class="bag">${ICON.cartable}</div></div>
    ${recapList(a)}
    ${a.bus ? `<p>${t('busFilled', { pct: `<b>${busPct.toFixed(4).replace('.', ',')}</b>`, n: `<b>${big(BUS_PRICE / a.bus)}</b>` })}</p>` : ''}
    <div class="actions" style="justify-content:center"><a class="btn" href="#progression">${t('seeAll')}</a><button class="btn ghost" data-act="retry">${t('other')}</button></div>
  </div>`;
  stage().querySelector('[data-act=retry]').addEventListener('click', renderUpload);
  setTimeout(confetti, drops.length * 220 + 300);
}

/* ================= PROGRESSION ================= */
const ZERO = { money: 0, tickets: 0, donors: 0, items: { stylo: 0, cahier: 0, crayons: 0, livre: 0, cartable: 0 }, bus: 0, free: 0 };
async function renderProgress() {
  try { STATS = await api('GET', '/api/stats'); } catch (e) { STATS = STATS || { demo: DEMO, real: ZERO }; }
  if (ME) { try { IMPACT = await api('GET', '/api/me/impact'); await loadMe(); } catch (e) {} } else IMPACT = null;
  if (currentView !== 'progression') return;
  renderMePanel();
  const D = STATS.demo, R = STATS.real;
  const me = { items: {} };
  CATALOG.forEach(c => (me.items[c.id] = IMPACT ? IMPACT.own.items[c.id] + IMPACT.groups.items[c.id] : 0));
  const demoMoney = CATALOG.reduce((s, c) => s + D.items[c.id] * c.price, 0) + D.bus + D.free;
  const total = demoMoney + R.money, pct = Math.min(1, total / D.goal);

  $('#progTitle').textContent = t('progT', { p: Math.floor(pct * 100) });
  const fill = $('#bigbar .fill'); fill.style.width = '0';
  requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = pct * 100 + '%')));
  $('#milestones').innerHTML = MILESTONES.map(m => `<div class="ms ${pct >= m.at ? 'ok' : ''}"><b dir="ltr">${m.at * 100} %</b>${L(m.label)}</div>`).join('');
  $('#kpis').innerHTML = `
    <div class="kpi"><b data-n="${total}">0</b><span>${t('received', { goal: big(D.goal) })}</span></div>
    <div class="kpi"><b data-n="${D.donors + R.donors}">0</b><span>${t('donors')}</span></div>
    <div class="kpi"><b data-n="${CATALOG.reduce((s, c) => s + D.items[c.id] + R.items[c.id], 0)}">0</b><span>${t('supplies')}</span></div>`;
  document.querySelectorAll('#kpis b').forEach(b => countUp(b, +b.dataset.n));
  $('#realLine').textContent = t('realLine', { money: num(R.money), donors: R.donors });

  const busMoney = D.bus + R.bus, busPct = Math.min(1, busMoney / BUS_PRICE);
  $('#road').innerHTML = `
    <div class="pct"><b>${(busPct * 100).toFixed(1).replace('.', ',')} %</b><br>${big(busMoney)} / ${big(BUS_PRICE)} ${t('dt')}</div>
    <svg class="school" viewBox="0 0 110 100"><path d="M10 45 55 15l45 30z" fill="#C82A45"/><rect x="18" y="45" width="74" height="52" fill="#fff"/><rect x="47" y="70" width="16" height="27" fill="#0077CC"/><rect x="26" y="55" width="14" height="12" fill="#00AEEF"/><rect x="70" y="55" width="14" height="12" fill="#00AEEF"/><text x="55" y="40" text-anchor="middle" font-family="Cairo" font-weight="800" font-size="11" fill="#fff">${t('school')}</text></svg>
    <div class="busbox">${ICON.bus}</div>`;
  const road = $('#road'), box = road.querySelector('.busbox');
  road.classList.add('moving');
  requestAnimationFrame(() => requestAnimationFrame(() => { box.style.left = (busPct * Math.max(0, road.clientWidth - 280)) + 'px'; }));
  setTimeout(() => road.classList.remove('moving'), 2500);

  $('#itemsDone').innerHTML = CATALOG.map(c => `<div class="done"><div class="ic">${ICON[c.id]}</div>
    <b data-n="${D.items[c.id] + R.items[c.id]}">0</b><span>${L(c.plural)}</span>
    <span class="you">${me.items[c.id] ? t('thanksYou', { n: me.items[c.id] }) : ''}</span></div>`).join('');
  document.querySelectorAll('#itemsDone b').forEach(b => countUp(b, +b.dataset.n));

  renderGroups();
  renderMine();
}

/* ---------- ma progression personnelle ---------- */
const BADGES = [
  { at: 1, icon: 'stylo', k: 'b1' }, { at: 3, icon: 'cahier', k: 'b2' }, { at: 8, icon: 'livre', k: 'b3' },
  { at: 15, icon: 'crayons', k: 'b4' }, { at: 30, icon: 'cartable', k: 'b5' }, { at: 50, icon: 'bus', k: 'b6' }
];
function renderMePanel() {
  const P = $('#mePanel');
  if (!ME) {
    P.innerHTML = `<div class="melogin"><div class="mlic">${ICON.cartable}</div><div>
      <h1>${t('meLoginT')}</h1><p class="muted">${t('meLoginD')}</p>
      <div class="actions"><button class="btn" data-auth="register">${t('signUp')}</button><button class="btn ghost" data-auth="login">${t('signIn')}</button></div></div></div>`;
    return;
  }
  const I = IMPACT || { given: 0, tickets: 0, inGroups: 0, own: { items: {}, bus: 0, free: 0 }, groups: { items: {}, bus: 0, free: 0 } };
  const given = I.given, n = BADGES.length;
  const unlocked = BADGES.filter(b => given >= b.at).length;
  const next = BADGES[unlocked], prevAt = unlocked ? BADGES[unlocked - 1].at : 0;
  // la barre s'arrête au centre du dernier badge débloqué, puis avance vers le suivant
  const center = i => (i + 0.5) / n;
  const fill = !next ? 1 : !unlocked ? (given / next.at) * center(0)
    : center(unlocked - 1) + ((given - prevAt) / (next.at - prevAt)) * (center(unlocked) - center(unlocked - 1));
  const ownN = CATALOG.reduce((s, c) => s + (I.own.items[c.id] || 0), 0);
  const groupsN = CATALOG.reduce((s, c) => s + (I.groups.items[c.id] || 0), 0) + I.groups.bus;

  // badge débloqué depuis la dernière visite ?
  let seen = 0; const key = 'sos-badges-' + ME.user.id;
  try { seen = +localStorage.getItem(key) || 0; localStorage.setItem(key, unlocked); } catch (e) {}
  const fresh = unlocked > seen ? unlocked - 1 : -1;

  const bag = CATALOG.filter(c => I.own.items[c.id]).flatMap(c => {
    const k = I.own.items[c.id], shown = Math.min(k, 8);
    return [...Array(shown).keys()].map(() => `<i class="bi">${ICON[c.id]}</i>`).concat(k > shown ? [`<span class="more">+${k - shown}</span>`] : []);
  });

  P.innerHTML = `
    <div class="mehead"><span class="meav big">${ICON[ME.user.avatar] || ICON.stylo}</span>
      <div><p class="kicker">${t('meT')}</p><h1>${esc(t('meTitle', { name: ME.user.name }))}</h1></div></div>
    <div class="mekpis">
      <div class="kpi"><b dir="ltr">${num(given)}</b><span>${t('given')}</span></div>
      <div class="kpi"><b data-n="${I.tickets}">0</b><span>${t('ticketsN')}</span></div>
      <div class="kpi"><b data-n="${ownN}">0</b><span>${t('myItems')}</span></div>
      <div class="kpi"><b data-n="${ME.groups.length}">0</b><span>${t('myGroupsN')}</span></div>
    </div>
    <h2>${t('badgesT')}</h2>
    <div class="track"><div class="trail"><i class="tfill"></i></div>
      ${BADGES.map((b, i) => `<div class="node ${given >= b.at ? 'on' : ''} ${i === fresh ? 'new' : ''}" style="--i:${i}">
        <span class="nic">${ICON[b.icon]}</span><b>${t(b.k)}</b><small dir="ltr">${fmt(b.at)}</small></div>`).join('')}
    </div>
    <p class="nextline">${next ? esc(t('nextBadge', { amount: fmt(r3(next.at - given)), badge: t(next.k) })) : t('allBadges')}</p>
    <div class="me2">
      <div class="mecard"><h3>${t('bagT')}</h3>
        ${bag.length ? `<div class="bag">${bag.map((x, i) => x.replace('class="bi"', `class="bi" style="animation-delay:${i * 0.07}s"`)).join('')}</div>` : `<p class="muted">${t('bagEmpty')}</p><a class="btn sm" href="#scanner">${t('btnScan')}</a>`}
        ${I.own.free ? `<ul class="recap"><li>${t('sosChoice', { amount: fmt(I.own.free) })}</li></ul>` : ''}
      </div>
      <div class="mecard"><h3>${t('busShareT')}</h3>
        <div class="minibus" dir="ltr">${ICON.bus}</div>
        <p>${I.own.bus ? t('busShareD', { amount: `<b>${fmt(I.own.bus)}</b>`, pct: `<b>${((I.own.bus / BUS_PRICE) * 100).toFixed(4).replace('.', ',')}</b>` }) : t('busNone')}</p>
      </div>
    </div>
    ${groupsN ? `<div class="mecard"><h3>${t('withGroups')}</h3>${recapList(I.groups)}</div>` : ''}`;

  P.querySelectorAll('.mekpis b[data-n]').forEach(b => countUp(b, +b.dataset.n, '', 900));
  const tf = P.querySelector('.tfill');
  requestAnimationFrame(() => requestAnimationFrame(() => (tf.style.width = (fill * 100).toFixed(1) + '%')));
  if (fresh >= 0) setTimeout(() => { toast(`${t('unlocked')} ${t(BADGES[fresh].k)}`); confetti(); }, 900);
}

function renderMine() {
  const dons = ME ? ME.donations : [];
  $('#mineBand').hidden = !dons.length;
  $('#mineTitle').textContent = ME ? t('mineNamed', { name: ME.user.name }) : t('mineT');
  $('#mine').innerHTML = dons.map(d => `<div class="mine-row"><span><span>${esc(dateOf(d.date))}</span> · <b dir="ltr">${fmt(d.amount)}</b></span>
    ${d.alloc ? `<span class="muted">${t('split')}</span>` : d.groupId ? `<span class="muted">${t('inPot', { name: `<bdi>${esc(d.groupName || '')}</bdi>` })}</span>` : `<button class="btn sm" data-m="${d.id}">${t('splitThis')}</button>`}</div>`).join('');
  document.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
    const d = ME.donations.find(x => x.id === +b.dataset.m);
    scanBusy = true; location.hash = 'scanner';
    setTimeout(() => allocateDonation(d), 30);
  }));
}

function renderGroups() {
  $('#groupForms').hidden = !ME;
  $('#groupsLogin').hidden = !!ME;
  const gs = ME ? ME.groups : [];
  $('#groups').innerHTML = gs.length ? gs.map(g => `<div class="group"><header><h3><bdi>${esc(g.name)}</bdi></h3><span class="pot" dir="ltr">${fmt(g.pot)}</span></header>
      <p class="code">${t('codeL')} <b dir="ltr">${esc(g.code)}</b> <button type="button" class="link" data-copy="${esc(g.code)}">${t('copy')}</button></p>
      <div class="members">${g.members.map(m => `<span>${ICON[m.avatar] ? `<i class="mav">${ICON[m.avatar]}</i>` : ''}${esc(m.name)} · <bdi>${fmt(m.given)}</bdi></span>`).join('')}</div>
      ${g.allocs.map(a => recapList(a)).join('')}
      <div class="actions">${g.left > 0 ? `<button class="btn sm" data-g="${g.id}">${t('together', { amount: fmt(g.left) })}</button>` : g.pot ? `<span class="muted">${t('allSplit')}</span>` : ''}
      <button class="link" type="button" data-leave="${g.id}">${t('leave')}</button></div></div>`).join('')
    : (ME ? `<p class="empty">${t('noGroups')}</p>` : '');
  document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('copied')); } catch (e) { toast(b.dataset.copy); }
  }));
  document.querySelectorAll('[data-leave]').forEach(b => b.addEventListener('click', async () => {
    try { ME = await api('POST', `/api/groups/${b.dataset.leave}/leave`, {}); renderGroups(); } catch (e) { toast(errText(e)); }
  }));
  document.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => {
    const g = ME.groups.find(x => x.id === +b.dataset.g);
    scanBusy = true; location.hash = 'scanner';
    setTimeout(() => renderAllocator(g.left, async alloc => {
      try {
        const res = await api('POST', `/api/groups/${g.id}/allocate`, alloc);
        await loadMe(); scanBusy = false;
        renderImpact(res.alloc, g.left, t('groupWho', { name: `<bdi>${esc(g.name)}</bdi>` }));
      } catch (e) { toast(errText(e)); }
    }, t('groupAllocT', { name: `<bdi>${esc(g.name)}</bdi>` })), 30);
  }));
}

$('#newGroup').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('#gName').value.trim(); if (name.length < 2) return $('#gName').focus();
  try { const g = await api('POST', '/api/groups', { name }); await loadMe(); $('#gName').value = ''; renderGroups(); toast(t('groupCreated', { name: g.name }) + ' · ' + g.code); }
  catch (x) { toast(errText(x)); }
});
$('#joinGroup').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#gCode').value.trim(); if (!code) return $('#gCode').focus();
  try { const g = await api('POST', '/api/groups/join', { code }); await loadMe(); $('#gCode').value = ''; renderGroups(); toast(t('joinedToast', { name: g.name })); }
  catch (x) { toast(errText(x)); }
});

/* ================= démarrage ================= */
initHome();
renderLangMenus();
renderStatic();
route(false);
loadMe().then(() => {
  renderMe(); renderStatic(); route(true);
  let browsing = false; try { browsing = !!sessionStorage.getItem('sos-browse'); } catch (e) {}
  if (!ME && !browsing) openAuth('register');
});
}
