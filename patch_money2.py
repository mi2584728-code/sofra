import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()
old = """<span class="muted">${i.price.toFixed(2)}</span>"""
new = """<span class="muted">${money(i.price)}</span>"""
assert old in s
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('cart price money ok')

p2 = 'public/round2.js'
t = io.open(p2, encoding='utf-8').read()
old2 = """      '\\nالطلبات: ' + z.totals.n + '\\nالمبيعات: ' + Number(z.totals.total).toFixed(2) + ' ' + z.currency +
      '\\nمصروفات: ' + Number(z.expenses).toFixed(2) + '\\nالصافي: ' + Number(z.net).toFixed(2);"""
new2 = """      '\\nالطلبات: ' + fmt(z.totals.n) + '\\nالمبيعات: ' + money(z.totals.total) +
      '\\nمصروفات: ' + money(z.expenses) + '\\nالصافي: ' + money(z.net);"""
if old2 in t:
    t = t.replace(old2, new2, 1)
    io.open(p2, 'w', encoding='utf-8').write(t)
    print('whatsapp z text ok')
else:
    print('MISS round2 z text')
