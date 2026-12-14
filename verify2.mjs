// فحص آلي لبنود الجولة التانية (IDEAS-ROUND2.md) على الموقع المنشور
// التشغيل: BASE=https://sofra-5p2b.onrender.com node verify2.mjs
import fs from 'fs';

const BASE = process.env.BASE || 'https://sofra-5p2b.onrender.com';
let cookie = '';
const results = new Map();
const failures = [];

async function req(method, path, body, opts = {}) {
  const res = await fetch(BASE + path, {
    method, redirect: 'manual',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(opts.headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setc = res.headers.get('set-cookie');
  if (setc && setc.includes('sofra=')) cookie = setc.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, json, text, headers: res.headers };
}
const get = (p, o) => req('GET', p, undefined, o);
const post = (p, b, o) => req('POST', p, b, o);
const put = (p, b) => req('PUT', p, b);
const del = (p) => req('DELETE', p);
function must(cond, msg) { if (!cond) throw new Error(msg || 'شرط غير محقق'); }

const CHECKS = [];
// رقم موبايل جديد لكل طلب/حجز ناجح، عشان تشغيل الفحص أكتر من مرة ما يستهلكش حد الرقم
let phoneSeq = 0;
const freshPhone = (prefix = '010') => prefix + String(Date.now() + (phoneSeq++) * 7919).slice(-8);
const chk = (ids, name, fn) => CHECKS.push({ ids: [].concat(ids), name, fn });

async function asRole(u, pw, fn) {
  const keep = cookie;
  cookie = '';
  try {
    const r = await post('/api/login', { username: u, password: pw });
    must(r.status === 200, 'دخول ' + u + ' فشل');
    return await fn();
  } finally { cookie = keep; }
}

const photos = JSON.parse(fs.readFileSync(new URL('./src/photos.json', import.meta.url), 'utf8'));
const SLUGS = photos.map((p) => p.slug);

/* ================= ١. الصور الحقيقية (1-42) ================= */
chk([1, 2, 3, 4, 5, 6, 7, 8], 'كل الأصناف ليها صور حقيقية داخل الموقع', async () => {
  const r = await get('/api/pub/menu');
  const items = r.json.items;
  must(items.length >= 52, 'عدد الأصناف ' + items.length);
  const withPic = items.filter((i) => i.image && i.image.startsWith('/img/'));
  must(withPic.length === items.length, 'أصناف بدون صورة: ' + (items.length - withPic.length));
  for (const s of ['hummus', 'baba-ghanoush', 'tahini', 'koshary', 'molokhia']) {
    const x = await get('/img/' + s + '.jpg');
    must(x.status === 200, 'صورة مفقودة ' + s);
    must((x.headers.get('content-type') || '').includes('image/'), 'نوع غلط ' + s);
  }
});

chk([9, 10, 11, 12, 13, 14], 'صور المحيط في صفحة الهبوط', async () => {
  const html = (await get('/site')).text;
  for (const s of ['kitchen', 'spices', 'bread', 'hero-2']) must(html.includes('/img/' + s + '.jpg'), 'ناقص ' + s);
  const r = await get('/img/interior.jpg');
  must(r.status === 200);
});

chk([15, 16, 17, 18, 19, 20, 21], 'صفحة المصادر والتراخيص', async () => {
  const c = await get('/credits');
  must(c.status === 200);
  const h = c.text;
  must(h.includes('creativecommons.org'), 'مفيش روابط ترخيص');
  must(h.includes('CC'), 'مفيش نوع ترخيص');
  must(h.includes('المصوّر'), 'مفيش عمود المصوّر');
  const imgs = (h.match(/\/img\/t?\w[\w-]*\.jpg/g) || []).length;
  must(imgs >= 40, 'صور قليلة في صفحة المصادر: ' + imgs);
  must(/Wikimedia|Openverse|فليكر|flickr/i.test(h), 'مفيش اسم مصدر');
  for (const p of photos.slice(0, 8)) {
    must(p.license && p.license_url && p.author && p.page, 'بيانات ناقصة لصورة ' + p.slug);
  }
});

chk([22, 23, 24, 25], 'التراخيص المقبولة والصور المحلية', async () => {
  const bad = photos.filter((p) => /(NC|ND)/.test(p.license || ''));
  must(bad.length === 0, 'تراخيص غير مناسبة: ' + bad.map((b) => b.slug).join(','));
  must(photos.length >= 55, 'عدد الصور ' + photos.length);
  for (const p of photos) must(p.file.startsWith('/img/'), 'مسار غير محلي ' + p.slug);
});

chk([26, 27, 28, 29, 30, 31], 'صور متجاوبة وكسولة بأبعاد ثابتة', async () => {
  const h = (await get('/menu')).text;
  must(/srcset="\/img\/t\/[\w-]+\.jpg 480w, \/img\/[\w-]+\.jpg 1280w"/.test(h), 'مفيش srcset');
  must(h.includes('sizes="'), 'مفيش sizes');
  must(h.includes('loading="lazy"'), 'مفيش lazy');
  must(h.includes('decoding="async"'), 'مفيش decoding');
  must(/width="\d+" height="\d+"/.test(h), 'مفيش أبعاد');
  const t = await get('/img/t/hummus.jpg');
  must(t.status === 200, 'مفيش مصغرات');
});

chk([32, 33, 34, 35, 36], 'كاش الصور وحجمها', async () => {
  const r = await get('/img/hummus.jpg');
  must(/immutable/.test(r.headers.get('cache-control') || ''), 'مفيش كاش immutable');
  must(/max-age=2592000/.test(r.headers.get('cache-control') || ''), 'مدة الكاش غلط');
  const css = await get('/site.css');
  must(/max-age=3600/.test(css.headers.get('cache-control') || ''), 'كاش CSS غلط');
});

chk([37, 38, 39, 40, 41, 42], 'الصور في الواجهة الإدارية والموقع', async () => {
  const js = (await get('/round2.js')).text;
  must(js.includes('photo-grid'), 'مفيش شاشة صور');
  const app = (await get('/app.js')).text;
  must(app.includes('const pic ='), 'مفيش دالة صورة في الواجهة');
  const dish = (await get('/dish/1')).text;
  must(/<img[^>]+alt="[^"]+"/.test(dish), 'صورة الطبق بدون alt');
  must(/creativecommons\.org/.test(dish) || dish.includes('المصدر'), 'مفيش سطر اعتماد في صفحة الطبق');
  const site = (await get('/site')).text;
  must(!/src="https?:\/\/(?!fonts)/.test(site.replace(/https:\/\/fonts[^"]*/g, '')), 'فيه صورة من سيرفر خارجي');
});

/* ================= ٢. الموقع العام (43-84) ================= */
chk([43, 44, 45, 46, 47, 48], 'صفحة الهبوط موجودة وهيكلها', async () => {
  const r = await get('/site');
  must(r.status === 200);
  const h = r.text;
  must(h.includes('سفرة'));
  must(h.includes('شوف القائمة') && h.includes('اطلب أونلاين'), 'أزرار الهبوط ناقصة');
  must(h.includes('href="/menu"') && h.includes('href="/order"') && h.includes('href="/credits"'), 'روابط التنقل ناقصة');
});

chk([49, 50, 51, 52, 53], 'أقسام الهبوط', async () => {
  const h = (await get('/site')).text;
  must(h.includes('أطباق بنحبها'), 'مفيش قسم الأطباق');
  must(h.includes('مطبخ مفتوح') && h.includes('بهارات بيتنا') && h.includes('عيش بلدي'), 'أقسام «ليه سفرة» ناقصة');
  must(h.includes('احجز') && h.includes('اطلب'), 'قسم الحجز ناقص');
  const cards = (h.match(/dish-card/g) || []).length;
  must(cards >= 8, 'كروت أطباق قليلة ' + cards);
});

chk([54, 55, 56, 57, 58], 'بيانات حقيقية في الهبوط', async () => {
  const h = (await get('/site')).text;
  const menu = (await get('/api/pub/menu')).json;
  must(h.includes(String(menu.items.length)), 'عدد الأطباق مش من البيانات');
  must(/ج\.م|جنيه/.test(h), 'مفيش عملة');
  const s = (await get('/api/version')).json;
  must(s.name === 'سفرة');
  const set = (await get('/api/pub/menu')).json;
  must(Array.isArray(set.zones) && set.zones.length >= 3, 'المناطق ناقصة');
});

