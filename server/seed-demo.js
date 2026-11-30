'use strict';
// Fills the system with realistic demo data for presentations.
const { all, get, run, tx } = require('./db');
const { hashPassword, now, today, addDays, nextWoNumber, recalcCosts } = require('./lib');

if (get('SELECT COUNT(*) c FROM assets').c > 0) {
  console.log('يوجد بيانات مسبقاً. لإعادة التهيئة: npm run reset -- --yes ثم npm run demo');
  process.exit(0);
}

const iso = (daysAgo, hour = 9) => {
  const d = new Date(Date.now() - daysAgo * 86400000);
  d.setUTCHours(hour, Math.floor(Math.random() * 60), 0, 0);
  return d.toISOString();
};
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

tx(() => {
  // ---- admin ----
  if (!get("SELECT id FROM users WHERE username = 'admin'")) {
    run(`INSERT INTO users(name, username, password_hash, role, created_at) VALUES ('مدير النظام','admin',?, 'admin', ?)`, hashPassword(process.env.ADMIN_PASSWORD || 'admin123'), now());
  } else {
    run("UPDATE users SET must_change_password = 0 WHERE username = 'admin'");
  }

  run("INSERT OR REPLACE INTO settings(key,value) VALUES ('company_name','شركة الريادة للخدمات'),('company_subtitle','إدارة الصيانة والمرافق')");

  // ---- team ----
  const team = [
    ['م. خالد العتيبي', 'supervisor', 'supervisor', 'مشرف صيانة', 'الصيانة', 90],
    ['أحمد الشهري', 'tech1', 'technician', 'تكييف وتبريد', 'الصيانة', 55],
    ['محمد القحطاني', 'tech2', 'technician', 'كهرباء', 'الصيانة', 60],
    ['سعد الدوسري', 'tech3', 'technician', 'سباكة', 'الصيانة', 45],
    ['يوسف الحربي', 'tech4', 'technician', 'ميكانيكا ومعدات', 'الإنتاج', 65],
    ['عبدالله الزهراني', 'tech5', 'technician', 'أنظمة سلامة وحريق', 'السلامة', 58]
  ];
  const ids = {};
  for (const [name, username, role, specialty, dept, rate] of team) {
    const r = run(`INSERT INTO users(name, username, password_hash, role, phone, specialty, department, hourly_rate, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`, name, username, hashPassword('123456'), role, '05' + Math.floor(10000000 + Math.random() * 89999999), specialty, dept, rate, iso(200));
    ids[username] = r.lastInsertRowid;
  }
  const techs = ['tech1', 'tech2', 'tech3', 'tech4', 'tech5'].map(u => ids[u]);
  const adminId = get("SELECT id FROM users WHERE username='admin'").id;

  // ---- assets ----
  const assets = [
    ['AC-001', 'مكيف مركزي - الدور الأول', 'تكييف', 'المبنى الرئيسي - الدور 1', 'Carrier', '30RB', 'high', 'tech1'],
    ['AC-002', 'مكيف مركزي - الدور الثاني', 'تكييف', 'المبنى الرئيسي - الدور 2', 'Carrier', '30RB', 'high', 'tech1'],
    ['AC-003', 'وحدة سبليت - غرفة الخوادم', 'تكييف', 'غرفة الخوادم', 'LG', 'Dual Inverter', 'high', 'tech1'],
    ['EL-001', 'لوحة توزيع رئيسية', 'كهرباء', 'غرفة الكهرباء', 'Schneider', 'Prisma', 'high', 'tech2'],
    ['EL-002', 'مولد احتياطي 500 كيلوفولت', 'كهرباء', 'الساحة الخلفية', 'Caterpillar', 'C15', 'high', 'tech2'],
    ['EL-003', 'نظام UPS', 'كهرباء', 'غرفة الخوادم', 'APC', 'Symmetra', 'medium', 'tech2'],
    ['PL-001', 'مضخة مياه رئيسية', 'سباكة', 'غرفة المضخات', 'Grundfos', 'CR 32', 'medium', 'tech3'],
    ['PL-002', 'سخان مياه مركزي', 'سباكة', 'السطح', 'Ariston', 'Pro1', 'low', 'tech3'],
    ['MC-001', 'رافعة شوكية', 'معدات', 'المستودع', 'Toyota', '8FBE', 'medium', 'tech4'],
    ['MC-002', 'ضاغط هواء', 'معدات', 'خط الإنتاج 1', 'Atlas Copco', 'GA30', 'high', 'tech4'],
    ['MC-003', 'خط تعبئة آلي', 'معدات', 'خط الإنتاج 2', 'Krones', 'Modulfill', 'high', 'tech4'],
    ['EV-001', 'مصعد الركاب', 'مصاعد', 'المبنى الرئيسي', 'Otis', 'Gen2', 'high', 'tech4'],
    ['FS-001', 'نظام إنذار الحريق', 'سلامة', 'جميع المباني', 'Honeywell', 'Notifier', 'high', 'tech5'],
    ['FS-002', 'مضخة الحريق', 'سلامة', 'غرفة المضخات', 'Patterson', 'FP-750', 'high', 'tech5'],
    ['IT-001', 'كاميرات المراقبة', 'أنظمة', 'جميع المباني', 'Hikvision', 'DS-2CD', 'low', 'tech2']
  ];
  const assetIds = [];
  for (const [code, name, cat, loc, brand, model, crit] of assets) {
    const r = run(`INSERT INTO assets(code,name,category,location,brand,model,serial,purchase_date,purchase_cost,warranty_end,status,criticality,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?, 'operational', ?, ?)`,
      code, name, cat, loc, brand, model, 'SN' + Math.floor(100000 + Math.random() * 899999),
      addDays(today(), -400 - Math.floor(Math.random() * 1200)), Math.round(5000 + Math.random() * 120000),
      addDays(today(), Math.floor(Math.random() * 700) - 200), crit, iso(300));
    assetIds.push({ id: r.lastInsertRowid, cat, tech: ids[assets.find(a => a[0] === code)[7]] });
  }

  // ---- parts ----
  const parts = [
    ['P-001', 'فلتر هواء مكيف', 'تكييف', 'قطعة', 40, 10, 35],
    ['P-002', 'غاز فريون R410A', 'تكييف', 'أسطوانة', 6, 3, 420],
    ['P-003', 'سير مروحة', 'تكييف', 'قطعة', 12, 4, 60],
    ['P-004', 'قاطع كهربائي 32A', 'كهرباء', 'قطعة', 15, 5, 85],
    ['P-005', 'كابل نحاس 4مم', 'كهرباء', 'متر', 200, 50, 9],
    ['P-006', 'بطارية UPS', 'كهرباء', 'قطعة', 2, 4, 650],
    ['P-007', 'جلبة مضخة', 'سباكة', 'قطعة', 8, 2, 120],
    ['P-008', 'محبس 2 بوصة', 'سباكة', 'قطعة', 10, 3, 95],
    ['P-009', 'زيت هيدروليك', 'معدات', 'لتر', 60, 20, 28],
    ['P-010', 'فلتر زيت ضاغط', 'معدات', 'قطعة', 3, 3, 180],
    ['P-011', 'حساس دخان', 'سلامة', 'قطعة', 25, 8, 140],
    ['P-012', 'رولمان بلي 6205', 'معدات', 'قطعة', 18, 6, 45]
  ];
  const partIds = [];
  for (const [code, name, cat, unit, qty, min, cost] of parts) {
    const r = run(`INSERT INTO parts(code,name,category,unit,qty,min_qty,unit_cost,location,supplier,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      code, name, cat, unit, qty, min, cost, 'المستودع - رف ' + pick(['A', 'B', 'C']), pick(['مؤسسة الإمداد الفني', 'شركة التوريدات المتحدة', 'مصنع الخليج']), iso(250));
    run('INSERT INTO stock_movements(part_id, qty_change, reason, user_id, created_at) VALUES (?,?,?,?,?)', r.lastInsertRowid, qty + 20, 'رصيد افتتاحي', adminId, iso(250));
    partIds.push({ id: r.lastInsertRowid, cat, cost });
  }

  // ---- PM plans ----
  const plans = [
    ['تنظيف وتغيير فلاتر المكيفات', 0, 30, 'tech1', ['فصل الكهرباء عن الوحدة', 'فك وتنظيف الفلاتر', 'فحص ضغط الفريون', 'تنظيف ملف المكثف', 'تشغيل وقياس درجة الحرارة']],
    ['صيانة دورية للمولد الاحتياطي', 4, 30, 'tech2', ['فحص مستوى الزيت', 'فحص البطارية', 'تشغيل تجريبي 30 دقيقة', 'تسجيل قراءات العدادات']],
    ['فحص نظام إنذار الحريق', 12, 90, 'tech5', ['اختبار الحساسات', 'اختبار لوحة التحكم', 'فحص البطاريات الاحتياطية', 'توثيق النتائج']],
    ['صيانة ضاغط الهواء', 9, 60, 'tech4', ['تغيير فلتر الزيت', 'فحص السيور', 'تصريف المكثفات', 'فحص الصمامات']],
    ['فحص المصعد الشهري', 11, 30, 'tech4', ['فحص الأبواب والحساسات', 'فحص الكوابل', 'تشحيم المجاري', 'اختبار فرامل الطوارئ']]
  ];
  for (const [title, aIdx, freq, tech, checklist] of plans) {
    run(`INSERT INTO pm_plans(title, asset_id, frequency_days, next_due, lead_days, assigned_to, priority, checklist, created_at)
      VALUES (?,?,?,?,3,?, 'medium', ?, ?)`, title, assetIds[aIdx].id, freq, addDays(today(), Math.floor(Math.random() * 20) + 4), ids[tech], JSON.stringify(checklist), iso(180));
  }

  // ---- work orders history ----
  const issues = {
    'تكييف': ['المكيف لا يبرد بشكل كافٍ', 'تسريب مياه من المكيف', 'صوت مرتفع في وحدة التكييف', 'المكيف يفصل بشكل متكرر'],
    'كهرباء': ['انقطاع الكهرباء في القسم', 'فصل متكرر للقاطع الرئيسي', 'إنارة معطلة في الممر', 'ارتفاع حرارة اللوحة'],
    'سباكة': ['تسريب في خط المياه', 'ضعف ضغط المياه', 'انسداد في الصرف', 'المضخة لا تعمل'],
    'معدات': ['المعدة تتوقف أثناء التشغيل', 'تسريب زيت هيدروليك', 'اهتزاز غير طبيعي', 'ضعف أداء المحرك'],
    'مصاعد': ['المصعد يتوقف بين الأدوار', 'باب المصعد لا يغلق'],
    'سلامة': ['إنذار كاذب في نظام الحريق', 'حساس دخان معطل'],
    'أنظمة': ['كاميرا لا تعمل', 'انقطاع التسجيل']
  };
  const types = ['corrective', 'corrective', 'corrective', 'emergency', 'inspection', 'preventive', 'request'];
  const prios = ['low', 'medium', 'medium', 'high', 'high', 'critical'];
  const resolutions = ['تم استبدال القطعة التالفة واختبار التشغيل بنجاح', 'تم التنظيف والمعايرة وعادت المعدة للعمل', 'تم إصلاح التوصيلات وإحكام الربط', 'تم الفحص الشامل ولا توجد ملاحظات'];

  for (let i = 0; i < 150; i++) {
    const daysAgo = Math.floor(Math.pow(Math.random(), 1.4) * 330);
    const asset = pick(assetIds);
    const type = pick(types);
    const priority = type === 'emergency' ? 'critical' : pick(prios);
    const tech = Math.random() < 0.8 ? asset.tech : pick(techs);
    const created = iso(daysAgo, 6 + Math.floor(Math.random() * 8));
    const dueDays = { critical: 1, high: 2, medium: 5, low: 10 }[priority];
    const due = addDays(created.slice(0, 10), dueDays);
    let status;
    if (daysAgo > 14) status = Math.random() < 0.9 ? 'closed' : Math.random() < 0.5 ? 'completed' : 'cancelled';
    else if (daysAgo > 3) status = pick(['closed', 'completed', 'completed', 'in_progress', 'on_hold', 'assigned']);
    else status = pick(['new', 'assigned', 'assigned', 'in_progress', 'completed']);

    const title = type === 'preventive' ? 'صيانة وقائية دورية' : type === 'inspection' ? 'فحص دوري للمعدة' : pick(issues[asset.cat] || ['عطل عام']);
    const assigned = status === 'new' ? null : tech;
    const finished = ['completed', 'closed'].includes(status);
    const repairH = 1 + Math.random() * (priority === 'critical' ? 10 : 70);
    const cap = ms => new Date(Math.min(ms, Date.now() - 20 * 60000)).toISOString();
    const startedAt = status === 'new' || status === 'assigned' ? null : cap(new Date(created).getTime() + 3600000 * (0.5 + Math.random() * 6));
    const completedAt = finished ? cap(Math.max(new Date(startedAt || created).getTime() + 3600000, new Date(created).getTime() + repairH * 3600000)) : null;

    const r = run(`INSERT INTO work_orders(number,title,description,asset_id,type,priority,status,assigned_to,created_by,requested_by,due_date,started_at,completed_at,closed_at,resolution,rating,checklist,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      nextWoNumber(), title, 'تم رصد المشكلة أثناء التشغيل، يرجى المعالجة بأسرع وقت.', asset.id, type, priority, status, assigned,
      adminId, type === 'request' ? pick(techs) : null, due, startedAt, completedAt,
      status === 'closed' ? completedAt : null, finished ? pick(resolutions) : null,
      status === 'closed' ? pick([3, 4, 4, 5, 5, 5]) : null,
      JSON.stringify(type === 'preventive' ? [{ text: 'فحص عام', done: finished }, { text: 'تنظيف', done: finished }, { text: 'تشغيل تجريبي', done: finished }] : []),
      created, completedAt || created);
    const woId = r.lastInsertRowid;
    run('INSERT INTO wo_comments(work_order_id, user_id, body, system, created_at) VALUES (?,?,?,1,?)', woId, adminId, 'تم إنشاء أمر العمل', created);

    if (startedAt) {
      const workH = 0.5 + Math.random() * 5;
      const end = finished ? new Date(new Date(startedAt).getTime() + workH * 3600000).toISOString() : (status === 'on_hold' ? new Date(new Date(startedAt).getTime() + 3600000).toISOString() : null);
      run('INSERT INTO wo_time_logs(work_order_id, user_id, started_at, ended_at) VALUES (?,?,?,?)', woId, assigned, startedAt, end);
      if (status === 'on_hold') run("UPDATE work_orders SET hold_reason = 'بانتظار توفر قطعة غيار' WHERE id = ?", woId);
    }
    if (finished && Math.random() < 0.6) {
      const p = partIds.find(x => x.cat === asset.cat) || pick(partIds);
      const qty = 1 + Math.floor(Math.random() * 3);
      run('INSERT INTO wo_parts(work_order_id, part_id, qty, unit_cost, user_id, created_at) VALUES (?,?,?,?,?,?)', woId, p.id, qty, p.cost, assigned, completedAt);
      run('INSERT INTO stock_movements(part_id, qty_change, reason, work_order_id, user_id, created_at) VALUES (?,?,?,?,?,?)', p.id, -qty, 'صرف لأمر عمل', woId, assigned, completedAt);
    }
    if (Math.random() < 0.15) run('UPDATE work_orders SET external_cost = ? WHERE id = ?', Math.round(200 + Math.random() * 3000), woId);
    recalcCosts(woId);
    run('UPDATE work_orders SET updated_at = ? WHERE id = ?', completedAt || created, woId);
  }

  // asset statuses based on active work
  for (const a of assetIds) {
    const active = get("SELECT COUNT(*) c FROM work_orders WHERE asset_id = ? AND status = 'in_progress' AND type IN ('corrective','emergency','request')", a.id).c;
    if (active) run("UPDATE assets SET status = 'under_maintenance' WHERE id = ?", a.id);
  }

  // notifications
  for (const t of techs) {
    run(`INSERT INTO notifications(user_id, title, body, link, created_at) VALUES (?, 'مرحباً بك في بوابة الموظفين', 'يمكنك متابعة مهامك ورفع البلاغات من هنا', '#/', ?)`, t, now());
  }
});

console.log('✔ تم تحميل البيانات التجريبية');
console.log(`  الإدارة:  admin / ${process.env.ADMIN_PASSWORD ? '(ADMIN_PASSWORD)' : 'admin123'}   |  المشرف: supervisor / 123456`);
console.log('  الموظفين: tech1 … tech5 / 123456');
