// ============ Shared UI toolkit (no dependencies) ============

// ---------- escaping ----------
export const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- icons (stroke icons, 24x24) ----------
const P = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5V8z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0 1 16 0v1"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  log: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  play: '<path d="m6 4 14 8-14 8z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  printer: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  repeat: '<path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  dollar: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  trending: '<path d="m23 6-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  package: '<path d="m16.5 9.4-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
};
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

// ---------- labels ----------
export const STATUS = {
  new: ['جديد', 'b-cyan'], assigned: ['مُسند', 'b-blue'], in_progress: ['قيد التنفيذ', 'b-amber'],
  on_hold: ['معلّق', 'b-purple'], completed: ['مكتمل - بانتظار الاعتماد', 'b-green'], closed: ['مغلق', 'b-gray'], cancelled: ['ملغي', 'b-red']
};
export const STATUS_SHORT = { ...Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v[0]])), completed: 'مكتمل' };
export const PRIORITY = { low: ['منخفضة', 'b-gray'], medium: ['متوسطة', 'b-blue'], high: ['عالية', 'b-amber'], critical: ['حرجة', 'b-red'] };
export const TYPE = { corrective: 'تصحيحية', preventive: 'وقائية', emergency: 'طارئة', inspection: 'فحص', request: 'بلاغ موظف' };
export const ASSET_STATUS = { operational: ['يعمل', 'b-green'], under_maintenance: ['تحت الصيانة', 'b-amber'], out_of_service: ['متوقف', 'b-red'], retired: ['مستبعد', 'b-gray'] };
export const CRITICALITY = { low: ['منخفضة', 'b-gray'], medium: ['متوسطة', 'b-blue'], high: ['عالية', 'b-red'] };
export const ROLE = { admin: ['مدير النظام', 'b-purple'], supervisor: ['مشرف', 'b-blue'], technician: ['فني / موظف', 'b-green'] };

export const badge = (map, key, short) => {
  const v = map[key];
  if (!v) return '';
  const label = short && map === STATUS ? STATUS_SHORT[key] : v[0];
  return `<span class="badge ${v[1]}"><span class="dot"></span>${e(label)}</span>`;
};

// ---------- formatting ----------
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const fmtNum = n => (n === null || n === undefined || n === '' ? '—' : nf.format(Number(n)));
let CURRENCY = 'ر.س';
export const setCurrency = c => { CURRENCY = c || 'ر.س'; };
export const money = n => `${fmtNum(Math.round(Number(n || 0)))} ${CURRENCY}`;
export const fmtDate = d => {
  if (!d) return '—';
  const x = new Date(d.length === 10 ? d + 'T00:00:00' : d);
  return x.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' });
};
export const fmtDateTime = d => {
  if (!d) return '—';
  return new Date(d).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};
export const timeAgo = d => {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'الآن';
  if (s < 3600) return `منذ ${Math.floor(s / 60)} دقيقة`;
  if (s < 86400) return `منذ ${Math.floor(s / 3600)} ساعة`;
  if (s < 86400 * 30) return `منذ ${Math.floor(s / 86400)} يوم`;
  return fmtDate(d);
};
export const fmtDuration = ms => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
export const today = () => new Date().toISOString().slice(0, 10);
export const initials = name => String(name || '؟').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ');
export const monthLabel = ym => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('ar-SA-u-ca-gregory', { month: 'short' });
};

// ---------- API ----------
let TOKEN_KEY = 'mp_token';
let onUnauthorized = () => {};
export function configureApi({ tokenKey, unauthorized }) {
  TOKEN_KEY = tokenKey;
  onUnauthorized = unauthorized || onUnauthorized;
}
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };

export async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('تعذر الاتصال بالخادم، تحقق من الشبكة');
  }
  if (res.status === 401 && !path.includes('/auth/login')) {
    setToken(null);
    onUnauthorized();
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول مجدداً');
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.blob();
  if (!res.ok) throw new Error(data?.error || 'حدث خطأ غير متوقع');
  return data;
}
api.get = p => api('GET', p);
api.post = (p, b) => api('POST', p, b || {});
api.put = (p, b) => api('PUT', p, b || {});
api.del = p => api('DELETE', p);

