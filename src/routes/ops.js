// التشغيل: جدول ورديات، قوائم فتح/تقفيل، تعميمات، جرد فعلي، اقتراح شراء، قائمة تحضير
const express = require('express');
const { db, now, money } = require('../db');
const { guard } = require('../mw');
const { audit, settings } = require('../util');

const r = express.Router();
const bad = (res, code, msg) => res.status(code).json({ error: msg });
const today = () => new Date().toISOString().slice(0, 10);

// ---------- جدول الورديات (روتا) ----------
r.get('/rota', guard('staff'), (req, res) => {
  const from = req.query.from || today();
  const rows = db.prepare(`SELECT r.*, u.name staff, u.role FROM rota r JOIN users u ON u.id=r.user_id
    WHERE r.day >= ? ORDER BY r.day, r.start LIMIT 200`).all(from);
  const week = {};
  rows.forEach((x) => { week[x.day] = (week[x.day] || 0) + 1; });
  res.json({ rota: rows, days: week });
});

r.post('/rota', guard('staff'), (req, res) => {
  const b = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(b.user_id));
  if (!u) return bad(res, 400, 'الموظف غير موجود');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.day || ''))) return bad(res, 400, 'التاريخ مطلوب');
  if (!/^\d{2}:\d{2}$/.test(String(b.start || '')) || !/^\d{2}:\d{2}$/.test(String(b.end || ''))) return bad(res, 400, 'وقت البداية والنهاية بصيغة HH:MM');
  if (b.end <= b.start) return bad(res, 400, 'وقت النهاية لازم يكون بعد البداية');
  const clash = db.prepare('SELECT id FROM rota WHERE user_id=? AND day=? AND ((start<? AND end>?) OR (start<? AND end>?))')
    .get(u.id, b.day, b.end, b.start, b.end, b.start);
  if (clash) return bad(res, 409, 'الموظف عنده وردية متداخلة في نفس اليوم');
  const info = db.prepare('INSERT INTO rota (user_id,day,start,end,role,note) VALUES (?,?,?,?,?,?)')
    .run(u.id, b.day, b.start, b.end, u.role, String(b.note || ''));
  res.status(201).json({ id: info.lastInsertRowid });
});

r.delete('/rota/:id', guard('staff'), (req, res) => {
  db.prepare('DELETE FROM rota WHERE id=?').run(Number(req.params.id));
  res.json({ ok: true });
});

r.get('/rota/coverage', guard('staff'), (req, res) => {
  const day = req.query.day || today();
  const rows = db.prepare(`SELECT u.name, u.role, r.start, r.end FROM rota r JOIN users u ON u.id=r.user_id WHERE r.day=? ORDER BY r.start`).all(day);
  const hours = rows.reduce((a, x) => a + (Number(x.end.slice(0, 2)) + Number(x.end.slice(3)) / 60 - Number(x.start.slice(0, 2)) - Number(x.start.slice(3)) / 60), 0);
  const need = { hot: 1, cold: 1, bar: 1, cashier: 1 };
  const have = rows.map((x) => x.role);
  res.json({ day, shifts: rows.length, hours: money(hours), roles: have, gaps: Object.keys(need).filter((k) => !have.includes(k)) });
});

// ---------- قوائم الفتح والتقفيل ----------
r.get('/checklists', guard(), (req, res) => {
  const rows = db.prepare('SELECT * FROM checklists WHERE active=1 ORDER BY kind, id').all()
    .map((c) => ({ ...c, items: JSON.parse(c.items || '[]') }));
  res.json({ checklists: rows });
});

r.get('/checklists/runs', guard('staff'), (req, res) => {
  const rows = db.prepare(`SELECT cr.*, c.title, u.name FROM checklist_runs cr
    JOIN checklists c ON c.id=cr.checklist_id LEFT JOIN users u ON u.id=cr.user_id ORDER BY cr.id DESC LIMIT 60`).all()
    .map((x) => ({ ...x, done: JSON.parse(x.done || '[]') }));
  res.json({ runs: rows });
});

