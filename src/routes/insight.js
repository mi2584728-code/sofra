// التحليلات المتقدمة: توقّع، تصنيف ABC، هندسة المنيو، سلّة الشراء، ساعات الذروة، مؤشرات
const express = require('express');
const { db, money } = require('../db');
const { guard } = require('../mw');

const r = express.Router();
const dayStr = (d) => new Date(d).toISOString().slice(0, 10);
const range = (days) => new Array(days).fill(0).map((_, i) => dayStr(Date.now() - (days - 1 - i) * 864e5));

// مبيعات آخر ٣٠ يوم لكل يوم
function dailySales(days = 30) {
  const rows = db.prepare(`SELECT substr(created,1,10) d, SUM(total) t, COUNT(*) n FROM orders
    WHERE status<>'void' AND created >= ? GROUP BY d`).all(new Date(Date.now() - days * 864e5).toISOString());
  const map = new Map(rows.map((x) => [x.d, x]));
  return range(days).map((d) => ({ day: d, total: money((map.get(d) || {}).t || 0), orders: (map.get(d) || {}).n || 0 }));
}

r.get('/insight/forecast', guard('reports'), (req, res) => {
  const series = dailySales(28);
  const last7 = series.slice(-7);
  const avg7 = money(last7.reduce((a, x) => a + x.total, 0) / 7);
  const prev7 = money(series.slice(-14, -7).reduce((a, x) => a + x.total, 0) / 7);
  // متوسط متحرك مرجّح (آخر ٣ أيام وزن أعلى)
  const w = [0.5, 0.3, 0.2];
  const base = money(last7.slice(-3).reduce((a, x, i) => a + x.total * w[2 - i], 0));
  const dow = new Date().getDay();
  const sameDow = series.filter((x) => new Date(x.day).getDay() === dow);
  const dowAvg = sameDow.length ? money(sameDow.reduce((a, x) => a + x.total, 0) / sameDow.length) : base;
  res.json({
    history: series,
    avg_7: avg7, avg_prev_7: prev7, trend_pct: prev7 ? money((avg7 - prev7) / prev7 * 100) : 0,
    forecast_tomorrow: money((base + dowAvg) / 2),
    method: 'متوسط متحرك مرجّح (٥٠/٣٠/٢٠) + متوسط نفس اليوم من الأسبوع',
  });
});

r.get('/insight/abc', guard('reports'), (req, res) => {
  const days = Number(req.query.days || 30);
  const rows = db.prepare(`SELECT i.id, i.name, SUM(oi.qty * oi.price) rev, SUM(oi.qty) qty, SUM(oi.qty * (oi.price - oi.cost)) profit
    FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN items i ON i.id=oi.item_id
    WHERE o.status<>'void' AND o.created >= ? GROUP BY i.id ORDER BY rev DESC`).all(new Date(Date.now() - days * 864e5).toISOString());
  const total = rows.reduce((a, x) => a + x.rev, 0) || 1;
  let cum = 0;
  const out = rows.map((x) => {
    cum += x.rev;
    const share = cum / total * 100;
    return { ...x, rev: money(x.rev), profit: money(x.profit), share_pct: money(x.rev / total * 100), cum_pct: money(share), class: share <= 70 ? 'A' : share <= 90 ? 'B' : 'C' };
  });
  const count = (k) => out.filter((x) => x.class === k).length;
  res.json({ days, items: out, classes: { A: count('A'), B: count('B'), C: count('C') }, total: money(total) });
});

r.get('/insight/menu-engineering', guard('reports'), (req, res) => {
  const days = Number(req.query.days || 30);
  const rows = db.prepare(`SELECT i.id, i.name, i.price, i.cost, SUM(oi.qty) qty, SUM(oi.qty*oi.price) rev
    FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN items i ON i.id=oi.item_id
    WHERE o.status<>'void' AND o.created >= ? GROUP BY i.id`).all(new Date(Date.now() - days * 864e5).toISOString());
  if (!rows.length) return res.json({ items: [], note: 'مفيش مبيعات في الفترة دي' });
  const avgQty = rows.reduce((a, x) => a + x.qty, 0) / rows.length;
  const avgMargin = rows.reduce((a, x) => a + (x.price - x.cost), 0) / rows.length;
  const items = rows.map((x) => {
    const margin = x.price - x.cost;
    const highQty = x.qty >= avgQty;
    const highMargin = margin >= avgMargin;
    const kind = highQty && highMargin ? 'star' : highQty ? 'plowhorse' : highMargin ? 'puzzle' : 'dog';
    const label = { star: 'نجم', plowhorse: 'حصان شغل', puzzle: 'لغز', dog: 'ضعيف' }[kind];
    return { ...x, margin: money(margin), qty: x.qty, rev: money(x.rev), kind, label, action: { star: 'حافظ عليه وظلله', plowhorse: 'ارفع السعر شوية أو قلل التكلفة', puzzle: 'سوّق له أكتر', dog: 'شيله أو غيّره' }[kind] };
  }).sort((a, b) => b.rev - a.rev);
  res.json({ days, avg_qty: money(avgQty), avg_margin: money(avgMargin), items,
    summary: ['star', 'plowhorse', 'puzzle', 'dog'].reduce((a, k) => ({ ...a, [k]: items.filter((i) => i.kind === k).length }), {}) });
});

