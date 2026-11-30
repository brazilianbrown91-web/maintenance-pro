import {
  e, $, $$, icon, api, qs, download, toast, toastError, modal, formModal, confirmDialog, configureApi, getToken, setToken,
  STATUS, PRIORITY, TYPE, ASSET_STATUS, CRITICALITY, ROLE, badge, fmtNum, money, setCurrency, fmtDate, fmtDateTime,
  timeAgo, today, initials, monthLabel, barChart, lineChart, donutChart, hBars, emptyState, loading, initTheme, toggleTheme,
  changePasswordDialog, chartColor, pickImage, compressImage
} from '/shared/ui.js';

const THEME_KEY = 'mp_admin_theme';
initTheme(THEME_KEY);
configureApi({ tokenKey: 'mp_admin_token', unauthorized: () => showLogin() });

const app = $('#app');
const S = { me: null, settings: {}, notifTimer: null };
const isAdmin = () => S.me?.role === 'admin';

// ======================================================================
// BOOT & AUTH
// ======================================================================
async function boot() {
  if (!getToken()) return showLogin();
  try {
    const r = await api.get('/api/auth/me');
    S.me = r.user; S.settings = r.settings; setCurrency(r.settings.currency);
    renderShell();
    window.addEventListener('hashchange', route);
    route();
    pollNotifications();
    if (S.me.must_change_password) changePasswordDialog({ forced: true });
  } catch { showLogin(); }
}

async function showLogin() {
  clearInterval(S.notifTimer);
  window.removeEventListener('hashchange', route);
  let brand = { company_name: 'نظام الصيانة', company_subtitle: '' };
  try { brand = await api.get('/api/public/branding'); } catch {}
  document.title = `تسجيل الدخول | ${brand.company_name}`;
  app.innerHTML = `
  <div class="login-page">
    <div class="login-hero">
      <div class="row"><div class="brand-mark">${brand.logo ? `<img src="${e(brand.logo)}" alt="">` : icon('wrench')}</div>
        <div><b style="font-size:16px">${e(brand.company_name)}</b><div style="color:#93a3d6;font-size:12.5px">${e(brand.company_subtitle || '')}</div></div></div>
      <div>
        <span class="badge" style="background:rgba(255,255,255,.1);color:#c7d4ff">${icon('shield', 'sm')} بوابة الإدارة</span>
        <h1>منصة متكاملة لإدارة<br>الصيانة والأصول</h1>
        <p>تحكم كامل في أوامر العمل، الصيانة الوقائية، المخزون، وأداء الفريق — مع تقارير وتحليلات لحظية تساعدك على اتخاذ القرار.</p>
        <div class="feat">
          <div>${icon('wrench')} إدارة أوامر العمل</div>
          <div>${icon('repeat')} صيانة وقائية مجدولة</div>
          <div>${icon('box')} مخزون قطع الغيار</div>
          <div>${icon('chart')} تقارير وتحليلات</div>
          <div>${icon('users')} متابعة أداء الفنيين</div>
          <div>${icon('shield')} صلاحيات وسجل تدقيق</div>
        </div>
      </div>
      <div style="color:#6f7fae;font-size:12px">© ${new Date().getFullYear()} ${e(brand.company_name)} — جميع الحقوق محفوظة</div>
    </div>
    <div class="login-form-side">
      <form class="login-box stack" id="loginForm" novalidate>
        <div class="brand-mark" style="margin-bottom:8px">${brand.logo ? `<img src="${e(brand.logo)}" alt="">` : icon('shield')}</div>
        <div><h2>تسجيل الدخول</h2><div class="muted">أدخل بيانات حساب الإدارة للمتابعة</div></div>
        <div class="alert error hidden" id="loginErr"></div>
        <div class="field"><label for="lu">اسم المستخدم</label><input class="input" id="lu" autocomplete="username" dir="ltr" required></div>
        <div class="field"><label for="lp">كلمة المرور</label><input class="input" id="lp" type="password" autocomplete="current-password" dir="ltr" required></div>
        <button class="btn primary lg block" type="submit">دخول ${icon('arrowLeft')}</button>
        <div class="small faint" style="text-align:center">هل أنت موظف/فني؟ <a href="/employee/">ادخل من بوابة الموظفين</a></div>
      </form>
    </div>
  </div>`;
  $('#lu').focus();
  $('#loginForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = $('button[type=submit]', ev.target);
    const err = $('#loginErr');
    err.classList.add('hidden');
    btn.disabled = true;
    try {
      const r = await api.post('/api/auth/login', { username: $('#lu').value.trim(), password: $('#lp').value, portal: 'admin' });
      setToken(r.token);
      if (!location.hash) location.hash = '#/';
      boot();
    } catch (x) {
      err.innerHTML = `${icon('alert')} ${e(x.message)}`;
      err.classList.remove('hidden');
    } finally { btn.disabled = false; }
  });
}

async function logout() {
  try { await api.post('/api/auth/logout'); } catch {}
  setToken(null);
  location.hash = '';
  showLogin();
}

// ======================================================================
// SHELL
// ======================================================================
const NAV = [
  { section: 'الرئيسية' },
  { path: '', label: 'لوحة التحكم', icon: 'dashboard' },
  { path: 'work-orders', label: 'أوامر العمل', icon: 'wrench', count: 'wo' },
  { path: 'requests', label: 'بلاغات الموظفين', icon: 'megaphone', count: 'req' },
  { section: 'العمليات' },
  { path: 'assets', label: 'الأصول والمعدات', icon: 'cpu' },
  { path: 'pm', label: 'الصيانة الوقائية', icon: 'repeat' },
  { path: 'parts', label: 'قطع الغيار والمخزون', icon: 'box', count: 'stock' },
  { section: 'الإدارة' },
  { path: 'team', label: 'فريق العمل', icon: 'users' },
  { path: 'reports', label: 'التقارير والتحليلات', icon: 'chart' },
  { path: 'audit', label: 'سجل النشاطات', icon: 'log', admin: true },
  { path: 'settings', label: 'الإعدادات', icon: 'settings' }
];

function renderShell() {
  const s = S.settings;
  document.title = `${s.company_name} | إدارة الصيانة`;
  app.innerHTML = `
  <div class="shell" id="shell">
    <aside class="sidebar no-print">
      <div class="sb-brand">
        <div class="brand-mark">${s.logo ? `<img src="${e(s.logo)}" alt="">` : icon('wrench')}</div>
        <div><b>${e(s.company_name)}</b><small>${e(s.company_subtitle || 'إدارة الصيانة')}</small></div>
      </div>
      <nav class="sb-nav" id="sbNav">
        ${NAV.filter(n => !n.admin || isAdmin()).map(n => n.section ? `</nav><div class="sb-section">${n.section}</div><nav class="sb-nav">` :
          `<a href="#/${n.path}" data-path="${n.path}">${icon(n.icon)}<span>${n.label}</span>${n.count ? `<span class="count hidden" data-count="${n.count}"></span>` : ''}</a>`).join('')}
      </nav>
      <div class="sb-foot">
        <div class="sb-user">
          <div class="avatar">${e(initials(S.me.name))}</div>
          <div><b>${e(S.me.name)}</b><small>${ROLE[S.me.role][0]}</small></div>
          <button class="btn ghost icon sm" id="logoutBtn" title="تسجيل الخروج">${icon('logout')}</button>
        </div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar no-print">
        <button class="btn ghost icon mobile-only" id="menuBtn">${icon('menu')}</button>
        <div><h1 id="pageTitle"></h1></div>
        <div class="spacer"></div>
        <button class="btn primary sm" id="quickWo">${icon('plus', 'sm')} أمر عمل جديد</button>
        <button class="btn ghost icon" id="themeBtn" title="تبديل المظهر">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
        <button class="btn ghost icon notif-btn" id="notifBtn" title="الإشعارات">${icon('bell')}<span class="dot-count hidden" id="notifCount"></span></button>
        <button class="btn ghost icon" id="pwBtn" title="تغيير كلمة المرور">${icon('key')}</button>
      </header>
      <main class="content" id="view"></main>
    </div>
  </div>`;
  $('#logoutBtn').addEventListener('click', logout);
  $('#themeBtn').addEventListener('click', ev => { const t = toggleTheme(THEME_KEY); ev.currentTarget.innerHTML = icon(t === 'dark' ? 'sun' : 'moon'); });
  $('#pwBtn').addEventListener('click', () => changePasswordDialog());
  $('#quickWo').addEventListener('click', () => workOrderForm());
  $('#menuBtn').addEventListener('click', () => $('#shell').classList.toggle('nav-open'));
  $('#notifBtn').addEventListener('click', toggleNotifications);
  document.addEventListener('click', ev => {
    const dd = $('#notifDd');
    if (dd && !dd.contains(ev.target) && !$('#notifBtn').contains(ev.target)) dd.remove();
  });
  refreshCounts();
}

async function refreshCounts() {
  try {
    const [d, n] = await Promise.all([api.get('/api/dashboard'), api.get('/api/notifications')]);
    setCount('wo', d.kpi.overdue, 'red');
    setCount('req', d.kpi.new_unassigned, 'blue');
    setCount('stock', d.kpi.low_stock, 'red');
    const nc = $('#notifCount');
    if (nc) { nc.textContent = n.unread > 99 ? '99+' : n.unread; nc.classList.toggle('hidden', !n.unread); }
  } catch {}
}
function setCount(key, val, color) {
  const el = $(`[data-count="${key}"]`);
  if (!el) return;
  el.textContent = val;
  el.classList.toggle('hidden', !val);
  el.classList.toggle('blue', color === 'blue');
}
function pollNotifications() {
  clearInterval(S.notifTimer);
  S.notifTimer = setInterval(refreshCounts, 30000);
}

async function toggleNotifications() {
  const old = $('#notifDd');
  if (old) return old.remove();
  const dd = document.createElement('div');
  dd.className = 'dropdown'; dd.id = 'notifDd';
  dd.innerHTML = loading();
  $('.topbar').appendChild(dd);
  const r = await api.get('/api/notifications');
  dd.innerHTML = `<div class="dd-h"><b>الإشعارات</b><span class="spacer"></span>${r.unread ? '<button class="btn ghost sm" data-readall>تحديد الكل كمقروء</button>' : ''}</div>
    ${r.items.length ? r.items.map(n => `<div class="notif-item ${n.is_read ? '' : 'unread'}" data-id="${n.id}" data-link="${e(n.link || '')}">
      <span class="ni-dot"></span><div><b style="font-size:13.5px">${e(n.title)}</b><div class="small muted">${e(n.body || '')}</div><div class="small faint">${timeAgo(n.created_at)}</div></div></div>`).join('')
      : emptyState('لا توجد إشعارات', '', 'bell')}`;
  $('[data-readall]', dd)?.addEventListener('click', async () => { await api.post('/api/notifications/read'); dd.remove(); refreshCounts(); });
  $$('.notif-item', dd).forEach(it => it.addEventListener('click', async () => {
    await api.post('/api/notifications/read', { id: it.dataset.id });
    dd.remove(); refreshCounts();
    if (it.dataset.link) location.hash = it.dataset.link.replace('#', '');
  }));
}

