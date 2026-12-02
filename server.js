// server.js — serveur Merci SOS : pages + API (comptes, tickets, répartitions, cagnottes, stats).
// Aucune dépendance : node:http, node:sqlite, node:crypto. Lancer : node server.js
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const SECRET = process.env.SECRET || 'dev-secret-change-me';
if (PROD && SECRET === 'dev-secret-change-me') console.warn('⚠ Définissez la variable SECRET en production.');
const PUBLIC = path.join(__dirname, 'public');
const SESSION_DAYS = 30;
// Comptes administrateurs : e-mails séparés par des virgules dans la variable ADMIN_EMAILS (Railway)
const ADMIN_EMAILS = String(process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
const isAdmin = user => !!user && ADMIN_EMAILS.includes(String(user.email).toLowerCase());

// Prix DÉMO (les mêmes que dans public/js/data.js) — le serveur recalcule tout lui-même
const PRICES = { stylo: 1, cahier: 3, crayons: 5, livre: 8, cartable: 30 };
const ITEMS = Object.keys(PRICES);
const AVATARS = ['stylo', 'cahier', 'crayons', 'livre', 'cartable', 'bus'];
const DEMO = { goal: 100000, donors: 9876, items: { stylo: 2140, cahier: 1890, crayons: 640, livre: 410, cartable: 96 }, bus: 12650, free: 4180 };
const r3 = n => Math.round(n * 1000) / 1000;

/* ---------------- outils ---------------- */
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, saltHex, keyHex] = String(stored).split('$');
  if (!saltHex || !keyHex) return false;
  const key = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

