// Tests de l'API (server.js) — partie "back"
// Lance le vrai serveur sur une base temporaire, puis teste chaque route.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'merci-sos-test-'));
let server;

// petit client qui garde son cookie, comme un vrai téléphone
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(BASE + url, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null; try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
}

test.before(async () => {
  server = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT, DB_PATH: path.join(DIR, 'test.db'), SECRET: 'test-secret', ADMIN_EMAILS: 'edam@test.tn' }, stdio: 'pipe'
  });
  // attendre que le serveur réponde
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/api/stats'); return; } catch (e) { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('le serveur ne démarre pas');
});
test.after(() => { server.kill(); fs.rmSync(DIR, { recursive: true, force: true }); });

const phoneA = client(), phoneB = client(), sarra = client(), anon = client();
const TICKET = 'MG00136-20261202-T32817';

test('la page d\'accueil est servie', async () => {
  const res = await fetch(BASE + '/');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Merci/);
});

test('inscription', async () => {
  const r = await phoneA('POST', '/api/register', { name: 'Edam', email: 'edam@test.tn', password: 'motdepasse1', avatar: 'livre' });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.name, 'Edam');
  assert.equal(r.data.user.pass_hash, undefined, 'le mot de passe ne doit jamais être renvoyé');
});

test('inscription refusée : e-mail déjà pris, mot de passe court, e-mail invalide', async () => {
  assert.equal((await anon('POST', '/api/register', { name: 'Autre', email: 'EDAM@test.tn', password: 'motdepasse1' })).status, 409);
  assert.equal((await anon('POST', '/api/register', { name: 'Autre', email: 'x@test.tn', password: 'court' })).status, 400);
  assert.equal((await anon('POST', '/api/register', { name: 'Autre', email: 'pas-un-email', password: 'motdepasse1' })).status, 400);
});

test('connexion : mauvais mot de passe refusé, bon mot de passe accepté', async () => {
  assert.equal((await phoneB('POST', '/api/login', { email: 'edam@test.tn', password: 'faux12345' })).status, 401);
  const r = await phoneB('POST', '/api/login', { email: 'edam@test.tn', password: 'motdepasse1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.email, 'edam@test.tn');
});

test('routes protégées sans connexion', async () => {
  assert.equal((await anon('GET', '/api/me')).status, 401);
  assert.equal((await anon('POST', '/api/donations', { ticketId: TICKET, amount: 3 })).status, 401);
});

test('scanner un ticket, puis le rescanner (même sur un autre téléphone) est refusé', async () => {
  const r = await phoneA('POST', '/api/donations', { ticketId: TICKET, amount: 3 });
  assert.equal(r.status, 201);
  const again = await phoneB('POST', '/api/donations', { ticketId: TICKET, amount: 3 });
  assert.equal(again.status, 409);
  assert.equal(again.data.mine, true);
});

test('le téléphone B retrouve le don du téléphone A (même compte)', async () => {
  const r = await phoneB('GET', '/api/me');
  assert.equal(r.data.donations.length, 1);
  assert.equal(r.data.donations[0].amount, 3);
});

test('données de ticket invalides refusées', async () => {
  assert.equal((await phoneA('POST', '/api/donations', { ticketId: 'n-importe-quoi', amount: 3 })).status, 400);
  assert.equal((await phoneA('POST', '/api/donations', { ticketId: 'MG1-20261202-T111', amount: 9999 })).status, 400);
});

test('répartition : impossible de dépenser plus que le don', async () => {
  const me = await phoneA('GET', '/api/me');
  const id = me.data.donations[0].id;
  assert.equal((await phoneA('POST', `/api/donations/${id}/allocate`, { items: { livre: 1 } })).status, 400); // 8 DT > 3 DT
  const ok = await phoneA('POST', `/api/donations/${id}/allocate`, { items: { stylo: 2 }, bus: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.alloc.free, 0);
  assert.equal((await phoneA('POST', `/api/donations/${id}/allocate`, { items: { stylo: 1 } })).status, 409); // déjà réparti
});

test('mon impact personnel', async () => {
  const r = await phoneA('GET', '/api/me/impact');
  assert.equal(r.data.given, 3);
  assert.equal(r.data.own.items.stylo, 2);
  assert.equal(r.data.own.bus, 1);
});

test('cagnotte : créer, rejoindre avec le code, mettre un don, répartir ensemble', async () => {
  const g = await phoneA('POST', '/api/groups', { name: 'Classe INDP1-B' });
  assert.equal(g.status, 201);
  assert.match(g.data.code, /^SOS-[A-Z2-9]{5}$/);

  await sarra('POST', '/api/register', { name: 'Sarra', email: 'sarra@test.tn', password: 'motdepasse2' });
  assert.equal((await sarra('POST', '/api/groups/join', { code: 'SOS-FAUX1' })).status, 404);
  const j = await sarra('POST', '/api/groups/join', { code: g.data.code.toLowerCase() });
  assert.equal(j.status, 200);
  assert.equal(j.data.members.length, 2);

  const d = await sarra('POST', '/api/donations', { ticketId: 'MG00136-20261203-T40000', amount: 5 });
  const put = await sarra('POST', `/api/donations/${d.data.id}/group`, { groupId: g.data.id });
  assert.equal(put.data.pot, 5);

  const a = await phoneA('POST', `/api/groups/${g.data.id}/allocate`, { items: { cahier: 1 } });
  assert.equal(a.status, 200);
  assert.equal(a.data.alloc.free, 2);
  assert.equal(a.data.group.left, 0);
});

test('statistiques publiques : vrais dons comptés', async () => {
  const r = await anon('GET', '/api/stats');
  assert.equal(r.data.real.money, 8);
  assert.equal(r.data.real.donors, 2);
  assert.equal(r.data.real.items.stylo, 2);
});

test('sécurité : requête venant d\'un autre site refusée', async () => {
  const res = await fetch(BASE + '/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
  assert.equal(res.status, 403);
});

test('sécurité : impossible de lire les fichiers du serveur', async () => {
  const res = await fetch(BASE + '/..%2fserver.js');
  assert.equal(res.status, 403);
});

test('admin : page refusée aux autres comptes, visible pour l\'admin, sans mot de passe', async () => {
  assert.equal((await sarra('GET', '/api/admin/overview')).status, 403);
  assert.equal((await anon('GET', '/api/admin/overview')).status, 401);
  const r = await phoneA('GET', '/api/admin/overview');
  assert.equal(r.status, 200);
  assert.equal(r.data.users.length, 2);
  assert.ok(r.data.users.every(u => u.pass_hash === undefined && u.email));
  assert.ok(r.data.users.find(u => u.email === 'edam@test.tn').last_login);
  assert.equal(r.data.donations.length, 2);
  assert.ok(r.data.donations.every(d => d.fingerprint.length === 12 && d.ticket_hash === undefined));
  assert.equal(r.data.stats.money, 8);
});

test('admin : supprimer un ticket le rend scannable à nouveau', async () => {
  const r = await phoneA('GET', '/api/admin/overview');
  const d = r.data.donations.find(x => x.amount === 5);
  assert.equal((await sarra('POST', '/api/admin/delete', { type: 'donation', id: d.id })).status, 403);
  assert.equal((await phoneA('POST', '/api/admin/delete', { type: 'donation', id: d.id })).status, 200);
  assert.equal((await sarra('POST', '/api/donations', { ticketId: 'MG00136-20261203-T40000', amount: 5 })).status, 201);
});

test('déconnexion', async () => {
  await phoneB('POST', '/api/logout', {});
  assert.equal((await phoneB('GET', '/api/me')).status, 401);
});