export async function download(path, filename) {
  const blob = await api('GET', path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const qs = obj => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj || {})) if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ---------- toast ----------
export function toast(msg, type = 'success') {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${icon(type === 'error' ? 'alert' : 'checkCircle')}<span>${e(msg)}</span>`;
  box.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3200);
}
export const toastError = err => toast(err?.message || String(err), 'error');

// ---------- modal ----------
export function modal({ title, body, footer, size = '', onMount }) {
  const bd = document.createElement('div');
  bd.className = 'modal-backdrop';
  bd.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
    <div class="modal-h"><h3>${e(title)}</h3><button class="btn ghost icon sm" data-close aria-label="إغلاق">${icon('x')}</button></div>
    <div class="modal-b">${body}</div>
    ${footer ? `<div class="modal-f">${footer}</div>` : ''}
  </div>`;
  document.body.appendChild(bd);
  document.body.style.overflow = 'hidden';
  const close = () => { bd.remove(); if (!$('.modal-backdrop')) document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  const onKey = ev => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bd.addEventListener('mousedown', ev => { if (ev.target === bd) close(); });
  $$('[data-close]', bd).forEach(b => b.addEventListener('click', close));
  const root = $('.modal', bd);
  onMount?.(root, close);
  setTimeout(() => $('input:not([type=hidden]):not([type=checkbox]), select, textarea', root)?.focus(), 30);
  return { root, close };
}

export function confirmDialog(message, { title = 'تأكيد', okText = 'تأكيد', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title, size: 'narrow',
      body: `<p style="margin:0">${e(message)}</p>`,
      footer: `<button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${e(okText)}</button><button class="btn" data-close>إلغاء</button>`,
      onMount: (root, close) => {
        $('[data-ok]', root).addEventListener('click', () => { done = true; close(); resolve(true); });
      }
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.root)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

// Form modal: fields → returns values on submit via onSubmit(values) (async). Closes when resolved.
export function formModal({ title, fields, values = {}, submitText = 'حفظ', size = '', onSubmit }) {
  const body = `<form class="form-grid" novalidate>${fields.map(f => renderField(f, values[f.name])).join('')}
    <div class="full alert error hidden" data-err></div><button type="submit" class="hidden"></button></form>`;
  return modal({
    title, size, body,
    footer: `<button class="btn primary" data-submit>${e(submitText)}</button><button class="btn" data-close>إلغاء</button>`,
    onMount: (root, close) => {
      const form = $('form', root);
      const btn = $('[data-submit]', root);
      const submit = async ev => {
        ev?.preventDefault();
        const vals = readForm(form, fields);
        const err = $('[data-err]', root);
        err.classList.add('hidden');
        for (const f of fields) {
          if (f.required && (vals[f.name] === '' || vals[f.name] === null || vals[f.name] === undefined)) {
            err.textContent = `${f.label} مطلوب`; err.classList.remove('hidden'); return;
          }
        }
        btn.disabled = true;
        try { await onSubmit(vals); close(); }
        catch (x) { err.textContent = x.message; err.classList.remove('hidden'); }
        finally { btn.disabled = false; }
      };
      form.addEventListener('submit', submit);
      btn.addEventListener('click', submit);
    }
  });
}

function renderField(f, v) {
  const val = v ?? f.default ?? '';
  const cls = f.full ? 'field full' : 'field';
  const req = f.required ? ' <span style="color:var(--danger)">*</span>' : '';
  const label = `<label for="f_${f.name}">${e(f.label)}${req}</label>`;
  const hint = f.hint ? `<div class="hint">${e(f.hint)}</div>` : '';
  const attrs = `id="f_${f.name}" name="${f.name}" ${f.placeholder ? `placeholder="${e(f.placeholder)}"` : ''} ${f.dir ? `dir="${f.dir}"` : ''}`;
  if (f.type === 'select') {
    const opts = (f.options || []).map(o => {
      const [ov, ol] = Array.isArray(o) ? o : [o, o];
      return `<option value="${e(ov)}" ${String(ov) === String(val) ? 'selected' : ''}>${e(ol)}</option>`;
    }).join('');
    return `<div class="${cls}">${label}<select class="input" ${attrs}>${f.empty !== undefined ? `<option value="">${e(f.empty)}</option>` : ''}${opts}</select>${hint}</div>`;
  }
  if (f.type === 'textarea') return `<div class="${cls}">${label}<textarea class="input" ${attrs} rows="${f.rows || 4}">${e(val)}</textarea>${hint}</div>`;
  if (f.type === 'checkbox') return `<div class="${cls}" style="justify-content:flex-end"><label class="check"><input type="checkbox" ${attrs} ${val ? 'checked' : ''}> ${e(f.label)}</label>${hint}</div>`;
  if (f.type === 'html') return `<div class="${cls}">${f.html}</div>`;
  return `<div class="${cls}">${label}<input class="input" type="${f.type || 'text'}" ${attrs} value="${e(val)}" ${f.step ? `step="${f.step}"` : ''} ${f.min !== undefined ? `min="${f.min}"` : ''} autocomplete="off">${hint}</div>`;
}

function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'html') continue;
    const el = form.elements[f.name];
    if (!el) continue;
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'lines') out[f.name] = el.value.split('\n').map(s => s.trim()).filter(Boolean);
    else out[f.name] = el.value.trim();
    if (f.type === 'textarea' && f.lines) out[f.name] = el.value.split('\n').map(s => s.trim()).filter(Boolean);
  }
  return out;
}

