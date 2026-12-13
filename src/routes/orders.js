// الطلبات ونقطة البيع وشاشة المطبخ والتوصيل والفواتير
const express = require('express');
const { db, now, money } = require('../db');
const { audit, nextNo, recalc, deductStock, settings, arNum } = require('../util');
const { guard } = require('../mw');

const r = express.Router();
// شيل الإيموجي من نصوص الطباعة (مش بيترسم على الطابعات الحرارية وبيطلع مربع فاضي)
const printClean = (t) => String(t == null ? '' : t)
  .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
  .replace(/\s{2,}/g, ' ').trim();
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);

function orderFull(id) {
  const o = one(`SELECT o.*, t.name table_name, c.name customer_name, c.phone customer_phone, u.name staff_name, z.name zone_name
    FROM orders o LEFT JOIN tables t ON t.id=o.table_id LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN users u ON u.id=o.staff_id LEFT JOIN zones z ON z.id=o.zone_id WHERE o.id=?`, id);
  if (!o) return null;
  o.items = all('SELECT * FROM order_items WHERE order_id=? ORDER BY id', id);
  o.payments = all('SELECT * FROM payments WHERE order_id=? ORDER BY id', id);
  o.items.forEach((it) => { it.mods = JSON.parse(it.mods || '[]'); });
  return o;
}

