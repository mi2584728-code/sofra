import io

p = 'src/routes/reports.js'
s = io.open(p, encoding='utf-8').read()

old = """  const csv = '\\ufeff' + cols.join(',') + '\\n' + rows.map((row) => cols.map((c) => `"${String(row[c] ?? '')}"`).join(',')).join('\\n');"""
new = """  // عناوين الأعمدة بالعربي عشان الملف يتقرا من غير ترجمة
  const AR_COL = { name: 'الاسم', phone: 'الهاتف', qty: 'الكمية', revenue: 'الإيراد', n: 'العدد', total: 'الإجمالي',
    day: 'اليوم', hour: 'الساعة', month: 'الشهر', cost: 'التكلفة', value: 'القيمة', stock: 'الرصيد', unit: 'الوحدة',
    orders: 'الطلبات', staff: 'الموظف', category: 'القسم' };
  const head = cols.map((c) => '"' + (AR_COL[c] || c) + '"').join(',');
  const csv = '\\ufeff' + head + '\\n' + rows.map((row) => cols.map((c) => `"${String(row[c] ?? '')}"`).join(',')).join('\\n');"""
assert old in s, 'csv line not found'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('csv arabic headers ok')