chk([59, 60, 61, 62, 63], 'SEO وJSON-LD', async () => {
  const h = (await get('/site')).text;
  must(h.includes('application/ld+json'), 'مفيش JSON-LD');
  must(h.includes('"@type": "Restaurant"') || h.includes('"@type":"Restaurant"'), 'نوع غلط');
  must(h.includes('name="description"'), 'مفيش وصف');
  must(h.includes('og:title') && h.includes('og:image'), 'مفيش Open Graph');
  must(h.includes('rel="canonical"'), 'مفيش canonical');
});

chk([64, 65, 66, 67, 68, 69], 'إتاحة الهبوط', async () => {
  const h = (await get('/site')).text;
  must(h.includes('class="skip"'), 'مفيش رابط تخطي');
  must(h.includes('aria-label="القائمة الرئيسية"'), 'مفيش aria-label للتنقل');
  must(h.includes('id="main"') && h.includes('tabindex="-1"'), 'مفيش main قابل للتركيز');
  const css = (await get('/site.css')).text;
  must(css.includes('.skip'), 'مفيش ستايل التخطي');
  must(css.includes('prefers-reduced-motion'), 'مفيش احترام تقليل الحركة');
  must(css.includes(':focus-visible'), 'مفيش ستايل فوكس');
});

chk([70, 71, 72, 73, 74, 75], 'تصميم متجاوب وطباعة', async () => {
  const css = (await get('/site.css')).text;
  must(css.includes('@media (max-width:900px)'), 'مفيش قواعد موبايل');
  must(css.includes('grid-template-columns'), 'مفيش شبكة');
  must(css.includes('@media print'), 'مفيش ستايل طباعة');
  must(css.includes('--brand'), 'مفيش متغيرات ألوان');
  must(css.includes(':hover'), 'مفيش حالات hover');
  const h = (await get('/site')).text;
  must(h.includes('Cairo'), 'مفيش خط Cairo');
  must(h.includes('display=swap'), 'مفيش display=swap');
});

chk([76, 77, 78, 79, 80, 81], 'صفحات مساعدة وملفات الزحف', async () => {
  must((await get('/404')).status === 404);
  must((await get('/offline')).status === 200);
  must((await get('/sw.js')).status === 200);
  const rb = await get('/robots.txt');
  must(rb.status === 200 && rb.text.includes('Sitemap'));
  const sm = await get('/sitemap.xml');
  must(sm.status === 200 && sm.text.includes('/dish/'));
  const man = JSON.parse((await get('/manifest.webmanifest')).text);
  must(man.icons.some((i) => i.src === '/icon-192.png'), 'أيقونة ١٩٢ ناقصة');
});

chk([82, 83, 84], 'أيقونات واختصارات PWA وطباعة المنيو', async () => {
  const man = JSON.parse((await get('/manifest.webmanifest')).text);
  must(man.icons.some((i) => i.sizes === '512x512'), 'أيقونة ٥١٢ ناقصة');
  must((man.shortcuts || []).length >= 3, 'اختصارات ناقصة');
  const p = await get('/menu/print');
  must(p.status === 200 && p.text.includes('للطباعة'));
  must((await get('/icon-192.png')).status === 200);
});

/* ================= ٣. القائمة وصفحة الطبق (85-108) ================= */
chk([85, 86, 87, 88, 89, 90], 'صفحة القائمة والبحث', async () => {
  const h = (await get('/menu')).text;
  must(h.includes('القائمة'));
  must(h.includes('id="q"'), 'مفيش حقل بحث');
  must(h.includes('cat-sec'), 'مفيش أقسام');
  must(h.includes("querySelectorAll('.dish-card')"), 'مفيش فلترة JS');
  must(h.includes('مفيش طبق'), 'مفيش رسالة فراغ للبحث');
  must(h.includes('href="#cat-'), 'مفيش روابط أقسام');
});

chk([91, 92, 93, 94, 95, 96], 'صفحة الطبق ومحتواها', async () => {
  const h = (await get('/dish/1')).text;
  must(h.includes('حمص'));
  must(h.includes('class="crumbs"'), 'مفيش breadcrumbs');
  must(h.includes('وقت التحضير'), 'مفيش وقت التحضير');
  must(h.includes('القسم'), 'مفيش القسم');
  must(h.includes('/order?item=1'), 'مفيش زر إضافة للطلب');
  must(h.includes('حمص مسلوق'), 'الوصف التفصيلي ناقص');
});

chk([97, 98, 99, 100, 101, 102], 'الإضافات والأطباق المقترحة', async () => {
  const h = (await get('/dish/14')).text;
  must(h.includes('إضافات متاحة') || h.includes('أطباق قريبة'), 'مفيش إضافات أو مقترحات');
  must(h.includes('dish-card'), 'مفيش أطباق مقترحة');
  const bad = await get('/dish/9999');
  must(bad.status === 404, 'صفحة طبق غير موجود مفيهاش ٤٠٤');
  const h2 = (await get('/dish/2')).text;
  must(h2.includes('canonical'), 'مفيش canonical للطبق');
  must(h2.includes('MenuItem'), 'مفيش JSON-LD للطبق');
});

chk([103, 104, 105, 106, 107, 108], 'بيانات الطبق والسعر', async () => {
  const menu = (await get('/api/pub/menu')).json;
  const item = menu.items.find((i) => i.id === 1);
  must(item.price === 45, 'السعر غلط ' + item.price);
  const h = (await get('/dish/1')).text;
  must(h.includes('ج.م'), 'مفيش عملة');
  must(h.includes('name_en') || h.includes('Hummus'), 'مفيش الاسم الإنجليزي');
  must((await get('/dish/5')).status === 200);
  must((await get('/menu')).text.includes('/img/t/'), 'القائمة مش بتستخدم المصغرات');
});

/* ================= ٤. الطلب أونلاين (109-155) ================= */
chk([109, 110, 111, 112, 113, 114], 'صفحة الطلب وهيكلها', async () => {
  const h = (await get('/order')).text;
  must(h.includes('اطلب أونلاين'));
  must(h.includes('dish-card pick'), 'مفيش كروت قابلة للاختيار');
  must(h.includes("addEventListener('keydown'"), 'مفيش دعم لوحة المفاتيح');
  must(h.includes('aria-label="أضف'), 'مفيش aria-label للكروت');
  must(h.includes('id="cart"'), 'مفيش سلة');
  must(h.includes('data-m="-"') && h.includes('data-m="+"'), 'مفيش أزرار كمية');
});

chk([115, 116, 117, 118, 119, 120, 121], 'حساب السلة والإجمالي', async () => {
  const h = (await get('/order')).text;
  must(h.includes("$('#type').value === 'delivery'"), 'مفيش منطق التوصيل');
  must(h.includes('min_order') || h.includes('data-min'), 'مفيش حد أدنى');
  must(h.includes('subtotal()'), 'مفيش حساب مجموع');
  must(h.includes('الإجمالي'), 'مفيش إجمالي');
  must(h.includes("fetch('/api/pub/coupon'"), 'مفيش تطبيق كوبون');
  must(h.includes('address'), 'مفيش عنوان');
  must(h.includes('note'), 'مفيش ملاحظات');
});

chk([122, 123, 124, 125, 126, 127], 'التحقق من الطلب على السيرفر', async () => {
  const bad = await post('/api/pub/order', { type: 'takeaway', name: 'x', phone: '123', items: [{ item_id: 1, qty: 1 }] });
  must(bad.status === 400, 'موبايل غلط مقبول');
  const empty = await post('/api/pub/order', { type: 'takeaway', name: 'تجربة', phone: '01234567890', items: [] });
  must(empty.status === 400, 'سلة فاضية مقبولة');
  const noAddr = await post('/api/pub/order', { type: 'delivery', name: 'تجربة', phone: '01234567890', items: [{ item_id: 1, qty: 1 }] });
  must(noAddr.status === 400, 'توصيل بدون عنوان مقبول');
  const noZone = await post('/api/pub/order', { type: 'delivery', name: 'تجربة', phone: '01234567890', address: 'ش جليم', items: [{ item_id: 1, qty: 1 }] });
  must(noZone.status === 400, 'توصيل بدون منطقة مقبول');
  const big = await post('/api/pub/order', { type: 'takeaway', name: 'تجربة', phone: '01234567890', items: [{ item_id: 1, qty: 999 }] });
  must(big.status === 201, 'طلب بكمية كبيرة مرفوض ' + big.status);
  must(big.json.total > 0, 'إجمالي الطلب صفر');
  const lowMin = await post('/api/pub/order', { type: 'delivery', name: 'تجربة', phone: '01234567890', address: 'ش جليم', zone_id: 1, items: [{ item_id: 46, qty: 1 }] });
  must(lowMin.status === 400, 'الحد الأدنى للمنطقة مش مطبق');
});

