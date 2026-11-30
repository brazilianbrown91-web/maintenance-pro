import {
  e, $, $$, icon, api, toast, toastError, modal, formModal, confirmDialog, configureApi, getToken, setToken,
  STATUS, PRIORITY, TYPE, badge, fmtNum, setCurrency, fmtDate, fmtDateTime, fmtDuration, timeAgo, initials,
  emptyState, loading, initTheme, toggleTheme, changePasswordDialog, compressImage, pickImage
} from '/shared/ui.js';

const THEME_KEY = 'mp_emp_theme';
initTheme(THEME_KEY);
configureApi({ tokenKey: 'mp_emp_token', unauthorized: () => showLogin() });

const app = $('#app');
const S = { me: null, settings: {}, timers: [], poll: null, unread: 0 };

// ======================================================================
// AUTH
// ======================================================================
async function boot() {
  if (!getToken()) return showLogin();
  try {
    const r = await api.get('/api/auth/me');
    S.me = r.user; S.settings = r.settings; setCurrency(r.settings.currency);
    document.title = `${r.settings.company_name} | بوابة الموظفين`;
    window.removeEventListener('hashchange', route);
    window.addEventListener('hashchange', route);
    route();
    refreshUnread();
    clearInterval(S.poll);
    S.poll = setInterval(refreshUnread, 30000);
    if (S.me.must_change_password) changePasswordDialog({ forced: true });
  } catch { showLogin(); }
}

async function showLogin() {
  clearInterval(S.poll);
  stopTimers();
  window.removeEventListener('hashchange', route);
  let brand = { company_name: 'نظام الصيانة' };
  try { brand = await api.get('/api/public/branding'); } catch {}
  app.innerHTML = `
  <div class="m-app login-m" style="padding-bottom:0">
    <div class="m-header">
      <div class="brand-mark">${brand.logo ? `<img src="${e(brand.logo)}" alt="">` : icon('wrench')}</div>
      <h2>${e(brand.company_name)}</h2>
      <div class="sub">بوابة الموظفين والفنيين</div>
    </div>
    <form class="login-card stack" id="lf" novalidate>
      <div><h3 style="font-size:18px">مرحباً بك 👋</h3><div class="muted small">سجّل دخولك لمتابعة مهامك ورفع البلاغات</div></div>
      <div class="alert error hidden" id="le"></div>
      <div class="field"><label for="u">اسم المستخدم</label><input class="input" id="u" dir="ltr" autocomplete="username" autocapitalize="none" style="height:48px"></div>
      <div class="field"><label for="p">كلمة المرور</label><input class="input" id="p" type="password" dir="ltr" autocomplete="current-password" style="height:48px"></div>
      <button class="btn primary lg block" type="submit">تسجيل الدخول</button>
      <div class="small faint" style="text-align:center">نسيت كلمة المرور؟ تواصل مع مدير النظام</div>
    </form>
    <div class="small faint" style="text-align:center;margin:auto 0 20px;padding-top:20px"><a href="/admin/">بوابة الإدارة</a></div>
  </div>`;
  $('#lf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = $('button[type=submit]', ev.target);
    btn.disabled = true;
    $('#le').classList.add('hidden');
    try {
      const r = await api.post('/api/auth/login', { username: $('#u').value.trim(), password: $('#p').value, portal: 'employee' });
      setToken(r.token);
      location.hash = '#/';
      boot();
    } catch (x) {
      $('#le').innerHTML = `${icon('alert')} ${e(x.message)}`;
      $('#le').classList.remove('hidden');
    } finally { btn.disabled = false; }
  });
}

async function logout() {
  if (!await confirmDialog('هل تريد تسجيل الخروج؟', { okText: 'خروج' })) return;
  try { await api.post('/api/auth/logout'); } catch {}
  setToken(null);
  location.hash = '';
  showLogin();
}

async function refreshUnread() {
  try {
    const r = await api.get('/api/notifications');
    S.unread = r.unread;
    const b = $('#navBadge');
    if (b) { b.textContent = r.unread; b.classList.toggle('hidden', !r.unread); }
  } catch {}
}

// ======================================================================
// LAYOUT & ROUTER
// ======================================================================
function stopTimers() { S.timers.forEach(clearInterval); S.timers = []; }

