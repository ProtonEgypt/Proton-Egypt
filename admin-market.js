/* PE-LAZY:market build r79c — قسم «سوق السيارات» في لوحة التحكم، يُحمَّل عند أول فتح للقسم (r62) */
(function(){
'use strict';
const _fsGetDocRaw = window._fsGetDocRaw, _fsGetCollection = window._fsGetCollection, _fsDelete = window._fsDelete, _fsQuery = window._fsQuery;
const _fsSet = window._fsSetX, _fsPatch = window._fsPatchX, _fsCreate = window._fsCreateX;
const logActivity = window._logActivityX, _stMoney = window._stMoneyX, esc = window.esc, jsq = window.jsq;
const _renderReports = function(){ return window._renderReportsX ? window._renderReportsX.apply(null, arguments) : undefined; };
// ══ r21: سوق سيارات بروتون — لوحة الإدارة (المرحلة 3أ: مراجعة ونشر الإعلانات) ══
// market_ads/{mdoc}_{n} · market_details · market_photos · market_private (رخصة + شاسيه — للإدارة) · app_config/market {adSlots, adDays}
const _MK_ST = { reserved:['🤝 قيد البيع','#64B4FF'], pending:['⏳ بانتظار المراجعة','#F5A623'], active:['✅ منشور','#2ecc71'], hidden:['🙈 مخفي','#aaa'], sold:['🤝 تم البيع','#64B4FF'], rejected:['⛔ مرفوض','#e57373'] };
const _MK_TRANS = { manual:'مانيوال', auto:'أوتوماتيك' }, _MK_COND = { excellent:'ممتازة', good:'جيدة جداً', fair:'جيدة', needs_work:'تحتاج صيانة' }, _MK_LIC = { valid:'سارية', expired:'منتهية', none:'بدون رخصة' };
window._mkAds = []; window._mkPays = []; window._mkTab = window._mkTab || 'review'; window._mkFlt = window._mkFlt || 'all'; window._mkCfg = {};
const _mkMs = function(v){ const d = window._tsDate ? window._tsDate(v) : null; return d ? d.getTime() : 0; };
const _mkDate = function(v){ const t = _mkMs(v); return t ? new Date(t).toLocaleDateString('ar-EG') : '—'; };
const _mkExpired = function(a){ return (a.status === 'active' || a.status === 'hidden') && _mkMs(a.expiresAt) && _mkMs(a.expiresAt) <= Date.now(); };
window.loadMarketPage = async function(){
  const f = await window._getFeatures();
  const ss = document.getElementById('mk-sys-state');
  if (ss) ss.innerHTML = f.market ? '<span style="color:#2ecc71">● السوق ظاهر للأعضاء والزوار</span>' : '<span style="color:#e5a54b">● السوق مخفي — يمكنك التجربة ثم تفعيله من «⚙️ الإعدادات» هنا</span>';
  const tg = document.getElementById('mk-toggle'); if (tg) tg.checked = !!f.market;
  const tv = document.getElementById('mk-vis'); if (tv) tv.checked = !!f.marketVisitors;
  if (ss && f.market) ss.innerHTML += f.marketVisitors ? '<br><span style="color:#64B4FF">● دخول الزوار مفعّل — يرون التفاصيل ويطلبون التواصل مع البائع</span>' : '<br><span style="color:#aaa">● دخول الزوار مغلق — الزائر يرى الصورة والسعر فقط</span>';
  document.querySelectorAll('#page-market .admin-only').forEach(function(el){ el.classList.toggle('role-hidden', window._currentRole !== 'admin'); });
  let _cfg = null; try { _cfg = await _fsGetDocRaw('app_config','market'); } catch(e) {}
  // r21.2: إنشاء الإعدادات الافتراضية تلقائياً إن لم تُحفظ بعد (عدد الإعلانات 2 · المدة 30 يوماً)
  if (!_cfg && window._currentRole === 'admin') { _cfg = { adSlots: 2, adDays: 30, updatedAt: new Date() }; try { await _fsSet('app_config','market', _cfg); } catch(_s) {} }
  window._mkCfg = _cfg || {};
  const c = window._mkCfg; const s1 = document.getElementById('mk-slots'), s2 = document.getElementById('mk-days');
  if (s1) s1.value = c.adSlots != null ? c.adSlots : 2; if (s2) s2.value = c.adDays || 30;
  ['pExtra','pF7','pF15','pF30'].forEach(function(k){ const el = document.getElementById('mk-' + k); if (el) el.value = c[k] || ''; });
  window._pmRender('mk-pm', Array.isArray(c.payMethods) && c.payMethods.length ? c.payMethods : window._pmFromText(c.payInfo));
  const dd = document.getElementById('mk-delDays'); if (dd) dd.value = c.delDays || 7;
  const ls = document.getElementById('mk-sweep-info'); if (ls) ls.textContent = c.lastSweep ? 'آخر تنظيف: ' + _mkDate(c.lastSweep) + ' — حُذف ' + (c.lastSweepDel || 0) + ' إعلان' : 'لم يتم التنظيف بعد';
  await window._mkLoad();
  window._mkShowTab(window._mkTab);
};
window._mkLoad = async function(){
  const L = document.getElementById('mk-list'); if (L) L.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  try { window._mkAds = await _fsGetCollection('market_ads', true); }
  catch(e) { window._mkAds = []; if (L) L.innerHTML = '<div class="st-empty">تعذّر تحميل الإعلانات — تأكد من نشر قواعد r21</div>'; }
  try { window._mkPays = await _fsGetCollection('market_pay', true); } catch(e) { window._mkPays = []; }
  try { window._mkVl = await _fsGetCollection('market_vlink', true); } catch(e) { window._mkVl = []; }
  try { window._mkVis = await _fsGetCollection('market_visitors', true); } catch(e) { window._mkVis = []; }
  window._mkBadge(); window._mkRender();
};
window._mkBadge = function(){
  const n = (window._mkAds || []).filter(function(a){ return a.status === 'pending'; }).length;
  const np = (window._mkPays || []).filter(function(p){ return p.status === 'pending'; }).length;
  const pb = document.getElementById('mk-pays-n'); if (pb) { pb.textContent = np; pb.style.display = np ? 'inline-flex' : 'none'; }
  try { window._setNavBadge('market-badge', n + np); } catch(e) { const b = document.getElementById('market-badge'); if (b) { b.textContent = n; b.style.display = n ? 'inline-flex' : 'none'; } }
  const k = document.getElementById('mk-kpis'); if (!k) return;
  const as = window._mkAds || [], c = function(fn){ return as.filter(fn).length; };
  k.innerHTML = '<div class="sx-kpi k-warn" onclick="window._mkShowTab(\'review\')"><b>' + n + '</b><span>بانتظار المراجعة</span></div>'
    + '<div class="sx-kpi k-ok" onclick="window._mkSetFlt(\'active\')"><b>' + c(function(a){ return a.status === 'active' && !_mkExpired(a); }) + '</b><span>منشور الآن</span></div>'
    + '<div class="sx-kpi k-gold" onclick="window._mkSetFlt(\'sold\')"><b>' + c(function(a){ return a.status === 'sold'; }) + '</b><span>تم البيع</span></div>'
    + '<div class="sx-kpi" onclick="window._mkSetFlt(\'reserved\')"><b>' + c(function(a){ return a.status === 'reserved'; }) + '</b><span>قيد البيع</span></div>';
};
window._mkShowTab = function(t){
  if (t === 'settings' && window._currentRole !== 'admin') t = 'review';
  window._mkTab = t;
  ['review','all','pays','vis','settings'].forEach(function(x){ const b = document.getElementById('mk-tab-' + x); if (b) b.classList.toggle('active', x === t); });
  const pl = document.getElementById('mk-pane-list'), ps = document.getElementById('mk-pane-settings'), fb = document.getElementById('mk-flt'), pp = document.getElementById('mk-pane-pays');
  if (pl) pl.style.display = (t === 'settings' || t === 'pays' || t === 'vis') ? 'none' : 'block';
  if (pp) pp.style.display = t === 'pays' ? 'block' : 'none';
  const pv = document.getElementById('mk-pane-vis'); if (pv) pv.style.display = t === 'vis' ? 'block' : 'none';
  if (t === 'vis') window._mkRenderVis();
  if (t === 'pays') window._mkRenderPays();
  if (ps) ps.style.display = t === 'settings' ? 'block' : 'none';
  if (fb) fb.style.display = t === 'all' ? 'flex' : 'none';
  window._mkRender();
};
window._mkSetFlt = function(f){ window._mkFlt = f; window._mkShowTab('all'); };
window._mkRender = function(){
  const L = document.getElementById('mk-list'); if (!L) return;
  const t = window._mkTab, f = window._mkFlt, q = window._fNorm((document.getElementById('mk-q') || {}).value || '');
  document.querySelectorAll('#mk-flt button').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-f') === f); });
  let list = (window._mkAds || []).filter(function(a){
    if (t === 'review') return a.status === 'pending';
    if (f === 'all') return true; if (f === 'expired') return _mkExpired(a); if (f === 'active') return a.status === 'active' && !_mkExpired(a);
    return a.status === f;
  }).filter(function(a){ return window._fMatch(q, [a.model, a.year, a.gov, a.seller, a.docId]); })
    .sort(function(a, b){ return _mkMs(b.updatedAt || b.createdAt) - _mkMs(a.updatedAt || a.createdAt); });
  if (!list.length) { L.innerHTML = '<div class="st-empty">' + (t === 'review' ? 'لا توجد إعلانات بانتظار المراجعة ✓' : 'لا توجد إعلانات هنا') + '</div>'; return; }
  L.innerHTML = list.map(function(a){
    const st = _mkExpired(a) ? ['⌛ منتهي المدة','#e5a54b'] : (_MK_ST[a.status] || [a.status,'#ccc']), J = jsq(a.docId), adm = window._currentRole === 'admin';
    let acts = '<button class="btn btn-approve" onclick="window._mkOpen(\'' + J + '\')">🔍 ' + (a.status === 'pending' ? 'مراجعة' : 'التفاصيل') + '</button>';
    if (a.status === 'active') acts += '<button class="btn btn-view" onclick="window._mkHide(\'' + J + '\',true)">🙈 إخفاء</button>';
    if (a.status === 'hidden' && a.adminHidden) acts += '<button class="btn btn-view" onclick="window._mkHide(\'' + J + '\',false)">👁️ إظهار</button>';
    if (a.status === 'active' || a.status === 'hidden') acts += '<button class="btn btn-view" onclick="window._mkExtend(\'' + J + '\')">⏩ تمديد</button>';
    if (adm && a.status === 'active') acts += '<button class="btn btn-view" onclick="window._mkFeature(\'' + J + '\')">' + (a.featured ? '☆ إلغاء التمييز' : '⭐ تمييز') + '</button>';
    if (adm) acts += '<button class="btn btn-view" onclick="window._mkExtra(\'' + J + '\')">➕ إعلان إضافي للعضو</button><button class="btn btn-reject" onclick="window._mkDel(\'' + J + '\')">🗑️ حذف</button>';
    return '<div class="st-ord"><div class="mk-row">' + (a.thumb ? '<img src="' + esc(a.thumb) + '" alt="">' : '<div class="st-noimg">🚗</div>')
      + '<div><div class="st-ord-top"><b>' + esc(a.model) + ' ' + esc(a.year) + '</b><span style="color:' + st[1] + '">' + st[0] + '</span></div>'
      + '<div class="st-line"><b style="color:#E2C472">' + _stMoney(a.price) + '</b> · 📍 ' + esc(a.gov) + ' · 👤 ' + esc(a.seller || '') + (a.featured ? ' · ⭐ مميز' + (a.featUntil ? (_mkMs(a.featUntil) > Date.now() ? ' حتى ' + _mkDate(a.featUntil) : ' (انتهى)') : '') : (/_9$/.test(a.docId || '') ? ' · ⭐ خانة مميزة' : '')) + '</div>'
      + '<div class="st-line st-mute">🕒 أُرسل ' + _mkDate(a.createdAt) + (a.expiresAt ? ' · ينتهي ' + _mkDate(a.expiresAt) : '') + ' · <span dir="ltr">' + esc(a.docId) + '</span></div>'
      + (a.rejectReason ? '<div class="st-line st-mute">سبب الرفض: ' + esc(a.rejectReason) + '</div>' : '') + '</div></div>'
      + '<div class="st-acts">' + acts + '</div></div>';
  }).join('');
};
async function _mkMember(a){ try { return (await _fsGetDocRaw('members', a.mdoc)) || {}; } catch(e) { return {}; } }
async function _mkNotify(a, title, body){
  const m = await _mkMember(a); if (!m.id) return;
  try { await _fsCreate('notifications', { target: m.id, title: title, body: body, type: 'market_ad', read: false, createdAt: new Date() }); } catch(_n) {}
}
// نافذة المراجعة: الصور + التفاصيل + بيانات التحقق السرية + العضو
window._mkOpen = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  const B = document.getElementById('mk-rev-body');
  document.getElementById('mk-rev-title').textContent = '🚗 ' + a.model + ' ' + a.year + ' — ' + _stMoney(a.price);
  B.innerHTML = '<div class="loading-spinner">⏳ جارٍ التحميل…</div>';
  document.getElementById('mk-rev-modal').classList.add('active');
  let d = {}, ph = {}, pv = {}, m = {};
  try { const r = await Promise.all([_fsGetDocRaw('market_details', id), _fsGetDocRaw('market_photos', id), _fsGetDocRaw('market_private', id), _mkMember(a)]); d = r[0] || {}; ph = r[1] || {}; pv = r[2] || {}; m = r[3] || {}; } catch(e) {}
  const kv = function(l, v){ return '<div><span>' + l + '</span><b>' + esc(v == null ? '' : v) + '</b></div>'; };
  const sub = m.subEnd ? _mkDate(m.subEnd) : '—';
  const J = jsq(id);
  B.innerHTML = '<div class="mk-gal">' + ((ph.photos || []).map(function(p){ return '<img src="' + esc(p) + '" alt="">'; }).join('') || '<div class="st-empty">لا توجد صور</div>') + '</div>'
    + '<div class="mk-kv">' + kv('الكيلومترات', (Number(d.km) || 0).toLocaleString('ar-EG') + ' كم') + kv('ناقل الحركة', _MK_TRANS[d.trans] || '') + kv('اللون', d.color) + kv('الحالة', _MK_COND[d.cond] || '') + kv('الرخصة', _MK_LIC[d.licence] || '') + kv('المحافظة', a.gov) + '</div>'
    + '<div class="mk-desc">' + esc(d.desc || '') + '</div>'
    + '<div class="mk-priv"><b>🔒 للتحقق (لا يظهر لأحد)</b><div class="st-line">آخر أرقام الشاسيه: <b dir="ltr" style="color:#E2C472">' + esc(pv.chassis || '—') + '</b></div>'
    + (pv.licence ? '<img src="' + esc(pv.licence) + '" alt="" onclick="window.open(this.src)">' : '<div class="st-mute">لا توجد صورة رخصة</div>') + '</div>'
    + '<div class="mk-priv"><b>👤 المعلن</b><div class="st-line">' + esc(m.name || '') + ' <b class="st-pid">' + esc(m.id || '') + '</b> · 📞 <span dir="ltr">' + esc(m.phone || '') + '</span></div>'
    + '<div class="st-line st-mute">الاشتراك حتى: ' + sub + ' · سيارته المسجّلة: ' + esc(m.carModel || m.model || '') + ' ' + esc(m.carYear || m.year || '') + ' · وافق على التعهد: ' + _mkDate(d.agreeAt) + '</div></div>'
    + '<div class="mk-priv"><b>💬 التفاوض على هذا الإعلان</b><div id="mk-negs" class="st-mute">⏳ جارٍ التحميل…</div></div>'
    + (a.status === 'pending' ? '<div class="st-acts"><button class="btn btn-approve" onclick="window._mkApprove(\'' + J + '\')">✅ موافقة ونشر</button><button class="btn btn-reject" onclick="window._mkReject(\'' + J + '\')">⛔ رفض</button></div>' : '');
  // r22: سجل التفاوض (للمتابعة وحل الخلافات) — المبالغ والحالة وأرقام التواصل بعد الاتفاق
  try {
    const ns = await window._fsQuery('market_negs', [['adId', id]], 50), box = document.getElementById('mk-negs');
    const NS = { sold:'🤝 تم البيع', pending:'⏳ بانتظار البائع', unsuitable:'🙅 غير مناسب', accepted:'✅ تم الاتفاق', closed:'⛔ أغلقه البائع', ended:'⌛ انتهت المحاولات', released:'🔓 أُعيد فتح الإعلان', cancelled:'↩️ ألغاه المشتري' };
    if (box) box.innerHTML = !ns.length ? 'لا توجد عروض' : '<table class="st-rep-tbl"><thead><tr><th>المشتري</th><th>العروض</th><th>الحالة</th><th>التواصل</th></tr></thead><tbody>'
      + ns.map(function(n){ return '<tr><td>' + esc(n.buyerName || '') + '</td><td dir="ltr" style="font-size:11px">' + (n.hist || []).join(' → ') + '</td><td>' + (NS[n.st] || esc(n.st)) + (n.rateByBuyer ? '<br><small>تقييم المشتري ' + n.rateByBuyer + '★</small>' : '') + (n.rateBySeller ? '<br><small>تقييم البائع ' + n.rateBySeller + '★</small>' : '') + '</td><td dir="ltr" style="font-size:11px">' + esc(n.buyerPhone || '—') + '<br>' + esc(n.sellerPhone || '—') + '</td></tr>'; }).join('') + '</tbody></table>';
  } catch(_n) { const box = document.getElementById('mk-negs'); if (box) box.textContent = 'تعذّر تحميل التفاوض'; }
};
window._mkApprove = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  let days = parseInt(window._mkCfg.adDays) || 30;
  // r23: الخانة المميزة _9 تستهلك أول رصيد تمييز مدفوع للعضو
  let fd = 0, mem = null;
  if (/_9$/.test(id)) { mem = await _mkMember(a); fd = parseInt((mem.featQ || [])[0]) || 0; }
  if (!(await window._peConfirm(fd ? 'نشر الإعلان المميز: ⭐ تمييز ' + fd + ' يوماً — مدة الإعلان ' + Math.max(days, fd) + ' يوماً؟' : 'نشر الإعلان لمدة ' + days + ' يوماً؟' + (/_9$/.test(id) ? '\n(لا يوجد رصيد تمييز للعضو — سيُنشر بدون تمييز)' : ''), {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    if (fd) days = Math.max(days, fd);
    const upd = { status: 'active', approvedAt: new Date(), expiresAt: new Date(Date.now() + days * 86400000), adminHidden: false, rejectReason: '', delWarn: false, updatedAt: new Date() };
    if (fd) { upd.featured = true; upd.featUntil = new Date(Date.now() + fd * 86400000); upd.featDays = fd; }
    await _fsPatch('market_ads', id, upd); Object.assign(a, upd);
    if (fd) { try { await _fsPatch('members', a.mdoc, { featQ: (mem.featQ || []).slice(1) }); } catch(_q) {} }
    await _mkNotify(a, '✅ تم نشر إعلان سيارتك', a.model + ' ' + a.year + ' — منشور في سوق السيارات لمدة ' + days + ' يوماً' + (fd ? ' · ⭐ مميز لمدة ' + fd + ' يوماً' : ''));
    try { await logActivity('نشر إعلان سيارة', id, a.model + ' ' + a.price); } catch(_l) {}
    closeModal('mk-rev-modal'); showToast('✅ تم النشر', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRender();
};
window._mkReject = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  const r = (await window._pePrompt('سبب رفض الإعلان (يظهر للعضو):', 'الصور غير واضحة أو البيانات غير مكتملة', {title:'إدخال',multiline:true,ok:'حفظ'})); if (r === null) return;
  showLoading(true);
  try {
    const upd = { status: 'rejected', rejectReason: String(r).slice(0, 200), updatedAt: new Date() };
    await _fsPatch('market_ads', id, upd); Object.assign(a, upd);
    await _mkNotify(a, '⛔ لم يتم نشر إعلان سيارتك', String(r).slice(0, 150) + ' — يمكنك حذفه وإعادة النشر ببيانات صحيحة');
    try { await logActivity('رفض إعلان سيارة', id, r); } catch(_l) {}
    closeModal('mk-rev-modal'); showToast('تم الرفض', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRender();
};
window._mkHide = async function(id, hide){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  let r = '';
  if (hide) { r = (await window._pePrompt('إخفاء الإعلان من السوق — السبب (يظهر للعضو):', 'مخالفة لقواعد السوق', {title:'إدخال',multiline:true,ok:'حفظ'})); if (r === null) return; }
  showLoading(true);
  try {
    const upd = hide ? { status: 'hidden', adminHidden: true, rejectReason: String(r).slice(0, 200), updatedAt: new Date() } : { status: 'active', adminHidden: false, rejectReason: '', updatedAt: new Date() };
    await _fsPatch('market_ads', id, upd); Object.assign(a, upd);
    await _mkNotify(a, hide ? '🙈 أخفت الإدارة إعلان سيارتك' : '👁️ أُعيد إظهار إعلان سيارتك', hide ? String(r).slice(0, 150) : a.model + ' ' + a.year);
    try { await logActivity(hide ? 'إخفاء إعلان سيارة' : 'إظهار إعلان سيارة', id, r); } catch(_l) {}
    showToast('✅ تم', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRender();
};
window._mkExtend = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  const days = parseInt(window._mkCfg.adDays) || 30;
  if (!(await window._peConfirm('تمديد الإعلان ' + days + ' يوماً من اليوم؟', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  try { const upd = { expiresAt: new Date(Date.now() + days * 86400000), updatedAt: new Date() }; await _fsPatch('market_ads', id, upd); Object.assign(a, upd); showToast('✅ تم التمديد', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  window._mkBadge(); window._mkRender();
};
window._mkFeature = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  try { await _fsPatch('market_ads', id, { featured: !a.featured, updatedAt: new Date() }); a.featured = !a.featured; showToast(a.featured ? '⭐ أصبح مميزاً (يظهر أولاً)' : 'أُلغي التمييز', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  window._mkRender();
};
window._mkExtra = async function(id){
  const a = (window._mkAds || []).find(function(x){ return x.docId === id; }); if (!a) return;
  const m = await _mkMember(a); if (!m.id) { showToast('العضو غير موجود', 'error'); return; }
  const cur = parseInt(m.adExtra) || 0;
  const v = (await window._pePrompt('عدد الإعلانات الإضافية للعضو ' + m.id + ' (الحالي ' + cur + ') — بعد استلام رسوم الإعلان الإضافي:', String(cur + 1), {title:'أدخل الرقم',type:'text',ok:'حفظ'})); if (v === null) return;
  const n = Math.max(0, Math.min(7, parseInt(v) || 0));
  try { await _fsPatch('members', a.mdoc, { adExtra: n }); await logActivity('إعلانات إضافية لعضو', m.id, String(n)); showToast('✅ أصبح للعضو ' + n + ' إعلان إضافي', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
};
window._mkDel = async function(id){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  if (!(await window._peConfirm('حذف الإعلان نهائياً مع صوره وبيانات التحقق؟', {tone:'danger',title:'تأكيد الحذف',ok:'حذف'}))) return;
  showLoading(true);
  try {
    for (const c of ['market_photos','market_details','market_private']) { try { await _fsDelete(c, id); } catch(_d) {} }
    await _fsDelete('market_ads', id);
    window._mkAds = window._mkAds.filter(function(x){ return x.docId !== id; });
    try { await logActivity('حذف إعلان سيارة', id, ''); } catch(_l) {}
    showToast('🗑️ تم الحذف', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRender();
};
window._mkSaveSettings = async function(){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)','error'); return; }
  const on = document.getElementById('mk-toggle').checked;
  const slots = Math.max(1, Math.min(5, parseInt(document.getElementById('mk-slots').value) || 2)), days = Math.max(7, Math.min(90, parseInt(document.getElementById('mk-days').value) || 30));
  showLoading(true);
  try {
    const f = await window._getFeatures();
    const vis = !!(document.getElementById('mk-vis') || {}).checked;
    await _fsPatch('app_config','features', { market: on, marketVisitors: vis, updatedAt: new Date() });
    const pr = {}; ['pExtra','pF7','pF15','pF30'].forEach(function(k){ pr[k] = Math.max(0, Math.min(100000, parseInt((document.getElementById('mk-' + k) || {}).value) || 0)); });
    const payMethods = window._pmGet('mk-pm'); const payInfo = window._pmText(payMethods).slice(0, 400);
    const delDays = Math.max(3, Math.min(30, parseInt((document.getElementById('mk-delDays') || {}).value) || 7));
    const keep = {}; ['lastSweep','lastSweepDel'].forEach(function(k){ if (window._mkCfg && window._mkCfg[k] != null) keep[k] = window._mkCfg[k]; });
    await _fsSet('app_config','market', Object.assign({ adSlots: slots, adDays: days, payInfo: payInfo, payMethods: payMethods, delDays: delDays, updatedAt: new Date() }, pr, keep));
    window._mkCfg = Object.assign({ adSlots: slots, adDays: days, payInfo: payInfo, payMethods: payMethods, delDays: delDays }, pr, keep);
    try { await logActivity('إعدادات سوق السيارات', 'market', (on ? 'ظاهر' : 'مخفي') + ' · الزوار ' + (vis ? 'مفعّل' : 'مغلق') + ' · ' + slots + ' إعلان · ' + days + ' يوم'); } catch(_l) {}
    showToast('✅ تم حفظ إعدادات السوق', 'success');
    await window.loadMarketPage();
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false);
};
// إخفاء إعلان من البلاغ مباشرة
window._rptHideAd = async function(rid, adId){
  if (!(window._mkAds || []).length) { try { window._mkAds = await _fsGetCollection('market_ads', true); } catch(_m) {} }
  await window._mkHide(adId, true);
  try { await window._rptClose(rid, 'hide_ad'); } catch(_c) {}
  try { _renderReports(); } catch(_r) {}
};

// ══ r23: طلبات الباقات المدفوعة (إعلان إضافي / إعلان مميز) ══
const _MK_ITEMS = { extra: ['➕ إعلان إضافي', 0], f7: ['⭐ مميز — أسبوع', 7], f15: ['⭐ مميز — 15 يوماً', 15], f30: ['⭐ مميز — شهر', 30] };
const _MK_PAY = { instapay: 'إنستاباي', vodafone: 'فودافون كاش', etisalat: 'اتصالات كاش', orange: 'أورنج كاش', we: 'WE Pay', bank: 'تحويل بنكي', other: 'أخرى' };
window._mkRenderPays = function(){
  const L = document.getElementById('mk-pays-list'); if (!L) return;
  const ps = (window._mkPays || []).slice().sort(function(a, b){ return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || _mkMs(b.createdAt) - _mkMs(a.createdAt); });
  if (!ps.length) { L.innerHTML = '<div class="st-empty">لا توجد طلبات باقات بعد</div>'; return; }
  const adm = window._currentRole === 'admin';
  L.innerHTML = ps.map(function(p){
    const J = esc(p.docId), st = p.status === 'pending' ? ['⏳ قيد المراجعة','#F5A623'] : (p.status === 'approved' ? ['✅ مقبول','#2ecc71'] : ['❌ مرفوض','#e57373']);
    return '<div class="st-card"><div class="st-body"><div class="st-top"><b>' + (_MK_ITEMS[p.item] || [esc(p.item)])[0] + '</b><span style="color:' + st[1] + ';font-weight:800;font-size:12.5px">' + st[0] + '</span></div>'
      + '<div class="st-line">👤 ' + esc(p.pid || '') + ' · ' + esc(p.name || '') + '</div>'
      + '<div class="st-line"><b style="color:#E2C472">' + _stMoney(p.amount) + '</b> · ' + (_MK_PAY[p.method] || esc(p.method)) + (p.ref ? ' · مرجع <span dir="ltr">' + esc(p.ref) + '</span>' : '') + ' · ' + _mkDate(p.createdAt) + '</div>'
      + (p.status === 'rejected' && p.reason ? '<div class="st-mute">السبب: ' + esc(p.reason) + '</div>' : '') + (p.reviewer ? '<div class="st-mute">راجعه: ' + esc(p.reviewer) + '</div>' : '')
      + '<div class="st-acts"><button class="btn btn-view" onclick="window._mkPayImg(\'' + J + '\')">🖼️ الإيصال</button>'
      + (p.status === 'pending' && adm ? '<button class="btn btn-approve" onclick="window._mkPayOk(\'' + J + '\')">✅ قبول</button><button class="btn btn-reject" onclick="window._mkPayNo(\'' + J + '\')">❌ رفض</button>' : '') + '</div></div></div>';
  }).join('');
};
window._mkPayImg = async function(id){
  showLoading(true);
  try {
    const d = await _fsGetDocRaw('market_pay_img', id); showLoading(false);
    if (!d || !/^data:image\//.test(d.image || '')) { showToast('⚠️ صورة الإيصال غير موجودة — ارفض الطلب واطلب إعادة الرفع', 'error'); return; }
    document.getElementById('pp-img').src = d.image; document.getElementById('pp-img-modal').classList.add('active');
  } catch(e) { showLoading(false); showToast('خطأ: ' + e.message, 'error'); }
};
window._mkPayOk = async function(id){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  const p = (window._mkPays || []).find(function(x){ return x.docId === id; }); if (!p || p.status !== 'pending') return;
  const it = _MK_ITEMS[p.item]; if (!it) return;
  let m = {}; try { m = (await _fsGetDocRaw('members', p.mdoc)) || {}; } catch(_m) {}
  if (!m.id) { showToast('العضو غير موجود', 'error'); return; }
  const upd = p.item === 'extra' ? { adExtra: Math.min(7, (parseInt(m.adExtra) || 0) + 1) } : { featQ: (m.featQ || []).concat([it[1]]) };
  if (!(await window._peConfirm('قبول ' + it[0] + ' للعضو ' + m.id + ' (' + _stMoney(p.amount) + ')؟\n' + (p.item === 'extra' ? 'سيصبح له ' + upd.adExtra + ' إعلان إضافي.' : 'يُضاف له رصيد إعلان مميز ' + it[1] + ' يوماً — يبدأ التمييز من تاريخ نشر إعلانه المميز.'), {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    await _fsPatch('members', p.mdoc, upd);
    const pu = { status: 'approved', reviewer: window._currentLabel || '', reviewedAt: new Date() };
    await _fsPatch('market_pay', id, pu); Object.assign(p, pu);
    try { await _fsCreate('notifications', { target: m.id, title: '✅ تم تفعيل ' + it[0], body: p.item === 'extra' ? 'أصبح لديك إعلان إضافي في سوق السيارات — من «إعلاناتي»' : 'لديك رصيد إعلان مميز ' + it[1] + ' يوماً — انشره من «السوق ← إعلاناتي»', type: 'market_pay', read: false, createdAt: new Date() }); } catch(_n) {}
    try { await logActivity('قبول باقة سوق', m.id, it[0] + ' — ' + p.amount + ' ج'); } catch(_l) {}
    showToast('✅ تم التفعيل للعضو', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRenderPays();
};
window._mkPayNo = async function(id){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  const p = (window._mkPays || []).find(function(x){ return x.docId === id; }); if (!p || p.status !== 'pending') return;
  const r = (await window._pePrompt('سبب الرفض (يظهر للعضو):', 'المبلغ غير مطابق أو الإيصال غير واضح', {title:'أدخل الرقم',type:'text',ok:'حفظ'})); if (r === null) return;
  showLoading(true);
  try {
    const pu = { status: 'rejected', reason: String(r).slice(0, 200), reviewer: window._currentLabel || '', reviewedAt: new Date() };
    await _fsPatch('market_pay', id, pu); Object.assign(p, pu);
    try { await _fsCreate('notifications', { target: p.pid, title: '❌ لم يتم قبول طلب الباقة', body: String(r).slice(0, 150) + ' — يمكنك إرسال طلب جديد', type: 'market_pay', read: false, createdAt: new Date() }); } catch(_n) {}
    try { await logActivity('رفض باقة سوق', p.pid || '', String(r).slice(0, 100)); } catch(_l) {}
    showToast('تم الرفض وإبلاغ العضو', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkBadge(); window._mkRenderPays();
};

// ══ r25: التنظيف الأسبوعي التلقائي — حذف الإعلانات المنتهية / المُباعة / المرفوضة بعد مهلة (delDays، افتراضي 7) ══
// بدون Cloud Functions: يعمل تلقائياً عند فتح الأدمن للوحة إذا مر أسبوع على آخر تنظيف (+ زر «تنظيف الآن»)
// قبل الحذف: إشعار واحد للبائع (رقم عضويته) ولكل مشترٍ تفاوض على الإعلان ('d:'+docId) ثم delWarn = true
window._mkEndAt = function(a){
  if (a.status === 'sold' || a.status === 'rejected') return _mkMs(a.updatedAt) || _mkMs(a.createdAt);
  if ((a.status === 'active' || a.status === 'hidden') && _mkMs(a.expiresAt) && _mkMs(a.expiresAt) <= Date.now()) return _mkMs(a.expiresAt);
  return 0;
};
window._mkSweep = async function(manual){
  if (window._currentRole !== 'admin' || window._mkSweeping) return null;
  window._mkSweeping = true;
  const res = { del: 0, warn: 0, img: 0 };
  try {
    const cfg = (await _fsGetDocRaw('app_config','market')) || {};
    const now = Date.now(), grace = Math.max(3, Math.min(30, parseInt(cfg.delDays) || 7)) * 86400000;
    if (!manual && cfg.lastSweep && now - _mkMs(cfg.lastSweep) < 7 * 86400000) return null;
    const ads = await _fsGetCollection('market_ads', true);
    let negs = []; try { negs = await _fsGetCollection('market_negs', true); } catch(_n) {}
    const NS = { sold: 'تم بيعه', rejected: 'مرفوض', active: 'انتهت مدته', hidden: 'انتهت مدته' };
    for (const a of ads) {
      const end = window._mkEndAt(a); if (!end) continue;
      const an = negs.filter(function(n){ return n.adId === a.docId; });
      const title = (a.model || '') + ' ' + (a.year || '');
      if (now - end >= grace) {
        const id = a.docId;
        try {
          for (const c of ['market_details','market_photos','market_private']) { try { await _fsDelete(c, id); } catch(_d) {} }
          for (const n of an) { try { await _fsDelete('market_negs', n.docId); } catch(_d2) {} }
          await _fsDelete('market_ads', id); res.del++;
        } catch(_x) {}
      } else if (!a.delWarn) {
        const when = new Date(end + grace).toLocaleDateString('ar-EG');
        const m = await _mkMember(a);
        try { if (m.id) await _fsCreate('notifications', { target: m.id, title: '🗑️ سيُحذف إعلانك تلقائياً', body: title + ' (' + (NS[a.status] || '') + ') — يُحذف مع صوره وتفاوضاته اعتباراً من ' + when + '. جدّده قبلها إن أردت إبقاءه.', type: 'market_ad', read: false, createdAt: new Date() }); } catch(_w) {}
        for (const n of an) { if (['cancelled'].indexOf(n.st) >= 0) continue; try { await _fsCreate('notifications', { target: 'd:' + n.buyerDoc, title: '🗑️ إعلان تفاوضت عليه سيُحذف', body: title + ' — يُحذف الإعلان وسجل التفاوض تلقائياً اعتباراً من ' + when, type: 'market_neg', read: false, createdAt: new Date() }); } catch(_w2) {} }
        try { await _fsPatch('market_ads', a.docId, { delWarn: true }); res.warn++; } catch(_p) {}
      }
    }
    // صور إيصالات الباقات التي رُوجعت منذ أكثر من 30 يوماً (السجل نفسه يبقى)
    try {
      const pays = await _fsGetCollection('market_pay', true);
      for (const p of pays) {
        if (p.status === 'pending' || p.imgDel || !_mkMs(p.reviewedAt) || now - _mkMs(p.reviewedAt) < 30 * 86400000) continue;
        try { await _fsDelete('market_pay_img', p.docId); await _fsPatch('market_pay', p.docId, { imgDel: true }); res.img++; } catch(_i) {}
      }
    } catch(_ps) {}
    // r27: طلبات تواصل الزوار المعلّقة أو المرفوضة منذ أكثر من 30 يوماً
    try {
      const vls = await _fsGetCollection('market_vlink', true);
      for (const L of vls) { if (L.st === 'approved' || now - (_mkMs(L.updatedAt) || _mkMs(L.createdAt)) < 30 * 86400000) continue; try { await _fsDelete('market_vlink', L.docId); res.vl = (res.vl || 0) + 1; } catch(_v) {} }
    } catch(_vs) {}
    const lst = { lastSweep: new Date(), lastSweepDel: res.del };
    try { await _fsPatch('app_config','market', lst); } catch(_c) {}
    window._mkCfg = Object.assign(window._mkCfg || {}, lst);
    try { if (res.del || res.warn) await logActivity('تنظيف السوق', 'market', 'حذف ' + res.del + ' · تنبيه ' + res.warn + ' · إيصالات ' + res.img); } catch(_l) {}
    return res;
  } finally { window._mkSweeping = false; }
};
window._mkSweepNow = async function(){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  if (!(await window._peConfirm('تنظيف السوق الآن؟\n• حذف الإعلانات المنتهية / المُباعة / المرفوضة التي مر عليها أكثر من مهلة الحذف (مع صورها وتفاوضاتها)\n• تنبيه أصحاب الإعلانات المنتهية حديثاً والمشترين بموعد الحذف', {tone:'danger',title:'تأكيد الحذف',ok:'حذف'}))) return;
  showLoading(true);
  try { const r = await window._mkSweep(true); showToast(r ? '✅ حُذف ' + r.del + ' إعلان · نُبّه ' + r.warn + ' · صور إيصالات ' + r.img : 'التنظيف يعمل بالفعل', 'success'); }
  catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); await window.loadMarketPage();
};

// ══ r27: الزوار — طلبات التواصل مع البائعين + حظر الزائر (الجهاز) ══
window._mkRenderVis = function(){
  const L = document.getElementById('mk-vis-list'); if (!L) return;
  const vs = window._mkVis || [], ls = (window._mkVl || []).slice().sort(function(a, b){ return _mkMs(b.createdAt) - _mkMs(a.createdAt); });
  const VS = { pending: ['⏳ بانتظار البائع', '#F5A623'], approved: ['✅ وافق البائع', '#2ecc71'], rejected: ['⛔ اعتذر البائع', '#e57373'] };
  const adm = window._currentRole === 'admin';
  const seller = function(l){ const a = (window._mkAds || []).find(function(x){ return x.mdoc === l.sellerDoc; }); return a ? (a.seller || '') : ''; };
  const byU = {}; ls.forEach(function(l){ (byU[l.uid] = byU[l.uid] || []).push(l); });
  const rows = vs.slice().sort(function(a, b){ return _mkMs(b.updatedAt) - _mkMs(a.updatedAt); }).map(function(v){
    const mine = byU[v.docId] || [], J = jsq(v.docId);
    return '<div class="st-card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>🧑 ' + esc(v.name || '') + (v.blocked ? ' <span style="color:#e57373">⛔ محظور</span>' : '') + '</b><span dir="ltr" style="color:var(--gold)">' + esc(v.phone || '') + '</span></div>'
      + '<div class="st-mute">أول طلب: ' + _mkDate(v.createdAt) + ' · ' + mine.length + ' طلب تواصل</div>'
      + mine.map(function(l){ const st = VS[l.st] || [l.st, '#ccc']; return '<div class="st-mute" style="margin-top:4px">🚗 ' + esc(l.adTitle || '') + ' — البائع: ' + esc(seller(l) || l.sellerDoc) + ' · <b style="color:' + st[1] + '">' + st[0] + '</b> · ' + _mkDate(l.createdAt) + '</div>'; }).join('')
      + (adm ? '<div class="st-acts"><button class="btn ' + (v.blocked ? 'btn-approve' : 'btn-reject') + '" onclick="window._mkVisBlock(\'' + J + '\',' + (v.blocked ? 'false' : 'true') + ')">' + (v.blocked ? '✅ إلغاء الحظر' : '⛔ حظر هذا الزائر') + '</button></div>' : '') + '</div>';
  });
  const pend = ls.filter(function(l){ return l.st === 'pending'; }).length, ok = ls.filter(function(l){ return l.st === 'approved'; }).length;
  L.innerHTML = '<div class="sx-kpis st-k4" style="margin-bottom:10px"><div class="sx-kpi"><b>' + vs.length + '</b><span>زائر</span></div><div class="sx-kpi k-warn"><b>' + pend + '</b><span>بانتظار البائع</span></div><div class="sx-kpi k-ok"><b>' + ok + '</b><span>وافق البائع</span></div><div class="sx-kpi"><b>' + vs.filter(function(v){ return v.blocked; }).length + '</b><span>محظور</span></div></div>'
    + (rows.length ? rows.join('') : '<div class="st-empty">لا يوجد زوار طلبوا التواصل بعد</div>');
};
window._mkVisBlock = async function(id, on){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  if (!(await window._peConfirm(on ? 'حظر هذا الزائر؟ لن يستطيع إرسال طلبات تواصل أو عروض جديدة من هذا الجهاز.' : 'إلغاء حظر هذا الزائر؟', {tone:'danger',icon:'ban',title:'تأكيد الحظر',ok:'حظر'}))) return;
  showLoading(true);
  try { await _fsPatch('market_visitors', id, { blocked: !!on }); const v = (window._mkVis || []).find(function(x){ return x.docId === id; }); if (v) v.blocked = !!on;
    try { await logActivity(on ? 'حظر زائر السوق' : 'إلغاء حظر زائر السوق', 'market', id); } catch(_l) {}
    showToast('✅ تم', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); window._mkRenderVis();
};


window.__peLazy_market = 'r79c';
})();
