'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const r = require('../router');
const { all, get, run, tx } = require('../db');
const {
  fail, now, today, str, num, oneOf, date, audit, notify, notifyStaff, nextWoNumber, slaDueDate,
  recalcCosts, closeOpenTimeLogs, systemComment, syncAssetStatus
} = require('../lib');
const { needAuth, needStaff, needTech, isStaff } = require('../auth');
const { safeJson } = require('./core');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const OPEN = "('new','assigned','in_progress','on_hold')";
const TYPES = ['corrective', 'preventive', 'emergency', 'inspection', 'request'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const STATUSES = ['new', 'assigned', 'in_progress', 'on_hold', 'completed', 'closed', 'cancelled'];
const STATUS_AR = {
  new: 'جديد', assigned: 'مُسند', in_progress: 'قيد التنفيذ', on_hold: 'معلّق',
  completed: 'مكتمل', closed: 'مغلق', cancelled: 'ملغي'
};

const LIST_SQL = `
  SELECT w.*, a.name AS asset_name, a.code AS asset_code, a.location AS asset_location,
    u.name AS assignee_name, rb.name AS requester_name,
    (w.labor_cost + w.parts_cost + w.external_cost) AS total_cost,
    CASE WHEN w.due_date < date('now') AND w.status IN ${OPEN} THEN 1 ELSE 0 END AS overdue
  FROM work_orders w
  LEFT JOIN assets a ON a.id = w.asset_id
  LEFT JOIN users u ON u.id = w.assigned_to
  LEFT JOIN users rb ON rb.id = w.requested_by`;

function loadWo(id, user) {
  const wo = get(`${LIST_SQL} WHERE w.id = ?`, Number(id));
  if (!wo) fail(404, 'أمر العمل غير موجود');
  if (!isStaff(user) && wo.assigned_to !== user.id && wo.requested_by !== user.id) fail(403, 'غير مصرح لك بالوصول لهذا الأمر');
  wo.checklist = safeJson(wo.checklist);
  return wo;
}

// ---------- list ----------
r.get('/api/work-orders', needStaff, req => {
  const q = req.query;
  const where = [];
  const p = [];
  if (q.status === 'open') where.push(`w.status IN ${OPEN}`);
  else if (q.status) { where.push('w.status = ?'); p.push(q.status); }
  if (q.priority) { where.push('w.priority = ?'); p.push(q.priority); }
  if (q.type) { where.push('w.type = ?'); p.push(q.type); }
  if (q.assigned_to) { where.push('w.assigned_to = ?'); p.push(Number(q.assigned_to)); }
  if (q.asset_id) { where.push('w.asset_id = ?'); p.push(Number(q.asset_id)); }
  if (q.overdue === '1') where.push(`w.due_date < date('now') AND w.status IN ${OPEN}`);
  if (q.unassigned === '1') where.push('w.assigned_to IS NULL');
  if (q.from) { where.push('date(w.created_at) >= ?'); p.push(q.from); }
  if (q.to) { where.push('date(w.created_at) <= ?'); p.push(q.to); }
  if (q.q) { where.push('(w.number LIKE ? OR w.title LIKE ? OR a.name LIKE ? OR a.code LIKE ?)'); p.push(...Array(4).fill(`%${q.q}%`)); }
  return all(`${LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY CASE w.status WHEN 'new' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'assigned' THEN 2 WHEN 'on_hold' THEN 3 ELSE 4 END,
    CASE w.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, w.id DESC
    LIMIT 1000`, ...p);
});

// ---------- detail ----------
r.get('/api/work-orders/:id', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  wo.comments = all(`SELECT c.*, u.name AS user_name, u.role AS user_role FROM wo_comments c
    LEFT JOIN users u ON u.id = c.user_id WHERE c.work_order_id = ? ORDER BY c.id`, wo.id);
  wo.photos = all(`SELECT p.id, p.file, p.stage, p.created_at, u.name AS user_name FROM wo_photos p
    LEFT JOIN users u ON u.id = p.user_id WHERE p.work_order_id = ? ORDER BY p.id`, wo.id);
  wo.parts = all(`SELECT wp.*, p.name AS part_name, p.code AS part_code, p.unit FROM wo_parts wp
    LEFT JOIN parts p ON p.id = wp.part_id WHERE wp.work_order_id = ? ORDER BY wp.id`, wo.id);
  wo.time_logs = all(`SELECT t.*, u.name AS user_name FROM wo_time_logs t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.work_order_id = ? ORDER BY t.id`, wo.id);
  wo.timer_running = wo.time_logs.some(t => !t.ended_at);
  return wo;
});

