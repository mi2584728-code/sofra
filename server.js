// سفرة — نظام إدارة مطعم: نقطة التشغيل
const path = require('path');
const express = require('express');
const { db } = require('./src/db');
const { seedBase, seedHistory } = require('./src/seedRun');
const { settings } = require('./src/util');

const app = express();
const PORT = process.env.PORT || 3000;

// إعادة الزرع عند الإقلاع: المضيف المجاني يمسح القرص، فالرابط يفتح دائمًا على نظام يعمل
seedBase();
seedHistory();
db.prepare("UPDATE tables SET status='free' WHERE id NOT IN (SELECT table_id FROM orders WHERE status='open' AND table_id IS NOT NULL)").run();
if (!db.prepare("SELECT id FROM shifts WHERE closed_at IS NULL").get()) {
  db.prepare('INSERT INTO shifts (user_id,opened_at,opening) VALUES (2,?,500)').run(new Date().toISOString());
}

app.use(express.json({ limit: '12mb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use('/api', require('./src/routes/auth'));
app.use('/api', require('./src/routes/menu'));
app.use('/api', require('./src/routes/orders'));
app.use('/api', require('./src/routes/stock'));
app.use('/api', require('./src/routes/reports'));
app.use('/api', require('./src/routes/growth'));
app.use('/api', require('./src/routes/ops'));

// الموقع العام والطلب أونلاين (بدون تسجيل دخول)
app.use(require('./src/site'));
app.use(require('./src/online'));

app.get('/healthz', (req, res) => res.json({ ok: true, name: settings().name, time: new Date().toISOString() }));
app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(err.status || 500).json({ error: err.message || 'خطأ غير متوقع' });
});
app.listen(PORT, () => console.log('سفرة تعمل على المنفذ ' + PORT));
