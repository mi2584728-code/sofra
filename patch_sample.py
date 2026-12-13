import io, re

p = 'src/routes/orders.js'
s = io.open(p, encoding='utf-8').read()

anchor = "r.get('/orders/:id/receipt', guard(), (req, res) => {"
assert anchor in s

sample = """// إيصال تجريبي للطباعة من الإعدادات — مش طلب حقيقي، ومكتوب عليه كده
r.get('/orders/sample/receipt', guard('settings'), (req, res) => {
  const s = settings();
  const cur = s.currency || 'ج.م';
  const line = '<div class="hr"></div>';
  const demo = [['شوربة عدس', 1, 45], ['مشوي كفتة', 2, 220], ['عصير برتقال', 2, 35]];
  const sub = demo.reduce((a, [n, q, p2]) => a + q * p2, 0);
  const svc = Math.round(sub * Number(s.service || 0)) / 100;
  const tax = Math.round((sub + svc) * Number(s.tax || 0)) / 100;
  const total = sub + svc + tax;
  res.type('html').send(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>إيصال تجريبي</title><style>
  @page{size:80mm auto;margin:0}
  html,body{margin:0;padding:0;background:#fff;color:#000}
  body{width:72mm;margin:0 auto;padding:3mm 2mm;font:11.5px/1.5 "Cairo",system-ui,sans-serif}
  h1{font-size:15px;margin:0 0 2px;text-align:center}
  .c{text-align:center}.sm{font-size:10.5px}
  .hr{border-top:1px dashed #000;margin:5px 0}
  table{width:100%;border-collapse:collapse}td{padding:1.5px 0}
  td.q{width:9mm;text-align:center}td.p{width:20mm;text-align:left;white-space:nowrap}
  .grand td{border-top:1px solid #000;font-weight:800;font-size:13px;padding-top:4px}
  .badge{display:inline-block;border:1px solid #000;border-radius:4px;padding:1px 6px;font-weight:800;margin-bottom:4px}
  .btn{display:block;margin:6px auto 0;padding:8px 14px;font:inherit;border:0;border-radius:6px;background:#b45309;color:#fff}
  @media print{.btn{display:none}body{width:72mm}}
  </style></head><body>
  <div class="c"><span class="badge">نموذج تجريبي</span></div>
  <h1>${printClean(s.name)}</h1>
  <div class="c sm">${printClean(s.address)}${s.phone ? '<br>ت ' + s.phone : ''}${s.vat_no ? '<br>الرقم الضريبي ' + s.vat_no : ''}</div>
  ${line}
  <div class="c" style="font-weight:800">إيصال تجريبي</div>
  <div class="c sm">${new Date().toLocaleString('ar-EG')}</div>
  ${line}
  <table>${demo.map(([n, q, p2]) => `<tr><td>${n}</td><td class="q">${arNum(q, 0)}×</td><td class="p">${arNum(q * p2)}</td></tr>`).join('')}</table>
  ${line}
  <table>
    <tr><td>الإجمالي قبل الخدمة</td><td>${arNum(sub)}</td></tr>
    <tr><td>خدمة ${arNum(s.service, 0)}٪</td><td>${arNum(svc)}</td></tr>
    <tr><td>ضريبة ${arNum(s.tax, 0)}٪</td><td>${arNum(tax)}</td></tr>
    <tr class="grand"><td>الإجمالي</td><td>${arNum(total)} ${cur}</td></tr>
  </table>
  ${line}
  <div class="c sm">ده إيصال تجريبي للتأكد إن الطابعة مضبوطة.<br>مش طلب حقيقي ومفيش عميل.</div>
  <button class="btn" onclick="window.print()">طباعة</button>
  <script>if(location.search.includes('print'))window.print()</script></body></html>`);
});

""" + anchor

s = s.replace(anchor, sample, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('sample receipt route ok')

# زر الإعدادات + زر الطابعات يروحوا على النموذج
p2 = 'public/app.js'
t = io.open(p2, encoding='utf-8').read()
t = t.replace("$('#print-test').onclick = () => window.open('/api/orders/1/receipt?print=1', '_blank');",
              "$('#print-test').onclick = () => window.open('/api/orders/sample/receipt?print=1', '_blank');", 1)
t = t.replace("if ($('#print-receipt-test')) $('#print-receipt-test').onclick = () => window.open('/api/orders/1/receipt?print=1', '_blank');",
              "if ($('#print-receipt-test')) $('#print-receipt-test').onclick = () => window.open('/api/orders/sample/receipt?print=1', '_blank');", 1)
io.open(p2, 'w', encoding='utf-8').write(t)
print('print-test buttons ok')
