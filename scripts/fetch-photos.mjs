// جلب صور مرخّصة لكل صنف، مع قواعد قبول على عنوان الملف، وحفظ تدريجي
import fs from 'fs';
import path from 'path';
const OUT = '../public/img';
const STATE = '/tmp/photos-state.jsonl';
const UA = 'SofraDemo/1.0 (educational demo project)';
const OK_LIC = /^(cc0|cc by|cc by-sa|public domain|pd)/i;
fs.mkdirSync(OUT, { recursive: true });

// slug, en, ar, kind, queries, must, avoid
const T = [
  ['hummus','Hummus','حمص بالطحينة','dish',['hummus plate','hummus'],/hummus/i,/dessert|sandwich/i],
  ['baba-ghanoush','Baba ghanoush','بابا غنوج','dish',['baba ghanoush','mutabbal eggplant dip'],/baba|mutabbal|eggplant/i,/plant|field/i],
  ['tahini','Tahini','طحينة','dish',['tahini sauce','tahini'],/tahini/i,/factory|tin\b/i],
  ['pickles','Pickles','مخلل مشكل','dish',['pickled vegetables','middle eastern pickles'],/pickle/i,/jar factory/i],
  ['french-fries','French fries','بطاطس مقلية','dish',['french fries plate','plate of chips'],/fries|chips/i,/field|farm|factory/i],
  ['cheesy-fries','Cheesy fries','بطاطس بالجبنة','dish',['cheese fries','fries with cheese'],/fries|chips/i,/field|factory/i],
  ['samosa','Samosa','سمبوسة','dish',['samosa','sambusa fried'],/samosa|sambusa/i,/shop|stall/i],
  ['baladi-salad','Baladi salad','سلطة بلدي','dish',['arabic salad tomato cucumber','salad tomato cucumber onion plate'],/salad/i,/shrimp|tuna|fruit|sweet/i],
  ['tabbouleh','Tabbouleh','تبولة','dish',['tabbouleh','tabouli salad'],/tabbouleh|tabouli/i,/plant|field/i],
  ['fattoush','Fattoush','فتوش','dish',['fattoush','fattoush salad'],/fattoush/i,/plant/i],
  ['caesar-salad','Caesar salad','سلطة سيزر','dish',['caesar salad'],/caesar/i,/ikea|tiramisu/i],
  ['tuna-salad','Tuna salad','سلطة تونة','dish',['tuna salad'],/tuna/i,/can|tin factory/i],
  ['arugula-salad','Arugula salad','سلطة جرجير','dish',['arugula rocket salad plate','rocket salad parmesan'],/salad/i,/eruca sativa \d|plant|field/i],
  ['kofta','Kofta grill','مشوي كفتة','dish',['kofta grilled','kofte sis'],/kofte|kofta/i,/raw meat|butcher/i],
  ['chicken-grill','Chicken grill','مشوي فراخ','dish',['grilled chicken plate half','roast chicken plate restaurant'],/chicken/i,/drumstick|raw|farm/i],
  ['kebab','Kebab','كباب','dish',['kebab grilled skewers meat','shish kebab lamb'],/kebab|kabab|kebap/i,/restaurant sign|shop|street/i],
  ['shish-tawook','Shish tawook','شيش طاووق','dish',['shish taouk','chicken skewers grilled'],/taouk|tawook|skewer/i,/raw/i],
  ['lamb-chops','Lamb chops','ريش ضاني','dish',['lamb chops grilled','lamb chops plate'],/chop/i,/raw|butcher|sheep\b/i],
  ['mixed-grill','Mixed grill','مشاوي مشكل','dish',['mixed grill kebab platter','grilled meat platter skewers'],/grill|kebab|kofta|meat/i,/indian/i],
  ['stuffed-pigeon','Stuffed pigeon','حمام محشي','dish',['stuffed pigeon dish','roast pigeon food plate'],/pigeon|hamam/i,/museum|specimen|scotland/i],
  ['koshary','Koshary','كشري','dish',['koshary','kushari egyptian'],/koshary|kushari/i,/shop|stall|street/i],
  ['mesltat','Mesltat pie','فطيرة مشلتت','dish',['meshaltet feteer','egyptian feteer meshaltet'],/meshaltet|mesltat|feteer|fatir/i,/oven|shop/i],
  ['molokhia','Molokhia','ملوخية بالفراخ','dish',['molokhia','mulukhiyah'],/molokh|mulukh/i,/plant|field|leaves plant/i],
  ['okra-stew','Okra stew','بامية باللحمة','dish',['okra stew','bamia okra tomato'],/okra|bamia/i,/plant|field|garden/i],
  ['moussaka','Moussaka','مسقعة','dish',['moussaka','egyptian moussaka eggplant'],/moussaka|musak/i,/raw/i],
  ['bechamel-pasta','Bechamel pasta','مكرونة بشاميل','dish',['macaroni bechamel','pasta bechamel baked'],/bechamel|macaroni|pasta/i,/factory|packet/i],
  ['stuffed-vine-leaves','Stuffed vine leaves','محشي ورق عنب','dish',['stuffed grape leaves','dolma vine leaves'],/stuffed|dolma|sarma|leaves/i,/plant|vineyard/i],
  ['shawarma-sandwich','Shawarma sandwich','ساندوتش شاورما','dish',['shawarma sandwich','shawarma wrap'],/shawarma/i,/shop|sign|machine/i],
  ['chicken-sandwich','Chicken sandwich','ساندوتش فراخ','dish',['chicken sandwich','grilled chicken sandwich'],/chicken/i,/raw|farm/i],
  ['kofta-sandwich','Kofta sandwich','ساندوتش كفتة','dish',['kofta sandwich','kebab sandwich'],/sandwich|kebab|kofta/i,/raw/i],
  ['falafel-sandwich','Falafel sandwich','ساندوتش فلافل','dish',['falafel sandwich','falafel pita'],/falafel/i,/shop|stall|street/i],
  ['fries-sandwich','Fries sandwich','ساندوتش بطاطس','dish',['french fries sandwich pita','chips sandwich bread'],/sandwich|pita|bread/i,/sloppy joe/i],
  ['burger','Sofra burger','برجر سفرة','dish',['cheeseburger','hamburger'],/burger/i,/logo|sign|advert/i],
  ['om-ali','Om Ali','أم علي','dish',['om ali egyptian dessert','umm ali dessert'],/om ali|umm ali|omali/i,/riz bi|rice pudding/i],
  ['basbousa','Basbousa','بسبوسة','dish',['basbousa','semolina cake syrup'],/basbous|basboos|semolina/i,/factory/i],
  ['rice-pudding','Rice pudding','رز بلبن','dish',['rice pudding','riz bi haleeb'],/rice pudding|riz/i,/chocolate|factory/i],
  ['cheesecake','Cheesecake','تشيز كيك','dish',['cheesecake slice'],/cheesecake/i,/factory|menu/i],
  ['konafa','Konafa','كنافة','dish',['kunafa','knafeh'],/kuna|knafeh/i,/shop|stall|factory/i],
  ['ice-cream','Ice cream','آيس كريم','dish',['ice cream scoops bowl','ice cream bowl'],/ice cream/i,/factory|truck|shop/i],
  ['tea','Tea','شاي','dish',['tea glass mint','tea cup'],/tea/i,/factory|plantation|field/i],
  ['turkish-coffee','Turkish coffee','قهوة تركي','dish',['turkish coffee cup','turkish coffee cezve cup'],/coffee/i,/grinding|women|beans|factory/i],
  ['espresso','Espresso','إسبريسو','dish',['espresso cup'],/espresso/i,/machine factory/i],
  ['cappuccino','Cappuccino','كابتشينو','dish',['cappuccino'],/cappuccino/i,/machine/i],
  ['french-coffee','French coffee','قهوة فرنساوي','dish',['coffee with milk cup','cafe au lait'],/coffee|cafe/i,/beans|factory/i],
  ['sahlab','Sahlab','سحلب','dish',['sahlab','sahlab drink'],/sahlab|salep/i,/powder|packet/i],
  ['water','Water','مياه','dish',['water bottle glass table','bottled water glass'],/water/i,/monkey|zwegabin|sea|river|falls|lake/i],
  ['soft-drink','Soft drink','مشروب غازي','dish',['cola glass','soft drink glass'],/cola|soft drink|soda/i,/machine|factory|advert/i],
  ['orange-juice','Orange juice','عصير برتقال','dish',['orange juice glass','fresh orange juice glass'],/orange juice/i,/waffle|tree|orchard/i],
  ['mango-juice','Mango juice','عصير مانجو','dish',['mango juice glass','mango lassi glass'],/juice|lassi|smoothie/i,/small|tree|orchard|market/i],
  ['lemon-mint','Lemon mint','ليمون بالنعناع','dish',['lemon mint juice','lemonade mint glass'],/lemon|mint/i,/goat|breakfast|new orleans|plant/i],
  ['milkshake','Milkshake','ميلك شيك','dish',['milkshake glass'],/milkshake|shake/i,/factory|advert/i],
  ['iced-coffee','Iced coffee','آيس كوفي','dish',['iced coffee glass','cold brew coffee glass'],/iced coffee|ice coffee|cold brew/i,/young man|holding|advert/i],
  ['hero','طاولة سفرة','طاولة سفرة','extra',['mezze table arabic food','middle eastern food table spread'],/food|mezze|table|dish/i,/museum|offering|tjaenhesret|priest/i],
  ['hero-2','مشاوي على الفحم','مشاوي على الفحم','extra',['charcoal grilled meat skewers','barbecue grill meat'],/grill|barbecue|skewer/i,/raw|sauce bottle/i],
  ['interior','صالة المطعم','صالة المطعم','extra',['restaurant interior dining area','restaurant tables interior'],/restaurant|dining/i,/kitchen|facade|sign/i],
  ['kitchen','المطبخ','المطبخ','extra',['restaurant kitchen chefs cooking','chef cooking restaurant kitchen'],/kitchen|chef/i,/dosa|mysuru|home kitchen/i],
  ['bread','خبز بلدي','خبز بلدي','extra',['egyptian bread baladi','pita bread fresh'],/bread|pita|baladi/i,/factory|packet|shop/i],
  ['spices','بهارات','بهارات','extra',['spices bowls market','spice bowls colorful'],/spice/i,/residence|mumbai|patvelia/i],
];

