// الموقع العام: صفحة الهبوط، القائمة، صفحة الطبق، الاعتمادات، خريطة الموقع
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, money } = require('./db');
const { settings, assetVersion } = require('./util');
const photos = require('./photos.json');

const r = express.Router();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pic = (v) => (v && String(v).startsWith('/') ? v : '');
// صورة متجاوبة: مقاس صغير للكروت + srcset بثلاث مقاسات
function img(v, alt, w = 480, h = 360, cls = '') {
  const src = pic(v);
  if (!src) return `<div class="noimg">${esc(v || '🍽️')}</div>`;
  const thumb = src.replace('/img/', '/img/t/');
  return `<img class="${cls}" src="${esc(thumb)}" srcset="${esc(thumb)} 480w, ${esc(src)} 1280w" sizes="(max-width:700px) 90vw, 300px" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
}
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }).replace(/\u066C/g, ',').replace(/\u066B/g, '.');
// أرقام عربية-هندية وجمع عربي صح: ١ دقيقة واحدة · دقيقتان · ٦ دقائق · ١٢ دقيقة
const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const ar = (v) => String(Math.round(Number(v) || 0)).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
function arPlural(n, one, two, few, many) {
  const v = Math.round(Number(n) || 0);
  const h = v % 100;
  if (v === 1) return one;
  if (v === 2) return two;
  if (h >= 3 && h <= 10) return ar(v) + ' ' + few;
  return ar(v) + ' ' + many;
}
// المحطة في المطبخ (hot/cold/bar) مش سمة للعميل — بنعرضها كطريقة تقديم بالعربي
// bar بيستخدم للمشروبات والساندوتشات مع بعض، فبنعرض «في كوب» للمشروبات بس
function serving(it) {
  if (it.station === 'hot') return 'ساخن';
  if (it.station === 'cold') return 'بارد';
  if (it.station === 'bar' && /مشروب/.test(String(it.cat_name || ''))) return 'في كوب';
  return '';
}

function page({ title, desc, body, active = '', extraHead = '', path = '' }) {
  const s = settings();
  return `<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:image" content="/img/hero-2.jpg">
<meta property="og:url" content="${esc(path || '/site')}"><link rel="canonical" href="${esc(path || '/site')}">
<meta name="theme-color" content="#0f172a">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🍽️</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/site.css?v=${assetVersion()}">${extraHead}
</head><body>
<a class="skip" href="#main">تخطَّ للقائمة الرئيسية</a>
<header class="site-head">
  <a class="logo" href="/site"><span>🍽️</span> ${esc(s.name || 'سفرة')}</a>
  <nav class="site-nav" aria-label="القائمة الرئيسية">
    <a href="/site" class="${active === 'home' ? 'on' : ''}">الرئيسية</a>
    <a href="/menu" class="${active === 'menu' ? 'on' : ''}">القائمة</a>
    <a href="/order" class="${active === 'order' ? 'on' : ''}">اطلب أونلاين</a>
    <a href="/credits" class="${active === 'credits' ? 'on' : ''}">مصادر الصور</a>
    <a class="cta" href="/">دخول النظام</a>
  </nav>
</header>
<main id="main" tabindex="-1">${body}</main>
<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});</script>
<footer class="site-foot">
  <div><b>${esc(s.name || 'سفرة')}</b> — ${esc(s.tagline || 'مطبخ مصري بيتي')}</div>
  <div class="muted">بيانات تجريبية للعرض · الصور بتراخيص حرة موثّقة في <a href="/credits">صفحة المصادر</a></div>
  <div class="muted">${s.phone ? esc(s.phone) : 'نسخة تجريبية — مفيش رقم حقيقي متسجل'}</div>