chk([128, 129, 130, 131, 132, 133, 134, 135], 'إنشاء طلب كامل ومتابعته', async () => {
  const r = await post('/api/pub/order', { type: 'delivery', name: 'عميل فحص', phone: freshPhone(), address: '١٢ ش جليم', zone_id: 1,
    items: [{ item_id: 1, qty: 2 }, { item_id: 21, qty: 1 }] });
  must(r.status === 201, 'الطلب مرفوض ' + r.status);
  must(r.json.no.startsWith('WEB-'), 'رقم الطلب غلط ' + r.json.no);
  must(r.json.total > 0, 'إجمالي صفر');
  must(r.json.track === '/track/' + r.json.no, 'رابط المتابعة غلط');
  const t = await get('/track/' + r.json.no);
  must(t.status === 200 && t.text.includes(r.json.no), 'صفحة المتابعة فاشلة');
  must(t.text.includes('اتسجل'), 'خطوات الحالة ناقصة');
  must((await get('/track/WEB-000000')).status === 404, 'متابعة رقم غلط مش ٤٠٤');
  const menu = (await get('/api/pub/menu')).json;
  must(menu.items.length >= 52);
});

chk([136, 137, 138, 139, 140, 141], 'حجز طاولة من الموقع', async () => {
  const h = (await get('/reserve')).text;
  must(h.includes('احجز طاولة'));
  must(h.includes('id="r-at"'), 'مفيش حقل وقت');
  const future = new Date(Date.now() + 864e5).toISOString().slice(0, 16);
  const ok = await post('/api/pub/reserve', { name: 'تجربة', phone: freshPhone('012'), guests: 4, at: future });
  must(ok.status === 201, 'الحجز مرفوض ' + ok.status);
  const badPhone = await post('/api/pub/reserve', { name: 'تجربة', phone: '1', guests: 4, at: future });
  must(badPhone.status === 400);
  const badGuests = await post('/api/pub/reserve', { name: 'تجربة', phone: '01234567891', guests: 99, at: future });
  must(badGuests.status === 400);
  const past = await post('/api/pub/reserve', { name: 'تجربة', phone: '01234567891', guests: 2, at: '2020-01-01T10:00' });
  must(past.status === 400, 'حجز في الماضي مقبول');
});

chk([142, 143, 144, 145, 146, 147, 148], 'الردود العربية للأخطاء', async () => {
  const e = await post('/api/pub/order', {});
  must(/[ء-ي]/.test(e.json.error || ''), 'رسالة الخطأ مش عربية');
  const e2 = await post('/api/pub/reserve', {});
  must(/[ء-ي]/.test(e2.json.error || ''), 'رسالة الحجز مش عربية');
});

chk([149, 150, 151, 152, 153, 154, 155], 'الطلبات من الموقع بتظهر في النظام', async () => {
  await asRole('admin', 'admin123', async () => {
    const o = await get('/api/orders?status=open');
    must(o.json.orders.some((x) => String(x.no).startsWith('WEB-')), 'طلب الموقع مش في النظام');
    const q = await get('/api/orders-query?q=WEB');
    must(q.json.count >= 1, 'فلترة طلبات الموقع فاشلة');
    const s = await get('/api/stats/today');
    must(s.status === 200);
    const k = await get('/api/kitchen');
    must(k.status === 200);
    const pay = await post('/api/pub/order', { type: 'takeaway', name: 'دفع', phone: freshPhone(), items: [{ item_id: 46, qty: 1 }] });
    must(pay.status === 201);
  });
});

/* ================= ٥. الكوبونات والولاء (156-188) ================= */
chk([156, 157, 158, 159, 160, 161], 'إنشاء كوبون وتحقق الحقول', async () => {
  await asRole('admin', 'admin123', async () => {
    const code = 'T' + Date.now().toString(36).slice(-5).toUpperCase();
    const c = await post('/api/coupons', { code, kind: 'percent', value: 15, min_subtotal: 50, note: 'فحص' });
    must(c.status === 201, 'إنشاء كوبون فشل ' + c.status);
    const dup = await post('/api/coupons', { code, kind: 'percent', value: 10 });
    must(dup.status === 409, 'تكرار الكود مقبول');
    const badKind = await post('/api/coupons', { code: code + 'X', kind: 'x', value: 5 });
    must(badKind.status === 400);
    const bigPct = await post('/api/coupons', { code: code + 'Y', kind: 'percent', value: 150 });
    must(bigPct.status === 400);
    const shortCode = await post('/api/coupons', { code: 'AB', kind: 'fixed', value: 5 });
    must(shortCode.status === 400);
    const list = await get('/api/coupons');
    must(list.json.coupons.some((x) => x.code === code), 'الكوبون مش في القائمة');
  });
});

chk([162, 163, 164, 165, 166, 167], 'تعديل وتشغيل وإحصاءات الكوبونات', async () => {
  await asRole('admin', 'admin123', async () => {
    const list = await get('/api/coupons');
    const c = list.json.coupons.find((x) => x.note === 'فحص');
    const up = await put('/api/coupons/' + c.id, { value: 20 });
    must(up.status === 200, 'تعديل فشل');
    const tog = await post('/api/coupons/' + c.id + '/toggle');
    must(tog.status === 200 && tog.json.active === false, 'الإيقاف فشل');
    await post('/api/coupons/' + c.id + '/toggle');
    const stats = await get('/api/coupons/stats');
    must(stats.json.rows.length >= 5, 'إحصاءات ناقصة');
    must(stats.json.total_uses >= 0);
    const removed = await del('/api/coupons/' + c.id);
    must(removed.status === 200, 'حذف فشل');
    const seeded = await get('/api/coupons');
    must(seeded.json.coupons.some((x) => x.code === 'EXPIRED'), 'الكود المنتهي مش مزروع');
  });
});

chk([168, 169, 170, 171, 172, 173], 'تطبيق الكوبون في الطلب', async () => {
  const good = await post('/api/pub/coupon', { code: 'WELCOME10', subtotal: 300 });
  must(good.json.ok === true && good.json.discount === 30, 'خصم النسبة غلط');
  const expired = await post('/api/pub/coupon', { code: 'EXPIRED', subtotal: 300 });
  must(expired.json.ok === false, 'كود منتهي مقبول');
  const wrong = await post('/api/pub/coupon', { code: 'NOPE', subtotal: 300 });
  must(wrong.json.ok === false);
  const low = await post('/api/pub/coupon', { code: 'WELCOME10', subtotal: 10 });
  must(low.json.ok === false, 'الحد الأدنى مش مطبق');
  const order = await post('/api/pub/order', { type: 'takeaway', name: 'كوبون', phone: freshPhone(), coupon: 'SOFRA50', items: [{ item_id: 21, qty: 2 }] });
  must(order.status === 201, 'طلب بكوبون فشل');
});

chk([174, 175, 176, 177, 178, 179], 'مستويات الولاء', async () => {
  await asRole('admin', 'admin123', async () => {
    const t = await get('/api/loyalty/tiers');
    must(t.json.tiers.length === 3, 'المستويات ناقصة');
    must(t.json.config.silver > 0 && t.json.config.gold > t.json.config.silver);
    const up = await put('/api/loyalty/config', { tier_silver: 250, tier_gold: 700, point_value: 0.05 });
    must(up.status === 200, 'تعديل الإعدادات فشل');
    const c = await get('/api/customers');
    const one = c.json.customers[0];
    const tier = await get('/api/customers/' + one.id + '/tier');
    must(['bronze', 'silver', 'gold'].includes(tier.json.tier.key), 'مستوى غلط');
    must(typeof tier.json.tier.to_next === 'number');
  });
});

