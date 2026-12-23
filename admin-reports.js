/* PE-LAZY:reports build r81b — واجهة «البلاغات والحظر النهائي والاعتراضات» في لوحة التحكم، تُحمَّل عند أول فتح (r76) */
(function(){
'use strict';
const __M = window.__peM;
const _banKeys = __M._banKeys, _fsDelete = __M._fsDelete, _fsPatch = __M._fsPatch, _fsSet = __M._fsSet, _rDate = __M._rDate, _setRptBadge = __M._setRptBadge, _tsMs = __M._tsMs, esc = __M.esc, jsq = __M.jsq, loadAll = __M.loadAll, logActivity = __M.logActivity;
const _findAcc = function(pid){
  if (/^PEG-/.test(pid)) return { kind:'member', col:'members', x:(window._members || []).find(function(m){ return m.id === pid; }) };
  return { kind:'vendor', col:'vendors', x:(window._vendors || []).find(function(v){ return v.id === pid; }) };
};
const _accName = function(a){ return a.x ? (a.kind === 'member' ? (a.x.name || '') : (a.x.storeName || '')) : ''; };
const _stLbl = { active:'نشط', frozen:'مجمّد', pending:'معلّق', banned:'محظور' };
window.openReportsAdmin = async function(){
  if (window._currentRole !== 'admin') { showToast('⛔ للأدمن فقط', 'error'); return; }
  try { closeSettings(); } catch(_c) {}
  document.getElementById('reports-admin-modal').classList.add('active');
  window._rptTab = window._rptTab || 'open';
  document.getElementById('rpt-list').innerHTML = '<div class="rpt-empty">⏳ جارٍ التحميل…</div>';
  await window._loadReportsMeta(true);
  if (!window._reports) {
    document.getElementById('rpt-list').innerHTML = '<div class="rpt-empty">تعذّر تحميل البلاغات — تأكد من نشر آخر قواعد Firestore (الإعدادات ← الإحصائيات والتحقق ← نسخ القواعد)</div>';
    return;
  }
  _renderReports();
};
window._rptSetTab = function(t){ window._rptTab = t; _renderReports(); };
function _renderReports(){
  const tab = window._rptTab || 'open';
  const all = (window._reports || []).slice().sort(function(a, b){ return _tsMs(b.createdAt) - _tsMs(a.createdAt); });
  const open = all.filter(function(r){ return r.status === 'open'; });
  const closed = all.filter(function(r){ return r.status !== 'open'; });
  const banned = [].concat(
    (window._members || []).filter(function(m){ return m.status === 'banned'; }).map(function(m){ return { pid:m.id || '—', name:m.name, kind:'عضو', reason:m.banReason, at:m.bannedAt }; }),
    (window._vendors || []).filter(function(v){ return v.status === 'banned'; }).map(function(v){ return { pid:v.id || '—', name:v.storeName, kind:'تاجر', reason:v.banReason, at:v.bannedAt }; })
  );
  const appeals = (window._appeals || []).slice().sort(function(a, b){ return (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || _tsMs(b.createdAt) - _tsMs(a.createdAt); });
  [['open', open.length], ['closed', closed.length], ['banned', banned.length], ['appeals', appeals.filter(function(x){ return x.status === 'open'; }).length]].forEach(function(p){
    const b = document.getElementById('rpt-tab-' + p[0]); if (!b) return;
    b.classList.toggle('on', p[0] === tab); b.querySelector('i').textContent = p[1];
  });
  _setRptBadge();
  const L = document.getElementById('rpt-list');
  if (tab === 'appeals') {
    const stL = { open:'⏳ قيد المراجعة', accepted:'✅ قُبل — رُفع الحظر', rejected:'✕ رُفض' };
    L.innerHTML = appeals.length ? appeals.map(function(x){
      const a = _findAcc(x.pid || ''), ph = a.x ? String(a.x.phone || '').replace(/\D/g, '') : '';
       const wa = window._waNum(ph) ? ('https://wa.me/' + window._waNum(ph) + '?text=' + encodeURIComponent('مرحباً، بخصوص اعتراضك على حظر الحساب ' + (x.pid || '') + ' في Proton Egypt Official Group:\n')) : '';
      return '<div class="rpt-card' + (x.status === 'open' ? '' : ' rpt-ban') + '"><div class="rpt-top"><span class="rpt-reason">' + (x.atype === 'resolution' ? '🤝 حل مقترح من ' : '📝 اعتراض ') + (x.kind === 'vendor' ? 'تاجر' : 'عضو') + '</span><span class="rpt-date">' + esc(_rDate(x.createdAt)) + '</span></div>'
        + '<div class="rpt-line"><b class="rpt-id">' + esc(x.pid || '') + '</b> ' + esc(x.name || '') + (a.x ? ' <span class="rpt-st">' + esc(_stLbl[a.x.status] || a.x.status || '') + '</span>' : '') + '</div>'
        + (a.x && a.x.banReason ? '<div class="rpt-line rpt-by">سبب الحظر: ' + esc(a.x.banReason) + '</div>' : '')
        + '<div class="rpt-det">' + esc(x.text || '') + '</div>'
        + (x.status === 'open'
          ? '<div class="rpt-acts"><button class="btn btn-approve" onclick="window._appealDecide(\'' + jsq(x.docId) + '\',\'accepted\')">✅ قبول ورفع الحظر</button>'
            + '<button class="btn btn-reject" onclick="window._appealDecide(\'' + jsq(x.docId) + '\',\'rejected\')">✕ رفض</button>'
            + (wa ? '<button class="btn btn-view" onclick="window.open(\'' + jsq(wa) + '\',\'_blank\')">💬 واتساب</button>' : '<button class="btn btn-view" disabled>بدون هاتف</button>') + '</div>'
          : '<div class="rpt-done">' + esc(stL[x.status] || x.status || '') + (x.decidedAt ? ' · ' + esc(_rDate(x.decidedAt)) : '') + '</div>'
            + '<div class="rpt-acts" style="grid-template-columns:1fr 1fr">' + (wa ? '<button class="btn btn-view" onclick="window.open(\'' + jsq(wa) + '\',\'_blank\')">💬 واتساب</button>' : '<span></span>')
            + '<button class="btn btn-view" onclick="window._appealDelete(\'' + jsq(x.docId) + '\')">🗑️ حذف (يسمح باعتراض جديد)</button></div>')
        + '</div>';
    }).join('') : '<div class="rpt-empty">لا توجد اعتراضات</div>';
    return;
  }
  if (tab === 'banned') {
    L.innerHTML = banned.length ? banned.map(function(x){
      return '<div class="rpt-card rpt-ban"><div class="rpt-top"><span class="rpt-reason">⛔ ' + esc(x.kind) + ' محظور</span><span class="rpt-date">' + esc(_rDate(x.at)) + '</span></div>'
        + '<div class="rpt-line"><b class="rpt-id">' + esc(x.pid) + '</b> ' + esc(x.name || '') + '</div>'
        + (x.reason ? '<div class="rpt-det">' + esc(x.reason) + '</div>' : '')
        + '<div class="rpt-acts"><button class="btn btn-view" onclick="window.unbanAccount(\'' + jsq(x.pid) + '\')">↩️ رفع الحظر</button></div></div>';
    }).join('') : '<div class="rpt-empty">لا يوجد حسابات محظورة</div>';
    return;
  }
  const list = tab === 'open' ? open : closed;
  const cnt = {}; all.forEach(function(r){ cnt[r.targetId] = (cnt[r.targetId] || 0) + 1; });
  const actLbl = { ban:'⛔ حظر نهائي', freeze:'❄️ تجميد', hide_ad:'🙈 إخفاء الإعلان', '':'إغلاق بدون إجراء' };
  L.innerHTML = list.length ? list.map(function(r){
    const isAd = r.targetKind === 'ad';
    const a = isAd ? {} : _findAcc(r.targetId || ''), nm = isAd ? '' : _accName(a);
    const tgt = isAd ? '<span class="rpt-st">🚗 إعلان سيارة</span>' : (a.x ? (esc(nm) + ' <span class="rpt-st">' + esc(_stLbl[a.x.status] || a.x.status || '') + '</span>') : '<span style="color:#e57373">غير موجود</span>');
    return '<div class="rpt-card"><div class="rpt-top"><span class="rpt-reason">🚩 ' + esc(r.reason || '') + '</span><span class="rpt-date">' + esc(_rDate(r.createdAt)) + '</span></div>'
      + '<div class="rpt-line">ضد: <b class="rpt-id">' + esc(r.targetId || '') + '</b> ' + tgt + (cnt[r.targetId] > 1 ? ' <span class="rpt-rep">' + cnt[r.targetId] + ' بلاغات</span>' : '') + '</div>'
      + '<div class="rpt-line rpt-by">من: ' + esc(r.byPid || '') + ' — ' + esc(r.byName || '') + '</div>'
      + '<div class="rpt-det">' + esc(r.details || '') + '</div>'
      + (r.status === 'open' && isAd
        ? '<div class="rpt-acts"><button class="btn btn-view" onclick="closeModal(\'reports-admin-modal\');window._pgAt=window._pgAt||{};window._pgAt.market=0;showPage(\'market\');window._peLazy(\'market\').then(function(){setTimeout(function(){window._mkOpen(\'' + jsq(r.targetId) + '\')},900)})">🔍 فتح الإعلان</button>'
          + '<button class="btn btn-reject" onclick="window._rptHideAd(\'' + jsq(r.docId) + '\',\'' + jsq(r.targetId) + '\')">🙈 إخفاء الإعلان</button>'
          + '<button class="btn btn-approve" onclick="window._rptDismiss(\'' + jsq(r.docId) + '\')">✓ إغلاق</button></div>'
        : r.status === 'open'
        ? '<div class="rpt-acts"><button class="btn btn-reject" onclick="window._rptBan(\'' + jsq(r.docId) + '\')">⛔ حظر نهائي</button>'
          + '<button class="btn btn-view" onclick="window._rptFreeze(\'' + jsq(r.docId) + '\')">❄️ تجميد</button>'
          + '<button class="btn btn-approve" onclick="window._rptDismiss(\'' + jsq(r.docId) + '\')">✓ إغلاق</button></div>'
        : '<div class="rpt-done">النتيجة: ' + esc(actLbl[r.action || ''] || r.action || '') + (r.closedAt ? ' · ' + esc(_rDate(r.closedAt)) : '') + '</div>')
      + '</div>';
  }).join('') : '<div class="rpt-empty">' + (tab === 'open' ? 'لا توجد بلاغات مفتوحة ✓' : 'لا توجد بلاغات مغلقة') + '</div>';
}
window._rptClose = async function(rid, action){
  const when = new Date();
  await _fsPatch('reports', rid, { status: action ? 'actioned' : 'dismissed', action: action || '', closedAt: when });
  const r = (window._reports || []).find(function(x){ return x.docId === rid; });
  if (r) { r.status = action ? 'actioned' : 'dismissed'; r.action = action || ''; r.closedAt = when.toISOString(); }
};
window._rptDismiss = async function(rid){
  if (!(await window._peConfirm('إغلاق البلاغ بدون إجراء؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try { await window._rptClose(rid, ''); showToast('✅ تم إغلاق البلاغ', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); _renderReports();
};
window._rptFreeze = async function(rid){
  const r = (window._reports || []).find(function(x){ return x.docId === rid; }); if (!r) return;
  const a = _findAcc(r.targetId || ''); if (!a.x) { showToast('الحساب غير موجود', 'error'); return; }
  if (a.x.status === 'banned') { showToast('الحساب محظور بالفعل', 'info'); return; }
  if (!(await window._peConfirm('تجميد حساب ' + r.targetId + ' — ' + _accName(a) + '؟\nيمكنك إعادة تفعيله لاحقاً من القائمة.', {tone:'info',icon:'snow',title:'تجميد الحساب',ok:'تجميد'}))) return;
  showLoading(true);
  try {
    if (a.x.status !== 'frozen') await _fsPatch(a.col, a.x.docId, { status: 'frozen' });
    await window._rptClose(rid, 'freeze');
    try { await logActivity('تجميد بسبب بلاغ', r.targetId, r.reason || ''); } catch(_l) {}
    showToast('❄️ تم تجميد ' + r.targetId, 'success');
    await loadAll();
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); _renderReports();
};
window._rptBan = async function(rid){
  const r = (window._reports || []).find(function(x){ return x.docId === rid; }); if (!r) return;
  await window.banAccount(r.targetId || '', r.reason || '', rid);
};
window.banAccount = async function(pid, reason, rid){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط (دخول آمن)', 'error'); return false; }
  const a = _findAcc(pid);
  if (!a.x) { showToast('لا يوجد حساب بهذا الرقم', 'error'); return false; }
  if (a.x.status === 'banned') { showToast('الحساب محظور بالفعل', 'info'); return false; }
  if (!String(reason || '').trim()) { const _r = (await window._pePrompt('اكتب سبب الحظر (سيظهر لصاحب الحساب عند محاولة الدخول):', '', {title:'إدخال',multiline:true,ok:'حفظ'})); if (_r === null) return false; reason = String(_r).trim(); }
  if (!(await window._peConfirm('⛔ حظر نهائي للحساب ' + pid + ' — ' + _accName(a) + '\nالسبب: ' + (reason || '—') + '\n\nسيتم:\n• إيقاف دخوله فوراً وإلغاء عضويته\n• منع رقم هاتفه من التسجيل مرة أخرى\n• ظهور «محظور» في صفحة التحقق\n\nمتابعة؟', {tone:'danger',icon:'ban',title:'تأكيد الحظر',ok:'حظر'}))) return false;
  showLoading(true);
  try {
    await _fsPatch(a.col, a.x.docId, { status: 'banned', bannedAt: new Date(), banReason: String(reason || '').slice(0, 200) });
    for (const k of _banKeys(a.x.phone)) { await _fsSet('banned_phones', k, { kind: a.kind, at: new Date() }); window._bannedSet[k] = 1; }
    for (const r of (window._reports || [])) {
      if (r.status === 'open' && r.targetId === pid) { try { await window._rptClose(r.docId, 'ban'); } catch(_c) {} }
    }
    try { await logActivity('حظر نهائي', pid, reason || ''); } catch(_l) {}
    showToast('⛔ تم حظر ' + pid + ' نهائياً', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); showLoading(false); return false; }
  try { await loadAll(); } catch(_la) {}
  showLoading(false);
  if (document.getElementById('reports-admin-modal').classList.contains('active')) _renderReports();
  return true;
};
window.unbanAccount = async function(pid){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط', 'error'); return; }
  const a = _findAcc(pid); if (!a.x) { showToast('الحساب غير موجود', 'error'); return; }
  if (!(await window._peConfirm('رفع الحظر عن ' + pid + ' — ' + _accName(a) + '؟\nسيصبح الحساب «مجمّد» ويمكنك تفعيله يدوياً من القائمة، ويُسمح لرقمه بالتسجيل مجدداً.', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    await _fsPatch(a.col, a.x.docId, { status: 'frozen' });
    for (const k of _banKeys(a.x.phone)) { try { await _fsDelete('banned_phones', k); } catch(_d) {} delete window._bannedSet[k]; }
    try { await logActivity('رفع الحظر', pid, ''); } catch(_l) {}
    showToast('✅ تم رفع الحظر — الحساب الآن مجمّد، فعّله من القائمة', 'success');
    await loadAll();
    showLoading(false); _renderReports(); return true;
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); _renderReports(); return false;
};
// r16: قرار الاعتراض — القبول يرفع الحظر (الحساب يصبح مجمّداً ثم تفعّله أنت)، والرفض يُبقي الحظر
window._appealDecide = async function(id, decision){
  if (window._currentRole !== 'admin' || !window._adminSecure) { showToast('⛔ للأدمن فقط', 'error'); return; }
  const x = (window._appeals || []).find(function(a){ return a.docId === id; }); if (!x) return;
  if (decision === 'accepted') {
    const a = _findAcc(x.pid || '');
    if (a.x && a.x.status === 'banned') { if (!(await window.unbanAccount(x.pid))) return; }
    else if (!(await window._peConfirm('الحساب غير محظور حالياً — تسجيل الاعتراض كمقبول فقط؟', {tone:'gold',icon:'ok',title:'تأكيد',ok:'تأكيد'}))) return;
  } else if (!(await window._peConfirm('رفض الاعتراض وإبقاء الحظر على ' + x.pid + '؟', {tone:'warn',title:'تأكيد الإجراء',ok:'تأكيد'}))) return;
  showLoading(true);
  try {
    const when = new Date();
    await _fsPatch('ban_appeals', id, { status: decision, decidedAt: when });
    x.status = decision; x.decidedAt = when.toISOString();
    try { await logActivity(decision === 'accepted' ? 'قبول اعتراض' : 'رفض اعتراض', x.pid, ''); } catch(_l) {}
    showToast(decision === 'accepted' ? '✅ تم قبول الاعتراض — تواصل مع صاحب الحساب وفعّله من القائمة' : '✕ تم رفض الاعتراض', 'success');
  } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); _renderReports();
};
window._appealDelete = async function(id){
  if (window._currentRole !== 'admin') return;
  if (!(await window._peConfirm('حذف الاعتراض؟ سيتمكن صاحب الحساب من تقديم اعتراض جديد.', {tone:'danger',title:'تأكيد الحذف',ok:'حذف'}))) return;
  showLoading(true);
  try { await _fsDelete('ban_appeals', id); window._appeals = (window._appeals || []).filter(function(a){ return a.docId !== id; }); showToast('🗑️ تم الحذف', 'success'); } catch(e) { showToast('خطأ: ' + e.message, 'error'); }
  showLoading(false); _renderReports();
};
window._manualBan = async function(){
  const id = String(document.getElementById('rpt-ban-id').value || '').trim().toUpperCase();
  const why = String(document.getElementById('rpt-ban-why').value || '').trim();
  if (!/^(PEG|SRV)-[0-9]{5,6}$/.test(id)) { showToast('اكتب رقماً صحيحاً مثل PEG-123456', 'error'); return; }
  if (!why) { showToast('اكتب سبب الحظر', 'error'); return; }
  if (await window.banAccount(id, why, null)) { document.getElementById('rpt-ban-id').value = ''; document.getElementById('rpt-ban-why').value = ''; }
};
// للأقسام الأخرى (السوق): إعادة رسم البلاغات بعد إجراء من خارج هذا الملف
window._renderReportsX = _renderReports;
})();
window.__peLazy_reports = 'r81b';