// ---------- image compression ----------
export function compressImage(file, maxSide = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('الملف ليس صورة'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('تعذر قراءة الصورة')); };
    img.src = url;
  });
}
export function pickImage({ capture = false } = {}) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    if (capture) inp.setAttribute('capture', 'environment');
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}

// ---------- charts (SVG) ----------
const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];
export const chartColor = i => CHART_COLORS[i % CHART_COLORS.length];

export function barChart({ labels, series, height = 220 }) {
  const W = 600, H = height, pl = 34, pr = 8, pt = 10, pb = 26;
  const max = Math.max(1, ...series.flatMap(s => s.data));
  const nice = niceMax(max);
  const cw = (W - pl - pr) / labels.length;
  const groupW = cw * 0.66;
  const bw = groupW / series.length;
  const y = v => pt + (H - pt - pb) * (1 - v / nice);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = (nice / 4) * i;
    g += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  }
  labels.forEach((lb, i) => {
    const x0 = pl + cw * i + (cw - groupW) / 2;
    series.forEach((s, j) => {
      const v = s.data[i] || 0;
      const h = Math.max(0, H - pb - y(v));
      g += `<rect x="${x0 + j * bw + 1}" y="${y(v)}" width="${Math.max(2, bw - 2)}" height="${h}" rx="3" fill="${s.color || chartColor(j)}"><title>${e(s.name)}: ${fmtNum(v)}</title></rect>`;
    });
    g += `<text x="${pl + cw * i + cw / 2}" y="${H - 6}" text-anchor="middle">${e(lb)}</text>`;
  });
  const legend = series.length > 1 ? `<div class="legend" style="margin-top:8px">${series.map((s, j) => `<span><i style="background:${s.color || chartColor(j)}"></i>${e(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" direction="ltr">${g}</svg>${legend}</div>`;
}

export function lineChart({ labels, series, height = 220, money: isMoney }) {
  const W = 600, H = height, pl = 44, pr = 10, pt = 12, pb = 26;
  const max = Math.max(1, ...series.flatMap(s => s.data));
  const nice = niceMax(max);
  const x = i => pl + ((W - pl - pr) * i) / Math.max(1, labels.length - 1);
  const y = v => pt + (H - pt - pb) * (1 - v / nice);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = (nice / 4) * i;
    g += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  labels.forEach((lb, i) => { g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${e(lb)}</text>`; });
  series.forEach((s, j) => {
    const c = s.color || chartColor(j);
    const pts = s.data.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    g += `<polygon points="${x(0)},${H - pb} ${pts} ${x(s.data.length - 1)},${H - pb}" fill="${c}" opacity=".08"/>`;
    g += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    s.data.forEach((v, i) => { g += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="var(--surface)" stroke="${c}" stroke-width="2"><title>${e(labels[i])}: ${isMoney ? money(v) : fmtNum(v)}</title></circle>`; });
  });
  const legend = series.length > 1 ? `<div class="legend" style="margin-top:8px">${series.map((s, j) => `<span><i style="background:${s.color || chartColor(j)}"></i>${e(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" direction="ltr">${g}</svg>${legend}</div>`;
}

export function donutChart({ items, size = 150, center }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const r = 54, cx = 70, cy = 70, sw = 18, C = 2 * Math.PI * r;
  let off = 0, arcs = '';
  if (!total) arcs = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--gray-50)" stroke-width="${sw}"/>`;
  items.forEach((it, i) => {
    const len = (it.value / (total || 1)) * C;
    arcs += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.color || chartColor(i)}" stroke-width="${sw}"
      stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${cx} ${cy})"><title>${e(it.label)}: ${it.value}</title></circle>`;
    off += len;
  });
  const legend = items.map((it, i) => `<span><i style="background:${it.color || chartColor(i)}"></i>${e(it.label)} <b class="num">${fmtNum(it.value)}</b></span>`).join('');
  return `<div class="donut-wrap chart"><svg viewBox="0 0 140 140" style="width:${size}px;flex-shrink:0">${arcs}
    <text x="70" y="68" text-anchor="middle" style="font-size:24px;font-weight:800;fill:var(--text)">${fmtNum(center ?? total)}</text>
    <text x="70" y="88" text-anchor="middle" style="font-size:11px">الإجمالي</text></svg><div class="legend">${legend}</div></div>`;
}