function layout(content, active) {
  const nav = [
    ['', 'home', 'الرئيسية'], ['tasks', 'list', 'مهامي'], ['report', 'megaphone', 'بلاغ عطل', true],
    ['notifications', 'bell', 'الإشعارات'], ['profile', 'user', 'حسابي']
  ];
  app.innerHTML = `<div class="m-app">${content}</div>
    <nav class="bottom-nav">${nav.map(([p, ic, label, fab]) => `
      <a href="#/${p}" class="${active === p ? 'active' : ''} ${fab ? 'fab' : ''}">
        ${fab ? `<span class="fab-btn">${icon(ic)}</span>` : icon(ic)}<span>${label}</span>
        ${p === 'notifications' ? `<span class="nbadge ${S.unread ? '' : 'hidden'}" id="navBadge">${S.unread}</span>` : ''}</a>`).join('')}
    </nav>`;
}

const topBar = (title, back = '#/') => `<div class="m-top"><a class="btn ghost icon" href="${back}" aria-label="رجوع">${icon('arrowRight')}</a><h1>${e(title)}</h1></div>`;

async function route() {
  stopTimers();
  const [p, id] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  window.scrollTo(0, 0);
  try {
    if (!p) await pageHome();
    else if (p === 'tasks') await pageTasks(id || 'open');
    else if (p === 'task' && id) await pageTask(id);
    else if (p === 'report') await pageReport();
    else if (p === 'requests') await pageRequests();
    else if (p === 'notifications') await pageNotifications();
    else if (p === 'profile') await pageProfile();
    else location.hash = '#/';
  } catch (x) {
    layout(`${topBar('خطأ')}<div class="m-body"><div class="alert error">${icon('alert')} ${e(x.message)}</div></div>`, '');
  }
}

function taskCard(w) {
  return `<a class="task-card prio-${w.priority}" href="#/task/${w.id}">
    <div class="tc-top">${badge(STATUS, w.status, true)}${badge(PRIORITY, w.priority)}<span class="badge b-gray">${TYPE[w.type]}</span>
      ${w.overdue ? `<span class="badge b-red">${icon('alert', 'sm')} متأخر</span>` : ''}</div>
    <h4>${e(w.title)}</h4>
    <div class="tc-meta">
      ${w.asset_name ? `<span>${icon('cpu', 'sm')} ${e(w.asset_name)}</span>` : ''}
      ${w.asset_location ? `<span>${icon('mapPin', 'sm')} ${e(w.asset_location)}</span>` : ''}
      ${w.due_date ? `<span style="${w.overdue ? 'color:var(--danger);font-weight:600' : ''}">${icon('calendar', 'sm')} ${fmtDate(w.due_date)}</span>` : ''}
      <span class="mono faint">${e(w.number)}</span>
    </div></a>`;
}

function liveTimer(el, startIso, baseMs = 0) {
  const tick = () => { el.textContent = fmtDuration(baseMs + (Date.now() - new Date(startIso).getTime())); };
  tick();
  S.timers.push(setInterval(tick, 1000));
}