</footer>
</body></html>`;
}

const itemsQ = `SELECT i.*, c.name cat_name, c.icon cat_icon, c.name_en cat_en FROM items i JOIN categories c ON c.id=i.cat_id WHERE i.active=1`;

function card(it) {
  return `<a class="dish-card" href="/dish/${it.id}">
    ${img(it.image, it.name)}
    <div class="dish-body"><h3>${esc(it.name)}</h3><p class="muted">${esc(it.desc || it.name_en || '')}</p>
    <div class="price">${fmt(it.price)} ${esc(settings().currency || 'ج.م')}</div></div></a>`;
}

// ---------- صفحة الهبوط ----------
r.get('/site', (req, res) => {
  const s = settings();
  const featured = db.prepare(`${itemsQ} ORDER BY i.sold DESC LIMIT 8`).all();
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort, id').all();
  const counts = db.prepare('SELECT (SELECT COUNT(*) FROM items WHERE active=1) dishes, (SELECT COUNT(*) FROM customers) guests').get();
  const jsonld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Restaurant', name: s.name || 'سفرة',
    servesCuisine: 'Egyptian', priceRange: '$$', telephone: s.phone || '',
    address: { '@type': 'PostalAddress', addressLocality: 'الإسكندرية', addressCountry: 'EG' },
    hasMenu: '/menu',
  });
  res.send(page({
    title: `${s.name || 'سفرة'} — ${s.tagline || 'مطبخ مصري بيتي'}`,
    desc: 'سفرة: أكل بيتي مصري على أصوله. شوف القائمة بالصور، اطلب أونلاين أو احجز طاولة.',
    active: 'home',
    extraHead: `<script type="application/ld+json">${jsonld}</script>`,
    body: `
<section class="hero">
  <div class="hero-text">
    <p class="kicker">مطبخ مصري · طازج يوميًا</p>
    <h1>${esc(s.name || 'سفرة')} — أكل بيتي على أصوله</h1>
    <p class="lead">${arPlural(counts.dishes, 'طبق واحد', 'طبقان', 'أطباق', 'طبق')} مصري، من الكشري والملوخية للمشاوي والكنافة. كل طبق ليه صورة حقيقية ومكوناته وسعره واضحين.</p>
    <div class="hero-actions"><a class="btn primary" href="/menu">شوف القائمة</a><a class="btn ghost" href="/order">اطلب أونلاين</a></div>
    <p class="muted small">${s.phone ? esc(s.phone) + ' · ' : ''}مفتوح يوميًا ${esc(s.hours || '١٢ ظهرًا — ٢ بعد منتصف الليل')}${s.phone ? '' : ' · رقم المطعم بيتضاف من الإعدادات'}</p>
  </div>
  <div class="hero-img"><img src="/img/hero-2.jpg" alt="مشاوي على الفحم في سفرة" width="900" height="600"></div>
</section>

<section class="wrap">
  <div class="row-between"><h2>أطباق بنحبها</h2><a href="/menu">كل القائمة ←</a></div>
  <div class="dish-grid">${featured.map(card).join('')}</div>
</section>

<section class="wrap features">
  <div class="feat"><img src="/img/kitchen.jpg" alt="المطبخ" loading="lazy" width="600" height="400"><h3>مطبخ مفتوح</h3><p>كل حاجة تتحضر في نفس اليوم، ومفيش تجميد.</p></div>
  <div class="feat"><img src="/img/spices.jpg" alt="بهارات" loading="lazy" width="600" height="400"><h3>بهارات بيتنا</h3><p>خلطات بنطحنها بنفسنا، من غير ألوان ولا مكسبات.</p></div>
  <div class="feat"><img src="/img/bread.jpg" alt="عيش بلدي" loading="lazy" width="600" height="400"><h3>عيش بلدي طازة</h3><p>بيتخبز كل ساعة، وبيوصل سخن على الطاولة.</p></div>
</section>

<section class="wrap">
  <h2>الأقسام</h2>
  <div class="cats">${cats.map((c) => `<a class="cat-chip" href="/menu#cat-${c.id}">${esc(c.icon)} ${esc(c.name)}</a>`).join('')}</div>
