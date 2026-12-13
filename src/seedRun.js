// زرع البيانات: يُنفّذ تلقائيًا من server.js عند الإقلاع إن كانت القاعدة فارغة
const { db, hash, money } = require('./db');
const { settings } = require('./util');
const S = require('./seed');
const photos = require('./photos');

const iso = (d) => new Date(d).toISOString();
const day = (offset) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);

function seedBase() {
  if (db.prepare('SELECT COUNT(*) c FROM items').get().c > 0) return false;
  const tx = db.transaction(() => {
    const setS = db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)');
    Object.entries(S.SETTINGS).forEach(([k, v]) => setS.run(k, String(v)));
    const insCat = db.prepare('INSERT INTO categories (name,name_en,icon,color,sort) VALUES (?,?,?,?,?)');
    S.CATS.forEach((c, i) => insCat.run(c[0], c[1], c[2], c[3], i + 1));
    const insItem = db.prepare('INSERT INTO items (cat_id,name,name_en,price,cost,image,station,prep,tags,desc) VALUES (?,?,?,?,?,?,?,?,?,?)');
    S.ITEMS.forEach((r) => {
      const cat = Number(r[0]);
      const station = [1, 2, 6].includes(cat) ? 'cold' : ([5, 7, 8].includes(cat) ? 'bar' : 'hot');
      insItem.run(cat, r[1], r[2], Number(r[3]), Number(r[4]), photos.path(r[2]) || r[5], station, Number(r[6]), '', S.DESCS[r[1]] || r[1]);
    });
    const insG = db.prepare('INSERT INTO mod_groups (name,min_pick,max_pick,required) VALUES (?,?,?,?)');
    S.GROUPS.forEach((g) => insG.run(g[0], Number(g[1]), Number(g[2]), Number(g[3])));
    const insM = db.prepare('INSERT INTO modifiers (group_id,name,price) VALUES (?,?,?)');
    S.MODS.forEach((m) => insM.run(Number(m[0]), m[1], Number(m[2])));
    const insIM = db.prepare('INSERT INTO item_mods (item_id,group_id) VALUES (?,?)');
    db.prepare('SELECT id,cat_id FROM items').all().forEach((it) => {
      if ([7, 8].includes(it.cat_id)) { insIM.run(it.id, 1); insIM.run(it.id, 5); }
      if ([3, 5].includes(it.cat_id)) { insIM.run(it.id, 2); insIM.run(it.id, 3); insIM.run(it.id, 4); }
      if (it.cat_id === 4) insIM.run(it.id, 2);
    });
    const insT = db.prepare('INSERT INTO tables (name,zone,seats,status,x,y,shape) VALUES (?,?,?,?,?,?,?)');
    for (let i = 1; i <= 12; i++) insT.run('ط' + i, 'الصالة الرئيسية', i <= 6 ? 4 : 2, 'free', ((i - 1) % 4) * 130 + 40, Math.floor((i - 1) / 4) * 120 + 40, 'square');
    for (let i = 1; i <= 5; i++) insT.run('تر' + i, 'التراس', 4, 'free', ((i - 1) % 3) * 130 + 40, Math.floor((i - 1) / 3) * 120 + 40, 'round');
    insT.run('ر١', 'كبار الزوار', 8, 'free', 40, 40, 'round');
    insT.run('ر٢', 'كبار الزوار', 10, 'free', 180, 40, 'round');
    insT.run('ر٣', 'كبار الزوار', 6, 'free', 320, 40, 'square');
    const insZ = db.prepare('INSERT INTO zones (name,fee,min_order,eta) VALUES (?,?,?,?)');
    S.ZONES.forEach((z) => insZ.run(z[0], Number(z[1]), Number(z[2]), Number(z[3])));
    const insCoupon = db.prepare('INSERT INTO coupons (code,kind,value,min_subtotal,expires,max_uses,active,note) VALUES (?,?,?,?,?,?,1,?)');
    [['WELCOME10','percent',10,100,'2027-12-31',0,'خصم ترحيبي ١٠٪'],
     ['SOFRA50','fixed',50,200,'2027-06-30',200,'خصم ٥٠ جنيه على ٢٠٠'],
     ['FREEDEL','fixed',25,150,'2027-03-31',0,'يغطي فرق التوصيل'],
     ['RAMADAN15','percent',15,250,'2027-04-30',500,'عرض رمضان'],
     ['EXPIRED','percent',20,0,'2024-01-01',0,'كود منتهي للاختبار']]
      .forEach((c) => insCoupon.run(c[0], c[1], c[2], c[3], c[4], c[5], c[6]));
    const insU = db.prepare('INSERT INTO users (name,username,pass,role,phone,created) VALUES (?,?,?,?,?,?)');
    S.STAFF.forEach((s) => insU.run(s[0], s[1], hash(s[2]), s[3], s[4], iso(Date.now())));
    const insSup = db.prepare('INSERT INTO suppliers (name,phone,address,note) VALUES (?,?,?,?)');
    S.SUPPLIERS.forEach((s) => insSup.run(s[0], s[1], s[2], s[3]));
    const insIng = db.prepare('INSERT INTO ingredients (name,unit,stock,min_stock,cost,supplier_id) VALUES (?,?,?,?,?,?)');
    S.ING.forEach((r) => insIng.run(r[0], r[1], Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5])));
    const insR = db.prepare('INSERT OR IGNORE INTO recipes (item_id,ingredient_id,qty) VALUES (?,?,?)');
    S.RECIPES.forEach((r) => insR.run(Number(r[0]), Number(r[1]), Number(r[2])));
    const insC = db.prepare('INSERT INTO customers (name,phone,address,area,points,visits,spent,created) VALUES (?,?,?,?,0,0,0,?)');
    S.CUSTOMERS.forEach((c) => insC.run(c[0], c[1], c[2], c[3], iso(Date.now())));
    const insChk = db.prepare('INSERT INTO checklists (kind,title,items,active) VALUES (?,?,?,1)');
    [['open','فتح المطعم',['تشغيل الأنوار والتكييف','فحص درجات حرارة الثلاجات','تجهيز محطة السلطات','تعبئة الثلج والليمون','مراجعة الحجوزات','فتح وردية الكاشير']],
     ['close','تقفيل المطعم',['إغلاق الطلبات المفتوحة','تنظيف الشواية','تغطية وتخزين الأكل','تسليم الخزنة والوردية','تفريغ القمامة','إطفاء الأجهزة']],
     ['open','فحص الجودة اليومي',['تذوق صلصة الطماطم','فحص طزاجة الخضار','مراجعة المخزون الناقص']]]
      .forEach((c) => insChk.run(c[0], c[1], JSON.stringify(c[2])));
    const insRo = db.prepare('INSERT INTO rota (user_id,day,start,end,role,note) VALUES (?,?,?,?,?,?)');
    [['2026-12-13','12:00','20:00'],['2026-12-13','16:00','00:00'],['2026-12-14','12:00','20:00'],['2026-12-14','18:00','02:00']]
      .forEach((x, i) => insRo.run([1, 2, 3, 4][i], x[0], x[1], x[2], 'shift', ''));
    const insAn = db.prepare('INSERT INTO announcements (title,body,user_id,created,pinned) VALUES (?,?,?,?,?)');
    insAn.run('مراجعة أسعار المنيو', 'نراجع أسعار المشاوي الأسبوع الجاي قبل ما نطبع المنيو الجديد.', 1, iso(Date.now()), 1);
    insAn.run('صيانة الشواية', 'الشواية الكبيرة هتتقفل للصيانة يوم الاتنين من ١٠ لـ ١٢ الصبح.', 2, iso(Date.now()), 0);
    const insPr = db.prepare('INSERT INTO printers (name,kind,station) VALUES (?,?,?)');
    [['طابعة الكاشير', 'receipt', 'cashier'], ['طابعة المطبخ', 'kitchen', 'hot'], ['طابعة البار', 'kitchen', 'bar']].forEach((p) => insPr.run(p[0], p[1], p[2]));
  });
  tx();
  return true;
}

