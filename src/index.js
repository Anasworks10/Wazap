// Wazap — multi-brand WhatsApp campaigns + inbox on Cloudflare Workers + D1.
import HTML from './ui.html';
import { SCHEMA } from './schema.js';

const GRAPH = 'https://graph.facebook.com/v25.0';
const COST_PER_MSG_USD = 0.0414; // Meta marketing rate, Morocco (Oct 2026) — estimate only
const MAX_SENDS_PER_RUN = 35;   // Free plan: 50 subrequests per invocation (fetch + D1)
const STOP_RE = /^\s*(stop|ستوب|توقف|إيقاف|ايقاف|arr[êe]t)\s*$/i;
const FATAL_CODES = [190, 131048, 131056, 130429, 368, 131031, 131042];
const STATUS_RANK = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 9 };
const SEC_HEADERS = {
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

let schemaReady = false;
const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);

export default {
  async fetch(req, env, ctx) {
    try {
      if (!env.APP_SECRET || !env.ADMIN_PASSWORD) {
        return new Response('Wazap: ajoutez les secrets APP_SECRET et ADMIN_PASSWORD dans Cloudflare (Settings > Variables and Secrets).', { status: 500 });
      }
      await ensureSchema(env);
      const url = new URL(req.url);
      const p = url.pathname;

      if (p === '/webhook') return req.method === 'GET' ? webhookVerify(url, env) : webhookPost(req, env, ctx);
      if (p === '/' || p === '/index.html') {
        return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SEC_HEADERS } });
      }
      if (p === '/api/login' && req.method === 'POST') return login(req, env);
      if (p.startsWith('/api/')) {
        if (req.headers.get('x-wazap') !== '1') return json({ error: 'bad request' }, 400); // CSRF guard
        if (!(await authed(req, env))) return json({ error: 'unauthorized' }, 401);
        return await api(req, env, url);
      }
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(e);
      return json({ error: String((e && e.message) || e) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    if (!env.APP_SECRET) return;
    await ensureSchema(env);
    await runSender(env);
  },
};

/* ---------------- helpers ---------------- */

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.exec(SCHEMA);
  schemaReady = true;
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
async function hmacRaw(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(data));
}
async function hmac(env, data) { return b64url(await hmacRaw(env.APP_SECRET, data)); }
function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function aesKey(env) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode('wazap-token:' + env.APP_SECRET));
  return crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text));
  return b64url(iv) + '.' + b64url(ct);
}
async function decrypt(env, s) {
  const [iv, ct] = String(s).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(env), fromB64url(ct));
  return new TextDecoder().decode(pt);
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

/* ---------------- auth ---------------- */

async function login(req, env) {
  const body = await req.json().catch(() => ({}));
  const ok = safeEq(await hmac(env, 'pw:' + String(body.password || '')), await hmac(env, 'pw:' + env.ADMIN_PASSWORD));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: 'Mot de passe incorrect' }, 401);
  }
  const exp = now() + 30 * 86400;
  const token = exp + '.' + (await hmac(env, 'session:' + exp));
  return json({ ok: true }, 200, {
    'set-cookie': `wz=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${30 * 86400}`,
  });
}

async function authed(req, env) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)wz=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < now()) return false;
  return safeEq(sig, await hmac(env, 'session:' + exp));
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
    code: err.code,
    error: `${err.code || res.status} – ${String(err.message || res.statusText).slice(0, 200)}${details}`,
    fatal: res.status === 401 || FATAL_CODES.includes(err.code),
  };
}

function sendTemplate(brand, phone, name, template, lang) {
  return callWa(brand, {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: lang || 'ar' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }],
    },
  });
}

function sendText(brand, phone, text) {
  return callWa(brand, { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: text } });
}

async function getBrand(env, id) {
  const b = await env.DB.prepare('SELECT * FROM brands WHERE id = ?').bind(id).first();
  if (!b) throw new Error('Marque introuvable');
  b.token = b.token_enc ? await decrypt(env, b.token_enc) : '';
  return b;
}

