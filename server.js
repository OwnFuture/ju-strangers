'use strict';
/*
 * JU Strangers: anonymous one-to-one text chat server.
 * No database. Chats live only in memory and vanish when the chat ends.
 * Only reported chats (last ~40 messages) are written to data/reports.jsonl.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
// Many students share one campus IP (NAT), so keep this generous.
const MAX_CONN_PER_IP = parseInt(process.env.MAX_CONN_PER_IP || '60', 10);
const PUBLIC_DIR = path.join(__dirname, 'public');
const BANS_FILE = path.join(DATA_DIR, 'bans.json');
const REPORTS_FILE = path.join(DATA_DIR, 'reports.jsonl');

const MAX_TEXT = 1000;
const LOG_KEEP = 40;
const REPORT_WINDOW_MS = 5 * 60 * 1000;
const AUTO_BAN_REPORTERS = 3; // distinct reporters in 24h => 24h temp ban
const DAY = 24 * 60 * 60 * 1000;
const REASONS = new Set(['spam', 'bot', 'abuse', 'unsafe']);

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ---------- bans ---------- */
let bans = { tokens: {}, ips: {} };
try { bans = Object.assign(bans, JSON.parse(fs.readFileSync(BANS_FILE, 'utf8'))); } catch (_) {}
const saveBans = () => { try { fs.writeFileSync(BANS_FILE, JSON.stringify(bans, null, 2)); } catch (e) { console.error('saveBans', e.message); } };
const tempBans = new Map(); // token -> expiry ms
const reportCounts = new Map(); // reportedToken -> Map(reporterToken -> ts)
const isBanned = (token, ip) =>
  !!(bans.tokens[token] || bans.ips[ip] || (tempBans.get(token) || 0) > Date.now());

/* ---------- state ---------- */
const clients = new Set();
let queue = [];
const blocks = new Map(); // token -> Set(token)
const ipCount = new Map();

const short = t => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 8);
const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const blocked = (a, b) => !!(blocks.get(a) && blocks.get(a).has(b));
const partnerOf = ws => (ws.chat ? (ws.chat.a === ws ? ws.chat.b : ws.chat.a) : null);

