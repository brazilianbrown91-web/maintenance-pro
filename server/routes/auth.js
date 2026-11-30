'use strict';
const r = require('../router');
const { get, run, getSettings } = require('../db');
const { fail, now, str, hashPassword, verifyPassword, sha256, randomToken, audit } = require('../lib');
const { needAuth, STAFF_ROLES } = require('../auth');

// Simple brute-force protection: 5 failed attempts per IP+username → 15 min lock
const attempts = new Map();
const LOCK_MS = 15 * 60 * 1000;
function checkLock(key) {
  const a = attempts.get(key);
  if (a && a.until && a.until > Date.now()) {
    const mins = Math.ceil((a.until - Date.now()) / 60000);
    fail(429, `تم إيقاف المحاولة مؤقتاً، حاول بعد ${mins} دقيقة`);
  }
}
function registerFail(key) {
  const a = attempts.get(key) || { count: 0 };
  a.count += 1;
  if (a.count >= 5) { a.until = Date.now() + LOCK_MS; a.count = 0; }
  attempts.set(key, a);
}

// Public branding info for login screens
r.get('/api/public/branding', () => {
  const s = getSettings();
  return { company_name: s.company_name, company_subtitle: s.company_subtitle, logo: s.logo };
});

r.post('/api/auth/login', req => {
  const username = str(req.body.username, { required: true, name: 'اسم المستخدم', max: 60 });
  const password = str(req.body.password, { required: true, name: 'كلمة المرور', max: 200 });
  const portal = req.body.portal === 'employee' ? 'employee' : 'admin';
  const key = `${req.ip}|${username.toLowerCase()}`;
  checkLock(key);

  const user = get('SELECT * FROM users WHERE username = ?', username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    registerFail(key);
    fail(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  if (!user.active) fail(403, 'الحساب موقوف، تواصل مع الإدارة');
  const allowed = portal === 'admin' ? STAFF_ROLES.includes(user.role) : user.role === 'technician';
  if (!allowed) {
    fail(403, portal === 'admin' ? 'هذا الحساب خاص ببوابة الموظفين' : 'هذا الحساب خاص ببوابة الإدارة');
  }
  attempts.delete(key);

  const token = randomToken();
  const days = portal === 'admin' ? 1 : 30;
  const expires = new Date(Date.now() + days * 86400000).toISOString();
  run('INSERT INTO sessions(token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?,?,?,?,?,?)',
    sha256(token), user.id, now(), expires, req.ip, String(req.headers['user-agent'] || '').slice(0, 200));
  run('UPDATE users SET last_login = ? WHERE id = ?', now(), user.id);
  run('DELETE FROM sessions WHERE expires_at < ?', now());
  req.user = user;
  audit(req, 'login', 'user', user.id, { portal });

  return {
    token,
    user: { id: user.id, name: user.name, username: user.username, role: user.role, must_change_password: !!user.must_change_password }
  };
});

r.post('/api/auth/logout', needAuth, req => {
  run('DELETE FROM sessions WHERE token_hash = ?', req.user.token_hash);
  return { ok: true };
});

r.get('/api/auth/me', needAuth, req => {
  const { token_hash, expires_at, active, ...u } = req.user;
  return { user: { ...u, must_change_password: !!u.must_change_password }, settings: publicSettings() };
});

r.post('/api/auth/password', needAuth, req => {
  const current = str(req.body.current, { required: true, name: 'كلمة المرور الحالية' });
  const next = str(req.body.next, { required: true, name: 'كلمة المرور الجديدة', max: 200 });
  if (next.length < 8) fail(400, 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
  const u = get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!verifyPassword(current, u.password_hash)) fail(400, 'كلمة المرور الحالية غير صحيحة');
  run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(next), req.user.id);
  run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', req.user.id, req.user.token_hash);
  audit(req, 'change_password', 'user', req.user.id);
  return { ok: true };
});

function publicSettings() {
  const s = getSettings();
  return {
    company_name: s.company_name, company_subtitle: s.company_subtitle, currency: s.currency, logo: s.logo
  };
}

module.exports = { publicSettings };
