'use strict';
const fs = require('fs');
const path = require('path');
const r = require('../router');
const { db, all, get, run, tx, getSettings, setSetting, DATA_DIR } = require('../db');
const {
  fail, now, today, addDays, str, num, oneOf, date, hashPassword, audit, notify, notifyStaff
} = require('../lib');
const { needAuth, needStaff, needAdmin } = require('../auth');

// =====================================================================
// USERS / TEAM
// =====================================================================
const USER_COLS = `id, name, username, role, phone, email, specialty, department, hourly_rate, active, last_login, created_at`;

r.get('/api/users', needStaff, req => {
  const rows = all(`
    SELECT ${USER_COLS},
      (SELECT COUNT(*) FROM work_orders w WHERE w.assigned_to = u.id AND w.status IN ('assigned','in_progress','on_hold')) AS open_count,
      (SELECT COUNT(*) FROM work_orders w WHERE w.assigned_to = u.id AND w.status IN ('completed','closed')) AS done_count,
      (SELECT ROUND(AVG(rating),1) FROM work_orders w WHERE w.assigned_to = u.id AND rating IS NOT NULL) AS avg_rating
    FROM users u ORDER BY active DESC, role, name`);
  return req.query.role ? rows.filter(x => x.role === req.query.role) : rows;
});

function readUser(body, isNew) {
  const u = {
    name: str(body.name, { required: true, name: 'الاسم', max: 100 }),
    username: str(body.username, { required: true, name: 'اسم المستخدم', max: 50 }),
    role: oneOf(body.role, ['admin', 'supervisor', 'technician'], { name: 'الصلاحية', def: 'technician' }),
    phone: str(body.phone, { max: 30 }),
    email: str(body.email, { max: 120 }),
    specialty: str(body.specialty, { max: 100 }),
    department: str(body.department, { max: 100 }),
    hourly_rate: num(body.hourly_rate, { min: 0, max: 100000, name: 'أجر الساعة', def: 0 }),
    active: body.active === undefined ? 1 : body.active ? 1 : 0
  };
  if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(u.username)) fail(400, 'اسم المستخدم يجب أن يكون بالأحرف الإنجليزية والأرقام فقط (3 أحرف على الأقل)');
  if (isNew || body.password) {
    const pw = str(body.password, { required: isNew, name: 'كلمة المرور', max: 200 });
    if (pw && pw.length < 6) fail(400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
    u.password = pw;
  }
  return u;
}

