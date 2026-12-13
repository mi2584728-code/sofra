// النمو والتسويق: كوبونات، ولاء ومستويات، شرائح عملاء، حملات، إحالات
const express = require('express');
const { db, now, money } = require('../db');
const { guard } = require('../mw');
const { audit, settings } = require('../util');

const r = express.Router();
const bad = (res, code, msg) => res.status(code).json({ error: msg });

// ---------- الكوبونات ----------
r.get('/coupons', guard('menu'), (req, res) => {
  const rows = db.prepare('SELECT * FROM coupons ORDER BY active DESC, id DESC').all();
  res.json({ coupons: rows, active: rows.filter((c) => c.active).length });
});

r.post('/coupons', guard('menu'), (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return bad(res, 400, 'الكود من ٣ لـ ٢٠ حرف إنجليزي/رقم');
  if (!['percent', 'fixed'].includes(b.kind)) return bad(res, 400, 'نوع الخصم percent أو fixed');
  const value = Number(b.value || 0);
  if (!(value > 0)) return bad(res, 400, 'قيمة الخصم مطلوبة');
  if (b.kind === 'percent' && value > 100) return bad(res, 400, 'النسبة لا تتجاوز ١٠٠');
  if (db.prepare('SELECT id FROM coupons WHERE code=?').get(code)) return bad(res, 409, 'الكود موجود بالفعل');
  const info = db.prepare('INSERT INTO coupons (code,kind,value,min_subtotal,expires,max_uses,active,note) VALUES (?,?,?,?,?,?,1,?)')
    .run(code, b.kind, value, Number(b.min_subtotal || 0), b.expires || null, Number(b.max_uses || 0), String(b.note || ''));
  audit(req.user, 'create', 'coupon', info.lastInsertRowid, code);
  res.status(201).json({ id: info.lastInsertRowid, code });
});