r.get('/insight/basket', guard('reports'), (req, res) => {
  const pairs = db.prepare(`SELECT a.item_id x, b.item_id y, COUNT(*) n FROM order_items a
    JOIN order_items b ON b.order_id=a.order_id AND b.item_id>a.item_id
    JOIN orders o ON o.id=a.order_id WHERE o.status<>'void' GROUP BY x,y HAVING n>=2 ORDER BY n DESC LIMIT 15`).all();
  const name = (id) => (db.prepare('SELECT name FROM items WHERE id=?').get(id) || {}).name || ('#' + id);
  res.json({ pairs: pairs.map((p) => ({ a: name(p.x), b: name(p.y), count: p.n })), sample: pairs.length });
});

r.get('/insight/heatmap', guard('reports'), (req, res) => {
  const rows = db.prepare(`SELECT CAST(strftime('%w', created) AS INTEGER) dow, CAST(strftime('%H', created) AS INTEGER) hour,
    COUNT(*) n, SUM(total) t FROM orders WHERE status<>'void' GROUP BY dow, hour`).all();
  const grid = new Array(7).fill(0).map(() => new Array(24).fill(0));
  rows.forEach((x) => { grid[x.dow][x.hour] = money(x.t); });
  const peak = rows.slice().sort((a, b) => b.t - a.t)[0] || { dow: 0, hour: 0, t: 0 };
  const names = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  res.json({ grid, peak: { day: names[peak.dow], hour: peak.hour, total: money(peak.t) }, days: names });
});

r.get('/insight/kpis', guard('reports'), (req, res) => {
  const today = dayStr(Date.now());
  const y = dayStr(Date.now() - 864e5);
  const agg = (d) => db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) total, COALESCE(AVG(total),0) avg FROM orders
    WHERE status<>'void' AND substr(created,1,10)=?`).get(d);
  const t = agg(today), p = agg(y);
  const stock = db.prepare('SELECT COALESCE(SUM(stock*cost),0) v FROM ingredients').get().v;
  const low = db.prepare('SELECT COUNT(*) c FROM ingredients WHERE stock <= min_stock').get().c;
  const open = db.prepare("SELECT COUNT(*) c FROM orders WHERE status IN ('open','preparing','ready')").get().c;
  const unpaid = db.prepare("SELECT COALESCE(SUM(total-paid),0) v FROM orders WHERE status<>'void' AND total>paid").get().v;
  res.json({
    today: { orders: t.orders, sales: money(t.total), avg_ticket: money(t.avg) },
    yesterday: { orders: p.orders, sales: money(p.total), avg_ticket: money(p.avg) },
    delta_pct: p.total ? money((t.total - p.total) / p.total * 100) : 0,
    stock_value: money(stock), low_stock: low, open_orders: open, unpaid: money(unpaid),
  });
});

r.get('/insight/compare', guard('reports'), (req, res) => {
  const a = req.query.a || dayStr(Date.now() - 7 * 864e5);
  const b = req.query.b || dayStr(Date.now());
  const q = (from, to) => db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) total, COALESCE(SUM(total-paid),0) unpaid
    FROM orders WHERE status<>'void' AND substr(created,1,10) BETWEEN ? AND ?`).get(from, to);
  const x = q(a, b);
  const prevFrom = dayStr(new Date(a).getTime() - (new Date(b) - new Date(a) + 864e5));
  const prevTo = dayStr(new Date(a).getTime() - 864e5);
  const y2 = q(prevFrom, prevTo);
  res.json({ current: { from: a, to: b, ...x, total: money(x.total), unpaid: money(x.unpaid) },
    previous: { from: prevFrom, to: prevTo, ...y2, total: money(y2.total), unpaid: money(y2.unpaid) },
    growth_pct: y2.total ? money((x.total - y2.total) / y2.total * 100) : 0 });
});

r.get('/insight/movers', guard('reports'), (req, res) => {
  const days = Number(req.query.days || 14);
  const cut = dayStr(Date.now() - days * 864e5);
  const mid = dayStr(Date.now() - Math.floor(days / 2) * 864e5);
  const q = (from, to) => db.prepare(`SELECT i.id, i.name, COALESCE(SUM(oi.qty),0) q FROM items i
    LEFT JOIN order_items oi ON oi.item_id=i.id LEFT JOIN orders o ON o.id=oi.order_id AND o.status<>'void'
    WHERE o.created >= ? AND o.created < ? GROUP BY i.id`).all(from, to);
  const now2 = q(mid, dayStr(Date.now() + 864e5));
  const before = q(cut, mid);
  const rows = now2.map((x) => {
    const p = (before.find((b) => b.id === x.id) || {}).q || 0;
    return { id: x.id, name: x.name, now: x.q, before: p, delta: x.q - p };
  });
  res.json({ up: rows.filter((r2) => r2.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5),
    down: rows.filter((r2) => r2.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5) });
});

r.get('/insight/anomalies', guard('reports'), (req, res) => {
  const series = dailySales(30);
  const vals = series.map((x) => x.total);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  const out = series.filter((x) => sd > 0 && Math.abs(x.total - mean) > 2 * sd)
    .map((x) => ({ day: x.day, total: x.total, z: money((x.total - mean) / sd), kind: x.total > mean ? 'يوم مرتفع' : 'يوم منخفض' }));
  res.json({ mean: money(mean), sd: money(sd), anomalies: out });
});

module.exports = r;
