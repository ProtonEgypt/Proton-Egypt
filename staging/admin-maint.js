/* PE-LAZY:maint build v2.2 — قسم «🔧 الصيانة» في لوحة التحكم (مرجع للأدمن والمساعدين): حاسبة صيانة بدون حفظ + لوحة الفيوزات لكل الموديلات. يُحمَّل عند أول فتح
   - لا يقرأ ولا يكتب أي شيء في Firestore، ولا يحفظ أي شيء على الجهاز (كل فتح للصفحة يبدأ فاضي).
   - بيانات الحاسبة منسوخة من حاسبة الأعضاء في apply.html (r28 / r50–r53 / r63): أي تعديل في مواعيد الصيانة هناك لازم يتعدّل هنا كمان.
   - الفيوزات: نفس ملف fuse.js بتاع الأعضاء (يُحمَّل من نفس الموقع) — أي علبة جديدة تظهر هنا تلقائياً. */
(function(){
'use strict';

// ── بيانات الحاسبة (نسخة من apply.html) ──
function OFF(d){ var y = parseInt(d && d.year, 10) || 0; return !!d && d.model === 'saga' && y >= 2024 && y <= 2027; }
function isWar(d){ return !!d && d.model === 'saga' && (parseInt(d.year, 10) || 0) >= 2028; }
var PARTS = [
  { id:'oil',   icon:'🛢️', name:'زيت وفلتر المحرك', life:function(d){ return OFF(d) ? 10000 : (d.oilType === 'semi' ? 5000 : 10000); }, mo:function(d){ return OFF(d) ? 6 : 0; }, note:'غيّر فلتر الزيت مع كل غيار زيت' },
  { id:'air',   icon:'💨', name:'فلتر الهواء + البنزين', life:function(){ return 20000; }, mo:function(d){ return OFF(d) ? 12 : 0; } },
  { id:'spark', icon:'⚡', name:'شمعات الاحتراق (بوجيهات)', life:function(d){ return OFF(d) ? 20000 : (d.sparkType === 'iridium' ? 60000 : 30000); }, mo:function(d){ return OFF(d) ? 12 : 0; } },
  { id:'trans', icon:'⚙️', name:'زيت الفتيس', life:function(d){ return OFF(d) ? 60000 : 40000; }, mo:function(d){ return OFF(d) ? 36 : 0; }, note:'المواصفة حسب الفتيس: ATF SP3 / CVT Fluid / GL-4' },
  { id:'belt',  icon:'🔗', name:'طقم سير الكاتينة', life:function(d){ return OFF(d) ? 100000 : 60000; }, mo:function(d){ return OFF(d) ? 60 : 0; }, vital:true, note:'قطعة حيوية — انقطاعها قد يتلف المحرك. استخدم نوعاً يابانياً معتمداً' },
  { id:'ps',    icon:'🔧', name:'زيت الباور', life:function(){ return 40000; }, mo:function(){ return 24; }, only:OFF },
  { id:'cool',  icon:'🌡️', name:'سائل تبريد المحرك', life:function(){ return 40000; }, mo:function(){ return 24; }, only:OFF },
  { id:'brake', icon:'🛑', name:'سائل الفرامل', life:function(){ return 40000; }, mo:function(){ return 24; }, only:OFF },
  { id:'drive', icon:'➰', name:'سير الإدارة (المجموعات)', life:function(){ return 100000; }, mo:function(){ return 60; }, only:OFF }
];
var CHECKS = [
  { icon:'🛑', t:'منظومة الفرامل', d:'تيل أمامي/خلفي (أقل من 3 مم = تغيير فوري) + زيت الفرامل + الخراطيم' },
  { icon:'🛞', t:'العفشة والتعليق', d:'جلب المقصات، كاوتش الكوالين، المساعدين' },
  { icon:'🌡️', t:'دورة التبريد', d:'مستوى مياه الرادياتير والخراطيم — مهم جداً لمحركات Campro والتوربو' },
  { icon:'🔗', t:'السيور الخارجية', d:'تأكد من عدم وجود تشققات في سير المجموعات' }
];
function sagaItems(m){
  var a = ['زيت المحرك + فلتر الزيت + وردة طبة الزيت'];
  if (m % 20000 === 0) a.push('فلتر البنزين', 'فلتر الهواء', 'شمعات الاحتراق (البوجيهات)');
  if (m % 40000 === 0) a.push('زيت الباور', 'سائل تبريد المحرك', 'سائل الفرامل');
  if (m % 60000 === 0) a.push('زيت الفتيس');
  if (m % 100000 === 0) a.push('سير الإدارة (المجموعات)', 'طقم سير الكاتينة');
  return a;
}
var REF_ROWS = [
  ['ENGINE OIL', 'زيت محرك', 10], ['ENGINE OIL FILTER', 'فلتر زيت محرك', 10], ['DRN PLUG WASHER', 'وردة طبة زيت', 10],
  ['FUEL FILTER', 'فلتر البنزين', 20], ['AIR FILTER', 'فلتر هواء', 20], ['CABIN FILTER', 'فلتر التكييف', 0],
  ['POWER STEERING FLUID', 'زيت باور', 40], ['TRANSMISSION OIL', 'زيت فتيس', 60], ['SPARK PLUGS', 'شمعة الإحتراق (البوجيهات)', 20],
  ['DRIVE BELT', 'سير إدارة', 100], ['TIMING BELT KIT', 'طقم سير كاتينة', 100], ['ENGINE COOLANT', 'سائل تبريد المحرك', 40],
  ['BRAKE FLUID', 'سائل الفرامل', 40], ['ADDS-ON', 'الإضافات', -1]
];
var TR = { at:'أوتوماتيك AT', manual:'مانيوال', cvt:'CVT' };

// ── الموديلات (للاختيار الحر — غير مرتبطة بأي عضو). سنين الساجا = الموجودة في مصر فقط ──
function range(a, b){ var o = []; for (var y = b; y >= a; y--) o.push(y); return o; }
var MODELS = {
  gen2:    { label:'Gen-2', fuse:'Proton Gen-2', calc:'gen2', years:range(2006, 2016), trans:['at','manual'] },
  persona: { label:'Persona', fuse:'Proton Persona', calc:'gen2', years:range(2008, 2016), trans:['at','manual'] },
  saga:    { label:'Saga', fuse:'Proton SAGA', calc:'saga', years:range(2019, 2026).concat(range(2010, 2014)), trans:['at','manual'] },
  preve:   { label:'Preve / Exora', fuse:'Proton Preve / Exora', calc:'preve', years:[], trans:['cvt'] }
};

var S = { tab:'calc', model:'', year:'', trans:'', oil:'full', spark:'normal', odo:'' };
function $(i){ return document.getElementById(i); }
function E(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function km(n){ return (Number(n) || 0).toLocaleString('ar-EG'); }

var CSS = '#mt-root{max-width:760px;margin:0 auto;direction:rtl}'
 + '.mt-seg{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 12px}.mt-seg button{padding:12px 8px;border-radius:14px;border:1px solid rgba(201,168,76,.35);background:rgba(255,255,255,.03);color:#e9dcb9;font:800 14px Cairo,sans-serif;cursor:pointer}.mt-seg button.on{background:linear-gradient(135deg,#C9A84C,#a8873a);color:#1a1400;border-color:transparent}'
 + '.mt-card{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.09);border-radius:16px;padding:14px;margin:0 0 12px}'
 + '.mt-t{font-weight:900;color:#E2C472;font-size:15px;margin-bottom:4px}.mt-s{font-size:12.5px;color:rgba(237,224,196,.7);line-height:1.8}'
 + '.mt-g{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.mt-g>div{min-width:0}'
 + '.mt-card label{display:block;font-size:12px;font-weight:800;color:rgba(237,224,196,.75);margin:8px 0 4px}'
 + '.mt-card select,.mt-card input{width:100%;box-sizing:border-box;min-height:44px;padding:8px 12px;border-radius:12px;border:1px solid rgba(201,168,76,.35);background:#14141c;color:#fff;font:700 14px Cairo,sans-serif}'
 + '.mt-btn{width:100%;margin-top:12px;padding:12px;border:none;border-radius:14px;background:linear-gradient(135deg,#C9A84C,#a8873a);color:#1a1400;font:900 15px Cairo,sans-serif;cursor:pointer}'
 + '.mt-btn.ghost{background:transparent;border:1px solid rgba(201,168,76,.45);color:#E2C472}'
 + '.mt-note{font-size:12px;line-height:1.8;color:#cfe3ff;background:rgba(80,140,255,.08);border:1px solid rgba(80,140,255,.3);border-radius:12px;padding:8px 12px;margin-top:10px}'
 + '.mt-next{border:1.5px solid rgba(46,204,113,.45);background:linear-gradient(170deg,rgba(46,204,113,.09),rgba(46,204,113,.02))}'
 + '.mt-next2{border:1px dashed rgba(201,168,76,.45)}'
 + '.mt-km{font-size:17px;font-weight:900;color:#fff}.mt-rem{font-size:13px;font-weight:800;color:#7ef0b0;margin-top:2px}'
 + '.mt-li{font-size:13px;line-height:1.95;color:rgba(237,224,196,.92);margin-top:6px}'
 + '.mt-tbl{width:100%;border-collapse:collapse;font-size:12.5px}.mt-tbl th,.mt-tbl td{padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.07);text-align:right}.mt-tbl th{color:rgba(237,224,196,.6);font-weight:800}.mt-tbl td b{color:#fff}.mt-tbl tr.due td{background:rgba(46,204,113,.08)}.mt-tbl tr.vital td:first-child{color:#ff9e95}'
 + '.mt-war{border:1.5px solid rgba(255,183,77,.6);background:linear-gradient(170deg,rgba(255,159,28,.1),rgba(255,159,28,.03))}'
 + '.mt-chk{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)}.mt-chk:last-child{border:none}.mt-chk i{font-style:normal;font-size:20px}.mt-chk b{display:block;color:#fff;font-size:13.5px}.mt-chk p{margin:2px 0 0;font-size:12px;color:rgba(237,224,196,.7);line-height:1.7}'
 + '.mt-ref{overflow-x:auto;-webkit-overflow-scrolling:touch;margin-top:8px;border-radius:12px;border:1px solid rgba(255,255,255,.08)}.mt-ref table{border-collapse:collapse;font-size:11px;direction:ltr;background:#101016}.mt-ref th,.mt-ref td{border:1px solid rgba(255,255,255,.08);padding:4px 6px;text-align:center;white-space:nowrap;color:#ddd}.mt-ref .lb{position:sticky;left:0;background:#1b1b24;text-align:left;min-width:120px}.mt-ref .lb i{display:block;font-style:normal;color:#E2C472;direction:rtl;text-align:left}.mt-ref .nx{background:rgba(46,204,113,.18)}.mt-ref .ck::before{content:"✔";color:#2ecc71;font-weight:900}.mt-ref .bx::before{content:"☐";color:#aaa}'
 + '.mt-fz-pick{display:flex;flex-wrap:wrap;gap:8px}.mt-fz-pick select{flex:1;min-width:140px}'
 + '@media(max-width:420px){.mt-g{grid-template-columns:1fr}}';
function ensureCss(){ if ($('mt-css')) return; var s = document.createElement('style'); s.id = 'mt-css'; s.textContent = CSS; document.head.appendChild(s); }

function modelOpts(sel){ return '<option value="">— اختر الموديل —</option>' + Object.keys(MODELS).map(function(k){ return '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>Proton ' + E(MODELS[k].label) + '</option>'; }).join(''); }
function yearOpts(m, sel){ var M = MODELS[m]; if (!M || !M.years.length) return '<option value="">—</option>'; return '<option value="">— اختر السنة —</option>' + M.years.map(function(y){ return '<option value="' + y + '"' + (String(sel) === String(y) ? ' selected' : '') + '>' + y + '</option>'; }).join(''); }
function transOpts(m, sel){ var M = MODELS[m]; if (!M) return '<option value="">— اختر الموديل أولاً —</option>'; return M.trans.map(function(k){ return '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>' + TR[k] + '</option>'; }).join(''); }

function render(){
  var R = $('mt-root'); if (!R) return; ensureCss();
  R.innerHTML = '<div class="mt-seg"><button class="' + (S.tab === 'calc' ? 'on' : '') + '" onclick="window._mtTab(\'calc\')">🧮 حاسبة الصيانة</button><button class="' + (S.tab === 'fuse' ? 'on' : '') + '" onclick="window._mtTab(\'fuse\')">🔌 الفيوزات</button></div>'
    + (S.tab === 'calc' ? calcForm() + '<div id="mt-out"></div>' : fuseHead() + '<div id="mt-fuse"></div>');
  if (S.tab === 'fuse') mountFuse();
}

// ══ 1) حاسبة الصيانة — بدون أي حفظ ══
function calcForm(){
  var M = MODELS[S.model], cm = M ? M.calc : '', d = { model:cm, year:S.year };
  var off = OFF(d);
  return '<div class="mt-card"><div class="mt-t">🧮 حاسبة الصيانة</div><div class="mt-s">اختار الموديل واكتب قراءة العداد — النتيجة للاستفسارات فقط، <b>ومفيش أي حاجة بتتحفظ</b>.</div>'
    + '<div class="mt-g"><div><label>الموديل</label><select id="mt-model" onchange="window._mtModel(this.value)">' + modelOpts(S.model) + '</select></div>'
    + '<div><label>سنة الموديل</label><select id="mt-year" onchange="window._mtSet(\'year\',this.value)"' + (M && M.years.length ? '' : ' disabled') + '>' + yearOpts(S.model, S.year) + '</select></div>'
    + '<div><label>ناقل الحركة</label><select id="mt-trans" onchange="window._mtSet(\'trans\',this.value)">' + transOpts(S.model, S.trans) + '</select></div>'
    + '<div><label>قراءة العداد (كم)</label><input id="mt-odo" type="number" inputmode="numeric" dir="ltr" placeholder="مثال: 37000" value="' + E(S.odo) + '" oninput="window._mtSet(\'odo\',this.value,1)"></div>'
    + (off ? '' : '<div><label>نوع زيت المحرك</label><select id="mt-oil" onchange="window._mtSet(\'oil\',this.value)"><option value="full"' + (S.oil !== 'semi' ? ' selected' : '') + '>تخليقي (10,000 كم)</option><option value="semi"' + (S.oil === 'semi' ? ' selected' : '') + '>معدني/نصف (5,000 كم)</option></select></div>'
      + '<div><label>نوع البوجيهات</label><select id="mt-spark" onchange="window._mtSet(\'spark\',this.value)"><option value="normal"' + (S.spark !== 'iridium' ? ' selected' : '') + '>عادي (30,000 كم)</option><option value="iridium"' + (S.spark === 'iridium' ? ' selected' : '') + '>إيريديوم (60,000 كم)</option></select></div>')
    + '</div>'
    + (off ? '<div class="mt-note">📘 ساجا ' + E(S.year) + ': المواعيد حسب <b>جدول الصيانات المعتمد من التوكيل</b> (كل 10,000 كم أو 6 شهور — أيهما أسبق).</div>' : '')
    + '<button class="mt-btn" onclick="window._mtCalc()">🔎 اعرض الصيانة المطلوبة</button>'
    + '<button class="mt-btn ghost" onclick="window._mtReset()">↺ مسح وبدء من جديد</button></div>';
}
function nextDue(odo, life){ return odo > 0 ? Math.ceil(odo / life) * life : life; }
function calcOut(){
  var M = MODELS[S.model], odo = Math.max(0, Math.min(2000000, parseInt(S.odo, 10) || 0));
  var d = { model:M.calc, year:parseInt(S.year, 10) || 0, trans:S.trans, oilType:S.oil, sparkType:S.spark };
  var head = '<div class="mt-card"><div class="mt-t">🚗 Proton ' + E(M.label) + (d.year ? ' ' + d.year : '') + ' · ' + E(TR[d.trans] || '') + '</div><div class="mt-s">العداد: <b style="color:#fff">' + km(odo) + ' كم</b>' + (OFF(d) ? ' · 📘 جدول التوكيل' : ' · زيت ' + (d.oilType === 'semi' ? 'معدني/نصف' : 'تخليقي') + ' · بوجيهات ' + (d.sparkType === 'iridium' ? 'إيريديوم' : 'عادي')) + '</div></div>';
  if (isWar(d)) return head + '<div class="mt-card mt-war"><div class="mt-t" style="color:#FFCC80">🆕 ساجا ' + d.year + '</div><div class="mt-s">جدول الصيانات المعتمد المتاح يخص موديلات 2024 – 2027 فقط — الالتزام بكتيب الضمان ومراكز خدمة التوكيل.</div></div>';
  var h = head;
  if (OFF(d)) {
    var m1 = Math.max(10000, Math.floor((odo - 1) / 10000) * 10000 + 10000), m2 = m1 + 10000;
    h += '<div class="mt-card mt-war"><div class="mt-t" style="color:#FFCC80">🛡️ ساجا ' + d.year + ' — داخل فترة ضمان الوكيل</div><div class="mt-s">المواعيد مطابقة لجدول الصيانات المعتمد من التوكيل (كل 10,000 كم أو 6 شهور — أيهما أسبق). للحفاظ على الضمان تتنفّذ الصيانات في مراكز خدمة التوكيل المعتمدة.</div></div>';
    h += plan('🔜 الصيانة القادمة', m1, odo, sagaItems(m1), (m1 / 10000) * 6, 'mt-next');
    h += plan('⏭️ الصيانة اللي بعدها', m2, odo, sagaItems(m2), (m2 / 10000) * 6, 'mt-next2');
    h += refTable(m1);
  } else {
    var rows = PARTS.filter(function(p){ return !p.only || p.only(d); }).map(function(p){ var life = p.life(d); return { p:p, life:life, next:nextDue(odo, life) }; });
    var n1 = Math.min.apply(null, rows.map(function(r){ return r.next; }));
    var cand = []; rows.forEach(function(r){ cand.push(r.next, r.next + r.life); });
    var n2 = Math.min.apply(null, cand.filter(function(x){ return x > n1; }));
    var at = function(n){ return rows.filter(function(r){ return r.next === n || r.next + r.life === n; }).map(function(r){ return r.p.icon + ' ' + r.p.name + (r.p.vital ? ' ⚠️' : ''); }); };
    var w = function(n){ return (d.model === 'gen2' && d.trans === 'at' && rows.some(function(r){ return r.p.id === 'trans' && (r.next === n || r.next + r.life === n); }) && n % 80000 === 0) ? '<div class="mt-note" style="color:#FFCC80;border-color:rgba(255,183,77,.45);background:rgba(255,159,28,.08)">⚠️ عند ' + km(n) + ' كم: تغيير فلتر الفتيس الداخلي مع غيار الزيت (Gen-2 أوتوماتيك).</div>' : ''; };
    h += plan('🔜 الصيانة القادمة', n1, odo, at(n1), 0, 'mt-next', w(n1));
    h += plan('⏭️ الصيانة اللي بعدها', n2, odo, at(n2), 0, 'mt-next2', w(n2));
    h += '<div class="mt-card"><div class="mt-t">📋 مواعيد كل قطعة</div><table class="mt-tbl"><thead><tr><th>القطعة</th><th>كل</th><th>المعاد الجاي</th><th>متبقي</th></tr></thead><tbody>'
      + rows.map(function(r){ return '<tr class="' + (r.next === n1 ? 'due' : '') + (r.p.vital ? ' vital' : '') + '"><td>' + r.p.icon + ' ' + E(r.p.name) + '</td><td>' + km(r.life) + '</td><td><b>' + km(r.next) + '</b></td><td>' + km(r.next - odo) + '</td></tr>'; }).join('')
      + '</tbody></table>'
      + rows.filter(function(r){ return r.p.note; }).map(function(r){ return '<div class="mt-s" style="margin-top:6px">• ' + r.p.icon + ' ' + E(r.p.note) + '</div>'; }).join('') + '</div>';
  }
  h += '<div class="mt-card"><div class="mt-t">🔍 فحص دوري كل 10,000 كم</div>' + CHECKS.map(function(c){ return '<div class="mt-chk"><i>' + c.icon + '</i><div><b>' + c.t + '</b><p>' + c.d + '</p></div></div>'; }).join('') + '</div>';
  h += '<div class="mt-note">ℹ️ الحساب <b>على الكيلو بس</b> ومن غير سجل آخر تغيير. لو صاحب العربية غيّر أي قطعة في معاد مختلف، المعاد الجاي بتاعها هيختلف — الأدق إنه يستخدم حاسبة الصيانة في حسابه.</div>';
  return h;
}
function plan(title, n, odo, items, mo, cls, extra){
  return '<div class="mt-card ' + cls + '"><div class="mt-t" style="color:' + (cls === 'mt-next' ? '#7ef0b0' : '#E2C472') + '">' + title + '</div>'
    + '<div class="mt-km">عند ' + km(n) + ' كم</div><div class="mt-rem">' + (n - odo <= 0 ? 'حان موعدها الآن' : 'متبقٍ ' + km(n - odo) + ' كم') + '</div>'
    + (mo ? '<div class="mt-s" style="color:#FFCC80">⏰ أو عند مرور ' + mo + ' شهراً من تاريخ الترخيص — أيهما أسبق، ولا تتجاوز 6 شهور بين كل غيار زيت وآخر.</div>' : '')
    + '<div class="mt-li">' + items.map(function(x){ return '• ' + E(x); }).join('<br>') + '</div>' + (extra || '') + '</div>';
}
function refTable(m1){
  var nx = m1 / 1000, cols = []; for (var k = 10; k <= 200; k += 10) cols.push(k);
  return '<div class="mt-card"><div class="mt-t">📘 الجدول المرجعي — ساجا 2024 – 2027</div><div class="mt-s">حسب جدول التوكيل المعتمد · كل 10,000 كم أو 6 شهور — أيهما أسبق. العمود المظلّل = الصيانة القادمة. اسحب الجدول يمين وشمال.</div>'
    + '<div class="mt-ref"><table><thead><tr><th class="lb">SERVICE</th>' + cols.map(function(k){ return '<th' + (k === nx ? ' class="nx"' : '') + '>' + (k * 1000).toLocaleString('en-US') + ' KM<br>' + (k / 10 * 6) + '-MONTH</th>'; }).join('') + '</tr></thead><tbody>'
    + REF_ROWS.map(function(r){ return '<tr><td class="lb">' + r[0] + '<i>' + r[1] + '</i></td>' + cols.map(function(k){ var c = r[2] === -1 ? 'bx' : (r[2] > 0 && k % r[2] === 0 ? 'ck' : ''); return '<td class="' + c + (k === nx ? ' nx' : '') + '"></td>'; }).join('') + '</tr>'; }).join('')
    + '</tbody></table></div></div>';
}
function toast(m, t){ try { window.showToast ? window.showToast(m, t) : alert(m); } catch(e) {} }
window._mtTab = function(t){ S.tab = t; render(); };
window._mtModel = function(m){ S.model = m; S.year = ''; S.trans = (MODELS[m] && MODELS[m].trans[0]) || ''; render(); };
window._mtSet = function(k, v, quiet){ S[k] = v; if (!quiet) render(); }; // أي تغيير في الاختيارات يمسح النتيجة القديمة
window._mtReset = function(){ S.model = ''; S.year = ''; S.trans = ''; S.oil = 'full'; S.spark = 'normal'; S.odo = ''; render(); };
window._mtCalc = function(){
  var M = MODELS[S.model];
  if (!M) return toast('⚠️ اختار الموديل', 'error');
  if (M.years.length && !S.year) return toast('⚠️ اختار سنة الموديل', 'error');
  if (!S.trans) S.trans = M.trans[0];
  if (!(parseInt(S.odo, 10) > 0)) return toast('⚠️ اكتب قراءة العداد', 'error');
  var o = $('mt-out'); if (!o) return; o.innerHTML = calcOut();
  try { o.scrollIntoView({ behavior:'smooth', block:'start' }); } catch(e) {}
};

// ══ 2) الفيوزات — نفس لوحة الأعضاء (fuse.js) مع اختيار حر للموديل والسنة ══
var F = { model:'', year:'' };
function fuseHead(){
  var M = MODELS[F.model];
  return '<div class="mt-card"><div class="mt-t">🔌 لوحة الفيوزات</div><div class="mt-s">نفس اللوحة اللي بتظهر للأعضاء — اختار أي موديل وسنة. الموديلات اللي لسه ماتنفذتش بيظهرلها «جاري العمل».</div>'
    + '<div class="mt-g"><div><label>الموديل</label><select onchange="window._mtFz(\'model\',this.value)">' + modelOpts(F.model) + '</select></div>'
    + '<div><label>سنة الموديل</label><select onchange="window._mtFz(\'year\',this.value)"' + (M && M.years.length ? '' : ' disabled') + '>' + yearOpts(F.model, F.year) + '</select></div></div></div>';
}
window._mtFz = function(k, v){ F[k] = v; if (k === 'model') F.year = ''; render(); };
var fuseP = null;
function fuseBase(){
  try { if (window.parent && window.parent !== window) { var h = window.parent.location.href; if (/^https?:/.test(h)) return h.split('#')[0].split('?')[0].replace(/[^\/]*$/, ''); } } catch(e) {}
  var h2 = location.href; return /^https?:/.test(h2) ? h2.split('#')[0].split('?')[0].replace(/[^\/]*$/, '') : 'https://protonegypt.github.io/Proton-Egypt/staging/';
}
function loadFuse(){
  if (window.PEFuse && window.PEFuse.mount) return Promise.resolve();
  if (fuseP) return fuseP;
  fuseP = (async function(){
    var last = null;
    for (var i = 0, modes = ['no-cache', 'reload']; i < modes.length; i++) {
      try {
        var r = await fetch(fuseBase() + 'fuse.js?t=' + Date.now(), { cache: modes[i], credentials: 'same-origin' });
        if (!r.ok) { last = new Error('HTTP ' + r.status); continue; }
        var t = await r.text();
        if (t.indexOf('PE-LAZY:fuse build ') < 0) { last = new Error('ملف الفيوزات غير صالح'); continue; }
        var sc = document.createElement('script'); sc.textContent = t + '\n//# sourceURL=fuse.js'; document.head.appendChild(sc);
        if (!(window.PEFuse && window.PEFuse.mount)) throw new Error('تعذّر تشغيل لوحة الفيوزات');
        return;
      } catch(e) { last = e; }
    }
    throw last || new Error('FETCH');
  })();
  fuseP.catch(function(){ fuseP = null; });
  return fuseP;
}
function mountFuse(){
  var box = $('mt-fuse'); if (!box) return;
  var M = MODELS[F.model];
  if (!M) { box.innerHTML = '<div class="mt-card mt-s" style="text-align:center">⬆️ اختار الموديل' + ' والسنة عشان تظهر لوحة الفيوزات</div>'; return; }
  if (M.years.length && !F.year) { box.innerHTML = '<div class="mt-card mt-s" style="text-align:center">⬆️ اختار سنة الموديل</div>'; return; }
  box.innerHTML = '<div class="mt-card mt-s" style="text-align:center">⏳ جارٍ تحميل لوحة الفيوزات…</div>';
  var want = F.model + '|' + F.year;
  loadFuse().then(function(){
    if (want !== F.model + '|' + F.year || S.tab !== 'fuse') return;
    var b = $('mt-fuse'); if (b) window.PEFuse.mount(b, { model: M.fuse, year: F.year ? parseInt(F.year, 10) : 0 });
  }).catch(function(e){
    var b = $('mt-fuse'); if (b) b.innerHTML = '<div class="mt-card mt-s" style="text-align:center">⚠️ تعذّر تحميل لوحة الفيوزات (' + E(e && e.message || '') + ') — تحقق من الاتصال<br><button class="mt-btn" onclick="window._mtTab(\'fuse\')">إعادة المحاولة</button></div>';
  });
}

// كل فتح للصفحة يبدأ من جديد — بدون أي بيانات محفوظة
window.loadMaintPage = function(){
  S.tab = S.tab || 'calc'; S.model = ''; S.year = ''; S.trans = ''; S.oil = 'full'; S.spark = 'normal'; S.odo = '';
  F.model = ''; F.year = '';
  render();
};

window.__peLazy_maint = 'v2.2';
})();
