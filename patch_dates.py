import io

# 1) دالة تاريخ عربي واضح في util
p = 'src/util.js'
s = io.open(p, encoding='utf-8').read()
if 'function arDay' not in s:
    old = "module.exports = { ROLES, can, settings, audit, nextNo, recalc, deductStock, assetVersion, arNum };"
    new = """const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
// تاريخ مقروء بدون لبس: ١٣ ديسمبر ٢٠٢٦ بدل 2026-12-13
function arDay(iso) {
  const d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return String(iso || '');
  return arNum(d.getDate(), 0) + ' ' + AR_MONTHS[d.getMonth()] + ' ' + arNum(d.getFullYear(), 0);
}
module.exports = { ROLES, can, settings, audit, nextNo, recalc, deductStock, assetVersion, arNum, arDay };"""
    assert old in s
    s = s.replace(old, new, 1)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('util arDay ok')

# 2) تقرير Z + تقرير اليوم: التاريخ بالعربي
p = 'src/routes/stock.js'
s = io.open(p, encoding='utf-8').read()
s = s.replace("<title>تقرير Z — ${day}</title>", "<title>تقرير Z — ${arDay(day)}</title>", 1)
s = s.replace('<div class="c sm">تقرير Z · ${day}</div>', '<div class="c sm">تقرير Z · ${arDay(day)}</div>', 1)
s = s.replace("<title>تقرير يوم ${day}</title>", "<title>تقرير يوم ${arDay(day)}</title>", 1)
s = s.replace('<div class="c sm">تقرير يوم ${day}</div>', '<div class="c sm">تقرير يوم ${arDay(day)}</div>', 1)
# الاستيراد
if 'arDay' not in s.split('\n')[0:20].__str__():
    import re
    m = re.search(r"const \{([^}]*)\} = require\('\.\./util'\);", s)
    if m and 'arDay' not in m.group(1):
        s = s.replace(m.group(0), "const {%s, arNum, arDay } = require('../util');" % m.group(1).rstrip().rstrip(','), 1)
        print('stock import ok')
io.open(p, 'w', encoding='utf-8').write(s)
print('stock dates ok')
