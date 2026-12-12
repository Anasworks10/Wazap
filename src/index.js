// Wazap — SaaS multi-comptes : campagnes WhatsApp + inbox, sur Cloudflare Workers + D1.
import APP_HTML from './ui.html';
import { SCHEMA } from './schema.js';
import { sitePage } from './pages.js';

const GRAPH = 'https://graph.facebook.com/v25.0';
const COST_PER_MSG_USD = 0.0414; // Tarif Meta marketing Maroc (oct. 2026) — estimation
const SEND_BUDGET_PER_RUN = 30;   // plan gratuit : 50 sous-requêtes par exécution (fetch + D1)
const MAX_CAMPAIGNS_PER_RUN = 3;
const TRIAL_DAYS = 14;
const PBKDF2_ITER = 20000;        // limité par les 10 ms CPU du plan gratuit ; augmenter sur Workers Paid

export const PLANS = {
  starter: { name: 'Starter', price: 199, brands: 1, contacts: 2000, members: 1 },
  pro: { name: 'Pro', price: 449, brands: 3, contacts: 10000, members: 3 },
  agence: { name: 'Agence', price: 990, brands: 10, contacts: 50000, members: 10 },
};

const STOP_RE = /^\s*(stop|ستوب|توقف|إيقاف|ايقاف|arr[êe]t)\s*$/i;
const FATAL_CODES = [190, 131048, 131056, 130429, 368, 131031, 131042];
const STATUS_RANK = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 9 };
const SEC_HEADERS = { 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff' };

let schemaReady = false;
let secretCache = null;
const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);

export default {
  async fetch(req, env, ctx) {
    try {
      await ensureSchema(env);
      const url = new URL(req.url);
      const p = url.pathname.replace(/\/+$/, '') || '/';

      if (p === '/webhook') return req.method === 'GET' ? webhookVerify(url, env) : webhookPost(req, env, ctx);
      if (p === '/app') return html(APP_HTML);
      if (p.startsWith('/api/')) return await apiEntry(req, env, url, p);
      const page = sitePage(p, PLANS);
      if (page) return html(page);
      return html(sitePage('/404', PLANS), 404);
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return json({ error: String((e && e.message) || e) }, e && e.status ? e.status : 500);
    }
  },

  async scheduled(event, env, ctx) {
    await ensureSchema(env);
    await runSender(env);
  },
};

/* ---------------- helpers ---------------- */

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.exec(SCHEMA);
  schemaReady = true;
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SEC_HEADERS } });
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...SEC_HEADERS, ...headers } });
}

function b64url(buf) {
  let s = '';
  for (const x of new Uint8Array(buf)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function randomToken(bytes = 32) { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }

async function metaGet(env, key) {
  const r = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first();
  return r ? r.value : null;
}
async function metaGetOrCreate(env, key, make) {
  const v = await metaGet(env, key);
  if (v) return v;
  await env.DB.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').bind(key, make()).run();
  return metaGet(env, key);
}

/** Uses the APP_SECRET secret when set in Cloudflare, otherwise a key generated once and kept in D1. */
async function appSecret(env) {
  if (env.APP_SECRET) return env.APP_SECRET;
  if (!secretCache) secretCache = await metaGetOrCreate(env, 'app_secret', () => randomToken(48));
  return secretCache;
}
async function verifyToken(env) {
  return env.WEBHOOK_VERIFY_TOKEN || metaGetOrCreate(env, 'webhook_verify_token', () => 'wz_' + randomToken(18));
}

async function hmacRaw(secret, data) {
  const key = await crypto.subtle.importKey('raw', typeof secret === 'string' ? enc.encode(secret) : secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(data));
}
async function hmac(env, data) { return b64url(await hmacRaw(await appSecret(env), data)); }
function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function aesKey(env) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode('wazap-token:' + await appSecret(env)));
  return crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text));
  return b64url(iv) + '.' + b64url(ct);
}
async function decrypt(env, s) {
  if (!s) return '';
  const [iv, ct] = String(s).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(env), fromB64url(ct));
  return new TextDecoder().decode(pt);
}

async function hashPassword(pw, saltB64) {
  const salt = saltB64 ? fromB64url(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
  return `pbkdf2$${PBKDF2_ITER}$${b64url(salt)}$${b64url(bits)}`;
}
async function checkPassword(pw, stored) {
  const [, iter, salt, hash] = String(stored).split('$');
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(salt), iterations: Number(iter) }, key, 256);
  return safeEq(b64url(bits), hash);
}

/** Moroccan mobiles → 2126XXXXXXXX / 2127XXXXXXXX. Other countries accepted if written with + or 00. */
export function normalizePhone(raw) {
  const s = String(raw == null ? '' : raw).trim();
  let d = s.replace(/\D/g, '');
  const intl = s.startsWith('+') || d.startsWith('00');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('2120')) d = '212' + d.slice(4);
  if (d.length === 10 && d.startsWith('0')) d = '212' + d.slice(1);
  if (d.length === 9 && /^[67]/.test(d)) d = '212' + d;
  if (/^212[67]\d{8}$/.test(d)) return d;
  if (d.startsWith('212')) return '';
  if (intl && /^[1-9]\d{9,14}$/.test(d)) return d;
  return '';
}

