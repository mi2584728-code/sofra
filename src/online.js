// الطلب أونلاين: صفحة الطلب، متابعة الطلب، وحجوزات من الموقع (بدون تسجيل دخول)
const express = require('express');
const { db, now, money } = require('./db');
const { settings, recalc, nextNo, audit, assetVersion } = require('./util');
const photos = require('./photos.json');

const r = express.Router();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }).replace(/\u066C/g, ',').replace(/\u066B/g, '.');
const pic = (v) => (v && String(v).startsWith('/') ? v : '');

// حد الطلبات والحجوزات — مفتاحين:
// ١) IP حقيقي: آخر عنوان في X-Forwarded-For لأن أول عنوان العميل بيقدر يزوّره (كان بيتخطى الحد بهيدر واحد)
// ٢) رقم الموبايل نفسه: ٥ طلبات في الساعة (٣ حجوزات) عشان الأرقام المشتركة (CGNAT) ما تتظلمش
// كل ده متخزن في قاعدة البيانات عشان يشتغل عبر كل النسخ
const IP_LIMIT = 240;
const ORDER_PHONE_LIMIT = 5;
const RESERVE_PHONE_LIMIT = 3;

function realIp(req) {
  const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : String(req.ip || 'x');
}
function hits(key, since) {
  return db.prepare('SELECT COUNT(*) c FROM rate_keys WHERE key=? AND ts >= ?').get(key, since).c;
}
function hit(key) {
  db.prepare('INSERT INTO rate_keys (key, ts) VALUES (?,?)').run(key, new Date().toISOString());
}
function phoneKey(kind, req) {
  const phone = String((req.body && req.body.phone) || '').replace(/\D/g, '');
  return phone ? kind + ':ph:' + phone : '';
}
function checkLimit(kind) {
  const cap = kind === 'reserve' ? RESERVE_PHONE_LIMIT : ORDER_PHONE_LIMIT;
  return (req, res, next) => {
    const since = new Date(Date.now() - 3600e3).toISOString();
    db.prepare('DELETE FROM rate_keys WHERE ts < ?').run(new Date(Date.now() - 2 * 3600e3).toISOString());
    const ipKey = 'ip:' + realIp(req);
    const usedIp = hits(ipKey, since);
    res.setHeader('X-RateLimit-Limit', String(IP_LIMIT));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, IP_LIMIT - usedIp)));
    if (usedIp >= IP_LIMIT) return res.status(429).json({ error: 'عدد الطلبات كبير، جرّب بعد شوية أو اتصل بينا' });
    const pk = phoneKey(kind, req);
    if (pk && hits(pk, since) >= cap) {
      return res.status(429).json({ error: 'الرقم ده سجل ' + cap + ' ' + (kind === 'reserve' ? 'حجوزات' : 'طلبات') + ' في آخر ساعة، كلمنا على التليفون لو محتاج أكتر' });
    }
    next();
  };
}
// بنحسب الطلب الناجح بس، مش المحاولات الغلط (النموذج اللي فيه خطأ مش طلب)
function countLimit(kind, req) {
  hit('ip:' + realIp(req));
  const pk = phoneKey(kind, req);
  if (pk) hit(pk);
}

