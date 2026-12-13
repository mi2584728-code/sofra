import io, re

p = 'src/routes/stock.js'
s = io.open(p, encoding='utf-8').read()

# 1) المجاميع بفاصلتين عشريتين بدل تقريب للجنيه — عشان البنود تجمع على الإجمالي بالظبط
s = s.replace(
    """  const byType = all("SELECT type, COUNT(*) n, ROUND(SUM(total)) v FROM orders WHERE status='closed' AND closed_at LIKE ? GROUP BY type", day + '%');
  const byPay = all(`SELECT p.method, COUNT(*) n, ROUND(SUM(p.amount)) v FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.closed_at LIKE ? GROUP BY p.method`, day + '%');
  const topItems = all(`SELECT oi.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price)) v FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.closed_at LIKE ? GROUP BY oi.name ORDER BY qty DESC LIMIT 10`, day + '%');""",
    """  const byType = all("SELECT type, COUNT(*) n, ROUND(SUM(total),2) v FROM orders WHERE status='closed' AND closed_at LIKE ? GROUP BY type", day + '%');
  const byPay = all(`SELECT p.method, COUNT(*) n, ROUND(SUM(p.amount),2) v FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.closed_at LIKE ? GROUP BY p.method`, day + '%');
  const topItems = all(`SELECT oi.name, SUM(oi.qty) qty, ROUND(SUM(oi.qty*oi.price),2) v FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.closed_at LIKE ? GROUP BY oi.name ORDER BY qty DESC LIMIT 10`, day + '%');""", 1)

# 2) قسم الحساب في التقرير المطبوع: كل سطر له معنى واضح والصافي مشتق منهم
old = """  <div class="row"><span>عدد الطلبات</span><span>${n(totals.n, 0)}</span></div>
  <div class="row"><span>إجمالي المبيعات</span><span>${n(totals.total)}</span></div>
  ${byType.map((x) => `<div class="row"><span>${tp[x.type] || x.type} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div>
  ${byPay.map((x) => `<div class="row"><span>${nm[x.method] || x.method} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="row"><span>الخصم</span><span>-${n(totals.disc)}</span></div>
  <div class="row"><span>الضريبة</span><span>${n(totals.tax)}</span></div>
  <div class="row"><span>المصروفات</span><span>-${n(expenses)}</span></div>
  <div class="row"><span>الهالك</span><span>-${n(wasteCost)}</span></div>
  <div class="row b"><span>الصافي</span><span>${n(netV)} ${s.currency}</span></div>"""
new = """  <div class="row"><span>عدد الطلبات</span><span>${n(totals.n, 0)}</span></div>
  <div class="hr"></div>
  <div class="c sm">الحساب</div>
  <div class="row"><span>المبيعات قبل الخصم</span><span>${n(totals.sub)}</span></div>
  <div class="row"><span>الخصم</span><span>-${n(totals.disc)}</span></div>
  <div class="row"><span>الخدمة</span><span>${n(totals.svc)}</span></div>
  <div class="row"><span>الضريبة</span><span>${n(totals.tax)}</span></div>
  <div class="row b"><span>إجمالي المبيعات</span><span>${n(totals.total)}</span></div>
  <div class="row"><span>المصروفات</span><span>-${n(expenses)}</span></div>
  <div class="row"><span>الهالك</span><span>-${n(wasteCost)}</span></div>
  <div class="row b"><span>الصافي</span><span>${n(netV)} ${s.currency}</span></div>
  <div class="hr"></div>
  <div class="c sm">حسب النوع</div>
  ${byType.map((x) => `<div class="row"><span>${tp[x.type] || x.type} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}
  <div class="hr"></div>
  <div class="c sm">حسب طريقة الدفع</div>
  ${byPay.map((x) => `<div class="row"><span>${nm[x.method] || x.method} (${n(x.n, 0)})</span><span>${n(x.v)}</span></div>`).join('')}"""
assert old in s, 'zreport print block not found'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('zreport accounting ok')