function getIp(req) {
  const xf = req.headers['x-forwarded-for'];
  return (xf ? xf.split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
}

function dequeue(ws) {
  queue = queue.filter(q => q !== ws);
  ws.queued = false;
}

function endChat(ws, notifyPartner = true) {
  const chat = ws.chat;
  if (!chat) return;
  const other = chat.a === ws ? chat.b : chat.a;
  const now = Date.now();
  for (const p of [chat.a, chat.b]) {
    const o = p === chat.a ? chat.b : chat.a;
    p.recent = { log: chat.log, partnerToken: o.token, partnerIp: o.ip, at: now, reported: false };
    p.lastPartner = o.token;
    p.lastAt = now;
    p.chat = null;
  }
  if (notifyPartner) send(other, { t: 'ended' });
}

function startChat(a, b) {
  const chat = { a, b, log: [] };
  a.chat = chat; b.chat = chat;
  a.queued = false; b.queued = false;
  send(a, { t: 'matched' });
  send(b, { t: 'matched' });
}

function recentlyMet(x, y) {
  const now = Date.now();
  return (x.lastPartner === y.token && now - x.lastAt < 60000) ||
         (y.lastPartner === x.token && now - y.lastAt < 60000);
}

function enqueue(ws) {
  if (ws.chat || ws.queued) return;
  for (let i = 0; i < queue.length; i++) {
    const o = queue[i];
    if (o === ws || o.token === ws.token) continue;
    if (blocked(ws.token, o.token) || blocked(o.token, ws.token)) continue;
    if (recentlyMet(ws, o)) continue;
    queue.splice(i, 1);
    startChat(ws, o);
    return;
  }
  queue.push(ws);
  ws.queued = true;
  send(ws, { t: 'searching' });
}

function kick(match) {
  for (const c of clients) {
    if (!match(c)) continue;
    dequeue(c);
    endChat(c);
    send(c, { t: 'banned' });
    try { c.close(); } catch (_) {}
  }
}

function rateOk(ws, key, max, windowMs) {
  const now = Date.now();
  const arr = (ws[key] = (ws[key] || []).filter(t => now - t < windowMs));
  if (arr.length >= max) return false;
  arr.push(now);
  return true;
}

function handleReport(ws, reason) {
  if (!REASONS.has(reason)) return;
  let ctx = null;
  if (ws.chat) {
    const o = partnerOf(ws);
    ctx = { log: ws.chat.log, partnerToken: o.token, partnerIp: o.ip };
  } else if (ws.recent && !ws.recent.reported && Date.now() - ws.recent.at < REPORT_WINDOW_MS) {
    ctx = ws.recent;
  }
  if (!ctx) { send(ws, { t: 'reported', ok: false }); return; }

  const record = {
    id: crypto.randomBytes(6).toString('hex'),
    ts: new Date().toISOString(),
    reason,
    reporter: short(ws.token),
    reportedToken: ctx.partnerToken,
    reportedIp: ctx.partnerIp,
    log: ctx.log.slice(-LOG_KEEP)
  };
  try { fs.appendFileSync(REPORTS_FILE, JSON.stringify(record) + '\n'); } catch (e) { console.error('report write', e.message); }

  // auto temp-ban after several distinct reporters
  const m = reportCounts.get(ctx.partnerToken) || new Map();
  const now = Date.now();
  for (const [k, ts] of m) if (now - ts > DAY) m.delete(k);
  m.set(ws.token, now);
  reportCounts.set(ctx.partnerToken, m);
  if (m.size >= AUTO_BAN_REPORTERS) {
    tempBans.set(ctx.partnerToken, now + DAY);
    kick(c => c.token === ctx.partnerToken);
  }

  if (ws.chat) endChat(ws);
  if (ws.recent) ws.recent.reported = true;
  send(ws, { t: 'reported', ok: true });
  enqueue(ws);
}

/* ---------- http ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8'
};
const CSP = "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
  "img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const authed = key => ADMIN_KEY && key && safeEq(key, ADMIN_KEY);

function readReports(limit = 100) {
  try {
    return fs.readFileSync(REPORTS_FILE, 'utf8').trim().split('\n').filter(Boolean).slice(-limit).reverse()
      .map(l => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
  } catch (_) { return []; }
}

function adminPage(key) {
  const rows = readReports().map(r => `
    <section>
      <h3>${esc(r.reason)} <small>${esc(r.ts)} · reporter ${esc(r.reporter)}</small></h3>
      <p>Reported token: <code>${esc(r.reportedToken)}</code> · IP: <code>${esc(r.reportedIp)}</code></p>
      <pre>${esc(r.log.map(m => `[${m.s}] ${m.text}`).join('\n'))}</pre>
      <form method="post" action="/admin/action">
        <input type="hidden" name="key" value="${esc(key)}">
        <input type="hidden" name="token" value="${esc(r.reportedToken)}">
        <input type="hidden" name="ip" value="${esc(r.reportedIp)}">
        <button name="action" value="ban-token">Ban this user (token)</button>
        <button name="action" value="ban-ip" title="Campus Wi-Fi shares IPs. Use with care.">Ban IP (careful)</button>
      </form>
    </section>`).join('') || '<p>No reports yet.</p>';
  const banList = [
    ...Object.keys(bans.tokens).map(t => ['unban-token', t]),
    ...Object.keys(bans.ips).map(i => ['unban-ip', i])
  ].map(([a, v]) => `<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}">
      <input type="hidden" name="value" value="${esc(v)}"><code>${esc(a.replace('unban-', ''))}: ${esc(v)}</code>
      <button name="action" value="${a}">Unban</button></form>`).join('') || '<p>No permanent bans.</p>';
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>JU Strangers admin</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#12261c}
section{border:1px solid #cfe0d6;border-radius:8px;padding:1rem;margin:1rem 0}h3{margin:0 0 .5rem}small{color:#5b7466;font-weight:400}
pre{background:#f1f6f3;padding:.75rem;border-radius:6px;white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}
button{margin-right:.5rem;padding:.4rem .8rem}form{margin:.4rem 0}</style>
<h1>Reports</h1>${rows}<h2>Permanent bans</h2>${banList}`;
}

function readBody(req, cb) {
  let body = '';
  req.on('data', c => { body += c; if (body.length > 20000) req.destroy(); });
  req.on('end', () => cb(new URLSearchParams(body)));
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const baseHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

  if (u.pathname === '/healthz') { res.writeHead(200, baseHeaders); return res.end('ok'); }

  if (u.pathname === '/admin' && req.method === 'GET') {
    if (!authed(u.searchParams.get('key'))) { res.writeHead(404, baseHeaders); return res.end('Not found'); }
    res.writeHead(200, { ...baseHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
    return res.end(adminPage(u.searchParams.get('key')));
  }

  if (u.pathname === '/admin/action' && req.method === 'POST') {
    return readBody(req, p => {
      if (!authed(p.get('key'))) { res.writeHead(404, baseHeaders); return res.end('Not found'); }
      const action = p.get('action');
      const token = p.get('token') || (action.endsWith('token') ? p.get('value') : '');
      const ip = p.get('ip') || (action.endsWith('ip') ? p.get('value') : '');
      if (action === 'ban-token' && token) { bans.tokens[token] = Date.now(); kick(c => c.token === token); }
      if (action === 'ban-ip' && ip) { bans.ips[ip] = Date.now(); kick(c => c.ip === ip); }
      if (action === 'unban-token') delete bans.tokens[token];
      if (action === 'unban-ip') delete bans.ips[ip];
      saveBans();
      res.writeHead(303, { ...baseHeaders, Location: '/admin?key=' + encodeURIComponent(p.get('key')) });
      res.end();
    });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, baseHeaders); return res.end(); }

  let rel = decodeURIComponent(u.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403, baseHeaders); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, baseHeaders); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, {
      ...baseHeaders,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'Content-Security-Policy': CSP
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

/* ---------- websocket ---------- */
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 4096,
  verifyClient: ({ origin }) => !ALLOWED_ORIGINS.length || ALLOWED_ORIGINS.includes(origin)
});