export function firstName(full) {
  const f = String(full || '').trim().split(/\s+/)[0] || '';
  if (!f) return 'ختي';
  return /^[a-z]/i.test(f) ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : f;
}

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;

/* ---------------- accounts & sessions ---------------- */

function accountState(acc) {
  const plan = PLANS[acc.plan] || PLANS.starter;
  const trialLeft = acc.status === 'trial' ? Math.ceil(((acc.trial_ends || 0) - now()) / 86400) : null;
  const canSend = acc.status === 'active' || (acc.status === 'trial' && trialLeft > 0);
  return { plan, trialLeft, canSend };
}

async function sessionCookie(env, user) {
  const exp = now() + 30 * 86400;
  const sig = await hmac(env, `s:${user.id}:${exp}:${user.pass_hash.slice(-12)}`);
  return `wz=${user.id}.${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}`;
}

async function currentUser(req, env) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)wz=([^;]+)/);
  if (!m) return null;
  const [uid, exp, sig] = m[1].split('.');
  if (!uid || !exp || !sig || Number(exp) < now()) return null;
  const u = await env.DB.prepare(`SELECT u.id, u.account_id, u.name, u.email, u.role, u.is_superadmin, u.pass_hash,
      a.name AS account_name, a.plan, a.status, a.trial_ends
    FROM users u JOIN accounts a ON a.id = u.account_id WHERE u.id = ?`).bind(Number(uid)).first();
  if (!u) return null;
  if (!safeEq(sig, await hmac(env, `s:${u.id}:${exp}:${u.pass_hash.slice(-12)}`))) return null;
  return u;
}

async function rateLimit(env, key, max = 8, windowSec = 900) {
  const r = await env.DB.prepare('SELECT n, since FROM login_attempts WHERE k = ?').bind(key).first();
  if (r && r.since > now() - windowSec && r.n >= max) fail(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
}
async function noteFailure(env, key, windowSec = 900) {
  await env.DB.prepare(`INSERT INTO login_attempts (k, n, since) VALUES (?, 1, ?)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN since < ? THEN 1 ELSE n + 1 END, since = CASE WHEN since < ? THEN excluded.since ELSE since END`)
    .bind(key, now(), now() - windowSec, now() - windowSec).run();
}

async function signup(req, env) {
  const b = await req.json().catch(() => ({}));
  const email = cleanEmail(b.email);
  const name = String(b.name || '').trim().slice(0, 80);
  const company = String(b.company || '').trim().slice(0, 80);
  const phone = String(b.phone || '').trim().slice(0, 30);
  const pw = String(b.password || '');
  if (!name || !company) fail(400, 'Nom et entreprise obligatoires');
  if (!validEmail(email)) fail(400, 'Email invalide');
  if (pw.length < 8) fail(400, 'Mot de passe : 8 caractères minimum');
  if (!b.accept) fail(400, 'Veuillez accepter les conditions');
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  await rateLimit(env, 'signup:' + ip, 5, 3600);
  await noteFailure(env, 'signup:' + ip, 3600);
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) fail(400, 'Un compte existe déjà avec cet email');

  const isFirst = !(await env.DB.prepare('SELECT 1 FROM users LIMIT 1').first());
  const acc = await env.DB.prepare(`INSERT INTO accounts (name, plan, status, trial_ends, phone, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(company, isFirst ? 'agence' : 'pro', isFirst ? 'active' : 'trial', now() + TRIAL_DAYS * 86400, phone, now()).first();
  const hash = await hashPassword(pw);
  const u = await env.DB.prepare(`INSERT INTO users (account_id, name, email, pass_hash, role, is_superadmin, created_at, last_login)
    VALUES (?, ?, ?, ?, 'owner', ?, ?, ?) RETURNING id, pass_hash`).bind(acc.id, name, email, hash, isFirst ? 1 : 0, now(), now()).first();
  return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, u) });
}

async function login(req, env) {
  const b = await req.json().catch(() => ({}));
  const email = cleanEmail(b.email);
  const key = 'login:' + email;
  await rateLimit(env, key);
  const u = await env.DB.prepare('SELECT id, pass_hash FROM users WHERE email = ?').bind(email).first();
  if (!u || !(await checkPassword(String(b.password || ''), u.pass_hash))) {
    await noteFailure(env, key);
    fail(401, 'Email ou mot de passe incorrect');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET last_login = ? WHERE id = ?').bind(now(), u.id),
    env.DB.prepare('DELETE FROM login_attempts WHERE k = ?').bind(key),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, u) });
}

/* ---------------- API ---------------- */

async function apiEntry(req, env, url, p) {
  if (req.method === 'POST' && req.headers.get('x-wazap') !== '1') return json({ error: 'bad request' }, 400); // CSRF guard
  if (p === '/api/signup' && req.method === 'POST') return signup(req, env);
  if (p === '/api/login' && req.method === 'POST') return login(req, env);
  if (p === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': 'wz=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' });
  const user = await currentUser(req, env);
  if (!user) return json({ error: 'unauthorized' }, 401);
  if (req.headers.get('x-wazap') !== '1') return json({ error: 'bad request' }, 400);
  return api(req, env, url, p, user);
}

async function api(req, env, url, p, user) {
  const m = req.method;
  const q = url.searchParams;
  const body = m === 'POST' ? await req.json().catch(() => ({})) : {};

  if (p === '/api/me') return me(env, url, user);
  if (p === '/api/account' && m === 'POST') return updateAccount(env, user, body);
  if (p === '/api/account/password' && m === 'POST') return changePassword(env, user, body);
  if (p === '/api/brands' && m === 'GET') return listBrands(env, user);
  if (p === '/api/brands' && m === 'POST') return saveBrand(env, user, body);
  if (p === '/api/brands/delete' && m === 'POST') return deleteBrand(env, user, body);
  if (p === '/api/brands/test' && m === 'POST') return testBrand(env, user, body);
  if (p === '/api/customers' && m === 'GET') return listCustomers(env, user, q);
  if (p === '/api/customers/import' && m === 'POST') return importCustomers(env, user, body);
  if (p === '/api/campaigns' && m === 'GET') return listCampaigns(env, user, q);
  if (p === '/api/campaigns' && m === 'POST') return createCampaign(env, user, body);
  if (p === '/api/campaigns/state' && m === 'POST') return setCampaignState(env, user, body);
  if (p === '/api/conversations' && m === 'GET') return listConversations(env, user, q);
  if (p === '/api/messages' && m === 'GET') return listMessages(env, user, q);
  if (p === '/api/messages' && m === 'POST') return sendReply(env, user, body);
  if (p.startsWith('/api/admin/')) {
    if (!user.is_superadmin) return json({ error: 'forbidden' }, 403);
    if (p === '/api/admin/accounts' && m === 'GET') return adminAccounts(env);
    if (p === '/api/admin/accounts' && m === 'POST') return adminUpdateAccount(env, body);
  }
  return json({ error: 'not found' }, 404);
}

/** Brand that belongs to the user's account (tenant isolation). */
async function ownBrand(env, user, brandId, withToken = false) {
  const b = await env.DB.prepare('SELECT * FROM brands WHERE id = ? AND account_id = ?').bind(Number(brandId), user.account_id).first();
  if (!b) fail(404, 'Marque introuvable');
  if (withToken) b.token = await decrypt(env, b.token_enc);
  return b;
}
function requireActive(user) {
  if (!accountState(user).canSend) fail(402, "Votre période d'essai est terminée. Activez votre abonnement pour envoyer des messages.");
}

async function me(env, url, user) {
  const st = accountState(user);
  const [usage] = await env.DB.batch([
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM brands WHERE account_id = ?1) AS brands,
      (SELECT COUNT(*) FROM customers c JOIN brands b ON b.id = c.brand_id WHERE b.account_id = ?1) AS contacts,
      (SELECT COUNT(*) FROM sends s JOIN brands b ON b.id = s.brand_id WHERE b.account_id = ?1 AND s.sent_at >= ?2 AND s.status != 'failed') AS sent30`)
      .bind(user.account_id, now() - 30 * 86400),
  ]);
  return json({
    user: { name: user.name, email: user.email, role: user.role, superadmin: !!user.is_superadmin },
    account: { name: user.account_name, plan: user.plan, status: user.status, trial_left: st.trialLeft, can_send: st.canSend },
    plan: st.plan, plans: PLANS, usage: usage.results[0],
    webhook: url.origin + '/webhook', verify_token: await verifyToken(env), cost: COST_PER_MSG_USD,
  });
}