function shell(title, body, extra = '') {
  const s = settings();
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="اطلب من سفرة أونلاين وتابع طلبك"><meta name="theme-color" content="#0f172a">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🍽️</text></svg>">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/site.css?v=${assetVersion()}"></head><body>
<header class="site-head"><a class="logo" href="/site"><span>🍽️</span> ${esc(s.name || 'سفرة')}</a>
<nav class="site-nav"><a href="/site">الرئيسية</a><a href="/menu">القائمة</a><a class="cta" href="/">دخول النظام</a></nav></header>
<main>${body}</main>
<footer class="site-foot"><div class="muted">بيانات تجريبية للعرض · <a href="/credits">مصادر الصور</a></span></footer>
${extra}</body></html>`;
}

// ---------- صفحة الطلب ----------
r.get('/order', (req, res) => {
  const items = db.prepare(`SELECT i.*, c.name cat_name FROM items i JOIN categories c ON c.id=i.cat_id WHERE i.active=1 ORDER BY i.cat_id, i.id`).all();
  const zones = db.prepare('SELECT * FROM zones ORDER BY id').all();
  const s = settings();
  const preselect = Number(req.query.item) || 0;
  res.send(shell('اطلب أونلاين — سفرة', `
<div class="wrap">
  <h1>اطلب أونلاين</h1>
  <p class="muted">اختار الأطباق، اكتب بياناتك، وهنأكد لك الطلب. الدفع كاش عند الاستلام (نسخة تجريبية).</p>
  <div class="order-grid">
    <div>
      <div class="cats" id="tabs"></div>
      <div class="dish-grid" id="list">${items.map((it) => `<div class="dish-card pick" data-id="${it.id}" data-name="${esc(it.name)}" data-price="${it.price}" data-cat="${esc(it.cat_name)}" tabindex="0" role="button" aria-label="أضف ${esc(it.name)}">
        ${pic(it.image) ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy" width="480" height="360">` : `<div class="noimg">${esc(it.image || '🍽️')}</div>`}
        <div class="dish-body"><h3>${esc(it.name)}</h3><div class="price">${fmt(it.price)} ${esc(s.currency || 'ج.م')}</div></div></div>`).join('')}</div>
    </div>
    <aside class="cart-box">
      <h2>طلبك</h2>
      <div id="cart"><p class="muted">السلة فاضية.</p></div>
      <label>النوع<select id="type"><option value="delivery">توصيل</option><option value="takeaway">استلام من الفرع</option></select></label>
      <label>الاسم<input id="name" autocomplete="name" required></label>
      <label>الموبايل<input id="phone" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" required></label>
      <div id="addr-wrap"><label>العنوان<input id="address" autocomplete="street-address"></label>
        <label>المنطقة<select id="zone">${zones.map((z) => `<option value="${z.id}" data-fee="${z.fee}" data-min="${z.min_order}">${esc(z.name)} · توصيل ${fmt(z.fee)}</option>`).join('')}</select></label></div>
      <label>كود خصم<input id="coupon" placeholder="اختياري"></label>
      <div id="totals" class="totals"></div>
      <label>ملاحظات<textarea id="note" rows="2"></textarea></label>
      <button class="btn primary wide" id="send">تأكيد الطلب</button>
      <p id="err" class="err" role="alert"></p>
    </aside>
  </div>
</div>
<script>
const S = { cart: [], items: ${JSON.stringify(items.map((i) => ({ id: i.id, name: i.name, price: i.price })))}, fee: 0, discount: 0 };
const $ = (s) => document.querySelector(s);
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }).replace(/\u066C/g, ',').replace(/\u066B/g, '.');
function draw() {
  const c = $('#cart');
  if (!S.cart.length) { c.innerHTML = '<p class="muted">السلة فاضية.</p>'; return; }
  c.innerHTML = S.cart.map((l, i) => '<div class="line"><span>' + l.name + '</span>' +
    '<span class="qty"><button data-m="-" data-i="' + i + '" aria-label="أقل">−</button>' + l.qty +
    '<button data-m="+" data-i="' + i + '" aria-label="أكتر">+</button></span>' +
    '<span>' + fmt(l.price * l.qty) + '</span></div>').join('');
  c.querySelectorAll('button').forEach((b) => b.onclick = () => {
    const i = Number(b.dataset.i);
    S.cart[i].qty += b.dataset.m === '+' ? 1 : -1;
    if (S.cart[i].qty < 1) S.cart.splice(i, 1);
    draw();
  });
  totals();
}
function subtotal() { return S.cart.reduce((a, l) => a + l.price * l.qty, 0); }
function totals() {
  const sub = subtotal();
  S.fee = $('#type').value === 'delivery' ? Number($('#zone').selectedOptions[0]?.dataset.fee || 0) : 0;
  const total = Math.max(0, sub - S.discount) + S.fee;
  $('#totals').innerHTML = '<div class="row-between"><span>المجموع</span><b>' + fmt(sub) + '</b></div>' +
    (S.discount ? '<div class="row-between"><span>خصم</span><b>−' + fmt(S.discount) + '</b></div>' : '') +
    (S.fee ? '<div class="row-between"><span>توصيل</span><b>' + fmt(S.fee) + '</b></div>' : '') +
    '<div class="row-between big"><span>الإجمالي</span><b>' + fmt(total) + '</b></div>';
}
document.querySelectorAll('.pick').forEach((c) => {
  const add = () => {
    const id = Number(c.dataset.id);
    const line = S.cart.find((l) => l.id === id);
    if (line) line.qty++; else S.cart.push({ id, name: c.dataset.name, price: Number(c.dataset.price), qty: 1 });
    draw();
  };
  c.addEventListener('click', add);
  c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(); } });
});
$('#type').onchange = () => { $('#addr-wrap').hidden = $('#type').value !== 'delivery'; totals(); };
$('#zone').onchange = totals;
$('#coupon').onblur = async () => {
  const code = $('#coupon').value.trim();
  if (!code) { S.discount = 0; return totals(); }
  const out = await fetch('/api/pub/coupon', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, subtotal: subtotal() }) }).then((x) => x.json());
  S.discount = out.discount || 0;
  $('#err').textContent = out.ok ? '' : (out.error || '');
  totals();
};
$('#send').onclick = async () => {
  $('#err').textContent = '';
  if (!S.cart.length) return $('#err').textContent = 'السلة فاضية';
  const body = { type: $('#type').value, name: $('#name').value, phone: $('#phone').value,
    address: $('#address').value, zone_id: Number($('#zone').value), coupon: $('#coupon').value.trim(), note: $('#note').value,
    items: S.cart.map((l) => ({ item_id: l.id, qty: l.qty })) };
  const res = await fetch('/api/pub/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json();
  if (!res.ok) return $('#err').textContent = out.error || 'حصل خطأ';
  location.href = '/track/' + out.no + '?phone=' + encodeURIComponent(body.phone);
};
${preselect ? `S.cart.push({ id: ${preselect}, name: (S.items.find(i=>i.id===${preselect})||{}).name || '', price: (S.items.find(i=>i.id===${preselect})||{}).price || 0, qty: 1 });` : ''}
draw();
</script>`, ''));
});

