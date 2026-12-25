/* PE-LAZY:rules build v2.3 — نص قواعد Firestore (المرجع الأساسي) — يُعرض في «الإحصائيات» ويُنسخ للنشر (r74) */
window.FIRESTORE_RULES_TEMPLATE = `rules_version = '2';

// ═══════════════════════════════════════════════════════════════════════════
// Proton Egypt — Firestore rules, PHASE B2 + فريق الإدارة + الاشتراكات + البلاغات والحظر (build r65, 2026-12-20)
// مجانية بالكامل (خطة Spark): لا Cloud Functions ولا أي خدمة مدفوعة.
//
// الفكرة:
//  • هاش كلمة مرور العضو/التاجر في member_secrets / vendor_secrets — لا يقرؤه إلا الأدمن.
//  • الدخول = كتابة sessions/<uid>_m أو <uid>_v ومعها proof؛ القاعدة تقارنه بالهاش.
//    نجاح الكتابة يعني أن كلمة المرور صحيحة، فيُربط جهاز الزائر (uid المجهول) بالحساب.
//  • كل كتابة باسم عضو/تاجر تشترط جلسة صحيحة (تسقط تلقائياً عند تغيير كلمة المرور
//    أو تجميد الحساب أو بعد 30 يوماً).
//  • صور الرخص في member_private (للأدمن فقط).
//  • حالة القبول (status) ورقم العضوية (id) لا يغيّرها إلا الأدمن.
//
// B2: members و offer_requests و notifications لم تعد مقروءة للزوار — كل عضو/تاجر يقرأ ما يخصه فقط.
// صفحة التحقق والاستعلام تقرأ public_cards / request_status (بيانات مختصرة يكتبها الأدمن تلقائياً).
// العروض ودليل التجار والتقييمات ما زالت عامة لأنها محتوى عام.
// ═══════════════════════════════════════════════════════════════════════════
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() {
      return request.auth != null;
    }

    function isAdmin() {
      return signedIn()
        && exists(/databases/$(database)/documents/admins/$(request.auth.uid));
    }

    // مساعد الأدمن: حساب Firebase له مستند staff/{uid} (يُنشأ من قائمة المطور)
    function isStaff() {
      return signedIn()
        && exists(/databases/$(database)/documents/staff/$(request.auth.uid));
    }

    function onlyChanged(keys) {
      return request.resource.data.diff(resource.data).affectedKeys().hasOnly(keys);
    }

    // ── جلسة العضو ─────────────────────────────────────────────
    function mSessPath() {
      return /databases/$(database)/documents/sessions/$(request.auth.uid + '_m');
    }
    function mSess() {
      return get(mSessPath()).data;
    }
    function isMember() {
      return signedIn()
        && exists(mSessPath())
        && mSess().kind == 'member'
        && get(/databases/$(database)/documents/member_secrets/$(mSess().docId)).data.hash == mSess().proof
        && get(/databases/$(database)/documents/members/$(mSess().docId)).data.status == 'active'
        && get(/databases/$(database)/documents/members/$(mSess().docId)).data.id == mSess().pid
        && request.time < mSess().at + duration.value(30, 'd');
    }

    // ── جلسة التاجر ────────────────────────────────────────────
    function vSessPath() {
      return /databases/$(database)/documents/sessions/$(request.auth.uid + '_v');
    }
    function vSess() {
      return get(vSessPath()).data;
    }
    function isVendor() {
      return signedIn()
        && exists(vSessPath())
        && vSess().kind == 'vendor'
        && get(/databases/$(database)/documents/vendor_secrets/$(vSess().docId)).data.hash == vSess().proof
        && get(/databases/$(database)/documents/vendors/$(vSess().docId)).data.status == 'active'
        && get(/databases/$(database)/documents/vendors/$(vSess().docId)).data.id == vSess().pid
        && request.time < vSess().at + duration.value(30, 'd');
    }

    // كتابة الجلسة = التحقق من كلمة المرور
    // r12: الاشتراك — الحساب بدون subEnd (الحسابات التجريبية/القديمة) يعتبر ساري دائماً؛ مهلة 7 أيام بعد الانتهاء
    function mSubOk() {
      let m = get(/databases/$(database)/documents/members/$(mSess().docId)).data;
      return m.get('plan', '') != 'unpaid'
        && (!('subEnd' in m) || m.subEnd > request.time - duration.value(7, 'd'));
    }
    function vSubOk() {
      let v = get(/databases/$(database)/documents/vendors/$(vSess().docId)).data;
      return v.get('plan', '') != 'unpaid'
        && (!('subEnd' in v) || v.subEnd > request.time - duration.value(7, 'd'));
    }
    function subFieldsOk(prefix) {
      return request.resource.data.id is string
        && request.resource.data.id.matches('^' + prefix + '-[0-9]{5,6}$');
    }

    // r17: مفتاح تشغيل المتجر (app_config/features.store)
    function storeOn() {
      return get(/databases/$(database)/documents/app_config/features).data.get('store', false) == true;
    }

    function storeOpenOk() {
      return get(/databases/$(database)/documents/app_config/features).data.get('storeOpen', true) != false;
    }
    function marketOn() {
      return get(/databases/$(database)/documents/app_config/features).data.get('market', false) == true;
    }
    // r27: دخول الزائر للسوق — مفتاح مستقل من الأدمن (غياب المفتاح = مغلق)
    function visOn() {
      return get(/databases/$(database)/documents/app_config/features).data.get('marketVisitors', false) == true;
    }
    function visPath() {
      return /databases/$(database)/documents/market_visitors/$(request.auth.uid);
    }
    function isVis() {
      return signedIn() && marketOn() && visOn() && exists(visPath())
        && !get(visPath()).data.get('blocked', false);
    }
    function vLinked(sellerDoc) {
      let p = /databases/$(database)/documents/market_vlink/$(sellerDoc + '__' + request.auth.uid);
      return exists(p) && get(p).data.st == 'approved';
    }
    function negFinal(st) {
      return st in ['closed', 'ended', 'released', 'cancelled', 'sold'];
    }
    function visNameOk(n) {
      return n is string && n.size() >= 2 && n.size() <= 40;
    }
    function adPriceOk(p) {
      return p is int && p >= 10000 && p <= 20000000;
    }
    function mktCfg() {
      return exists(/databases/$(database)/documents/app_config/market)
        ? get(/databases/$(database)/documents/app_config/market).data : {};
    }
    function adSlotNo(id) {
      return id.split('_')[id.split('_').size() - 1];
    }
    function adOwnId(id) {
      return id.split('_').size() >= 2
        && adSlotNo(id).matches('^[1-9]$')
        && id == mSess().docId + '_' + adSlotNo(id);
    }
    function adSlotOk(id) {
      let m = get(/databases/$(database)/documents/members/$(mSess().docId)).data;
      return adOwnId(id)
        && ((int(adSlotNo(id)) <= 8
              && int(adSlotNo(id)) <= mktCfg().get('adSlots', 2) + m.get('adExtra', 0))
            || (adSlotNo(id) == '9' && m.get('featQ', []).size() > 0));
    }
    function mktPrice(item) {
      return mktCfg().get(item == 'extra' ? 'pExtra' : (item == 'f7' ? 'pF7' : (item == 'f15' ? 'pF15' : 'pF30')), 0);
    }

    function dayNo() {
      return int(request.time.toMillis() / 86400000);
    }
    function adDoc(adId) {
      return get(/databases/$(database)/documents/market_ads/$(adId)).data;
    }
    function negOfferOk(adId, amt) {
      let ad = adDoc(adId);
      return amt is int && amt * 2 >= ad.price && amt <= ad.price
        && ad.status == 'active' && ad.expiresAt > request.time;
    }
    function dailyBumped(md) {
      let p = /databases/$(database)/documents/market_daily/$(md);
      return getAfter(p).data.d == dayNo()
        && getAfter(p).data.c == ((exists(p) && get(p).data.d == dayNo()) ? get(p).data.c + 1 : 1);
    }
    // r72: معرّف مستند تلقائي (20 حرفاً/رقماً) — يمنع إنشاء مستندات بمعرّفات مصنوعة تحمل رموزاً
    function autoId(id) {
      return id.matches('^[A-Za-z0-9]{20}$');
    }
    // r72: شكل الإشعار وحجمه
    function notifShapeOk() {
      let d = request.resource.data;
      return d.keys().hasOnly(['target', 'title', 'body', 'data', 'read', 'type', 'createdAt'])
        && d.target is string && d.target.size() <= 60
        && d.title is string && d.title.size() <= 150
        && d.body is string && d.body.size() <= 1000
        && d.get('read', false) == false;
    }
    function phoneOk(p) {
      return p is string && p.matches('^01[0-9]{9}$');
    }
    function rateOk(r) {
      return r is int && r >= 1 && r <= 5;
    }
    function negAfter(nid) {
      return getAfter(/databases/$(database)/documents/market_negs/$(nid)).data;
    }
    function trustOk(md) {
      let nid = request.resource.data.lastNeg;
      let after = negAfter(nid);
      let before = get(/databases/$(database)/documents/market_negs/$(nid)).data;
      let n0 = resource == null ? 0 : resource.data.n;
      let s0 = resource == null ? 0 : resource.data.sum;
      return request.resource.data.keys().hasOnly(['sum', 'n', 'lastNeg'])
        && request.resource.data.n == n0 + 1
        && ((md == after.sellerDoc && after.buyerDoc == mSess().docId
              && !('rateByBuyer' in before) && request.resource.data.sum == s0 + after.rateByBuyer)
            || (md == after.buyerDoc && after.sellerDoc == mSess().docId
              && !('rateBySeller' in before) && request.resource.data.sum == s0 + after.rateBySeller));
    }

    function sessionShapeOk() {
      return request.resource.data.keys().hasOnly(['kind', 'docId', 'pid', 'proof', 'at'])
        && request.resource.data.keys().hasAll(['kind', 'docId', 'pid', 'proof', 'at'])
        && request.resource.data.docId is string
        && request.resource.data.pid is string
        && request.resource.data.proof is string
        && request.resource.data.at == request.time;
    }
    function memberSessionWriteOk(sid) {
      return request.resource.data.kind == 'member'
        && sid == request.auth.uid + '_m'
        && exists(/databases/$(database)/documents/member_secrets/$(request.resource.data.docId))
        && get(/databases/$(database)/documents/member_secrets/$(request.resource.data.docId)).data.hash == request.resource.data.proof
        && get(/databases/$(database)/documents/members/$(request.resource.data.docId)).data.status == 'active'
        && get(/databases/$(database)/documents/members/$(request.resource.data.docId)).data.id == request.resource.data.pid;
    }
    function vendorSessionWriteOk(sid) {
      return request.resource.data.kind == 'vendor'
        && sid == request.auth.uid + '_v'
        && exists(/databases/$(database)/documents/vendor_secrets/$(request.resource.data.docId))
        && get(/databases/$(database)/documents/vendor_secrets/$(request.resource.data.docId)).data.hash == request.resource.data.proof
        && get(/databases/$(database)/documents/vendors/$(request.resource.data.docId)).data.status == 'active'
        && get(/databases/$(database)/documents/vendors/$(request.resource.data.docId)).data.id == request.resource.data.pid;
    }

    // r79: دوال «حماية الحساب واستعادته» (معرّفة قبل أول استخدام في member_secrets / vendor_secrets)
    function recKey(d) {
      return d.kind + '_' + d.doc;
    }
    function recOwner(d) {
      return (d.kind == 'm' && isMember() && d.doc == mSess().docId && d.pid == mSess().pid)
        || (d.kind == 'v' && isVendor() && d.doc == vSess().docId && d.pid == vSess().pid);
    }
    function recPath(k) {
      return /databases/$(database)/documents/recovery/$(k);
    }
    function recAttPath(k) {
      return /databases/$(database)/documents/recovery_att/$(k);
    }
    function recCntPath(k) {
      return /databases/$(database)/documents/recovery_cnt/$(k);
    }
    // كلمة المرور الجديدة كُتبت في نفس الدفعة
    function recSecNow(kind, d) {
      return (kind == 'm' && getAfter(/databases/$(database)/documents/member_secrets/$(d)).data.updatedAt == request.time)
        || (kind == 'v' && getAfter(/databases/$(database)/documents/vendor_secrets/$(d)).data.updatedAt == request.time);
    }
    function recHex(x) {
      return x is string && x.matches('^[0-9a-f]{64}$');
    }
    function recQOk(q) {
      return q is string && q.size() >= 5 && q.size() <= 120;
    }
    // آخر 7–9 أرقام من هاتف الحساب المسجّل
    function recPhoneOk(kind, d, ph) {
      return ph is string && ph.matches('^[0-9]{7,9}$')
        && ((kind == 'm' && string(get(/databases/$(database)/documents/members/$(d)).data.get('phone', '')).matches('^.*' + ph + '$'))
          || (kind == 'v' && string(get(/databases/$(database)/documents/vendors/$(d)).data.get('phone', '')).matches('^.*' + ph + '$')));
    }
    // التخمين المسجّل حديث (10 دقائق) ويطابق الإجابة أو الكود
    function recGuessOk(k) {
      let a = get(recAttPath(k)).data;
      let r = get(recPath(k)).data;
      return a.at > request.time - duration.value(10, 'm')
        && a.g != ''
        && ((a.m == 'a' && a.g == r.ah) || (a.m == 'c' && a.g == r.ch));
    }
    // كلمة مرور جديدة بالاستعادة: تخمين صحيح يُمسح في نفس الدفعة + الكود يُستبدل إذا استُخدم
    function recReset(kind, sid) {
      let k = kind + '_' + sid;
      return recGuessOk(k)
        && getAfter(recAttPath(k)).data.g == ''
        && (get(recAttPath(k)).data.m == 'a' || getAfter(recPath(k)).data.ch != get(recPath(k)).data.ch)
        && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
        && request.resource.data.hash is string
        && request.resource.data.hash.matches('^[0-9a-f]{32}$')
        && request.resource.data.updatedAt == request.time;
    }
    match /sessions/{sid} {
      allow read, delete: if isAdmin()
        || (signedIn() && (sid == request.auth.uid + '_m' || sid == request.auth.uid + '_v'));
      allow create, update: if signedIn() && sessionShapeOk()
        && (memberSessionWriteOk(sid) || vendorSessionWriteOk(sid));
    }

    // قائمة الأدمن: يقرأ الحساب مستنده فقط، والإنشاء من لوحة Firebase
    match /admins/{uid} {
      allow read: if signedIn() && (request.auth.uid == uid || isAdmin());
      allow create, update: if isAdmin() && uid != request.auth.uid
        && request.resource.data.role == 'admin';
      allow delete: if isAdmin() && uid != request.auth.uid;
    }

    match /staff/{uid} {
      allow read: if signedIn() && (request.auth.uid == uid || isAdmin());
      allow create, update: if isAdmin()
        && request.resource.data.role == 'assistant';
      allow delete: if isAdmin();
    }

    // إعدادات التطبيق: ثلاث وثائق عامة فقط؛ الباقي (adminAccounts, developerPassword...) للأدمن
    match /app_config/{docId} {
      allow read: if isAdmin()
        || (signedIn() && docId in ['ratingsEnabled', 'fcm', 'adminAuth', 'features', 'plans', 'terms', 'store', 'market', 'fun']);
      allow get: if docId in ['features', 'fun'];
      allow write: if isAdmin() || (isStaff() && docId == 'fun');
    }

    // مجموعة قديمة (قد تحتوي باسورد المطور القديم): للأدمن فقط
    match /settings/{docId} {
      allow read, write: if isAdmin();
    }

    // ── الأعضاء ────────────────────────────────────────────────
    match /members/{id} {
      allow read: if isAdmin()
        || (isMember() && mSess().docId == id)
        || isStaff();
      allow create: if isAdmin()
        || (signedIn() && autoId(id)
            && request.resource.data.status == 'pending'
            && request.resource.data.id == ''
            && !request.resource.data.keys().hasAny(['password', 'licenseData', 'passwordResetRequest',
                                                     'changeStatus', 'pendingChanges', 'privacyAccepted']));
      allow update: if isAdmin()
        // المساعد: قبول الطلب المعلّق فقط (الحالة + رقم العضوية + حذف الهاش القديم)
        || (isStaff() && resource.data.status == 'pending'
            && onlyChanged(['status', 'id', 'password', 'subStart', 'subEnd', 'plan', 'founder', 'seq', 'mustChange'])
            && request.resource.data.status == 'active'
            && subFieldsOk('PEG'))
        || (isStaff() && resource.data.status == 'active'
            && onlyChanged(['subStart', 'subEnd', 'plan', 'rem14', 'rem3'])
            && request.resource.data.subEnd is timestamp)
        // r15: المساعد يضيف رمز QR السري مرة واحدة فقط
        // r75: المساعد يطبّق/يرفض طلب تعديل العضو — الهاتف واللوحة فقط
        || (isStaff() && resource.data.status == 'active'
            && resource.data.get('changeStatus', '') == 'pending'
            && onlyChanged(['phone', 'plate', 'plateFree', 'changeStatus', 'pendingChanges'])
            && request.resource.data.changeStatus in ['approved', 'rejected']
            && request.resource.data.pendingChanges == {}
            && request.resource.data.get('phone', '') is string
            && (request.resource.data.get('phone', '') == resource.data.get('phone', '')
                || request.resource.data.phone.matches('^201[0125][0-9]{8}$')))
        || (isStaff() && !('qrToken' in resource.data)
            && onlyChanged(['qrToken'])
            && request.resource.data.qrToken.matches('^[A-Z2-9]{10}$'))
        // طلب نسيت كلمة المرور (أي زائر، علامة فقط)
        || (signedIn() && onlyChanged(['passwordResetRequest'])
            && request.resource.data.passwordResetRequest == true)
        // العضو نفسه: الموافقة على الخصوصية، طلب تعديل البيانات، حذف الهاش القديم
        || (onlyChanged(['privacyAccepted', 'privacyAcceptedAt', 'pendingChanges', 'changeStatus', 'password',
                         'deletionRequest', 'deletionRequestedAt', 'termsV', 'termsAt', 'mustChange'])
            && request.resource.data.get('mustChange', false) in [false, resource.data.get('mustChange', false)]
            && request.resource.data.get('deletionRequest', false) in [true, resource.data.get('deletionRequest', false)]
            && isMember() && mSess().docId == id
            && (!('password' in request.resource.data) || request.resource.data.password == resource.data.get('password', null))
            && request.resource.data.get('changeStatus', '') in ['pending', resource.data.get('changeStatus', '')]
            // r75: طلب التعديل يحتوي الهاتف/اللوحة/الرخصة فقط (الاسم والموديل مرتبطان برقم العضوية)
            && (request.resource.data.get('pendingChanges', {}) == resource.data.get('pendingChanges', {})
                || request.resource.data.get('pendingChanges', {}).keys().hasOnly(['phone', 'plate', 'license'])));
      allow delete: if isAdmin()
        || (isStaff() && resource.data.status == 'pending');
    }

    match /member_secrets/{id} {
      allow read, delete: if isAdmin();
      // ترحيل تلقائي عند أول دخول: مسموح فقط بنفس الهاش القديم الموجود في members
      allow create: if isAdmin()
        || (isStaff()
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash.matches('^[0-9a-f]{32}$')
            && get(/databases/$(database)/documents/members/$(id)).data.status == 'pending')
        || (signedIn()
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash is string
            && request.resource.data.hash.size() == 32
            && get(/databases/$(database)/documents/members/$(id)).data.get('password', '') == request.resource.data.hash)
        || recReset('m', id);
      // تغيير كلمة المرور: العضو بجلسة صحيحة (أثبت كلمة المرور الحالية)
      allow update: if isAdmin()
        || (isMember() && mSess().docId == id
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash is string
            && request.resource.data.hash.matches('^[0-9a-f]{32}$'))
        || recReset('m', id);
    }

    // صورة الرخصة: يرفعها صاحب الطلب مرة واحدة، ويقرؤها الأدمن فقط
    match /member_private/{id} {
      allow read: if isAdmin() || isStaff();
      allow delete: if isAdmin();
      // r75: المساعد يعتمد صورة الرخصة الجديدة ضمن طلب تعديل قيد المراجعة
      allow update: if isAdmin()
        || (isStaff()
            && request.resource.data.keys().hasOnly(['licenseData', 'createdAt'])
            && request.resource.data.licenseData is string
            && request.resource.data.licenseData.size() < 260000
            && get(/databases/$(database)/documents/members/$(id)).data.get('changeStatus', '') == 'pending');
      allow create: if isAdmin()
        || (isStaff()
            && request.resource.data.keys().hasOnly(['licenseData', 'createdAt'])
            && request.resource.data.licenseData is string
            && request.resource.data.licenseData.size() < 260000
            && get(/databases/$(database)/documents/members/$(id)).data.get('changeStatus', '') == 'pending')
        || (signedIn()
            && request.resource.data.keys().hasOnly(['licenseData', 'createdAt'])
            && request.resource.data.licenseData is string
            && request.resource.data.licenseData.size() < 260000
            && get(/databases/$(database)/documents/members/$(id)).data.status == 'pending');
    }

    // ── التجار ─────────────────────────────────────────────────
    match /vendors/{id} {
      allow read: if signedIn();
      allow create: if isAdmin()
        || (signedIn() && autoId(id)
            && request.resource.data.status == 'pending'
            && request.resource.data.id == ''
            && request.resource.data.get('password', '') == ''
            && request.resource.data.get('resetRequest', false) == false);
      allow update: if isAdmin()
        || (isStaff() && resource.data.status == 'pending'
            && onlyChanged(['status', 'id', 'password', 'subStart', 'subEnd', 'plan', 'founder', 'seq', 'mustChange'])
            && request.resource.data.status == 'active'
            && subFieldsOk('SRV'))
        || (isStaff() && resource.data.status == 'active'
            && onlyChanged(['subStart', 'subEnd', 'plan', 'rem14', 'rem3'])
            && request.resource.data.subEnd is timestamp)
        || (signedIn() && onlyChanged(['resetRequest'])
            && request.resource.data.resetRequest == true)
        || (onlyChanged(['storeName', 'manager', 'phone', 'location', 'lat', 'lng', 'password', 'termsV', 'termsAt', 'mustChange'])
            && request.resource.data.get('mustChange', false) in [false, resource.data.get('mustChange', false)]
            && isVendor() && vSess().docId == id
            && (!('password' in request.resource.data) || request.resource.data.password == resource.data.get('password', '')));
      allow delete: if isAdmin()
        || (isStaff() && resource.data.status == 'pending');
    }

    match /vendor_secrets/{id} {
      allow read, delete: if isAdmin();
      allow create: if isAdmin()
        || (isStaff()
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash.matches('^[0-9a-f]{32}$')
            && get(/databases/$(database)/documents/vendors/$(id)).data.status == 'pending')
        || (signedIn()
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash is string
            && request.resource.data.hash.size() == 32
            && get(/databases/$(database)/documents/vendors/$(id)).data.get('password', '') == request.resource.data.hash)
        || recReset('v', id);
      allow update: if isAdmin()
        || (isVendor() && vSess().docId == id
            && request.resource.data.keys().hasOnly(['hash', 'updatedAt'])
            && request.resource.data.hash is string
            && request.resource.data.hash.matches('^[0-9a-f]{32}$'))
        || recReset('v', id);
    }

    // r40: طلب تغيير الرخصة — العضو يرفع صورة جديدة، والأدمن يراجعها
    match /member_lic_req/{id} {
      allow read: if isAdmin() || isStaff();
      allow delete: if isAdmin() || isStaff();
      allow create, update: if isAdmin()
        || (isMember() && mSess().docId == id
            && request.resource.data.keys().hasOnly(['licenseData', 'createdAt'])
            && request.resource.data.licenseData is string
            && request.resource.data.licenseData.size() < 260000);
    }

    // r40: صور أصناف العرض — مستند لكل صنف {offerId}_{idx}
    match /offer_images/{id} {
      allow read: if signedIn();
      allow create, update: if isAdmin()
        || (isVendor()
            && request.resource.data.keys().hasOnly(['offerId', 'vendorId', 'idx', 'image'])
            && request.resource.data.vendorId == vSess().pid
            && request.resource.data.idx is int
            && request.resource.data.idx >= 0 && request.resource.data.idx < 20
            && id == request.resource.data.offerId + '_' + string(request.resource.data.idx)
            && request.resource.data.image is string
            && request.resource.data.image.size() < 90000
            && get(/databases/$(database)/documents/offers/$(request.resource.data.offerId)).data.vendorId == vSess().pid
            && (resource == null || resource.data.vendorId == vSess().pid));
      allow delete: if isAdmin() || isStaff()
        || (isVendor() && resource.data.vendorId == vSess().pid);
    }

    // ── العروض: التاجر يضيف (معلّق) ويعدّل ويحذف عروضه، والموافقة للأدمن ──
    match /offers/{id} {
      allow read: if signedIn();
      allow create: if isAdmin()
        || (isVendor() && vSubOk()
            && request.resource.data.vendorId == vSess().pid
            && request.resource.data.status == 'pending');
      allow update: if isAdmin() || isStaff()
        || (isVendor()
            && resource.data.vendorId == vSess().pid
            && request.resource.data.vendorId == vSess().pid
            && (request.resource.data.status == resource.data.status
                || request.resource.data.status in ['pending', 'expired']));
      allow delete: if isAdmin() || isStaff()
        || (isVendor() && resource.data.vendorId == vSess().pid);
    }

    // ── طلبات الاستفادة ────────────────────────────────────────
    match /offer_requests/{id} {
      allow read: if isAdmin()
        || (isMember() && resource.data.memberId == mSess().pid)
        || (isVendor() && resource.data.vendorId == vSess().pid)
        || isStaff();
      allow create: if isAdmin()
        || (isMember() && mSubOk()
            && request.resource.data.memberId == mSess().pid
            && request.resource.data.status == 'pending'
            && request.resource.data.offerId is string
            && get(/databases/$(database)/documents/offers/$(request.resource.data.offerId)).data.status == 'active'
            && get(/databases/$(database)/documents/offers/$(request.resource.data.offerId)).data.vendorId == request.resource.data.vendorId);
      allow update: if isAdmin()
        || (request.resource.data.status == 'cancelled'
            && onlyChanged(['status'])
            && isMember() && resource.data.memberId == mSess().pid)
        || (onlyChanged(['status', 'delivered'])
            && request.resource.data.status in ['pending', 'accepted', 'approved', 'rejected', 'cancelled', 'completed']
            && isVendor() && resource.data.vendorId == vSess().pid && vSubOk());
      allow delete: if isAdmin()
        || (isVendor() && resource.data.vendorId == vSess().pid);
    }

    // ── التقييمات: العضو بجلسته فقط، من 1 إلى 5 ─────────────────
    match /ratings/{id} {
      allow read: if signedIn();
      allow create: if isAdmin()
        || (isMember() && mSubOk()
            && request.resource.data.memberId == mSess().pid
            && request.resource.data.stars is int
            && request.resource.data.stars >= 1 && request.resource.data.stars <= 5);
      allow update: if isAdmin()
        || (isMember() && mSubOk()
            && resource.data.memberId == mSess().pid
            && onlyChanged(['stars', 'date'])
            && request.resource.data.stars is int
            && request.resource.data.stars >= 1 && request.resource.data.stars <= 5);
      allow delete: if isAdmin();
    }

    // ── الإشعارات ────────────────────────────────────────────────
    // r72: أي زائر يرسل للإدارة فقط؛ العضو → التاجر أو صاحب الإعلان؛ التاجر → العضو؛ الزائر الموثّق → صاحب الإعلان
    // (كان أي زائر مجهول يستطيع إرسال إشعار مزيّف لأي عضو أو تاجر)
    match /notifications/{id} {
      allow create: if isAdmin() || isStaff()
        || (signedIn() && autoId(id) && notifShapeOk()
            && (request.resource.data.target == 'admin'
                || (isMember() && request.resource.data.target.matches('^(SRV-[0-9]{5,6}|d:[A-Za-z0-9]{10,40})$'))
                || (isVendor() && request.resource.data.target.matches('^PEG-[0-9]{5,6}$'))
                || (isVis() && request.resource.data.target.matches('^d:[A-Za-z0-9]{10,40}$'))));
      allow read: if isAdmin()
        || (isMember() && resource.data.target == mSess().pid)
        || (isMember() && resource.data.target == 'd:' + mSess().docId)
        || (isVendor() && resource.data.target == vSess().pid)
        || isStaff();
      allow update: if isAdmin()
        || (onlyChanged(['read']) && request.resource.data.read == true
            && (isStaff()
                || (isMember() && (resource.data.target == mSess().pid || resource.data.target == 'd:' + mSess().docId))
                || (isVendor() && resource.data.target == vSess().pid)));
      allow delete: if isAdmin() || isStaff();
    }

    // ── بيانات عامة مختصرة (B2) ─────────────────────────────────
    // بطاقة العضو العامة: قراءة مستند واحد برقم العضوية فقط (بدون سرد)، والكتابة للأدمن
    match /public_cards/{pid} {
      allow get: if signedIn();
      allow list, write: if isAdmin() || isStaff();
    }

    // r15: البطاقة الكاملة برمز QR السري (10 أحرف عشوائية) — قراءة مستند واحد فقط بدون سرد
    match /card_tokens/{tok} {
      allow get: if signedIn();
      allow list, write: if isAdmin() || isStaff();
    }

    // r15: البلاغات — العضو/التاجر بجلسته فقط، والمراجعة والقرار للأدمن
    match /reports/{id} {
      allow read: if isAdmin() || isStaff();
      allow update, delete: if isAdmin();
      allow create: if autoId(id) && request.resource.data.keys().hasOnly(['byKind', 'byPid', 'byName', 'targetKind', 'targetId', 'reason', 'details', 'status', 'createdAt'])
        && request.resource.data.status == 'open'
        && request.resource.data.createdAt == request.time
        && request.resource.data.targetKind in ['member', 'vendor', 'ad']
        && request.resource.data.targetId is string
        && ((request.resource.data.targetKind != 'ad' && request.resource.data.targetId.matches('^(PEG|SRV)-[0-9]{5,6}$'))
            || (request.resource.data.targetKind == 'ad' && request.resource.data.targetId.matches('^[A-Za-z0-9_-]{6,60}_[1-9]$')))
        && request.resource.data.reason is string && request.resource.data.reason.size() <= 60
        && request.resource.data.details is string && request.resource.data.details.size() <= 600
        && request.resource.data.byName is string && request.resource.data.byName.size() <= 80
        && ((request.resource.data.byKind == 'member' && isMember()
              && request.resource.data.byPid == mSess().pid && request.resource.data.targetId != mSess().pid)
            || (request.resource.data.byKind == 'vendor' && isVendor()
              && request.resource.data.byPid == vSess().pid && request.resource.data.targetId != vSess().pid));
    }

    // r15: أرقام الهواتف المحظورة نهائياً — قراءة رقم واحد فقط، والكتابة للأدمن
    match /banned_phones/{phone} {
      allow get: if signedIn();
      allow list, write: if isAdmin();
    }

    // r31: حدود الصور المحفوظة
    function storeThumbOk() {
      return !('thumb' in request.resource.data)
        || (request.resource.data.thumb is string && request.resource.data.thumb.size() < 35000);
    }
    function carPhotoOk(p) {
      return p is string && p.size() < 130000;
    }
    function carPhotosOk(p) {
      return p.size() >= 1 && p.size() <= 5
        && carPhotoOk(p[0])
        && (p.size() < 2 || carPhotoOk(p[1]))
        && (p.size() < 3 || carPhotoOk(p[2]))
        && (p.size() < 4 || carPhotoOk(p[3]))
        && (p.size() < 5 || carPhotoOk(p[4]));
    }
    // r17: متجر قطع الغيار — الكتالوج للأدمن، والأعضاء يرون المنتجات الظاهرة فقط وقت تشغيل المتجر
    match /store_items/{id} {
      allow read: if isAdmin() || isStaff()
        || (signedIn() && storeOn() && resource.data.active == true);
      allow delete: if isAdmin();
      allow create: if isAdmin() && storeThumbOk();
      allow update: if (isAdmin() && storeThumbOk())
        || (isStaff() && onlyChanged(['stock', 'updatedAt'])
            && request.resource.data.stock is int && request.resource.data.stock >= 0);
    }
    match /store_item_images/{id} {
      allow get: if isAdmin() || isStaff() || (signedIn() && storeOn());
      allow list, delete: if isAdmin();
      allow create, update: if isAdmin()
        && request.resource.data.image is string && request.resource.data.image.size() < 160000;
    }
    // الطلب: عضو بجلسة واشتراك ساري والمتجر مفعّل — يقرأ طلباته فقط، ويلغي الجديد أو يرسل بيانات الدفع
    match /store_item_costs/{id} {
      allow read, write: if isAdmin();
    }
    match /store_orders/{id} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && resource.data.mdoc == mSess().docId);
      allow create: if isMember() && mSubOk() && storeOn() && storeOpenOk()
        && request.resource.data.keys().hasOnly(['mdoc', 'pid', 'name', 'items', 'total', 'payMethod', 'phone', 'gov', 'address', 'notes', 'status', 'createdAt', 'updatedAt'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.pid == mSess().pid
        && request.resource.data.status == 'new'
        && request.resource.data.createdAt == request.time
        && request.resource.data.items is list
        && request.resource.data.items.size() >= 1 && request.resource.data.items.size() <= 10
        && request.resource.data.total is number && request.resource.data.total > 0
        && request.resource.data.payMethod in ['instapay', 'vodafone', 'cod']
        && request.resource.data.phone is string && request.resource.data.phone.matches('^01[0-9]{9}$')
        && request.resource.data.gov is string && request.resource.data.gov.size() <= 40
        && request.resource.data.address is string && request.resource.data.address.size() >= 5 && request.resource.data.address.size() <= 300
        && request.resource.data.notes is string && request.resource.data.notes.size() <= 300
        && request.resource.data.name is string && request.resource.data.name.size() <= 80;
      allow update: if isAdmin() || isStaff()
        || (isMember() && resource.data.mdoc == mSess().docId
            && ((resource.data.status in ['new', 'awaiting_payment', 'payment_sent', 'confirmed']
                  && request.resource.data.status == 'cancelled'
                  && onlyChanged(['status', 'cancelBy', 'updatedAt']) && request.resource.data.cancelBy == 'member')
                // r17.1: إرجاع خلال 14 يوماً من التسليم
                || (resource.data.status == 'delivered' && request.resource.data.status == 'return_requested'
                  && request.time < resource.data.get('deliveredAt', resource.data.updatedAt) + duration.value(14, 'd')
                  && onlyChanged(['status', 'returnReason', 'returnNote', 'returnItems', 'returnAt', 'updatedAt'])
                  && (!('returnItems' in request.resource.data)
                      || (request.resource.data.returnItems is list
                          && request.resource.data.returnItems.size() >= 1
                          && request.resource.data.returnItems.size() <= 10))
                  && request.resource.data.returnReason in ['defect', 'wrong_item', 'not_needed']
                  && request.resource.data.returnNote is string && request.resource.data.returnNote.size() <= 300
                  && request.resource.data.returnAt == request.time)
                // r17.3: إخفاء طلب منتهٍ من قائمة العضو فقط
                || (resource.data.status in ['delivered', 'returned', 'cancelled', 'refused', 'return_rejected']
                  && onlyChanged(['hiddenByMember']) && request.resource.data.hiddenByMember == true)
                || (resource.data.status == 'awaiting_payment' && request.resource.data.status == 'payment_sent'
                  && onlyChanged(['status', 'payRef', 'updatedAt'])
                  && request.resource.data.payRef is string
                  && request.resource.data.payRef.size() >= 3 && request.resource.data.payRef.size() <= 60)));
      allow delete: if isAdmin();
    }

    // r16: اعتراض الحساب المحظور — بدون جلسة: القاعدة تتحقق أن الحساب محظور فعلاً وأن كلمة المرور صحيحة.
    // اعتراض واحد لكل حساب (الإنشاء فقط)، والأدمن يقرأ ويقرر ويحذف (الحذف يسمح باعتراض جديد)
    match /store_stock_moves/{id} {
      allow read: if isAdmin() || isStaff();
      allow create: if (isAdmin() || isStaff())
        && request.resource.data.keys().hasOnly(['item', 'name', 'delta', 'after', 'kind', 'ref', 'by', 'at'])
        && request.resource.data.item is string
        && request.resource.data.delta is int
        && request.resource.data.after is int && request.resource.data.after >= 0
        && request.resource.data.kind in ['opening', 'adjust', 'sale', 'cancel', 'refused', 'return'];
      allow update: if false;
      allow delete: if isAdmin();
    }

    match /market_ads/{id} {
      allow read: if isAdmin() || isStaff()
        || (signedIn() && marketOn() && resource.data.status in ['active', 'reserved'])
        || (isMember() && resource.data.mdoc == mSess().docId)
        || (isMember() && resource.data.status == 'sold'
            && exists(/databases/$(database)/documents/market_negs/$(id + '__' + mSess().docId)))
        || (signedIn() && resource.data.status == 'sold'
            && exists(/databases/$(database)/documents/market_negs/$(id + '__v_' + request.auth.uid)));
      allow create: if isMember() && mSubOk() && marketOn() && adSlotOk(id)
        && request.resource.data.keys().hasOnly(['mdoc', 'seller', 'model', 'year', 'gov', 'price', 'thumb', 'status', 'featured', 'createdAt', 'updatedAt'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.status == 'pending'
        && request.resource.data.featured == false
        && request.resource.data.createdAt == request.time
        && request.resource.data.model in ['Proton Wira', 'Proton Waja', 'Proton Gen-2', 'Proton Persona', 'Proton SAGA', 'Proton Exora', 'Proton Preve']
        && request.resource.data.year is int && request.resource.data.year >= 1985 && request.resource.data.year <= 2030
        && adPriceOk(request.resource.data.price)
        && request.resource.data.gov is string && request.resource.data.gov.size() <= 40
        && request.resource.data.seller is string && request.resource.data.seller.size() <= 40
        && request.resource.data.thumb is string && request.resource.data.thumb.size() < 30000;
      allow update: if isAdmin() || isStaff()
        || (isMember() && resource.data.mdoc == mSess().docId
            && ((onlyChanged(['price', 'updatedAt']) && adPriceOk(request.resource.data.price)
                  && resource.data.status in ['pending', 'active', 'hidden'])
                || (onlyChanged(['status', 'updatedAt'])
                  && ((resource.data.status in ['active', 'hidden', 'reserved'] && request.resource.data.status == 'sold')
                      || (resource.data.status == 'active' && request.resource.data.status == 'hidden')
                      || (resource.data.status == 'hidden' && request.resource.data.status == 'active'
                          && !resource.data.get('adminHidden', false) && resource.data.expiresAt > request.time)
                      || (resource.data.status in ['active', 'hidden'] && request.resource.data.status == 'pending'
                          && !resource.data.get('adminHidden', false) && marketOn() && mSubOk()
                          && resource.data.expiresAt < request.time + duration.value(3, 'd'))))
                || (onlyChanged(['status', 'reservedNeg', 'updatedAt'])
                  && ((resource.data.status == 'active' && request.resource.data.status == 'reserved'
                        && negAfter(request.resource.data.reservedNeg).st == 'accepted'
                        && negAfter(request.resource.data.reservedNeg).adId == id
                        && negAfter(request.resource.data.reservedNeg).sellerDoc == mSess().docId)
                      || (resource.data.status == 'reserved' && request.resource.data.status == 'active'
                        && request.resource.data.reservedNeg == ''
                        && negAfter(resource.data.reservedNeg).st == 'released')))));
      allow delete: if isAdmin() || (isMember() && resource.data.mdoc == mSess().docId);
    }
    match /market_details/{id} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && (adOwnId(id)
            || (marketOn() && get(/databases/$(database)/documents/market_ads/$(id)).data.status in ['active', 'reserved'])))
        || (signedIn() && marketOn() && visOn()
            && get(/databases/$(database)/documents/market_ads/$(id)).data.status in ['active', 'reserved']);
      allow create: if isMember() && adOwnId(id)
        && request.resource.data.keys().hasOnly(['mdoc', 'km', 'trans', 'color', 'cond', 'licence', 'desc', 'termsV', 'agreeAt'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.agreeAt == request.time
        && request.resource.data.km is int && request.resource.data.km >= 0 && request.resource.data.km <= 999999
        && request.resource.data.trans in ['manual', 'auto']
        && request.resource.data.cond in ['excellent', 'good', 'fair', 'needs_work']
        && request.resource.data.licence in ['valid', 'expired', 'none']
        && request.resource.data.color is string && request.resource.data.color.size() <= 30
        && request.resource.data.desc is string && request.resource.data.desc.size() <= 1500;
      allow update: if isAdmin();
      allow delete: if isAdmin() || (isMember() && adOwnId(id));
    }
    match /market_photos/{id} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && (adOwnId(id)
            || (marketOn() && get(/databases/$(database)/documents/market_ads/$(id)).data.status in ['active', 'reserved'])))
        || (signedIn() && marketOn() && visOn()
            && get(/databases/$(database)/documents/market_ads/$(id)).data.status in ['active', 'reserved']);
      allow create: if isMember() && adOwnId(id)
        && request.resource.data.keys().hasOnly(['mdoc', 'photos'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.photos is list
        && carPhotosOk(request.resource.data.photos);
      allow update: if isAdmin();
      allow delete: if isAdmin() || (isMember() && adOwnId(id));
    }
    match /market_private/{id} {
      allow read: if isAdmin() || isStaff();
      allow create: if isMember() && adOwnId(id)
        && request.resource.data.keys().hasOnly(['mdoc', 'licence', 'chassis'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.licence is string && request.resource.data.licence.size() < 260000
        && request.resource.data.chassis is string && request.resource.data.chassis.matches('^[A-Z0-9]{4,6}$');
      allow update: if isAdmin();
      allow delete: if isAdmin() || (isMember() && adOwnId(id));
    }

    match /market_negs/{nid} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && (resource.data.buyerDoc == mSess().docId || resource.data.sellerDoc == mSess().docId))
        || (signedIn() && resource.data.buyerDoc == 'v_' + request.auth.uid);
      allow create: if ((isMember() && mSubOk() && marketOn()
            && request.resource.data.keys().hasOnly(['adId', 'buyerDoc', 'sellerDoc', 'buyerName', 'adTitle', 'askPrice', 'amt', 'n', 'hist', 'st', 'createdAt', 'updatedAt'])
            && request.resource.data.buyerDoc == mSess().docId
            && request.resource.data.sellerDoc != mSess().docId)
          || (isVis()
            && request.resource.data.keys().hasOnly(['adId', 'buyerDoc', 'sellerDoc', 'buyerName', 'adTitle', 'askPrice', 'amt', 'n', 'hist', 'st', 'createdAt', 'updatedAt', 'vis'])
            && request.resource.data.buyerDoc == 'v_' + request.auth.uid
            && request.resource.data.vis == true
            && vLinked(request.resource.data.sellerDoc)))
        && nid == request.resource.data.adId + '__' + request.resource.data.buyerDoc
        && request.resource.data.sellerDoc == adDoc(request.resource.data.adId).mdoc
        && request.resource.data.askPrice == adDoc(request.resource.data.adId).price
        && request.resource.data.n == 1 && request.resource.data.st == 'pending'
        && negOfferOk(request.resource.data.adId, request.resource.data.amt)
        && request.resource.data.hist == [request.resource.data.amt]
        && request.resource.data.buyerName is string && request.resource.data.buyerName.size() <= 40
        && request.resource.data.adTitle is string && request.resource.data.adTitle.size() <= 60
        && request.resource.data.createdAt == request.time && request.resource.data.updatedAt == request.time
        && dailyBumped(request.resource.data.buyerDoc);
      allow update: if isAdmin()
        || (((isMember() && resource.data.buyerDoc == mSess().docId)
              || (signedIn() && resource.data.buyerDoc == 'v_' + request.auth.uid))
            && ((resource.data.st == 'unsuitable' && resource.data.n < 3
                  && ((isMember() && mSubOk()) || (isVis() && vLinked(resource.data.sellerDoc)))
                  && onlyChanged(['amt', 'n', 'hist', 'st', 'updatedAt'])
                  && request.resource.data.n == resource.data.n + 1
                  && request.resource.data.st == 'pending'
                  && request.resource.data.hist == resource.data.hist.concat([request.resource.data.amt])
                  && negOfferOk(resource.data.adId, request.resource.data.amt)
                  && request.resource.data.updatedAt == request.time)
                || (resource.data.st in ['pending', 'unsuitable'] && onlyChanged(['st', 'updatedAt'])
                  && request.resource.data.st == 'cancelled')
                || (resource.data.st in ['accepted', 'sold'] && onlyChanged(['buyerPhone', 'updatedAt'])
                  && !('buyerPhone' in resource.data) && phoneOk(request.resource.data.buyerPhone))
                || (resource.data.st in ['accepted', 'sold'] && onlyChanged(['rateByBuyer', 'updatedAt'])
                  && !resource.data.get('vis', false) && !('rateByBuyer' in resource.data) && rateOk(request.resource.data.rateByBuyer)
                  && ('buyerPhone' in resource.data) && ('sellerPhone' in resource.data))))
        || (isMember() && resource.data.sellerDoc == mSess().docId
            && ((resource.data.st == 'pending' && onlyChanged(['st', 'updatedAt'])
                  && ((request.resource.data.st == 'unsuitable' && resource.data.n < 3)
                      || (request.resource.data.st == 'ended' && resource.data.n >= 3)
                      || request.resource.data.st == 'closed'
                      || (request.resource.data.st == 'accepted'
                          && getAfter(/databases/$(database)/documents/market_ads/$(resource.data.adId)).data.status == 'reserved'
                          && getAfter(/databases/$(database)/documents/market_ads/$(resource.data.adId)).data.reservedNeg == nid)))
                || (resource.data.st == 'unsuitable' && onlyChanged(['st', 'updatedAt'])
                  && request.resource.data.st == 'closed')
                || (resource.data.st == 'accepted' && onlyChanged(['st', 'updatedAt'])
                  && request.resource.data.st == 'released'
                  && getAfter(/databases/$(database)/documents/market_ads/$(resource.data.adId)).data.status == 'active')
                || (resource.data.st == 'accepted' && onlyChanged(['st', 'updatedAt'])
                  && request.resource.data.st == 'sold'
                  && getAfter(/databases/$(database)/documents/market_ads/$(resource.data.adId)).data.status == 'sold')
                || (resource.data.st in ['accepted', 'sold'] && onlyChanged(['sellerPhone', 'updatedAt'])
                  && !('sellerPhone' in resource.data) && phoneOk(request.resource.data.sellerPhone))
                || (resource.data.st in ['accepted', 'sold'] && onlyChanged(['rateBySeller', 'updatedAt'])
                  && !resource.data.get('vis', false) && !('rateBySeller' in resource.data) && rateOk(request.resource.data.rateBySeller)
                  && ('buyerPhone' in resource.data) && ('sellerPhone' in resource.data))))
        || (((isMember() && resource.data.buyerDoc == mSess().docId)
              || (signedIn() && resource.data.buyerDoc == 'v_' + request.auth.uid))
            && negFinal(resource.data.st) && onlyChanged(['hidB', 'updatedAt']) && request.resource.data.hidB == true)
        || (isMember() && resource.data.sellerDoc == mSess().docId
            && negFinal(resource.data.st) && onlyChanged(['hidS', 'updatedAt']) && request.resource.data.hidS == true);
      allow delete: if isAdmin()
        || (negFinal(resource.data.st)
            && ((((isMember() && resource.data.buyerDoc == mSess().docId)
                    || (signedIn() && resource.data.buyerDoc == 'v_' + request.auth.uid))
                  && resource.data.get('hidS', false) == true)
                || (isMember() && resource.data.sellerDoc == mSess().docId
                  && resource.data.get('hidB', false) == true)));
    }
    match /market_pay/{id} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && resource.data.mdoc == mSess().docId);
      allow create: if isMember() && mSubOk() && marketOn()
        && request.resource.data.keys().hasOnly(['mdoc', 'pid', 'name', 'item', 'amount', 'method', 'ref', 'status', 'createdAt'])
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.pid == mSess().pid
        && request.resource.data.status == 'pending'
        && request.resource.data.createdAt == request.time
        && request.resource.data.item in ['extra', 'f7', 'f15', 'f30']
        && request.resource.data.amount is int && request.resource.data.amount > 0
        && request.resource.data.amount == mktPrice(request.resource.data.item)
        && request.resource.data.method in ['instapay', 'vodafone', 'etisalat', 'orange', 'we', 'bank', 'other']
        && request.resource.data.ref is string && request.resource.data.ref.size() <= 60
        && request.resource.data.name is string && request.resource.data.name.size() <= 80;
      allow update, delete: if isAdmin();
    }
    match /market_pay_img/{id} {
      allow read: if isAdmin() || isStaff();
      allow create: if isMember()
        && request.resource.data.keys().hasOnly(['image'])
        && request.resource.data.image is string
        && request.resource.data.image.size() < 210000
        && getAfter(/databases/$(database)/documents/market_pay/$(id)).data.status == 'pending'
        && getAfter(/databases/$(database)/documents/market_pay/$(id)).data.mdoc == mSess().docId;
      allow delete: if isAdmin();
    }
    match /market_daily/{md} {
      allow read: if isAdmin() || (isMember() && md == mSess().docId) || (signedIn() && md == 'v_' + request.auth.uid);
      allow create, update: if ((isMember() && md == mSess().docId) || (isVis() && md == 'v_' + request.auth.uid))
        && request.resource.data.keys().hasOnly(['d', 'c'])
        && request.resource.data.d == dayNo()
        && request.resource.data.c == ((resource == null || resource.data.d != dayNo()) ? 1 : resource.data.c + 1)
        && request.resource.data.c <= 5;
      allow delete: if isAdmin();
    }
    // r27: الزائر — ملفه (الاسم + الرقم + عدّاد طلبات التواصل اليومي: 3) · الحظر للأدمن فقط
    match /market_visitors/{u} {
      allow read: if isAdmin() || isStaff() || (signedIn() && u == request.auth.uid);
      allow create: if signedIn() && u == request.auth.uid && marketOn() && visOn()
        && request.resource.data.keys().hasOnly(['name', 'phone', 'd', 'c', 'createdAt', 'updatedAt'])
        && visNameOk(request.resource.data.name) && phoneOk(request.resource.data.phone)
        && request.resource.data.d == dayNo() && request.resource.data.c == 1
        && request.resource.data.createdAt == request.time && request.resource.data.updatedAt == request.time;
      allow update: if isAdmin()
        || (signedIn() && u == request.auth.uid && marketOn() && visOn()
            && !resource.data.get('blocked', false)
            && onlyChanged(['name', 'phone', 'd', 'c', 'updatedAt'])
            && visNameOk(request.resource.data.name) && phoneOk(request.resource.data.phone)
            && request.resource.data.d == dayNo()
            && request.resource.data.c == (resource.data.d == dayNo() ? resource.data.c + 1 : 1)
            && request.resource.data.c <= 3
            && request.resource.data.updatedAt == request.time);
      allow delete: if isAdmin();
    }
    // r27: طلب تواصل زائر مع بائع — مستند واحد لكل (بائع، زائر) · الموافقة أو الرفض للبائع فقط
    match /market_vlink/{lid} {
      allow read: if isAdmin() || isStaff()
        || (signedIn() && resource.data.uid == request.auth.uid)
        || (isMember() && resource.data.sellerDoc == mSess().docId);
      allow create: if signedIn() && marketOn() && visOn()
        && request.resource.data.keys().hasOnly(['uid', 'sellerDoc', 'name', 'phone', 'adId', 'adTitle', 'st', 'createdAt', 'updatedAt'])
        && request.resource.data.uid == request.auth.uid
        && lid == request.resource.data.sellerDoc + '__' + request.auth.uid
        && request.resource.data.st == 'pending'
        && adDoc(request.resource.data.adId).mdoc == request.resource.data.sellerDoc
        && adDoc(request.resource.data.adId).status == 'active'
        && getAfter(visPath()).data.updatedAt == request.time
        && !getAfter(visPath()).data.get('blocked', false)
        && request.resource.data.name == getAfter(visPath()).data.name
        && request.resource.data.phone == getAfter(visPath()).data.phone
        && request.resource.data.adTitle is string && request.resource.data.adTitle.size() <= 60
        && request.resource.data.createdAt == request.time && request.resource.data.updatedAt == request.time;
      allow update: if isAdmin()
        || (isMember() && resource.data.sellerDoc == mSess().docId
            && ((onlyChanged(['st', 'updatedAt']) && request.resource.data.updatedAt == request.time
                && ((resource.data.st == 'pending' && request.resource.data.st in ['approved', 'rejected'])
                    || (resource.data.st == 'approved' && request.resource.data.st == 'rejected')))
              || (resource.data.st == 'rejected' && onlyChanged(['hidS', 'updatedAt']) && request.resource.data.hidS == true)));
      allow delete: if isAdmin();
    }
    // r28: حاسبة الصيانة — بيانات سيارة كل عضو منفصلة (لا يراها غيره)
    match /member_maint/{md} {
      allow read: if isAdmin() || (isMember() && md == mSess().docId);
      allow create, update: if isMember() && md == mSess().docId
        && request.resource.data.keys().hasOnly(['model', 'trans', 'oilType', 'sparkType', 'odo', 'last', 'hist', 'svc', 'updatedAt', 'year', 'exc'])
        && (!('year' in request.resource.data) || (request.resource.data.year is int && request.resource.data.year >= 1985 && request.resource.data.year <= 2030))
        && (!('exc' in request.resource.data) || request.resource.data.exc is bool)
        && request.resource.data.model in ['gen2', 'saga', 'preve']
        && request.resource.data.trans in ['at', 'manual', 'cvt']
        && request.resource.data.odo is int && request.resource.data.odo >= 0 && request.resource.data.odo <= 2000000
        && request.resource.data.last is map && request.resource.data.last.keys().hasOnly(['oil', 'air', 'spark', 'trans', 'belt', 'ps', 'cool', 'brake', 'drive'])
        && request.resource.data.hist is list && request.resource.data.hist.size() <= 25
        && request.resource.data.svc is list && request.resource.data.svc.size() <= 35
        && request.resource.data.updatedAt == request.time;
      allow delete: if isAdmin() || (isMember() && md == mSess().docId);
    }
    match /market_trust/{md} {
      allow read: if signedIn();
      allow create, update: if isMember() && trustOk(md);
      allow delete: if isAdmin();
    }

    match /ban_appeals/{pid} {
      allow read, update, delete: if isAdmin();
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['kind', 'pid', 'ref', 'name', 'atype', 'text', 'proof', 'status', 'createdAt'])
        && request.resource.data.get('atype', 'objection') in ['objection', 'resolution']
        && request.resource.data.pid == pid
        && request.resource.data.status == 'open'
        && request.resource.data.createdAt == request.time
        && request.resource.data.text is string
        && request.resource.data.text.size() >= 10 && request.resource.data.text.size() <= 800
        && request.resource.data.name is string && request.resource.data.name.size() <= 80
        && request.resource.data.ref is string
        && request.resource.data.proof is string
        && ((request.resource.data.kind == 'member'
              && get(/databases/$(database)/documents/members/$(request.resource.data.ref)).data.status == 'banned'
              && get(/databases/$(database)/documents/members/$(request.resource.data.ref)).data.id == pid
              && get(/databases/$(database)/documents/member_secrets/$(request.resource.data.ref)).data.hash == request.resource.data.proof)
            || (request.resource.data.kind == 'vendor'
              && get(/databases/$(database)/documents/vendors/$(request.resource.data.ref)).data.status == 'banned'
              && get(/databases/$(database)/documents/vendors/$(request.resource.data.ref)).data.id == pid
              && get(/databases/$(database)/documents/vendor_secrets/$(request.resource.data.ref)).data.hash == request.resource.data.proof));
    }

    // حالة طلب العضوية برقم المرجع: ينشئها صاحب الطلب عند التسجيل، ويحدّثها الأدمن
    match /request_status/{ref} {
      allow get: if signedIn();
      allow list, update, delete: if isAdmin() || isStaff();
      allow create: if isAdmin() || isStaff()
        || (signedIn()
            && request.resource.data.keys().hasOnly(['reqRef', 'mdoc', 'name', 'model', 'year', 'date', 'status', 'id', 'at'])
            && (!('at' in request.resource.data) || request.resource.data.at is int)
            && request.resource.data.reqRef == ref
            && request.resource.data.status == 'pending'
            && request.resource.data.id == ''
            && request.resource.data.mdoc is string
            && get(/databases/$(database)/documents/members/$(request.resource.data.mdoc)).data.reqRef == ref
            && get(/databases/$(database)/documents/members/$(request.resource.data.mdoc)).data.status == 'pending')
        // r72: حالة طلب التاجر بمفتاح بصمة (كود الطلب + الموبايل) — بدل حقل qk في دليل التجار العام
        || (signedIn()
            && ref.matches('^[0-9a-f]{64}$')
            && request.resource.data.keys().hasOnly(['kind', 'vdoc', 'name', 'category', 'date', 'status', 'id', 'at'])
            && request.resource.data.kind == 'vendor'
            && request.resource.data.status == 'pending'
            && request.resource.data.id == ''
            && request.resource.data.vdoc is string
            && (!('at' in request.resource.data) || request.resource.data.at is int)
            && get(/databases/$(database)/documents/vendors/$(request.resource.data.vdoc)).data.status == 'pending'
            && get(/databases/$(database)/documents/vendors/$(request.resource.data.vdoc)).data.get('cuid', '') == request.auth.uid);
    }

    // فهرس أرقام الهواتف لمنع التكرار: الإنشاء مرة واحدة فقط لكل رقم، ولا قراءة إلا للأدمن
    match /phone_index/{phone} {
      allow read, update, delete: if isAdmin() || isStaff();
      allow create: if isAdmin() || isStaff()
        || (signedIn()
            && request.resource.data.keys().hasOnly(['kind', 'at'])
            && request.resource.data.kind == 'member'
            && phone.matches('^[0-9]{7,16}$')
            && !exists(/databases/$(database)/documents/banned_phones/$(phone)));
    }

    // r41: فهرس اللوحات — كل لوحة لحساب واحد فقط (المفتاح موحّد: حروف_أرقام)
    match /plate_index/{key} {
      allow get: if signedIn();
      allow list, write: if isAdmin() || isStaff();
      allow create: if signedIn()
        && key.size() <= 40 && key.matches('^[^_/]+_[1-9][0-9]{0,5}$')
        && request.resource.data.keys().hasOnly(['kind', 'uid', 'mdoc', 'at'])
        && request.resource.data.kind == 'member'
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.mdoc == ''
        && request.resource.data.at == request.time;
      allow update: if signedIn()
        && resource.data.uid == request.auth.uid && resource.data.mdoc == ''
        && onlyChanged(['mdoc'])
        && request.resource.data.mdoc is string
        && get(/databases/$(database)/documents/members/$(request.resource.data.mdoc)).data.status == 'pending';
      allow delete: if signedIn()
        && resource.data.uid == request.auth.uid && resource.data.mdoc == '';
    }

    // r42: بيانات الدخول المؤقتة بعد القبول — مفتاح المستند بصمة (رقم المرجع + الموبايل)
    match /req_creds/{key} {
      // r45: تُعرض حتى 7 أيام من القبول، ومن أول ظهور (seen) تبقى صالحة 24 ساعة فقط
      allow get: if signedIn() && resource.data.exp > request.time
        && (!('seen' in resource.data) || resource.data.seen + duration.value(24, 'h') > request.time);
      allow list, create: if isAdmin() || isStaff();
      allow update: if isAdmin() || isStaff()
        || (signedIn() && !('seen' in resource.data) && resource.data.exp > request.time
            && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['seen'])
            && request.resource.data.seen == request.time);
      allow delete: if isAdmin() || isStaff()
        || (isMember() && resource.data.get('mdoc', '') == mSess().docId)
        || (isVendor() && resource.data.get('vdoc', '') == vSess().docId);
    }

    // r44: بصمة كود طلب التاجر (كود + موبايل) — يكتبها الجهاز الذي سجّل الطلب فقط
    match /vendor_req/{id} {
      allow read, delete: if isAdmin() || isStaff()
        || (isVendor() && vSess().docId == id);
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['k', 'createdAt'])
        && request.resource.data.k is string && request.resource.data.k.size() == 64
        && get(/databases/$(database)/documents/vendors/$(id)).data.status == 'pending'
        && get(/databases/$(database)/documents/vendors/$(id)).data.get('cuid', '') == request.auth.uid;
    }

    // سجل النشاط: يضيف إليه الجميع ويقرؤه الأدمن فقط
    // ── r12: الاشتراكات ─────────────────────────────────────────
    // عدّاد القبول (لتحديد المؤسسين): يزيد بواحد فقط
    function funOpen(fid) {
      let f = get(/databases/$(database)/documents/fun/$(fid)).data;
      return f.active == true
        && (f.kind == 'event' || (f.kind == 'contest' && f.get('mode', 'reg') == 'reg' && f.get('draws', []).size() == 0));
    }
    match /fun/{id} {
      allow read: if isAdmin() || isStaff() || (signedIn() && resource.data.active == true);
      allow create, update, delete: if isAdmin() || isStaff();
    }
    function funAttOpen(fid) {
      let f = get(/databases/$(database)/documents/fun/$(fid)).data;
      return f.active == true && f.kind == 'contest' && f.get('draws', []).size() == 0
        && (!('drawAt' in f) || request.time.toMillis() >= f.drawAt - 300000);
    }
    // r65: المشاركة في المسابقات لصاحب الاشتراك الساري فقط (المنتهي ولو في مهلة الأيام السبعة وبانتظار الدفع لا يشارك)
    function mFunSubOk() {
      let m = get(/databases/$(database)/documents/members/$(mSess().docId)).data;
      return m.get('plan', '') != 'unpaid' && (!('subEnd' in m) || m.subEnd > request.time);
    }
    // r65: في المسابقة بالتسجيل وبموعد سحب يؤكد الحضور من سجّل فقط
    function funAttRegOk(fid) {
      let f = get(/databases/$(database)/documents/fun/$(fid)).data;
      return f.get('mode', 'reg') == 'all' || !('drawAt' in f)
        || exists(/databases/$(database)/documents/fun_reg/$(fid + '__' + mSess().docId));
    }
    function myAttPath(fid) {
      return /databases/$(database)/documents/fun_att/$(fid + '__' + mSess().docId);
    }
    match /fun_att/{aid} {
      allow get: if isAdmin() || isStaff()
        || (isMember() && aid.split('__').size() == 2 && aid.split('__')[1] == mSess().docId);
      allow list, delete: if isAdmin() || isStaff();
      allow create: if isMember()
        && request.resource.data.keys().hasOnly(['fun', 'mdoc', 'at'])
        && request.resource.data.fun is string
        && aid == request.resource.data.fun + '__' + mSess().docId
        && request.resource.data.mdoc == mSess().docId
        && request.resource.data.at == request.time
        && funAttOpen(request.resource.data.fun)
        && funAttRegOk(request.resource.data.fun)
        && mFunSubOk()
        && getAfter(/databases/$(database)/documents/fun_cnt/$(request.resource.data.fun)).data.n
           == (exists(/databases/$(database)/documents/fun_cnt/$(request.resource.data.fun))
               ? get(/databases/$(database)/documents/fun_cnt/$(request.resource.data.fun)).data.n + 1 : 1);
    }
    match /fun_cnt/{fid} {
      allow get: if signedIn();
      allow list, delete: if isAdmin() || isStaff();
      allow create: if isAdmin() || isStaff()
        || (isMember() && request.resource.data.keys().hasOnly(['n']) && request.resource.data.n == 1
            && !exists(myAttPath(fid)) && existsAfter(myAttPath(fid)))
        || (isVendor() && request.resource.data.keys().hasOnly(['n', 'sp', 'spAt']) && request.resource.data.n == 0
            && request.resource.data.sp == true && request.resource.data.spAt == request.time
            && get(/databases/$(database)/documents/fun/$(fid)).data.get('spV', '') == vSess().docId && funAttOpen(fid));
      allow update: if isAdmin() || isStaff()
        || (isMember() && onlyChanged(['n']) && request.resource.data.n == resource.data.n + 1
            && !exists(myAttPath(fid)) && existsAfter(myAttPath(fid)))
        || (isVendor() && onlyChanged(['sp', 'spAt']) && request.resource.data.sp == true && request.resource.data.spAt == request.time
            && get(/databases/$(database)/documents/fun/$(fid)).data.get('spV', '') == vSess().docId && funAttOpen(fid));
    }
    match /fun_win/{fid} {
      allow read: if isAdmin() || isStaff()
        || (isVendor() && resource.data.spV == vSess().docId);
      // r96: الفائز نفسه يقرأ سجل جائزته فقط
      allow get: if isMember() && resource.data.pid == mSess().pid;
      allow create, delete: if isAdmin() || isStaff();
      allow update: if isAdmin() || isStaff()
        || (isVendor() && resource.data.spV == vSess().docId && resource.data.dlv == false
            && onlyChanged(['dlv', 'dlvAt', 'dlvBy'])
            && request.resource.data.dlv == true && request.resource.data.dlvAt == request.time && request.resource.data.dlvBy == 'vendor')
        // r96: الفائز يؤكد «تم استلام الهدية» مرة واحدة فقط (لا يغيّر أي حقل آخر)
        || (isMember() && resource.data.pid == mSess().pid && resource.data.dlv == false
            && onlyChanged(['dlv', 'dlvAt', 'dlvBy'])
            && request.resource.data.dlv == true && request.resource.data.dlvAt == request.time && request.resource.data.dlvBy == 'member');
    }
    match /fun_reg/{rid} {
      allow get: if isAdmin() || isStaff()
        || (isMember() && rid.split('__').size() == 2 && rid.split('__')[1] == mSess().docId);
      allow list, update: if isAdmin() || isStaff();
      allow create: if isAdmin() || isStaff()
        || (isMember()
            && request.resource.data.keys().hasOnly(['fun', 'mdoc', 'pid', 'name', 'at'])
            && request.resource.data.fun is string
            && rid == request.resource.data.fun + '__' + mSess().docId
            && request.resource.data.mdoc == mSess().docId
            && request.resource.data.pid == mSess().pid
            && request.resource.data.name is string && request.resource.data.name.size() <= 80
            && request.resource.data.at == request.time
            && funOpen(request.resource.data.fun)
            && (get(/databases/$(database)/documents/fun/$(request.resource.data.fun)).data.kind == 'event' || mFunSubOk()));
      allow delete: if isAdmin() || isStaff()
        || (isMember() && resource.data.mdoc == mSess().docId && resource.data.get('att', false) == false);
    }
    match /counters/{kind} {
      allow read: if isAdmin() || isStaff();
      allow create: if (isAdmin() || isStaff()) && request.resource.data.n == 1;
      allow update: if (isAdmin() || isStaff()) && request.resource.data.n == resource.data.n + 1;
      allow delete: if isAdmin();
    }

    // مستند تأكيد الدفع (بيانات) + صورته في مستند منفصل بنفس المعرّف
    match /payment_proofs/{id} {
      allow read: if isAdmin() || isStaff()
        || (isMember() && resource.data.kind == 'member' && resource.data.docId == mSess().docId)
        || (isVendor() && resource.data.kind == 'vendor' && resource.data.docId == vSess().docId);
      allow create: if request.resource.data.keys().hasOnly(['kind', 'docId', 'pid', 'name', 'amount', 'method', 'ref', 'status', 'createdAt'])
        && request.resource.data.status == 'pending'
        && request.resource.data.amount is number && request.resource.data.amount > 0
        && request.resource.data.ref is string && request.resource.data.ref.size() <= 60
        && ((request.resource.data.kind == 'member' && isMember()
              && request.resource.data.docId == mSess().docId && request.resource.data.pid == mSess().pid)
            || (request.resource.data.kind == 'vendor' && isVendor()
              && request.resource.data.docId == vSess().docId && request.resource.data.pid == vSess().pid));
      allow update: if isAdmin() || isStaff();
      allow delete: if isAdmin();
    }
    match /payment_proof_images/{id} {
      allow read: if isAdmin() || isStaff();
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['image'])
        && request.resource.data.image is string
        && request.resource.data.image.size() < 210000
        && getAfter(/databases/$(database)/documents/payment_proofs/$(id)).data.status == 'pending';
      allow delete: if isAdmin();
    }

    // r72: سجل محاولات الدخول من البوابات — شكل وحجم محدودان
    match /activity_log/{id} {
      allow create: if isAdmin() || isStaff()
        || (signedIn() && autoId(id)
            && request.resource.data.keys().hasOnly(['action', 'target', 'entityId', 'details', 'adminName', 'role', 'timestamp', 'date', 'createdAt'])
            && request.resource.data.action is string && request.resource.data.action.size() <= 80
            && request.resource.data.get('details', '') is string && request.resource.data.get('details', '').size() <= 300
            && request.resource.data.get('target', '') is string && request.resource.data.get('target', '').size() <= 60
            && request.resource.data.get('entityId', '') is string && request.resource.data.get('entityId', '').size() <= 60
            && request.resource.data.get('adminName', '') is string && request.resource.data.get('adminName', '').size() <= 40
            && request.resource.data.get('role', '') is string && request.resource.data.get('role', '').size() <= 20);
      allow read: if isAdmin() || isStaff();
      allow update, delete: if isAdmin();
    }

    // توكنات الإشعارات: الصفحة الرئيسية تكتبها، والأدمن يقرأ/يحذف
    match /fcm_tokens/{id} {
      allow create, update: if signedIn();
      allow read, delete: if isAdmin();
    }

    // ── r77: مركز التواصل ──────────────────────────────────────────
    // support: تذكرة دعم (type ticket يفتحها العضو/التاجر) أو رسالة مباشرة (type dm تبدأها الإدارة) — المحادثة كلها في مستند واحد (msgs)
    // صاحب المحادثة يقرأ محادثاته فقط، ويضيف رداً واحداً في كل كتابة دون تعديل الرسائل السابقة؛ الإدارة والمساعدون لهم كل الصلاحيات
    function supMsgOk(x, who) {
      return x is map
        && x.keys().hasOnly(['f', 'n', 't', 'i', 'at'])
        && x.f == who
        && x.n is string && x.n.size() <= 60
        && x.t is string && x.t.size() >= 1 && x.t.size() <= 1500
        && x.i is string && x.i.size() <= 24
        && x.at is timestamp;
    }
    function supOwnerOk(d) {
      return (d.kind == 'm' && isMember() && d.owner == mSess().pid && d.odoc == mSess().docId)
        || (d.kind == 'v' && isVendor() && d.owner == vSess().pid && d.odoc == vSess().docId);
    }
    function supMine() {
      return (isMember() && resource.data.owner == mSess().pid)
        || (isVendor() && resource.data.owner == vSess().pid);
    }
    function supCreateOk() {
      let d = request.resource.data;
      return d.keys().hasOnly(['type', 'kind', 'owner', 'odoc', 'oname', 'cat', 'subject', 'status', 'msgs', 'assignee', 'uUnread', 'aUnread', 'createdAt', 'updatedAt'])
        && d.type == 'ticket' && d.status == 'open'
        && supOwnerOk(d)
        && d.oname is string && d.oname.size() <= 80
        && d.cat in ['tech', 'complaint', 'question', 'suggestion', 'billing']
        && d.subject is string && d.subject.size() >= 3 && d.subject.size() <= 120
        && d.msgs is list && d.msgs.size() == 1 && supMsgOk(d.msgs[0], 'u')
        && d.assignee == '' && d.uUnread == false && d.aUnread == true
        && d.createdAt == request.time && d.updatedAt == request.time;
    }
    function supReplyOk() {
      let d = request.resource.data;
      let prev = resource.data.msgs;
      let n = prev.size();
      return onlyChanged(['msgs', 'status', 'uUnread', 'aUnread', 'updatedAt'])
        && resource.data.status != 'closed'
        && n < 60
        && d.msgs is list && d.msgs.size() == n + 1
        && d.msgs.hasAll(prev)
        && !(d.msgs[n] in prev)
        && supMsgOk(d.msgs[n], 'u')
        && (d.status == resource.data.status || (d.status == 'open' && resource.data.status in ['wait', 'done']))
        && d.uUnread == false && d.aUnread == true
        && d.updatedAt == request.time;
    }
    match /support/{id} {
      allow read: if isAdmin() || isStaff() || supMine();
      allow create: if autoId(id) && supCreateOk();
      allow update: if isAdmin() || isStaff()
        || (supMine()
            && (supReplyOk()
                || (onlyChanged(['uUnread']) && request.resource.data.uUnread == false)
                || (onlyChanged(['rate']) && rateOk(request.resource.data.rate) && !('rate' in resource.data)
                    && resource.data.type == 'ticket' && resource.data.status in ['done', 'closed'])));
      allow delete: if isAdmin() || isStaff();
    }
    // صورة مرفقة بالمحادثة (مستند منفصل حتى لا يكبر مستند المحادثة) — يقرؤها صاحبها والإدارة فقط
    match /support_img/{id} {
      allow get: if isAdmin() || isStaff()
        || (isMember() && resource.data.owner == mSess().pid)
        || (isVendor() && resource.data.owner == vSess().pid);
      allow create: if autoId(id)
        && request.resource.data.keys().hasOnly(['owner', 'img'])
        && request.resource.data.owner is string && request.resource.data.owner.size() <= 20
        && request.resource.data.img is string && request.resource.data.img.size() < 210000
        && (isAdmin() || isStaff()
            || (isMember() && request.resource.data.owner == mSess().pid)
            || (isVendor() && request.resource.data.owner == vSess().pid));
      allow delete: if isAdmin() || isStaff();
    }
    // صندوق الوارد: تعميمات الإدارة (نسخة لكل مستلم) — المستلم يقرأ ويعلّم كمقروء ويحذف نسخته فقط
    match /inbox/{id} {
      allow read, delete: if isAdmin() || isStaff()
        || (isMember() && resource.data.target == mSess().pid)
        || (isVendor() && resource.data.target == vSess().pid);
      allow create: if isAdmin() || isStaff();
      allow update: if isAdmin() || isStaff()
        || (onlyChanged(['read']) && request.resource.data.read == true
            && ((isMember() && resource.data.target == mSess().pid)
                || (isVendor() && resource.data.target == vSess().pid)));
    }
    // سجل التعميمات المرسلة (للإدارة فقط)
    match /announcements/{id} {
      allow read, write: if isAdmin() || isStaff();
    }

    // ── r79: حماية الحساب واستعادته (سؤال أمان + كود استرداد) — بدون خادم وبدون تدخل الإدارة ──
    // recovery/{m_doc|v_doc}: هاش الإجابة (ah) وهاش الكود (ch) فقط — لا يقرؤه أحد من التطبيق (ولا الإدارة)
    // recovery_pub/{key}: نص السؤال وتاريخ الكود (غير سري) — يُقرأ قبل الدخول، والإدارة ترى منه «مفعّلة أم لا»
    // recovery_cnt/{key}: عدّاد المحاولات اليومي (5) · recovery_att/{key}: آخر تخمين (هاش) — لا يُقرأ
    // كل تخمين يُسجَّل أولاً مع العدّاد في دفعة واحدة، ثم يُقارن المسجّل بالهاش — فلا تخمين بلا عدّ
    match /recovery/{k} {
      allow read: if false;
      allow create: if recOwner(request.resource.data) && k == recKey(request.resource.data)
        && request.resource.data.keys().hasOnly(['kind', 'doc', 'pid', 'ah', 'ch', 'at'])
        && recHex(request.resource.data.ah) && recHex(request.resource.data.ch)
        && request.resource.data.at == request.time;
      allow update: if (recOwner(resource.data) && onlyChanged(['ah', 'ch', 'at'])
            && recHex(request.resource.data.ah) && recHex(request.resource.data.ch)
            && request.resource.data.at == request.time)
        || (signedIn() && onlyChanged(['ch', 'at'])
            && get(recAttPath(k)).data.m == 'c' && recGuessOk(k)
            && getAfter(recAttPath(k)).data.g == ''
            && recHex(request.resource.data.ch) && request.resource.data.ch != resource.data.ch
            && request.resource.data.at == request.time);
      allow delete: if isAdmin() || isStaff();
    }
    match /recovery_pub/{k} {
      allow get: if signedIn();
      allow list, delete: if isAdmin() || isStaff();
      allow create: if recOwner(request.resource.data) && k == recKey(request.resource.data)
        && request.resource.data.keys().hasOnly(['kind', 'doc', 'pid', 'q', 'cat', 'at'])
        && recQOk(request.resource.data.q)
        && request.resource.data.cat == request.time && request.resource.data.at == request.time;
      allow update: if (recOwner(resource.data) && onlyChanged(['q', 'cat', 'at'])
            && recQOk(request.resource.data.q)
            && (request.resource.data.cat == resource.data.cat || request.resource.data.cat == request.time)
            && request.resource.data.at == request.time)
        || (signedIn() && onlyChanged(['cat']) && request.resource.data.cat == request.time
            && get(recAttPath(k)).data.m == 'c' && recGuessOk(k)
            && getAfter(recAttPath(k)).data.g == '');
    }
    match /recovery_cnt/{k} {
      allow get: if signedIn();
      allow create, update: if signedIn()
        && request.resource.data.keys().hasOnly(['n', 'd'])
        && request.resource.data.d == dayNo()
        && request.resource.data.n == ((resource == null || resource.data.d != dayNo()) ? 1 : resource.data.n + 1)
        && request.resource.data.n <= 5
        && getAfter(recAttPath(k)).data.at == request.time;
      allow delete: if isAdmin() || isStaff();
    }
    match /recovery_att/{k} {
      allow read: if false;
      // تسجيل تخمين جديد (مع زيادة العدّاد في نفس الدفعة) — يشترط تطابق آخر أرقام الهاتف
      allow create, update: if signedIn()
        && request.resource.data.keys().hasOnly(['kind', 'doc', 'pid', 'ph', 'g', 'm', 'v', 'at'])
        && k == recKey(request.resource.data)
        && get(recPath(k)).data.pid == request.resource.data.pid
        && recPhoneOk(request.resource.data.kind, request.resource.data.doc, request.resource.data.ph)
        && recHex(request.resource.data.g) && request.resource.data.m in ['a', 'c']
        && request.resource.data.v == false
        && request.resource.data.at == request.time
        && getAfter(recCntPath(k)).data.d == dayNo()
        && getAfter(recCntPath(k)).data.n == ((exists(recCntPath(k)) && get(recCntPath(k)).data.d == dayNo()) ? get(recCntPath(k)).data.n + 1 : 1)
        && getAfter(recCntPath(k)).data.n <= 5;
      // تأكيد صحة التخمين قبل شاشة كلمة المرور الجديدة
      allow update: if signedIn() && onlyChanged(['v']) && request.resource.data.v == true && recGuessOk(k);
      // مسح التخمين بعد الاستخدام: فقط مع تعيين كلمة المرور الجديدة في نفس الدفعة
      allow update: if signedIn() && onlyChanged(['g']) && request.resource.data.g == '' && recGuessOk(k)
        && recSecNow(resource.data.kind, resource.data.doc);
      allow delete: if isAdmin() || isStaff();
    }

    // أي مجموعة غير مذكورة ممنوعة (users و backup_metadata القديمتان غير مستخدمتين)
    // r30.4: استعادة النسخة الاحتياطية — الأدمن يُنشئ أي مستند محذوف بنفس معرّفه في مجموعات التطبيق فقط (لا يستبدل الموجود؛ الإنشاء فقط)
    match /{coll}/{docId} {
      allow create: if isAdmin() && coll in ['app_config', 'settings', 'counters', 'members', 'member_secrets', 'member_private', 'member_maint', 'member_lic_req', 'offer_images',
        'vendors', 'vendor_secrets', 'offers', 'offer_requests', 'ratings', 'notifications', 'public_cards', 'card_tokens', 'request_status',
        'phone_index', 'plate_index', 'req_creds', 'vendor_req', 'reports', 'banned_phones', 'ban_appeals', 'payment_proofs', 'payment_proof_images', 'activity_log',
        'store_items', 'store_item_images', 'store_item_costs', 'store_orders', 'store_stock_moves',
        'market_ads', 'market_details', 'market_photos', 'market_private', 'market_negs', 'market_trust', 'market_daily',
        'market_pay', 'market_pay_img', 'market_visitors', 'market_vlink', 'fun', 'fun_reg', 'fun_win', 'fun_att', 'fun_cnt',
        'support', 'support_img', 'inbox', 'announcements'];
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;
window.__peLazy_rules = 'v2.3';