r.put('/coupons/:id', guard('menu'), (req, res) => {
  const c = db.prepare('SELECT * FROM coupons WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'الكوبون غير موجود');
  const b = req.body || {};
  db.prepare('UPDATE coupons SET kind=?, value=?, min_subtotal=?, expires=?, max_uses=?, note=? WHERE id=?')
    .run(b.kind || c.kind, Number(b.value ?? c.value), Number(b.min_subtotal ?? c.min_subtotal),
      b.expires === undefined ? c.expires : b.expires, Number(b.max_uses ?? c.max_uses), String(b.note ?? c.note), c.id);
  audit(req.user, 'update', 'coupon', c.id, c.code);
  res.json({ ok: true });
});

r.post('/coupons/:id/toggle', guard('menu'), (req, res) => {
  const c = db.prepare('SELECT * FROM coupons WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'الكوبون غير موجود');
  db.prepare('UPDATE coupons SET active=? WHERE id=?').run(c.active ? 0 : 1, c.id);
  res.json({ ok: true, active: !c.active });
});

r.delete('/coupons/:id', guard('menu'), (req, res) => {
  const c = db.prepare('SELECT * FROM coupons WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'الكوبون غير موجود');
  if (c.used > 0) { db.prepare('UPDATE coupons SET active=0 WHERE id=?').run(c.id); return res.json({ ok: true, archived: true }); }
  db.prepare('DELETE FROM coupons WHERE id=?').run(c.id);
  res.json({ ok: true, deleted: true });
});

r.get('/coupons/stats', guard('reports'), (req, res) => {
  const rows = db.prepare('SELECT code, kind, value, used, active FROM coupons ORDER BY used DESC').all();
  const total = rows.reduce((a, c) => a + c.used, 0);
  res.json({ rows, total_uses: total, unused: rows.filter((c) => !c.used).length });
});

// ---------- الولاء والمستويات ----------
function tierOf(points) {
  const s = settings();
  const silver = Number(s.tier_silver || 300);
  const gold = Number(s.tier_gold || 800);
  if (points >= gold) return { key: 'gold', name: 'ذهبي', next: null, to_next: 0 };
  if (points >= silver) return { key: 'silver', name: 'فضي', next: gold, to_next: gold - points };
  return { key: 'bronze', name: 'برونزي', next: silver, to_next: silver - points };
}

r.get('/loyalty/tiers', guard(), (req, res) => {
  const s = settings();
  const counts = db.prepare(`SELECT CASE WHEN points>=? THEN 'gold' WHEN points>=? THEN 'silver' ELSE 'bronze' END t, COUNT(*) c, SUM(points) p
    FROM customers GROUP BY t`).all(Number(s.tier_gold || 800), Number(s.tier_silver || 300));
  res.json({
    config: { silver: Number(s.tier_silver || 300), gold: Number(s.tier_gold || 800), point_value: Number(s.point_value || 0.05), earn_per: Number(s.earn_per || 10) },
    tiers: [{ key: 'bronze', name: 'برونزي', from: 0, perk: 'نقطة لكل ١٠ جنيه' },
      { key: 'silver', name: 'فضي', from: Number(s.tier_silver || 300), perk: 'خصم ٥٪ على الحلويات' },
      { key: 'gold', name: 'ذهبي', from: Number(s.tier_gold || 800), perk: 'توصيل مجاني + أولوية حجز' }],
    counts,
  });
});

r.put('/loyalty/config', guard('menu'), (req, res) => {
  const b = req.body || {};
  const setS = db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)');
  ['tier_silver', 'tier_gold', 'point_value', 'earn_per'].forEach((k) => {
    if (b[k] !== undefined && b[k] !== '' && Number(b[k]) >= 0) setS.run(k, String(Number(b[k])));
  });
  audit(req.user, 'update', 'loyalty', '', JSON.stringify(b));
  res.json({ ok: true, config: settings() });
});

r.get('/customers/:id/tier', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  res.json({ customer: { id: c.id, name: c.name, points: c.points, visits: c.visits, spent: c.spent }, tier: tierOf(c.points) });
});

r.post('/loyalty/redeem', guard('pay'), (req, res) => {
  const { customer_id, points, order_id } = req.body || {};
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(customer_id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  const p = Math.floor(Number(points || 0));
  if (p < 1) return bad(res, 400, 'عدد النقاط مطلوب');
  if (p > c.points) return bad(res, 400, 'النقاط المتاحة ' + c.points);
  const s = settings();
  const value = money(p * Number(s.point_value || 0.05));
  db.prepare('UPDATE customers SET points=points-? WHERE id=?').run(p, c.id);
  db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)').run(c.id, -p, 'redeem', order_id ? 'order:' + order_id : '', now());
  if (order_id) db.prepare('UPDATE orders SET discount=discount+?, discount_type=? WHERE id=?').run(value, 'fixed', Number(order_id));
  res.json({ ok: true, points: p, value, left: c.points - p });
});

r.post('/customers/:id/points', guard('customers'), (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(req.params.id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  const p = Math.round(Number((req.body || {}).points || 0));
  if (!p) return bad(res, 400, 'عدد النقاط مطلوب');
  db.prepare('UPDATE customers SET points=points+? WHERE id=?').run(p, c.id);
  db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)').run(c.id, p, 'manual', '', now());
  res.json({ ok: true, points: c.points + p });
});

// ---------- شرائح العملاء ----------
r.get('/segments', guard('reports'), (req, res) => {
  const days = Number(req.query.days || 30);
  const rows = db.prepare(`SELECT c.id, c.name, c.phone, c.points, c.visits, c.spent,
      COALESCE((SELECT MAX(o.created) FROM orders o WHERE o.customer_id=c.id), c.created) last
    FROM customers c`).all();
  const cut = Date.now() - days * 864e5;
  const seg = { vip: [], regular: [], new: [], lapsed: [] };
  rows.forEach((c) => {
    const last = new Date(c.last).getTime();
    if (c.spent >= 1000) seg.vip.push(c);
    else if (c.visits >= 3) seg.regular.push(c);
    else if (c.visits <= 1) seg.new.push(c);
    if (last < cut) seg.lapsed.push(c);
  });
  const brief = Object.fromEntries(Object.entries(seg).map(([k, v]) => [k, { count: v.length, spend: money(v.reduce((a, x) => a + x.spent, 0)) }]));
  res.json({ days, segments: brief, sample: { vip: seg.vip.slice(0, 5), lapsed: seg.lapsed.slice(0, 5) } });
});

r.get('/campaigns', guard('reports'), (req, res) => {
  // حملات مقترحة من البيانات الفعلية (بدون محتوى مُختلق)
  const s = settings();
  const lapsed = db.prepare(`SELECT COUNT(*) c FROM customers WHERE created < ? AND id NOT IN
    (SELECT customer_id FROM orders WHERE created > ? AND customer_id IS NOT NULL)`).get(new Date(Date.now() - 45 * 864e5).toISOString(), new Date(Date.now() - 30 * 864e5).toISOString()).c;
  const noPoints = db.prepare('SELECT COUNT(*) c FROM customers WHERE points=0 AND visits>0').get().c;
  const top = db.prepare('SELECT COUNT(*) c FROM customers WHERE spent>=1000').get().c;
  res.json({ campaigns: [
    { key: 'winback', title: 'رجّع العملاء الغايبين', audience: 'عملاء مروشوش من ٣٠ يوم', count: lapsed, action: 'كود WELCOME10' },
    { key: 'points', title: 'فعّل نقاط الولاء', audience: 'عملاء عندهم زيارات بدون نقاط', count: noPoints, action: 'ضيف نقاط يدوي' },
    { key: 'vip', title: 'عرض للعملاء الكبار', audience: 'عملاء صرفوا ١٠٠٠+', count: top, action: 'كود SOFRA50' },
  ], tier_thresholds: { silver: Number(s.tier_silver || 300), gold: Number(s.tier_gold || 800) } });
});

// ---------- الإحالات ----------
r.get('/referrals', guard('customers'), (req, res) => {
  res.json({ referrals: db.prepare('SELECT r.*, c.name FROM referrals r LEFT JOIN customers c ON c.id=r.customer_id ORDER BY r.id DESC LIMIT 100').all() });
});

r.post('/referrals', guard('customers'), (req, res) => {
  const { customer_id, invited_phone } = req.body || {};
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(Number(customer_id));
  if (!c) return bad(res, 404, 'العميل غير موجود');
  const phone = String(invited_phone || '').replace(/\s/g, '');
  if (!/^01\d{9}$/.test(phone)) return bad(res, 400, 'رقم المدعو غير صحيح');
  if (db.prepare('SELECT id FROM customers WHERE phone=?').get(phone)) return bad(res, 409, 'الرقم مسجل بالفعل كعميل');
  const code = 'REF' + c.id + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const info = db.prepare('INSERT INTO referrals (customer_id,code,invited_phone,status,created,reward_points) VALUES (?,?,?,?,?,?)')
    .run(c.id, code, phone, 'sent', now(), 50);
  res.status(201).json({ id: info.lastInsertRowid, code, link: '/order?ref=' + code });
});

r.post('/referrals/:id/claim', guard('customers'), (req, res) => {
  const ref = db.prepare('SELECT * FROM referrals WHERE id=?').get(Number(req.params.id));
  if (!ref) return bad(res, 404, 'الإحالة غير موجودة');
  if (ref.status === 'claimed') return bad(res, 409, 'الإحالة اتقبضت قبل كده');
  db.prepare("UPDATE referrals SET status='claimed' WHERE id=?").run(ref.id);
  db.prepare('UPDATE customers SET points=points+? WHERE id=?').run(ref.reward_points, ref.customer_id);
  db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)').run(ref.customer_id, ref.reward_points, 'referral', 'ref:' + ref.id, now());
  res.json({ ok: true, points: ref.reward_points });
});

module.exports = r;
