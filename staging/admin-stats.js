/* PE-LAZY:stats build v2.0 — صفحة «الإحصائيات» + تقرير الأمان في لوحة التحكم، تُحمَّل عند فتح الصفحة فقط (r82) */
// نُقل كما هو من admin.html بدون تعديل في المنطق. يعمل في النطاق العام مثل مكانه الأصلي (esc و showToast و _fsGetCollection من window).
// ══════════════════════════════════════════════════════════════
// STATISTICS PAGE
// ══════════════════════════════════════════════════════════════
window.loadStatistics = async function() {
  // تحديث البيانات من Firestore عبر window._loadAll (الوحيد المتاح في هذا الـ scope)
  try { await window._loadAll(); } catch(_) {}
  // Members
  const members = window._members || [];
  const active  = members.filter(x => x.status === 'active').length;
  const frozen  = members.filter(x => x.status === 'frozen').length;
  const pending = members.filter(x => x.status === 'pending').length;

  document.getElementById('st-members-total').textContent   = active + frozen;
  document.getElementById('st-members-active').textContent  = active;
  document.getElementById('st-members-frozen').textContent  = frozen;
  document.getElementById('st-members-pending').textContent = pending;

  // Models breakdown
  const modelMap = {};
  members.filter(x => x.status !== 'pending').forEach(x => {
    const mod = esc(x.model) || 'غير محدد';
    modelMap[mod] = (modelMap[mod] || 0) + 1;
  });
  const sortedModels = Object.entries(modelMap).sort((a,b) => b[1]-a[1]);
  const modelWrap = document.getElementById('st-models-wrap');
  if (modelWrap && sortedModels.length) {
    const total = sortedModels.reduce((s,[,c]) => s+c, 0);
    modelWrap.innerHTML = '<div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;font-weight:700;letter-spacing:1px">توزيع الموديلات</div>' +
      sortedModels.map(([mod, count]) => {
        const pct = Math.round(count / total * 100);
        return `<div style="margin-bottom:8px">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
            <span style="color:white;font-weight:600">${mod}</span>
            <span style="color:var(--gold)">${count} (${pct}%)</span>
          </div>
          <div style="background:rgba(255,255,255,0.06);border-radius:4px;height:6px">
            <div style="background:linear-gradient(90deg,var(--gold-dark),var(--gold));width:${pct}%;height:100%;border-radius:4px;transition:width 0.5s"></div>
          </div>
        </div>`;
      }).join('');
  }

  // Vendors
  const vendors = window._vendors || [];
  const vFrozen = vendors.filter(x => x.status === 'frozen').length;
  document.getElementById('st-vendors-total').textContent   = vendors.filter(x => x.status !== 'pending').length;
  document.getElementById('st-vendors-active').textContent  = vendors.filter(x => x.status === 'active').length;
  document.getElementById('st-vendors-pending').textContent = vendors.filter(x => x.status === 'pending').length;
  const stVF = document.getElementById('st-vendors-frozen');
  if (stVF) stVF.textContent = vFrozen;

  // Categories breakdown
  const catMap = {};
  vendors.filter(x => x.status === 'active').forEach(x => {
    const cat = esc(x.category) || 'غير محدد';
    catMap[cat] = (catMap[cat] || 0) + 1;
  });
  const sortedCats = Object.entries(catMap).sort((a,b) => b[1]-a[1]);
  const catWrap = document.getElementById('st-categories-wrap');
  if (catWrap && sortedCats.length) {
    catWrap.innerHTML = '<div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;font-weight:700;letter-spacing:1px">الفئات</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
      sortedCats.map(([cat, count]) =>
        `<span style="background:rgba(201,168,76,0.1);border:1px solid rgba(201,168,76,0.2);border-radius:20px;padding:4px 12px;font-size:12px;color:var(--gold)">${cat} <strong>${count}</strong></span>`
      ).join('') + '</div>';
  }

  // Offers
  const offers = window._offers || [];
  const today = new Date().toISOString().slice(0,10);
  const activeOffers = offers.filter(o => {
    if (o.offerType === 'date') return o.offerEndDate >= today;
    if (o.offerType === 'qty')  return (o.offerQtyRemaining || 0) > 0;
    return true;
  });
  document.getElementById('st-offers-total').textContent  = offers.length;
  document.getElementById('st-offers-active').textContent = activeOffers.length;

  // Offer requests — fetch fresh
  try {
    const reqs = await (window._fsGetCollection||_fsGetCollection)('offer_requests').catch(()=>[]);
    document.getElementById('st-requests-total').textContent = reqs.length;
    document.getElementById('st-requests-done').textContent  = reqs.filter(r => r.status === 'delivered').length;
  } catch(e) {
    document.getElementById('st-requests-total').textContent = '—';
    document.getElementById('st-requests-done').textContent  = '—';
  }

  // Firestore rules display
  const rulesEl = document.getElementById('st-rules-display');
  if (rulesEl) {
    if (window._firestoreRulesText) rulesEl.textContent = window._firestoreRulesText;
    else if (window.FIRESTORE_RULES_TEMPLATE) rulesEl.textContent = window.FIRESTORE_RULES_TEMPLATE;
    else { rulesEl.textContent = '⏳ جارٍ تحميل نص القواعد…'; window._peLazy('rules').then(function(){ rulesEl.textContent = window.FIRESTORE_RULES_TEMPLATE; }).catch(function(){ rulesEl.textContent = '⚠️ تعذّر تحميل نص القواعد — تحقق من الاتصال ثم أعد فتح الصفحة'; }); }
  }
};

