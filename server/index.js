'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { get, run } = require('./db');
const { HttpError, hashPassword, now } = require('./lib');
const { authenticate } = require('./auth');
const router = require('./router');

require('./routes/auth');
const { runPmScheduler } = require('./routes/core');
require('./routes/workorders');
require('./routes/reports');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(__dirname, '..');
const MAX_BODY = 8 * 1024 * 1024;

// ---------- first run: create default admin ----------
if (!get("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) {
  run(`INSERT INTO users(name, username, password_hash, role, must_change_password, created_at) VALUES (?,?,?,?,1,?)`,
    'مدير النظام', 'admin', hashPassword('admin123'), 'admin', now());
  console.log('✔ تم إنشاء حساب المدير الافتراضي:  admin / admin123  (غيّر كلمة المرور بعد أول دخول)');
}

// ---------- static files ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
};
const STATIC_DIRS = { admin: 'admin', employee: 'employee', shared: 'shared', uploads: 'uploads' };

function serveStatic(req, res, pathname) {
  let rel;
  const seg = pathname.split('/')[1] || '';
  if (pathname === '/' || pathname === '/index.html') rel = 'public/index.html';
  else if (STATIC_DIRS[seg]) {
    const rest = pathname.slice(seg.length + 1);
    rel = path.join(STATIC_DIRS[seg], rest === '' || rest === '/' ? 'index.html' : rest);
    if (pathname === `/${seg}` ) { res.writeHead(301, { Location: `/${seg}/` }); return res.end(); }
  } else rel = path.join('public', pathname);

  const base = path.join(ROOT, rel.split(path.sep)[0]);
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('الصفحة غير موجودة'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': seg === 'uploads' ? 'private, max-age=86400' : 'no-cache'
    });
    fs.createReadStream(file).pipe(res);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.method === 'GET' || req.method === 'HEAD') return resolve({});
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'حجم البيانات كبير جداً')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'بيانات غير صالحة')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  if (res.headersSent) return;
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");

  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, pathname);
  }

  const route = router.match(req.method, pathname);
  if (!route) return sendJson(res, 404, { error: 'المسار غير موجود' });

  try {
    req.ip = (req.socket.remoteAddress || '').replace('::ffff:', '');
    req.query = Object.fromEntries(url.searchParams);
    req.params = route.params;
    req.body = await readBody(req);
    req.user = authenticate(req);
    let result;
    for (const h of route.handlers) result = await h(req, res);
    if (result === res) return;
    sendJson(res, 200, result ?? { ok: true });
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
    if (String(err.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'القيمة مستخدمة مسبقاً' });
    console.error(err);
    sendJson(res, 500, { error: 'حدث خطأ في الخادم' });
  }
});

server.listen(PORT, HOST, () => {
  const created = runPmScheduler();
  console.log('━'.repeat(56));
  console.log('  نظام إدارة الصيانة يعمل الآن');
  console.log(`  بوابة الإدارة   →  http://localhost:${PORT}/admin/`);
  console.log(`  بوابة الموظفين  →  http://localhost:${PORT}/employee/`);
  if (created) console.log(`  تم توليد ${created} أمر صيانة وقائية`);
  console.log('━'.repeat(56));
});

// Preventive maintenance scheduler: hourly
setInterval(() => {
  try { runPmScheduler(); } catch (e) { console.error('PM scheduler error', e); }
}, 60 * 60 * 1000);

module.exports = server;
