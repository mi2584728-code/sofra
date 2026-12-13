// المنصة: بحث شامل، نسخة احتياطية، توثيق API، إصدار، فحص صحة، جلسات، حماية
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, now, money, FILE } = require('../db');
const { guard } = require('../mw');
const { settings } = require('../util');

const r = express.Router();
const VERSION = '2.0.0';

// ---------- بحث شامل ----------
r.get('/search', guard(), (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.status(400).json({ error: 'اكتب حرفين على الأقل' });
  const like = '%' + q + '%';
  const out = {
    items: db.prepare('SELECT id,name,price,image FROM items WHERE name LIKE ? OR name_en LIKE ? LIMIT 5').all(like, like),
    orders: db.prepare('SELECT id,no,total,status FROM orders WHERE no LIKE ? LIMIT 5').all(like),
    customers: db.prepare('SELECT id,name,phone FROM customers WHERE name LIKE ? OR phone LIKE ? LIMIT 5').all(like, like),
    ingredients: db.prepare('SELECT id,name,stock,unit FROM ingredients WHERE name LIKE ? LIMIT 5').all(like),
    staff: db.prepare('SELECT id,name,username,role FROM users WHERE name LIKE ? OR username LIKE ? LIMIT 5').all(like, like),
  };
  res.json({ q, total: Object.values(out).reduce((a, x) => a + x.length, 0), ...out });
});

// ---------- نسخة احتياطية ----------
r.get('/backup', guard('reports'), (req, res) => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  const dump = { version: VERSION, at: now(), settings: settings(), tables: {} };
  tables.forEach((t) => { dump.tables[t.name] = db.prepare(`SELECT * FROM ${t.name}`).all(); });
  res.setHeader('content-disposition', 'attachment; filename="sofra-backup-' + new Date().toISOString().slice(0, 10) + '.json"');
  res.json(dump);
});

// ---------- استيراد نسخة احتياطية ----------
r.post('/restore', guard('settings'), (req, res) => {
  const body = req.body || {};
  const known = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name));
  const data = {}; // table -> rows
  if (body.tables && typeof body.tables === 'object') {
    Object.keys(body.tables).forEach((t) => { if (known.has(t) && Array.isArray(body.tables[t])) data[t] = body.tables[t]; });
  } else {
    // الشكل اللي بيطلعه زرار «نسخة احتياطية JSON» في الإعدادات
    const map = { '/items': 'items', '/categories': 'categories', '/customers': 'customers', '/ingredients': 'ingredients', '/users': 'users' };
    Object.keys(map).forEach((k) => {
      const v = body[k];
      const rows = v && (v[map[k]] || v.data);
      if (known.has(map[k]) && Array.isArray(rows)) data[map[k]] = rows;
    });
    const st = body['/settings'] && body['/settings'].settings;
    if (st && typeof st === 'object') data.settings = Object.keys(st).map((k) => ({ key: k, value: String(st[k]) }));
  }
  const tables = Object.keys(data);
  if (!tables.length) return res.status(400).json({ error: 'الملف مش نسخة احتياطية معروفة' });
  const counts = {};
  try {
    const run = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      tables.forEach((t) => db.prepare('DELETE FROM ' + t).run());
      tables.forEach((t) => {
        counts[t] = 0;
        data[t].forEach((row) => {
          if (!row || typeof row !== 'object') return;
          const cols = Object.keys(row).filter((c) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
          if (!cols.length) return;
          db.prepare('INSERT OR REPLACE INTO ' + t + ' (' + cols.join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')')
            .run(...cols.map((c) => (row[c] === undefined ? null : row[c])));
          counts[t]++;
        });
      });
      db.pragma('foreign_keys = ON');
    });
    run();
  } catch (e) {
    try { db.pragma('foreign_keys = ON'); } catch (_) {}
    return res.status(400).json({ error: 'الاستيراد فشل: ' + e.message });
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  res.json({ ok: true, tables: counts, total, at: now() });
});