r.post('/api/users', needAdmin, req => {
  const u = readUser(req.body, true);
  if (get('SELECT id FROM users WHERE username = ?', u.username)) fail(409, 'اسم المستخدم مستخدم مسبقاً');
  const res = run(`INSERT INTO users(name, username, password_hash, role, phone, email, specialty, department, hourly_rate, active, must_change_password, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
    u.name, u.username, hashPassword(u.password), u.role, u.phone, u.email, u.specialty, u.department, u.hourly_rate, u.active, now());
  audit(req, 'create', 'user', res.lastInsertRowid, { username: u.username, role: u.role });
  return { id: res.lastInsertRowid };
});

r.put('/api/users/:id', needAdmin, req => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM users WHERE id = ?', id);
  if (!existing) fail(404, 'المستخدم غير موجود');
  const u = readUser(req.body, false);
  if (get('SELECT id FROM users WHERE username = ? AND id != ?', u.username, id)) fail(409, 'اسم المستخدم مستخدم مسبقاً');
  if (id === req.user.id && (u.role !== 'admin' || !u.active)) fail(400, 'لا يمكنك إلغاء صلاحياتك أو إيقاف حسابك');
  run(`UPDATE users SET name=?, username=?, role=?, phone=?, email=?, specialty=?, department=?, hourly_rate=?, active=? WHERE id=?`,
    u.name, u.username, u.role, u.phone, u.email, u.specialty, u.department, u.hourly_rate, u.active, id);
  if (u.password) {
    run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', hashPassword(u.password), id);
    run('DELETE FROM sessions WHERE user_id = ?', id);
  }
  if (!u.active) run('DELETE FROM sessions WHERE user_id = ?', id);
  audit(req, 'update', 'user', id, { username: u.username, password_reset: !!u.password });
  return { ok: true };
});

r.delete('/api/users/:id', needAdmin, req => {
  const id = Number(req.params.id);
  if (id === req.user.id) fail(400, 'لا يمكنك حذف حسابك');
  const hasWork = get('SELECT COUNT(*) c FROM work_orders WHERE assigned_to = ? OR created_by = ? OR requested_by = ?', id, id, id).c;
  if (hasWork) {
    run('UPDATE users SET active = 0 WHERE id = ?', id);
    run('DELETE FROM sessions WHERE user_id = ?', id);
    audit(req, 'deactivate', 'user', id);
    return { ok: true, deactivated: true };
  }
  run('DELETE FROM users WHERE id = ?', id);
  audit(req, 'delete', 'user', id);
  return { ok: true };
});

// =====================================================================
// ASSETS
// =====================================================================
r.get('/api/assets', needAuth, req => {
  const q = req.query;
  const where = [];
  const p = [];
  if (q.status) { where.push('a.status = ?'); p.push(q.status); }
  if (q.category) { where.push('a.category = ?'); p.push(q.category); }
  if (q.q) { where.push('(a.name LIKE ? OR a.code LIKE ? OR a.location LIKE ? OR a.serial LIKE ?)'); p.push(...Array(4).fill(`%${q.q}%`)); }
  const rows = all(`
    SELECT a.*,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id = a.id AND w.status NOT IN ('completed','closed','cancelled')) AS open_wo,
      (SELECT COUNT(*) FROM work_orders w WHERE w.asset_id = a.id) AS total_wo,
      (SELECT COALESCE(SUM(labor_cost + parts_cost + external_cost),0) FROM work_orders w WHERE w.asset_id = a.id) AS maintenance_cost
    FROM assets a ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.code`, ...p);
  if (req.user.role === 'technician') return rows.map(a => ({ id: a.id, code: a.code, name: a.name, location: a.location, category: a.category, status: a.status }));
  return rows;
});

r.get('/api/assets/meta', needAuth, () => ({
  categories: all("SELECT DISTINCT category FROM assets WHERE category IS NOT NULL AND category != '' ORDER BY category").map(r => r.category),
  locations: all("SELECT DISTINCT location FROM assets WHERE location IS NOT NULL AND location != '' ORDER BY location").map(r => r.location)
}));

r.get('/api/assets/:id', needStaff, req => {
  const a = get('SELECT * FROM assets WHERE id = ?', Number(req.params.id));
  if (!a) fail(404, 'الأصل غير موجود');
  a.work_orders = all(`SELECT w.id, w.number, w.title, w.type, w.priority, w.status, w.created_at, w.completed_at,
      (w.labor_cost + w.parts_cost + w.external_cost) AS total_cost, u.name AS assignee_name
    FROM work_orders w LEFT JOIN users u ON u.id = w.assigned_to WHERE w.asset_id = ? ORDER BY w.id DESC`, a.id);
  a.pm_plans = all('SELECT id, title, frequency_days, next_due, active FROM pm_plans WHERE asset_id = ?', a.id);
  const done = a.work_orders.filter(w => ['corrective', 'emergency', 'request'].includes(w.type));
  a.stats = {
    total_cost: a.work_orders.reduce((s, w) => s + (w.total_cost || 0), 0),
    failures: done.length,
    mttr_hours: avgRepairHours(a.id)
  };
  return a;
});

function avgRepairHours(assetId) {
  const r = get(`SELECT AVG((julianday(completed_at) - julianday(created_at)) * 24) h FROM work_orders
    WHERE asset_id = ? AND completed_at IS NOT NULL AND type IN ('corrective','emergency','request')`, assetId);
  return r.h ? Math.round(r.h * 10) / 10 : null;
}

function readAsset(b) {
  return {
    code: str(b.code, { required: true, name: 'رمز الأصل', max: 50 }),
    name: str(b.name, { required: true, name: 'اسم الأصل', max: 150 }),
    category: str(b.category, { max: 100 }),
    location: str(b.location, { max: 150 }),
    brand: str(b.brand, { max: 100 }),
    model: str(b.model, { max: 100 }),
    serial: str(b.serial, { max: 100 }),
    purchase_date: date(b.purchase_date),
    purchase_cost: num(b.purchase_cost, { min: 0, def: 0, name: 'تكلفة الشراء' }),
    warranty_end: date(b.warranty_end),
    status: oneOf(b.status, ['operational', 'under_maintenance', 'out_of_service', 'retired'], { def: 'operational', name: 'الحالة' }),
    criticality: oneOf(b.criticality, ['low', 'medium', 'high'], { def: 'medium', name: 'الأهمية' }),
    notes: str(b.notes, { max: 2000 })
  };
}

r.post('/api/assets', needStaff, req => {
  const a = readAsset(req.body);
  if (get('SELECT id FROM assets WHERE code = ?', a.code)) fail(409, 'رمز الأصل مستخدم مسبقاً');
  const res = run(`INSERT INTO assets(code,name,category,location,brand,model,serial,purchase_date,purchase_cost,warranty_end,status,criticality,notes,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    a.code, a.name, a.category, a.location, a.brand, a.model, a.serial, a.purchase_date, a.purchase_cost, a.warranty_end, a.status, a.criticality, a.notes, now());
  audit(req, 'create', 'asset', res.lastInsertRowid, { code: a.code });
  return { id: res.lastInsertRowid };
});