async function updateAccount(env, user, b) {
  const name = String(b.name || '').trim().slice(0, 80);
  if (!name) fail(400, 'Nom obligatoire');
  await env.DB.prepare('UPDATE accounts SET name = ?, phone = ? WHERE id = ?').bind(name, String(b.phone || '').slice(0, 30), user.account_id).run();
  if (b.user_name) await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(String(b.user_name).slice(0, 80), user.id).run();
  return json({ ok: true });
}

async function changePassword(env, user, b) {
  if (!(await checkPassword(String(b.old || ''), user.pass_hash))) fail(400, 'Mot de passe actuel incorrect');
  if (String(b.new || '').length < 8) fail(400, 'Nouveau mot de passe : 8 caractères minimum');
  const hash = await hashPassword(String(b.new));
  await env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(hash, user.id).run();
  return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env, { id: user.id, pass_hash: hash }) });
}

/* ---------------- brands ---------------- */

async function listBrands(env, user) {
  const { results } = await env.DB.prepare(`SELECT b.id, b.name, b.color, b.phone_number_id, b.waba_id, b.display_phone, b.template_name, b.template_lang,
    b.auto_reply, b.stop_reply, b.quick_replies, b.daily_limit, b.per_minute,
    (b.token_enc IS NOT NULL AND b.token_enc != '') AS has_token, (b.app_secret_enc IS NOT NULL AND b.app_secret_enc != '') AS has_app_secret,
    (SELECT COUNT(*) FROM customers c WHERE c.brand_id = b.id) AS customers,
    (SELECT COUNT(*) FROM campaigns k WHERE k.brand_id = b.id) AS campaigns,
    (SELECT COALESCE(SUM(unread), 0) FROM conversations v WHERE v.brand_id = b.id) AS unread
    FROM brands b WHERE b.account_id = ? ORDER BY b.name`).bind(user.account_id).all();
  return json({ brands: results });
}

