// تسجيل الدخول، الموظفون، الورديات، الحضور، سجل التغييرات
const express = require('express');
const crypto = require('crypto');
const { db, hash, now } = require('../db');
const { audit, settings, arNum } = require('../util');
const { user, guard } = require('../mw');

const r = express.Router();
// مصروفات الوردية: المرتبط بيها + القديم اللي مالوش وردية على أول وردية في اليوم
function shiftExpenses(shift) {
  if (!shift) return 0;
  const first = db.prepare('SELECT id FROM shifts WHERE substr(opened_at,1,10)=substr(?,1,10) ORDER BY id LIMIT 1').get(shift.opened_at);
  const v = db.prepare('SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE shift_id=? OR (shift_id IS NULL AND ?=?)')
    .get(shift.id, first ? first.id : -1, shift.id).v;
  return Math.round(Number(v || 0) * 100) / 100;
}
const printClean = (x) => String(x == null ? '' : x)
  .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
  .replace(/\s{2,}/g, ' ').trim();

// محاولات الدخول الفاشلة: متخزنة في قاعدة البيانات عشان تشتغل عبر كل النسخ
r.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const ip = String(req.headers['x-forwarded-for'] || req.ip || 'x').split(',')[0].trim();
  const key = ip + ':' + String(username || '');
  const rec = db.prepare('SELECT * FROM login_fails WHERE key=?').get(key) || { n: 0, until: null };
  if (rec.until && new Date(rec.until).getTime() > Date.now()) {
    return res.status(429).json({ error: 'محاولات كتير — جرّب بعد ' + Math.ceil((new Date(rec.until).getTime() - Date.now()) / 60000) + ' دقيقة' });
  }
  const u = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(String(username || '').trim());
  if (!u || u.pass !== hash(String(password || ''))) {
    const n = (rec.n || 0) + 1;
    const until = n >= 8 ? new Date(Date.now() + 5 * 60000).toISOString() : null;
    db.prepare('INSERT INTO login_fails (key,n,until) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET n=excluded.n, until=excluded.until')
      .run(key, until ? 0 : n, until);
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  }
  db.prepare('DELETE FROM login_fails WHERE key=?').run(key);
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token,user_id,created) VALUES (?,?,?)').run(token, u.id, now());
  audit(u, 'login', 'user', u.id, u.name);
  res.setHeader('Set-Cookie', `sofra=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  res.json({ user: { id: u.id, name: u.name, username: u.username, role: u.role } });
});

r.post('/logout', (req, res) => {
  const raw = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith('sofra='));
  if (raw) db.prepare('DELETE FROM sessions WHERE token=?').run(raw.slice(6));
  res.setHeader('Set-Cookie', 'sofra=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

r.get('/me', guard(), (req, res) => res.json({ user: req.user }));

r.get('/users', guard('staff'), (req, res) => {
  res.json({ users: db.prepare('SELECT id,name,username,role,phone,active,created FROM users ORDER BY id').all() });
});

r.post('/users', guard('staff'), (req, res) => {
  const { name, username, password, role, phone } = req.body || {};
  if (!name || !username || !password || !role) return res.status(400).json({ error: 'الاسم واسم المستخدم وكلمة المرور والدور مطلوبون' });
  if (!['owner', 'manager', 'cashier', 'waiter', 'kitchen', 'store'].includes(role)) return res.status(400).json({ error: 'دور غير معروف' });
  if (db.prepare('SELECT id FROM users WHERE username=?').get(username)) return res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل' });
  const info = db.prepare('INSERT INTO users (name,username,pass,role,phone,created) VALUES (?,?,?,?,?,?)')
    .run(name, username, hash(password), role, phone || '', now());
  audit(req.user, 'create', 'user', info.lastInsertRowid, name);
  res.status(201).json({ id: info.lastInsertRowid });
});

r.put('/users/:id', guard('staff'), (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'الموظف غير موجود' });
  const { name, role, phone, password, active } = req.body || {};
  db.prepare('UPDATE users SET name=?, role=?, phone=?, active=? WHERE id=?')
    .run(name || u.name, role || u.role, phone ?? u.phone, active === undefined ? u.active : (active ? 1 : 0), u.id);
  if (password) db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(password), u.id);
  audit(req.user, 'update', 'user', u.id, name || u.name);
  res.json({ ok: true });
});

r.delete('/users/:id', guard('staff'), (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'لا يمكنك حذف حسابك' });
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id);
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  audit(req.user, 'delete', 'user', req.params.id, '');
  res.json({ ok: true });
});

r.get('/shifts', guard('shifts'), (req, res) => {
  res.json({ shifts: db.prepare('SELECT s.*, u.name staff FROM shifts s LEFT JOIN users u ON u.id=s.user_id ORDER BY s.id DESC LIMIT 40').all() });
});

r.get('/shifts/current', guard(), (req, res) => {
  const row = db.prepare('SELECT s.*, u.name staff FROM shifts s LEFT JOIN users u ON u.id=s.user_id WHERE s.closed_at IS NULL ORDER BY s.id DESC LIMIT 1').get();
  res.json({ shift: row || null });
});

r.post('/shifts/open', guard('shifts'), (req, res) => {
  if (db.prepare('SELECT id FROM shifts WHERE closed_at IS NULL').get()) return res.status(409).json({ error: 'هناك وردية مفتوحة بالفعل' });
  const float = Number(req.body.opening || 0);
  const info = db.prepare('INSERT INTO shifts (user_id,opened_at,opening) VALUES (?,?,?)').run(req.user.id, now(), float);
  audit(req.user, 'open-shift', 'shift', info.lastInsertRowid, String(float));
  res.status(201).json({ id: info.lastInsertRowid });
});

r.get('/shifts/:id/summary', guard('shifts'), (req, res) => {
  const s = db.prepare('SELECT sh.*, COALESCE(u.name, \'\') staff FROM shifts sh LEFT JOIN users u ON u.id=sh.user_id WHERE sh.id=?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'الوردية غير موجودة' });
  const end = s.closed_at || now();
  const pay = db.prepare(`SELECT p.method, COALESCE(SUM(p.amount),0) total, COUNT(*) n FROM payments p
    JOIN orders o ON o.id=p.order_id WHERE o.closed_at BETWEEN ? AND ? GROUP BY p.method`).all(s.opened_at, end);
  const sales = db.prepare('SELECT COALESCE(SUM(total),0) v, COUNT(*) n FROM orders WHERE closed_at BETWEEN ? AND ?').get(s.opened_at, end);
  const expenses = shiftExpenses(s);
  const cash = (pay.find((p) => p.method === 'cash') || { total: 0 }).total;
  res.json({ shift: s, by_method: pay, sales, expenses, cash_sales: cash, expected_cash: Math.round((s.opening + cash - expenses) * 100) / 100 });
});

// تقرير تقفيل الوردية — ورقة 80mm للطباعة
r.get('/shifts/:id/report', guard('shifts'), (req, res) => {
  const s = db.prepare('SELECT sh.*, COALESCE(u.name, \'\') staff FROM shifts sh LEFT JOIN users u ON u.id=sh.user_id WHERE sh.id=?').get(req.params.id);
  if (!s) return res.status(404).send('الوردية غير موجودة');
  const end = s.closed_at || now();
  const pay = db.prepare(`SELECT p.method, COALESCE(SUM(p.amount),0) total, COUNT(*) n FROM payments p
    JOIN orders o ON o.id=p.order_id WHERE o.closed_at BETWEEN ? AND ? GROUP BY p.method`).all(s.opened_at, end);
  const sales = db.prepare('SELECT COALESCE(SUM(total),0) v, COUNT(*) n FROM orders WHERE closed_at BETWEEN ? AND ?').get(s.opened_at, end);
  const expenses = shiftExpenses(s);
  const cash = (pay.find((x) => x.method === 'cash') || { total: 0 }).total;
  const expected = Math.round((s.opening + cash - expenses) * 100) / 100;
  const st = settings();
  const nm = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة' };
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير وردية ${s.id}</title><style>
  @page{size:80mm auto;margin:0}html,body{margin:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:14px;margin:0 0 2px;text-align:center}.c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}.row{display:flex;justify-content:space-between;gap:6px}
  table{width:100%;border-collapse:collapse}td{padding:1.5px 0}.b td{font-weight:800;border-top:1px solid #000;padding-top:4px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}}</style></head><body>
  <h1>${printClean(st.name)}</h1>
  <div class="c sm">تقرير تقفيل وردية</div><div class="hr"></div>
  <div class="row"><span>الوردية</span><span>#${arNum(s.id, 0)}</span></div>
  <div class="row"><span>الموظف</span><span>${s.staff || '—'}</span></div>
  <div class="row"><span>الفتح</span><span>${new Date(s.opened_at).toLocaleString('ar-EG')}</span></div>
  <div class="row"><span>الإغلاق</span><span>${s.closed_at ? new Date(s.closed_at).toLocaleString('ar-EG') : 'مفتوحة'}</span></div>
  <div class="hr"></div>
  <div class="row"><span>عدد الطلبات</span><span>${arNum(sales.n, 0)}</span></div>
  <div class="row"><span>إجمالي المبيعات</span><span>${arNum(sales.v)}</span></div>
  ${pay.map((x) => `<div class="row"><span>${nm[x.method] || x.method} (${arNum(x.n, 0)})</span><span>${arNum(x.total)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="row"><span>عهدة البداية</span><span>${arNum(s.opening)}</span></div>
  <div class="row"><span>مصروفات</span><span>-${Number(expenses).toFixed(2)}</span></div>
  <div class="row b"><span>المتوقع في الدرج</span><span>${expected.toFixed(2)}</span></div>
  ${s.counted !== null ? `<div class="row"><span>المعدود فعليًا</span><span>${Number(s.counted).toFixed(2)}</span></div>
  <div class="row b"><span>الفرق</span><span>${Number(s.diff).toFixed(2)}</span></div>` : ''}
  ${s.note ? `<div class="hr"></div><div class="sm">ملاحظات: ${s.note}</div>` : ''}
  <div class="hr"></div><div class="c sm">${new Date().toLocaleString('ar-EG')}</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

r.post('/shifts/:id/close', guard('shifts'), (req, res) => {
  const s = db.prepare('SELECT * FROM shifts WHERE id=?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'الوردية غير موجودة' });
  if (s.closed_at) return res.status(409).json({ error: 'الوردية مغلقة بالفعل' });
  const counted = Number(req.body.counted || 0);
  const sum = db.prepare('SELECT COALESCE(SUM(p.amount),0) v FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.method=? AND o.closed_at BETWEEN ? AND ?')
    .get('cash', s.opened_at, now()).v;
  // نفس قاعدة ملخص الوردية بالظبط: مصروفات الوردية دي (أو مصروفات من غير وردية محسوبة على أول وردية في اليوم)
  // قبل كده كان بيجمع كل مصروفات اليوم، فالفرق كان بيطلع غلط لو فيه أكتر من وردية في نفس اليوم
  const expenses = shiftExpenses(s);
  const expected = Math.round((s.opening + sum - expenses) * 100) / 100;
  const diff = Math.round((counted - expected) * 100) / 100;
  db.prepare('UPDATE shifts SET closed_at=?, counted=?, expected=?, diff=?, note=? WHERE id=?')
    .run(now(), counted, expected, diff, req.body.note || '', s.id);
  audit(req.user, 'close-shift', 'shift', s.id, 'counted=' + counted);
  res.json({ ok: true, expected, counted, diff });
});

r.get('/attendance', guard('staff'), (req, res) => {
  const day = req.query.day || new Date().toISOString().slice(0, 10);
  res.json({ day, rows: db.prepare('SELECT a.*, u.name FROM attendance a JOIN users u ON u.id=a.user_id WHERE a.day=? ORDER BY a.id').all(day) });
});

r.post('/attendance/checkin', guard(), (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  if (db.prepare('SELECT id FROM attendance WHERE user_id=? AND day=? AND out_at IS NULL').get(req.user.id, day)) {
    return res.status(409).json({ error: 'أنت مسجل حضور بالفعل' });
  }
  const info = db.prepare('INSERT INTO attendance (user_id,day,in_at) VALUES (?,?,?)').run(req.user.id, day, now());
  res.status(201).json({ id: info.lastInsertRowid });
});

r.post('/attendance/checkout', guard(), (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  const open = db.prepare('SELECT * FROM attendance WHERE user_id=? AND day=? AND out_at IS NULL').get(req.user.id, day);
  if (!open) return res.status(404).json({ error: 'لا يوجد تسجيل حضور مفتوح' });
  const hours = Math.round(((Date.now() - new Date(open.in_at)) / 3600e3) * 100) / 100;
  db.prepare('UPDATE attendance SET out_at=?, hours=? WHERE id=?').run(now(), hours, open.id);
  res.json({ ok: true, hours });
});

r.get('/audit', guard('reports'), (req, res) => {
  // آخر ٢٠٠ عملية + الإجمالي، عشان الشاشات والفحص يقدروا يقيسوا النمو
  const limit = Math.min(500, Number(req.query.limit || 200));
  res.json({
    total: db.prepare('SELECT COUNT(*) c FROM audit').get().c,
    rows: db.prepare('SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT ?').all(limit),
  });
});

module.exports = r;
