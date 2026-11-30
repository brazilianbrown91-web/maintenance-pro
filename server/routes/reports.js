'use strict';
const r = require('../router');
const { all, get } = require('../db');
const { today, addDays } = require('../lib');
const { needStaff } = require('../auth');
const { OPEN, STATUS_AR } = require('./workorders');

function monthsBack(n) {
  const out = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(x.toISOString().slice(0, 7));
  }
  return out;
}

function trend(months, extraWhere = '', params = []) {
  const created = Object.fromEntries(all(`SELECT substr(created_at,1,7) m, COUNT(*) c FROM work_orders WHERE substr(created_at,1,7) >= ? ${extraWhere} GROUP BY m`, months[0], ...params).map(x => [x.m, x.c]));
  const done = Object.fromEntries(all(`SELECT substr(completed_at,1,7) m, COUNT(*) c FROM work_orders WHERE completed_at IS NOT NULL AND substr(completed_at,1,7) >= ? ${extraWhere} GROUP BY m`, months[0], ...params).map(x => [x.m, x.c]));
  const cost = Object.fromEntries(all(`SELECT substr(COALESCE(completed_at, created_at),1,7) m, SUM(labor_cost+parts_cost+external_cost) c FROM work_orders WHERE substr(COALESCE(completed_at, created_at),1,7) >= ? ${extraWhere} GROUP BY m`, months[0], ...params).map(x => [x.m, x.c]));
  return months.map(m => ({ month: m, created: created[m] || 0, completed: done[m] || 0, cost: Math.round(cost[m] || 0) }));
}

// ---------- dashboard ----------
r.get('/api/dashboard', needStaff, () => {
  const c = (sql, ...p) => get(sql, ...p).c;
  const kpi = {
    open: c(`SELECT COUNT(*) c FROM work_orders WHERE status IN ${OPEN}`),
    new_unassigned: c("SELECT COUNT(*) c FROM work_orders WHERE status = 'new'"),
    in_progress: c("SELECT COUNT(*) c FROM work_orders WHERE status = 'in_progress'"),
    overdue: c(`SELECT COUNT(*) c FROM work_orders WHERE status IN ${OPEN} AND due_date < date('now')`),
    awaiting_approval: c("SELECT COUNT(*) c FROM work_orders WHERE status = 'completed'"),
    done_month: c("SELECT COUNT(*) c FROM work_orders WHERE completed_at >= date('now','start of month')"),
    cost_month: Math.round(c("SELECT COALESCE(SUM(labor_cost+parts_cost+external_cost),0) c FROM work_orders WHERE completed_at >= date('now','start of month')")),
    assets_total: c('SELECT COUNT(*) c FROM assets'),
    assets_down: c("SELECT COUNT(*) c FROM assets WHERE status IN ('under_maintenance','out_of_service')"),
    low_stock: c('SELECT COUNT(*) c FROM parts WHERE qty <= min_qty'),
    pm_due_week: c('SELECT COUNT(*) c FROM pm_plans WHERE active = 1 AND next_due <= ?', addDays(today(), 7)),
    technicians: c("SELECT COUNT(*) c FROM users WHERE role = 'technician' AND active = 1"),
    mttr: get(`SELECT ROUND(AVG((julianday(completed_at) - julianday(created_at)) * 24),1) c FROM work_orders
      WHERE completed_at IS NOT NULL AND type IN ('corrective','emergency','request') AND completed_at >= date('now','-90 days')`).c,
    on_time_rate: (() => {
      const x = get(`SELECT COUNT(*) total, SUM(CASE WHEN date(completed_at) <= due_date THEN 1 ELSE 0 END) ok
        FROM work_orders WHERE completed_at IS NOT NULL AND due_date IS NOT NULL AND completed_at >= date('now','-90 days')`);
      return x.total ? Math.round((x.ok / x.total) * 100) : null;
    })()
  };
  const pmTotal = c("SELECT COUNT(*) c FROM work_orders WHERE type = 'preventive' AND created_at >= date('now','-90 days')");
  const allTotal = c("SELECT COUNT(*) c FROM work_orders WHERE created_at >= date('now','-90 days')");
  kpi.pm_ratio = allTotal ? Math.round((pmTotal / allTotal) * 100) : null;

  return {
    kpi,
    trend: trend(monthsBack(6)),
    by_status: all(`SELECT status, COUNT(*) c FROM work_orders WHERE status IN ${OPEN} GROUP BY status`).map(x => ({ key: x.status, label: STATUS_AR[x.status], value: x.c })),
    by_priority: all(`SELECT priority, COUNT(*) c FROM work_orders WHERE status IN ${OPEN} GROUP BY priority`).map(x => ({ key: x.priority, value: x.c })),
    workload: all(`SELECT u.id, u.name, u.specialty,
        SUM(CASE WHEN w.status IN ${OPEN} THEN 1 ELSE 0 END) open,
        SUM(CASE WHEN w.status = 'in_progress' THEN 1 ELSE 0 END) active,
        SUM(CASE WHEN w.completed_at >= date('now','start of month') THEN 1 ELSE 0 END) done_month
      FROM users u LEFT JOIN work_orders w ON w.assigned_to = u.id
      WHERE u.role = 'technician' AND u.active = 1 GROUP BY u.id ORDER BY open DESC, u.name`),
    urgent: all(`SELECT w.id, w.number, w.title, w.priority, w.status, w.due_date, a.name asset_name, u.name assignee_name,
        CASE WHEN w.due_date < date('now') THEN 1 ELSE 0 END overdue
      FROM work_orders w LEFT JOIN assets a ON a.id = w.asset_id LEFT JOIN users u ON u.id = w.assigned_to
      WHERE w.status IN ${OPEN} AND (w.priority IN ('critical','high') OR w.due_date < date('now') OR w.status = 'new')
      ORDER BY CASE w.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, w.due_date LIMIT 8`),
    upcoming_pm: all(`SELECT p.id, p.title, p.next_due, a.name asset_name FROM pm_plans p LEFT JOIN assets a ON a.id = p.asset_id
      WHERE p.active = 1 ORDER BY p.next_due LIMIT 6`)
  };
});