// ======================================================================
// HOME
// ======================================================================
async function pageHome() {
  const [s, tasks] = await Promise.all([api.get('/api/me/summary'), api.get('/api/me/work-orders?tab=open')]);
  const h = new Date().getHours();
  const next = tasks.filter(t => t.status !== 'in_progress').slice(0, 5);
  layout(`
    <div class="m-header">
      <div class="row">
        <div class="avatar">${e(initials(S.me.name))}</div>
        <div style="flex:1"><div class="sub">${h < 12 ? 'صباح الخير' : 'مساء الخير'}</div><h2>${e(S.me.name)}</h2></div>
        <button class="btn ghost icon" id="refresh" aria-label="تحديث">${icon('refresh')}</button>
      </div>
    </div>
    <div class="m-stats">
      <div class="m-stat"><b>${s.open}</b><span>مفتوحة</span></div>
      <div class="m-stat"><b style="color:${s.overdue ? 'var(--danger)' : 'inherit'}">${s.overdue}</b><span>متأخرة</span></div>
      <div class="m-stat"><b style="color:var(--success)">${s.done_month}</b><span>منجزة بالشهر</span></div>
      <div class="m-stat"><b>${fmtNum(Math.round(s.hours_month * 10) / 10)}</b><span>ساعة عمل</span></div>
    </div>
    <div class="m-body">
      ${s.active ? `<a class="active-card" href="#/task/${s.active.id}">
        <div class="lbl"><span class="pulse"></span> تعمل الآن على</div>
        <h4>${e(s.active.title)}</h4><div class="small" style="opacity:.9">${e(s.active.asset_name || '')} · ${e(s.active.number)}</div>
        <div class="row" style="margin-top:8px"><span class="small" style="opacity:.9">اضغط لمتابعة المهمة</span><span class="spacer"></span><span class="timer" id="homeTimer">--:--:--</span></div>
      </a>` : ''}
      <div class="m-section-title">${icon('list')} المهام القادمة <a href="#/tasks">عرض الكل</a></div>
      ${next.length ? next.map(taskCard).join('') : `<div class="sec">${emptyState('لا توجد مهام جديدة', 'أحسنت! أنجزت جميع مهامك', 'checkCircle')}</div>`}
      <a class="sec row" href="#/report" style="color:inherit">
        <div class="k-ic" style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--danger-50);color:var(--danger)">${icon('megaphone')}</div>
        <div style="flex:1"><b>رفع بلاغ عطل</b><div class="small muted">صادفت عطلاً؟ بلّغ الإدارة فوراً مع صورة</div></div>${icon('chevronLeft')}</a>
      <a class="sec row" href="#/requests" style="color:inherit">
        <div class="k-ic" style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--primary-50);color:var(--primary)">${icon('inbox')}</div>
        <div style="flex:1"><b>بلاغاتي</b><div class="small muted">تابع حالة البلاغات التي رفعتها</div></div>${icon('chevronLeft')}</a>
    </div>`, '');
  $('#refresh').addEventListener('click', () => route());
  if (s.active) {
    const w = await api.get(`/api/work-orders/${s.active.id}`);
    const open = w.time_logs.find(t => !t.ended_at && t.user_id === S.me.id) || w.time_logs.find(t => !t.ended_at);
    const base = w.time_logs.filter(t => t.ended_at).reduce((a, t) => a + Math.max(0, new Date(t.ended_at) - new Date(t.started_at)), 0);
    if (open && $('#homeTimer')) liveTimer($('#homeTimer'), open.started_at, base);
  }
}

// ======================================================================
// TASKS
// ======================================================================
async function pageTasks(tab) {
  const rows = await api.get(`/api/me/work-orders?tab=${tab === 'done' ? 'done' : 'open'}`);
  layout(`
    <div class="m-top"><h1 style="padding-right:6px">مهامي</h1>
      <div class="seg"><button data-tab="open" class="${tab !== 'done' ? 'active' : ''}">الحالية</button><button data-tab="done" class="${tab === 'done' ? 'active' : ''}">المنجزة</button></div></div>
    <div class="m-body">
      ${rows.length ? rows.map(taskCard).join('') : `<div class="sec">${emptyState(tab === 'done' ? 'لا توجد مهام منجزة بعد' : 'لا توجد مهام حالية', '', tab === 'done' ? 'checkCircle' : 'inbox')}</div>`}
    </div>`, 'tasks');
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => { location.hash = `#/tasks/${b.dataset.tab}`; }));
}

