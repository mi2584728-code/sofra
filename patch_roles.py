import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

# 1) اللوحة بقت منطقة بصلاحية: مش كل الأدوار تشوف المبيعات
s = s.replace("""const NAV_AREA = {
  dashboard: null,""", """const NAV_AREA = {
  dashboard: 'dashboard',""", 1)

s = s.replace("""const ROLE_AREAS = {
  owner: ['*'], manager: ['*'],
  cashier: ['orders', 'pay', 'customers', 'cash', 'menu:read', 'tables', 'delivery', 'shifts'],
  waiter: ['orders', 'tables', 'menu:read', 'customers', 'delivery'],
  kitchen: ['kitchen', 'menu:read'],
  store: ['stock', 'purchases', 'suppliers', 'reports'],
};""", """const ROLE_AREAS = {
  owner: ['*'], manager: ['*'],
  cashier: ['dashboard', 'orders', 'pay', 'customers', 'cash', 'menu:read', 'tables', 'delivery', 'shifts'],
  waiter: ['dashboard', 'orders', 'tables', 'menu:read', 'customers', 'delivery'],
  kitchen: ['kitchen', 'menu:read'],
  store: ['stock', 'purchases', 'suppliers', 'reports'],
};
// أول شاشة مسموحة للدور — المطبخ مايشوفش لوحة المبيعات
const HOME_VIEW = { kitchen: '#/kitchen', store: '#/stock' };""", 1)

# 2) بعد الدخول: وديه على شاشته المسموحة
s = s.replace("""  if (!location.hash) location.hash = '#/dashboard';""",
              """  if (!location.hash || !canArea(NAV_AREA[(location.hash.replace('#/', '') || 'dashboard').split('?')[0]])) {
    location.hash = HOME_VIEW[S.user.role] || '#/dashboard';
  }""", 1)

# 3) الحارس: لو الشاشة مش مسموحة، وديه على أول شاشة ليه مش على اللوحة
s = s.replace("""    if (name !== 'dashboard') toast('الدور ده مش مسموح له بالشاشة دي', 'warn');
    location.hash = '#/dashboard';
    return;""", """    toast('الدور ده مش مسموح له بالشاشة دي', 'warn');
    location.hash = HOME_VIEW[S.user.role] || '#/dashboard';
    return;""", 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('role areas + home view ok')