r.post('/checklists/:id/run', guard(), (req, res) => {
  const c = db.prepare('SELECT * FROM checklists WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'القائمة غير موجودة');
  const items = JSON.parse(c.items || '[]');
  const done = (req.body && Array.isArray(req.body.done)) ? req.body.done.map(Number).filter((i) => i >= 0 && i < items.length) : [];
  const info = db.prepare('INSERT INTO checklist_runs (checklist_id,user_id,day,done,created) VALUES (?,?,?,?,?)')
    .run(c.id, req.user.id, today(), JSON.stringify(done), now());
  res.status(201).json({ id: info.lastInsertRowid, done: done.length, total: items.length, complete: done.length === items.length });
});

r.post('/checklists', guard('staff'), (req, res) => {
  const b = req.body || {};
  if (!b.title || !Array.isArray(b.items) || !b.items.length) return bad(res, 400, 'العنوان والبنود مطلوبين');
  const info = db.prepare('INSERT INTO checklists (kind,title,items,active) VALUES (?,?,?,1)')
    .run(b.kind === 'close' ? 'close' : 'open', String(b.title), JSON.stringify(b.items.map(String)));
  res.status(201).json({ id: info.lastInsertRowid });
});

// ---------- تعميمات الفريق ----------
r.get('/announcements', guard(), (req, res) => {
  res.json({ announcements: db.prepare(`SELECT a.*, u.name author FROM announcements a LEFT JOIN users u ON u.id=a.user_id
    ORDER BY a.pinned DESC, a.id DESC LIMIT 50`).all() });
});

r.post('/announcements', guard('staff'), (req, res) => {
  const b = req.body || {};
  if (!String(b.title || '').trim()) return bad(res, 400, 'العنوان مطلوب');
  const info = db.prepare('INSERT INTO announcements (title,body,user_id,created,pinned) VALUES (?,?,?,?,?)')
    .run(String(b.title), String(b.body || ''), req.user.id, now(), b.pinned ? 1 : 0);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.delete('/announcements/:id', guard('staff'), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id=?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ---------- الجرد الفعلي ----------
r.post('/counts', guard('stock'), (req, res) => {
  const open = db.prepare("SELECT * FROM stock_counts WHERE status='open'").get();
  if (open) return res.json({ id: open.id, reused: true });
  const info = db.prepare('INSERT INTO stock_counts (day,user_id,status,note,created) VALUES (?,?,?,?,?)')
    .run(today(), req.user.id, 'open', String((req.body || {}).note || ''), now());
  const id = info.lastInsertRowid;
  const ins = db.prepare('INSERT INTO stock_count_lines (count_id,ingredient_id,expected,counted,diff) VALUES (?,?,?,NULL,0)');
  db.prepare('SELECT id, stock FROM ingredients').all().forEach((g) => ins.run(id, g.id, g.stock));
  res.status(201).json({ id, lines: db.prepare('SELECT COUNT(*) c FROM stock_count_lines WHERE count_id=?').get(id).c });
});

r.get('/counts', guard('stock'), (req, res) => {
  res.json({ counts: db.prepare(`SELECT c.*, u.name by, (SELECT COUNT(*) FROM stock_count_lines l WHERE l.count_id=c.id AND l.counted IS NOT NULL) filled,
    (SELECT COUNT(*) FROM stock_count_lines l WHERE l.count_id=c.id) lines,
    (SELECT COALESCE(SUM(ABS(l.diff)),0) FROM stock_count_lines l WHERE l.count_id=c.id) variance
    FROM stock_counts c LEFT JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 30`).all() });
});

r.get('/counts/:id', guard('stock'), (req, res) => {
  const c = db.prepare('SELECT * FROM stock_counts WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'الجرد غير موجود');
  const lines = db.prepare(`SELECT l.*, i.name, i.unit, i.cost FROM stock_count_lines l JOIN ingredients i ON i.id=l.ingredient_id
    WHERE l.count_id=? ORDER BY i.name`).all(c.id);
  const value = money(lines.reduce((a, l) => a + Math.abs(l.diff) * (l.cost || 0), 0));
  res.json({ count: c, lines, variance_value: value });
});

r.post('/counts/:id/line', guard('stock'), (req, res) => {
  const { ingredient_id, counted } = req.body || {};
  const line = db.prepare('SELECT * FROM stock_count_lines WHERE count_id=? AND ingredient_id=?').get(Number(req.params.id), Number(ingredient_id));
  if (!line) return bad(res, 404, 'السطر غير موجود');
  const c = Number(counted);
  if (!(c >= 0)) return bad(res, 400, 'الكمية لازم تكون صفر أو أكتر');
  db.prepare('UPDATE stock_count_lines SET counted=?, diff=? WHERE id=?').run(c, money(c - line.expected), line.id);
  res.json({ ok: true, diff: money(c - line.expected) });
});

r.post('/counts/:id/apply', guard('stock'), (req, res) => {
  const c = db.prepare('SELECT * FROM stock_counts WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'الجرد غير موجود');
  if (c.status !== 'open') return bad(res, 409, 'الجرد مقفول بالفعل');
  const lines = db.prepare('SELECT * FROM stock_count_lines WHERE count_id=? AND counted IS NOT NULL').all(c.id);
  if (!lines.length) return bad(res, 400, 'مفيش سطور متعددة');
  const tx = db.transaction(() => {
    lines.forEach((l) => {
      if (Math.abs(l.diff) > 0.0001) {
        db.prepare('UPDATE ingredients SET stock=? WHERE id=?').run(l.counted, l.ingredient_id);
        db.prepare('INSERT INTO stock_moves (ingredient_id,qty,kind,ref,user_id,created) VALUES (?,?,?,?,?,?)')
          .run(l.ingredient_id, l.diff, 'count', 'count:' + c.id, req.user.id, now());
      }
    });
    db.prepare("UPDATE stock_counts SET status='applied' WHERE id=?").run(c.id);
  });
  tx();
  audit(req.user, 'apply', 'stock_count', c.id, 'lines=' + lines.length);
  res.json({ ok: true, adjusted: lines.filter((l) => Math.abs(l.diff) > 0.0001).length });
});

// ---------- اقتراح شراء ----------
r.get('/reorder', guard('purchases'), (req, res) => {
  const rows = db.prepare(`SELECT i.*, s.name supplier,
      COALESCE((SELECT SUM(m.qty) FROM stock_moves m WHERE m.ingredient_id=i.id AND m.qty<0
        AND m.created > ?),0) used30
    FROM ingredients i LEFT JOIN suppliers s ON s.id=i.supplier_id ORDER BY i.stock * 1.0 / NULLIF(i.min_stock,0)`).all(new Date(Date.now() - 30 * 864e5).toISOString());
  const suggestions = rows.map((i) => {
    const perDay = Math.abs(i.used30) / 30;
    const cover = perDay > 0 ? money(i.stock / perDay) : null;
    const target = Math.max(i.min_stock * 2, perDay * 7);
    const qty = Math.max(0, money(target - i.stock));
    return { id: i.id, name: i.name, unit: i.unit, stock: i.stock, min: i.min_stock, per_day: money(perDay), days_cover: cover,
      suggest: qty, cost: money(qty * i.cost), supplier: i.supplier };
  }).filter((x) => x.suggest > 0).sort((a, b) => b.cost - a.cost);
  res.json({ suggestions, total_cost: money(suggestions.reduce((a, x) => a + x.cost, 0)) });
});

r.post('/reorder/draft', guard('purchases'), (req, res) => {
  const items = (req.body || {}).items || [];
  if (!Array.isArray(items) || !items.length) return bad(res, 400, 'اختار مكوّنات');
  const no = 'PO-' + Date.now().toString().slice(-6);
  // المورد: الأكثر تكرارًا بين المكوّنات المختارة (وأول مورد لو مفيش)
  const counts = new Map();
  items.forEach((l) => {
    const g = db.prepare('SELECT supplier_id FROM ingredients WHERE id=?').get(Number(l.ingredient_id));
    if (g && g.supplier_id) counts.set(g.supplier_id, (counts.get(g.supplier_id) || 0) + 1);
  });
  const supplierId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 1;
  const info = db.prepare('INSERT INTO purchases (no,supplier_id,day,total,status,note) VALUES (?,?,?,?,?,?)')
    .run(no, supplierId, today(), 0, 'pending', 'مسودة من اقتراح الشراء');
  const id = info.lastInsertRowid;
  let total = 0;
  const ins = db.prepare('INSERT INTO purchase_items (purchase_id,ingredient_id,qty,cost) VALUES (?,?,?,?)');
  items.forEach((l) => {
    const g = db.prepare('SELECT * FROM ingredients WHERE id=?').get(Number(l.ingredient_id));
    const qty = Number(l.qty || 0);
    if (!g || !(qty > 0)) return;
    ins.run(id, g.id, qty, g.cost);
    total += qty * g.cost;
  });
  db.prepare('UPDATE purchases SET total=? WHERE id=?').run(money(total), id);
  res.status(201).json({ id, no, total: money(total) });
});

// ---------- قائمة التحضير ----------
r.get('/prep-list', guard(), (req, res) => {
  const day = req.query.day || today();
  const sold = db.prepare(`SELECT oi.item_id, SUM(oi.qty) q FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE substr(o.created,1,10)=? AND o.status<>'void' GROUP BY oi.item_id`).all(day);
  const prev = db.prepare(`SELECT oi.item_id, SUM(oi.qty) q FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE substr(o.created,1,10)<? AND o.status<>'void' GROUP BY oi.item_id`).all(day);
  const avg = new Map();
  const days = db.prepare("SELECT COUNT(DISTINCT substr(created,1,10)) c FROM orders WHERE status<>'void'").get().c || 1;
  prev.forEach((p) => avg.set(p.item_id, p.q / days));
  const items = db.prepare('SELECT id,name FROM items WHERE active=1').all().map((i) => {
    const soldToday = (sold.find((s) => s.item_id === i.id) || {}).q || 0;
    const expected = Math.max(soldToday, Math.round((avg.get(i.id) || 0) * 1.1));
    return { id: i.id, name: i.name, sold: soldToday, expected, prep: Math.max(0, expected - soldToday) };
  }).filter((x) => x.prep > 0).sort((a, b) => b.prep - a.prep);
  const ings = db.prepare(`SELECT i.name, i.unit, SUM(r.qty * ?) qty FROM recipes r JOIN ingredients i ON i.id=r.ingredient_id
    WHERE r.item_id IN (SELECT id FROM items WHERE active=1) GROUP BY i.id`).all(1)
    .map((x) => ({ ...x, qty: money(x.qty) })).slice(0, 20);
  res.json({ day, items: items.slice(0, 40), total_prep: items.reduce((a, x) => a + x.prep, 0), ingredients: ings });
});

module.exports = r;