r.put('/api/assets/:id', needStaff, req => {
  const id = Number(req.params.id);
  if (!get('SELECT id FROM assets WHERE id = ?', id)) fail(404, 'الأصل غير موجود');
  const a = readAsset(req.body);
  if (get('SELECT id FROM assets WHERE code = ? AND id != ?', a.code, id)) fail(409, 'رمز الأصل مستخدم مسبقاً');
  run(`UPDATE assets SET code=?,name=?,category=?,location=?,brand=?,model=?,serial=?,purchase_date=?,purchase_cost=?,warranty_end=?,status=?,criticality=?,notes=? WHERE id=?`,
    a.code, a.name, a.category, a.location, a.brand, a.model, a.serial, a.purchase_date, a.purchase_cost, a.warranty_end, a.status, a.criticality, a.notes, id);
  audit(req, 'update', 'asset', id, { code: a.code });
  return { ok: true };
});

r.delete('/api/assets/:id', needAdmin, req => {
  const id = Number(req.params.id);
  run('DELETE FROM assets WHERE id = ?', id);
  audit(req, 'delete', 'asset', id);
  return { ok: true };
});

// =====================================================================
// SPARE PARTS / INVENTORY
// =====================================================================
r.get('/api/parts', needAuth, req => {
  const q = req.query;
  const where = [];
  const p = [];
  if (q.low === '1') where.push('qty <= min_qty');
  if (q.q) { where.push('(name LIKE ? OR code LIKE ? OR category LIKE ?)'); p.push(...Array(3).fill(`%${q.q}%`)); }
  const rows = all(`SELECT * FROM parts ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY name`, ...p);
  if (req.user.role === 'technician') return rows.map(x => ({ id: x.id, code: x.code, name: x.name, unit: x.unit, qty: x.qty }));
  return rows;
});

