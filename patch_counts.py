import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

subs = [
    ("<h2>الأصناف (${items.items.length})</h2>", "<h2>الأصناف (${fmt(items.items.length)})</h2>"),
    ("<h2>الموظفون (${users.users.length})</h2>", "<h2>الموظفون (${fmt(users.users.length)})</h2>"),
    ("<h2>العملاء (${out.customers.length})</h2>", "<h2>العملاء (${fmt(out.customers.length)})</h2>"),
    # تاريخ أمر الشراء بالعربي بدل 2026-12-13
    ("pur.purchases.map((p) => [p.no, p.supplier || '—', p.day,",
     "pur.purchases.map((p) => [p.no, p.supplier || '—', arText(p.day),"),
]
for old, new in subs:
    if old in s:
        s = s.replace(old, new, 1)
        print('ok  ', old[:46])
    else:
        print('MISS', old[:46])
io.open(p, 'w', encoding='utf-8').write(s)
