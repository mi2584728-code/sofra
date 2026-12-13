import io

# 1) money بخانتين عشريتين ثابتتين — الأرقام اللي مش فلوس بتفضل على fmt
p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()
old = "const money = (n) => fmt(n) + ' ' + (S.settings.currency || 'ج.م');"
new = "const money = (n) => Number(n || 0).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (S.settings.currency || 'ج.م');"
assert old in s
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('money 2dp ok')

# 2) صياغة شريط النسخة التجريبية
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()
old = "<b>نسخة تجريبية:</b> البيانات بترجع لبيانات العرض مع أي تحديث للنظام. نزّل نسخة احتياطية من الإعدادات قبل أي تحديث."
new = "<b>نسخة تجريبية:</b> أي تحديث للنظام بيرجّع البيانات لبيانات العرض. نزّل نسخة احتياطية من الإعدادات قبل أي تحديث."
assert old in s
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('banner ok')
