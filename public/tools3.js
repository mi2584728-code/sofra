/* سفرة — شاشة أدوات المطعم: عشر حاسبات وأدوات بتشتغل على طول في الفرع */
(function () {
  const T = window.R2_TITLES || (window.R2_TITLES = {});
  T.tools = 'أدوات المطعم';

  const nav = document.getElementById('nav');
  if (nav) {
    const link = document.createElement('a');
    link.href = '#/tools';
    link.dataset.view = 'tools';
    link.innerHTML = '<span>🧮</span> أدوات المطعم';
    nav.appendChild(link);
  }

  const num = (id) => Number(($(id) || {}).value) || 0;
  const card = (title, body, extra) => `<div class="card"><div class="row between"><h2>${title}</h2>${extra || ''}</div>${body}</div>`;

  function wire() {
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('input', fn); };
    ['ds-name', 'ds-portions', 'ds-sell'].forEach((id) => on(id, dishCost));
    ['fc-cost', 'fc-target'].forEach((id) => on(id, foodCost));
    ['be-fixed', 'be-portions'].forEach((id) => on(id, breakEven));
    ['sp-total', 'sp-people', 'sp-service', 'sp-vat'].forEach((id) => on(id, splitBill));
    ['um-value', 'um-from', 'um-to'].forEach((id, i) => {
      const el = $(id);
      if (el) el.addEventListener(i === 2 ? 'input' : 'input', unitConvert);
    });
    ['bp-1', 'bp-2', 'bp-3', 'bp-4'].forEach((id) => on(id, batchPlan));
    const printBtn = $('#kt-print');
    if (printBtn) printBtn.onclick = printTicket;
    const labelBtn = $('#pl-print');
    if (labelBtn) labelBtn.onclick = printLabel;
    ['of-price', 'of-kind'].forEach((id) => on(id, offerCalc));
  }

  function dishCost() {
    const rows = $$('#ds-rows tbody tr');
    let cost = 0;
    rows.forEach((tr) => {
      const qty = Number(tr.querySelector('[data-qty]').value) || 0;
      const price = Number(tr.querySelector('[data-price]').value) || 0;
      const line = qty * price;
      cost += line;
      tr.querySelector('[data-line]').textContent = money(line);
    });
    const portions = Math.max(1, num('#ds-portions'));
    const perPortion = cost / portions;
    const sell = num('#ds-sell');
    const margin = sell > 0 ? ((sell - perPortion) / sell) * 100 : 0;
    $('#ds-out').innerHTML =
      `<div class="row between"><span>تكلفة الوصفة</span><b>${money(cost)}</b></div>
       <div class="row between"><span>تكلفة الطبق (${fmt(portions)} حصة)</span><b>${money(perPortion)}</b></div>
       <div class="row between"><span>سعر البيع</span><b>${money(sell)}</b></div>
       <div class="row between"><span>هامش الربح</span><b class="${margin >= 60 ? 'ok' : margin >= 40 ? '' : 'bad'}">${fmt(Math.round(margin))}%</b></div>
       <p class="muted">نسبة تكلفة الطعام ${fmt(sell > 0 ? Math.round((perPortion / sell) * 100) : 0)}% — المعتاد في المطاعم ٢٨٪ إلى ٣٥٪.</p>`;
  }

  function foodCost() {
    const cost = num('#fc-cost');
    const target = Math.max(1, num('#fc-target'));
    const price = cost / (target / 100);
    $('#fc-out').innerHTML =
      `<div class="row between"><span>سعر البيع المقترح</span><b>${money(price)}</b></div>
       <div class="row between"><span>الربح الإجمالي للطبق</span><b>${money(price - cost)}</b></div>
       <p class="muted">الهدف ${fmt(target)}% تكلفة طعام — يعني كل ١٠٠ جنيه بيع، ${money(target)} مواد خام.</p>`;
  }

  function breakEven() {
    const fixed = num('#be-fixed');
    const portions = Math.max(1, num('#be-portions'));
    const perDish = fixed / portions;
    $('#be-out').innerHTML =
      `<div class="row between"><span>نصيب الطبق من التكاليف الثابتة</span><b>${money(perDish)}</b></div>
       <div class="row between"><span>لو بعت ${fmt(portions)} طبق الشهر ده</span><b>${money(fixed)}</b> مغطّاة</div>
       <p class="muted">التكاليف الثابتة: إيجار + رواتب + كهربا + اشتراكات، مقسومة على عدد الأطباق المتوقع.</p>`;
  }

  function splitBill() {
    const total = num('#sp-total');
    const people = Math.max(1, num('#sp-people'));
    const service = num('#sp-service');
    const vat = num('#sp-vat');
    const serviceValue = total * (service / 100);
    const vatValue = (total + serviceValue) * (vat / 100);
    const grand = total + serviceValue + vatValue;
    $('#sp-out').innerHTML =
      `<div class="row between"><span>قبل الخدمة والضريبة</span><b>${money(total)}</b></div>
       <div class="row between"><span>خدمة ${fmt(service)}%</span><b>${money(serviceValue)}</b></div>
       <div class="row between"><span>ضريبة ${fmt(vat)}%</span><b>${money(vatValue)}</b></div>
       <div class="row between"><span>الإجمالي</span><b>${money(grand)}</b></div>
       <div class="row between"><span>نصيب الفرد (${fmt(people)})</span><b>${money(grand / people)}</b></div>`;
  }

  const UNITS = {
    kg: { base: 'g', factor: 1000, label: 'كجم' },
    g: { base: 'g', factor: 1, label: 'جم' },
    l: { base: 'ml', factor: 1000, label: 'لتر' },
    ml: { base: 'ml', factor: 1, label: 'مل' },
    cup: { base: 'ml', factor: 240, label: 'كوب' },
    tbsp: { base: 'ml', factor: 15, label: 'ملعقة كبيرة' },
    tsp: { base: 'ml', factor: 5, label: 'ملعقة صغيرة' },
    pcs: { base: 'pcs', factor: 1, label: 'قطعة' }
  };

  function unitConvert() {
    const value = num('#um-value');
    const from = UNITS[$('#um-from').value] || UNITS.kg;
    const to = UNITS[$('#um-to').value] || UNITS.g;
    const out = $('#um-out');
    if (from.base !== to.base) {
      out.innerHTML = '<p class="muted">الوحدتين مش من نفس النوع (وزن / حجم / عدد) — اختار من نفس النوع.</p>';
      return;
    }
    const result = (value * from.factor) / to.factor;
    out.innerHTML = `<div class="row between"><span>${fmt(value)} ${from.label}</span><b>${fmt(Math.round(result * 100) / 100)} ${to.label}</b></div>`;
  }

  function batchPlan() {
    const steps = [num('#bp-1'), num('#bp-2'), num('#bp-3'), num('#bp-4')];
    let clock = 0;
    const names = ['التحضير', 'الطهي', 'التقديم', 'التغليف'];
    const rows = steps.map((minutes, index) => {
      const start = clock;
      clock += minutes;
      return `<div class="row between"><span>${names[index]}</span><b>${fmt(start)} → ${fmt(clock)} دقيقة</b></div>`;
    }).join('');
    $('#bp-out').innerHTML = rows + `<p class="muted">إجمالي وقت الدفعة: ${fmt(clock)} دقيقة. ابدأ التحضير قبل الموعد ب ${fmt(clock)} دقيقة.</p>`;
  }

  function printTicket() {
    const table = ($('#kt-table') || {}).value || '—';
    const items = ($('#kt-items') || {}).value || '';
    const note = ($('#kt-note') || {}).value || '';
    const html = `<div style="font-family:Tahoma,Arial,sans-serif;padding:8px;width:280px">
      <div style="font-size:20px;font-weight:800">تذكرة مطبخ</div>
      <div style="font-size:14px">الطاولة: ${table}</div>
      <hr>
      <div style="font-size:15px;white-space:pre-line">${items.replace(/</g, '&lt;')}</div>
      ${note ? '<hr><div style="font-size:13px">ملاحظة: ' + note.replace(/</g, '&lt;') + '</div>' : ''}
      <hr><div style="font-size:11px">${arDate(new Date().toISOString())}</div></div>`;
    const win = window.open('', '_blank');
    if (!win) { toast('المتصفح منع فتح نافذة الطباعة', 'warn'); return; }
    win.document.write('<html dir="rtl"><body>' + html + '<script>setTimeout(function(){window.print();},250);<\/script></body></html>');
    win.document.close();
  }

  function printLabel() {
    const name = ($('#pl-name') || {}).value || '—';
    const price = num('#pl-price');
    const html = `<div style="font-family:Tahoma,Arial,sans-serif;border:2px solid #111;border-radius:10px;padding:10px;width:240px;text-align:center">
      <div style="font-size:16px;font-weight:800">${name.replace(/</g, '&lt;')}</div>
      <div style="font-size:22px;font-weight:800;margin-top:4px">${money(price)}</div></div>`;
    const win = window.open('', '_blank');
    if (!win) { toast('المتصفح منع فتح نافذة الطباعة', 'warn'); return; }
    win.document.write('<html dir="rtl"><body>' + html + '<script>setTimeout(function(){window.print();},250);<\/script></body></html>');
    win.document.close();
  }

  function offerCalc() {
    const price = num('#of-price');
    const kind = $('#of-kind').value;
    let out = '';
    if (kind === 'bogo') out = `<div class="row between"><span>٣ أطباق بسعر ٢</span><b>${money(price * 2)}</b></div><p class="muted">توفير العميل ${money(price)} — يعني خصم ${fmt(Math.round((price / (price * 3)) * 100))}%.</p>`;
    if (kind === 'second') out = `<div class="row between"><span>التاني بنص السعر</span><b>${money(price * 1.5)}</b></div><p class="muted">خصم فعلي ${fmt(Math.round((price * 0.5 / (price * 2)) * 100))}% على الطلب.</p>`;
    if (kind === 'percent') out = `<div class="row between"><span>خصم ١٥٪ على طبقين</span><b>${money(price * 2 * 0.85)}</b></div><p class="muted">قيمة الخصم ${money(price * 2 * 0.15)}.</p>`;
    if (kind === 'combo') out = `<div class="row between"><span>كومبو طبق + مشروب (١٢٠٪ من الطبق)</span><b>${money(price * 1.2)}</b></div><p class="muted">بيزود قيمة الفاتورة ${money(price * 0.2)} لكل طلب.</p>`;
    $('#of-out').innerHTML = out;
  }

  VIEWS.tools = async function () {
    let stats = null;
    try { stats = await api('/stats/today'); } catch (error) { stats = null; }

    const kpis = stats
      ? `<div class="grid k4">
          <div class="card stat"><span class="label">مبيعات اليوم</span><span class="value ok">${money(stats.sales)}</span></div>
          <div class="card stat"><span class="label">طلبات مغلقة</span><span class="value">${fmt(stats.orders)}</span></div>
          <div class="card stat"><span class="label">متوسط الفاتورة</span><span class="value">${money(stats.avg)}</span></div>
          <div class="card stat"><span class="label">مفتوحة الآن</span><span class="value">${fmt(stats.open_orders)}</span></div>
        </div>`
      : '<div class="card"><p class="muted">مقدرناش نقرأ أرقام اليوم — الحاسبات شغالة عادي.</p></div>';

    $('#view').innerHTML = `
      ${kpis}
      <div class="grid k2" style="margin-top:14px">
        ${card('تكلفة الطبق والهامش', `
          <table class="tbl" id="ds-rows">
            <thead><tr><th>المكوّن</th><th>الكمية</th><th>سعر الوحدة</th><th>التكلفة</th></tr></thead>
            <tbody>
              <tr><td><input value="فراخ" data-name></td><td><input type="number" value="2" data-qty step="0.1"></td><td><input type="number" value="70" data-price step="0.5"></td><td data-line>—</td></tr>
              <tr><td><input value="أرز" data-name></td><td><input type="number" value="1" data-qty step="0.1"></td><td><input type="number" value="25" data-price step="0.5"></td><td data-line>—</td></tr>
              <tr><td><input value="بهارات وزيت" data-name></td><td><input type="number" value="1" data-qty step="0.1"></td><td><input type="number" value="12" data-price step="0.5"></td><td data-line>—</td></tr>
            </tbody>
          </table>
          <div class="row" style="margin-top:8px">
            <label>عدد الحصص <input type="number" id="ds-portions" value="4" min="1"></label>
            <label>سعر البيع <input type="number" id="ds-sell" value="120" min="0"></label>
          </div>
          <div id="ds-out" style="margin-top:10px"></div>`)}

        ${card('سعر القائمة من نسبة تكلفة الطعام', `
          <div class="row"><label>تكلفة الطبق <input type="number" id="fc-cost" value="34" min="0"></label>
          <label>الهدف % <input type="number" id="fc-target" value="30" min="1"></label></div>
          <div id="fc-out" style="margin-top:10px"></div>`)}

        ${card('نصيب الطبق من التكاليف الثابتة', `
          <div class="row"><label>التكاليف الثابتة شهريًا <input type="number" id="be-fixed" value="45000" min="0"></label>
          <label>عدد الأطباق شهريًا <input type="number" id="be-portions" value="1800" min="1"></label></div>
          <div id="be-out" style="margin-top:10px"></div>`)}

        ${card('تقسيم الفاتورة', `
          <div class="row"><label>الإجمالي <input type="number" id="sp-total" value="640" min="0"></label>
          <label>عدد الأفراد <input type="number" id="sp-people" value="4" min="1"></label></div>
          <div class="row"><label>خدمة % <input type="number" id="sp-service" value="12" min="0"></label>
          <label>ضريبة % <input type="number" id="sp-vat" value="14" min="0"></label></div>
          <div id="sp-out" style="margin-top:10px"></div>`)}

        ${card('تحويل وحدات المطبخ', `
          <div class="row"><label>القيمة <input type="number" id="um-value" value="1" step="0.1"></label>
          <label>من <select id="um-from">
            <option value="kg">كجم</option><option value="g">جم</option><option value="l">لتر</option>
            <option value="ml">مل</option><option value="cup">كوب</option><option value="tbsp">ملعقة كبيرة</option><option value="tsp">ملعقة صغيرة</option>
          </select></label>
          <label>إلى <select id="um-to">
            <option value="g">جم</option><option value="kg">كجم</option><option value="ml">مل</option>
            <option value="l">لتر</option><option value="cup">كوب</option><option value="tbsp">ملعقة كبيرة</option><option value="tsp">ملعقة صغيرة</option>
          </select></label></div>
          <div id="um-out" style="margin-top:10px"></div>`)}

        ${card('خطة تحضير دفعة', `
          <div class="row"><label>تحضير (د) <input type="number" id="bp-1" value="15" min="0"></label>
          <label>طهي (د) <input type="number" id="bp-2" value="25" min="0"></label>
          <label>تقديم (د) <input type="number" id="bp-3" value="10" min="0"></label>
          <label>تغليف (د) <input type="number" id="bp-4" value="8" min="0"></label></div>
          <div id="bp-out" style="margin-top:10px"></div>`)}

        ${card('تذكرة مطبخ للطباعة', `
          <div class="row"><label>الطاولة <input id="kt-table" value="٤"></label></div>
          <label style="display:block;margin-top:8px">الأصناف <textarea id="kt-items" rows="3" style="width:100%">٢ شيش طاووق
١ كفتة
١ سلطة بلدي</textarea></label>
          <label style="display:block;margin-top:8px">ملاحظة <input id="kt-note" style="width:100%" value="بدون بصل"></label>
          <button class="btn" id="kt-print" style="margin-top:10px">اطبع التذكرة</button>`)}

        ${card('ملصق سعر للطباعة', `
          <div class="row"><label>الصنف <input id="pl-name" value="شيش طاووق"></label>
          <label>السعر <input type="number" id="pl-price" value="180" min="0"></label></div>
          <button class="btn" id="pl-print" style="margin-top:10px">اطبع الملصق</button>`)}

        ${card('حاسبة العروض', `
          <div class="row"><label>سعر الطبق <input type="number" id="of-price" value="120" min="0"></label>
          <label>نوع العرض <select id="of-kind">
            <option value="bogo">٣ بسعر ٢</option><option value="second">التاني بنص السعر</option>
            <option value="percent">خصم ١٥٪</option><option value="combo">كومبو مع مشروب</option>
          </select></label></div>
          <div id="of-out" style="margin-top:10px"></div>`)}
      </div>`;

    wire();
    dishCost(); foodCost(); breakEven(); splitBill(); unitConvert(); batchPlan(); offerCalc();
  };
})();