// ---------- حجز طاولة ----------
r.get('/reserve', (req, res) => {
  const s = settings();
  const zones = db.prepare('SELECT zone, COUNT(*) c FROM tables GROUP BY zone').all();
  res.send(shell('احجز طاولة — سفرة', `<div class="wrap narrow">
  <h1>احجز طاولة</h1>
  <p class="muted">اكتب بياناتك وهنأكد لك الحجز.${s.phone ? ' للمجموعات الكبيرة كلمنا على ' + esc(s.phone) + '.' : ''}</p>
  <div class="card">
    <label>الاسم<input id="r-name" autocomplete="name" required></label>
    <label>الموبايل<input id="r-phone" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" required></label>
    <label>عدد الأفراد<input id="r-guests" type="number" min="1" max="30" value="2"></label>
    <label>التاريخ والوقت<input id="r-at" type="datetime-local"></label>
    <label>ملاحظات<textarea id="r-note" rows="2" placeholder="طاولة في التراس مثلًا"></textarea></label>
    <button class="btn primary wide" id="r-send">تأكيد الحجز</button>
    <p id="r-err" class="err" role="alert"></p>
  </div>
  <p class="muted small">${s.phone ? 'للاستفسار: ' + esc(s.phone) : 'نسخة تجريبية — مفيش رقم حقيقي متسجل'} · القاعات المتاحة: ${zones.map((z) => esc(z.zone) + ' (' + z.c + ')').join(' · ')}</p>
</div>
<script>
const $ = (x) => document.querySelector(x);
const d = new Date(Date.now() + 3600e3); d.setMinutes(0, 0, 0);
$('#r-at').value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
$('#r-send').onclick = async () => {
  const body = { name: $('#r-name').value, phone: $('#r-phone').value, guests: Number($('#r-guests').value),
    at: $('#r-at').value, note: $('#r-note').value };
  const res = await fetch('/api/pub/reserve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json();
  if (!res.ok) return $('#r-err').textContent = out.error || 'حصل خطأ';
  document.querySelector('.card').innerHTML = '<h2>تم الحجز ✅</h2><p>رقم الحجز ' + out.id + ' — ' + out.at.replace('T', ' ') +
    '</p><p class="muted">هنكلمك للتأكيد. <a href="/menu">شوف القائمة</a></p>';
};
</script>`));
});