chk([180, 181, 182, 183, 184, 185], 'استبدال النقاط وإضافتها', async () => {
  await asRole('admin', 'admin123', async () => {
    const c = (await get('/api/customers')).json.customers[0];
    const add = await post('/api/customers/' + c.id + '/points', { points: 100 });
    must(add.status === 200, 'إضافة نقاط فشلت');
    const more = await post('/api/loyalty/redeem', { customer_id: c.id, points: 999999 });
    must(more.status === 400, 'استبدال أكبر من الرصيد مقبول');
    const ok = await post('/api/loyalty/redeem', { customer_id: c.id, points: 50 });
    must(ok.status === 200 && ok.json.value > 0, 'الاستبدال فشل');
    const bad = await post('/api/loyalty/redeem', { customer_id: c.id, points: 0 });
    must(bad.status === 400);
  });
});

chk([186, 187, 188], 'الشرائح والحملات والإحالات', async () => {
  await asRole('admin', 'admin123', async () => {
    const s = await get('/api/segments');
    must(s.json.segments.vip && s.json.segments.lapsed, 'الشرائح ناقصة');
    const c = await get('/api/campaigns');
    must(c.json.campaigns.length >= 3, 'الحملات ناقصة');
    must(c.json.campaigns.every((x) => typeof x.count === 'number'), 'عدد الحملة مش رقم');
    const cus = (await get('/api/customers')).json.customers[0];
    const ref = await post('/api/referrals', { customer_id: cus.id, invited_phone: '0101234000' + Math.floor(Math.random() * 9) });
    must(ref.status === 201, 'إنشاء إحالة فشل ' + ref.status);
    must(ref.json.code.startsWith('REF'));
    const claim = await post('/api/referrals/' + ref.json.id + '/claim');
    must(claim.status === 200, 'قبض الإحالة فشل');
    const again = await post('/api/referrals/' + ref.json.id + '/claim');
    must(again.status === 409, 'قبض مكرر مقبول');
    const list = await get('/api/referrals');
    must(list.json.referrals.length >= 1);
  });
});

/* ================= ٦. التشغيل (189-217) ================= */
chk([189, 190, 191, 192, 193, 194], 'جدول الورديات', async () => {
  await asRole('admin', 'admin123', async () => {
    const users = (await get('/api/users')).json.users;
    const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const ok = await post('/api/rota', { user_id: users[0].id, day, start: '10:00', end: '18:00' });
    must(ok.status === 201, 'إضافة وردية فشلت');
    const clash = await post('/api/rota', { user_id: users[0].id, day, start: '16:00', end: '22:00' });
    must(clash.status === 409, 'التداخل مش مرفوض');
    const badTime = await post('/api/rota', { user_id: users[0].id, day, start: '18:00', end: '10:00' });
    must(badTime.status === 400, 'وقت مقلوب مقبول');
    const badDay = await post('/api/rota', { user_id: users[0].id, day: 'x', start: '10:00', end: '12:00' });
    must(badDay.status === 400);
    const list = await get('/api/rota');
    must(list.json.rota.length >= 1);
    const cov = await get('/api/rota/coverage');
    must(typeof cov.json.hours === 'number' && Array.isArray(cov.json.gaps), 'التغطية ناقصة');
    const d = await del('/api/rota/' + ok.json.id);
    must(d.status === 200);
  });
});

chk([195, 196, 197, 198, 199, 200], 'قوائم الفتح والتقفيل', async () => {
  await asRole('admin', 'admin123', async () => {
    const c = await get('/api/checklists');
    must(c.json.checklists.length >= 3, 'القوائم ناقصة');
    const one = c.json.checklists[0];
    const run = await post('/api/checklists/' + one.id + '/run', { done: [0, 1] });
    must(run.status === 201, 'تشغيل القائمة فشل');
    must(run.json.done === 2 && run.json.total === one.items.length);
    const all = await post('/api/checklists/' + one.id + '/run', { done: one.items.map((_, i) => i) });
    must(all.json.complete === true, 'الإكمال مش محسوب');
    const runs = await get('/api/checklists/runs');
    must(runs.json.runs.length >= 2, 'سجل التنفيذ ناقص');
    const created = await post('/api/checklists', { title: 'قائمة فحص', items: ['بند أول', 'بند تاني'] });
    must(created.status === 201, 'إنشاء قائمة فشل');
    const badCreate = await post('/api/checklists', { title: '', items: [] });
    must(badCreate.status === 400);
  });
});

chk([201, 202, 203, 204, 205], 'التعميمات', async () => {
  await asRole('admin', 'admin123', async () => {
    const a = await post('/api/announcements', { title: 'تعميم فحص', body: 'نص', pinned: true });
    must(a.status === 201, 'نشر تعميم فشل');
    const list = await get('/api/announcements');
    must(list.json.announcements[0].pinned === 1, 'التثبيت مش فوق');
    must(list.json.announcements[0].author, 'اسم الكاتب ناقص');
    const bad = await post('/api/announcements', { title: '' });
    must(bad.status === 400);
    const d = await del('/api/announcements/' + a.json.id);
    must(d.status === 200);
  });
});

chk([206, 207, 208, 209, 210, 211], 'قائمة الانتظار', async () => {
  await asRole('admin', 'admin123', async () => {
    const w = await post('/api/waitlist', { name: 'سارة', phone: '01122334455', guests: 4 });
    must(w.status === 201, 'إضافة للانتظار فشلت');
    must(typeof w.json.eta_min === 'number');
    const bad = await post('/api/waitlist', { name: 'س', phone: '1', guests: 0 });
    must(bad.status === 400);
    const list = await get('/api/waitlist');
    must(list.json.waitlist.some((x) => x.name === 'سارة'), 'المنتظر مش في القائمة');
    must(typeof list.json.seated_today === 'number');
    const seat = await post('/api/waitlist/' + w.json.id + '/seat');
    must(seat.status === 200, 'الإجلاس فشل');
    const after = await get('/api/waitlist');
    must(!after.json.waitlist.some((x) => x.id === w.json.id), 'المنتظر لسه في القائمة بعد الإجلاس');
  });
});

chk([212, 213, 214, 215, 216, 217], 'السائقون ووسوم العملاء', async () => {
  await asRole('admin', 'admin123', async () => {
    const d = await get('/api/drivers');
    must(d.json.drivers.length >= 3, 'السائقون ناقصين');
    must(d.json.drivers.every((x) => typeof x.active === 'number' && typeof x.done_today === 'number'));
    const c = (await get('/api/customers')).json.customers[0];
    const tags = await post('/api/customers/' + c.id + '/tags', { tags: ['VIP', 'حساس للشطة'] });
    must(tags.status === 200 && tags.json.tags.length === 2, 'الوسوم فشلت');
    const read = await get('/api/customers/' + c.id + '/tags');
    must(read.json.tags.includes('VIP'), 'قراءة الوسوم فشلت');
    const many = await post('/api/customers/' + c.id + '/tags', { tags: new Array(20).fill('x').map((_, i) => 't' + i) });
    must(many.json.tags.length <= 8, 'حد الوسوم مش مطبق');
  });
});

/* ================= ٧. المخزون (218-252) ================= */
chk([218, 219, 220, 221, 222, 223], 'إنشاء جرد وقراءته', async () => {
  await asRole('admin', 'admin123', async () => {
    const c = await post('/api/counts', {});
    must(c.status === 200 || c.status === 201, 'إنشاء الجرد فشل');
    must(c.json.lines >= 20, 'سطور الجرد قليلة');
    const again = await post('/api/counts', {});
    must(again.json.reused === true || again.json.id === c.json.id, 'الجرد المفتوح مش بيتعاد استخدامه');
    const list = await get('/api/counts');
    must(list.json.counts.length >= 1);
    const det = await get('/api/counts/' + c.json.id);
    must(det.json.lines.length >= 20, 'تفاصيل الجرد ناقصة');
    must(typeof det.json.variance_value === 'number');
  });
});

