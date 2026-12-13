// القائمة والأقسام والإضافات والطاولات والحجوزات والعملاء والمناطق والإعدادات
const express = require('express');
const { db, now, money } = require('../db');
const { audit, settings } = require('../util');
const { guard } = require('../mw');

const r = express.Router();

// ---------- الأقسام ----------
r.get('/categories', guard(), (req, res) => {
  const rows = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM items i WHERE i.cat_id=c.id) items,
    (SELECT COALESCE(SUM(oi.qty),0) FROM order_items oi JOIN items i ON i.id=oi.item_id WHERE i.cat_id=c.id) sold
    FROM categories c ORDER BY c.sort, c.id`).all();
  res.json({ categories: rows });
});

r.post('/categories', guard('menu'), (req, res) => {
  const { name, name_en, icon, color } = req.body || {};
  if (!name) return res.status(400).json({ error: 'اسم القسم مطلوب' });
  const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 v FROM categories').get().v;
  const info = db.prepare('INSERT INTO categories (name,name_en,icon,color,sort) VALUES (?,?,?,?,?)')
    .run(name, name_en || name, icon || '🍽️', color || '#F59E0B', sort);
  audit(req.user, 'create', 'category', info.lastInsertRowid, name);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/categories/:id', guard('menu'), (req, res) => {
  const c = db.prepare('SELECT * FROM categories WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'القسم غير موجود' });
  const { name, name_en, icon, color, active, sort } = req.body || {};
  db.prepare('UPDATE categories SET name=?, name_en=?, icon=?, color=?, active=?, sort=? WHERE id=?')
    .run(name || c.name, name_en || c.name_en, icon || c.icon, color || c.color,
      active === undefined ? c.active : (active ? 1 : 0), sort ?? c.sort, c.id);
  res.json({ ok: true });
});

r.delete('/categories/:id', guard('menu'), (req, res) => {
  const n = db.prepare('SELECT COUNT(*) c FROM items WHERE cat_id=?').get(req.params.id).c;
  if (n) return res.status(409).json({ error: 'لا يمكن حذف قسم به ' + n + ' صنفًا' });
  db.prepare('DELETE FROM categories WHERE id=?').run(req.params.id);
  audit(req.user, 'delete', 'category', req.params.id, '');
  res.json({ ok: true });
});

// ---------- الأصناف ----------
r.get('/items', guard(), (req, res) => {
  const { q, cat, station, active, low } = req.query;
  let sql = `SELECT i.*, c.name cat_name, c.color cat_color FROM items i LEFT JOIN categories c ON c.id=i.cat_id WHERE 1=1`;
  const args = [];
  if (q) { sql += ' AND (i.name LIKE ? OR i.name_en LIKE ? OR i.desc LIKE ?)'; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (cat) { sql += ' AND i.cat_id=?'; args.push(cat); }
  if (station) { sql += ' AND i.station=?'; args.push(station); }
  if (active === '1' || active === '0') { sql += ' AND i.active=?'; args.push(Number(active)); }
  sql += ' ORDER BY i.cat_id, i.id';
  let rows = db.prepare(sql).all(...args);
  if (low === '1') rows = rows.filter((i) => i.price - i.cost < i.price * 0.4);
  res.json({ items: rows, count: rows.length });
});

r.post('/items', guard('menu'), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.price || !b.cat_id) return res.status(400).json({ error: 'الاسم والسعر والقسم مطلوبة' });
  if (Number(b.price) < 0) return res.status(400).json({ error: 'السعر لا يكون سالبًا' });
  const info = db.prepare(`INSERT INTO items (cat_id,name,name_en,desc,price,cost,image,station,prep,calories,tags)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(Number(b.cat_id), b.name, b.name_en || b.name, b.desc || '', money(b.price),
    money(b.cost || 0), b.image || '🍽️', b.station || 'hot', Number(b.prep || 5), Number(b.calories || 0), b.tags || '');
  audit(req.user, 'create', 'item', info.lastInsertRowid, b.name);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/items/:id', guard('menu'), (req, res) => {
  const it = db.prepare('SELECT * FROM items WHERE id=?').get(req.params.id);
  if (!it) return res.status(404).json({ error: 'الصنف غير موجود' });
  const b = req.body || {};
  db.prepare(`UPDATE items SET cat_id=?, name=?, name_en=?, desc=?, price=?, cost=?, image=?, station=?, prep=?,
    calories=?, tags=?, active=? WHERE id=?`).run(
    Number(b.cat_id || it.cat_id), b.name || it.name, b.name_en || it.name_en, b.desc ?? it.desc,
    money(b.price ?? it.price), money(b.cost ?? it.cost), b.image || it.image, b.station || it.station,
    Number(b.prep ?? it.prep), Number(b.calories ?? it.calories), b.tags ?? it.tags,
    b.active === undefined ? it.active : (b.active ? 1 : 0), it.id);
  audit(req.user, 'update', 'item', it.id, b.name || it.name);
  res.json({ ok: true });
});