async function saveBrand(env, user, b) {
  const name = String(b.name || '').trim().slice(0, 60);
  const pid = String(b.phone_number_id || '').trim();
  if (!name) fail(400, 'Nom de la marque obligatoire');
  if (pid && !/^\d{5,25}$/.test(pid)) fail(400, 'Phone number ID : chiffres uniquement');
  const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#7c3aed';
  const vals = [
    name, color, pid || null, String(b.waba_id || '').trim(), String(b.display_phone || '').trim().slice(0, 30),
    String(b.template_name || '').trim(), String(b.template_lang || 'ar').trim(),
    String(b.auto_reply || ''), String(b.stop_reply || ''), String(b.quick_replies || ''),
    Math.max(1, Number(b.daily_limit) || 250), Math.min(SEND_BUDGET_PER_RUN, Math.max(1, Number(b.per_minute) || 20)),
  ];
  const tokenEnc = b.token ? await encrypt(env, String(b.token).trim()) : null;
  const appSecEnc = b.app_secret ? await encrypt(env, String(b.app_secret).trim()) : null;
  try {
    if (b.id) {
      await ownBrand(env, user, b.id);
      await env.DB.prepare(`UPDATE brands SET name=?, color=?, phone_number_id=?, waba_id=?, display_phone=?, template_name=?, template_lang=?, auto_reply=?,
        stop_reply=?, quick_replies=?, daily_limit=?, per_minute=? WHERE id=? AND account_id=?`).bind(...vals, b.id, user.account_id).run();
      if (tokenEnc) await env.DB.prepare('UPDATE brands SET token_enc=? WHERE id=? AND account_id=?').bind(tokenEnc, b.id, user.account_id).run();
      if (appSecEnc) await env.DB.prepare('UPDATE brands SET app_secret_enc=? WHERE id=? AND account_id=?').bind(appSecEnc, b.id, user.account_id).run();
      return json({ ok: true, id: b.id });
    }
    const plan = accountState(user).plan;
    const count = (await env.DB.prepare('SELECT COUNT(*) AS n FROM brands WHERE account_id = ?').bind(user.account_id).first()).n;
    if (count >= plan.brands) fail(402, `Votre plan ${plan.name} inclut ${plan.brands} marque(s). Passez au plan supérieur pour en ajouter.`);
    const r = await env.DB.prepare(`INSERT INTO brands (name, color, phone_number_id, waba_id, display_phone, template_name, template_lang, auto_reply, stop_reply,
      quick_replies, daily_limit, per_minute, account_id, token_enc, app_secret_enc, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`)
      .bind(...vals, user.account_id, tokenEnc, appSecEnc, now()).first();
    return json({ ok: true, id: r.id });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) fail(400, 'Ce Phone number ID est déjà utilisé sur Wazap');
    throw e;
  }
}

async function deleteBrand(env, user, b) {
  const brand = await ownBrand(env, user, b.id);
  if (String(b.confirm || '') !== brand.name) fail(400, 'Tapez le nom exact de la marque pour confirmer');
  await env.DB.batch(['sends', 'campaigns', 'customers', 'messages', 'conversations'].map((t) =>
    env.DB.prepare(`DELETE FROM ${t} WHERE brand_id = ?`).bind(brand.id))
    .concat([env.DB.prepare('DELETE FROM brands WHERE id = ? AND account_id = ?').bind(brand.id, user.account_id)]));
  return json({ ok: true });
}

async function testBrand(env, user, b) {
  requireActive(user);
  const brand = await ownBrand(env, user, b.brand_id, true);
  if (!brand.token || !brand.phone_number_id) fail(400, 'Connectez d’abord WhatsApp (Phone number ID + token)');
  const phone = normalizePhone(b.phone);
  if (!phone) fail(400, 'Numéro invalide');
  const template = String(b.template_name || brand.template_name || '').trim();
  if (!template) fail(400, 'Nom du template manquant');
  const r = await sendTemplate(brand, phone, 'Test', template, b.template_lang || brand.template_lang);
  if (!r.ok) fail(400, r.error);
  await storeOut(env, brand.id, phone, `[Template ${template}]`, r.id, 'template');
  return json({ ok: true });
}

/* ---------------- customers ---------------- */

async function listCustomers(env, user, q) {
  const brand = await ownBrand(env, user, q.get('brand'));
  const search = String(q.get('q') || '').trim();
  const grp = q.get('group');
  const page = Math.max(0, Number(q.get('page')) || 0);
  let where = 'brand_id = ?';
  const args = [brand.id];
  if (search) { where += ' AND (name LIKE ? OR phone LIKE ?)'; args.push('%' + search + '%', '%' + (search.replace(/\D/g, '') || search) + '%'); }
  if (grp !== null && grp !== '' && grp !== '*') { where += ' AND grp = ?'; args.push(grp); }
  const [rows, stats] = await env.DB.batch([
    env.DB.prepare(`SELECT id, name, phone, grp, status FROM customers WHERE ${where} ORDER BY id DESC LIMIT 100 OFFSET ?`).bind(...args, page * 100),
    env.DB.prepare('SELECT grp, status, COUNT(*) AS n FROM customers WHERE brand_id = ? GROUP BY grp, status').bind(brand.id),
  ]);
  return json({ rows: rows.results, stats: stats.results });
}

