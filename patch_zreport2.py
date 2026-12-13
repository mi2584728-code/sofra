import io

p = 'src/routes/stock.js'
s = io.open(p, encoding='utf-8').read()

# 1) ضيف رسوم التوصيل والإكرامية للمجاميع
old = """  const totals = one("SELECT COALESCE(SUM(subtotal),0) sub, COALESCE(SUM(discount_amount),0) disc, COALESCE(SUM(service),0) svc, COALESCE(SUM(tax),0) tax, COALESCE(SUM(total),0) total, COUNT(*) n FROM orders WHERE status='closed' AND closed_at LIKE ?", day + '%');"""
new = """  const totals = one("SELECT COALESCE(SUM(subtotal),0) sub, COALESCE(SUM(discount_amount),0) disc, COALESCE(SUM(service),0) svc, COALESCE(SUM(tax),0) tax, COALESCE(SUM(delivery_fee),0) fee, COALESCE(SUM(tip),0) tip, COALESCE(SUM(total),0) total, COUNT(*) n FROM orders WHERE status='closed' AND closed_at LIKE ?", day + '%');"""
assert old in s
s = s.replace(old, new, 1)

# 2) أضف سطري التوصيل والإكرامية عشان الحساب يقفل بالظبط
old2 = """  <div class="row"><span>الضريبة</span><span>${n(totals.tax)}</span></div>
  <div class="row b"><span>إجمالي المبيعات</span><span>${n(totals.total)}</span></div>"""
new2 = """  <div class="row"><span>الضريبة</span><span>${n(totals.tax)}</span></div>
  <div class="row"><span>رسوم التوصيل</span><span>${n(totals.fee)}</span></div>
  <div class="row"><span>الإكرامية</span><span>${n(totals.tip)}</span></div>
  <div class="row b"><span>إجمالي المبيعات</span><span>${n(totals.total)}</span></div>"""
assert old2 in s
s = s.replace(old2, new2, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('zreport fee/tip lines ok')