r.post('/items/:id/toggle', guard('menu'), (req, res) => {
  const it = db.prepare('SELECT * FROM items WHERE id=?').get(req.params.id);
  if (!it) return res.status(404).json({ error: 'الصنف غير موجود' });
  db.prepare('UPDATE items SET active=? WHERE id=?').run(it.active ? 0 : 1, it.id);
  res.json({ ok: true, active: !it.active });
});

r.post('/items/:id/photo', guard('menu'), (req, res) => {
  const { image } = req.body || {};
  if (!image) return res.status(400).json({ error: 'الصورة مطلوبة' });
  if (image.length > 2e6) return res.status(413).json({ error: 'حجم الصورة أكبر من الحد' });
  db.prepare('UPDATE items SET image=? WHERE id=?').run(image, req.params.id);
  res.json({ ok: true });
});

r.post('/items/bulk-price', guard('menu'), (req, res) => {
  const pct = Number(req.body.percent || 0);
  if (!pct) return res.status(400).json({ error: 'حدد نسبة التغيير' });
  const cat = req.body.cat_id ? ' WHERE cat_id=' + Number(req.body.cat_id) : '';
  const n = db.prepare(`UPDATE items SET price=ROUND(price*(1+?),2)${cat}`).run(pct / 100).changes;
  audit(req.user, 'bulk-price', 'item', cat, pct + '%');
  res.json({ ok: true, changed: n });
});

r.delete('/items/:id', guard('menu'), (req, res) => {
  db.prepare('UPDATE items SET active=0 WHERE id=?').run(req.params.id);
  audit(req.user, 'archive', 'item', req.params.id, '');
  res.json({ ok: true });
});

// ---------- مجموعات الإضافات ----------
r.get('/modgroups', guard(), (req, res) => {
  const groups = db.prepare('SELECT * FROM mod_groups ORDER BY id').all();
  const mods = db.prepare('SELECT * FROM modifiers ORDER BY id').all();
  groups.forEach((g) => { g.options = mods.filter((m) => m.group_id === g.id); });
  res.json({ groups });
});

r.get('/items/:id/mods', guard(), (req, res) => {
  const groups = db.prepare(`SELECT g.* FROM mod_groups g JOIN item_mods im ON im.group_id=g.id WHERE im.item_id=?`).all(req.params.id);
  const mods = db.prepare('SELECT * FROM modifiers').all();
  groups.forEach((g) => { g.options = mods.filter((m) => m.group_id === g.id); });
  res.json({ groups });
});

r.post('/modgroups/:id/link', guard('menu'), (req, res) => {
  const ids = Array.isArray(req.body.item_ids) ? req.body.item_ids : [];
  ids.forEach((id) => db.prepare('INSERT OR IGNORE INTO item_mods (item_id,group_id) VALUES (?,?)').run(Number(id), Number(req.params.id)));
  res.json({ ok: true, linked: ids.length });
});

// ---------- الطاولات ----------
r.get('/tables', guard(), (req, res) => {
  const rows = db.prepare(`SELECT t.*, (SELECT o.no FROM orders o WHERE o.table_id=t.id AND o.status='open' ORDER BY o.id DESC LIMIT 1) open_order,
    (SELECT o.total FROM orders o WHERE o.table_id=t.id AND o.status='open' ORDER BY o.id DESC LIMIT 1) open_total
    FROM tables t ORDER BY t.zone, t.id`).all();
  res.json({ tables: rows });
});