async function importCustomers(env, user, b) {
  const brand = await ownBrand(env, user, b.brand_id);
  const rows = Array.isArray(b.rows) ? b.rows.slice(0, 300) : [];
  const defGroup = String(b.group || '').trim().slice(0, 40);
  const seen = new Map();
  let invalid = 0, dup = 0;
  for (const r of rows) {
    const phone = normalizePhone(r.phone);
    if (!phone) { invalid++; continue; }
    if (seen.has(phone)) { dup++; continue; }
    seen.set(phone, [brand.id, String(r.name || '').trim().slice(0, 80), phone, String(r.group || defGroup).trim().slice(0, 40), now()]);
  }
  const list = [...seen.values()];
  const plan = accountState(user).plan;
  const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM customers c JOIN brands b ON b.id = c.brand_id WHERE b.account_id = ?').bind(user.account_id).first()).n;
  if (total + list.length > plan.contacts) fail(402, `Limite de contacts du plan ${plan.name} atteinte (${plan.contacts}). Passez au plan supérieur.`);
  const stmts = [];
  for (let i = 0; i < list.length; i += 20) { // 5 params × 20 rows = 100 (max D1)
    const chunk = list.slice(i, i + 20);
    stmts.push(env.DB.prepare(`INSERT INTO customers (brand_id, name, phone, grp, created_at) VALUES ${chunk.map(() => '(?,?,?,?,?)').join(',')}
      ON CONFLICT(brand_id, phone) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), customers.name),
      grp = COALESCE(NULLIF(excluded.grp, ''), customers.grp)`).bind(...chunk.flat()));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true, valid: list.length, invalid, duplicates: dup });
}

/* ---------------- campaigns ---------------- */

async function listCampaigns(env, user, q) {
  const brand = await ownBrand(env, user, q.get('brand'));
  const { results } = await env.DB.prepare(`SELECT k.id, k.name, k.grp, k.template_name, k.template_lang, k.status, k.note, k.created_at, k.started_at,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id) AS total,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id AND s.status = 'pending') AS pending,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id AND s.status IN ('sent','delivered','read')) AS sent,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id AND s.status IN ('delivered','read')) AS delivered,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id AND s.status = 'read') AS read,
    (SELECT COUNT(*) FROM sends s WHERE s.campaign_id = k.id AND s.status = 'failed') AS failed,
    (SELECT COUNT(DISTINCT m.phone) FROM messages m WHERE m.brand_id = k.brand_id AND m.direction = 'in'
       AND m.created_at >= COALESCE(k.started_at, k.created_at)
       AND m.phone IN (SELECT s.phone FROM sends s WHERE s.campaign_id = k.id AND s.status != 'pending')) AS replies
    FROM campaigns k WHERE k.brand_id = ? ORDER BY k.id DESC LIMIT 30`).bind(brand.id).all();
  return json({ campaigns: results, cost: COST_PER_MSG_USD });
}

async function createCampaign(env, user, b) {
  const brand = await ownBrand(env, user, b.brand_id);
  const template = String(b.template_name || brand.template_name || '').trim();
  if (!template) fail(400, 'Nom du template manquant');
  const grp = String(b.grp || '').trim();
  const days = Math.max(0, Number(b.exclude_days ?? 7));
  const k = await env.DB.prepare(`INSERT INTO campaigns (brand_id, name, grp, template_name, template_lang, status, created_at)
    VALUES (?,?,?,?,?, 'draft', ?) RETURNING id`)
    .bind(brand.id, String(b.name || 'Campagne').slice(0, 80), grp, template, String(b.template_lang || brand.template_lang || 'ar'), now()).first();
  const r = await env.DB.prepare(`INSERT INTO sends (campaign_id, brand_id, customer_id, phone, status, created_at)
    SELECT ?, c.brand_id, c.id, c.phone, 'pending', ? FROM customers c
    WHERE c.brand_id = ? AND c.status = 'ok' AND (? = '' OR c.grp = ?)
      AND NOT EXISTS (SELECT 1 FROM sends s WHERE s.customer_id = c.id AND s.status != 'failed' AND s.created_at >= ?)`)
    .bind(k.id, now(), brand.id, grp, grp, now() - days * 86400).run();
  return json({ ok: true, id: k.id, total: r.meta.changes, cost_usd: +(r.meta.changes * COST_PER_MSG_USD).toFixed(2) });
}

async function setCampaignState(env, user, b) {
  const k = await env.DB.prepare('SELECT k.id, k.brand_id FROM campaigns k JOIN brands b ON b.id = k.brand_id WHERE k.id = ? AND b.account_id = ?')
    .bind(Number(b.id), user.account_id).first();
  if (!k) fail(404, 'Campagne introuvable');
  if (b.action === 'start') {
    requireActive(user);
    const brand = await ownBrand(env, user, k.brand_id);
    if (!brand.token_enc || !brand.phone_number_id) fail(400, 'Connectez d’abord WhatsApp pour cette marque (Mes marques)');
    await env.DB.prepare("UPDATE campaigns SET status = 'sending', note = NULL, started_at = COALESCE(started_at, ?) WHERE id = ? AND status IN ('draft','paused')").bind(now(), k.id).run();
  } else if (b.action === 'cancel') {
    await env.DB.batch([
      env.DB.prepare("UPDATE campaigns SET status = 'cancelled' WHERE id = ?").bind(k.id),
      env.DB.prepare("DELETE FROM sends WHERE campaign_id = ? AND status = 'pending'").bind(k.id),
    ]);
  } else if (b.action === 'pause') {
    await env.DB.prepare("UPDATE campaigns SET status = 'paused' WHERE id = ? AND status = 'sending'").bind(k.id).run();
  } else fail(400, 'action invalide');
  return json({ ok: true });
}

