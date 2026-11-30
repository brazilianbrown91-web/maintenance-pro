'use strict';
const crypto = require('crypto');
const { all, get, run, getSetting, setSetting } = require('./db');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => { throw new HttpError(status, message); };

const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (dateStr, days) => {
  const d = new Date((dateStr || today()) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
};

// ---------- validation helpers ----------
function str(v, { max = 500, required = false, name = 'الحقل' } = {}) {
  if (v === undefined || v === null || String(v).trim() === '') {
    if (required) fail(400, `${name} مطلوب`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) fail(400, `${name} طويل جداً`);
  return s;
}
function num(v, { min = -Infinity, max = Infinity, name = 'الرقم', def = null } = {}) {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) fail(400, `${name} غير صالح`);
  return n;
}
function oneOf(v, list, { name = 'القيمة', def = null } = {}) {
  if (v === undefined || v === null || v === '') return def;
  if (!list.includes(v)) fail(400, `${name} غير صالح`);
  return v;
}
function date(v, { name = 'التاريخ' } = {}) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) fail(400, `${name} غير صالح`);
  return String(v);
}

// ---------- passwords & tokens ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const calc = crypto.scryptSync(String(pw), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === calc.length && crypto.timingSafeEqual(calc, expected);
}
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('hex');

// ---------- audit & notifications ----------
function audit(req, action, entity, entityId, details) {
  run(
    'INSERT INTO audit_log(user_id, user_name, action, entity, entity_id, details, ip, created_at) VALUES (?,?,?,?,?,?,?,?)',
    req?.user?.id, req?.user?.name || 'النظام', action, entity, entityId,
    details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
    req?.ip, now()
  );
}

function notify(userIds, title, body, link) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
  for (const id of ids) {
    run('INSERT INTO notifications(user_id, title, body, link, created_at) VALUES (?,?,?,?,?)', id, title, body || null, link || null, now());
  }
}
function notifyStaff(title, body, link, exceptId) {
  const ids = all("SELECT id FROM users WHERE active = 1 AND role IN ('admin','supervisor')").map(r => r.id).filter(id => id !== exceptId);
  notify(ids, title, body, link);
}

// ---------- work order helpers ----------
function nextWoNumber() {
  const y = new Date().getFullYear();
  const key = `wo_seq_${y}`;
  const cur = Number(getSetting(key) || 0) + 1;
  setSetting(key, cur);
  return `WO-${y}-${String(cur).padStart(4, '0')}`;
}

function slaDueDate(priority) {
  const days = Number(getSetting(`sla_${priority}`) || 5);
  return addDays(today(), days);
}

function recalcCosts(woId) {
  const wo = get('SELECT assigned_to FROM work_orders WHERE id = ?', woId);
  const logs = all('SELECT started_at, ended_at FROM wo_time_logs WHERE work_order_id = ? AND ended_at IS NOT NULL', woId);
  const ms = logs.reduce((s, l) => s + Math.max(0, new Date(l.ended_at) - new Date(l.started_at)), 0);
  const hours = Math.round((ms / 3600000) * 100) / 100;
  let rate = Number(getSetting('default_hourly_rate') || 0);
  if (wo?.assigned_to) {
    const u = get('SELECT hourly_rate FROM users WHERE id = ?', wo.assigned_to);
    if (u && Number(u.hourly_rate) > 0) rate = Number(u.hourly_rate);
  }
  const parts = get('SELECT COALESCE(SUM(qty * unit_cost), 0) AS c FROM wo_parts WHERE work_order_id = ?', woId).c;
  run('UPDATE work_orders SET labor_hours = ?, labor_cost = ?, parts_cost = ?, updated_at = ? WHERE id = ?',
    hours, Math.round(hours * rate * 100) / 100, Math.round(parts * 100) / 100, now(), woId);
}

function closeOpenTimeLogs(woId) {
  run('UPDATE wo_time_logs SET ended_at = ? WHERE work_order_id = ? AND ended_at IS NULL', now(), woId);
}

function systemComment(woId, userId, body) {
  run('INSERT INTO wo_comments(work_order_id, user_id, body, system, created_at) VALUES (?,?,?,1,?)', woId, userId, body, now());
}

function syncAssetStatus(assetId) {
  if (!assetId) return;
  const asset = get('SELECT status FROM assets WHERE id = ?', assetId);
  if (!asset || asset.status === 'retired' || asset.status === 'out_of_service') return;
  const active = get(
    "SELECT COUNT(*) c FROM work_orders WHERE asset_id = ? AND status = 'in_progress' AND type IN ('corrective','emergency','request')",
    assetId
  ).c;
  const next = active > 0 ? 'under_maintenance' : 'operational';
  if (asset.status !== next) run('UPDATE assets SET status = ? WHERE id = ?', next, assetId);
}

module.exports = {
  HttpError, fail, now, today, addDays, str, num, oneOf, date,
  hashPassword, verifyPassword, sha256, randomToken,
  audit, notify, notifyStaff, nextWoNumber, slaDueDate, recalcCosts,
  closeOpenTimeLogs, systemComment, syncAssetStatus
};