</section>

<section class="wrap band">
  <div><h2>احجز أو اطلب</h2><p class="muted">${arPlural(counts.guests, 'عميل واحد سجّل', 'عميلان سجّلوا', 'عملاء سجّلوا', 'عميل سجّلوا')} معانا. اطلب أونلاين وتابع حالة طلبك برقمه${s.phone ? '، أو كلمنا على ' + esc(s.phone) : ''}.</p></div>
  <div class="row"><a class="btn primary" href="/order">اطلب دلوقتي</a><a class="btn ghost" href="/menu">تصفح القائمة</a></div>
</section>`,
  }));
});

// ---------- القائمة ----------
r.get('/menu', (req, res) => {
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort, id').all();
  const items = db.prepare(`${itemsQ} ORDER BY i.cat_id, i.id`).all();
  const s = settings();
  const menuLd = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Menu', name: 'قائمة سفرة',
    hasMenuSection: cats.map((c) => ({
      '@type': 'MenuSection', name: c.name,
      hasMenuItem: items.filter((i) => i.cat_id === c.id).map((i) => ({
        '@type': 'MenuItem', name: i.name, description: i.desc || '',
        offers: { '@type': 'Offer', price: i.price, priceCurrency: 'EGP' },
      })),
    })),
  });
  const body = `
<div class="wrap">
  <h1>القائمة</h1>
  <p class="muted">${arPlural(items.length, 'طبق واحد', 'طبقان', 'أطباق', 'طبق')} · الأسعار بال${esc(s.currency || 'ج.م')} · الصور حقيقية ومرخّصة (<a href="/credits">المصادر</a>)</p>
  <input id="q" class="search" type="search" placeholder="دوّر على طبق…" aria-label="بحث في القائمة">
  <div class="cats">${cats.map((c) => `<a class="cat-chip" href="#cat-${c.id}">${esc(c.icon)} ${esc(c.name)}</a>`).join('')}</div>
  ${cats.map((c) => `<section class="cat-sec" id="cat-${c.id}"><h2>${esc(c.icon)} ${esc(c.name)}</h2>
    <div class="dish-grid">${items.filter((i) => i.cat_id === c.id).map(card).join('')}</div></section>`).join('')}
  <p id="none" class="muted" hidden>مفيش طبق بالاسم ده.</p>