/** Cron (every minute): sends the next wave for up to 3 running campaigns (different brands). */
async function runSender(env) {
  const { results: running } = await env.DB.prepare(`SELECT k.*, a.status AS acc_status, a.trial_ends FROM campaigns k
    JOIN brands b ON b.id = k.brand_id JOIN accounts a ON a.id = b.account_id
    WHERE k.id IN (SELECT MIN(id) FROM campaigns WHERE status = 'sending' GROUP BY brand_id) ORDER BY k.id LIMIT ?`).bind(MAX_CAMPAIGNS_PER_RUN).all();
  let budget = SEND_BUDGET_PER_RUN;
  for (const k of running) {
    if (budget <= 0) break;
    const canSend = k.acc_status === 'active' || (k.acc_status === 'trial' && k.trial_ends > now());
    if (!canSend) {
      await env.DB.prepare("UPDATE campaigns SET status='paused', note=? WHERE id=?").bind("Essai terminé : activez l'abonnement pour reprendre", k.id).run();
      continue;
    }
    budget -= await sendWave(env, k, budget);
  }
}

async function sendWave(env, k, budget) {
  const brand = await env.DB.prepare('SELECT * FROM brands WHERE id = ?').bind(k.brand_id).first();
  brand.token = await decrypt(env, brand.token_enc);
  if (!brand.token || !brand.phone_number_id) {
    await env.DB.prepare("UPDATE campaigns SET status='paused', note=? WHERE id=?").bind('WhatsApp non connecté pour cette marque', k.id).run();
    return 0;
  }
  const used = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sends WHERE brand_id = ? AND sent_at >= ? AND status != 'failed'")
    .bind(brand.id, now() - 86400).first()).n;
  const room = Math.min(brand.per_minute || 20, budget, (brand.daily_limit || 250) - used);
  if (room <= 0) {
    await env.DB.prepare('UPDATE campaigns SET note=? WHERE id=?').bind('Limite journalière Meta atteinte — reprise automatique dans quelques heures', k.id).run();
    return 0;
  }
  const { results } = await env.DB.prepare(`SELECT s.id, s.phone, c.name, c.status AS cstatus FROM sends s JOIN customers c ON c.id = s.customer_id
    WHERE s.campaign_id = ? AND s.status = 'pending' ORDER BY s.id LIMIT ?`).bind(k.id, room).all();
  if (!results.length) {
    await env.DB.prepare("UPDATE campaigns SET status='done', note=NULL WHERE id=?").bind(k.id).run();
    return 0;
  }
  const updates = [];
  let fatal = null, calls = 0;
  for (const r of results) {
    if (r.cstatus === 'stop') {
      updates.push(env.DB.prepare("UPDATE sends SET status='failed', error='STOP' WHERE id=?").bind(r.id));
      continue;
    }
    calls++;
    const res = await sendTemplate(brand, r.phone, firstName(r.name), k.template_name, k.template_lang);
    if (res.ok) updates.push(env.DB.prepare("UPDATE sends SET status='sent', wa_msg_id=?, sent_at=?, error=NULL WHERE id=?").bind(res.id, now(), r.id));
    else if (res.fatal) { fatal = res.error; break; }
    else updates.push(env.DB.prepare("UPDATE sends SET status='failed', error=?, sent_at=? WHERE id=?").bind(res.error, now(), r.id));
  }
  updates.push(fatal
    ? env.DB.prepare("UPDATE campaigns SET status='paused', note=? WHERE id=?").bind('Pause de sécurité : ' + fatal, k.id)
    : env.DB.prepare('UPDATE campaigns SET note=NULL WHERE id=?').bind(k.id));
  await env.DB.batch(updates);
  return calls;
}

/* ---------------- WhatsApp API ---------------- */

