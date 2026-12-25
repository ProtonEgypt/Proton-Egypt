/* PE-LAZY:store build v2.0 — قسم «متجر قطع الغيار» + المستندات المسلسلة في لوحة التحكم، يُحمَّل عند أول استخدام (r74) */
(function(){
'use strict';
// ربط بدوال الوحدة الرئيسية (تُعرَّف في admin.html عبر window.__peM)
const __M = window.__peM;
const _IMG_MAX_IN = __M._IMG_MAX_IN, _aFit = __M._aFit, _bumpCounter = __M._bumpCounter, _fsCreate = __M._fsCreate, _fsDelete = __M._fsDelete, _fsGetCollection = __M._fsGetCollection, _fsGetDocRaw = __M._fsGetDocRaw, _fsPatch = __M._fsPatch, _fsSet = __M._fsSet, _stMoney = __M._stMoney, esc = __M.esc, jsq = __M.jsq, logActivity = __M.logActivity;
// ══ r17: متجر قطع الغيار — لوحة الأدمن (المرحلة 2) ══
// store_items/{id}: {name, partNo, cat, models[], price, oldPrice, stock, desc, active, thumb, hasImg, updatedAt}
// store_item_images/{id}: {image}  (الصورة الكاملة منفصلة لتقليل حجم القراءة)
// store_orders/{id}: {mdoc, pid, name, items[{id,name,price,qty}], total, payMethod, phone, gov, address, notes, status, ...}
// الكتالوج للأدمن فقط · الطلبات للأدمن والمساعد · مفتاح التشغيل app_config/features.store
const _ST_CATS = ['محرك','فرامل','عفشة وتعليق','كهرباء','تكييف وتبريد','فلاتر وزيوت','كاوتش وجنوط','هيكل وإكسسوارات','أخرى'];
const _ST_MODELS = ['Proton Wira','Proton Waja','Proton Gen-2','Proton Persona','Proton SAGA','Proton Exora','Proton Preve'];
const _ST_PAY = { instapay:'إنستاباي', vodafone:'فودافون كاش', cod:'الدفع عند الاستلام' };
const _ST_ST = {
  'new':              ['🆕 جديد', '#E2C472'],
  'awaiting_payment': ['💳 بانتظار الدفع', '#F5A623'],
  'payment_sent':     ['🧾 أرسل الدفع — راجِع', '#64B4FF'],
  'confirmed':        ['✅ مؤكد — للتجهيز', '#2ecc71'],
  'shipped':          ['🚚 تم الشحن', '#64B4FF'],
  'delivered':        ['📦 تم التسليم', '#2ecc71'],
  'cancelled':        ['❌ ملغي', '#e57373'],
  'refused':          ['↩️ رُفض عند الاستلام', '#e5a54b'],
  'return_requested': ['↩️ طلب إرجاع — راجِع', '#64B4FF'],
  'return_approved':  ['📦 قبول مبدئي — بانتظار تسليم المندوب', '#F5A623'],
  'return_received':  ['🔍 المرتجع مستلم — قيد المعاينة', '#64B4FF'],
  'returned':         ['✅ تم الإرجاع', '#2ecc71'],
  'return_rejected':  ['⛔ إرجاع مرفوض', '#e57373']
};
// r17.1: سياسة الشحن والإرجاع — الإلغاء قبل الشحن، رفض مجاني عند الاستلام، إرجاع خلال 14 يوماً من التسليم بحالته الأصلية،
// رسوم الشحن لا تُسترد إلا إذا كان المنتج معيباً أو غير مطابق
const _ST_RET_DAYS = 14;
const _ST_RET_REASONS = { defect:'المنتج به عيب', wrong_item:'غير مطابق للطلب', not_needed:'لم يعد يحتاجه (بدون عيب)' };
const _stPaid = function(o){ return o.payMethod !== 'cod' && !!o.payRef; };
const _stNeedsRefund = function(o){ return !o.refunded && ((o.status === 'cancelled' || o.status === 'refused') && _stPaid(o)); };
window._stItems = []; window._stOrders = []; window._stTab = window._stTab || 'orders'; window._stFilter = window._stFilter || 'active';
const _stMs = function(v){ const d = window._tsDate ? window._tsDate(v) : null; return d ? d.getTime() : 0; };
const _stShort = function(id){ return String(id || '').slice(-6).toUpperCase(); };

// ══ r20: المرحلة 4 — سجل حركة المخزون · تنبيه انخفاض المخزون · أمر التجهيز · تقارير المبيعات ══
// store_stock_moves/{auto}: {item, name, delta, after, kind, ref, by, at} — يُكتب مع كل تغيير في المخزون (إضافة فقط، لا تعديل)
const _ST_MOVE = { opening:['📥 رصيد افتتاحي','#64B4FF'], adjust:['✏️ تعديل يدوي / جرد','#E2C472'], sale:['🛒 خصم لطلب مؤكد','#e57373'], cancel:['↩️ إلغاء طلب','#2ecc71'], refused:['↩️ رفض عند الاستلام','#2ecc71'], 'return':['📦 مرتجع مقبول','#2ecc71'] };
async function _stMove(item, name, delta, after, kind, ref){
  delta = parseInt(delta) || 0; if (!delta && kind !== 'opening') return;
  try { await _fsCreate('store_stock_moves', { item: String(item), name: String(name || '').slice(0, 100), delta: delta, after: parseInt(after) || 0, kind: kind, ref: String(ref || '').slice(0, 40), by: window._currentRole === 'admin' ? 'admin' : 'staff', at: new Date() }); } catch(_m) {}
}
// حد التنبيه: من المنتج (minStock) أو الافتراضي من إعدادات المتجر (lowStock) أو 2
function _stMin(it){
  const ok = function(v){ return v !== undefined && v !== null && v !== '' && !isNaN(parseInt(v)) && parseInt(v) >= 0; };
  if (it && ok(it.minStock)) return parseInt(it.minStock);
  const d = (window._stStoreInfo || {}).lowStock;
  return ok(d) ? parseInt(d) : 2;
}
window._stMin = _stMin;
function _stStockState(it){ const s = parseInt(it.stock) || 0; return s <= 0 ? 'out' : (s <= _stMin(it) ? 'low' : 'ok'); }
async function _stLowAlert(it, before, after){
  const m = _stMin(it);
  if (!(before > m && after <= m)) return;
  try { await _fsCreate('notifications', { target: 'admin', title: after <= 0 ? '⛔ نفد مخزون منتج' : '⚠️ مخزون منخفض', body: (it.name || '') + (it.partNo ? ' (' + it.partNo + ')' : '') + ' — المتبقي ' + after + ' · حد التنبيه ' + m, type: 'store_stock', read: false, createdAt: new Date() }); } catch(_n) {}
}
// سجل حركة منتج — استعلام بالمنتج فقط (بدون فهرس مركّب) والترتيب في المتصفح
window._stLedger = async function(id){
  const it = (window._stItems || []).find(function(x){ return x.id === id; }) || { name: '' };
  const B = document.getElementById('st-lg-body');
  document.getElementById('st-lg-title').textContent = '📜 حركة المخزون — ' + (it.name || '');
  B.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  document.getElementById('st-ledger-modal').classList.add('active');
  let rows = [];
  try { rows = await window._fsQuery('store_stock_moves', [['item', String(id)]], 200); }
  catch(e) { B.innerHTML = '<div class="st-empty">تعذّر التحميل — تأكد من نشر قواعد r20</div>'; return; }
  rows.sort(function(a, b){ return _stMs(b.at) - _stMs(a.at); });
  if (!rows.length) { B.innerHTML = '<div class="st-empty">لا توجد حركات مسجّلة بعد — تبدأ الحركات من إصدار r20</div>'; return; }
  B.innerHTML = '<div class="st-mute" style="margin-bottom:8px">الرصيد الحالي: <b style="color:#E2C472">' + (parseInt(it.stock) || 0) + '</b> · آخر ' + rows.length + ' حركة</div>'
    + '<table class="st-rep-tbl"><thead><tr><th>التاريخ</th><th>الحركة</th><th>الكمية</th><th>الرصيد</th><th>المرجع</th></tr></thead><tbody>'
    + rows.map(function(r){
        const k = _ST_MOVE[r.kind] || [r.kind, '#ccc'], d = parseInt(r.delta) || 0;
        return '<tr><td>' + esc(_stMs(r.at) ? new Date(_stMs(r.at)).toLocaleString('ar-EG', { day:'numeric', month:'numeric', year:'2-digit', hour:'numeric', minute:'2-digit' }) : '') + '</td>'
          + '<td style="color:' + k[1] + '">' + k[0] + '</td><td dir="ltr"><b style="color:' + (d < 0 ? '#e57373' : '#2ecc71') + '">' + (d > 0 ? '+' : '') + d + '</b></td><td><b>' + (parseInt(r.after) || 0) + '</b></td><td dir="ltr" style="font-size:11px">' + esc(r.ref || '') + (r.by === 'staff' ? ' · مساعد' : '') + '</td></tr>';
      }).join('') + '</tbody></table>';
};
// ── أمر التجهيز: لطلب واحد أو مجمّع لكل الطلبات المؤكدة (قبل التسليم للمندوب) ──
window._stPick = async function(id){
  await window._stLoadStoreInfo();
  if (!(window._stItems || []).length && window._currentRole === 'admin') { try { await window._stLoadItems(); } catch(_i) {} }
  const os = id ? (window._stOrders || []).filter(function(x){ return x.docId === id; }) : (window._stOrders || []).filter(function(x){ return x.status === 'confirmed'; });
  if (!os.length) { showToast('لا توجد طلبات مؤكدة للتجهيز','error'); return; }
  os.sort(function(a, b){ return _stMs(a.createdAt) - _stMs(b.createdAt); });
  const loc = {}, stock = {}; (window._stItems || []).forEach(function(i){ loc[i.id] = i.loc || ''; stock[i.id] = parseInt(i.stock) || 0; });
  const d = new Date(), no = id ? ('PICK-' + (os[0].ordNo || _stShort(id))) : ('PICK-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + os.length);
  window._invOpen && window._invOpen({ orders: os.map(function(o){ return Object.assign({ id: o.docId }, o); }), loc: loc, no: no, at: d }, window._stStoreInfo, 'pick');
};
// ── تقارير المبيعات (من الطلبات المحمّلة — بدون قراءات إضافية من Firestore) ──
window._stRepRange = function(){
  const p = (document.getElementById('st-rep-p') || {}).value || 'this_month', n = new Date();
  const day = function(y, m, d){ return new Date(y, m, d).getTime(); };
  document.getElementById('st-rep-custom').style.display = p === 'custom' ? 'grid' : 'none';
  if (p === 'last_month') return [day(n.getFullYear(), n.getMonth() - 1, 1), day(n.getFullYear(), n.getMonth(), 1), 'الشهر الماضي'];
  if (p === 'last30') return [Date.now() - 30 * 86400000, Date.now() + 1, 'آخر 30 يوماً'];
  if (p === 'this_year') return [day(n.getFullYear(), 0, 1), day(n.getFullYear() + 1, 0, 1), 'سنة ' + n.getFullYear()];
  if (p === 'all') return [0, Date.now() + 86400000, 'كل الفترات'];
  if (p === 'custom') {
    const f = document.getElementById('st-rep-from').value, t = document.getElementById('st-rep-to').value;
    const a = f ? new Date(f + 'T00:00:00').getTime() : 0, b = t ? new Date(t + 'T00:00:00').getTime() + 86400000 : Date.now() + 86400000;
    return [a, b, 'من ' + (f || 'البداية') + ' إلى ' + (t || 'اليوم')];
  }
  return [day(n.getFullYear(), n.getMonth(), 1), day(n.getFullYear(), n.getMonth() + 1, 1), 'هذا الشهر'];
};
// r20.1: تقرير المبيعات — مراجعة محاسبية:
//  • المبيعات = الطلبات المُسلّمة فعلياً فقط (بتاريخ التسليم). الطلبات الجارية/الملغاة/المرفوضة لا تُحتسب.
//  • الإيراد = قيمة الأصناف فقط. مصاريف الشحن أمانة لشركة الشحن: تظهر منفصلة ولا تدخل في المبيعات أو الربح.
//  • مرتجعات المبيعات تُخصم بقيمة الأصناف فقط (الشحن المردود يُخصم من الشحن لا من المبيعات) بتاريخ إشعار الدائن.
//  • مجمل الربح = صافي المبيعات − تكلفة البضاعة المباعة (سعر التكلفة الحالي — store_item_costs، للأدمن فقط).
//    المرتجع السليم يعيد تكلفته للمخزون، والمعيب (لا يعود للمخزون) تبقى تكلفته خسارة.
//  • المخزون والطلبات الجارية والمرتجعات قيد المعالجة تظهر للمعلومية فقط ولا تُحتسب مبيعات.
const _ST_DELIVERED = ['delivered','return_requested','return_approved','return_received','returned','return_rejected'];
window._stRepCompute = function(from, to, label){
  const os = window._stOrders || [], inP = function(v){ const t = _stMs(v); return !!t && t >= from && t < to; };
  const cost = {}; (window._stItems || []).forEach(function(i){ if (i.cost !== undefined && i.cost !== null && i.cost !== '' && !isNaN(Number(i.cost))) cost[i.id] = Number(i.cost); });
  const delivAt = function(o){ return o.deliveredAt || (_ST_DELIVERED.indexOf(o.status) >= 0 ? o.updatedAt : null); };
  const k = { count: 0, list: 0, disc: 0, sales: 0, retItems: 0, retCount: 0, shipIn: 0, shipOut: 0, refundTotal: 0,
              cogsSold: 0, cogsRet: 0, defectLoss: 0, noCostUnits: 0, created: 0, cancelled: 0, refused: 0 };
  const prod = {}, pay = {}, gov = {}, rows = [], noCost = {};
  const P = function(id, x){ return prod[id] || (prod[id] = { id: id, name: x.name, partNo: x.partNo || '', qty: 0, ret: 0, sales: 0, cogs: 0, hasCost: cost[id] !== undefined }); };
  // ── المبيعات المُسلّمة ──
  os.forEach(function(o){
    const d = delivAt(o); if (!d || !inP(d)) return;
    let list = 0, net = 0, cg = 0;
    (o.items || []).forEach(function(x){
      const q = parseInt(x.qty) || 1, p = Number(x.price) || 0, op = Number(x.oldPrice) > p ? Number(x.oldPrice) : p;
      list += op * q; net += p * q;
      const r = P(x.id, x); r.qty += q; r.sales += p * q;
      if (cost[x.id] !== undefined) { cg += cost[x.id] * q; r.cogs += cost[x.id] * q; } else { k.noCostUnits += q; noCost[x.id] = x.name; }
    });
    const ship = Number(o.shipFee) || 0;
    k.count++; k.list += list; k.disc += list - net; k.sales += net; k.shipIn += ship; k.cogsSold += cg;
    const pm = _ST_PAY[o.payMethod] || o.payMethod || '—'; pay[pm] = pay[pm] || { n: 0, a: 0 }; pay[pm].n++; pay[pm].a += net;
    const g = o.gov || '—'; gov[g] = gov[g] || { n: 0, a: 0 }; gov[g].n++; gov[g].a += net;
    rows.push(['بيع', o.ordNo || _stShort(o.docId), (o.inv && o.inv.no) || '', new Date(_stMs(d)).toLocaleDateString('en-CA'), o.name || '', o.pid || '', o.gov || '', pm, list, list - net, net, ship, net + ship, cg, net - cg]);
  });
  // ── مرتجعات المبيعات (إشعار دائن) — والمرتجعات القديمة قبل r19 بدون إشعار ──
  os.forEach(function(o){
    let at, no, items, ship, amt, lines, method;
    if (o.cn && o.cn.at) {
      at = o.cn.at; no = o.cn.no; items = Number(o.cn.items) || 0; ship = Number(o.cn.ship) || 0; amt = Number(o.cn.amount) || (items + ship);
      lines = window._retCalc(o).lines.filter(function(l){ return l.acc > 0; }); method = window._RET_METHOD[o.cn.method] || o.cn.method || '';
    } else if (o.status === 'returned' && o.refunded) {
      at = o.updatedAt; no = 'إرجاع ' + (o.ordNo || _stShort(o.docId));
      const sub = (o.items || []).reduce(function(a, x){ return a + (Number(x.price) || 0) * (parseInt(x.qty) || 1); }, 0);
      amt = Number(o.refundAmount) || 0; items = Math.min(amt, sub); ship = Math.max(0, amt - items);
      lines = (o.items || []).map(function(x){ const q = parseInt(x.qty) || 1; return { id: x.id, name: x.name, partNo: x.partNo, price: Number(x.price) || 0, acc: q, restock: q }; });
      if (items < sub) lines = []; // قديم وجزئي بدون تفاصيل — يُخصم بالقيمة فقط
      method = 'قبل r19';
    } else return;
    if (!inP(at)) return;
    k.retCount++; k.retItems += items; k.shipOut += ship; k.refundTotal += amt;
    let cr = 0;
    lines.forEach(function(l){
      const r = P(l.id, l); r.ret += l.acc; r.sales -= l.acc * l.price;
      if (cost[l.id] !== undefined) {
        k.cogsRet += cost[l.id] * l.acc; r.cogs -= cost[l.id] * l.acc; cr += cost[l.id] * l.acc;
        const lost = l.acc - (l.restock || 0); if (lost > 0) { k.defectLoss += cost[l.id] * lost; r.cogs += cost[l.id] * lost; cr -= cost[l.id] * lost; }
      }
    });
    rows.push(['مرتجع', no, (o.rma && o.rma.no) || (o.ordNo || ''), new Date(_stMs(at)).toLocaleDateString('en-CA'), o.name || '', o.pid || '', o.gov || '', method, 0, 0, -items, -ship, -amt, -cr, -(items - cr)]);
  });
  // ── معلومات لا تُحتسب مبيعات ──
  const pipe = { active: { n: 0, a: 0 }, retPending: { n: 0, a: 0 }, refundDue: { n: 0, a: 0 } };
  os.forEach(function(o){
    if (inP(o.createdAt)) { k.created++; if (o.status === 'cancelled') k.cancelled++; if (o.status === 'refused') k.refused++; }
    if (['new','awaiting_payment','payment_sent','confirmed','shipped'].indexOf(o.status) >= 0) { pipe.active.n++; pipe.active.a += Number(o.total) || 0; }
    if (['return_requested','return_approved','return_received'].indexOf(o.status) >= 0) { pipe.retPending.n++; pipe.retPending.a += window._retCalc(o).items; }
    if (_stNeedsRefund(o)) { pipe.refundDue.n++; pipe.refundDue.a += Number(o.finalTotal) || Number(o.total) || 0; }
  });
  // ── النتائج ──
  k.netSales = k.sales - k.retItems;
  k.cogs = k.cogsSold - k.cogsRet + k.defectLoss;
  k.gross = k.netSales - k.cogs;
  k.margin = k.netSales > 0 ? Math.round(k.gross / k.netSales * 1000) / 10 : 0;
  k.shipNet = k.shipIn - k.shipOut;
  k.cashIn = k.sales + k.shipIn; k.cashNet = k.cashIn - k.refundTotal;
  k.avg = k.count ? Math.round(k.sales / k.count) : 0;
  k.retRate = k.sales > 0 ? Math.round(k.retItems / k.sales * 1000) / 10 : 0;
  k.costComplete = k.noCostUnits === 0;
  // تدقيق داخلي: كل معادلة يجب أن تتطابق
  k.checks = [
    ['المبيعات بسعر القائمة − الخصم = المبيعات بعد الخصم', Math.round(k.list - k.disc) === Math.round(k.sales)],
    ['المبيعات − مرتجعات المبيعات = صافي المبيعات', Math.round(k.sales - k.retItems) === Math.round(k.netSales)],
    ['المردود للعملاء = أصناف مرتجعة + شحن مردود', Math.round(k.retItems + k.shipOut) === Math.round(k.refundTotal)],
    ['المحصّل − المردود = صافي النقدية', Math.round(k.cashIn - k.refundTotal) === Math.round(k.cashNet)],
    ['صافي النقدية = صافي المبيعات + صافي الشحن', Math.round(k.netSales + k.shipNet) === Math.round(k.cashNet)]
  ];
  const top = Object.keys(prod).map(function(id){ const p = prod[id]; p.net = p.qty - p.ret; p.profit = p.sales - p.cogs; return p; })
    .filter(function(p){ return p.qty || p.ret; }).sort(function(a, b){ return b.sales - a.sales; });
  const its = window._stItems || [];
  const stock = { units: 0, value: 0, costValue: 0, costMissing: 0,
    low: its.filter(function(i){ return _stStockState(i) !== 'ok'; }).map(function(i){ return { name: i.name, partNo: i.partNo || '', stock: parseInt(i.stock) || 0, min: _stMin(i) }; }).sort(function(a, b){ return a.stock - b.stock; }) };
  its.forEach(function(i){ const s = Math.max(0, parseInt(i.stock) || 0); stock.units += s; stock.value += (Number(i.price) || 0) * s; if (cost[i.id] !== undefined) stock.costValue += cost[i.id] * s; else if (s) stock.costMissing++; });
  const obj = function(m){ return Object.keys(m).map(function(x){ return { k: x, n: m[x].n, a: m[x].a }; }).sort(function(a, b){ return b.a - a.a; }); };
  return { label: label, from: from, to: to, k: k, top: top, pay: obj(pay), gov: obj(gov), stock: stock, pipe: pipe,
           noCost: Object.keys(noCost).map(function(x){ return noCost[x]; }), rows: rows.sort(function(a, b){ return a[3] < b[3] ? -1 : (a[3] > b[3] ? 1 : 0); }), at: new Date() };
};
window._stRepRender = function(){
  const R = document.getElementById('st-rep-out'); if (!R) return;
  const g = window._stRepRange(), r = window._stRepCompute(g[0], g[1], g[2]); window._stRep = r;
  const k = r.k, M = _stMoney, neg = function(v){ return v ? '− ' + M(v) : M(0); };
  const kpi = function(v, l, c){ return '<div class="sx-kpi ' + (c || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; };
  const line = function(l, v, c){ return '<div class="st-rl' + (c ? ' ' + c : '') + '"><span>' + l + '</span><b>' + v + '</b></div>'; };
  const tbl = function(h, rows){ return '<div style="overflow-x:auto"><table class="st-rep-tbl"><thead><tr>' + h.map(function(x){ return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows.length ? rows.join('') : '<tr><td colspan="' + h.length + '" class="st-mute">لا توجد بيانات</td></tr>') + '</tbody></table></div>'; };
  const okAll = k.checks.every(function(c){ return c[1]; });
  R.innerHTML = '<div class="st-mute" style="margin:4px 2px 8px;line-height:1.8">📅 ' + esc(r.label) + ' — تُحتسب فقط الطلبات <b>المُسلّمة فعلياً</b> (بتاريخ التسليم). المرتجعات بتاريخ إشعار الدائن. الشحن خارج المبيعات والأرباح.</div>'
    + '<div class="sx-kpis st-rep-kpis">' + kpi(M(k.netSales), 'صافي المبيعات', 'k-ok') + kpi(k.costComplete || k.cogsSold ? M(k.gross) : '—', 'مجمل الربح' + (k.costComplete ? ' (' + k.margin + '%)' : ' — ناقص التكلفة'), k.gross >= 0 ? 'k-gold' : 'k-warn') + kpi(k.count, 'طلب مُسلّم') + '</div>'
    + '<div class="st-rep-h">🧾 المبيعات (قيمة الأصناف فقط)</div><div class="st-rbox">'
    + line('المبيعات بسعر القائمة', M(k.list)) + line('(−) الخصومات الممنوحة', neg(k.disc), 'g') + line('= المبيعات بعد الخصم', M(k.sales), 'b')
    + line('(−) مرتجعات المبيعات (' + k.retCount + ')', neg(k.retItems), 'r') + line('= صافي المبيعات', M(k.netSales), 't') + '</div>'
    + '<div class="st-rep-h">📈 مجمل الربح</div><div class="st-rbox">'
    + line('صافي المبيعات', M(k.netSales)) + line('(−) تكلفة الأصناف المباعة', neg(k.cogsSold)) + line('(+) تكلفة المرتجعات المقبولة', M(k.cogsRet), 'g')
    + line('(−) خسارة مرتجعات معيبة (لم تعد للمخزون)', neg(k.defectLoss), 'r') + line('= مجمل الربح', M(k.gross) + (k.netSales ? ' · ' + k.margin + '%' : ''), 't')
    + (k.costComplete ? '' : '<div class="st-rwarn">⚠️ ' + k.noCostUnits + ' قطعة مباعة بدون «سعر تكلفة» — الربح غير مكتمل. أدخل سعر التكلفة من تعديل المنتج: ' + r.noCost.map(esc).join('، ') + '</div>') + '</div>'
    + '<div class="st-rep-h">🚚 الشحن (أمانة لشركة الشحن — ليس إيراداً ولا ربحاً)</div><div class="st-rbox">'
    + line('شحن محصّل من العملاء', M(k.shipIn)) + line('(−) شحن مردود للعملاء', neg(k.shipOut), 'r') + line('= صافي الشحن المحصّل', M(k.shipNet), 'b') + '</div>'
    + '<div class="st-rep-h">💵 التحصيل النقدي</div><div class="st-rbox">'
    + line('المحصّل (أصناف + شحن)', M(k.cashIn)) + line('(−) المردود للعملاء', neg(k.refundTotal), 'r') + line('= صافي النقدية', M(k.cashNet), 't') + '</div>'
    + '<div class="st-rep-h">📊 مؤشرات</div><div class="st-rbox">'
    + line('متوسط قيمة الطلب (بدون الشحن)', M(k.avg)) + line('نسبة المرتجعات من المبيعات', k.retRate + '%') + line('طلبات أُنشئت في الفترة', k.created + ' (ملغي ' + k.cancelled + ' · مرفوض عند الاستلام ' + k.refused + ')') + '</div>'
    + '<div class="st-rep-h">🏆 المنتجات</div>' + tbl(['الصنف', 'مباع', 'مرتجع', 'صافي المبيعات', 'التكلفة', 'الربح'], r.top.slice(0, 20).map(function(p){ return '<tr><td>' + esc(p.name) + (p.partNo ? '<br><small dir="ltr">' + esc(p.partNo) + '</small>' : '') + '</td><td>' + p.qty + '</td><td>' + (p.ret || 0) + '</td><td><b>' + M(p.sales) + '</b></td><td>' + (p.hasCost ? M(p.cogs) : '—') + '</td><td>' + (p.hasCost ? '<b style="color:' + (p.profit >= 0 ? '#2ecc71' : '#e57373') + '">' + M(p.profit) + '</b>' : '—') + '</td></tr>'; }))
    + '<div class="st-rep-h">💳 طرق الدفع (المبيعات بدون الشحن)</div>' + tbl(['الطريقة', 'طلبات', 'المبيعات'], r.pay.map(function(x){ return '<tr><td>' + esc(x.k) + '</td><td>' + x.n + '</td><td>' + M(x.a) + '</td></tr>'; }))
    + '<div class="st-rep-h">📍 المحافظات (المبيعات بدون الشحن)</div>' + tbl(['المحافظة', 'طلبات', 'المبيعات'], r.gov.map(function(x){ return '<tr><td>' + esc(x.k) + '</td><td>' + x.n + '</td><td>' + M(x.a) + '</td></tr>'; }))
    + '<div class="st-rep-h">⏳ لا تُحتسب مبيعات بعد (للمتابعة — الآن)</div><div class="st-rbox">'
    + line('طلبات جارية لم تُسلَّم (' + r.pipe.active.n + ')', M(r.pipe.active.a)) + line('مرتجعات قيد المعالجة بدون إشعار دائن (' + r.pipe.retPending.n + ')', M(r.pipe.retPending.a))
    + line('مبالغ محوّلة مطلوب ردّها لطلبات ملغاة/مرفوضة (' + r.pipe.refundDue.n + ')', M(r.pipe.refundDue.a)) + '</div>'
    + '<div class="st-rep-h">📦 المخزون الحالي (أصول — ليس مبيعات)</div><div class="st-rbox">'
    + line('عدد القطع المتاحة', r.stock.units) + line('القيمة بسعر التكلفة', M(r.stock.costValue) + (r.stock.costMissing ? ' <small>(' + r.stock.costMissing + ' صنف بدون تكلفة)</small>' : '')) + line('القيمة بسعر البيع (متوقعة)', M(r.stock.value)) + '</div>'
    + tbl(['منخفض / نافد', 'المتاح', 'حد التنبيه'], r.stock.low.map(function(x){ return '<tr><td>' + esc(x.name) + '</td><td><b style="color:' + (x.stock <= 0 ? '#e57373' : '#F5C26B') + '">' + x.stock + '</b></td><td>' + x.min + '</td></tr>'; }))
    + '<div class="st-rep-h">✅ تدقيق الحسابات</div><div class="st-rbox">' + k.checks.map(function(c){ return line(c[0], c[1] ? '✔️ متطابق' : '❌ غير متطابق', c[1] ? 'g' : 'r'); }).join('') + (okAll ? '' : '<div class="st-rwarn">يوجد عدم تطابق — أبلغ المطوّر بلقطة شاشة.</div>') + '</div>';
};
window._stRepDoc = async function(){
  window._stRepRender();
  await window._stLoadStoreInfo();
  window._invOpen && window._invOpen(window._stRep, window._stStoreInfo, 'report');
};
window._stRepCsv = function(){
  window._stRepRender();
  const r = window._stRep, k = r.k, q = function(v){ v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['النوع','الرقم','المرجع','التاريخ','العضو','رقم العضوية','المحافظة','طريقة الدفع/الرد','المبيعات بسعر القائمة','الخصم','صافي قيمة الأصناف','الشحن (ليس إيراداً)','الإجمالي المحصّل/المردود','التكلفة','مجمل الربح'];
  const tot = ['الإجمالي','','','','','','','', k.list, k.disc, k.netSales, k.shipNet, k.cashNet, k.cogs, k.gross];
  const csv = '﻿' + [head].concat(r.rows, [tot]).map(function(row){ return row.map(q).join(','); }).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const d = new Date(r.from || Date.now()); a.download = 'store-report-' + (r.from ? d.toLocaleDateString('en-CA') : 'all') + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
window._stItemFlt = window._stItemFlt || 'all';
window._stSetItemFlt = function(f){ window._stItemFlt = f; window._stShowTab('items'); window._stRenderItems(); };

window.loadStorePage = async function(){
  const f = await window._getFeatures();
  const ss = document.getElementById('st-sys-state');
  if (ss) ss.innerHTML = f.store ? '<span style="color:#2ecc71">● المتجر ظاهر للأعضاء</span>' : '<span style="color:#e5a54b">● المتجر مخفي عن الأعضاء' + (window._currentRole === 'admin' ? ' — يمكنك تجهيز المنتجات الآن ثم تفعيله من «⚙️ الإعدادات» هنا' : '') + '</span>';
  const tg = document.getElementById('st-toggle'); if (tg) tg.checked = !!f.store;
  const tgo = document.getElementById('st-open'); if (tgo) tgo.checked = f.storeOpen !== false;
  const so = document.getElementById('st-open-state');
  if (so) so.innerHTML = !f.store ? '<span style="color:#aaa">● المتجر مخفي — الأعضاء لا يرونه، ورسالة «قيد الإعداد» ظاهرة في القواعد</span>'
    : (f.storeOpen !== false ? '<span style="color:#2ecc71">● المتجر يعمل: ظاهر ويستقبل الطلبات</span>' : '<span style="color:#e5a54b">● المتجر ظاهر للتصفح فقط — استقبال الطلبات متوقف</span>');
  document.querySelectorAll('#page-store .admin-only').forEach(function(el){ el.classList.toggle('role-hidden', window._currentRole !== 'admin'); });
  await Promise.all([window._stLoadOrders(), window._currentRole === 'admin' ? window._stLoadItems() : Promise.resolve(), window._stLoadStoreInfo()]);
  try { window._stFillStoreInfo(); } catch(_fi) {}
  window._stShowTab(window._stTab);
};
window._stShowTab = function(tab){
  if (tab !== 'orders' && window._currentRole !== 'admin') tab = 'orders';
  window._stTab = tab;
  if (tab === 'reports') setTimeout(function(){ try { window._stRepRender(); } catch(_r) {} }, 0);
  ['orders','items','reports','settings'].forEach(function(t){
    const p = document.getElementById('st-pane-' + t), b = document.getElementById('st-tab-' + t);
    if (p) p.style.display = t === tab ? 'block' : 'none';
    if (b) b.classList.toggle('active', t === tab);
  });
};
// r26: مفتاح «استقبال الطلبات» مستقل عن الإظهار — المتجر قد يكون ظاهراً للتصفح بدون طلبات
window._stSaveOpen = async function(){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const el = document.getElementById('st-open'), on = !!el.checked;
  if (!(await window._peConfirm(on ? 'فتح المتجر لاستقبال طلبات الأعضاء الآن؟' : 'إيقاف استقبال الطلبات؟ يبقى المتجر ظاهراً للتصفح فقط مع رسالة «قيد التجهيز».', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) { el.checked = !on; return; }
  try {
    await _fsPatch('app_config','features', { storeOpen: on, updatedAt: new Date() });
    const ft = document.getElementById('ft-storeOpen'); if (ft) ft.checked = on;
    await logActivity(on ? 'فتح استقبال طلبات المتجر' : 'إيقاف استقبال طلبات المتجر', 'features', '');
    showToast(on ? '✅ المتجر يستقبل الطلبات الآن' : '⏸️ تم إيقاف استقبال الطلبات — المتجر للتصفح فقط', 'success');
    window.loadStorePage();
  } catch(e) { el.checked = !on; showToast('خطأ: ' + e.message, 'error'); }
};
window._stSaveToggle = async function(){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const on = document.getElementById('st-toggle').checked;
  if (on && !(window._stItems || []).some(function(x){ return x.active; }) && !(await window._peConfirm('لا توجد منتجات مفعّلة بعد — تفعيل المتجر للأعضاء على أي حال؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) { document.getElementById('st-toggle').checked = false; return; }
  try {
    const f = await window._getFeatures();
    await _fsPatch('app_config','features', { store: on, updatedAt: new Date() });
    const ft = document.getElementById('ft-store'); if (ft) ft.checked = on;
    await logActivity(on ? 'تفعيل المتجر' : 'إخفاء المتجر', 'features', '');
    showToast(on ? '✅ المتجر ظاهر الآن للأعضاء' : '🙈 تم إخفاء المتجر', 'success');
    window.loadStorePage();
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
};

// ── الطلبات ──
window._stLoadOrders = async function(){
  const L = document.getElementById('st-orders-list'); if (L) L.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  try { window._stOrders = await _fsGetCollection('store_orders', true); }
  catch(e) { window._stOrders = []; if (L) L.innerHTML = '<div class="st-empty">تعذّر تحميل الطلبات — تأكد من نشر آخر قواعد Firestore (r17)</div>'; window._stBadge(); return; }
  // طلب ألغاه العضو بعد التأكيد: نعيد الكمية للمخزون مرة واحدة
  for (const o of window._stOrders) {
    if (o.status === 'cancelled' && o.cancelBy === 'member' && o.stockTaken) {
      try { await _stStock(o, +1, 'cancel'); await _fsPatch('store_orders', o.docId, { stockTaken: false }); o.stockTaken = false; } catch(_r) {}
    }
  }
  window._stBadge(); window._stRenderOrders();
};
window._stBadge = function(){
  const n = (window._stOrders || []).filter(function(o){ return o.status === 'new' || o.status === 'payment_sent' || o.status === 'return_requested' || o.status === 'return_received' || _stNeedsRefund(o); }).length;
  try { window._setNavBadge('store-badge', n); } catch(e) { const b = document.getElementById('store-badge'); if (b) { b.textContent = n; b.style.display = n ? 'inline-flex' : 'none'; } }
  const k = document.getElementById('st-kpis'); if (!k) return;
  const os = window._stOrders || [], c = function(s){ return os.filter(function(o){ return s.indexOf(o.status) >= 0; }).length; };
  const _n = new Date(), _m0 = new Date(_n.getFullYear(), _n.getMonth(), 1).getTime(), _m1 = new Date(_n.getFullYear(), _n.getMonth() + 1, 1).getTime();
  const sales = window._stRepCompute(_m0, _m1, '').k.netSales; // r20.1: صافي مبيعات الشهر — أصناف مُسلّمة بدون الشحن وبعد المرتجعات
  k.classList.toggle('st-k4', window._currentRole === 'admin');
  k.innerHTML = '<div class="sx-kpi k-warn" onclick="window._stSetFilter(\'todo\')"><b>' + (c(['new','payment_sent','return_requested','return_received']) + os.filter(_stNeedsRefund).length) + '</b><span>تحتاج إجراء</span></div>'
    + '<div class="sx-kpi k-gold" onclick="window._stSetFilter(\'active\')"><b>' + c(['awaiting_payment','confirmed','shipped']) + '</b><span>قيد التنفيذ</span></div>'
    + '<div class="sx-kpi k-ok" onclick="window._stShowTab(\'' + (window._currentRole === 'admin' ? 'reports' : 'orders') + '\')"><b>' + _stMoney(sales) + '</b><span>صافي مبيعات الشهر</span></div>'
    + (window._currentRole === 'admin' ? (function(){ const lw = (window._stItems || []).filter(function(i){ return _stStockState(i) !== 'ok'; }).length; return '<div class="sx-kpi ' + (lw ? 'k-warn' : '') + '" onclick="window._stSetItemFlt(\'low\')"><b>' + lw + '</b><span>مخزون منخفض / نافد</span></div>'; })() : '');
};
window._stSetFilter = function(f){ window._stFilter = f; window._stShowTab('orders'); window._stRenderOrders(); };
window._stRenderOrders = function(){
  const L = document.getElementById('st-orders-list'); if (!L) return;
  const flt = window._stFilter;
  document.querySelectorAll('#st-ord-flt button').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-f') === flt); });
  const sets = { all:Object.keys(_ST_ST), todo:['new','payment_sent','return_requested','return_received'], active:['new','payment_sent','awaiting_payment','confirmed','shipped'], returns:['return_requested','return_approved','return_received','returned','return_rejected','refused'], done:['delivered','returned','return_rejected'], cancelled:['cancelled','refused'] };
  // r18: البحث برقم مرجعي (ORD/INV/الكود) أو موبايل/رقم عضوية/اسم العضو — يتجاوز الفلتر
  const _q = window._fDig(String((document.getElementById('st-q') || {}).value || '')).trim().toUpperCase().replace(/^#/, '');
  const _qd = _q.replace(/\D/g, '');
  const _match = function(o){
    if (!_q) return true;
    const hay = [o.ordNo, o.inv && o.inv.no, o.rma && o.rma.no, o.cn && o.cn.no, _stShort(o.docId), o.pid, o.name].map(function(x){ return String(x || '').toUpperCase(); });
    if (hay.some(function(h){ return h && h.indexOf(_q) >= 0; })) return true;
    return _qd.length >= 4 && String(o.phone || '').replace(/\D/g, '').indexOf(_qd) >= 0;
  };
  const list = (window._stOrders || []).filter(function(o){ return _q ? _match(o) : ((sets[flt] || sets.active).indexOf(o.status) >= 0 || (flt === 'todo' && _stNeedsRefund(o))); })
    .sort(function(a, b){ return _stMs(b.createdAt) - _stMs(a.createdAt); });
  const selMode = !!window._stSel;
  const finals = ['delivered','returned','cancelled','refused','return_rejected'];
  const canDel = function(o){ return finals.indexOf(o.status) >= 0 && !_stNeedsRefund(o); };
  const selBtn = document.getElementById('st-sel-btn'); if (selBtn) { selBtn.textContent = selMode ? '✕ إلغاء التحديد' : '☑️ تحديد'; selBtn.classList.toggle('on', selMode); }
  const bar = document.getElementById('st-selbar');
  if (bar) {
    bar.style.display = selMode ? 'block' : 'none';
    if (selMode) {
      const dl = list.filter(canDel), n = Object.keys(window._stSel).length;
      bar.innerHTML = '<div class="st-selrow"><button class="btn btn-view" onclick="window._stSelAll()">' + (dl.length && dl.every(function(o){ return window._stSel[o.docId]; }) ? 'إلغاء تحديد الكل' : 'تحديد الكل (' + dl.length + ')') + '</button>'
        + '<button class="btn btn-reject" onclick="window._stDelSel()">🗑️ حذف نهائي (' + n + ')</button></div>'
        + '<div class="st-mute" style="margin:6px 2px 10px;line-height:1.7">يمكن حذف الطلبات المنتهية فقط (المُسلّمة، المُرجعة، الملغاة، المرفوضة) — وليس طلباً عليه مبلغ لم يُرد بعد. الحذف نهائي من قاعدة البيانات.</div>';
    }
  }
  const pb = document.getElementById('st-pickbar');
  if (pb) { const nc = (window._stOrders || []).filter(function(o){ return o.status === 'confirmed'; }).length; pb.innerHTML = nc && !selMode && !_q ? '<button class="btn btn-view st-pickall" onclick="window._stPick(\'\')">📋 أمر تجهيز مجمّع — ' + nc + ' طلب مؤكد بانتظار التجهيز</button>' : ''; }
  if (!list.length) { L.innerHTML = '<div class="st-empty">لا توجد طلبات هنا</div>'; return; }
  const priceNow = {}; (window._stItems || []).forEach(function(i){ priceNow[i.id] = Number(i.price) || 0; });
  L.innerHTML = list.map(function(o){
    const st = _ST_ST[o.status] || [o.status, '#ccc'];
    const items = (o.items || []).map(function(x){
      const diff = (priceNow[x.id] != null && priceNow[x.id] !== Number(x.price)) ? ' <span class="st-warn">السعر الحالي ' + _stMoney(priceNow[x.id]) + '</span>' : '';
      return esc(x.name) + ' × ' + (parseInt(x.qty) || 1) + ' — ' + _stMoney((Number(x.price) || 0) * (parseInt(x.qty) || 1)) + diff;
    }).join('<br>');
    const fin = Number(o.finalTotal) || 0;
    const wa = String(o.phone || '').replace(/\D/g, '');
    let acts = '';
    if (o.status === 'new') acts = '<button class="btn btn-approve" onclick="window._stConfirm(\'' + jsq(o.docId) + '\')">✅ تأكيد الطلب</button><button class="btn btn-reject" onclick="window._stCancel(\'' + jsq(o.docId) + '\')">❌ إلغاء</button>';
    else if (o.status === 'awaiting_payment') acts = '<button class="btn btn-approve" onclick="window._stSetStatus(\'' + jsq(o.docId) + '\',\'confirmed\')">✅ تم استلام الدفع</button><button class="btn btn-reject" onclick="window._stCancel(\'' + jsq(o.docId) + '\')">❌ إلغاء</button>';
    else if (o.status === 'payment_sent') acts = '<button class="btn btn-approve" onclick="window._stSetStatus(\'' + jsq(o.docId) + '\',\'confirmed\')">✅ الدفع وصل</button><button class="btn btn-view" onclick="window._stPayMissing(\'' + jsq(o.docId) + '\')">↩️ لم يصل</button><button class="btn btn-reject" onclick="window._stCancel(\'' + jsq(o.docId) + '\')">❌ إلغاء</button>';
    else if (o.status === 'confirmed') acts = '<button class="btn btn-view" onclick="window._stPick(\'' + jsq(o.docId) + '\')">📋 أمر تجهيز</button><button class="btn btn-approve" onclick="window._stShipOpen(\'' + jsq(o.docId) + '\')">🚚 تسليم للمندوب + بيان السعر</button><button class="btn btn-reject" onclick="window._stCancel(\'' + jsq(o.docId) + '\')">❌ إلغاء</button>';
    else if (o.status === 'shipped') acts = '<button class="btn btn-approve" onclick="window._stSetStatus(\'' + jsq(o.docId) + '\',\'delivered\')">📦 تم التسليم</button><button class="btn btn-view" onclick="window._stRefused(\'' + jsq(o.docId) + '\')">↩️ رُفض عند الاستلام</button>';
    else if (o.status === 'return_requested') acts = '<button class="btn btn-approve" onclick="window._stReturnDecide(\'' + jsq(o.docId) + '\',true)">✅ قبول الإرجاع</button><button class="btn btn-reject" onclick="window._stReturnDecide(\'' + jsq(o.docId) + '\',false)">⛔ رفض</button>';
    else if (o.status === 'return_approved') acts = '<button class="btn btn-approve" onclick="window._stReturnReceived(\'' + jsq(o.docId) + '\')">📦 استلمت المنتج — بدء الفحص</button>';
    else if (o.status === 'return_received') {
      const J = jsq(o.docId), rc = window._retCalc(o);
      if (!o.insp) acts = '<button class="btn btn-approve" onclick="window._stInspOpen(\'' + J + '\')">🔍 تقرير المعاينة</button>';
      else {
        if (rc.rej && !o.insp.contactedAt) acts = '<button class="btn btn-approve" onclick="window._stInspWa(\'' + J + '\')">💬 إبلاغ العضو بسبب الرفض</button><button class="btn btn-view" onclick="window._stInspContacted(\'' + J + '\')">✔️ تم التواصل</button>';
        else if (rc.acc) acts = '<button class="btn btn-approve" onclick="window._stCnOpen(\'' + J + '\')">💸 رد ' + _stMoney(rc.total) + ' + إشعار دائن</button>';
        else acts = '<button class="btn btn-reject" onclick="window._stReturnBack(\'' + J + '\')">📦 إغلاق — إعادة المنتج للعضو على حسابه</button>';
        acts += '<button class="btn btn-view" onclick="window._stInspOpen(\'' + J + '\')">✏️ تعديل المعاينة</button>';
      }
    }
    if (o.rma && o.rma.no) acts += '<button class="btn btn-view" onclick="window._stDoc(\'' + jsq(o.docId) + '\',\'rma\')">📦 إذن الإرجاع</button>';
    if (o.insp) acts += '<button class="btn btn-view" onclick="window._stDoc(\'' + jsq(o.docId) + '\',\'insp\')">🔍 تقرير المعاينة</button>';
    if (o.cn && o.cn.no) acts += '<button class="btn btn-view" onclick="window._stDoc(\'' + jsq(o.docId) + '\',\'cn\')">💸 إشعار الدائن</button>';
    if (o.inv && o.inv.no) acts += '<button class="btn btn-view" onclick="window._stInv(\'' + jsq(o.docId) + '\')">🧾 بيان السعر</button>';
    if (_stNeedsRefund(o)) acts += '<button class="btn btn-approve" onclick="window._stMarkRefunded(\'' + jsq(o.docId) + '\')">💸 تم رد ' + _stMoney(Number(o.finalTotal) || Number(o.total) || 0) + '</button>';
    if (wa) acts += '<button class="btn btn-view" onclick="window.open(\'https://wa.me/2' + jsq(wa.replace(/^2/, '')) + '\',\'_blank\')">💬 واتساب</button>';
    const chk = selMode ? (canDel(o) ? '<input type="checkbox" class="st-chk"' + (window._stSel[o.docId] ? ' checked' : '') + ' onclick="window._stSelOne(\'' + jsq(o.docId) + '\',this.checked)">' : '<span class="st-chk-off">🔒</span>') : '';
    if (selMode) acts = '';
    return '<div class="st-ord' + (selMode && window._stSel[o.docId] ? ' sel' : '') + '"><div class="st-ord-top">' + chk + '<b dir="ltr">#' + esc(_stShort(o.docId)) + '</b><span style="color:' + st[1] + '">' + st[0] + '</span></div>'
      + ((o.ordNo || (o.inv && o.inv.no)) ? '<div class="st-refs">' + (o.ordNo ? '<span>📋 ' + esc(o.ordNo) + '</span>' : '') + (o.inv && o.inv.no ? '<span>🧾 ' + esc(o.inv.no) + '</span>' : '') + (o.rma && o.rma.no ? '<span>📦 ' + esc(o.rma.no) + '</span>' : '') + (o.cn && o.cn.no ? '<span>💸 ' + esc(o.cn.no) + '</span>' : '') + '</div>' : '')
      + (o.ship && o.ship.company ? '<div class="st-line">🚚 ' + esc(o.ship.company) + (o.ship.waybill ? ' · شحنة <b dir="ltr">' + esc(o.ship.waybill) + '</b>' : '') + (o.ship.courier ? ' · ' + esc(o.ship.courier) : '') + (o.ship.courierPhone ? ' <span dir="ltr">' + esc(o.ship.courierPhone) + '</span>' : '') + '</div>' : '')
      + '<div class="st-line">👤 ' + esc(o.name || '') + ' <b class="st-pid">' + esc(o.pid || '') + '</b> · 📞 <span dir="ltr">' + esc(o.phone || '') + '</span></div>'
      + '<div class="st-line">📍 ' + esc(o.gov || '') + ' — ' + esc(o.address || '') + '</div>'
      + '<div class="st-items">' + items + '</div>'
      + '<div class="st-line">الإجمالي: <b>' + _stMoney(o.total) + '</b>' + (fin ? ' · النهائي مع الشحن: <b>' + _stMoney(fin) + '</b>' : '') + ' · ' + esc(_ST_PAY[o.payMethod] || '') + (o.payRef ? ' · مرجع الدفع: <b dir="ltr">' + esc(o.payRef) + '</b>' : '') + '</div>'
      + (o.notes ? '<div class="st-line st-mute">📝 ' + esc(o.notes) + '</div>' : '')
      + (o.returnReason ? _stRetInfo(o) : '')
      + (o.returnReason ? '<div class="st-line">↩️ سبب الإرجاع: <b>' + esc(_ST_RET_REASONS[o.returnReason] || o.returnReason) + '</b>' + (o.returnNote ? ' — ' + esc(o.returnNote) : '') + (o.refundAmount != null ? ' · المبلغ المسترد: <b>' + _stMoney(o.refundAmount) + '</b>' : '') + '</div>' : '')
      + (o.returnDecisionNote ? '<div class="st-line st-mute">قرار الإرجاع: ' + esc(o.returnDecisionNote) + '</div>' : '')
      + (o.deliveredAt ? '<div class="st-line st-mute">📦 سُلّم ' + esc(new Date(_stMs(o.deliveredAt)).toLocaleDateString('ar-EG')) + ' — الإرجاع متاح حتى ' + esc(new Date(_stMs(o.deliveredAt) + _ST_RET_DAYS * 86400000).toLocaleDateString('ar-EG')) + '</div>' : '')
      + (_stNeedsRefund(o) ? '<div class="st-line" style="color:#F5C26B">💸 مطلوب رد المبلغ المحوَّل للعضو</div>' : (o.refunded ? '<div class="st-line st-mute">💸 تم رد المبلغ</div>' : ''))
      + (o.cancelReason ? '<div class="st-line st-mute">سبب الإلغاء: ' + esc(o.cancelReason) + (o.cancelBy === 'member' ? ' (من العضو)' : '') + '</div>' : (o.status === 'cancelled' && o.cancelBy === 'member' ? '<div class="st-line st-mute">ألغاه العضو</div>' : ''))
      + '<div class="st-line st-mute">🕒 ' + esc(_stMs(o.createdAt) ? new Date(_stMs(o.createdAt)).toLocaleString('ar-EG') : '') + '</div>'
      + (acts ? '<div class="st-acts">' + acts + '</div>' : '')
      + '</div>';
  }).join('');
};
// r17.3: تحديد وحذف نهائي للطلبات المنتهية (أدمن فقط)
window._stSel = null;
window._stSelMode = function(){
  if (window._currentRole !== 'admin') { showToast('⛔ الحذف للأدمن فقط','error'); return; }
  window._stSel = window._stSel ? null : {}; window._stRenderOrders();
};
window._stSelOne = function(id, on){ if (!window._stSel) return; if (on) window._stSel[id] = 1; else delete window._stSel[id]; window._stRenderOrders(); };
window._stSelAll = function(){
  const finals = ['delivered','returned','cancelled','refused','return_rejected'];
  const sets = { all:null, todo:['new','payment_sent','return_requested','return_received'], active:['new','payment_sent','awaiting_payment','confirmed','shipped'], returns:['return_requested','return_approved','return_received','returned','return_rejected','refused'], done:['delivered','returned','return_rejected'], cancelled:['cancelled','refused'] };
  const s = sets[window._stFilter];
  const dl = (window._stOrders || []).filter(function(o){ return (!s || s.indexOf(o.status) >= 0) && finals.indexOf(o.status) >= 0 && !_stNeedsRefund(o); });
  const allOn = dl.length && dl.every(function(o){ return window._stSel[o.docId]; });
  window._stSel = {}; if (!allOn) dl.forEach(function(o){ window._stSel[o.docId] = 1; });
  window._stRenderOrders();
};
window._stDelSel = async function(){
  const ids = Object.keys(window._stSel || {});
  if (!ids.length) { showToast('حدّد طلباً واحداً على الأقل','error'); return; }
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)','error'); return; }
  if (!(await window._peConfirm('حذف ' + ids.length + ' طلب نهائياً من قاعدة البيانات؟\nلا يمكن التراجع عن هذه العملية.', {tone:'danger',title:'تأكيد الحذف',ok:'حذف'}))) return;
  showLoading(true);
  let ok = 0;
  for (const id of ids) { try { await _fsDelete('store_orders', id); ok++; } catch(e) {} }
  window._stOrders = (window._stOrders || []).filter(function(o){ return !(window._stSel[o.docId] && ok); });
  try { await logActivity('حذف طلبات متجر', String(ok), ids.map(_stShort).join(',')); } catch(_l) {}
  window._stSel = null; showLoading(false);
  showToast(ok === ids.length ? '🗑️ تم حذف ' + ok + ' طلب' : '⚠️ حُذف ' + ok + ' من ' + ids.length, ok === ids.length ? 'success' : 'error');
  await window._stLoadOrders();
};
async function _stNotify(o, title, body){
  try { await _fsCreate('notifications', { target: o.pid, title: title, body: body, type: 'store_order', read: false, createdAt: new Date() }); } catch(_n) {}
}
// المخزون: يُخصم عند تأكيد الطلب ويُعاد عند إلغاء طلب مؤكد
async function _stStock(o, sign, kind){
  kind = kind || (sign < 0 ? 'sale' : 'cancel');
  for (const x of (o.items || [])) {
    try {
      const cur = await _fsGetDocRaw('store_items', x.id); if (!cur) continue;
      const before = parseInt(cur.stock) || 0;
      const s = Math.max(0, before + sign * (parseInt(x.qty) || 0));
      await _fsPatch('store_items', x.id, { stock: s, updatedAt: new Date() });
      const li = (window._stItems || []).find(function(i){ return i.id === x.id; }); if (li) li.stock = s;
      // r20: سجل الحركة + تنبيه عند الوصول لحد المخزون
      await _stMove(x.id, x.name || cur.name, s - before, s, kind, o.ordNo || _stShort(o.docId || o.id));
      if (sign < 0) await _stLowAlert(Object.assign({}, cur, { name: cur.name || x.name }), before, s);
    } catch(e) {}
  }
}
window._stConfirm = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const shipS = (await window._pePrompt('تأكيد الطلب #' + _stShort(id) + '\nالإجمالي ' + _stMoney(o.total) + '\n\nاكتب مصاريف الشحن بالجنيه (0 إن لم توجد):', '0', {title:'أدخل الرقم',type:'text',ok:'حفظ'}));
  if (shipS === null) return;
  const ship = Math.max(0, parseInt(String(shipS).replace(/\D/g, '')) || 0);
  const note = (await window._pePrompt('ملاحظة للعضو (اختياري) — مثل موعد التوصيل المتوقع:', '', {title:'إدخال',multiline:true,ok:'حفظ'})) || '';
  const fin = (Number(o.total) || 0) + ship;
  const next = o.payMethod === 'cod' ? 'confirmed' : 'awaiting_payment';
  showLoading(true);
  try {
    // r18: رقم طلب مسلسل سنوي ORD-YYYY-000001 يُحجز عند التأكيد
    const ordNo = o.ordNo || await window._stSerial('ORD');
    await _fsPatch('store_orders', id, { status: next, ordNo: ordNo, shipFee: ship, finalTotal: fin, adminNote: String(note).slice(0, 200), stockTaken: true, updatedAt: new Date() });
    await _stStock(o, -1);
    Object.assign(o, { status: next, ordNo: ordNo, shipFee: ship, finalTotal: fin, adminNote: note, stockTaken: true });
    await _stNotify(o, '✅ تم تأكيد طلبك ' + ordNo, next === 'awaiting_payment'
      ? ('الإجمالي مع الشحن ' + _stMoney(fin) + ' — ادفع من «المتجر ← طلباتي» ثم اضغط «تم الدفع»')
      : ('الإجمالي مع الشحن ' + _stMoney(fin) + ' يُدفع عند الاستلام — جارٍ التجهيز'));
    try { await logActivity('تأكيد طلب متجر', _stShort(id), o.pid + ' ' + fin); } catch(_l) {}
    showToast('✅ تم تأكيد الطلب', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r18: الترقيم المسلسل السنوي — counters/{prefix}_{year} (القواعد: +1 فقط للأدمن/المساعد)
window._stSerial = async function(prefix){
  const y = new Date().getFullYear(), key = prefix.toLowerCase() + '_' + y;
  for (let i = 0; i < 4; i++) {
    try { const n = await _bumpCounter(key); return prefix + '-' + y + '-' + String(n).padStart(6, '0'); }
    catch(e) { if (i === 3) throw new Error('تعذّر حجز رقم مسلسل — أعد المحاولة'); await new Promise(function(r){ setTimeout(r, 300 + Math.random() * 500); }); }
  }
};
window._stLoadStoreInfo = async function(){
  try { window._stStoreInfo = (await _fsGetDocRaw('app_config','store')) || {}; } catch(e) { window._stStoreInfo = window._stStoreInfo || {}; }
  return window._stStoreInfo;
};
window._stCouriers = function(){ return String((window._stStoreInfo || {}).couriers || '').split(/\n|،|,/).map(function(s){ return s.trim(); }).filter(Boolean); };
// تسليم للمندوب: بيانات الشحن ← بيان سعر مسلسل INV-YYYY-000001 ← إشعار العضو بنسخته
window._stShipOpen = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  await window._stLoadStoreInfo();
  const cs = window._stCouriers();
  document.getElementById('st-sh-id').value = id;
  document.getElementById('st-sh-title').textContent = '🚚 تسليم الطلب ' + (o.ordNo || ('#' + _stShort(id))) + ' للمندوب';
  document.getElementById('st-sh-co').innerHTML = cs.map(function(c){ return '<option>' + esc(c) + '</option>'; }).join('') + '<option value="__other">أخرى…</option>';
  document.getElementById('st-sh-other').style.display = cs.length ? 'none' : 'block';
  if (!cs.length) document.getElementById('st-sh-co').value = '__other';
  ['st-sh-other','st-sh-bill','st-sh-cname','st-sh-cphone'].forEach(function(f){ document.getElementById(f).value = ''; });
  const d = new Date(Date.now() + 3 * 86400000); document.getElementById('st-sh-eta').value = d.toISOString().slice(0, 10);
  document.getElementById('st-ship-modal').classList.add('active');
};
window._stShipCo = function(sel){ document.getElementById('st-sh-other').style.display = sel.value === '__other' ? 'block' : 'none'; };
window._stShipSave = async function(){
  const id = document.getElementById('st-sh-id').value;
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const sel = document.getElementById('st-sh-co').value;
  const company = (sel === '__other' ? document.getElementById('st-sh-other').value : sel).trim().slice(0, 60);
  const cphone = document.getElementById('st-sh-cphone').value.replace(/\D/g, '');
  if (!company) { showToast('اختر أو اكتب شركة الشحن','error'); return; }
  if (cphone && !/^01[0-9]{9}$/.test(cphone)) { showToast('رقم المندوب يجب أن يكون 11 رقماً ويبدأ بـ 01','error'); return; }
  const etaV = document.getElementById('st-sh-eta').value;
  const ship = { company: company, waybill: document.getElementById('st-sh-bill').value.trim().slice(0, 40), courier: document.getElementById('st-sh-cname').value.trim().slice(0, 60), courierPhone: cphone, eta: etaV ? new Date(etaV + 'T12:00:00') : null, at: new Date() };
  showLoading(true);
  try {
    const inv = (o.inv && o.inv.no) ? o.inv : { no: await window._stSerial('INV'), at: new Date() };
    const ordNo = o.ordNo || await window._stSerial('ORD');
    await _fsPatch('store_orders', id, { status: 'shipped', ship: ship, inv: inv, ordNo: ordNo, updatedAt: new Date() });
    Object.assign(o, { status: 'shipped', ship: ship, inv: inv, ordNo: ordNo });
    await _stNotify(o, '🚚 تم تسليم طلبك ' + ordNo + ' لشركة الشحن', 'بيان السعر رقم ' + inv.no + ' — ' + company + (ship.waybill ? ' · شحنة ' + ship.waybill : '') + ' · افتح «المتجر ← طلباتي» لحفظ نسختك من البيان');
    try { await logActivity('تسليم طلب متجر للمندوب', ordNo, inv.no + ' ' + company); } catch(_l) {}
    closeModal('st-ship-modal');
    showToast('✅ صدر بيان السعر ' + inv.no, 'success');
    showLoading(false); window._stBadge(); window._stRenderOrders();
    window._invOpen && window._invOpen(Object.assign({ id: id }, o), window._stStoreInfo);
    return;
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r19: ملخص المرتجع في بطاقة الطلب — الأصناف المرتجعة (جزئي) + نتيجة المعاينة
function _stRetInfo(o){
  const c = window._retCalc ? window._retCalc(o) : null; if (!c) return '';
  const partial = c.lines.length < (o.items || []).length || c.lines.some(function(l){ return l.qty < l.ordered; });
  let h = '<div class="st-line">📦 الأصناف المرتجعة' + (partial ? ' <b style="color:#F5C26B">(إرجاع جزئي)</b>' : '') + ': ' + c.lines.map(function(l){ return esc(l.name) + ' × ' + l.qty; }).join('، ') + '</div>';
  if (o.insp) h += '<div class="st-line">🔍 المعاينة: ✅ مقبول <b>' + c.acc + '</b> · ⛔ مرفوض <b>' + c.rej + '</b> · المستحق <b>' + _stMoney(c.total) + '</b>' + (c.rej ? (o.insp.contactedAt ? ' · <span style="color:#2ecc71">تم التواصل مع العضو</span>' : ' · <span style="color:#F5C26B">يلزم التواصل مع العضو</span>') : '') + '</div>';
  return h;
}
window._stDoc = async function(id, kind){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  await window._stLoadStoreInfo();
  window._invOpen && window._invOpen(Object.assign({ id: id }, o), window._stStoreInfo, kind);
};
window._stInv = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  await window._stLoadStoreInfo();
  window._invOpen && window._invOpen(Object.assign({ id: id }, o), window._stStoreInfo);
};
window._stSaveStoreInfo = async function(){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const g = function(i){ return String(document.getElementById(i).value || '').trim(); };
  const d = { name: g('st-si-name').slice(0, 80), phone: g('st-si-phone').slice(0, 40), address: g('st-si-addr').slice(0, 200), cr: g('st-si-cr').slice(0, 40), tax: g('st-si-tax').slice(0, 40), note: g('st-si-note').slice(0, 300), couriers: g('st-si-couriers').slice(0, 600), lowStock: Math.max(0, parseInt(g('st-si-low')) || 0) || (g('st-si-low') === '0' ? 0 : 2), updatedAt: new Date() };
  try { await _fsSet('app_config','store', d); window._stStoreInfo = d; await logActivity('تعديل بيانات المتجر', 'store', d.name); showToast('✅ تم حفظ بيانات المتجر','success'); }
  catch(e) { showToast('خطأ: ' + e.message,'error'); }
};
window._stFillStoreInfo = function(){
  const s = window._stStoreInfo || {};
  [['st-si-name','name'],['st-si-phone','phone'],['st-si-addr','address'],['st-si-cr','cr'],['st-si-tax','tax'],['st-si-note','note'],['st-si-couriers','couriers']].forEach(function(p){ const el = document.getElementById(p[0]); if (el) el.value = s[p[1]] || ''; });
  const lw = document.getElementById('st-si-low'); if (lw) lw.value = s.lowStock != null ? s.lowStock : 2;
  window._courRender();
};
window._stSetStatus = async function(id, st){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const lbl = { confirmed:'تأكيد استلام الدفع', shipped:'تسجيل الشحن', delivered:'تسجيل التسليم' }[st] || st;
  if (!(await window._peConfirm(lbl + ' للطلب #' + _stShort(id) + '؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const _upd = { status: st, updatedAt: new Date() };
    if (st === 'delivered') _upd.deliveredAt = new Date();
    await _fsPatch('store_orders', id, _upd);
    Object.assign(o, _upd);
    const msg = { confirmed:['✅ تم استلام الدفع', 'طلبك #' + _stShort(id) + ' مؤكد وجارٍ تجهيزه'], shipped:['🚚 تم شحن طلبك', 'طلبك #' + _stShort(id) + ' في الطريق إليك'], delivered:['📦 تم تسليم طلبك', 'شكراً لتسوقك من متجر Proton Egypt — يمكنك طلب الإرجاع خلال ' + _ST_RET_DAYS + ' يوماً بحالته الأصلية'] }[st];
    if (msg) await _stNotify(o, msg[0], msg[1]);
    try { await logActivity('تحديث طلب متجر', _stShort(id), st); } catch(_l) {}
    showToast('✅ تم التحديث', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r17.1: رفض الاستلام أمام المندوب = إرجاع مجاني (يعود المخزون، ويُرد المحوَّل كاملاً)
window._stRefused = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const r = (await window._pePrompt('تسجيل رفض العضو للطلب #' + _stShort(id) + ' عند الاستلام (إرجاع مجاني).\nاكتب ملاحظة (اختياري):', '', {title:'إدخال',multiline:true,ok:'حفظ'}));
  if (r === null) return;
  showLoading(true);
  try {
    await _fsPatch('store_orders', id, { status: 'refused', returnDecisionNote: String(r).slice(0, 200), stockTaken: false, updatedAt: new Date() });
    if (o.stockTaken) await _stStock(o, +1, 'refused');
    Object.assign(o, { status: 'refused', returnDecisionNote: r, stockTaken: false });
    await _stNotify(o, '↩️ تم تسجيل رفض الاستلام', 'أُرجع طلبك #' + _stShort(id) + ' بدون أي رسوم' + (_stPaid(o) ? ' — وسيُرد المبلغ المحوَّل كاملاً' : ''));
    try { await logActivity('رفض استلام طلب متجر', _stShort(id), r); } catch(_l) {}
    showToast('تم التسجيل', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
window._stReturnDecide = async function(id, ok){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  let upd;
  if (ok) {
    // r19: قبول مبدئي ← إذن إرجاع مسلسل RMA-YYYY-000001 بالأصناف المطلوب إرجاعها والمبلغ المتوقع
    const c = window._retCalc(o);
    const lines = c.lines.map(function(l){ return '• ' + l.name + ' × ' + l.qty + (l.qty < l.ordered ? ' (من ' + l.ordered + ')' : ''); }).join('\n');
    const note = (await window._pePrompt('قبول الإرجاع وإصدار إذن إرجاع للطلب ' + (o.ordNo || '#' + _stShort(id)) + '\n\n' + lines
      + '\n\nالسبب: ' + (_ST_RET_REASONS[o.returnReason] || '') + '\nالمبلغ المتوقع: ' + _stMoney(c.total) + (c.shipFee ? (c.ship ? ' (شامل رد الشحن)' : ' (' + (c.shipWhy === 'partial' ? 'إرجاع جزئي — ' : '') + 'بدون رسوم الشحن ' + c.shipFee + ')') : '')
      + '\nالمبلغ النهائي يُحدَّد بعد المعاينة.\n\nتعليمات للعضو لتسليم المنتج (اختياري):', 'سيتواصل معك المندوب لاستلام المنتج بحالته الأصلية', {title:'أدخل الرقم',type:'text',ok:'حفظ'}));
    if (note === null) return;
    showLoading(true);
    let rmaNo;
    try { rmaNo = (o.rma && o.rma.no) || await window._stSerial('RMA'); } catch(e) { showLoading(false); showToast('خطأ: ' + e.message, 'error'); return; }
    upd = { status: 'return_approved', refundAmount: c.total, rma: { no: rmaNo, at: new Date(), note: String(note).slice(0, 200) }, returnDecisionNote: String(note).slice(0, 200), updatedAt: new Date() };
  } else {
    const r = (await window._pePrompt('رفض طلب الإرجاع — اكتب السبب (يظهر للعضو):', 'المنتج ليس بحالته الأصلية', {title:'إدخال',multiline:true,ok:'حفظ'}));
    if (r === null) return;
    upd = { status: 'return_rejected', returnDecisionNote: String(r).slice(0, 200), updatedAt: new Date() };
    showLoading(true);
  }
  try {
    await _fsPatch('store_orders', id, upd); Object.assign(o, upd);
    await _stNotify(o, ok ? '✅ تم قبول طلب الإرجاع — إذن ' + upd.rma.no : '⛔ تم رفض طلب الإرجاع', ok ? ('سلّم المنتج للمندوب مع نسخة من إذن الإرجاع (افتحه من «المتجر ← طلباتي») — ' + upd.returnDecisionNote + ' — المبلغ المتوقع ' + _stMoney(upd.refundAmount) + ' بعد المعاينة') : upd.returnDecisionNote);
    try { await logActivity(ok ? 'قبول إرجاع متجر' : 'رفض إرجاع متجر', ok ? upd.rma.no : _stShort(id), upd.returnDecisionNote); } catch(_l) {}
    showToast(ok ? '✅ صدر إذن الإرجاع ' + upd.rma.no : '✅ تم الحفظ', 'success');
    showLoading(false); window._stBadge(); window._stRenderOrders();
    if (ok) window._stDoc(id, 'rma');
    return;
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r17.2: استلام المرتجع من المندوب ← فترة فحص ومراجعة (يراها العضو) ← تقرير المعاينة
window._stReturnReceived = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  if (!(await window._peConfirm('تسجيل استلام المنتج المرتجع للطلب ' + (o.ordNo || '#' + _stShort(id)) + ' وبدء معاينته؟\nسيظهر للعضو أن المنتج «قيد الفحص والمراجعة».', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const upd = { status: 'return_received', returnReceivedAt: new Date(), updatedAt: new Date() };
    await _fsPatch('store_orders', id, upd); Object.assign(o, upd);
    await _stNotify(o, '🔍 استلمنا المنتج المرتجع', 'طلبك ' + (o.ordNo || '#' + _stShort(id)) + ' قيد المعاينة والمراجعة — ستصلك نتيجة المعاينة ثم رد المبلغ');
    try { await logActivity('استلام مرتجع متجر', (o.rma && o.rma.no) || _stShort(id), ''); } catch(_l) {}
    showToast('✅ تم — المنتج الآن قيد المعاينة', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r19: تقرير المعاينة — حالة كل صنف + الكمية المقبولة ← حساب المبلغ تلقائياً
window._stInspOpen = function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const C = window._RET_COND, c = window._retCalc(o), prev = {};
  ((o.insp && o.insp.items) || []).forEach(function(r){ prev[r.id] = r; });
  document.getElementById('st-in-id').value = id;
  document.getElementById('st-in-title').textContent = '🔍 تقرير معاينة ' + ((o.rma && o.rma.no) || (o.ordNo || '#' + _stShort(id)));
  document.getElementById('st-in-reason').innerHTML = 'سبب العضو: <b>' + esc(_ST_RET_REASONS[o.returnReason] || '—') + '</b>' + (o.returnNote ? ' — ' + esc(o.returnNote) : '');
  document.getElementById('st-in-rows').innerHTML = c.lines.map(function(l, i){
    const p = prev[l.id] || {};
    return '<div class="st-in-row" data-id="' + esc(String(l.id)) + '" data-q="' + l.qty + '" data-p="' + l.price + '">'
      + '<div class="st-in-nm"><b>' + esc(l.name) + '</b> <span class="st-mute">× ' + l.qty + ' · ' + _stMoney(l.price) + '</span></div>'
      + '<select class="pl-pay st-in-c" onchange="window._stInspCond(this)"><option value="">— اختر حالة الصنف —</option>'
      + Object.keys(C).map(function(k){ return '<option value="' + k + '"' + (p.cond === k ? ' selected' : '') + '>' + (C[k][1] ? '✅ ' : '⛔ ') + C[k][0] + '</option>'; }).join('') + '</select>'
      + '<div class="plc-row"><div><label>الكمية المقبولة</label><input class="pl-pay st-in-a" type="number" min="0" max="' + l.qty + '" inputmode="numeric" value="' + (p.cond ? (parseInt(p.acc) || 0) : '') + '"' + (p.cond && !(C[p.cond] || [])[1] ? ' disabled' : '') + ' oninput="window._stInspCalc()"></div>'
      + '<div><label>ملاحظة</label><input class="pl-pay st-in-n" maxlength="120" value="' + esc(p.note || '') + '" placeholder="اختياري"></div></div></div>';
  }).join('');
  document.getElementById('st-in-note').value = (o.insp && o.insp.note) || '';
  window._stInspCalc();
  document.getElementById('st-insp-modal').classList.add('active');
};
window._stInspCond = function(sel){
  const row = sel.closest('.st-in-row'), a = row.querySelector('.st-in-a'), C = window._RET_COND[sel.value];
  if (!C) { a.value = ''; a.disabled = false; }
  else if (C[1]) { a.disabled = false; a.value = row.getAttribute('data-q'); }
  else { a.value = 0; a.disabled = true; }
  window._stInspCalc();
};
window._stInspRead = function(){
  return Array.from(document.querySelectorAll('#st-in-rows .st-in-row')).map(function(r){
    const q = parseInt(r.getAttribute('data-q')) || 1, cond = r.querySelector('.st-in-c').value, C = window._RET_COND[cond];
    return { id: r.getAttribute('data-id'), cond: cond, acc: C && C[1] ? Math.min(q, Math.max(0, parseInt(r.querySelector('.st-in-a').value) || 0)) : 0, note: r.querySelector('.st-in-n').value.trim().slice(0, 120) };
  });
};
window._stInspCalc = function(){
  const id = document.getElementById('st-in-id').value;
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const its = window._stInspRead();
  // معرّفات المنتجات في الطلب قد تكون أرقاماً أو نصوصاً — نطابقها كنص
  const lines = window._retLines(o), idMap = {}; lines.forEach(function(l){ idMap[String(l.id)] = l.id; });
  const c = window._retCalc(Object.assign({}, o, { insp: { items: its.map(function(r){ return Object.assign({}, r, { id: idMap[r.id] }); }) } }));
  const miss = its.filter(function(r){ return !r.cond; }).length;
  document.getElementById('st-in-sum').innerHTML = (miss ? '<div style="color:#F5C26B">⚠️ حدّد حالة ' + miss + ' صنف</div>' : '')
    + '<div>✅ مقبول: <b>' + c.acc + '</b> · ⛔ مرفوض: <b>' + c.rej + '</b></div>'
    + '<div>قيمة الأصناف المقبولة: <b>' + _stMoney(c.items) + '</b></div>'
    + '<div>رد مصاريف الشحن: <b>' + _stMoney(c.ship) + '</b>' + (c.shipFee && !c.ship ? ' <span class="st-mute">(' + (c.shipWhy === 'partial' ? 'لا تُرد في الإرجاع الجزئي' : 'لا تُرد إلا مع عيب مصنعي أو عدم مطابقة') + ')</span>' : '') + '</div>'
    + '<div style="font-size:15px;margin-top:4px">💸 المستحق رده: <b style="color:#E2C472">' + _stMoney(c.total) + '</b></div>'
    + (c.rej ? '<div style="color:#e5a54b;margin-top:4px">الأصناف المرفوضة تُعاد للعضو على حسابه — ستتواصل معه أولاً لتوضيح السبب.</div>' : '');
  return c;
};
window._stInspSave = async function(){
  const id = document.getElementById('st-in-id').value;
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const lines = window._retLines(o), idMap = {}; lines.forEach(function(l){ idMap[String(l.id)] = l.id; });
  const its = window._stInspRead().map(function(r){ return Object.assign({}, r, { id: idMap[r.id] }); });
  if (its.some(function(r){ return !r.cond; })) { showToast('حدّد حالة كل صنف','error'); return; }
  const insp = { at: new Date(), items: its, note: document.getElementById('st-in-note').value.trim().slice(0, 400) };
  const c = window._retCalc(Object.assign({}, o, { insp: insp }));
  showLoading(true);
  try {
    await _fsPatch('store_orders', id, { insp: insp, refundAmount: c.total, updatedAt: new Date() });
    Object.assign(o, { insp: insp, refundAmount: c.total });
    const C = window._RET_COND, rejTxt = c.lines.filter(function(l){ return l.rej; }).map(function(l){ return l.name + ' × ' + l.rej + ' (' + (C[l.cond] || [''])[0] + ')'; }).join('، ');
    await _stNotify(o, c.rej ? (c.acc ? '🔍 نتيجة المعاينة: قبول جزئي' : '🔍 نتيجة المعاينة: لم يُقبل المرتجع') : '🔍 نتيجة المعاينة: تم قبول المرتجع',
      (c.acc ? 'المستحق رده ' + _stMoney(c.total) + '. ' : '') + (c.rej ? 'غير مقبول: ' + rejTxt + ' — سيُعاد إليك على حسابك وسنتواصل معك. ' : '') + 'التقرير في «المتجر ← طلباتي».');
    try { await logActivity('تقرير معاينة مرتجع', (o.rma && o.rma.no) || _stShort(id), 'مقبول ' + c.acc + ' مرفوض ' + c.rej + ' مستحق ' + c.total); } catch(_l) {}
    closeModal('st-insp-modal');
    showToast('✅ تم حفظ تقرير المعاينة', 'success');
    showLoading(false); window._stBadge(); window._stRenderOrders();
    window._stDoc(id, 'insp');
    return;
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// الأصناف المرفوضة: التواصل مع العضو وتوضيح السبب قبل إعادتها على حسابه
window._stInspWa = function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const c = window._retCalc(o), C = window._RET_COND, wa = window._waNum(o.phone);
  const rej = c.lines.filter(function(l){ return l.rej; }).map(function(l){ return '• ' + l.name + ' × ' + l.rej + ': ' + (C[l.cond] || [''])[0] + (l.note ? ' — ' + l.note : ''); }).join('\n');
  const msg = 'مرحباً ' + String(o.name || '').split(' ')[0] + '،\nبخصوص مرتجع الطلب ' + (o.ordNo || '') + ' (إذن الإرجاع ' + ((o.rma && o.rma.no) || '') + '):\nبعد معاينة المنتج تبيّن ما يلي:\n' + rej
    + '\n\nوفقاً لسياسة الإرجاع (القبول بحالة المنتج الأصلية فقط) سيُعاد إليك المنتج المرفوض على حسابك.'
    + (c.acc ? '\nوسيُرد لك مبلغ ' + c.total + ' ج.م عن الأصناف المقبولة.' : '') + '\nللاستفسار يسعدنا الرد عليك. — متجر Proton Egypt';
  if (!wa) { showToast('لا يوجد رقم موبايل صالح لهذا العضو','error'); return; }
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank');
};
window._stInspContacted = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o || !o.insp) return;
  if (!(await window._peConfirm('تأكيد أنك تواصلت مع العضو ' + (o.pid || '') + ' ووضّحت له سبب رفض الأصناف؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const insp = Object.assign({}, o.insp, { contactedAt: new Date() });
    await _fsPatch('store_orders', id, { insp: insp, updatedAt: new Date() }); o.insp = insp;
    try { await logActivity('تواصل مع عضو بشأن مرتجع مرفوض', (o.rma && o.rma.no) || _stShort(id), o.pid || ''); } catch(_l) {}
    showToast('✅ تم التسجيل', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// رفض كامل بعد المعاينة والتواصل ← إغلاق المرتجع وإعادة المنتج على حساب العضو
window._stReturnBack = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  if (!(await window._peConfirm('إغلاق المرتجع كمرفوض وإعادة المنتج للعضو على حسابه؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const upd = { status: 'return_rejected', returnDecisionNote: 'لم يُقبل المرتجع بعد المعاينة — يُعاد المنتج إليك على حسابك (راجع تقرير المعاينة)', returnBack: { at: new Date() }, updatedAt: new Date() };
    await _fsPatch('store_orders', id, upd); Object.assign(o, upd);
    await _stNotify(o, '📦 إعادة المنتج المرتجع إليك', 'لم يُقبل المرتجع بعد المعاينة — سيُعاد المنتج إليك على حسابك كما تم الاتفاق');
    try { await logActivity('إغلاق مرتجع مرفوض', (o.rma && o.rma.no) || _stShort(id), ''); } catch(_l) {}
    showToast('تم الإغلاق', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
// r19: رد المبلغ ← إشعار دائن مسلسل CN-YYYY-000001 + إعادة الأصناف السليمة/غير المطابقة للمخزون
window._stCnOpen = function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o || !o.insp) return;
  const c = window._retCalc(o);
  document.getElementById('st-cn-id').value = id;
  document.getElementById('st-cn-title').textContent = '💸 رد المبلغ — ' + ((o.rma && o.rma.no) || o.ordNo || '#' + _stShort(id));
  document.getElementById('st-cn-sum').innerHTML = '<div>قيمة الأصناف المقبولة: <b>' + _stMoney(c.items) + '</b></div><div>مصاريف الشحن المستردة: <b>' + _stMoney(c.ship) + '</b></div>'
    + '<div style="font-size:16px;margin-top:4px">الإجمالي: <b style="color:#E2C472">' + _stMoney(c.total) + '</b></div>'
    + '<div class="st-mute" style="margin-top:4px">يعود للمخزون: ' + (c.lines.filter(function(l){ return l.restock; }).map(function(l){ return esc(l.name) + ' × ' + l.restock; }).join('، ') || 'لا شيء (معيب أو مرفوض)') + '</div>';
  const m = document.getElementById('st-cn-method');
  m.innerHTML = Object.keys(window._RET_METHOD).map(function(k){ return '<option value="' + k + '">' + window._RET_METHOD[k] + '</option>'; }).join('');
  m.value = (o.payMethod === 'instapay' || o.payMethod === 'vodafone') ? o.payMethod : 'cash';
  document.getElementById('st-cn-ref').value = '';
  document.getElementById('st-cn-modal').classList.add('active');
};
window._stCnSave = async function(){
  const id = document.getElementById('st-cn-id').value;
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o || !o.insp) return;
  const method = document.getElementById('st-cn-method').value, ref = document.getElementById('st-cn-ref').value.trim().slice(0, 60);
  if (method !== 'cash' && ref.length < 3) { showToast('اكتب مرجع عملية التحويل','error'); return; }
  const c = window._retCalc(o);
  showLoading(true);
  try {
    const cn = (o.cn && o.cn.no) ? o.cn : { no: await window._stSerial('CN'), at: new Date(), amount: c.total, items: c.items, ship: c.ship, method: method, ref: ref };
    await _fsPatch('store_orders', id, { status: 'returned', refunded: true, refundAmount: cn.amount, cn: cn, retRestocked: true, updatedAt: new Date() });
    if (!o.retRestocked) {
      for (const l of c.lines) {
        if (!l.restock) continue;
        try {
          const cur = await _fsGetDocRaw('store_items', l.id); if (!cur) continue;
          const s = Math.max(0, (parseInt(cur.stock) || 0) + l.restock);
          await _fsPatch('store_items', l.id, { stock: s, updatedAt: new Date() });
          const li = (window._stItems || []).find(function(i){ return i.id === l.id; }); if (li) li.stock = s;
          await _stMove(l.id, l.name, l.restock, s, 'return', cn.no);
        } catch(_s) {}
      }
    }
    Object.assign(o, { status: 'returned', refunded: true, refundAmount: cn.amount, cn: cn, retRestocked: true });
    await _stNotify(o, '💸 تم رد المبلغ — إشعار دائن ' + cn.no, 'تم رد ' + _stMoney(cn.amount) + ' (' + (window._RET_METHOD[cn.method] || '') + ')' + (c.rej ? ' — الأصناف غير المقبولة تُعاد إليك على حسابك' : '') + ' · احفظ الإشعار من «المتجر ← طلباتي»');
    try { await logActivity('إشعار دائن متجر', cn.no, (o.rma && o.rma.no || '') + ' ' + cn.amount); } catch(_l) {}
    closeModal('st-cn-modal');
    showToast('✅ صدر إشعار الدائن ' + cn.no, 'success');
    showLoading(false); window._stBadge(); window._stRenderOrders();
    window._stDoc(id, 'cn');
    return;
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
window._stMarkRefunded = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  if (!(await window._peConfirm('تأكيد أنك رددت المبلغ المحوَّل للعضو ' + (o.pid || '') + '؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    await _fsPatch('store_orders', id, { refunded: true, updatedAt: new Date() }); o.refunded = true;
    await _stNotify(o, '💸 تم رد المبلغ', 'تم رد مبلغ طلبك #' + _stShort(id));
    showToast('✅ تم', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
window._stPayMissing = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const r = (await window._pePrompt('سيعود الطلب إلى «بانتظار الدفع». اكتب رسالة للعضو:', 'لم يصل التحويل — راجع بيانات الدفع وأعد الإرسال', {title:'إدخال',multiline:true,ok:'حفظ'}));
  if (r === null) return;
  showLoading(true);
  try {
    await _fsPatch('store_orders', id, { status: 'awaiting_payment', adminNote: String(r).slice(0, 200), updatedAt: new Date() });
    o.status = 'awaiting_payment'; o.adminNote = r;
    await _stNotify(o, '⚠️ لم يصل دفع طلبك', String(r).slice(0, 150));
    showToast('تم الإرجاع إلى بانتظار الدفع', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};
window._stCancel = async function(id){
  const o = (window._stOrders || []).find(function(x){ return x.docId === id; }); if (!o) return;
  const r = (await window._pePrompt('إلغاء الطلب #' + _stShort(id) + ' — اكتب سبب الإلغاء (يظهر للعضو):', 'القطعة غير متوفرة حالياً', {title:'إدخال',multiline:true,ok:'حفظ'}));
  if (r === null) return;
  showLoading(true);
  try {
    await _fsPatch('store_orders', id, { status: 'cancelled', cancelReason: String(r).slice(0, 200), cancelBy: 'admin', stockTaken: false, updatedAt: new Date() });
    if (o.stockTaken) await _stStock(o, +1);
    Object.assign(o, { status: 'cancelled', cancelReason: r, cancelBy: 'admin', stockTaken: false });
    await _stNotify(o, '❌ تم إلغاء طلبك من المتجر', String(r).slice(0, 150));
    try { await logActivity('إلغاء طلب متجر', _stShort(id), r); } catch(_l) {}
    showToast('تم إلغاء الطلب', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._stBadge(); window._stRenderOrders();
};

// ── المنتجات ──
window._stLoadItems = async function(){
  const L = document.getElementById('st-items-list'); if (L) L.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  try {
    window._stItems = (await _fsGetCollection('store_items', true)).map(function(x){ x.id = x.docId; return x; });
    // r20.1: سعر التكلفة في مجموعة منفصلة للأدمن فقط (store_items يقرأها الأعضاء)
    try { const cs = await _fsGetCollection('store_item_costs', true), cm = {}; cs.forEach(function(c){ cm[c.docId] = c.cost; }); window._stItems.forEach(function(i){ i.cost = cm[i.id] !== undefined ? cm[i.id] : null; }); } catch(_c) {}
  }
  catch(e) { window._stItems = []; if (L) L.innerHTML = '<div class="st-empty">تعذّر تحميل المنتجات — تأكد من نشر آخر قواعد Firestore (r17)</div>'; return; }
  window._stRenderItems();
};
window._stRenderItems = function(){
  const L = document.getElementById('st-items-list'); if (!L) return;
  const q = window._fNorm((document.getElementById('st-items-q') || {}).value || '');
  const iflt = window._stItemFlt || 'all';
  const fb = document.getElementById('st-item-flt');
  if (fb) { const nl = (window._stItems || []).filter(function(i){ return _stStockState(i) === 'low'; }).length, no = (window._stItems || []).filter(function(i){ return _stStockState(i) === 'out'; }).length;
    fb.innerHTML = [['all','الكل'],['low','⚠️ منخفض ' + nl],['out','⛔ نفد ' + no]].map(function(x){ return '<button class="' + (x[0] === iflt ? 'on' : '') + '" onclick="window._stSetItemFlt(\'' + x[0] + '\')">' + x[1] + '</button>'; }).join('') + '<button onclick="window._stPrintStock()">🧾 جرد المخزون</button>' + (window._currentRole === 'admin' ? '<button onclick="window._stImport()">📥 استيراد من ملف</button>' : ''); }
  const list = (window._stItems || []).filter(function(i){ return (iflt === 'all' || _stStockState(i) === iflt) && (!q || window._fNorm(String(i.name) + ' ' + String(i.partNo || '') + ' ' + String(i.loc || '') + ' ' + String(i.grp || '') + ' ' + String(i.ref || '') + ' ' + String(i.brand || '')).indexOf(q) >= 0); })
    .sort(function(a, b){ return String(a.grp || a.name).localeCompare(String(b.grp || b.name), 'ar') || ((/أصلي/.test(b.vtype || '')) - (/أصلي/.test(a.vtype || ''))) || String(a.name).localeCompare(String(b.name), 'ar'); }); // r81: الخيارات متجاورة تحت صنفها
  const cnt = document.getElementById('st-items-count');
  if (cnt) cnt.textContent = (window._stItems || []).length + ' منتج · ' + (window._stItems || []).filter(function(i){ return i.active; }).length + ' ظاهر';
  if (!list.length) { L.innerHTML = _stCatChips(null) + '<div class="st-empty">' + ((window._stItems || []).length ? 'لا توجد نتائج' : 'لا توجد منتجات — اضغط «➕ منتج جديد»') + '</div>'; return; }
  // r84: تقسيم حسب القسم، ثم كل قطعة (الصنف + الرقم الأصلي) كبطاقة واحدة وتحتها خياراتها — يُفتح/يُطوى بالضغط
  const cf = window._stCatFlt || 'all';
  const inCat = list.filter(function(i){ return cf === 'all' || (i.cat || 'أخرى') === cf; });
  const groups = {}, order = [];
  inCat.forEach(function(i){ const k = i.grp ? ('g:' + i.grp + '|' + (i.ref || '')) : ('i:' + i.id); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(i); });
  const open = window._stOpenGrp || (window._stOpenGrp = {});
  const row = function(i, nested){
    const s = parseInt(i.stock) || 0;
    const vt = /أصلي/.test(i.vtype || '') ? '<em class="st-vt o">أصلي</em>' : (i.vtype ? '<em class="st-vt a">' + esc(/مجرب/.test(i.vtype) ? 'After Market · مجرب' : 'After Market') + '</em>' : '');
    const title = nested ? (String(i.brand || '').trim() || (/أصلي/.test(i.vtype || '') ? (i.partNo || i.ref || 'أصلي') : 'ماركة غير ثابتة')) : i.name;
    return '<div class="st-item' + (nested ? ' st-sub' : '') + (i.active ? '' : ' off') + '" onclick="window._stEdit(\'' + jsq(i.id) + '\')">'
      + (nested ? '' : (i.thumb ? '<img src="' + esc(i.thumb) + '" alt="">' : '<div class="st-noimg">🔧</div>'))
      + '<div class="st-item-b"><b>' + vt + esc(title) + '</b>' + (nested ? '' : '<span>' + esc(i.cat || '') + (i.partNo ? ' · ' + esc(i.partNo) : '') + (i.grp && i.ref ? ' · الأصلي ' + esc(i.ref) : '') + '</span>')
      + '<span>' + (Number(i.oldPrice) > Number(i.price) ? '<s>' + _stMoney(i.oldPrice) + '</s> <em class="st-off">-' + Math.round((i.oldPrice - i.price) / i.oldPrice * 100) + '%</em> ' : '') + '<b style="color:#E2C472">' + _stMoney(i.price) + '</b> · ' + (s <= 0 ? '<span style="color:#e57373">⛔ نفد المخزون</span>' : (s <= _stMin(i) ? '<span style="color:#F5C26B">⚠️ المخزون ' + s + ' (منخفض)</span>' : 'المخزون ' + s)) + (i.loc ? ' · 📍 ' + esc(i.loc) : '') + (i.cost !== undefined && i.cost !== null && i.cost !== '' ? ' · تكلفة ' + _stMoney(i.cost) + (Number(i.price) > 0 ? ' (هامش ' + Math.round((Number(i.price) - Number(i.cost)) / Number(i.price) * 100) + '%)' : '') : ' · <span style="color:#e5a54b">بدون تكلفة</span>') + (i.active ? '' : ' · <span style="color:#e5a54b">مخفي</span>') + '</span></div><span class="st-chev">‹</span></div>';
  };
  const cats = _ST_CATS.filter(function(c){ return order.some(function(k){ return (groups[k][0].cat || 'أخرى') === c; }); });
  order.filter(function(k){ return cats.indexOf(groups[k][0].cat || 'أخرى') < 0; }).forEach(function(k){ const c = groups[k][0].cat || 'أخرى'; if (cats.indexOf(c) < 0) cats.push(c); });
  L.innerHTML = _stCatChips(list) + cats.map(function(c){
    const ks = order.filter(function(k){ return (groups[k][0].cat || 'أخرى') === c; });
    return '<div class="st-cat-h">' + esc(c) + ' <small>' + ks.length + ' قطعة</small></div>' + ks.map(function(k){
      const g = groups[k];
      if (k.charAt(0) === 'i') return row(g[0], false);
      const f = g[0], th = (g.find(function(o){ return o.thumb; }) || {}).thumb;
      const isOpen = !!q || !!open[k];
      const st = g.reduce(function(a, o){ return a + (parseInt(o.stock) || 0); }, 0), vis = g.filter(function(o){ return o.active; }).length;
      return '<div class="st-grp' + (isOpen ? ' on' : '') + '"><div class="st-grp-h" onclick="window._stToggleGrp(\'' + jsq(encodeURIComponent(k)) + '\')">'
        + (th ? '<img src="' + esc(th) + '" alt="">' : '<div class="st-noimg">🔧</div>')
        + '<div class="st-item-b"><b>' + esc(f.grp) + '</b><span>' + (f.ref ? 'الأصلي <bdi>' + esc(f.ref) + '</bdi> · ' : '') + g.length + ' خيار · المخزون ' + st + ' · ظاهر ' + vis + '/' + g.length + '</span></div>'
        + '<button class="st-grp-add" onclick="event.stopPropagation();window._stEdit(\'\',{grp:\'' + jsq(f.grp) + '\',ref:\'' + jsq(f.ref || '') + '\',cat:\'' + jsq(f.cat || '') + '\',vtype:\'After Market\',models:' + esc(JSON.stringify(f.models || [])) + '})">＋ خيار</button>'
        + '<span class="st-chev">' + (isOpen ? '⌄' : '‹') + '</span></div>'
        + (isOpen ? '<div class="st-grp-b">' + g.map(function(o){ return row(o, true); }).join('') + '</div>' : '') + '</div>';
    }).join('');
  }).join('');
};
// r84: شريط الأقسام + فتح/طي القطعة
function _stCatChips(list){
  const all = window._stItems || [], cf = window._stCatFlt || 'all';
  const n = function(c){ return all.filter(function(i){ return (i.cat || 'أخرى') === c; }).length; };
  return '<div class="st-flt st-cats">' + [['all', 'كل الأقسام ' + all.length]].concat(_ST_CATS.filter(function(c){ return n(c); }).map(function(c){ return [c, c + ' ' + n(c)]; }))
    .map(function(x){ return '<button class="' + (x[0] === cf ? 'on' : '') + '" onclick="window._stSetCat(\'' + jsq(x[0]) + '\')">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
}
window._stSetCat = function(c){ window._stCatFlt = c; window._stRenderItems(); };
window._stToggleGrp = function(enc){ const k = decodeURIComponent(enc), o = window._stOpenGrp || (window._stOpenGrp = {}); o[k] = !o[k]; window._stRenderItems(); };
let _stEditImg = null; // {thumb, full} عند اختيار صورة جديدة
window._stEdit = function(id, pre){ // r84: pre = قيم مبدئية لخيار جديد تحت نفس القطعة
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const it = id ? (window._stItems || []).find(function(x){ return x.id === id; }) : null;
  _stEditImg = null;
  const v = function(k, d){ return it && it[k] != null ? it[k] : (!it && pre && pre[k] != null ? pre[k] : d); };
  document.getElementById('st-ed-title').textContent = it ? '✏️ تعديل منتج' : '➕ منتج جديد';
  document.getElementById('st-ed-id').value = it ? it.id : '';
  document.getElementById('st-ed-name').value = v('name', '');
  document.getElementById('st-ed-part').value = v('partNo', '');
  // r81: الصنف الموحّد
  document.getElementById('st-ed-grp').value = v('grp', '');
  document.getElementById('st-ed-ref').value = v('ref', '');
  document.getElementById('st-ed-vt').value = /أصلي/.test(v('vtype', '')) ? 'أصلي' : (/مجرب/.test(v('vtype', '')) ? 'After Market (مجرب)' : (v('grp', '') ? 'After Market' : 'أصلي'));
  document.getElementById('st-ed-brand').value = v('brand', '');
  window._stCompose();
  document.getElementById('st-ed-cat').innerHTML = _ST_CATS.map(function(c){ return '<option' + (c === v('cat', '') ? ' selected' : '') + '>' + c + '</option>'; }).join('');
  const ms = Array.isArray(v('models', [])) ? v('models', []) : [];
  document.getElementById('st-ed-models').innerHTML = _ST_MODELS.map(function(m){ return '<label><input type="checkbox" value="' + m + '"' + (ms.indexOf(m) >= 0 ? ' checked' : '') + '> ' + m.replace('Proton ', '') + '</label>'; }).join('');
  document.getElementById('st-ed-price').value = v('price', '');
  document.getElementById('st-ed-old').value = v('oldPrice', '') || '';
  window._stPct();
  document.getElementById('st-ed-stock').value = v('stock', 1);
  document.getElementById('st-ed-min').value = (it && it.minStock !== undefined && it.minStock !== null) ? it.minStock : '';
  document.getElementById('st-ed-min').placeholder = 'افتراضي ' + _stMin({});
  document.getElementById('st-ed-loc').value = v('loc', '');
  document.getElementById('st-ed-cost').value = (it && it.cost !== undefined && it.cost !== null) ? it.cost : '';
  document.getElementById('st-ed-ledger').style.display = it ? '' : 'none';
  document.getElementById('st-ed-desc').value = v('desc', '');
  document.getElementById('st-ed-active').checked = it ? !!it.active : true;
  document.getElementById('st-ed-prev').innerHTML = it && it.thumb ? '<img src="' + esc(it.thumb) + '" alt="">' : '<span>لا توجد صورة</span>';
  document.getElementById('st-ed-file').value = '';
  document.getElementById('st-ed-del').style.display = it ? '' : 'none';
  document.getElementById('st-edit-modal').classList.add('active');
};
// r81: عند كتابة «الصنف» يتكوّن اسم المنتج تلقائياً: الصنف – أصلي / الصنف – الماركة
window._stCompose = function(){
  const g = String((document.getElementById('st-ed-grp') || {}).value || '').trim();
  const n = document.getElementById('st-ed-name'); if (!n) return;
  n.readOnly = !!g; n.style.opacity = g ? '.75' : '';
  if (g) n.value = _stComposeName(g, document.getElementById('st-ed-vt').value, document.getElementById('st-ed-brand').value);
};
// r18: نسبة الخصم تُحسب تلقائياً من السعر الأصلي (مشطوب) والسعر بعد الخصم
window._stPct = function(){
  const p = Number(document.getElementById('st-ed-price').value) || 0, o = Number(document.getElementById('st-ed-old').value) || 0;
  const el = document.getElementById('st-ed-pct'); if (!el) return;
  if (o > 0 && p > 0 && o > p) { const pc = Math.round((o - p) / o * 100); el.className = 'st-pct ok'; el.innerHTML = '🏷️ خصم <b>' + pc + '%</b> — توفير ' + _stMoney(o - p) + ' · يظهر للعضو: <s>' + _stMoney(o) + '</s> ← <b>' + _stMoney(p) + '</b>'; }
  else if (o > 0 && p > 0 && o <= p) { el.className = 'st-pct bad'; el.textContent = '⚠️ السعر الأصلي يجب أن يكون أكبر من السعر بعد الخصم'; }
  else { el.className = 'st-pct'; el.textContent = o ? '' : 'بدون خصم — اترك السعر الأصلي فارغاً'; }
};
function _stReadFile(f){ return new Promise(function(res, rej){ const r = new FileReader(); r.onload = function(){ res(r.result); }; r.onerror = rej; r.readAsDataURL(f); }); }
window._stPickImg = async function(inp){
  const f = inp.files && inp.files[0]; if (!f) return;
  if (!/^image\//.test(f.type)) { showToast('اختر صورة','error'); return; }
  if (f.size > _IMG_MAX_IN) { showToast('الصورة أكبر من 10MB — اختر صورة أصغر','error'); return; }
  try {
    const b = await _stReadFile(f);
    const thumb = await _aFit(b, [360, 300, 240], 30000);
    const full = await _aFit(b, [1000, 850, 700, 560], 150000);
    if (!thumb || !full) { showToast('الصورة كبيرة جداً — اختر صورة أصغر','error'); return; }
    _stEditImg = { thumb: thumb, full: full };
    document.getElementById('st-ed-prev').innerHTML = '<img src="' + thumb + '" alt="">';
  } catch(e) { showToast('تعذّر قراءة الصورة','error'); }
};
window._stSaveItem = async function(){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)','error'); return; }
  const id0 = document.getElementById('st-ed-id').value;
  const name = String(document.getElementById('st-ed-name').value || '').trim();
  const price = Number(document.getElementById('st-ed-price').value);
  const oldP = Number(document.getElementById('st-ed-old').value) || 0;
  const stock = parseInt(document.getElementById('st-ed-stock').value);
  if (name.length < 2) { showToast('اكتب اسم المنتج','error'); return; }
  if (!(price > 0)) { showToast('اكتب السعر بعد الخصم','error'); return; }
  if (oldP && oldP <= price) { showToast('السعر الأصلي يجب أن يكون أكبر من السعر بعد الخصم — أو اتركه فارغاً','error'); return; }
  if (!(stock >= 0)) { showToast('اكتب الكمية المتاحة (0 أو أكثر)','error'); return; }
  const costS = String(document.getElementById('st-ed-cost').value || '').trim();
  if (costS !== '' && !(Number(costS) >= 0)) { showToast('سعر التكلفة رقم 0 أو أكثر — أو اتركه فارغاً','error'); return; }
  if (costS !== '' && Number(costS) > price && !(await window._peConfirm('سعر التكلفة (' + costS + ') أكبر من سعر البيع (' + price + ') — البيع بخسارة. متابعة الحفظ؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  const minS = String(document.getElementById('st-ed-min').value || '').trim();
  if (minS !== '' && !(parseInt(minS) >= 0)) { showToast('حد التنبيه رقم 0 أو أكثر — أو اتركه فارغاً','error'); return; }
  const models = Array.from(document.querySelectorAll('#st-ed-models input:checked')).map(function(x){ return x.value; });
  const old = id0 ? (window._stItems || []).find(function(x){ return x.id === id0; }) : null;
  const data = {
    name: name.slice(0, 100), partNo: String(document.getElementById('st-ed-part').value || '').trim().slice(0, 40),
    cat: document.getElementById('st-ed-cat').value, models: models, price: price, oldPrice: oldP > price ? oldP : 0,
    stock: stock, minStock: minS === '' ? null : parseInt(minS), loc: String(document.getElementById('st-ed-loc').value || '').trim().slice(0, 40),
    desc: String(document.getElementById('st-ed-desc').value || '').trim().slice(0, 1000),
    active: document.getElementById('st-ed-active').checked,
    thumb: _stEditImg ? _stEditImg.thumb : (old ? (old.thumb || '') : ''),
    hasImg: _stEditImg ? true : !!(old && old.hasImg), updatedAt: new Date()
  };
  // r81: حقول الصنف الموحّد (فارغة = منتج مستقل كما كان)
  const grp = String(document.getElementById('st-ed-grp').value || '').trim().slice(0, 80);
  data.grp = grp; data.ref = grp ? String(document.getElementById('st-ed-ref').value || '').trim().slice(0, 40) : '';
  data.vtype = grp ? document.getElementById('st-ed-vt').value : ''; data.brand = grp ? String(document.getElementById('st-ed-brand').value || '').trim().slice(0, 60) : '';
  if (grp) { data.name = _stComposeName(grp, data.vtype, data.brand); data.quality = data.vtype; }
  const id = id0 || ('it' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  showLoading(true);
  try {
    if (_stEditImg) await _fsSet('store_item_images', id, { image: _stEditImg.full });
    await _fsSet('store_items', id, data);
    if (costS !== '') await _fsSet('store_item_costs', id, { cost: Number(costS), updatedAt: new Date() });
    else if (old && old.cost !== undefined && old.cost !== null) { try { await _fsDelete('store_item_costs', id); } catch(_cd) {} }
    // r20: الرصيد الافتتاحي للمنتج الجديد أو فرق التعديل اليدوي في سجل الحركة
    if (!old) await _stMove(id, name, stock, stock, 'opening', 'منتج جديد');
    else if ((parseInt(old.stock) || 0) !== stock) await _stMove(id, name, stock - (parseInt(old.stock) || 0), stock, 'adjust', 'تعديل يدوي');
    try { await logActivity(id0 ? 'تعديل منتج متجر' : 'إضافة منتج متجر', id, name); } catch(_l) {}
    showToast('✅ تم الحفظ', 'success');
    closeModal('st-edit-modal');
    await window._stLoadItems();
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false);
};
window._stDeleteItem = async function(){
  const id = document.getElementById('st-ed-id').value; if (!id) return;
  if (!(await window._peConfirm('حذف المنتج نهائياً؟ (الطلبات السابقة لن تتأثر)\nلإخفائه مؤقتاً فقط ألغِ «ظاهر للأعضاء» بدلاً من الحذف.', {tone:'danger',title:'تأكيد الحذف',ok:'حذف'}))) return;
  showLoading(true);
  try {
    await _fsDelete('store_items', id);
    try { await _fsDelete('store_item_images', id); } catch(_d) {}
    try { await _fsDelete('store_item_costs', id); } catch(_d2) {}
    try { await logActivity('حذف منتج متجر', id, ''); } catch(_l) {}
    showToast('🗑️ تم الحذف', 'success');
    closeModal('st-edit-modal');
    await window._stLoadItems();
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false);
};
// r17.2: عند وصول إشعار متجر جديد نحدّث الطلبات فوراً (الصفحة مفتوحة) أو العدّاد فقط
window._stOnNotif = function(){
  const pg = document.getElementById('page-store');
  if (pg && pg.classList.contains('active')) window._stLoadOrders(); else window._stRefreshBadge();
};
// عدّاد الطلبات الجديدة بعد تحميل لوحة التحكم (قراءة صامتة)
window._stRefreshBadge = async function(){
  if (!window._adminSecure && window._currentRole !== 'assistant') return;
  try { window._stOrders = await _fsGetCollection('store_orders', true); window._stBadge(); } catch(e) {}
};

// r20: ورقة جرد المخزون (كل المنتجات مرتبة بمكان التخزين) — للمراجعة الدورية
window._stPrintStock = async function(){
  await window._stLoadStoreInfo();
  const its = (window._stItems || []).slice().sort(function(a, b){ return String(a.loc || '~').localeCompare(String(b.loc || '~'), 'ar') || String(a.name).localeCompare(String(b.name), 'ar'); });
  const d = new Date();
  window._invOpen && window._invOpen({ items: its.map(function(i){ return { name: i.name, partNo: i.partNo || '', loc: i.loc || '', stock: parseInt(i.stock) || 0, min: _stMin(i), price: Number(i.price) || 0, active: !!i.active }; }), no: 'STOCK-' + d.toLocaleDateString('en-CA'), at: d }, window._stStoreInfo, 'stock');
};
// r81b: كود الاستيراد نُقل داخل نطاق القسم (كان خارجه فلم يرَ _ST_CATS و _fsSet …)
// r81: استيراد المنتجات جماعياً من ملف (CSV أو Excel) — نفس أعمدة ورقة «بيانات المتجر» في دليل قطع الغيار
// الأعمدة تُعرف من صف العناوين: اسم المنتج · النوع (أصلي / After Market) · رقم القطعة · القسم · الموديلات · الوصف · ملاحظة · السعر · الكمية · ظاهر للأعضاء
// منتج موجود بنفس الاسم ورقم القطعة → يُحدَّث (السعر والكمية فقط لو مكتوبة)، وغير الموجود → يُضاف. بدون سعر → يُضاف مخفياً.
function _stCsvParse(t){
  t = String(t || '').replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0] || '';
  const sep = (first.split(';').length > first.split(',').length) ? ';' : ((first.split('\t').length > first.split(',').length) ? '\t' : ',');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"') { q = true; continue; }
    if (c === sep) { row.push(cur); cur = ''; continue; }
    if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function _stLoadXlsxLib(){
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise(function(res, rej){
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = function(){ window.XLSX ? res(window.XLSX) : rej(new Error('xlsx')); };
    s.onerror = function(){ rej(new Error('تعذّر تحميل قارئ ملفات Excel — احفظ الملف بصيغة CSV وجرّب مرة أخرى')); };
    document.head.appendChild(s);
  });
}
function _stImpNum(v){ const s = String(v == null ? '' : v).replace(/[٠-٩]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[^\d.]/g, ''); return s === '' ? null : Number(s); }
function _stImpSKey(o){ // r85
  const ref = String(o.ref || '').replace(/\s+/g, '').toUpperCase();
  if (!o.grp || !ref || ref === '—' || ref === '-') return '';
  const n = function(x){ return (window._fNorm ? window._fNorm(String(x || '')) : String(x || '').trim().toLowerCase()); };
  return n(o.cat) + '|' + ref + '|' + (/أصلي/.test(o.vtype || '') ? 'o' : 'a') + '|' + n(o.brand) + '|' + String(o.partNo || '').replace(/\s+/g, '').toUpperCase();
}
function _stImpKey(name, part){ return (window._fNorm ? window._fNorm(String(name || '')) : String(name || '').trim()) + '|' + String(part || '').replace(/\s+/g, '').toUpperCase(); }
// r81: صيغتان — (1) المجمّعة: «القطعة | الرقم الأصلي | النوع | الماركة / رقم البديل | …» والخانات الفارغة تُملأ من الصف السابق
//        (2) القديمة المسطحة: «اسم المنتج | رقم القطعة | …»
function _stComposeName(grp, vt, brand){
  grp = String(grp || '').trim(); brand = String(brand || '').trim();
  return (/أصلي/.test(vt) ? grp + ' – أصلي' : grp + ' – ' + (brand || 'After Market')).slice(0, 100);
}
function _stImpModels(mt){
  const models = [];
  _ST_MODELS.forEach(function(m){ const s = m.replace('Proton ', '').toLowerCase(); if (mt.toLowerCase().indexOf(s) >= 0 || (s === 'persona' && mt.indexOf('برسونا') >= 0) || (s === 'gen-2' && /gen\s*-?\s*2|جين/i.test(mt))) models.push(m); });
  return models;
}
function _stImpRows(rows){
  let h = -1, grouped = false;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = (rows[i] || []).map(function(x){ return String(x || '').trim(); });
    if (r.indexOf('القطعة') >= 0 && r.some(function(x){ return x.indexOf('الماركة') >= 0; })) { h = i; grouped = true; break; }
    if (r.some(function(x){ return x.indexOf('اسم المنتج') >= 0; }) && r.some(function(x){ return x.indexOf('رقم القطعة') >= 0; })) { h = i; break; }
  }
  if (h < 0) throw new Error('لم أجد صف العناوين — يجب أن يحتوي الملف على أعمدة «القطعة» و«الماركة / رقم البديل» (أو «اسم المنتج» و«رقم القطعة» في الصيغة القديمة)');
  const H = rows[h].map(function(x){ return String(x || '').trim(); });
  const col = function(k, exact){ for (let i = 0; i < H.length; i++) if (exact ? H[i] === k : H[i].indexOf(k) >= 0) return i; return -1; };
  const C = grouped
    ? { grp: col('القطعة', true), ref: col('الرقم الأصلي'), type: col('النوع'), brand: col('الماركة'), cat: col('القسم'), models: col('الموديلات'), price: col('السعر'), qty: col('الكمية'), show: col('ظاهر'), note: col('ملاحظات') }
    : { name: col('اسم المنتج'), type: col('النوع'), part: col('رقم القطعة'), cat: col('القسم'), models: col('الموديلات'), desc: col('الوصف'), note: col('ملاحظة'), price: col('السعر'), qty: col('الكمية'), show: col('ظاهر') };
  const g = function(r, k){ return C[k] === undefined || C[k] < 0 ? '' : String(r[C[k]] == null ? '' : r[C[k]]).trim(); };
  const isYes = function(v){ return /^(نعم|yes|true|1|✓|ظاهر)$/i.test(v); };
  const out = [];
  let cur = null; // r81: الصنف الحالي (للملء من الصف السابق)
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const price = _stImpNum(g(r, 'price')), qtyS = g(r, 'qty'), qty = _stImpNum(qtyS), show = g(r, 'show');
    const base = { line: i + 1, price: price > 0 ? price : null, stock: qtyS === '' || qty === null ? null : Math.max(0, Math.floor(qty)), show: show === '' ? null : isYes(show) };
    if (grouped) {
      const gn = g(r, 'grp');
      if (gn) { const cat = g(r, 'cat'); cur = { grp: gn.slice(0, 80), ref: g(r, 'ref').slice(0, 40), cat: _ST_CATS.indexOf(cat) >= 0 ? cat : 'أخرى', models: g(r, 'models') ? _stImpModels(g(r, 'models')) : ['Proton Gen-2', 'Proton Persona'] }; }
      const vt = g(r, 'type'), brand = g(r, 'brand').slice(0, 60);
      if (!cur || (!vt && !brand)) continue;
      const vtype = /أصلي/.test(vt) ? 'أصلي' : (/مجرب/.test(vt) ? 'After Market (مجرب)' : 'After Market');
      out.push(Object.assign(base, { grp: cur.grp, ref: cur.ref, vtype: vtype, brand: brand, quality: vtype,
        name: _stComposeName(cur.grp, vtype, brand), partNo: (vtype === 'أصلي' ? (brand || cur.ref) : brand).slice(0, 40),
        cat: cur.cat, models: cur.models, desc: g(r, 'note').slice(0, 1000) }));
      continue;
    }
    const name = g(r, 'name').slice(0, 100);
    if (name.length < 2) continue;
    const cat = g(r, 'cat');
    const desc = [g(r, 'type') ? 'النوع: ' + g(r, 'type') : '', g(r, 'desc'), g(r, 'note')].filter(Boolean).join('\n').slice(0, 1000);
    out.push(Object.assign(base, { name: name, partNo: g(r, 'part').slice(0, 40), cat: _ST_CATS.indexOf(cat) >= 0 ? cat : 'أخرى', models: _stImpModels(g(r, 'models')), desc: desc, quality: g(r, 'type').slice(0, 20) }));
  }
  return out;
}
window._stImport = function(){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)','error'); return; }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.csv,.xlsx,.xls,text/csv';
  inp.onchange = function(){ const f = inp.files && inp.files[0]; if (f) window._stImportRun(f); };
  inp.click();
};
window._stImportRun = async function(file){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)','error'); return; }
  if (file.size > 3 * 1024 * 1024) { showToast('الملف كبير جداً (الحد 3 ميجا)','error'); return; }
  let rows;
  showLoading(true);
  try {
    if (/\.xlsx?$/i.test(file.name)) {
      const X = await _stLoadXlsxLib();
      const wb = X.read(await file.arrayBuffer(), { type: 'array' });
      const sn = wb.SheetNames.indexOf('بيانات المتجر') >= 0 ? 'بيانات المتجر' : wb.SheetNames[0];
      rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
    } else rows = _stCsvParse(await file.text());
    rows = _stImpRows(rows);
  } catch(e) { showLoading(false); showToast('تعذّر قراءة الملف: ' + e.message, 'error'); return; }
  showLoading(false);
  if (!rows.length) { showToast('لا توجد منتجات في الملف','error'); return; }
  if (rows.length > 500) { showToast('الحد الأقصى 500 منتج في المرة الواحدة','error'); return; }
  await window._stLoadItems(); // r85: قراءة حديثة دائماً قبل المطابقة
  const map = {}; (window._stItems || []).forEach(function(it){ map[_stImpKey(it.name, it.partNo)] = it; });
  // r85: مفتاح ثابت للخيار (القسم + الرقم الأصلي + أصلي/بديل + الماركة) — لو اتغيّر اسم القطعة في الملف يُحدَّث المنتج القديم بدل إضافة نسخة جديدة
  const smap = {}, sdup = {}; (window._stItems || []).forEach(function(it){ const sk = _stImpSKey(it); if (!sk) return; if (smap[sk]) sdup[sk] = 1; else smap[sk] = it; });
  const fileSk = {}; rows.forEach(function(r){ const sk = _stImpSKey(r); if (sk) fileSk[sk] = (fileSk[sk] || 0) + 1; });
  const seen = {}, used = {}; let nNew = 0, nUpd = 0, nVis = 0, nNoPrice = 0, nDup = 0, nRen = 0;
  const plan = [];
  rows.forEach(function(r){
    const k = _stImpKey(r.name, r.partNo);
    if (seen[k]) { nDup++; return; } seen[k] = 1;
    let old = map[k] || null;
    if (!old && r.grp) { const sk = _stImpSKey(r); if (sk && fileSk[sk] === 1 && !sdup[sk] && smap[sk] && !used[smap[sk].id] && !seen[_stImpKey(smap[sk].name, smap[sk].partNo)] ) { old = smap[sk]; nRen++; } }
    if (old) used[old.id] = 1;
    const price = r.price !== null ? r.price : (old ? Number(old.price) || 0 : 0);
    const vis = price > 0 && (r.show !== null ? r.show : (old ? !!old.active : false));
    if (old) nUpd++; else nNew++;
    if (vis) nVis++; if (!(price > 0)) nNoPrice++;
    plan.push({ r: r, old: old, price: price, vis: vis });
  });
  // r85: منتجات قديمة بنفس المفتاح الثابت لخيار في الملف لكن باسم آخر (نسخ مكررة من استيراد سابق بعد تغيير الاسم)
  // r86: + خيارات قديمة لقطعة موجودة في الملف لكنها لم تعد فيه (من استيراد سابق بماركة/تسمية مختلفة)
  const nz = function(x){ return (window._fNorm ? window._fNorm(String(x || '')) : String(x || '').trim().toLowerCase()); };
  const fileGrp = {}, fileRef = {}; rows.forEach(function(r){ if (!r.grp) return; fileGrp[nz(r.grp)] = 1; const rf = String(r.ref || '').replace(/\s+/g, '').toUpperCase(); if (rf && rf !== '—' && rf !== '-') fileRef[nz(r.cat) + '|' + rf] = 1; });
  const stale = (window._stItems || []).filter(function(it){
    if (!it.grp || used[it.id] || seen[_stImpKey(it.name, it.partNo)] || (parseInt(it.stock) || 0) > 0) return false;
    const sk = _stImpSKey(it), rf = String(it.ref || '').replace(/\s+/g, '').toUpperCase();
    return (sk && fileSk[sk]) || fileGrp[nz(it.grp)] || (rf && rf !== '—' && rf !== '-' && fileRef[nz(it.cat) + '|' + rf]);
  });
  const msg = 'الملف: ' + file.name + '\n\n• منتجات جديدة: ' + nNew + '\n• منتجات موجودة ستُحدَّث: ' + nUpd + (nRen ? ' (منها ' + nRen + ' يتغيّر اسمها)' : '')
    + '\n• ستظهر للأعضاء: ' + nVis + '\n• بدون سعر (تُضاف مخفية): ' + nNoPrice + (nDup ? '\n• صفوف مكررة تم تجاهلها: ' + nDup : '')
    + '\n\nالمنتج الموجود يُعرف بنفس الاسم ورقم القطعة (في الملف المجمّع: القطعة + النوع + الماركة). الكمية والسعر يتغيران فقط إذا كانا مكتوبين في الملف.';
  if (!(await window._peConfirm(msg, { title: '📥 استيراد المنتجات', ok: 'استيراد' }))) return;
  showLoading(true);
  let ok = 0, fail = 0;
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i], r = p.r, old = p.old;
    try {
      if (old) {
        const d = { name: r.name, partNo: r.partNo, cat: r.cat, models: r.models, desc: r.desc, quality: r.quality, price: p.price, active: p.vis, updatedAt: new Date() };
        if (r.grp) { d.grp = r.grp; d.ref = r.ref; d.vtype = r.vtype; d.brand = r.brand; }
        if (r.stock !== null) d.stock = r.stock;
        if (!(Number(old.oldPrice) > p.price)) d.oldPrice = 0;
        await _fsPatch('store_items', old.id, d);
        if (r.stock !== null && (parseInt(old.stock) || 0) !== r.stock) await _stMove(old.id, r.name, r.stock - (parseInt(old.stock) || 0), r.stock, 'adjust', 'استيراد من ملف');
      } else {
        const id = 'it' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const st = r.stock !== null ? r.stock : 0;
        const nd = { name: r.name, partNo: r.partNo, cat: r.cat, models: r.models, price: p.price, oldPrice: 0, stock: st, minStock: null, loc: '', desc: r.desc, quality: r.quality, active: p.vis, thumb: '', hasImg: false, updatedAt: new Date() };
        if (r.grp) { nd.grp = r.grp; nd.ref = r.ref; nd.vtype = r.vtype; nd.brand = r.brand; }
        await _fsSet('store_items', id, nd);
        await _stMove(id, r.name, st, st, 'opening', 'استيراد من ملف');
      }
      ok++;
    } catch(e) { fail++; console.warn('[store import] line', r.line, e); }
  }
  try { await logActivity('استيراد منتجات متجر', file.name, 'جديد ' + nNew + ' · تحديث ' + nUpd + ' · فشل ' + fail); } catch(_l) {}
  showLoading(false);
  if (stale.length && !fail) {
    const names = stale.slice(0, 25).map(function(it){ return '• ' + it.name; }).join('\n') + (stale.length > 25 ? '\n…' : '');
    if (await window._peConfirm('يوجد ' + stale.length + ' خيار قديم لقطع موجودة في الملف لكنه لم يعد فيه (اسم قديم أو ماركة بتسمية سابقة) — المخزون صفر:\n\n' + names + '\n\nحذفها الآن؟', { tone: 'danger', title: '🧹 خيارات قديمة', ok: 'حذف' })) {
      showLoading(true); let nd = 0;
      for (let j = 0; j < stale.length; j++) {
        try { await _fsDelete('store_items', stale[j].id); try { await _fsDelete('store_item_images', stale[j].id); } catch(_d) {} try { await _fsDelete('store_item_costs', stale[j].id); } catch(_d2) {} nd++; } catch(e) { console.warn('[store import] stale delete', e); }
      }
      try { await logActivity('حذف منتجات مكررة بعد الاستيراد', file.name, String(nd)); } catch(_l) {}
      showLoading(false); showToast('🧹 تم حذف ' + nd + ' منتج مكرر', 'success');
    }
  }
  showToast(fail ? ('⚠️ تم ' + ok + ' وفشل ' + fail + ' — راجع الاتصال وأعد الاستيراد (لن يتكرر الموجود)') : ('✅ تم استيراد ' + ok + ' منتج'), fail ? 'error' : 'success');
  await window._stLoadItems();
};
})();

// ══ r18/r19: المستندات المسلسلة — بيان السعر + مستندات الإرجاع — عرض + حفظ صورة/PDF (مشترك بين الأدمن والعضو) ══
// window._invOpen(order, store, kind) — kind: 'inv' (افتراضي) | 'rma' | 'insp' | 'cn'
(function(){
  var PAY = { instapay:'إنستاباي', vodafone:'فودافون كاش', cod:'الدفع عند الاستلام' };
  function _e(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#x27;'}[c]; }); }
  function money(n){ n = Number(n) || 0; return (n < 0 ? '− ' : '') + Math.abs(n).toLocaleString('ar-EG') + ' ج.م'; }
  function ms(v){ if (!v) return 0; if (v.toMillis) return v.toMillis(); if (v.toDate) return v.toDate().getTime(); var t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
  function dt(v){ var t = ms(v); return t ? new Date(t).toLocaleDateString('ar-EG', { year:'numeric', month:'long', day:'numeric' }) : '—'; }
  function loadScript(src, test){
    return new Promise(function(res, rej){
      if (test()) return res();
      var s = document.createElement('script'); s.src = src;
      s.onload = function(){ res(); }; s.onerror = function(){ rej(new Error('load')); };
      document.head.appendChild(s);
    });
  }
  function h2c(){ return loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', function(){ return !!window.html2canvas; }); }
  function jspdf(){ return loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', function(){ return !!(window.jspdf && window.jspdf.jsPDF); }); }

  window._invHtml = function(o, st){
    st = st || {};
    var items = o.items || [];
    var sub0 = 0, sub = 0;
    var rows = items.map(function(x, i){
      var q = parseInt(x.qty) || 1, p = Number(x.price) || 0, op = Number(x.oldPrice) > p ? Number(x.oldPrice) : p;
      sub0 += op * q; sub += p * q;
      return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(x.name) + (x.partNo ? '<small>' + _e(x.partNo) + '</small>' : '') + '</td><td>' + q + '</td>'
        + '<td>' + (op > p ? '<s>' + money(op) + '</s><br>' : '') + money(p) + '</td><td><b>' + money(p * q) + '</b></td></tr>';
    }).join('');
    var disc = Math.max(0, sub0 - sub), ship = Number(o.shipFee) || 0;
    var total = Number(o.finalTotal) || (sub + ship);
    var paid = o.payMethod !== 'cod' && (o.payRef || ['confirmed','shipped','delivered'].indexOf(o.status) >= 0);
    var payState = o.payMethod === 'cod' ? (o.status === 'delivered' ? 'تم التحصيل عند الاستلام' : 'يُحصّل عند الاستلام') : (paid ? 'مدفوع بالتحويل' + (o.payRef ? ' — مرجع ' + _e(o.payRef) : '') : 'بانتظار الدفع');
    var sh = o.ship || {};
    var stamp = o.status === 'delivered' ? '<div class="inv-stamp ok">تم التسليم<br><small>' + dt(o.deliveredAt) + '</small></div>'
      : (['returned','return_requested','return_approved','return_received'].indexOf(o.status) >= 0 ? '<div class="inv-stamp ret">مرتجع</div>'
      : (['cancelled','refused'].indexOf(o.status) >= 0 ? '<div class="inv-stamp bad">ملغي</div>' : ''));
    var infoLine = [st.phone ? '📞 ' + _e(st.phone) : '', st.address ? '📍 ' + _e(st.address) : ''].filter(Boolean).join(' &nbsp;·&nbsp; ');
    var legal = [st.cr ? 'سجل تجاري: ' + _e(st.cr) : '', st.tax ? 'رقم ضريبي: ' + _e(st.tax) : ''].filter(Boolean).join(' &nbsp;·&nbsp; ');
    return '<div class="inv-doc" dir="rtl">'
      + '<div class="inv-top"><div class="inv-store"><div class="inv-sname">' + _e(st.name || 'متجر Proton Egypt Official Group') + '</div>'
      + (infoLine ? '<div class="inv-sinfo">' + infoLine + '</div>' : '') + (legal ? '<div class="inv-sinfo">' + legal + '</div>' : '') + '</div>'
      + '<div class="inv-title"><div class="inv-t">بيان سعر</div><div class="inv-no">' + _e((o.inv && o.inv.no) || '—') + '</div></div></div>'
      + '<div class="inv-meta"><div><span>تاريخ الإصدار</span><b>' + dt(o.inv && o.inv.at) + '</b></div><div><span>رقم الطلب</span><b dir="ltr">' + _e(o.ordNo || ('#' + String(o.id || o.docId || '').slice(-6).toUpperCase())) + '</b></div><div><span>تاريخ الطلب</span><b>' + dt(o.createdAt) + '</b></div></div>'
      + '<div class="inv-box"><div class="inv-h">بيانات العميل</div><div class="inv-grid">'
      + '<div><span>الاسم</span><b>' + _e(o.name || '') + '</b></div><div><span>رقم العضوية</span><b dir="ltr">' + _e(o.pid || '') + '</b></div>'
      + '<div><span>الموبايل</span><b dir="ltr">' + _e(o.phone || '') + '</b></div><div><span>المحافظة</span><b>' + _e(o.gov || '') + '</b></div>'
      + '<div class="w"><span>العنوان</span><b>' + _e(o.address || '') + '</b></div></div></div>'
      + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '<div class="inv-sum">'
      + (disc ? '<div><span>الإجمالي قبل الخصم</span><b>' + money(sub0) + '</b></div><div class="g"><span>الخصم</span><b>− ' + money(disc) + '</b></div>' : '')
      + '<div><span>إجمالي الأصناف</span><b>' + money(sub) + '</b></div>'
      + '<div><span>مصاريف الشحن</span><b>' + money(ship) + '</b></div>'
      + '<div class="t"><span>الإجمالي المستحق</span><b>' + money(total) + '</b></div></div>'
      + '<div class="inv-two"><div class="inv-box"><div class="inv-h">الدفع</div><div class="inv-kv"><span>الطريقة</span><b>' + _e(PAY[o.payMethod] || '') + '</b></div><div class="inv-kv"><span>الحالة</span><b>' + payState + '</b></div></div>'
      + '<div class="inv-box"><div class="inv-h">الشحن</div><div class="inv-kv"><span>الشركة</span><b>' + _e(sh.company || '—') + '</b></div>'
      + (sh.waybill ? '<div class="inv-kv"><span>رقم الشحنة</span><b dir="ltr">' + _e(sh.waybill) + '</b></div>' : '')
      + (sh.courier || sh.courierPhone ? '<div class="inv-kv"><span>المندوب</span><b>' + _e(sh.courier || '') + (sh.courierPhone ? ' <span dir="ltr">' + _e(sh.courierPhone) + '</span>' : '') + '</b></div>' : '')
      + (sh.eta ? '<div class="inv-kv"><span>التسليم المتوقع</span><b>' + dt(sh.eta) + '</b></div>' : '') + '</div></div>'
      + '<div class="inv-pol"><b>سياسة الإلغاء والإرجاع:</b> المعاينة عند الاستلام والرفض في نفس اللحظة مجاناً · الإرجاع خلال 14 يوماً من التسليم بحالته الأصلية فقط · رسوم الشحن لا تُسترد إلا إذا كان المنتج معيباً أو غير مطابق.</div>'
      + (st.note ? '<div class="inv-note">' + _e(st.note) + '</div>' : '')
      + '<div class="inv-foot">بيان صادر إلكترونياً من تطبيق Proton Egypt Official Group ولا يحتاج إلى توقيع · ' + _e((o.inv && o.inv.no) || '') + '</div>'
      + stamp + '</div>';
  };

  // ══ r19: مستندات الإرجاع — إذن إرجاع RMA · تقرير معاينة · إشعار دائن CN (مشتركة بين الأدمن والعضو) ══
  // حالة كل صنف بعد المعاينة: [الوصف، مقبول؟، يعود للمخزون؟]
  var COND = {
    ok:      ['سليم بحالته الأصلية', 1, 1],
    defect:  ['عيب مصنعي مؤكد', 1, 0],
    wrong:   ['غير مطابق للطلب (خطأ من المتجر)', 1, 1],
    used:    ['مُركّب أو مستخدم', 0, 0],
    damaged: ['تالف بسوء استخدام', 0, 0],
    missing: ['ناقص أو بدون العبوة الأصلية', 0, 0]
  };
  var RREASON = { defect:'المنتج به عيب', wrong_item:'غير مطابق للطلب', not_needed:'لم يعد يحتاجه (بدون عيب)' };
  var RMETHOD = { instapay:'إنستاباي', vodafone:'فودافون كاش', bank:'تحويل بنكي', cash:'نقداً' };
  window._RET_COND = COND; window._RET_METHOD = RMETHOD;
  // الأصناف المطلوب إرجاعها (إرجاع جزئي) — الطلبات القديمة بدون returnItems = كل الأصناف
  window._retLines = function(o){
    var items = o.items || [], byId = {}, seen = {}, out = [];
    items.forEach(function(x){ if (x && x.id != null && !byId[x.id]) byId[x.id] = x; });
    var src = (Array.isArray(o.returnItems) && o.returnItems.length) ? o.returnItems : items.map(function(x){ return { id: x.id, qty: x.qty }; });
    src.forEach(function(r){
      var x = r && byId[r.id]; if (!x || seen[r.id]) return; seen[r.id] = 1;
      var oq = Math.max(1, parseInt(x.qty) || 1);
      out.push({ id: x.id, name: x.name, partNo: x.partNo || '', price: Number(x.price) || 0, ordered: oq, qty: Math.min(oq, Math.max(1, parseInt(r.qty) || 1)) });
    });
    return out;
  };
  // الحساب: قبل المعاينة = مبلغ متوقع حسب السبب · بعد المعاينة = حسب حالة كل صنف
  // رسوم الشحن تُرد كاملة فقط عند عيب مصنعي مؤكد أو عدم مطابقة (خطأ المتجر) — وبشرط إرجاع الطلب كاملاً
  // r19.1 (قرار المالك): الإرجاع الجزئي لا تُرد فيه مصاريف الشحن
  // c.shipWhy: سبب عدم رد الشحن — 'partial' | 'nodefect' | ''
  window._retCalc = function(o){
    var shipFee = Number(o.shipFee) || 0, lines = window._retLines(o), insp = o.insp;
    if (insp && Array.isArray(insp.items)) {
      var m = {}, items = 0, acc = 0, rej = 0, back = false;
      insp.items.forEach(function(r){ if (r && r.id != null) m[r.id] = r; });
      lines.forEach(function(l){
        var r = m[l.id] || {}, c = COND[r.cond];
        l.cond = c ? r.cond : ''; l.note = String(r.note || '');
        l.acc = c && c[1] ? Math.min(l.qty, Math.max(0, parseInt(r.acc) || 0)) : 0;
        l.rej = l.qty - l.acc; l.restock = c && c[2] ? l.acc : 0;
        items += l.acc * l.price; acc += l.acc; rej += l.rej;
        if (l.acc && (l.cond === 'defect' || l.cond === 'wrong')) back = true;
      });
      var full = (o.items || []).every(function(x){ var l = lines.filter(function(y){ return y.id === x.id; })[0]; return l && l.acc >= l.ordered; });
      var sb = back && full ? shipFee : 0;
      return { lines: lines, items: items, ship: sb, shipFee: shipFee, total: items + sb, acc: acc, rej: rej, final: true, partial: !full,
               shipWhy: sb || !shipFee ? '' : (back && !full ? 'partial' : 'nodefect') };
    }
    var it = 0; lines.forEach(function(l){ it += l.qty * l.price; });
    var full0 = (o.items || []).every(function(x){ var l = lines.filter(function(y){ return y.id === x.id; })[0]; return l && l.qty >= l.ordered; });
    var bad = o.returnReason === 'defect' || o.returnReason === 'wrong_item';
    var s0 = bad && full0 ? shipFee : 0;
    return { lines: lines, items: it, ship: s0, shipFee: shipFee, total: it + s0, acc: 0, rej: 0, final: false, partial: !full0,
             shipWhy: s0 || !shipFee ? '' : (bad && !full0 ? 'partial' : 'nodefect') };
  };
  window._retShipNote = function(c){
    return c.shipWhy === 'partial' ? 'لا تُرد في الإرجاع الجزئي' : (c.shipWhy === 'nodefect' ? 'لا تُرد — بدون عيب' : '');
  };
  function docHead(st, title, no){
    var infoLine = [st.phone ? '📞 ' + _e(st.phone) : '', st.address ? '📍 ' + _e(st.address) : ''].filter(Boolean).join(' &nbsp;·&nbsp; ');
    var legal = [st.cr ? 'سجل تجاري: ' + _e(st.cr) : '', st.tax ? 'رقم ضريبي: ' + _e(st.tax) : ''].filter(Boolean).join(' &nbsp;·&nbsp; ');
    return '<div class="inv-top"><div class="inv-store"><div class="inv-sname">' + _e(st.name || 'متجر Proton Egypt Official Group') + '</div>'
      + (infoLine ? '<div class="inv-sinfo">' + infoLine + '</div>' : '') + (legal ? '<div class="inv-sinfo">' + legal + '</div>' : '') + '</div>'
      + '<div class="inv-title"><div class="inv-t">' + title + '</div><div class="inv-no">' + _e(no || '—') + '</div></div></div>';
  }
  function docMeta(cells){
    return '<div class="inv-meta" style="grid-template-columns:repeat(' + cells.length + ',1fr)">' + cells.map(function(c){ return '<div><span>' + c[0] + '</span><b' + (c[2] ? ' dir="ltr"' : '') + '>' + c[1] + '</b></div>'; }).join('') + '</div>';
  }
  function docCust(o){
    return '<div class="inv-box"><div class="inv-h">بيانات العميل</div><div class="inv-grid">'
      + '<div><span>الاسم</span><b>' + _e(o.name || '') + '</b></div><div><span>رقم العضوية</span><b dir="ltr">' + _e(o.pid || '') + '</b></div>'
      + '<div><span>الموبايل</span><b dir="ltr">' + _e(o.phone || '') + '</b></div><div><span>المحافظة</span><b>' + _e(o.gov || '') + '</b></div>'
      + '<div class="w"><span>العنوان</span><b>' + _e(o.address || '') + '</b></div></div></div>';
  }
  function ordRef(o){ return _e(o.ordNo || ('#' + String(o.id || o.docId || '').slice(-6).toUpperCase())); }
  window._retDocHtml = function(o, st, kind){
    st = st || {};
    // إذن الإرجاع يعرض المطلوب والمتوقع وقت الإصدار (قبل المعاينة)
    var c = window._retCalc(kind === 'rma' ? Object.assign({}, o, { insp: null }) : o), rma = o.rma || {}, cn = o.cn || {}, insp = o.insp || {};
    var foot = function(no){ return '<div class="inv-foot">مستند صادر إلكترونياً من تطبيق Proton Egypt Official Group ولا يحتاج إلى توقيع · ' + _e(no || '') + '</div>'; };
    var reason = '<div class="inv-box"><div class="inv-h">سبب الإرجاع</div><div class="inv-kv"><span>السبب</span><b>' + _e(RREASON[o.returnReason] || '—') + '</b></div>'
      + (o.returnNote ? '<div class="inv-kv"><span>وصف العضو</span><b>' + _e(o.returnNote) + '</b></div>' : '') + '</div>';
    var sumBox = function(lbl){
      return '<div class="inv-sum"><div><span>قيمة الأصناف</span><b>' + money(c.items) + '</b></div>'
        + '<div><span>مصاريف الشحن' + (c.ship ? ' (تُرد — عيب/عدم مطابقة)' : (c.shipFee ? ' (' + window._retShipNote(c) + ')' : '')) + '</span><b>' + money(c.ship) + '</b></div>'
        + '<div class="t"><span>' + lbl + '</span><b>' + money(c.total) + '</b></div></div>';
    };
    if (kind === 'rma') {
      var rows = c.lines.map(function(l, i){
        return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(l.name) + (l.partNo ? '<small>' + _e(l.partNo) + '</small>' : '') + '</td><td>' + l.ordered + '</td><td><b>' + l.qty + '</b></td><td>' + money(l.price) + '</td><td><b>' + money(l.price * l.qty) + '</b></td></tr>';
      }).join('');
      return '<div class="inv-doc" dir="rtl">' + docHead(st, 'إذن إرجاع', rma.no)
        + docMeta([['تاريخ الإصدار', dt(rma.at)], ['رقم الطلب', ordRef(o), 1], ['بيان السعر', _e((o.inv && o.inv.no) || '—'), 1], ['تاريخ التسليم', dt(o.deliveredAt)]])
        + docCust(o)
        + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف</th><th>المطلوب</th><th>المرتجع</th><th>سعر الوحدة</th><th>القيمة</th></tr></thead><tbody>' + rows + '</tbody></table>'
        + '<div class="inv-two">' + reason + sumBox('المبلغ المتوقع رده').replace('class="inv-sum"', 'class="inv-sum" style="width:auto;margin:0 0 12px"') + '</div>'
        + '<div class="inv-box"><div class="inv-h">تعليمات التسليم للمندوب</div><div style="font-size:12.5px;line-height:1.9">'
        + '١. غلّف المنتج بعبوته الأصلية وكل مرفقاته، دون تركيب أو استخدام.<br>'
        + '٢. اكتب رقم الإذن <b dir="ltr">' + _e(rma.no || '') + '</b> على الطرد، وسلّمه للمندوب مع نسخة من هذا الإذن.<br>'
        + (rma.note ? '٣. ' + _e(rma.note) + '<br>' : '')
        + 'المبلغ أعلاه تقديري — المبلغ النهائي يُحدَّد بعد معاينة المنتج في المتجر ويصدر به إشعار دائن.</div></div>'
        + '<div class="inv-pol"><b>سياسة الإرجاع:</b> خلال 14 يوماً من التسليم بحالته الأصلية فقط · رسوم الشحن تُرد كاملة فقط إذا ثبت عيب مصنعي أو عدم مطابقة وأُرجع الطلب كاملاً، ولا تُرد في الإرجاع الجزئي · المنتج المرفوض بعد المعاينة يُعاد إلى العميل على حسابه بعد التواصل معه.</div>'
        + foot(rma.no) + '</div>';
    }
    if (kind === 'insp') {
      var rows2 = c.lines.map(function(l, i){
        var cc = COND[l.cond] || ['—', 0];
        return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(l.name) + (l.partNo ? '<small>' + _e(l.partNo) + '</small>' : '') + '</td><td>' + l.qty + '</td>'
          + '<td style="color:' + (cc[1] ? '#1f8a4c' : '#c0392b') + ';font-weight:800">' + cc[0] + (l.note ? '<br><small style="color:#666;font-weight:600">' + _e(l.note) + '</small>' : '') + '</td>'
          + '<td><b>' + l.acc + '</b></td><td>' + (l.rej ? '<b style="color:#c0392b">' + l.rej + '</b>' : '0') + '</td><td><b>' + money(l.acc * l.price) + '</b></td></tr>';
      }).join('');
      var dec = c.rej && c.acc ? 'قبول جزئي' : (c.acc ? 'قبول كامل' : 'رفض');
      return '<div class="inv-doc" dir="rtl">' + docHead(st, 'تقرير معاينة مرتجع', rma.no)
        + docMeta([['تاريخ المعاينة', dt(insp.at)], ['رقم الطلب', ordRef(o), 1], ['تاريخ استلام المرتجع', dt(o.returnReceivedAt)], ['القرار', dec]])
        + docCust(o)
        + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف</th><th>المرتجع</th><th>الحالة عند المعاينة</th><th>مقبول</th><th>مرفوض</th><th>القيمة المقبولة</th></tr></thead><tbody>' + rows2 + '</tbody></table>'
        + '<div class="inv-two">' + reason + sumBox('المبلغ المستحق رده').replace('class="inv-sum"', 'class="inv-sum" style="width:auto;margin:0 0 12px"') + '</div>'
        + (insp.note ? '<div class="inv-box"><div class="inv-h">ملاحظات المعاينة</div><div style="font-size:12.5px">' + _e(insp.note) + '</div></div>' : '')
        + (c.rej ? '<div class="inv-pol" style="background:#fdf0ee"><b>الأصناف المرفوضة (' + c.rej + '):</b> تُعاد إلى العميل على حسابه بعد التواصل معه وتوضيح سبب الرفض' + (insp.contactedAt ? ' — تم التواصل بتاريخ ' + dt(insp.contactedAt) : '') + '.</div>' : '')
        + foot(rma.no) + (c.rej && !c.acc ? '<div class="inv-stamp bad rd">مرفوض</div>' : (c.rej ? '<div class="inv-stamp ret rd">قبول جزئي</div>' : '<div class="inv-stamp ok rd">مقبول</div>')) + '</div>';
    }
    // cn — إشعار دائن / رد مبلغ (الأصناف المقبولة فقط)
    var acc = c.lines.filter(function(l){ return l.acc > 0; });
    var rows3 = acc.map(function(l, i){
      return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(l.name) + (l.partNo ? '<small>' + _e(l.partNo) + '</small>' : '') + '</td><td>' + l.acc + '</td><td>' + money(l.price) + '</td><td><b>' + money(l.acc * l.price) + '</b></td></tr>';
    }).join('');
    // الإشعار الصادر يعرض المبالغ المحفوظة وقت إصداره (لا يتغير بتعديل السياسة لاحقاً)
    var amt = cn.amount != null ? Number(cn.amount) : c.total;
    if (cn.items != null) c.items = Number(cn.items) || 0;
    if (cn.ship != null) { c.ship = Number(cn.ship) || 0; if (c.ship) c.shipWhy = ''; }
    return '<div class="inv-doc" dir="rtl">' + docHead(st, 'إشعار دائن', cn.no)
      + docMeta([['تاريخ الإصدار', dt(cn.at)], ['رقم الطلب', ordRef(o), 1], ['بيان السعر', _e((o.inv && o.inv.no) || '—'), 1], ['إذن الإرجاع', _e(rma.no || '—'), 1]])
      + docCust(o)
      + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف المرتجع</th><th>الكمية</th><th>سعر الوحدة</th><th>القيمة</th></tr></thead><tbody>' + rows3 + '</tbody></table>'
      + '<div class="inv-sum"><div><span>قيمة الأصناف المرتجعة</span><b>' + money(c.items) + '</b></div>'
      + '<div><span>مصاريف الشحن المستردة</span><b>' + money(c.ship) + '</b></div>'
      + '<div class="t"><span>إجمالي المبلغ المردود</span><b>' + money(amt) + '</b></div></div>'
      + '<div class="inv-box"><div class="inv-h">بيانات الرد</div><div class="inv-kv"><span>طريقة الرد</span><b>' + _e(RMETHOD[cn.method] || cn.method || '—') + '</b></div>'
      + (cn.ref ? '<div class="inv-kv"><span>مرجع العملية</span><b dir="ltr">' + _e(cn.ref) + '</b></div>' : '')
      + '<div class="inv-kv"><span>تاريخ الرد</span><b>' + dt(cn.at) + '</b></div></div>'
      + (c.rej ? '<div class="inv-pol"><b>ملاحظة:</b> ' + c.rej + ' صنف/قطعة لم تُقبل في المعاينة وتُعاد إلى العميل على حسابه — راجع تقرير المعاينة.</div>' : '')
      + (!c.ship && c.shipFee ? '<div class="inv-pol">رسوم الشحن (' + money(c.shipFee) + ') غير مستردة ' + (c.shipWhy === 'partial' ? 'لأن الإرجاع جزئي' : 'لعدم ثبوت عيب أو عدم مطابقة') + '، وفق سياسة الإرجاع.</div>' : '')
      + foot(cn.no) + '<div class="inv-stamp ok rd">تم الرد</div></div>';
  };

  // ══ r20: مستندات داخلية للمتجر — أمر تجهيز · تقرير مبيعات · ورقة جرد (الأدمن فقط) ══
  function sigs(a){ return '<div class="inv-sigs">' + a.map(function(x){ return '<div><span>' + x + '</span><i></i></div>'; }).join('') + '</div>'; }
  window._pickHtml = function(o, st){
    st = st || {};
    var os = o.orders || [], loc = o.loc || {}, multi = os.length > 1, agg = {}, keys = [];
    os.forEach(function(x){
      var ref = x.ordNo || ('#' + String(x.id || x.docId || '').slice(-6).toUpperCase());
      (x.items || []).forEach(function(it){
        var k = String(it.id), q = parseInt(it.qty) || 1;
        if (!agg[k]) { agg[k] = { name: it.name, partNo: it.partNo || '', loc: loc[it.id] || '', qty: 0, refs: [] }; keys.push(k); }
        agg[k].qty += q; agg[k].refs.push(ref + (q > 1 ? ' ×' + q : ''));
      });
    });
    keys.sort(function(a, b){ return String(agg[a].loc || '~').localeCompare(String(agg[b].loc || '~'), 'ar') || String(agg[a].name).localeCompare(String(agg[b].name), 'ar'); });
    var units = 0;
    var rows = keys.map(function(k, i){
      var a = agg[k]; units += a.qty;
      return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(a.name) + (a.partNo ? '<small>' + _e(a.partNo) + '</small>' : '') + '</td><td>' + (a.loc ? '<b>' + _e(a.loc) + '</b>' : '—') + '</td><td><b style="font-size:16px">' + a.qty + '</b></td>'
        + (multi ? '<td style="font-size:11px;direction:ltr">' + _e(a.refs.join(' · ')) + '</td>' : '') + '<td><span class="inv-box-chk"></span></td></tr>';
    }).join('');
    var x0 = os[0] || {};
    var cust = multi ? '<table class="inv-tbl"><thead><tr><th>#</th><th>الطلب</th><th>العضو</th><th>المحافظة</th><th>الدفع</th><th>القطع</th><th>تم</th></tr></thead><tbody>'
        + os.map(function(x, i){ var n = 0; (x.items || []).forEach(function(it){ n += parseInt(it.qty) || 1; }); return '<tr><td>' + (i + 1) + '</td><td dir="ltr"><b>' + _e(x.ordNo || ('#' + String(x.id || '').slice(-6).toUpperCase())) + '</b></td><td>' + _e(x.name || '') + '<br><small dir="ltr">' + _e(x.pid || '') + '</small></td><td>' + _e(x.gov || '') + '</td><td>' + _e(PAY[x.payMethod] || '') + (x.payMethod === 'cod' ? '<br><small>يُحصّل ' + money(x.finalTotal || x.total) + '</small>' : '') + '</td><td>' + n + '</td><td><span class="inv-box-chk"></span></td></tr>'; }).join('') + '</tbody></table>'
      : docCust(x0) + (x0.notes ? '<div class="inv-box"><div class="inv-h">ملاحظات العضو</div><div style="font-size:12.5px">' + _e(x0.notes) + '</div></div>' : '')
        + '<div class="inv-two"><div class="inv-box"><div class="inv-h">الدفع</div><div class="inv-kv"><span>الطريقة</span><b>' + _e(PAY[x0.payMethod] || '') + '</b></div>' + (x0.payMethod === 'cod' ? '<div class="inv-kv"><span>يُحصّل من العميل</span><b>' + money(x0.finalTotal || x0.total) + '</b></div>' : '<div class="inv-kv"><span>الحالة</span><b>مدفوع</b></div>') + '</div>'
        + '<div class="inv-box"><div class="inv-h">مع الطرد</div><div style="font-size:12.5px;line-height:1.9">☐ بيان السعر (يصدر عند التسليم للمندوب)<br>☐ التغليف بالعبوة الأصلية<br>☐ كتابة رقم الطلب على الطرد</div></div></div>';
    return '<div class="inv-doc" dir="rtl">' + docHead(st, 'أمر تجهيز', o.no)
      + docMeta([['تاريخ الإصدار', dt(o.at)], [multi ? 'عدد الطلبات' : 'رقم الطلب', multi ? String(os.length) : ordRef(x0), !multi], ['عدد الأصناف', String(keys.length)], ['إجمالي القطع', String(units)]])
      + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف</th><th>مكان التخزين</th><th>الكمية</th>' + (multi ? '<th>الطلبات</th>' : '') + '<th>تم</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + cust + sigs(['جهّزه', 'راجعه', 'التاريخ / الوقت'])
      + '<div class="inv-foot">مستند داخلي للمتجر — لا يُسلَّم للعميل · ' + _e(o.no || '') + '</div></div>';
  };
  window._repHtml = function(r, st){
    st = st || {}; var k = r.k || {}, pipe = r.pipe || { active:{n:0,a:0}, retPending:{n:0,a:0}, refundDue:{n:0,a:0} }, sk = r.stock || {};
    var neg = function(v){ return v ? '− ' + money(v) : money(0); };
    var kv = function(l, v, c){ return '<div' + (c ? ' class="' + c + '"' : '') + '><span>' + l + '</span><b>' + v + '</b></div>'; };
    var box = function(t, inner){ return '<div><div class="inv-h">' + t + '</div><div class="inv-sum" style="width:auto;margin:0 0 12px">' + inner + '</div></div>'; };
    var tbl = function(h, rows){ return '<table class="inv-tbl"><thead><tr>' + h.map(function(x){ return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows.length ? rows.join('') : '<tr><td colspan="' + h.length + '">لا توجد بيانات</td></tr>') + '</tbody></table>'; };
    var checks = (k.checks || []), okAll = checks.every(function(c){ return c[1]; });
    return '<div class="inv-doc" dir="rtl">' + docHead(st, 'تقرير المبيعات', (r.from ? new Date(r.from).toLocaleDateString('en-CA') : '…') + ' → ' + new Date((r.to || Date.now()) - 1).toLocaleDateString('en-CA'))
      + docMeta([['الفترة', _e(r.label)], ['طلبات مُسلّمة', String(k.count || 0)], ['تاريخ التقرير', dt(r.at)], ['تدقيق الحسابات', okAll ? '✔ متطابق' : '✖ راجِع']])
      + '<div class="inv-two">'
      + box('المبيعات (قيمة الأصناف فقط)', kv('المبيعات بسعر القائمة', money(k.list)) + kv('(−) الخصومات', neg(k.disc), 'g') + kv('= المبيعات بعد الخصم', money(k.sales)) + kv('(−) مرتجعات المبيعات (' + (k.retCount || 0) + ')', neg(k.retItems)) + '<div class="t"><span>صافي المبيعات</span><b>' + money(k.netSales) + '</b></div>')
      + box('مجمل الربح', kv('صافي المبيعات', money(k.netSales)) + kv('(−) تكلفة الأصناف المباعة', neg(k.cogsSold)) + kv('(+) تكلفة المرتجعات المقبولة', money(k.cogsRet), 'g') + kv('(−) خسارة مرتجعات معيبة', neg(k.defectLoss)) + '<div class="t"><span>مجمل الربح' + (k.netSales ? ' · ' + k.margin + '%' : '') + '</span><b>' + money(k.gross) + '</b></div>')
      + '</div>'
      + (k.costComplete ? '' : '<div class="inv-pol" style="background:#fdf6e6"><b>تنبيه:</b> ' + k.noCostUnits + ' قطعة مباعة بدون سعر تكلفة (' + _e((r.noCost || []).join('، ')) + ') — مجمل الربح غير مكتمل.</div>')
      + '<div class="inv-two">'
      + box('الشحن — أمانة لشركة الشحن (ليس إيراداً)', kv('شحن محصّل', money(k.shipIn)) + kv('(−) شحن مردود', neg(k.shipOut)) + kv('= صافي الشحن', money(k.shipNet)))
      + box('التحصيل النقدي', kv('المحصّل (أصناف + شحن)', money(k.cashIn)) + kv('(−) المردود للعملاء', neg(k.refundTotal)) + kv('= صافي النقدية', money(k.cashNet)) + kv('متوسط الطلب (بدون شحن)', money(k.avg)) + kv('نسبة المرتجعات من المبيعات', k.retRate + '%'))
      + '</div>'
      + '<div class="inv-h">المنتجات</div>' + tbl(['#', 'الصنف', 'مباع', 'مرتجع', 'صافي المبيعات', 'التكلفة', 'الربح'], (r.top || []).slice(0, 25).map(function(p, i){ return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(p.name) + (p.partNo ? '<small>' + _e(p.partNo) + '</small>' : '') + '</td><td>' + p.qty + '</td><td>' + (p.ret || 0) + '</td><td><b>' + money(p.sales) + '</b></td><td>' + (p.hasCost ? money(p.cogs) : '—') + '</td><td>' + (p.hasCost ? '<b>' + money(p.profit) + '</b>' : '—') + '</td></tr>'; }))
      + '<div class="inv-two"><div><div class="inv-h">طرق الدفع (بدون الشحن)</div>' + tbl(['الطريقة', 'طلبات', 'المبيعات'], (r.pay || []).map(function(x){ return '<tr><td>' + _e(x.k) + '</td><td>' + x.n + '</td><td>' + money(x.a) + '</td></tr>'; })) + '</div>'
      + '<div><div class="inv-h">المحافظات (بدون الشحن)</div>' + tbl(['المحافظة', 'طلبات', 'المبيعات'], (r.gov || []).slice(0, 12).map(function(x){ return '<tr><td>' + _e(x.k) + '</td><td>' + x.n + '</td><td>' + money(x.a) + '</td></tr>'; })) + '</div></div>'
      + '<div class="inv-pol"><b>لا تُحتسب مبيعات (للمتابعة):</b> طلبات جارية ' + pipe.active.n + ' بقيمة ' + money(pipe.active.a) + ' · مرتجعات قيد المعالجة ' + pipe.retPending.n + ' بقيمة ' + money(pipe.retPending.a) + ' · مبالغ مطلوب ردّها ' + money(pipe.refundDue.a)
      + '<br><b>المخزون الحالي (أصول):</b> ' + (sk.units || 0) + ' قطعة · بسعر التكلفة ' + money(sk.costValue) + ' · بسعر البيع ' + money(sk.value) + ' · منخفض/نافد ' + ((sk.low || []).length) + ' صنف.</div>'
      + '<div class="inv-pol"><b>أساس الحساب:</b> المبيعات = الطلبات المُسلّمة فعلياً بتاريخ التسليم، بقيمة الأصناف بعد الخصم · مصاريف الشحن خارج المبيعات والربح · المرتجعات بتاريخ إشعار الدائن · التكلفة بسعر التكلفة الحالي المسجّل؛ المرتجع المعيب تبقى تكلفته خسارة.'
      + '<br><b>تدقيق:</b> ' + checks.map(function(c){ return (c[1] ? '✔ ' : '✖ ') + _e(c[0]); }).join(' · ') + '</div>'
      + '<div class="inv-foot">تقرير داخلي صادر من تطبيق Proton Egypt Official Group</div></div>';
  };
  window._stockHtml = function(o, st){
    st = st || {}; var val = 0, units = 0;
    var rows = (o.items || []).map(function(x, i){
      val += x.price * Math.max(0, x.stock); units += Math.max(0, x.stock);
      var c = x.stock <= 0 ? '#c0392b' : (x.stock <= x.min ? '#b7791f' : '#1b1b1b');
      return '<tr><td>' + (i + 1) + '</td><td class="nm">' + _e(x.name) + (x.partNo ? '<small>' + _e(x.partNo) + '</small>' : '') + (x.active ? '' : '<small style="color:#b7791f">مخفي</small>') + '</td><td>' + _e(x.loc || '—') + '</td><td><b style="color:' + c + '">' + x.stock + '</b></td><td>' + x.min + '</td><td><span class="inv-box-line"></span></td><td><span class="inv-box-line"></span></td></tr>';
    }).join('');
    return '<div class="inv-doc" dir="rtl">' + docHead(st, 'ورقة جرد المخزون', o.no)
      + docMeta([['التاريخ', dt(o.at)], ['عدد الأصناف', String((o.items || []).length)], ['إجمالي القطع', String(units)], ['القيمة بسعر البيع', money(val)]])
      + '<table class="inv-tbl"><thead><tr><th>#</th><th>الصنف</th><th>المكان</th><th>بالنظام</th><th>حد التنبيه</th><th>الفعلي</th><th>الفرق</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '<div class="inv-pol">بعد الجرد: صحّح الكمية من «تعديل المنتج» — يُسجَّل الفرق تلقائياً في «حركة المخزون» كتعديل يدوي/جرد.</div>'
      + sigs(['قام بالجرد', 'راجعه', 'التاريخ']) + '<div class="inv-foot">مستند داخلي للمتجر · ' + _e(o.no || '') + '</div></div>';
  };

  var CSS = '.inv-doc{position:relative;width:760px;box-sizing:border-box;background:#fff;color:#1b1b1b;font-family:Cairo,Tahoma,sans-serif;padding:34px 36px 26px;border-top:8px solid #C9A84C;line-height:1.6;letter-spacing:0}'
    + '.inv-doc *{letter-spacing:0 !important}'
    + '.inv-top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:14px;border-bottom:2px solid #eee}'
    + '.inv-sname{font-size:22px;font-weight:900;color:#7a5c12}.inv-sinfo{font-size:12px;color:#555;margin-top:3px}'
    + '.inv-title{text-align:left}.inv-t{font-size:26px;font-weight:900;color:#1b1b1b}.inv-no{font-size:15px;font-weight:800;color:#7a5c12;direction:ltr;font-family:Consolas,monospace}'
    + '.inv-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}.inv-meta div,.inv-grid div{background:#faf7ef;border:1px solid #efe6cc;border-radius:8px;padding:7px 10px}'
    + '.inv-meta span,.inv-grid span,.inv-kv span{display:block;font-size:11px;color:#8a7a52}.inv-meta b,.inv-grid b{font-size:13.5px}'
    + '.inv-box{border:1px solid #e6e1d2;border-radius:10px;padding:10px 12px;margin-bottom:12px}.inv-h{font-size:13px;font-weight:900;color:#7a5c12;margin-bottom:8px}'
    + '.inv-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.inv-grid .w{grid-column:1/-1}'
    + '.inv-tbl{width:100%;border-collapse:collapse;margin:4px 0 12px;font-size:13px}.inv-tbl th{background:#1b1b1b;color:#E2C472;padding:8px 6px;font-weight:800}'
    + '.inv-tbl td{border-bottom:1px solid #eee;padding:8px 6px;text-align:center;vertical-align:middle}.inv-tbl td.nm{text-align:right;font-weight:700}.inv-tbl td.nm small{display:block;color:#888;font-weight:600;direction:ltr;text-align:right}'
    + '.inv-tbl s{color:#999;font-size:11.5px}'
    + '.inv-sum{margin-right:auto;width:330px;margin-bottom:12px}.inv-sum div{display:flex;justify-content:space-between;padding:5px 2px;font-size:13.5px;border-bottom:1px dashed #e5e5e5}'
    + '.inv-sum .g b{color:#1f8a4c}.inv-sum .t{border:none;background:#1b1b1b;color:#fff;border-radius:8px;padding:9px 12px;margin-top:6px;font-size:15px}.inv-sum .t b{color:#E2C472;font-size:17px}'
    + '.inv-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.inv-two .inv-box{margin-bottom:12px}.inv-kv{display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:3px 0}.inv-kv span{display:inline;font-size:12px}'
    + '.inv-pol{font-size:11.5px;color:#555;background:#f6f6f6;border-radius:8px;padding:8px 10px;margin-bottom:8px}.inv-note{font-size:12px;color:#444;margin-bottom:8px}'
    + '.inv-foot{font-size:10.5px;color:#999;text-align:center;border-top:1px solid #eee;padding-top:8px}'
    + '.inv-stamp{position:absolute;top:auto;bottom:250px;left:60px;transform:rotate(-14deg);border:3px solid;border-radius:12px;padding:6px 16px;font-size:22px;font-weight:900;text-align:center;opacity:.75;line-height:1.3}'
    + '.inv-sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:18px 0 12px}.inv-sigs div{font-size:12px;color:#555}.inv-sigs i{display:block;border-bottom:1px solid #999;height:28px}'
    + '.inv-box-chk{display:inline-block;width:18px;height:18px;border:2px solid #777;border-radius:4px}.inv-box-line{display:inline-block;width:46px;border-bottom:1px solid #999;height:18px}'
    + '.inv-two>div>.inv-tbl{margin-top:0}'
    + '.inv-stamp.rd{bottom:auto;top:30px;left:270px;font-size:19px;padding:5px 14px}'
    + '.inv-stamp small{font-size:12px}.inv-stamp.ok{color:#1f8a4c;border-color:#1f8a4c}.inv-stamp.ret{color:#b7791f;border-color:#b7791f}.inv-stamp.bad{color:#c0392b;border-color:#c0392b}'
    + '#inv-ov{position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,.85);display:none;flex-direction:column;align-items:center;padding:0;font-family:Cairo,sans-serif;direction:rtl}'
    + '#inv-ov .inv-bar{width:100%;max-width:820px;box-sizing:border-box;display:flex;gap:8px;padding:10px 12px;background:#111;border-bottom:1px solid rgba(201,168,76,.3)}'
    + '#inv-ov .inv-bar button{flex:1;padding:11px 6px;border-radius:12px;border:1px solid rgba(201,168,76,.4);background:rgba(201,168,76,.1);color:#E2C472;font-family:Cairo,sans-serif;font-size:13px;font-weight:800;cursor:pointer}'
    + '#inv-ov .inv-bar button.x{flex:0 0 46px;color:#ccc;border-color:rgba(255,255,255,.2);background:transparent}'
    + '#inv-ov .inv-scroll{flex:1;width:100%;overflow:auto;-webkit-overflow-scrolling:touch;padding:14px 0 30px}'
    + '#inv-ov .inv-wrap{margin:0 auto;transform-origin:top center}';
  function ensure(){
    if (document.getElementById('inv-ov')) return;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    var o = document.createElement('div'); o.id = 'inv-ov'; o.className = 'modal-overlay';
    o.innerHTML = '<div class="inv-bar"><button onclick="window._invSave(\'png\')">🖼️ حفظ صورة</button><button onclick="window._invSave(\'pdf\')">📄 حفظ PDF</button><button class="x" onclick="document.getElementById(\'inv-ov\').style.display=\'none\'">✕</button></div><div class="inv-scroll"><div class="inv-wrap" id="inv-wrap"></div></div>';
    document.body.appendChild(o);
  }
  var cur = null;
  function docHtml(c){
    if (c.kind === 'pick') return window._pickHtml(c.o, c.st);
    if (c.kind === 'report') return window._repHtml(c.o, c.st);
    if (c.kind === 'stock') return window._stockHtml(c.o, c.st);
    return (c.kind && c.kind !== 'inv') ? window._retDocHtml(c.o, c.st, c.kind) : window._invHtml(c.o, c.st);
  }
  function docNo(c){ var o = c.o; if (c.kind === 'pick' || c.kind === 'stock') return o.no; if (c.kind === 'report') return 'REPORT-' + new Date(o.from || Date.now()).toLocaleDateString('en-CA') + '-' + new Date((o.to || Date.now()) - 1).toLocaleDateString('en-CA'); return c.kind === 'rma' ? (o.rma && o.rma.no) : c.kind === 'insp' ? ((o.rma && o.rma.no) ? o.rma.no + '-INSP' : '') : c.kind === 'cn' ? (o.cn && o.cn.no) : (o.inv && o.inv.no); }
  window._invOpen = function(o, st, kind){
    ensure(); cur = { o: o, st: st, kind: kind || 'inv' };
    var w = document.getElementById('inv-wrap');
    w.innerHTML = '<div id="inv-in">' + docHtml(cur) + '</div>';
    var ov = document.getElementById('inv-ov'); ov.style.display = 'flex';
    var k = Math.min(1, (window.innerWidth - 16) / 760), inn = document.getElementById('inv-in');
    inn.style.cssText = 'width:760px;transform:scale(' + k + ');transform-origin:0 0;position:absolute;top:0;left:0';
    w.style.cssText = 'position:relative;overflow:hidden;margin:0 auto;width:' + Math.round(760 * k) + 'px;height:' + Math.ceil(inn.offsetHeight * k) + 'px;box-shadow:0 6px 30px rgba(0,0,0,.5)';
  };
  async function capture(){
    await h2c();
    var tmp = document.createElement('div');
    tmp.style.cssText = 'position:fixed;left:-10000px;top:0;width:760px;background:#fff';
    tmp.innerHTML = docHtml(cur);
    document.body.appendChild(tmp);
    try { return await window.html2canvas(tmp.firstChild, { scale: 2, backgroundColor: '#ffffff' }); }
    finally { tmp.remove(); }
  }
  function say(m){ try { (window.showToast || function(){})(m); } catch(e) {} }
  window._invSave = async function(kind){
    if (!cur) return;
    var name = String(docNo(cur) || 'doc').replace(/[^A-Za-z0-9-]/g, '');
    try {
      say('⏳ جارٍ تجهيز الملف…');
      var c = await capture();
      var a = document.createElement('a');
      if (kind === 'pdf') {
        await jspdf();
        var pdf = new window.jspdf.jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
        var pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 20;
        var iw = pw - m * 2, ih = c.height * iw / c.width, img = c.toDataURL('image/jpeg', 0.92);
        var y = 0;
        while (y < ih) { if (y > 0) pdf.addPage(); pdf.addImage(img, 'JPEG', m, m - y, iw, ih); y += ph - m * 2; }
        a.href = pdf.output('datauristring'); a.download = name + '.pdf';
      } else { a.href = c.toDataURL('image/png'); a.download = name + '.png'; }
      document.body.appendChild(a); a.click(); a.remove();
      say('✅ تم الحفظ');
    } catch(e) { say('تعذّر الحفظ — تحقّق من الاتصال أو استخدم لقطة الشاشة'); }
  };
})();

window.__peLazy_store = 'v2.0';