async function pageTask(id) {
  const w = await api.get(`/api/work-orders/${id}`);
  const mine = w.assigned_to === S.me.id;
  const locked = !mine || ['completed', 'closed', 'cancelled'].includes(w.status);
  const done = w.checklist.filter(c => c.done).length;
  const base = w.time_logs.filter(t => t.ended_at).reduce((a, t) => a + Math.max(0, new Date(t.ended_at) - new Date(t.started_at)), 0);
  const running = w.time_logs.find(t => !t.ended_at);

  let actionBtns = '';
  if (mine) {
    if (['new', 'assigned'].includes(w.status)) actionBtns = `<button class="btn primary lg block" data-a="start">${icon('play')} بدء العمل</button>`;
    else if (w.status === 'in_progress') actionBtns = `<button class="btn lg" data-a="pause" style="flex:0 0 auto">${icon('pause')} تعليق</button><button class="btn success lg block" data-a="complete">${icon('checkCircle')} إنهاء المهمة</button>`;
    else if (w.status === 'on_hold') actionBtns = `<button class="btn warning lg block" data-a="start">${icon('play')} استئناف العمل</button>`;
  }

  layout(`
    ${topBar(w.number, '#/tasks')}
    <div class="m-body">
      <div class="sec">
        <div class="tc-top row wrap" style="margin-bottom:8px">${badge(STATUS, w.status)}${badge(PRIORITY, w.priority)}<span class="badge b-gray">${TYPE[w.type]}</span>
          ${w.overdue ? `<span class="badge b-red">${icon('alert', 'sm')} متأخر</span>` : ''}</div>
        <h2 style="font-size:18px;margin-bottom:10px">${e(w.title)}</h2>
        <dl class="dl">
          ${w.asset_name ? `<dt>المعدة</dt><dd>${e(w.asset_code)} — ${e(w.asset_name)}</dd>` : ''}
          ${w.asset_location ? `<dt>الموقع</dt><dd>${e(w.asset_location)}</dd>` : ''}
          <dt>الاستحقاق</dt><dd class="${w.overdue ? 'overdue-text' : ''}" style="${w.overdue ? 'color:var(--danger);font-weight:700' : ''}">${fmtDate(w.due_date)}</dd>
          ${!mine && w.assignee_name ? `<dt>الفني</dt><dd>${e(w.assignee_name)}</dd>` : ''}
          ${w.requester_name ? `<dt>مقدم البلاغ</dt><dd>${e(w.requester_name)}</dd>` : ''}
        </dl>
        ${w.description ? `<div style="margin-top:12px;white-space:pre-wrap;padding:10px;background:var(--surface-2);border-radius:10px">${e(w.description)}</div>` : ''}
        ${w.status === 'on_hold' && w.hold_reason ? `<div class="alert warn" style="margin-top:10px">${icon('pause')} سبب التعليق: ${e(w.hold_reason)}</div>` : ''}
        ${w.resolution ? `<div style="margin-top:12px;padding:10px;border-radius:10px;background:var(--success-50)"><b class="small" style="color:var(--success)">العمل المنجز</b><div style="white-space:pre-wrap">${e(w.resolution)}</div></div>` : ''}
        ${w.rating ? `<div style="margin-top:10px">تقييم الإدارة: <span style="color:#f59e0b">${'★'.repeat(w.rating)}${'☆'.repeat(5 - w.rating)}</span></div>` : ''}
      </div>

      ${mine && (running || base) ? `<div class="timer-box"><div class="small" style="font-weight:700">${running ? '⏱ وقت العمل — المؤقت يعمل' : 'إجمالي وقت العمل'}</div>
        <div class="t" id="tTimer">${fmtDuration(base)}</div></div>` : ''}

      ${w.checklist.length ? `<div class="sec"><div class="sec-h">${icon('checkCircle')} قائمة الفحص <span class="spacer"></span><span class="small muted">${done}/${w.checklist.length}</span></div>
        <div class="progress" style="margin-bottom:8px"><span style="width:${(done / w.checklist.length) * 100}%"></span></div>
        <div class="checklist">${w.checklist.map((c, i) => `<label class="${c.done ? 'done' : ''}"><input type="checkbox" data-ck="${i}" ${c.done ? 'checked' : ''} ${locked ? 'disabled' : ''}><span>${e(c.text)}</span></label>`).join('')}</div></div>` : ''}

      <div class="sec"><div class="sec-h">${icon('camera')} الصور <span class="spacer"></span>
        ${!['closed', 'cancelled'].includes(w.status) ? `<button class="btn sm" id="addPhoto">${icon('plus', 'sm')} إضافة صورة</button>` : ''}</div>
        ${w.photos.length ? `<div class="photos">${w.photos.map(p => `<a href="/uploads/${e(p.file)}" target="_blank" rel="noopener"><img src="/uploads/${e(p.file)}" alt="" loading="lazy"><span class="tag">${{ before: 'قبل', during: 'أثناء', after: 'بعد' }[p.stage] || ''}</span></a>`).join('')}</div>`
          : '<div class="small faint">وثّق العمل بصور قبل وبعد الإصلاح</div>'}</div>

      ${mine ? `<div class="sec"><div class="sec-h">${icon('package')} قطع الغيار المستخدمة <span class="spacer"></span>
        ${!locked ? `<button class="btn sm" id="addPart">${icon('plus', 'sm')} صرف قطعة</button>` : ''}</div>
        ${w.parts.length ? w.parts.map(p => `<div class="row" style="padding:6px 0;border-bottom:1px dashed var(--border)"><span>${e(p.part_name || '')}</span><span class="spacer"></span><b class="num">${fmtNum(p.qty)} ${e(p.unit || '')}</b></div>`).join('')
          : '<div class="small faint">لم تُصرف قطع</div>'}</div>` : ''}

      <div class="sec"><div class="sec-h">${icon('message')} التعليقات والنشاط</div>
        <form id="cf" class="row" style="margin-bottom:10px"><input class="input" name="body" placeholder="اكتب ملاحظة للإدارة..."><button class="btn primary icon" type="submit" aria-label="إرسال">${icon('arrowLeft')}</button></form>
        <div class="timeline">${[...w.comments].reverse().map(c => `<div class="tl-item ${c.system ? 'sys' : ''}">
          <div class="tl-av ${c.system ? 'sys' : ''}">${c.system ? icon('clock', 'sm') : e(initials(c.user_name))}</div>
          <div class="tl-body"><div class="tl-meta"><b style="color:var(--text)">${e(c.user_name || 'النظام')}</b> · ${timeAgo(c.created_at)}</div><div class="tl-text">${e(c.body)}</div></div></div>`).join('')}</div>
      </div>

      ${actionBtns ? `<div class="big-action">${actionBtns}</div>` : ''}
    </div>`, 'tasks');

  if (running && $('#tTimer')) liveTimer($('#tTimer'), running.started_at, base);

  $$('[data-a]').forEach(b => b.addEventListener('click', () => doAction(w, b.dataset.a)));
  $$('[data-ck]').forEach(c => c.addEventListener('change', async () => {
    try {
      await api.post(`/api/work-orders/${w.id}/checklist`, { index: Number(c.dataset.ck), done: c.checked });
      c.closest('label').classList.toggle('done', c.checked);
      const n = $$('[data-ck]').filter(x => x.checked).length;
      const bar = c.closest('.sec').querySelector('.progress span');
      bar.style.width = `${(n / w.checklist.length) * 100}%`;
      c.closest('.sec').querySelector('.sec-h .muted').textContent = `${n}/${w.checklist.length}`;
      w.checklist[Number(c.dataset.ck)].done = c.checked;
    } catch (x) { c.checked = !c.checked; toastError(x); }
  }));
  $('#cf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = ev.target.elements.body.value.trim();
    if (!body) return;
    try { await api.post(`/api/work-orders/${w.id}/comments`, { body }); toast('تم الإرسال'); route(); } catch (x) { toastError(x); }
  });
  $('#addPhoto')?.addEventListener('click', () => photoDialog(w));
  $('#addPart')?.addEventListener('click', () => partDialog(w));
}

