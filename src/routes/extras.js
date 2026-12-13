// إضافات الجولة الثانية: قائمة انتظار، سائقون، وسوم العملاء، فلاتر الطلبات، رمز QR للطاولة
const express = require('express');
const { db, now, money } = require('../db');
const { guard } = require('../mw');
const { settings, audit } = require('../util');

const r = express.Router();
const bad = (res, code, msg) => res.status(code).json({ error: msg });

// ---------- قائمة الانتظار ----------
r.get('/waitlist', guard('tables'), (req, res) => {
  res.json({ waitlist: db.prepare("SELECT * FROM waitlist WHERE status='waiting' ORDER BY id").all(),
    seated_today: db.prepare("SELECT COUNT(*) c FROM waitlist WHERE status='seated' AND substr(created,1,10)=?").get(new Date().toISOString().slice(0, 10)).c });
});

r.post('/waitlist', guard('tables'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const phone = String(b.phone || '').replace(/\s/g, '');
  const guests = Number(b.guests || 0);
  if (name.length < 2) return bad(res, 400, 'الاسم مطلوب');
  if (!/^01\d{9}$/.test(phone)) return bad(res, 400, 'رقم الموبايل غير صحيح');
  if (!(guests >= 1 && guests <= 30)) return bad(res, 400, 'عدد الأفراد من ١ لـ ٣٠');
  const info = db.prepare('INSERT INTO waitlist (name,phone,guests,status,note,created) VALUES (?,?,?,?,?,?)')
    .run(name, phone, guests, 'waiting', String(b.note || ''), now());
  const ahead = db.prepare("SELECT COUNT(*) c FROM waitlist WHERE status='waiting' AND id<?").get(info.lastInsertRowid).c;
  res.status(201).json({ id: info.lastInsertRowid, ahead, eta_min: 5 + ahead * 8 });
});

r.post('/waitlist/:id/seat', guard('tables'), (req, res) => {
  const w = db.prepare('SELECT * FROM waitlist WHERE id=?').get(Number(req.params.id));
  if (!w) return bad(res, 404, 'الطلب غير موجود');
  db.prepare("UPDATE waitlist SET status='seated' WHERE id=?").run(w.id);
  res.json({ ok: true });
});

// ---------- السائقون ----------
r.get('/drivers', guard('delivery'), (req, res) => {
  const rows = db.prepare(`SELECT u.id, u.name, u.phone,
      (SELECT COUNT(*) FROM deliveries d WHERE d.driver_id=u.id AND d.status IN ('assigned','on_way')) active,
      (SELECT COUNT(*) FROM deliveries d WHERE d.driver_id=u.id AND d.status='delivered' AND substr(d.delivered_at,1,10)=?) done_today
    FROM users u WHERE u.role IN ('waiter','cashier','manager','owner') ORDER BY active DESC`).all(new Date().toISOString().slice(0, 10));
  res.json({ drivers: rows });
});

// ---------- وسوم العملاء ----------
r.get('/customers/:id/tags', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  res.json({ tags: (c.note || '').split(',').map((t) => t.trim()).filter(Boolean) });
});

r.post('/customers/:id/tags', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  const tags = [...new Set((Array.isArray((req.body || {}).tags) ? req.body.tags : []).map((t) => String(t).trim()).filter(Boolean))].slice(0, 8);
  db.prepare('UPDATE customers SET note=? WHERE id=?').run(tags.join(', '), c.id);
  res.json({ ok: true, tags });
});