// ---------- reports ----------
r.get('/api/reports', needStaff, req => {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : addDays(today(), -90);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : today();
  const R = 'date(w.created_at) BETWEEN ? AND ?';
  const summary = get(`SELECT COUNT(*) total,
      SUM(CASE WHEN status IN ('completed','closed') THEN 1 ELSE 0 END) completed,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) cancelled,
      SUM(CASE WHEN status IN ${OPEN} AND due_date < date('now') THEN 1 ELSE 0 END) overdue,
      ROUND(SUM(labor_hours),1) labor_hours,
      ROUND(SUM(labor_cost)) labor_cost, ROUND(SUM(parts_cost)) parts_cost, ROUND(SUM(external_cost)) external_cost,
      ROUND(AVG(CASE WHEN completed_at IS NOT NULL AND type IN ('corrective','emergency','request') THEN (julianday(completed_at) - julianday(created_at)) * 24 END),1) mttr,
      ROUND(AVG(rating),1) avg_rating,
      SUM(CASE WHEN completed_at IS NOT NULL AND due_date IS NOT NULL AND date(completed_at) <= due_date THEN 1 ELSE 0 END) on_time,
      SUM(CASE WHEN completed_at IS NOT NULL AND due_date IS NOT NULL THEN 1 ELSE 0 END) with_due
    FROM work_orders w WHERE ${R}`, from, to);
  summary.total_cost = (summary.labor_cost || 0) + (summary.parts_cost || 0) + (summary.external_cost || 0);
  summary.completion_rate = summary.total ? Math.round((summary.completed / summary.total) * 100) : 0;
  summary.on_time_rate = summary.with_due ? Math.round((summary.on_time / summary.with_due) * 100) : null;

  return {
    from, to, summary,
    by_type: all(`SELECT type key, COUNT(*) value FROM work_orders w WHERE ${R} GROUP BY type ORDER BY value DESC`, from, to),
    by_priority: all(`SELECT priority key, COUNT(*) value FROM work_orders w WHERE ${R} GROUP BY priority`, from, to),
    by_status: all(`SELECT status key, COUNT(*) value FROM work_orders w WHERE ${R} GROUP BY status`, from, to),
    technicians: all(`SELECT u.id, u.name, u.specialty,
        COUNT(w.id) assigned,
        SUM(CASE WHEN w.status IN ('completed','closed') THEN 1 ELSE 0 END) completed,
        ROUND(SUM(w.labor_hours),1) hours,
        ROUND(AVG(CASE WHEN w.completed_at IS NOT NULL THEN (julianday(w.completed_at) - julianday(w.created_at)) * 24 END),1) avg_hours,
        ROUND(AVG(w.rating),1) rating,
        SUM(CASE WHEN w.completed_at IS NOT NULL AND w.due_date IS NOT NULL AND date(w.completed_at) <= w.due_date THEN 1 ELSE 0 END) on_time
      FROM users u LEFT JOIN work_orders w ON w.assigned_to = u.id AND ${R}
      WHERE u.role = 'technician' GROUP BY u.id HAVING assigned > 0 OR u.active = 1 ORDER BY completed DESC`, from, to),
    assets: all(`SELECT a.id, a.code, a.name, a.location, COUNT(w.id) wo_count,
        SUM(CASE WHEN w.type IN ('corrective','emergency','request') THEN 1 ELSE 0 END) failures,
        ROUND(SUM(w.labor_cost + w.parts_cost + w.external_cost)) cost
      FROM assets a JOIN work_orders w ON w.asset_id = a.id AND ${R}
      GROUP BY a.id ORDER BY cost DESC, failures DESC LIMIT 15`, from, to),
    parts: all(`SELECT p.code, p.name, p.unit, SUM(wp.qty) qty, ROUND(SUM(wp.qty * wp.unit_cost)) cost
      FROM wo_parts wp JOIN parts p ON p.id = wp.part_id JOIN work_orders w ON w.id = wp.work_order_id
      WHERE ${R} GROUP BY p.id ORDER BY cost DESC LIMIT 15`, from, to),
    trend: trend(monthsBack(12))
  };
});