async function doAction(w, a) {
  try {
    if (a === 'start') {
      await api.post(`/api/work-orders/${w.id}/action`, { action: 'start' });
      toast(w.status === 'on_hold' ? 'تم استئناف العمل' : 'بدأ العمل — المؤقت يعمل الآن');
      return route();
    }
    if (a === 'pause') {
      return formModal({
        title: 'تعليق العمل', size: 'narrow', submitText: 'تعليق',
        fields: [{ name: 'reason', label: 'سبب التعليق', type: 'select', full: true, options: ['بانتظار توفر قطعة غيار', 'استراحة / نهاية الدوام', 'بحاجة لدعم فني إضافي', 'المعدة غير متاحة حالياً', 'سبب آخر'] },
          { name: 'note', label: 'ملاحظة (اختياري)', type: 'textarea', full: true, rows: 2 }],
        onSubmit: async v => {
          await api.post(`/api/work-orders/${w.id}/action`, { action: 'pause', reason: v.note ? `${v.reason} — ${v.note}` : v.reason });
          toast('تم تعليق العمل'); route();
        }
      });
    }
    if (a === 'complete') {
      const pending = w.checklist.filter(c => !c.done).length;
      return formModal({
        title: 'إنهاء المهمة', submitText: 'تأكيد الإنجاز',
        fields: [
          ...(pending ? [{ type: 'html', name: '_', full: true, html: `<div class="alert warn">${icon('alert')} يوجد ${pending} بند غير مكتمل في قائمة الفحص</div>` },
            { name: 'force', label: 'أؤكد الإنهاء رغم البنود غير المكتملة', type: 'checkbox', full: true }] : []),
          { name: 'resolution', label: 'وصف العمل المنجز', type: 'textarea', required: true, full: true, rows: 4, placeholder: 'ما المشكلة التي وجدتها؟ وما الإجراء الذي اتخذته؟' }
        ],
        onSubmit: async v => {
          await api.post(`/api/work-orders/${w.id}/action`, { action: 'complete', resolution: v.resolution, force: !!v.force });
          toast('أحسنت! تم إنجاز المهمة وإرسالها للاعتماد');
          location.hash = '#/';
        }
      });
    }
  } catch (x) { toastError(x); }
}

