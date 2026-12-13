// التقارير: مبيعات، أرباح، أصناف، موظفون، مخزون، عملاء، توصيل، ضرائب، تصدير CSV
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, money } = require('../db');
const { guard } = require('../mw');

const r = express.Router();
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const range = (req) => {
  const from = req.query.from || new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  return [from + ' 00:00:00', to + ' 23:59:59', from, to];
};

r.get('/reports/summary', guard('reports'), (req, res) => {
  const [a, b, from, to] = range(req);
  const s = one(`SELECT COUNT(*) n, COALESCE(SUM(subtotal),0) sub, COALESCE(SUM(discount_amount),0) disc,
    COALESCE(SUM(service),0) svc, COALESCE(SUM(tax),0) tax, COALESCE(SUM(total),0) total FROM orders
    WHERE status='closed' AND closed_at BETWEEN ? AND ?`, a, b);
  const cost = one(`SELECT COALESCE(SUM(oi.cost*oi.qty),0) v FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ?`, a, b).v;
  const exp = one('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE day BETWEEN ? AND ?', from, to).v;
  res.json({ from, to, orders: s.n, subtotal: money(s.sub), discount: money(s.disc), service: money(s.svc),
    tax: money(s.tax), sales: money(s.total), cost: money(cost), gross_profit: money(s.total - cost),
    expenses: money(exp), net: money(s.total - cost - exp), avg_ticket: s.n ? money(s.total / s.n) : 0,
    food_cost_pct: s.sub ? Math.round(cost / s.sub * 100) : 0 });
});

r.get('/reports/by-day', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT substr(closed_at,1,10) day, COUNT(*) n, ROUND(SUM(total),2) total,
    ROUND(SUM(total)/COUNT(*),2) avg FROM orders WHERE status='closed' AND closed_at BETWEEN ? AND ? GROUP BY day ORDER BY day`, a, b) });
});

r.get('/reports/by-hour', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT substr(closed_at,12,2) hour, COUNT(*) n, ROUND(SUM(total),2) total FROM orders
    WHERE status='closed' AND closed_at BETWEEN ? AND ? GROUP BY hour ORDER BY hour`, a, b) });
});

r.get('/reports/by-item', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT oi.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) revenue,
    ROUND(SUM(oi.qty*(oi.price-oi.cost)),2) profit FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.status='closed' AND oi.status<>'void' AND o.closed_at BETWEEN ? AND ? GROUP BY oi.name ORDER BY qty DESC LIMIT 60`, a, b) });
});

r.get('/reports/by-category', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT c.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) revenue FROM order_items oi
    JOIN items i ON i.id=oi.item_id JOIN categories c ON c.id=i.cat_id JOIN orders o ON o.id=oi.order_id
    WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY c.name ORDER BY revenue DESC`, a, b) });
});

r.get('/reports/by-staff', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT u.name, COUNT(o.id) n, ROUND(SUM(o.total),2) total, ROUND(AVG(o.total),2) avg
    FROM orders o JOIN users u ON u.id=o.staff_id WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ?
    GROUP BY u.name ORDER BY total DESC`, a, b) });
});

r.get('/reports/by-type', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT type, COUNT(*) n, ROUND(SUM(total),2) total FROM orders WHERE status='closed'
    AND closed_at BETWEEN ? AND ? GROUP BY type`, a, b) });
});

r.get('/reports/by-payment', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT p.method, COUNT(*) n, ROUND(SUM(p.amount),2) total FROM payments p JOIN orders o ON o.id=p.order_id
    WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY p.method`, a, b) });
});

r.get('/reports/profit', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT substr(o.closed_at,1,10) day, ROUND(SUM(oi.qty*oi.price),2) revenue,
    ROUND(SUM(oi.qty*oi.cost),2) cost, ROUND(SUM(oi.qty*(oi.price-oi.cost)),2) profit FROM order_items oi
    JOIN orders o ON o.id=oi.order_id WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY day ORDER BY day`, a, b) });
});

r.get('/reports/waste', guard('reports'), (req, res) => {
  res.json({ rows: all(`SELECT i.name, ROUND(SUM(w.qty),2) qty, i.unit, ROUND(SUM(w.qty*i.cost),2) cost
    FROM waste w JOIN ingredients i ON i.id=w.ingredient_id GROUP BY i.name ORDER BY cost DESC`) });
});

r.get('/reports/stock', guard('reports'), (req, res) => {
  const rows = all('SELECT i.name, i.stock, i.unit, i.cost, ROUND(i.stock*i.cost,2) value, i.min_stock FROM ingredients i ORDER BY value DESC');
  res.json({ rows, total: money(rows.reduce((a, x) => a + x.value, 0)), low: rows.filter((x) => x.stock <= x.min_stock).length });
});

r.get('/reports/customers', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT c.name, c.phone, COUNT(o.id) orders, ROUND(COALESCE(SUM(o.total),0),2) total
    FROM customers c LEFT JOIN orders o ON o.customer_id=c.id AND o.status='closed' AND o.closed_at BETWEEN ? AND ?
    GROUP BY c.id ORDER BY total DESC LIMIT 50`, a, b) });
});

r.get('/reports/delivery', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT z.name zone, COUNT(o.id) orders, ROUND(SUM(o.delivery_fee),2) fees, ROUND(SUM(o.total),2) total
    FROM orders o LEFT JOIN zones z ON z.id=o.zone_id WHERE o.type='delivery' AND o.status='closed' AND o.closed_at BETWEEN ? AND ?
    GROUP BY z.name`, a, b) });
});