r.post('/tables', guard('menu'), (req, res) => {
  const { name, zone, seats, shape } = req.body || {};
  if (!name) return res.status(400).json({ error: 'اسم الطاولة مطلوب' });
  const info = db.prepare('INSERT INTO tables (name,zone,seats,status,x,y,shape) VALUES (?,?,?,?,?,?,?)')
    .run(name, zone || 'الصالة الرئيسية', Number(seats || 4), 'free', 40, 40, shape || 'square');
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/tables/:id', guard('menu'), (req, res) => {
  const t = db.prepare('SELECT * FROM tables WHERE id=?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'الطاولة غير موجودة' });
  const b = req.body || {};
  db.prepare('UPDATE tables SET name=?, zone=?, seats=?, x=?, y=?, shape=? WHERE id=?')
    .run(b.name || t.name, b.zone || t.zone, Number(b.seats ?? t.seats), Number(b.x ?? t.x), Number(b.y ?? t.y), b.shape || t.shape, t.id);
  res.json({ ok: true });
});

r.post('/tables/:id/status', guard('tables'), (req, res) => {
  const st = String(req.body.status || '');
  if (!['free', 'busy', 'reserved', 'cleaning'].includes(st)) return res.status(400).json({ error: 'حالة غير معروفة' });
  db.prepare('UPDATE tables SET status=? WHERE id=?').run(st, req.params.id);
  res.json({ ok: true });
});

r.delete('/tables/:id', guard('menu'), (req, res) => {
  db.prepare('DELETE FROM tables WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

r.post('/tables/:id/move', guard('tables'), (req, res) => {
  const to = Number(req.body.to);
  const from = Number(req.params.id);
  if (!to || !db.prepare('SELECT id FROM tables WHERE id=?').get(to)) return res.status(400).json({ error: 'الطاولة الهدف غير موجودة' });
  const order = db.prepare("SELECT * FROM orders WHERE table_id=? AND status='open'").get(from);
  if (!order) return res.status(404).json({ error: 'لا يوجد طلب مفتوح على هذه الطاولة' });
  db.prepare('UPDATE orders SET table_id=? WHERE id=?').run(to, order.id);
  db.prepare("UPDATE tables SET status='busy' WHERE id=?").run(to);
  db.prepare("UPDATE tables SET status='free' WHERE id=?").run(from);
  res.json({ ok: true, order: order.no });
});

// ---------- الحجوزات ----------
r.get('/reservations', guard('tables'), (req, res) => {
  res.json({ reservations: db.prepare(`SELECT r.*, t.name table_name FROM reservations r LEFT JOIN tables t ON t.id=r.table_id
    ORDER BY r.at DESC LIMIT 100`).all() });
});

r.post('/reservations', guard('tables'), (req, res) => {
  const { name, phone, guests, at, table_id, note } = req.body || {};
  if (!name || !at) return res.status(400).json({ error: 'الاسم والوقت مطلوبان' });
  const info = db.prepare('INSERT INTO reservations (name,phone,guests,at,table_id,note) VALUES (?,?,?,?,?,?)')
    .run(name, phone || '', Number(guests || 2), at, table_id ? Number(table_id) : null, note || '');
  if (table_id) db.prepare("UPDATE tables SET status='reserved' WHERE id=?").run(Number(table_id));
  res.status(201).json({ id: info.lastInsertRowid });
});

r.post('/reservations/:id/status', guard('tables'), (req, res) => {
  const st = String(req.body.status || '');
  if (!['booked', 'seated', 'cancelled', 'no_show'].includes(st)) return res.status(400).json({ error: 'حالة غير معروفة' });
  db.prepare('UPDATE reservations SET status=? WHERE id=?').run(st, req.params.id);
  res.json({ ok: true });
});

r.delete('/reservations/:id', guard('tables'), (req, res) => {
  db.prepare('DELETE FROM reservations WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- العملاء ----------
r.get('/customers', guard('customers'), (req, res) => {
  const q = req.query.q;
  const rows = q
    ? db.prepare('SELECT * FROM customers WHERE name LIKE ? OR phone LIKE ? ORDER BY id').all(`%${q}%`, `%${q}%`)
    : db.prepare('SELECT * FROM customers ORDER BY id').all();
  res.json({ customers: rows });
});

r.post('/customers', guard('customers'), (req, res) => {
  const { name, phone, address, area, note } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'الاسم والهاتف مطلوبان' });
  if (db.prepare('SELECT id FROM customers WHERE phone=?').get(phone)) return res.status(409).json({ error: 'رقم الهاتف مسجل بالفعل' });
  const info = db.prepare('INSERT INTO customers (name,phone,address,area,note,created) VALUES (?,?,?,?,?,?)')
    .run(name, phone, address || '', area || '', note || '', now());
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/customers/:id', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'العميل غير موجود' });
  const b = req.body || {};
  db.prepare('UPDATE customers SET name=?, phone=?, address=?, area=?, note=? WHERE id=?')
    .run(b.name || c.name, b.phone || c.phone, b.address ?? c.address, b.area ?? c.area, b.note ?? c.note, c.id);
  res.json({ ok: true });
});

r.get('/customers/:id/history', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'العميل غير موجود' });
  const orders = db.prepare('SELECT id,no,type,total,status,created FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 30').all(c.id);
  const points = db.prepare('SELECT * FROM loyalty WHERE customer_id=? ORDER BY id DESC LIMIT 30').all(c.id);
  res.json({ customer: c, orders, points });
});

r.post('/customers/:id/points', guard('customers'), (req, res) => {
  const pts = Number(req.body.points || 0);
  if (!pts) return res.status(400).json({ error: 'عدد النقاط مطلوب' });
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'العميل غير موجود' });
  if (c.points + pts < 0) return res.status(400).json({ error: 'النقاط غير كافية' });
  db.prepare('UPDATE customers SET points=points+? WHERE id=?').run(pts, c.id);
  db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)')
    .run(c.id, pts, req.body.kind || 'adjust', req.body.ref || '', now());
  res.json({ ok: true, points: c.points + pts });
});