// ---------- create (staff) ----------
r.post('/api/work-orders', needStaff, req => {
  const b = req.body;
  const priority = oneOf(b.priority, PRIORITIES, { def: 'medium', name: 'الأولوية' });
  const assigned = num(b.assigned_to, { min: 1 });
  if (assigned && !get("SELECT id FROM users WHERE id = ? AND active = 1", assigned)) fail(400, 'الفني المحدد غير موجود');
  const checklist = Array.isArray(b.checklist) ? b.checklist.map(s => String(s).trim()).filter(Boolean).slice(0, 50).map(text => ({ text, done: false })) : [];
  const id = tx(() => {
    const res = run(`INSERT INTO work_orders(number,title,description,asset_id,type,priority,status,assigned_to,created_by,due_date,external_cost,checklist,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      nextWoNumber(),
      str(b.title, { required: true, name: 'عنوان أمر العمل', max: 200 }),
      str(b.description, { max: 4000 }),
      num(b.asset_id, { min: 1 }),
      oneOf(b.type, TYPES, { def: 'corrective', name: 'النوع' }),
      priority,
      assigned ? 'assigned' : 'new',
      assigned, req.user.id,
      date(b.due_date) || slaDueDate(priority),
      num(b.external_cost, { min: 0, def: 0 }),
      JSON.stringify(checklist), now(), now());
    systemComment(res.lastInsertRowid, req.user.id, 'تم إنشاء أمر العمل');
    return res.lastInsertRowid;
  });
  if (assigned) notify(assigned, 'تم إسناد مهمة جديدة لك', b.title, `#/task/${id}`);
  audit(req, 'create', 'work_order', id, { title: b.title });
  return { id };
});

// ---------- update (staff) ----------
r.put('/api/work-orders/:id', needStaff, req => {
  const wo = loadWo(req.params.id, req.user);
  const b = req.body;
  const priority = oneOf(b.priority, PRIORITIES, { def: wo.priority });
  const assigned = b.assigned_to === undefined ? wo.assigned_to : num(b.assigned_to, { min: 1 });
  let status = oneOf(b.status, STATUSES, { def: wo.status });
  if (status === 'new' && assigned) status = 'assigned';
  if (status === 'assigned' && !assigned) status = 'new';
  let checklist = wo.checklist;
  if (Array.isArray(b.checklist)) {
    checklist = b.checklist.map(it => typeof it === 'string' ? { text: it, done: false } : { text: String(it.text || '').slice(0, 300), done: !!it.done }).filter(i => i.text);
  }
  const rating = b.rating === undefined ? wo.rating : num(b.rating, { min: 1, max: 5 });

  tx(() => {
    run(`UPDATE work_orders SET title=?, description=?, asset_id=?, type=?, priority=?, status=?, assigned_to=?, due_date=?,
           external_cost=?, checklist=?, rating=?, resolution=?, updated_at=? WHERE id=?`,
      str(b.title ?? wo.title, { required: true, name: 'العنوان', max: 200 }),
      b.description === undefined ? wo.description : str(b.description, { max: 4000 }),
      b.asset_id === undefined ? wo.asset_id : num(b.asset_id, { min: 1 }),
      oneOf(b.type, TYPES, { def: wo.type }),
      priority, status, assigned,
      b.due_date === undefined ? wo.due_date : date(b.due_date),
      b.external_cost === undefined ? wo.external_cost : num(b.external_cost, { min: 0, def: 0 }),
      JSON.stringify(checklist), rating,
      b.resolution === undefined ? wo.resolution : str(b.resolution, { max: 4000 }),
      now(), wo.id);

    if (status !== wo.status) {
      if (['completed', 'closed', 'cancelled', 'on_hold'].includes(status)) closeOpenTimeLogs(wo.id);
      if (status === 'completed' && !wo.completed_at) run('UPDATE work_orders SET completed_at = ? WHERE id = ?', now(), wo.id);
      if (status === 'closed') run('UPDATE work_orders SET closed_at = ?, completed_at = COALESCE(completed_at, ?) WHERE id = ?', now(), now(), wo.id);
      if (['new', 'assigned', 'in_progress'].includes(status)) run('UPDATE work_orders SET completed_at = NULL, closed_at = NULL WHERE id = ?', wo.id);
      systemComment(wo.id, req.user.id, `تغيرت الحالة من "${STATUS_AR[wo.status]}" إلى "${STATUS_AR[status]}"`);
    }
    if (assigned !== wo.assigned_to) {
      const u = assigned ? get('SELECT name FROM users WHERE id = ?', assigned) : null;
      systemComment(wo.id, req.user.id, u ? `تم إسناد الأمر إلى ${u.name}` : 'تم إلغاء الإسناد');
    }
    recalcCosts(wo.id);
    syncAssetStatus(wo.asset_id);
  });

  if (assigned && assigned !== wo.assigned_to) notify(assigned, 'تم إسناد مهمة جديدة لك', `${wo.number} - ${b.title || wo.title}`, `#/task/${wo.id}`);
  if (status !== wo.status && wo.assigned_to && wo.assigned_to === assigned && ['cancelled', 'closed'].includes(status)) {
    notify(wo.assigned_to, `تم ${status === 'closed' ? 'اعتماد وإغلاق' : 'إلغاء'} المهمة`, wo.number, `#/task/${wo.id}`);
  }
  if (wo.requested_by && status !== wo.status && ['completed', 'closed'].includes(status)) {
    notify(wo.requested_by, 'تم إنجاز البلاغ الذي رفعته', `${wo.number} - ${wo.title}`, `#/task/${wo.id}`);
  }
  audit(req, 'update', 'work_order', wo.id, { status, assigned_to: assigned });
  return { ok: true };
});

r.delete('/api/work-orders/:id', needStaff, req => {
  if (req.user.role !== 'admin') fail(403, 'الحذف لمدير النظام فقط');
  const wo = loadWo(req.params.id, req.user);
  const photos = all('SELECT file FROM wo_photos WHERE work_order_id = ?', wo.id);
  tx(() => {
    // return consumed parts to stock
    for (const p of all('SELECT part_id, qty FROM wo_parts WHERE work_order_id = ? AND part_id IS NOT NULL', wo.id)) {
      run('UPDATE parts SET qty = qty + ? WHERE id = ?', p.qty, p.part_id);
      run('INSERT INTO stock_movements(part_id, qty_change, reason, user_id, created_at) VALUES (?,?,?,?,?)', p.part_id, p.qty, `إرجاع - حذف ${wo.number}`, req.user.id, now());
    }
    run('DELETE FROM work_orders WHERE id = ?', wo.id);
  });
  for (const ph of photos) fs.rm(path.join(UPLOAD_DIR, ph.file), () => {});
  syncAssetStatus(wo.asset_id);
  audit(req, 'delete', 'work_order', wo.id, { number: wo.number });
  return { ok: true };
});

// ---------- technician actions ----------
r.post('/api/work-orders/:id/action', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  const action = oneOf(req.body.action, ['start', 'pause', 'complete'], { name: 'الإجراء' });
  if (!action) fail(400, 'الإجراء مطلوب');
  if (!isStaff(req.user) && wo.assigned_to !== req.user.id) fail(403, 'هذه المهمة ليست مسندة إليك');
  const uid = req.user.id;

  tx(() => {
    if (action === 'start') {
      if (!['new', 'assigned', 'on_hold', 'in_progress'].includes(wo.status)) fail(400, 'لا يمكن بدء هذه المهمة في حالتها الحالية');
      if (get('SELECT id FROM wo_time_logs WHERE work_order_id = ? AND ended_at IS NULL', wo.id)) fail(400, 'المؤقت يعمل بالفعل');
      run("UPDATE work_orders SET status = 'in_progress', hold_reason = NULL, started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?", now(), now(), wo.id);
      run('INSERT INTO wo_time_logs(work_order_id, user_id, started_at) VALUES (?,?,?)', wo.id, uid, now());
      systemComment(wo.id, uid, wo.status === 'on_hold' ? 'تم استئناف العمل' : 'بدأ العمل على المهمة');
    }
    if (action === 'pause') {
      if (wo.status !== 'in_progress') fail(400, 'المهمة ليست قيد التنفيذ');
      const reason = str(req.body.reason, { max: 500 }) || 'بدون سبب';
      closeOpenTimeLogs(wo.id);
      run("UPDATE work_orders SET status = 'on_hold', hold_reason = ?, updated_at = ? WHERE id = ?", reason, now(), wo.id);
      systemComment(wo.id, uid, `تم تعليق العمل: ${reason}`);
    }
    if (action === 'complete') {
      if (!['in_progress', 'on_hold'].includes(wo.status)) fail(400, 'يجب بدء المهمة أولاً قبل إنهائها');
      const resolution = str(req.body.resolution, { required: true, name: 'وصف العمل المنجز', max: 4000 });
      const pending = wo.checklist.filter(c => !c.done).length;
      if (pending && !req.body.force) fail(400, `يوجد ${pending} بند غير مكتمل في قائمة الفحص`);
      closeOpenTimeLogs(wo.id);
      run("UPDATE work_orders SET status = 'completed', resolution = ?, completed_at = ?, updated_at = ? WHERE id = ?", resolution, now(), now(), wo.id);
      systemComment(wo.id, uid, 'تم إنجاز المهمة وبانتظار اعتماد الإدارة');
    }
    recalcCosts(wo.id);
    syncAssetStatus(wo.asset_id);
  });

  if (action === 'complete') notifyStaff('تم إنجاز أمر عمل', `${wo.number} - ${wo.title} (بواسطة ${req.user.name})`, `#/work-orders/${wo.id}`);
  if (action === 'pause') notifyStaff('تم تعليق أمر عمل', `${wo.number} - ${wo.title}`, `#/work-orders/${wo.id}`);
  audit(req, action, 'work_order', wo.id);
  return { ok: true };
});

r.post('/api/work-orders/:id/checklist', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  if (!isStaff(req.user) && wo.assigned_to !== req.user.id) fail(403, 'غير مصرح');
  if (['closed', 'cancelled'].includes(wo.status)) fail(400, 'أمر العمل مغلق');
  const i = num(req.body.index, { min: 0, max: wo.checklist.length - 1, name: 'البند' });
  if (i === null) fail(400, 'البند مطلوب');
  wo.checklist[i].done = !!req.body.done;
  run('UPDATE work_orders SET checklist = ?, updated_at = ? WHERE id = ?', JSON.stringify(wo.checklist), now(), wo.id);
  return { checklist: wo.checklist };
});

r.post('/api/work-orders/:id/comments', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  const body = str(req.body.body, { required: true, name: 'التعليق', max: 2000 });
  run('INSERT INTO wo_comments(work_order_id, user_id, body, created_at) VALUES (?,?,?,?)', wo.id, req.user.id, body, now());
  if (isStaff(req.user)) {
    notify([wo.assigned_to, wo.requested_by].filter(id => id && id !== req.user.id), `تعليق جديد على ${wo.number}`, body.slice(0, 120), `#/task/${wo.id}`);
  } else {
    notifyStaff(`تعليق من ${req.user.name}`, `${wo.number}: ${body.slice(0, 120)}`, `#/work-orders/${wo.id}`);
  }
  return { ok: true };
});

