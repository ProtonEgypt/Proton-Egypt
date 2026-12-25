/* PE-LAZY:comm build v2.3 — «مركز التواصل» في لوحة التحكم: تذاكر الدعم + الرسائل المباشرة + التعميمات، يُحمَّل عند أول فتح (r77) */
(function(){
'use strict';
const __M = window.__peM;
const _fsCreate = __M._fsCreate, _fsDelete = __M._fsDelete, _fsPatch = __M._fsPatch, _fsGetCollection = __M._fsGetCollection, _fsGetDocRaw = __M._fsGetDocRaw,
  _fsQuery = __M._fsQuery, _fsVal = __M._fsVal, _fsFields = __M._fsFields, _FS_BASE = __M._FS_BASE, _FS_KEY = __M._FS_KEY,
  esc = __M.esc, logActivity = __M.logActivity, _tsMs = __M._tsMs;
const CAT_L = { tech:'مشكلة تقنية', complaint:'شكوى', question:'استفسار', suggestion:'اقتراح', billing:'الاشتراك أو الدفع' };
const ST = { open:['مفتوحة','o'], prog:['قيد المعالجة','p'], wait:['بانتظار العضو','w'], done:['تم الحل','d'], closed:['مغلقة','c'] };
const MAX_TXT = 1500;
const C = { tab:'tickets', f:'active', th:[], ann:null, at:0, cur:null, imgs:{}, busy:false, reps:{}, dLoaded:false,
  comp:{ mode:'group', aud:'m', conds:{}, model:'', cat:'', person:null, q:'', title:'', body:'' } };
// r77b: حفظ المسودات على الجهاز — الموبايل قد يعيد فتح اللوحة عند الخروج منها (للنسخ مثلاً) فيضيع ما كُتب
const DKEY = 'pe_comm_draft';
let _dT = null;
function saveDraft(){
  clearTimeout(_dT);
  _dT = setTimeout(function(){
    try {
      const c = C.comp, reps = {};
      Object.keys(C.reps || {}).forEach(function(k){ if (String(C.reps[k] || '').trim()) reps[k] = C.reps[k]; });
      const has = String(c.title || '').trim() || String(c.body || '').trim() || Object.keys(reps).length;
      if (!has && !C.cur) { localStorage.removeItem(DKEY); return; }
      localStorage.setItem(DKEY, JSON.stringify({ at: Date.now(), tab: C.tab, cur: C.cur || null, reps: reps,
        comp: { mode: c.mode, aud: c.aud, conds: c.conds, model: c.model, cat: c.cat, person: c.person, q: c.q, title: c.title, body: c.body } }));
    } catch(e) {}
  }, 250);
}
function loadDraft(){
  try {
    const d = JSON.parse(localStorage.getItem(DKEY) || 'null');
    if (!d || !d.at || Date.now() - d.at > 7 * 86400000) return null;
    if (d.comp) Object.assign(C.comp, d.comp, { conds: d.comp.conds || {} });
    C.reps = d.reps || {};
    if (d.tab) C.tab = d.tab;
    return d;
  } catch(e) { return null; }
}
window._cmHasDraft = function(){ try { const d = JSON.parse(localStorage.getItem(DKEY) || 'null'); return !!(d && d.at && Date.now() - d.at < 7 * 86400000 && ((d.comp && (String(d.comp.title || '').trim() || String(d.comp.body || '').trim())) || (d.reps && Object.keys(d.reps).length))); } catch(e) { return false; } };
const tno = function(id){ return 'T-' + String(id || '').slice(0, 6).toUpperCase(); };
const stB = function(s){ const x = ST[s] || ST.open; return '<span class="cm-st cm-st-' + x[1] + '">' + x[0] + '</span>'; };
const when = function(v){ const t = _tsMs(v); if (!t) return '—'; const d = new Date(t), m = (Date.now() - t) / 60000;
  if (m < 1) return 'الآن'; if (m < 60) return 'منذ ' + Math.floor(m) + ' د'; if (m < 1440) return 'منذ ' + Math.floor(m / 60) + ' س';
  return d.toLocaleDateString('ar-EG', { day:'numeric', month:'short' }) + ' ' + d.toLocaleTimeString('ar-EG', { hour:'numeric', minute:'2-digit' }); };
const myName = function(){ return window._currentRole === 'admin' ? 'الإدارة' : 'فريق الدعم'; };
const myLabel = function(){ return (window._currentRole === 'admin' ? 'الأدمن' : 'مساعد') + (window._currentLabel ? ' — ' + String(window._currentLabel).split('@')[0].slice(0, 24) : ''); };
const kindL = function(k){ return k === 'v' ? 'تاجر' : 'عضو'; };

function css(){
  if (document.getElementById('cm-css')) return;
  const s = document.createElement('style'); s.id = 'cm-css';
  s.textContent = '#cm-root{font-family:Cairo,sans-serif}'
    + '.cm-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border-radius:14px;background:rgba(255,255,255,.035);border:1px solid rgba(201,168,76,.16);margin-bottom:12px}'
    + '.cm-tab{min-height:46px;border:0;border-radius:11px;background:transparent;color:var(--text-muted);font:800 13px Cairo,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px}'
    + '.cm-tab.on{background:linear-gradient(135deg,#B08030,#E2C472);color:#120d03}'
    + '.cm-n{min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#e53935;color:#fff;font-size:11px;display:inline-flex;align-items:center;justify-content:center}'
    + '.cm-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}'
    + '.cm-kpi{background:var(--card-bg);border:1px solid var(--border);border-radius:12px;padding:8px 10px}.cm-kpi b{display:block;font-size:19px;color:#fff}.cm-kpi span{font-size:11.5px;color:var(--text-muted)}'
    + '@media(max-width:520px){.cm-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    + '.cm-flt{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}'
    + '.cm-chip{flex-shrink:0;min-height:40px;padding:0 14px;border-radius:20px;border:1.5px solid rgba(201,168,76,.25);background:transparent;color:var(--text);font:700 12.5px Cairo,sans-serif;cursor:pointer}'
    + '.cm-chip.on{background:linear-gradient(135deg,#B08030,#E2C472);color:#120d03;border-color:transparent}'
    + '.cm-card{display:block;width:100%;text-align:right;background:var(--card-bg);border:1px solid var(--border);border-radius:16px;padding:12px 14px;margin-bottom:10px;cursor:pointer;color:var(--text);font-family:inherit}'
    + '.cm-card.un{border-color:rgba(226,196,114,.6);background:rgba(201,168,76,.08)}'
    + '.cm-row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--text-muted)}'
    + '.cm-tt{font-weight:800;font-size:14.5px;color:#fff;margin:4px 0 2px;display:flex;gap:8px;align-items:center}'
    + '.cm-dot{width:9px;height:9px;border-radius:50%;background:#E2C472;flex-shrink:0}'
    + '.cm-st{font-size:11.5px;font-weight:800;padding:2px 10px;border-radius:20px;white-space:nowrap}'
    + '.cm-st-o{background:rgba(255,200,60,.16);color:#ffd36b}.cm-st-p{background:rgba(90,140,255,.18);color:#9fbaff}.cm-st-w{background:rgba(255,140,60,.18);color:#ffb27a}.cm-st-d{background:rgba(60,200,120,.16);color:#7fe0a6}.cm-st-c{background:rgba(255,255,255,.1);color:rgba(255,255,255,.7)}'
    + '.cm-empty{text-align:center;color:var(--text-muted);padding:26px 8px;font-size:13px;line-height:1.9}'
    + '.cm-btn{min-height:48px;border:0;border-radius:14px;background:linear-gradient(135deg,#B08030,#E2C472);color:#120d03;font:900 14.5px Cairo,sans-serif;cursor:pointer;padding:0 16px}'
    + '.cm-btn:disabled{opacity:.55;cursor:default}'
    + '.cm-btn2{min-height:44px;border:1px solid rgba(201,168,76,.35);border-radius:12px;background:transparent;color:#E2C472;font:800 13px Cairo,sans-serif;cursor:pointer;padding:0 14px}'
    + '.cm-btn3{min-height:44px;border:1px solid rgba(229,57,53,.4);border-radius:12px;background:rgba(229,57,53,.08);color:#ff9e9b;font:800 13px Cairo,sans-serif;cursor:pointer;padding:0 14px}'
    + '.cm-lbl{display:block;font-size:13px;font-weight:800;color:#fff;margin:12px 2px 6px}'
    + '.cm-sub{font-size:12px;font-weight:700;color:var(--text-muted);margin:10px 2px 6px}'
    + '.cm-in{width:100%;box-sizing:border-box;min-height:46px;border-radius:12px;border:1.5px solid rgba(201,168,76,.25);background:rgba(0,0,0,.3);color:#fff;padding:10px 14px;font:600 14px Cairo,sans-serif;line-height:1.7}'
    + 'textarea.cm-in{min-height:110px;resize:vertical}'
    + 'select.cm-in{appearance:auto}'
    + '.cm-seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:12px;background:rgba(255,255,255,.05)}'
    + '.cm-seg button{min-height:44px;border:0;border-radius:9px;background:transparent;color:var(--text);font:800 13.5px Cairo,sans-serif;cursor:pointer}.cm-seg button.on{background:#fff;color:#111}'
    + '.cm-aud{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}'
    + '.cm-aud button{min-height:44px;border-radius:12px;border:1.5px solid rgba(201,168,76,.25);background:transparent;color:var(--text);font:800 13.5px Cairo,sans-serif;cursor:pointer}.cm-aud button.on{background:linear-gradient(135deg,#B08030,#E2C472);color:#120d03;border-color:transparent}'
    + '.cm-wrap{display:flex;flex-wrap:wrap;gap:8px}'
    + '.cm-count{margin-top:12px;border-radius:12px;padding:10px 14px;background:#141414;border:1px solid rgba(201,168,76,.35);display:flex;justify-content:space-between;align-items:center;gap:10px}'
    + '.cm-count span{font-size:12.5px;color:var(--text);line-height:1.6}.cm-count b{font-size:17px;color:#E2C472;white-space:nowrap}'
    + '.cm-res{display:flex;flex-direction:column;gap:6px;margin-top:8px}'
    + '.cm-res button{min-height:46px;text-align:right;border-radius:12px;border:1px solid var(--border);background:var(--card-bg);color:var(--text);font:700 13px Cairo,sans-serif;padding:6px 12px;cursor:pointer}'
    + '.cm-sel{margin-top:8px;border:1.5px solid #E2C472;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px}'
    + '.cm-prev{max-height:180px;overflow:auto;margin-top:8px;font-size:12px;color:var(--text-muted);line-height:1.9;background:rgba(0,0,0,.25);border-radius:10px;padding:8px 12px}'
    + '.cm-actions{display:flex;gap:8px;margin-top:14px}.cm-actions .cm-btn{flex:1}'
    + '.cm-ov{position:fixed;inset:0;z-index:600;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center}'
    + '.cm-panel{width:100%;max-width:640px;max-height:94vh;background:#121212;border:1px solid var(--border);border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden}'
    + '@media(min-width:700px){.cm-ov{align-items:center}.cm-panel{border-radius:20px}}'
    + '.cm-ph{padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.08);display:flex;gap:10px;align-items:flex-start}'
    + '.cm-x{width:44px;height:44px;border-radius:12px;border:1px solid var(--border);background:transparent;color:#E2C472;font-size:18px;cursor:pointer;flex-shrink:0}'
    + '.cm-body{flex:1;overflow:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px}'
    + '.cm-msg{max-width:86%;padding:9px 13px;border-radius:16px;font-size:13.5px;line-height:1.75;white-space:pre-wrap;word-break:break-word;color:#fff}'
    + '.cm-msg.u{align-self:flex-start;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);border-bottom-right-radius:4px}'
    + '.cm-msg.a{align-self:flex-end;background:linear-gradient(135deg,rgba(176,128,48,.35),rgba(226,196,114,.22));border:1px solid rgba(226,196,114,.35);border-bottom-left-radius:4px}'
    + '.cm-who{font-size:11.5px;font-weight:800;color:#E2C472;margin-bottom:2px}.cm-tm{font-size:10.5px;color:rgba(255,255,255,.5);margin-top:3px}'
    + '.cm-img{display:block;margin-top:6px;width:180px;max-width:100%;min-height:60px;border-radius:10px;background:rgba(0,0,0,.3);border:0;padding:0;cursor:pointer;color:rgba(255,255,255,.6);font:600 12px Cairo,sans-serif}'
    + '.cm-foot{padding:10px 16px 14px;border-top:1px solid rgba(255,255,255,.08);background:#161616}'
    + '.cm-foot textarea{min-height:70px}'
    + '.cm-zoom{position:fixed;inset:0;z-index:700;background:rgba(0,0,0,.9);display:flex;align-items:center;justify-content:center;padding:16px}.cm-zoom img{max-width:100%;max-height:92vh;border-radius:12px}'
    + '.cm-ann{background:var(--card-bg);border:1px solid var(--border);border-radius:14px;padding:10px 12px;margin-bottom:8px}';
  document.head.appendChild(s);
}
// ── البيانات ───────────────────────────────────────────────
async function load(force){
  if (!force && C.at && Date.now() - C.at < 60000) return;
  const a = await _fsGetCollection('support', true);
  C.th = a.map(function(x){ x.id = x.docId; return x; }).sort(function(p, q){ return _tsMs(q.updatedAt) - _tsMs(p.updatedAt); });
  C.at = Date.now(); badge();
}
function badge(){ const n = C.th.filter(function(t){ return t.aUnread; }).length; try { window._setNavBadge('comm-badge', n); } catch(e) {} return n; }
// إضافة رسالة للمحادثة بدون الكتابة فوق ردود العضو (appendMissingElements على الخادم)
async function _append(id, msg, set){
  const data = Object.assign({}, set || {}, { updatedAt: new Date() });
  const fields = _fsFields(data);
  const name = _FS_BASE.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, '') + '/support/' + id;
  const body = JSON.stringify({ writes: [{ update: { name: name, fields: fields }, updateMask: { fieldPaths: Object.keys(data) },
    updateTransforms: [{ fieldPath: 'msgs', appendMissingElements: { values: [_fsVal(msg)] } }], currentDocument: { exists: true } }] });
  const send = async function(){ return fetch(_FS_BASE + ':commit?key=' + _FS_KEY, { method: 'POST', headers: await window._fsHeaders(), body: body }); };
  let r = await send();
  if ((r.status === 401 || r.status === 403) && typeof window._adminRefreshTok === 'function') { try { if (await window._adminRefreshTok()) r = await send(); } catch(_r) {} }
  if (!r.ok) { const e = await r.json().catch(function(){ return {}; }); throw new Error((e.error && e.error.message) || ('HTTP ' + r.status)); }
}
async function notify(pid, title, body, type){
  try { await _fsCreate('notifications', { target: pid, title: String(title).slice(0, 150), body: String(body).slice(0, 300), type: type, read: false, createdAt: new Date() }); } catch(e) {}
}
// ── الواجهة الرئيسية ─────────────────────────────────────────
window.loadCommPage = async function(force){
  css();
  const R = document.getElementById('cm-root'); if (!R) return;
  let _d = null; if (!C.dLoaded) { C.dLoaded = true; _d = loadDraft(); }
  if (!C.at) R.innerHTML = '<div class="cm-empty">⏳ جارٍ التحميل…</div>';
  try { await load(!!force); }
  catch(e) {
    if (!C.at) { R.innerHTML = '<div class="cm-empty">⚠️ تعذّر تحميل مركز التواصل (' + esc(e.message || '') + ')<br>تأكد من نشر آخر قواعد Firestore (r77)<br><button class="cm-btn2" style="margin-top:10px" onclick="window.loadCommPage(true)">إعادة المحاولة</button></div>'; return; }
    showToast('⚠️ تعذّر التحديث — ' + (e.message || ''), 'error');
  }
  render();
  // r89b: المحادثة المفتوحة حالياً وصلها رد جديد → نعرضه فوراً ونعتبره مقروء (الأدمن قدامه)
  if (C.cur && document.getElementById('cm-ov')) {
    const ct = C.th.find(function(x){ return x.id === C.cur; });
    if (ct) {
      if (ct.aUnread) { ct.aUnread = false; badge(); _fsPatch('support', ct.id, { aUnread: false }).catch(function(){}); }
      if ((ct.msgs || []).length !== C.curN) { const fa = document.activeElement && document.activeElement.id === 'cm-rep'; drawThread(); if (fa) { const ta = document.getElementById('cm-rep'); if (ta) { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; } } }
    }
  }
  // r89b: جرس الإشعارات = نقطة «التواصل» — إشعار الدعم يفضل طول ما محادثته لسه ما اتقرتش، ويتحذف أول ما تتقري
  syncBell();
  window._cmOpenPending();
  if (_d) {
    if (C.tab === 'compose' && C.ann === null) loadAnn();
    if (_d.cur && C.th.some(function(x){ return x.id === _d.cur; })) window._cmOpen(_d.cur);
    if (window._cmHasDraft()) showToast('📝 تم استرجاع ما كتبته قبل إعادة فتح الصفحة', 'info');
  }
  setTimeout(function(){ sweep().catch(function(){}); }, 4000);
};
// تنظيف أسبوعي: إشعارات مركز التواصل المقروءة الأقدم من 14 يوماً (المحتوى نفسه باقٍ في الصندوق والمحادثات) — حتى لا تكبر قراءات دخول الأعضاء
async function sweep(){
  if (window._currentRole !== 'admin') return;
  let last = 0; try { last = parseInt(localStorage.getItem('pe_comm_sweep') || '0', 10) || 0; } catch(_l) {}
  if (Date.now() - last < 7 * 86400000) return;
  try { localStorage.setItem('pe_comm_sweep', String(Date.now())); } catch(_s) {}
  const cut = Date.now() - 14 * 86400000; let n = 0;
  for (const ty of ['comm_ann', 'comm_dm', 'comm_reply', 'comm_status']) {
    try { const a = await _fsQuery('notifications', [['type', ty], ['read', true]]); const old = a.filter(function(x){ return _tsMs(x.createdAt) && _tsMs(x.createdAt) < cut; }); await pool(old, function(d){ return _fsDelete('notifications', d.docId); }); n += old.length; } catch(_q) {}
  }
  return n;
}
window._cmReload = function(){ if (document.getElementById('page-comm') && document.getElementById('page-comm').classList.contains('active')) window.loadCommPage(true); else load(true).catch(function(){}); };
window._cmTab = function(t){ C.tab = t; saveDraft(); render(); if (t === 'compose' && C.ann === null) loadAnn(); };
window._cmFlt = function(f){ C.f = f; render(); };
function render(){
  const R = document.getElementById('cm-root'); if (!R) return;
  const tk = C.th.filter(function(t){ return t.type === 'ticket'; }), dm = C.th.filter(function(t){ return t.type === 'dm'; });
  const nT = tk.filter(function(t){ return t.aUnread; }).length, nD = dm.filter(function(t){ return t.aUnread; }).length;
  let h = '<div class="cm-tabs" role="tablist">'
    + '<button class="cm-tab' + (C.tab === 'tickets' ? ' on' : '') + '" role="tab" onclick="window._cmTab(\'tickets\')">🎫 تذاكر الدعم' + (nT ? ' <span class="cm-n">' + nT + '</span>' : '') + '</button>'
    + '<button class="cm-tab' + (C.tab === 'dms' ? ' on' : '') + '" role="tab" onclick="window._cmTab(\'dms\')">💬 الرسائل' + (nD ? ' <span class="cm-n">' + nD + '</span>' : '') + '</button>'
    + '<button class="cm-tab' + (C.tab === 'compose' ? ' on' : '') + '" role="tab" onclick="window._cmTab(\'compose\')">📢 إرسال تعميم</button></div>';
  if (C.tab === 'tickets') h += ticketsHtml(tk);
  else if (C.tab === 'dms') h += dmsHtml(dm);
  else h += composeHtml();
  R.innerHTML = h;
}
function firstRespAvg(tk){
  let s = 0, n = 0;
  tk.forEach(function(t){ const a = (t.msgs || []).find(function(m){ return m.f === 'a'; }); const c = _tsMs(t.createdAt); if (a && c) { const d = _tsMs(a.at) - c; if (d >= 0) { s += d; n++; } } });
  if (!n) return '—'; const hrs = s / n / 3600000;
  return hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + ' د' : (Math.round(hrs * 10) / 10).toLocaleString('ar-EG') + ' س';
}
function ticketsHtml(tk){
  const cnt = { open:0, prog:0, wait:0, done:0, closed:0 }; tk.forEach(function(t){ if (cnt[t.status] != null) cnt[t.status]++; });
  let h = '<div class="cm-kpis"><div class="cm-kpi"><b>' + cnt.open + '</b><span>مفتوحة</span></div><div class="cm-kpi"><b>' + cnt.prog + '</b><span>قيد المعالجة</span></div>'
    + '<div class="cm-kpi"><b>' + cnt.wait + '</b><span>بانتظار العضو</span></div><div class="cm-kpi"><b>' + firstRespAvg(tk) + '</b><span>متوسط أول رد</span></div></div>';
  const F = [['active','النشطة'],['open','مفتوحة'],['prog','قيد المعالجة'],['wait','بانتظار العضو'],['done','تم الحل'],['closed','مغلقة'],['all','الكل']];
  h += '<div class="cm-flt">' + F.map(function(f){ return '<button class="cm-chip' + (C.f === f[0] ? ' on' : '') + '" onclick="window._cmFlt(\'' + f[0] + '\')">' + f[1] + '</button>'; }).join('') + '</div>';
  const list = tk.filter(function(t){ return C.f === 'all' || (C.f === 'active' ? ['open','prog','wait'].indexOf(t.status) >= 0 : t.status === C.f); });
  if (!list.length) h += '<div class="cm-empty">' + (tk.length ? 'لا توجد تذاكر في هذا التصنيف' : '🎫 لا توجد تذاكر دعم بعد<br>عندما يفتح عضو أو تاجر تذكرة ستظهر هنا ويصلك إشعار') + '</div>';
  h += list.map(function(t){
    const last = (t.msgs || [])[(t.msgs || []).length - 1] || {}, img = (t.msgs || []).some(function(m){ return m.i; });
    return '<button class="cm-card' + (t.aUnread ? ' un' : '') + '" onclick="window._cmOpen(\'' + esc(t.id) + '\')">'
      + '<div class="cm-row"><span style="direction:ltr">' + tno(t.id) + '</span>' + stB(t.status) + '</div>'
      + '<div class="cm-tt">' + (t.aUnread ? '<i class="cm-dot"></i>' : '') + '<span>' + esc(t.subject) + '</span></div>'
      + '<div style="font-size:12.5px;color:var(--text)">' + esc(t.oname || '') + ' · ' + kindL(t.kind) + ' <span style="direction:ltr;display:inline-block">' + esc(t.owner) + '</span></div>'
      + '<div class="cm-row" style="margin-top:4px"><span>' + esc(CAT_L[t.cat] || '') + (img ? ' · 📎 صورة' : '') + ' · ' + (last.f === 'u' ? 'آخر رد من العضو' : 'آخر رد منك') + ' ' + when(t.updatedAt) + '</span><span>' + esc(t.assignee || 'غير مُسندة') + (t.rate ? ' · ' + '★'.repeat(t.rate) : '') + '</span></div></button>';
  }).join('');
  return h + '<div style="text-align:center;margin-top:6px"><button class="cm-btn2" onclick="window.loadCommPage(true)">🔄 تحديث</button></div>';
}
function dmsHtml(dm){
  let h = '<div class="cm-empty" style="padding:4px 8px 12px">رسائل مباشرة أرسلتها الإدارة لعضو أو تاجر بعينه — يمكنه الرد عليها. لإرسال رسالة جديدة: «إرسال تعميم» ← «شخص محدد»</div>';
  if (!dm.length) return h + '<div class="cm-empty">💬 لم تُرسل رسائل مباشرة بعد</div>';
  return h + dm.map(function(t){
    const last = (t.msgs || [])[(t.msgs || []).length - 1] || {};
    return '<button class="cm-card' + (t.aUnread ? ' un' : '') + '" onclick="window._cmOpen(\'' + esc(t.id) + '\')">'
      + '<div class="cm-row"><span>' + esc(t.oname || '') + ' · ' + kindL(t.kind) + ' <span style="direction:ltr;display:inline-block">' + esc(t.owner) + '</span></span>' + (t.status === 'closed' ? stB('closed') : '') + '</div>'
      + '<div class="cm-tt">' + (t.aUnread ? '<i class="cm-dot"></i>' : '') + '<span>' + esc(t.subject) + '</span></div>'
      + '<div class="cm-row"><span>' + (last.f === 'u' ? 'ردّ: ' : '') + esc(String(last.t || '').slice(0, 70)) + '</span><span>' + when(t.updatedAt) + '</span></div></button>';
  }).join('') + '<div style="text-align:center;margin-top:6px"><button class="cm-btn2" onclick="window.loadCommPage(true)">🔄 تحديث</button></div>';
}
// ── المحادثة ─────────────────────────────────────────────────
window._cmOpen = function(id){
  const t = C.th.find(function(x){ return x.id === id; }); if (!t) return;
  C.cur = id; C.draft = C.reps[id] || ''; saveDraft();
  if (t.aUnread) { t.aUnread = false; badge(); _fsPatch('support', id, { aUnread: false }).catch(function(){}); }
  drawThread(); render(); syncBell();
};
// r89b: إشعارات «الدعم» في الجرس مربوطة بصاحب المحادثة (البوابات بتكتب «(من PEG-…)» في آخر الإشعار):
// نحذف الإشعار لما ما يبقاش لصاحبه أي محادثة غير مقروءة — كده الجرس ونقطة «التواصل» دايماً متطابقين
function _supOwner(d){ const m = String((d && d.body) || '').match(/\(من ([^()]+)\)\s*$/); return m ? m[1].trim() : ''; }
function syncBell(){
  if (!C.at || !window._dropNotifsByType) return;
  const un = {}; let any = false;
  C.th.forEach(function(t){ if (t.aUnread) { un[String(t.owner || '')] = 1; any = true; } });
  window._dropNotifsByType('support', function(d){ const o = _supOwner(d); return o ? !un[o] : !any; }).catch(function(){});
}
// r89b: الضغط على إشعار دعم من الجرس → يفتح المحادثة بتاعته مباشرة (رقم التذكرة في العنوان، أو أحدث محادثة غير مقروءة لصاحبه)
window._cmOpenPending = function(){
  const p = window._cmPendingOpen; if (!p || !C.at) return;
  window._cmPendingOpen = null;
  const own = _supOwner({ body: p.body });
  let t = C.th.find(function(x){ return x.type !== 'dm' && p.title.indexOf(tno(x.id)) >= 0 && (!own || x.owner === own); });
  if (!t && own) t = C.th.find(function(x){ return x.owner === own && x.aUnread; }) || C.th.find(function(x){ return x.owner === own; });
  if (t) window._cmOpen(t.id);
};
window._cmClose = function(){ const o = document.getElementById('cm-ov'); if (o) o.remove(); C.cur = null; saveDraft(); };
function drawThread(){
  const t = C.th.find(function(x){ return x.id === C.cur; }); if (!t) return window._cmClose();
  let o = document.getElementById('cm-ov');
  if (!o) { o = document.createElement('div'); o.id = 'cm-ov'; o.className = 'cm-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.onclick = function(e){ if (e.target === o) window._cmClose(); }; document.body.appendChild(o); }
  const dm = t.type === 'dm', msgs = t.msgs || [], closed = t.status === 'closed';
  C.curN = msgs.length;
  let h = '<div class="cm-panel"><div class="cm-ph"><div style="flex:1;min-width:0">'
    + '<div style="font-weight:900;font-size:15px;color:#fff;line-height:1.5">' + (dm ? 'رسالة: ' : '') + esc(t.subject) + '</div>'
    + '<div class="cm-row" style="justify-content:flex-start;flex-wrap:wrap;margin-top:2px">' + (dm ? '' : '<span style="direction:ltr">' + tno(t.id) + '</span><span>' + esc(CAT_L[t.cat] || '') + '</span>') + stB(t.status) + '</div>'
    + '<div style="font-size:12.5px;color:var(--text);margin-top:4px">' + esc(t.oname || '') + ' · ' + kindL(t.kind) + ' <span style="direction:ltr;display:inline-block">' + esc(t.owner) + '</span>' + (t.assignee ? ' · المسؤول: ' + esc(t.assignee) : '') + '</div></div>'
    + '<button class="cm-x" aria-label="إغلاق" onclick="window._cmClose()">✕</button></div><div class="cm-body" id="cm-body">';
  h += msgs.map(function(m){
    const u = m.f === 'u';
    return '<div class="cm-msg ' + (u ? 'u' : 'a') + '"><div class="cm-who">' + esc(u ? (m.n || t.oname || '') : (m.n || 'الإدارة')) + '</div>' + esc(m.t)
      + (m.i ? '<button class="cm-img" data-img="' + esc(m.i) + '" onclick="window._cmZoom(\'' + esc(m.i) + '\')">' + (C.imgs[m.i] ? '<img src="' + C.imgs[m.i] + '" alt="صورة مرفقة" style="width:100%;border-radius:10px;display:block">' : '⏳ صورة مرفقة') + '</button>' : '')
      + '<div class="cm-tm">' + when(m.at) + '</div></div>';
  }).join('');
  if (t.rate) h += '<div class="cm-row" style="justify-content:center">تقييم العضو: ' + '★'.repeat(t.rate) + '☆'.repeat(5 - t.rate) + '</div>';
  h += '</div><div class="cm-foot">';
  if (!closed && msgs.length < 60) {
    h += '<label class="cm-lbl" for="cm-rep" style="margin-top:0">ردّك</label><textarea id="cm-rep" class="cm-in" maxlength="' + MAX_TXT + '" placeholder="اكتب ردك…" oninput="window._cmDraft(this.value)">' + esc(C.draft || '') + '</textarea>'
      + '<div class="cm-actions">'
      + (dm ? '<button class="cm-btn" id="cm-send" onclick="window._cmReply(\'\')">إرسال</button>'
            : '<button class="cm-btn" id="cm-send" onclick="window._cmReply(\'wait\')">إرسال الرد</button><button class="cm-btn2" onclick="window._cmReply(\'done\')">إرسال + تم الحل</button>')
      + '</div>';
  } else if (!closed) h += '<div class="cm-row" style="justify-content:center">وصلت المحادثة للحد الأقصى (60 رسالة)</div>';
  h += '<div class="cm-actions" style="flex-wrap:wrap">';
  if (!dm) h += '<select class="cm-in" style="flex:1;min-width:150px" aria-label="تغيير الحالة" onchange="window._cmStatus(this.value)">' + Object.keys(ST).map(function(k){ return '<option value="' + k + '"' + (t.status === k ? ' selected' : '') + '>الحالة: ' + ST[k][0] + '</option>'; }).join('') + '</select>';
  else h += '<button class="cm-btn2" onclick="window._cmStatus(\'' + (closed ? 'open' : 'closed') + '\')">' + (closed ? 'إعادة فتح المحادثة' : 'إغلاق المحادثة') + '</button>';
  h += '<button class="cm-btn3" onclick="window._cmDelete()">حذف</button></div></div></div>';
  o.innerHTML = h;
  msgs.forEach(function(m){ if (m.i && !C.imgs[m.i]) loadImg(m.i); });
  const b = document.getElementById('cm-body'); if (b) b.scrollTop = b.scrollHeight;
}
window._cmDraft = function(v){ C.draft = v; if (C.cur) C.reps[C.cur] = v; saveDraft(); };
async function loadImg(id){
  if (C.imgs[id] === 0) return; C.imgs[id] = 0;
  try { const d = await _fsGetDocRaw('support_img', id, true); if (d && d.img) { C.imgs[id] = d.img; const b = document.querySelector('#cm-ov [data-img="' + id + '"]'); if (b) b.innerHTML = '<img src="' + d.img + '" alt="صورة مرفقة" style="width:100%;border-radius:10px;display:block">'; } else { delete C.imgs[id]; const b0 = document.querySelector('#cm-ov [data-img="' + id + '"]'); if (b0) b0.textContent = 'الصورة غير متاحة'; } }
  catch(e) { delete C.imgs[id]; const b2 = document.querySelector('#cm-ov [data-img="' + id + '"]'); if (b2) b2.textContent = '⚠️ تعذّر تحميل الصورة'; }
}
window._cmZoom = function(id){ const d = C.imgs[id]; if (!d) return; const x = document.createElement('div'); x.className = 'cm-zoom'; x.innerHTML = '<img src="' + d + '" alt="صورة مرفقة">'; x.onclick = function(){ x.remove(); }; document.body.appendChild(x); };
window._cmReply = async function(st){
  if (C.busy) return;
  const t = C.th.find(function(x){ return x.id === C.cur; }); if (!t) return;
  const txt = String(C.draft || '').trim();
  if (!txt) { showToast('اكتب الرد أولاً', 'error'); return; }
  C.busy = true; const btn = document.getElementById('cm-send'); if (btn) btn.disabled = true;
  const msg = { f: 'a', n: myName(), t: txt.slice(0, MAX_TXT), i: '', at: new Date() };
  const set = { uUnread: true, aUnread: false };
  if (t.type === 'ticket' && st) set.status = st;
  if (!t.assignee) set.assignee = myLabel();
  try {
    await _append(t.id, msg, set);
    Object.assign(t, set); t.msgs = (t.msgs || []).concat([msg]); t.updatedAt = new Date();
    C.draft = ''; delete C.reps[t.id]; saveDraft();
    const head = t.type === 'dm' ? '💬 رد من الإدارة: ' + String(t.subject || '').slice(0, 60) : (st === 'done' ? '✅ تم حل تذكرتك ' : '💬 رد على تذكرتك ') + tno(t.id);
    notify(t.owner, head, txt.slice(0, 200), 'comm_reply');
    try { logActivity('رد على ' + (t.type === 'dm' ? 'رسالة' : 'تذكرة دعم'), t.owner, (t.type === 'dm' ? '' : tno(t.id) + ' — ') + String(t.subject || '').slice(0, 60)); } catch(_l) {}
    showToast('✅ تم إرسال الرد', 'success');
    drawThread(); render(); syncBell();
  } catch(e) { showToast('❌ لم يُرسل الرد: ' + (e.message || ''), 'error'); }
  C.busy = false; if (btn) btn.disabled = false;
};
window._cmStatus = async function(st){
  const t = C.th.find(function(x){ return x.id === C.cur; }); if (!t || !ST[st] || t.status === st) return;
  try {
    const set = { status: st, updatedAt: new Date() };
    if (st === 'done' || st === 'closed') set.uUnread = true;
    await _fsPatch('support', t.id, set); Object.assign(t, set);
    if (t.type === 'ticket' && (st === 'done' || st === 'closed')) notify(t.owner, (st === 'done' ? '✅ تم حل تذكرتك ' : '🔒 تم إغلاق تذكرتك ') + tno(t.id), String(t.subject || '').slice(0, 120) + ' — يمكنك تقييم الخدمة من «الدعم»', 'comm_status');
    showToast('تم تغيير الحالة إلى «' + ST[st][0] + '»', 'success');
    drawThread(); render();
  } catch(e) { showToast('❌ ' + (e.message || ''), 'error'); }
};
window._cmDelete = async function(){
  const t = C.th.find(function(x){ return x.id === C.cur; }); if (!t) return;
  if (!(await window._peConfirm('حذف ' + (t.type === 'dm' ? 'هذه الرسالة' : 'التذكرة ' + tno(t.id)) + ' وكل ردودها وصورها نهائياً؟\nستختفي أيضاً من عند ' + (t.kind === 'v' ? 'التاجر' : 'العضو') + '.', { tone: 'danger', title: 'حذف المحادثة', ok: 'حذف نهائي' }))) return;
  showLoading(true);
  try {
    const imgs = (t.msgs || []).map(function(m){ return m.i; }).filter(Boolean);
    for (const i of imgs) { try { await _fsDelete('support_img', i); } catch(_i) {} }
    await _fsDelete('support', t.id);
    C.th = C.th.filter(function(x){ return x.id !== t.id; }); delete C.reps[t.id];
    try { logActivity('حذف محادثة دعم', t.owner, (t.type === 'dm' ? '' : tno(t.id) + ' — ') + String(t.subject || '').slice(0, 60)); } catch(_l) {}
    window._cmClose(); badge(); render(); showToast('تم الحذف', 'success');
  } catch(e) { showToast('❌ ' + (e.message || ''), 'error'); }
  showLoading(false);
};
// ── الإرسال: شخص محدد أو مجموعة ───────────────────────────────
const P = function(){ return C.comp; };
window._cmC = function(k, v){ P()[k] = v; saveDraft(); if (k === 'q') { drawRes(); return; } if (k === 'title' || k === 'body') return; render(); };
window._cmAud = function(a){ P().aud = a; saveDraft(); render(); };
window._cmCond = function(k){ const c = P().conds; c[k] = !c[k]; if (k === 'exp14' && c.exp14) c.expired = false; if (k === 'expired' && c.expired) c.exp14 = false; saveDraft(); render(); };
window._cmPick = function(kind, pid){ P().person = { kind: kind, pid: pid }; P().q = ''; saveDraft(); render(); };
const active = function(x){ return x && x.status === 'active' && x.id; };
function people(){
  const out = [];
  (window._members || []).forEach(function(m){ if (active(m)) out.push({ kind: 'm', pid: m.id, doc: m.docId, name: m.name || '', sub: (m.model || '') + (m.year ? ' ' + m.year : ''), q: [m.id, m.name, m.phone, m.plate].join(' ') }); });
  (window._vendors || []).forEach(function(v){ if (active(v)) out.push({ kind: 'v', pid: v.id, doc: v.docId, name: v.storeName || v.manager || '', sub: v.category || '', q: [v.id, v.storeName, v.manager, v.phone, v.category].join(' ') }); });
  return out;
}
function findPerson(){ const p = P().person; if (!p) return null; return people().find(function(x){ return x.kind === p.kind && x.pid === p.pid; }) || null; }
function recips(){
  const c = P(), K = c.conds, now = Date.now(), out = [];
  const subOk = function(x){
    if (K.unpaid && x.plan !== 'unpaid') return false;
    const end = _tsMs(x.subEnd);
    if (K.exp14 && !(end && end >= now && end - now <= 14 * 86400000)) return false;
    if (K.expired && !(end && end < now)) return false;
    return true;
  };
  if (c.aud !== 'v') (window._members || []).forEach(function(m){ if (active(m) && subOk(m) && (!c.model || String(m.model || '').trim() === c.model)) out.push({ kind: 'm', pid: m.id, name: m.name || '' }); });
  if (c.aud !== 'm') (window._vendors || []).forEach(function(v){ if (active(v) && subOk(v) && (!c.cat || String(v.category || '').trim() === c.cat)) out.push({ kind: 'v', pid: v.id, name: v.storeName || v.manager || '' }); });
  return out;
}
function uniq(list){ const s = {}; list.forEach(function(x){ x = String(x || '').trim(); if (x) s[x] = 1; }); return Object.keys(s).sort(); }
function summary(){
  const c = P(), K = c.conds, parts = [];
  if (K.exp14) parts.push('ينتهي اشتراكهم خلال 14 يوماً'); if (K.expired) parts.push('اشتراكهم منتهٍ'); if (K.unpaid) parts.push('غير المدفوعين');
  if (c.model && c.aud !== 'v') parts.push('موديل ' + c.model); if (c.cat && c.aud !== 'm') parts.push('فئة ' + c.cat);
  const a = { m: 'الأعضاء', v: 'التجار', all: 'الأعضاء والتجار' }[c.aud];
  return parts.length ? a + ' — ' + parts.join(' + ') : 'كل ' + a + ' النشطين';
}
function composeHtml(){
  const c = P(), K = c.conds;
  if (!(window._members || []).length && !(window._vendors || []).length) return '<div class="cm-empty">⏳ بيانات الأعضاء والتجار لم تُحمَّل بعد — انتظر لحظات ثم افتح التبويب مرة أخرى</div>';
  let h = '<span class="cm-lbl" style="margin-top:0">إلى من؟</span><div class="cm-seg" role="radiogroup">'
    + '<button class="' + (c.mode === 'one' ? 'on' : '') + '" role="radio" aria-checked="' + (c.mode === 'one') + '" onclick="window._cmC(\'mode\',\'one\')">👤 شخص محدد</button>'
    + '<button class="' + (c.mode === 'group' ? 'on' : '') + '" role="radio" aria-checked="' + (c.mode === 'group') + '" onclick="window._cmC(\'mode\',\'group\')">👥 مجموعة</button></div>';
  if (c.mode === 'one') {
    const p = findPerson();
    if (p) h += '<div class="cm-sel"><div><div style="font-weight:800;color:#fff">' + esc(p.name) + '</div><div style="font-size:12px;color:var(--text-muted)">' + kindL(p.kind) + ' · <span style="direction:ltr;display:inline-block">' + esc(p.pid) + '</span>' + (p.sub ? ' · ' + esc(p.sub) : '') + '</div></div><button class="cm-btn2" onclick="window._cmC(\'person\',null)">تغيير</button></div>'
      + '<div class="cm-sub">تصله كرسالة مباشرة ويستطيع الرد عليها — تجدها في تبويب «الرسائل»</div>';
    else h += '<label class="cm-lbl" for="cm-q">ابحث بالاسم أو رقم العضوية أو الهاتف</label><input id="cm-q" class="cm-in" autocomplete="off" value="' + esc(c.q) + '" oninput="window._cmC(\'q\',this.value)" placeholder="مثال: PEG-00388 أو اسم المحل"><div class="cm-res" id="cm-res"></div>';
  } else {
    const models = uniq((window._members || []).filter(active).map(function(m){ return m.model; })), cats = uniq((window._vendors || []).filter(active).map(function(v){ return v.category; }));
    h += '<div class="cm-sub">١. الجمهور</div><div class="cm-aud">' + [['m','الأعضاء'],['v','التجار'],['all','الجميع']].map(function(a){ return '<button class="' + (c.aud === a[0] ? 'on' : '') + '" onclick="window._cmAud(\'' + a[0] + '\')">' + a[1] + '</button>'; }).join('') + '</div>'
      + '<div class="cm-sub">٢. تضييق اختياري — اختر شرطاً أو أكثر، ويصل لمن تنطبق عليه كل الشروط</div><div class="cm-wrap">'
      + [['exp14','ينتهي اشتراكه خلال 14 يوماً'],['expired','اشتراكه منتهٍ'],['unpaid','غير مدفوع']].map(function(k){ return '<button class="cm-chip' + (K[k[0]] ? ' on' : '') + '" aria-pressed="' + !!K[k[0]] + '" onclick="window._cmCond(\'' + k[0] + '\')">' + (K[k[0]] ? '✓ ' : '') + k[1] + '</button>'; }).join('') + '</div>';
    if (c.aud !== 'v' && models.length) h += '<label class="cm-lbl" for="cm-model">موديل السيارة (للأعضاء)</label><select id="cm-model" class="cm-in" onchange="window._cmC(\'model\',this.value)"><option value="">كل الموديلات</option>' + models.map(function(m){ return '<option' + (c.model === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select>';
    if (c.aud !== 'm' && cats.length) h += '<label class="cm-lbl" for="cm-cat">فئة التاجر (للتجار)</label><select id="cm-cat" class="cm-in" onchange="window._cmC(\'cat\',this.value)"><option value="">كل الفئات</option>' + cats.map(function(x){ return '<option' + (c.cat === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    const r = recips();
    h += '<div class="cm-count"><span>' + esc(summary()) + '</span><b>سيصل إلى ' + r.length + '</b></div>'
      + (r.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:12.5px;color:#E2C472;min-height:32px">عرض المستلمين</summary><div class="cm-prev">' + r.slice(0, 300).map(function(x){ return esc(x.name) + ' — ' + esc(x.pid); }).join('<br>') + (r.length > 300 ? '<br>…' : '') + '</div></details>' : '');
  }
  h += '<label class="cm-lbl" for="cm-title">العنوان *</label><input id="cm-title" class="cm-in" maxlength="120" value="' + esc(c.title) + '" oninput="window._cmC(\'title\',this.value)" placeholder="' + (c.mode === 'one' ? 'مثال: تحديث صورة الرخصة' : 'مثال: موعد رحلة الأعضاء') + '">'
    + '<label class="cm-lbl" for="cm-body">نص الرسالة *</label><textarea id="cm-body" class="cm-in" maxlength="' + MAX_TXT + '" oninput="window._cmC(\'body\',this.value)">' + esc(c.body) + '</textarea>'
    + '<div class="cm-actions"><button class="cm-btn" id="cm-go" onclick="window._cmSend()">' + (c.mode === 'one' ? 'إرسال الرسالة' : 'إرسال التعميم') + '</button></div>';
  h += '<div class="cm-lbl" style="margin-top:22px">التعميمات السابقة</div><div id="cm-ann">' + annHtml() + '</div>';
  setTimeout(drawRes, 0);
  return h;
}
function drawRes(){
  const box = document.getElementById('cm-res'); if (!box) return;
  const q = String(P().q || '').trim().toLowerCase().replace(/[٠-٩]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); });
  if (q.length < 2) { box.innerHTML = '<div class="cm-sub" style="margin:4px 2px">اكتب حرفين على الأقل</div>'; return; }
  const qd = q.replace(/\D/g, '');
  const res = people().filter(function(p){ const s = p.q.toLowerCase(); return s.indexOf(q) >= 0 || (qd.length >= 4 && s.replace(/\D/g, '').indexOf(qd.replace(/^0+/, '')) >= 0); }).slice(0, 8);
  box.innerHTML = res.length ? res.map(function(p){ return '<button onclick="window._cmPick(\'' + p.kind + '\',\'' + esc(p.pid) + '\')"><b style="color:#fff">' + esc(p.name) + '</b> <span style="color:var(--text-muted);font-size:12px">· ' + kindL(p.kind) + ' · <span style="direction:ltr;display:inline-block">' + esc(p.pid) + '</span>' + (p.sub ? ' · ' + esc(p.sub) : '') + '</span></button>'; }).join('') : '<div class="cm-sub" style="margin:4px 2px">لا توجد نتائج</div>';
}
function annHtml(){
  if (C.ann === null) return '<div class="cm-empty">⏳ جارٍ التحميل…</div>';
  if (!C.ann.length) return '<div class="cm-empty" style="padding:12px">لم تُرسل تعميمات بعد</div>';
  return C.ann.map(function(a){
    return '<div class="cm-ann"><div class="cm-row"><span>' + when(a.createdAt) + ' · ' + esc(a.by || '') + '</span><span>وصل إلى ' + (a.sent != null ? a.sent : a.count) + (a.sent != null && a.sent < a.count ? ' من ' + a.count : '') + '</span></div>'
      + '<div class="cm-tt">' + esc(a.title) + '</div><div style="font-size:12.5px;color:var(--text);white-space:pre-wrap;line-height:1.7">' + esc(String(a.body || '').slice(0, 300)) + '</div>'
      + '<div class="cm-row" style="margin-top:6px"><span>' + esc(a.aud || '') + '</span><button class="cm-btn3" style="min-height:36px" onclick="window._cmAnnDel(\'' + esc(a.id) + '\')">حذف من صناديق الوارد</button></div></div>';
  }).join('');
}
async function loadAnn(){
  try { const a = await _fsGetCollection('announcements', true); C.ann = a.map(function(x){ x.id = x.docId; return x; }).sort(function(p, q){ return _tsMs(q.createdAt) - _tsMs(p.createdAt); }); }
  catch(e) { C.ann = []; }
  const b = document.getElementById('cm-ann'); if (b) b.innerHTML = annHtml();
}
// تنفيذ مهام كثيرة بالتوازي المحدود (6 في نفس الوقت)
async function pool(items, fn, onStep){
  let i = 0, ok = 0, fail = 0;
  const worker = async function(){ while (i < items.length) { const x = items[i++]; try { await fn(x); ok++; } catch(e) { fail++; } if (onStep) onStep(ok + fail); } };
  await Promise.all([0,1,2,3,4,5].map(worker));
  return { ok: ok, fail: fail };
}
window._cmSend = async function(){
  if (C.busy) return;
  const c = P(), title = String(c.title || '').trim(), body = String(c.body || '').trim();
  if (title.length < 3) { showToast('اكتب عنواناً (3 أحرف على الأقل)', 'error'); return; }
  if (body.length < 3) { showToast('اكتب نص الرسالة', 'error'); return; }
  const btn = document.getElementById('cm-go');
  if (c.mode === 'one') {
    const p = findPerson(); if (!p) { showToast('اختر الشخص أولاً', 'error'); return; }
    if (!p.doc) { showToast('تعذّر تحديد حساب المستلم — حدّث الصفحة', 'error'); return; }
    if (!(await window._peConfirm('إرسال رسالة مباشرة إلى ' + p.name + ' (' + p.pid + ')؟', { title: 'إرسال رسالة', ok: 'إرسال' }))) return;
    C.busy = true; if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ الإرسال…'; }
    try {
      const now = new Date();
      const r = await _fsCreate('support', { type: 'dm', kind: p.kind, owner: p.pid, odoc: p.doc, oname: String(p.name).slice(0, 80), cat: 'dm', subject: title.slice(0, 120), status: 'open',
        msgs: [{ f: 'a', n: myName(), t: body.slice(0, MAX_TXT), i: '', at: now }], assignee: myLabel(), uUnread: true, aUnread: false, createdAt: now, updatedAt: now });
      await notify(p.pid, '💬 رسالة من الإدارة: ' + title.slice(0, 80), body.slice(0, 200), 'comm_dm');
      try { logActivity('رسالة مباشرة', p.pid, title.slice(0, 80)); } catch(_l) {}
      const id = r && r.name ? String(r.name).split('/').pop() : '';
      if (id) C.th.unshift({ id: id, docId: id, type: 'dm', kind: p.kind, owner: p.pid, odoc: p.doc, oname: p.name, cat: 'dm', subject: title, status: 'open', msgs: [{ f: 'a', n: myName(), t: body, i: '', at: now }], assignee: myLabel(), uUnread: true, aUnread: false, createdAt: now, updatedAt: now });
      c.title = ''; c.body = ''; c.person = null; saveDraft();
      showToast('✅ تم إرسال الرسالة إلى ' + p.name, 'success');
      C.tab = 'dms'; render();
    } catch(e) { showToast('❌ لم تُرسل: ' + (e.message || ''), 'error'); }
    C.busy = false; if (btn) { btn.disabled = false; btn.textContent = 'إرسال الرسالة'; }
    return;
  }
  const list = recips();
  if (!list.length) { showToast('لا يوجد مستلمون بهذه الاختيارات', 'error'); return; }
  if (!(await window._peConfirm('إرسال التعميم «' + title + '» إلى ' + list.length + ' مستلم؟\n' + summary(), { title: 'إرسال تعميم', ok: 'إرسال إلى ' + list.length }))) return;
  C.busy = true; if (btn) { btn.disabled = true; btn.textContent = '⏳ جارٍ الإرسال…'; }
  try {
    const now = new Date(), by = myName();
    const rec = await _fsCreate('announcements', { title: title.slice(0, 120), body: body.slice(0, MAX_TXT), aud: summary(), count: list.length, sent: 0, by: myLabel(), createdAt: now });
    const gid = String(rec.name).split('/').pop();
    const res = await pool(list, async function(x){
      await _fsCreate('inbox', { target: x.pid, title: title.slice(0, 120), body: body.slice(0, MAX_TXT), by: by, grp: gid, read: false, createdAt: now });
      try { await _fsCreate('notifications', { target: x.pid, title: '📢 ' + title.slice(0, 120), body: body.slice(0, 200), type: 'comm_ann', data: { type: 'comm_ann', grp: gid }, read: false, createdAt: now }); } catch(_n) {}
    }, function(n){ if (btn) btn.textContent = '⏳ ' + n + ' / ' + list.length; });
    try { await _fsPatch('announcements', gid, { sent: res.ok }); } catch(_p) {}
    try { logActivity('إرسال تعميم', 'inbox', title.slice(0, 60) + ' — ' + res.ok + '/' + list.length); } catch(_l) {}
    if (res.fail) showToast('⚠️ وصل التعميم إلى ' + res.ok + ' وتعذّر ' + res.fail + ' — تحقق من الاتصال', 'error');
    else showToast('✅ تم إرسال التعميم إلى ' + res.ok + ' مستلم', 'success');
    c.title = ''; c.body = ''; saveDraft(); C.ann = null; render(); loadAnn();
  } catch(e) { showToast('❌ لم يُرسل التعميم: ' + (e.message || ''), 'error'); }
  C.busy = false; const b2 = document.getElementById('cm-go'); if (b2) { b2.disabled = false; b2.textContent = 'إرسال التعميم'; }
};
window._cmAnnDel = async function(id){
  const a = (C.ann || []).find(function(x){ return x.id === id; }); if (!a) return;
  if (!(await window._peConfirm('حذف التعميم «' + (a.title || '') + '» من صناديق الوارد لكل المستلمين؟', { tone: 'danger', title: 'حذف التعميم', ok: 'حذف' }))) return;
  showLoading(true);
  try {
    const docs = await _fsQuery('inbox', [['grp', id]]);
    const r = await pool(docs, function(d){ return _fsDelete('inbox', d.docId); });
    try { const ns = await _fsQuery('notifications', [['data.grp', id]]); await pool(ns, function(d){ return _fsDelete('notifications', d.docId); }); } catch(_n) {}
    if (!r.fail) await _fsDelete('announcements', id);
    C.ann = (C.ann || []).filter(function(x){ return r.fail || x.id !== id; });
    try { logActivity('حذف تعميم', 'inbox', String(a.title || '').slice(0, 60)); } catch(_l) {}
    showToast(r.fail ? '⚠️ حُذف من ' + r.ok + ' وتعذّر ' + r.fail + ' — أعد المحاولة' : '✅ تم حذف التعميم', r.fail ? 'error' : 'success');
    const b = document.getElementById('cm-ann'); if (b) b.innerHTML = annHtml();
  } catch(e) { showToast('❌ ' + (e.message || ''), 'error'); }
  showLoading(false);
};
window.__peLazy_comm = 'v2.3';
})();