r.get('/backup/summary', guard('reports'), (req, res) => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  const rows = tables.map((t) => ({ table: t.name, rows: db.prepare(`SELECT COUNT(*) c FROM ${t.name}`).get().c }));
  const size = fs.existsSync(FILE) ? fs.statSync(FILE).size : 0;
  res.json({ tables: rows, total_rows: rows.reduce((a, x) => a + x.rows, 0), db_bytes: size, version: VERSION });
});

// ---------- توثيق API ----------
r.get('/openapi.json', (req, res) => {
  const paths = {};
  ['auth', 'menu', 'orders', 'stock', 'reports', 'growth', 'ops', 'insight', 'platform', 'extras'].forEach((m) => {
    const file = path.join(__dirname, '..', 'routes', m + '.js');
    if (!fs.existsSync(file)) return;
    const src = fs.readFileSync(file, 'utf8');
    const re = /r\.(get|post|put|patch|delete)\('([^']+)'/g;
    let hit;
    while ((hit = re.exec(src))) {
      const method = hit[1];
      const p = '/api' + (m === 'auth' && hit[2] === '/login' ? '/login' : hit[2]);
      paths[p] = paths[p] || {};
      paths[p][method] = { summary: m + ' ' + hit[2], responses: { 200: { description: 'ok' } } };
    }
  });
  // مسارات الموقع العام والطلب أونلاين
  ['../site.js', '../online.js'].forEach((f) => {
    const file = path.join(__dirname, f);
    if (!fs.existsSync(file)) return;
    const src = fs.readFileSync(file, 'utf8');
    const re = /r\.(get|post|put|patch|delete)\('([^']+)'/g;
    let hit;
    while ((hit = re.exec(src))) {
      const p = hit[2].startsWith('/api') ? hit[2] : hit[2];
      paths[p] = paths[p] || {};
      paths[p][hit[1]] = { summary: f + ' ' + hit[2], responses: { 200: { description: 'ok' } } };
    }
  });
  res.json({ openapi: '3.0.0', info: { title: 'سفرة API', version: VERSION, description: 'واجهة نظام إدارة المطعم' }, paths });
});

r.get('/version', (req, res) => res.json({ version: VERSION, name: settings().name, node: process.version, env: process.env.NODE_ENV || 'production' }));

r.get('/security/matrix', guard('staff'), (req, res) => {
  const { ROLES } = require('../util');
  res.json({ roles: Object.entries(ROLES).map(([k, v]) => ({ role: k, areas: v })), areas: [...new Set(Object.values(ROLES).flat())].filter((x) => x !== '*') });
});

r.get('/security/sessions', guard('staff'), (req, res) => {
  const rows = db.prepare(`SELECT s.token, s.created, u.name, u.username FROM sessions s JOIN users u ON u.id=s.user_id ORDER BY s.created DESC LIMIT 50`).all();
  res.json({ count: rows.length, sessions: rows.map((x) => ({ user: x.name, username: x.username, created: x.created, token_tail: x.token.slice(-6) })) });
});

r.post('/security/logout-all', guard('staff'), (req, res) => {
  const userId = Number((req.body || {}).user_id || 0);
  const info = userId ? db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId) : db.prepare('DELETE FROM sessions').run();
  res.json({ ok: true, cleared: info.changes });
});

r.get('/security/audit', guard('reports'), (req, res) => {
  const limit = Math.min(200, Number(req.query.limit || 50));
  const action = req.query.action ? String(req.query.action) : null;
  const rows = action
    ? db.prepare(`SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE a.action=? ORDER BY a.id DESC LIMIT ?`).all(action, limit)
    : db.prepare(`SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT ?`).all(limit);
  res.json({ entries: rows, actions: db.prepare('SELECT action, COUNT(*) c FROM audit GROUP BY action ORDER BY c DESC').all() });
});

// ---------- ترقيم الصفحات ----------
r.get('/paged/orders', guard(), (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const size = Math.min(100, Math.max(5, Number(req.query.size || 20)));
  const total = db.prepare('SELECT COUNT(*) c FROM orders').get().c;
  const rows = db.prepare('SELECT id,no,type,status,total,created FROM orders ORDER BY id DESC LIMIT ? OFFSET ?').all(size, (page - 1) * size);
  res.json({ page, size, total, pages: Math.ceil(total / size), rows });
});

module.exports = r;
