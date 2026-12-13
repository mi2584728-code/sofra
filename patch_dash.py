import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

subs = [
    ("<span class=\"value\">${st.orders}</span>", "<span class=\"value\">${fmt(st.orders)}</span>"),
    ("<span class=\"value\">${st.open_orders}</span>", "<span class=\"value\">${fmt(st.open_orders)}</span>"),
    ("title=\"${h.n} طلب\">", "title=\"${fmt(h.n)} طلب\">"),
    ("<span>${h.h}</span></div>`", "<span>${arText(h.h)}</span></div>`"),
    ("<span>${i + 1}. ${t.name}</span><b>${fmt(t.qty)}</b>", "<span>${arText(i + 1)}. ${t.name}</span><b>${fmt(t.qty)}</b>"),
]
for old, new in subs:
    if old in s:
        s = s.replace(old, new, 1)
        print('ok  ', old[:44])
    else:
        print('MISS', old[:44])

io.open(p, 'w', encoding='utf-8').write(s)
