// سفرة — نظام إدارة مطعم: نقطة التشغيل
const path = require('path');
const express = require('express');
const { db } = require('./src/db');
const { seedBase, seedHistory } = require('./src/seedRun');
const { settings, assetVersion } = require('./src/util');

const app = express();
const PORT = process.env.PORT || 3000;

// إعادة الزرع عند الإقلاع: المضيف المجاني يمسح القرص، فالرابط يفتح دائمًا على نظام يعمل
seedBase();
seedHistory();
db.prepare("UPDATE tables SET status='free' WHERE id NOT IN (SELECT table_id FROM orders WHERE status='open' AND table_id IS NOT NULL)").run();
if (!db.prepare("SELECT id FROM shifts WHERE closed_at IS NULL").get()) {
  db.prepare('INSERT INTO shifts (user_id,opened_at,opening) VALUES (2,?,500)').run(new Date().toISOString());
}

// ترويسات أمان + معرّف طلب لكل نداء
app.use((req, res, next) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('permissions-policy', 'geolocation=(), camera=(), microphone=()');
  res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self'");
  res.setHeader('x-request-id', require('crypto').randomUUID());
  next();
});

// ضغط gzip للردود النصية
app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  const type = String(res.getHeader('content-type') || '');
  if (!accept.includes('gzip') || req.path.startsWith('/img')) return next();
  const zlib = require('zlib');
  const write = res.write.bind(res), end = res.end.bind(res);
  let chunks = [];
  res.write = (chunk, enc, cb) => { chunks.push(Buffer.from(chunk)); return true; };
  res.end = (chunk, enc, cb) => {
    if (chunk) chunks.push(Buffer.from(chunk));
    const buf = Buffer.concat(chunks);
    if (buf.length < 1024) { res.setHeader('content-length', buf.length); return end(buf); }
    const gz = zlib.gzipSync(buf);
    res.setHeader('content-encoding', 'gzip');
    res.setHeader('vary', 'accept-encoding');
    res.setHeader('content-length', gz.length);
    return end(gz);
  };
  next();
});

app.use(express.json({ limit: '12mb' }));
// كاش: الصور والأصول الثابتة تُحفظ في المتصفح
app.use((req, res, next) => {
  if (req.path.startsWith('/img/')) res.setHeader('cache-control', 'public, max-age=2592000, immutable');
  else if (/\.(css|js|webmanifest|woff2?)$/.test(req.path)) res.setHeader('cache-control', 'public, max-age=3600, must-revalidate');
  else if (req.path === '/' || /\.html?$/.test(req.path) || !/\./.test(req.path)) res.setHeader('cache-control', 'no-cache');
  next();
});
// صفحة النظام أولًا (مع إصدار الأصول) قبل الملفات الثابتة
const fs = require('fs');
const indexHtml = () => fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
  .replace(/\?v=\d+/g, '?v=' + assetVersion());
app.get('/', (req, res) => { res.setHeader('cache-control', 'no-cache'); res.type('html').send(indexHtml()); });
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1d', index: false }));

app.use('/api', require('./src/routes/auth'));
app.use('/api', require('./src/routes/menu'));
app.use('/api', require('./src/routes/orders'));
app.use('/api', require('./src/routes/stock'));
app.use('/api', require('./src/routes/reports'));
app.use('/api', require('./src/routes/growth'));
app.use('/api', require('./src/routes/ops'));
app.use('/api', require('./src/routes/insight'));
app.use('/api', require('./src/routes/platform'));
app.use('/api', require('./src/routes/extras'));
app.use(require('./src/routes/extras'));

// الموقع العام والطلب أونلاين (بدون تسجيل دخول)
app.use(require('./src/site'));
app.use(require('./src/online'));

app.get('/healthz', (req, res) => res.json({ ok: true, name: settings().name, time: new Date().toISOString() }));
app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));
// أي مسار تاني: صفحة 404 حقيقية بحالة 404 — مفيش ملفات داخلية ولا شل التطبيق على مسارات وهمية
app.get('*', (req, res) => { res.setHeader('cache-control', 'no-cache'); require('./src/site').notFound(req, res); });
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(err.status || 500).json({ error: err.message || 'خطأ غير متوقع' });
});
app.listen(PORT, () => console.log('سفرة تعمل على المنفذ ' + PORT));