wss.on('connection', (ws, req) => {
  ws.ip = getIp(req);
  const n = (ipCount.get(ws.ip) || 0) + 1;
  if (n > MAX_CONN_PER_IP) { ws.close(1013, 'busy'); return; }
  ipCount.set(ws.ip, n);

  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  clients.add(ws);

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (_) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'hello') {
      if (ws.token || typeof m.token !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(m.token)) return;
      ws.token = m.token;
      if (isBanned(ws.token, ws.ip)) { send(ws, { t: 'banned' }); return ws.close(); }
      send(ws, { t: 'ready', online: clients.size });
      return;
    }
    if (!ws.token) return;

    switch (m.t) {
      case 'find':
        if (!rateOk(ws, 'findTimes', 10, 30000)) return send(ws, { t: 'slow' });
        if (ws.chat) endChat(ws);
        enqueue(ws);
        break;
      case 'leave':
        dequeue(ws);
        endChat(ws);
        send(ws, { t: 'left' });
        break;
      case 'msg': {
        if (!ws.chat) return;
        const text = String(m.text || '').replace(/\r/g, '').trim().slice(0, MAX_TEXT);
        if (!text) return;
        if (!rateOk(ws, 'msgTimes', 8, 10000)) return send(ws, { t: 'slow' });
        ws.chat.log.push({ s: short(ws.token), text, ts: Date.now() });
        if (ws.chat.log.length > LOG_KEEP) ws.chat.log.shift();
        send(partnerOf(ws), { t: 'msg', text });
        break;
      }
      case 'typing':
        if (ws.chat) send(partnerOf(ws), { t: 'typing', on: !!m.on });
        break;
      case 'report':
        handleReport(ws, m.reason);
        break;
      case 'block': {
        let target = null;
        if (ws.chat) target = partnerOf(ws).token;
        else if (ws.recent && Date.now() - ws.recent.at < REPORT_WINDOW_MS) target = ws.recent.partnerToken;
        if (!target) return;
        if (!blocks.has(ws.token)) blocks.set(ws.token, new Set());
        blocks.get(ws.token).add(target);
        if (ws.chat) endChat(ws);
        send(ws, { t: 'blocked' });
        break;
      }
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    ipCount.set(ws.ip, Math.max(0, (ipCount.get(ws.ip) || 1) - 1));
    dequeue(ws);
    endChat(ws);
  });
  ws.on('error', () => {});
});

setInterval(() => {
  for (const ws of clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  }
}, 30000);

setInterval(() => {
  const msg = JSON.stringify({ t: 'online', n: clients.size });
  for (const ws of clients) if (ws.token && ws.readyState === 1) ws.send(msg);
}, 5000);

if (require.main === module) {
  server.listen(PORT, () => console.log(`JU Strangers running on port ${PORT}`));
}
module.exports = { server, wss };