function photoDialog(w) {
  let data = null;
  let stage = w.status === 'in_progress' || w.status === 'on_hold' ? 'during' : (w.status === 'completed' ? 'after' : 'before');
  modal({
    title: 'إضافة صورة',
    body: `<div class="stack">
      <div class="seg" style="align-self:flex-start">${[['before', 'قبل'], ['during', 'أثناء'], ['after', 'بعد']].map(([k, l]) => `<button type="button" data-st="${k}" class="${k === stage ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="photo-drop" id="pd">${icon('camera', 'lg')}<div>اضغط لالتقاط صورة أو اختيارها</div></div></div>`,
    footer: `<button class="btn primary" data-ok disabled>${icon('check')} رفع الصورة</button><button class="btn" data-close>إلغاء</button>`,
    onMount: (root, close) => {
      $$('[data-st]', root).forEach(b => b.addEventListener('click', () => { stage = b.dataset.st; $$('[data-st]', root).forEach(x => x.classList.toggle('active', x === b)); }));
      $('#pd', root).addEventListener('click', async () => {
        const f = await pickImage({ capture: true });
        if (!f) return;
        try { data = await compressImage(f); $('#pd', root).innerHTML = `<img src="${data}" alt="">`; $('[data-ok]', root).disabled = false; } catch (x) { toastError(x); }
      });
      $('[data-ok]', root).addEventListener('click', async ev => {
        ev.target.disabled = true;
        try { await api.post(`/api/work-orders/${w.id}/photos`, { data, stage }); close(); toast('تم رفع الصورة'); route(); }
        catch (x) { ev.target.disabled = false; toastError(x); }
      });
    }
  });
}

async function partDialog(w) {
  const parts = (await api.get('/api/parts')).filter(p => p.qty > 0);
  formModal({
    title: 'صرف قطعة غيار', submitText: 'صرف',
    fields: [
      { name: 'part_id', label: 'القطعة', type: 'select', required: true, full: true, empty: '— اختر القطعة —', options: parts.map(p => [p.id, `${p.name} — متوفر ${fmtNum(p.qty)} ${p.unit || ''}`]) },
      { name: 'qty', label: 'الكمية', type: 'number', required: true, full: true, min: 0, step: '0.01', default: 1 }
    ],
    onSubmit: async v => { await api.post(`/api/work-orders/${w.id}/parts`, v); toast('تم صرف القطعة'); route(); }
  });
}