r.post('/api/work-orders/:id/parts', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  if (!isStaff(req.user) && wo.assigned_to !== req.user.id) fail(403, 'غير مصرح');
  if (['closed', 'cancelled'].includes(wo.status)) fail(400, 'أمر العمل مغلق');
  const partId = num(req.body.part_id, { min: 1, name: 'القطعة' });
  const qty = num(req.body.qty, { min: 0.01, max: 100000, name: 'الكمية' });
  if (!partId || !qty) fail(400, 'اختر القطعة والكمية');
  let lowStock = null;
  tx(() => {
    const part = get('SELECT * FROM parts WHERE id = ?', partId);
    if (!part) fail(404, 'القطعة غير موجودة');
    if (part.qty < qty) fail(400, `الكمية المتوفرة من "${part.name}" هي ${part.qty} فقط`);
    run('UPDATE parts SET qty = qty - ? WHERE id = ?', qty, partId);
    run('INSERT INTO wo_parts(work_order_id, part_id, qty, unit_cost, user_id, created_at) VALUES (?,?,?,?,?,?)', wo.id, partId, qty, part.unit_cost, req.user.id, now());
    run('INSERT INTO stock_movements(part_id, qty_change, reason, work_order_id, user_id, created_at) VALUES (?,?,?,?,?,?)', partId, -qty, `صرف لأمر العمل ${wo.number}`, wo.id, req.user.id, now());
    systemComment(wo.id, req.user.id, `تم صرف ${qty} ${part.unit || ''} من "${part.name}"`);
    recalcCosts(wo.id);
    if (part.qty - qty <= part.min_qty && part.qty > part.min_qty) lowStock = part;
  });
  if (lowStock) notifyStaff('تنبيه: انخفاض مخزون', `القطعة "${lowStock.name}" وصلت للحد الأدنى`, '#/parts');
  return { ok: true };
});