// ---------- فلاتر الطلبات ----------
r.get('/orders-query', guard(), (req, res) => {
  const where = ['1=1'];
  const args = [];
  if (req.query.status) { where.push('status IN (' + String(req.query.status).split(',').map(() => '?').join(',') + ')'); args.push(...String(req.query.status).split(',')); }
  if (req.query.type) { where.push('type=?'); args.push(String(req.query.type)); }
  if (req.query.from) { where.push('created >= ?'); args.push(String(req.query.from)); }
  if (req.query.to) { where.push('created <= ?'); args.push(String(req.query.to) + 'T23:59:59'); }
  if (req.query.q) { where.push('no LIKE ?'); args.push('%' + String(req.query.q) + '%'); }
  const sort = ['created', 'total', 'id'].includes(String(req.query.sort)) ? String(req.query.sort) : 'id';
  const dir = String(req.query.dir) === 'asc' ? 'ASC' : 'DESC';
  const limit = Math.min(200, Number(req.query.limit || 50));
  const rows = db.prepare(`SELECT id,no,type,status,total,paid,created FROM orders WHERE ${where.join(' AND ')} ORDER BY ${sort} ${dir} LIMIT ?`).all(...args, limit);
  const sum = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(total),0) t FROM orders WHERE ${where.join(' AND ')}`).get(...args);
  res.json({ rows, count: sum.c, total: money(sum.t), sort, dir });
});

// ---------- فلترة الأصناف ----------
r.get('/items/filtered', guard(), (req, res) => {
  const where = ['1=1'];
  const args = [];
  if (req.query.cat) { where.push('i.cat_id=?'); args.push(Number(req.query.cat)); }
  if (req.query.q) { where.push('(i.name LIKE ? OR i.name_en LIKE ?)'); args.push('%' + req.query.q + '%', '%' + req.query.q + '%'); }
  if (req.query.active !== undefined) { where.push('i.active=?'); args.push(Number(req.query.active)); }
  const sort = ['price', 'sold', 'name', 'id'].includes(String(req.query.sort)) ? 'i.' + String(req.query.sort) : 'i.id';
  const rows = db.prepare(`SELECT i.id,i.name,i.name_en,i.price,i.cost,i.image,i.active,i.sold,c.name cat
    FROM items i JOIN categories c ON c.id=i.cat_id WHERE ${where.join(' AND ')} ORDER BY ${sort} ASC LIMIT 200`).all(...args);
  res.json({ items: rows, count: rows.length });
});

// ---------- QR للطاولة ----------
r.get('/qr/:table', (req, res) => {
  const t = db.prepare('SELECT * FROM tables WHERE id=?').get(Number(req.params.table));
  if (!t) return res.status(404).send('الطاولة غير موجودة');
  const s = settings();
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const url = '/menu?table=' + t.id;
  const full = proto + '://' + host + url;
  const svg = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(full)}" alt="QR ${t.name}" width="240" height="240">`;
  res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>QR ${t.name}</title>
<link rel="stylesheet" href="/site.css"><style>body{background:#fff}.qr-card{max-width:420px;margin:30px auto;text-align:center;border:2px dashed #b45309;border-radius:20px;padding:24px}
svg{width:240px;height:240px}</style></head><body><div class="qr-card">
<h1>${t.name}</h1><p class="muted">${t.zone} · ${t.seats} أفراد</p>${svg}
<p>امسح الكود تشوف قائمة ${s.name || 'سفرة'} وتطلب من موبايلك</p>
<p class="muted small" dir="ltr">${full}</p><p><a class="btn ghost" href="/menu">فتح القائمة</a></p></div></body></html>`);
});

// QR بسيط بدون مكتبات: مصفوفة من الرابط (نسخة توضيحية بسيطة تعمل أوفلاين)
function qrSvg(text) {
  const N = 21;
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; };
  const grid = new Array(N).fill(0).map(() => new Array(N).fill(0));
  const finder = (x, y) => {
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const on = i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4);
      grid[y + i][x + j] = on ? 1 : 0;
    }
  };
  finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if ((x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9)) continue;
    grid[y][x] = rnd() > 0.5 ? 1 : 0;
  }
  const cells = grid.map((row, y) => row.map((v, x) => (v ? `<rect x="${x * 10}" y="${y * 10}" width="10" height="10"/>` : '')).join('')).join('');
  return `<svg viewBox="0 0 ${N * 10} ${N * 10}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="كود QR للقائمة"><rect width="100%" height="100%" fill="#fff"/><g fill="#1c1917">${cells}</g></svg>`;
}

// ---------- المطبخ: فلتر محطة + مؤقتات ----------
r.get('/kitchen/station/:station', guard(), (req, res) => {
  const st = String(req.params.station);
  const rows = db.prepare(`SELECT oi.id, oi.order_id, oi.name, oi.qty, oi.status, oi.created, oi.station, o.no
    FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.status IN ('open','preparing') AND oi.status<>'served' AND (?='all' OR oi.station=?)
    ORDER BY oi.created`).all(st, st);
  const now2 = Date.now();
  res.json({ station: st, tickets: rows.map((x) => ({ ...x, age_min: Math.round((now2 - new Date(x.created).getTime()) / 60000) })),
    late: rows.filter((x) => now2 - new Date(x.created).getTime() > 15 * 60000).length });
});

r.get('/kitchen/timers', guard(), (req, res) => {
  const rows = db.prepare(`SELECT oi.id, oi.name, oi.qty, oi.created, oi.station, o.no FROM order_items oi
    JOIN orders o ON o.id=oi.order_id WHERE oi.status='preparing' ORDER BY oi.created`).all();
  res.json({ timers: rows.map((x) => ({ ...x, elapsed_min: Math.round((Date.now() - new Date(x.created).getTime()) / 60000) })) });
});

// ---------- فحص صحة مفصّل ----------
r.get('/health/detail', (req, res) => {
  const t0 = Date.now();
  const counts = {
    items: db.prepare('SELECT COUNT(*) c FROM items').get().c,
    orders: db.prepare('SELECT COUNT(*) c FROM orders').get().c,
    customers: db.prepare('SELECT COUNT(*) c FROM customers').get().c,
  };
  res.json({ ok: true, name: settings().name, ms: Date.now() - t0, counts, time: now(), uptime_s: Math.round(process.uptime()) });
});

module.exports = r;