function send(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const fail = (res, status, error) => send(res, status, { error });

function readJson(req) {
  return new Promise((ok, ko) => {
    let size = 0, chunks = [];
    req.on('data', c => { size += c.length; if (size > 20000) { ko(new Error('too-big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch (e) { ko(e); } });
    req.on('error', ko);
  });
}

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function sessionCookie(token, maxAge) {
  return `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${PROD ? '; Secure' : ''}`;
}

// limite simple : 10 tentatives de connexion / inscription par IP et par 10 minutes
const hits = new Map();
function limited(req, key, max = 10, windowMs = 10 * 60 * 1000) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const k = key + '|' + ip, now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}

/* ---------------- sessions ---------------- */
const q = {
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userById: db.prepare('SELECT id, name, email, avatar, lang, created_at FROM users WHERE id = ?'),
  insertUser: db.prepare('INSERT INTO users (name, email, pass_hash, avatar, lang) VALUES (?, ?, ?, ?, ?)'),
  updateUser: db.prepare('UPDATE users SET name = ?, avatar = ?, lang = ? WHERE id = ?'),
  insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
  sessionUser: db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
  purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),

  donationByHash: db.prepare('SELECT d.created_at, d.user_id FROM donations d WHERE ticket_hash = ?'),
  insertDonation: db.prepare('INSERT INTO donations (user_id, ticket_hash, amount) VALUES (?, ?, ?)'),
  donation: db.prepare('SELECT * FROM donations WHERE id = ? AND user_id = ?'),
  myDonations: db.prepare(`SELECT d.id, d.amount, d.allocated, d.created_at, d.group_id, g.name AS group_name
                           FROM donations d LEFT JOIN groups g ON g.id = d.group_id WHERE d.user_id = ? ORDER BY d.id DESC`),
  setAllocated: db.prepare('UPDATE donations SET allocated = 1 WHERE id = ?'),
  setGroup: db.prepare('UPDATE donations SET group_id = ? WHERE id = ?'),
  insertAlloc: db.prepare(`INSERT INTO allocations (user_id, donation_id, group_id, stylo, cahier, crayons, livre, cartable, bus, free)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  allocByDonation: db.prepare('SELECT * FROM allocations WHERE donation_id = ?'),

  insertGroup: db.prepare('INSERT INTO groups (name, code, owner_id) VALUES (?, ?, ?)'),
  groupByCode: db.prepare('SELECT * FROM groups WHERE code = ?'),
  group: db.prepare('SELECT * FROM groups WHERE id = ?'),
  isMember: db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?'),
  addMember: db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)'),
  leaveGroup: db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?'),
  myGroups: db.prepare('SELECT g.* FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY g.id DESC'),
  groupMembers: db.prepare(`SELECT u.id, u.name, u.avatar,
                              COALESCE((SELECT SUM(amount) FROM donations d WHERE d.group_id = m.group_id AND d.user_id = u.id), 0) AS given
                            FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.joined_at`),
  groupPot: db.prepare('SELECT COALESCE(SUM(amount), 0) AS pot FROM donations WHERE group_id = ?'),
  groupAllocs: db.prepare('SELECT a.*, u.name AS by_name FROM allocations a JOIN users u ON u.id = a.user_id WHERE a.group_id = ? ORDER BY a.id'),

  statsMoney: db.prepare('SELECT COALESCE(SUM(amount), 0) AS money, COUNT(*) AS tickets, COUNT(DISTINCT user_id) AS donors FROM donations'),
  statsAlloc: db.prepare(`SELECT COALESCE(SUM(stylo),0) stylo, COALESCE(SUM(cahier),0) cahier, COALESCE(SUM(crayons),0) crayons,
                          COALESCE(SUM(livre),0) livre, COALESCE(SUM(cartable),0) cartable, COALESCE(SUM(bus),0) bus, COALESCE(SUM(free),0) free FROM allocations`),
  // mes choix personnels (dons que j'ai répartis moi-même)
  myOwnAlloc: db.prepare(`SELECT COALESCE(SUM(stylo),0) stylo, COALESCE(SUM(cahier),0) cahier, COALESCE(SUM(crayons),0) crayons,
                       COALESCE(SUM(livre),0) livre, COALESCE(SUM(cartable),0) cartable, COALESCE(SUM(bus),0) bus, COALESCE(SUM(free),0) free
                       FROM allocations a WHERE a.donation_id IN (SELECT id FROM donations WHERE user_id = ?)`),
  // ce que mes cagnottes ont acheté
  myGroupAlloc: db.prepare(`SELECT COALESCE(SUM(stylo),0) stylo, COALESCE(SUM(cahier),0) cahier, COALESCE(SUM(crayons),0) crayons,
                       COALESCE(SUM(livre),0) livre, COALESCE(SUM(cartable),0) cartable, COALESCE(SUM(bus),0) bus, COALESCE(SUM(free),0) free
                       FROM allocations a WHERE a.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?)`),
  myTotals: db.prepare(`SELECT COALESCE(SUM(amount),0) given, COUNT(*) tickets,
                        COALESCE(SUM(CASE WHEN group_id IS NOT NULL THEN amount END),0) in_groups FROM donations WHERE user_id = ?`)
};

const qa = {
  users: db.prepare(`SELECT u.id, u.name, u.email, u.avatar, u.lang, u.created_at,
      (SELECT MAX(expires_at) FROM sessions s WHERE s.user_id = u.id) AS last_exp,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions,
      (SELECT COUNT(*) FROM donations d WHERE d.user_id = u.id) AS tickets,
      (SELECT COALESCE(SUM(amount),0) FROM donations d WHERE d.user_id = u.id) AS given
    FROM users u ORDER BY u.id DESC`),
  donations: db.prepare(`SELECT d.id, d.amount, d.created_at, d.allocated, d.ticket_hash, u.name AS user_name, u.email AS user_email, g.name AS group_name
    FROM donations d JOIN users u ON u.id = d.user_id LEFT JOIN groups g ON g.id = d.group_id ORDER BY d.id DESC`),
  groups: db.prepare(`SELECT g.id, g.name, g.code, g.created_at, u.name AS owner,
      (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS members,
      (SELECT COALESCE(SUM(amount),0) FROM donations d WHERE d.group_id = g.id) AS pot
    FROM groups g JOIN users u ON u.id = g.owner_id ORDER BY g.id DESC`),
  allocTotals: db.prepare(`SELECT COALESCE(SUM(stylo),0) stylo, COALESCE(SUM(cahier),0) cahier, COALESCE(SUM(crayons),0) crayons,
      COALESCE(SUM(livre),0) livre, COALESCE(SUM(cartable),0) cartable, COALESCE(SUM(bus),0) bus, COALESCE(SUM(free),0) free FROM allocations`),
  delUser: db.prepare('DELETE FROM users WHERE id = ?'),
  delDonation: db.prepare('DELETE FROM donations WHERE id = ?'),
  delGroup: db.prepare('DELETE FROM groups WHERE id = ?')
};

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  q.insertSession.run(sha(token), userId, Date.now() + SESSION_DAYS * 864e5);
  return sessionCookie(token, SESSION_DAYS * 86400);
}
function currentUser(req) {
  const sid = cookies(req).sid;
  if (!sid) return null;
  const row = q.sessionUser.get(sha(sid), Date.now());
  return row ? q.userById.get(row.user_id) : null;
}

/* ---------------- validation ---------------- */
const cleanName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
const validEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s);

function readAlloc(body, budget) {
  const items = {};
  for (const k of ITEMS) {
    const n = Number(body.items && body.items[k] || 0);
    if (!Number.isInteger(n) || n < 0 || n > 10000) return null;
    items[k] = n;
  }
  const bus = r3(Number(body.bus || 0));
  if (!(bus >= 0)) return null;
  const spent = r3(ITEMS.reduce((s, k) => s + items[k] * PRICES[k], 0) + bus);
  if (spent > budget + 0.0005) return null;
  return { items, bus, free: r3(budget - spent) };
}

function groupView(g, userId) {
  const pot = r3(q.groupPot.get(g.id).pot);
  const allocs = q.groupAllocs.all(g.id);
  const spent = r3(allocs.reduce((s, a) => s + ITEMS.reduce((x, k) => x + a[k] * PRICES[k], 0) + a.bus + a.free, 0));
  return {
    id: g.id, name: g.name, code: g.code, isOwner: g.owner_id === userId, pot, spent, left: r3(pot - spent),
    members: q.groupMembers.all(g.id).map(m => ({ name: m.name, avatar: m.avatar, given: r3(m.given), me: m.id === userId })),
    allocs: allocs.map(a => ({ by: a.by_name, items: Object.fromEntries(ITEMS.map(k => [k, a[k]])), bus: a.bus, free: a.free }))
  };
}

function meView(user) {
  const dons = q.myDonations.all(user.id).map(d => {
    const a = d.allocated ? q.allocByDonation.get(d.id) : null;
    return { id: d.id, amount: d.amount, date: d.created_at, groupId: d.group_id, groupName: d.group_name,
             alloc: a ? { items: Object.fromEntries(ITEMS.map(k => [k, a[k]])), bus: a.bus, free: a.free } : null };
  });
  return { user, isAdmin: isAdmin(user), donations: dons, groups: q.myGroups.all(user.id).map(g => groupView(g, user.id)) };
}

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = 'SOS-'; for (let i = 0; i < 5; i++) c += A[crypto.randomInt(A.length)];
    if (!q.groupByCode.get(c)) return c;
  }
}

/* ---------------- API ---------------- */
async function api(req, res, url) {
  const m = req.method, p = url.pathname;

  // protection CSRF : les requêtes qui modifient doivent venir de notre propre site
  if (m !== 'GET') {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return fail(res, 403, 'bad-origin');
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return fail(res, 415, 'json-only');
  }
  let body = {};
  if (m === 'POST' || m === 'PATCH') {
    try { body = await readJson(req); } catch (e) { return fail(res, 400, 'bad-json'); }
  }

  // --- statistiques publiques (aucune connexion nécessaire)
  if (m === 'GET' && p === '/api/stats') {
    const money = q.statsMoney.get(), a = q.statsAlloc.get();
    return send(res, 200, { demo: DEMO, prices: PRICES, real: { money: r3(money.money), tickets: money.tickets, donors: money.donors,
      items: Object.fromEntries(ITEMS.map(k => [k, a[k]])), bus: r3(a.bus), free: r3(a.free) } });
  }

  // --- inscription
  if (m === 'POST' && p === '/api/register') {
    if (limited(req, 'auth')) return fail(res, 429, 'too-many');
    const name = cleanName(body.name), email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '');
    const avatar = AVATARS.includes(body.avatar) ? body.avatar : 'stylo', lang = ['fr', 'ar', 'en'].includes(body.lang) ? body.lang : 'fr';
    if (name.length < 2) return fail(res, 400, 'name');
    if (!validEmail(email)) return fail(res, 400, 'email');
    if (pw.length < 8 || pw.length > 200) return fail(res, 400, 'password');
    if (q.userByEmail.get(email)) return fail(res, 409, 'email-taken');
    const { lastInsertRowid } = q.insertUser.run(name, email, hashPassword(pw), avatar, lang);
    const user = q.userById.get(Number(lastInsertRowid));
    return send(res, 201, meView(user), { 'Set-Cookie': startSession(res, user.id) });
  }

  // --- connexion
  if (m === 'POST' && p === '/api/login') {
    if (limited(req, 'auth')) return fail(res, 429, 'too-many');
    const email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '');
    const row = q.userByEmail.get(email);
    if (!row || !checkPassword(pw, row.pass_hash)) return fail(res, 401, 'credentials');
    return send(res, 200, meView(q.userById.get(row.id)), { 'Set-Cookie': startSession(res, row.id) });
  }

  // --- déconnexion
  if (m === 'POST' && p === '/api/logout') {
    const sid = cookies(req).sid; if (sid) q.deleteSession.run(sha(sid));
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
  }

  // --- tout ce qui suit demande d'être connecté
  const user = currentUser(req);
  if (!user) return fail(res, 401, 'login-required');

  if (m === 'GET' && p === '/api/me') return send(res, 200, meView(user));

  // --- administration : réservée aux e-mails de ADMIN_EMAILS (jamais de mot de passe renvoyé)
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(user)) return fail(res, 403, 'admin-only');
    if (m === 'GET' && p === '/api/admin/overview') {
      const now = Date.now(), money = q.statsMoney.get();
      const users = qa.users.all(now).map(u => ({ id: u.id, name: u.name, email: u.email, avatar: u.avatar, lang: u.lang, created_at: u.created_at,
        last_login: u.last_exp ? new Date(u.last_exp - SESSION_DAYS * 864e5).toISOString() : null,
        active_sessions: u.active_sessions, tickets: u.tickets, given: r3(u.given), admin: isAdmin(u) }));
      const donations = qa.donations.all().map(d => ({ id: d.id, amount: d.amount, created_at: d.created_at, allocated: !!d.allocated,
        fingerprint: d.ticket_hash.slice(0, 12), user_name: d.user_name, user_email: d.user_email, group_name: d.group_name }));
      return send(res, 200, { stats: { users: users.length, tickets: money.tickets, donors: money.donors, money: r3(money.money),
        groups: qa.groups.all().length, items: qa.allocTotals.get() }, users, donations, groups: qa.groups.all() });
    }
    if (m === 'POST' && p === '/api/admin/delete') {
      const id = Number(body.id), type = body.type;
      if (!Number.isInteger(id)) return fail(res, 400, 'id');
      if (type === 'user') { if (id === user.id) return fail(res, 400, 'self'); qa.delUser.run(id); }
      else if (type === 'donation') qa.delDonation.run(id);
      else if (type === 'group') qa.delGroup.run(id);
      else return fail(res, 400, 'type');
      return send(res, 200, { ok: true });
    }
    return fail(res, 404, 'not-found');
  }

  if (m === 'PATCH' && p === '/api/me') {
    const name = body.name !== undefined ? cleanName(body.name) : user.name;
    if (name.length < 2) return fail(res, 400, 'name');
    const avatar = AVATARS.includes(body.avatar) ? body.avatar : user.avatar;
    const lang = ['fr', 'ar', 'en'].includes(body.lang) ? body.lang : user.lang;
    q.updateUser.run(name, avatar, lang, user.id);
    return send(res, 200, meView(q.userById.get(user.id)));
  }

  // --- nouveau ticket scanné : le serveur vérifie qu'il n'a JAMAIS été compté (pour tout le site)
  if (m === 'POST' && p === '/api/donations') {
    const ticketId = String(body.ticketId || '').slice(0, 80);
    const amount = r3(Number(body.amount));
    if (!/^MG[\w]+-\d{8}-T\d{3,8}$/.test(ticketId)) return fail(res, 400, 'ticket');
    if (!(amount >= 0.5 && amount <= 500)) return fail(res, 400, 'amount');
    const h = hmac('ticket|' + ticketId);
    const seen = q.donationByHash.get(h);
    if (seen) return send(res, 409, { error: 'already-scanned', date: seen.created_at, mine: seen.user_id === user.id });
    const { lastInsertRowid } = q.insertDonation.run(user.id, h, amount);
    return send(res, 201, { id: Number(lastInsertRowid), amount });
  }

  let mm;
  // --- répartir un don personnel
  if (m === 'POST' && (mm = p.match(/^\/api\/donations\/(\d+)\/allocate$/))) {
    const d = q.donation.get(Number(mm[1]), user.id);
    if (!d) return fail(res, 404, 'not-found');
    if (d.allocated || d.group_id) return fail(res, 409, 'already-used');
    const a = readAlloc(body, d.amount); if (!a) return fail(res, 400, 'alloc');
    q.insertAlloc.run(user.id, d.id, null, a.items.stylo, a.items.cahier, a.items.crayons, a.items.livre, a.items.cartable, a.bus, a.free);
    q.setAllocated.run(d.id);
    return send(res, 200, { alloc: a });
  }

  // --- mettre un don dans une cagnotte
  if (m === 'POST' && (mm = p.match(/^\/api\/donations\/(\d+)\/group$/))) {
    const d = q.donation.get(Number(mm[1]), user.id);
    if (!d) return fail(res, 404, 'not-found');
    if (d.allocated || d.group_id) return fail(res, 409, 'already-used');
    const gid = Number(body.groupId);
    if (!q.isMember.get(gid, user.id)) return fail(res, 403, 'not-member');
    q.setGroup.run(gid, d.id);
    return send(res, 200, groupView(q.group.get(gid), user.id));
  }

  // --- créer une cagnotte
  if (m === 'POST' && p === '/api/groups') {
    const name = cleanName(body.name); if (name.length < 2) return fail(res, 400, 'name');
    const { lastInsertRowid } = q.insertGroup.run(name, newCode(), user.id);
    const gid = Number(lastInsertRowid); q.addMember.run(gid, user.id);
    return send(res, 201, groupView(q.group.get(gid), user.id));
  }

  // --- rejoindre une cagnotte avec son code
  if (m === 'POST' && p === '/api/groups/join') {
    if (limited(req, 'join', 30)) return fail(res, 429, 'too-many');
    const g = q.groupByCode.get(String(body.code || '').trim().toUpperCase());
    if (!g) return fail(res, 404, 'code');
    q.addMember.run(g.id, user.id);
    return send(res, 200, groupView(g, user.id));
  }

  // --- répartir l'argent d'une cagnotte (tout membre peut le faire)
  if (m === 'POST' && (mm = p.match(/^\/api\/groups\/(\d+)\/allocate$/))) {
    const g = q.group.get(Number(mm[1]));
    if (!g || !q.isMember.get(g.id, user.id)) return fail(res, 403, 'not-member');
    const view = groupView(g, user.id);
    if (view.left <= 0) return fail(res, 409, 'empty');
    const a = readAlloc(body, view.left); if (!a) return fail(res, 400, 'alloc');
    q.insertAlloc.run(user.id, null, g.id, a.items.stylo, a.items.cahier, a.items.crayons, a.items.livre, a.items.cartable, a.bus, a.free);
    return send(res, 200, { alloc: a, group: groupView(g, user.id) });
  }

  // --- quitter une cagnotte
  if (m === 'POST' && (mm = p.match(/^\/api\/groups\/(\d+)\/leave$/))) {
    q.leaveGroup.run(Number(mm[1]), user.id);
    return send(res, 200, meView(user));
  }

  // --- mes totaux (pour « dont X grâce à vous »)
  if (m === 'GET' && p === '/api/me/impact') {
    const pack = a => ({ items: Object.fromEntries(ITEMS.map(k => [k, a[k]])), bus: r3(a.bus), free: r3(a.free) });
    const tt = q.myTotals.get(user.id);
    return send(res, 200, { given: r3(tt.given), tickets: tt.tickets, inGroups: r3(tt.in_groups),
      own: pack(q.myOwnAlloc.get(user.id)), groups: pack(q.myGroupAlloc.get(user.id)) });
  }

  return fail(res, 404, 'not-found');
}

/* ---------------- fichiers du site ---------------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': rel === '/index.html' ? 'no-cache' : 'public, max-age=300' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, 'server');
  }
});

setInterval(() => q.purgeSessions.run(Date.now()), 3600e3).unref();
server.listen(PORT, () => console.log(`Merci SOS → http://localhost:${PORT}`));