// ======================================================================
// REPORT A FAULT
// ======================================================================
async function pageReport() {
  const assets = await api.get('/api/assets');
  let priority = 'medium', photo = null;
  layout(`
    ${topBar('رفع بلاغ عطل')}
    <form class="m-body" id="rf" novalidate>
      <div class="alert info">${icon('megaphone')} سيصل البلاغ فوراً للإدارة لإسناده للفني المختص</div>
      <div class="sec stack">
        <div class="field"><label>عنوان المشكلة <span style="color:var(--danger)">*</span></label><input class="input" name="title" placeholder="مثال: تسريب مياه من المكيف" style="height:46px"></div>
        <div class="field"><label>المعدة / الأصل</label>
          <input class="input" id="assetSearch" placeholder="ابحث بالاسم أو الرمز..." style="height:46px">
          <select class="input" name="asset_id" size="1" style="height:46px"><option value="">— غير محدد / أخرى —</option>
            ${assets.map(a => `<option value="${a.id}">${e(a.code)} — ${e(a.name)}${a.location ? ' · ' + e(a.location) : ''}</option>`).join('')}</select></div>
        <div class="field"><label>درجة الأولوية</label>
          <div class="prio-pick">${['low', 'medium', 'high', 'critical'].map(p => `<button type="button" data-p="${p}" class="${p === priority ? 'on' : ''}">${PRIORITY[p][0]}</button>`).join('')}</div></div>
        <div class="field"><label>وصف المشكلة</label><textarea class="input" name="description" rows="4" placeholder="صف المشكلة بالتفصيل: متى بدأت؟ ما الأعراض؟"></textarea></div>
        <div class="field"><label>صورة للعطل</label><div class="photo-drop" id="pd">${icon('camera', 'lg')}<div>اضغط لالتقاط صورة</div></div></div>
      </div>
      <div class="alert error hidden" id="re"></div>
      <button class="btn danger lg block" type="submit">${icon('megaphone')} إرسال البلاغ</button>
    </form>`, 'report');
  const sel = $('select[name=asset_id]');
  const allOpts = [...sel.options];
  $('#assetSearch').addEventListener('input', ev => {
    const q = ev.target.value.trim().toLowerCase();
    sel.innerHTML = '';
    allOpts.filter((o, i) => i === 0 || o.text.toLowerCase().includes(q)).forEach(o => sel.appendChild(o));
    if (q && sel.options.length > 1) sel.selectedIndex = 1;
  });
  $$('[data-p]').forEach(b => b.addEventListener('click', () => { priority = b.dataset.p; $$('[data-p]').forEach(x => x.classList.toggle('on', x === b)); }));
  $('#pd').addEventListener('click', async () => {
    const f = await pickImage({ capture: true });
    if (!f) return;
    try { photo = await compressImage(f); $('#pd').innerHTML = `<img src="${photo}" alt="">`; } catch (x) { toastError(x); }
  });
  $('#rf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target;
    const btn = $('button[type=submit]', f);
    $('#re').classList.add('hidden');
    if (!f.elements.title.value.trim()) { $('#re').textContent = 'اكتب عنوان المشكلة'; $('#re').classList.remove('hidden'); return; }
    btn.disabled = true;
    try {
      await api.post('/api/requests', { title: f.elements.title.value.trim(), asset_id: f.elements.asset_id.value, description: f.elements.description.value.trim(), priority, photo });
      toast('تم إرسال البلاغ للإدارة بنجاح');
      location.hash = '#/requests';
    } catch (x) { $('#re').textContent = x.message; $('#re').classList.remove('hidden'); btn.disabled = false; }
  });
}

async function pageRequests() {
  const rows = await api.get('/api/me/requests');
  layout(`${topBar('بلاغاتي')}<div class="m-body">
    ${rows.length ? rows.map(w => `<a class="task-card prio-${w.priority}" href="#/task/${w.id}">
      <div class="tc-top">${badge(STATUS, w.status, true)}${badge(PRIORITY, w.priority)}</div>
      <h4>${e(w.title)}</h4>
      <div class="tc-meta"><span>${icon('clock', 'sm')} ${timeAgo(w.created_at)}</span>${w.asset_name ? `<span>${icon('cpu', 'sm')} ${e(w.asset_name)}</span>` : ''}
        <span>${icon('user', 'sm')} ${w.assignee_name ? 'الفني: ' + e(w.assignee_name) : 'بانتظار الإسناد'}</span></div></a>`).join('')
      : `<div class="sec">${emptyState('لم ترفع أي بلاغات بعد', '', 'inbox')}</div>`}
    <a class="btn danger lg block" href="#/report">${icon('plus')} بلاغ جديد</a></div>`, '');
}

