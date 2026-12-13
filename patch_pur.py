import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

# 1) دالة تاريخ عربي على العميل
anchor = "const tablesLabel = (n) => {"
assert anchor in s
helper = """const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
// تاريخ مقروء: ١٣ ديسمبر ٢٠٢٦ بدل 2026-12-13
const arDate = (iso) => {
  const d = new Date(String(iso || '').length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return arText(iso);
  return fmt(d.getDate()) + ' ' + AR_MONTHS[d.getMonth()] + ' ' + fmt(d.getFullYear());
};
const tablesLabel = (n) => {"""
s = s.replace(anchor, helper, 1)

# 2) أوامر الشراء: التاريخ عربي مقروء وعدد البنود عربي
old = "pur.purchases.map((p) => [p.no, p.supplier || '—', arText(p.day), p.lines, money(p.total), badge(p.status),"
new = "pur.purchases.map((p) => [p.no, p.supplier || '—', arDate(p.day), fmt(p.lines), money(p.total), badge(p.status),"
assert old in s
s = s.replace(old, new, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('purchases date + lines ok')