</div>
<script>
const q = document.getElementById('q');
q.addEventListener('input', () => {
  const v = q.value.trim();
  let shown = 0;
  document.querySelectorAll('.dish-card').forEach((c) => {
    const ok = !v || c.textContent.includes(v);
    c.hidden = !ok; if (ok) shown++;
  });
  document.querySelectorAll('.cat-sec').forEach((sec) => {
    sec.hidden = ![...sec.querySelectorAll('.dish-card')].some((c) => !c.hidden);
  });
  document.getElementById('none').hidden = shown > 0;
});
</script>`;
  res.send(page({ title: `القائمة — ${s.name || 'سفرة'}`, desc: 'قائمة سفرة كاملة بالصور والأسعار', active: 'menu', path: '/menu', body, extraHead: `<script type="application/ld+json">${menuLd}</script>` }));
});

// ---------- صفحة الطبق ----------
r.get('/dish/:id', (req, res) => {
  const it = db.prepare(`${itemsQ} AND i.id=?`).get(Number(req.params.id));
  if (!it) return res.status(404).send(page({ title: 'الطبق غير موجود', desc: '', body: '<div class="wrap"><h1>الطبق غير موجود</h1><p><a href="/menu">ارجع للقائمة</a></p></div>' }));
  const s = settings();
  const photo = photos.find((p) => p.file === it.image);
  const groups = db.prepare(`SELECT g.* FROM mod_groups g JOIN item_mods im ON im.group_id=g.id WHERE im.item_id=?`).all(it.id);
  const mods = groups.map((g) => ({ ...g, list: db.prepare('SELECT * FROM modifiers WHERE group_id=?').all(g.id) }));
  const related = db.prepare(`${itemsQ} AND i.cat_id=? AND i.id<>? LIMIT 4`).all(it.cat_id, it.id);
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'MenuItem', name: it.name,
    description: it.desc || '', image: it.image, offers: { '@type': 'Offer', price: it.price, priceCurrency: 'EGP' } });
  res.send(page({
    title: `${it.name} — ${s.name || 'سفرة'}`, desc: it.desc || it.name, active: 'menu', path: '/dish/' + it.id,
    extraHead: `<script type="application/ld+json">${ld}</script>`,
    body: `<div class="wrap">
  <nav class="crumbs"><a href="/site">الرئيسية</a> › <a href="/menu">القائمة</a> › <span>${esc(it.name)}</span></nav>
  <div class="dish-hero">
    ${pic(it.image) ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" width="900" height="675">` : `<div class="noimg big">${esc(it.image || '🍽️')}</div>`}
    <div class="dish-info">
      <h1>${esc(it.name)}</h1>
      <p class="muted">${esc(it.name_en || '')}</p>
      <p>${esc(it.desc || '')}</p>
      <div class="price big">${fmt(it.price)} ${esc(s.currency || 'ج.م')}</div>
      <ul class="facts">
        <li>القسم: ${esc(it.cat_icon)} ${esc(it.cat_name)}</li>
        <li>وقت التحضير: ${arPlural(it.prep || 5, 'دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة')}</li>
        ${it.calories ? `<li>السعرات: ${arPlural(it.calories, 'سعرة حرارية واحدة', 'سعرتان حراريان', 'سعرات حرارية', 'سعرة حرارية')}</li>` : ''}
        ${serving(it) ? `<li>التقديم: ${serving(it)}</li>` : ''}
      </ul>
      <div class="row"><a class="btn primary" href="/order?item=${it.id}">أضف للطلب</a><a class="btn ghost" href="/menu">رجوع للقائمة</a></div>
      ${photo ? `<p class="credit small muted">الصورة: ${esc(photo.title)} — ${esc(photo.author)} · <a href="${esc(photo.license_url)}" rel="license noopener" target="_blank">${esc(photo.license)}</a> · <a href="${esc(photo.page)}" target="_blank" rel="noopener">المصدر</a></p>` : ''}
    </div>
  </div>
  ${mods.length ? `<h2>إضافات متاحة</h2><div class="mods">${mods.map((g) => `<div class="mod"><b>${esc(g.name)}</b><ul>${g.list.map((m) => `<li>${esc(m.name)} ${m.price ? '· +' + fmt(m.price) : ''}</li>`).join('')}</ul></div>`).join('')}</div>` : ''}
  <h2>أطباق قريبة</h2><div class="dish-grid">${related.map(card).join('')}</div>
</div>`,
  }));
});

// ---------- الاعتمادات ----------
r.get('/credits', (req, res) => {
  const rows = photos.slice().sort((a, b) => (a.slug > b.slug ? 1 : -1));
  const body = `<div class="wrap">
  <h1>مصادر الصور والتراخيص</h1>
  <p class="muted">كل صورة في الموقع ده صورة حقيقية مرخّصة من ويكيميديا كومنز أو أوبنفيرس (فليكر). كل صورة منزّلة داخل المستودع
  (<code>public/img</code>) وبيستخدمها الموقع من عندنا، مش من سيرفر تاني. الجدول بيوضّح العنوان والمصوّر والترخيص ورابط الأصل.</p>
  <p class="muted small">العدد: ${rows.length} صورة · التراخيص المستخدمة: CC0، CC BY، CC BY-SA، وملك عام.</p>
  <div class="table-wrap"><table>
    <thead><tr><th>صورة</th><th>العنوان</th><th>المصوّر</th><th>الترخيص</th><th>المصدر</th></tr></thead>
    <tbody>${rows.map((p) => `<tr>
      <td><img src="${esc(p.file)}" alt="${esc(p.title)}" loading="lazy" width="72" height="54"></td>
      <td>${esc(p.title)}</td><td>${esc(p.author)}</td>
      <td><a href="${esc(p.license_url)}" rel="license noopener" target="_blank">${esc(p.license)}</a></td>
      <td><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.source)}</a></td></tr>`).join('')}</tbody>
  </table></div>
</div>`;
  res.send(page({ title: 'مصادر الصور — سفرة', desc: 'تراخيص ومصادر كل صور سفرة', active: 'credits', path: '/credits', body }));
});

// ---------- منيو للطباعة ----------
r.get('/menu/print', (req, res) => {
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort, id').all();
  const items = db.prepare(`${itemsQ} ORDER BY i.cat_id, i.id`).all();
  const s = settings();
  res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>منيو ${esc(s.name || 'سفرة')} — للطباعة</title>
<link rel="stylesheet" href="/site.css?v=${assetVersion()}"><style>body{background:#fff}.print-wrap{max-width:820px;margin:20px auto;padding:0 16px}
h1{text-align:center}.cat-h{margin:18px 0 6px;border-bottom:2px solid #b45309;padding-bottom:4px}
.p-row{display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-bottom:1px dotted #ddd;font-size:14px}
.p-note{text-align:center;color:#78716c;font-size:12px;margin-top:16px}</style></head><body>
<div class="print-wrap"><h1>${esc(s.name || 'سفرة')}</h1>
<p class="p-note">${esc(s.tagline || '')} · ${esc(s.phone || '')} · منيو للطباعة</p>
${cats.map((c) => `<div class="cat-h">${esc(c.icon)} ${esc(c.name)}</div>${items.filter((i) => i.cat_id === c.id)
    .map((i) => `<div class="p-row"><span>${esc(i.name)}</span><span>${fmt(i.price)} ${esc(s.currency || 'ج.م')}</span></div>`).join('')}`).join('')}
<p class="p-note">الصور والأسعار على /menu — كل الحقوق محفوظة لأصحاب الصور حسب التراخيص في /credits</p></div></body></html>`);
});

