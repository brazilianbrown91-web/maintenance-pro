'use strict';
const { get, run } = require('./db');
const { fail, sha256, now } = require('./lib');

const STAFF_ROLES = ['admin', 'supervisor'];

function authenticate(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const token = h.slice(7).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const s = get(
    `SELECT u.id, u.name, u.username, u.role, u.phone, u.email, u.specialty, u.department,
            u.must_change_password, u.active, s.expires_at, s.token_hash
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`, sha256(token));
  if (!s) return null;
  if (s.expires_at < now() || !s.active) {
    run('DELETE FROM sessions WHERE token_hash = ?', s.token_hash);
    return null;
  }
  return s;
}

const needAuth = req => { if (!req.user) fail(401, 'يجب تسجيل الدخول'); };
const needStaff = req => { needAuth(req); if (!STAFF_ROLES.includes(req.user.role)) fail(403, 'غير مصرح لك'); };
const needAdmin = req => { needAuth(req); if (req.user.role !== 'admin') fail(403, 'هذه العملية لمدير النظام فقط'); };
const needTech = req => { needAuth(req); if (req.user.role !== 'technician') fail(403, 'هذه الواجهة للموظفين فقط'); };

const isStaff = u => u && STAFF_ROLES.includes(u.role);

module.exports = { authenticate, needAuth, needStaff, needAdmin, needTech, isStaff, STAFF_ROLES };