async function callWa(brand, body) {
  const res = await fetch(`${GRAPH}/${brand.phone_number_id}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + brand.token },
    body: JSON.stringify(body),
  });
  let j = {};
  try { j = await res.json(); } catch (e) { /* ignore */ }
  if (res.ok && j.messages && j.messages[0]) return { ok: true, id: j.messages[0].id };
  const err = j.error || {};
  const details = err.error_data && err.error_data.details ? ' | ' + err.error_data.details : '';
  return {
    ok: false,
    error: `${err.code || res.status} – ${String(err.message || res.statusText).slice(0, 200)}${details}`,
    fatal: res.status === 401 || FATAL_CODES.includes(err.code),
  };
}
async function sendTemplate(brand, phone, name, template, lang) {
  const base = { messaging_product: 'whatsapp', to: phone, type: 'template' };
  const r = await callWa(brand, { ...base, template: { name: template, language: { code: lang || 'ar' }, components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] } });
  // 132000 = parameter count mismatch: the template has no {{1}} (e.g. hello_world) → resend without the first name
  if (!r.ok && /^132000\b/.test(r.error)) {
    return callWa(brand, { ...base, template: { name: template, language: { code: lang || 'ar' } } });
  }
  return r;
}
function sendText(brand, phone, text) {
  return callWa(brand, { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: text } });
}

async function storeOut(env, brandId, phone, body, waId, type = 'text') {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO messages (brand_id, phone, direction, type, body, wa_msg_id, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(brandId, phone, 'out', type, body, waId || null, 'sent', t),
    env.DB.prepare(`INSERT INTO conversations (brand_id, phone, last_at, last_body, unread) VALUES (?,?,?,?,0)
      ON CONFLICT(brand_id, phone) DO UPDATE SET last_at = excluded.last_at, last_body = excluded.last_body`).bind(brandId, phone, t, body),
  ]);
}

/* ---------------- inbox ---------------- */

async function listConversations(env, user, q) {
  const brand = await ownBrand(env, user, q.get('brand'));
  const { results } = await env.DB.prepare(`SELECT v.phone, COALESCE(c.name, v.name) AS name, v.last_at, v.last_body, v.last_in_at, v.unread, c.grp
    FROM conversations v LEFT JOIN customers c ON c.brand_id = v.brand_id AND c.phone = v.phone
    WHERE v.brand_id = ? ORDER BY v.last_at DESC LIMIT 150`).bind(brand.id).all();
  return json({ conversations: results });
}

async function listMessages(env, user, q) {
  const brand = await ownBrand(env, user, q.get('brand'));
  const phone = String(q.get('phone') || '');
  const [msgs, conv] = await env.DB.batch([
    env.DB.prepare('SELECT direction, type, body, status, created_at FROM messages WHERE brand_id = ? AND phone = ? ORDER BY created_at DESC, id DESC LIMIT 200').bind(brand.id, phone),
    env.DB.prepare('UPDATE conversations SET unread = 0 WHERE brand_id = ? AND phone = ? RETURNING last_in_at, name').bind(brand.id, phone),
  ]);
  const c = conv.results[0] || {};
  return json({ messages: msgs.results.reverse(), last_in_at: c.last_in_at || null, name: c.name || '' });
}

async function sendReply(env, user, b) {
  requireActive(user);
  const brand = await ownBrand(env, user, b.brand_id, true);
  const phone = normalizePhone(b.phone) || String(b.phone || '').replace(/\D/g, '');
  const text = String(b.text || '').trim();
  if (!text) fail(400, 'Message vide');
  const conv = await env.DB.prepare('SELECT last_in_at FROM conversations WHERE brand_id = ? AND phone = ?').bind(brand.id, phone).first();
  if (!conv || !conv.last_in_at || conv.last_in_at < now() - 86400) {
    fail(400, "Plus de 24h depuis son dernier message : WhatsApp n'autorise qu'un template. Attendez qu'elle vous écrive.");
  }
  const r = await sendText(brand, phone, text);
  if (!r.ok) fail(400, r.error);
  await storeOut(env, brand.id, phone, text, r.id);
  return json({ ok: true });
}

/* ---------------- admin (super admin only) ---------------- */

async function adminAccounts(env) {
  const { results } = await env.DB.prepare(`SELECT a.id, a.name, a.plan, a.status, a.trial_ends, a.phone, a.created_at,
    (SELECT email FROM users u WHERE u.account_id = a.id AND u.role = 'owner' ORDER BY u.id LIMIT 1) AS email,
    (SELECT name FROM users u WHERE u.account_id = a.id AND u.role = 'owner' ORDER BY u.id LIMIT 1) AS owner,
    (SELECT MAX(last_login) FROM users u WHERE u.account_id = a.id) AS last_login,
    (SELECT COUNT(*) FROM brands b WHERE b.account_id = a.id) AS brands,
    (SELECT COUNT(*) FROM customers c JOIN brands b ON b.id = c.brand_id WHERE b.account_id = a.id) AS contacts,
    (SELECT COUNT(*) FROM sends s JOIN brands b ON b.id = s.brand_id WHERE b.account_id = a.id AND s.sent_at >= ? AND s.status != 'failed') AS sent30
    FROM accounts a ORDER BY a.id DESC LIMIT 500`).bind(now() - 30 * 86400).all();
  return json({ accounts: results, plans: PLANS });
}

async function adminUpdateAccount(env, b) {
  const status = ['trial', 'active', 'suspended'].includes(b.status) ? b.status : null;
  const plan = PLANS[b.plan] ? b.plan : null;
  if (status) await env.DB.prepare('UPDATE accounts SET status = ? WHERE id = ?').bind(status, b.id).run();
  if (plan) await env.DB.prepare('UPDATE accounts SET plan = ? WHERE id = ?').bind(plan, b.id).run();
  if (Number(b.extend_days)) {
    await env.DB.prepare("UPDATE accounts SET status = 'trial', trial_ends = MAX(COALESCE(trial_ends, 0), ?) + ? WHERE id = ?")
      .bind(now(), Number(b.extend_days) * 86400, b.id).run();
  }
  return json({ ok: true });
}

/* ---------------- webhook ---------------- */

async function webhookVerify(url, env) {
  const p = url.searchParams;
  if (p.get('hub.mode') === 'subscribe' && p.get('hub.verify_token') === (await verifyToken(env))) {
    return new Response(p.get('hub.challenge') || '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

async function webhookPost(req, env, ctx) {
  const raw = await req.text();
  let body;
  try { body = JSON.parse(raw); } catch (e) { return new Response('Bad JSON', { status: 400 }); }
  const sig = req.headers.get('x-hub-signature-256') || '';
  ctx.waitUntil(processWebhook(env, body, raw, sig).catch((e) => console.error('webhook', e)));
  return new Response('OK', { status: 200 });
}

async function signatureOk(env, brand, raw, sig) {
  const secret = env.META_APP_SECRET || (brand.app_secret_enc ? await decrypt(env, brand.app_secret_enc) : '');
  if (!secret) return true; // not configured for this brand
  const hex = [...new Uint8Array(await hmacRaw(secret, raw))].map((x) => x.toString(16).padStart(2, '0')).join('');
  return safeEq(sig, 'sha256=' + hex);
}

function messageText(m) {
  if (m.type === 'text') return (m.text || {}).body || '';
  if (m.type === 'button') return (m.button || {}).text || '';
  if (m.type === 'interactive') { const i = m.interactive || {}; return (i.button_reply || i.list_reply || {}).title || ''; }
  return '[' + m.type + ']';
}

export async function processWebhook(env, body, raw = '', sig = '') {
  const brands = {};
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      const pid = v.metadata && v.metadata.phone_number_id;
      if (!pid) continue;
      if (!(pid in brands)) {
        const b = await env.DB.prepare('SELECT id, app_secret_enc FROM brands WHERE phone_number_id = ?').bind(pid).first();
        brands[pid] = b && (await signatureOk(env, b, raw, sig)) ? b : null;
      }
      const brandRow = brands[pid];
      if (!brandRow) continue;
      const names = {};
      for (const c of v.contacts || []) names[c.wa_id] = (c.profile || {}).name || '';
      for (const m of v.messages || []) await handleIncoming(env, brandRow.id, m, names[m.from] || '');
      for (const s of v.statuses || []) await handleStatus(env, brandRow.id, s);
    }
  }
}

async function handleIncoming(env, brandId, m, profileName) {
  const phone = m.from;
  const text = messageText(m);
  const t = Number(m.timestamp) || now();
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO messages (brand_id, phone, direction, type, body, wa_msg_id, created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(brandId, phone, 'in', m.type, text, m.id, t).run();
  if (!ins.meta.changes) return; // duplicate delivery from Meta
  await env.DB.prepare(`INSERT INTO conversations (brand_id, phone, name, last_at, last_body, last_in_at, unread) VALUES (?,?,?,?,?,?,1)
    ON CONFLICT(brand_id, phone) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), conversations.name),
    last_at = excluded.last_at, last_body = excluded.last_body, last_in_at = excluded.last_in_at, unread = conversations.unread + 1`)
    .bind(brandId, phone, profileName, t, text, t).run();

  const isStop = STOP_RE.test(text);
  const isButton = m.type === 'button' || m.type === 'interactive';
  if (!isStop && !isButton) return;

  const brand = await env.DB.prepare('SELECT * FROM brands WHERE id = ?').bind(brandId).first();
  brand.token = await decrypt(env, brand.token_enc);
  if (!brand.token) return;
  if (isStop) {
    await env.DB.prepare(`INSERT INTO customers (brand_id, phone, name, status, created_at) VALUES (?,?,?, 'stop', ?)
      ON CONFLICT(brand_id, phone) DO UPDATE SET status = 'stop'`).bind(brandId, phone, profileName, now()).run();
    const reply = brand.stop_reply || 'مفهوم 💜 ما غاديش توصلك ميساجات بحال هادي من دابا. شكراً!';
    const r = await sendText(brand, phone, reply);
    if (r.ok) await storeOut(env, brandId, phone, reply, r.id);
    return;
  }
  if (brand.auto_reply) {
    const r = await sendText(brand, phone, brand.auto_reply);
    if (r.ok) await storeOut(env, brandId, phone, brand.auto_reply, r.id);
  }
}

async function handleStatus(env, brandId, s) {
  const rank = STATUS_RANK[s.status];
  if (rank === undefined) return;
  const e = (s.errors || [])[0];
  const err = s.status === 'failed' && e ? `${e.code || ''} – ${e.title || e.message || ''}` : null;
  const rankSql = "(CASE status WHEN 'pending' THEN 0 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 9 ELSE 0 END)";
  await env.DB.batch([
    env.DB.prepare(`UPDATE sends SET status = ?, error = COALESCE(?, error) WHERE wa_msg_id = ? AND brand_id = ? AND ${rankSql} < ?`).bind(s.status, err, s.id, brandId, rank),
    env.DB.prepare(`UPDATE messages SET status = ? WHERE wa_msg_id = ? AND brand_id = ? AND ${rankSql} < ?`).bind(s.status, s.id, brandId, rank),
  ]);
}