// ---------- أوفلاين ----------
r.get('/offline', (req, res) => res.send(page({ title: 'مفيش نت — سفرة', desc: '', body:
  '<div class="wrap narrow"><h1>مفيش اتصال بالنت</h1><p class="muted">الصفحة دي محفوظة عندك من قبل. أول ما النت يرجع، القائمة هتشتغل تاني.</p><p><a class="btn primary" href="/menu">جرّب القائمة</a></p></div>' })));

// ---------- صفحة غير موجودة ----------
const notFoundPage = (res) => res.status(404).send(page({ title: 'الصفحة غير موجودة', desc: '', body:
  '<div class="wrap narrow"><h1>مفيش صفحة بالعنوان ده</h1><p class="muted">يمكن الرابط قديم أو فيه غلطة.</p><p><a class="btn primary" href="/site">الرئيسية</a> <a class="btn ghost" href="/menu">القائمة</a></p></div>' }));
r.get('/404', (req, res) => notFoundPage(res));

// ---------- robots و sitemap ----------
r.get('/robots.txt', (req, res) => {
  res.type('text/plain').send('User-agent: *\nAllow: /site\nAllow: /menu\nAllow: /dish\nAllow: /credits\nDisallow: /api\nDisallow: /#\nSitemap: /sitemap.xml\n');
});
r.get('/sitemap.xml', (req, res) => {
  const items = db.prepare('SELECT id FROM items WHERE active=1').all();
  const urls = ['/site', '/menu', '/credits', '/order'].map((u) => `<url><loc>${u}</loc></url>`)
    .concat(items.map((i) => `<url><loc>/dish/${i.id}</loc></url>`));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});

module.exports = r;
module.exports.notFound = (req, res) => notFoundPage(res);