r.delete('/api/work-orders/:id/parts/:pid', needStaff, req => {
  const wo = loadWo(req.params.id, req.user);
  const wp = get('SELECT * FROM wo_parts WHERE id = ? AND work_order_id = ?', Number(req.params.pid), wo.id);
  if (!wp) fail(404, 'غير موجود');
  tx(() => {
    if (wp.part_id) {
      run('UPDATE parts SET qty = qty + ? WHERE id = ?', wp.qty, wp.part_id);
      run('INSERT INTO stock_movements(part_id, qty_change, reason, work_order_id, user_id, created_at) VALUES (?,?,?,?,?,?)', wp.part_id, wp.qty, `إرجاع من ${wo.number}`, wo.id, req.user.id, now());
    }
    run('DELETE FROM wo_parts WHERE id = ?', wp.id);
    recalcCosts(wo.id);
  });
  return { ok: true };
});

function savePhoto(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) fail(400, 'صيغة الصورة غير مدعومة');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) fail(400, 'حجم الصورة كبير (الحد 5 ميجا)');
  const name = `${crypto.randomUUID()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return name;
}

r.post('/api/work-orders/:id/photos', needAuth, req => {
  const wo = loadWo(req.params.id, req.user);
  if (['closed', 'cancelled'].includes(wo.status)) fail(400, 'أمر العمل مغلق');
  const stage = oneOf(req.body.stage, ['before', 'during', 'after'], { def: 'during' });
  const file = savePhoto(req.body.data);
  run('INSERT INTO wo_photos(work_order_id, user_id, file, stage, created_at) VALUES (?,?,?,?,?)', wo.id, req.user.id, file, stage, now());
  return { ok: true, file };
});

// ---------- employee portal ----------
r.get('/api/me/summary', needTech, req => {
  const uid = req.user.id;
  const c = sql => get(sql, uid).c;
  return {
    open: c(`SELECT COUNT(*) c FROM work_orders WHERE assigned_to = ? AND status IN ${OPEN}`),
    in_progress: c("SELECT COUNT(*) c FROM work_orders WHERE assigned_to = ? AND status = 'in_progress'"),
    overdue: c(`SELECT COUNT(*) c FROM work_orders WHERE assigned_to = ? AND status IN ${OPEN} AND due_date < date('now')`),
    done_month: c("SELECT COUNT(*) c FROM work_orders WHERE assigned_to = ? AND status IN ('completed','closed') AND completed_at >= date('now','start of month')"),
    hours_month: get("SELECT COALESCE(SUM(labor_hours),0) c FROM work_orders WHERE assigned_to = ? AND completed_at >= date('now','start of month')", uid).c,
    avg_rating: get('SELECT ROUND(AVG(rating),1) c FROM work_orders WHERE assigned_to = ? AND rating IS NOT NULL', uid).c,
    active: get(`${LIST_SQL} WHERE w.assigned_to = ? AND w.status = 'in_progress' ORDER BY w.updated_at DESC LIMIT 1`, uid) || null
  };
});

r.get('/api/me/work-orders', needTech, req => {
  const tab = req.query.tab || 'open';
  const cond = tab === 'done' ? "w.status IN ('completed','closed')" : `w.status IN ${OPEN}`;
  return all(`${LIST_SQL} WHERE w.assigned_to = ? AND ${cond}
    ORDER BY CASE w.status WHEN 'in_progress' THEN 0 ELSE 1 END,
      CASE w.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
      w.due_date IS NULL, w.due_date, w.id DESC LIMIT 200`, req.user.id);
});

r.get('/api/me/requests', needTech, req =>
  all(`${LIST_SQL} WHERE w.requested_by = ? ORDER BY w.id DESC LIMIT 100`, req.user.id));

r.post('/api/requests', needTech, req => {
  const b = req.body;
  const priority = oneOf(b.priority, PRIORITIES, { def: 'medium', name: 'الأولوية' });
  const title = str(b.title, { required: true, name: 'عنوان البلاغ', max: 200 });
  const id = tx(() => {
    const res = run(`INSERT INTO work_orders(number,title,description,asset_id,type,priority,status,requested_by,created_by,due_date,created_at,updated_at)
      VALUES (?,?,?,?, 'request', ?, 'new', ?, ?, ?, ?, ?)`,
      nextWoNumber(), title, str(b.description, { max: 4000 }), num(b.asset_id, { min: 1 }), priority,
      req.user.id, req.user.id, slaDueDate(priority), now(), now());
    systemComment(res.lastInsertRowid, req.user.id, 'تم رفع البلاغ من بوابة الموظفين');
    if (b.photo) {
      const file = savePhoto(b.photo);
      run("INSERT INTO wo_photos(work_order_id, user_id, file, stage, created_at) VALUES (?,?,?, 'before', ?)", res.lastInsertRowid, req.user.id, file, now());
    }
    return res.lastInsertRowid;
  });
  notifyStaff(priority === 'critical' ? '🚨 بلاغ عطل حرج' : 'بلاغ عطل جديد', `${title} - من ${req.user.name}`, `#/work-orders/${id}`);
  audit(req, 'create', 'request', id, { title });
  return { id };
});

module.exports = { STATUS_AR, OPEN };