r.get('/reports/tax', guard('reports'), (req, res) => {
  const [a, b] = range(req);
  res.json({ rows: all(`SELECT substr(closed_at,1,7) month, COUNT(*) n, ROUND(SUM(tax),2) tax, ROUND(SUM(total),2) total
    FROM orders WHERE status='closed' AND closed_at BETWEEN ? AND ? GROUP BY month ORDER BY month`, a, b) });
});

// تصدير CSV بأي نوع تقرير
r.get('/reports/export', guard('reports'), (req, res) => {
  const type = String(req.query.type || 'by-item');
  const map = { 'by-day': '/reports/by-day', 'by-item': '/reports/by-item', 'by-staff': '/reports/by-staff',
    'by-category': '/reports/by-category', 'by-hour': '/reports/by-hour', waste: '/reports/waste', stock: '/reports/stock', customers: '/reports/customers' };
  const url = map[type] || '/reports/by-item';
  const [a, b] = range(req);
  const sqlMap = {
    '/reports/by-day': [`SELECT substr(closed_at,1,10) day, COUNT(*) n, ROUND(SUM(total),2) total FROM orders WHERE status='closed' AND closed_at BETWEEN ? AND ? GROUP BY day ORDER BY day`, [a, b]],
    '/reports/by-item': [`SELECT oi.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY oi.name ORDER BY qty DESC`, [a, b]],
    '/reports/by-staff': [`SELECT u.name, COUNT(o.id) n, ROUND(SUM(o.total),2) total FROM orders o JOIN users u ON u.id=o.staff_id WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY u.name`, [a, b]],
    '/reports/by-category': [`SELECT c.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) revenue FROM order_items oi JOIN items i ON i.id=oi.item_id JOIN categories c ON c.id=i.cat_id JOIN orders o ON o.id=oi.order_id WHERE o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY c.name`, [a, b]],
    '/reports/by-hour': [`SELECT substr(closed_at,12,2) hour, COUNT(*) n, ROUND(SUM(total),2) total FROM orders WHERE status='closed' AND closed_at BETWEEN ? AND ? GROUP BY hour ORDER BY hour`, [a, b]],
    '/reports/waste': ['SELECT i.name, ROUND(SUM(w.qty),2) qty, ROUND(SUM(w.qty*i.cost),2) cost FROM waste w JOIN ingredients i ON i.id=w.ingredient_id GROUP BY i.name', []],
    '/reports/stock': ['SELECT name, stock, unit, cost, ROUND(stock*cost,2) value FROM ingredients ORDER BY value DESC', []],
    '/reports/customers': [`SELECT c.name, c.phone, COUNT(o.id) orders, ROUND(COALESCE(SUM(o.total),0),2) total FROM customers c LEFT JOIN orders o ON o.customer_id=c.id AND o.status='closed' AND o.closed_at BETWEEN ? AND ? GROUP BY c.id ORDER BY total DESC`, [a, b]],
  };
  const [sql, args] = sqlMap[url];
  const rows = all(sql, ...args);
  const cols = rows.length ? Object.keys(rows[0]) : ['empty'];
  // عناوين الأعمدة بالعربي عشان الملف يتقرا من غير ترجمة
  const AR_COL = { name: 'الاسم', phone: 'الهاتف', qty: 'الكمية', revenue: 'الإيراد', n: 'العدد', total: 'الإجمالي',
    day: 'اليوم', hour: 'الساعة', month: 'الشهر', cost: 'التكلفة', value: 'القيمة', stock: 'الرصيد', unit: 'الوحدة',
    orders: 'الطلبات', staff: 'الموظف', category: 'القسم' };
  const head = cols.map((c) => '"' + (AR_COL[c] || c) + '"').join(',');
  const csv = '\ufeff' + head + '\n' + rows.map((row) => cols.map((c) => `"${String(row[c] ?? '')}"`).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="sofra-${type}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

// قائمة أفكار التطوير (IDEAS.md) وحالة كل فكرة
r.get('/ideas', guard(), (req, res) => {
  const file = path.join(__dirname, '..', '..', 'IDEAS.md');
  if (!fs.existsSync(file)) return res.json({ areas: [], total: 0, done: 0 });
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const areas = [];
  let area = null;
  lines.forEach((line) => {
    const h = line.match(/^##\s+(.+)/);
    if (h) { area = { title: h[1].trim(), items: [] }; areas.push(area); return; }
    const m = line.match(/^-\s+\[(x| )\]\s+(\d+)\.\s+(.+)/);
    if (m && area) area.items.push({ n: Number(m[2]), title: m[3].trim(), done: m[1] === 'x' });
  });
  const total = areas.reduce((a, x) => a + x.items.length, 0);
  const done = areas.reduce((a, x) => a + x.items.filter((i) => i.done).length, 0);
  res.json({ areas, total, done, percent: total ? Math.round(done / total * 100) : 0 });
});

module.exports = r;