function clean(s) { return (s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }
const done = new Set();
if (fs.existsSync(STATE)) for (const line of fs.readFileSync(STATE, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  try { done.add(JSON.parse(line).slug); } catch {}
}

async function jget(u, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(u, { headers: { 'user-agent': UA } });
    const t = await r.text();
    try { return JSON.parse(t); } catch { await new Promise((x) => setTimeout(x, 8000 * (i + 1))); }
  }
  return null;
}

async function openverse(term) {
  const u = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(term) + '&license_type=commercial&page_size=12';
  const j = await jget(u);
  const out = [];
  for (const x of (j?.results || [])) {
    if (!x.url || (x.width || 0) < 800 || (x.height || 0) < 550) continue;
    if (!/jpe?g|png/i.test(x.url)) continue;
    out.push({ source: 'Openverse · ' + (x.provider || 'flickr'),
      title: (x.title || term).replace(/\.[a-z]{3,4}$/i, ''),
      author: x.creator || 'غير معروف',
      license: 'CC ' + String(x.license || '').toUpperCase() + ' ' + (x.license_version || ''),
      license_url: x.license_url || 'https://creativecommons.org/licenses/',
      page: x.foreign_landing_url || x.url, url: x.url, w: x.width, h: x.height });
  }
  return out;
}

async function commons(term) {
  const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search'
    + '&gsrsearch=' + encodeURIComponent(term + ' filetype:bitmap') + '&gsrnamespace=6&gsrlimit=14'
    + '&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=1400';
  const j = await jget(u);
  const out = [];
  for (const p of Object.values(j?.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0];
    if (!ii) continue;
    const m = ii.extmetadata || {};
    const lic = clean(m.LicenseShortName?.value || '');
    if (!/^image\/(jpeg|png|webp)$/.test(ii.mime || '')) continue;
    if ((ii.width || 0) < 700 || (ii.height || 0) < 500) continue;
    if (!OK_LIC.test(lic)) continue;
    out.push({ source: 'Wikimedia Commons',
      title: p.title.replace(/^File:/, '').replace(/\.(jpe?g|png|webp)$/i, '').replace(/_/g, ' '),
      author: clean(m.Artist?.value || 'غير معروف') || 'غير معروف', license: lic,
      license_url: m.LicenseUrl?.value || 'https://commons.wikimedia.org/wiki/Commons:Licensing',
      page: ii.descriptionurl, url: ii.thumburl || ii.url, w: ii.width, h: ii.height });
  }
  return out;
}

for (const [slug, en, ar, kind, queries, must, avoid] of T) {
  if (done.has(slug)) { console.log('SKIP ' + slug); continue; }
  let ok = null;
  for (const q of queries) {
    if (ok) break;
    let cands = [];
    try { cands = await openverse(q); } catch (e) { console.error('ov-fail', q, e.message); }
    if (cands.length < 2) {
      await new Promise((r) => setTimeout(r, 1500));
      try { cands = cands.concat(await commons(q)); } catch (e) { console.error('cm-fail', q, e.message); }
    }
    for (const c of cands) {
      if (!must.test(c.title) || avoid.test(c.title)) continue;
      try {
        const r = await fetch(c.url, { headers: { 'user-agent': UA } });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 15000) continue;
        fs.writeFileSync(path.join(OUT, slug + '.jpg'), buf);
        ok = { slug, en, ar, kind, ...c, file: '/img/' + slug + '.jpg', bytes: buf.length, query: q };
        break;
      } catch (e) { /* التالي */ }
    }
  }
  if (ok) { fs.appendFileSync(STATE, JSON.stringify(ok) + '\n'); console.log('OK ' + slug + ' <- ' + ok.title + ' [' + ok.license + ']'); }
  else console.log('MISS ' + slug);
  await new Promise((r) => setTimeout(r, 400));
}
console.log('DONE ' + done.size);
