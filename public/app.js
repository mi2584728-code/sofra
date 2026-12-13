/* سفرة — واجهة الاستخدام: راوتر بسيط، نداءات API، وكل الشاشات */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { user: null, settings: {}, cart: [], order: null, cat: 0, view: '' };
// صورة الصنف: ملف حقيقي من /img أو إيموجي
const pic = (v, cls = '') => (v && String(v).startsWith('/') ? `<img class="${cls}" src="${v}" alt="" loading="lazy">` : `<div class="emoji">${v || '🍽️'}</div>`);

// الفاصل العشري نقطة لاتينية وفاصل الآلاف فاصلة: الرمز العربي ٫ بيرسم شعرة مش باينة في خطوط كتير
const arFixSep = (t) => t.replace(/\u066C/g, ',').replace(/\u066B/g, '.');
const fmt = (n) => arFixSep(Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }));
const money = (n) => arFixSep(Number(n || 0).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + ' ' + (S.settings.currency || 'ج.م');
// أرقام أي نص (اسم طاولة، عدّاد) بالعربي-هندي — للعرض بس، القيمة الأصلية ما بتتغيرش
const AR_D = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const arText = (t) => String(t == null ? '' : t).replace(/[0-9]/g, (d) => AR_D[Number(d)]);
// جمع عربي: ١ مفرد، ٢ مثنى، ٣–١٠ جمع، ١١+ مفرد منصوب
const arPlural = (n, one, two, few, many) => {
  const v = Math.round(Number(n) || 0);
  if (v === 1) return one;
  if (v === 2) return two;
  if (v >= 3 && v <= 10) return few;
  return many;
};
const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
// تاريخ مقروء: ١٣ ديسمبر ٢٠٢٦ بدل 2026-12-13
const arDate = (iso) => {
  const d = new Date(String(iso || '').length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return arText(iso);
  return arText(d.getDate()) + ' ' + AR_MONTHS[d.getMonth()] + ' ' + arText(d.getFullYear());
};
const tablesLabel = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v === 1) return 'طاولة واحدة';
  if (v === 2) return 'طاولتان';
  return fmt(v) + ' ' + arPlural(v, 'طاولة', 'طاولتان', 'طاولات', 'طاولة');
};
// تاريخ ووقت مقروءين: «١٣ ديسمبر ٢٠٢٦، ٤:٥٧ م» — نفس شكل arDate بدل ٢٠٢٦/١٢/١٣
const dt = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '—';
  const time = d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }).replace(/\u066C/g, ',').replace(/\u066B/g, '.');
  return arDate(d.toISOString()) + '، ' + time;
};
const dayStr = () => new Date().toISOString().slice(0, 10);

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'content-type': 'application/json' }, credentials: 'same-origin', ...opts,
    body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطأ في الاتصال (' + res.status + ')');
  return data;
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3200);
}

let lastFocus = null;
function modal(title, bodyHtml, onOpen) {
  lastFocus = document.activeElement;
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  if (typeof arabize === 'function') arabize($('#modal-body'));
  $('#modal').hidden = false;
  if (onOpen) onOpen($('#modal-body'));
  const first = $('#modal-body').querySelector('input,select,textarea,button');
  if (first) first.focus();
}
const closeModal = () => {
  $('#modal').hidden = true;
  $('#modal-body').innerHTML = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
};
// حصر التركيز جوه النافذة بـ Tab
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || $('#modal').hidden) return;
  const f = [...$('#modal').querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

function badge(status) {
  const map = { open: ['مفتوح', 'info'], preparing: ['قيد التحضير', 'warn'], ready: ['جاهز', 'ok'], paid: ['مدفوع', 'ok'],
    closed: ['مغلق', 'ok'], void: ['ملغي', 'bad'], new: ['جديد', 'info'], served: ['مُقدَّم', 'ok'],
    free: ['فارغة', 'ok'], busy: ['مشغولة', 'bad'], reserved: ['محجوزة', 'warn'], cleaning: ['تنظيف', 'info'],
    pending: ['معلّق', 'warn'], received: ['مستلم', 'ok'], cancelled: ['ملغي', 'bad'], booked: ['محجوز', 'info'],
    seated: ['جالس', 'ok'], no_show: ['لم يحضر', 'bad'], assigned: ['موزّع', 'info'], on_way: ['في الطريق', 'warn'],
    delivered: ['تم التسليم', 'ok'], dine_in: ['صالة', ''], takeaway: ['تيك أواي', ''], delivery: ['توصيل', ''],
    cash: ['نقدي', 'ok'], card: ['بطاقة', 'info'], wallet: ['محفظة', 'warn'], refund: ['استرجاع', 'bad'] };
  const [label, cls] = map[status] || [status || '—', ''];
  return `<span class="tag ${cls}">${label}</span>`;
}

function table(cols, rows) {
  if (!rows.length) return '<p class="muted" style="padding:16px">لا توجد بيانات بعد.</p>';
  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${cols[i] || ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ---------- الدخول والخروج ---------- */
async function boot() {
  document.documentElement.dataset.theme = localStorage.getItem('sofra-theme') || 'light';
  try {
    const me = await api('/me');
    S.user = me.user;
    await enter();
  } catch (e) {
    $('#login').hidden = false;
    $('#app').hidden = true;
  }
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    const out = await api('/login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } });
    S.user = out.user;
    $('#login-error').textContent = '';
    await enter();
  } catch (err) {
    $('#login-error').textContent = err.message;
  }
});
// أزرار الأدوار: تملّي الحقول وتعمل دخول فعلي
$$('.quick .chip').forEach((b) => b.addEventListener('click', async () => {
  $$('.quick .chip').forEach((x) => x.setAttribute('aria-busy', 'false'));
  b.setAttribute('aria-busy', 'true');
  $('input[name=username]').value = b.dataset.u;
  $('input[name=password]').value = b.dataset.p;
  $('#login-error').textContent = 'بندخل كـ ' + b.querySelector('b').textContent + '…';
  try {
    const out = await api('/login', { method: 'POST', body: { username: b.dataset.u, password: b.dataset.p } });
    S.user = out.user;
    $('#login-error').textContent = '';
    await enter();
  } catch (e) {
    $('#login-error').textContent = e.message;
  } finally { b.setAttribute('aria-busy', 'false'); }
}));

$('#logout-btn').addEventListener('click', async () => { await api('/logout', { method: 'POST' }); location.reload(); });
function setNav(open) {
  document.body.classList.toggle('nav-open', open);
  $('#menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
  const bd = $('#nav-backdrop');
  if (bd) bd.hidden = !open;
}
$('#menu-btn').addEventListener('click', () => setNav(!document.body.classList.contains('nav-open')));
$('#nav-close').addEventListener('click', () => setNav(false));
$('#nav-backdrop').addEventListener('click', () => setNav(false));
$$('#nav a').forEach((a) => a.addEventListener('click', () => setNav(false)));
$('#help-btn').addEventListener('click', () => modal('اختصارات لوحة المفاتيح', `
  <ul class="facts"><li><b>Alt + D</b> — اللوحة</li><li><b>Alt + N</b> — نقطة البيع</li>
  <li><b>Alt + K</b> — شاشة المطبخ</li><li><b>F2</b> — طلب جديد (شاشة الكاشير)</li>
  <li><b>F4</b> — فتح الدفع (شاشة الكاشير)</li><li><b>Esc</b> — إغلاق النافذة</li>
  <li><b>Tab / Shift+Tab</b> — التنقل بين الحقول</li></ul>`));
$('#modal-x').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
$('#theme-btn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('sofra-theme', next);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); setNav(false); document.body.classList.remove('cart-open'); }
  if (e.altKey && e.key === 'n') location.hash = '#/pos';
  if (e.altKey && e.key === 'k') location.hash = '#/kitchen';
  if (e.altKey && e.key === 'd') location.hash = '#/dashboard';
  // اختصارات الكاشير: F2 طلب جديد، F4 الدفع
  if (S.view === 'pos' && !e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.key === 'F2') {
      e.preventDefault();
      if (S.order) { toast('اقفل الطلب الحالي الأول', 'warn'); return; }
      startOrderModal();
    }
    if (e.key === 'F4') {
      e.preventDefault();
      const pay = $('#c-pay');
      if (pay) pay.click(); else toast('مفيش طلب مفتوح', 'warn');
    }
  }
});

async function enter() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  const st = await api('/settings');
  S.settings = st.settings;
  $('#user-pill').textContent = S.user.name + ' · ' + ({ owner: 'مالك', manager: 'مدير', cashier: 'كاشير', waiter: 'ويتر', kitchen: 'مطبخ', store: 'مخزن' }[S.user.role] || S.user.role);
  document.title = S.settings.name + ' — نظام إدارة المطعم';
  const sh = await api('/shifts/current');
  $('#shift-pill').textContent = sh.shift ? 'وردية مفتوحة · ' + sh.shift.staff : 'لا وردية مفتوحة';
  applyNavPerms();
  if (!location.hash || !canArea(NAV_AREA[(location.hash.replace('#/', '') || 'dashboard').split('?')[0]])) {
    location.hash = HOME_VIEW[S.user.role] || '#/dashboard';
  }
  await route();
}

/* ---------- إخفاء لينكات الشاشات اللي الدور مش مسموح له بيها ---------- */
const NAV_AREA = {
  dashboard: 'dashboard', pos: 'orders', tables: 'tables', orders: 'orders', kitchen: 'kitchen',
  delivery: 'delivery', menu: 'menu:read', stock: 'stock', purchases: 'purchases', staff: 'staff',
  customers: 'customers', cash: 'cash', reports: 'reports', settings: 'settings', ideas: null,
  // شاشات الجولة التانية
  kpis: 'reports', forecast: 'reports', engineering: 'reports', abc: 'reports', basket: 'reports',
  heatmap: 'reports', compare: 'reports', movers: 'reports', coupons: 'orders', loyalty: 'customers',
  segments: 'customers', referrals: 'customers', rota: 'shifts', checklists: 'kitchen', counts: 'stock',
  reorder: 'stock', prep: 'kitchen', waitlist: 'tables', drivers: 'delivery', timers: 'kitchen',
  'orders-query': 'orders', 'day-close': 'cash', announcements: 'staff', photos: 'menu:read', backup: 'settings', api: 'settings',
};
const ROLE_AREAS = {
  owner: ['*'], manager: ['*'],
  cashier: ['dashboard', 'orders', 'pay', 'customers', 'cash', 'menu:read', 'tables', 'delivery', 'shifts'],
  waiter: ['dashboard', 'orders', 'tables', 'menu:read', 'customers', 'delivery'],
  kitchen: ['kitchen', 'menu:read'],
  store: ['stock', 'purchases', 'suppliers'], // المخزن مايشوفش تقارير مالية
};
// أول شاشة مسموحة للدور — المطبخ مايشوفش لوحة المبيعات
const HOME_VIEW = { kitchen: '#/kitchen', store: '#/stock' };
function canArea(area) {
  if (!area) return true;
  const list = ROLE_AREAS[(S.user && S.user.role) || ''] || [];
  return list.includes('*') || list.includes(area);
}
window.__canArea = canArea;
function applyNavPerms() {
  $$('#nav a').forEach((a) => {
    const ok = canArea(NAV_AREA[a.dataset.view]);
    a.hidden = !ok;
    a.style.display = ok ? '' : 'none';
  });
  // لو الشاشة المفتوحة مش مسموحة، نرجع للوحة
  const name = (location.hash.replace('#/', '') || 'dashboard').split('?')[0];
  if (!canArea(NAV_AREA[name])) location.hash = '#/dashboard';
}


