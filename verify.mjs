// فحص تلقائي لكل فكرة في IDEAS.md على النظام المنشور
// التشغيل: BASE=https://sofra.onrender.com node verify.mjs
import fs from 'fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3999';
let cookie = '';
const results = new Map();
const log = [];
const uid = Date.now().toString(36).slice(-5);

async function req(method, path, body, opts = {}) {
  const res = await fetch(BASE + path, {
    method, redirect: 'manual',
    headers: { 'content-type': 'application/json', cookie, ...(opts.headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setc = res.headers.get('set-cookie');
  if (setc && setc.includes('sofra=')) cookie = setc.split(';')[0];
  const text = await res.text();
  if (res.status >= 400 && !path.includes('login')) console.error(res.status + ' ' + method + ' ' + path);
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text, headers: res.headers };
}
const get = (p, o) => req('GET', p, undefined, o);
const post = (p, b) => req('POST', p, b);
const put = (p, b) => req('PUT', p, b);
const patch = (p, b) => req('PATCH', p, b);
const del = (p) => req('DELETE', p);

function must(cond, msg) { if (!cond) throw new Error(msg || 'شرط غير محقق'); }


async function asRole(u, pw, fn) {
  const keep = cookie;
  cookie = '';
  try {
    const r = await post('/api/login', { username: u, password: pw });
    must(r.status === 200, 'دخول ' + u + ' فشل');
    return await fn();
  } finally { cookie = keep; }
}

const CHECKS = [];
function check(ids, name, fn) { CHECKS.push({ ids: [].concat(ids), name, fn }); }

/* ============ 1. الأساس والهوية ============ */
check([1, 2], 'اسم سفرة والشعار في الصفحة', async () => {
  const html = (await get('/')).text;
  must(html.includes('سفرة'), 'الاسم غير موجود');
  must(html.includes('🍽️'), 'الشعار غير موجود');
  const s = (await get('/api/settings')).json.settings;
  must(s.name === 'سفرة');
});
check([3, 4, 25], 'RTL وخط عربي وتصميم متجاوب', async () => {
  const html = (await get('/')).text;
  must(html.includes('dir="rtl"') && html.includes('lang="ar"'));
  must(html.includes('Cairo'));
  const css = (await get('/style.css')).text;
  must(css.includes('@media (max-width:900px)'), 'لا توجد قواعد موبايل');
  must(css.includes('grid-template-columns'), 'لا توجد شبكات متجاوبة');
});
check([5, 6, 27, 28], 'هيكل الواجهة والقائمة والراوتر', async () => {
  const html = (await get('/')).text;
  must(html.includes('id="sidebar"') && html.includes('id="nav"') && html.includes('id="page-title"'));
  const js = (await get('/app.js')).text;
  must(js.includes("window.addEventListener('hashchange'"), 'لا راوتر');
  must(js.includes("document.title = S.settings.name"));
});
check([7, 8], 'متغيرات الألوان والوضع الليلي', async () => {
  const css = (await get('/style.css')).text;
  must(css.includes(':root{') && css.includes('--brand'));
  must(css.includes('html[data-theme="dark"]'));
  const js = (await get('/app.js')).text;
  must(js.includes("localStorage.setItem('sofra-theme'"));
});
check([9, 10, 11, 12, 13, 14, 15, 16, 17], 'مكونات الواجهة المشتركة', async () => {
  const css = (await get('/style.css')).text;
  ['card', 'table-wrap', 'tag', 'toast', 'modal'].forEach((c) => must(css.includes(c), 'ناقص ' + c));
  const js = (await get('/app.js')).text;
  ['function toast', 'function modal', "if (e.key === 'Escape')", 'جارٍ التحميل', 'لا توجد بيانات بعد', 'تعذر تحميل الشاشة'].forEach((c) => must(js.includes(c), 'ناقص ' + c));
});
check([18, 19], 'تنسيق الأرقام والتواريخ بالعربية', async () => {
  const js = (await get('/app.js')).text;
  // الشكل المعتمد: «١٣ ديسمبر ٢٠٢٦، ٤:٥٧ م» — أسماء شهور عربية بدل التاريخ الرقمي
  must(js.includes('AR_MONTHS') && js.includes('ديسمبر'), 'أسماء الشهور العربية ناقصة');
  must(/const arDate\s*=/.test(js) && /const dt\s*=/.test(js), 'منسق التاريخ العربي ناقص');
  must(js.includes("toLocaleTimeString('ar-EG'"), 'تنسيق الوقت مش بالعربي');
  must(js.includes('currency'), 'رمز العملة مش مستخدم');
  // اختبار السلوك نفسه على صفحة مطبوعة: تقرير اليوم لازم يعرض الشهر عربي وأرقام عربية بدون ISO
  const r = await asRole('cashier', '1234', async () => get('/api/day-report?day=2026-12-13'));
  must(r.status === 200, 'تقرير اليوم مش راجع');
  must(r.text.includes('ديسمبر'), 'الشهر مش مكتوب بالعربي');
  must(/[\u0660-\u0669]/.test(r.text), 'مفيش أرقام عربية');
  must(!/2026-12-13/.test(r.text), 'تاريخ ISO ظاهر للمستخدم');
});
check([20, 21, 22], 'الأيقونة و manifest ولون المتصفح', async () => {
  const html = (await get('/')).text;
  must(html.includes('rel="icon"') && html.includes('theme-color'));
  const man = await get('/manifest.webmanifest');
  must(man.status === 200 && man.text.includes('سفرة'));
});
check([23, 24, 26, 29], 'اختصارات وطباعة وأزرار لمس', async () => {
  const js = (await get('/app.js')).text;
  must(js.includes("e.altKey && e.key === 'n'") && js.includes("e.key === 'k'"));
  const css = (await get('/style.css')).text;
  must(css.includes('@media print'));
  must(css.includes('.btn'));
});
check([30], 'صفحة أفكار التطوير تعرض القائمة', async () => {
  const r = await get('/api/ideas');
  must(r.status === 200 && r.json.total >= 500, 'عدد الأفكار ' + (r.json && r.json.total));
});

/* ============ 2. الدخول والصلاحيات ============ */
check([31, 34, 37, 40], 'دخول المالك وإنشاء جلسة', async () => {
  cookie = '';
  const bad = await post('/api/login', { username: 'admin', password: 'wrong' });
  must(bad.status === 401, 'قبل كلمة مرور خاطئة');
  const r = await post('/api/login', { username: 'admin', password: 'admin123' });
  must(r.status === 200 && r.json.user.role === 'owner');
  must(cookie.startsWith('sofra='), 'لا كوكي');
  const me = await get('/api/me');
  must(me.json.user.username === 'admin');
});
check([33], 'رسالة خطأ عربية لبيانات خاطئة', async () => {
  const bad = await post('/api/login', { username: 'nope', password: 'x' });
  must(bad.status === 401 && /غير صحيحة/.test(bad.json.error));
});
check([36, 60], 'كلمات المرور مشفرة وغير مكشوفة', async () => {
  const r = await get('/api/users');
  must(r.json.users.length > 0);
  must(!JSON.stringify(r.json).includes('pass'), 'كلمة المرور ظاهرة');
  must(!JSON.stringify(r.json).includes('admin123'));
});
check([41, 44], 'دور المطبخ ممنوع من الطلبات', async () => {
  await asRole('kitchen', '1234', async () => {
    const r = await post('/api/orders', { type: 'takeaway' });
    must(r.status === 403, 'المطبخ استطاع إنشاء طلب: ' + r.status);
    must((await get('/api/kitchen')).status === 200);
  });
});
check([39, 42], 'دور الكاشير وأمين المخزن', async () => {
  await asRole('cashier', '1234', async () => {
    must((await get('/api/cash')).status === 200, 'الكاشير لا يصل للخزنة');
  });
  await asRole('store', '1234', async () => {
    must((await get('/api/ingredients')).status === 200, 'المخزن لا يصل للمخزون');
    must((await post('/api/orders', { type: 'takeaway' })).status === 403, 'المخزن أنشأ طلبًا');
  });
});
check([38, 43, 61], 'المدير يملك كل الصلاحيات', async () => {
  await asRole('manager', '1234', async () => {
    must((await put('/api/settings', { tax: '14' })).status === 200);
    must((await get('/api/reports/summary')).status === 200);
  });
});
check([45, 46, 47, 48, 49, 50, 294, 295, 296, 297], 'إدارة الموظفين والتحقق', async () => {
  const u = 'test' + uid;
  const made = await post('/api/users', { name: 'موظف اختبار', username: u, password: '1234', role: 'waiter', phone: '0100' });
  must(made.status === 201, 'فشل الإنشاء');
  const dup = await post('/api/users', { name: 'مكرر', username: u, password: '1234', role: 'waiter' });
  must(dup.status === 409, 'اسم مكرر مر');
  const badRole = await post('/api/users', { name: 'x', username: u + 'b', password: '1', role: 'king' });
  must(badRole.status === 400);
  const miss = await post('/api/users', { name: 'x' });
  must(miss.status === 400);
  const off = await put('/api/users/' + made.json.id, { active: false });
  must(off.status === 200);
  const loginOff = await post('/api/login', { username: u, password: '1234' });
  must(loginOff.status === 401, 'حساب معطل دخل');
  await put('/api/users/' + made.json.id, { active: true, password: '5678' });
  const meId = (await get('/api/me')).json.user.id;
  must((await del('/api/users/' + meId)).status === 400, 'حذف النفس مر');
  must((await del('/api/users/' + made.json.id)).status === 200);
  const audit = await get('/api/audit');
  must(audit.json.rows.some((r) => r.action === 'create' && r.entity === 'user'));
  must(audit.json.rows.some((r) => r.action === 'login'));
});
check([51, 52, 53, 54, 55, 56, 57, 58, 59], 'سجل التدقيق يغطي العمليات', async () => {
  const first = (await get('/api/audit')).json;
  const a = first.rows;
  const kinds = new Set(a.map((r) => r.action));
  must(kinds.has('login'));
  const rows = first.total;
  const cat = await post('/api/categories', { name: 'قسم تدقيق ' + uid });
  await del('/api/categories/' + cat.json.id);
  const second = (await get('/api/audit')).json;
  const a2 = second.rows;
  must(second.total > rows, 'السجل لا ينمو');
  must(a2.some((r) => r.entity === 'category'));
});
check([32, 35], 'دخول سريع وخروج', async () => {
  const html = (await get('/')).text;
  must(html.includes('data-u="cashier"'));
  const out = await post('/api/logout');
  must(out.status === 200);
  const after = await get('/api/me');
  must(after.status === 401, 'الجلسة لم تُمسح');
  const again = await post('/api/login', { username: 'admin', password: 'admin123' });
  must(again.status === 200, 'تعذر الدخول بعد الخروج');
});
check([62], 'كل مسارات API خلف التحقق', async () => {
  const keep = cookie;
  cookie = '';
  for (const p of ['/api/items', '/api/orders', '/api/tables', '/api/reports/summary', '/api/ingredients']) {
    const r = await get(p);
    must(r.status === 401, p + ' مفتوح بدون جلسة');
  }
  cookie = keep;
});

/* ============ 3. القائمة والأصناف ============ */
check([63, 64, 65, 66, 67, 107, 108, 120], 'أقسام القائمة', async () => {
  const c = (await get('/api/categories')).json.categories;
  must(c.length >= 8, 'عدد الأقسام ' + c.length);
  must(c.every((x) => x.icon && x.color && x.sort));
  must(c.some((x) => x.items > 0 && x.sold >= 0));
  const made = await post('/api/categories', { name: 'قسم ' + uid, icon: '🧪', color: '#123456' });
  must(made.status === 201);
  const upd = await put('/api/categories/' + made.json.id, { name: 'قسم معدل ' + uid });
  must(upd.status === 200);
  const list = (await get('/api/categories')).json.categories;
  must(list.find((x) => x.id === made.json.id).name.startsWith('قسم معدل'));
  await del('/api/categories/' + made.json.id);
});
check([68], 'منع حذف قسم به أصناف', async () => {
  const c = (await get('/api/categories')).json.categories.find((x) => x.items > 0);
  const r = await del('/api/categories/' + c.id);
  must(r.status === 409);
});
check([69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 109, 113, 114, 118], 'بيانات الأصناف كاملة', async () => {
  const items = (await get('/api/items')).json.items;
  must(items.length >= 50, 'عدد الأصناف ' + items.length);
  const it = items[0];
  ['name', 'name_en', 'price', 'cost', 'image', 'station', 'prep', 'desc'].forEach((k) => must(it[k] !== undefined && it[k] !== '', 'ناقص ' + k));
  must(['hot', 'cold', 'bar'].includes(it.station));
  must(it.cat_name && it.cat_color);
  const photo = await post('/api/items/' + it.id + '/photo', { image: 'data:image/png;base64,iVBORw0KGgo=' });
  must(photo.status === 200);
  await put('/api/items/' + it.id, { image: it.image });
  const big = await post('/api/items/' + it.id + '/photo', { image: 'x'.repeat(2.1e6) });
  must(big.status === 413, 'حجم الصورة لم يُرفض');
});
check([79, 80, 81, 92, 93, 110, 112, 116, 117, 119], 'إضافة وتعديل وأرشفة صنف', async () => {
  const cat = (await get('/api/categories')).json.categories[0];
  const bad = await post('/api/items', { name: 'بدون سعر', cat_id: cat.id });
  must(bad.status === 400);
  const neg = await post('/api/items', { name: 'سالب', price: -5, cat_id: cat.id });
  must(neg.status === 400);
  const made = await post('/api/items', { name: 'صنف اختبار ' + uid, price: 100, cost: 40, cat_id: cat.id, station: 'hot', prep: 7, desc: 'وصف' });
  must(made.status === 201);
  const id = made.json.id;
  const upd = await put('/api/items/' + id, { price: 120, name_en: 'Test item' });
  must(upd.status === 200);
  const one = (await get('/api/items?q=صنف اختبار ' + uid)).json.items[0];
  must(one.price === 120 && one.name_en === 'Test item');
  const rec = await put('/api/recipes/' + id, { rows: [{ ingredient_id: 1, qty: 0.2 }, { ingredient_id: 3, qty: 0.1 }] });
  must(rec.status === 200 && rec.json.cost > 0);
  const after = (await get('/api/items?q=صنف اختبار ' + uid)).json.items[0];
  must(after.cost === rec.json.cost, 'تكلفة الصنف لم تتحدث من الوصفة');
  await del('/api/items/' + id);
  const off = (await get('/api/items?active=0')).json.items.find((x) => x.id === id);
  must(off, 'الأرشفة لم تعمل');
  must((await get('/api/recipes/' + id)).json.rows.length === 2, 'الوصفة اختفت مع الأرشفة');
  const active = (await get('/api/items?active=1')).json.items;
  must(!active.some((x) => x.id === id), 'صنف مؤرشف ظهر في النشط');
});
check([82, 83, 84, 85, 86, 87, 88, 89, 115], 'بحث وفلترة وتشغيل/إيقاف', async () => {
  const all = (await get('/api/items')).json.items;
  must(all.length >= 50);
  must((await get('/api/items?q=' + encodeURIComponent('حمص'))).json.items.length > 0, 'بحث عربي');
  must((await get('/api/items?q=Hummus')).json.items.length > 0, 'بحث إنجليزي');
  must((await get('/api/items?q=' + encodeURIComponent('طازج'))).json.items.length > 0, 'بحث في الوصف');
  must((await get('/api/items?cat=1')).json.items.every((x) => x.cat_id === 1));
  must((await get('/api/items?station=bar')).json.items.every((x) => x.station === 'bar'));
  const it = all[0];
  const t1 = await post('/api/items/' + it.id + '/toggle');
  must(t1.status === 200);
  const t2 = await post('/api/items/' + it.id + '/toggle');
  must(t2.json.active === true, 'لم يرجع للنشاط');
  const low = (await get('/api/items?low=1')).json.items;
  must(low.every((x) => x.price - x.cost < x.price * 0.4));
});
check([90, 91], 'تعديل الأسعار الجماعي', async () => {
  const before = (await get('/api/items?cat=2')).json.items[0].price;
  const r = await post('/api/items/bulk-price', { percent: 10, cat_id: 2 });
  must(r.status === 200 && r.json.changed > 0);
  const after = (await get('/api/items?cat=2')).json.items[0].price;
  must(Math.abs(after - before * 1.1) < 0.05, 'السعر لم يزد ١٠٪');
  await post('/api/items/bulk-price', { percent: -9.0909, cat_id: 2 });
  must((await post('/api/items/bulk-price', {})).status === 400);
});
check([94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 111, 117], 'مجموعات الإضافات', async () => {
  const g = (await get('/api/modgroups')).json.groups;
  must(g.length >= 5);
  must(g.every((x) => x.options.length > 0));
  must(g.some((x) => x.required === 1));
  const sizes = g.find((x) => x.name === 'الحجم');
  must(sizes.options.some((o) => o.price > 0), 'لا توجد إضافة بسعر');
  const item = (await get('/api/items')).json.items.find((x) => x.cat_id === 3);
  const im = (await get('/api/items/' + item.id + '/mods')).json.groups;
  must(im.length > 0, 'الصنف بلا إضافات');
  const link = await post('/api/modgroups/1/link', { item_ids: [item.id] });
  must(link.status === 200);
});
check([106], 'ترتيب الأصناف داخل القسم', async () => {
  const items = (await get('/api/items')).json.items;
  const cats = items.map((x) => x.cat_id);
  must(JSON.stringify(cats) === JSON.stringify([...cats].sort((a, b) => a - b)), 'غير مرتب بالقسم');
});

/* ============ 4. الطاولات والحجوزات ============ */
check([121, 122, 123, 124, 125, 139, 140, 150, 151], 'مخطط الصالة', async () => {
  const t = (await get('/api/tables')).json.tables;
  must(t.length >= 20, 'عدد الطاولات ' + t.length);
  must(t.every((x) => x.name && x.seats && x.zone && x.x !== null && x.y !== null));
  must(['free', 'busy', 'reserved', 'cleaning'].includes(t[0].status));
  must(new Set(t.map((x) => x.zone)).size >= 3);
  const st = (await get('/api/stats/today')).json;
  must(st.tables.total >= 20);
});
check([126, 127, 128, 129, 130, 135, 136, 137, 138, 152], 'إدارة الطاولات والطلبات عليها', async () => {
  const t = (await get('/api/tables')).json.tables;
  const free = t.find((x) => x.status === 'free');
  const made = await post('/api/tables', { name: 'ط اختبار ' + uid, zone: 'التراس', seats: 3 });
  must(made.status === 201);
  const id = made.json.id;
  await put('/api/tables/' + id, { seats: 5 });
  const o = await post('/api/orders', { type: 'dine_in', table_id: id, guests: 2 });
  must(o.status === 201, 'فشل فتح طلب على الطاولة');
  const busy = (await get('/api/tables')).json.tables.find((x) => x.id === id);
  must(busy.status === 'busy' && busy.open_order === o.json.order.no, 'الطاولة لم تُحدَّث');
  const dup = await post('/api/orders', { type: 'dine_in', table_id: id });
  must(dup.status === 409, 'فتح طلبين على نفس الطاولة');
  must((await post('/api/tables/' + id + '/status', { status: 'cleaning' })).status === 200);
  must((await post('/api/tables/' + id + '/status', { status: 'xxx' })).status === 400);
  await post('/api/orders/' + o.json.order.id + '/void', {});
  must((await del('/api/tables/' + id)).status === 200);
  must((await post('/api/orders', { type: 'dine_in' })).status === 400, 'طلب صالة بدون طاولة');
});
check([131, 132, 133, 199, 200, 266], 'نقل الطلب بين الطاولات', async () => {
  const t = (await get('/api/tables')).json.tables.filter((x) => x.status === 'free');
  const a = t[0], b = t[1];
  const o = (await post('/api/orders', { type: 'dine_in', table_id: a.id })).json.order;
  const mv = await post('/api/tables/' + a.id + '/move', { to: b.id });
  must(mv.status === 200, 'فشل النقل من شاشة الطاولات');
  const tb = (await get('/api/tables')).json.tables;
  must(tb.find((x) => x.id === b.id).status === 'busy');
  must(tb.find((x) => x.id === a.id).status === 'free');
  const back = await post('/api/orders/' + o.id + '/move', { table_id: a.id });
  must(back.status === 200 && back.json.order.table_name === a.name);
  await post('/api/orders/' + o.id + '/void', {});
});
check([134, 141, 142, 143, 144, 145, 146, 147, 148], 'الحجوزات', async () => {
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const at = new Date(Date.now() + 864e5).toISOString().slice(0, 16);
  const made = await post('/api/reservations', { name: 'حجز ' + uid, phone: '0100000', guests: 4, at, table_id: t.id });
  must(made.status === 201);
  const reserved = (await get('/api/tables')).json.tables.find((x) => x.id === t.id);
  must(reserved.status === 'reserved', 'الطاولة لم تُحجز');
  const list = (await get('/api/reservations')).json.reservations;
  must(list.some((r) => r.id === made.json.id && r.table_name === t.name));
  must((await post('/api/reservations/' + made.json.id + '/status', { status: 'seated' })).status === 200);
  must((await post('/api/reservations/' + made.json.id + '/status', { status: 'bad' })).status === 400);
  await del('/api/reservations/' + made.json.id);
  await post('/api/tables/' + t.id + '/status', { status: 'free' });
  must((await post('/api/reservations', { name: 'x' })).status === 400);
});
check([149, 198, 201, 202, 203, 204, 205, 206, 207, 209], 'استعلامات الطلبات', async () => {
  const list = (await get('/api/orders?limit=5')).json;
  must(list.orders.length > 0 && list.count <= 5);
  const o = list.orders[0];
  const full = (await get('/api/orders/' + o.id)).json.order;
  must(Array.isArray(full.items) && Array.isArray(full.payments));
  must(full.guests >= 1);
  must((await get('/api/orders?type=delivery')).json.orders.every((x) => x.type === 'delivery'));
  must((await get('/api/orders?status=closed&limit=3')).json.orders.every((x) => x.status === 'closed'));
  must((await get('/api/orders?staff=1')).json.orders.every((x) => x.staff_id === 1));
  const from = new Date(Date.now() - 2 * 864e5).toISOString();
  must((await get('/api/orders?from=' + from)).json.orders.every((x) => x.created >= from));
  must((await get('/api/orders?q=' + o.no)).json.orders.some((x) => x.no === o.no));
  must((await get('/api/orders/999999')).status === 404);
});

/* ============ 5. نقطة البيع والطلبات ============ */
let ORDER = null;
check([153, 154, 155, 156, 157, 160, 161, 167, 168, 169, 170], 'بدء طلب وإضافة أصناف', async () => {
  const js = (await get('/app.js')).text;
  ['pos-items', 'cats', 'id="cart"', 'pos-search'].forEach((k) => must(js.includes(k), 'ناقص ' + k));
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = await post('/api/orders', { type: 'dine_in', table_id: t.id, guests: 2 });
  must(o.status === 201);
  ORDER = o.json.order;
  must(ORDER.no.startsWith('SOF-'));
  must(ORDER.staff_id === 1 && ORDER.shift_id !== null);
  must(ORDER.status === 'open');
  const items = (await get('/api/items?active=1')).json.items;
  const a = await post('/api/orders/' + ORDER.id + '/items', { item_id: items[0].id, qty: 1 });
  must(a.status === 201);
  const b = await post('/api/orders/' + ORDER.id + '/items', { item_id: items[0].id, qty: 2 });
  must(b.json.order.items.length === 1 && b.json.order.items[0].qty === 3, 'الدمج لم يعمل');
  ORDER = b.json.order;
  const c = await post('/api/orders/' + ORDER.id + '/items', { item_id: items[0].id, qty: 1, note: 'بدون ملح' });
  must(c.json.order.items.length === 2, 'بند بملاحظة دُمج خطأ');
  ORDER = c.json.order;
});
check([158, 159], 'تحقق نوع الطلب والطاولة', async () => {
  must((await post('/api/orders', { type: 'dine_in' })).status === 400);
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = (await post('/api/orders', { type: 'dine_in', table_id: t.id, guests: 4 })).json.order;
  must(o.guests === 4);
  await post('/api/orders/' + o.id + '/void', {});
});
check([162, 163, 164, 165, 166], 'تعديل كميات السلة', async () => {
  const line = ORDER.items[0];
  const inc = await patch('/api/orders/items/' + line.id, { qty: line.qty + 1 });
  must(inc.json.order.items.find((x) => x.id === line.id).qty === line.qty + 1);
  ORDER = inc.json.order;
  const zero = await patch('/api/orders/items/' + line.id, { qty: 0 });
  must(zero.json.order.items.find((x) => x.id === line.id).status === 'void', 'الكمية صفر لم تُلغِ البند');
  ORDER = zero.json.order;
  const other = ORDER.items.find((x) => x.status !== 'void');
  const dd = await del('/api/orders/items/' + other.id);
  must(dd.json.order.items.every((x) => x.status === 'void'), 'حذف البند لم يعمل');
  ORDER = dd.json.order;
  const items = (await get('/api/items?active=1')).json.items;
  for (const it of items.slice(0, 3)) ORDER = (await post('/api/orders/' + ORDER.id + '/items', { item_id: it.id, qty: 1 })).json.order;
  must(ORDER.items.filter((x) => x.status !== 'void').length === 3);
});
check([171, 172, 173, 233], 'الإرسال للمطبخ', async () => {
  const s = await post('/api/orders/' + ORDER.id + '/send');
  must(s.status === 200 && s.json.sent >= 1, 'عدد البنود المرسلة ' + (s.json && s.json.sent));
  const again = await post('/api/orders/' + ORDER.id + '/send');
  must(again.status === 409, 'أرسل نفس البنود مرتين');
  const full = (await get('/api/orders/' + ORDER.id)).json.order;
  must(full.status === 'preparing' && full.items.filter((x) => x.status !== 'void').every((x) => x.status === 'preparing'));
});
check([174, 175, 176, 177, 178, 183], 'الخصومات والإجماليات', async () => {
  const before = (await get('/api/orders/' + ORDER.id)).json.order;
  must(before.subtotal > 0);
  const p = await post('/api/orders/' + ORDER.id + '/discount', { value: 10, type: 'percent' });
  must(p.status === 200 && Math.abs(p.json.order.discount_amount - before.subtotal * 0.1) < 0.05);
  const f = await post('/api/orders/' + ORDER.id + '/discount', { value: 20, type: 'fixed' });
  must(f.json.order.discount_amount === 20);
  must((await post('/api/orders/' + ORDER.id + '/discount', { value: -5 })).status === 400);
  must((await post('/api/orders/' + ORDER.id + '/discount', { value: 130, type: 'percent' })).status === 400);
  const big = await post('/api/orders/' + ORDER.id + '/discount', { value: 99999, type: 'fixed' });
  must(big.json.order.discount_amount <= big.json.order.subtotal, 'الخصم أكبر من الإجمالي');
  ORDER = big.json.order;
  await post('/api/orders/' + ORDER.id + '/discount', { value: 0, type: 'percent' });
});
check([179, 180, 181, 182], 'الخدمة والضريبة والتوصيل والإكرامية', async () => {
  const o = (await get('/api/orders/' + ORDER.id)).json.order;
  must(o.service > 0, 'لا توجد خدمة لطلب صالة');
  must(Math.abs(o.tax - (o.subtotal - o.discount_amount + o.service) * 0.14) < 0.1, 'الضريبة غير صحيحة');
  const t = await post('/api/orders/' + ORDER.id + '/tip', { tip: 15 });
  must(t.json.order.tip === 15);
  must((await post('/api/orders/' + ORDER.id + '/tip', { tip: -1 })).status === 400);
  const cust = (await get('/api/customers')).json.customers[0];
  const d = (await post('/api/orders', { type: 'delivery', customer_id: cust.id, zone_id: 1, address: 'عنوان' })).json.order;
  must(d.delivery_fee > 0 && d.service === 0, 'رسوم التوصيل غير صحيحة');
  await post('/api/orders/' + d.id + '/void', {});
});
check([184, 185, 186, 187, 188, 189, 190, 191, 215, 426], 'الدفع والإغلاق', async () => {
  const o = (await get('/api/orders/' + ORDER.id)).json.order;
  const partial = await post('/api/orders/' + ORDER.id + '/pay', { method: 'cash', amount: 10 });
  must(partial.status === 200 && partial.json.change >= 0);
  const early = await post('/api/orders/' + ORDER.id + '/close');
  must(early.status === 409 && early.json.due > 0, 'أُغلق قبل السداد');
  const rest = await post('/api/orders/' + ORDER.id + '/pay', { method: 'card', amount: o.total - 10 });
  must(rest.status === 200);
  const closed = await post('/api/orders/' + ORDER.id + '/close');
  must(closed.status === 200 && closed.json.order.status === 'closed' && closed.json.order.closed_at);
  must(closed.json.order.pay_method, 'طريقة الدفع غير محفوظة');
  const mod = await post('/api/orders/' + ORDER.id + '/items', { item_id: 1, qty: 1 });
  must(mod.status === 409, 'تم تعديل طلب مغلق');
  must((await post('/api/orders/' + ORDER.id + '/pay', { method: 'cash', amount: 5 })).status === 409);
});
check([192, 193], 'إلغاء الطلب', async () => {
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = (await post('/api/orders', { type: 'dine_in', table_id: t.id })).json.order;
  const v = await post('/api/orders/' + o.id + '/void', { reason: 'خطأ إدخال' });
  must(v.status === 200);
  const full = (await get('/api/orders/' + o.id)).json.order;
  must(full.status === 'void');
  const tb = (await get('/api/tables')).json.tables.find((x) => x.id === t.id);
  must(tb.status === 'free', 'الطاولة لم تُحرر');
  const closedOrder = (await get('/api/orders?status=closed&limit=1')).json.orders[0];
  must((await post('/api/orders/' + closedOrder.id + '/void', {})).status === 409);
});
check([194, 195, 196], 'الاسترجاع', async () => {
  const o = (await get('/api/orders?status=closed&limit=1')).json.orders[0];
  must((await post('/api/orders/' + o.id + '/refund', { amount: o.total + 100 })).status === 400);
  const r = await post('/api/orders/' + o.id + '/refund', { amount: 10, reason: 'شكوى' });
  must(r.status === 200 && r.json.refunded === 10);
  const full = (await get('/api/orders/' + o.id)).json.order;
  must(full.payments.some((p) => p.method === 'refund' && p.amount === -10));
});
check([197, 198], 'فصل بنود في طلب جديد', async () => {
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = (await post('/api/orders', { type: 'dine_in', table_id: t.id })).json.order;
  const items = (await get('/api/items?active=1')).json.items;
  let cur = (await post('/api/orders/' + o.id + '/items', { item_id: items[0].id, qty: 1 })).json.order;
  cur = (await post('/api/orders/' + o.id + '/items', { item_id: items[1].id, qty: 1 })).json.order;
  const split = await post('/api/orders/' + o.id + '/split', { item_ids: [cur.items[0].id] });
  must(split.status === 200 && split.json.order.no !== o.no);
  must(split.json.order.items.length === 1);
  const orig = (await get('/api/orders/' + o.id)).json.order;
  must(orig.items.length === 1, 'الطلب الأصلي لم يفقد البند');
  await post('/api/orders/' + o.id + '/void', {});
  await post('/api/orders/' + split.json.order.id + '/void', {});
});
check([208, 210, 211, 212, 213, 214, 423, 424, 425], 'الإيصال والفاتورة ونقاط الولاء', async () => {
  const closedOrder = (await get('/api/orders?status=closed&limit=1')).json.orders[0];
  const rec = await get('/api/orders/' + closedOrder.id + '/receipt');
  must(rec.status === 200 && rec.text.includes('إيصال') && rec.text.includes('QR'));
  const inv = await get('/api/orders/' + closedOrder.id + '/invoice');
  must(inv.status === 200 && inv.text.includes('فاتورة ضريبية') && inv.text.includes('طباعة'));
  const full = (await get('/api/orders/' + closedOrder.id)).json.order;
  if (full.customer_id) {
    const c = (await get('/api/customers/' + full.customer_id + '/history')).json;
    must(c.orders.length > 0);
    must(c.customer.visits >= 1 && c.customer.spent > 0, 'لم تُحدَّث بيانات العميل');
    must(c.points.length >= 0);
  }
});

/* ============ 6. شاشة المطبخ ============ */
check([216, 217, 218, 219, 220, 221, 226, 227, 231, 232, 234], 'تذاكر المطبخ', async () => {
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = (await post('/api/orders', { type: 'dine_in', table_id: t.id })).json.order;
  const items = (await get('/api/items?active=1')).json.items;
  await post('/api/orders/' + o.id + '/items', { item_id: items[0].id, qty: 2, note: 'حار' });
  await post('/api/orders/' + o.id + '/send');
  const k = (await get('/api/kitchen')).json.tickets;
  const tk = k.find((x) => x.id === o.id);
  must(tk, 'لا تذكرة للطلب');
  must(tk.no === o.no && tk.table_name && tk.mins >= 0);
  must(tk.items.length === 1 && tk.items[0].qty === 2 && tk.items[0].note === 'حار');
  const js = (await get('/app.js')).text;
  must(js.includes('late') && js.includes('kds'));
  const css = (await get('/style.css')).text;
  must(css.includes('.late') && css.includes('@keyframes pulse'));
  globalThis.KORDER = o.id;
  globalThis.KITEM = tk.items[0].id;
});
check([222, 223, 224, 225, 228, 229, 230, 235, 236, 237, 238, 239, 240], 'تعليم البنود وإنهاء التذكرة', async () => {
  const r = await post('/api/kitchen/' + globalThis.KORDER + '/item/' + globalThis.KITEM, { status: 'ready' });
  must(r.status === 200);
  const k1 = (await get('/api/kitchen')).json.tickets.find((x) => x.id === globalThis.KORDER);
  must(k1.items.find((i) => i.id === globalThis.KITEM).status === 'ready');
  const bump = await post('/api/kitchen/' + globalThis.KORDER + '/bump');
  must(bump.status === 200);
  const o = (await get('/api/orders/' + globalThis.KORDER)).json.order;
  must(o.status === 'ready');
  must((await post('/api/kitchen/' + globalThis.KORDER + '/item/' + globalThis.KITEM, { status: 'weird' })).status === 400);
  const js = (await get('/app.js')).text;
  must(js.includes('k-refresh') && js.includes('k-clock'));
  const s = (await get('/api/settings')).json.settings;
  must(s.printer);
  await asRole('kitchen', '1234', async () => {
    must((await post('/api/kitchen/' + globalThis.KORDER + '/bump', {})).status === 200);
    must((await put('/api/items/1', { price: 1 })).status === 403, 'المطبخ عدّل السعر');
  });
  await post('/api/orders/' + globalThis.KORDER + '/void', {});
});

/* ============ 7. التوصيل ============ */
check([241, 242, 243, 244, 245, 246, 247, 248, 256, 257, 258, 259, 260, 261, 265, 267], 'مناطق وطلبات التوصيل', async () => {
  const z = (await get('/api/zones')).json.zones;
  must(z.length >= 4 && z.every((x) => x.fee >= 0 && x.min_order >= 0 && x.eta > 0));
  const made = await post('/api/zones', { name: 'منطقة ' + uid, fee: 18, min_order: 90, eta: 35 });
  must(made.status === 201);
  await put('/api/zones/' + made.json.id, { fee: 22 });
  must((await get('/api/zones')).json.zones.find((x) => x.id === made.json.id).fee === 22);
  await del('/api/zones/' + made.json.id);
  const cust = (await get('/api/customers')).json.customers[0];
  const o = (await post('/api/orders', { type: 'delivery', customer_id: cust.id, zone_id: 2, address: cust.address })).json.order;
  must(o.address === cust.address && o.zone_id === 2);
  must(o.delivery_fee === z.find((x) => x.id === 2).fee, 'رسوم المنطقة غير مطبقة');
  must(o.service === 0, 'خدمة على التوصيل');
  const d = (await get('/api/deliveries')).json;
  must(d.deliveries.some((x) => x.order_id === o.id));
  must(d.drivers.length > 0);
  globalThis.DORDER = o.id;
});
check([249, 250, 251, 252, 253, 254, 255, 262, 263, 264, 268], 'حالة التوصيل والسائق', async () => {
  const list = (await get('/api/deliveries')).json.deliveries;
  const d = list.find((x) => x.order_id === globalThis.DORDER);
  must(d && d.phone && d.total !== undefined);
  const s1 = await post('/api/deliveries/' + d.id + '/status', { status: 'assigned', driver_id: 3 });
  must(s1.status === 200);
  const s2 = await post('/api/deliveries/' + d.id + '/status', { status: 'on_way', driver_id: 3 });
  must(s2.status === 200);
  const mid = (await get('/api/deliveries')).json.deliveries.find((x) => x.id === d.id);
  must(mid.status === 'on_way' && mid.dispatched_at, 'لم يُسجل وقت الخروج');
  const s3 = await post('/api/deliveries/' + d.id + '/status', { status: 'delivered' });
  must(s3.status === 200);
  const done = (await get('/api/deliveries')).json.deliveries.find((x) => x.id === d.id);
  must(done.delivered_at, 'لم يُسجل وقت التسليم');
  must((await post('/api/deliveries/' + d.id + '/status', { status: 'nope' })).status === 400);
  await post('/api/orders/' + globalThis.DORDER + '/void', {});
  must(!(await get('/api/deliveries')).json.deliveries.some((x) => x.id === d.id), 'التوصيل الملغي ظاهر');
});

/* ============ 8. الموظفون والورديات والحضور ============ */
check([269, 270, 271, 272, 273, 274, 298, 299], 'جدول الموظفين', async () => {
  const u = (await get('/api/users')).json.users;
  must(u.length >= 8);
  must(u.every((x) => x.name && x.username && x.role && x.active !== undefined));
  const made = (await post('/api/users', { name: 'موظف ' + uid, username: 'e' + uid, password: '1111', role: 'cashier', phone: '0109' })).json;
  await put('/api/users/' + made.id, { name: 'موظف معدل ' + uid });
  const after = (await get('/api/users')).json.users.find((x) => x.id === made.id);
  must(after.name.startsWith('موظف معدل'));
  await asRole('e' + uid, '1111', async () => {
    must((await get('/api/me')).json.user.username === 'e' + uid, 'الموظف الجديد لا يدخل');
  });
  await del('/api/users/' + made.id);
});
check([275, 276, 277, 278, 279, 280, 281, 282, 283, 284, 285, 300], 'الورديات والتقفيل', async () => {
  let cur = (await get('/api/shifts/current')).json.shift;
  // الفحص بيفتح وردية لو مفيش واحدة مفتوحة، عشان يشتغل صح في أي وقت مش بس أول ما السيرفر يقوم
  if (!cur) {
    const first = await post('/api/shifts/open', { opening: 100 });
    must(first.status === 201, 'مقدرناش نفتح وردية للفحص');
    cur = (await get('/api/shifts/current')).json.shift;
  }
  must(cur, 'لا وردية مفتوحة');
  const dup = await post('/api/shifts/open', { opening: 100 });
  must(dup.status === 409, 'فُتحت وردية ثانية');
  const sum = (await get('/api/shifts/' + cur.id + '/summary')).json;
  must(sum.by_method !== undefined && sum.expected_cash !== undefined && sum.sales.n >= 0);
  const exp = await post('/api/expenses', { title: 'مصروف ' + uid, amount: 25, category: 'تشغيل' });
  must(exp.status === 201);
  const sum2 = (await get('/api/shifts/' + cur.id + '/summary')).json;
  must(sum2.expected_cash < sum.expected_cash, 'المصروف لم يؤثر على المتوقع');
  const close = await post('/api/shifts/' + cur.id + '/close', { counted: sum2.expected_cash, note: 'تقفيل اختبار' });
  must(close.status === 200 && close.json.diff === 0);
  must((await post('/api/shifts/' + cur.id + '/close', { counted: 1 })).status === 409);
  const list = (await get('/api/shifts')).json.shifts;
  must(list.some((x) => x.id === cur.id && x.counted !== null));
  const opened = await post('/api/shifts/open', { opening: 500 });
  must(opened.status === 201, 'لم تُفتح وردية جديدة');
  must((await get('/api/shifts/current')).json.shift.id === opened.json.id);
  await del('/api/expenses/' + exp.json.id);
  await asRole('waiter', '1234', async () => {
    must((await post('/api/shifts/open', { opening: 10 })).status === 403, 'الويتر فتح وردية');
    must((await post('/api/shifts/' + opened.json.id + '/close', { counted: 0 })).status === 403, 'الويتر قفل وردية');
  });
});
check([286, 287, 288, 289, 290, 291, 292], 'الحضور والانصراف', async () => {
  const c = await post('/api/attendance/checkin');
  must(c.status === 201 || c.status === 409);
  const dup = await post('/api/attendance/checkin');
  must(dup.status === 409, 'حضور مكرر');
  const out = await post('/api/attendance/checkout');
  must(out.status === 200 && out.json.hours >= 0);
  must((await post('/api/attendance/checkout')).status === 404, 'انصراف بدون حضور');
  const day = (await get('/api/attendance')).json;
  must(day.rows.length > 0 && day.rows.every((r) => r.name));
  const js = (await get('/app.js')).text;
  must(js.includes('u-att') && js.includes('attendance/checkin'));
});
check([293], 'أداء الموظفين', async () => {
  const r = (await get('/api/reports/by-staff')).json.rows;
  must(r.length > 0 && r[0].name && r[0].total >= 0);
});

/* ============ 9. المخزون والوصفات ============ */
check([301, 302, 303, 304, 305, 306, 307, 308, 345], 'بيانات المخزون', async () => {
  const ing = (await get('/api/ingredients')).json;
  must(ing.ingredients.length >= 20);
  const i = ing.ingredients[0];
  ['name', 'unit', 'stock', 'min_stock', 'cost', 'supplier', 'value'].forEach((k) => must(i[k] !== undefined, 'ناقص ' + k));
  must(typeof i.low === 'boolean');
  must(ing.total_value > 0);
  const low = (await get('/api/ingredients/low')).json.rows;
  must(low.every((x) => x.stock <= x.min_stock));
});
check([309, 310, 311, 328, 343], 'إضافة وتعديل وحذف مكوّن', async () => {
  const made = await post('/api/ingredients', { name: 'مكوّن ' + uid, unit: 'كجم', stock: 5, min_stock: 1, cost: 50, supplier_id: 1 });
  must(made.status === 201);
  const id = made.json.id;
  await put('/api/ingredients/' + id, { min_stock: 2, cost: 55 });
  const row = (await get('/api/ingredients?q=مكوّن ' + uid)).json.ingredients[0];
  must(row.min_stock === 2 && row.cost === 55);
  await put('/api/recipes/1', { rows: [{ ingredient_id: id, qty: 1 }] });
  must((await del('/api/ingredients/' + id)).status === 200);
  must((await get('/api/recipes/1')).json.rows.every((r) => r.ingredient_id !== id), 'الوصفة لم تُنظف');
  await put('/api/recipes/1', { rows: [] });
});
check([312, 313, 314, 315, 316, 336, 339], 'تسويات وحركات المخزون', async () => {
  const ing = (await get('/api/ingredients')).json.ingredients[0];
  const up = await post('/api/ingredients/' + ing.id + '/adjust', { qty: 3, reason: 'جرد', kind: 'adjust' });
  must(up.status === 200 && up.json.stock === ing.stock + 3);
  const down = await post('/api/ingredients/' + ing.id + '/adjust', { qty: -1, reason: 'تسوية' });
  must(down.status === 200);
  const tooMuch = await post('/api/ingredients/' + ing.id + '/adjust', { qty: -(ing.stock + 9999) });
  must(tooMuch.status === 400, 'خصم أكبر من الرصيد');
  const moves = (await get('/api/stock/moves')).json.rows;
  must(moves.length > 0 && moves[0].name && moves[0].kind);
  must(moves.some((m) => m.user_id));
});
check([317, 318, 319, 320, 321, 322, 323, 324, 325, 344], 'الوصفات والخصم التلقائي', async () => {
  const item = (await get('/api/items?active=1')).json.items.find((x) => [15, 22, 28, 8, 3, 5].includes(x.id));
  const rec = (await get('/api/recipes/' + item.id)).json;
  must(rec.rows.length > 0 && rec.cost > 0 && rec.margin !== undefined);
  const ing = (await get('/api/ingredients')).json.ingredients.find((x) => x.id === rec.rows[0].ingredient_id);
  const before = ing.stock;
  const t = (await get('/api/tables')).json.tables.find((x) => x.status === 'free');
  const o = (await post('/api/orders', { type: 'dine_in', table_id: t.id })).json.order;
  await post('/api/orders/' + o.id + '/items', { item_id: item.id, qty: 2 });
  await post('/api/orders/' + o.id + '/send');
  await post('/api/orders/' + o.id + '/pay', { method: 'cash' });
  const closed = await post('/api/orders/' + o.id + '/close');
  must(closed.status === 200);
  const after = (await get('/api/ingredients')).json.ingredients.find((x) => x.id === ing.id);
  must(after.stock < before, 'لم تُخصم المكوّنات عند البيع');
  const moves = (await get('/api/stock/moves')).json.rows;
  must(moves.some((m) => m.kind === 'sale' && String(m.ref).includes('order:')));
});
check([326, 327, 329, 330, 331, 332, 333, 334, 335, 337, 338, 340, 341, 342], 'الهالك وشاشة المخزون', async () => {
  const ing = (await get('/api/ingredients')).json.ingredients[1];
  const w = await post('/api/waste', { ingredient_id: ing.id, qty: 0.5, reason: 'تلف' });
  must(w.status === 201 && w.json.cost > 0);
  const after = (await get('/api/ingredients')).json.ingredients.find((x) => x.id === ing.id);
  must(Math.abs(after.stock - (ing.stock - 0.5)) < 1e-6, 'الهالك لم يُخصم');
  must((await post('/api/waste', { ingredient_id: ing.id, qty: ing.stock + 100 })).status === 400);
  must((await post('/api/waste', { ingredient_id: ing.id, qty: 0 })).status === 400);
  const rows = (await get('/api/waste')).json.rows;
  must(rows.length > 0 && rows[0].name && rows[0].reason && rows[0].cost >= 0);
  const rep = (await get('/api/reports/waste')).json.rows;
  must(rep.length > 0);
  const stock = (await get('/api/reports/stock')).json;
  must(stock.total > 0 && stock.low >= 0);
  const st = (await get('/api/stats/today')).json;
  must(Array.isArray(st.low_stock));
});

/* ============ 10. الموردون والمشتريات ============ */
check([346, 347, 348, 349, 350, 351, 371, 372, 373], 'الموردون', async () => {
  const sup = (await get('/api/suppliers')).json.suppliers;
  must(sup.length >= 4);
  must(sup.every((s) => s.name && s.items !== undefined && s.spent !== undefined));
  const made = await post('/api/suppliers', { name: 'مورد ' + uid, phone: '0100', address: 'القاهرة' });
  must(made.status === 201);
  await put('/api/suppliers/' + made.json.id, { phone: '0111' });
  must((await get('/api/suppliers')).json.suppliers.find((s) => s.id === made.json.id).phone === '0111');
  must((await del('/api/suppliers/' + made.json.id)).status === 200);
  must((await post('/api/suppliers', {})).status === 400);
});
check([352, 353, 354, 355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 365, 366, 367, 368, 369, 370, 374, 375, 376, 377, 378], 'أوامر الشراء', async () => {
  const list = (await get('/api/purchases')).json.purchases;
  must(list.length >= 3 && list.every((p) => p.no && p.supplier && p.status));
  must((await post('/api/purchases', { supplier_id: 1, lines: [] })).status === 400);
  must((await post('/api/purchases', { lines: [{ ingredient_id: 1, qty: 1, cost: 1 }] })).status === 400);
  const ing = (await get('/api/ingredients')).json.ingredients[2];
  const before = ing.stock;
  const made = await post('/api/purchases', { supplier_id: 1, lines: [{ ingredient_id: ing.id, qty: 4, cost: 30 }] });
  must(made.status === 201 && made.json.total === 120, 'إجمالي أمر الشراء ' + (made.json && made.json.total));
  const detail = (await get('/api/purchases/' + made.json.id)).json.purchase;
  must(detail.lines.length === 1 && detail.lines[0].name);
  const recv = await post('/api/purchases/' + made.json.id + '/receive');
  must(recv.status === 200);
  const after = (await get('/api/ingredients')).json.ingredients.find((x) => x.id === ing.id);
  must(Math.abs(after.stock - (before + 4)) < 1e-6, 'الاستلام لم يزد الرصيد');
  must(after.cost === 30, 'التكلفة لم تتحدث');
  must((await post('/api/purchases/' + made.json.id + '/receive')).status === 409, 'استلام مكرر');
  must((await post('/api/purchases/' + made.json.id + '/cancel')).status === 200);
  const pending = list.find((p) => p.status === 'pending');
  if (pending) must((await post('/api/purchases/' + pending.id + '/cancel')).status === 200);
  const moves = (await get('/api/stock/moves')).json.rows;
  must(moves.some((m) => m.kind === 'purchase'));
  const audit = (await get('/api/audit')).json.rows;
  must(audit.some((r) => r.entity === 'purchase'));
});

/* ============ 11. الخزنة والتقفيل ============ */
check([379, 380, 381, 382, 383, 384, 385, 402, 403, 404], 'شاشة الخزنة', async () => {
  const c = (await get('/api/cash')).json;
  must(c.day && c.sales && c.by_method && c.expected !== undefined);
  must(c.sales.v >= 0 && c.cash_sales >= 0 && c.expenses >= 0);
  must(Array.isArray(c.by_method));
  must((await get('/api/shifts')).json.shifts.length > 0);
  await asRole('cashier', '1234', async () => {
    must((await get('/api/cash')).status === 200, 'الكاشير لا يرى الخزنة');
    must((await get('/api/reports/summary')).status === 403, 'الكاشير يرى تقارير الأرباح');
  });
});
check([386, 387, 388, 389, 390, 391, 392, 393, 394, 395, 396, 397, 398, 399, 400, 401, 405], 'فتح وتقفيل وحركات نقدية', async () => {
  const cur = (await get('/api/shifts/current')).json.shift;
  const cashBefore = (await get('/api/cash')).json.expected;
  const inMove = await post('/api/cash/move', { type: 'in', amount: 50 });
  must(inMove.status === 201);
  const afterIn = (await get('/api/cash')).json.expected;
  must(afterIn > cashBefore, 'الإيداع لم يزد المتوقع');
  const outMove = await post('/api/cash/move', { type: 'out', amount: 30, reason: 'مشتريات سريعة' });
  must(outMove.status === 201);
  const exp = (await get('/api/expenses')).json;
  must(exp.rows.some((e) => e.id === outMove.json.id && e.category === 'خزنة'));
  const added = await post('/api/expenses', { title: 'مصروف اختبار ' + uid, amount: 12, category: 'صيانة' });
  must(added.status === 201);
  must((await del('/api/expenses/' + added.json.id)).status === 200);
  must((await post('/api/expenses', { title: '', amount: 5 })).status === 400);
  const z = (await get('/api/cash/zreport')).json;
  must(z.totals && z.by_type && z.by_payment && z.top_items && z.net !== undefined);
  must(z.totals.sub !== undefined && z.totals.disc !== undefined && z.totals.tax !== undefined, 'ملخص Z ناقص');
  must(z.waste_cost !== undefined && z.expenses !== undefined && z.currency && z.name);
  must(z.top_items.length >= 1);
  const close = await post('/api/shifts/' + cur.id + '/close', { counted: (await get('/api/cash')).json.expected });
  must(close.status === 200);
  const opened = await post('/api/shifts/open', { opening: 300 });
  must(opened.status === 201);
});

/* ============ 12. الفواتير والإيصالات ============ */
check([406, 407, 408, 409, 410, 411, 412, 413, 414, 415, 416, 417], 'الإيصال الحراري', async () => {
  const o = (await get('/api/orders?status=closed&limit=1')).json.orders[0];
  const r = (await get('/api/orders/' + o.id + '/receipt')).text;
  const s = (await get('/api/settings')).json.settings;
  // الإيصال بيشيل الإيموجي من النصوص قبل الطباعة (الطابعة الحرارية بتطلع مربعات)، فالمقارنة بتشيله برضه
  const noEmoji = (t) => String(t || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}]/gu, '').trim();
  [s.name, s.phone, s.vat_no, o.no, 'الإجمالي'].forEach((k) => must(r.includes(k), 'ناقص في الإيصال: ' + k));
  must(r.includes('@media print') && r.includes('qrserver') && r.includes(noEmoji(s.footer)));
  must(r.includes('window.print'));
});
check([418, 419, 420, 421, 422], 'فاتورة A4', async () => {
  const o = (await get('/api/orders?status=closed&limit=1')).json.orders[0];
  const inv = (await get('/api/orders/' + o.id + '/invoice')).text;
  const s = (await get('/api/settings')).json.settings;
  must(inv.includes('فاتورة ضريبية') && inv.includes(s.vat_no) && inv.includes(o.no));
  must(inv.includes('<table') && inv.includes('الإجمالي'));
});
check([427, 428, 429, 430], 'الضريبة والخدمة والإيصال التجريبي', async () => {
  const t = (await get('/api/reports/tax')).json.rows;
  must(t.length > 0 && t[0].tax >= 0);
  const s = (await put('/api/settings', { tax: '15' })).json.settings;
  must(s.tax === '15');
  await put('/api/settings', { tax: '14' });
  const js = (await get('/app.js')).text;
  must(js.includes('print-test'));
});

/* ============ 13. العملاء والولاء ============ */
check([431, 432, 433, 434, 435, 436, 437, 438, 449, 451, 453, 454, 455], 'سجل العملاء', async () => {
  const list = (await get('/api/customers')).json.customers;
  must(list.length >= 6);
  must(list.every((c) => c.name && c.phone && c.visits !== undefined && c.spent !== undefined));
  const made = await post('/api/customers', { name: 'عميل ' + uid, phone: '0155' + uid, address: 'شارع', area: 'سموحة' });
  must(made.status === 201);
  must((await post('/api/customers', { name: 'مكرر', phone: '0155' + uid })).status === 409, 'هاتف مكرر');
  must((await post('/api/customers', { name: 'بدون هاتف' })).status === 400);
  await put('/api/customers/' + made.json.id, { area: 'المنتزه' });
  must((await get('/api/customers?q=عميل ' + uid)).json.customers[0].area === 'المنتزه');
  const hist = (await get('/api/customers/' + made.json.id + '/history')).json;
  must(hist.customer && Array.isArray(hist.orders) && Array.isArray(hist.points));
  await asRole('kitchen', '1234', async () => {
    must((await get('/api/customers')).status === 403, 'المطبخ يرى العملاء');
  });
});
check([439, 440, 441, 442, 443, 444, 445, 446, 447, 448, 450, 452], 'نقاط الولاء', async () => {
  const c = (await get('/api/customers')).json.customers[0];
  const add = await post('/api/customers/' + c.id + '/points', { points: 20 });
  must(add.status === 200 && add.json.points === c.points + 20);
  const use = await post('/api/customers/' + c.id + '/points', { points: -10, kind: 'redeem' });
  must(use.status === 200);
  must((await post('/api/customers/' + c.id + '/points', { points: -99999 })).status === 400, 'رصيد سالب');
  const hist = (await get('/api/customers/' + c.id + '/history')).json;
  must(hist.points.some((p) => p.kind === 'redeem'));
  const s = (await get('/api/settings')).json.settings;
  must(Number(s.loyalty_rate) > 0);
  const rep = (await get('/api/reports/customers')).json.rows;
  must(rep.length > 0);
});

/* ============ 14. التقارير ============ */
check([456, 457, 458, 459, 460, 461, 462, 463], 'لوحة اليوم', async () => {
  const st = (await get('/api/stats/today')).json;
  must(st.sales >= 0 && st.orders >= 0 && st.avg >= 0 && st.open_orders >= 0);
  must(Array.isArray(st.hourly) && Array.isArray(st.top) && Array.isArray(st.low_stock));
  const js = (await get('/app.js')).text;
  must(js.includes('bars') && js.includes('اختصارات'));
});
check([464, 465, 466, 467, 468, 469], 'ملخص الفترة', async () => {
  const s = (await get('/api/reports/summary')).json;
  ['orders', 'sales', 'cost', 'gross_profit', 'net', 'expenses', 'tax', 'discount', 'avg_ticket', 'food_cost_pct'].forEach((k) => must(s[k] !== undefined, 'ناقص ' + k));
  must(s.sales > 0 && s.gross_profit !== undefined);
});
check([470, 471, 472, 473, 474, 475, 476, 477, 478, 479, 480, 481, 482], 'كل التقارير ترجع بيانات', async () => {
  const paths = ['by-day', 'by-hour', 'by-item', 'by-category', 'by-staff', 'by-type', 'by-payment', 'profit', 'waste', 'stock', 'customers', 'delivery', 'tax'];
  for (const p of paths) {
    const r = await get('/api/reports/' + p);
    must(r.status === 200, p + ' فشل');
    must(r.json.rows !== undefined || r.json.total !== undefined, p + ' بلا بيانات');
  }
  must((await get('/api/reports/by-day')).json.rows.length > 3);
  must((await get('/api/reports/by-item')).json.rows.length > 3);
});
check([483, 484, 485, 486, 487, 488, 489, 490], 'تصدير CSV', async () => {
  for (const t of ['by-item', 'by-staff', 'by-day', 'by-category', 'waste', 'stock', 'customers']) {
    const r = await get('/api/reports/export?type=' + t);
    must(r.status === 200, t + ' فشل');
    must(r.headers.get('content-type').includes('csv'), t + ' ليس CSV');
    must(r.text.split('\n').length > 1, t + ' فارغ');
  }
  const css = (await get('/style.css')).text;
  must(css.includes('@media print'));
});

/* ============ 15. الإعدادات والتشغيل ============ */
check([491, 492], 'الإعدادات', async () => {
  const s = (await get('/api/settings')).json.settings;
  ['name', 'phone', 'address', 'tax', 'service', 'currency', 'open', 'close', 'vat_no', 'footer'].forEach((k) => must(s[k] !== undefined, 'ناقص ' + k));
  const upd = await put('/api/settings', { footer: 'شكرًا لزيارتكم سفرة 🍽️' });
  must(upd.status === 200 && upd.json.settings.footer.includes('سفرة'));
});
check([493, 494], 'نسخة احتياطية وصفحة الأفكار', async () => {
  const js = (await get('/app.js')).text;
  must(js.includes('sofra-backup') && js.includes('JSON.stringify'));
  const ideas = (await get('/api/ideas')).json;
  must(ideas.total >= 500 && ideas.areas.length >= 15);
  must(ideas.done >= 400);
});
check([495, 496, 497, 498, 499, 500], 'التشغيل والنشر', async () => {
  const h = await get('/healthz');
  must(h.status === 200 && h.json.ok === true);
  const fs2 = await import('fs');
  must(fs2.existsSync('src/seedRun.js'), 'لا يوجد زرع تلقائي');
  must(fs2.existsSync('README.md'), 'لا README');
  const pkg = JSON.parse(fs2.readFileSync('package.json', 'utf8'));
  must(pkg.scripts.start.includes('node'));
  must(BASE.startsWith('https://') ? BASE.includes('onrender.com') : true);
});

/* ============ المشغّل ============ */
cookie = '';
await post('/api/login', { username: 'admin', password: 'admin123' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
const t0 = Date.now();
for (const c of CHECKS) {
  try {
    if (process.env.DBG) { const me = await get('/api/me'); console.error('[' + c.ids[0] + '] ' + c.name + ' => ' + (me.json && me.json.user ? me.json.user.role : me.status)); }
    await c.fn();
    c.ids.forEach((id) => results.set(id, 'ok'));
    passed++;
  } catch (e) {
    c.ids.forEach((id) => results.set(id, 'fail: ' + c.name + ' — ' + e.message));
    failed++;
    log.push('✗ [' + c.ids.join(',') + '] ' + c.name + ' — ' + e.message);
  }
  await sleep(30);
}
const missing = [];
for (let i = 1; i <= 500; i++) if (!results.has(i)) missing.push(i);
const failedIds = [...results.entries()].filter(([, v]) => v !== 'ok').map(([k, v]) => k + ':' + v);
const summary = { base: BASE, checks: CHECKS.length, passed, failed, covered: results.size, missing, failedIds, seconds: Math.round((Date.now() - t0) / 1000) };
fs.writeFileSync('/tmp/verify-result.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ base: BASE, checks: CHECKS.length, passed, failed, covered: results.size, missing: missing.slice(0, 40), failedCount: failedIds.length }, null, 2));
if (failedIds.length) console.log(failedIds.slice(0, 25).join('\n'));
