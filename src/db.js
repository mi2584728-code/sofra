// قاعدة بيانات سفرة: الجداول والبيانات الأولية
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const FILE = process.env.SOFRA_DB || path.join(__dirname, '..', 'data', 'sofra.db');
fs.mkdirSync(path.dirname(FILE), { recursive: true });
const db = new Database(FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS printers (id INTEGER PRIMARY KEY, name TEXT, kind TEXT DEFAULT 'receipt', station TEXT, active INTEGER DEFAULT 1, created TEXT);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, username TEXT UNIQUE, pass TEXT, role TEXT, phone TEXT, active INTEGER DEFAULT 1, created TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER, created TEXT);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT, name_en TEXT, icon TEXT, color TEXT, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, cat_id INTEGER, name TEXT, name_en TEXT, desc TEXT, price REAL, cost REAL, image TEXT, station TEXT, prep INTEGER, calories INTEGER, tags TEXT, active INTEGER DEFAULT 1, sold INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS mod_groups (id INTEGER PRIMARY KEY, name TEXT, min_pick INTEGER DEFAULT 0, max_pick INTEGER DEFAULT 1, required INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS modifiers (id INTEGER PRIMARY KEY, group_id INTEGER, name TEXT, price REAL DEFAULT 0);
CREATE TABLE IF NOT EXISTS item_mods (item_id INTEGER, group_id INTEGER, PRIMARY KEY (item_id, group_id));
CREATE TABLE IF NOT EXISTS tables (id INTEGER PRIMARY KEY, name TEXT, zone TEXT, seats INTEGER, status TEXT DEFAULT 'free', x INTEGER, y INTEGER, shape TEXT);
CREATE TABLE IF NOT EXISTS reservations (id INTEGER PRIMARY KEY, name TEXT, phone TEXT, guests INTEGER, at TEXT, table_id INTEGER, status TEXT DEFAULT 'booked', note TEXT);
CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT, phone TEXT UNIQUE, address TEXT, area TEXT, points INTEGER DEFAULT 0, visits INTEGER DEFAULT 0, spent REAL DEFAULT 0, note TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS zones (id INTEGER PRIMARY KEY, name TEXT, fee REAL DEFAULT 0, min_order REAL DEFAULT 0, eta INTEGER DEFAULT 30);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, no TEXT, type TEXT, table_id INTEGER, customer_id INTEGER, staff_id INTEGER, shift_id INTEGER, status TEXT DEFAULT 'open', guests INTEGER DEFAULT 1, subtotal REAL DEFAULT 0, discount REAL DEFAULT 0, discount_type TEXT DEFAULT 'percent', discount_amount REAL DEFAULT 0, service REAL DEFAULT 0, tax REAL DEFAULT 0, delivery_fee REAL DEFAULT 0, tip REAL DEFAULT 0, total REAL DEFAULT 0, paid REAL DEFAULT 0, pay_method TEXT, note TEXT, address TEXT, zone_id INTEGER, created TEXT, closed_at TEXT);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY, order_id INTEGER, item_id INTEGER, name TEXT, qty REAL, price REAL, cost REAL, note TEXT, mods TEXT, status TEXT DEFAULT 'new', station TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY, order_id INTEGER, method TEXT, amount REAL, ref TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS shifts (id INTEGER PRIMARY KEY, user_id INTEGER, opened_at TEXT, closed_at TEXT, opening REAL DEFAULT 0, counted REAL, expected REAL, diff REAL, note TEXT);
CREATE TABLE IF NOT EXISTS attendance (id INTEGER PRIMARY KEY, user_id INTEGER, day TEXT, in_at TEXT, out_at TEXT, hours REAL);
CREATE TABLE IF NOT EXISTS ingredients (id INTEGER PRIMARY KEY, name TEXT, unit TEXT, stock REAL DEFAULT 0, min_stock REAL DEFAULT 0, cost REAL DEFAULT 0, supplier_id INTEGER);
CREATE TABLE IF NOT EXISTS recipes (item_id INTEGER, ingredient_id INTEGER, qty REAL, PRIMARY KEY (item_id, ingredient_id));
CREATE TABLE IF NOT EXISTS stock_moves (id INTEGER PRIMARY KEY, ingredient_id INTEGER, qty REAL, kind TEXT, ref TEXT, user_id INTEGER, created TEXT);
CREATE TABLE IF NOT EXISTS suppliers (id INTEGER PRIMARY KEY, name TEXT, phone TEXT, address TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS purchases (id INTEGER PRIMARY KEY, no TEXT, supplier_id INTEGER, day TEXT, total REAL DEFAULT 0, status TEXT DEFAULT 'pending', note TEXT);
CREATE TABLE IF NOT EXISTS purchase_items (id INTEGER PRIMARY KEY, purchase_id INTEGER, ingredient_id INTEGER, qty REAL, cost REAL);
CREATE TABLE IF NOT EXISTS waste (id INTEGER PRIMARY KEY, ingredient_id INTEGER, qty REAL, reason TEXT, user_id INTEGER, created TEXT);
CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY, title TEXT, amount REAL, category TEXT, day TEXT, user_id INTEGER, note TEXT, shift_id INTEGER);
CREATE TABLE IF NOT EXISTS deliveries (id INTEGER PRIMARY KEY, order_id INTEGER, driver_id INTEGER, zone_id INTEGER, address TEXT, phone TEXT, status TEXT DEFAULT 'new', dispatched_at TEXT, delivered_at TEXT);
CREATE TABLE IF NOT EXISTS loyalty (id INTEGER PRIMARY KEY, customer_id INTEGER, points INTEGER, kind TEXT, ref TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT, entity TEXT, entity_id TEXT, detail TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS coupons (id INTEGER PRIMARY KEY, code TEXT UNIQUE, kind TEXT DEFAULT 'percent', value REAL DEFAULT 0,
  min_subtotal REAL DEFAULT 0, expires TEXT, max_uses INTEGER DEFAULT 0, used INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT);
CREATE TABLE IF NOT EXISTS rota (id INTEGER PRIMARY KEY, user_id INTEGER, day TEXT, start TEXT, end TEXT, role TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS checklists (id INTEGER PRIMARY KEY, kind TEXT, title TEXT, items TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS checklist_runs (id INTEGER PRIMARY KEY, checklist_id INTEGER, user_id INTEGER, day TEXT, done TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS announcements (id INTEGER PRIMARY KEY, title TEXT, body TEXT, user_id INTEGER, created TEXT, pinned INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS stock_counts (id INTEGER PRIMARY KEY, day TEXT, user_id INTEGER, status TEXT DEFAULT 'open', note TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS stock_count_lines (id INTEGER PRIMARY KEY, count_id INTEGER, ingredient_id INTEGER, expected REAL, counted REAL, diff REAL);
CREATE TABLE IF NOT EXISTS referrals (id INTEGER PRIMARY KEY, customer_id INTEGER, code TEXT UNIQUE, invited_phone TEXT, status TEXT DEFAULT 'sent', created TEXT, reward_points INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS waitlist (id INTEGER PRIMARY KEY, name TEXT, phone TEXT, guests INTEGER, status TEXT DEFAULT 'waiting', note TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS rate_hits (id INTEGER PRIMARY KEY, ip TEXT, ts TEXT);
CREATE TABLE IF NOT EXISTS rate_keys (key TEXT, ts TEXT);
CREATE INDEX IF NOT EXISTS ix_rate_keys ON rate_keys(key, ts);
CREATE TABLE IF NOT EXISTS login_fails (key TEXT PRIMARY KEY, n INTEGER DEFAULT 0, until TEXT);
CREATE TABLE IF NOT EXISTS printers (id INTEGER PRIMARY KEY, name TEXT, kind TEXT, station TEXT, active INTEGER DEFAULT 1);
`;
db.exec(SCHEMA);

function hash(p) { return crypto.createHash('sha256').update('sofra:' + p).digest('hex'); }
function now(d) { return (d ? new Date(d) : new Date()).toISOString(); }
function money(n) { return Math.round(Number(n || 0) * 100) / 100; }
// ترحيل: عمود shift_id للمصروفات (لو الداتابيز قديمة)
try { db.exec('ALTER TABLE expenses ADD COLUMN shift_id INTEGER'); } catch (e) { /* موجود بالفعل */ }

module.exports = { db, hash, now, money, FILE };
