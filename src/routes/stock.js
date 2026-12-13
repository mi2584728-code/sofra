// المخزون والوصفات والموردون والمشتريات والهالك والمصروفات والخزنة
const express = require('express');
const { db, now, money } = require('../db');
const { audit, nextNo, settings, arNum, arDay } = require('../util');
const { guard } = require('../mw');

const r = express.Router();
const one = (sql, ...a) => db.prepare(sql).get(...a);
// مصروفات الوردية: المرتبط بيها + القديم اللي مالوش وردية بيتحسب على أول وردية في اليوم
function shiftExpenses(shift) {
  if (!shift) return 0;
  const first = db.prepare('SELECT id FROM shifts WHERE substr(opened_at,1,10)=substr(?,1,10) ORDER BY id LIMIT 1').get(shift.opened_at);
  const v = db.prepare('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE shift_id=? OR (shift_id IS NULL AND ?=?)')
    .get(shift.id, first ? first.id : -1, shift.id).v;
  return money(v);
}
function openShift() {
  return db.prepare('SELECT * FROM shifts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1').get();
}

const all = (sql, ...a) => db.prepare(sql).all(...a);

// ---------- المكوّنات ----------
r.get('/ingredients', guard('stock'), (req, res) => {
  const q = req.query.q;
  const rows = q
    ? all('SELECT i.*, s.name supplier FROM ingredients i LEFT JOIN suppliers s ON s.id=i.supplier_id WHERE i.name LIKE ? ORDER BY i.id', `%${q}%`)
    : all('SELECT i.*, s.name supplier FROM ingredients i LEFT JOIN suppliers s ON s.id=i.supplier_id ORDER BY i.id');
  rows.forEach((i) => { i.low = i.stock <= i.min_stock; i.value = money(i.stock * i.cost); });
  res.json({ ingredients: rows, total_value: money(rows.reduce((a, i) => a + i.value, 0)) });
});

r.get('/ingredients/low', guard('stock'), (req, res) => {
  res.json({ rows: all('SELECT * FROM ingredients WHERE stock <= min_stock ORDER BY (stock - min_stock)') });
});

r.post('/ingredients', guard('stock'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'اسم المكوّن مطلوب' });
  const info = db.prepare('INSERT INTO ingredients (name,unit,stock,min_stock,cost,supplier_id) VALUES (?,?,?,?,?,?)')
    .run(b.name, b.unit || 'كجم', Number(b.stock || 0), Number(b.min_stock || 0), money(b.cost || 0), b.supplier_id || null);
  audit(req.user, 'create', 'ingredient', info.lastInsertRowid, b.name);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/ingredients/:id', guard('stock'), (req, res) => {
  const g = one('SELECT * FROM ingredients WHERE id=?', req.params.id);
  if (!g) return res.status(404).json({ error: 'المكوّن غير موجود' });
  const b = req.body || {};
  db.prepare('UPDATE ingredients SET name=?, unit=?, min_stock=?, cost=?, supplier_id=? WHERE id=?')
    .run(b.name || g.name, b.unit || g.unit, Number(b.min_stock ?? g.min_stock), money(b.cost ?? g.cost), b.supplier_id ?? g.supplier_id, g.id);
  res.json({ ok: true });
});

r.post('/ingredients/:id/adjust', guard('stock'), (req, res) => {
  const g = one('SELECT * FROM ingredients WHERE id=?', req.params.id);
  if (!g) return res.status(404).json({ error: 'المكوّن غير موجود' });
  const qty = Number(req.body.qty || 0);
  if (!qty) return res.status(400).json({ error: 'حدد الكمية' });
  if (g.stock + qty < 0) return res.status(400).json({ error: 'الرصيد لا يكفي' });
  db.prepare('UPDATE ingredients SET stock=stock+? WHERE id=?').run(qty, g.id);
  db.prepare('INSERT INTO stock_moves (ingredient_id,qty,kind,ref,user_id,created) VALUES (?,?,?,?,?,?)')
    .run(g.id, qty, req.body.kind || 'adjust', req.body.reason || '', req.user.id, now());
  audit(req.user, 'adjust', 'ingredient', g.id, qty + ' ' + g.unit);
  res.json({ ok: true, stock: g.stock + qty });
});