// ---------- مناطق التوصيل ----------
r.get('/zones', guard(), (req, res) => res.json({ zones: db.prepare('SELECT * FROM zones ORDER BY id').all() }));

r.post('/zones', guard('menu'), (req, res) => {
  const { name, fee, min_order, eta } = req.body || {};
  if (!name) return res.status(400).json({ error: 'اسم المنطقة مطلوب' });
  const info = db.prepare('INSERT INTO zones (name,fee,min_order,eta) VALUES (?,?,?,?)')
    .run(name, money(fee || 0), money(min_order || 0), Number(eta || 30));
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/zones/:id', guard('menu'), (req, res) => {
  const z = db.prepare('SELECT * FROM zones WHERE id=?').get(req.params.id);
  if (!z) return res.status(404).json({ error: 'المنطقة غير موجودة' });
  const b = req.body || {};
  db.prepare('UPDATE zones SET name=?, fee=?, min_order=?, eta=? WHERE id=?')
    .run(b.name || z.name, money(b.fee ?? z.fee), money(b.min_order ?? z.min_order), Number(b.eta ?? z.eta), z.id);
  res.json({ ok: true });
});

r.delete('/zones/:id', guard('menu'), (req, res) => {
  db.prepare('DELETE FROM zones WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- الإعدادات ----------
r.get('/settings', guard(), (req, res) => res.json({ settings: settings() }));

// ---------- الطابعات ----------
r.get('/printers', guard(), (req, res) => {
  res.json({ printers: db.prepare('SELECT * FROM printers ORDER BY id').all() });
});
r.post('/printers', guard('settings'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'اسم الطابعة مطلوب' });
  const kind = ['receipt', 'kitchen', 'bar'].includes(b.kind) ? b.kind : 'receipt';
  const info = db.prepare('INSERT INTO printers (name,kind,station,active,created) VALUES (?,?,?,?,?)')
    .run(String(b.name).slice(0, 60), kind, String(b.station || '').slice(0, 40), 1, now());
  res.status(201).json({ id: info.lastInsertRowid });
});
r.put('/printers/:id', guard('settings'), (req, res) => {
  const b = req.body || {};
  const row = db.prepare('SELECT * FROM printers WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'الطابعة غير موجودة' });
  db.prepare('UPDATE printers SET name=?, kind=?, station=?, active=? WHERE id=?')
    .run(String(b.name || row.name).slice(0, 60), ['receipt', 'kitchen', 'bar'].includes(b.kind) ? b.kind : row.kind,
      String(b.station == null ? row.station : b.station).slice(0, 40), b.active === undefined ? row.active : (b.active ? 1 : 0), row.id);
  res.json({ ok: true });
});
r.delete('/printers/:id', guard('settings'), (req, res) => {
  db.prepare('DELETE FROM printers WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

r.put('/settings', guard('menu'), (req, res) => {
  const body = req.body || {};
  const up = db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)');
  Object.entries(body).forEach(([k, v]) => up.run(k, String(v)));
  audit(req.user, 'update', 'settings', '', Object.keys(body).join(','));
  res.json({ ok: true, settings: settings() });
});

module.exports = r;