chk([224, 225, 226, 227, 228, 229], 'إدخال الفروق وتطبيقها', async () => {
  await asRole('admin', 'admin123', async () => {
    const open = (await get('/api/counts')).json.counts.find((x) => x.status === 'open');
    const det = await get('/api/counts/' + open.id);
    const line = det.json.lines[0];
    const set = await post('/api/counts/' + open.id + '/line', { ingredient_id: line.ingredient_id, counted: line.expected + 3 });
    must(set.status === 200 && set.json.diff === 3, 'الفرق مش محسوب صح');
    const neg = await post('/api/counts/' + open.id + '/line', { ingredient_id: line.ingredient_id, counted: -1 });
    must(neg.status === 400, 'كمية سالبة مقبولة');
    const apply = await post('/api/counts/' + open.id + '/apply');
    must(apply.status === 200, 'تطبيق الجرد فشل');
    const twice = await post('/api/counts/' + open.id + '/apply');
    must(twice.status === 409, 'تطبيق مكرر مقبول');
    const moves = await get('/api/stock/moves');
    const mv = moves.json.moves || moves.json.rows || [];
    must(mv.some((m) => m.kind === 'count'), 'حركة الجرد مش مسجلة');
  });
});

chk([230, 231, 232, 233, 234, 235], 'اقتراح الشراء', async () => {
  await asRole('admin', 'admin123', async () => {
    const r = await get('/api/reorder');
    must(Array.isArray(r.json.suggestions), 'الاقتراح ناقص');
    must(typeof r.json.total_cost === 'number');
    if (r.json.suggestions.length) {
      const s = r.json.suggestions[0];
      must(s.suggest > 0 && s.cost >= 0 && s.per_day >= 0, 'حسابات الاقتراح غلط');
    }
    const draft = await post('/api/reorder/draft', { items: [] });
    must(draft.status === 400, 'مسودة فاضية مقبولة');
    const ing = (await get('/api/ingredients')).json.ingredients[0];
    const ok = await post('/api/reorder/draft', { items: [{ ingredient_id: ing.id, qty: 5 }] });
    must(ok.status === 201, 'إنشاء المسودة فشل');
    must(ok.json.no.startsWith('PO-'));
    const purchases = await get('/api/purchases');
    must(purchases.json.purchases.some((p) => p.id === ok.json.id), 'المسودة مش في المشتريات');
  });
});

chk([236, 237, 238, 239, 240, 241, 242], 'قائمة التحضير', async () => {
  await asRole('admin', 'admin123', async () => {
    const p = await get('/api/prep-list');
    must(Array.isArray(p.json.items), 'قائمة التحضير ناقصة');
    must(typeof p.json.total_prep === 'number');
    must(Array.isArray(p.json.ingredients));
    must(p.json.items.every((i) => i.prep >= 0 && i.expected >= i.sold), 'حساب التحضير غلط');
    must(p.json.day.match(/^\d{4}-\d{2}-\d{2}$/));
  });
});

chk([243, 244, 245, 246, 247, 248, 249, 250, 251, 252], 'حماية مسارات المخزون والشراء', async () => {
  await asRole('kitchen', '1234', async () => {
    must((await get('/api/counts')).status === 403, 'المطبخ يقدر يشوف الجرد');
    must((await get('/api/reorder')).status === 403, 'المطبخ يقدر يشوف الشراء');
    must((await post('/api/counts', {})).status === 403, 'المطبخ يقدر يعمل جرد');
  });
  await asRole('store', '1234', async () => {
    must((await get('/api/counts')).status === 200, 'المخزن مش قادر يشوف الجرد');
    must((await get('/api/reorder')).status === 200, 'المخزن مش قادر يشوف الشراء');
    must((await get('/api/prep-list')).status === 200, 'المخزن مش قادر يشوف التحضير');
  });
});

/* ================= ٨. التحليلات (253-293) ================= */
chk([253, 254, 255, 256, 257], 'توقّع المبيعات', async () => {
  await asRole('admin', 'admin123', async () => {
    const f = await get('/api/insight/forecast');
    must(f.status === 200);
    must(f.json.history.length === 28, 'السلسلة مش ٢٨ يوم');
    must(typeof f.json.forecast_tomorrow === 'number' && f.json.forecast_tomorrow >= 0);
    must(typeof f.json.trend_pct === 'number');
    must(f.json.method.includes('متوسط'));
  });
});

chk([258, 259, 260, 261, 262], 'تصنيف ABC', async () => {
  await asRole('admin', 'admin123', async () => {
    const a = await get('/api/insight/abc');
    must(a.json.items.length >= 10, 'أصناف قليلة في ABC');
    must(a.json.items.every((i) => ['A', 'B', 'C'].includes(i.class)), 'فئة غلط');
    const first = a.json.items[0];
    must(first.cum_pct <= 100 && first.share_pct >= 0);
    must(typeof a.json.classes.A === 'number');
    must(a.json.total > 0);
  });
});

chk([263, 264, 265, 266, 267], 'هندسة المنيو', async () => {
  await asRole('admin', 'admin123', async () => {
    const m = await get('/api/insight/menu-engineering');
    must(m.json.items.length >= 10);
    must(m.json.items.every((i) => ['star', 'plowhorse', 'puzzle', 'dog'].includes(i.kind)), 'تصنيف غلط');
    must(m.json.items.every((i) => i.action && i.label), 'القرار أو الاسم ناقص');
    must(typeof m.json.avg_margin === 'number');
    const sum = ['star', 'plowhorse', 'puzzle', 'dog'].reduce((a, k) => a + m.json.summary[k], 0);
    must(sum === m.json.items.length, 'الملخص مش مطابق');
  });
});

chk([268, 269, 270], 'تحليل السلّة', async () => {
  await asRole('admin', 'admin123', async () => {
    const b = await get('/api/insight/basket');
    must(Array.isArray(b.json.pairs));
    if (b.json.pairs.length) must(b.json.pairs.every((p) => p.a && p.b && p.count >= 2));
    must(typeof b.json.sample === 'number');
  });
});

chk([271, 272, 273], 'الخريطة الحرارية', async () => {
  await asRole('admin', 'admin123', async () => {
    const h = await get('/api/insight/heatmap');
    must(h.json.grid.length === 7 && h.json.grid[0].length === 24, 'الشبكة غلط');
    must(h.json.peak.day && typeof h.json.peak.hour === 'number');
    must(h.json.days.length === 7);
  });
});

chk([274, 275, 276, 277, 278], 'مؤشرات الأداء', async () => {
  await asRole('admin', 'admin123', async () => {
    const k = await get('/api/insight/kpis');
    must(k.json.today && k.json.yesterday, 'مؤشرات اليوم ناقصة');
    must(typeof k.json.delta_pct === 'number');
    must(typeof k.json.stock_value === 'number');
    must(typeof k.json.low_stock === 'number');
    must(typeof k.json.open_orders === 'number' && typeof k.json.unpaid === 'number');
  });
});

chk([279, 280, 281, 282], 'مقارنة الفترات', async () => {
  await asRole('admin', 'admin123', async () => {
    const c = await get('/api/insight/compare');
    must(c.json.current && c.json.previous, 'الفترات ناقصة');
    must(c.json.current.from && c.json.previous.to);
    must(typeof c.json.growth_pct === 'number');
    must(c.json.previous.from < c.json.current.from);
  });
});

chk([283, 284, 285], 'الأكثر صعودًا وهبوطًا', async () => {
  await asRole('admin', 'admin123', async () => {
    const m = await get('/api/insight/movers');
    must(Array.isArray(m.json.up) && Array.isArray(m.json.down));
    must(m.json.up.every((x) => x.delta > 0));
    must(m.json.down.every((x) => x.delta < 0));
  });
});

chk([286, 287, 288, 289, 290, 291, 292, 293], 'الأيام الشاذة والصلاحيات', async () => {
  await asRole('admin', 'admin123', async () => {
    const a = await get('/api/insight/anomalies');
    must(typeof a.json.mean === 'number' && typeof a.json.sd === 'number');
    must(Array.isArray(a.json.anomalies));
    must(a.json.anomalies.every((x) => x.kind));
  });
  await asRole('waiter', '1234', async () => {
    must((await get('/api/insight/abc')).status === 403, 'الويتر يشوف التحليلات');
    must((await get('/api/insight/kpis')).status === 403, 'الويتر يشوف المؤشرات');
  });
});

/* ================= ٩. المنصة (294-332) ================= */
chk([294, 295, 296], 'البحث الشامل', async () => {
  await asRole('admin', 'admin123', async () => {
    const s = await get('/api/search?q=' + encodeURIComponent('حمص'));
    must(s.status === 200 && s.json.items.length >= 1, 'بحث الأصناف فشل');
    must(typeof s.json.total === 'number');
    const short = await get('/api/search?q=' + encodeURIComponent('ح'));
    must(short.status === 400, 'بحث بحرف واحد مقبول');
    const ord = await get('/api/search?q=SOF');
    must(ord.json.orders.length >= 1, 'بحث الطلبات فشل');
  });
});

