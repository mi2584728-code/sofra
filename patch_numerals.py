import re, io

# 1) دالة مشتركة في util
p = 'src/util.js'
s = io.open(p, encoding='utf-8').read()
if 'function arNum' not in s:
    old = "module.exports = { ROLES, can, settings, audit, nextNo, recalc, deductStock, assetVersion };"
    new = """const AR_DIGITS = ['\u0660','\u0661','\u0662','\u0663','\u0664','\u0665','\u0666','\u0667','\u0668','\u0669'];
// أرقام عربية-هندية بفاصلة عشرية عربية — كل مستند مطبوع بيعدي من هنا
function arNum(v, dec = 2) {
  const n = Number(v || 0);
  const txt = dec === 0 ? String(Math.round(n)) : n.toFixed(dec);
  return txt.replace(/\\d/g, (d) => AR_DIGITS[Number(d)]).replace('.', '\u066b');
}
module.exports = { ROLES, can, settings, audit, nextNo, recalc, deductStock, assetVersion, arNum };"""
    assert old in s, 'util export line not found'
    s = s.replace(old, new, 1)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('util arNum added')

# 2) auth.js: تقرير الوردية
p = 'src/routes/auth.js'
s = io.open(p, encoding='utf-8').read()
s = s.replace("const { audit, settings } = require('../util');",
              "const { audit, settings, arNum } = require('../util');", 1)
subs = [
    ("<span>#${s.id}</span>", "<span>#${arNum(s.id, 0)}</span>"),
    ("<span>عدد الطلبات</span><span>${sales.n}</span>", "<span>عدد الطلبات</span><span>${arNum(sales.n, 0)}</span>"),
    ("<span>إجمالي المبيعات</span><span>${Number(sales.v).toFixed(2)}</span>", "<span>إجمالي المبيعات</span><span>${arNum(sales.v)}</span>"),
    ("(${x.n})</span><span>${Number(x.total).toFixed(2)}", "(${arNum(x.n, 0)})</span><span>${arNum(x.total)}"),
    ("<span>عهدة البداية</span><span>${Number(s.opening).toFixed(2)}</span>", "<span>عهدة البداية</span><span>${arNum(s.opening)}</span>"),
]
for old, new in subs:
    print(('ok  ' if old in s else 'MISS'), old[:48])
    s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)

# 3) orders.js: تذكرة المطبخ — استخدم arNum المشتركة
p = 'src/routes/orders.js'
s = io.open(p, encoding='utf-8').read()
s = s.replace("const { audit, nextNo, recalc, deductStock, settings } = require('../util');",
              "const { audit, nextNo, recalc, deductStock, settings, arNum } = require('../util');", 1)
# احذف التعريف المحلي لو موجود عشان مايتعارضش
s = re.sub(r"const AR_D = \[[^\]]*\];\n//[^\n]*\nfunction arNum\(v, dec = 2\) \{.*?\n\}\n", "", s, flags=re.S)
io.open(p, 'w', encoding='utf-8').write(s)
print('orders arNum import ok; local helper removed:', 'AR_D' not in s)