async function storeOut(env, brandId, phone, body, waId, type = 'text') {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO messages (brand_id, phone, direction, type, body, wa_msg_id, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(brandId, phone, 'out', type, body, waId || null, 'sent', t),
    env.DB.prepare(`INSERT INTO conversations (brand_id, phone, last_at, last_body, unread) VALUES (?,?,?,?,0)
      ON CONFLICT(brand_id, phone) DO UPDATE SET last_at = excluded.last_at, last_body = excluded.last_body`)
      .bind(brandId, phone, t, body),
  ]);
}

/* ---------------- API router ---------------- */

async function api(req, env, url) {
  const p = url.pathname;
  const m = req.method;
  const q = url.searchParams;
  const body = m === 'POST' ? await req.json().catch(() => ({})) : {};

  if (p === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': 'wz=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
  if (p === '/api/me') return json({ ok: true, webhook: url.origin + '/webhook', cost: COST_PER_MSG_USD });
  if (p === '/api/brands' && m === 'GET') return listBrands(env);
  if (p === '/api/brands' && m === 'POST') return saveBrand(env, body);
  if (p === '/api/brands/test' && m === 'POST') return testBrand(env, body);
  if (p === '/api/customers' && m === 'GET') return listCustomers(env, q);
  if (p === '/api/customers/import' && m === 'POST') return importCustomers(env, body);
  if (p === '/api/customers/status' && m === 'POST') return setCustomerStatus(env, body);
  if (p === '/api/campaigns' && m === 'GET') return listCampaigns(env, q);
  if (p === '/api/campaigns' && m === 'POST') return createCampaign(env, body);
  if (p === '/api/campaigns/state' && m === 'POST') return setCampaignState(env, body);
  if (p === '/api/conversations' && m === 'GET') return listConversations(env, q);
  if (p === '/api/messages' && m === 'GET') return listMessages(env, q);
  if (p === '/api/messages' && m === 'POST') return sendReply(env, body);
  return json({ error: 'not found' }, 404);
}

/* ---------------- brands ---------------- */

async function listBrands(env) {
  const { results } = await env.DB.prepare(`SELECT id, name, phone_number_id, waba_id, template_name, template_lang, auto_reply, stop_reply,
    quick_replies, daily_limit, per_minute, (token_enc IS NOT NULL AND token_enc != '') AS has_token FROM brands ORDER BY name`).all();
  return json({ brands: results });
}

async function saveBrand(env, b) {
  const name = String(b.name || '').trim();
  const pid = String(b.phone_number_id || '').trim();
  if (!name || !/^\d{5,25}$/.test(pid)) return json({ error: 'Nom et Phone number ID (chiffres) obligatoires' }, 400);
  const vals = [
    name, pid, String(b.waba_id || '').trim(), String(b.template_name || '').trim(), String(b.template_lang || 'ar').trim(),
    String(b.auto_reply || ''), String(b.stop_reply || ''), String(b.quick_replies || ''),
    Math.max(1, Number(b.daily_limit) || 250), Math.min(MAX_SENDS_PER_RUN, Math.max(1, Number(b.per_minute) || 20)),
  ];
  const tokenEnc = b.token ? await encrypt(env, String(b.token).trim()) : null;
  try {
    if (b.id) {
      await env.DB.prepare(`UPDATE brands SET name=?, phone_number_id=?, waba_id=?, template_name=?, template_lang=?, auto_reply=?, stop_reply=?,
        quick_replies=?, daily_limit=?, per_minute=? WHERE id=?`).bind(...vals, b.id).run();
      if (tokenEnc) await env.DB.prepare('UPDATE brands SET token_enc=? WHERE id=?').bind(tokenEnc, b.id).run();
      return json({ ok: true, id: b.id });
    }
    const r = await env.DB.prepare(`INSERT INTO brands (name, phone_number_id, waba_id, template_name, template_lang, auto_reply, stop_reply,
      quick_replies, daily_limit, per_minute, token_enc, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`)
      .bind(...vals, tokenEnc, now()).first();
    return json({ ok: true, id: r.id });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) return json({ error: 'Ce Phone number ID est déjà utilisé par une autre marque' }, 400);
    throw e;
  }
}

