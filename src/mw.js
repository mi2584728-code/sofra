// الوسيط: قراءة الجلسة من الكوكي وتحديد صلاحية المستخدم
const { db } = require('./db');
const { can } = require('./util');

function user(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map((c) => c.trim()).find((c) => c.startsWith('sofra='));
  if (!hit) return null;
  const token = hit.slice(6);
  const row = db.prepare(`SELECT u.id,u.name,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND u.active=1 AND s.created > ?`).get(token, new Date(Date.now() - 7 * 864e5).toISOString());
  return row || null;
}

function guard(area) {
  return (req, res, next) => {
    const u = user(req);
    if (!u) return res.status(401).json({ error: 'سجّل الدخول أولًا' });
    if (area && !can(u.role, area)) return res.status(403).json({ error: 'لا تملك صلاحية لهذا الإجراء' });
    req.user = u;
    next();
  };
}

module.exports = { user, guard };