// ---------- قائمة الطلبات ----------
r.get('/orders', guard(), (req, res) => {
  const { status, type, q, from, to, staff, limit } = req.query;
  let sql = `SELECT o.*, t.name table_name, c.name customer_name, u.name staff_name FROM orders o
    LEFT JOIN tables t ON t.id=o.table_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.staff_id WHERE 1=1`;
  const args = [];
  if (status) { sql += ' AND o.status IN (' + String(status).split(',').map(() => '?').join(',') + ')'; args.push(...String(status).split(',')); }
  if (type) { sql += ' AND o.type=?'; args.push(type); }
  if (staff) { sql += ' AND o.staff_id=?'; args.push(staff); }
  if (q) { sql += ' AND (o.no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)'; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (from) { sql += ' AND o.created >= ?'; args.push(from); }
  if (to) { sql += ' AND o.created <= ?'; args.push(to); }
  sql += ' ORDER BY o.id DESC LIMIT ' + Math.min(Number(limit || 100), 500);
  const rows = db.prepare(sql).all(...args);
  res.json({ orders: rows, count: rows.length });
});

// ---------- إنشاء طلب ----------
r.post('/orders', guard('orders'), (req, res) => {
  const b = req.body || {};
  const type = ['dine_in', 'takeaway', 'delivery'].includes(b.type) ? b.type : 'dine_in';
  if (type === 'dine_in' && !b.table_id) return res.status(400).json({ error: 'اختر الطاولة أولًا' });
  if (b.table_id && one("SELECT id FROM orders WHERE table_id=? AND status='open'", b.table_id)) {
    return res.status(409).json({ error: 'هذه الطاولة عليها طلب مفتوح بالفعل' });
  }
  const shift = one('SELECT id FROM shifts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1');
  const zone = b.zone_id ? one('SELECT * FROM zones WHERE id=?', b.zone_id) : null;
  if (type === 'delivery' && !zone) return res.status(400).json({ error: 'اختر منطقة التوصيل' });
  const info = db.prepare(`INSERT INTO orders (no,type,table_id,customer_id,staff_id,shift_id,status,guests,note,address,zone_id,created)
    VALUES (?,?,?,?,?,?,'open',?,?,?,?,?)`).run(nextNo('SOF', 'orders', 'no'), type, b.table_id || null, b.customer_id || null,
    req.user.id, shift ? shift.id : null, Number(b.guests || 1), b.note || '', b.address || '', zone ? zone.id : null, now());
  if (zone) db.prepare('UPDATE orders SET delivery_fee=? WHERE id=?').run(money(zone.fee), info.lastInsertRowid);
  if (type === 'delivery') {
    const cust = b.customer_id ? one('SELECT * FROM customers WHERE id=?', b.customer_id) : null;
    db.prepare('INSERT INTO deliveries (order_id,zone_id,address,phone,status) VALUES (?,?,?,?,?)')
      .run(info.lastInsertRowid, b.zone_id || null, b.address || (cust ? cust.address : ''), cust ? cust.phone : '', 'new');
  }
  if (b.table_id) db.prepare("UPDATE tables SET status='busy' WHERE id=?").run(b.table_id);
  const order = recalc(info.lastInsertRowid);
  audit(req.user, 'create', 'order', info.lastInsertRowid, order.no);
  res.status(201).json({ order: orderFull(info.lastInsertRowid) });
});

r.get('/orders/:id', guard(), (req, res) => {
  const o = orderFull(req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  res.json({ order: o });
});

// ---------- بنود الطلب ----------
r.post('/orders/:id/items', guard('orders'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  if (o.status === 'closed' || o.status === 'void') return res.status(409).json({ error: 'الطلب مغلق، لا يمكن التعديل' });
  const it = one('SELECT * FROM items WHERE id=?', req.body.item_id);
  if (!it) return res.status(400).json({ error: 'الصنف غير موجود' });
  if (!it.active) return res.status(409).json({ error: 'الصنف غير متاح حاليًا' });
  const qty = Number(req.body.qty || 1);
  if (qty <= 0) return res.status(400).json({ error: 'الكمية يجب أن تكون أكبر من صفر' });
  const mods = Array.isArray(req.body.mods) ? req.body.mods : [];
  const modPrice = mods.reduce((a, m) => a + Number(m.price || 0), 0);
  const exist = db.prepare('SELECT * FROM order_items WHERE order_id=? AND item_id=? AND note=? AND mods=? AND status=?')
    .get(o.id, it.id, req.body.note || '', JSON.stringify(mods), 'new');
  if (exist) db.prepare('UPDATE order_items SET qty=qty+? WHERE id=?').run(qty, exist.id);
  else db.prepare(`INSERT INTO order_items (order_id,item_id,name,qty,price,cost,note,mods,station,created)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(o.id, it.id, it.name, qty, money(it.price + modPrice), it.cost,
    req.body.note || '', JSON.stringify(mods), it.station, now());
  recalc(o.id);
  res.status(201).json({ order: orderFull(o.id) });
});

r.patch('/orders/items/:id', guard('orders'), (req, res) => {
  const line = one('SELECT * FROM order_items WHERE id=?', req.params.id);
  if (!line) return res.status(404).json({ error: 'البند غير موجود' });
  const order = one('SELECT * FROM orders WHERE id=?', line.order_id);
  if (order.status === 'closed') return res.status(409).json({ error: 'الطلب مغلق' });
  const b = req.body || {};
  if (b.qty !== undefined) {
    if (Number(b.qty) <= 0) db.prepare("UPDATE order_items SET status='void' WHERE id=?").run(line.id);
    else db.prepare('UPDATE order_items SET qty=? WHERE id=?').run(Number(b.qty), line.id);
  }
  if (b.note !== undefined) db.prepare('UPDATE order_items SET note=? WHERE id=?').run(b.note, line.id);
  if (b.status) db.prepare('UPDATE order_items SET status=? WHERE id=?').run(b.status, line.id);
  recalc(order.id);
  res.json({ order: orderFull(order.id) });
});

r.delete('/orders/items/:id', guard('orders'), (req, res) => {
  const line = one('SELECT * FROM order_items WHERE id=?', req.params.id);
  if (!line) return res.status(404).json({ error: 'البند غير موجود' });
  db.prepare("UPDATE order_items SET status='void' WHERE id=?").run(line.id);
  recalc(line.order_id);
  res.json({ order: orderFull(line.order_id) });
});

// ---------- إرسال للمطبخ ----------
r.post('/orders/:id/send', guard('orders'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const n = db.prepare("UPDATE order_items SET status='preparing' WHERE order_id=? AND status='new'").run(o.id).changes;
  if (!n) return res.status(409).json({ error: 'لا توجد بنود جديدة للإرسال' });
  db.prepare("UPDATE orders SET status='preparing' WHERE id=?").run(o.id);
  audit(req.user, 'send-kitchen', 'order', o.id, String(n));
  res.json({ ok: true, sent: n });
});

// ---------- خصم وإكرامية ----------
r.post('/orders/:id/discount', guard('orders'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const value = Number(req.body.value || 0);
  const type = req.body.type === 'fixed' ? 'fixed' : 'percent';
  if (value < 0) return res.status(400).json({ error: 'الخصم لا يكون سالبًا' });
  if (type === 'percent' && value > 100) return res.status(400).json({ error: 'الخصم لا يتجاوز 100%' });
  db.prepare('UPDATE orders SET discount=?, discount_type=? WHERE id=?').run(value, type, o.id);
  recalc(o.id);
  audit(req.user, 'discount', 'order', o.id, value + ' ' + type);
  res.json({ order: orderFull(o.id) });
});

r.post('/orders/:id/tip', guard('orders'), (req, res) => {
  const tip = Number(req.body.tip || 0);
  if (tip < 0) return res.status(400).json({ error: 'الإكرامية لا تكون سالبة' });
  db.prepare('UPDATE orders SET tip=? WHERE id=?').run(money(tip), req.params.id);
  recalc(req.params.id);
  res.json({ order: orderFull(req.params.id) });
});

// ---------- الدفع ----------
r.post('/orders/:id/pay', guard('pay'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  if (o.status === 'closed') return res.status(409).json({ error: 'الطلب مدفوع ومغلق' });
  // مفيش دفع من غير وردية مفتوحة — وإلا الخزنة مش هتقفل صح
  const openShift = one('SELECT id FROM shifts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1');
  if (!openShift) return res.status(409).json({ error: 'افتح وردية الأول قبل ما تسجل أي دفع' });
  const method = ['cash', 'card', 'wallet'].includes(req.body.method) ? req.body.method : 'cash';
  const amount = money(req.body.amount === undefined ? o.total : req.body.amount);
  if (amount <= 0) return res.status(400).json({ error: 'المبلغ يجب أن يكون أكبر من صفر' });
  db.prepare('INSERT INTO payments (order_id,method,amount,ref,created) VALUES (?,?,?,?,?)')
    .run(o.id, method, amount, req.body.ref || '', now());
  const paid = recalc(o.id).paid;
  db.prepare('UPDATE orders SET pay_method=? WHERE id=?').run(method, o.id);
  if (paid + 0.01 >= o.total) db.prepare("UPDATE orders SET status='paid' WHERE id=?").run(o.id);
  res.json({ order: orderFull(o.id), change: money(Math.max(0, amount - o.total)) });
});

r.post('/orders/:id/close', guard('pay'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  if (o.status === 'closed') return res.status(409).json({ error: 'الطلب مغلق بالفعل' });
  const paid = one('SELECT COALESCE(SUM(amount),0) v FROM payments WHERE order_id=?', o.id).v;
  if (paid + 0.01 < o.total) return res.status(409).json({ error: 'المبلغ المدفوع أقل من الإجمالي', due: money(o.total - paid) });
  db.prepare("UPDATE orders SET status='closed', closed_at=? WHERE id=?").run(now(), o.id);
  if (o.table_id) db.prepare("UPDATE tables SET status='cleaning' WHERE id=?").run(o.table_id);
  db.prepare("UPDATE order_items SET status='served' WHERE order_id=?").run(o.id);
  deductStock(o.id, req.user.id);
  if (o.customer_id) {
    const rate = Number(settings().loyalty_rate || 1);
    const pts = Math.floor(o.total * rate / 10);
    db.prepare('UPDATE customers SET visits=visits+1, spent=spent+?, points=points+? WHERE id=?').run(o.total, pts, o.customer_id);
    db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)').run(o.customer_id, pts, 'earn', o.no, now());
  }
  audit(req.user, 'close', 'order', o.id, o.no);
  res.json({ ok: true, order: orderFull(o.id) });
});

r.post('/orders/:id/void', guard('pay'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  if (o.status === 'closed') return res.status(409).json({ error: 'لا يمكن إلغاء طلب مغلق، استخدم الاسترجاع' });
  db.prepare("UPDATE orders SET status='void' WHERE id=?").run(o.id);
  if (o.table_id) db.prepare("UPDATE tables SET status='free' WHERE id=?").run(o.table_id);
  audit(req.user, 'void', 'order', o.id, req.body.reason || '');
  res.json({ ok: true });
});

r.post('/orders/:id/refund', guard('pay'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const amount = money(req.body.amount || o.total);
  if (amount > o.paid) return res.status(400).json({ error: 'المبلغ أكبر من المدفوع' });
  db.prepare('INSERT INTO payments (order_id,method,amount,ref,created) VALUES (?,?,?,?,?)')
    .run(o.id, 'refund', -amount, req.body.reason || '', now());
  recalc(o.id);
  audit(req.user, 'refund', 'order', o.id, String(amount));
  res.json({ ok: true, refunded: amount });
});

r.post('/orders/:id/split', guard('orders'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const ids = (req.body.item_ids || []).map(Number);
  if (!ids.length) return res.status(400).json({ error: 'حدد البنود المراد فصلها' });
  const info = db.prepare(`INSERT INTO orders (no,type,table_id,customer_id,staff_id,shift_id,status,guests,created)
    VALUES (?,?,?,?,?,?,'open',1,?)`).run(nextNo('SOF', 'orders', 'no'), o.type, o.table_id, o.customer_id, o.staff_id, o.shift_id, now());
  const move = db.prepare('UPDATE order_items SET order_id=? WHERE id=? AND order_id=?');
  ids.forEach((id) => move.run(info.lastInsertRowid, id, o.id));
  recalc(o.id); recalc(info.lastInsertRowid);
  res.json({ ok: true, order: orderFull(info.lastInsertRowid) });
});

r.post('/orders/:id/move', guard('orders'), (req, res) => {
  const o = one('SELECT * FROM orders WHERE id=?', req.params.id);
  if (!o) return res.status(404).json({ error: 'الطلب غير موجود' });
  const t = one('SELECT * FROM tables WHERE id=?', req.body.table_id);
  if (!t) return res.status(400).json({ error: 'الطاولة غير موجودة' });
  if (o.table_id) db.prepare("UPDATE tables SET status='free' WHERE id=?").run(o.table_id);
  db.prepare("UPDATE orders SET table_id=?, type='dine_in' WHERE id=?").run(t.id, o.id);
  db.prepare("UPDATE tables SET status='busy' WHERE id=?").run(t.id);
  recalc(o.id);
  res.json({ order: orderFull(o.id) });
});

// ---------- شاشة المطبخ ----------
r.get('/kitchen', guard(), (req, res) => {
  const orders = all(`SELECT o.id,o.no,o.type,o.created,o.status,t.name table_name FROM orders o LEFT JOIN tables t ON t.id=o.table_id
    WHERE o.status IN ('preparing','open','ready') ORDER BY o.id`);
  const lines = all("SELECT * FROM order_items WHERE status IN ('new','preparing','ready') ORDER BY id");
  const tickets = orders.map((o) => {
    const items = lines.filter((l) => l.order_id === o.id).map((l) => ({ ...l, mods: JSON.parse(l.mods || '[]'), mins: Math.round((Date.now() - new Date(o.created)) / 60000) }));
    return { ...o, items, mins: Math.round((Date.now() - new Date(o.created)) / 60000) };
  }).filter((t) => t.items.length);
  res.json({ tickets });
});

// تذكرة المطبخ — ورق 80mm
r.get('/kitchen/:orderId/ticket', guard(), (req, res) => {
  const o = orderFull(req.params.orderId);
  if (!o) return res.status(404).send('الطلب غير موجود');
  const s = settings();
  const items = o.items.filter((i) => i.status !== 'void');
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تذكرة ${o.no}</title><style>
  @page{size:80mm auto;margin:0}html,body{margin:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:12px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:20px;margin:0;text-align:center;letter-spacing:1px}
  .c{text-align:center}.sm{font-size:10.5px}.hr{border-top:1px dashed #000;margin:5px 0}
  table{width:100%;border-collapse:collapse}td{padding:2px 0;vertical-align:top}
  td.q{width:14mm;font-weight:800;font-size:15px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}}</style></head><body>
  <div class="c sm">${printClean(s.name)}</div>
  <h1>${o.no}</h1>
  <div class="c">${o.type === 'dine_in' ? 'صالة' + (o.table_name ? ' · ' + o.table_name : '') : (o.type === 'delivery' ? 'توصيل' : 'تيك أواي')}</div>
  <div class="c sm">${new Date(o.created).toLocaleTimeString('ar-EG')}</div>
  <div class="hr"></div>
  <table>${items.map((i) => `<tr><td class="q">${arNum(i.qty, 0)}×</td><td><b>${i.name}</b>${i.mods && i.mods.length ? '<div class="sm">+ ' + i.mods.map((m) => m.name).join(' · ') + '</div>' : ''}</td></tr>`).join('')}</table>
  <div class="hr"></div>
  <div class="c sm">${arNum(items.length, 0)} صنف · تذكرة مطبخ</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

r.post('/kitchen/:orderId/item/:itemId', guard('kitchen'), (req, res) => {
  const st = String(req.body.status || 'ready');
  if (!['new', 'preparing', 'ready', 'served'].includes(st)) return res.status(400).json({ error: 'حالة غير معروفة' });
  db.prepare('UPDATE order_items SET status=? WHERE id=? AND order_id=?').run(st, req.params.itemId, req.params.orderId);
  res.json({ ok: true });
});

r.post('/kitchen/:orderId/bump', guard('kitchen'), (req, res) => {
  db.prepare("UPDATE order_items SET status='ready' WHERE order_id=? AND status IN ('new','preparing')").run(req.params.orderId);
  db.prepare("UPDATE orders SET status='ready' WHERE id=?").run(req.params.orderId);
  res.json({ ok: true });
});

// ---------- التوصيل ----------
r.get('/deliveries', guard('delivery'), (req, res) => {
  const rows = all(`SELECT d.*, o.no, o.total, o.created, c.name customer FROM deliveries d JOIN orders o ON o.id=d.order_id
    LEFT JOIN customers c ON c.id=o.customer_id WHERE o.status NOT IN ('closed','void') ORDER BY d.id DESC`);
  res.json({ deliveries: rows, drivers: all("SELECT id,name FROM users WHERE role IN ('waiter','cashier') AND active=1") });
});

r.post('/deliveries/:id/status', guard('delivery'), (req, res) => {
  const st = String(req.body.status || '');
  if (!['new', 'assigned', 'on_way', 'delivered', 'cancelled'].includes(st)) return res.status(400).json({ error: 'حالة غير معروفة' });
  const d = one('SELECT * FROM deliveries WHERE id=?', req.params.id);
  if (!d) return res.status(404).json({ error: 'التوصيل غير موجود' });
  db.prepare('UPDATE deliveries SET status=?, driver_id=?, dispatched_at=?, delivered_at=? WHERE id=?').run(st,
    req.body.driver_id ? Number(req.body.driver_id) : d.driver_id,
    st === 'on_way' ? now() : d.dispatched_at, st === 'delivered' ? now() : d.delivered_at, d.id);
  res.json({ ok: true });
});

r.get('/stats/today', guard('orders'), (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  const sales = one("SELECT COALESCE(SUM(total),0) v, COUNT(*) n FROM orders WHERE status='closed' AND created LIKE ?", day + '%');
  const open = one("SELECT COUNT(*) n FROM orders WHERE status IN ('open','preparing','ready','paid')");
  const tables = one("SELECT COUNT(*) total, SUM(CASE WHEN status='busy' THEN 1 ELSE 0 END) busy FROM tables");
  const top = all(`SELECT oi.name, SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.created LIKE ? GROUP BY oi.name ORDER BY qty DESC LIMIT 5`, day + '%');
  const low = all('SELECT name, stock, min_stock, unit FROM ingredients WHERE stock <= min_stock ORDER BY stock');
  const hour = all(`SELECT substr(created,12,2) h, COUNT(*) n, ROUND(SUM(total)) v FROM orders WHERE created LIKE ?
    GROUP BY h ORDER BY h`, day + '%');
  res.json({ day, sales: sales.v, orders: sales.n, avg: sales.n ? Math.round(sales.v / sales.n) : 0,
    open_orders: open.n, tables, top, low_stock: low, hourly: hour });
});

// ---------- الفاتورة والإيصال ----------
function totalsRows(o, s) {
  return `<tr><td>الإجمالي قبل الخصم</td><td>${arNum(o.subtotal)}</td></tr>
  ${o.discount_amount ? `<tr><td>الخصم</td><td>-${arNum(o.discount_amount)}</td></tr>` : ''}
  ${o.service ? `<tr><td>خدمة ${arNum(s.service, 0)}٪</td><td>${arNum(o.service)}</td></tr>` : ''}
  <tr><td>ضريبة ${arNum(s.tax, 0)}٪</td><td>${arNum(o.tax)}</td></tr>
  ${o.delivery_fee ? `<tr><td>توصيل</td><td>${arNum(o.delivery_fee)}</td></tr>` : ''}
  ${o.tip ? `<tr><td>إكرامية</td><td>${arNum(o.tip)}</td></tr>` : ''}
  <tr class="grand"><td>الإجمالي</td><td>${arNum(o.total)} ${s.currency}</td></tr>`;
}

// إيصال تجريبي للطباعة من الإعدادات — مش طلب حقيقي، ومكتوب عليه كده
r.get('/orders/sample/receipt', guard('settings'), (req, res) => {
  const s = settings();
  const cur = s.currency || 'ج.م';
  const line = '<div class="hr"></div>';
  const demo = [['شوربة عدس', 1, 45], ['مشوي كفتة', 2, 220], ['عصير برتقال', 2, 35]];
  const sub = demo.reduce((a, [n, q, p2]) => a + q * p2, 0);
  const svc = Math.round(sub * Number(s.service || 0)) / 100;
  const tax = Math.round((sub + svc) * Number(s.tax || 0)) / 100;
  const total = sub + svc + tax;
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>إيصال تجريبي</title><style>
  @page{size:80mm auto;margin:0}
  html,body{margin:0;padding:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:15px;margin:0 0 2px;text-align:center}
  .c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}
  table{width:100%;border-collapse:collapse}td{padding:1.5px 0}
  td.q{width:9mm;text-align:center}td.p{width:20mm;text-align:left;white-space:nowrap}
  .grand td{border-top:1px solid #000;font-weight:800;font-size:13px;padding-top:4px}
  .badge{display:inline-block;border:1px solid #000;border-radius:4px;padding:1px 6px;font-weight:800;margin-bottom:4px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}body{width:72mm}}
  </style></head><body>
  <div class="c"><span class="badge">نموذج تجريبي</span></div>
  <h1>${printClean(s.name)}</h1>
  <div class="c sm">${printClean(s.address)}${s.phone ? '<br>ت ' + s.phone : ''}${s.vat_no ? '<br>الرقم الضريبي ' + s.vat_no : ''}</div>
  ${line}
  <div class="c" style="font-weight:800">إيصال تجريبي</div>
  <div class="c sm">${new Date().toLocaleString('ar-EG')}</div>
  ${line}
  <table>${demo.map(([n, q, p2]) => `<tr><td>${n}</td><td class="q">${arNum(q, 0)}×</td><td class="p">${arNum(q * p2)}</td></tr>`).join('')}</table>
  ${line}
  <table>
    <tr><td>الإجمالي قبل الخدمة</td><td>${arNum(sub)}</td></tr>
    <tr><td>خدمة ${arNum(s.service, 0)}٪</td><td>${arNum(svc)}</td></tr>
    <tr><td>ضريبة ${arNum(s.tax, 0)}٪</td><td>${arNum(tax)}</td></tr>
    <tr class="grand"><td>الإجمالي</td><td>${arNum(total)} ${cur}</td></tr>
  </table>
  ${line}
  <div class="c sm">ده إيصال تجريبي للتأكد إن الطابعة مضبوطة.<br>مش طلب حقيقي ومفيش عميل.</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

r.get('/orders/:id/receipt', guard(), (req, res) => {
  const o = orderFull(req.params.id);
  if (!o) return res.status(404).send('الطلب غير موجود');
  const s = settings();
  const cur = s.currency || 'ج.م';
  const line = '<div class="hr"></div>';
  const pay = o.payments && o.payments.length ? o.payments.map((p) => `${({ cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة' })[p.method] || p.method} ${arNum(p.amount)}`).join(' · ') : '';
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>إيصال ${o.no}</title><style>
  @page{size:80mm auto;margin:0}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif;-webkit-print-color-adjust:exact}
  h1{font-size:15px;margin:0 0 2px;text-align:center;letter-spacing:0}
  .c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}
  .row{display:flex;justify-content:space-between;gap:6px}
  .no{font-size:14px;font-weight:800;text-align:center;margin:4px 0}
  table{width:100%;border-collapse:collapse;font-size:11.5px}
  td{padding:1.5px 0;vertical-align:top}
  td.q{width:9mm;text-align:center}
  td.p{width:20mm;text-align:left;white-space:nowrap}
  .grand td{border-top:1px solid #000;font-weight:800;font-size:13px;padding-top:4px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}body{width:72mm}}
  </style></head><body>
  <h1>${printClean(s.name)}</h1>
  <div class="c sm">${printClean(s.address)}${s.phone ? '<br>ت ' + s.phone : ''}${s.vat_no ? '<br>الرقم الضريبي ' + s.vat_no : ''}</div>
  ${line}
  <div class="no">${o.no}</div>
  <div class="c sm">${new Date(o.created).toLocaleString('ar-EG')}<br>
  ${o.type === 'dine_in' ? 'صالة' + (o.table_name ? ' · ' + o.table_name : '') : (o.type === 'delivery' ? 'توصيل' + (o.zone_name ? ' · ' + o.zone_name : '') : 'تيك أواي')}</div>
  ${o.staff_name ? '<div class="c sm">الكاشير: ' + o.staff_name + '</div>' : ''}
  ${line}
  <table>
  ${o.items.filter((i) => i.status !== 'void').map((i) => `<tr><td>${i.name}${i.mods && i.mods.length ? '<div class="sm">+ ' + i.mods.map((m) => m.name).join(' · ') + '</div>' : ''}</td>
    <td class="q">${arNum(i.qty, 0)}×</td><td class="p">${arNum(i.price * i.qty)}</td></tr>`).join('')}
  </table>
  ${line}
  <table>${totalsRows(o, s)}</table>
  ${pay ? line + `<div class="row sm"><span>الدفع</span><span>${pay}</span></div>` : ''}
  ${line}
  <div class="c"><img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent('SOFRA|' + o.no + '|' + o.total)}" alt="QR" width="110" height="110"></div>
  <div class="c sm">تابع طلبك على<br><b dir="ltr" style="display:inline-block">${(req.headers['x-forwarded-host'] || req.headers.host || '') + '/track/' + o.no}</b></div>
  ${s.footer ? '<div class="c sm" style="margin-top:4px">' + printClean(s.footer) + '</div>' : ''}
  ${s.footer ? '' : '<div class="c sm" style="margin-top:6px">شكرًا لزيارتكم</div>'}
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

r.get('/orders/:id/invoice', guard(), (req, res) => {
  const o = orderFull(req.params.id);
  if (!o) return res.status(404).send('الطلب غير موجود');
  const s = settings();
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>فاتورة ${o.no}</title><style>
  body{font-family:'Cairo',system-ui,sans-serif;max-width:760px;margin:24px auto;color:#111;padding:0 16px}
  header{display:flex;justify-content:space-between;border-bottom:3px solid #b45309;padding-bottom:12px}
  h1{margin:0;font-size:22px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:14px}
  th{background:#fef3c7;text-align:right;padding:8px}td{padding:8px;border-bottom:1px solid #eee}
  .tot{width:320px;margin-right:auto;margin-top:16px}.tot td{padding:6px}
  .tot .grand{font-weight:700;background:#fef3c7}@media print{button{display:none}}</style></head><body>
  <header><div><h1>${s.logo} ${s.name} — فاتورة ضريبية</h1><div>${s.address} · ${s.phone}</div>
  <div>الرقم الضريبي: ${s.vat_no}</div></div><div style="text-align:left"><strong>${o.no}</strong><br>
  ${new Date(o.created).toLocaleDateString('ar-EG')}<br>${o.type === 'dine_in' ? 'طاولة ' + (o.table_name || '') : o.type}</div></header>
  <p>العميل: ${o.customer_name || 'عميل نقدي'} ${o.customer_phone ? '· ' + o.customer_phone : ''}</p>
  <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>
  ${o.items.filter((i) => i.status !== 'void').map((i) => `<tr><td>${i.name}${i.mods.length ? ' (' + i.mods.map((m) => m.name).join(', ') + ')' : ''}</td>
  <td>${arNum(i.qty, 0)}</td><td>${arNum(i.price)}</td><td>${arNum(i.price * i.qty)}</td></tr>`).join('')}
  </tbody></table>
  <table class="tot">${totalsRows(o, s)}</table>
  <p style="margin-top:24px;color:#666">${s.footer}</p>
  <button onclick="window.print()">طباعة</button></body></html>`);
});

module.exports = r;
