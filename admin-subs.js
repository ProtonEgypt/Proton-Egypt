/* PE-LAZY:subs build v2.0 — صفحة «الاشتراكات» في لوحة التحكم (الخطط والأسعار، مستندات الدفع قبول/رفض، تغيير خطة عضو/تاجر)، تُحمَّل عند أول استخدام (r83) */
// نُقل كما هو من admin.html بدون تغيير في المنطق. الدوال الداخلية تأتي من الجسر window.__peM.
(function(){
'use strict';
const { _FS_BASE, _FS_KEY, _PLAN_DEFAULTS, _bumpCounter, _fsAuthHeaders, _fsCreate, _fsGetDocRaw, _fsParseDoc, _fsPatch, _fsPatchDel, _fsSet, esc, jsq, loadAll, logActivity } = window.__peM;

window._spOpen = async function(kind, docId) {
  if (window._currentRole !== 'admin') { showToast('⛔ تغيير الخطة للأدمن فقط', 'error'); return; }
  const list = kind === 'v' ? (window._vendors || []) : (window._members || []);
  const x = list.find(function(y){ return y.docId === docId; }); if (!x) { showToast('الحساب غير موجود — حدّث الصفحة', 'error'); return; }
  let p = {}; try { p = await window._getPlans(); } catch(_p) {}
  const st = window._subState(x);
  const cur = st.key === 'test' ? 'test' : (x.plan === 'unpaid' ? 'unpaid' : (x.founder || x.plan === 'founder' ? 'founder' : 'paid'));
  window._spCtx = { kind: kind, docId: docId, x: x, cur: cur, plans: p };
  const set = function(id, v){ const el = document.getElementById(id); if (el) el.textContent = v; };
  set('sp-name', (kind === 'v' ? (x.storeName || '') : (x.name || '')));
  set('sp-id', x.id || '—');
  set('sp-cur', st.label + (st.end && st.key !== 'unpaid' ? ' — حتى ' + st.end.toLocaleDateString('ar-EG') : ''));
  const start = window._tsDate(x.subStart);
  const d = (start && cur !== 'test' && cur !== 'unpaid') ? start : new Date();
  document.getElementById('sp-start').value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  document.getElementById('sp-note').value = '';
  document.getElementById('sp-notify').checked = true;
  window._spPick(cur === 'test' && x.id ? 'founder' : cur, true);
  openModal('subplan-modal');
};
window._spPick = function(plan, init) {
  const c = window._spCtx; if (!c) return; c.plan = plan;
  document.querySelectorAll('#subplan-modal .sp-opt').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-p') === plan); });
  const timed = plan === 'founder' || plan === 'paid';
  document.getElementById('sp-dates').style.display = timed ? '' : 'none';
  if (timed && (init || !c.monthsTouched)) {
    const P = c.plans || {}, v = c.kind === 'v';
    const m = plan === 'founder' ? (v ? P.founderVendorMonths : P.founderMemberMonths) : (v ? P.vendorMonths : P.memberMonths);
    document.getElementById('sp-months').value = parseInt(m, 10) > 0 ? parseInt(m, 10) : 12;
  }
  window._spCalc();
};
window._spSetM = function(n) { const c = window._spCtx; if (c) c.monthsTouched = true; document.getElementById('sp-months').value = n; window._spCalc(); };
window._spCalc = function() {
  const c = window._spCtx; if (!c) return;
  const mo = parseInt(window._fDig(document.getElementById('sp-months').value), 10) || 0;
  document.querySelectorAll('#sp-quick button').forEach(function(b){ b.classList.toggle('on', parseInt(b.getAttribute('data-m'), 10) === mo); });
  const sv = document.getElementById('sp-start').value, out = document.getElementById('sp-sum');
  const TX = { test: '🧪 <b>تجريبي</b>: بدون تاريخ انتهاء — الحساب ساري دائماً ولا يظهر له طلب دفع.',
               unpaid: '⏳ <b>بانتظار الدفع</b>: يُطلب من الحساب دفع الاشتراك، وتتوقف الخدمات بعد مهلة 7 أيام.' };
  if (TX[c.plan]) { out.innerHTML = TX[c.plan]; return; }
  if (!sv || mo < 1 || mo > 120) { out.innerHTML = '<span style="color:#e57373">اختر تاريخ البدء ومدة من 1 إلى 120 شهراً</span>'; return; }
  const s = new Date(sv + 'T00:00:00'), e = window._addMonths(s, mo);
  out.innerHTML = (c.plan === 'founder' ? '⭐ <b>مؤسس</b> (مجاني)' : '✅ <b>مدفوع</b>') + ' من ' + s.toLocaleDateString('ar-EG') + ' إلى <b style="color:#E2C472">' + e.toLocaleDateString('ar-EG') + '</b>'
    + (e < new Date() ? '<br><span style="color:#e57373">⚠️ تاريخ الانتهاء في الماضي — سيظهر الحساب «منتهٍ»</span>' : '');
};
window._spSave = async function() {
  const c = window._spCtx; if (!c || window._currentRole !== 'admin') return;
  const col = c.kind === 'v' ? 'vendors' : 'members', x = c.x, now = new Date();
  let data = {}, del = [], desc = '';
  if (c.plan === 'test') { del = ['plan', 'founder', 'subStart', 'subEnd', 'rem14', 'rem3']; desc = 'تجريبي (بدون تاريخ انتهاء)'; }
  else if (c.plan === 'unpaid') { data = { plan: 'unpaid', founder: false, subStart: now, subEnd: now, rem14: false, rem3: false }; desc = 'بانتظار الدفع'; }
  else {
    const mo = parseInt(window._fDig(document.getElementById('sp-months').value), 10) || 0, sv = document.getElementById('sp-start').value;
    if (!sv || mo < 1 || mo > 120) { showToast('اختر تاريخ البدء ومدة صحيحة', 'error'); return; }
    const s = new Date(sv + 'T00:00:00'), e = window._addMonths(s, mo);
    data = { plan: c.plan, founder: c.plan === 'founder', subStart: s, subEnd: e, rem14: false, rem3: false };
    desc = (c.plan === 'founder' ? 'مؤسس' : 'مدفوع') + ' ' + mo + ' شهر حتى ' + e.toLocaleDateString('ar-EG');
  }
  const note = String(document.getElementById('sp-note').value || '').trim().slice(0, 200);
  if (!(await window._peConfirm('تغيير خطة «' + (x.id || x.name || '') + '» إلى: ' + desc + '؟', {tone:'gold',icon:'info',title:'تغيير خطة الاشتراك',ok:'تغيير الخطة'}))) return;
  showLoading(true);
  try {
    // مؤسس لأول مرة ولم يُحسب في عدّاد المؤسسين (حساب قديم/تجريبي) → يأخذ رقماً حتى يبقى عدد المؤسسين المتاح دقيقاً
    if (c.plan === 'founder' && !(parseInt(x.seq, 10) > 0)) { data.seq = await _bumpCounter(col); desc += ' (مؤسس رقم ' + data.seq + ')'; }
    await _fsPatchDel(col, c.docId, data, del);
    try { await logActivity('تغيير خطة الاشتراك', x.id || c.docId, desc + (note ? ' — السبب: ' + note : '')); } catch(_l) {}
    if (document.getElementById('sp-notify').checked && x.id) {
      const body = c.plan === 'test' ? 'تم تحديث حالة اشتراكك: حساب تجريبي ساري.'
        : (c.plan === 'unpaid' ? 'اشتراكك بانتظار الدفع — يمكنك رفع إيصال الدفع من «الإعدادات ← اشتراكي».'
        : 'تم تحديث اشتراكك: ' + (c.plan === 'founder' ? '⭐ عضوية مؤسس مجانية' : '✅ اشتراك مدفوع') + ' حتى ' + data.subEnd.toLocaleDateString('ar-EG') + '.');
      try { await _fsCreate('notifications', { target: x.id, title: '🎫 تحديث الاشتراك', body: body, type: 'subscription', read: false, createdAt: now }); } catch(_n) {}
    }
    closeModal('subplan-modal');
    showToast('✅ تم تغيير الخطة: ' + desc, 'success');
    await loadAll();
    try { if (document.getElementById('sx-people-list') && typeof window._renderSubsPeople === 'function') { window._renderSubsPeople(); window._renderSubsKpis && window._renderSubsKpis(); } } catch(_r) {}
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false);
};

// ── صفحة الاشتراكات ──
window.loadSubscriptionsPage = async function() {
  const isAdm = window._currentRole === 'admin';
  const [f, p] = await Promise.all([window._getFeatures(), window._getPlans()]);
  const set = function(id, v){ const el = document.getElementById(id); if(!el) return; if(el.type === 'checkbox') el.checked = !!v; else el.value = (v == null ? '' : v); };
  set('ft-subscriptions', f.subscriptions); set('ft-store', f.store); set('ft-storeOpen', f.storeOpen !== false); set('ft-market', f.market);
  Object.keys(_PLAN_DEFAULTS).forEach(function(k){ set('pl-' + k, p[k]); });
  ['member','vendor'].forEach(function(k){ var md = p[k + 'Mode'] === 'month' ? 'month' : 'total'; if (md === 'month') set('pl-' + k + 'Price', p[k + 'Monthly'] || Math.round((p[k + 'Price'] || 0) / Math.max(1, p[k + 'Months'] || 12))); window._plMode[k] = md; window._plSetMode(k, md, true); });
  window._pmRender('pl-pm', Array.isArray(p.payMethods) && p.payMethods.length ? p.payMethods : window._pmFromText(p.payInfo));
  try {
    const [cm, cv] = await Promise.all([_fsGetDocRaw('counters','members').catch(function(){return null;}), _fsGetDocRaw('counters','vendors').catch(function(){return null;})]);
    const el = document.getElementById('sub-counters');
    window._plCounts = { m: (cm&&cm.n)||0, v: (cv&&cv.n)||0 };
    if (el) el.innerHTML = '👤 أعضاء مقبولون في النظام: <b>' + ((cm&&cm.n)||0) + '</b> (أول ' + p.founderMembers + ' مؤسسون) — تجار: <b>' + ((cv&&cv.n)||0) + '</b> (أول ' + p.founderVendors + ' مؤسسون)';
  } catch(e) {}
  try { window._plPreview(); } catch(_pp) {}
  document.querySelectorAll('#page-subscriptions .admin-only').forEach(function(el){ el.classList.toggle('role-hidden', !isAdm); });
  const ss = document.getElementById('subs-sys-state');
  if (ss) ss.innerHTML = f.subscriptions ? '<span style="color:#2ecc71">● نظام الاشتراكات مُفعّل</span>' : '<span style="color:#e5a54b">● نظام الاشتراكات مُطفأ' + (isAdm ? ' — فعّله من «الإعدادات»' : '') + '</span>';
  await window.loadPaymentProofs();
  if (document.getElementById('sx-pane-people').style.display !== 'none') window._renderSubsPeople();
};
window.saveFeatures = async function() {
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const data = { subscriptions: document.getElementById('ft-subscriptions').checked,
                 store: document.getElementById('ft-store').checked,
                 storeOpen: !!(document.getElementById('ft-storeOpen') || {}).checked,
                 market: document.getElementById('ft-market').checked, updatedAt: new Date() };
  try { await _fsPatch('app_config','features', data); await logActivity('تعديل مفاتيح التشغيل', 'features', JSON.stringify({s:data.subscriptions,st:data.store,m:data.market})); showToast('✅ تم حفظ مفاتيح التشغيل','success'); }
  catch(e) { showToast('خطأ: ' + e.message,'error'); }
};
window.savePlans = async function() {
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط','error'); return; }
  const d = {};
  for (const k of Object.keys(_PLAN_DEFAULTS)) {
    const el = document.getElementById('pl-' + k); if (!el) continue;
    if (k === 'payInfo') continue;
    else if (k === 'adminWhats') { d[k] = String(el.value || '').replace(/\D/g, '').slice(0, 15); if (d[k] && d[k].length < 10) { showToast('⚠️ رقم واتساب الإدارة غير صحيح','error'); return; } }
    else { const n = parseInt(el.value, 10); if (isNaN(n) || n < 0) { showToast('⚠️ قيمة غير صحيحة: ' + k,'error'); return; } d[k] = n; }
  }
  ['member','vendor'].forEach(function(k){ var c = window._plCalc(k); d[k + 'Price'] = c.total; d[k + 'Mode'] = c.mode; d[k + 'Monthly'] = c.mode === 'month' ? c.monthly : 0; });
  d.payMethods = window._pmGet('pl-pm'); d.payInfo = window._pmText(d.payMethods).slice(0, 500);
  d.updatedAt = new Date();
  try { await _fsSet('app_config','plans', d); await logActivity('تعديل خطط الاشتراك', 'plans', ''); showToast('✅ تم حفظ الخطط والأسعار','success'); }
  catch(e) { showToast('خطأ: ' + e.message,'error'); }
};
window.loadPaymentProofs = async function() {
  const box = document.getElementById('pay-proofs-list'); if (!box) return;
  const hist = document.getElementById('pay-history-list');
  box.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  try {
    // r12.6: مستند الدفع فيه حقل اسمه docId (معرّف حساب العضو/التاجر) يغطي معرّف المستند في _fsParseDoc،
    // لذلك نحفظ المعرّف الحقيقي في _id ونستخدمه في القبول/الرفض/الصورة
    const all = [];
    { let pt = null; const h = await _fsAuthHeaders();
      do { let url = _FS_BASE + '/payment_proofs?key=' + _FS_KEY + '&pageSize=300'; if (pt) url += '&pageToken=' + encodeURIComponent(pt);
           const res = await fetch(url, { headers: h }); if (!res.ok) throw new Error('Firestore HTTP ' + res.status + ' (payment_proofs)');
           const data = await res.json();
           (data.documents || []).forEach(function(d){ const o = _fsParseDoc(d); o._id = d.name.split('/').pop(); all.push(o); });
           pt = data.nextPageToken; } while (pt); }
    window._payProofs = all;
    const byTime = function(a,b){ return (window._tsDate(b.createdAt)||0) - (window._tsDate(a.createdAt)||0); };
    const pend = all.filter(function(x){ return x.status === 'pending'; }).sort(byTime);
    const done = all.filter(function(x){ return x.status !== 'pending'; }).sort(byTime).slice(0, 40);
    window._setNavBadge('subs-badge', pend.length);
    const card = function(x, withActions) {
      const dt = window._tsDate(x.createdAt);
      const list = x.kind === 'vendor' ? (window._vendors||[]) : (window._members||[]);
      const acc = list.find(function(a){ return a.docId === x.docId; });
      const st = acc ? window._subState(acc) : null;
      return '<div class="pp-card"><div class="pp-top"><div class="sx-av">' + (x.kind === 'vendor' ? '🏪' : '👤') + '</div>'
        + '<div class="pp-who"><div class="pp-name">' + esc(x.name||'') + '</div><div class="pp-id">' + esc(x.pid||'') + '</div></div>'
        + '<div class="pp-amount">' + esc(String(x.amount)) + ' <small>جنيه</small></div></div>'
        + '<div class="pp-tags"><span class="pp-tag">💳 ' + esc(x.method||'') + '</span>' + (x.ref ? '<span class="pp-tag">🔖 ' + esc(x.ref) + '</span>' : '')
        + (dt ? '<span class="pp-tag">🕒 ' + dt.toLocaleString('ar-EG') + '</span>' : '') + (st ? '<span class="pp-tag">' + st.label + '</span>' : '') + '</div>'
        + (withActions
            ? '<div class="pp-actions"><button class="btn btn-view" onclick="window.viewPaymentImage(\'' + jsq(x._id) + '\')">🖼️ الإيصال</button>'
              + '<button class="btn btn-approve" onclick="window.approvePaymentProof(\'' + jsq(x._id) + '\')">✅ قبول</button>'
              + '<button class="btn btn-reject" onclick="window.rejectPaymentProof(\'' + jsq(x._id) + '\')">❌ رفض</button></div>'
            : '<div class="pp-res ' + (x.status === 'approved' ? 'ok">✅ مقبول' + (x.newEnd ? ' — حتى ' + window._tsDate(x.newEnd).toLocaleDateString('ar-EG') : '') : 'no">❌ مرفوض' + (x.reason ? ': ' + esc(x.reason) : '')) + (x.reviewer ? ' · ' + esc(x.reviewer) : '') + '</div>'
              + '<div class="pp-actions" style="grid-template-columns:1fr;margin-top:6px"><button class="btn btn-view" onclick="window.viewPaymentImage(\'' + jsq(x._id) + '\')">🖼️ الإيصال</button></div>')
        + '</div>';
    };
    box.innerHTML = pend.length ? pend.map(function(x){ return card(x, true); }).join('') : '<div class="sx-empty">✓ لا توجد مستندات دفع بانتظار المراجعة</div>';
    if (hist) hist.innerHTML = done.length ? done.map(function(x){ return card(x, false); }).join('') : '<div class="sx-empty">لا توجد مراجعات سابقة</div>';
    window._renderSubsKpis();
  } catch(e) { box.innerHTML = '<div class="sx-empty" style="color:#e57373">تعذّر التحميل: ' + esc(e.message) + '</div>'; }
};
// ── r13: حالة اشتراك موحّدة لأي حساب ──
window._plSet = function(id, v) { const el = document.getElementById(id); if (el) { el.value = v; window._plPreview(); } };
window._plPreview = function() {
  const n = function(id){ const v = parseInt((document.getElementById(id)||{}).value, 10); return isNaN(v) ? 0 : v; };
  const per = function(price, months){ return months > 0 && price > 0 ? ' ≈ ' + (Math.round(price / months * 10) / 10) + ' جنيه شهرياً' : ''; };
  const mon = function(k){ return k === 12 ? 'سنة' : (k === 1 ? 'شهر' : k + ' شهر'); };
  const sm = document.getElementById('pl-sum-m'), sv = document.getElementById('pl-sum-v');
  const mp = n('pl-memberPrice'), mm = n('pl-memberMonths'), vp = n('pl-vendorPrice'), vm = n('pl-vendorMonths');
  if (sm) sm.textContent = window._plPriceText(window._plCalc('member'));
  if (sv) sv.textContent = window._plPriceText(window._plCalc('vendor'));
  document.querySelectorAll('.plc-quick').forEach(function(q){ const v = n(q.getAttribute('data-for')); q.querySelectorAll('button').forEach(function(b){ b.classList.toggle('on', parseInt((b.getAttribute('onclick').match(/,(\d+)\)/)||[])[1],10) === v); }); });
  const fill = function(kind, lim, freeM, unit) {
    const used = window._plCounts[kind] || 0, pct = lim > 0 ? Math.min(100, Math.round(used / lim * 100)) : 0;
    const bar = document.getElementById('pl-bar-' + kind), cnt = document.getElementById('pl-cnt-' + kind);
    if (bar) bar.style.width = pct + '%';
    if (cnt) cnt.innerHTML = lim > 0
      ? 'استُخدم <b style="color:#E2C472">' + Math.min(used, lim) + '</b> من ' + lim + ' — متبقٍ <b style="color:#2ecc71">' + Math.max(0, lim - used) + '</b> ' + unit + ' يحصلون على ' + (freeM ? mon(freeM) + ' مجاناً' : 'بدون مدة مجانية') + (used >= lim ? '<br><span style="color:#e5a54b">اكتمل عدد المؤسسين — الجدد يدفعون الاشتراك</span>' : '')
      : 'برنامج المؤسسين غير مفعّل (العدد 0)';
  };
  fill('m', n('pl-founderMembers'), n('pl-founderMemberMonths'), 'عضو');
  fill('v', n('pl-founderVendors'), n('pl-founderVendorMonths'), 'تاجر');
  const pv = document.getElementById('pl-prev');
  if (pv) { var cm = window._plCalc('member'); pv.innerHTML = '<div class="pm-sum">💵 قيمة الاشتراك: <b>' + window._plPriceText(cm) + '</b></div>' + window._pmCards(window._pmGet('pl-pm')); }
};
window._subsTab = function(name, btn) {
  document.querySelectorAll('#page-subscriptions .sx-pane').forEach(function(p){ p.style.display = 'none'; });
  document.querySelectorAll('#page-subscriptions .sx-tab').forEach(function(b){ b.classList.remove('active'); });
  const pane = document.getElementById('sx-pane-' + name); if (pane) pane.style.display = 'block';
  if (btn) btn.classList.add('active');
  if (name === 'people') window._renderSubsPeople();
};
window._subsFilterKey = 'all';
window._subsFilter = function(k, btn) {
  window._subsFilterKey = k;
  document.querySelectorAll('#sx-filters .sx-chip').forEach(function(c){ c.classList.toggle('active', c === btn); });
  window._renderSubsPeople();
};
function _subsAccounts() {
  const out = [];
  (window._members || []).forEach(function(m){ if (m.status === 'active' || m.status === 'frozen') out.push({ kind:'m', x:m, name:m.name, id:m.id }); });
  (window._vendors || []).forEach(function(v){ if (v.status === 'active' || v.status === 'frozen') out.push({ kind:'v', x:v, name:v.storeName, id:v.id }); });
  out.forEach(function(a){ a.st = window._subState(a.x); });
  return out;
}
window._renderSubsKpis = function() {
  const box = document.getElementById('subs-kpis'); if (!box) return;
  const acc = _subsAccounts();
  const c = function(k){ return acc.filter(function(a){ return a.st.key === k; }).length; };
  const pend = (window._payProofs || []).filter(function(p){ return p.status === 'pending'; }).length;
  const valid = c('active') + c('founder') + c('soon');
  const k = function(cls, n, lbl, go, f){ return '<div class="sx-kpi ' + cls + '" onclick="' + go + '"><b>' + n + '</b><span>' + lbl + '</span></div>'; };
  box.innerHTML =
      k(pend ? 'k-warn' : '', pend, 'مستندات للمراجعة', "window._subsTab('review',document.getElementById('sx-tab-review'))")
    + k('k-ok', valid, 'اشتراكات سارية', "window._subsTab('people',document.getElementById('sx-tab-people'));window._subsFilter('active',document.querySelector('#sx-filters [data-f=active]'))")
    + k(c('soon') ? 'k-warn' : '', c('soon'), 'تنتهي خلال 14 يوم', "window._subsTab('people',document.getElementById('sx-tab-people'));window._subsFilter('soon',document.querySelector('#sx-filters [data-f=soon]'))")
    + k(c('unpaid') ? 'k-bad' : '', c('unpaid'), 'بانتظار الدفع', "window._subsTab('people',document.getElementById('sx-tab-people'));window._subsFilter('unpaid',document.querySelector('#sx-filters [data-f=unpaid]'))")
    + k(c('expired') ? 'k-bad' : '', c('expired'), 'منتهية', "window._subsTab('people',document.getElementById('sx-tab-people'));window._subsFilter('expired',document.querySelector('#sx-filters [data-f=expired]'))")
    + k('k-gold', acc.filter(function(a){ return a.x.founder; }).length, 'مؤسسون', "window._subsTab('people',document.getElementById('sx-tab-people'));window._subsFilter('founder',document.querySelector('#sx-filters [data-f=founder]'))");
  const rb = document.getElementById('sx-b-review'); if (rb) { rb.textContent = pend; rb.style.display = pend ? 'inline-block' : 'none'; }
};
window._renderSubsPeople = function() {
  const box = document.getElementById('sx-people-list'); if (!box) return;
  const f = window._subsFilterKey || 'all';
  const q = String((document.getElementById('sx-search') || {}).value || '').trim();
  let acc = _subsAccounts().filter(function(a){
    if (f === 'all') return true;
    if (f === 'active') return a.st.key === 'active' || a.st.key === 'founder' || a.st.key === 'soon';
    if (f === 'founder') return !!a.x.founder;
    return a.st.key === f;
  });
  if (q) acc = acc.filter(function(a){ return window._fMatch(q, [a.name, a.id, a.x && (a.x.storeName || a.x.manager)], [a.x && a.x.phone], window._currentRole !== 'admin'); });
  const order = { unpaid:0, expired:1, soon:2, active:3, founder:4, test:5 };
  acc.sort(function(a,b){ return (order[a.st.key] - order[b.st.key]) || ((a.st.end||0) - (b.st.end||0)); });
  box.innerHTML = acc.length ? acc.map(function(a){
    const s = a.st, end = s.end ? s.end.toLocaleDateString('ar-EG') : '';
    const tone = (s.key === 'expired' || s.key === 'unpaid') ? 'sb-exp' : (s.key === 'test' ? 'sb-test' : (s.key === 'founder' ? 'sb-found' : 'sb-ok'));
    const _sp = window._currentRole === 'admin' && a.x && a.x.docId ? ' role="button" tabindex="0" title="اضغط لتغيير خطة الاشتراك" style="cursor:pointer" onclick="window._spOpen(\'' + (a.kind === 'v' ? 'v' : 'm') + '\',\'' + jsq(a.x.docId) + '\')"' : '';
    return '<div class="sx-person"' + _sp + '><div class="sx-av">' + (a.kind === 'v' ? '🏪' : '👤') + '</div>'
      + '<div class="sx-pmain"><div class="sx-pname">' + esc(a.name || '') + '</div><div class="sx-pid">' + esc(a.id || '') + '</div>'
      + (s.pct != null ? '<div class="sx-bar"><i style="width:' + s.pct + '%"></i></div>' : '') + '</div>'
      + '<div class="sx-pend"><span class="sub-badge ' + tone + '">' + s.label + '</span>' + (end && s.key !== 'unpaid' ? '<div style="margin-top:4px">حتى ' + end + '</div>' : '') + '</div></div>';
  }).join('') : '<div class="sx-empty">لا توجد حسابات في هذا التصنيف</div>';
};
// ── r13: شارات الأقسام في شريط التنقل ──
window.viewPaymentImage = async function(id) {
  showLoading(true);
  try {
    const d = await _fsGetDocRaw('payment_proof_images', id);
    showLoading(false);
    if (!d || !d.image || !/^data:image\//.test(d.image)) { showToast('⚠️ صورة الإيصال لم تُرفع مع هذا المستند — ارفضه واطلب من صاحبه إعادة الرفع','error'); return; }
    const w = document.getElementById('pp-img-modal'); document.getElementById('pp-img').src = d.image; w.classList.add('active');
  } catch(e) { showLoading(false); showToast('خطأ: ' + e.message,'error'); }
};
window.approvePaymentProof = async function(id) {
  if (window._currentRole !== 'admin' && window._currentRole !== 'assistant') return;
  const x = (window._payProofs||[]).find(function(p){ return p._id === id; }); if (!x) return;
  const col = x.kind === 'vendor' ? 'vendors' : 'members';
  const list = x.kind === 'vendor' ? (window._vendors||[]) : (window._members||[]);
  const acc = list.find(function(a){ return a.docId === x.docId; });
  if (!acc) { showToast('الحساب غير موجود','error'); return; }
  const p = await window._getPlans();
  // r29: مدة التجديد حسب المبلغ المدفوع فعلاً (لا تُمنح المدة كاملة لمن دفع قيمة شهر) — والأدمن يؤكد أو يعدّل
  const kk = x.kind === 'vendor' ? 'vendor' : 'member';
  const planM = Math.max(1, parseInt(p[kk + 'Months'], 10) || 12), total = parseInt(p[kk + 'Price'], 10) || 0;
  const monthly = p[kk + 'Mode'] === 'month' && p[kk + 'Monthly'] ? p[kk + 'Monthly'] : (total ? total / planM : 0);
  const paid = parseFloat(x.amount) || 0;
  let sug = planM; if (total && paid < total && monthly) sug = Math.max(1, Math.min(planM, Math.floor((paid + 0.5) / monthly)));
  const ans = (await window._pePrompt('المبلغ المدفوع: ' + paid + ' جنيه — قيمة الخطة: ' + (total || 'مجانية') + ' جنيه لمدة ' + planM + ' شهر' + (monthly ? ' (≈ ' + Math.round(monthly) + ' شهرياً)' : '') + '\n\nعدد أشهر التجديد المستحقة:', String(sug), {title:'أدخل الرقم',type:'text',ok:'حفظ'}));
  if (ans === null) return;
  const months = parseInt(String(ans).replace(/[٠-٩]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }), 10);
  if (!(months >= 1 && months <= 36)) { showToast('⚠️ عدد أشهر غير صحيح (1 – 36)','error'); return; }
  const now = new Date(); const cur = window._tsDate(acc.subEnd);
  const base = (cur && cur > now) ? cur : now;
  const newEnd = window._addMonths(base, months);
  if (!(await window._peConfirm('قبول الدفع وتجديد اشتراك ' + (acc.id||'') + ' لمدة ' + months + ' شهر حتى ' + newEnd.toLocaleDateString('ar-EG') + '؟', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const upd = { subEnd: newEnd, plan: 'paid', rem14: false, rem3: false }; if (!cur || cur <= now) upd.subStart = now;
    await _fsPatch(col, acc.docId, upd);
    await _fsPatch('payment_proofs', id, { status:'approved', reviewer: window._currentLabel || '', reviewedAt: now, newEnd: newEnd });
    try { await _fsCreate('notifications', { target: acc.id, title:'✅ تم تجديد اشتراكك', body:'تم قبول مستند الدفع — اشتراكك ساري حتى ' + newEnd.toLocaleDateString('ar-EG'), type:'sub_renewed', read:false, createdAt:new Date() }); } catch(_n) {}
    await logActivity('قبول دفع اشتراك', acc.id||'', x.amount + ' ج — حتى ' + newEnd.toLocaleDateString('ar-EG'));
    showToast('✅ تم التجديد حتى ' + newEnd.toLocaleDateString('ar-EG'),'success');
    await loadAll(); await window.loadPaymentProofs();
  } catch(e) { showToast('خطأ: ' + e.message,'error'); }
  showLoading(false);
};
window.rejectPaymentProof = async function(id) {
  if (window._currentRole !== 'admin' && window._currentRole !== 'assistant') return;
  const x = (window._payProofs||[]).find(function(p){ return p._id === id; }); if (!x) return;
  const reason = (await window._pePrompt('سبب الرفض (سيظهر للعضو/التاجر):', 'المبلغ غير مطابق أو المستند غير واضح', {title:'أدخل الرقم',type:'text',ok:'حفظ'}));
  if (reason === null) return;
  showLoading(true);
  try {
    await _fsPatch('payment_proofs', id, { status:'rejected', reason: String(reason).slice(0,200), reviewer: window._currentLabel || '', reviewedAt: new Date() });
    try { await _fsCreate('notifications', { target: x.pid, title:'❌ لم يتم قبول مستند الدفع', body: String(reason).slice(0,200) + ' — يمكنك رفع مستند جديد', type:'sub_rejected', read:false, createdAt:new Date() }); } catch(_n) {}
    await logActivity('رفض دفع اشتراك', x.pid||'', String(reason).slice(0,100));
    showToast('تم الرفض وإبلاغ صاحب الحساب','success');
    await window.loadPaymentProofs();
  } catch(e) { showToast('خطأ: ' + e.message,'error'); }
  showLoading(false);
};

window.__peLazy_subs = 'v2.0';
})();