r.delete('/ingredients/:id', guard('stock'), (req, res) => {
  db.prepare('DELETE FROM recipes WHERE ingredient_id=?').run(req.params.id);
  db.prepare('DELETE FROM ingredients WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

r.get('/stock/moves', guard('stock'), (req, res) => {
  res.json({ rows: all(`SELECT m.*, i.name, i.unit FROM stock_moves m JOIN ingredients i ON i.id=m.ingredient_id ORDER BY m.id DESC LIMIT 100`) });
});

// ---------- الوصفات ----------
r.get('/recipes/:itemId', guard('stock'), (req, res) => {
  const item = one('SELECT id,name,price,cost FROM items WHERE id=?', req.params.itemId);
  if (!item) return res.status(404).json({ error: 'الصنف غير موجود' });
  const rows = all(`SELECT r.*, i.name, i.unit, i.cost unit_cost FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.item_id=?`, item.id);
  const cost = money(rows.reduce((a, x) => a + x.qty * x.unit_cost, 0));
  res.json({ item, rows, cost, margin: item.price ? Math.round((item.price - cost) / item.price * 100) : 0 });
});

r.put('/recipes/:itemId', guard('stock'), (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  db.prepare('DELETE FROM recipes WHERE item_id=?').run(req.params.itemId);
  rows.forEach((x) => {
    if (x.ingredient_id && Number(x.qty) > 0) {
      db.prepare('INSERT INTO recipes (item_id,ingredient_id,qty) VALUES (?,?,?)').run(Number(req.params.itemId), Number(x.ingredient_id), Number(x.qty));
    }
  });
  const cost = one('SELECT COALESCE(SUM(r.qty*i.cost),0) v FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.item_id=?', req.params.itemId).v;
  db.prepare('UPDATE items SET cost=? WHERE id=?').run(money(cost), req.params.itemId);
  res.json({ ok: true, cost: money(cost) });
});

// ---------- الموردون ----------
r.get('/suppliers', guard('suppliers'), (req, res) => {
  const rows = all(`SELECT s.*, (SELECT COUNT(*) FROM ingredients i WHERE i.supplier_id=s.id) items,
    (SELECT COALESCE(SUM(total),0) FROM purchases p WHERE p.supplier_id=s.id) spent FROM suppliers s ORDER BY s.id`);
  res.json({ suppliers: rows });
});

r.post('/suppliers', guard('suppliers'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'اسم المورد مطلوب' });
  const info = db.prepare('INSERT INTO suppliers (name,phone,address,note) VALUES (?,?,?,?)')
    .run(b.name, b.phone || '', b.address || '', b.note || '');
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/suppliers/:id', guard('suppliers'), (req, res) => {
  const s = one('SELECT * FROM suppliers WHERE id=?', req.params.id);
  if (!s) return res.status(404).json({ error: 'المورد غير موجود' });
  const b = req.body || {};
  db.prepare('UPDATE suppliers SET name=?, phone=?, address=?, note=? WHERE id=?')
    .run(b.name || s.name, b.phone ?? s.phone, b.address ?? s.address, b.note ?? s.note, s.id);
  res.json({ ok: true });
});

r.delete('/suppliers/:id', guard('suppliers'), (req, res) => {
  db.prepare('DELETE FROM suppliers WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- المشتريات ----------
r.get('/purchases', guard('purchases'), (req, res) => {
  const rows = all(`SELECT p.*, s.name supplier, (SELECT COUNT(*) FROM purchase_items x WHERE x.purchase_id=p.id) lines
    FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC LIMIT 100`);
  res.json({ purchases: rows });
});

r.get('/purchases/:id', guard('purchases'), (req, res) => {
  const p = one('SELECT p.*, s.name supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?', req.params.id);
  if (!p) return res.status(404).json({ error: 'أمر الشراء غير موجود' });
  p.lines = all('SELECT pi.*, i.name, i.unit FROM purchase_items pi JOIN ingredients i ON i.id=pi.ingredient_id WHERE pi.purchase_id=?', p.id);
  res.json({ purchase: p });
});

r.post('/purchases', guard('purchases'), (req, res) => {
  const b = req.body || {};
  if (!b.supplier_id || !Array.isArray(b.lines) || !b.lines.length) return res.status(400).json({ error: 'المورد والبنود مطلوبة' });
  const total = money(b.lines.reduce((a, l) => a + Number(l.qty || 0) * Number(l.cost || 0), 0));
  const info = db.prepare('INSERT INTO purchases (no,supplier_id,day,total,status,note) VALUES (?,?,?,?,?,?)')
    .run(nextNo('PUR', 'purchases', 'no'), Number(b.supplier_id), b.day || new Date().toISOString().slice(0, 10), total, 'pending', b.note || '');
  b.lines.forEach((l) => db.prepare('INSERT INTO purchase_items (purchase_id,ingredient_id,qty,cost) VALUES (?,?,?,?)')
    .run(info.lastInsertRowid, Number(l.ingredient_id), Number(l.qty), money(l.cost)));
  audit(req.user, 'create', 'purchase', info.lastInsertRowid, String(total));
  res.status(201).json({ id: info.lastInsertRowid, total });
});

r.post('/purchases/:id/receive', guard('purchases'), (req, res) => {
  const p = one('SELECT * FROM purchases WHERE id=?', req.params.id);
  if (!p) return res.status(404).json({ error: 'أمر الشراء غير موجود' });
  if (p.status === 'received') return res.status(409).json({ error: 'تم استلام هذا الأمر بالفعل' });
  const lines = all('SELECT * FROM purchase_items WHERE purchase_id=?', p.id);
  lines.forEach((l) => {
    db.prepare('UPDATE ingredients SET stock=stock+?, cost=? WHERE id=?').run(l.qty, money(l.cost), l.ingredient_id);
    db.prepare('INSERT INTO stock_moves (ingredient_id,qty,kind,ref,user_id,created) VALUES (?,?,?,?,?,?)')
      .run(l.ingredient_id, l.qty, 'purchase', p.no, req.user.id, now());
  });
  db.prepare("UPDATE purchases SET status='received' WHERE id=?").run(p.id);
  audit(req.user, 'receive', 'purchase', p.id, p.no);
  res.json({ ok: true, lines: lines.length });
});

r.post('/purchases/:id/cancel', guard('purchases'), (req, res) => {
  db.prepare("UPDATE purchases SET status='cancelled' WHERE id=? AND status='pending'").run(req.params.id);
  res.json({ ok: true });
});

// ---------- الهالك ----------
r.get('/waste', guard('stock'), (req, res) => {
  res.json({ rows: all(`SELECT w.*, i.name, i.unit, i.cost, u.name user FROM waste w JOIN ingredients i ON i.id=w.ingredient_id
    LEFT JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 100`) });
});

r.post('/waste', guard('stock'), (req, res) => {
  const b = req.body || {};
  const g = one('SELECT * FROM ingredients WHERE id=?', b.ingredient_id);
  if (!g) return res.status(400).json({ error: 'المكوّن غير موجود' });
  const qty = Number(b.qty || 0);
  if (qty <= 0) return res.status(400).json({ error: 'الكمية يجب أن تكون أكبر من صفر' });
  if (qty > g.stock) return res.status(400).json({ error: 'الكمية أكبر من الرصيد المتاح' });
  db.prepare('UPDATE ingredients SET stock=stock-? WHERE id=?').run(qty, g.id);
  const info = db.prepare('INSERT INTO waste (ingredient_id,qty,reason,user_id,created) VALUES (?,?,?,?,?)')
    .run(g.id, qty, b.reason || 'تلف', req.user.id, now());
  db.prepare('INSERT INTO stock_moves (ingredient_id,qty,kind,ref,user_id,created) VALUES (?,?,?,?,?,?)')
    .run(g.id, -qty, 'waste', 'waste:' + info.lastInsertRowid, req.user.id, now());
  res.status(201).json({ id: info.lastInsertRowid, cost: money(qty * g.cost) });
});

// ---------- المصروفات ----------
r.get('/expenses', guard('cash'), (req, res) => {
  const day = req.query.day;
  const rows = day
    ? all('SELECT e.*, u.name user FROM expenses e LEFT JOIN users u ON u.id=e.user_id WHERE e.day=? ORDER BY e.id DESC', day)
    : all('SELECT e.*, u.name user FROM expenses e LEFT JOIN users u ON u.id=e.user_id ORDER BY e.id DESC LIMIT 100');
  res.json({ rows, total: money(rows.reduce((a, x) => a + x.amount, 0)) });
});

r.post('/expenses', guard('cash'), (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.amount) return res.status(400).json({ error: 'البيان والمبلغ مطلوبان' });
  if (Number(b.amount) <= 0) return res.status(400).json({ error: 'المبلغ يجب أن يكون أكبر من صفر' });
  const sh = openShift();
  const info = db.prepare('INSERT INTO expenses (title,amount,category,day,user_id,note,shift_id) VALUES (?,?,?,?,?,?,?)')
    .run(b.title, money(b.amount), b.category || 'تشغيل', b.day || new Date().toISOString().slice(0, 10), req.user.id, b.note || '', sh ? sh.id : null);
  audit(req.user, 'expense', 'expense', info.lastInsertRowid, b.title + ' ' + b.amount);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.delete('/expenses/:id', guard('cash'), (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- الخزنة والتقفيل ----------
r.get('/cash', guard('cash'), (req, res) => {
  const shift = one('SELECT s.*, u.name staff FROM shifts s LEFT JOIN users u ON u.id=s.user_id WHERE s.closed_at IS NULL ORDER BY s.id DESC LIMIT 1');
  const day = new Date().toISOString().slice(0, 10);
  // لو فيه وردية مفتوحة، كل الأرقام بتتحسب من لحظة فتحها (زي شاشة تقفيل الوردية بالظبط)
  const from = shift ? shift.opened_at : day + 'T00:00:00.000Z';
  const to = now(); // من غير حد أعلى كانت طلبات لسه ما اتعملتش بتتحسب
  const byMethod = all(`SELECT p.method, ROUND(SUM(p.amount),2) total, COUNT(*) n FROM payments p JOIN orders o ON o.id=p.order_id
    WHERE o.closed_at >= ? AND o.closed_at <= ? GROUP BY p.method`, from, to);
  const sales = one("SELECT COALESCE(SUM(total),0) v, COUNT(*) n FROM orders WHERE status='closed' AND closed_at >= ? AND closed_at <= ?", from, to);
  const expenses = shift ? shiftExpenses(shift) : one('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE day=?', day).v;
  const cash = (byMethod.find((m) => m.method === 'cash') || { total: 0 }).total;
  const refunds = one("SELECT COALESCE(SUM(-amount),0) v FROM payments WHERE method='refund' AND created >= ? AND created <= ?", from, to).v;
  res.json({ shift, day, by_method: byMethod, sales, expenses, cash_sales: cash, refunds,
    expected: shift ? money(shift.opening + cash - expenses - refunds) : null });
});

r.post('/cash/move', guard('cash'), (req, res) => {
  const b = req.body || {};
  if (!b.amount || Number(b.amount) <= 0) return res.status(400).json({ error: 'المبلغ مطلوب' });
  if (b.type === 'out') {
    const sh = openShift();
    const info = db.prepare('INSERT INTO expenses (title,amount,category,day,user_id,note,shift_id) VALUES (?,?,?,?,?,?,?)')
      .run(b.reason || 'سحب من الخزنة', money(b.amount), 'خزنة', new Date().toISOString().slice(0, 10), req.user.id, 'cash-out', sh ? sh.id : null);
    audit(req.user, 'cash-out', 'expense', info.lastInsertRowid, String(b.amount));
    return res.status(201).json({ id: info.lastInsertRowid, type: 'out' });
  }
  db.prepare('UPDATE shifts SET opening=opening+? WHERE closed_at IS NULL').run(money(b.amount));
  audit(req.user, 'cash-in', 'shift', '', String(b.amount));
  res.status(201).json({ ok: true, type: 'in' });
});

// تقرير اليوم للطباعة 80mm
r.get('/day-report', guard('cash'), (req, res) => {
  const day = req.query.day || new Date().toISOString().slice(0, 10);
  const st = settings();
  const t = one("SELECT COALESCE(SUM(subtotal),0) sub, COALESCE(SUM(discount_amount),0) disc, COALESCE(SUM(service),0) svc, COALESCE(SUM(tax),0) tax, COALESCE(SUM(total),0) total, COUNT(*) n FROM orders WHERE status='closed' AND closed_at LIKE ?", day + '%');
  const byPay = all(`SELECT p.method, COUNT(*) n, ROUND(SUM(p.amount),2) v FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.closed_at LIKE ? GROUP BY p.method`, day + '%');
  const byType = all("SELECT type, COUNT(*) n, ROUND(SUM(total),2) v FROM orders WHERE status='closed' AND closed_at LIKE ? GROUP BY type", day + '%');
  const exp = one('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE day=?', day).v;
  const shifts = all('SELECT id,opened_at,closed_at,opening,counted,expected,diff FROM shifts WHERE substr(opened_at,1,10)=? ORDER BY id', day);
  const nm = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة' };
  const tp = { dine_in: 'صالة', takeaway: 'تيك أواي', delivery: 'توصيل' };
  const net = money(Number(t.total) - Number(exp));
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير يوم ${arDay(day)}</title><style>
  @page{size:80mm auto;margin:0}html,body{margin:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:15px;margin:0 0 2px;text-align:center}.c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}.row{display:flex;justify-content:space-between;gap:6px}
  .b{font-weight:800;border-top:1px solid #000;padding-top:3px;margin-top:3px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}}</style></head><body>
  <h1>${String(st.name || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}]/gu, '').trim()}</h1>
  <div class="c sm">تقرير يوم ${arDay(day)}</div><div class="hr"></div>
  <div class="row"><span>عدد الطلبات</span><span>${t.n}</span></div>
  <div class="row"><span>إجمالي المبيعات</span><span>${Number(t.total).toFixed(2)}</span></div>
  ${byType.map((x) => `<div class="row"><span>${tp[x.type] || x.type} (${x.n})</span><span>${Number(x.v).toFixed(2)}</span></div>`).join('')}
  <div class="hr"></div>
  ${byPay.map((x) => `<div class="row"><span>${nm[x.method] || x.method} (${x.n})</span><span>${Number(x.v).toFixed(2)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="row"><span>خصم</span><span>-${Number(t.disc).toFixed(2)}</span></div>
  <div class="row"><span>ضريبة</span><span>${Number(t.tax).toFixed(2)}</span></div>
  <div class="row"><span>مصروفات</span><span>-${Number(exp).toFixed(2)}</span></div>
  <div class="row b"><span>الصافي</span><span>${net.toFixed(2)}</span></div>
  <div class="hr"></div>
  ${shifts.map((sh) => `<div class="row sm"><span>وردية #${sh.id}</span><span>${sh.closed_at ? 'متوقع ' + Number(sh.expected || 0).toFixed(2) + ' / معدود ' + Number(sh.counted || 0).toFixed(2) + ' / فرق ' + Number(sh.diff || 0).toFixed(2) : 'مفتوحة'}</span></div>`).join('')}
  <div class="hr"></div><div class="c sm">${new Date().toLocaleString('ar-EG')}</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

r.get('/cash/zreport', guard('cash'), (req, res) => {
  const day = req.query.day || new Date().toISOString().slice(0, 10);
  const s = settings();
  const totals = one("SELECT COALESCE(SUM(subtotal),0) sub, COALESCE(SUM(discount_amount),0) disc, COALESCE(SUM(service),0) svc, COALESCE(SUM(tax),0) tax, COALESCE(SUM(delivery_fee),0) fee, COALESCE(SUM(tip),0) tip, COALESCE(SUM(total),0) total, COUNT(*) n FROM orders WHERE status='closed' AND closed_at LIKE ?", day + '%');
  const byType = all("SELECT type, COUNT(*) n, ROUND(SUM(total),2) v FROM orders WHERE status='closed' AND closed_at LIKE ? GROUP BY type", day + '%');
  const byPay = all(`SELECT p.method, COUNT(*) n, ROUND(SUM(p.amount),2) v FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.closed_at LIKE ? GROUP BY p.method`, day + '%');
  const topItems = all(`SELECT oi.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) v FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.closed_at LIKE ? GROUP BY oi.name ORDER BY qty DESC LIMIT 10`, day + '%');
  const expenses = one('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE day=?', day).v;
  const wasteCost = one(`SELECT COALESCE(SUM(w.qty*i.cost),0) v FROM waste w JOIN ingredients i ON i.id=w.ingredient_id WHERE w.created LIKE ?`, day + '%').v;
  const netV = money(totals.total - expenses - wasteCost);
  if (req.query.print) {
    const AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    const n = (v, dec = 2) => Number(v || 0).toFixed(dec).replace(/\d/g, (d) => AR[Number(d)]).replace('.', '٫');
    const tp = { dine_in: 'صالة', takeaway: 'تيك أواي', delivery: 'توصيل' };
    const nm = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة' };
    return res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
  <title>تقرير Z — ${arDay(day)}</title><style>
  @page{size:80mm auto;margin:0}html,body{margin:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:15px;margin:0 0 2px;text-align:center}.c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}.row{display:flex;justify-content:space-between;gap:6px}
  .b{font-weight:800;border-top:1px solid #000;padding-top:3px;margin-top:3px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}}</style></head><body>
  <h1>${String(s.name || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}]/gu, '').trim()}</h1>
  <div class="c sm">تقرير Z · ${arDay(day)}</div><div class="hr"></div>
  <div class="row"><span>عدد الطلبات</span><span>${n(totals.n, 0)}</span></div>
  <div class="hr"></div>
  <div class="c sm">الحساب</div>
  <div class="row"><span>المبيعات قبل الخصم</span><span>${n(totals.sub)}</span></div>
  <div class="row"><span>الخصم</span><span>-${n(totals.disc)}</span></div>
  <div class="row"><span>الخدمة</span><span>${n(totals.svc)}</span></div>
  <div class="row"><span>الضريبة</span><span>${n(totals.tax)}</span></div>
  <div class="row"><span>رسوم التوصيل</span><span>${n(totals.fee)}</span></div>
  <div class="row"><span>الإكرامية</span><span>${n(totals.tip)}</span></div>
  <div class="row b"><span>إجمالي المبيعات</span><span>${n(totals.total)}</span></div>
  <div class="row"><span>المصروفات</span><span>-${n(expenses)}</span></div>
  <div class="row"><span>الهالك</span><span>-${n(wasteCost)}</span></div>
  <div class="row b"><span>الصافي</span><span>${n(netV)} ${s.currency}</span></div>
  <div class="hr"></div>
  <div class="c sm">حسب النوع</div>
  ${byType.map((x) => `<div class="row"><span>${tp[x.type] || x.type} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="c sm">حسب طريقة الدفع</div>
  ${byPay.map((x) => `<div class="row"><span>${nm[x.method] || x.method} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="c sm">أعلى الأصناف</div>
  ${topItems.map((x) => `<div class="row sm"><span>${x.name}</span><span>${n(x.qty, 0)}× · ${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div><div class="c sm">${new Date().toLocaleString('ar-EG')}</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
  }
  res.json({ day, totals, by_type: byType, by_payment: byPay, top_items: topItems, expenses, waste_cost: money(wasteCost),
    net: netV, currency: s.currency, name: s.name });
});

module.exports = r;