async function testBrand(env, b) {
  const brand = await getBrand(env, b.brand_id);
  if (!brand.token) return json({ error: 'Token manquant pour cette marque' }, 400);
  const phone = normalizePhone(b.phone);
  if (!phone) return json({ error: 'Numéro invalide' }, 400);
  const template = String(b.template_name || brand.template_name || '').trim();
  if (!template) return json({ error: 'Nom du template manquant' }, 400);
  const r = await sendTemplate(brand, phone, 'Test', template, b.template_lang || brand.template_lang);
  if (r.ok) await storeOut(env, brand.id, phone, `[Template ${template}]`, r.id, 'template');
  return json(r.ok ? { ok: true } : { error: r.error }, r.ok ? 200 : 400);
}

/* ---------------- customers ---------------- */

async function listCustomers(env, q) {
  const brand = Number(q.get('brand'));
  const search = String(q.get('q') || '').trim();
  const grp = q.get('group');
  const page = Math.max(0, Number(q.get('page')) || 0);
  let where = 'brand_id = ?';
  const args = [brand];
  if (search) { where += ' AND (name LIKE ? OR phone LIKE ?)'; args.push('%' + search + '%', '%' + search.replace(/\D/g, '') + '%'); }
  if (grp !== null && grp !== '' && grp !== '*') { where += ' AND grp = ?'; args.push(grp); }
  const [rows, stats] = await env.DB.batch([
    env.DB.prepare(`SELECT id, name, phone, grp, status FROM customers WHERE ${where} ORDER BY id DESC LIMIT 100 OFFSET ?`).bind(...args, page * 100),
    env.DB.prepare('SELECT grp, status, COUNT(*) AS n FROM customers WHERE brand_id = ? GROUP BY grp, status').bind(brand),
  ]);
  return json({ rows: rows.results, stats: stats.results });
}

async function importCustomers(env, b) {
  const brand = Number(b.brand_id);
  if (!brand) return json({ error: 'Marque manquante' }, 400);
  const rows = Array.isArray(b.rows) ? b.rows.slice(0, 300) : [];
  const defGroup = String(b.group || '').trim().slice(0, 40);
  const seen = new Map();
  let invalid = 0, dup = 0;
  for (const r of rows) {
    const phone = normalizePhone(r.phone);
    if (!phone) { invalid++; continue; }
    if (seen.has(phone)) { dup++; continue; }
    seen.set(phone, [brand, String(r.name || '').trim().slice(0, 80), phone, String(r.group || defGroup).trim().slice(0, 40), now()]);
  }
  const list = [...seen.values()];
  const stmts = [];
  for (let i = 0; i < list.length; i += 20) { // 5 params × 20 rows = 100 (D1 max bound params)
    const chunk = list.slice(i, i + 20);
    stmts.push(env.DB.prepare(`INSERT INTO customers (brand_id, name, phone, grp, created_at) VALUES ${chunk.map(() => '(?,?,?,?,?)').join(',')}
      ON CONFLICT(brand_id, phone) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), customers.name),
      grp = COALESCE(NULLIF(excluded.grp, ''), customers.grp)`).bind(...chunk.flat()));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true, valid: list.length, invalid, duplicates: dup });
}

async function setCustomerStatus(env, b) {
  const status = b.status === 'stop' ? 'stop' : 'ok';
  await env.DB.prepare('UPDATE customers SET status = ? WHERE id = ? AND brand_id = ?').bind(status, b.id, b.brand_id).run();
  return json({ ok: true });
}

/* ---------------- campaigns ---------------- */

