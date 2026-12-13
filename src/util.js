// أدوات مشتركة: جلسات، صلاحيات، حساب الفاتورة، سجل التغييرات
const { db, money, now } = require('./db');

const ROLES = {
  owner: ['*'], manager: ['*'],
  cashier: ['orders', 'pay', 'customers', 'cash', 'menu:read', 'tables', 'delivery', 'shifts'],
  waiter: ['orders', 'tables', 'menu:read', 'customers', 'delivery'],
  kitchen: ['kitchen', 'menu:read'],
  store: ['stock', 'purchases', 'suppliers'], // المخزن مايشوفش تقارير مالية — قرار المالك
};
const can = (role, area) => (ROLES[role] || []).includes('*') || (ROLES[role] || []).includes(area);

function settings() {
  const out = {};
  db.prepare('SELECT key,value FROM settings').all().forEach((r) => { out[r.key] = r.value; });
  return out;
}

function audit(user, action, entity, entityId, detail) {
  db.prepare('INSERT INTO audit (user_id,action,entity,entity_id,detail,created) VALUES (?,?,?,?,?,?)')
    .run(user ? user.id : null, action, entity || '', String(entityId || ''), detail || '', now());
}

function nextNo(prefix, table, col) {
  const row = db.prepare(`SELECT ${col} v FROM ${table} ORDER BY id DESC LIMIT 1`).get();
  const n = row && row.v ? Number(String(row.v).replace(/\D/g, '')) : 1000;
  return prefix + '-' + (n + 1);
}

// إعادة حساب إجماليات الطلب من بنوده والإعدادات
function recalc(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (!o) return null;
  const s = settings();
  const items = db.prepare("SELECT * FROM order_items WHERE order_id=? AND status<>'void'").all(orderId);
  const subtotal = money(items.reduce((a, it) => a + it.price * it.qty, 0));
  const disc = o.discount_type === 'percent' ? money(subtotal * (o.discount || 0) / 100) : money(o.discount || 0);
  const base = money(subtotal - Math.min(disc, subtotal));
  const service = o.type === 'dine_in' ? money(base * Number(s.service || 0) / 100) : 0;
  const tax = money((base + service) * Number(s.tax || 0) / 100);
  const total = money(base + service + tax + Number(o.delivery_fee || 0) + Number(o.tip || 0));
  const paid = money(db.prepare('SELECT COALESCE(SUM(amount),0) v FROM payments WHERE order_id=?').get(orderId).v);
  db.prepare(`UPDATE orders SET subtotal=?, discount_amount=?, service=?, tax=?, total=?, paid=? WHERE id=?`)
    .run(subtotal, Math.min(disc, subtotal), service, tax, total, paid, orderId);
  return { ...o, subtotal, service, tax, total, paid, discount_amount: Math.min(disc, subtotal) };
}

// خصم المكوّنات من المخزون عند بيع صنف
function deductStock(orderId, userId) {
  const lines = db.prepare('SELECT item_id,qty FROM order_items WHERE order_id=?').all(orderId);
  const rec = db.prepare('SELECT ingredient_id,qty FROM recipes WHERE item_id=?');
  const upd = db.prepare('UPDATE ingredients SET stock=stock-? WHERE id=?');
  const mv = db.prepare('INSERT INTO stock_moves (ingredient_id,qty,kind,ref,user_id,created) VALUES (?,?,?,?,?,?)');
  lines.forEach((l) => rec.all(l.item_id).forEach((r) => {
    upd.run(r.qty * l.qty, r.ingredient_id);
    mv.run(r.ingredient_id, -r.qty * l.qty, 'sale', 'order:' + orderId, userId, now());
  }));
}

// إصدار الأصول: بيتحسب من تاريخ تعديل الملفات، فالمتصفح بياخد النسخة الجديدة بعد كل نشر
function assetVersion() {
  // رقم كوميت النشر لو متاح — بيضمن إن اسم الملف يتغير مع كل نشر
  const sha = (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || '').trim();
  if (sha) return sha.slice(0, 8);
  const fs = require('fs');
  const path = require('path');
  const base = path.join(__dirname, '..', 'public');
  let v = 0;
  ['app.js', 'round2.js', 'style.css', 'site.css'].forEach((f) => {
    try { v = Math.max(v, fs.statSync(path.join(base, f)).mtimeMs); } catch (e) { /* تجاهل */ }
  });
  return String(Math.round(v / 1000));
}

const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
// أرقام عربية-هندية بفاصلة عشرية عربية — كل مستند مطبوع بيعدي من هنا
function arNum(v, dec = 2) {
  const n = Number(v || 0);
  const txt = dec === 0 ? String(Math.round(n)) : n.toFixed(dec);
  // الفاصل العشري نقطة لاتينية: الرمز العربي ٫ بيرسم شعرة مش باينة في خطوط كتير
  return txt.replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}
const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
// تاريخ مقروء بدون لبس: ١٣ ديسمبر ٢٠٢٦ بدل 2026-12-13
function arDay(iso) {
  const d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return String(iso || '');
  return arNum(d.getDate(), 0) + ' ' + AR_MONTHS[d.getMonth()] + ' ' + arNum(d.getFullYear(), 0);
}
module.exports = { ROLES, can, settings, audit, nextNo, recalc, deductStock, assetVersion, arNum, arDay };