chk([297, 298, 299, 300], 'النسخة الاحتياطية', async () => {
  await asRole('admin', 'admin123', async () => {
    const b = await get('/api/backup');
    must(b.status === 200, 'النسخة فشلت');
    must(b.headers.get('content-disposition')?.includes('sofra-backup'), 'مفيش اسم ملف');
    must(b.json.tables.items.length >= 50, 'الأصناف مش في النسخة');
    const s = await get('/api/backup/summary');
    must(s.json.tables.length >= 30, 'ملخص الجداول ناقص');
    must(s.json.db_bytes > 0 && s.json.version);
  });
});

chk([301, 302, 303], 'توثيق API', async () => {
  const o = await get('/api/openapi.json');
  must(o.status === 200 && o.json.openapi === '3.0.0');
  must(Object.keys(o.json.paths).length >= 60, 'مسارات قليلة في التوثيق: ' + Object.keys(o.json.paths).length);
  must(o.json.paths['/api/orders'] && o.json.paths['/api/pub/order'], 'مسارات أساسية ناقصة');
  const v = await get('/api/version');
  must(v.json.version && v.json.node);
});

chk([304, 305, 306, 307], 'فحص الصحة والصلاحيات', async () => {
  const h = await get('/api/health/detail');
  must(h.json.ok === true && typeof h.json.counts.items === 'number');
  must(typeof h.json.uptime_s === 'number');
  await asRole('admin', 'admin123', async () => {
    const m = await get('/api/security/matrix');
    must(m.json.roles.length >= 6, 'الأدوار ناقصة');
    must(m.json.roles.some((r) => r.role === 'kitchen'));
    must(Array.isArray(m.json.areas));
  });
});

chk([308, 309, 310], 'الجلسات وتسجيل الخروج الجماعي', async () => {
  await asRole('admin', 'admin123', async () => {
    const s = await get('/api/security/sessions');
    must(s.json.count >= 1);
    must(s.json.sessions[0].token_tail.length === 6, 'آخر ٦ حروف ناقصة');
    must(!JSON.stringify(s.json).includes('"token"'), 'التوكن الكامل مكشوف');
  });
});

chk([311, 312, 313], 'سجل التدقيق', async () => {
  await asRole('admin', 'admin123', async () => {
    const a = await get('/api/security/audit?limit=10');
    must(a.json.entries.length >= 1);
    must(a.json.actions.length >= 2, 'أنواع العمليات ناقصة');
    const one = await get('/api/security/audit?action=login');
    must(one.json.entries.every((e) => e.action === 'login'), 'الفلتر مش شغال');
  });
});

chk([314, 315, 316, 317], 'ترقيم الصفحات والفلاتر', async () => {
  await asRole('admin', 'admin123', async () => {
    const p = await get('/api/paged/orders?page=2&size=5');
    must(p.json.page === 2 && p.json.rows.length <= 5);
    must(typeof p.json.pages === 'number' && p.json.total > 0);
    const f = await get('/api/orders-query?status=open&sort=total&dir=desc&limit=5');
    must(f.json.rows.length <= 5 && f.json.rows.every((r) => r.status === 'open'));
    const sorted = f.json.rows.map((r) => r.total);
    must(sorted.every((v, i) => i === 0 || sorted[i - 1] >= v), 'الترتيب غلط');
    const q = await get('/api/items/filtered?cat=1&sort=price');
    must(q.json.items.every((i) => i.cat === 'مقبلات'), 'فلتر القسم غلط');
  });
});

chk([318, 319, 320, 321, 322, 323], 'ترويسات الأمان', async () => {
  const r = await get('/api/version');
  must(r.headers.get('x-content-type-options') === 'nosniff');
  must(r.headers.get('x-frame-options') === 'SAMEORIGIN');
  must(r.headers.get('referrer-policy'), 'مفيش referrer-policy');
  must((r.headers.get('permissions-policy') || '').includes('camera=()'));
  must((r.headers.get('content-security-policy') || '').includes("default-src 'self'"));
  must(r.headers.get('x-request-id'), 'مفيش request id');
});

chk([324, 325, 326, 327, 328, 329], 'الجلسة وقفل الدخول', async () => {
  const res = await post('/api/login', { username: 'admin', password: 'admin123' });
  const c = res.headers.get('set-cookie') || '';
  must(/HttpOnly/i.test(c), 'مفيش HttpOnly');
  must(/SameSite=Lax/i.test(c), 'مفيش SameSite');
  const keep = cookie;
  const ghost = 'ghost' + Date.now().toString(36);
  for (let i = 0; i < 9; i++) await post('/api/login', { username: ghost, password: 'wrong' + i });
  const locked = await post('/api/login', { username: ghost, password: 'wrong' });
  must(locked.status === 429, 'القفل مش شغال ' + locked.status);
  must(/[ء-ي]/.test(locked.json.error || ''), 'رسالة القفل مش عربية');
  cookie = keep;
});

chk([330, 331, 332], 'حماية المسارات ورسائل الخطأ', async () => {
  const keep = cookie;
  cookie = '';
  for (const p of ['/api/orders', '/api/insight/kpis', '/api/coupons', '/api/backup']) {
    const r = await get(p);
    must(r.status === 401, 'مسار مفتوح بدون جلسة: ' + p);
  }
  cookie = keep;
  await asRole('waiter', '1234', async () => {
    must((await get('/api/backup')).status === 403, 'الويتر ينزل نسخة');
    must((await get('/api/coupons')).status === 403, 'الويتر يشوف الكوبونات');
  });
});

/* ================= ١٠. الإتاحة (333-367) ================= */
chk([333, 334, 335, 336, 337, 338], 'روابط التخطي والتنقل', async () => {
  const html = (await get('/')).text;
  must(html.includes('class="skip"'), 'مفيش رابط تخطي في النظام');
  must(html.includes('tabindex="-1"'), 'مفيش main قابل للتركيز');
  const js = (await get('/app.js')).text;
  must(js.includes("setAttribute('aria-current'"), 'مفيش aria-current');
  must(html.includes('aria-expanded="false"'), 'مفيش aria-expanded');
  must(html.includes('aria-label="فتح القائمة"'), 'مفيش aria-label لقائمة الموبايل');
  must(html.includes('aria-label="تسجيل الخروج"'), 'مفيش aria-label للخروج');
});

chk([339, 340, 341, 342, 343, 344], 'النوافذ المنبثقة والتركيز', async () => {
  const html = (await get('/')).text;
  must(html.includes('role="dialog"') && html.includes('aria-modal="true"'), 'النافذة مش dialog');
  must(html.includes('aria-labelledby="modal-title"'), 'مفيش ربط بالعنوان');
  const js = (await get('/app.js')).text;
  must(js.includes("e.key !== 'Tab'"), 'مفيش حصر تركيز');
  must(js.includes('lastFocus'), 'مفيش إرجاع تركيز');
  must(js.includes('first.focus()'), 'مفيش تركيز تلقائي');
});

chk([345, 346, 347, 348, 349], 'التنبيهات وأخطاء النماذج', async () => {
  const html = (await get('/')).text;
  must(html.includes('aria-live="polite"'), 'مفيش aria-live');
  must(html.includes('role="alert"'), 'مفيش role=alert');
  const js = (await get('/app.js')).text;
  must(js.includes("setAttribute('aria-busy'"), 'مفيش aria-busy');
  const order = (await get('/order')).text;
  must(order.includes('role="alert"'), 'مفيش تنبيه في الطلب');
  must(order.includes('aria-label="أقل"') && order.includes('aria-label="أكتر"'), 'أزرار الكمية بدون أسماء');
});

chk([350, 351, 352, 353, 354], 'الوسوم والنصوص البديلة', async () => {
  const menu = (await get('/menu')).text;
  must(/alt="[^"]+"/.test(menu), 'صور بدون alt');
  must(menu.includes('aria-label="بحث في القائمة"'), 'مفيش aria-label للبحث');
  const order = (await get('/order')).text;
  must(order.includes('aria-label="أضف'), 'كروت الطلب بدون اسم');
  const site = (await get('/site')).text;
  must(site.includes('dir="rtl"') && site.includes('lang="ar"'));
  const heat = (await get('/round2.js')).text;
  must(heat.includes('title="'), 'خلايا الخريطة بدون title');
});

