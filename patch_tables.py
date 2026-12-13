import io, re

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

# ---------- 1) أدوات: أرقام عربية لأي نص + جمع عربي ----------
anchor = "const money = (n) => fmt(n) + ' ' + (S.settings.currency || 'ج.م');"
assert anchor in s
helpers = anchor + """
// أرقام أي نص (اسم طاولة، عدّاد) بالعربي-هندي — للعرض بس، القيمة الأصلية ما بتتغيرش
const AR_D = ['\u0660','\u0661','\u0662','\u0663','\u0664','\u0665','\u0666','\u0667','\u0668','\u0669'];
const arText = (t) => String(t == null ? '' : t).replace(/[0-9]/g, (d) => AR_D[Number(d)]);
// جمع عربي: ١ مفرد، ٢ مثنى، ٣–١٠ جمع، ١١+ مفرد منصوب
const arPlural = (n, one, two, few, many) => {
  const v = Math.round(Number(n) || 0);
  if (v === 1) return one;
  if (v === 2) return two;
  if (v >= 3 && v <= 10) return few;
  return many;
};
const tablesLabel = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v === 1) return 'طاولة واحدة';
  if (v === 2) return 'طاولتان';
  return fmt(v) + ' ' + arPlural(v, 'طاولة', 'طاولتان', 'طاولات', 'طاولة');
};"""
s = s.replace(anchor, helpers, 1)

# ---------- 2) شاشة الطاولات: كل رقم يعدي على العربي ----------
old_zone = """${zones.map((z) => `<div class="section-head"><h3>${z}</h3><span class="muted">${t.tables.filter((x) => x.zone === z).length} طاولة</span></div>"""
new_zone = """${zones.map((z) => `<div class="section-head"><h3>${arText(z)}</h3><span class="muted">${tablesLabel(t.tables.filter((x) => x.zone === z).length)}</span></div>"""
assert old_zone in s
s = s.replace(old_zone, new_zone, 1)

old_tile = """        <div class="n">${x.name}</div><div class="s">${x.seats} أفراد</div>"""
new_tile = """        <div class="n">${arText(x.name)}</div><div class="s">${fmt(x.seats)} أفراد</div>"""
assert old_tile in s
s = s.replace(old_tile, new_tile, 1)

# الحجوزات: عدد الأفراد + اسم الطاولة
old_res = """        res.reservations.map((r) => [r.name, r.phone || '—', r.guests, dt(r.at), r.table_name || '—', badge(r.status),"""
new_res = """        res.reservations.map((r) => [r.name, r.phone ? arText(r.phone) : '—', fmt(r.guests), dt(r.at), arText(r.table_name || '—'), badge(r.status),"""
assert old_res in s
s = s.replace(old_res, new_res, 1)

# ---------- 3) جدول: data-label عشان يتحول كروت على الموبايل ----------
old_tbl = """  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;"""
new_tbl = """  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${cols[i] || ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;"""
assert old_tbl in s
s = s.replace(old_tbl, new_tbl, 1)

# ---------- 4) الإيداع/السحب النقدي: رسالة تأكيد ----------
old_dep = """  if ($('#c-z')) $('#c-z').onclick = () => window.open('/api/cash/zreport?print=1&day=' + dayStr(), '_blank');"""
assert old_dep in s
io.open(p, 'w', encoding='utf-8').write(s)
print('app.js patched: helpers + tables + table labels')