// ---------- متابعة الطلب ----------
r.get('/track/:no', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE no=?').get(String(req.params.no));
  const s = settings();
  if (!o) return res.status(404).send(shell('الطلب غير موجود', '<div class="wrap"><h1>مفيش طلب بالرقم ده</h1><p><a href="/order">اطلب من جديد</a></p></div>'));
  const lines = db.prepare('SELECT name,qty,price FROM order_items WHERE order_id=?').all(o.id);
  const steps = ['open', 'preparing', 'ready', 'closed'];
  const at = steps.indexOf(o.status);
  res.send(shell('طلبك ' + o.no, `<div class="wrap narrow">
  <h1>طلبك ${esc(o.no)}</h1>
  <p class="muted">${esc(o.type === 'delivery' ? 'توصيل' : 'استلام')} · ${esc(o.created || '')}</p>
  <ol class="steps">${['اتسجل', 'بيتحضّر', 'جاهز', 'اتسلّم'].map((t, i) => `<li class="${i <= Math.max(0, at) ? 'done' : ''}">${t}</li>`).join('')}</ol>
  <div class="card">
    ${lines.map((l) => `<div class="row-between"><span>${esc(l.name)} × ${esc(l.qty)}</span><b>${fmt(l.price * l.qty)}</b></div>`).join('')}
    <hr><div class="row-between big"><span>الإجمالي</span><b>${fmt(o.total)} ${esc(s.currency || 'ج.م')}</b></div>
  </div>
  <p class="muted small">احتفظ بالرقم ده${s.phone ? '، ولو محتاج تعدّل كلمنا على ' + esc(s.phone) : ''}.</p>
  <p><a class="btn ghost" href="/menu">رجوع للقائمة</a></p>
</div>`));
});

// ---------- API عام ----------
r.get('/api/pub/menu', (req, res) => {
  res.json({ items: db.prepare(`SELECT i.id,i.name,i.name_en,i.desc,i.price,i.image,i.calories,i.prep,c.name cat
    FROM items i JOIN categories c ON c.id=i.cat_id WHERE i.active=1 ORDER BY i.cat_id,i.id`).all(),
  zones: db.prepare('SELECT id,name,fee,min_order,eta FROM zones').all() });
});

r.post('/api/pub/coupon', (req, res) => {
  const { code, subtotal } = req.body || {};
  const c = db.prepare('SELECT * FROM coupons WHERE code=? AND active=1').get(String(code || '').toUpperCase());
  if (!c) return res.json({ ok: false, error: 'الكود غير صحيح' });
  if (c.expires && c.expires < new Date().toISOString().slice(0, 10)) return res.json({ ok: false, error: 'الكود منتهي' });
  const sub = Number(subtotal || 0);
  if (sub < c.min_subtotal) return res.json({ ok: false, error: 'أقل قيمة للكود ' + c.min_subtotal });
  const discount = c.kind === 'percent' ? money(sub * c.value / 100) : money(c.value);
  res.json({ ok: true, code: c.code, discount: Math.min(discount, sub), kind: c.kind });
});