async function listCampaigns(env, q) {
  const brand = Number(q.get('brand'));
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
    FROM campaigns k WHERE k.brand_id = ? ORDER BY k.id DESC LIMIT 30`).bind(brand).all();
  return json({ campaigns: results, cost: COST_PER_MSG_USD });
}

async function createCampaign(env, b) {
  const brand = await getBrand(env, b.brand_id);
  const template = String(b.template_name || brand.template_name || '').trim();
  if (!template) return json({ error: 'Nom du template manquant' }, 400);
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

async function setCampaignState(env, b) {
  const allowed = { start: 'sending', pause: 'paused', cancel: 'cancelled' };
  const st = allowed[b.action];
  if (!st) return json({ error: 'action invalide' }, 400);
  if (st === 'sending') {
    await env.DB.prepare("UPDATE campaigns SET status = 'sending', note = NULL, started_at = COALESCE(started_at, ?) WHERE id = ? AND status IN ('draft','paused')").bind(now(), b.id).run();
  } else if (st === 'cancelled') {
    await env.DB.batch([
      env.DB.prepare("UPDATE campaigns SET status = 'cancelled' WHERE id = ?").bind(b.id),
      env.DB.prepare("DELETE FROM sends WHERE campaign_id = ? AND status = 'pending'").bind(b.id),
    ]);
  } else {
    await env.DB.prepare("UPDATE campaigns SET status = 'paused' WHERE id = ? AND status = 'sending'").bind(b.id).run();
  }
  return json({ ok: true });
}

/** Cron (every minute): sends the next small wave of the oldest running campaign. */
async function runSender(env) {
  const k = await env.DB.prepare("SELECT * FROM campaigns WHERE status = 'sending' ORDER BY id LIMIT 1").first();
  if (!k) return;
  const brand = await getBrand(env, k.brand_id);
  if (!brand.token) {
    await env.DB.prepare("UPDATE campaigns SET status='paused', note=? WHERE id=?").bind('Token manquant pour la marque', k.id).run();
    return;
  }
  const used = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sends WHERE brand_id = ? AND sent_at >= ? AND status != 'failed'")
    .bind(brand.id, now() - 86400).first()).n;
  const room = Math.min(brand.per_minute || 20, MAX_SENDS_PER_RUN, (brand.daily_limit || 250) - used);
  if (room <= 0) {
    await env.DB.prepare('UPDATE campaigns SET note=? WHERE id=?').bind('Limite journalière Meta atteinte — reprise automatique dans quelques heures', k.id).run();
    return;
  }
  const { results } = await env.DB.prepare(`SELECT s.id, s.phone, c.name, c.status AS cstatus FROM sends s JOIN customers c ON c.id = s.customer_id
    WHERE s.campaign_id = ? AND s.status = 'pending' ORDER BY s.id LIMIT ?`).bind(k.id, room).all();
  if (!results.length) {
    await env.DB.prepare("UPDATE campaigns SET status='done', note=NULL WHERE id=?").bind(k.id).run();
    return;
  }
  const updates = [];
  let fatal = null;
  for (const r of results) {
    if (r.cstatus === 'stop') {
      updates.push(env.DB.prepare("UPDATE sends SET status='failed', error='STOP' WHERE id=?").bind(r.id));
      continue;
    }
    const res = await sendTemplate(brand, r.phone, firstName(r.name), k.template_name, k.template_lang);
    if (res.ok) {
      updates.push(env.DB.prepare("UPDATE sends SET status='sent', wa_msg_id=?, sent_at=?, error=NULL WHERE id=?").bind(res.id, now(), r.id));
    } else if (res.fatal) {
      fatal = res.error; // leave this one pending, it will be retried after resume
      break;
    } else {
      updates.push(env.DB.prepare("UPDATE sends SET status='failed', error=?, sent_at=? WHERE id=?").bind(res.error, now(), r.id));
    }
  }
  updates.push(fatal
    ? env.DB.prepare("UPDATE campaigns SET status='paused', note=? WHERE id=?").bind('Pause de sécurité : ' + fatal, k.id)
    : env.DB.prepare('UPDATE campaigns SET note=NULL WHERE id=?').bind(k.id));
  await env.DB.batch(updates);
}

/* ---------------- inbox ---------------- */

async function listConversations(env, q) {
  const { results } = await env.DB.prepare(`SELECT v.phone, COALESCE(c.name, v.name) AS name, v.last_at, v.last_body, v.last_in_at, v.unread, c.grp
    FROM conversations v LEFT JOIN customers c ON c.brand_id = v.brand_id AND c.phone = v.phone
    WHERE v.brand_id = ? ORDER BY v.last_at DESC LIMIT 150`).bind(Number(q.get('brand'))).all();
  return json({ conversations: results });
}

async function listMessages(env, q) {
  const brand = Number(q.get('brand'));
  const phone = String(q.get('phone') || '');
  const [msgs, conv] = await env.DB.batch([
    env.DB.prepare('SELECT direction, type, body, status, created_at FROM messages WHERE brand_id = ? AND phone = ? ORDER BY created_at DESC, id DESC LIMIT 200').bind(brand, phone),
    env.DB.prepare('UPDATE conversations SET unread = 0 WHERE brand_id = ? AND phone = ? RETURNING last_in_at, name').bind(brand, phone),
  ]);
  const c = conv.results[0] || {};
  return json({ messages: msgs.results.reverse(), last_in_at: c.last_in_at || null, name: c.name || '' });
}

async function sendReply(env, b) {
  const brand = await getBrand(env, b.brand_id);
  const phone = normalizePhone(b.phone) || String(b.phone || '');
  const text = String(b.text || '').trim();
  if (!text) return json({ error: 'Message vide' }, 400);
  const conv = await env.DB.prepare('SELECT last_in_at FROM conversations WHERE brand_id = ? AND phone = ?').bind(brand.id, phone).first();
  if (!conv || !conv.last_in_at || conv.last_in_at < now() - 86400) {
    return json({ error: "Plus de 24h depuis son dernier message : WhatsApp n'autorise qu'un template. Attendez qu'elle vous écrive." }, 400);
  }
  const r = await sendText(brand, phone, text);
  if (!r.ok) return json({ error: r.error }, 400);
  await storeOut(env, brand.id, phone, text, r.id);
  return json({ ok: true });
}

/* ---------------- webhook ---------------- */

function webhookVerify(url, env) {
  const p = url.searchParams;
  if (p.get('hub.mode') === 'subscribe' && env.WEBHOOK_VERIFY_TOKEN && p.get('hub.verify_token') === env.WEBHOOK_VERIFY_TOKEN) {
    return new Response(p.get('hub.challenge') || '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

async function webhookPost(req, env, ctx) {
  const raw = await req.text();
  if (env.META_APP_SECRET) {
    const sig = req.headers.get('x-hub-signature-256') || '';
    const hex = [...new Uint8Array(await hmacRaw(env.META_APP_SECRET, raw))].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (!safeEq(sig, 'sha256=' + hex)) return new Response('Bad signature', { status: 401 });
  }
  let body;
  try { body = JSON.parse(raw); } catch (e) { return new Response('Bad JSON', { status: 400 }); }
  ctx.waitUntil(processWebhook(env, body).catch((e) => console.error('webhook', e)));
  return new Response('OK', { status: 200 });
}

function messageText(m) {
  if (m.type === 'text') return (m.text || {}).body || '';
  if (m.type === 'button') return (m.button || {}).text || '';
  if (m.type === 'interactive') {
    const i = m.interactive || {};
    return (i.button_reply || i.list_reply || {}).title || '';
  }
  return '[' + m.type + ']';
}

export async function processWebhook(env, body) {
  const brands = {};
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      const pid = v.metadata && v.metadata.phone_number_id;
      if (!pid) continue;
      if (!(pid in brands)) brands[pid] = await env.DB.prepare('SELECT id FROM brands WHERE phone_number_id = ?').bind(pid).first();
      const brandRow = brands[pid];
      if (!brandRow) continue;
      const names = {};
      for (const c of v.contacts || []) names[c.wa_id] = (c.profile || {}).name || '';
      for (const m of v.messages || []) await handleIncoming(env, brandRow.id, m, names[m.from] || '');
      for (const s of v.statuses || []) await handleStatus(env, s);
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

  const brand = await getBrand(env, brandId);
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

async function handleStatus(env, s) {
  const rank = STATUS_RANK[s.status];
  if (rank === undefined) return;
  const e = (s.errors || [])[0];
  const err = s.status === 'failed' && e ? `${e.code || ''} – ${e.title || e.message || ''}` : null;
  const rankSql = "(CASE status WHEN 'pending' THEN 0 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 9 ELSE 0 END)";
  await env.DB.batch([
    env.DB.prepare(`UPDATE sends SET status = ?, error = COALESCE(?, error) WHERE wa_msg_id = ? AND ${rankSql} < ?`).bind(s.status, err, s.id, rank),
    env.DB.prepare(`UPDATE messages SET status = ? WHERE wa_msg_id = ? AND ${rankSql} < ?`).bind(s.status, s.id, rank),
  ]);
}