// ======================================================================
// ROUTER
// ======================================================================
const view = () => $('#view');
function setTitle(t) { $('#pageTitle').textContent = t; }

async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  const [p, id] = parts;
  $$('#shell .sb-nav a').forEach(a => a.classList.toggle('active', a.dataset.path === (p || '')));
  $('#shell')?.classList.remove('nav-open');
  $('#notifDd')?.remove();
  view().innerHTML = loading();
  window.scrollTo(0, 0);
  try {
    if (!p) await pageDashboard();
    else if (p === 'work-orders' && id) await pageWorkOrder(id);
    else if (p === 'work-orders') await pageWorkOrders();
    else if (p === 'requests') await pageWorkOrders({ requests: true });
    else if (p === 'assets' && id) await pageAsset(id);
    else if (p === 'assets') await pageAssets();
    else if (p === 'pm') await pagePm();
    else if (p === 'parts') await pageParts();
    else if (p === 'team') await pageTeam();
    else if (p === 'reports') await pageReports();
    else if (p === 'audit' && isAdmin()) await pageAudit();
    else if (p === 'settings') await pageSettings();
    else view().innerHTML = emptyState('الصفحة غير موجودة', '', 'alert');
  } catch (err) {
    view().innerHTML = `<div class="alert error">${icon('alert')} ${e(err.message)}</div>`;
  }
}

// shared lookups
const lookups = {
  async techs() { return (await api.get('/api/users')).filter(u => u.active && u.role === 'technician'); },
  async staffAll() { return (await api.get('/api/users')).filter(u => u.active); },
  async assets() { return api.get('/api/assets'); },
  async parts() { return api.get('/api/parts'); }
};

const kpiCard = (label, value, sub, ic, tone, link) => `
  <div class="card kpi ${link ? 'clickable' : ''}" ${link ? `data-link="${link}"` : ''}>
    <div class="k-ic" style="background:var(--${tone}-50);color:var(--${tone})">${icon(ic, 'lg')}</div>
    <div><div class="k-label">${label}</div><div class="k-val">${value}</div>${sub ? `<div class="k-sub">${sub}</div>` : ''}</div>
  </div>`;
const bindLinks = root => $$('[data-link]', root).forEach(el => el.addEventListener('click', () => { location.hash = el.dataset.link; }));