function seedHistory() {
  if (db.prepare("SELECT COUNT(*) c FROM orders WHERE status='closed'").get().c > 0) return false;
  const items = db.prepare('SELECT * FROM items').all();
  const waiters = db.prepare("SELECT id FROM users WHERE role='waiter'").all().map((u) => u.id);
  const cashier = db.prepare("SELECT id FROM users WHERE role='cashier'").get().id;
  let s = 7;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const tax = 14, svc = 12;
  let counter = 0;
  const insO = db.prepare(`INSERT INTO orders (no,type,table_id,customer_id,staff_id,status,guests,subtotal,discount,discount_amount,discount_type,service,tax,delivery_fee,tip,total,paid,pay_method,created,closed_at)
    VALUES (@no,@type,@table_id,@customer_id,@staff_id,'closed',@guests,@subtotal,@discount,@discount,'amount',@service,@tax,@delivery_fee,@tip,@total,@total,@pay_method,@created,@closed_at)`);
  const insOI = db.prepare('INSERT INTO order_items (order_id,item_id,name,qty,price,cost,mods,status,station,created) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const insP = db.prepare('INSERT INTO payments (order_id,method,amount,created) VALUES (?,?,?,?)');
  const tx = db.transaction(() => {
    for (let d = 21; d >= 0; d--) {
      const per = 3 + Math.floor(rnd() * 6);
      for (let k = 0; k < per; k++) {
        const at = new Date(Date.now() - d * 864e5);
        at.setHours(11 + Math.floor(rnd() * 11), Math.floor(rnd() * 59), 0, 0);
        const type = rnd() < 0.6 ? 'dine_in' : (rnd() < 0.55 ? 'takeaway' : 'delivery');
        const picks = 1 + Math.floor(rnd() * 4);
        const lines = [];
        let sub = 0;
        for (let p = 0; p < picks; p++) {
          const it = items[Math.floor(rnd() * items.length)];
          const qty = 1 + Math.floor(rnd() * 3);
          lines.push([it.id, it.name, qty, it.price, it.cost, it.station]);
          sub += it.price * qty;
        }
        const disc = rnd() < 0.15 ? Math.round(sub * 0.1) : 0;
        const fee = type === 'delivery' ? 15 + Math.floor(rnd() * 3) * 5 : 0;
        const svcAmt = type === 'dine_in' ? money((sub - disc) * svc / 100) : 0;
        const taxAmt = money((sub - disc + svcAmt) * tax / 100);
        const tipAmt = rnd() < 0.3 ? 10 : 0;
        const total = money(sub - disc + svcAmt + taxAmt + fee + tipAmt);
        counter++;
        const info = insO.run({
          no: 'SOF-' + String(1000 + counter), type, table_id: type === 'dine_in' ? 1 + Math.floor(rnd() * 20) : null,
          customer_id: type === 'delivery' ? 1 + Math.floor(rnd() * 6) : null,
          staff_id: waiters[Math.floor(rnd() * waiters.length)], guests: 1 + Math.floor(rnd() * 4),
          subtotal: money(sub), discount: disc, service: svcAmt, tax: taxAmt, delivery_fee: fee,
          tip: tipAmt, total, pay_method: rnd() < 0.5 ? 'cash' : (rnd() < 0.7 ? 'card' : 'wallet'),
          created: iso(at), closed_at: iso(at.getTime() + 45 * 60000),
        });
        lines.forEach((r) => insOI.run(info.lastInsertRowid, r[0], r[1], r[2], r[3], r[4], '[]', 'served', r[5], iso(at)));
        insP.run(info.lastInsertRowid, 'cash', total, iso(at));
      }
    }
    seedOpen(counter, items, waiters);
  });
  tx();
  // أرصدة العملاء من الطلبات نفسها، مش عدّاد بيتنسى
  {
    const rate = Number(settings().loyalty_rate || 1);
    const rows = db.prepare("SELECT id, customer_id, no, total, created FROM orders WHERE customer_id IS NOT NULL AND status='closed' ORDER BY id").all();
    const acc = {};
    rows.forEach((o) => {
      const a = acc[o.customer_id] || (acc[o.customer_id] = { visits: 0, spent: 0, points: 0 });
      a.visits += 1; a.spent += o.total;
      a.points += Math.floor(o.total * rate / 10);
    });
    const upC = db.prepare('UPDATE customers SET visits=?, spent=?, points=? WHERE id=?');
    const insL = db.prepare('INSERT INTO loyalty (customer_id,points,kind,ref,created) VALUES (?,?,?,?,?)');
    Object.entries(acc).forEach(([id, a]) => upC.run(a.visits, money(a.spent), a.points, Number(id)));
    rows.forEach((o) => {
      const pts = Math.floor(o.total * rate / 10);
      if (pts > 0) insL.run(o.customer_id, pts, 'earn', o.no, o.created);
    });
  }
  db.prepare('INSERT INTO shifts (user_id,opened_at,opening) VALUES (?,?,?)').run(cashier, iso(Date.now() - 3 * 3600e3), 500);
  // طابعات افتراضية
  if (!db.prepare('SELECT COUNT(*) c FROM printers').get().c) {
    const insP = db.prepare('INSERT INTO printers (name,kind,station,active,created) VALUES (?,?,?,?,?)');
    insP.run('طابعة الكاشير', 'receipt', 'الكاشير', 1, iso(Date.now()));
    insP.run('طابعة المطبخ', 'kitchen', 'الساخن', 1, iso(Date.now()));
    insP.run('طابعة البار', 'bar', 'البار', 1, iso(Date.now()));
  }
  db.prepare('INSERT INTO expenses (title,amount,category,day,user_id,note,shift_id) VALUES (?,?,?,?,?,?,?)').run('بقشيش عمال النظافة', 60, 'تشغيل', day(0), cashier, '', db.prepare('SELECT id FROM shifts ORDER BY id LIMIT 1').get().id);
  db.prepare('INSERT INTO waste (ingredient_id,qty,reason,user_id,created) VALUES (?,?,?,?,?)').run(4, 1.5, 'تلف', 1, iso(Date.now() - 864e5));
  seedPurchases();
  return true;
}

function seedOpen(counter, items, waiters) {
  const specs = [
    { type: 'dine_in', table_id: 3, status: 'new', lines: [[15, 1], [3, 2], [48, 2]] },
    { type: 'dine_in', table_id: 7, status: 'preparing', lines: [[22, 2], [28, 1], [41, 2]] },
    { type: 'takeaway', status: 'ready', lines: [[29, 2], [5, 1]] },
    { type: 'delivery', customer_id: 2, status: 'new', lines: [[16, 1], [2, 1], [49, 1]] },
  ];
  const insO = db.prepare(`INSERT INTO orders (no,type,table_id,customer_id,staff_id,status,guests,subtotal,discount,service,tax,delivery_fee,tip,total,paid,pay_method,created)
    VALUES (@no,@type,@table_id,@customer_id,@staff_id,'open',2,@subtotal,0,@service,@tax,@delivery_fee,0,@total,0,NULL,@created)`);
  const insOI = db.prepare('INSERT INTO order_items (order_id,item_id,name,qty,price,cost,mods,status,station,created) VALUES (?,?,?,?,?,?,?,?,?,?)');
  specs.forEach((spec, i) => {
    const lines = spec.lines.map(([id, qty]) => { const it = items.find((x) => x.id === id); return [it.id, it.name, qty, it.price, it.cost, it.station]; });
    const sub = lines.reduce((a, r) => a + r[3] * r[2], 0);
    const svcAmt = spec.type === 'dine_in' ? money(sub * 12 / 100) : 0;
    const fee = spec.type === 'delivery' ? 20 : 0;
    const taxAmt = money((sub + svcAmt) * 14 / 100);
    const created = iso(Date.now() - (i + 1) * 12 * 60000);
    counter++;
    const info = insO.run({
      no: 'SOF-' + String(1000 + counter), type: spec.type, table_id: spec.table_id || null, customer_id: spec.customer_id || null,
      staff_id: waiters[0], subtotal: money(sub), service: svcAmt, tax: taxAmt, delivery_fee: fee,
      total: money(sub + svcAmt + taxAmt + fee), created,
    });
    const oid = info.lastInsertRowid;
    lines.forEach((r) => insOI.run(oid, r[0], r[1], r[2], r[3], r[4], '[]', spec.status === 'preparing' ? 'preparing' : 'new', r[5], created));
    if (spec.table_id) db.prepare("UPDATE tables SET status='busy' WHERE id=?").run(spec.table_id);
    if (spec.type === 'delivery') db.prepare('INSERT INTO deliveries (order_id,zone_id,address,phone,status) VALUES (?,1,?,?,?)').run(oid, '٥ شارع الجيش، سيدي جابر', '01120000002', 'new');
  });
}

function seedPurchases() {
  const insPur = db.prepare('INSERT INTO purchases (no,supplier_id,day,total,status,note) VALUES (?,?,?,?,?,?)');
  const insPI = db.prepare('INSERT INTO purchase_items (purchase_id,ingredient_id,qty,cost) VALUES (?,?,?,?)');
  const specs = [['PUR-1001', 1, 3, 'received', [[1, 5, 320], [2, 6, 110], [6, 60, 2]]],
    ['PUR-1002', 2, 2, 'received', [[4, 20, 12], [5, 18, 14], [8, 25, 15]]],
    ['PUR-1003', 3, 0, 'pending', [[13, 60, 8], [14, 90, 3]]]];
  specs.forEach((p) => {
    const tot = p[4].reduce((a, r) => a + r[1] * r[2], 0);
    const info = insPur.run(p[0], p[1], day(p[2]), money(tot), p[3], '');
    p[4].forEach((r) => insPI.run(info.lastInsertRowid, r[0], r[1], r[2]));
  });
}

module.exports = { seedBase, seedHistory, day };