export function hBars(items, { color = 'var(--primary)', fmt = fmtNum } = {}) {
  const max = Math.max(1, ...items.map(i => i.value));
  if (!items.length) return emptyState('لا توجد بيانات', '', 'chart');
  return items.map(i => `<div class="bar-row"><span title="${e(i.label)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e(i.label)}</span>
    <div class="bar"><span style="width:${(i.value / max) * 100}%;background:${i.color || color}"></span></div><b class="num" style="text-align:left">${fmt(i.value)}</b></div>`).join('');
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return Math.max(4, m * p);
}
function compact(v) {
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace('.0', '') + 'K';
  return fmtNum(v);
}

export const emptyState = (title, sub = '', ic = 'inbox') =>
  `<div class="empty">${icon(ic)}<h4>${e(title)}</h4>${sub ? `<div class="small">${e(sub)}</div>` : ''}</div>`;
export const loading = () => '<div class="spinner"></div>';

// ---------- theme ----------
export function initTheme(key) {
  let t = null;
  try { t = localStorage.getItem(key); } catch {}
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  return t;
}
export function toggleTheme(key) {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(key, t); } catch {}
  return t;
}

// ---------- password change dialog ----------
export function changePasswordDialog({ forced = false } = {}) {
  return formModal({
    title: forced ? 'يرجى تغيير كلمة المرور' : 'تغيير كلمة المرور',
    size: 'narrow',
    fields: [
      ...(forced ? [{ type: 'html', name: '_', full: true, html: `<div class="alert warn">${icon('lock')} لحماية حسابك، يجب تغيير كلمة المرور المؤقتة قبل المتابعة.</div>` }] : []),
      { name: 'current', label: 'كلمة المرور الحالية', type: 'password', required: true, full: true },
      { name: 'next', label: 'كلمة المرور الجديدة', type: 'password', required: true, full: true, hint: '8 أحرف على الأقل' },
      { name: 'confirm', label: 'تأكيد كلمة المرور', type: 'password', required: true, full: true }
    ],
    onSubmit: async v => {
      if (v.next !== v.confirm) throw new Error('كلمتا المرور غير متطابقتين');
      await api.post('/api/auth/password', { current: v.current, next: v.next });
      toast('تم تغيير كلمة المرور بنجاح');
    }
  });
}