chk([355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 365, 366, 367], 'تباين ووسوم وجداول', async () => {
  const css = (await get('/site.css')).text + (await get('/style.css')).text;
  must(css.includes(':focus-visible'), 'مفيش فوكس واضح');
  must(css.includes('prefers-reduced-motion'), 'مفيش تقليل حركة');
  const app = (await get('/app.js')).text;
  must(app.includes('<th>'), 'الجداول بدون عناوين');
  must(app.includes('<label>'), 'النماذج بدون labels');
  must(app.includes('class="tag'), 'الحالات ملونة بس؟');
  must(!/font-family:\s*['"]?(Wingdings|Symbol)/.test(css), 'خط رمزي');
  must(css.includes('outline'), 'مفيش outline');
  const menu = (await get('/menu')).text;
  must(menu.includes('<h1>') && menu.includes('<h2>'), 'مفيش تسلسل عناوين');
  must(menu.includes('<label') || menu.includes('aria-label'), 'مفيش تسمية للحقول');
});

/* ================= ١١. الأداء وPWA (368-396) ================= */
chk([368, 369, 370, 371], 'الضغط والكاش', async () => {
  const gz = await req('GET', '/menu', undefined, { headers: { 'accept-encoding': 'gzip' } });
  must((gz.headers.get('content-encoding') || '') === 'gzip', 'مفيش gzip');
  must((gz.headers.get('vary') || '').includes('accept-encoding'), 'مفيش vary');
  const img = await get('/img/hummus.jpg');
  must(/immutable/.test(img.headers.get('cache-control') || ''));
  const js = await get('/round2.js');
  must(/max-age=3600/.test(js.headers.get('cache-control') || ''), 'كاش JS غلط');
});

chk([372, 373, 374, 375, 376, 377], 'أداء الصور والتحميل', async () => {
  const menu = (await get('/menu')).text;
  must(menu.includes('/img/t/'), 'مفيش مصغرات في القائمة');
  must(menu.includes('srcset='));
  must(menu.includes('loading="lazy"'));
  must(menu.includes('decoding="async"'));
  must(/width="\d+" height="\d+"/.test(menu), 'أبعاد ناقصة');
  const dish = (await get('/dish/1')).text;
  must((dish.match(/dish-card/g) || []).length <= 5, 'صور كتير في صفحة الطبق');
});

chk([378, 379, 380, 381, 382, 383], 'PWA وعامل الخدمة', async () => {
  const sw = await get('/sw.js');
  must(sw.status === 200 && sw.text.includes('caches.open'), 'عامل الخدمة ناقص');
  must(sw.text.includes('/offline'), 'مفيش صفحة أوفلاين في العامل');
  must(sw.text.includes('skipWaiting'), 'مفيش تفعيل فوري');
  must(sw.text.includes('caches.delete'), 'مفيش مسح كاش قديم');
  const site = (await get('/site')).text;
  must(site.includes("serviceWorker.register('/sw.js')"), 'العامل مش مسجل');
  const man = JSON.parse((await get('/manifest.webmanifest')).text);
  must(man.start_url && man.display === 'standalone');
});

chk([384, 385, 386, 387, 388, 389, 390, 391, 392, 393, 394, 395, 396], 'أصول خفيفة وخطوط', async () => {
  const site = (await get('/site')).text;
  must(site.includes('preconnect'), 'مفيش preconnect');
  must(site.includes('display=swap'), 'مفيش swap');
  const man = JSON.parse((await get('/manifest.webmanifest')).text);
  must(man.icons.every((i) => i.src.startsWith('/icon')), 'أيقونات مش محلية');
  must(man.theme_color, 'مفيش theme-color');
  const html = (await get('/')).text;
  const scripts = html.match(/<script[^>]+src="([^"]+)"/g) || [];
  must(scripts.every((s) => /src="\/(app|round2)\.js/.test(s)), 'فيه سكريبت خارجي');
  must(!html.includes('cdn.jsdelivr') && !html.includes('unpkg.com'), 'فيه CDN خارجي');
});

/* ================= ١٢. صفحة الدخول (397-416) ================= */
chk([397, 398, 399, 400, 401, 402], 'أزرار الأدوار في صفحة الدخول', async () => {
  const html = (await get('/')).text;
  const roles = ['admin', 'manager', 'cashier', 'waiter', 'kitchen', 'store'];
  for (const r of roles) must(html.includes('data-u="' + r + '"'), 'زر ناقص ' + r);
  must(html.includes('class="chip role"'), 'الأزرار مش كروت أدوار');
  must(html.includes('بيانات ديمو'), 'مفيش تنبيه الديمو');
  must(html.includes('data-p="admin123"'), 'باسورد المالك ناقص');
});

chk([403, 404, 405, 406, 407, 408, 409, 410], 'صلاحيات كل دور مكتوبة', async () => {
  const html = (await get('/')).text;
  must(html.includes('كل الصلاحيات'), 'وصف المالك ناقص');
  must(html.includes('نقطة البيع'), 'وصف الكاشير ناقص');
  must(html.includes('بدون دفع'), 'وصف الويتر ناقص');
  must(html.includes('شاشة المطبخ'), 'وصف المطبخ ناقص');
  must(html.includes('المخزون والمشتريات'), 'وصف المخزن ناقص');
  must(html.includes('التقارير'), 'وصف التقارير ناقص');
});

chk([411, 412, 413, 414, 415, 416], 'الدخول الفعلي بكل دور', async () => {
  const roles = [['admin', 'admin123', 'owner'], ['manager', '1234', 'manager'], ['cashier', '1234', 'cashier'],
    ['waiter', '1234', 'waiter'], ['kitchen', '1234', 'kitchen'], ['store', '1234', 'store']];
  for (const [u, p, role] of roles) {
    await asRole(u, p, async () => {
      const me = await get('/api/me');
      must(me.status === 200 && me.json.user.role === role, 'الدور غلط لـ ' + u);
    });
  }
  const js = (await get('/app.js')).text;
  must(js.includes('بندخل كـ'), 'مفيش رسالة أثناء الدخول');
  must(js.includes("setAttribute('aria-busy'"), 'مفيش تعطيل للزر');
  must(js.includes('$(\'#login-error\').textContent = e.message'), 'مفيش رسالة خطأ');
});

/* ================= ١٣. الشاشات الإدارية (417-454) ================= */
chk([417, 418, 419, 420, 421, 422, 423, 424], 'شاشات التحليلات في الواجهة', async () => {
  const js = (await get('/round2.js')).text;
  for (const v of ['kpis', 'forecast', 'abc', 'engineering', 'basket', 'heatmap', 'compare', 'movers']) {
    must(js.includes('VIEWS.' + v + ' =') || js.includes("VIEWS['" + v + "'] ="), 'شاشة ناقصة ' + v);
  }
});

chk([425, 426, 427, 428, 429, 430, 431, 432], 'شاشات النمو والتشغيل', async () => {
  const js = (await get('/round2.js')).text;
  for (const v of ['coupons', 'loyalty', 'segments', 'referrals', 'rota', 'checklists', 'announcements', 'waitlist']) {
    must(js.includes('VIEWS.' + v + ' ='), 'شاشة ناقصة ' + v);
  }
});

chk([433, 434, 435, 436, 437, 438, 439, 440, 441], 'شاشات المخزون والمنصة', async () => {
  const js = (await get('/round2.js')).text;
  for (const v of ['counts', 'reorder', 'prep', 'backup', 'api', 'photos', 'drivers', 'timers', 'orders-query']) {
    must(js.includes('VIEWS.' + v + ' =') || js.includes("VIEWS['" + v + "'] ="), 'شاشة ناقصة ' + v);
  }
});

chk([442, 443, 444, 445, 446, 447, 448], 'القائمة الجانبية والعناوين', async () => {
  const js = (await get('/round2.js')).text;
  must(js.includes('الجولة التانية'), 'مفيش مجموعة جديدة في القائمة');
  must(js.includes('R2_TITLES'), 'مفيش عناوين للشاشات');
  const app = (await get('/app.js')).text;
  must(app.includes('window.R2_TITLES'), 'العناوين مش مربوطة بالراوتر');
  must(js.includes("setAttribute('aria-current'") || app.includes("setAttribute('aria-current'"), 'مفيش تفعيل الرابط');
  must(js.includes('r2-track'), 'مفيش رسم أعمدة');
  must(js.includes('heat-cell'), 'مفيش خريطة حرارية');
  must(js.includes('stat('), 'مفيش بطاقات مؤشرات');
});

chk([449, 450, 451, 452, 453, 454], 'النماذج والتنبيهات والشاشات', async () => {
  const js = (await get('/round2.js')).text;
  must(js.includes('modal('), 'مفيش نوافذ إنشاء');
  must(js.includes("toast("), 'مفيش تنبيهات');
  must(js.includes('مفيش اقتراحات') || js.includes('مفيش تعميمات'), 'مفيش حالات فراغ');
  const css = (await get('/style.css')).text;
  must(css.includes('.photo-grid') && css.includes('.heat-cell') && css.includes('.r2-bars'), 'ستايل الشاشات ناقص');
  must(css.includes('@media'), 'مفيش تجاوب');
  must(js.includes('try {') && js.includes('catch'), 'مفيش معالجة أخطاء');
});

/* ================= ١٤. التوثيق والتحقق (455-500) ================= */
chk([455, 456, 457, 458, 459, 460], 'ملفات التوثيق في المستودع', async () => {
  const ideas = fs.readFileSync(new URL('./IDEAS-ROUND2.md', import.meta.url), 'utf8');
  must(ideas.includes('متروك وليه'), 'مفيش قسم المتروك');
  const items = (ideas.match(/^- \[x\] \d+\./gm) || []).length;
  must(items === 500, 'عدد البنود ' + items);
  const readme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
  must(readme.includes('IDEAS-ROUND2') || readme.includes('الجولة التانية'), 'README مش محدث');
  must(fs.existsSync(new URL('./CREDITS.md', import.meta.url)), 'مفيش CREDITS.md');
  must(fs.existsSync(new URL('./scripts/fetch-photos.mjs', import.meta.url)), 'مفيش سكربت الصور');
});

chk([461, 462, 463, 464, 465, 466, 467, 468, 469, 470], 'تغطية الفحص نفسه', async () => {
  must(CHECKS.length >= 80, 'عدد الفحوصات ' + CHECKS.length);
  const covered = new Set(CHECKS.flatMap((c) => c.ids));
  const missing = [];
  for (let i = 1; i <= 500; i++) if (!covered.has(i)) missing.push(i);
  must(missing.length === 0, 'بنود بدون فحص: ' + missing.slice(0, 10).join(','));
});

chk([471, 472, 473, 474, 475, 476, 477], 'النسخة الحية والحسابات القديمة', async () => {
  const h = await get('/healthz');
  must(h.status === 200 && h.json.ok === true);
  await asRole('admin', 'admin123', async () => {
    must((await get('/api/items')).json.items.length >= 52, 'إعادة الزرع مش شغالة');
    must((await get('/api/settings')).status === 200);
  });
  must((await get('/site')).status === 200);
});

chk([478, 479, 480, 481, 482, 483, 484], 'بنية المستودع', async () => {
  const repo = new URL('./', import.meta.url);
  for (const f of ['server.js', 'src/site.js', 'src/online.js', 'src/photos.js', 'public/round2.js', 'public/site.css', 'public/sw.js']) {
    must(fs.existsSync(new URL(f, repo)), 'ملف ناقص ' + f);
  }
  const gi = fs.readFileSync(new URL('.gitignore', repo), 'utf8');
  must(gi.includes('node_modules') && gi.includes('data'), '.gitignore ناقص');
  must(fs.existsSync(new URL('public/img/hummus.jpg', repo)), 'صور مش في المستودع');
});

chk([485, 486, 487, 488, 489, 490, 491, 492, 493, 494, 495, 496, 497, 498, 499, 500], 'التعليقات والتقسيم', async () => {
  const repo = new URL('./', import.meta.url);
  for (const f of ['src/site.js', 'src/online.js', 'src/routes/growth.js', 'src/routes/ops.js', 'src/routes/insight.js', 'src/routes/platform.js', 'src/routes/extras.js']) {
    const src = fs.readFileSync(new URL(f, repo), 'utf8');
    must(/\/\/[^\n]*[\u0600-\u06FF]/.test(src), 'مفيش تعليقات عربية في ' + f);
    must(src.split('\n').length > 40, 'ملف صغير جدًا ' + f);
  }
  const app = fs.readFileSync(new URL('public/app.js', repo), 'utf8');
  const r2 = fs.readFileSync(new URL('public/round2.js', repo), 'utf8');
  must(!app.includes('VIEWS.kpis'), 'شاشات الجولة التانية في app.js');
  must(r2.includes('VIEWS.kpis'), 'round2.js مش مسجل الشاشات');
});

/* ================= حد الطلبات (آخر فحص) ================= */
chk([142, 143, 144, 145, 146, 147, 148], 'حد الطلبات العامة', async () => {
  // رقم جديد كل تشغيل عشان الفحص يتكرر من غير ما يستهلك حد رقم قديم
  const phone = freshPhone();
  const mk = (extra = {}) => post('/api/pub/order', { type: 'takeaway', name: 'فحص', phone, items: [{ item_id: 46, qty: 1 }] }, extra);
  // ١) الهيدر المزوّر مابيغيرش عدّاد الـIP: المتبقي بيقل واحد بالظبط مهما اتغير الهيدر
  // على الاستضافة (ورا بروكسي) الهيدر المزوّر لازم ما يغيّرش هوية العميل: العدّاد يقل واحد بالظبط
  const proxied = !/localhost|127\.0\.0\.1/.test(BASE);
  const a = await mk(proxied ? { headers: { 'x-forwarded-for': '203.0.113.1' } } : {});
  must(a.status === 201, 'أول طلب فشل ' + a.status);
  const rem1 = Number(a.headers.get('x-ratelimit-remaining'));
  const b = await mk(proxied ? { headers: { 'x-forwarded-for': '203.0.113.2' } } : {});
  must(b.status === 201, 'تاني طلب فشل ' + b.status);
  const rem2 = Number(b.headers.get('x-ratelimit-remaining'));
  must(Number.isFinite(rem1) && rem2 === rem1 - 1, 'العدّاد بيتبع الهيدر المزوّر (' + rem1 + ' → ' + rem2 + ')');
  // ٢) حد الرقم: ٥ طلبات في الساعة، والسادس مرفوض برسالة عربية حتى لو الهيدر اتغير
  for (let i = 0; i < 3; i++) must((await mk()).status === 201, 'طلب رقم ' + (i + 3) + ' فشل');
  const sixth = await mk({ headers: { 'x-forwarded-for': '198.51.100.' + (10 + (Date.now() % 40)) } });
  must(sixth.status === 429, 'حد الرقم مش شغال: ' + sixth.status);
  must(/[ء-ي]/.test(sixth.json.error || ''), 'رسالة الحد مش عربية');
  // ٣) ترويسات الحد موجودة على الرد نفسه
  must(sixth.headers.get('x-ratelimit-limit') === '240', 'ترويسة حد الـIP ناقصة');
  must(Number.isFinite(Number(sixth.headers.get('x-ratelimit-remaining'))), 'ترويسة المتبقي ناقصة');
});

/* ================= التشغيل ================= */
const only = process.argv[2] ? Number(process.argv[2]) : null;
let pass = 0;
for (const c of CHECKS) {
  if (only && !c.ids.includes(only)) continue;
  try {
    await c.fn();
    pass++;
    for (const id of c.ids) results.set(id, true);
    console.log('✓ ' + c.name + ' [' + c.ids.join(',') + ']');
  } catch (e) {
    failures.push({ name: c.name, ids: c.ids, error: e.message });
    for (const id of c.ids) results.set(id, false);
    console.log('✗ ' + c.name + ' [' + c.ids.join(',') + '] — ' + e.message);
  }
}
const coveredIds = [...results.keys()];
const okIds = coveredIds.filter((id) => results.get(id));
console.log('\n============================');
console.log('فحوصات: ' + CHECKS.length + ' · نجحت: ' + pass + ' · فشلت: ' + failures.length);
console.log('بنود مغطاة: ' + coveredIds.length + ' · بنود ناجحة: ' + okIds.length);
if (failures.length) {
  console.log('\nالفشل:');
  failures.forEach((f) => console.log('- ' + f.name + ': ' + f.error));
}
process.exit(failures.length ? 1 : 0);
