// صور الأطباق: مسار الصورة داخل الموقع وبيانات الترخيص
const list = require('./photos.json');
const byFile = new Map(list.map((p) => [p.file, p]));
const byEn = new Map(list.map((p) => [p.en, p]));
const bySlug = new Map(list.map((p) => [p.slug, p]));
const path = (en) => { const p = byEn.get(en); return p ? p.file : ''; };
module.exports = { list, byFile, byEn, bySlug, path };
