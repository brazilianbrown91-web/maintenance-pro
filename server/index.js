'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { URL } = require('url');

const { db, get, run, UPLOAD_DIR, DATA_DIR } = require('./db');
const { HttpError, hashPassword, now } = require('./lib');
const { authenticate } = require('./auth');
const router = require('./router');

require('./routes/auth');
const { runPmScheduler } = require('./routes/core');
require('./routes/workorders');
require('./routes/reports');

// Port: --port=8080 on the command line, or the PORT environment variable, default 3000
const argPort = (process.argv.find(a => a.startsWith('--port=')) || '').split('=')[1];
const PORT = Number(argPort) || Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(__dirname, '..');
const MAX_BODY = 8 * 1024 * 1024;

// ---------- optional: load demo data on an empty database (SEED_DEMO=1) ----------
if (process.env.SEED_DEMO === '1' && get('SELECT COUNT(*) c FROM assets').c === 0) {
  require('./seed-demo');
}

// ---------- first run: create default admin ----------
// On a public server set ADMIN_PASSWORD so the default password is never exposed.
if (!get("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) {
  const pw = process.env.ADMIN_PASSWORD || 'admin123';
  run(`INSERT INTO users(name, username, password_hash, role, must_change_password, created_at) VALUES (?,?,?,?,?,?)`,
    'مدير النظام', 'admin', hashPassword(pw), 'admin', process.env.ADMIN_PASSWORD ? 0 : 1, now());
  console.log(process.env.ADMIN_PASSWORD
    ? '✔ تم إنشاء حساب المدير: admin (كلمة المرور من ADMIN_PASSWORD)'
    : '✔ تم إنشاء حساب المدير الافتراضي:  admin / admin123  (غيّر كلمة المرور بعد أول دخول)');
}

// Behind a hosting proxy (Railway/Render/Nginx) read the real client IP from X-Forwarded-For
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || !!process.env.RAILWAY_ENVIRONMENT;

// ---------- static files ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json'
};
const STATIC_DIRS = { admin: 'admin', employee: 'employee', shared: 'shared' };

function serveStatic(req, res, pathname) {
  let base, file;
  const seg = pathname.split('/')[1] || '';
  if (seg === 'uploads') {
    // uploaded photos live in UPLOAD_DIR (may be on a persistent volume)
    base = UPLOAD_DIR;
    file = path.normalize(path.join(UPLOAD_DIR, pathname.slice('/uploads'.length)));
  } else {
    let rel;
    if (pathname === '/' || pathname === '/index.html') rel = path.join('public', 'index.html');
    else if (STATIC_DIRS[seg]) {
      const rest = pathname.slice(seg.length + 1);
      rel = path.join(STATIC_DIRS[seg], rest === '' || rest === '/' ? 'index.html' : rest);
      if (pathname === `/${seg}`) { res.writeHead(301, { Location: `/${seg}/` }); return res.end(); }
    } else rel = path.join('public', pathname);
    base = path.join(ROOT, rel.split(path.sep)[0]);
    file = path.normalize(path.join(ROOT, rel));
  }
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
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
    const fwd = TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
    req.ip = (fwd || req.socket.remoteAddress || '').replace('::ffff:', '');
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

// Addresses other devices on the company network can use (phones, other PCs)
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

// ---------- automatic daily backup: DATA_DIR/backups, keeps the last BACKUP_KEEP days ----------
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_KEEP = Number(process.env.BACKUP_KEEP) || 14;
function dailyBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const file = path.join(BACKUP_DIR, `backup-${new Date().toISOString().slice(0, 10)}.db`);
    if (fs.existsSync(file)) return;
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    const old = fs.readdirSync(BACKUP_DIR).filter(f => /^backup-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0, -BACKUP_KEEP);
    for (const f of old) fs.unlinkSync(path.join(BACKUP_DIR, f));
    console.log(`✔ نسخة احتياطية يومية: ${file}`);
  } catch (e) { console.error('Backup error', e.message); }
}

server.on('error', err => {
  if (err.code === 'EADDRINUSE') console.error(`✖ المنفذ ${PORT} مستخدم — النظام يعمل مسبقاً، أو شغّله على منفذ آخر:  --port=8080`);
  else console.error(err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const created = runPmScheduler();
  dailyBackup();
  const ips = HOST === '0.0.0.0' ? lanAddresses() : [];
  console.log('━'.repeat(60));
  console.log('  نظام إدارة الصيانة يعمل الآن');
  console.log(`  بوابة الإدارة   →  http://localhost:${PORT}/admin/`);
  console.log(`  بوابة الموظفين  →  http://localhost:${PORT}/employee/`);
  if (ips.length) {
    console.log('  من الجوالات والأجهزة الأخرى في الشبكة:');
    for (const ip of ips) console.log(`     http://${ip}:${PORT}/employee/`);
  }
  if (created) console.log(`  تم توليد ${created} أمر صيانة وقائية`);
  console.log('  لإيقاف النظام: Ctrl+C');
  console.log('━'.repeat(60));
});

// Hourly: preventive-maintenance scheduler + daily backup check
setInterval(() => {
  try { runPmScheduler(); } catch (e) { console.error('PM scheduler error', e); }
  dailyBackup();
}, 60 * 60 * 1000);

module.exports = server;