r.get('/api/parts/:id/movements', needStaff, req => all(`
  SELECT m.*, u.name AS user_name, w.number AS wo_number FROM stock_movements m
  LEFT JOIN users u ON u.id = m.user_id LEFT JOIN work_orders w ON w.id = m.work_order_id
  WHERE m.part_id = ? ORDER BY m.id DESC LIMIT 200`, Number(req.params.id)));

function readPart(b) {
  return {
    code: str(b.code, { required: true, name: 'رمز القطعة', max: 50 }),
    name: str(b.name, { required: true, name: 'اسم القطعة', max: 150 }),
    category: str(b.category, { max: 100 }),
    unit: str(b.unit, { max: 30 }) || 'قطعة',
    min_qty: num(b.min_qty, { min: 0, def: 0, name: 'الحد الأدنى' }),
    unit_cost: num(b.unit_cost, { min: 0, def: 0, name: 'سعر الوحدة' }),
    location: str(b.location, { max: 100 }),
    supplier: str(b.supplier, { max: 150 })
  };
}

r.post('/api/parts', needStaff, req => {
  const p = readPart(req.body);
  const qty = num(req.body.qty, { min: 0, def: 0, name: 'الكمية' });
  if (get('SELECT id FROM parts WHERE code = ?', p.code)) fail(409, 'رمز القطعة مستخدم مسبقاً');
  const id = tx(() => {
    const res = run(`INSERT INTO parts(code,name,category,unit,qty,min_qty,unit_cost,location,supplier,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      p.code, p.name, p.category, p.unit, qty, p.min_qty, p.unit_cost, p.location, p.supplier, now());
    if (qty > 0) run('INSERT INTO stock_movements(part_id, qty_change, reason, user_id, created_at) VALUES (?,?,?,?,?)', res.lastInsertRowid, qty, 'رصيد افتتاحي', req.user.id, now());
    return res.lastInsertRowid;
  });
  audit(req, 'create', 'part', id, { code: p.code });
  return { id };
});

r.put('/api/parts/:id', needStaff, req => {
  const id = Number(req.params.id);
  if (!get('SELECT id FROM parts WHERE id = ?', id)) fail(404, 'القطعة غير موجودة');
  const p = readPart(req.body);
  if (get('SELECT id FROM parts WHERE code = ? AND id != ?', p.code, id)) fail(409, 'رمز القطعة مستخدم مسبقاً');
  run('UPDATE parts SET code=?,name=?,category=?,unit=?,min_qty=?,unit_cost=?,location=?,supplier=? WHERE id=?',
    p.code, p.name, p.category, p.unit, p.min_qty, p.unit_cost, p.location, p.supplier, id);
  audit(req, 'update', 'part', id, { code: p.code });
  return { ok: true };
});

r.post('/api/parts/:id/adjust', needStaff, req => {
  const id = Number(req.params.id);
  const part = get('SELECT * FROM parts WHERE id = ?', id);
  if (!part) fail(404, 'القطعة غير موجودة');
  const change = num(req.body.qty_change, { name: 'الكمية' });
  if (!change) fail(400, 'أدخل كمية صحيحة');
  const reason = str(req.body.reason, { max: 200 }) || (change > 0 ? 'توريد' : 'صرف يدوي');
  if (part.qty + change < 0) fail(400, 'الكمية المتوفرة لا تكفي');
  tx(() => {
    run('UPDATE parts SET qty = qty + ? WHERE id = ?', change, id);
    run('INSERT INTO stock_movements(part_id, qty_change, reason, user_id, created_at) VALUES (?,?,?,?,?)', id, change, reason, req.user.id, now());
  });
  audit(req, 'stock_adjust', 'part', id, { change, reason });
  return { ok: true };
});

r.delete('/api/parts/:id', needAdmin, req => {
  const id = Number(req.params.id);
  run('DELETE FROM parts WHERE id = ?', id);
  audit(req, 'delete', 'part', id);
  return { ok: true };
});

// =====================================================================
// PREVENTIVE MAINTENANCE PLANS
// =====================================================================
r.get('/api/pm', needStaff, () => all(`
  SELECT p.*, a.name AS asset_name, a.code AS asset_code, u.name AS assignee_name,
    (SELECT COUNT(*) FROM work_orders w WHERE w.pm_plan_id = p.id) AS generated_count
  FROM pm_plans p LEFT JOIN assets a ON a.id = p.asset_id LEFT JOIN users u ON u.id = p.assigned_to
  ORDER BY p.active DESC, p.next_due`).map(p => ({ ...p, checklist: safeJson(p.checklist) })));

function readPlan(b) {
  const checklist = Array.isArray(b.checklist) ? b.checklist.map(s => String(s).trim()).filter(Boolean).slice(0, 50) : [];
  return {
    title: str(b.title, { required: true, name: 'عنوان الخطة', max: 150 }),
    description: str(b.description, { max: 2000 }),
    asset_id: num(b.asset_id, { min: 1 }),
    frequency_days: num(b.frequency_days, { min: 1, max: 3650, name: 'التكرار' }) || fail(400, 'التكرار مطلوب'),
    next_due: date(b.next_due) || today(),
    lead_days: num(b.lead_days, { min: 0, max: 60, def: 3, name: 'أيام التنبيه المسبق' }),
    assigned_to: num(b.assigned_to, { min: 1 }),
    priority: oneOf(b.priority, ['low', 'medium', 'high', 'critical'], { def: 'medium' }),
    checklist: JSON.stringify(checklist),
    active: b.active === undefined ? 1 : b.active ? 1 : 0
  };
}

r.post('/api/pm', needStaff, req => {
  const p = readPlan(req.body);
  const res = run(`INSERT INTO pm_plans(title,description,asset_id,frequency_days,next_due,lead_days,assigned_to,priority,checklist,active,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`, p.title, p.description, p.asset_id, p.frequency_days, p.next_due, p.lead_days, p.assigned_to, p.priority, p.checklist, p.active, now());
  audit(req, 'create', 'pm_plan', res.lastInsertRowid, { title: p.title });
  runPmScheduler();
  return { id: res.lastInsertRowid };
});

r.put('/api/pm/:id', needStaff, req => {
  const id = Number(req.params.id);
  if (!get('SELECT id FROM pm_plans WHERE id = ?', id)) fail(404, 'الخطة غير موجودة');
  const p = readPlan(req.body);
  run(`UPDATE pm_plans SET title=?,description=?,asset_id=?,frequency_days=?,next_due=?,lead_days=?,assigned_to=?,priority=?,checklist=?,active=? WHERE id=?`,
    p.title, p.description, p.asset_id, p.frequency_days, p.next_due, p.lead_days, p.assigned_to, p.priority, p.checklist, p.active, id);
  audit(req, 'update', 'pm_plan', id, { title: p.title });
  runPmScheduler();
  return { ok: true };
});

r.delete('/api/pm/:id', needStaff, req => {
  const id = Number(req.params.id);
  run('DELETE FROM pm_plans WHERE id = ?', id);
  audit(req, 'delete', 'pm_plan', id);
  return { ok: true };
});

r.post('/api/pm/:id/generate', needStaff, req => {
  const plan = get('SELECT * FROM pm_plans WHERE id = ?', Number(req.params.id));
  if (!plan) fail(404, 'الخطة غير موجودة');
  const woId = generateFromPlan(plan, req.user.id, true);
  audit(req, 'generate', 'pm_plan', plan.id, { work_order_id: woId });
  return { id: woId };
});

function safeJson(s) { try { return JSON.parse(s || '[]'); } catch { return []; } }

function generateFromPlan(plan, userId, force = false) {
  const { nextWoNumber, systemComment } = require('../lib');
  const open = get("SELECT id FROM work_orders WHERE pm_plan_id = ? AND status NOT IN ('completed','closed','cancelled')", plan.id);
  if (open && !force) return null;
  return tx(() => {
    const checklist = safeJson(plan.checklist).map(text => ({ text, done: false }));
    const status = plan.assigned_to ? 'assigned' : 'new';
    const res = run(`INSERT INTO work_orders(number,title,description,asset_id,type,priority,status,assigned_to,created_by,pm_plan_id,due_date,checklist,created_at,updated_at)
      VALUES (?,?,?,?, 'preventive', ?,?,?,?,?,?,?,?,?)`,
      nextWoNumber(), plan.title, plan.description, plan.asset_id, plan.priority, status, plan.assigned_to, userId,
      plan.id, plan.next_due, JSON.stringify(checklist), now(), now());
    const woId = res.lastInsertRowid;
    systemComment(woId, userId, 'تم إنشاء أمر العمل تلقائياً من خطة الصيانة الوقائية');
    let next = plan.next_due;
    do { next = addDays(next, plan.frequency_days); } while (next <= today());
    run('UPDATE pm_plans SET next_due = ?, last_generated = ? WHERE id = ?', next, now(), plan.id);
    if (plan.assigned_to) notify(plan.assigned_to, 'مهمة صيانة وقائية جديدة', plan.title, `#/task/${woId}`);
    return woId;
  });
}

function runPmScheduler() {
  const plans = all('SELECT * FROM pm_plans WHERE active = 1');
  let created = 0;
  for (const p of plans) {
    if (addDays(today(), p.lead_days) >= p.next_due) {
      if (generateFromPlan(p, null)) created++;
    }
  }
  return created;
}

// =====================================================================
// NOTIFICATIONS
// =====================================================================
r.get('/api/notifications', needAuth, req => ({
  unread: get('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0', req.user.id).c,
  items: all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user.id)
}));
r.post('/api/notifications/read', needAuth, req => {
  if (req.body.id) run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', Number(req.body.id), req.user.id);
  else run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', req.user.id);
  return { ok: true };
});

// =====================================================================
// SETTINGS, AUDIT, BACKUP
// =====================================================================
r.get('/api/settings', needStaff, () => {
  const s = getSettings();
  for (const k of Object.keys(s)) if (k.startsWith('wo_seq_')) delete s[k];
  return s;
});

r.put('/api/settings', needAdmin, req => {
  const b = req.body;
  const allowed = {
    company_name: v => str(v, { required: true, name: 'اسم الشركة', max: 120 }),
    company_subtitle: v => str(v, { max: 150 }) || '',
    currency: v => str(v, { max: 10 }) || 'ر.س',
    default_hourly_rate: v => num(v, { min: 0, def: 0 }),
    sla_critical: v => num(v, { min: 0, max: 365, def: 1 }),
    sla_high: v => num(v, { min: 0, max: 365, def: 2 }),
    sla_medium: v => num(v, { min: 0, max: 365, def: 5 }),
    sla_low: v => num(v, { min: 0, max: 365, def: 10 }),
    logo: v => {
      if (!v) return '';
      if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(v)) fail(400, 'صيغة الشعار غير مدعومة');
      if (v.length > 400000) fail(400, 'حجم الشعار كبير، الحد الأقصى 300 كيلوبايت');
      return v;
    }
  };
  for (const [k, fn] of Object.entries(allowed)) if (k in b) setSetting(k, fn(b[k]));
  audit(req, 'update', 'settings', null);
  return { ok: true };
});

r.get('/api/audit', needAdmin, req => {
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  return all('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', limit);
});

r.get('/api/backup', needAdmin, (req, res) => {
  const file = path.join(DATA_DIR, `backup-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const buf = fs.readFileSync(file);
  fs.unlinkSync(file);
  audit(req, 'backup', 'system', null);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="maintenance-backup-${today()}.db"`
  });
  res.end(buf);
  return res;
});

module.exports = { runPmScheduler, safeJson, notifyStaff };
