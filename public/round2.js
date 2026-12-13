/* سفرة — الجولة الثانية: شاشات النمو والتشغيل والتحليلات والمنصة */
(function () {
  const T = {
    coupons: 'الكوبونات', loyalty: 'الولاء والمستويات', segments: 'شرائح العملاء', referrals: 'الإحالات',
    rota: 'جدول الورديات', checklists: 'قوائم الفتح والتقفيل', announcements: 'تعميمات الفريق',
    counts: 'الجرد الفعلي', reorder: 'اقتراح الشراء', prep: 'قائمة التحضير',
    forecast: 'توقّع المبيعات', abc: 'تصنيف ABC', engineering: 'هندسة المنيو', basket: 'سلّة الشراء',
    heatmap: 'خريطة ساعات الذروة', kpis: 'مؤشرات الأداء', compare: 'مقارنة الفترات', movers: 'الأكثر صعودًا وهبوطًا',
    backup: 'نسخة احتياطية', api: 'توثيق الـAPI', photos: 'صور الأطباق',
  };
  window.R2_TITLES = T;
  Object.assign(T, { dayClose: 'تقفيل اليوم', waitlist: 'قائمة الانتظار', drivers: 'السائقون', timers: 'مؤقتات المطبخ', 'orders-query': 'فلترة الطلبات' });
  const NAV = [
    ['#/kpis', 'kpis', '📈', 'المؤشرات'], ['#/forecast', 'forecast', '🔮', 'التوقّع'], ['#/engineering', 'engineering', '🍽️', 'هندسة المنيو'],
    ['#/coupons', 'coupons', '🎟️', 'الكوبونات'], ['#/loyalty', 'loyalty', '⭐', 'الولاء'], ['#/segments', 'segments', '🧩', 'الشرائح'],
    ['#/referrals', 'referrals', '🤝', 'الإحالات'], ['#/rota', 'rota', '🗓️', 'الورديات'], ['#/checklists', 'checklists', '✅', 'قوائم الفتح'],
    ['#/counts', 'counts', '🔢', 'الجرد'], ['#/reorder', 'reorder', '🛒', 'اقتراح شراء'], ['#/prep', 'prep', '🥣', 'قائمة التحضير'],
    ['#/waitlist', 'waitlist', '⏳', 'قائمة الانتظار'], ['#/drivers', 'drivers', '🛵', 'السائقون'],
    ['#/timers', 'timers', '⏱️', 'مؤقتات المطبخ'], ['#/orders-query', 'orders-query', '🔎', 'فلترة الطلبات'],
    ['#/announcements', 'announcements', '📣', 'تعميمات'], ['#/photos', 'photos', '📷', 'الصور'], ['#/backup', 'backup', '💾', 'نسخة احتياطية'],
    ['#/api', 'api', '🔌', 'توثيق API'], ['#/day-close', 'day-close', '🌙', 'تقفيل اليوم'],
  ];
  const nav = document.getElementById('nav');
  if (nav) {
    const box = document.createElement('div');
    box.className = 'nav-group';
    box.innerHTML = '<div class="nav-group-title">الجولة التانية</div>' +
      NAV.map(([h, v, i, t]) => `<a href="${h}" data-view="${v}"><span>${i}</span> ${t}</a>`).join('');
    nav.appendChild(box);
  }
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
  const bars = (rows, label, val) => {
    const max = Math.max(1, ...rows.map((r) => Number(r[val] || 0)));
    return `<div class="r2-bars">${rows.map((r) => `<div class="r2-bar-row"><span class="r2-lbl">${label(r)}</span>
      <span class="r2-track"><i style="width:${Math.max(2, Math.round(Number(r[val] || 0) / max * 100))}%"></i></span>
      <b class="r2-val">${fmt(r[val])}</b></div>`).join('')}</div>`;
  };
  const stat = (k, v, hint = '') => `<div class="card stat"><div class="muted">${k}</div><div class="stat-num">${v}</div>${hint ? `<div class="muted small">${hint}</div>` : ''}</div>`;

  /* ---------- تقفيل اليوم ---------- */
  VIEWS.dayClose = async function () {
    const z = await api('/cash/zreport');
    const day = z.day;
    const link = '/api/day-report?day=' + day;
    const summary = 'تقرير ' + z.name + ' — ' + day +
      '\nالطلبات: ' + fmt(z.totals.n) + '\nالمبيعات: ' + money(z.totals.total) +
      '\nمصروفات: ' + money(z.expenses) + '\nالصافي: ' + money(z.net);
    const wa = 'https://wa.me/?text=' + encodeURIComponent(summary);
    const mail = 'mailto:?subject=' + encodeURIComponent('تقرير يوم ' + day + ' — ' + z.name) + '&body=' + encodeURIComponent(summary);
    $('#view').innerHTML = `
      <div class="row between"><h2>تقفيل اليوم</h2>
        <div class="row"><button class="btn sm" id="dc-print">طباعة ٨٠mm</button></div></div>
      <div class="grid k4">
        <div class="card stat"><span class="label">طلبات</span><span class="value">${fmt(z.totals.n)}</span></div>
        <div class="card stat"><span class="label">مبيعات</span><span class="value ok">${money(z.totals.total)}</span></div>
        <div class="card stat"><span class="label">مصروفات</span><span class="value bad">${money(z.expenses)}</span></div>
        <div class="card stat"><span class="label">الصافي</span><span class="value">${money(z.net)}</span></div>
      </div>
      <div class="grid k2" style="margin-top:14px">
        <div class="card"><h3>حسب طريقة الدفع</h3>
          ${table(['الطريقة', 'عدد', 'الإجمالي'], (z.by_payment || []).map((x) => [{ cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', refund: 'استرجاع' }[x.method] || x.method, x.n, money(x.v)]))}</div>
        <div class="card"><h3>حسب نوع الطلب</h3>
          ${table(['النوع', 'عدد', 'الإجمالي'], (z.by_type || []).map((x) => [{ dine_in: 'صالة', takeaway: 'تيك أواي', delivery: 'توصيل' }[x.type] || x.type, x.n, money(x.v)]))}</div>
      </div>
      <div class="card" style="margin-top:14px"><h3>الأكثر مبيعًا</h3>
        ${table(['الصنف', 'الكمية', 'القيمة'], (z.top_items || []).map((x) => [x.name, fmt(x.qty), money(x.v)]))}</div>
      <div class="card" style="margin-top:14px"><h3>إرسال التقرير لصاحب المطعم</h3>
        <p class="muted small">اللينكات دي بتفتح واتساب أو الإيميل على جهازك ومعاها نص التقرير جاهز — مفيش أي حساب خارجي مربوط بالنظام.</p>
        <div class="row"><a class="btn primary" href="${wa}" target="_blank" rel="noopener">واتساب</a>
        <a class="btn" href="${mail}">إيميل</a>
        <button class="btn" id="dc-copy">انسخ النص</button></div></div>`;
    $('#dc-print').onclick = () => window.open(link + '&print=1', '_blank');
    $('#dc-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(summary); toast('اتنسخ', 'ok'); } catch (e) { toast('المتصفح منع النسخ', 'bad'); }
    };
  };

  VIEWS['day-close'] = VIEWS.dayClose;

  /* ---------- المؤشرات ---------- */
  VIEWS.kpis = async function () {
    const [k, cmp, an] = await Promise.all([api('/insight/kpis'), api('/insight/compare'), api('/insight/anomalies')]);
    $('#view').innerHTML = `
      <div class="grid k4">
        ${stat('مبيعات النهاردة', money(k.today.sales), fmt(k.today.orders) + ' طلب')}
        ${stat('متوسط الفاتورة', money(k.today.avg_ticket), 'إمبارح ' + money(k.yesterday.avg_ticket))}
        ${stat('التغيير عن إمبارح', (k.delta_pct >= 0 ? '+' : '') + fmt(k.delta_pct) + '%', k.yesterday.sales ? 'إمبارح ' + money(k.yesterday.sales) : '')}
        ${stat('قيمة المخزون', money(k.stock_value), fmt(k.low_stock) + ' مكوّن تحت الحد')}
      </div>
      <div class="grid k3" style="margin-top:10px">
        ${stat('طلبات مفتوحة', fmt(k.open_orders))}
        ${stat('مستحقات غير محصّلة', money(k.unpaid))}
        ${stat('مقارنة ٧ أيام', (cmp.growth_pct >= 0 ? '+' : '') + fmt(cmp.growth_pct) + '%', cmp.current.from + ' → ' + cmp.current.to)}
      </div>
      <div class="card"><b>أيام غير طبيعية (أكثر من انحرافين معياريين)</b>
        ${table(['اليوم', 'المبيعات', 'الانحراف', 'النوع'], an.anomalies.map((a) => [a.day, money(a.total), fmt(a.z), a.kind]))}</div>`;
  };

  /* ---------- التوقّع ---------- */
  VIEWS.forecast = async function () {
    const f = await api('/insight/forecast');
    $('#view').innerHTML = `
      <div class="grid k3">${stat('توقّع بكرة', money(f.forecast_tomorrow), f.method)}
        ${stat('متوسط ٧ أيام', money(f.avg_7), 'الاتجاه ' + fmt(f.trend_pct) + '%')}
        ${stat('متوسط ٧ أيام اللي فاتوا', money(f.avg_prev_7))}</div>
      <div class="card"><b>مبيعات آخر ٢٨ يوم</b>${bars(f.history, (r) => r.day.slice(5), 'total')}</div>`;
  };

  /* ---------- ABC ---------- */
  VIEWS.abc = async function () {
    const a = await api('/insight/abc');
    $('#view').innerHTML = `<div class="grid k4">${['A', 'B', 'C'].map((c) => stat('فئة ' + c, fmt(a.classes[c]))).join('')}${stat('إجمالي', money(a.total))}</div>
      <div class="card">${table(['الصنف', 'إيراد', 'كمية', 'ربح', 'نسبة', 'تراكمي', 'فئة'],
        a.items.map((i) => [i.name, money(i.rev), fmt(i.qty), money(i.profit), fmt(i.share_pct) + '%', fmt(i.cum_pct) + '%', `<span class="tag">${i.class}</span>`]))}</div>`;
  };

  /* ---------- هندسة المنيو ---------- */
  VIEWS.engineering = async function () {
    const m = await api('/insight/menu-engineering');
    $('#view').innerHTML = `<div class="grid k4">${[['star', 'نجوم'], ['plowhorse', 'أحصنة شغل'], ['puzzle', 'ألغاز'], ['dog', 'ضعيفة']]
      .map(([k, t]) => stat(t, fmt(m.summary[k] || 0))).join('')}</div>
      <p class="muted">متوسط الكمية ${fmt(m.avg_qty)} · متوسط هامش الصنف ${money(m.avg_margin)}</p>
      <div class="card">${table(['الصنف', 'سعر', 'تكلفة', 'هامش', 'كمية', 'إيراد', 'التصنيف', 'القرار'],
        m.items.map((i) => [i.name, money(i.price), money(i.cost), money(i.margin), fmt(i.qty), money(i.rev), `<span class="tag">${i.label}</span>`, i.action]))}</div>`;
  };

  /* ---------- السلّة ---------- */
  VIEWS.basket = async function () {
    const b = await api('/insight/basket');
    $('#view').innerHTML = `<div class="card"><b>أكتر الأصناف اللي بتتباع مع بعض</b>
      ${table(['الصنف الأول', 'الصنف التاني', 'مرات'], b.pairs.map((p) => [p.a, p.b, fmt(p.count)]))}</div>`;
  };

  /* ---------- heatmap ---------- */
  VIEWS.heatmap = async function () {
    const h = await api('/insight/heatmap');
    const max = Math.max(1, ...h.grid.flat());
    $('#view').innerHTML = `<div class="card"><b>ذروة البيع: ${arDate(h.peak.day)} الساعة ${arText(h.peak.hour)}:٠٠</b>
      <div class="heat">${h.grid.map((row, d) => `<div class="heat-row"><span class="heat-day">${h.days[d]}</span>
        ${row.map((v, hr) => `<span class="heat-cell" title="${h.days[d]} ${hr}:00 — ${money(v)}" style="opacity:${(v / max).toFixed(2)}">${v ? Math.round(v / 100) : ''}</span>`).join('')}</div>`).join('')}
      <p class="muted small">كل خلية ساعة، والرقم مئات الجنيهات. الغامق أكتر بيعًا.</p></div>`;
  };

  /* ---------- مقارنة ---------- */
  VIEWS.compare = async function () {
    const c = await api('/insight/compare');
    $('#view').innerHTML = `<div class="grid k2">
      ${stat('الفترة الحالية', money(c.current.total), c.current.from + ' → ' + c.current.to + ' · ' + fmt(c.current.orders) + ' طلب')}
      ${stat('الفترة اللي قبلها', money(c.previous.total), c.previous.from + ' → ' + c.previous.to + ' · ' + fmt(c.previous.orders) + ' طلب')}</div>
      <div class="card"><b>النمو: ${fmt(c.growth_pct)}%</b></div>`;
  };

  VIEWS.movers = async function () {
    const m = await api('/insight/movers');
    $('#view').innerHTML = `<div class="grid k2">
      <div class="card"><b>صاعدين</b>${table(['الصنف', 'دلوقتي', 'قبل', 'الفرق'], m.up.map((x) => [x.name, fmt(x.now), fmt(x.before), '+' + fmt(x.delta)]))}</div>
      <div class="card"><b>نازلين</b>${table(['الصنف', 'دلوقتي', 'قبل', 'الفرق'], m.down.map((x) => [x.name, fmt(x.now), fmt(x.before), fmt(x.delta)]))}</div></div>`;
  };

  /* ---------- الكوبونات ---------- */
  VIEWS.coupons = async function () {
    const d = await api('/coupons');
    $('#view').innerHTML = `<div class="row between"><h2>الكوبونات (${d.active} نشط)</h2><button class="btn sm primary" id="cp-add">+ كوبون</button></div>
      <div class="card pad0">${table(['الكود', 'النوع', 'القيمة', 'أقل مبلغ', 'ينتهي', 'استخدامات', 'الحالة', ''],
        d.coupons.map((c) => [`<b>${c.code}</b>`, c.kind === 'percent' ? 'نسبة' : 'مبلغ', fmt(c.value), fmt(c.min_subtotal), c.expires || '—', fmt(c.used),
          !c.active ? badge('void') : (c.expires && c.expires < dayStr() ? '<span class="tag bad">منتهي</span>' : badge('ready')),
          `<button class="btn sm" data-tog="${c.id}">${c.active ? 'إيقاف' : 'تشغيل'}</button>`]))}</div>`;
    $('#cp-add').onclick = () => modal('كوبون جديد', `
      <label>الكود<input id="c-code" placeholder="SUMMER20"></label>
      <label>النوع<select id="c-kind"><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></label>
      <label>القيمة<input id="c-value" type="number" value="10"></label>
      <label>أقل مبلغ للطلب<input id="c-min" type="number" value="0"></label>
      <label>ينتهي في<input id="c-exp" type="date"></label>
      <button class="btn primary wide" id="c-save">حفظ</button>`, () => {
      $('#c-save').onclick = async () => {
        try {
          await api('/coupons', { method: 'POST', body: { code: $('#c-code').value, kind: $('#c-kind').value, value: Number($('#c-value').value), min_subtotal: Number($('#c-min').value), expires: $('#c-exp').value || null } });
          closeModal(); toast('تم إضافة الكوبون', 'ok'); VIEWS.coupons();
        } catch (e) { toast(e.message, 'bad'); }
      };
    });
    $$('[data-tog]').forEach((b) => b.onclick = async () => { await api('/coupons/' + b.dataset.tog + '/toggle', { method: 'POST' }); VIEWS.coupons(); });
  };

  /* ---------- الولاء ---------- */
  VIEWS.loyalty = async function () {
    const d = await api('/loyalty/tiers');
    $('#view').innerHTML = `<div class="grid k3">${d.counts.map((c) => stat(c.t === 'gold' ? 'ذهبي' : c.t === 'silver' ? 'فضي' : 'برونزي', fmt(c.c) + ' عميل', fmt(c.p || 0) + ' نقطة')).join('')}</div>
      <div class="card"><b>حدود المستويات</b>
        <div class="row" style="margin-top:8px">
          <label>فضي من<input id="t-silver" type="number" value="${d.config.silver}"></label>
          <label>ذهبي من<input id="t-gold" type="number" value="${d.config.gold}"></label>
          <label>قيمة النقطة<input id="t-pv" type="number" step="0.01" value="${d.config.point_value}"></label>
          <button class="btn sm primary" id="t-save">حفظ</button></div></div>
      <div class="card">${table(['المستوى', 'يبدأ من', 'الميزة'], d.tiers.map((t) => [t.name, fmt(t.from), t.perk]))}</div>`;
    $('#t-save').onclick = async () => {
      await api('/loyalty/config', { method: 'PUT', body: { tier_silver: Number($('#t-silver').value), tier_gold: Number($('#t-gold').value), point_value: Number($('#t-pv').value) } });
      toast('تم الحفظ', 'ok'); VIEWS.loyalty();
    };
  };

  /* ---------- الشرائح ---------- */
  VIEWS.segments = async function () {
    const [s, c] = await Promise.all([api('/segments'), api('/campaigns')]);
    const labels = { vip: 'كبار العملاء', regular: 'منتظمين', new: 'جداد', lapsed: 'غايبين' };
    $('#view').innerHTML = `<div class="grid k4">${Object.entries(s.segments).map(([k, v]) => stat(labels[k] || k, fmt(v.count), money(v.spend))).join('')}</div>
      <div class="card"><b>حملات مقترحة من بياناتك</b>
        ${table(['الحملة', 'الجمهور', 'العدد', 'الإجراء'], c.campaigns.map((x) => [x.title, x.audience, fmt(x.count), x.action]))}</div>
      <div class="card"><b>أمثلة من كبار العملاء</b>${table(['الاسم', 'الهاتف', 'صرف', 'نقاط'], s.sample.vip.map((v) => [v.name, v.phone, money(v.spent), fmt(v.points)]))}</div>`;
  };

  /* ---------- الإحالات ---------- */
  VIEWS.referrals = async function () {
    const [r, cus] = await Promise.all([api('/referrals'), api('/customers')]);
    $('#view').innerHTML = `<div class="row between"><h2>الإحالات</h2><button class="btn sm primary" id="rf-add">+ إحالة</button></div>
      <div class="card pad0">${table(['العميل', 'الكود', 'المدعو', 'الحالة', 'نقاط'], r.referrals.map((x) => [x.name || '—', x.code, x.invited_phone, badge(x.status === 'claimed' ? 'ready' : 'pending'), fmt(x.reward_points)]))}</div>`;
    $('#rf-add').onclick = () => modal('إحالة جديدة', `
      <label>العميل<select id="r-cust">${cus.customers.map((c) => `<option value="${c.id}">${c.name} · ${c.phone}</option>`).join('')}</select></label>
      <label>موبايل المدعو<input id="r-phone" placeholder="01xxxxxxxxx"></label>
      <button class="btn primary wide" id="r-save">إنشاء كود</button>`, () => {
      $('#r-save').onclick = async () => {
        try { const out = await api('/referrals', { method: 'POST', body: { customer_id: Number($('#r-cust').value), invited_phone: $('#r-phone').value } }); closeModal(); toast('الكود ' + out.code, 'ok'); VIEWS.referrals(); }
        catch (e) { toast(e.message, 'bad'); }
      };
    });
  };

  /* ---------- الورديات ---------- */
  VIEWS.rota = async function () {
    const [r, cov, users] = await Promise.all([api('/rota'), api('/rota/coverage'), api('/users')]);
    $('#view').innerHTML = `<div class="grid k3">${stat('ورديات قادمة', fmt(r.rota.length))}${stat('ساعات النهاردة', fmt(cov.hours))}${stat('نواقص الأدوار', cov.gaps.length ? cov.gaps.map(arText).join(' · ') : 'مفيش')}</div>
      <div class="row between"><h2>الجدول</h2><button class="btn sm primary" id="ro-add">+ وردية</button></div>
      <div class="card pad0">${table(['اليوم', 'الموظف', 'من', 'إلى', 'الدور', ''],
        r.rota.map((x) => [x.day, x.staff, x.start, x.end, x.role, `<button class="btn sm" data-del="${x.id}">حذف</button>`]))}</div>`;
    $('#ro-add').onclick = () => modal('وردية جديدة', `
      <label>الموظف<select id="ro-u">${users.users.map((u) => `<option value="${u.id}">${u.name} · ${u.role}</option>`).join('')}</select></label>
      <label>اليوم<input id="ro-d" type="date" value="${dayStr()}"></label>
      <label>من<input id="ro-s" type="time" value="12:00"></label>
      <label>إلى<input id="ro-e" type="time" value="20:00"></label>
      <button class="btn primary wide" id="ro-save">حفظ</button>`, () => {
      $('#ro-save').onclick = async () => {
        try { await api('/rota', { method: 'POST', body: { user_id: Number($('#ro-u').value), day: $('#ro-d').value, start: $('#ro-s').value, end: $('#ro-e').value } }); closeModal(); toast('تم', 'ok'); VIEWS.rota(); }
        catch (e) { toast(e.message, 'bad'); }
      };
    });
    $$('[data-del]').forEach((b) => b.onclick = async () => { await api('/rota/' + b.dataset.del, { method: 'DELETE' }); VIEWS.rota(); });
  };

  /* ---------- قوائم الفتح ---------- */
  VIEWS.checklists = async function () {
    const [c, runs] = await Promise.all([api('/checklists'), api('/checklists/runs')]);
    $('#view').innerHTML = `<div class="grid k2">${c.checklists.map((x) => `<div class="card"><b>${x.title}</b>
      <div class="chk" data-id="${x.id}">${x.items.map((t, i) => `<label class="chk-row"><input type="checkbox" value="${i}"> ${t}</label>`).join('')}</div>
      <button class="btn sm primary" data-run="${x.id}">حفظ التنفيذ</button></div>`).join('')}</div>
      <div class="card"><b>آخر التنفيذات</b>${table(['القائمة', 'الموظف', 'اليوم', 'البنود'], runs.runs.map((r) => [r.title, r.name || '—', r.day, r.done.length]))}</div>`;
    $$('[data-run]').forEach((b) => b.onclick = async () => {
      const box = $(`.chk[data-id="${b.dataset.run}"]`);
      const done = $$('input:checked', box).map((i) => Number(i.value));
      const out = await api('/checklists/' + b.dataset.run + '/run', { method: 'POST', body: { done } });
      toast(out.complete ? 'خلصت كل البنود ✅' : 'اتحفظ ' + out.done + ' من ' + out.total, out.complete ? 'ok' : '');
      VIEWS.checklists();
    });
  };

  /* ---------- التعميمات ---------- */
  VIEWS.announcements = async function () {
    const a = await api('/announcements');
    $('#view').innerHTML = `<div class="row between"><h2>تعميمات الفريق</h2><button class="btn sm primary" id="an-add">+ تعميم</button></div>
      ${a.announcements.map((x) => `<div class="card"><div class="row between"><b>${x.pinned ? '📌 ' : ''}${x.title}</b><span class="muted small">${x.author || ''} · ${dt(x.created)}</span></div><p>${x.body || ''}</p></div>`).join('') || '<p class="muted">مفيش تعميمات.</p>'}`;
    $('#an-add').onclick = () => modal('تعميم جديد', `
      <label>العنوان<input id="a-title"></label><label>النص<textarea id="a-body" rows="3"></textarea></label>
      <label class="row"><input id="a-pin" type="checkbox"> تثبيت فوق</label>
      <button class="btn primary wide" id="a-save">نشر</button>`, () => {
      $('#a-save').onclick = async () => {
        await api('/announcements', { method: 'POST', body: { title: $('#a-title').value, body: $('#a-body').value, pinned: $('#a-pin').checked } });
        closeModal(); toast('اتنشر', 'ok'); VIEWS.announcements();
      };
    });
  };

  /* ---------- الجرد ---------- */
  VIEWS.counts = async function () {
    const list = await api('/counts');
    const open = list.counts.find((c) => c.status === 'open');
    let detail = '';
    if (open) {
      const d = await api('/counts/' + open.id);
      detail = `<div class="card"><b>الجرد المفتوح #${arText(open.id)}${d.count.day ? ' — ' + arDate(d.count.day) : ''}${d.count.by ? ' — ' + d.count.by : ''}</b>
        <p class="muted">فرق القيمة: ${money(d.variance_value)}</p>
        <div class="table-wrap"><table><thead><tr><th>المكوّن</th><th>المتوقع</th><th>الفعلي</th><th>الفرق</th></tr></thead><tbody>
        ${(d.lines || []).map((l) => `<tr><td data-label="المكوّن">${l.name}</td><td data-label="المتوقع">${fmt(l.expected)} ${l.unit}</td>
          <td data-label="الفعلي"><input class="cnt-in" data-ing="${l.ingredient_id}" type="number" step="0.01" value="${l.counted ?? ''}" style="width:90px"></td>
          <td data-label="الفرق">${l.counted === null ? '—' : fmt(l.diff)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">مفيش بنود في الجرد ده</td></tr>'}</tbody></table></div>
        <button class="btn primary" id="cnt-apply" style="margin-top:8px">تطبيق الفروق على المخزون</button></div>`;
    }
    $('#view').innerHTML = `<div class="row between"><h2>الجرد الفعلي</h2><button class="btn sm primary" id="cnt-new">جرد جديد</button></div>${detail}
      <div class="card">${table(['#', 'اليوم', 'بواسطة', 'مكتمل', 'فرق القيمة', 'الحالة'], list.counts.map((c) => [c.id, c.day, c.by || '—', c.filled + '/' + c.lines, money(c.variance), badge(c.status === 'open' ? 'pending' : 'ready')]))}</div>`;
    $('#cnt-new').onclick = async () => { await api('/counts', { method: 'POST', body: {} }); VIEWS.counts(); };
    $$('.cnt-in').forEach((i) => i.onchange = async () => {
      await api('/counts/' + open.id + '/line', { method: 'POST', body: { ingredient_id: Number(i.dataset.ing), counted: Number(i.value) } });
      toast('اتسجل', 'ok');
    });
    const ap = $('#cnt-apply');
    if (ap) ap.onclick = async () => { const out = await api('/counts/' + open.id + '/apply', { method: 'POST' }); toast('اتظبط ' + out.adjusted + ' مكوّن', 'ok'); VIEWS.counts(); };
  };

  /* ---------- اقتراح الشراء ---------- */
  VIEWS.reorder = async function () {
    const d = await api('/reorder');
    $('#view').innerHTML = `<div class="row between"><h2>اقتراح الشراء</h2><button class="btn sm primary" id="ro-draft">إنشاء مسودة أمر شراء</button></div>
      <p class="muted">محسوب من الاستهلاك آخر ٣٠ يوم وتغطية ٧ أيام. الإجمالي المقترح: ${money(d.total_cost)}</p>
      <div class="card pad0">${table(['المكوّن', 'الرصيد', 'الحد', 'استهلاك/يوم', 'تغطية (يوم)', 'الكمية المقترحة', 'التكلفة', 'المورد'],
        d.suggestions.map((s) => [s.name, fmt(s.stock), fmt(s.min), fmt(s.per_day), s.days_cover === null ? '—' : fmt(s.days_cover), fmt(s.suggest), money(s.cost), s.supplier || '—']))}</div>`;
    $('#ro-draft').onclick = async () => {
      if (!d.suggestions.length) return toast('مفيش اقتراحات دلوقتي', 'bad');
      const out = await api('/reorder/draft', { method: 'POST', body: { items: d.suggestions.map((s) => ({ ingredient_id: s.id, qty: s.suggest })) } });
      toast('مسودة ' + out.no + ' بقيمة ' + money(out.total), 'ok');
    };
  };

  /* ---------- قائمة التحضير ---------- */
  VIEWS.prep = async function () {
    const d = await api('/prep-list');
    $('#view').innerHTML = `<h2>قائمة التحضير — ${arDate(d.day)}</h2>
      <p class="muted">إجمالي الوحدات المطلوب تحضيرها: ${fmt(d.total_prep)}</p>
      <div class="card pad0">${table(['الصنف', 'اتباع النهاردة', 'المتوقع', 'المطلوب تحضيره'], d.items.map((i) => [i.name, fmt(i.sold), fmt(i.expected), '<b>' + fmt(i.prep) + '</b>']))}</div>`;
  };

  /* ---------- النسخة الاحتياطية ---------- */
  VIEWS.backup = async function () {
    const b = await api('/backup/summary');
    $('#view').innerHTML = `<h2>نسخة احتياطية</h2>
      <div class="grid k3">${stat('إجمالي السجلات', fmt(b.total_rows))}${stat('حجم القاعدة', fmt(Math.round(b.db_bytes / 1024)) + ' KB')}${stat('الإصدار', b.version)}</div>
      <div class="row" style="margin:12px 0"><a class="btn primary" href="/api/backup">تنزيل نسخة JSON</a></div>
      <div class="card">${table(['الجدول', 'عدد السجلات'], b.tables.map((t) => [t.table, fmt(t.rows)]))}</div>`;
  };

  /* ---------- توثيق API ---------- */
  VIEWS.api = async function () {
    const d = await api('/openapi.json');
    const paths = Object.entries(d.paths);
    $('#view').innerHTML = `<h2>توثيق الـAPI — ${paths.length} مسار</h2>
      <p class="muted">الملف الكامل: <a href="/api/openapi.json" target="_blank">/api/openapi.json</a> (OpenAPI 3.0)</p>
      <div class="card pad0">${table(['المسار', 'الطرق'], paths.sort().map(([p, m]) => [`<code>${p}</code>`, Object.keys(m).join(', ').toUpperCase()]))}</div>`;
  };

  /* ---------- قائمة الانتظار ---------- */
  VIEWS.waitlist = async function () {
    const d = await api('/waitlist');
    $('#view').innerHTML = `<div class="row between"><h2>قائمة الانتظار (${d.waitlist.length})</h2>
      <button class="btn sm primary" id="wl-add">+ أضف للانتظار</button></div>
      <p class="muted">اتقعدوا النهاردة: ${d.seated_today}</p>
      <div class="card pad0">${table(['الاسم', 'الموبايل', 'أفراد', 'من', ''],
        d.waitlist.map((w) => [w.name, w.phone, w.guests, dt(w.created), `<button class="btn sm" data-seat="${w.id}">اتقعد</button>`]))}</div>`;
    $('#wl-add').onclick = () => modal('أضف للانتظار', `
      <label>الاسم<input id="w-name"></label><label>الموبايل<input id="w-phone" placeholder="01xxxxxxxxx"></label>
      <label>أفراد<input id="w-guests" type="number" value="2" min="1"></label>
      <button class="btn primary wide" id="w-save">حفظ</button>`, () => {
      $('#w-save').onclick = async () => {
        try { const out = await api('/waitlist', { method: 'POST', body: { name: $('#w-name').value, phone: $('#w-phone').value, guests: Number($('#w-guests').value) } });
          closeModal(); toast('دخل الانتظار — المتوقع ' + out.eta_min + ' دقيقة', 'ok'); VIEWS.waitlist(); }
        catch (e) { toast(e.message, 'bad'); }
      };
    });
    $$('[data-seat]').forEach((b) => b.onclick = async () => { await api('/waitlist/' + b.dataset.seat + '/seat', { method: 'POST' }); VIEWS.waitlist(); });
  };

  /* ---------- السائقون ---------- */
  VIEWS.drivers = async function () {
    const d = await api('/drivers');
    $('#view').innerHTML = `<h2>السائقون والحِمل</h2>
      <div class="card pad0">${table(['الاسم', 'الموبايل', 'طلبات جارية', 'سلّم النهاردة'],
        d.drivers.map((x) => [x.name, x.phone || '—', fmt(x.active), fmt(x.done_today)]))}</div>`;
  };

  /* ---------- مؤقتات المطبخ ---------- */
  VIEWS.timers = async function () {
    const d = await api('/kitchen/timers');
    $('#view').innerHTML = `<h2>مؤقتات المطبخ (${d.timers.length})</h2>
      <div class="card pad0">${table(['الطلب', 'الصنف', 'كمية', 'المحطة', 'من كام دقيقة'],
        d.timers.map((t) => [t.no, t.name, fmt(t.qty), t.station, t.elapsed_min > 15 ? `<b style="color:#b91c1c">${t.elapsed_min}</b>` : t.elapsed_min]))}</div>`;
  };

  /* ---------- فلترة الطلبات ---------- */
  VIEWS['orders-query'] = async function () {
    const d = await api('/orders-query?sort=total&dir=desc&limit=30');
    $('#view').innerHTML = `<div class="row between"><h2>فلترة الطلبات (${fmt(d.count)})</h2><span class="muted">إجمالي ${money(d.total)}</span></div>
      <div class="card"><div class="row">
        <label>الحالة<select id="f-status"><option value="">الكل</option><option value="open">مفتوح</option><option value="preparing">تحضير</option><option value="closed">مغلق</option><option value="void">ملغي</option></select></label>
        <label>النوع<select id="f-type"><option value="">الكل</option><option value="dine_in">صالة</option><option value="takeaway">تيك أواي</option><option value="delivery">توصيل</option></select></label>
        <label>بحث بالرقم<input id="f-q" placeholder="SOF-1"></label>
        <button class="btn sm primary" id="f-go">فلتر</button></div></div>
      <div class="card pad0">${table(['الطلب', 'النوع', 'الحالة', 'الإجمالي', 'المدفوع', 'التاريخ'],
        d.rows.map((r) => [r.no, r.type, badge(r.status), money(r.total), money(r.paid), dt(r.created)]))}</div>`;
    $('#f-go').onclick = async () => {
      const q = new URLSearchParams({ sort: 'total', dir: 'desc', limit: '30' });
      if ($('#f-status').value) q.set('status', $('#f-status').value);
      if ($('#f-type').value) q.set('type', $('#f-type').value);
      if ($('#f-q').value) q.set('q', $('#f-q').value);
      const out = await api('/orders-query?' + q.toString());
      $('#view').querySelector('.card.pad0').innerHTML = table(['الطلب', 'النوع', 'الحالة', 'الإجمالي', 'المدفوع', 'التاريخ'],
        out.rows.map((r) => [r.no, r.type, badge(r.status), money(r.total), money(r.paid), dt(r.created)]));
    };
  };

  /* ---------- الصور ---------- */
  VIEWS.photos = async function () {
    const d = await api('/items');
    const withPic = d.items.filter((i) => i.image && i.image.startsWith('/'));
    $('#view').innerHTML = `<h2>صور الأطباق (${withPic.length}/${d.items.length})</h2>
      <p class="muted">كل الصور ملفات حقيقية داخل الموقع تحت <code>/img</code>، وتراخيصها في <a href="/credits" target="_blank">صفحة المصادر</a>.</p>
      <div class="photo-grid">${withPic.map((i) => `<figure><img src="${i.image}" alt="${i.name}" loading="lazy"><figcaption>${i.name}</figcaption></figure>`).join('')}</div>`;
  };
})();
