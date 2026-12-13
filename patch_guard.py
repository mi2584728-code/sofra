import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

old = """async function route() {
  const name = (location.hash.replace('#/', '') || 'dashboard').split('?')[0];
  S.view = name;"""
new = """async function route() {
  const name = (location.hash.replace('#/', '') || 'dashboard').split('?')[0];
  // حارس الصلاحيات على كل تنقل، مش عند الدخول بس
  if (S.user && !canArea(NAV_AREA[name])) {
    if (name !== 'dashboard') toast('الدور ده مش مسموح له بالشاشة دي', 'warn');
    location.hash = '#/dashboard';
    return;
  }
  S.view = name;"""
assert old in s
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('route guard ok')