// ---------- CSV exports ----------
function csv(rows, headers) {
  const esc = v => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(h => esc(h[1])).join(',')];
  for (const row of rows) lines.push(headers.map(h => esc(typeof h[0] === 'function' ? h[0](row) : row[h[0]])).join(','));
  return '﻿' + lines.join('\r\n');
}

const TYPE_AR = { corrective: 'تصحيحية', preventive: 'وقائية', emergency: 'طارئة', inspection: 'فحص', request: 'بلاغ' };
const PRI_AR = { low: 'منخفضة', medium: 'متوسطة', high: 'عالية', critical: 'حرجة' };
const ASSET_AR = { operational: 'يعمل', under_maintenance: 'تحت الصيانة', out_of_service: 'متوقف', retired: 'مستبعد' };

r.get('/api/export/:type', needStaff, (req, res) => {
  const { type } = req.params;
  let body;
  if (type === 'work-orders') {
    const rows = all(`SELECT w.*, a.code asset_code, a.name asset_name, u.name assignee, rb.name requester
      FROM work_orders w LEFT JOIN assets a ON a.id = w.asset_id LEFT JOIN users u ON u.id = w.assigned_to
      LEFT JOIN users rb ON rb.id = w.requested_by ORDER BY w.id DESC`);
    body = csv(rows, [
      ['number', 'رقم الأمر'], ['title', 'العنوان'], [x => TYPE_AR[x.type], 'النوع'], [x => PRI_AR[x.priority], 'الأولوية'],
      [x => STATUS_AR[x.status], 'الحالة'], ['asset_code', 'رمز الأصل'], ['asset_name', 'الأصل'], ['assignee', 'الفني'],
      ['requester', 'مقدم البلاغ'], [x => x.created_at?.slice(0, 10), 'تاريخ الإنشاء'], ['due_date', 'تاريخ الاستحقاق'],
      [x => x.completed_at?.slice(0, 10), 'تاريخ الإنجاز'], ['labor_hours', 'ساعات العمل'], ['labor_cost', 'تكلفة العمالة'],
      ['parts_cost', 'تكلفة القطع'], ['external_cost', 'تكاليف خارجية'], [x => x.labor_cost + x.parts_cost + x.external_cost, 'الإجمالي'],
      ['rating', 'التقييم'], ['resolution', 'العمل المنجز']
    ]);
  } else if (type === 'assets') {
    body = csv(all('SELECT * FROM assets ORDER BY code'), [
      ['code', 'الرمز'], ['name', 'الاسم'], ['category', 'الفئة'], ['location', 'الموقع'], ['brand', 'الشركة المصنعة'],
      ['model', 'الموديل'], ['serial', 'الرقم التسلسلي'], [x => ASSET_AR[x.status], 'الحالة'], ['purchase_date', 'تاريخ الشراء'],
      ['purchase_cost', 'تكلفة الشراء'], ['warranty_end', 'نهاية الضمان']
    ]);
  } else if (type === 'parts') {
    body = csv(all('SELECT * FROM parts ORDER BY name'), [
      ['code', 'الرمز'], ['name', 'الاسم'], ['category', 'الفئة'], ['unit', 'الوحدة'], ['qty', 'الكمية'],
      ['min_qty', 'الحد الأدنى'], ['unit_cost', 'سعر الوحدة'], [x => x.qty * x.unit_cost, 'القيمة'], ['location', 'موقع التخزين'], ['supplier', 'المورد']
    ]);
  } else {
    res.writeHead(404); res.end(); return res;
  }
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${type}-${today()}.csv"`
  });
  res.end(body);
  return res;
});