/* مودال إدخال جوهري بدل نوافذ prompt() بتاعة المتصفح */
function askModal(title, fields, note = '') {
  return new Promise((resolve) => {
    const body = fields.map((f) => (f.options
      ? `<label>${f.label}<select id="${f.id}">${f.options.map((o) => `<option value="${o.v}" ${String(o.v) === String(f.value) ? 'selected' : ''}>${o.t}</option>`).join('')}</select></label>`
      : `<label>${f.label}<input id="${f.id}" type="${f.type || 'text'}" value="${f.value == null ? '' : f.value}" ${f.step ? `step="${f.step}"` : ''} ${f.placeholder ? `placeholder="${f.placeholder}"` : ''}></label>`)).join('')
      + (note ? `<p class="muted small">${note}</p>` : '')
      + '<div class="row" style="margin-top:10px"><button class="btn primary" id="ask-ok">تأكيد</button><button class="btn ghost" id="ask-cancel">إلغاء</button></div>';
    modal(title, body, () => {
      $('#ask-ok').onclick = () => {
        const out = {};
        fields.forEach((f) => { out[f.id] = document.getElementById(f.id).value; });
        closeModal();
        resolve(out);
      };
      $('#ask-cancel').onclick = () => { closeModal(); resolve(null); };
    });
  });
}

/* ---------- تعريب كامل: مفيش كلمة إنجليزي تظهر للمستخدم ---------- */
const AR_MAP = {
  open: 'مفتوح', preparing: 'بيتحضّر', ready: 'جاهز', paid: 'مدفوع', closed: 'مقفول', void: 'ملغي',
  served: 'اتقدم', booked: 'محجوز', seated: 'قاعد', cancelled: 'ملغي', no_show: 'مجاش', pending: 'مستني',
  dine_in: 'صالة', takeaway: 'تيك أواي', delivery: 'توصيل', pickup: 'استلام',
  cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', refund: 'استرجاع',
  owner: 'مالك', manager: 'مدير', cashier: 'كاشير', waiter: 'ويتر', kitchen: 'مطبخ', store: 'مخزن',
  hot: 'ساخن', cold: 'بارد', bar: 'بار', dessert: 'حلويات', drinks: 'مشروبات',
  mm: 'مم', kg: 'كجم', g: 'جم', l: 'لتر', ml: 'مل', pcs: 'قطعة',
  receipt: 'إيصال', bar_printer: 'بار', EXPIRED: 'منتهي', RAMADAN15: 'رمضان١٥',
};
function arabize(root) {
  if (!root) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach((n) => {
    const t = n.nodeValue;
    if (!t || !/[A-Za-z_]/.test(t)) return;
    const out = t.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (w) => (AR_MAP[w] !== undefined ? AR_MAP[w] : w));
    if (out !== t) n.nodeValue = out;
  });
}

const VIEWS = {};
async function route() {
  const name = (location.hash.replace('#/', '') || 'dashboard').split('?')[0];
  // حارس الصلاحيات على كل تنقل، مش عند الدخول بس
  if (S.user && !canArea(NAV_AREA[name])) {
    toast('الدور ده مش مسموح له بالشاشة دي', 'warn');
    location.hash = HOME_VIEW[S.user.role] || '#/dashboard';
    return;
  }
  S.view = name;
  // أي تنقل بين الشاشات يقفل أي نافذة مفتوحة من الشاشة اللي قبلها
  closeModal();
  $$('#nav a').forEach((a) => {
    const on = a.dataset.view === name;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.body.classList.remove('nav-open');
  if (name !== 'kitchen') kdsStop();
  const titles = { dashboard: 'اللوحة', pos: 'نقطة البيع', tables: 'الطاولات', orders: 'الطلبات', kitchen: 'شاشة المطبخ',
    delivery: 'التوصيل', menu: 'القائمة', stock: 'المخزون', purchases: 'المشتريات', staff: 'الموظفون',
    customers: 'العملاء', cash: 'الخزنة والتقفيل', reports: 'التقارير', settings: 'الإعدادات', ideas: 'أفكار التطوير' };
  $('#page-title').textContent = titles[name] || (window.R2_TITLES && window.R2_TITLES[name]) || 'سفرة';
  const view = VIEWS[name] || VIEWS.dashboard;
  try {
    $('#view').innerHTML = '<p class="muted">جارٍ التحميل…</p>';
    await view();
    arabize($('#view'));
  } catch (e) {
    $('#view').innerHTML = `<div class="card"><b>تعذر تحميل الشاشة</b><p class="muted">${e.message}</p></div>`;
  }
}
window.addEventListener('hashchange', route);

/* ---------- اللوحة ---------- */
VIEWS.dashboard = async function () {
  const [st, orders] = await Promise.all([api('/stats/today'), api('/orders?status=open,preparing,ready&limit=8')]);
  const maxH = Math.max(1, ...st.hourly.map((h) => h.n));
  $('#view').innerHTML = `
    <div class="grid k4">
      <div class="card stat"><span class="label">مبيعات اليوم</span><span class="value ok">${money(st.sales)}</span></div>
      <div class="card stat"><span class="label">عدد الطلبات المغلقة</span><span class="value">${fmt(st.orders)}</span></div>
      <div class="card stat"><span class="label">متوسط الفاتورة</span><span class="value">${money(st.avg)}</span></div>
      <div class="card stat"><span class="label">طلبات مفتوحة الآن</span><span class="value">${fmt(st.open_orders)}</span></div>
    </div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card">
        <div class="row between"><h2>الطلبات الجارية</h2><a class="btn sm" href="#/pos">+ طلب جديد</a></div>
        ${table(['الطلب', 'النوع', 'الطاولة', 'الإجمالي', 'الحالة', ''],
          orders.orders.map((o) => [`<b>${o.no}</b>`, badge(o.type), o.table_name || '—', money(o.total), badge(o.status),
            `<a class="btn sm" href="#/orders?id=${o.id}">فتح</a>`]))}
      </div>
      <div class="card">
        <h2>حركة اليوم بالساعة</h2>
        <div class="bars">${st.hourly.map((h) => `<div class="bar" style="height:${Math.round(h.n / maxH * 100)}%" title="${fmt(h.n)} طلب">
          <span>${arText(h.h)}</span></div>`).join('') || '<p class="muted">لا مبيعات اليوم بعد</p>'}</div>
      </div>
    </div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card"><h2>الأكثر مبيعًا اليوم</h2>
        ${st.top.map((t, i) => `<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--line)">
          <span>${arText(i + 1)}. ${t.name}</span><b>${fmt(t.qty)}</b></div>`).join('') || '<p class="muted">لا مبيعات بعد</p>'}
      </div>
      <div class="card"><h2>نواقص المخزون</h2>
        ${st.low_stock.map((l) => `<div class="row between" style="padding:6px 0;border-bottom:1px dashed var(--line)">
          <span>${l.name}</span><span class="tag bad">${fmt(l.stock)} ${l.unit} / حد ${fmt(l.min_stock)}</span></div>`).join('') || '<p class="muted">كل المكوّنات فوق الحد الأدنى ✅</p>'}
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="row between"><h2>اختصارات</h2><span class="muted">Alt+N طلب · Alt+K مطبخ · Alt+D لوحة</span></div>
      <div class="row" style="margin-top:8px">
        <a class="btn" href="#/pos">🧾 نقطة البيع</a><a class="btn" href="#/tables">🪑 الطاولات</a>
        <a class="btn" href="#/kitchen">👨‍🍳 المطبخ</a><a class="btn" href="#/cash">💰 تقفيل اليوم</a>
        <a class="btn" href="#/reports">📈 التقارير</a>
      </div>
    </div>`;
};

/* ---------- حفظ تلقائي لمسودة الطلب المفتوح ---------- */
const DRAFT_KEY = 'sofra.openOrder';
function rememberOrder(o) { try { if (o && o.id) localStorage.setItem(DRAFT_KEY, String(o.id)); else localStorage.removeItem(DRAFT_KEY); } catch (e) {} }
function forgetOrder() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }

/* ---------- نقطة البيع ---------- */
VIEWS.pos = async function () {
  const [items, cats, tables] = await Promise.all([api('/items?active=1'), api('/categories'), api('/tables')]);
  S.items = items.items; S.cats = cats.categories; S.tables = tables.tables;
  // لو فيه طلب مفتوح من قبل (رفريش أو قفل الجهاز) نرجّعه
  if (!S.order) {
    let saved = 0;
    try { saved = Number(localStorage.getItem(DRAFT_KEY) || 0); } catch (e) {}
    if (saved) {
      try {
        const back = (await api('/orders/' + saved)).order;
        if (back && back.status === 'open') { S.order = back; toast('رجّعنا الطلب المفتوح ' + back.no, 'ok'); }
        else forgetOrder();
      } catch (e) { forgetOrder(); }
    }
  }
  let shiftWarn = '';
  try { const cur = await api('/shifts/current'); if (!cur.shift) shiftWarn = '<div class="card" style="border-color:#f0c36d;background:#fff8e6"><b>مفيش وردية مفتوحة.</b> <span class="muted">افتح وردية من الخزنة الأول — الدفع مش هيتسجل من غير وردية.</span> <a class="btn sm" href="#/cash">افتح وردية</a></div>'; } catch (e) {}
  $('#view').innerHTML = `
    ${shiftWarn}
    <div class="pos">
      <div class="pos-menu">
        <div class="card" style="padding:10px">
          <div class="cats">
            <button class="chip ${S.cat === 0 ? 'active' : ''}" data-cat="0">الكل</button>
            ${S.cats.map((c) => `<button class="chip" data-cat="${c.id}">${c.icon} ${c.name}</button>`).join('')}
          </div>
          <input id="pos-search" placeholder="🔍 ابحث عن صنف…" style="margin-top:8px">
        </div>
        <div class="items" id="pos-items"></div>
      </div>
      <div class="cart" id="cart"></div>
    </div>`;
  $$('.cats .chip').forEach((b) => b.addEventListener('click', () => { S.cat = Number(b.dataset.cat); VIEWS.pos(); }));
  $('#pos-search').addEventListener('input', (e) => drawItems(e.target.value));
  drawItems('');
  await drawCart();
};

function drawItems(q) {
  const list = S.items.filter((i) => (!S.cat || i.cat_id === S.cat) && (!q || i.name.includes(q) || (i.name_en || '').toLowerCase().includes(q.toLowerCase())));
  $('#pos-items').innerHTML = list.map((i) => `<button type="button" class="item-card" data-id="${i.id}" data-name="${i.name}">
    ${pic(i.image)}<span class="name">${i.name}</span><span class="price">${money(i.price)}</span></button>`).join('')
    || '<p class="muted">لا أصناف مطابقة</p>';
  $$('.item-card').forEach((c) => c.addEventListener('click', () => addItem(Number(c.dataset.id))));
}

async function addItem(itemId) {
  if (!S.order) return startOrderModal(() => addItem(itemId));
  try {
    const out = await api(`/orders/${S.order.id}/items`, { method: 'POST', body: { item_id: itemId, qty: 1 } });
    S.order = out.order;
    drawCart();
  } catch (e) { toast(e.message, 'bad'); }
}