r.post('/api/pub/order', checkLimit('order'), (req, res) => {
  const b = req.body || {};
  const phone = String(b.phone || '').replace(/\s/g, '');
  const name = String(b.name || '').trim();
  if (!/^01\d{9}$/.test(phone)) return res.status(400).json({ error: 'اكتب رقم موبايل مصري صحيح (١١ رقم)' });
  if (name.length < 2) return res.status(400).json({ error: 'اكتب الاسم' });
  const type = b.type === 'takeaway' ? 'takeaway' : 'delivery';
  const lines = (Array.isArray(b.items) ? b.items : []).filter((l) => l && l.item_id && l.qty > 0);
  if (!lines.length) return res.status(400).json({ error: 'السلة فاضية' });
  if (type === 'delivery' && !String(b.address || '').trim()) return res.status(400).json({ error: 'اكتب العنوان للتوصيل' });
  const zone = type === 'delivery' ? db.prepare('SELECT * FROM zones WHERE id=?').get(Number(b.zone_id)) : null;
  if (type === 'delivery' && !zone) return res.status(400).json({ error: 'اختار منطقة التوصيل' });
  const priced = lines.map((l) => {
    const it = db.prepare('SELECT * FROM items WHERE id=? AND active=1').get(Number(l.item_id));
    return it ? { it, qty: Math.min(50, Math.max(1, Math.round(Number(l.qty)))) } : null;
  }).filter(Boolean);
  if (!priced.length) return res.status(400).json({ error: 'الأصناف غير متاحة' });
  const sub = money(priced.reduce((a, p) => a + p.it.price * p.qty, 0));
  if (zone && sub < zone.min_order) return res.status(400).json({ error: 'أقل قيمة للطلب في ' + zone.name + ' هي ' + zone.min_order });

  let discount = 0;
  const c = b.coupon ? db.prepare('SELECT * FROM coupons WHERE code=? AND active=1').get(String(b.coupon).toUpperCase()) : null;
  if (c && sub >= c.min_subtotal && (!c.expires || c.expires >= new Date().toISOString().slice(0, 10))) {
    discount = c.kind === 'percent' ? money(sub * c.value / 100) : money(c.value);
    db.prepare('UPDATE coupons SET used=used+1 WHERE id=?').run(c.id);
  }

  let cust = db.prepare('SELECT * FROM customers WHERE phone=?').get(phone);
  if (!cust) {
    const info = db.prepare('INSERT INTO customers (name,phone,address,area,points,visits,spent,created) VALUES (?,?,?,?,0,0,0,?)')
      .run(name, phone, String(b.address || ''), zone ? zone.name : '', now());
    cust = { id: info.lastInsertRowid };
  }
  const no = nextNo('WEB', 'orders', 'no');
  const info = db.prepare(`INSERT INTO orders (no,type,customer_id,staff_id,status,guests,subtotal,discount,discount_type,
    delivery_fee,note,address,zone_id,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(no, type, cust.id, null, 'open', 1, sub, discount, 'fixed', zone ? zone.fee : 0,
      String(b.note || ''), String(b.address || ''), zone ? zone.id : null, now());
  const oid = info.lastInsertRowid;
  const insLine = db.prepare('INSERT INTO order_items (order_id,item_id,name,qty,price,cost,status,station,created) VALUES (?,?,?,?,?,?,?,?,?)');
  priced.forEach((p) => insLine.run(oid, p.it.id, p.it.name, p.qty, p.it.price, p.it.cost, 'new', p.it.station, now()));
  const o = recalc(oid);
  countLimit('order', req);
  audit(null, 'public_order', 'order', oid, 'طلب من الموقع ' + no);
  res.status(201).json({ ok: true, no, id: oid, total: o.total, eta: zone ? zone.eta : 20, track: '/track/' + no });
});

r.post('/api/pub/reserve', checkLimit('reserve'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const phone = String(b.phone || '').replace(/\s/g, '');
  const guests = Number(b.guests || 0);
  const at = String(b.at || '');
  if (name.length < 2) return res.status(400).json({ error: 'اكتب الاسم' });
  if (!/^01\d{9}$/.test(phone)) return res.status(400).json({ error: 'رقم الموبايل غير صحيح' });
  if (!(guests >= 1 && guests <= 30)) return res.status(400).json({ error: 'عدد الأفراد من ١ لـ ٣٠' });
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return res.status(400).json({ error: 'اختار وقت صحيح' });
  if (new Date(at).getTime() < Date.now()) return res.status(400).json({ error: 'الوقت لازم يكون في المستقبل' });
  const info = db.prepare('INSERT INTO reservations (name,phone,guests,at,status,note) VALUES (?,?,?,?,?,?)')
    .run(name, phone, guests, at, 'booked', String(b.note || 'حجز من الموقع'));
  countLimit('reserve', req);
  res.status(201).json({ ok: true, id: info.lastInsertRowid, at });
});

module.exports = r;