// ======================================================================
// DASHBOARD
// ======================================================================
async function pageDashboard() {
  setTitle('لوحة التحكم');
  const d = await api.get('/api/dashboard');
  const k = d.kpi;
  const hour = new Date().getHours();
  view().innerHTML = `
    <div class="page-head"><div><h2>${hour < 12 ? 'صباح الخير' : 'مساء الخير'}، ${e(S.me.name.split(' ')[0])} 👋</h2>
      <p>نظرة عامة على عمليات الصيانة اليوم — ${fmtDate(today())}</p></div></div>
    <div class="kpis">
      ${kpiCard('أوامر عمل مفتوحة', fmtNum(k.open), `${k.in_progress} قيد التنفيذ`, 'wrench', 'primary', '/work-orders')}
      ${kpiCard('متأخرة عن الموعد', fmtNum(k.overdue), 'تجاوزت تاريخ الاستحقاق', 'alert', 'danger', '/work-orders?overdue=1')}
      ${kpiCard('بلاغات بانتظار الإسناد', fmtNum(k.new_unassigned), 'تحتاج إسناد لفني', 'megaphone', 'info', '/requests')}
      ${kpiCard('بانتظار الاعتماد', fmtNum(k.awaiting_approval), 'أنجزها الفنيون', 'checkCircle', 'success', '/work-orders?status=completed')}
      ${kpiCard('منجزة هذا الشهر', fmtNum(k.done_month), `بتكلفة ${money(k.cost_month)}`, 'trending', 'purple', '/reports')}
      ${kpiCard('متوسط زمن الإصلاح', k.mttr != null ? `${fmtNum(k.mttr)} <small style="font-size:13px">ساعة</small>` : '—', 'MTTR - آخر 90 يوم', 'clock', 'warning')}
      ${kpiCard('الالتزام بالموعد', k.on_time_rate != null ? `${k.on_time_rate}%` : '—', 'نسبة الإنجاز في الوقت', 'zap', 'success')}
      ${kpiCard('أصول متوقفة / بالصيانة', `${fmtNum(k.assets_down)} <small style="font-size:13px">/ ${fmtNum(k.assets_total)}</small>`, `${k.low_stock} قطعة تحت الحد الأدنى`, 'cpu', 'danger', '/assets')}
    </div>

    <div class="dash-grid">
      <div class="card"><div class="card-h"><h3>أوامر العمل — آخر 6 أشهر</h3><span class="spacer"></span><a href="#/reports" class="small">التقارير ←</a></div>
        <div class="card-b">${barChart({ labels: d.trend.map(t => monthLabel(t.month)), series: [
          { name: 'أوامر جديدة', data: d.trend.map(t => t.created) },
          { name: 'منجزة', data: d.trend.map(t => t.completed), color: 'var(--chart-2)' }] })}</div></div>
      <div class="card"><div class="card-h"><h3>الأوامر المفتوحة حسب الحالة</h3></div>
        <div class="card-b">${donutChart({ items: d.by_status.map((s, i) => ({ label: s.label, value: s.value, color: { new: 'var(--chart-6)', assigned: 'var(--chart-1)', in_progress: 'var(--chart-3)', on_hold: 'var(--chart-5)' }[s.key] || chartColor(i) })) })}
        <div style="margin-top:18px"><div class="small muted" style="margin-bottom:6px;font-weight:600">حسب الأولوية</div>
        ${hBars(['critical', 'high', 'medium', 'low'].map(p => ({ label: PRIORITY[p][0], value: d.by_priority.find(x => x.key === p)?.value || 0,
          color: { critical: 'var(--danger)', high: 'var(--warning)', medium: 'var(--primary)', low: 'var(--text-3)' }[p] })))}</div></div></div>
    </div>

    <div class="dash-grid">
      <div class="card"><div class="card-h"><h3>${icon('alert')} تحتاج اهتمامك</h3><span class="spacer"></span><a href="#/work-orders" class="small">عرض الكل ←</a></div>
        <div class="card-b tight">${d.urgent.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>الأمر</th><th>الأصل</th><th>الأولوية</th><th>الحالة</th><th>الفني</th><th>الاستحقاق</th></tr></thead><tbody>
          ${d.urgent.map(w => `<tr class="clickable" data-link="/work-orders/${w.id}">
            <td><div class="t-title">${e(w.title)}</div><div class="t-sub mono">${e(w.number)}</div></td>
            <td>${e(w.asset_name || '—')}</td><td>${badge(PRIORITY, w.priority)}</td><td>${badge(STATUS, w.status, true)}</td>
            <td>${w.assignee_name ? e(w.assignee_name) : '<span class="badge b-red">غير مُسند</span>'}</td>
            <td class="${w.overdue ? 'overdue-text' : ''}">${fmtDate(w.due_date)}</td></tr>`).join('')}</tbody></table></div>`
          : emptyState('ممتاز! لا توجد أوامر عاجلة', 'جميع الأوامر تحت السيطرة', 'checkCircle')}</div></div>
      <div class="card"><div class="card-h"><h3>${icon('users')} حمل العمل على الفنيين</h3></div>
        <div class="card-b">${d.workload.length ? d.workload.map(t => `
          <div class="row" style="padding:7px 0;border-bottom:1px solid var(--border)">
            <div class="avatar">${e(initials(t.name))}</div>
            <div style="flex:1;min-width:0"><b style="font-size:13.5px">${e(t.name)}</b><div class="small faint">${e(t.specialty || '')}</div></div>
            <div style="text-align:left"><span class="badge ${t.open > 5 ? 'b-red' : t.open > 2 ? 'b-amber' : 'b-green'}">${t.open} مفتوح</span>
            <div class="small faint">${t.done_month} منجز هذا الشهر</div></div></div>`).join('') : emptyState('لا يوجد فنيون', 'أضف فريقك من صفحة فريق العمل', 'users')}</div></div>
    </div>

    <div class="card" style="margin-top:16px"><div class="card-h"><h3>${icon('calendar')} الصيانة الوقائية القادمة</h3><span class="spacer"></span>
      <span class="badge b-blue">${k.pm_due_week} خلال 7 أيام</span><a href="#/pm" class="small">إدارة الخطط ←</a></div>
      <div class="card-b tight">${d.upcoming_pm.length ? `<div class="table-wrap"><table class="table"><tbody>${d.upcoming_pm.map(p => `
        <tr><td class="t-title">${e(p.title)}</td><td class="muted">${e(p.asset_name || '—')}</td><td>${fmtDate(p.next_due)}</td>
        <td>${dueIn(p.next_due)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد خطط صيانة وقائية', '', 'repeat')}</div></div>`;
  bindLinks(view());
}

function dueIn(d) {
  const days = Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  if (days < 0) return `<span class="badge b-red">متأخر ${-days} يوم</span>`;
  if (days === 0) return '<span class="badge b-amber">اليوم</span>';
  return `<span class="badge ${days <= 7 ? 'b-amber' : 'b-gray'}">بعد ${days} يوم</span>`;
}

// ======================================================================
// WORK ORDERS LIST
// ======================================================================
async function pageWorkOrders({ requests = false } = {}) {
  setTitle(requests ? 'بلاغات الموظفين' : 'أوامر العمل');
  const hashQ = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  const f = { status: requests ? '' : 'open', priority: '', type: requests ? 'request' : '', assigned_to: '', q: '', overdue: '', ...hashQ };
  const techs = await lookups.techs();

  view().innerHTML = `
    <div class="page-head"><div><h2>${requests ? 'بلاغات الأعطال من الموظفين' : 'أوامر العمل'}</h2>
      <p>${requests ? 'البلاغات المرفوعة من بوابة الموظفين — راجعها وأسندها للفني المناسب' : 'إدارة ومتابعة جميع أوامر الصيانة'}</p></div>
      <span class="spacer"></span>
      <button class="btn" id="exportBtn">${icon('download')} تصدير Excel</button>
      ${requests ? '' : `<button class="btn primary" id="newWo">${icon('plus')} أمر عمل جديد</button>`}
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="search">${icon('search')}<input class="input" id="fq" placeholder="ابحث برقم الأمر أو العنوان أو الأصل..." value="${e(f.q)}"></div>
        <select class="input" id="fstatus">
          <option value="">كل الحالات</option><option value="open">المفتوحة فقط</option>
          ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}
        </select>
        <select class="input" id="fpriority"><option value="">كل الأولويات</option>${Object.entries(PRIORITY).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>
        ${requests ? '' : `<select class="input" id="ftype"><option value="">كل الأنواع</option>${Object.entries(TYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`}
        <select class="input" id="fassigned"><option value="">كل الفنيين</option>${techs.map(t => `<option value="${t.id}">${e(t.name)}</option>`).join('')}</select>
        <label class="check small"><input type="checkbox" id="foverdue" ${f.overdue === '1' ? 'checked' : ''}> المتأخرة فقط</label>
      </div>
      <div id="woTable">${loading()}</div>
    </div>`;
  $('#fstatus').value = f.status; $('#fpriority').value = f.priority; $('#fassigned').value = f.assigned_to;
  if ($('#ftype')) $('#ftype').value = f.type;

  const load = async () => {
    const params = {
      q: $('#fq').value.trim(), status: $('#fstatus').value, priority: $('#fpriority').value,
      type: requests ? 'request' : $('#ftype').value, assigned_to: $('#fassigned').value, overdue: $('#foverdue').checked ? '1' : ''
    };
    const rows = await api.get('/api/work-orders' + qs(params));
    $('#woTable').innerHTML = rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>
      <th>رقم الأمر</th><th>العنوان</th><th>الأصل</th><th>النوع</th><th>الأولوية</th><th>الحالة</th><th>${requests ? 'مقدم البلاغ' : 'الفني'}</th><th>الاستحقاق</th><th>التكلفة</th></tr></thead><tbody>
      ${rows.map(w => `<tr class="clickable" data-link="/work-orders/${w.id}">
        <td class="mono small">${e(w.number)}</td>
        <td><div class="t-title">${e(w.title)}</div>${requests && w.assignee_name ? `<div class="t-sub">أُسند إلى ${e(w.assignee_name)}</div>` : ''}</td>
        <td>${w.asset_name ? `<div>${e(w.asset_name)}</div><div class="t-sub">${e(w.asset_location || '')}</div>` : '<span class="faint">—</span>'}</td>
        <td class="small">${TYPE[w.type]}</td>
        <td>${badge(PRIORITY, w.priority)}</td><td>${badge(STATUS, w.status, true)}</td>
        <td>${requests ? e(w.requester_name || '—') : w.assignee_name ? e(w.assignee_name) : '<span class="badge b-red">غير مُسند</span>'}</td>
        <td class="${w.overdue ? 'overdue-text' : ''}">${fmtDate(w.due_date)}${w.overdue ? `<div class="small">${icon('alert', 'sm')} متأخر</div>` : ''}</td>
        <td class="num">${w.total_cost ? money(w.total_cost) : '—'}</td></tr>`).join('')}
      </tbody></table></div><div class="small faint" style="padding:10px 14px">${rows.length} نتيجة</div>`
      : emptyState('لا توجد نتائج', 'جرّب تغيير معايير البحث', 'search');
    bindLinks($('#woTable'));
  };
  let t;
  $('#fq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $$('.toolbar select, #foverdue').forEach(el => el.addEventListener('change', load));
  $('#newWo')?.addEventListener('click', () => workOrderForm());
  $('#exportBtn').addEventListener('click', () => download('/api/export/work-orders', `work-orders-${today()}.csv`).catch(toastError));
  load();
}

async function workOrderForm(wo = null, presets = {}) {
  const [techs, assets] = await Promise.all([lookups.techs(), lookups.assets()]);
  const v = wo ? { ...wo, checklist: (wo.checklist || []).map(c => c.text).join('\n') } : { type: 'corrective', priority: 'medium', ...presets };
  formModal({
    title: wo ? `تعديل أمر العمل ${wo.number}` : 'أمر عمل جديد', size: 'wide', values: v, submitText: wo ? 'حفظ التعديلات' : 'إنشاء أمر العمل',
    fields: [
      { name: 'title', label: 'عنوان أمر العمل', required: true, full: true, placeholder: 'مثال: المكيف لا يبرد في قاعة الاجتماعات' },
      { name: 'asset_id', label: 'الأصل / المعدة', type: 'select', empty: '— بدون أصل محدد —', options: assets.map(a => [a.id, `${a.code} — ${a.name}`]) },
      { name: 'assigned_to', label: 'إسناد إلى فني', type: 'select', empty: '— لاحقاً —', options: techs.map(t => [t.id, `${t.name}${t.specialty ? ' (' + t.specialty + ')' : ''} — ${t.open_count} مفتوح`]) },
      { name: 'type', label: 'نوع الصيانة', type: 'select', options: Object.entries(TYPE) },
      { name: 'priority', label: 'الأولوية', type: 'select', options: Object.entries(PRIORITY).map(([k, x]) => [k, x[0]]) },
      { name: 'due_date', label: 'تاريخ الاستحقاق', type: 'date', hint: 'اتركه فارغاً ليُحدد تلقائياً حسب الأولوية (SLA)' },
      { name: 'external_cost', label: `تكاليف خارجية (${S.settings.currency})`, type: 'number', min: 0, step: '0.01', hint: 'مقاولين، نقل، خدمات خارجية' },
      { name: 'description', label: 'وصف المشكلة / المطلوب', type: 'textarea', full: true },
      { name: 'checklist', label: 'قائمة الفحص (بند في كل سطر)', type: 'textarea', lines: true, full: true, rows: 4, placeholder: 'فصل الكهرباء\nفحص التوصيلات\nتشغيل تجريبي' }
    ],
    onSubmit: async vals => {
      if (wo) {
        const old = new Map((wo.checklist || []).map(c => [c.text, c.done]));
        vals.checklist = vals.checklist.map(text => ({ text, done: !!old.get(text) }));
        await api.put(`/api/work-orders/${wo.id}`, vals);
        toast('تم حفظ التعديلات');
        route();
      } else {
        const r = await api.post('/api/work-orders', vals);
        toast('تم إنشاء أمر العمل');
        location.hash = `/work-orders/${r.id}`;
      }
      refreshCounts();
    }
  });
}

// ======================================================================
// WORK ORDER DETAIL
// ======================================================================
async function pageWorkOrder(id) {
  const w = await api.get(`/api/work-orders/${id}`);
  setTitle(`أمر العمل ${w.number}`);
  const done = w.checklist.filter(c => c.done).length;
  const closedish = ['closed', 'cancelled'].includes(w.status);

  const actions = [];
  if (w.status === 'completed') actions.push(`<button class="btn success" data-act="approve">${icon('checkCircle')} اعتماد وإغلاق</button>`, `<button class="btn" data-act="reopen">${icon('refresh')} إعادة فتح</button>`);
  if (['new', 'assigned', 'on_hold', 'in_progress'].includes(w.status)) actions.push(`<button class="btn primary" data-act="assign">${icon('user')} ${w.assigned_to ? 'إعادة إسناد' : 'إسناد لفني'}</button>`);
  if (['closed', 'cancelled'].includes(w.status)) actions.push(`<button class="btn" data-act="reopen">${icon('refresh')} إعادة فتح</button>`);

  view().innerHTML = `
    <div class="wo-head">
      <div style="flex:1;min-width:260px">
        <a href="#/work-orders" class="small">${icon('arrowRight', 'sm')} أوامر العمل</a>
        <h2>${e(w.title)}</h2>
        <div class="row wrap"><span class="mono muted">${e(w.number)}</span>${badge(STATUS, w.status)}${badge(PRIORITY, w.priority)}
          <span class="badge b-gray">${TYPE[w.type]}</span>${w.overdue ? `<span class="badge b-red">${icon('alert', 'sm')} متأخر</span>` : ''}</div>
      </div>
      <div class="row wrap no-print">
        ${actions.join('')}
        ${!closedish ? `<button class="btn" data-act="edit">${icon('edit')} تعديل</button>` : ''}
        <button class="btn" data-act="print">${icon('printer')} طباعة</button>
        ${!closedish ? `<button class="btn ghost" data-act="cancel" style="color:var(--danger)">${icon('x')} إلغاء الأمر</button>` : ''}
        ${isAdmin() ? `<button class="btn ghost icon" data-act="delete" title="حذف">${icon('trash')}</button>` : ''}
      </div>
    </div>
    ${w.status === 'on_hold' && w.hold_reason ? `<div class="alert warn" style="margin-bottom:16px">${icon('pause')} معلّق: ${e(w.hold_reason)}</div>` : ''}
    ${w.status === 'completed' ? `<div class="alert info" style="margin-bottom:16px">${icon('checkCircle')} أنجز الفني هذا الأمر وهو بانتظار مراجعتك واعتمادك.</div>` : ''}

    <div class="wo-layout">
      <div class="stack" style="gap:16px">
        <div class="card"><div class="card-h"><h3>التفاصيل</h3></div><div class="card-b">
          <dl class="dl">
            <dt>الأصل</dt><dd>${w.asset_id ? `<a href="#/assets/${w.asset_id}">${e(w.asset_code)} — ${e(w.asset_name)}</a>` : '—'}</dd>
            <dt>الموقع</dt><dd>${e(w.asset_location || '—')}</dd>
            <dt>الفني المسؤول</dt><dd>${w.assignee_name ? e(w.assignee_name) : '<span class="badge b-red">غير مُسند</span>'}</dd>
            ${w.requester_name ? `<dt>مقدم البلاغ</dt><dd>${e(w.requester_name)}</dd>` : ''}
            <dt>تاريخ الإنشاء</dt><dd>${fmtDateTime(w.created_at)}</dd>
            <dt>تاريخ الاستحقاق</dt><dd class="${w.overdue ? 'overdue-text' : ''}">${fmtDate(w.due_date)}</dd>
            <dt>بدء العمل</dt><dd>${fmtDateTime(w.started_at)}</dd>
            <dt>تاريخ الإنجاز</dt><dd>${fmtDateTime(w.completed_at)}</dd>
            ${w.rating ? `<dt>تقييم الجودة</dt><dd class="stars">${'★'.repeat(w.rating)}${'☆'.repeat(5 - w.rating)}</dd>` : ''}
          </dl>
          ${w.description ? `<div style="margin-top:16px"><div class="small muted" style="font-weight:600;margin-bottom:4px">الوصف</div><div style="white-space:pre-wrap">${e(w.description)}</div></div>` : ''}
          ${w.resolution ? `<div style="margin-top:16px;padding:12px;border-radius:10px;background:var(--success-50)"><div class="small" style="font-weight:700;color:var(--success);margin-bottom:4px">${icon('check', 'sm')} العمل المنجز</div><div style="white-space:pre-wrap">${e(w.resolution)}</div></div>` : ''}
        </div></div>

        ${w.checklist.length ? `<div class="card"><div class="card-h"><h3>قائمة الفحص</h3><span class="spacer"></span><span class="small muted">${done} / ${w.checklist.length}</span></div>
          <div class="card-b"><div class="progress" style="margin-bottom:10px"><span style="width:${(done / w.checklist.length) * 100}%"></span></div>
          <div class="checklist">${w.checklist.map((c, i) => `<label class="${c.done ? 'done' : ''}"><input type="checkbox" data-ck="${i}" ${c.done ? 'checked' : ''} ${closedish ? 'disabled' : ''}><span>${e(c.text)}</span></label>`).join('')}</div></div></div>` : ''}

        <div class="card"><div class="card-h"><h3>${icon('package')} قطع الغيار المستخدمة</h3><span class="spacer"></span>
          ${!closedish ? `<button class="btn sm" data-act="addPart">${icon('plus', 'sm')} صرف قطعة</button>` : ''}</div>
          <div class="card-b tight">${w.parts.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>القطعة</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>بواسطة</th><th></th></tr></thead><tbody>
            ${w.parts.map(p => `<tr><td><div class="t-title">${e(p.part_name || 'قطعة محذوفة')}</div><div class="t-sub mono">${e(p.part_code || '')}</div></td>
              <td class="num">${fmtNum(p.qty)} ${e(p.unit || '')}</td><td class="num">${money(p.unit_cost)}</td><td class="num"><b>${money(p.qty * p.unit_cost)}</b></td>
              <td class="small muted">${fmtDate(p.created_at)}</td>
              <td>${!closedish ? `<button class="btn ghost sm icon" data-rmpart="${p.id}" title="إرجاع للمخزون">${icon('x', 'sm')}</button>` : ''}</td></tr>`).join('')}
            </tbody></table></div>` : `<div class="empty" style="padding:24px">${icon('package')}<div class="small">لم تُصرف قطع غيار</div></div>`}</div></div>

        <div class="card"><div class="card-h"><h3>${icon('camera')} الصور</h3><span class="spacer"></span><span class="small muted">${w.photos.length} صورة</span></div>
          <div class="card-b">${w.photos.length ? `<div class="photos">${w.photos.map(p => `<a href="/uploads/${e(p.file)}" target="_blank" rel="noopener"><img src="/uploads/${e(p.file)}" alt="" loading="lazy"><span class="tag">${{ before: 'قبل', during: 'أثناء', after: 'بعد' }[p.stage] || ''}</span></a>`).join('')}</div>`
            : '<div class="small faint">لا توجد صور مرفقة. يرفع الفنيون الصور من بوابة الموظفين.</div>'}</div></div>
      </div>

      <div class="stack" style="gap:16px">
        <div class="card"><div class="card-h"><h3>${icon('dollar')} التكاليف</h3></div><div class="card-b">
          <div class="cost-box">
            <div><small>العمالة (${fmtNum(w.labor_hours)} ساعة)</small><b class="num">${money(w.labor_cost)}</b></div>
            <div><small>قطع الغيار</small><b class="num">${money(w.parts_cost)}</b></div>
            <div><small>تكاليف خارجية</small><b class="num">${money(w.external_cost)}</b></div>
            <div><small>ساعات العمل الفعلية</small><b class="num">${fmtNum(w.labor_hours)} س</b></div>
            <div class="total"><small>إجمالي التكلفة</small><b class="num">${money(w.total_cost)}</b></div>
          </div>
          ${w.time_logs.length ? `<div style="margin-top:14px"><div class="small muted" style="font-weight:600;margin-bottom:6px">سجل الوقت</div>
            ${w.time_logs.map(t => `<div class="row small" style="padding:4px 0;border-bottom:1px dashed var(--border)"><span>${e(t.user_name || '')}</span><span class="spacer"></span>
              <span class="faint">${fmtDateTime(t.started_at)}</span>${t.ended_at ? `<b class="num">${fmtNum(Math.max(0, Math.round((new Date(t.ended_at) - new Date(t.started_at)) / 360000) / 10))} س</b>` : '<span class="badge b-amber">يعمل الآن</span>'}</div>`).join('')}</div>` : ''}
        </div></div>

        <div class="card"><div class="card-h"><h3>${icon('message')} النشاط والتعليقات</h3></div><div class="card-b">
          <form id="commentForm" class="stack no-print" style="gap:8px;margin-bottom:10px">
            <textarea class="input" name="body" rows="2" style="min-height:64px" placeholder="اكتب تعليقاً أو توجيهاً للفني..."></textarea>
            <div><button class="btn primary sm" type="submit">${icon('message', 'sm')} إرسال</button></div>
          </form>
          <div class="timeline">${[...w.comments].reverse().map(c => `
            <div class="tl-item ${c.system ? 'sys' : ''}">
              <div class="tl-av ${c.system ? 'sys' : ''}">${c.system ? icon('clock', 'sm') : e(initials(c.user_name))}</div>
              <div class="tl-body"><div class="tl-meta"><b style="color:var(--text)">${e(c.user_name || 'النظام')}</b> · ${timeAgo(c.created_at)}</div>
              <div class="tl-text">${e(c.body)}</div></div></div>`).join('')}</div>
        </div></div>
      </div>
    </div>`;

  // --- bindings ---
  const act = async a => {
    try {
      if (a === 'edit') return workOrderForm(w);
      if (a === 'print') return printWorkOrder(w);
      if (a === 'assign') return assignDialog(w);
      if (a === 'addPart') return addPartDialog(w);
      if (a === 'approve') return approveDialog(w);
      if (a === 'reopen') {
        if (!await confirmDialog('سيتم إعادة فتح أمر العمل وإرجاعه للفني.', { okText: 'إعادة فتح' })) return;
        await api.put(`/api/work-orders/${w.id}`, { status: w.assigned_to ? 'assigned' : 'new' });
        toast('تمت إعادة فتح الأمر');
      }
      if (a === 'cancel') {
        if (!await confirmDialog('هل تريد إلغاء أمر العمل هذا؟', { okText: 'إلغاء الأمر', danger: true })) return;
        await api.put(`/api/work-orders/${w.id}`, { status: 'cancelled' });
        toast('تم إلغاء الأمر');
      }
      if (a === 'delete') {
        if (!await confirmDialog('سيتم حذف أمر العمل نهائياً مع إرجاع القطع المصروفة للمخزون. لا يمكن التراجع.', { okText: 'حذف نهائي', danger: true })) return;
        await api.del(`/api/work-orders/${w.id}`);
        toast('تم حذف الأمر');
        location.hash = '/work-orders';
        return;
      }
      refreshCounts();
      route();
    } catch (x) { toastError(x); }
  };
  $$('[data-act]').forEach(b => b.addEventListener('click', () => act(b.dataset.act)));
  $$('[data-ck]').forEach(c => c.addEventListener('change', async () => {
    try { await api.post(`/api/work-orders/${w.id}/checklist`, { index: Number(c.dataset.ck), done: c.checked }); route(); } catch (x) { toastError(x); }
  }));
  $$('[data-rmpart]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmDialog('سيتم حذف القطعة من أمر العمل وإرجاعها للمخزون.', { okText: 'إرجاع' })) return;
    try { await api.del(`/api/work-orders/${w.id}/parts/${b.dataset.rmpart}`); toast('تم إرجاع القطعة للمخزون'); route(); } catch (x) { toastError(x); }
  }));
  $('#commentForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = ev.target.elements.body.value.trim();
    if (!body) return;
    try { await api.post(`/api/work-orders/${w.id}/comments`, { body }); route(); } catch (x) { toastError(x); }
  });
}

async function assignDialog(w) {
  const techs = await lookups.techs();
  formModal({
    title: 'إسناد أمر العمل', size: 'narrow', values: { assigned_to: w.assigned_to || '' }, submitText: 'إسناد',
    fields: [{ name: 'assigned_to', label: 'الفني', type: 'select', required: true, full: true, empty: '— اختر —',
      options: techs.map(t => [t.id, `${t.name}${t.specialty ? ' — ' + t.specialty : ''} (${t.open_count} مفتوح)`]) }],
    onSubmit: async v => { await api.put(`/api/work-orders/${w.id}`, { assigned_to: v.assigned_to }); toast('تم الإسناد وإشعار الفني'); refreshCounts(); route(); }
  });
}

async function addPartDialog(w) {
  const parts = (await lookups.parts()).filter(p => p.qty > 0);
  formModal({
    title: 'صرف قطعة غيار لأمر العمل', size: 'narrow', submitText: 'صرف',
    fields: [
      { name: 'part_id', label: 'القطعة', type: 'select', required: true, full: true, empty: '— اختر —', options: parts.map(p => [p.id, `${p.name} (${p.code}) — متوفر ${fmtNum(p.qty)} ${p.unit || ''}`]) },
      { name: 'qty', label: 'الكمية', type: 'number', required: true, full: true, min: 0, step: '0.01', default: 1 }
    ],
    onSubmit: async v => { await api.post(`/api/work-orders/${w.id}/parts`, v); toast('تم صرف القطعة وتحديث المخزون'); route(); }
  });
}

function approveDialog(w) {
  let rating = 5;
  modal({
    title: 'اعتماد وإغلاق أمر العمل', size: 'narrow',
    body: `<div class="stack"><div class="muted">قيّم جودة العمل المنجز من الفني <b>${e(w.assignee_name || '')}</b>:</div>
      <div class="rating-pick">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-r="${n}" class="on">★</button>`).join('')}</div>
      <div class="field"><label>ملاحظات (اختياري)</label><textarea class="input" id="apNote" rows="2"></textarea></div></div>`,
    footer: `<button class="btn success" data-ok>${icon('checkCircle')} اعتماد وإغلاق</button><button class="btn" data-close>إلغاء</button>`,
    onMount: (root, close) => {
      const paint = () => $$('[data-r]', root).forEach(b => b.classList.toggle('on', Number(b.dataset.r) <= rating));
      $$('[data-r]', root).forEach(b => b.addEventListener('click', () => { rating = Number(b.dataset.r); paint(); }));
      $('[data-ok]', root).addEventListener('click', async () => {
        try {
          await api.put(`/api/work-orders/${w.id}`, { status: 'closed', rating });
          const note = $('#apNote', root).value.trim();
          if (note) await api.post(`/api/work-orders/${w.id}/comments`, { body: note });
          close(); toast('تم اعتماد وإغلاق أمر العمل'); refreshCounts(); route();
        } catch (x) { toastError(x); }
      });
    }
  });
}

function printWorkOrder(w) {
  const s = S.settings;
  const doc = document.createElement('div');
  doc.className = 'print-doc';
  doc.innerHTML = `
    <div class="pd-head"><div><h1>${e(s.company_name)}</h1><div>${e(s.company_subtitle || '')}</div></div>
      <div style="text-align:left"><h1>أمر عمل صيانة</h1><div class="mono">${e(w.number)}</div></div></div>
    <table>
      <tr><th>العنوان</th><td colspan="3">${e(w.title)}</td></tr>
      <tr><th>الأصل</th><td>${e(w.asset_code || '')} ${e(w.asset_name || '—')}</td><th>الموقع</th><td>${e(w.asset_location || '—')}</td></tr>
      <tr><th>النوع</th><td>${TYPE[w.type]}</td><th>الأولوية</th><td>${PRIORITY[w.priority][0]}</td></tr>
      <tr><th>الحالة</th><td>${STATUS[w.status][0]}</td><th>الفني</th><td>${e(w.assignee_name || '—')}</td></tr>
      <tr><th>تاريخ الإنشاء</th><td>${fmtDateTime(w.created_at)}</td><th>الاستحقاق</th><td>${fmtDate(w.due_date)}</td></tr>
      <tr><th>تاريخ الإنجاز</th><td>${fmtDateTime(w.completed_at)}</td><th>ساعات العمل</th><td>${fmtNum(w.labor_hours)}</td></tr>
      <tr><th>الوصف</th><td colspan="3" style="white-space:pre-wrap">${e(w.description || '')}</td></tr>
      <tr><th>العمل المنجز</th><td colspan="3" style="white-space:pre-wrap;height:60px">${e(w.resolution || '')}</td></tr>
    </table>
    ${w.checklist.length ? `<b>قائمة الفحص</b><table>${w.checklist.map(c => `<tr><td style="width:40px;text-align:center">${c.done ? '☑' : '☐'}</td><td>${e(c.text)}</td></tr>`).join('')}</table>` : ''}
    ${w.parts.length ? `<b>قطع الغيار</b><table><tr><th>القطعة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>${w.parts.map(p => `<tr><td>${e(p.part_name || '')}</td><td>${fmtNum(p.qty)}</td><td>${money(p.unit_cost)}</td><td>${money(p.qty * p.unit_cost)}</td></tr>`).join('')}</table>` : ''}
    <table><tr><th>العمالة</th><td>${money(w.labor_cost)}</td><th>قطع الغيار</th><td>${money(w.parts_cost)}</td></tr>
      <tr><th>تكاليف خارجية</th><td>${money(w.external_cost)}</td><th>الإجمالي</th><td><b>${money(w.total_cost)}</b></td></tr></table>
    <div class="sign"><div>توقيع الفني</div><div>توقيع المشرف</div><div>توقيع مستلم العمل</div></div>
    <div style="margin-top:20px;font-size:11px;color:#666">طُبع في ${fmtDateTime(new Date().toISOString())}</div>`;
  document.body.appendChild(doc);
  document.body.classList.add('printing');
  const cleanup = () => { doc.remove(); document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => { window.print(); setTimeout(cleanup, 500); }, 50);
}

// ======================================================================
// ASSETS
// ======================================================================
async function pageAssets() {
  setTitle('الأصول والمعدات');
  view().innerHTML = `
    <div class="page-head"><div><h2>الأصول والمعدات</h2><p>سجل كامل للمعدات مع تاريخ الصيانة والتكاليف لكل أصل</p></div><span class="spacer"></span>
      <button class="btn" id="expAssets">${icon('download')} تصدير</button>
      <button class="btn primary" id="newAsset">${icon('plus')} إضافة أصل</button></div>
    <div class="card"><div class="toolbar">
      <div class="search">${icon('search')}<input class="input" id="aq" placeholder="ابحث بالاسم أو الرمز أو الموقع..."></div>
      <select class="input" id="astatus"><option value="">كل الحالات</option>${Object.entries(ASSET_STATUS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>
      <select class="input" id="acat"><option value="">كل الفئات</option></select>
    </div><div id="aTable">${loading()}</div></div>`;
  const meta = await api.get('/api/assets/meta');
  $('#acat').innerHTML += meta.categories.map(c => `<option>${e(c)}</option>`).join('');
  const load = async () => {
    const rows = await api.get('/api/assets' + qs({ q: $('#aq').value.trim(), status: $('#astatus').value, category: $('#acat').value }));
    $('#aTable').innerHTML = rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>
      <th>الرمز</th><th>الأصل</th><th>الفئة</th><th>الموقع</th><th>الحالة</th><th>الأهمية</th><th>أوامر مفتوحة</th><th>تكلفة الصيانة</th><th>الضمان</th></tr></thead><tbody>
      ${rows.map(a => `<tr class="clickable" data-link="/assets/${a.id}">
        <td class="mono small">${e(a.code)}</td><td><div class="t-title">${e(a.name)}</div><div class="t-sub">${e([a.brand, a.model].filter(Boolean).join(' · '))}</div></td>
        <td>${e(a.category || '—')}</td><td class="small">${e(a.location || '—')}</td><td>${badge(ASSET_STATUS, a.status)}</td><td>${badge(CRITICALITY, a.criticality)}</td>
        <td>${a.open_wo ? `<span class="badge b-amber">${a.open_wo}</span>` : '<span class="faint">0</span>'} <span class="small faint">/ ${a.total_wo}</span></td>
        <td class="num">${money(a.maintenance_cost)}</td>
        <td class="small">${a.warranty_end ? (a.warranty_end >= today() ? `<span class="badge b-green">حتى ${fmtDate(a.warranty_end)}</span>` : '<span class="badge b-gray">منتهي</span>') : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : emptyState('لا توجد أصول', 'أضف أول معدة لبدء تتبع صيانتها', 'cpu');
    bindLinks($('#aTable'));
  };
  let t;
  $('#aq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $('#astatus').addEventListener('change', load); $('#acat').addEventListener('change', load);
  $('#newAsset').addEventListener('click', () => assetForm());
  $('#expAssets').addEventListener('click', () => download('/api/export/assets', `assets-${today()}.csv`).catch(toastError));
  load();
}

async function assetForm(a = null) {
  const meta = await api.get('/api/assets/meta');
  formModal({
    title: a ? 'تعديل بيانات الأصل' : 'إضافة أصل جديد', size: 'wide', values: a || { status: 'operational', criticality: 'medium' },
    fields: [
      { name: 'code', label: 'رمز الأصل', required: true, placeholder: 'AC-001', dir: 'ltr' },
      { name: 'name', label: 'اسم الأصل', required: true },
      { name: 'category', label: 'الفئة', placeholder: meta.categories.slice(0, 3).join('، ') || 'تكييف، كهرباء...' },
      { name: 'location', label: 'الموقع', placeholder: meta.locations[0] || 'المبنى الرئيسي - الدور 1' },
      { name: 'brand', label: 'الشركة المصنعة' }, { name: 'model', label: 'الموديل' },
      { name: 'serial', label: 'الرقم التسلسلي', dir: 'ltr' },
      { name: 'status', label: 'الحالة', type: 'select', options: Object.entries(ASSET_STATUS).map(([k, v]) => [k, v[0]]) },
      { name: 'criticality', label: 'درجة الأهمية', type: 'select', options: Object.entries(CRITICALITY).map(([k, v]) => [k, v[0]]) },
      { name: 'purchase_cost', label: `تكلفة الشراء (${S.settings.currency})`, type: 'number', min: 0 },
      { name: 'purchase_date', label: 'تاريخ الشراء', type: 'date' }, { name: 'warranty_end', label: 'نهاية الضمان', type: 'date' },
      { name: 'notes', label: 'ملاحظات', type: 'textarea', full: true, rows: 3 }
    ],
    onSubmit: async v => {
      if (a) { await api.put(`/api/assets/${a.id}`, v); toast('تم حفظ التعديلات'); route(); }
      else { const r = await api.post('/api/assets', v); toast('تمت إضافة الأصل'); location.hash = `/assets/${r.id}`; }
    }
  });
}

async function pageAsset(id) {
  const a = await api.get(`/api/assets/${id}`);
  setTitle(a.name);
  view().innerHTML = `
    <div class="wo-head"><div style="flex:1">
      <a href="#/assets" class="small">${icon('arrowRight', 'sm')} الأصول</a>
      <h2>${e(a.name)}</h2><div class="row wrap"><span class="mono muted">${e(a.code)}</span>${badge(ASSET_STATUS, a.status)}${badge(CRITICALITY, a.criticality)}</div></div>
      <div class="row wrap"><button class="btn primary" id="aWo">${icon('wrench')} أمر عمل لهذا الأصل</button>
        <button class="btn" id="aEdit">${icon('edit')} تعديل</button>
        ${isAdmin() ? `<button class="btn ghost icon" id="aDel" title="حذف">${icon('trash')}</button>` : ''}</div></div>
    <div class="kpis" style="margin-bottom:16px">
      ${kpiCard('إجمالي تكلفة الصيانة', money(a.stats.total_cost), `تكلفة الشراء: ${money(a.purchase_cost)}`, 'dollar', 'primary')}
      ${kpiCard('عدد الأعطال', fmtNum(a.stats.failures), `من أصل ${a.work_orders.length} أمر عمل`, 'alert', 'danger')}
      ${kpiCard('متوسط زمن الإصلاح', a.stats.mttr_hours != null ? `${fmtNum(a.stats.mttr_hours)} س` : '—', 'MTTR', 'clock', 'warning')}
      ${kpiCard('خطط وقائية', fmtNum(a.pm_plans.length), a.pm_plans[0] ? `القادمة: ${fmtDate(a.pm_plans[0].next_due)}` : 'لا توجد خطط', 'repeat', 'success')}
    </div>
    <div class="wo-layout">
      <div class="card"><div class="card-h"><h3>سجل الصيانة</h3></div><div class="card-b tight">
        ${a.work_orders.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>الأمر</th><th>النوع</th><th>الحالة</th><th>الفني</th><th>التاريخ</th><th>التكلفة</th></tr></thead><tbody>
        ${a.work_orders.map(w => `<tr class="clickable" data-link="/work-orders/${w.id}"><td><div class="t-title">${e(w.title)}</div><div class="t-sub mono">${e(w.number)}</div></td>
          <td class="small">${TYPE[w.type]}</td><td>${badge(STATUS, w.status, true)}</td><td>${e(w.assignee_name || '—')}</td><td class="small">${fmtDate(w.created_at)}</td><td class="num">${money(w.total_cost)}</td></tr>`).join('')}
        </tbody></table></div>` : emptyState('لا يوجد سجل صيانة', '', 'wrench')}</div></div>
      <div class="card"><div class="card-h"><h3>بيانات الأصل</h3></div><div class="card-b"><dl class="dl">
        <dt>الفئة</dt><dd>${e(a.category || '—')}</dd><dt>الموقع</dt><dd>${e(a.location || '—')}</dd>
        <dt>الشركة المصنعة</dt><dd>${e(a.brand || '—')}</dd><dt>الموديل</dt><dd>${e(a.model || '—')}</dd>
        <dt>الرقم التسلسلي</dt><dd class="mono">${e(a.serial || '—')}</dd><dt>تاريخ الشراء</dt><dd>${fmtDate(a.purchase_date)}</dd>
        <dt>نهاية الضمان</dt><dd>${fmtDate(a.warranty_end)}</dd><dt>أُضيف في</dt><dd>${fmtDate(a.created_at)}</dd></dl>
        ${a.notes ? `<div style="margin-top:12px;white-space:pre-wrap" class="muted">${e(a.notes)}</div>` : ''}</div></div>
    </div>`;
  bindLinks(view());
  $('#aEdit').addEventListener('click', () => assetForm(a));
  $('#aWo').addEventListener('click', () => workOrderForm(null, { asset_id: a.id }));
  $('#aDel')?.addEventListener('click', async () => {
    if (!await confirmDialog('سيتم حذف الأصل نهائياً (تبقى أوامر العمل المرتبطة بدون أصل).', { okText: 'حذف', danger: true })) return;
    try { await api.del(`/api/assets/${a.id}`); toast('تم حذف الأصل'); location.hash = '/assets'; } catch (x) { toastError(x); }
  });
}

// ======================================================================
// PREVENTIVE MAINTENANCE
// ======================================================================
const FREQ = [[7, 'أسبوعي'], [14, 'كل أسبوعين'], [30, 'شهري'], [60, 'كل شهرين'], [90, 'ربع سنوي'], [180, 'نصف سنوي'], [365, 'سنوي']];
const freqLabel = d => (FREQ.find(f => f[0] === d) || [0, `كل ${d} يوم`])[1];

async function pagePm() {
  setTitle('الصيانة الوقائية');
  const plans = await api.get('/api/pm');
  view().innerHTML = `
    <div class="page-head"><div><h2>خطط الصيانة الوقائية</h2><p>يولّد النظام أوامر العمل تلقائياً قبل موعد الاستحقاق ويسندها للفني المحدد</p></div><span class="spacer"></span>
      <button class="btn primary" id="newPm">${icon('plus')} خطة جديدة</button></div>
    <div class="card"><div class="card-b tight">${plans.length ? `<div class="table-wrap"><table class="table"><thead><tr>
      <th>الخطة</th><th>الأصل</th><th>التكرار</th><th>الموعد القادم</th><th>الفني</th><th>البنود</th><th>أوامر مولّدة</th><th>الحالة</th><th></th></tr></thead><tbody>
      ${plans.map(p => `<tr>
        <td><div class="t-title">${e(p.title)}</div><div class="t-sub">تنبيه قبل ${p.lead_days} أيام</div></td>
        <td>${p.asset_name ? `<a href="#/assets/${p.asset_id}">${e(p.asset_name)}</a>` : '—'}</td>
        <td><span class="badge b-blue">${icon('repeat', 'sm')} ${freqLabel(p.frequency_days)}</span></td>
        <td>${fmtDate(p.next_due)}<div>${p.active ? dueIn(p.next_due) : ''}</div></td>
        <td>${e(p.assignee_name || '—')}</td><td class="num">${p.checklist.length}</td><td class="num">${p.generated_count}</td>
        <td>${p.active ? '<span class="badge b-green">فعّالة</span>' : '<span class="badge b-gray">موقوفة</span>'}</td>
        <td><div class="row"><button class="btn sm" data-gen="${p.id}" title="توليد أمر عمل الآن">${icon('zap', 'sm')} توليد</button>
          <button class="btn ghost sm icon" data-edit="${p.id}">${icon('edit', 'sm')}</button>
          <button class="btn ghost sm icon" data-del="${p.id}">${icon('trash', 'sm')}</button></div></td></tr>`).join('')}
      </tbody></table></div>` : emptyState('لا توجد خطط صيانة وقائية', 'الصيانة الوقائية تقلل الأعطال المفاجئة وتطيل عمر المعدات', 'repeat')}</div></div>`;
  $('#newPm').addEventListener('click', () => pmForm());
  $$('[data-edit]').forEach(b => b.addEventListener('click', () => pmForm(plans.find(p => p.id === Number(b.dataset.edit)))));
  $$('[data-gen]').forEach(b => b.addEventListener('click', async () => {
    try { const r = await api.post(`/api/pm/${b.dataset.gen}/generate`); toast('تم توليد أمر العمل'); location.hash = `/work-orders/${r.id}`; } catch (x) { toastError(x); }
  }));
  $$('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmDialog('حذف خطة الصيانة؟ (أوامر العمل السابقة لن تُحذف)', { okText: 'حذف', danger: true })) return;
    try { await api.del(`/api/pm/${b.dataset.del}`); toast('تم حذف الخطة'); route(); } catch (x) { toastError(x); }
  }));
}

async function pmForm(p = null) {
  const [assets, techs] = await Promise.all([lookups.assets(), lookups.techs()]);
  const isPreset = !p || FREQ.some(f => f[0] === p.frequency_days);
  formModal({
    title: p ? 'تعديل خطة الصيانة' : 'خطة صيانة وقائية جديدة', size: 'wide',
    values: p ? { ...p, checklist: p.checklist.join('\n'), freq_preset: isPreset ? p.frequency_days : 'custom', active: !!p.active } : { frequency_days: 30, freq_preset: 30, next_due: today(), lead_days: 3, priority: 'medium', active: true },
    fields: [
      { name: 'title', label: 'عنوان الخطة', required: true, full: true, placeholder: 'تنظيف وتغيير فلاتر المكيفات' },
      { name: 'asset_id', label: 'الأصل', type: 'select', empty: '— بدون —', options: assets.map(a => [a.id, `${a.code} — ${a.name}`]) },
      { name: 'assigned_to', label: 'الفني المسؤول', type: 'select', empty: '— بدون —', options: techs.map(t => [t.id, t.name]) },
      { name: 'freq_preset', label: 'التكرار', type: 'select', options: [...FREQ, ['custom', 'مخصص (بالأيام)']] },
      { name: 'frequency_days', label: 'عدد الأيام (للتكرار المخصص)', type: 'number', min: 1 },
      { name: 'next_due', label: 'الموعد القادم', type: 'date', required: true },
      { name: 'lead_days', label: 'توليد الأمر قبل الموعد بـ (أيام)', type: 'number', min: 0 },
      { name: 'priority', label: 'الأولوية', type: 'select', options: Object.entries(PRIORITY).map(([k, x]) => [k, x[0]]) },
      { name: 'active', label: 'الخطة فعّالة', type: 'checkbox' },
      { name: 'description', label: 'الوصف / التعليمات', type: 'textarea', full: true, rows: 2 },
      { name: 'checklist', label: 'بنود الفحص (بند في كل سطر)', type: 'textarea', lines: true, full: true, rows: 5 }
    ],
    onSubmit: async v => {
      if (v.freq_preset !== 'custom') v.frequency_days = Number(v.freq_preset);
      delete v.freq_preset;
      if (p) await api.put(`/api/pm/${p.id}`, v); else await api.post('/api/pm', v);
      toast('تم حفظ الخطة'); route();
    }
  });
}

// ======================================================================
// PARTS / INVENTORY
// ======================================================================
async function pageParts() {
  setTitle('قطع الغيار والمخزون');
  view().innerHTML = `
    <div class="page-head"><div><h2>قطع الغيار والمخزون</h2><p>تتبع الكميات، تنبيهات الحد الأدنى، وسجل الحركات</p></div><span class="spacer"></span>
      <button class="btn" id="expParts">${icon('download')} تصدير</button>
      <button class="btn primary" id="newPart">${icon('plus')} قطعة جديدة</button></div>
    <div class="kpis" id="pKpis" style="margin-bottom:16px"></div>
    <div class="card"><div class="toolbar">
      <div class="search">${icon('search')}<input class="input" id="pq" placeholder="ابحث بالاسم أو الرمز..."></div>
      <label class="check small"><input type="checkbox" id="plow"> تحت الحد الأدنى فقط</label>
    </div><div id="pTable">${loading()}</div></div>`;
  const load = async () => {
    const rows = await api.get('/api/parts' + qs({ q: $('#pq').value.trim(), low: $('#plow').checked ? '1' : '' }));
    if (!$('#pq').value && !$('#plow').checked) {
      const value = rows.reduce((s, p) => s + p.qty * p.unit_cost, 0);
      const low = rows.filter(p => p.qty <= p.min_qty).length;
      $('#pKpis').innerHTML = kpiCard('عدد الأصناف', fmtNum(rows.length), '', 'box', 'primary') +
        kpiCard('قيمة المخزون', money(value), '', 'dollar', 'success') +
        kpiCard('تحت الحد الأدنى', fmtNum(low), 'تحتاج إعادة طلب', 'alert', low ? 'danger' : 'success');
    }
    $('#pTable').innerHTML = rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>
      <th>الرمز</th><th>القطعة</th><th>الفئة</th><th>الكمية</th><th>الحد الأدنى</th><th>سعر الوحدة</th><th>القيمة</th><th>الموقع</th><th></th></tr></thead><tbody>
      ${rows.map(p => `<tr><td class="mono small">${e(p.code)}</td><td><div class="t-title">${e(p.name)}</div><div class="t-sub">${e(p.supplier || '')}</div></td>
        <td>${e(p.category || '—')}</td>
        <td><b class="num" style="color:${p.qty <= p.min_qty ? 'var(--danger)' : 'inherit'}">${fmtNum(p.qty)}</b> <span class="small faint">${e(p.unit || '')}</span>
          ${p.qty <= p.min_qty ? `<div><span class="badge b-red">${icon('alert', 'sm')} أعد الطلب</span></div>` : ''}</td>
        <td class="num">${fmtNum(p.min_qty)}</td><td class="num">${money(p.unit_cost)}</td><td class="num">${money(p.qty * p.unit_cost)}</td><td class="small">${e(p.location || '—')}</td>
        <td><div class="row"><button class="btn sm" data-adj="${p.id}">${icon('repeat', 'sm')} حركة</button>
          <button class="btn ghost sm icon" data-hist="${p.id}" title="سجل الحركات">${icon('log', 'sm')}</button>
          <button class="btn ghost sm icon" data-edit="${p.id}">${icon('edit', 'sm')}</button>
          ${isAdmin() ? `<button class="btn ghost sm icon" data-del="${p.id}">${icon('trash', 'sm')}</button>` : ''}</div></td></tr>`).join('')}
      </tbody></table></div>` : emptyState('لا توجد قطع', '', 'box');
    const find = id => rows.find(p => p.id === Number(id));
    $$('[data-edit]', $('#pTable')).forEach(b => b.addEventListener('click', () => partForm(find(b.dataset.edit))));
    $$('[data-adj]', $('#pTable')).forEach(b => b.addEventListener('click', () => adjustDialog(find(b.dataset.adj), load)));
    $$('[data-hist]', $('#pTable')).forEach(b => b.addEventListener('click', () => historyDialog(find(b.dataset.hist))));
    $$('[data-del]', $('#pTable')).forEach(b => b.addEventListener('click', async () => {
      if (!await confirmDialog('حذف هذه القطعة نهائياً؟', { okText: 'حذف', danger: true })) return;
      try { await api.del(`/api/parts/${b.dataset.del}`); toast('تم الحذف'); load(); } catch (x) { toastError(x); }
    }));
  };
  let t;
  $('#pq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $('#plow').addEventListener('change', load);
  $('#newPart').addEventListener('click', () => partForm());
  $('#expParts').addEventListener('click', () => download('/api/export/parts', `parts-${today()}.csv`).catch(toastError));
  load();
}

function partForm(p = null) {
  formModal({
    title: p ? 'تعديل القطعة' : 'إضافة قطعة غيار', size: 'wide', values: p || { unit: 'قطعة' },
    fields: [
      { name: 'code', label: 'رمز القطعة', required: true, dir: 'ltr' }, { name: 'name', label: 'اسم القطعة', required: true },
      { name: 'category', label: 'الفئة' }, { name: 'unit', label: 'وحدة القياس' },
      ...(p ? [] : [{ name: 'qty', label: 'الكمية الافتتاحية', type: 'number', min: 0, default: 0 }]),
      { name: 'min_qty', label: 'الحد الأدنى للتنبيه', type: 'number', min: 0 },
      { name: 'unit_cost', label: `سعر الوحدة (${S.settings.currency})`, type: 'number', min: 0, step: '0.01' },
      { name: 'location', label: 'موقع التخزين' }, { name: 'supplier', label: 'المورد' }
    ],
    onSubmit: async v => {
      if (p) await api.put(`/api/parts/${p.id}`, v); else await api.post('/api/parts', v);
      toast('تم الحفظ'); route();
    }
  });
}

function adjustDialog(p, reload) {
  formModal({
    title: `حركة مخزون — ${p.name}`, size: 'narrow', submitText: 'تسجيل الحركة', values: { kind: 'in' },
    fields: [
      { name: 'html', type: 'html', full: true, html: `<div class="alert info">الكمية الحالية: <b class="num">${fmtNum(p.qty)} ${e(p.unit || '')}</b></div>` },
      { name: 'kind', label: 'نوع الحركة', type: 'select', full: true, options: [['in', 'توريد / إضافة'], ['out', 'صرف / خصم'], ['set', 'جرد (تعيين الكمية الفعلية)']] },
      { name: 'qty', label: 'الكمية', type: 'number', min: 0, step: '0.01', required: true, full: true },
      { name: 'reason', label: 'السبب / المرجع', full: true, placeholder: 'رقم فاتورة التوريد...' }
    ],
    onSubmit: async v => {
      const q = Number(v.qty);
      const change = v.kind === 'in' ? q : v.kind === 'out' ? -q : q - p.qty;
      if (!change) throw new Error('لا يوجد تغيير في الكمية');
      await api.post(`/api/parts/${p.id}/adjust`, { qty_change: change, reason: v.reason || (v.kind === 'set' ? 'تسوية جرد' : '') });
      toast('تم تحديث المخزون'); reload(); refreshCounts();
    }
  });
}

async function historyDialog(p) {
  const rows = await api.get(`/api/parts/${p.id}/movements`);
  modal({
    title: `سجل حركات: ${p.name}`, size: 'wide',
    body: rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>التاريخ</th><th>الحركة</th><th>السبب</th><th>أمر العمل</th><th>المستخدم</th></tr></thead><tbody>
      ${rows.map(m => `<tr><td class="small">${fmtDateTime(m.created_at)}</td>
        <td><b class="num" style="color:${m.qty_change > 0 ? 'var(--success)' : 'var(--danger)'}">${m.qty_change > 0 ? '+' : ''}${fmtNum(m.qty_change)}</b></td>
        <td>${e(m.reason || '')}</td><td class="mono small">${m.wo_number ? `<a href="#/work-orders/${m.work_order_id}" data-close>${e(m.wo_number)}</a>` : '—'}</td><td>${e(m.user_name || '')}</td></tr>`).join('')}
      </tbody></table></div>` : emptyState('لا توجد حركات')
  });
}

// ======================================================================
// TEAM
// ======================================================================
async function pageTeam() {
  setTitle('فريق العمل');
  const users = await api.get('/api/users');
  view().innerHTML = `
    <div class="page-head"><div><h2>فريق العمل والصلاحيات</h2><p>المدراء والمشرفون يدخلون بوابة الإدارة — الفنيون/الموظفون يدخلون بوابة الموظفين</p></div><span class="spacer"></span>
      ${isAdmin() ? `<button class="btn primary" id="newUser">${icon('plus')} إضافة مستخدم</button>` : ''}</div>
    <div class="card"><div class="card-b tight"><div class="table-wrap"><table class="table"><thead><tr>
      <th>الاسم</th><th>اسم المستخدم</th><th>الصلاحية</th><th>التخصص / القسم</th><th>الجوال</th><th>مفتوح</th><th>منجز</th><th>التقييم</th><th>آخر دخول</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr style="${u.active ? '' : 'opacity:.55'}">
        <td><div class="row"><div class="avatar">${e(initials(u.name))}</div><div><div class="t-title">${e(u.name)}</div>${u.active ? '' : '<span class="badge b-gray">موقوف</span>'}</div></div></td>
        <td class="mono small">${e(u.username)}</td><td>${badge(ROLE, u.role)}</td>
        <td>${e(u.specialty || '—')}<div class="t-sub">${e(u.department || '')}</div></td><td class="mono small">${e(u.phone || '—')}</td>
        <td class="num">${u.role === 'technician' ? u.open_count : '—'}</td><td class="num">${u.role === 'technician' ? u.done_count : '—'}</td>
        <td>${u.avg_rating ? `<span class="stars">★</span> ${u.avg_rating}` : '—'}</td>
        <td class="small muted">${u.last_login ? timeAgo(u.last_login) : 'لم يدخل بعد'}</td>
        <td>${isAdmin() ? `<div class="row"><button class="btn ghost sm icon" data-edit="${u.id}">${icon('edit', 'sm')}</button>
          ${u.id !== S.me.id ? `<button class="btn ghost sm icon" data-del="${u.id}">${icon('trash', 'sm')}</button>` : ''}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div></div></div>`;
  $('#newUser')?.addEventListener('click', () => userForm());
  $$('[data-edit]').forEach(b => b.addEventListener('click', () => userForm(users.find(u => u.id === Number(b.dataset.edit)))));
  $$('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmDialog('حذف المستخدم؟ إذا كان لديه سجل أوامر عمل سيتم إيقاف حسابه بدلاً من حذفه.', { okText: 'متابعة', danger: true })) return;
    try { const r = await api.del(`/api/users/${b.dataset.del}`); toast(r.deactivated ? 'تم إيقاف الحساب (لديه سجل عمل)' : 'تم الحذف'); route(); } catch (x) { toastError(x); }
  }));
}

function userForm(u = null) {
  formModal({
    title: u ? `تعديل المستخدم: ${u.name}` : 'إضافة مستخدم', size: 'wide', values: u ? { ...u, active: !!u.active } : { role: 'technician', active: true, hourly_rate: S.settings.default_hourly_rate },
    fields: [
      { name: 'name', label: 'الاسم الكامل', required: true },
      { name: 'username', label: 'اسم المستخدم (للدخول)', required: true, dir: 'ltr', hint: 'أحرف إنجليزية وأرقام' },
      { name: 'role', label: 'الصلاحية', type: 'select', options: [['technician', 'فني / موظف — بوابة الموظفين'], ['supervisor', 'مشرف — بوابة الإدارة'], ['admin', 'مدير النظام — صلاحيات كاملة']] },
      { name: 'password', label: u ? 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)' : 'كلمة المرور المؤقتة', type: 'password', required: !u, hint: 'سيُطلب من المستخدم تغييرها عند أول دخول' },
      { name: 'specialty', label: 'التخصص', placeholder: 'كهرباء، تكييف...' }, { name: 'department', label: 'القسم' },
      { name: 'phone', label: 'الجوال', dir: 'ltr' }, { name: 'email', label: 'البريد الإلكتروني', type: 'email', dir: 'ltr' },
      { name: 'hourly_rate', label: `أجر الساعة (${S.settings.currency})`, type: 'number', min: 0, hint: 'لحساب تكلفة العمالة' },
      { name: 'active', label: 'الحساب فعّال', type: 'checkbox' }
    ],
    onSubmit: async v => {
      if (u) await api.put(`/api/users/${u.id}`, v); else await api.post('/api/users', v);
      toast('تم الحفظ'); route();
    }
  });
}

// ======================================================================
// REPORTS
// ======================================================================
async function pageReports() {
  setTitle('التقارير والتحليلات');
  const hashQ = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  const from = hashQ.from || new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const to = hashQ.to || today();
  const d = await api.get('/api/reports' + qs({ from, to }));
  const s = d.summary;
  view().innerHTML = `
    <div class="page-head"><div><h2>التقارير والتحليلات</h2><p>الفترة من ${fmtDate(d.from)} إلى ${fmtDate(d.to)}</p></div><span class="spacer"></span>
      <div class="row wrap no-print">
        <select class="input" id="rPreset" style="width:auto"><option value="">فترة مخصصة</option><option value="30">آخر 30 يوم</option><option value="90">آخر 90 يوم</option><option value="180">آخر 6 أشهر</option><option value="365">آخر سنة</option><option value="month">هذا الشهر</option><option value="year">هذه السنة</option></select>
        <input type="date" class="input" id="rFrom" value="${d.from}" style="width:auto"><input type="date" class="input" id="rTo" value="${d.to}" style="width:auto">
        <button class="btn primary" id="rApply">عرض</button><button class="btn" id="rPrint">${icon('printer')} طباعة</button>
      </div></div>
    <div class="kpis">
      ${kpiCard('إجمالي أوامر العمل', fmtNum(s.total), `${s.completed} منجز · ${s.cancelled} ملغي`, 'wrench', 'primary')}
      ${kpiCard('نسبة الإنجاز', `${s.completion_rate}%`, `${s.overdue} متأخر حالياً`, 'checkCircle', 'success')}
      ${kpiCard('الالتزام بالموعد', s.on_time_rate != null ? `${s.on_time_rate}%` : '—', 'من الأوامر المنجزة', 'zap', 'warning')}
      ${kpiCard('متوسط زمن الإصلاح', s.mttr != null ? `${fmtNum(s.mttr)} س` : '—', 'MTTR للأعطال', 'clock', 'info')}
      ${kpiCard('إجمالي التكلفة', money(s.total_cost), `عمالة ${money(s.labor_cost)}`, 'dollar', 'danger')}
      ${kpiCard('ساعات العمل', fmtNum(s.labor_hours), s.avg_rating ? `متوسط التقييم ${s.avg_rating} ★` : '', 'users', 'purple')}
    </div>
    <div class="dash-grid">
      <div class="card"><div class="card-h"><h3>الاتجاه الشهري — آخر 12 شهر</h3></div><div class="card-b">
        ${lineChart({ labels: d.trend.map(t => monthLabel(t.month)), series: [{ name: 'أوامر جديدة', data: d.trend.map(t => t.created) }, { name: 'منجزة', data: d.trend.map(t => t.completed), color: 'var(--chart-2)' }] })}</div></div>
      <div class="card"><div class="card-h"><h3>توزيع التكاليف</h3></div><div class="card-b">
        ${donutChart({ center: money(s.total_cost).split(' ')[0], items: [{ label: 'العمالة', value: s.labor_cost || 0 }, { label: 'قطع الغيار', value: s.parts_cost || 0, color: 'var(--chart-2)' }, { label: 'خارجية', value: s.external_cost || 0, color: 'var(--chart-3)' }] })}
        <div style="margin-top:16px"><div class="small muted" style="font-weight:600;margin-bottom:6px">حسب نوع الصيانة</div>${hBars(d.by_type.map(x => ({ label: TYPE[x.key], value: x.value })))}</div></div></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-h"><h3>التكلفة الشهرية</h3></div><div class="card-b">
      ${barChart({ labels: d.trend.map(t => monthLabel(t.month)), series: [{ name: 'التكلفة', data: d.trend.map(t => t.cost), color: 'var(--chart-5)' }], height: 180 })}</div></div>
    <div class="card" style="margin-top:16px"><div class="card-h"><h3>${icon('users')} أداء الفنيين</h3></div><div class="card-b tight"><div class="table-wrap"><table class="table"><thead><tr>
      <th>الفني</th><th>المسندة</th><th>المنجزة</th><th>نسبة الإنجاز</th><th>في الموعد</th><th>ساعات العمل</th><th>متوسط زمن الإنجاز</th><th>التقييم</th></tr></thead><tbody>
      ${d.technicians.map(t => { const rate = t.assigned ? Math.round((t.completed / t.assigned) * 100) : 0; return `<tr>
        <td><div class="row"><div class="avatar">${e(initials(t.name))}</div><div><div class="t-title">${e(t.name)}</div><div class="t-sub">${e(t.specialty || '')}</div></div></div></td>
        <td class="num">${t.assigned}</td><td class="num">${t.completed}</td>
        <td style="min-width:120px"><div class="row"><div class="progress" style="flex:1"><span style="width:${rate}%"></span></div><span class="small num">${rate}%</span></div></td>
        <td class="num">${t.completed ? Math.round((t.on_time / t.completed) * 100) + '%' : '—'}</td>
        <td class="num">${fmtNum(t.hours || 0)}</td><td class="num">${t.avg_hours != null ? fmtNum(t.avg_hours) + ' س' : '—'}</td>
        <td>${t.rating ? `<span class="stars">★</span> ${t.rating}` : '—'}</td></tr>`; }).join('') || '<tr><td colspan="8">' + emptyState('لا توجد بيانات') + '</td></tr>'}
      </tbody></table></div></div></div>
    <div class="dash-grid" style="grid-template-columns:1fr 1fr">
      <div class="card"><div class="card-h"><h3>${icon('cpu')} الأصول الأعلى تكلفة</h3></div><div class="card-b tight">${d.assets.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>الأصل</th><th>الأوامر</th><th>الأعطال</th><th>التكلفة</th></tr></thead><tbody>
        ${d.assets.map(a => `<tr class="clickable" data-link="/assets/${a.id}"><td><div class="t-title">${e(a.name)}</div><div class="t-sub mono">${e(a.code)}</div></td><td class="num">${a.wo_count}</td><td class="num">${a.failures}</td><td class="num"><b>${money(a.cost)}</b></td></tr>`).join('')}
        </tbody></table></div>` : emptyState('لا توجد بيانات')}</div></div>
      <div class="card"><div class="card-h"><h3>${icon('box')} قطع الغيار الأكثر استهلاكاً</h3></div><div class="card-b tight">${d.parts.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>القطعة</th><th>الكمية</th><th>التكلفة</th></tr></thead><tbody>
        ${d.parts.map(p => `<tr><td><div class="t-title">${e(p.name)}</div><div class="t-sub mono">${e(p.code)}</div></td><td class="num">${fmtNum(p.qty)} ${e(p.unit || '')}</td><td class="num"><b>${money(p.cost)}</b></td></tr>`).join('')}
        </tbody></table></div>` : emptyState('لا توجد بيانات')}</div></div>
    </div>`;
  bindLinks(view());
  const go = (f, t) => { location.hash = `/reports?from=${f}&to=${t}`; };
  $('#rApply').addEventListener('click', () => go($('#rFrom').value, $('#rTo').value));
  $('#rPrint').addEventListener('click', () => window.print());
  $('#rPreset').addEventListener('change', ev => {
    const v = ev.target.value; if (!v) return;
    const now = new Date();
    let f;
    if (v === 'month') f = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (v === 'year') f = new Date(now.getFullYear(), 0, 1);
    else f = new Date(Date.now() - Number(v) * 86400000);
    const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    go(iso(f), today());
  });
}

// ======================================================================
// AUDIT LOG
// ======================================================================
const AUDIT_ACTIONS = { login: 'تسجيل دخول', create: 'إنشاء', update: 'تعديل', delete: 'حذف', deactivate: 'إيقاف', start: 'بدء عمل', pause: 'تعليق', complete: 'إنجاز', generate: 'توليد', stock_adjust: 'حركة مخزون', change_password: 'تغيير كلمة المرور', backup: 'نسخ احتياطي' };
const AUDIT_ENT = { user: 'مستخدم', asset: 'أصل', part: 'قطعة غيار', work_order: 'أمر عمل', pm_plan: 'خطة وقائية', settings: 'الإعدادات', request: 'بلاغ', system: 'النظام' };
async function pageAudit() {
  setTitle('سجل النشاطات');
  const rows = await api.get('/api/audit?limit=500');
  view().innerHTML = `<div class="page-head"><div><h2>سجل النشاطات (Audit Log)</h2><p>تتبع كامل لجميع العمليات التي تمت في النظام — آخر 500 عملية</p></div></div>
    <div class="card"><div class="card-b tight"><div class="table-wrap"><table class="table"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>العنصر</th><th>التفاصيل</th><th>IP</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="small">${fmtDateTime(r.created_at)}</td><td>${e(r.user_name || '')}</td>
      <td><span class="badge ${r.action === 'delete' ? 'b-red' : r.action === 'create' ? 'b-green' : r.action === 'login' ? 'b-gray' : 'b-blue'}">${e(AUDIT_ACTIONS[r.action] || r.action)}</span></td>
      <td>${e(AUDIT_ENT[r.entity] || r.entity || '')}${r.entity_id ? ` <span class="faint mono">#${r.entity_id}</span>` : ''}</td>
      <td class="small muted mono" style="max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e(r.details || '')}</td><td class="small mono faint">${e(r.ip || '')}</td></tr>`).join('')}
    </tbody></table></div></div></div>`;
}

// ======================================================================
// SETTINGS
// ======================================================================
async function pageSettings() {
  setTitle('الإعدادات');
  const s = await api.get('/api/settings');
  const ro = isAdmin() ? '' : 'disabled';
  view().innerHTML = `
    <div class="page-head"><div><h2>إعدادات النظام</h2><p>${isAdmin() ? 'تخصيص النظام حسب احتياج شركتك' : 'عرض فقط — التعديل لمدير النظام'}</p></div></div>
    <div class="dash-grid" style="grid-template-columns:1fr 1fr;margin-top:0">
      <form class="card" id="setForm">
        <div class="card-h"><h3>${icon('settings')} بيانات الشركة</h3></div>
        <div class="card-b form-grid">
          <div class="field full"><label>اسم الشركة</label><input class="input" name="company_name" value="${e(s.company_name)}" ${ro}></div>
          <div class="field full"><label>الوصف المختصر</label><input class="input" name="company_subtitle" value="${e(s.company_subtitle)}" ${ro}></div>
          <div class="field"><label>رمز العملة</label><input class="input" name="currency" value="${e(s.currency)}" ${ro}></div>
          <div class="field"><label>أجر الساعة الافتراضي</label><input class="input" type="number" name="default_hourly_rate" value="${e(s.default_hourly_rate)}" ${ro}></div>
          <div class="field full"><label>شعار الشركة</label>
            <div class="row"><div class="brand-mark" id="logoPrev" style="width:56px;height:56px">${s.logo ? `<img src="${e(s.logo)}" alt="">` : icon('wrench')}</div>
            ${isAdmin() ? `<button type="button" class="btn sm" id="logoBtn">${icon('camera', 'sm')} رفع شعار</button><button type="button" class="btn ghost sm" id="logoRm">إزالة</button>` : ''}</div></div>
        </div>
        <div class="card-h" style="border-top:1px solid var(--border)"><h3>${icon('clock')} اتفاقية مستوى الخدمة (SLA)</h3></div>
        <div class="card-b form-grid">
          <div class="field full hint muted small">عدد الأيام المسموح لإنجاز أمر العمل حسب الأولوية (يُستخدم لتحديد تاريخ الاستحقاق تلقائياً)</div>
          ${['critical', 'high', 'medium', 'low'].map(p => `<div class="field"><label>${PRIORITY[p][0]}</label><input class="input" type="number" min="0" name="sla_${p}" value="${e(s['sla_' + p])}" ${ro}></div>`).join('')}
        </div>
        ${isAdmin() ? `<div class="modal-f"><button class="btn primary" type="submit">${icon('check')} حفظ الإعدادات</button></div>` : ''}
      </form>
      <div class="stack" style="gap:16px">
        ${isAdmin() ? `<div class="card"><div class="card-h"><h3>${icon('database')} النسخ الاحتياطي</h3></div><div class="card-b stack">
          <div class="muted">حمّل نسخة كاملة من قاعدة البيانات واحفظها في مكان آمن. ننصح بأخذ نسخة أسبوعياً.</div>
          <div><button class="btn primary" id="backupBtn">${icon('download')} تحميل نسخة احتياطية</button></div></div></div>` : ''}
        <div class="card"><div class="card-h"><h3>${icon('shield')} روابط الدخول</h3></div><div class="card-b stack">
          <div><div class="small muted">بوابة الإدارة (للمدراء والمشرفين)</div><div class="mono" style="font-weight:600">${e(location.origin)}/admin/</div></div>
          <div><div class="small muted">بوابة الموظفين (للفنيين — تعمل على الجوال)</div><div class="mono" style="font-weight:600">${e(location.origin)}/employee/</div></div>
          <div class="alert info small">${icon('alert', 'sm')} لكي يدخل الموظفون من جوالاتهم، استخدم عنوان IP الخاص بالجهاز الذي يعمل عليه النظام بدلاً من localhost.</div>
        </div></div>
        <div class="card"><div class="card-h"><h3>${icon('key')} حسابي</h3></div><div class="card-b stack">
          <div><b>${e(S.me.name)}</b> <span class="mono faint">@${e(S.me.username)}</span> ${badge(ROLE, S.me.role)}</div>
          <div><button class="btn" id="myPw">${icon('lock')} تغيير كلمة المرور</button></div></div></div>
      </div>
    </div>`;
  let logo = s.logo || '';
  $('#myPw').addEventListener('click', () => changePasswordDialog());
  $('#backupBtn')?.addEventListener('click', () => download('/api/backup', `maintenance-backup-${today()}.db`).then(() => toast('تم تحميل النسخة الاحتياطية')).catch(toastError));
  $('#logoBtn')?.addEventListener('click', async () => {
    const f = await pickImage(); if (!f) return;
    try { logo = await compressImage(f, 256, 0.9); $('#logoPrev').innerHTML = `<img src="${logo}" alt="">`; } catch (x) { toastError(x); }
  });
  $('#logoRm')?.addEventListener('click', () => { logo = ''; $('#logoPrev').innerHTML = icon('wrench'); });
  $('#setForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!isAdmin()) return;
    const data = Object.fromEntries(new FormData(ev.target));
    data.logo = logo;
    try {
      await api.put('/api/settings', data);
      toast('تم حفظ الإعدادات');
      const r = await api.get('/api/auth/me');
      S.settings = r.settings; setCurrency(r.settings.currency);
      renderShell(); route();
    } catch (x) { toastError(x); }
  });
}

boot();