function startOrderModal(then) {
  const free = S.tables.filter((t) => t.status === 'free' || t.status === 'cleaning');
  modal('طلب جديد', `
    <label>نوع الطلب<select id="o-type">
      <option value="dine_in">صالة</option><option value="takeaway">تيك أواي</option><option value="delivery">توصيل</option></select></label>
    <label>الطاولة<select id="o-table"><option value="">— بدون —</option>
      ${free.map((t) => `<option value="${t.id}">${t.name} · ${t.zone} · ${t.seats} أفراد</option>`).join('')}</select></label>
    <label>عدد الأفراد<input id="o-guests" type="number" value="2" min="1"></label>
    <button class="btn primary wide" id="o-create">بدء الطلب</button>`, () => {
    $('#o-create').onclick = async () => {
      const type = $('#o-type').value;
      const table_id = $('#o-table').value || null;
      if (type === 'dine_in' && !table_id) return toast('اختر طاولة للصالة', 'bad');
      try {
        const out = await api('/orders', { method: 'POST', body: { type, table_id, guests: Number($('#o-guests').value || 1) } });
        S.order = out.order;
        closeModal(); await drawCart(); if (then) then();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

async function drawCart() {
  rememberOrder(S.order);
  const box = $('#cart');
  if (!S.order) {
    box.innerHTML = `<div class="cart-head"><b>الطلب الحالي</b></div>
      <div class="cart-body"><p class="muted">اضغط على صنف لبدء طلب جديد، أو اختر طاولة من شاشة الطاولات.</p></div>
      <div class="cart-foot"><button class="btn primary wide" id="new-order">+ طلب جديد</button>
        <button class="btn wide" id="repeat-order" style="margin-top:6px">🔁 نفس آخر طلب</button></div>`;
    $('#new-order').onclick = () => startOrderModal();
    $('#repeat-order').onclick = async () => {
      try {
        const list = await api('/orders?status=closed&limit=1');
        const last = (list.orders || [])[0];
        if (!last) { toast('مفيش طلبات مقفولة النهاردة', 'bad'); return; }
        const full = await api('/orders/' + last.id);
        const items = (full.order.items || []).filter((i) => i.status !== 'void');
        if (!items.length) { toast('آخر طلب مفيهوش أصناف', 'bad'); return; }
        startOrderModal(async () => {
          for (const it of items) {
            await api('/orders/' + S.order.id + '/items', { method: 'POST', body: { item_id: it.item_id, qty: it.qty } });
          }
          S.order = (await api('/orders/' + S.order.id)).order;
          drawCart();
          toast('اتعمل طلب زي ' + last.no, 'ok');
        });
      } catch (e) { toast(e.message, 'bad'); }
    };
    return;
  }
  const o = S.order;
  box.innerHTML = `
    <div class="cart-head"><div><b>${o.no}</b><div class="muted">${badge(o.type)} ${o.table_name || ''} · ${fmt(o.guests)} أفراد</div></div>
      <div class="row"><button class="btn sm" id="c-clear">إفراغ</button><button class="btn sm" id="c-close-cart">✕</button></div></div>
    <div class="cart-body">${o.items.filter((i) => i.status !== 'void').map((i) => `<div class="cart-line">
        <div><b>${i.name}</b> <span class="muted">${money(i.price)}</span>
          ${i.mods.length ? `<div class="muted">${i.mods.map((m) => m.name).join(' + ')}</div>` : ''}</div>
        <div class="qty"><button data-dec="${i.id}">−</button><b>${fmt(i.qty)}</b><button data-inc="${i.id}">+</button></div>
      </div>`).join('') || '<p class="muted">أضف أصنافًا من القائمة</p>'}</div>
    <div class="cart-foot">
      <div class="line"><span>الإجمالي الفرعي</span><b>${money(o.subtotal)}</b></div>
      ${o.discount_amount ? `<div class="line"><span>خصم</span><b>-${money(o.discount_amount)}</b></div>` : ''}
      ${o.service ? `<div class="line"><span>خدمة ${fmt(S.settings.service)}٪</span><b>${money(o.service)}</b></div>` : ''}
      <div class="line"><span>ضريبة ${fmt(S.settings.tax)}٪</span><b>${money(o.tax)}</b></div>
      ${o.delivery_fee ? `<div class="line"><span>توصيل</span><b>${money(o.delivery_fee)}</b></div>` : ''}
      <div class="line grand"><span>الإجمالي</span><span>${money(o.total)}</span></div>
      <div class="row" style="margin-top:6px">
        <button class="btn sm" id="c-send">إرسال للمطبخ</button>
        <button class="btn sm" id="c-disc">خصم</button>
        <button class="btn sm" id="c-print">إيصال</button>
      </div>
      <button class="btn primary wide" id="c-pay" style="margin-top:6px">💵 الدفع ${money(o.total)}</button>
    </div>`;
  // زرار عائم على الموبايل: من غيره مفيش طريقة تفتح السلة أو تدفع
  const fab = $('#cart-fab');
  if (fab) {
    const lines = o.items.filter((x) => x.status !== 'void').length;
    fab.hidden = !lines;
    $('#cart-fab-total').textContent = lines ? money(o.total) + ' · ' + lines + ' صنف' : '';
    fab.onclick = () => document.body.classList.add('cart-open');
  }
  $$('[data-inc]').forEach((b) => b.onclick = () => changeQty(Number(b.dataset.inc), 1));
  $$('[data-dec]').forEach((b) => b.onclick = () => changeQty(Number(b.dataset.dec), -1));
  $('#c-close-cart').onclick = () => document.body.classList.remove('cart-open');
  $('#c-clear').onclick = async () => {
    for (const i of S.order.items.filter((x) => x.status !== 'void')) {
      S.order = (await api('/orders/items/' + i.id, { method: 'PATCH', body: { qty: 0 } })).order;
    }
    drawCart();
  };
  $('#c-send').onclick = async () => {
    try { const out = await api(`/orders/${o.id}/send`, { method: 'POST' }); toast('تم إرسال ' + out.sent + ' بند للمطبخ', 'ok'); } catch (e) { toast(e.message, 'bad'); }
  };
  $('#c-print').onclick = () => window.open(`/api/orders/${o.id}/receipt?print=1`, '_blank');
  $('#c-disc').onclick = () => discountModal(o);
  $('#c-pay').onclick = () => payModal(o);
}

async function changeQty(lineId, delta) {
  const line = S.order.items.find((i) => i.id === lineId);
  const qty = line.qty + delta;
  try { S.order = (await api('/orders/items/' + lineId, { method: 'PATCH', body: { qty } })).order; drawCart(); }
  catch (e) { toast(e.message, 'bad'); }
}

function discountModal(o) {
  modal('خصم على الطلب', `
    <label>القيمة<input id="d-val" type="number" value="${o.discount || 0}" min="0"></label>
    <label>النوع<select id="d-type"><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></label>
    <button class="btn primary wide" id="d-apply">تطبيق</button>`, () => {
    $('#d-apply').onclick = async () => {
      try {
        S.order = (await api(`/orders/${o.id}/discount`, { method: 'POST', body: { value: Number($('#d-val').value), type: $('#d-type').value } })).order;
        closeModal(); drawCart(); toast('تم تطبيق الخصم', 'ok');
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

function payModal(o) {
  modal('تحصيل المبلغ', `
    <div class="card" style="box-shadow:none"><div class="row between"><span>المطلوب</span><b>${money(o.total)}</b></div>
    <div class="row between"><span>المدفوع سابقًا</span><b>${money(o.paid)}</b></div></div>
    <label>طريقة الدفع<select id="p-method"><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="wallet">محفظة</option></select></label>
    <label>المبلغ المستلم<input id="p-amount" type="number" value="${Math.max(0, o.total - o.paid).toFixed(2)}"></label>
    <label>إكرامية<input id="p-tip" type="number" value="${o.tip || 0}"></label>
    <button class="btn ok wide" id="p-do">تأكيد الدفع وإغلاق الطلب</button>`, () => {
    $('#p-do').onclick = async () => {
      try {
        const tip = Number($('#p-tip').value || 0);
        if (tip !== (o.tip || 0)) await api(`/orders/${o.id}/tip`, { method: 'POST', body: { tip } });
        const paid = await api(`/orders/${o.id}/pay`, { method: 'POST', body: { method: $('#p-method').value, amount: Number($('#p-amount').value) } });
        await api(`/orders/${o.id}/close`, { method: 'POST' });
        toast('تم الدفع. الباقي ' + money(paid.change), 'ok');
        closeModal(); S.order = null; forgetOrder(); drawCart(); VIEWS.pos();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

/* ---------- الطاولات ---------- */
VIEWS.tables = async function () {
  const [t, res] = await Promise.all([api('/tables'), api('/reservations')]);
  const zones = [...new Set(t.tables.map((x) => x.zone))];
  $('#view').innerHTML = `
    <div class="row between"><h2>مخطط الصالة</h2>
      <div class="row"><button class="btn sm" id="add-table">+ طاولة</button><button class="btn sm" id="add-res">+ حجز</button></div></div>
    ${zones.map((z) => `<div class="section-head"><h3>${arText(z)}</h3><span class="muted">${tablesLabel(t.tables.filter((x) => x.zone === z).length)}</span></div>
      <div class="floor">${t.tables.filter((x) => x.zone === z).map((x) => `<div class="table-tile ${x.status}" data-id="${x.id}" role="button" tabindex="0">
        <div class="n">${arText(x.name)}</div><div class="s">${fmt(x.seats)} أفراد</div>
        <div class="s">${x.open_order ? x.open_order : (x.status === 'free' ? 'فارغة' : badge(x.status))}</div>
        ${x.open_total ? `<div class="s"><b>${money(x.open_total)}</b></div>` : ''}</div>`).join('')}</div>`).join('')}
    <div class="card" style="margin-top:16px"><h2>الحجوزات</h2>
      ${table(['الاسم', 'الهاتف', 'الأفراد', 'الوقت', 'الطاولة', 'الحالة', ''],
        res.reservations.map((r) => [r.name, r.phone ? arText(r.phone) : '—', fmt(r.guests), dt(r.at), arText(r.table_name || '—'), badge(r.status),
          `<button class="btn sm" data-res="${r.id}">تغيير</button>`]))}</div>`;
  $$('.table-tile').forEach((el) => {
    el.onclick = () => tableMenu(Number(el.dataset.id));
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tableMenu(Number(el.dataset.id)); } };
  });
  $('#add-table').onclick = () => modal('طاولة جديدة', `
    <label>الاسم<input id="t-name" placeholder="ط13"></label>
    <label>المنطقة<input id="t-zone" value="الصالة الرئيسية"></label>
    <label>عدد الأفراد<input id="t-seats" type="number" value="4"></label>
    <button class="btn primary wide" id="t-save">حفظ</button>`, () => {
    $('#t-save').onclick = async () => {
      try { await api('/tables', { method: 'POST', body: { name: $('#t-name').value, zone: $('#t-zone').value, seats: Number($('#t-seats').value) } }); toast('اتضافت الطاولة', 'ok'); closeModal(); VIEWS.tables(); }
      catch (e) { toast(e.message, 'bad'); }
    };
  });
  $('#add-res').onclick = () => reservationModal(t.tables);
  $$('[data-res]').forEach((b) => b.onclick = async () => {
    const ans = await askModal('تغيير حالة الحجز', [{ id: 'st', label: 'الحالة', type: 'select', value: 'seated',
      options: [{ v: 'booked', t: 'محجوز' }, { v: 'seated', t: 'وصل' }, { v: 'cancelled', t: 'ملغي' }, { v: 'no_show', t: 'لم يحضر' }] }]);
    if (!ans) return;
    const st = ans.st;
    await api('/reservations/' + b.dataset.res + '/status', { method: 'POST', body: { status: st } });
    toast('اتغيرت حالة الحجز', 'ok'); VIEWS.tables();
  });
};

function tableMenu(id) {
  const t = S.tables ? S.tables.find((x) => x.id === id) : null;
  api('/tables').then((out) => {
    const table_ = out.tables.find((x) => x.id === id);
    modal('طاولة ' + table_.name, `
      <div class="row">${['free', 'busy', 'reserved', 'cleaning'].map((s) => `<button class="btn sm" data-st="${s}">${badge(s)}</button>`).join('')}</div>
      ${table_.open_order ? `<button class="btn primary wide" id="open-order">فتح الطلب ${table_.open_order}</button>
        <button class="btn wide" id="move-table">نقل الطلب لطاولة أخرى</button>` : '<button class="btn primary wide" id="new-here">+ طلب على هذه الطاولة</button>'}
      <button class="btn wide" id="res-here">حجز على الطاولة</button>`, () => {
      $$('[data-st]').forEach((b) => b.onclick = async () => {
        await api('/tables/' + id + '/status', { method: 'POST', body: { status: b.dataset.st } });
        toast('اتغيرت حالة الطاولة', 'ok'); closeModal(); VIEWS.tables();
      });
      if ($('#open-order')) $('#open-order').onclick = async () => {
        const o = await api('/orders?status=open,preparing,ready,paid&limit=50');
        const hit = o.orders.find((x) => x.no === table_.open_order);
        if (hit) { S.order = (await api('/orders/' + hit.id)).order; closeModal(); location.hash = '#/pos'; }
      };
      if ($('#new-here')) $('#new-here').onclick = async () => {
        const out = await api('/orders', { method: 'POST', body: { type: 'dine_in', table_id: id, guests: table_.seats } });
        S.order = out.order; closeModal(); location.hash = '#/pos'; toast('تم بدء الطلب ' + out.order.no, 'ok');
      };
      if ($('#move-table')) $('#move-table').onclick = async () => {
        const o = await api('/orders?status=open&limit=50');
        const hit = o.orders.find((x) => x.no === table_.open_order);
        const ans = await askModal('نقل الطلب لطاولة تانية', [{ id: 't', label: 'رقم الطاولة الهدف', type: 'number', value: '' }]);
        const target = ans ? ans.t : '';
        if (hit && target) { await api('/orders/' + hit.id + '/move', { method: 'POST', body: { table_id: Number(target) } }); toast('اتنقل الطلب لطاولة ' + fmt(target), 'ok'); closeModal(); VIEWS.tables(); }
      };
      $('#res-here').onclick = () => { closeModal(); reservationModal(null, id); };
    });
  });
}

function reservationModal(tables, tableId) {
  api('/tables').then((t) => modal('حجز جديد', `
    <label>اسم العميل<input id="r-name"></label>
    <label>الهاتف<input id="r-phone"></label>
    <label>عدد الأفراد<input id="r-guests" type="number" value="2"></label>
    <label>الوقت<input id="r-at" type="datetime-local"></label>
    <label>الطاولة<select id="r-table"><option value="">—</option>${t.tables.map((x) => `<option value="${x.id}" ${tableId === x.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
    <button class="btn primary wide" id="r-save">حفظ الحجز</button>`, () => {
    $('#r-save').onclick = async () => {
      try {
        await api('/reservations', { method: 'POST', body: { name: $('#r-name').value, phone: $('#r-phone').value,
          guests: Number($('#r-guests').value), at: $('#r-at').value || new Date().toISOString(), table_id: $('#r-table').value || null } });
        closeModal(); toast('تم تسجيل الحجز', 'ok'); VIEWS.tables();
      } catch (e) { toast(e.message, 'bad'); }
    };
  }));
}

/* ---------- الطلبات ---------- */
VIEWS.orders = async function () {
  const q = new URLSearchParams((location.hash.split('?')[1] || ''));
  const status = q.get('status') || '';
  const type = q.get('type') || '';
  const search = q.get('q') || '';
  const out = await api(`/orders?limit=200${status ? '&status=' + status : ''}${type ? '&type=' + type : ''}${search ? '&q=' + encodeURIComponent(search) : ''}`);
  $('#view').innerHTML = `
    <div class="card">
      <div class="row between">
        <div class="row">
          <select id="f-status"><option value="">كل الحالات</option>
            ${['open', 'preparing', 'ready', 'paid', 'closed', 'void'].map((s) => `<option value="${s}" ${status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <select id="f-type"><option value="">كل الأنواع</option>
            ${['dine_in', 'takeaway', 'delivery'].map((s) => `<option value="${s}" ${type === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <input id="f-q" placeholder="رقم الطلب أو العميل" value="${search}" style="width:200px">
          <button class="btn sm" id="f-go">بحث</button>
        </div>
        <div class="row"><a class="btn sm primary" href="#/pos">+ طلب جديد</a>
          <button class="btn sm" id="exp-orders">تصدير ملف</button></div>
      </div>
    </div>
    <div class="card pad0" style="margin-top:12px">
      ${table(['الطلب', 'النوع', 'الطاولة/العميل', 'الموظف', 'الإجمالي', 'المدفوع', 'الحالة', 'التاريخ', ''],
        out.orders.map((o) => [`<b>${o.no}</b>`, badge(o.type), o.table_name || o.customer_name || '—', o.staff_name || '—',
          money(o.total), money(o.paid), badge(o.status), dt(o.created),
          `<button class="btn sm" data-open="${o.id}">تفاصيل</button>`]))}
    </div>`;
  $('#f-go').onclick = () => {
    const p = new URLSearchParams();
    if ($('#f-status').value) p.set('status', $('#f-status').value);
    if ($('#f-type').value) p.set('type', $('#f-type').value);
    if ($('#f-q').value) p.set('q', $('#f-q').value);
    location.hash = '#/orders?' + p.toString();
  };
  $('#exp-orders').onclick = () => window.open('/api/reports/export?type=by-item', '_blank');
  $$('[data-open]').forEach((b) => b.onclick = () => orderModal(Number(b.dataset.open)));
  if (q.get('id')) orderModal(Number(q.get('id')));
};

async function orderModal(id) {
  const { order: o } = await api('/orders/' + id);
  modal('الطلب ' + o.no, `
    <div class="row between"><div>${badge(o.type)} ${badge(o.status)} <span class="muted">${dt(o.created)}</span></div>
      <div class="muted">${o.table_name || ''} ${o.customer_name || ''} ${o.staff_name || ''}</div></div>
    <div class="table-wrap" style="max-height:40vh">${table(['الصنف', 'الكمية', 'السعر', 'الإجمالي', 'الحالة', ''],
      o.items.map((i) => [i.name + (i.mods.length ? `<div class="muted">${i.mods.map((m) => m.name).join(' + ')}</div>` : ''),
        i.qty, fmt(i.price), fmt(i.price * i.qty), badge(i.status),
        i.status === 'void' ? '' : `<button class="btn sm" data-void="${i.id}">إلغاء</button>`]))}</div>
    <div class="card" style="box-shadow:none">
      <div class="row between"><span>الإجمالي الفرعي</span><b>${money(o.subtotal)}</b></div>
      <div class="row between"><span>الخصم</span><b>${money(o.discount_amount)}</b></div>
      <div class="row between"><span>الخدمة</span><b>${money(o.service)}</b></div>
      <div class="row between"><span>الضريبة</span><b>${money(o.tax)}</b></div>
      <div class="row between"><span>الإكرامية</span><b>${money(o.tip)}</b></div>
      <div class="row between" style="font-size:17px"><b>الإجمالي</b><b>${money(o.total)}</b></div>
      <div class="row between"><span>المدفوع</span><b>${money(o.paid)}</b></div>
    </div>
    <div class="row">
      <button class="btn sm" id="om-receipt">إيصال</button>
      <button class="btn sm" id="om-invoice">فاتورة A4</button>
      ${o.status !== 'closed' && o.status !== 'void' ? `<button class="btn sm" id="om-send">إرسال للمطبخ</button>
        <button class="btn sm ok" id="om-pay">دفع</button><button class="btn sm danger" id="om-void">إلغاء الطلب</button>` : ''}
      ${o.status === 'closed' ? `<button class="btn sm danger" id="om-refund">استرجاع</button>` : ''}
      <button class="btn sm" id="om-split">فصل بنود</button>
    </div>`, () => {
    $('#om-receipt').onclick = () => window.open(`/api/orders/${o.id}/receipt?print=1`, '_blank');
    $('#om-invoice').onclick = () => window.open(`/api/orders/${o.id}/invoice`, '_blank');
    if ($('#om-send')) $('#om-send').onclick = async () => {
      try { await api(`/orders/${o.id}/send`, { method: 'POST' }); toast('تم الإرسال للمطبخ', 'ok'); closeModal(); route(); } catch (e) { toast(e.message, 'bad'); }
    };
    if ($('#om-pay')) $('#om-pay').onclick = () => { closeModal(); S.order = o; location.hash = '#/pos'; setTimeout(() => payModal(o), 300); };
    if ($('#om-void')) $('#om-void').onclick = async () => {
      if (!confirm('إلغاء الطلب ' + o.no + '؟')) return;
      await api(`/orders/${o.id}/void`, { method: 'POST', body: { reason: 'إلغاء يدوي' } }); toast('اتلغى الطلب ' + o.no, 'ok'); closeModal(); route();
    };
    if ($('#om-refund')) $('#om-refund').onclick = async () => {
      const ans = await askModal('استرجاع مبلغ', [{ id: 'a', label: 'المبلغ', type: 'number', value: o.total, step: '0.01' }], 'إجمالي الطلب ' + money(o.total));
      if (!ans || ans.a === '') return;
      const amount = ans.a;
      try { await api(`/orders/${o.id}/refund`, { method: 'POST', body: { amount: Number(amount) } }); toast('تم الاسترجاع', 'ok'); closeModal(); } catch (e) { toast(e.message, 'bad'); }
    };
    $$('[data-void]').forEach((b) => b.onclick = async () => {
      await api('/orders/items/' + b.dataset.void, { method: 'DELETE' }); toast('اتلغى البند', 'ok'); closeModal(); orderModal(o.id);
    });
    $('#om-split').onclick = async () => {
      const ids = o.items.filter((i) => i.status !== 'void').map((i) => i.id);
      const ans = await askModal('فصل بنود على فاتورة جديدة',
        [{ id: 'ids', label: 'أرقام البنود مفصولة بفاصلة', type: 'text', placeholder: 'مثال: 12,13' }],
        o.items.map((i) => i.id + ': ' + i.name).join(' · '));
      const picked = ans ? ans.ids : '';
      if (!picked) return;
      try {
        await api(`/orders/${o.id}/split`, { method: 'POST', body: { item_ids: picked.split(',').map(Number) } });
        toast('تم فصل الطلب', 'ok'); closeModal(); route();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}


/* ---------- شاشة مطبخ تفضل صاحية: Wake Lock + تحديث تلقائي + تنبيه صوتي ---------- */
const KDS = { timer: null, lock: null, seen: new Set(), lastTicket: null, lastOk: null, hideReady: false };
function kdsBeep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = new C(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    o.start(); o.stop(ctx.currentTime + 0.55);
  } catch (e) {}
}
async function kdsLock() {
  try {
    if (!('wakeLock' in navigator)) return false;
    if (KDS.lock) return true;
    KDS.lock = await navigator.wakeLock.request('screen');
    KDS.lock.addEventListener('release', () => { KDS.lock = null; });
    return true;
  } catch (e) { return false; }
}
function kdsStop() {
  if (KDS.timer) { clearInterval(KDS.timer); KDS.timer = null; }
  if (KDS.lock) { try { KDS.lock.release(); } catch (e) {} KDS.lock = null; }
}
function kdsStatus(kind, msg) {
  const el = document.getElementById('k-status');
  if (!el) return;
  const t = new Date().toLocaleTimeString('ar-EG');
  if (kind === 'bad') {
    el.innerHTML = '<b style="color:#b91c1c">الاتصال بالسيرفر اتقطع — التذاكر مش بتوصل.</b> آخر محاولة ' + t + (msg ? ' · ' + msg : '') + ' · هنجرب تاني كل ٢٠ ثانية.';
    el.style.background = '#fee2e2'; el.style.padding = '6px 8px'; el.style.borderRadius = '8px';
  } else {
    KDS.lastOk = Date.now();
    const since = KDS.lastTicket ? Math.round((Date.now() - KDS.lastTicket) / 60000) : null;
    el.textContent = 'متصل · آخر تحديث ' + t + (since !== null ? ' · آخر تذكرة جديدة قبل ' + since + ' دقيقة' : '');
    el.style.background = ''; el.style.padding = ''; el.style.borderRadius = '';
  }
}

async function kdsStart(tickets) {
  kdsStop();
  const ids = tickets.map((t) => t.id);
  if (!KDS.seen.size) ids.forEach((id) => KDS.seen.add(id));
  else {
    const fresh = ids.filter((id) => !KDS.seen.has(id));
    ids.forEach((id) => KDS.seen.add(id));
    if (fresh.length) { kdsBeep(); toast('تذكرة جديدة في المطبخ', 'ok'); }
  }
  const on = await kdsLock();
  const pill = document.getElementById('k-lock');
  if (pill) { pill.textContent = on ? 'الشاشة مش هتنام ✅' : 'الشاشة ممكن تنام — دوس لتثبيتها'; pill.dataset.on = on ? '1' : '0'; }
  kdsStatus('ok');
  KDS.timer = setInterval(async () => {
    if (document.hidden || S.view !== 'kitchen') return;
    try {
      const out = await api('/kitchen');
      const now = out.tickets.map((t) => t.id);
      const fresh = now.filter((id) => !KDS.seen.has(id));
      now.forEach((id) => KDS.seen.add(id));
      if (fresh.length) { kdsBeep(); toast('تذكرة جديدة في المطبخ', 'ok'); KDS.lastTicket = Date.now(); }
      kdsStatus('ok');
      if (S.view === 'kitchen') VIEWS.kitchen();
    } catch (e) { kdsStatus('bad', e.message); }
  }, 20000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.view === 'kitchen') { kdsLock(); VIEWS.kitchen(); }
});

/* ---------- شاشة المطبخ ---------- */
VIEWS.kitchen = async function () {
  const out = await api('/kitchen');
  $('#view').innerHTML = `
    <div class="row between"><h2>تذاكر المطبخ (${fmt(out.tickets.length)})</h2>
      <div class="row"><span class="muted" id="k-clock">${new Date().toLocaleTimeString('ar-EG')}</span>
      <button class="btn sm" id="k-hide">${KDS.hideReady ? 'إظهار الجاهز' : 'إخفاء الجاهز'}</button>
      <button class="btn sm" id="k-lock" data-on="0">الشاشة مش هتنام</button>
      <button class="btn sm" id="k-refresh">تحديث</button></div></div>
    <p class="muted small">الشاشة بتتحدث لوحدها كل ٢٠ ثانية وبترن لما تيجي تذكرة جديدة. سيبها مفتوحة على تابلت المطبخ.</p>
    <div id="k-status" class="muted small">جارٍ التحديث…</div>
    <div class="kds" id="kds">${out.tickets.map((t) => `<div class="ticket ${t.mins > 20 ? 'late' : ''}">
      <header><span>${t.no}</span><span>${t.table_name || t.type} · ${t.mins} د</span></header>
      ${t.items.filter((i) => !(KDS.hideReady && i.status === 'ready')).map((i) => `<div class="t-line ${i.status === 'ready' ? 'done' : ''}">
        <span><b>${fmt(i.qty)}×</b> ${i.name}${i.mods.length ? `<div class="muted">${i.mods.map((m) => m.name).join(' + ')}</div>` : ''}</span>
        <button class="btn sm" data-item="${t.id}:${i.id}">${i.status === 'ready' ? '✓' : 'تم'}</button></div>`).join('')}
      <div class="t-foot"><button class="btn sm" data-all="${t.id}">الكل جاهز</button>
        <button class="btn sm" data-ticket="${t.id}">طباعة التذكرة</button>
        <button class="btn sm primary" data-bump="${t.id}">إنهاء التذكرة</button></div>
    </div>`).join('') || '<p class="muted">لا تذاكر في الانتظار — كل الطلبات تحت السيطرة 👌</p>'}</div>`;
  $('#k-refresh').onclick = VIEWS.kitchen;
  $('#k-hide').onclick = () => { KDS.hideReady = !KDS.hideReady; VIEWS.kitchen(); };
  $('#k-lock').onclick = async () => { await kdsLock(); VIEWS.kitchen(); };
  document.title = out.tickets.length ? '(' + fmt(out.tickets.length) + ') شاشة المطبخ — سفرة' : 'شاشة المطبخ — سفرة';
  kdsStart(out.tickets);
  $$('[data-item]').forEach((b) => b.onclick = async () => {
    const [o, i] = b.dataset.item.split(':');
    await api(`/kitchen/${o}/item/${i}`, { method: 'POST', body: { status: 'ready' } }); toast('البند جاهز', 'ok'); VIEWS.kitchen();
  });
  $$('[data-all]').forEach((b) => b.onclick = async () => {
    await api('/kitchen/' + b.dataset.all + '/bump', { method: 'POST' });
    toast('التذكرة كلها جاهزة', 'ok'); VIEWS.kitchen();
  });
  $$('[data-ticket]').forEach((b) => b.onclick = () => window.open('/api/kitchen/' + b.dataset.ticket + '/ticket?print=1', '_blank'));
  $$('[data-bump]').forEach((b) => b.onclick = async () => {
    await api(`/kitchen/${b.dataset.bump}/bump`, { method: 'POST' }); toast('تم إنهاء التذكرة', 'ok'); VIEWS.kitchen();
  });
};

/* ---------- التوصيل ---------- */
VIEWS.delivery = async function () {
  const out = await api('/deliveries');
  $('#view').innerHTML = `
    <div class="row between"><h2>طلبات التوصيل</h2><button class="btn sm" id="d-refresh">تحديث</button></div>
    <div class="card pad0" style="margin-top:10px">
      ${table(['الطلب', 'العميل', 'العنوان', 'الهاتف', 'الإجمالي', 'الحالة', 'السائق', ''],
        out.deliveries.map((d) => [d.no, d.customer || '—', d.address || '—', d.phone || '—', money(d.total), badge(d.status),
          d.driver_id ? (out.drivers.find((x) => x.id === d.driver_id) || {}).name || d.driver_id : '—',
          `<button class="btn sm" data-d="${d.id}">تحديث</button>`]))}
    </div>`;
  $('#d-refresh').onclick = VIEWS.delivery;
  $$('[data-d]').forEach((b) => b.onclick = () => {
    const d = out.deliveries.find((x) => String(x.id) === b.dataset.d);
    modal('توصيل ' + d.no, `
      <label>الحالة<select id="ds"><option value="assigned">توزيع</option><option value="on_way">في الطريق</option>
        <option value="delivered">تم التسليم</option><option value="cancelled">إلغاء</option></select></label>
      <label>السائق<select id="drv"><option value="">—</option>${out.drivers.map((x) => `<option value="${x.id}">${x.name}</option>`).join('')}</select></label>
      <button class="btn primary wide" id="ds-save">حفظ</button>`, () => {
      $('#ds-save').onclick = async () => {
        await api('/deliveries/' + d.id + '/status', { method: 'POST', body: { status: $('#ds').value, driver_id: $('#drv').value || null } });
        const st = { assigned: 'توزيع', on_way: 'في الطريق', delivered: 'تم التسليم', cancelled: 'ملغي' }[$('#ds').value] || 'اتحفظ';
        toast('التوصيل ' + d.no + ' بقى «' + st + '»', 'ok');
        closeModal(); VIEWS.delivery();
      };
    });
  });
};

/* ---------- القائمة ---------- */
VIEWS.menu = async function () {
  const [items, cats] = await Promise.all([api('/items'), api('/categories')]);
  $('#view').innerHTML = `
    <div class="row between"><h2>الأصناف (${fmt(items.items.length)})</h2>
      <div class="row"><button class="btn sm" id="m-bulk">تعديل أسعار جماعي</button>
      <button class="btn sm primary" id="m-add">+ صنف جديد</button><button class="btn sm" id="c-add">+ قسم</button></div></div>
    <div class="card" style="margin:10px 0">
      <div class="row">${cats.categories.map((c) => `<span class="chip">${c.icon} ${c.name} · ${c.items} صنف</span>`).join('')}</div>
    </div>
    <div class="card pad0">${table(['', 'الصنف', 'القسم', 'السعر', 'التكلفة', 'الهامش', 'المطبخ', 'الحالة', ''],
      items.items.map((i) => [`<span class="thumb-cell">${i.image && (i.image.startsWith('/') || i.image.startsWith('data:')) ? '<img src="' + i.image + '" alt="" loading="lazy" class="thumb">' : i.image}</span>`,
        `<b>${i.name}</b><div class="muted">${i.name_en}</div>`, i.cat_name, fmt(i.price), fmt(i.cost),
        (i.price ? Math.round((i.price - i.cost) / i.price * 100) : 0) + '%', i.station, i.active ? badge('ready') : badge('void'),
        `<button class="btn sm" data-edit="${i.id}">تعديل</button> <button class="btn sm" data-toggle="${i.id}">${i.active ? 'إيقاف' : 'تشغيل'}</button>`]))}</div>`;
  $('#m-add').onclick = () => itemModal(null, cats.categories);
  $('#c-add').onclick = () => modal('قسم جديد', `
    <label>الاسم<input id="c-name"></label><label>English<input id="c-en"></label>
    <label>إيموجي<input id="c-icon" value="🍽️"></label><button class="btn primary wide" id="c-save">حفظ</button>`, () => {
    $('#c-save').onclick = async () => {
      await api('/categories', { method: 'POST', body: { name: $('#c-name').value, name_en: $('#c-en').value, icon: $('#c-icon').value } });
      toast('اتضاف القسم', 'ok'); closeModal(); VIEWS.menu();
    };
  });
  $('#m-bulk').onclick = () => modal('تعديل أسعار جماعي', `
    <label>النسبة %<input id="b-pct" type="number" value="5" step="0.5"></label>
    <label>القسم<select id="b-cat"><option value="">كل الأقسام</option>${cats.categories.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select></label>
    <button class="btn primary wide" id="b-go">تطبيق</button>`, () => {
    $('#b-go').onclick = async () => {
      const out = await api('/items/bulk-price', { method: 'POST', body: { percent: Number($('#b-pct').value), cat_id: $('#b-cat').value || null } });
      closeModal(); toast('تم تعديل ' + out.changed + ' صنفًا', 'ok'); VIEWS.menu();
    };
  });
  $$('[data-edit]').forEach((b) => b.onclick = () => itemModal(items.items.find((x) => x.id === Number(b.dataset.edit)), cats.categories));
  $$('[data-toggle]').forEach((b) => b.onclick = async () => { await api('/items/' + b.dataset.toggle + '/toggle', { method: 'POST' }); VIEWS.menu(); });
};

function itemModal(item, cats) {
  const it = item || { name: '', name_en: '', price: '', cost: '', cat_id: cats[0].id, image: '🍽️', station: 'hot', prep: 5, desc: '' };
  modal(item ? 'تعديل صنف' : 'صنف جديد', `
    <label>الاسم<input id="i-name" value="${it.name}"></label>
    <label>English<input id="i-en" value="${it.name_en}"></label>
    <label>القسم<select id="i-cat">${cats.map((c) => `<option value="${c.id}" ${c.id === it.cat_id ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label>
    <label>السعر<input id="i-price" type="number" value="${it.price}"></label>
    <label>التكلفة<input id="i-cost" type="number" value="${it.cost}"></label>
    <label>إيموجي أو رابط صورة<input id="i-image" value="${it.image.startsWith('data:') ? '' : it.image}"></label>
    <label>المحطة<select id="i-station">${['hot', 'cold', 'bar'].map((s) => `<option value="${s}" ${it.station === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <label>دقائق التحضير<input id="i-prep" type="number" value="${it.prep}"></label>
    <label>الوصف<input id="i-desc" value="${it.desc || ''}"></label>
    <button class="btn primary wide" id="i-save">حفظ</button>`, () => {
    $('#i-save').onclick = async () => {
      const body = { name: $('#i-name').value, name_en: $('#i-en').value, cat_id: Number($('#i-cat').value),
        price: Number($('#i-price').value), cost: Number($('#i-cost').value), image: $('#i-image').value || '🍽️',
        station: $('#i-station').value, prep: Number($('#i-prep').value), desc: $('#i-desc').value };
      try {
        if (item) await api('/items/' + item.id, { method: 'PUT', body });
        else await api('/items', { method: 'POST', body });
        closeModal(); toast('تم الحفظ', 'ok'); VIEWS.menu();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

/* ---------- المخزون ---------- */
VIEWS.stock = async function () {
  const [ing, moves, waste] = await Promise.all([api('/ingredients'), api('/stock/moves'), api('/waste')]);
  $('#view').innerHTML = `
    <div class="grid k3">
      <div class="card stat"><span class="label">قيمة المخزون</span><span class="value">${money(ing.total_value)}</span></div>
      <div class="card stat"><span class="label">مكوّنات تحت الحد</span><span class="value bad">${fmt(ing.ingredients.filter((i) => i.low).length)}</span></div>
      <div class="card stat"><span class="label">تكلفة الهالك</span><span class="value">${money(waste.rows.reduce((a, w) => a + w.cost, 0))}</span></div>
    </div>
    <div class="row between" style="margin-top:14px"><h2>المكوّنات</h2>
      <div class="row"><button class="btn sm" id="s-waste">تسجيل هالك</button><button class="btn sm primary" id="s-add">+ مكوّن</button></div></div>
    <div class="card pad0">${table(['المكوّن', 'الرصيد', 'الوحدة', 'الحد الأدنى', 'التكلفة', 'القيمة', 'المورد', ''],
      ing.ingredients.map((i) => [i.name, `<b class="${i.low ? 'bad' : ''}">${fmt(i.stock)}</b>`, i.unit, fmt(i.min_stock), fmt(i.cost),
        money(i.value), i.supplier || '—',
        `<button class="btn sm" data-adj="${i.id}">تعديل رصيد</button>`]))}</div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card"><h3>آخر حركات المخزون</h3>${table(['المكوّن', 'الكمية', 'النوع', 'المرجع'],
        moves.rows.slice(0, 12).map((m) => [m.name, fmt(m.qty), m.kind, m.ref || '—']))}</div>
      <div class="card"><h3>الهالك</h3>${table(['المكوّن', 'الكمية', 'السبب', 'التكلفة'],
        waste.rows.slice(0, 12).map((w) => [w.name, fmt(w.qty) + ' ' + w.unit, w.reason, money(w.cost)]))}</div>
    </div>`;
  $('#s-add').onclick = () => modal('مكوّن جديد', `
    <label>الاسم<input id="g-name"></label><label>الوحدة<input id="g-unit" value="كجم"></label>
    <label>الرصيد<input id="g-stock" type="number" value="0"></label>
    <label>الحد الأدنى<input id="g-min" type="number" value="0"></label>
    <label>التكلفة<input id="g-cost" type="number" value="0"></label>
    <button class="btn primary wide" id="g-save">حفظ</button>`, () => {
    $('#g-save').onclick = async () => {
      await api('/ingredients', { method: 'POST', body: { name: $('#g-name').value, unit: $('#g-unit').value,
        stock: Number($('#g-stock').value), min_stock: Number($('#g-min').value), cost: Number($('#g-cost').value) } });
      toast('اتحفظ المكوّن', 'ok'); closeModal(); VIEWS.stock();
    };
  });
  $('#s-waste').onclick = () => modal('تسجيل هالك', `
    <label>المكوّن<select id="w-ing">${ing.ingredients.map((i) => `<option value="${i.id}">${i.name}</option>`).join('')}</select></label>
    <label>الكمية<input id="w-qty" type="number" value="1"></label>
    <label>السبب<select id="w-reason"><option>تلف</option><option>انتهاء صلاحية</option><option>خطأ تحضير</option><option>تسوية</option></select></label>
    <button class="btn primary wide" id="w-save">حفظ</button>`, () => {
    $('#w-save').onclick = async () => {
      try {
        const out = await api('/waste', { method: 'POST', body: { ingredient_id: Number($('#w-ing').value), qty: Number($('#w-qty').value), reason: $('#w-reason').value } });
        closeModal(); toast('تكلفة الهالك ' + money(out.cost), 'ok'); VIEWS.stock();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
  $$('[data-adj]').forEach((b) => b.onclick = () => {
    const i = ing.ingredients.find((x) => String(x.id) === b.dataset.adj);
    modal('تعديل رصيد ' + i.name, `
      <p class="muted">الرصيد الحالي ${fmt(i.stock)} ${i.unit}</p>
      <label>الإضافة (+) أو الخصم (−)<input id="a-qty" type="number" value="0"></label>
      <label>السبب<input id="a-reason" placeholder="جرد / توريد / تسوية"></label>
      <button class="btn primary wide" id="a-save">تطبيق</button>`, () => {
      $('#a-save').onclick = async () => {
        try {
          await api('/ingredients/' + i.id + '/adjust', { method: 'POST', body: { qty: Number($('#a-qty').value), reason: $('#a-reason').value } });
          toast('اتظبط رصيد ' + i.name, 'ok'); closeModal(); VIEWS.stock();
        } catch (e) { toast(e.message, 'bad'); }
      };
    });
  });
};

/* ---------- المشتريات والموردون ---------- */
VIEWS.purchases = async function () {
  const [pur, sup, ing] = await Promise.all([api('/purchases'), api('/suppliers'), api('/ingredients')]);
  $('#view').innerHTML = `
    <div class="row between"><h2>أوامر الشراء</h2>
      <div class="row"><button class="btn sm" id="p-sup">+ مورد</button><button class="btn sm primary" id="p-add">+ أمر شراء</button></div></div>
    <div class="card pad0" style="margin-top:10px">${table(['الرقم', 'المورد', 'التاريخ', 'البنود', 'الإجمالي', 'الحالة', ''],
      pur.purchases.map((p) => [p.no, p.supplier || '—', arDate(p.day), fmt(p.lines), money(p.total), badge(p.status),
        p.status === 'pending' ? `<button class="btn sm ok" data-recv="${p.id}">استلام</button>` : '']))}</div>
    <h2 style="margin-top:18px">الموردون</h2>
    <div class="card pad0">${table(['المورد', 'الهاتف', 'العنوان', 'عدد المكوّنات', 'إجمالي المشتريات'],
      sup.suppliers.map((s) => [s.name, s.phone, s.address, s.items, money(s.spent)]))}</div>`;
  $('#p-add').onclick = () => modal('أمر شراء', `
    <label>المورد<select id="pu-sup">${sup.suppliers.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</select></label>
    <label>المكوّن<select id="pu-ing">${ing.ingredients.map((i) => `<option value="${i.id}" data-cost="${i.cost}">${i.name}</option>`).join('')}</select></label>
    <label>الكمية<input id="pu-qty" type="number" value="1"></label>
    <label>سعر الوحدة<input id="pu-cost" type="number" value="0"></label>
    <button class="btn primary wide" id="pu-save">حفظ الأمر</button>`, () => {
    $('#pu-ing').onchange = () => { $('#pu-cost').value = $('#pu-ing').selectedOptions[0].dataset.cost; };
    $('#pu-save').onclick = async () => {
      try {
        await api('/purchases', { method: 'POST', body: { supplier_id: Number($('#pu-sup').value),
          lines: [{ ingredient_id: Number($('#pu-ing').value), qty: Number($('#pu-qty').value), cost: Number($('#pu-cost').value) }] } });
        closeModal(); toast('تم إنشاء أمر الشراء', 'ok'); VIEWS.purchases();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
  $('#p-sup').onclick = () => modal('مورد جديد', `
    <label>الاسم<input id="su-name"></label><label>الهاتف<input id="su-phone"></label>
    <label>العنوان<input id="su-addr"></label><button class="btn primary wide" id="su-save">حفظ</button>`, () => {
    $('#su-save').onclick = async () => {
      await api('/suppliers', { method: 'POST', body: { name: $('#su-name').value, phone: $('#su-phone').value, address: $('#su-addr').value } });
      toast('اتضاف المورد', 'ok'); closeModal(); VIEWS.purchases();
    };
  });
  $$('[data-recv]').forEach((b) => b.onclick = async () => {
    try { const out = await api('/purchases/' + b.dataset.recv + '/receive', { method: 'POST' }); toast('تم استلام ' + out.lines + ' بند وتحديث المخزون', 'ok'); VIEWS.purchases(); }
    catch (e) { toast(e.message, 'bad'); }
  });
};

/* ---------- الموظفون ---------- */
VIEWS.staff = async function () {
  const [users, shifts, att] = await Promise.all([api('/users'), api('/shifts'), api('/attendance')]);
  const roles = { owner: 'مالك', manager: 'مدير', cashier: 'كاشير', waiter: 'ويتر', kitchen: 'مطبخ', store: 'مخزن' };
  $('#view').innerHTML = `
    <div class="row between"><h2>الموظفون (${fmt(users.users.length)})</h2>
      <div class="row"><button class="btn sm" id="u-att">تسجيل حضور</button><button class="btn sm" id="u-out">تسجيل انصراف</button><button class="btn sm primary" id="u-add">+ موظف</button></div></div>
    <div class="card pad0">${table(['الاسم', 'المستخدم', 'الدور', 'الهاتف', 'الحالة', ''],
      users.users.map((u) => [u.name, u.username, roles[u.role] || u.role, u.phone || '—', u.active ? badge('ready') : badge('void'),
        `<button class="btn sm" data-u="${u.id}">تعديل</button>`]))}</div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card"><h3>الورديات</h3>${table(['الموظف', 'الفتح', 'الإغلاق', 'العهدة', 'الفرق'],
        shifts.shifts.slice(0, 8).map((s) => [s.staff || '—', dt(s.opened_at), s.closed_at ? dt(s.closed_at) : 'مفتوحة',
          money(s.opening), s.diff === null ? '—' : money(s.diff)]))}</div>
      <div class="card"><h3>حضور اليوم</h3>${table(['الموظف', 'الحضور', 'الانصراف', 'الساعات'],
        att.rows.map((a) => [a.name, dt(a.in_at), a.out_at ? dt(a.out_at) : '—', a.out_at ? fmt(a.hours || 0) + ' س' : '—']))}</div>
    </div>`;
  $('#u-add').onclick = () => userModal(null);
  $$('[data-u]').forEach((b) => b.onclick = () => userModal(users.users.find((u) => String(u.id) === b.dataset.u)));
  $('#u-att').onclick = async () => {
    try { await api('/attendance/checkin', { method: 'POST' }); toast('اتسجل حضورك', 'ok'); VIEWS.staff(); }
    catch (e) { toast(e.message, 'bad'); }
  };
  $('#u-out').onclick = async () => {
    try {
      const r = await api('/attendance/checkout', { method: 'POST' });
      toast('اتسجل انصرافك — ' + fmt(r.hours) + ' ساعة', 'ok'); VIEWS.staff();
    } catch (e) { toast(e.message, 'bad'); }
  };
};

function userModal(u) {
  modal(u ? 'تعديل موظف' : 'موظف جديد', `
    <label>الاسم<input id="us-name" value="${u ? u.name : ''}"></label>
    <label>اسم المستخدم<input id="us-user" value="${u ? u.username : ''}" ${u ? 'disabled' : ''}></label>
    <label>كلمة المرور<input id="us-pass" type="text" placeholder="${u ? 'اتركها فارغة لعدم التغيير' : 'كلمة المرور'}"></label>
    <label>الدور<select id="us-role">${['owner', 'manager', 'cashier', 'waiter', 'kitchen', 'store'].map((r) => `<option value="${r}" ${u && u.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label>الهاتف<input id="us-phone" value="${u ? u.phone || '' : ''}"></label>
    <button class="btn primary wide" id="us-save">حفظ</button>`, () => {
    $('#us-save').onclick = async () => {
      try {
        if (u) await api('/users/' + u.id, { method: 'PUT', body: { name: $('#us-name').value, role: $('#us-role').value,
          phone: $('#us-phone').value, password: $('#us-pass').value || undefined } });
        else await api('/users', { method: 'POST', body: { name: $('#us-name').value, username: $('#us-user').value,
          password: $('#us-pass').value, role: $('#us-role').value, phone: $('#us-phone').value } });
        closeModal(); toast('تم الحفظ', 'ok'); VIEWS.staff();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

/* ---------- العملاء ---------- */
VIEWS.customers = async function () {
  const out = await api('/customers');
  $('#view').innerHTML = `
    <div class="row between"><h2>العملاء (${fmt(out.customers.length)})</h2><button class="btn sm primary" id="cu-add">+ عميل</button></div>
    <input id="cu-search" placeholder="🔍 دوّر بالاسم أو الموبايل" style="margin-top:10px">
    <div class="card pad0" id="cu-table" style="margin-top:10px"></div>`;
  const drawCu = (q) => {
    const term = String(q || '').trim();
    const rows = out.customers.filter((c) => !term || c.name.includes(term) || String(c.phone || '').includes(term));
    $('#cu-table').innerHTML = table(['الاسم', 'الهاتف', 'المنطقة', 'الزيارات', 'إجمالي الشراء', 'النقاط', ''],
      rows.map((c) => [c.name, c.phone, c.area || '—', fmt(c.visits), money(c.spent), `<b>${fmt(c.points)}</b>`,
        `<button class="btn sm" data-c="${c.id}">السجل</button>`])) || '<p class="muted" style="padding:10px">مفيش عميل بالاسم أو الرقم ده</p>';
    $$('[data-c]').forEach((b) => b.onclick = () => custHistory(b.dataset.c));
  };
  drawCu('');
  $('#cu-search').addEventListener('input', (e) => drawCu(e.target.value));
  $('#cu-add').onclick = () => modal('عميل جديد', `
    <label>الاسم<input id="cu-name"></label><label>الهاتف<input id="cu-phone"></label>
    <label>العنوان<input id="cu-addr"></label><label>المنطقة<input id="cu-area"></label>
    <button class="btn primary wide" id="cu-save">حفظ</button>`, () => {
    $('#cu-save').onclick = async () => {
      try {
        await api('/customers', { method: 'POST', body: { name: $('#cu-name').value, phone: $('#cu-phone').value,
          address: $('#cu-addr').value, area: $('#cu-area').value } });
        toast('اتضاف العميل', 'ok'); closeModal(); VIEWS.customers();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
  const custHistory = async (id) => {
    const h = await api('/customers/' + id + '/history');
    modal('سجل ' + h.customer.name, `
      <div class="row between"><span>النقاط</span><b>${fmt(h.customer.points)}</b></div>
      <div class="row between"><span>إجمالي الشراء</span><b>${money(h.customer.spent)}</b></div>
      <div class="row"><button class="btn sm" id="pt-add">إضافة نقاط</button><button class="btn sm" id="pt-use">استخدام نقاط</button></div>
      ${table(['الطلب', 'النوع', 'الإجمالي', 'الحالة', 'التاريخ'], h.orders.map((o) => [o.no, badge(o.type), money(o.total), badge(o.status), dt(o.created)]))}`,
      () => {
        $('#pt-add').onclick = async () => {
          const ans = await askModal('إضافة نقاط', [{ id: 'p', label: 'عدد النقاط', type: 'number', value: 10 }]);
          const p = ans ? ans.p : '';
          if (p) { await api('/customers/' + h.customer.id + '/points', { method: 'POST', body: { points: Number(p) } }); toast('اتضافت ' + fmt(p) + ' نقطة', 'ok'); closeModal(); VIEWS.customers(); }
        };
        $('#pt-use').onclick = async () => {
          const ans = await askModal('استخدام نقاط', [{ id: 'p', label: 'عدد النقاط', type: 'number', value: 10 }]);
          const p = ans ? ans.p : '';
          if (p) { try { await api('/customers/' + h.customer.id + '/points', { method: 'POST', body: { points: -Number(p), kind: 'redeem' } }); toast('اتخصمت ' + fmt(p) + ' نقطة', 'ok'); closeModal(); VIEWS.customers(); } catch (e) { toast(e.message, 'bad'); } }
        };
      });
  };
};

/* ---------- الخزنة والتقفيل ---------- */
VIEWS.cash = async function () {
  const [cash, exp, shifts] = await Promise.all([api('/cash'), api('/expenses'), api('/shifts')]);
  const methods = cash.by_method || [];
  $('#view').innerHTML = `
    <div class="grid k4">
      <div class="card stat"><span class="label">مبيعات اليوم</span><span class="value ok">${money(cash.sales.v)}</span></div>
      <div class="card stat"><span class="label">نقدي بالدرج</span><span class="value">${money(cash.cash_sales)}</span></div>
      <div class="card stat"><span class="label">مصروفات</span><span class="value bad">${money(cash.expenses)}</span></div>
      <div class="card stat"><span class="label">المتوقع في الدرج</span><span class="value">${cash.expected === null ? '—' : money(cash.expected)}</span></div>
    </div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card">
        <div class="row between"><h2>الوردية الحالية</h2>
          ${cash.shift ? `<button class="btn sm danger" id="c-close">تقفيل الوردية</button>` : `<button class="btn sm primary" id="c-open">فتح وردية</button>`}</div>
        ${cash.shift ? `<p>الموظف: <b>${cash.shift.staff}</b><br>الفتح: ${dt(cash.shift.opened_at)}<br>العهدة: <b>${money(cash.shift.opening)}</b></p>
          <div class="row"><button class="btn sm" id="c-in">إيداع نقدي</button><button class="btn sm" id="c-out">سحب نقدي</button>
          <button class="btn sm" id="c-z">تقرير Z</button>
          <button class="btn sm" id="c-report">طباعة تقرير الوردية</button></div>` : '<p class="muted">لا وردية مفتوحة. افتح وردية لتسجيل العهدة.</p>'}
        <h3 style="margin-top:12px">التحصيل حسب الطريقة</h3>
        ${table(['الطريقة', 'عدد العمليات', 'الإجمالي'], methods.map((m) => [badge(m.method), m.n, money(m.total)]))}
      </div>
      <div class="card">
        <div class="row between"><h3>مصروفات اليوم</h3><button class="btn sm" id="e-add">+ مصروف</button></div>
        ${table(['البيان', 'الفئة', 'المبلغ', ''], exp.rows.map((e) => [e.title, e.category, money(e.amount), `<button class="btn sm" data-del="${e.id}">حذف</button>`]))}
      </div>
    </div>
    <div class="card" style="margin-top:14px"><h3>آخر الورديات</h3>
      ${table(['الموظف', 'الفتح', 'الإغلاق', 'العهدة', 'المتوقع', 'المعدود', 'الفرق'],
        shifts.shifts.map((s) => [s.staff || '—', dt(s.opened_at), s.closed_at ? dt(s.closed_at) : 'مفتوحة', money(s.opening),
          s.expected === null ? '—' : money(s.expected), s.counted === null ? '—' : money(s.counted),
          s.diff === null ? '—' : `<b class="${s.diff < 0 ? 'bad' : 'ok'}">${money(s.diff)}</b>`]))}</div>`;
  if ($('#c-open')) $('#c-open').onclick = async () => {
    const ans = await askModal('فتح وردية', [{ id: 'v', label: 'عهدة بداية الوردية', type: 'number', value: 500 }]);
    if (!ans) return;
    const v = ans.v;
    try {
      await api('/shifts/open', { method: 'POST', body: { opening: Number(v) } });
      const sh = await api('/shifts/current');
      $('#shift-pill').textContent = sh.shift ? 'وردية مفتوحة · ' + sh.shift.staff : 'لا وردية مفتوحة';
      toast('تم فتح الوردية', 'ok'); route();
    } catch (e) { toast(e.message, 'bad'); }
  };
  if ($('#c-close')) $('#c-close').onclick = async () => {
    // المتوقع بيتحسب من ملخص الوردية نفسها (نفس اللي التقفيل بيستخدمه) مش من إجمالي اليوم
    let expected = cash.expected;
    try { const sum = await api('/shifts/' + cash.shift.id + '/summary'); expected = sum.expected_cash; } catch (e) {}
    modal('تقفيل الوردية', `
    <p class="muted">المتوقع في الدرج: <b>${money(expected)}</b></p>
    <label>المبلغ المعدود فعليًا<input id="cl-counted" type="number" value="${expected}"></label>
    <label>ملاحظات<input id="cl-note"></label>
    <button class="btn danger wide" id="cl-do">تقفيل</button>`, () => {
    $('#cl-do').onclick = async () => {
      try {
        const out = await api('/shifts/' + cash.shift.id + '/close', { method: 'POST', body: { counted: Number($('#cl-counted').value), note: $('#cl-note').value } });
        toast('تم التقفيل. الفرق ' + money(out.diff), out.diff === 0 ? 'ok' : 'bad'); closeModal();
        $('#shift-pill').textContent = 'لا وردية مفتوحة';
        window.open('/api/shifts/' + cash.shift.id + '/report?print=1', '_blank'); route();
      } catch (e) { toast(e.message, 'bad'); }
    };
    });
  };
  if ($('#c-in')) $('#c-in').onclick = async () => {
    const ans = await askModal('إيداع نقدي', [{ id: 'v', label: 'المبلغ', type: 'number', value: 100, step: '0.01' }]);
    if (!ans || ans.v === '') return;
    const v = ans.v;
    await api('/cash/move', { method: 'POST', body: { type: 'in', amount: Number(v) } });
    toast('اتسجل ' + money(Number(v)) + ' إيداع في الدرج', 'ok'); route();
  };
  if ($('#c-out')) $('#c-out').onclick = async () => {
    const ans = await askModal('سحب نقدي', [
      { id: 'v', label: 'المبلغ', type: 'number', value: 100, step: '0.01' },
      { id: 'r', label: 'السبب', type: 'text', value: 'مشتريات سريعة' }]);
    if (!ans || ans.v === '') return;
    const v = ans.v;
    const r = ans.r || '';
    await api('/cash/move', { method: 'POST', body: { type: 'out', amount: Number(v), reason: r } });
    toast('اتسجل ' + money(Number(v)) + ' سحب من الدرج' + (r ? ' — ' + r : ''), 'ok'); route();
  };
  if ($('#c-z')) $('#c-z').onclick = () => window.open('/api/cash/zreport?print=1&day=' + dayStr(), '_blank');
  if ($('#c-report')) $('#c-report').onclick = () => window.open('/api/shifts/' + cash.shift.id + '/report?print=1', '_blank');
  $('#e-add').onclick = () => modal('مصروف', `
    <label>البيان<input id="ex-title"></label><label>المبلغ<input id="ex-amount" type="number"></label>
    <label>الفئة<select id="ex-cat"><option>تشغيل</option><option>صيانة</option><option>رواتب</option><option>خزنة</option></select></label>
    <button class="btn primary wide" id="ex-save">حفظ</button>`, () => {
    $('#ex-save').onclick = async () => {
      try { await api('/expenses', { method: 'POST', body: { title: $('#ex-title').value, amount: Number($('#ex-amount').value), category: $('#ex-cat').value } }); toast('اتسجل المصروف', 'ok'); closeModal(); route(); }
      catch (e) { toast(e.message, 'bad'); }
    };
  });
  $$('[data-del]').forEach((b) => b.onclick = async () => { await api('/expenses/' + b.dataset.del, { method: 'DELETE' }); route(); });
};

/* ---------- التقارير ---------- */
VIEWS.reports = async function () {
  const from = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
  const [sum, byDay, byItem, byCat, byStaff, byType, byPay] = await Promise.all([
    api(`/reports/summary?from=${from}`), api(`/reports/by-day?from=${from}`), api(`/reports/by-item?from=${from}`),
    api(`/reports/by-category?from=${from}`), api(`/reports/by-staff?from=${from}`), api(`/reports/by-type?from=${from}`),
    api(`/reports/by-payment?from=${from}`)]);
  const max = Math.max(1, ...byDay.rows.map((r) => r.total));
  const catMax = Math.max(1, ...byCat.rows.map((r) => r.revenue));
  $('#view').innerHTML = `
    <div class="row between"><h2>تقارير آخر ١٤ يومًا</h2>
      <div class="row"><button class="btn sm" data-csv="by-item">تصدير الأصناف</button><button class="btn sm" data-csv="by-staff">تصدير الموظفين</button>
      <button class="btn sm" data-csv="by-day">تصدير الأيام</button><button class="btn sm" data-csv="by-hour">تصدير الساعات</button><button class="btn sm" onclick="window.print()">طباعة</button></div></div>
    <div class="grid k4" style="margin-top:10px">
      <div class="card stat"><span class="label">إجمالي المبيعات</span><span class="value ok">${money(sum.sales)}</span></div>
      <div class="card stat"><span class="label">عدد الطلبات</span><span class="value">${sum.orders}</span></div>
      <div class="card stat"><span class="label">متوسط الفاتورة</span><span class="value">${money(sum.avg_ticket)}</span></div>
      <div class="card stat"><span class="label">صافي الربح</span><span class="value">${money(sum.net)}</span></div>
    </div>
    <div class="grid k4" style="margin-top:10px">
      <div class="card stat"><span class="label">تكلفة الطعام</span><span class="value">${sum.food_cost_pct}%</span></div>
      <div class="card stat"><span class="label">الضريبة المحصلة</span><span class="value">${money(sum.tax)}</span></div>
      <div class="card stat"><span class="label">الخصومات</span><span class="value">${money(sum.discount)}</span></div>
      <div class="card stat"><span class="label">المصروفات</span><span class="value bad">${money(sum.expenses)}</span></div>
    </div>
    <div class="card" style="margin-top:14px"><h3>المبيعات اليومية</h3>
      <div class="bars">${byDay.rows.map((r) => `<div class="bar" style="height:${Math.round(r.total / max * 100)}%" title="${r.day}: ${money(r.total)}">
        <span>${r.day.slice(8)}</span></div>`).join('')}</div></div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card"><h3>المبيعات حسب القسم</h3>
        ${byCat.rows.map((r) => `<div style="margin:8px 0"><div class="row between"><span>${r.name}</span><b>${money(r.revenue)}</b></div>
        <div style="height:8px;background:var(--line);border-radius:4px"><div style="height:8px;width:${Math.round(r.revenue / catMax * 100)}%;background:var(--brand);border-radius:4px"></div></div></div>`).join('')}</div>
      <div class="card"><h3>حسب نوع الطلب</h3>${table(['النوع', 'عدد', 'الإجمالي'], byType.rows.map((r) => [badge(r.type), r.n, money(r.total)]))}
        <h3 style="margin-top:12px">حسب طريقة الدفع</h3>${table(['الطريقة', 'عدد', 'الإجمالي'], byPay.rows.map((r) => [badge(r.method), r.n, money(r.total)]))}</div>
    </div>
    <div class="grid k2" style="margin-top:14px">
      <div class="card"><h3>أفضل الأصناف</h3>${table(['الصنف', 'الكمية', 'الإيراد', 'الربح'],
        byItem.rows.slice(0, 12).map((r) => [r.name, r.qty, money(r.revenue), money(r.profit)]))}</div>
      <div class="card"><h3>أداء الموظفين</h3>${table(['الموظف', 'طلبات', 'مبيعات', 'متوسط'],
        byStaff.rows.map((r) => [r.name, r.n, money(r.total), money(r.avg)]))}</div>
    </div>`;
  $$('[data-csv]').forEach((b) => b.onclick = () => window.open(`/api/reports/export?type=${b.dataset.csv}&from=${from}`, '_blank'));
};

/* ---------- الإعدادات ---------- */
VIEWS.settings = async function () {
  const s = S.settings;
  const fields = [['name', 'اسم المطعم'], ['name_en', 'الاسم بالإنجليزية'], ['phone', 'الهاتف'], ['address', 'العنوان'],
    ['tax', 'نسبة الضريبة %'], ['service', 'نسبة الخدمة %'], ['currency', 'العملة'], ['open', 'وقت الفتح'], ['close', 'وقت الإغلاق'],
    ['vat_no', 'الرقم الضريبي'], ['footer', 'تذييل الإيصال'], ['loyalty_rate', 'نقاط الولاء لكل ١٠ جنيه'], ['printer', 'الطابعة']];
  $('#view').innerHTML = `
    <div class="grid k2">
      <div class="card"><h2>بيانات المطعم</h2>
        <div class="grid" style="gap:8px;margin-top:10px">
          ${fields.map(([k, label]) => `<label>${label}<input data-set="${k}" value="${s[k] || ''}"></label>`).join('')}
        </div>
        <button class="btn primary wide" id="set-save" style="margin-top:10px">حفظ الإعدادات</button></div>
      <div class="card"><h2>النظام</h2>
        <p class="muted">النسخة ٢.٠ · قاعدة بيانات محلية بتترجع لبيانات العرض مع أي تحديث للنظام، فنزّل نسخة احتياطية قبل أي تحديث.</p>
        <div class="row" style="margin-top:8px">
          <button class="btn" id="backup">تنزيل نسخة احتياطية</button>
          <button class="btn" id="restore">استيراد نسخة احتياطية</button>
          <input type="file" id="restore-file" accept="application/json,.json" hidden>
          <button class="btn" id="print-test">طباعة إيصال تجريبي</button>
          <a class="btn" href="#/ideas">أفكار التطوير</a>
        </div>
        <p class="muted small" style="margin-top:8px">الاستيراد بيستبدل البيانات الحالية باللي في الملف. نزّل نسخة قبل أي تحديث للنظام.</p>
        <h3 style="margin-top:14px">الطابعات (٨٠mm)</h3>
        <p class="muted small">الإيصال وتذكرة المطبخ متظبطين على ورق ٨٠mm. سجّل طابعات المطعم هنا، واختار «طابعتي على الجهاز ده» من كل جهاز (كاشير / مطبخ) عشان تعرف طابعتها.</p>
        <div id="printers-box" class="muted">جارٍ التحميل…</div>
        <div class="row" style="margin-top:8px">
          <button class="btn sm" id="printer-add">+ طابعة</button>
          <button class="btn" id="print-receipt-test">اختبار طباعة إيصال</button>
          <button class="btn" id="print-ticket-test">اختبار طباعة تذكرة مطبخ</button>
        </div>
        <p class="muted small" id="my-printer"></p>
        <h3 style="margin-top:14px">سجل التغييرات</h3>
        <div id="audit-box" class="muted">جارٍ التحميل…</div>
      </div>
    </div>`;
  $('#set-save').onclick = async () => {
    const body = {};
    $$('[data-set]').forEach((i) => { body[i.dataset.set] = i.value; });
    const out = await api('/settings', { method: 'PUT', body });
    S.settings = out.settings; toast('تم حفظ الإعدادات', 'ok');
  };
  $('#backup').onclick = async () => {
    const all = {};
    for (const p of ['/items', '/categories', '/customers', '/ingredients', '/users', '/settings']) all[p] = await api(p);
    const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'sofra-backup-' + dayStr() + '.json'; a.click();
  };
  $('#restore').onclick = () => $('#restore-file').click();
  $('#restore-file').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch (err) { toast('الملف مش JSON صالح', 'bad'); return; }
    if (!confirm('استيراد «' + f.name + '» هيستبدل البيانات الحالية. تكمل؟')) return;
    try {
      const out = await api('/restore', { method: 'POST', body: data });
      toast('تم استيراد ' + out.total + ' صف', 'ok');
      setTimeout(() => location.reload(), 800);
    } catch (err) { toast(err.message, 'bad'); }
    e.target.value = '';
  };
  $('#print-test').onclick = () => window.open('/api/orders/sample/receipt?print=1', '_blank');
  // قائمة الطابعات من الداتا
  const KIND = { receipt: 'إيصال', kitchen: 'مطبخ', bar: 'بار' };
  const myId = () => Number(localStorage.getItem('sofra.myPrinter') || 0);
  async function drawPrinters() {
    const out = await api('/printers');
    const mine = myId();
    $('#printers-box').innerHTML = table(['الطابعة', 'النوع', 'المحطة', 'الحالة', ''],
      out.printers.map((p) => [p.name, KIND[p.kind] || p.kind, p.station || '—', p.active ? badge('ready') : badge('void'),
        `<button class="btn sm" data-mine="${p.id}">${p.id === mine ? 'طابعتي ✓' : 'طابعتي'}</button>
         <button class="btn sm danger" data-delp="${p.id}">حذف</button>`])) || '<p class="muted">مفيش طابعات مسجلة</p>';
    const cur = out.printers.find((p) => p.id === mine);
    $('#my-printer').textContent = cur ? 'الطابعة المختارة على الجهاز ده: ' + cur.name : 'مفيش طابعة مختارة على الجهاز ده';
    $$('[data-mine]').forEach((b) => b.onclick = () => { localStorage.setItem('sofra.myPrinter', b.dataset.mine); drawPrinters(); });
    $$('[data-delp]').forEach((b) => b.onclick = async () => {
      if (!confirm('حذف الطابعة؟')) return;
      await api('/printers/' + b.dataset.delp, { method: 'DELETE' }); toast('اتحذفت', 'ok'); drawPrinters();
    });
  }
  drawPrinters();
  $('#printer-add').onclick = () => modal('طابعة جديدة', `
    <label>الاسم<input id="pr-name" placeholder="طابعة الكاشير"></label>
    <label>النوع<select id="pr-kind"><option value="receipt">إيصال</option><option value="kitchen">مطبخ</option><option value="bar">بار</option></select></label>
    <label>المحطة<input id="pr-station" placeholder="الكاشير / الساخن / البار"></label>
    <button class="btn primary wide" id="pr-save">حفظ</button>`, () => {
    $('#pr-save').onclick = async () => {
      try {
        await api('/printers', { method: 'POST', body: { name: $('#pr-name').value, kind: $('#pr-kind').value, station: $('#pr-station').value } });
        closeModal(); toast('اتضافت', 'ok'); drawPrinters();
      } catch (e) { toast(e.message, 'bad'); }
    };
  });
  if ($('#print-receipt-test')) $('#print-receipt-test').onclick = () => window.open('/api/orders/sample/receipt?print=1', '_blank');
  if ($('#print-ticket-test')) $('#print-ticket-test').onclick = async () => {
    const o = await api('/orders?status=open&limit=1');
    const id = (o.orders[0] || {}).id;
    if (!id) { toast('مفيش طلب مفتوح للتجربة', 'bad'); return; }
    window.open('/api/kitchen/' + id + '/ticket?print=1', '_blank');
  };
  const a = await api('/audit');
  $('#audit-box').innerHTML = table(['الوقت', 'الموظف', 'الإجراء', 'الكيان', 'التفاصيل'],
    a.rows.slice(0, 15).map((r) => [dt(r.created), r.name || '—', r.action, r.entity, r.detail || '—']));
};

/* ---------- أفكار التطوير ---------- */
VIEWS.ideas = async function () {
  const out = await api('/ideas');
  $('#view').innerHTML = `
    <div class="card"><div class="row between"><h2>أفكار التطوير المنفذة</h2><b>${out.done} / ${out.total}</b></div>
      <div style="height:10px;background:var(--line);border-radius:6px;margin-top:8px">
        <div style="height:10px;width:${out.percent}%;background:var(--ok);border-radius:6px"></div></div>
      <p class="muted" style="margin-top:6px">كل فكرة مبنية ومختبرة على الموقع، والقائمة كاملة في IDEAS.md داخل المستودع.</p></div>
    ${out.areas.map((a) => `<div class="card" style="margin-top:12px"><h3>${a.title}</h3>
      <div class="grid k2" style="margin-top:6px">${a.items.map((i) => `<div class="row" style="gap:6px;font-size:13px">
        <span class="tag ${i.done ? 'ok' : 'warn'}">${i.done ? '✓' : '…'}</span><span>${i.n}. ${i.title}</span></div>`).join('')}</div></div>`).join('')}`;
};

boot();