// ======================================================================
// NOTIFICATIONS & PROFILE
// ======================================================================
async function pageNotifications() {
  const r = await api.get('/api/notifications');
  S.unread = r.unread;
  layout(`<div class="m-top"><h1 style="padding-right:6px">الإشعارات</h1>${r.unread ? '<button class="btn ghost sm" id="readAll">تحديد الكل كمقروء</button>' : ''}</div>
    <div class="m-body">${r.items.length ? `<div class="list-wrap">${r.items.map(n => `<div class="list-item ${n.is_read ? '' : 'unread'}" data-id="${n.id}" data-link="${e(n.link || '')}">
      <div class="avatar" style="background:${n.is_read ? 'var(--gray-50)' : 'var(--primary-100)'}">${icon('bell', 'sm')}</div>
      <div style="flex:1;min-width:0"><b style="font-size:14px">${e(n.title)}</b><div class="small muted">${e(n.body || '')}</div><div class="small faint">${timeAgo(n.created_at)}</div></div></div>`).join('')}</div>`
      : `<div class="sec">${emptyState('لا توجد إشعارات', '', 'bell')}</div>`}</div>`, 'notifications');
  $('#readAll')?.addEventListener('click', async () => { await api.post('/api/notifications/read'); S.unread = 0; route(); });
  $$('.list-item').forEach(it => it.addEventListener('click', async () => {
    await api.post('/api/notifications/read', { id: it.dataset.id });
    refreshUnread();
    if (it.dataset.link && it.dataset.link !== '#/') location.hash = it.dataset.link;
    else route();
  }));
}

async function pageProfile() {
  const s = await api.get('/api/me/summary');
  const dark = document.documentElement.dataset.theme === 'dark';
  layout(`
    <div class="m-header" style="padding-bottom:28px;text-align:center">
      <div class="avatar" style="margin:0 auto 10px;width:68px;height:68px;font-size:22px">${e(initials(S.me.name))}</div>
      <h2>${e(S.me.name)}</h2><div class="sub">${e(S.me.specialty || 'فني صيانة')}${S.me.department ? ' · ' + e(S.me.department) : ''}</div>
    </div>
    <div class="m-body">
      <div class="m-stats" style="margin:0;grid-template-columns:repeat(3,1fr)">
        <div class="m-stat"><b>${s.done_month}</b><span>منجزة هذا الشهر</span></div>
        <div class="m-stat"><b>${fmtNum(Math.round(s.hours_month * 10) / 10)}</b><span>ساعة عمل</span></div>
        <div class="m-stat"><b style="color:#f59e0b">${s.avg_rating ? s.avg_rating + '★' : '—'}</b><span>متوسط التقييم</span></div>
      </div>
      <div class="list-wrap">
        <div class="list-item" style="cursor:default">${icon('user')}<div style="flex:1"><div class="small muted">اسم المستخدم</div><b class="mono">${e(S.me.username)}</b></div></div>
        ${S.me.phone ? `<div class="list-item" style="cursor:default">${icon('message')}<div style="flex:1"><div class="small muted">الجوال</div><b class="mono">${e(S.me.phone)}</b></div></div>` : ''}
        <a class="list-item" href="#/requests">${icon('inbox')}<span style="flex:1">بلاغاتي</span>${icon('chevronLeft')}</a>
        <a class="list-item" href="#/tasks/done">${icon('checkCircle')}<span style="flex:1">سجل المهام المنجزة</span>${icon('chevronLeft')}</a>
        <div class="list-item" id="pw">${icon('lock')}<span style="flex:1">تغيير كلمة المرور</span>${icon('chevronLeft')}</div>
        <div class="list-item" id="theme">${icon(dark ? 'sun' : 'moon')}<span style="flex:1">${dark ? 'الوضع الفاتح' : 'الوضع الداكن'}</span></div>
        <div class="list-item" id="out" style="color:var(--danger)">${icon('logout')}<span style="flex:1">تسجيل الخروج</span></div>
      </div>
      <div class="small faint" style="text-align:center">${e(S.settings.company_name)}</div>
    </div>`, 'profile');
  $('#pw').addEventListener('click', () => changePasswordDialog());
  $('#theme').addEventListener('click', () => { toggleTheme(THEME_KEY); route(); });
  $('#out').addEventListener('click', logout);
}

boot();