// Security report
window.loadSecurityReport = async function() {
  const el = document.getElementById('st-security-content');
  const upd = document.getElementById('st-security-updated');
  if (!el) return;
  el.innerHTML = '<div style="color:var(--text-muted);font-size:13px;text-align:center;padding:20px">⏳ جارٍ التحميل…</div>';

  try {
    // جلب آخر 50 سجل نشاط
    // r68: آخر 100 سجل فقط (بدل قراءة السجل كاملاً) — يكفي لتقرير آخر 24 ساعة
    let _statLogs; try { _statLogs = window._fsLogPage ? await window._fsLogPage(null, 100) : await (window._fsGetCollection||_fsGetCollection)('activity_log'); } catch(_lp) { _statLogs = await (window._fsGetCollection||_fsGetCollection)('activity_log'); }
    const logs = _statLogs;
    const failed = logs.filter(l => l.action && l.action.includes('فاشلة'));
    const edits  = logs.filter(l => l.action && l.action.includes('تعديل'));
    const resets = logs.filter(l => l.action && l.action.includes('Reset'));

    // Failed logins last 24h
    const now = Date.now();
    const last24h = failed.filter(l => {
      if (!l.timestamp) return false;
      const ts = l.timestamp.toMillis ? l.timestamp.toMillis() : (l.timestamp.seconds * 1000);
      return (now - ts) < 86400000;
    });

    el.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:14px">
        <div style="background:rgba(255,107,107,0.08);border:1px solid rgba(255,107,107,0.2);border-radius:10px;padding:14px;text-align:center">
          <div style="font-size:22px;font-weight:900;color:#FF6B6B">${last24h.length}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px">محاولات دخول فاشلة (24h)</div>
        </div>
        <div style="background:rgba(201,168,76,0.08);border:1px solid rgba(201,168,76,0.2);border-radius:10px;padding:14px;text-align:center">
          <div style="font-size:22px;font-weight:900;color:var(--gold)">${edits.length}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px">تعديلات على البيانات</div>
        </div>
        <div style="background:rgba(100,180,255,0.08);border:1px solid rgba(100,180,255,0.2);border-radius:10px;padding:14px;text-align:center">
          <div style="font-size:22px;font-weight:900;color:#64B4FF">${resets.length}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px">طلبات Reset</div>
        </div>
      </div>
      ${last24h.length > 0 ? `
      <div style="background:rgba(255,107,107,0.05);border:1px solid rgba(255,107,107,0.15);border-radius:8px;padding:12px">
        <div style="font-size:12px;font-weight:700;color:#FF6B6B;margin-bottom:8px">⚠️ آخر محاولات الدخول الفاشلة</div>
        ${last24h.slice(-5).reverse().map(l => `
          <div style="font-size:11px;color:var(--text-muted);border-bottom:1px solid rgba(255,255,255,0.05);padding:5px 0">
            ${esc(l.action || '—')} — <span style="color:#aaa">${esc(l.details || '')}</span>
          </div>`).join('')}
      </div>` : '<div style="font-size:12px;color:#00C864;text-align:center;padding:10px">✅ لا توجد محاولات دخول فاشلة في آخر 24 ساعة</div>'}
    `;
    if (upd) upd.textContent = 'آخر تحديث: ' + new Date().toLocaleTimeString('ar-EG');
  } catch(e) {
    el.innerHTML = `<div style="color:#FF6B6B;font-size:13px;text-align:center;padding:20px">❌ خطأ: ${esc(e.message)}</div>`;
  }
};

window.__peLazy_stats = 'v2.0';
