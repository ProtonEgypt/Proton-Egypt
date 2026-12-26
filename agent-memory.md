# agent-memory.md — Proton Egypt Official Group (technical reference)

Last updated: 2026-12-11 (r9: Phase B1 — secrets/sessions model, all free/Spark)

## Architecture
- PWA on GitHub Pages: `https://protonegypt.github.io/Proton-Egypt/` — repo `ProtonEgypt/Proton-Egypt`, branch `main`.
- Files: `index.html` (shell), `admin.html`, `apply.html` (members), `vendor.html`, `verify.html`, `emergency.html`, `firebase-messaging-sw.js`, icons.
- `index.html` embeds the 5 portals as base64 in `const PAGES = { admin:"…", apply:"…", vendor:"…", emergency:"…", verify:"…" }`
  and opens them as blob-URL iframes (`b64ToBlob` → `#page-iframe`). **The embedded copies must always equal the standalone files.**
  Verified identical at the start of this session and re-synced at the end.
- Re-embed procedure (per portal key): `re.sub(r'((?<![A-Za-z_])KEY\s*:\s*")([A-Za-z0-9+/=]+)(")', fn, text)` where `fn` returns group1 + base64(file bytes) + group3 (use a function, not a replacement string). Then decode and compare to the file.
- Firebase project `proton-egypt-official` (Firestore, Anonymous Auth on all portals, FCM). Web API key is public by design.
- Hidden admin access: 5 taps on logo → `checkAdminSecret()` → `_openAdminDirect()` → posts `AUTO_LOGIN` to the admin iframe.

## Constants / rules that must not be broken
- Never add CSP headers/meta (breaks blob iframes).
- `settings` collection is read-only; all writes go to `app_config`.
- Apply portal's regular (non-module) script uses `window._getDocs` / `window._db`; location state uses `window._vdir*`.
- SHA-256 password hash: salt `PEOG_SALT_2026_`, first 32 hex chars (`hashPass`). Admin login looks up `PASSWORDS[hash]` (no username).
- Portal internal UI/menus must stay exactly as they are; only auth/security layers change.
- Each portal has `<script type="module">` (defines `esc`) AND a classic `<script>` that also calls `esc()`. Module functions are NOT global → helpers are exported to `window` (see below).

## Security helpers added (admin.html, apply.html, vendor.html — inserted right after `function esc`)
- `jsq(s)`: escapes a value for use inside a single-quoted JS string in an inline `onclick="f('${jsq(x)}')"` (emits `\uXXXX` for `\ ' " < > & \` $` and newlines; output is HTML-attribute safe). **Never use `esc()` inside onclick JS strings** (HTML-decoding happens before JS parsing).
- `_isTrustedParent(ev)`: `ev.source === window.parent` AND origin is same-origin / github.io / firebase hosting / localhost.
- `_parentTarget()`: `location.ancestorOrigins[0]` or `'*'` fallback (Firefox) for `window.parent.postMessage`.
- `window.esc/jsq/_isTrustedParent/_parentTarget` are exported so classic scripts can call them (previously classic blocks called `esc` that was module-scoped → latent ReferenceErrors).
- Rule going forward: every Firestore-sourced value placed into HTML → `esc()`; into inline handler string → `jsq()`; numbers shown from data → `esc()` too (data is attacker-writable because Firestore rules are open).

## Changes made in this session
1. **apply.html** — closed critical login bypass: removed `_phoneMatch` (matched typed digits against digits of the *public password hash*). Login now matches `data.password === hashed` only. Legacy members with no password still log in by phone (unchanged, see open items).
2. **apply.html** — login / forgot-password / biometric-complete now query `members` with `where('id','==',pegId)` instead of downloading the whole collection (PII, license images, hashes).
3. **XSS fixes**: admin (member card search `name/model/year/id`, offers `discount/offerEndDate/offerQty/installOption/title/storeName/price`, statuses, ids, `e.message`, `user.label`, license `data:` regex now anchored), vendor (inline-onclick injection of `memberName/orderId/offerTitle…`, status labels), apply (offer/rating cards, onclick strings, ids), emergency (`fmtPhone` now digits-only, used in onclick), all docId/vendorId values in onclick via `jsq`.
4. **postMessage**: admin `AUTO_LOGIN` and vendor `SET_LOGO` require `_isTrustedParent`; `BIO_RESULT` requires `e.source===window.parent`; outgoing parent messages use `_parentTarget()`; index.html ignores messages not from `#page-iframe`.
5. **Sessions**: admin/vendor `sessionStorage` sessions now carry `ts` and expire after 8 h; admin restore re-checks role/label against `app_config/adminAccounts` (8 s timeout; fails open if accounts can't be loaded).
6. **Brute force**: login attempt counters persisted in `localStorage` (`bf_admin`, `bf_m`, `bf_v`) so a page reload no longer resets them (client-side only; clearing storage bypasses).
7. **Generated passwords**: `generatePassword()` now `PRO-XXXX-XXXX-XXXX` (12 random chars from a 32-char alphabet, crypto RNG) instead of 6 chars. Existing 6-char passwords stay valid until reset.
8. **verify.html**: removed double-escaping (`textContent = esc(..)`).
9. **firebase-messaging-sw.js**: notification click only opens same-origin URLs.
10. `target="_blank"` links got `rel="noopener noreferrer"`.

## Open items (NOT fixed — need decisions / server side)
- **Firestore rules are effectively public** (`request.auth != null` + automatic anonymous auth). All role checks are client-side JS and bypassable via REST. Real fix: per-role Firebase Auth identities + custom claims (Cloud Function/Admin SDK, likely Blaze plan) + enumerated per-collection rules. Drafted narrow ruleset (closes `app_config/homeSecret` and `settings` writes) was never applied.
- (r9: once the B1 rules are published and the migration tool has run, hashes live only in `*_secrets` and `adminAccounts` is admin-only — see Round 6.) Password hashes (`members`, `vendors`, `app_config/adminAccounts`) were publicly readable and use fast salted SHA-256 → old 6-char passwords are crackable offline. Needs PBKDF2/Argon-style per-user salt with login-time migration, or server-side auth.
- ~~Legacy members without a password can still log in with phone number only.~~ FIXED r9 (phone login removed; they use «نسيت كلمة المرور» → admin Reset).
- `verify.html` returns the whole member document for `where('id','==',…)` (sequential PEG ids are enumerable); needs a rules/server-side projection.
- `index.html` has no `BIO_REQUEST` handler, so the biometric bridge in apply/vendor always times out (30 s, silently). Behaviour unchanged this session.
- `_fsRest()` in `index.html` (fcm_tokens) calls Firestore without an auth token (unconfirmed impact).
- ~~`app_config/homeSecret` dead code~~ REMOVED r9 (fetch + `ADMIN_PASSES` + `updateSecretPass` handler deleted). The Firestore doc can be deleted.

## Round 2 (2026-10-29): previous domain removal + bug review
- **Previous hosting domain removed everywhere** (admin WhatsApp/push messages, vendor order WhatsApp message, verify back-links, membership-card QR, trusted-parents lists). Replaced by the live URL `https://protonegypt.github.io/Proton-Egypt/` (vendor link: `…/#vendor`; QR link: `…/?id=<PEG-id>`). Verified 0 occurrences in all files and inside the decoded embedded pages. **Do not reintroduce it.** Printed cards that carry the old QR no longer resolve — reprint with the new QR (generated by admin card preview, `verifyUrl`).
- **Bug: `?id=` links/QR never auto-verified** — verify.html runs in a blob iframe and cannot see the outer query string. Fixed in index.html: `?id=` / `?member=` / `?verify=<id>` are sanitized (`[A-Z0-9:-]`, max 40) into `window._verifyId` and passed to the iframe as `#<id>`; verify.html also sanitizes the id it reads.
- **Bug: module-scoped functions called from classic scripts** (ReferenceError): admin `showPage` → `renderPendingOffers/renderPendingVendors`, standalone login → `_fsHeaders`; apply bio login → `showToast`. Now exported on `window`. When adding functions called from a classic `<script>` or an inline handler, export them on `window`.
- **Bug: WhatsApp links for local-format phones** — `normalizePhone` (admin, vendor) and the vendor-directory link (apply) now convert `01…`, `1…` (10 digits), `0020…`, `+20…` to `20…`. Vendor's old `normalizePhone` did not convert a leading `0` at all.
- Scans run (all clean): every inline-handler function resolves; no duplicate ids; every `getElementById` target exists; `node --check` on every script block.

## Round 3 (2026-10-31): developer-password gate (admin.html `verifyDevPassword`)
- **Bug fixed:** the gate read `settings/developerPassword` but wrote `app_config/developerPassword`; when the read returned nothing or any error it treated the attempt as "first time", saved whatever was typed (plaintext) and granted access. Now: reads `app_config` first, then legacy `settings`; only HTTP 404 means "not set" (403 counts as missing only for the legacy `settings` doc); any other error aborts; the stored value is a salted hash (`hashPass`); legacy plaintext values are accepted once and upgraded to a hash in `app_config`. Tested with 8 mocked scenarios (all pass).
- **Manual step after deploy:** open the dev menu once with the intended developer password (it upgrades/creates the hash), then delete the `settings/developerPassword` document in the Firebase console (it may contain the old plaintext and is readable by any signed-in client).
- Firestore access matrix (from code): `members`, `vendors`, `offers`, `offer_requests`, `notifications`, `ratings`, `activity_log` (SDK + REST), `app_config` docs `adminAccounts`, `ratingsEnabled`, `fcm`, `developerPassword`, `fcm_tokens` (index PATCH), `settings` (legacy read only). `app_config/homeSecret` is read by dead code in index.html.

- Dev-gate fix confirmed working on the live site (owner reached the developer menu with the new password). Admin accounts: the owner has since removed the assistant and the test admin — as of 2026-10-31 evening only ONE `admin`-role account remains (build r5 stamp and single-icon list confirmed on the live site). Keep its password in a password manager: if it is lost the dev menu is unreachable and the hash in `app_config/adminAccounts` would have to be replaced from the Firebase console (hash = first 32 hex chars of SHA-256 of `PEOG_SALT_2026_` + password).
- admin.html dev menu: accounts list no longer shows a doubled role icon (labels are stored with a leading 👑/🤝, display strips it); new admin-account passwords must be at least 10 characters (existing short passwords are still crackable offline from the public hashes — rotate them to 12+ random characters via add-then-delete in the dev menu).

- **Build stamp:** the developer menu (admin.html, bottom of the dev menu section, `#build-stamp`) shows `build rN · date`. Bump it on every release; if the owner reports "nothing changed", ask for the stamp first — a missing/old stamp means a stale cached shell, not a code bug. Current: `build r10.1 · 2026-12-11`.
- **Stale-version pitfall:** the whole app is one page; the portals live inside `PAGES` in index.html and are opened as blob iframes, so an already-open tab/PWA keeps running the old code until index.html is reloaded, and GitHub Pages typically caches HTML for ~10 minutes. To force the new version open the site with a new query string (e.g. `…/Proton-Egypt/?v=5`) and fully close/reopen the installed PWA.

- **Deployment incident (2026-10-31):** after uploading the r5 `index.html`, the live site showed GitHub's "404 File not found" page; restoring the previous `index.html` fixed it. The r5 file was re-verified (valid UTF-8, ends with `</html>`, all 5 embedded pages decode, only the embedded admin page differs from the previous release, no navigation code) — a static file cannot produce that GitHub page, so the cause is assumed to be a Pages deployment/upload hiccup (root cause not confirmed). Before testing any upload: repo → Actions → latest "pages build and deployment" must be green; the file must be named exactly `index.html` (lowercase, no `(1)`); optionally add an empty `.nojekyll` file at the repo root.

## Round 4 (2026-10-31, evening): admin login with a newly added account fails
- **Symptom (owner):** an admin account added from the dev menu shows "wrong password" at login. Root cause NOT yet found. Verified by code + simulation: `addSAAccount` hash, `doLogin`, `_standaloneLogin` and index.html `checkAdminSecret` all use the same hash (SHA-256 of `PEOG_SALT_2026_`+password, first 32 hex chars, input trimmed); an add → store → read → login round trip passes for ASCII, symbol and Arabic passwords; no `maxlength` on any login field; brute-force lock shows a different message.
- **Diagnostic added (build r6):** dev menu → "🔍 اختبار كلمة مرور" (`window.testAdminPassword`) — reports typed length, non-ASCII warning, 6-char hash prefix of the input, how many accounts the LOGIN loader (`_loadAdminAccounts`) sees with role/label/6-char hash prefix, and whether the typed password matches. Ask the owner for its output before guessing further.
- **Bug fixed:** `addSAAccount` / `removeSAAccount` used `_fsGetDocRaw(...).catch(()=>null)`, so a failed read looked like "no accounts" and the next write would have replaced `app_config/adminAccounts` with a near-empty list (wiping all admin accounts). Read errors now abort; `removeSAAccount` also refuses to delete the last account.
- **r7 (add-account form hardening):** dev-menu add form now has `autocomplete="new-password"`, a confirmation field (`sa-new-pass2`, must match), a "show password while typing" checkbox, and an immediate post-save check (`_loadAdminAccounts()` must see the new hash — toast shows "تم إضافة الحساب والتحقق منه: <name> (أدمن|مساعد)" or a warning). Note the role dropdown defaults to "مساعد" — the toast now states the saved role.
- **Resolved in practice (r7 live):** the owner created the new admin account `Admin` with the r7 form (confirm field, no autofill, post-save verification) and logged into the control panel with it. The original failure was never reproduced in code (all hash paths are identical), so it is attributed to a typing/autofill/role-dropdown mismatch at account creation. Remaining clean-up: delete the old `أدمن` account from the dev menu (the app refuses to delete the last account), and delete `settings/developerPassword` / `app_config/developerPassword` in the console only if the developer password is forgotten (the next password typed is then stored as a hash).
- The "developer privacy" modal asks for the DEVELOPER password, which is separate from every admin-account password (owner confused the two once).
- **Emergency recovery if no account can log in:** Firebase console → Firestore → `app_config/adminAccounts` → `accounts` array → add a map `{hash: <32 hex>, role: "admin", label: "👑 أدمن"}` (hash = first 32 hex chars of SHA-256 of `PEOG_SALT_2026_` + a temporary password), then log in and rotate it.

## Round 5: Firebase Auth for the admin (r8, dormant) + rules draft
- **Dormant feature, activates itself:** if the document `app_config/adminAuth` with a field `email` exists, a successful admin login (hash login in admin.html, or the 5-tap secret modal in index.html) also signs in to Firebase Auth via REST (`accounts:signInWithPassword`, same password) and the resulting ID token replaces the anonymous token for ALL admin Firestore REST calls (`_adminAnonToken`). Refresh every 45 min via `securetoken.googleapis.com`; the refresh token is kept in `sessionStorage` key `admin_rt` (cleared on logout) so a reload restores the secure session. Without the document nothing changes. Kill switch: delete `app_config/adminAuth`.
- Dev menu shows `🔐 الدخول الآمن (Firebase): مفعّل / ⚪ غير مفعّل` (`#secure-status`). **Never publish admin-only rules while it shows ⚪.**
- **Bug fixed:** `_provideToken` ignored every token after the first one, so the 50-minute anonymous refresh never took effect and admin REST calls could fail after ~1 hour; refresh now forces the replacement (unless the secure token is active).
- Access matrix verified from the code (delete/write sites, not guesses): non-admin portals only delete `offers` and `offer_requests` (vendor); only admin.html writes `app_config` and deletes `members`/`vendors`/`notifications`; `activity_log` is created by apply/vendor/admin and read by admin only; `fcm_tokens` is only PATCHed by index.html; admin reads notifications through one SDK `onSnapshot` (anonymous SDK auth, read-only). Factory reset deletes `members, vendors, offers, offer_requests, activity_log, ratings, settings, notifications`.
- `firestore.rules` (this folder) = PHASE A draft: admin-only for `app_config` writes, `activity_log` reads, deletes of members/vendors/notifications/ratings, `settings` writes; everything else stays open to any signed-in user; unknown collections denied. Phase B (later): protect `status` transitions (approval), retire hash login, lock `app_config/adminAccounts`, per-user identities for members/vendors.
- **Firebase console setup done by the owner (Nov 2026):** Email/Password + Anonymous enabled; admin user created in Authentication; `admins/<UID>` (`role: "admin"`) and `app_config/adminAuth` (`email`) exist and were verified from screenshots. Collections `users` and `backup_metadata` exist in Firestore but are NOT referenced anywhere in the code (default-deny in the rules is safe). `app_config/homeSecret` is only fetched (without a token, ignored on failure) by dead code in index.html — it can be deleted after checking it holds nothing needed. **r8 uploaded and confirmed live: the dev menu shows `🔐 الدخول الآمن (Firebase): مفعّل` and `build r8`.** Code audit: every admin Firestore REST call goes through `_fsHeaders`/`_fsAuthHeaders` (they use `_adminAnonToken`, which holds the Firebase admin token when secure); the only SDK call is the notifications `onSnapshot` (read, allowed to any signed-in user). Limitation: only logins with role `admin` get the secure token — an `assistant` account would be blocked from admin-only operations once the rules are published. Owner confirmed (screenshot): the old `أدمن` account was deleted, only `Admin` remains in `adminAccounts`, and the dev menu still shows 🔐 / build r8. Still pending: publish `firestore.rules` (Rules Playground checks: get `/app_config/adminAccounts` as any signed-in uid → allow; update it as a random uid → deny; update it as the admin UID → allow; delete `/members/x` as random uid → deny; create `/members/x` as random uid → allow).
- **Rollout order (owner):** 1) Authentication → enable Email/Password, add the admin user, copy the UID. 2) Firestore: doc `admins/<UID>` (any field, e.g. `role: "admin"`) and doc `app_config/adminAuth` with `email: "<that email>"`. 3) Upload r8 files, log in, confirm the dev menu shows 🔐. 4) Copy the CURRENT rules somewhere safe, then publish `firestore.rules`; test: admin edit/delete, member login, vendor login, offers, verify page, QR link, push registration. 5) If anything breaks: republish the saved old rules (takes seconds). Rules were NOT run against an emulator in the sandbox.

## Planned next step (needs the owner's action in Firebase console, Spark plan is enough)
Real admin authentication: enable Email/Password sign-in, create the admin users in the console, store roles in `admins/{uid}` (console-only writes), switch admin.html login to `accounts:signInWithPassword` and use that ID token for all admin REST calls, then write rules with `isAdmin()`/`isSuperAdmin()` for deletes, `app_config` writes, `adminAccounts` and `activity_log` reads. Members/vendors still need per-user identities (lazy migration on login) before their PII can be locked down. Rules cannot be tested offline: validate in the Rules Playground and keep the old ruleset for rollback.

## Still open / observations
- Biometric bridge: index.html has no `BIO_REQUEST` handler (see above) — unchanged.
- Service worker caches every same-origin GET (network-first) and uses `tag:'proton-notif'`, so a new push replaces the previous notification on the device (design choice, not changed).
- Confirmed from the repo listing (user screenshot): `icon-192x192.png` and `icon-72x72.png` exist; there is no separate manifest file (it is generated in index.html). Round 1+2 files were uploaded to `main`. The repo `README` was not visible to the session — check it for the previous hosting domain.

## Verification done
- `node --check` on every `<script>` block of all 6 HTML files: 0 syntax errors.
- jsq/esc tested against injection payloads (round-trip through `onclick` parsing).
- Embedded PAGES decoded and compared byte-for-byte with standalone files: identical.
- Not tested in a live browser / against live Firestore (no network in the sandbox) — smoke-test after deploy: member login (correct password / wrong password / typed hash digits), forgot password, vendor login + order accept/reject, admin login + member search + offers, verify page, emergency page, push notification click.

## Deployment checklist
Upload together: `index.html`, `admin.html`, `apply.html`, `vendor.html`, `verify.html`, `emergency.html`, `firebase-messaging-sw.js`. After deploy, hard-refresh once so the new service worker activates.

## Round 6 (2026-12-11, build r9): Phase B1 — passwords verified by Firestore rules (free, Spark plan)
Base file: of the two uploaded `index.html`, the newer one (links `manifest.json`, no runtime blob manifest) was used. The other copy contained an injected third-party `<script src="https://replit-cdn.com/replit-pill/...">` — **never ship that copy**.

### The model (no server, no Cloud Functions)
- `member_secrets/{memberDocId}` / `vendor_secrets/{vendorDocId}` = `{hash, updatedAt}` (hash = existing `hashPass` format, 32 hex). Readable by admin only.
- `member_private/{memberDocId}` = `{licenseData, createdAt}` (license photo). Created once by the applicant while the member is `pending`; read by admin only.
- `sessions/{uid}_m` and `sessions/{uid}_v` = `{kind:'member'|'vendor', docId, pid (PEG-/SRV- id), proof (=hash of typed password), at: serverTimestamp}`. **Login = writing this doc**; the rule compares `proof` with the secret hash, so a successful write proves the password and binds the (persisted) anonymous uid to the account. `isMember()/isVendor()` in the rules re-check: proof == current secret hash, owner doc `status=='active'`, `id==pid`, age < 30 days. Changing the password or freezing the account invalidates every session automatically. Logout deletes the session doc. Apply and vendor portals share the same anonymous uid (same origin), hence the `_m` / `_v` suffixes.
- Rules-version auto-detection (code works with old AND new rules, upload order doesn't matter):
  - apply `_rulesV2()` = `getDoc(sessions/<uid>_m)` succeeds → new rules; vendor `_vRulesV2()` same with `_v`; admin `_rulesV2()` = REST GET `sessions/rules-probe` returns 200/404 (admin may read sessions) → new rules. Permission-denied → old rules → legacy behaviour (hash compare in browser / `password` field in the public doc).
- Lazy migration: on login under new rules, if binding fails but the public doc still has the legacy `password` equal to the typed hash, the client creates the secret itself (rule allows `create` only when `hash == members/{id}.password`) and binds. Verified with a 20-scenario simulation (old/new rules, migrated/unmigrated, stale legacy hash, frozen, no password).
- Admin dev menu → **"🔐 ترحيل الأمان"** (`window.runSecurityMigration`): requires 🔐 secure login and published rules; copies every `password` → `*_secrets`, every `licenseData` → `member_private`, then deletes those fields from `members`/`vendors` (only after the copy succeeded; idempotent). Reports active members without any password.
- Admin writes: `_setSecret(kind, docId, hash)` (approve member/vendor, reset member/vendor) → secret + delete public `password`; legacy branch patches `password` under old rules. `loadAll()` merges `member_private.licenseData` into `window._members` so every existing license view/print path keeps working. Manual registration (`registerMemberFB`) writes the license to `member_private`.

### Rules (firestore.rules, also shown/copied in admin «قواعد Firestore الموصى بها»)
- `app_config` readable only for `ratingsEnabled`, `fcm`, `adminAuth` (public); everything else (adminAccounts hashes, developerPassword) admin-only. `settings` admin-only.
- `members`: create only `status:'pending'`, `id:''`, without password/licenseData/flags; update = admin, or anyone setting only `passwordResetRequest:true`, or the owner session (privacy, pendingChanges, `changeStatus` → 'pending', removing `password`). `status`/`id` admin-only.
- `vendors`: same pattern; owner may edit storeName/manager/phone/location/lat/lng.
- `offers`: vendor session creates `pending` with its own `vendorId`; may edit/delete own; status change only to pending/expired (approval = admin).
- `offer_requests`: member session creates for itself (offer must be active and vendorId must match the offer); member may only cancel; vendor may change status/delivered and delete its own.
- `ratings`: member session only, `stars` int 1–5. `notifications`: create by any signed-in; update only `read:true`.
- Still readable by any signed-in client (Phase B2 later): `members` (name/phone/plate/model — verify page + inquiry depend on it), `offer_requests`, `notifications`, `vendors`.
- Rules were NOT run in an emulator (no network in the sandbox). Validate in the Rules Playground before relying on them (checks listed below).

### Admin auth changes
- Login (admin.html `doLogin` and index.html 5-tap modal): **Firebase Auth first** (`app_config/adminAuth.email` + typed password). Hash list (`adminAccounts`) is only a fallback, and under the new rules it is unreadable without admin auth → **assistant (مساعد) accounts can no longer log in** once B1 rules are published. Label comes from the first `role:'admin'` entry.
- Session restore: refresh-token restore first; if neither a secure token nor readable accounts → forced re-login (fail closed).
- Change admin password (settings): verifies via Firebase sign-in, then `accounts:update` changes the Firebase password and the hash entry (min 10 chars).
- «نسيت كلمة المرور» (admin): the hardcoded recovery code `PEOG@Recovery2026` was removed (it was in client JS). Now sends a Firebase password-reset e-mail (`accounts:sendOobCode`, free) to the typed address; same success message whether or not the address exists. Works only if the admin Auth user has a real mailbox.
- index.html: `AUTO_LOGIN` (carries the admin refresh token) and `SET_LOGO` are posted with `targetOrigin = window.location.origin` instead of `'*'`.

### Other fixes in r9
- Admin member password reset no longer writes the new password into a `notifications` doc (those are readable by every client).
- Member forgot-password notification no longer includes the phone number.
- apply: member password change min 8 chars (vendor too); vendor change-password verifies the old password by re-binding the session (works after page reload; plaintext comparison removed).
- apply `checkRatingsEnabled` now reads `app_config/ratingsEnabled` through the SDK (the raw fetch had no token, so ratings always looked disabled).
- XSS: apply vendor directory (store name, category, region, phone, map link) and member dashboard (discount, end date, install option, order id/date, stars) now escaped.
- Admin restore-from-backup: sent no auth header (always failed under rules) and deleted the `id` field (PEG/SRV number) from every restored doc — both fixed; timestamps restored as timestamps. Backup/factory reset include the new collections.
- Admin rules template previously displayed `allow ... if true` rules (dangerous if copied) — replaced by the B1 rules.
- Vendor/apply session restore and the (still inactive) biometric path require the matching bound session under the new rules.

### Rollout (owner)
1. Firebase console → Firestore → Rules: copy the current rules to a safe place (rollback), publish `firestore.rules`. Rules Playground checks: get `/app_config/adminAccounts` as random uid → deny; as admin UID → allow; get `/app_config/fcm` as random uid → allow; create `/members/x` `{status:'pending', id:''}` → allow, with `licenseData` → deny; update `/members/<doc>` `{status:'active'}` as random uid → deny; get `/member_secrets/<doc>` as random uid → deny; create `/sessions/<uid>_m` with wrong proof → deny.
2. Upload `index.html`, `admin.html`, `apply.html`, `vendor.html` (verify/emergency/sw unchanged). Check dev menu shows `build r9`.
3. Log in as admin (🔐 must show), dev menu → 🔐 ترحيل الأمان. Read the report.
4. Smoke test: member login/wrong password/logout, member offer request + cancel, rating, privacy accept, data-change request, member password change; vendor login, add offer, accept/deliver order, profile edit, password change; admin approve member + vendor (WhatsApp password), resets, license image view/print, verify page/QR, emergency page, push.
5. Rollback = republish the saved rules (code keeps working with the old rules).

### Phase B2 (not done — next)
Lock reads of `members` (PII), `offer_requests`, `notifications` to owner/admin: needs a public projection `public_cards/{PEG}` for verify/inquiry (written by admin), replacing full-collection scans in apply (registration duplicate check, inquiry, hidden legacy tabs) and vendor with constrained queries, then per-collection read rules using `isMember()/isVendor()`.

### r9.1 (same day)
- Admin `_rulesV2()` no longer caches a negative result (owner published the rules while the panel was open and the migration button kept saying "rules not published"). Migration button label shortened (overflowed on mobile). Pushed to `main` (commits 527dcb3 r9, 0ec2634 r9.1) — GitHub push from Claude works for `ProtonEgypt/Proton-Egypt`.
- r9.2 (commit bdbb60a): migration tool shows a diagnostic line (HTTP status + Firestore error of GET `sessions/rules-probe`, and whether the admin session is secure) when it decides the B1 rules are not published. Owner reported the message even though the B1 rules were visible in the console editor — root cause pending the diagnostic.
- r9.3: diagnostic showed HTTP 400 INVALID_ARGUMENT — Firestore reserves ids matching `__.*__`, so the admin probe never reached the rules. Probe doc renamed to `sessions/rules-probe`. The B1 rules ARE published (owner screenshot). Never use `__x__` document ids.
- 2026-12-11 14:45: B1 rules published by owner and migration run successfully on r9.3 — report: 1 member hash, 1 license image, 1 vendor hash moved; 2 docs cleaned; 0 active members without password; 0 errors. Next: owner smoke tests (member/vendor login, offer request, vendor offer/order, admin approve/reset, license view, verify page), then Phase B2.
- r9.4: owner got "Missing or insufficient permissions" when a vendor accepted an order — most likely a vendor session opened before the rules/migration (no valid `sessions/<uid>_v`). Added `_vPermFail(e)` (vendor) / `_mPermFail(e)` (apply): on permission-denied during an owner write → toast «انتهت الجلسة الآمنة» + logout so the user re-logs in (which binds a fresh session). Vendor session restore now re-writes the session with its stored proof (`_vendorSessionMatches`), so a stale/invalid session is detected at page load and also renewed (30-day window). If the error persists after a fresh login, the rules for offer_requests vendor updates need inspection.
- r9.5: the error persisted after a fresh vendor login → not a stale session. Likely cause: the owner's phone holds BOTH a member session (`<uid>_m`, PEG-00001) and a vendor session; the offer_requests update rule evaluated isMember() fully before isVendor(), exceeding Firestore's limit of 10 get()/exists() calls per request → denied. Rules rewritten: cheap field checks (`onlyChanged`, status values) come before `isMember()/isVendor()` in every owner clause, and the separate `exists()` on *_secrets was removed (get() alone). Owner must republish the rules. Vendor: the r9.4 auto-logout was replaced by a diagnostic panel (`_vShowPermDiag`: session doc, re-bind test, vendor doc, order doc, error); logout now awaits the session delete before a new login (`window._vUnbindP`) — previously the in-flight delete could remove the freshly bound session, which explains "re-login only works after going home".
- CONFIRMED 15:18: after publishing the r9.5 rules, vendor accept + delivered + WhatsApp message work, and the member's orders page shows «تم التسليم». Root cause = too many get()/exists() calls when one device holds both `_m` and `_v` sessions. Rule of thumb: in every owner clause put cheap field checks before isMember()/isVendor().
- Remaining before full launch (owner list, 2026-12-11): finish smoke tests (member rating/password change/data change, vendor add offer → admin approve, admin resets, license view, verify/QR); Phase B2 (lock members/offer_requests/notifications reads + public_cards + constrained queries — also fixes free-quota risk from full-collection scans); decide biometric (build WebAuthn or remove); assistant accounts (separate Firebase users) if needed; data-deletion request UI; vendor idle timeout 3 min → 15; remove hidden legacy tabs in apply; weekly manual backup; confirm admin Auth e-mail is a real mailbox; check push sending path.
- 2026-12-11 15:40: owner smoke-tested r9.5 end to end — ALL PASS: member login/wrong password, offer request/cancel, rating, password change, data-change request + admin approval, forgot-password → admin «🔑 Reset» (button only appears after the member's request; vendor 🔑 is always shown) → login with new password, old password rejected; vendor login, add offer → admin approve, accept/deliver order + WhatsApp; admin license view; verify page + QR. r9.x is the production baseline. Next: Phase B2.

## Round 7 (2026-12-11, build r10): Phase B2 — member data no longer readable by visitors
- New collections (all written/healed by the admin sync, never by hand):
  - `public_cards/{PEG}` = `{mdoc (member doc id), id, name, model, year, plate, date, status}` for active/frozen members. `get` by any signed-in client (no `list`), write admin. Used by verify page/QR, member login lookup, forgot-password, inquiry by PEG. Plate kept visible on purpose (card↔car matching); remove `plate` from the sync to hide it.
  - `request_status/{REQ}` = `{reqRef, mdoc, name (first name only), model, year, date, status, id}`. Created by the applicant at registration (rule: must match members/{mdoc}.reqRef and be pending); updated by admin sync. New reqRefs are `REQ-` + 8 random chars (old 6-digit time refs were guessable).
  - `phone_index/{digits}` = `{kind:'member', at}`: registration duplicate check — create succeeds only once per number (permission-denied = already registered); read admin only. Vendors' phones are still checked by a `where('phone','==')` query on the public vendors collection.
  - Field is `mdoc` (not `docId`) because admin `_fsParseDoc` would overwrite a `docId` field with the document name.
- Admin `_syncPublicData()` runs after every `loadAll()` (secure admin only): writes changed cards/statuses, deletes stale cards, marks statuses of deleted members as `rejected`, adds missing / deletes orphan phone_index entries. Dev menu button «🪪 تحديث البطاقات العامة» runs it with a report (says if B2 rules are not published).
- Admin notifications: the SDK listener is anonymous and is refused under B2 → `_startAdminNotifPolling()` reads admin notifications via REST every 60 s (badge + toast for new ones); stopped on logout.
- Apply: `_rulesV3()` probe = `getDoc(public_cards/rules-probe)`; `_memberLookup(pegId)` uses the card under B2 (then reads the member's own doc after the session is bound) and the old members query under B1. Inquiry uses request_status/public_cards. Dashboard order-status uses `where('memberId','==')`. Hidden legacy ID-only tabs (offers / ratings / order status by PEG) refuse under B2 with «سجّل الدخول…».
- Vendor: orders and badge queries use `where('vendorId','==', _vendor.id)`; respondToOrder reads only its own request doc.
- verify.html: reads `public_cards/{id}` first; falls back to the members query (B1); permission-denied → «not found».
- Rules (B2): members read = admin or own session; offer_requests read = admin, member (memberId == pid) or vendor (vendorId == pid); notifications read = admin or target == pid. Offers, vendors, ratings stay public (public content). B1 rules kept in `firestore_b1_backup.rules` (sandbox) — the B1 text is the previous r9.5 version.
- Rollout order: upload code (works under B1) → publish B2 rules → open admin panel immediately (sync builds cards; until then members can't log in) → «🪪 تحديث البطاقات العامة» to confirm → tests.
- 2026-12-11 16:25: B2 rules published by owner; owner confirms everything works, including external verification by membership number. r10 = production baseline. Remaining (optional) items: biometric (build WebAuthn or remove), assistant accounts as separate Firebase users, data-deletion request UI, vendor idle timeout 3→15 min, remove hidden legacy tabs in apply, weekly manual backup, real mailbox for admin Auth e-mail, review push-sending path.
- r10.1: member dashboard tab «🪪 بطاقتي» (apply, section `mdash-card`, CSS prefix `mc-`): membership card with name/id/model/year/plate/date, QR (qrcodejs from cdnjs, same as admin) to `https://protonegypt.github.io/Proton-Egypt/?id=<PEG>`, buttons: share (navigator.share → WhatsApp fallback), save as PNG (html2canvas lazy-loaded from cdnjs), copy verify link. Logo comes from the shell's `SET_LOGO` postMessage (trusted parent, data:image only). Previously only the admin could show the QR.

## Round 8 (2026-12-11, build r11): admin team, data deletion, tab layout
### Admin team (assistant accounts) — free, Firebase Auth email/password only
- Each extra admin/assistant = its own Firebase Auth user with a synthetic e-mail `staff-<12hex>@staff.proton-eg.app` (no mailbox needed). Created from the dev menu «👥 فريق الإدارة» via REST `accounts:signUp` (needs Email/Password provider + user sign-up allowed in Firebase Auth settings).
- `app_config/adminAuth` = `{email (main admin), staff:[{email, uid, label, role}]}` — readable by signed-in users (needed before login). Role is NOT trusted from this list.
- Role source of truth: `admins/{uid}` (role 'admin') → full admin; `staff/{uid}` {role:'assistant', label, email} → assistant. A Firebase user with neither doc is rejected (`_adminSecureReset`).
- Login (admin.html `_adminSecureSignIn`, index.html `_idxAdminSecureSignIn`): tries main e-mail then every staff e-mail with the typed password; sets `window._adminSignedRole` {role,label}. New account password must not open any existing account (checked before sign-up). Min 10 chars.
- Delete = removes `staff/{uid}` or `admins/{uid}` + list entry → permissions gone immediately (the Firebase Auth user itself stays, harmless; can be deleted from console).
- Rules: `isStaff()` = exists staff/{uid}. Staff can read members, member_private, offer_requests, notifications, activity_log; update/delete offers; delete notifications. Only admin writes admins/staff (admin cannot delete/overwrite own admins doc). `isStaff()` is placed LAST in read ORs (10 get() limit).
- Assistant UI: settings hides change-password and dev menu (`openSettings`). `_syncPublicData` runs only for role admin; `_rulesV2()` returns true for a secure assistant (cannot read sessions probe).
- Removed obsolete hash-test UI (`testAdminPassword`, sa-test-*). Legacy `app_config/adminAccounts` hash login kept only as fallback.
### Member data deletion
- apply.html settings card «🗑️ حذف بياناتي» → `requestMemberDeletion()` sets `deletionRequest:true, deletionRequestedAt` (rule allows owner to set true only, never unset) + admin notification type `member_deletion_request`. `_applyDeletionUI()` shows pending state.
- admin.html member row shows «🗑️ طلب حذف» when `m.deletionRequest` → `deleteMemberOnRequest(docId)` (admin only): deletes member_secrets, member_private, members doc, logs, removes notification. Public card is cleaned by `_syncPublicData` on next loadAll.
### Other
- vendor.html idle timeout 3 → 15 min (`VENDOR_SESSION_TIMEOUT`).
- apply.html: removed hidden legacy ID-only tabs (tab-offers, tab-order-status, tab-ratings) and dead functions (checkMemberOffers, renderOffers, checkOrderStatus, loadRatingsForMember, submitRating, highlightStars, resetStars, showOffers/Order/RatingsError). Offer request/cancel now refresh `loadMemberDashOffers`. `checkRatingsEnabled` is null-safe without the old boxes.
- Tab layout: `.tabs-grid` (apply top 4 tabs; member dashboard 4-col grid order: العروض, طلباتي, حالة الطلب, بطاقتي / التقييم, الصيانة, الإعدادات (span 2)). Buttons keep class `tab-btn` and all ids; content is `<span class="tb-ic">` + `<span class="tb-tx">`. vendor nav-tabs and dash-tabs (3-col grid, orders badge absolutely positioned) same style.
- admin dev menu redesigned (`.dv-*` classes): sections النسخ الاحتياطي / الأمان والبيانات العامة / فريق الإدارة / منطقة الخطر; all ids kept (secure-status, build-stamp, restore-file-input, secmig-result, sa-*). Settings panel has an account card `#settings-account-card` (role + secure status).
### Verification
- node --check all inline scripts: 0 errors. Handler/id scan: no missing handlers/ids. test.js 20/20, test_b2 PASS, new test_staff.js 5/5 (main admin, assistant, staff-admin, orphan Firebase user rejected, wrong password). Mobile screenshots of new tabs/dev menu checked. Embedded pages byte-equal.
### Owner rollout
1. Publish r11 rules (firestore.rules). 2. Upload index.html. 3. Firebase Console → Authentication → Settings → User actions: keep "Enable create (sign-up)" ON (needed to add staff). 4. Dev menu → فريق الإدارة → add assistant.

### r11.1 (same day) — assistant still saw admin settings
- Cause: `.settings-btn-dev{display:flex !important}` overrode inline `style.display='none'`, so assistants saw «تغيير كلمة مرور الأدمن» and «خصوصية المطور».
- Fix: class `.role-hidden{display:none !important}` toggled on every `.admin-only` (in `showApp` and `openSettings`). The «الأمان والوصول» and «الأدوات» labels and the statistics button are now admin-only too. `openChangeAdminPass`, `openDevPrivacy` and `showPage(statistics|offers-admin|ratings-admin)` refuse non-admins in code as well (defence in depth; rules already block the data).
- RULE: never hide elements with inline display when their CSS uses `!important` — use `role-hidden`.

### r11.2 (same day) — assistant can process requests
- Owner wanted assistants to see and act on pending member, vendor and offer requests.
- UI: «🎁 العروض» nav tab no longer admin-only; approve/reject buttons in member/vendor request modals no longer admin-only; approveMember/rejectMember/approveVendor/rejectVendor/approveOffer/rejectOffer allow role admin OR assistant. `_syncPublicData` runs for assistant too (so approved members get their public card). Ratings and statistics remain admin-only.
- Rules (narrow grants via isStaff()):
  - members/vendors update: only pending → active with onlyChanged(['status','id','password']) and id matching ^PEG-\d{5}$ / ^SRV-\d{5}$. Delete: only pending docs (= reject).
  - member_secrets/vendor_secrets create: staff only when the owner doc is still pending (cannot overwrite or create secrets for active accounts → cannot take over accounts).
  - public_cards, request_status, phone_index: staff may list/write (public mirror sync).
- Staff still cannot: freeze/delete active accounts, reset passwords, read/write secrets, sessions, settings, app_config, admins/staff, or delete approved members.

### r11.3 (same day) — navigation bar + sessions kept when going home
- Shell (index.html): the single floating «← الرئيسية» pill covered portal content (admin's own «← رجوع» back-bar sat under it). Replaced by a fixed bottom `#nav-bar` with two buttons: «→ رجوع» (`navBack()`) and «🏠 الرئيسية» (`goHome()`, id still `back-btn`). `#frame-wrap` now ends above the bar (bottom: 62px + safe-area), so nothing is hidden under it.
- Keep-alive portals: `_frames[name] = {el, url, loaded, pending}`; each portal gets its own `<iframe class="pg-frame" data-name=…>` created once by `_openFrame(name, hash, onReady)`. `goHome()` only hides it, so members/vendors/admin/assistant stay logged in until the portal's own idle timeout or logout. Only `verify` is destroyed on going home (and recreated when opened with an id hash). `adminLoggedOut` message → goHome + `_destroyFrame('admin')`. Message source check uses `_isOurFrameWin`. Removed `page-iframe`, `currentBlobUrl`, `_adminBlobUrl`.
- `navBack()` calls `iframe.contentWindow.__navBack()` (same origin: blob URLs inherit the shell's origin); true = handled, otherwise go home. Portals:
  - admin: closes notif panel → settings panel → open `.modal-overlay` → `goBack()` page history; on dashboard returns false. Admin's own `.back-bar` hidden when embedded (`html.in-shell`).
  - apply: closes overlay → in member dashboard returns to «العروض» tab → otherwise returns to «طلب عضوية» tab.
  - vendor: closes overlay → in dashboard returns to «عروضي» → login/reset sections return to register.
- Verified with headless Chromium (file://): frame bottom 782 / bar top 781, frame reused on reopen without reload, verify destroyed on home. Cross-frame `__navBack` could not be exercised under file:// (null origin → falls back to goHome safely); a local http server for the test was blocked in this environment.

## ROADMAP (agreed with owner 2026-12-11) — NOT implemented yet. Do not start without the owner's go-ahead.
Constraint unchanged: Firebase Spark only, no paid services, no Cloud Functions. Firebase Storage is NOT available on Spark for new buckets → images are compressed base64 in Firestore (separate image docs, not inside list docs).

### Phase 1 — Subscriptions & foundation
- Payment = manual (InstaPay / Vodafone Cash). Member/vendor uploads a payment-proof image in the app → stored in an admin/staff-only collection → admin or assistant approves (subscription auto-extends by plan duration) or rejects with a reason (notification).
- Each member/vendor gets: plan, startDate, endDate, founder flag. Expiry enforced in Firestore rules (not only UI). Reminders 14 and 3 days before; a short grace period (suggested 7 days). The card and the verify page show «سارية حتى…» / «منتهية».
- Founders: first 500 approved REAL members get 1 year free from approval; first 10 vendors get 6 months. Counted by an approvals counter (app_config), not by ID. «مؤسس» badge.
- Existing members/vendors are the owner's TEST accounts → flag as test (isTest), keep them, exclude them from founder counts.
- New IDs: random 6 digits, PEG-XXXXXX / SRV-XXXXXX, uniqueness-checked. Manual verify by ID shows limited data (status, first name, model). QR carries an extra secret token (~10 chars) that unlocks the full card (anti-enumeration + protects the read quota). NOTE: the current rules regexes ^PEG-[0-9]{5}$ / ^SRV-[0-9]{5}$ (staff approval) must change.
- Plans, prices and durations are editable from the admin panel (no hard-coded prices).
- «القواعد والتعليمات» page (versioned; re-acceptance required on a major change), reachable from home and every portal. Sections: general conduct; membership/subscriptions/founders; vendors/offers; car market (posting, negotiation, intermediary disclaimer); parts store (order, payment, delivery); privacy; violations/penalties/reports. Claude drafts it professionally; the owner reviews before publishing.
- Reports + permanent ban (admin decision only); ban also tied to the phone (phone_index) to block re-registration.

### Phase 2 — Parts store (owned by the app administration)
- Separate admin toggle (show/hide). When hidden, it is not readable by non-admins (rules), not just hidden in the UI.
- Admin catalog (parts, prices, stock, photos) → member orders → admin is notified → manual payment (InstaPay / cash on delivery) → the member tracks the order status.

### Phase 3 — Car market (classifieds, the app is an intermediary only, like Dubizzle/Hatla2ee)
- Separate admin toggle. Proton cars only; the model list = Proton models sold in Egypt only (same list as registration).
- Only subscribed members can post. Quota per plan; extra ads are paid (payment-proof flow). Admin/staff review before publishing. Ad lifetime ~30 days, renewable; «تم البيع»; «إبلاغ».
- Ad form: model, year, km, transmission, colour, governorate, condition, licence status, price, description, 4–5 compressed photos; mandatory acceptance of the terms + warning: hiding major defects or any violation leading to a report = permanent membership suspension. Acceptance stored with a timestamp.
- Browsing is public, but details/negotiation are for members only, with an encouraging «اشترك» message.
- NEGOTIATION (agreed option A): NO text at all — the buyer enters an AMOUNT only, max 3 attempts per ad. Seller options per offer: «موافقة» / «غير مناسب» (buyer may try again with a new amount, within the 3) / «إغلاق التفاوض» (ends it at any stage → the buyer sees a clear warning message «تم إغلاق التفاوض من قبل البائع»). After the 3rd attempt it closes automatically. All messages are clear and include the warning.
- On «موافقة»: a new field appears for BOTH parties; each types their personal number manually (Egyptian mobile only: 11 digits starting with 01) → each number becomes visible only to the other party of that deal (enforced by rules). Phone numbers are never shown publicly.
- Buyer must be a member with an active subscription to negotiate (suggested; owner leaning yes).
- Suggestions pending owner approval: (1) public sees main photo + model + year + governorate + price only; (2) multiple buyers allowed; on acceptance the ad becomes «قيد البيع», others see «تم الاتفاق مع مشترٍ آخر», the seller can reopen; (3) minimum offer ≥ 50% of the asking price; max ~5 new negotiations per member per day; (4) the seller uploads a licence photo + last chassis digits for admin-only verification; (5) mutual rating after the contact exchange → seller trust score; (6) a future paid «إعلان مميز» (featured), structure ready from the start.
- 2026-12-11: The owner APPROVED all six suggestions above.
- DEPLOYMENT RULE (owner): nothing from this roadmap goes live before Claude and the owner test it together. The parts store and the car market each have their OWN separate admin toggle (default OFF).
- Open decision: test environment. Recommended: a separate free Firebase project (e.g. proton-egypt-staging) + staging.html in the repo pointing to it, so production rules and data are untouched until approved. Alternative: ship hidden behind toggles in production (riskier, because Phase 1 changes rules and IDs).

## Round 9 (2026-12-11, build r12): Phase 1A — subscriptions (shipped hidden behind a switch, testing with the owner)
- Owner chose option 2: ship to production behind switches (default OFF); current test accounts must stay functional.
- Switches: `app_config/features {subscriptions, store, market}` — separate checkboxes in admin «💳 الاشتراكات» page (admin only). store/market are placeholders for Phase 2/3.
- Plans: `app_config/plans` {memberMonths, memberPrice, vendorMonths, vendorPrice, founderMembers(500), founderMemberMonths(12), founderVendors(10), founderVendorMonths(6), payInfo} edited in the same page (admin only). Both docs are readable by signed-in users (rules list).
- IDs: approveMember/approveVendor now use `_randId6(prefix, takenIds)` → PEG-XXXXXX / SRV-XXXXXX (100000–999999, unique against the loaded list). Old 5-digit IDs (test accounts) are kept. Rules staff regex is now `^PREFIX-[0-9]{5,6}$` via subFieldsOk().
- On approval with subscriptions ON: `_subFieldsOnApprove(kind)` increments `counters/{members|vendors}.n` (rules: +1 only, admin/staff) → founder (n ≤ limit): {plan:'founder', founder:true, subStart, subEnd: +founder months, seq}; otherwise {plan:'unpaid', subEnd: now} (= must pay). With subscriptions OFF nothing is added (no subEnd).
- Account WITHOUT subEnd = test/legacy → always valid (rules + UI). This keeps all current test accounts working.
- Enforcement (rules): mSubOk()/vSubOk() = no subEnd OR subEnd > now − 7 days grace. Applied to: member offer_requests create, ratings create/update; vendor offers create, vendor responding to offer_requests. Login/settings/payment upload are NOT blocked (an expired user can still renew). The UI shows the same guards (toast) in submitOfferRequest, submitMemberRating, doSubmitOffer, respondToOrder.
- Payment proof: `payment_proofs/{id}` {kind, docId, pid, name, amount(number>0), method, ref(≤60), status:'pending', createdAt} created by the owner's member/vendor session; image in `payment_proof_images/{same id}` {image ≤700KB data URL}, creatable only while the proof is pending, readable by admin/staff only. Members/vendors read only their own proofs (query where kind==, docId==).
- Review (admin + assistant): «💳 الاشتراكات» page lists pending proofs (badge `subs-badge`), «🖼️ المستند» opens the image (`pp-img-modal`), «✅ قبول وتجديد» extends subEnd by plan months from max(now, current subEnd), sets plan 'paid' (+ subStart if it was expired), notifies the account and logs; «❌ رفض» asks for a reason and notifies. Rules allow staff to update active members/vendors with onlyChanged(['subStart','subEnd','plan']).
- Member UI (apply.html, settings tab top): «💳 اشتراكي» card (status: founder/valid/expired/awaiting payment/test), pay info + upload form shown when ≤30 days left or expired, last 5 proofs with status; dashboard banner `msub-banner` when ≤14 days or expired (tap → settings). Hidden entirely when the switch is OFF and the account has no subEnd.
- Vendor UI (vendor.html, top of the dashboard): «💳 اشتراك المتجر» card with the same logic (`loadVendorSub`, `submitVendorPayment`).
- Tables: `_subBadge(x)` under the status (🧪 تجريبي for old 5-digit IDs without subEnd, ⭐ مؤسس, ✅ ساري, ⛔ منتهٍ).
- Known/left for 1B: the terms page + acceptance, secret QR token & limited verify page, reports + permanent ban (+ phone), expiry reminders as notifications (currently only the in-app banner), showing subscription status on the verify page. The vendor registration reqRef 'SRV-'+6 digits can look like the new SRV IDs (only used to match notifications).
- Tests: node --check 0 errors; handler/id scan clean; test.js 20/20, test_b2, test_staff 5/5, new test_sub.js (2000 unique IDs, founder boundary for members/vendors, 12-month founder period, switch OFF → no fields, badges) ALL PASS; screenshots of the admin page and the member card checked at mobile size.

### r12.1 (same day) — «فتح الطلب» in a notification did nothing
- Cause: `notifNavigate` looked the request up in `window._members` loaded at the last `loadAll()`. A request that arrived later (notification by polling/listener) was not in the list, so it only switched to the Members page, which does not list pending requests → nothing visible.
- Fix: `notifNavigate` is async and uses `_findFresh(listName, pred)` (reload with loadAll() once if not found). member_request → dashboard + `viewRequest` (if already processed → member details + toast; if gone → toast «ربما تم رفضه أو حذفه»). vendor_request likewise. New types: payment_proof → «💳 الاشتراكات», member_deletion_request → Members. A new admin notification (polling or onSnapshot) now also triggers `loadAll()` so the tables stay fresh.

### r12.2 (same day) — owner test findings
1. Reset-password notification «فتح الطلب» only opened the Members page (stale data → no «🔑 Reset» button). Now: finds the member by pegId (reloads if needed) and asks for confirmation → `resetMemberPassword(docId)` directly; toasts if already done / not admin.
2. The second (non-founder) member looked «✅ ساري حتى <today>» because `plan:'unpaid'` has subEnd = approval time, and the 7-day grace let it use the features for a week. Fixed:
   - rules mSubOk()/vSubOk(): `plan != 'unpaid'` AND (no subEnd OR subEnd > now − 7d) → an unpaid account is blocked immediately until the first payment is approved (the approval sets plan 'paid').
   - UI: `_subBadge` shows «⏳ بانتظار دفع الاشتراك» for unpaid and «منتهٍ» when end < now; member/vendor `_memberSubExpired` / `_vSubExpired` return true for unpaid; the status card shows «بانتظار دفع الاشتراك» regardless of days.
   (The founder member correctly got 12 months — «⭐ مؤسس حتى 2027/12/11».)

### r12.3 (same day) — credentials window instead of auto-opening WhatsApp
- Owner: some members have no WhatsApp. `sendWelcomeWA` (member approval), `sendVendorWA` (vendor approval / vendor reset) and `resetMemberPassword` no longer call `window.open(wa.me)`. They call `window._showCredsModal({title, name, phone, id, pass, text})` → modal `#creds-modal` showing name, phone, ID (📋), temporary password (📋), the full message text, and buttons: «نسخ الرسالة كاملة», «نسخ الرقم وكلمة المرور», «إرسال واتساب» (wa.me) and «إرسال SMS» (sms: link); the send buttons are hidden when there is no phone. The password is shown once and never stored.
- The member reset message now includes the membership number; the in-app notification text no longer claims «sent on WhatsApp».

### r12.4 (same day) — payment proof saved without image + unclear member toast
- Owner test: the proof doc was created but `payment_proof_images/{id}` was missing («لا توجد صورة»). The old flow wrote two separate docs (addDoc proof, then setDoc image); if the second write failed the member saw `_mPermFail` (session message + logout) and the proof stayed without an image. Exact cause not reproducible offline.
- Fix: proof + image are written in ONE `writeBatch` (all-or-nothing). Rules for payment_proof_images create now use `getAfter(payment_proofs/{id}).status == 'pending'` (required for the batch). Image compression loops widths 1000→800→650→500→400 until < 600k chars, else a clear error. Upload errors are shown in the form (permission-denied → «سجّل الخروج ثم الدخول وأعد المحاولة»), no automatic logout. Vendor uses `window._fbWriteBatch` (writeBatch exposed from initFirebase).
- Admin: viewing a proof without an image says «صورة الإيصال لم تُرفع… ارفضه واطلب إعادة الرفع».
- Member toast (`#apply-toast`) wraps lines (white-space normal, max-width 88vw), red style for messages starting with ⛔❌⚠️🔐⏳ or type 'error', duration scales with length. Blocked actions use `_memberSubBlockMsg()` (unpaid: «اشتراكك لم يُفعَّل بعد — ادفع… من الإعدادات»; expired: «انتهى اشتراكك…») and `_goMemberSub()` closes the offer modal and scrolls to «💳 اشتراكي». The vendor gets similar wording and scrolls to its subscription card.

### r12.5 (same day) — «Missing or insufficient permissions» when the admin rejected a proof
- Owner hit 403 on `_fsPatch('payment_proofs', …)` while logged in as Admin. The rules allow admin/staff updates, so the likely cause is the admin REST token (stale/expired or a non-secure session) or rules not yet published. Not reproducible offline.
- Added `_fsWrite(url, opts, auth)` used by `_fsPatch/_fsSet/_fsCreate/_fsDelete`: on 401/403 it refreshes the secure admin token once (`window._adminRefreshTok` → `_adminRefresh`) and retries; if it still fails it throws with a diagnosis: non-secure session → «سجّل الخروج ثم ادخل بكلمة مرور حساب Firebase»; secure → «تأكد أن آخر قواعد Firestore منشورة». err.code = 'permission-denied'.
- NEXT if it repeats: check the dev-menu chip «الدخول الآمن» and the published rules (payment_proofs update: isAdmin() || isStaff()).

### r12.6 (same day) — REAL cause of «no image» and the 403 on reject/approve
- `payment_proofs` docs contain a FIELD named `docId` (the member/vendor account doc id). The admin REST parser `_fsParseDoc` returns `{docId, ...fields}`, so the field overwrote the proof's own id (the same pitfall as B2 `mdoc`). Every action used the account id: image lookup → missing doc («لا توجد صورة»); reject/approve PATCH → payment_proofs/<accountId> = a create → denied (403). The member's upload had been fine.
- Fix: `loadPaymentProofs` uses its own REST listing loop and stores the real id in `x._id`; the image/approve/reject buttons and lookups use `_id`; `x.docId` keeps meaning «account doc id». The global `_fsParseDoc` is unchanged (adding `_id` globally could leak into docs written back).
- RULE: never name a Firestore field `docId` in a collection the admin reads via REST.

### r12.7 (same day) — member re-upload «رُفض الحفظ» + no rejection notification
- Most likely cause: the admin had reset Hamza's password earlier; a password reset changes member_secrets, so the member's still-open session (kept alive by the r11.3 keep-alive frames) no longer passes isMember() → every member write/read (proof create, notifications listener, proofs list) is denied silently.
- Changes (apply.html): upload is sequential again (proof, then image with one retry) — works with both `get` and `getAfter` rules — and errors name the failed stage; a permission error on the proof step or on loading the proofs list goes through `_mPermFail` (toast «انتهت جلستك (ربما تم تغيير كلمة المرور) — سجّل الدخول مرة أخرى» + logout). Same sequential flow in vendor.html.
- Notifications that arrived while the member was away are now shown on login: `_showPendingMemberNotifs(snap)` (first snapshot of both listeners) shows the newest unread (≤14 days, «(+N)» for more), marks them read, and reloads the subscription card for sub_* types.
- The subscription card shows the last proof result: «❌ تم رفض آخر مستند دفع: <reason> — ارفع مستنداً جديداً» or «⏳ مستند الدفع قيد المراجعة» (member and vendor).

## Round 10 (2026-12-11, build r13): subscriptions UI redesign + section badges
- Owner confirmed the full flow works (upload → review → approve → renewal).
- Admin «💳 الاشتراكات» page rebuilt: system state line (`subs-sys-state`), 6 clickable KPI tiles (`subs-kpis`: proofs to review, valid, expiring ≤14d, awaiting payment, expired, founders), 4 inner tabs `sx-tab-*` / panes `sx-pane-*`: review (`pay-proofs-list`, badge `sx-b-review`), people (filter chips `#sx-filters`, search `sx-search`, list `sx-people-list` with progress bars), log (`pay-history-list`, last 40 reviewed), settings (admin-only: switches + plans split into members/vendors groups). Proof cards: avatar, name, ID, big amount, tags (method, ref, time, current account state), 3 buttons (الإيصال / قبول / رفض).
- Helpers: `_subState(x)` → {key: test|unpaid|expired|soon|active|founder, label, end, days, pct}; `_renderSubsKpis()`, `_renderSubsPeople()`, `_subsTab()`, `_subsFilter()`.
- Section badges in the admin nav: `dash-badge` (pending members + vendors), `members-badge` (reset / deletion / data-change requests), `subs-badge` (pending proofs, refreshed by `_refreshSubsBadge()` after every loadAll via updateStats), existing `offers-badge` and `reset-badge`. The dashboard/members tab text moved into `<span data-t>` so applyLang no longer wipes the badges.
- Member «💳 اشتراكي» card rebuilt: plan pill (`msub-plan`), status hero `_subHero({tone ok|found|warn|bad|test, icon, title, sub, pct, start, end})` with a remaining-time bar and dates, notes for last proof (rejected reason / pending), 3-step guide, payment info box with «نسخ بيانات الدفع» (`_copySubInfo`), 2-column amount/method, styled file picker (`msub-file-lbl`), payment history list. Same design in vendor.html (`vsub-*`, `_vHero`, `_vCopySubInfo`).
- Member section dots: `mdash-settings-dot` (subscription needs action / sub_*, password, data_change notifications) and `mdash-orders-dot` (order_update / offer notifications; cleared when «طلباتي» opens). `_markSectionDot(type)` is called from `_showMemberNotif` and for notifications shown at login. Notification type is read from `nd.type || nd.data.type`.
- Vendor respondToOrder now also creates an in-app notification for the member (`type:'order_update'`, target = the request's memberId) — no longer relying on WhatsApp only.
- 2026-12-11 21:06: owner confirmed r13 live: offer request notification reached the vendor, vendor accepted, and the member received the in-app notification. Phase 1A is DONE and tested.
- NEXT: Phase 1B (terms & rules page with versioned acceptance, secret QR token + limited verify page, reports + permanent ban tied to phone, expiry reminder notifications, subscription status on the verify page). Then Phase 2 (parts store) and Phase 3 (car market) per the ROADMAP section. Nothing goes live without joint testing; store/market switches stay OFF.

### r13.1 (same day) — plans & prices section redesigned (admin «💳 الاشتراكات» ← ⚙️ الإعدادات)
- Three cards (`.plc`): «اشتراك الأعضاء», «اشتراك التجار», «بيانات الدفع». Inputs keep the same ids (pl-memberPrice, pl-memberMonths, pl-founderMembers, pl-founderMemberMonths, pl-vendor…, pl-payInfo), so `savePlans`/`loadSubscriptionsPage` are unchanged.
- Each plan card: a live summary under the title (`pl-sum-m/v`: «300 جنيه / سنة ≈ 25 جنيه شهرياً» or «مجاني»), price/duration fields with unit suffixes, quick duration chips (شهر / 3 / 6 / سنة → `_plSet`), and a «⭐ برنامج المؤسسين» box with a usage progress bar (`pl-bar-*`) and text (`pl-cnt-*`: used / remaining / free period, a warning when full). Counts come from `counters/*` via `window._plCounts`.
- Payment info: textarea + a live preview exactly as members see it (`pl-prev`). `_plPreview()` runs on every input and after the page loads.

### r13.2 (same day) — admin settings menu redesigned
- `#settings-panel` is now a bottom sheet (`.settings-box.st2`): grab handle, header (icon, «الإعدادات», subtitle, ✕), account card, grouped list rows (`.st-group` / `.st-item`: small 34px tinted icon squares, title + one-line description, chevron). Groups: العرض (language segmented control عربي/English, applies instantly via `_setAdminLang`, persisted in localStorage `admin_lang`; the hidden `#settings-lang` select is kept for compatibility), الأمان والوصول (admin-only: change password `btn-change-admin-pass`, developer menu `btn-dev-privacy`), الأدوات (الاشتراكات for admin + assistant; الإحصائيات والتحقق admin-only). Red outlined «تسجيل الخروج», and the build version line (`st-ver`, copied from `build-stamp`).
- The old gear SVG header, «حفظ الإعدادات» button and the red footer (which was covering the Tools section) were removed. `saveSettings` still exists (unused).

## Round 11 (2026-12-12, build r14): Phase 1B — part 1 (terms & rules + expiry reminders)
- New page `terms.html` («القواعد والتعليمات», 7 sections: general conduct; membership/subscriptions/founders; vendors/offers; car market (intermediary disclaimer, 3 amount-only attempts, manual number exchange, defect warning); parts store; privacy; violations/reports/penalties). Embedded in index as `PAGES.terms`; home menu button «القواعد والتعليمات»; the frame is destroyed on going home (like verify). The version label comes from `#v=N` in the URL.
- index exposes `window.PAGES = PAGES` so the portals (same-origin blob iframes) build a blob of the SAME terms text (`_termsFrameUrl`) — single source of truth.
- Version: `app_config/terms {version}` (default 1 when the doc is missing; readable by signed-in users). Accounts store `termsV` + `termsAt` (rules: member and vendor owner allowlists now include termsV, termsAt).
- Gate: apply `openMemberDashboard(fromLogin)` → `_memberTermsGate()` replaces the old privacy modal (accepting also sets privacyAccepted). vendor `openDashboard()` → `_vendorTermsGate()` (once per vendor docId per session, `window._vTermsOkFor`). Shared modal `#terms-gate` (iframe + mandatory checkbox + «أوافق وأتابع» / «خروج» = logout). Viewer only (no footer): member settings row «📜 القواعد والتعليمات» (`openTermsViewer`), vendor dashboard button (`openVendorTerms`).
- Admin: settings sheet row «📜 القواعد والتعليمات» (admin-only) → `#terms-admin-modal`: current version, accepted counts (members/vendors with termsV ≥ version), «👁️ عرض القواعد», «📢 نشر نسخة جديدة» (`publishTermsVersion` → version+1 → everyone must accept again at next login). Process for a text change: edit terms.html → embed → push → press «نشر نسخة جديدة».
- Expiry reminders: `_sendExpiryReminders()` runs once per admin/assistant secure session (4 s after the first stats refresh): active, non-unpaid accounts with subEnd within 14 days get a `sub_reminder` notification + `rem14:true`; within 3 days + `rem3:true` (no duplicates). Expired / unpaid / test / far ones are skipped. Approving a payment resets rem14/rem3 to false. Rules: staff renewal allowlist includes rem14, rem3. On the member side sub_* notifications mark the settings dot.
- Tests: syntax 0 errors; test.js 20/20, test_sub ALL PASS, test_staff 5/5, new test_rem.js PASS; screenshots of terms page and gate checked.
- NEXT (1B part 2): secret QR token + limited verify page, reports + permanent ban tied to phone, subscription status on verify.

### r14.1 (2026-12-12) — owner report after r14: home layout + empty admin panel with 403s
- Home: the 5th card (terms) broke the 2×2 grid. Terms is now a full-width bar under the grid (`.terms-bar`), so the grid is again members/vendors/verify/emergency.
- Admin panel was empty: every REST read returned 403 (payment_proofs, activity_log, members…) and the header had no account label → the admin REST token was not accepted as admin. Exact cause not reproducible here (candidates: an expired/stale secure token in a kept-alive frame, or a non-secure session).
- Added `_fsReadFetch(url)` used by `_fsGetDocRaw` and `_fsGetCollection`: on 401/403 with a secure session it refreshes the admin token once (`_adminRefreshTok`) and retries. If still denied it shows `_adminAuthDiag(status)`: a fixed red banner with secure on/off, sign-in provider, uid prefix, whether `admins/{uid}` exists (GET), token expiry time, and a «خروج ثم ادخل من جديد» button. Use the banner screenshot to diagnose next time.

### r14.2 (2026-12-12) — home page professional redesign (index.html only)
- r14.1 resolved by owner: the 403/empty admin panel was an anonymous (non-secure) admin session; logout + login fixed it. Optional future hardening: require `_adminSecure` on session restore.
- Owner report: the top logo (hidden admin entry, `#logo-ring-tap`) was cut off at the top. Cause: `#home` used `justify-content:center` + `overflow-y:auto`, so taller content overflowed upward (unreachable).
- Fix: an override CSS block (`/* ══ r14.2 … */`, just before `</style></head>`): `#home{justify-content:flex-start}` with safe-area top/bottom padding; `margin-top:auto` on `.home-hero` and `margin-bottom:auto` on `.footer-txt` → centred when there is space, starts at top when there is not (never clipped).
- Polish: logo 88px with a tighter ring; compact uniform 2×2 cards (icon 52px, removed bottom ◇); `#home .terms-bar` and the notification button aligned to the same max-width 420px; brighter footer; new siren SVG for the emergency card (old one rendered as garbled glyphs); `max-height:700px` compact rules.
- Markup, ids and onclick handlers unchanged (scan: 0 missing). Screenshots checked at 392×780 and 360×640. Portals not touched (no re-embed needed).

## Round 12 (2026-12-12, build r15): Phase 1B — part 2 (secret QR token, limited verify, reports + permanent ban)
### Secret QR token + limited verify page
- `public_cards/{PEG}` is now LIMITED: `{mdoc, id, name (FIRST name only), model, status (active|frozen|banned), plan, founder, subEnd (ms number, 0 = no subEnd/test)}`. Year/plate/date/full name removed. Login lookup (`_memberLookup`), forgot-password and «استعلام» still work (they only need mdoc/status/id/first name).
- `members/{doc}.qrToken` = 10 chars `[A-Z2-9]` (random, generated by the admin sync `_syncPublicData` for active/frozen members that lack one). Full card in `card_tokens/{token}` = `{id, name, model, year, plate, date}`; sync deletes token docs of banned/deleted/unapproved members and stale tokens. Rules: `card_tokens` get by any signed-in client (no list), write admin/staff; staff may add `qrToken` once (`!('qrToken' in resource.data)`).
- QR/link format: `https://protonegypt.github.io/Proton-Egypt/?id=PEG-XXXXXX&t=TOKEN` (admin `generateQR`, member «بطاقتي» `_url()`; QR correctLevel L when a token is present). Shell reads `t` → `window._verifyId = 'PEG-XXXXXX:TOKEN'` → verify frame hash; then `history.replaceState` clears the query from the address bar.
- verify.html: always reads `public_cards`; with a valid token (`card_tokens/{t}.id == id`, not banned) shows the full card (badge «VERIFIED ✓»), otherwise first name + model with year/plate/date «🔒 مخفي» and a note (manual ID / old QR / invalid token / banned text). Subscription line `#sub-line` (`_subInfo`): founder/valid until date, expired (status bar turns orange «الاشتراك منتهي»), awaiting payment, or plain valid for test accounts. Banned → «عضوية ملغاة — محظور نهائياً».
- OLD printed cards (QR without `t`) now show the limited view only — members re-share/print from «بطاقتي» after the next admin sync generated their token.
### Reports + permanent ban
- `reports/{auto}` `{byKind, byPid, byName, targetKind, targetId (PEG|SRV-5/6 digits), reason ≤60, details ≤600, status:'open', createdAt == request.time}` — created only with a valid member/vendor session (byPid == session pid, not self). Read admin/staff; update/delete admin only.
- Member UI: settings row «🚩 إبلاغ عن مخالفة»; vendor UI: button under «القواعد والتعليمات». Shared bottom-sheet modal (`window.openReportBox(prefillId)`, markup built by JS, overlay id `rpt-overlay`, class `modal-overlay` so «رجوع» closes it); each portal defines `window._submitReport` and sends an admin notification (type `report`).
- Admin: settings sheet «🚩 البلاغات والحظر» (badge `#rpt-badge`, one toast per session) → modal `#reports-admin-modal` with tabs open/closed/banned, per-report actions ⛔ حظر نهائي / ❄️ تجميد / ✓ إغلاق (repeat-offender count), manual ban by ID + reason. `_loadReportsMeta` runs 5 s after updateStats (quiet reads: `_fsGetCollection(col, true)` / `_fsReadFetch(url, quiet)` skip the red auth banner, needed before the rules are published).
- `banAccount(pid, reason, reportId)` (admin + secure only): `status:'banned', bannedAt, banReason` on the member/vendor doc (rules already refuse every session for non-active accounts) + `banned_phones/{key}` for key variants of the phone (full digits, last 10, '0'+last10, '20'+last10); closes all open reports against that ID (action 'ban'). `unbanAccount` → status 'frozen' + deletes the phone keys. Bulk/single freeze toggles skip banned accounts. Approving a pending member/vendor whose phone is banned asks for confirmation (`_isBannedPhone`).
- Registration: rules `phone_index` create requires `!exists(banned_phones/<phone>)`; apply and vendor also `get banned_phones/<last10>` and refuse with «لا يمكن التسجيل بهذا الرقم». `banned_phones` get by signed-in clients, list/write admin.
- Login: banned member/vendor sees «⛔ تم إلغاء هذه العضوية وحظرها نهائياً» instead of «wrong password».
- Status label `banned` added (ar/en) + `.status-banned` CSS in admin.
### Tests (sandbox)
- `/home/claude/scripts/t/test_r15.js` (15 checks: limited card fields, token gen/save, full card, stale/banned token cleanup, idempotent second sync, ban/unban, phone variants, reports closed, assistant refused) — ALL PASS. Previous suites still pass.
- verify.html browser test with stubbed Firebase modules (`/tmp/vt/run.py`): full / limited / invalid token / expired / banned / not found — all correct, no page errors. Report modal tested in apply and vendor (validation + payload). Shell `?id=&t=` → frame hash `PEG-…:TOKEN` and URL cleaned.
- Rules NOT emulator-tested. Rules file 455 lines (build r15); admin `FIRESTORE_RULES_TEMPLATE` synced (copy from admin settings ← الإحصائيات والتحقق ← 📋 نسخ القواعد).
- Deploy order: publish rules FIRST, then upload/push files, admin logs in (secure) → sync generates tokens. Before rules publish: token/report features fail quietly; registration and everything else unchanged.
- NEXT: owner joint test of 1B part 2, then Phase 2 (parts store, switch OFF) and Phase 3 (car market).

### r15.1 (2026-12-12) — owner test of r15: «QR لا يعمل» + limited data on verify
- Owner screenshots: QR from «بطاقتي» and manual verify both showed the LIMITED view (no «رمز غير صالح» note → the QR had no `t`). Causes: the member's session object was loaded before the admin sync created `qrToken` (or the r15 rules — needed for `card_tokens` — were not yet published, so no tokens exist). Manual verify by ID showing limited data is by design.
- Fix: `window._refreshMemberToken()` (apply module) re-reads the member's own doc when «بطاقتي» renders and redraws the QR if a token appears; note `#mc-qr-note` shows while the member has no token. Admin: if `card_tokens` is not readable during sync, one red toast «رموز QR الكاملة لم تُنشأ — انشر قواعد Firestore الأخيرة (r15)».
- Saved card PNG had broken Arabic (html2canvas splits Arabic letters when letter-spacing ≠ 0): during capture `#mc-card.mc-cap *{letter-spacing:0}`.
- Build stamp `r15.1`.

## r16 (2026-12-12): banned-account screen — reason, appeal / proposed solution, WhatsApp to admin
- Owner tested r15 reports/ban: all OK. Requested: on login a banned member/vendor sees the ban REASON + buttons to object or propose a solution + contact the admin.
- Shared snippet (end of apply/vendor, `window._showBanBox(ctx)`, overlay `#ban-overlay`, class `modal-overlay`): ⛔ title, account ID, «سبب الحظر» box (if any), buttons «📝 تقديم اعتراض على القرار», «🤝 تقديم حل للمشكلة», «💬 تواصل مع الإدارة (واتساب)», «إغلاق». Form → `window._submitAppeal(ctx, text, atype)`; WhatsApp number from `window._getAdminWhats()` (reads `app_config/plans.adminWhats`). Source kept in `/home/claude/scripts/ban_ui.js`.
- Opened from the login flow when the lookup finds the ID with status `banned` (member: via public card, `ref` = mdoc; vendor: vendors query doc). `ctx = {kind, pid, ref, name, proof: hash of the typed password, reason}`.
- Reason source: vendors docs are readable (`banReason`); members get `banReason` in `public_cards` (sync adds it only for banned; CK includes banReason). `banAccount` now prompts for a reason when none is passed (report bans use the report reason; manual ban requires one).
- `ban_appeals/{pid}` `{kind, pid, ref, name, atype ('objection'|'resolution'), text 10–800, proof, status:'open', createdAt}`: create WITHOUT a session — rule checks the account doc is `banned`, its `id == pid`, and `*_secrets/{ref}.hash == proof` (owner's password). Create-only → one request per account; admin read/update/delete; deleting allows a new one. Admin notification type `ban_appeal`.
- Admin: reports modal 4th tab «الاعتراضات» (badge counts open reports + open appeals): type label, current ban reason, text, actions ✅ قبول ورفع الحظر (calls `unbanAccount` → account becomes frozen; admin activates it), ✕ رفض, 💬 واتساب (account phone); decided items show result + «🗑️ حذف (يسمح باعتراض جديد)». `unbanAccount` now returns true/false.
- Plans editor: new card «💬 واتساب الإدارة» (`pl-adminWhats`, digits only, saved with the plans).
- Rules r16 (≈430 lines comment-free) — must be published for appeals. Tests: test_r15 still ALL PASS; browser test of the ban box (both portals): reason shown, validation, payload incl. type, permission-denied message.

### r16.1 (2026-12-12) — owner: report/appeal notifications' «فتح الطلب» did nothing
- Owner confirmed r16 works end to end (appeal submitted, accepted, ban lifted).
- `window.notifNavigate` (admin, non-module script ~line 398) had no branch for `type: 'report'` / `'ban_appeal'`. Added: admin only → sets `window._rptTab` ('open' / 'appeals') and calls `window.openReportsAdmin()`. Any new notification type must get a branch here.

## 2026-12-13 — Billing incident (no code change)
- Owner saw a Google Account «Payment pending» banner (Google Cloud billing account `01DD63-E64AF7-74C2E1` asking a US$10 prepayment). Investigation with the owner (screenshots): project `proton-egypt-official` WAS linked to billing account `01BC81-457698-3B684C` and Firebase showed **Blaze** (not set up by our code — someone clicked Upgrade earlier; costs were $0.00).
- Fixed by the owner: billing disabled on the project, billing account `01BC81…` closed (do NOT reopen), no open billing accounts remain, Firebase plan downgraded to **Spark (No-cost)** — confirmed by screenshot.
- Firebase console shortcuts list SQL Connect / Storage / Phone Verification — the app uses NONE of them (proof images are base64 in Firestore). Never press «Upgrade», «Create Gemini API key», Storage «Get started» or anything requiring Blaze. Google One (30 GB) is the owner's personal subscription, unrelated.
- Spark limits to keep in mind for future phases (store / market): Firestore ~50k reads, 20k writes, 20k deletes per day, 1 GiB stored; images must stay small (compressed base64 ≤ ~700 KB) — design Phase 2/3 to fit.

## r17 (2026-12-13): Phase 2 — Parts store (shipped HIDDEN behind `app_config/features.store`, default OFF)
- Owner go-ahead with «الالتزام الكامل بخطة الإنشاء المجانية». Plan was confirmed **Spark** by screenshot the same day (after the billing incident). Everything is Spark-only: no Storage, no Functions; images are compressed base64 in Firestore.
- Data:
  - `store_items/{id}` `{name ≤100, partNo, cat (محرك/فرامل/عفشة وتعليق/كهرباء/تكييف وتبريد/فلاتر وزيوت/كاوتش وجنوط/هيكل وإكسسوارات/أخرى), models[] (Proton Wira/Waja/Gen-2/Persona/SAGA/Exora/Preve; empty = all), price, oldPrice (0 or > price), stock int, desc ≤1000, active bool, thumb (360px jpeg ~20–40 KB), hasImg, updatedAt}` — id `it<base36 time><rand>`.
  - `store_item_images/{id}` `{image}` full picture (≤450 KB, widths 1000→500), loaded only when the member opens an item.
  - `store_orders/{auto}` `{mdoc, pid, name, items[{id,name,price,qty}] 1–10, total, payMethod instapay|vodafone|cod, phone 01xxxxxxxxx, gov, address 5–300, notes ≤300, status, createdAt, updatedAt}` + admin fields `shipFee, finalTotal, adminNote, stockTaken, cancelReason, cancelBy`, member `payRef`. NO field named `docId` (admin REST parser).
  - Status flow: `new` → admin «تأكيد» (prompts shipping fee + note; stock −qty; `awaiting_payment` for instapay/vodafone, `confirmed` for COD) → member «تم الدفع» with reference → `payment_sent` → admin «الدفع وصل» → `confirmed` (or «لم يصل» → back to awaiting_payment) → `shipped` → `delivered`. Cancel by admin (reason, restores stock if stockTaken) at any open stage; member can cancel only while `new`. Every admin step notifies the member (`type:'store_order'`); member actions notify admin (`type:'store_order'` → notifNavigate opens «🛒 المتجر» filtered «تحتاج إجراء»).
- Rules r17 (`storeOn()` = features.store == true):
  - store_items read: admin/staff, or signed-in + storeOn + `resource.data.active == true` (client query MUST use `where('active','==',true)`); create/delete admin; update admin, or staff only `stock`+`updatedAt` (stock int ≥0) so assistants can confirm orders.
  - store_item_images get: admin/staff or signed-in + storeOn; list/write admin.
  - store_orders read: admin/staff or member own (`where('mdoc','==',docId)`); create: isMember + mSubOk + storeOn + strict keys/shape (status 'new', createdAt == request.time); update: admin/staff, or member new→cancelled (`status,cancelBy='member',updatedAt`) / awaiting_payment→payment_sent (`status,payRef 3–60,updatedAt`); delete admin.
  - Price integrity: rules cannot sum the items array → the admin list shows «السعر الحالي …» next to any line whose price differs from the catalog; the admin sets the final total at confirmation.
- Member (apply.html): tab «🛒 المتجر» (`mdash-tab-store-btn`, hidden unless features.store; when shown the settings tab loses `tab-span-2` so the grid stays 4×2), section `#mdash-store` → `#mst-root` built by the r17 script at the end of the file (`window._mstLoad/_mstView/_mstOpenItem/_mstOpenCart/_mstSubmit/_mstLoadOrders/_mstPay/_mstCancel/_mstInitTab`). Firestore access via `window._storeApi` defined in the module. Search + category chips, 2-column cards (stock badge متوفر/متبقي N/غير متوفر), item sheet with qty, cart in localStorage `pe_store_cart_v1` (max 10 lines, qty ≤ stock), checkout sheet (phone, governorate, address, payment method, notes), «طلباتي من المتجر» with payment box (uses `app_config/plans.payInfo`) and cancel. Notification dot `mdash-store-dot` for `store*` types. Ordering is blocked in the UI when `_memberSubExpired()`.
- Admin (admin.html): nav «🛒 المتجر» (badge `store-badge` = new + payment_sent, refreshed 6 s after updateStats), page `#page-store` with KPIs, tabs الطلبات / المنتجات / الإعدادات (last two admin-only), order filters تحتاج إجراء/الجارية/المُسلّمة/الملغاة, product list + editor modal `#st-edit-modal` (image pick → thumb + full), show/hide toggle `#st-toggle` (also mirrored in subscriptions settings `ft-store`). Code: `window.loadStorePage`, `_stLoadOrders/_stRenderOrders/_stConfirm/_stSetStatus/_stPayMissing/_stCancel/_stLoadItems/_stEdit/_stSaveItem/_stDeleteItem/_stSaveToggle`. Sources kept in `/home/claude/scripts/store/`.
- Spark budget notes: a member opening the store = 1 read per active item (+1 per opened item image); keep the catalog reasonable (hundreds, not thousands) and the thumbnails small.
- Tests: `/home/claude/scripts/t/test_store.js` 11/11 PASS (badge, confirm transfer/COD with shipping, stock −/+, payment missing, full flow to delivered, cancel restores stock, item save, assistant blocked). Browser test of the member store with a stubbed `_storeApi` (list, item sheet, cart limits, validation, order payload total 1820, orders list, pay reference) — no page errors; admin page/editor screenshots checked at 390 px. Rules NOT emulator-tested.
- Owner must publish rules r17 before testing. Store stays hidden until the admin ticks «المتجر ظاهر للأعضاء».

### r17.1 (2026-12-13) — Shipping & returns policy (owner tested r17: store works end to end)
- Owner policy (formatted by Claude; 14 days counted from the DELIVERY date — owner wrote both «من التسلم» and «من تاريخ الشراء»; delivery chosen, flagged to the owner):
  1) member may cancel any time BEFORE shipping (new / awaiting_payment / payment_sent / confirmed) — transferred money refunded in full; 2) inspection at delivery: refusing in front of the courier is FREE; 3) return within 14 days of delivery, original condition only (not fitted/used, with box & accessories), never after; 4) shipping fee NOT refunded on a no-defect return, refunded when defective / not as ordered; 5) refund after the admin receives and inspects the item.
- Text lives in: member store («📋 سياسة الشحن والإرجاع» button + `POLICY` array in the r17 member script), checkout summary + mandatory checkbox `#mst-agree`, per-order hints (`hint(o)`), terms.html section 5 («سياسة الشحن والإرجاع»), admin store settings card. terms version NOT bumped (owner can publish a new version from the admin terms modal to force re-acceptance).
- New statuses: `refused` (admin «↩️ رُفض عند الاستلام» on shipped → restock, notify), `return_requested` (member, rule-checked: delivered + `request.time < get('deliveredAt', updatedAt) + 14d`, fields returnReason defect|wrong_item|not_needed, returnNote ≤300, returnAt == request.time), `return_approved` (admin sets `refundAmount`: suggested finalTotal − shipFee for not_needed, full otherwise; `returnDecisionNote`), `returned` (admin: item received + refunded; optional restock), `return_rejected` (reason). Admin sets `deliveredAt` when marking delivered.
- Member cancel now allowed for new/awaiting_payment/payment_sent/confirmed (rule). The member cannot touch stock → admin page auto-restocks member-cancelled orders with `stockTaken` on load (then stockTaken=false). Refund tracking: `_stNeedsRefund(o)` = cancelled/refused + transfer with payRef + !refunded → «💸 تم رد …» button sets `refunded:true`; counted in «تحتاج إجراء» and the badge. New filter «الإرجاع».
- Tests: test_store.js now 18/18 PASS (adds restock-once, refund due, refused, return approve/complete, refund mark); member browser test covers agree checkbox, order hints, return sheet (refund preview without shipping for not_needed), policy sheet. Rules r17.1 must be published (member cancel/return paths).

### r17.2 (2026-12-13) — owner test of r17.1: admin notifications slow, return inspection stage, button layout
- Owner confirmed returns work (screens: return approved 195, returned 175). Requests: (1) store notifications reach the admin late; (2) after the courier brings the item back there must be an inspection/review period visible to the member before the refund; (3) action buttons overlapped.
- (1) Admin notification polling (`_startAdminNotifPolling`, used because the anonymous SDK listener is denied under B2 rules) used to read the WHOLE notifications collection every 60 s (also a Spark read cost risk). Now: new module helper `_fsQuery(col, [[field,value],…], limit)` (REST `documents:runQuery`, equality filters, `window._fsQuery`) → polls only `target=='admin' && read==false` every 20 s, skips while `document.hidden`, ticks immediately on visibilitychange; new non-store notifications → `loadAll()`, new `store_order` notifications → `window._stOnNotif()` (reloads orders if the store page is open, else refreshes the badge). The bell panel also queries `target=='admin'` instead of the whole collection.
- (2) New status `return_received` («🔍 المرتجع مستلم — قيد الفحص»): return_approved → admin «📦 استلمت المنتج — بدء الفحص» (`_stReturnReceived`, sets returnReceivedAt, notifies member «قيد الفحص والمراجعة») → «✅ سليم — رد المبلغ» (`_stReturnDone`: prompt actual refunded amount, optional restock → returned + refunded) or «⛔ غير مطابق للشروط» (`_stReturnFail` → return_rejected with reason). Counted in «تحتاج إجراء» and the badge. Member hint for return_received explains inspection + amount. No rules change needed (admin-only transitions).
- (3) `.st-acts` is now flex-wrap, buttons `flex:1 1 130px`, min-height 44px, wrapping text — checked at 390 px.
- Tests: test_store.js 20/20 PASS.

### r17.3 (2026-12-13) — return stage wording, order filters + select/delete, factory-reset review
- Owner tested r17.2 (inspection stage OK). Requests: (1) after the store accepts a return and before the courier picks it up, the member must read «تم قبول طلب الإرجاع مبدئياً وفي انتظار تسليم المنتج لمندوب الشحن» in a clear, professional way; (2) filter + select/delete for store orders for members and admin; (3) review the admin «إعادة ضبط المصنع» so it covers the whole app (owner will NOT test it during this construction phase).
- (1) Member: status label «📦 قُبل طلب الإرجاع مبدئياً — بانتظار تسليم المنتج للمندوب», a 5-step return tracker `retTrack(o)` (طلب الإرجاع → قبول مبدئي → تسليم للمندوب → الفحص والمراجعة → رد المبلغ; red ✕ at the failing step for return_rejected) on every return order, and a structured hint (prepare item in original condition, courier note from admin `returnDecisionNote`, expected refund, «القبول نهائي بعد الفحص»). Admin label «📦 قبول مبدئي — بانتظار تسليم المندوب»; approval notification text says «قبول مبدئي … في انتظار تسليم المنتج لمندوب الشحن».
- (2) Member «طلباتي من المتجر»: filter chips الكل/الجارية/المكتملة/الإرجاع/الملغاة with counts + «☑️ تحديد» mode (checkbox only on finished orders: delivered after the 14-day window, returned, cancelled, refused, return_rejected; 🔒 on the rest), «تحديد الكل», «🗑️ حذف المحدد» = sets `hiddenByMember:true` (hidden from the member's list only, kept for the store). Rule r17.3: member may update `hiddenByMember` only (== true) when status is one of those finals. API `_storeApi.hide(id)`.
  Admin store page: filter «الكل» added, «☑️ تحديد» (admin only) → select finished orders that have no pending refund, «تحديد الكل», «🗑️ حذف نهائي» (real delete via REST, logged). Actions are hidden while in select mode.
- (3) Factory reset (`executeFactoryReset`) review/fix: it only wiped the old 14 collections — subscriptions, payment proofs, counters, QR tokens, reports/bans/appeals, store orders/catalog and fcm_tokens were left behind, reads were non-quiet (red 403 banner), and nothing checked for a secure admin. Now: requires admin + `_adminSecure`; deletes notifications, sessions, offer_requests, offers, ratings, payment_proof_images, payment_proofs, store_orders, reports, ban_appeals, banned_phones, card_tokens, public_cards, request_status, phone_index, member_private, member_secrets, vendor_secrets, members, vendors, counters, fcm_tokens, activity_log, and store_item_images/store_items unless «الإبقاء على منتجات المتجر» is ticked; keeps admins, staff, app_config (prices/terms/plans), settings; then switches features (subscriptions/store/market) OFF and logs the result; shows per-collection counts and stays open with a warning if anything failed. Rules already allow every one of these admin deletes. Backup (`doBackup`) now includes the new collections + app_config with quiet reads. Note: Spark allows ~20k deletes/day — a very large database would need two days. NOT executed (owner request).
- Tests: test_store.js 22/22 PASS; member browser test (stepper, filters, select + hide, returns filter) no errors; coverage check: every collection in the rules is either reset or intentionally kept (admins, staff, app_config, settings).

## r18 (2026-12-13): Store document cycle — stage 1+2 (auto discount, yearly serials, price statement image/PDF, search, store info, couriers)
- Owner decisions: (1) product form = original price (shown struck-through) + price after discount, % computed automatically; (2) the price statement «بيان سعر» is issued when the order is handed to the courier, and a copy goes to the member; (3) serials restart every year; (4) store details entered manually in the store settings; (5) several shipping companies (not decided yet).
- Agreed staged plan: stage 1 discount ✔, stage 2 serials + بيان السعر + search ✔ (this build); stage 3 return/refund documents (RMA-YYYY-xxxxxx, CN-YYYY-xxxxxx, inspection report); stage 4 stock ledger (store_stock_moves), low-stock threshold, picking list «أمر تجهيز», sales reports. Each stage tested by the owner before the next.
- Discount: editor fields «السعر الأصلي (يظهر مشطوباً)» = `oldPrice`, «السعر بعد الخصم» = `price`; `window._stPct()` shows «خصم X% — توفير …» live, validation old > price. Member cards show a red «-X%» badge, item sheet «خصم X%». Order items now also carry `partNo` and `oldPrice` (for the statement).
- Serials: `window._stSerial(prefix)` → `counters/{prefix}_{YYYY}` via `_bumpCounter` (rules: create n==1 / +1, admin & staff), up to 4 retries → `ORD-2026-000001`. `ordNo` is reserved when the admin confirms the order; `inv {no, at}` when handing over to the courier.
- Hand-over: «🚚 تسليم للمندوب + بيان السعر» (status confirmed) opens `#st-ship-modal` (company from settings list or «أخرى…», waybill, courier name, courier phone 01xxxxxxxxx, expected date) → `_stShipSave`: status shipped, `ship {company, waybill, courier, courierPhone, eta, at}`, INV serial, member notification with the INV number, then opens the statement.
- Statement: shared snippet (end of admin.html and apply.html, source `/home/claude/scripts/store/invoice_ui.js`): `window._invHtml(order, store)` (white A4-like 760 px doc: store header from settings, INV no/date, ORD no, customer box, items table with struck original price, subtotal/discount/shipping/total, payment method + state, shipping box, policy summary, footer, stamp «تم التسليم» / «مرتجع» / «ملغي»), `window._invOpen(order, store)` (full-screen viewer `#inv-ov`, scaled to screen), `window._invSave('png'|'pdf')` (html2canvas scale 2 on an off-screen copy; PDF via jsPDF 2.5.1 from cdnjs, loaded lazily, A4 with page splitting). Nothing is stored — generated from the order on demand (no Spark storage).
- Admin: order cards show 📋 ORD / 🧾 INV chips, shipping line, «🧾 بيان السعر» button; search box `#st-q` (ORD / INV / short code / member ID / name / phone ≥4 digits) overrides the filter. Settings «🏪 بيانات المتجر على المستندات»: name, phone, address, CR, tax no, footer note, couriers (one per line) → `app_config/store` (rules r18: 'store' added to the public app_config read list).
- Member: order header shows ORD number, shipping line, «🧾 بيان السعر INV-… — عرض وحفظ» (store info via `_storeApi.store()`), search box by ORD/INV/code above the filters.
- Tests: test_store.js 28/28 PASS (adds ORD on confirm, INV + shipping on hand-over, invoice opened, member notified, couriers parsed, invalid courier phone rejected); member regression test OK (order payload now has partNo/oldPrice); invoice rendered and checked at 800 px and 390 px. html2canvas/jsPDF downloads could not be executed offline in the sandbox (CDN blocked) — same mechanism as the member card PNG which the owner already uses.
- Rules r18 must be published (members read app_config/store).

## r19 (2026-12-13): Store document cycle — stage 3 (return documents: RMA permit, inspection report, CN credit note; partial returns)
- Owner confirmed r18 (stages 1+2) works. Owner decisions for stage 3: (1) partial returns allowed; (2) a confirmed manufacturing defect refunds the shipping fee in full; (3) items rejected at inspection go back to the member at the member's cost, but the store must first contact the member and explain the reason. Claude also treats «غير مطابق للطلب» (store's mistake) like a defect (shipping refunded) — flag if the owner disagrees.
- Data on `store_orders`: `returnItems [{id, qty}]` (member, ≤10, partial; old orders without it = all items), `rma {no, at, note}` (RMA-YYYY-000001 on admin approval), `insp {at, items:[{id, cond, acc, note}], note, contactedAt}`, `cn {no, at, amount, items, ship, method, ref}` (CN-YYYY-000001), `returnBack {at}`, `retRestocked`. Serials via `_stSerial('RMA'|'CN')` → counters rma_YYYY / cn_YYYY.
- Shared logic (invoice_ui.js, both portals): `window._RET_COND` = ok (accept+restock), defect (accept, no restock), wrong (accept+restock), used / damaged / missing (reject). `_retLines(o)` (dedupes ids, ignores unknown, clamps qty), `_retCalc(o)`: before inspection = expected (items value + shipFee if reason defect/wrong_item); after inspection = accepted qty × price + shipFee only if an accepted line is defect/wrong. `_retDocHtml(o, st, kind)` kinds rma / insp / cn; `_invOpen(o, st, kind)` (default 'inv'); file name = doc number (insp → RMA-…-INSP). Stamps for return docs use `.inv-stamp.rd` (top, between header columns).
- Admin flow: return_requested → «✅ قبول» (prompt note, RMA issued, refundAmount = expected, opens permit) → return_approved → «📦 استلمت المنتج» → return_received → «🔍 تقرير المعاينة» modal `#st-insp-modal` (`_stInspOpen/_stInspCond/_stInspRead/_stInspCalc/_stInspSave`: per-line condition + accepted qty + note, live totals; saving notifies the member and opens the report; editable until closed) → if rejected qty: «💬 إبلاغ العضو بسبب الرفض» (`_stInspWa`, WhatsApp prefilled with reasons) + «✔️ تم التواصل» (`_stInspContacted` → insp.contactedAt) are REQUIRED before closing → accepted > 0: «💸 رد X + إشعار دائن» modal `#st-cn-modal` (`_stCnOpen/_stCnSave`: method instapay/vodafone/bank/cash, reference required unless cash; status returned, refunded, CN, restock ok/wrong lines once) · accepted = 0: «📦 إغلاق — إعادة المنتج للعضو على حسابه» (`_stReturnBack` → return_rejected + returnBack). Old `_stReturnDone/_stReturnFail` removed. Cards show RMA/CN chips, returned items (partial flag), inspection summary, doc buttons; search includes RMA/CN. `_stDoc(id, kind)`.
- Member: return sheet lists items with checkbox + qty select, live expected amount (`_mstRetSel`, `_mstRetCalc`), must pick ≥1; API `requestReturn(id, reason, note, items)`. Order card buttons for the RMA permit / inspection report / CN (`_mstDoc`), hints for approval (write RMA on parcel), inspection result, CN number; search includes RMA/CN.
- Rules r19: member return_requested branch now allows `returnItems` (optional, list 1..10). Everything else admin-side. terms.html §5 updated (partial returns, permit + inspection, rejected items returned at member cost after contact, CN) — termsV not bumped (clarification only).
- Tests: test_store.js 42/42 PASS (RMA serial, full accept + CN + restock once, partial + dup/unknown ids, full rejection + WhatsApp + contact + close, mixed accept with defect not restocked, transfer refund requires reference, docs render); browser: three documents rendered at 760 px, member return sheet (partial, amounts 900 defect / 850 not_needed), admin inspection + CN modals at 390 px, no page errors. Older suites still pass.
- Next: stage 4 (stock ledger `store_stock_moves`, low-stock threshold, picking list «أمر تجهيز», sales reports) after the owner tests r19.

### r19.1 (2026-12-13) — owner test of r19: partial returns must NOT refund shipping
- Owner tested r19 (all steps work; screens: partial return of 1 of 2 items with «عيب» showed 125 + shipping 75 = 200). Decision: «في حالة الإرجاع الجزئي لا يتم رد مبلغ الشحن».
- `_retCalc` now refunds shipFee only when the WHOLE order comes back: before inspection = every order item requested with full qty AND reason defect/wrong_item; after inspection = every order item accepted with acc == ordered AND at least one accepted line defect/wrong. A full request that is partly rejected counts as partial (no shipping). New fields `partial`, `shipWhy` ('partial' | 'nodefect' | ''), helper `window._retShipNote(c)`; texts in the member return sheet, member hints, admin approval prompt, inspection modal, RMA/inspection docs, CN note and terms §5 explain «لا تُرد في الإرجاع الجزئي».
- An already-issued CN document now shows its stored `cn.items` / `cn.ship` / `cn.amount` (so the owner's test CN issued under r19 keeps its numbers).
- No rules change (rules r19 stay). Tests: test_store.js 46/46 PASS (partial defect → no shipping, mixed partial → 970, full-order defect → 1870, full request partly rejected → no shipping, full not_needed → no shipping).

## r20 (2026-12-13): Store document cycle — stage 4 (stock ledger, low-stock alerts, picking list, sales reports)
- Owner had not tested r19.1 yet but said «أكمل العمل» → built stage 4 without waiting (each stage still needs his test).
- Stock ledger `store_stock_moves/{auto}` `{item, name, delta(int), after(int ≥0), kind, ref, by: admin|staff, at}`; kinds opening (new product), adjust (manual edit/stock count), sale (confirm), cancel, refused, return (CN restock, ref = CN no). Written by `_stMove()` from `_stStock(o, sign, kind)` (now logs every change + low alert), CN restock and `_stSaveItem` (opening / diff). Append-only (rules: create admin/staff with strict shape, no update, delete admin). Viewer: product editor «📜 حركة المخزون» → `#st-ledger-modal`, `_stLedger(id)` uses `window._fsQuery('store_stock_moves', [['item', id]], 200)` (equality only, no composite index) and sorts in the browser.
- Low stock: product fields `minStock` (null = default) and `loc` (storage place); store default `app_config/store.lowStock` (settings field «حد التنبيه الافتراضي», fallback 2); `_stMin(it)`, `_stStockState(it)` ok|low|out. Crossing the threshold on a decrement creates an admin notification type `store_stock` (once per crossing) → notifNavigate opens store → items filtered «low». Items tab: filter chips الكل / ⚠️ منخفض / ⛔ نفد + «🧾 جرد المخزون» (`_stPrintStock` → doc kind 'stock': count sheet by location with system qty, threshold, blank actual/difference columns). 4th store KPI «مخزون منخفض / نافد» (admin), KPIs 2×2 (`#st-kpis.st-k4`).
- Picking list «أمر تجهيز» (internal, not for the customer): «📋 أمر تجهيز» on each confirmed order and «📋 أمر تجهيز مجمّع» bar (`#st-pickbar`) for all confirmed orders → `_stPick(id|'')` → doc kind 'pick' (`window._pickHtml`): items aggregated and sorted by storage place, qty, order refs, check boxes; single = customer box + COD amount to collect + packing checklist; combined = orders table; signature lines. File name PICK-ORD… / PICK-YYYYMMDD-n.
- Reports tab «📊 التقارير» (`#st-pane-reports`): period this month / last month / last 30 days / this year / all / custom; computed in the browser from the loaded orders (`_stRepCompute`, no extra Firestore reads): sales recognised by deliveredAt (fallback updatedAt for delivered), refunds by cn.at; KPIs net, delivered count, average, gross, discounts, shipping, refunds, return rate, period new/cancelled/refused; products (sold, returned, net revenue), payment methods, governorates, stock value at selling price + low list. «📄 التقرير — PDF / صورة» (doc kind 'report', `window._repHtml`) and «⬇️ تصدير Excel (CSV)» (UTF-8 BOM; sale rows + negative refund rows).
- invoice_ui.js `_invOpen` kinds now: inv | rma | insp | cn | pick | report | stock. Local dates via toLocaleDateString('en-CA').
- Rules r20: `match /store_stock_moves`. Factory reset + backup include store_stock_moves.
- Tests: test_store.js 66/66 PASS (ledger moves for sale/cancel/refused/return/opening/adjust and rules shape, low alert once, threshold precedence, ledger viewer, single + combined picking, report totals/products/returns/CSV rows, docs render). Browser: orders with pick bar, items filters/badges, reports tab, picking doc and report doc rendered; no page errors; member return regression OK.
- Remaining roadmap: Phase 3 (Proton-only car market, negotiation option A) only on the owner's go-ahead + Spark screenshot first.

### r20.1 (2026-12-13) — accounting audit of the sales report (owner: refunded shipping counted as profit, not-completed sales / stock looked like sales)
- Rebuilt `_stRepCompute` (admin.js) with explicit rules: sales = only orders actually delivered (deliveredAt; fallback updatedAt for delivered/return statuses) in the period; revenue = item values after discount ONLY; shipping is a pass-through for the courier — shown separately (collected − refunded = net) and never in sales/profit; sales returns deducted at item value (`cn.items`) on the CN date, refunded shipping deducted from shipping (`cn.ship`); legacy pre-r19 returns (status returned + refunded, no CN) split refundAmount into items (≤ order items) + shipping on updatedAt.
- Gross profit: new admin-only `store_item_costs/{itemId} {cost, updatedAt}` (members can read store_items, so cost is NOT stored there); editor field «سعر التكلفة / الشراء», items list shows cost + margin, delete removes the cost doc. COGS = cost × sold − cost × accepted returns + defect loss (accepted but not restocked); gross = net sales − COGS; margin %; products without cost flagged («الربح غير مكتمل»). Uses the CURRENT cost (no per-sale snapshot — orders are readable by members).
- Report sections (screen + PDF doc + CSV): sales (list − discount = after discount − returns = net), gross profit, shipping (not revenue), cash (collected items+shipping − refunded = net cash), indicators (avg order w/o shipping, returns % of sales by value, period new/cancelled/refused), products (sold, returned, net sales, cost, profit), payment methods / governorates (sales w/o shipping), «لا تُحتسب مبيعات» (in-progress orders, returns without CN, transfers to refund) and «المخزون الحالي (أصول — ليس مبيعات)» (units, value at cost, value at selling price). Built-in reconciliation `k.checks` (5 equations) shown as «✅ تدقيق الحسابات». CSV columns: list, discount, net items, shipping (not revenue), cash, cost, gross profit + a totals row; rows reconcile to the totals.
- Store KPI «صافي مبيعات الشهر» = this month's net sales (items, after returns) instead of delivered finalTotal incl. shipping; tap opens the reports tab.
- Negative amounts formatted «− ١٬٢٣٤ ج.م» (`_stMoney`, invoice `money`).
- Rules r20.1: `match /store_item_costs/{id} { allow read, write: if isAdmin(); }`. Factory reset (unless «keep store products») and backup include store_item_costs.
- Tests: test_store.js 77/77 PASS incl. a hand-computed scenario (4 delivered of 8 orders; list 3335 − disc 300 = 3035; returns 240 → net 2795; shipping 120 − 30 = 90; cash 3155 − 270 = 2885; COGS 2010 − 140 + 70 = 1940; gross 855 = 30.6%; product with defective return profit −20; CSV columns reconcile; legacy return). Report screen + PDF rendered, no errors.

### r20.2 (2026-12-13) — sessions lost when switching to another app
- Owner: switching to another app logs out admin, members and vendors. Cause: Android unloads/reloads the PWA in the background; the member session lived only in memory, admin/vendor in sessionStorage (lost when the app process restarts), and the shell always reopened on the home screen.
- Fix: a `window._PS(prefix, idleMs)` helper at the top of admin/apply/vendor `<head>` stores only the session pointer in localStorage (`pe_admin:*`, `pe_member:pid`, `pe_vendor:*`) plus `<prefix>_last` = last activity, touched (throttled 15 s) on pointerdown/keydown/touchstart/scroll/click while a session exists; `get()` clears everything once 15 min idle has passed (same as the in-page auto-logout). Instances: `window._APS` (admin_logged_in, admin_rt), `window._VPS` (vendor_logged_in), `window._MPS` (member pid). Logout clears them. No passwords stored; Firestore rules still gate every read (member restore reuses `_bioApplyCompleteLogin(pid)`, which requires the bound `sessions/{uid}_m` doc; anonymous auth uid persists in IndexedDB).
- Shell (index.html): `_showShellFor` saves `pe_shell_last` (apply/vendor/admin), `goHome` clears it, `adminLoggedOut` clears `pe_admin_last`; on load (no hash/query) it reopens the last portal when its `<prefix>_last` is < 15 min old (sets `_adminSessionActive` for admin).
- Browser test (localhost): alive session → portal reopens; expired (>15 min) → home + cleared; goHome clears; activity inside the portal refreshes the timestamp. Not testable here: the real Firebase restore (CDN blocked) — owner to confirm on the phone. No rules change.

### r20.3 (2026-12-13) — owner: sessions still lost after r20.2 (reported 5 min after the r20.2 push — possibly before GitHub Pages deployed; unverified)
- The `_PS` shim was inserted right after `<head>`, before `<meta charset>` (pushed the charset past the 1024-byte prescan) → moved after `<meta charset="UTF-8">` in admin/apply/vendor.
- Restore diagnostics (toast) so the owner can report the cause: member «رمز UID» (anonymous Firebase uid changed after reload → session doc for the new uid doesn't exist), «SES» (session doc missing/mismatch), «NET» (network, session kept); member login now also stores `pe_member:uid`; vendor «DOC/ST/SES/NET»; admin «SEC».
- If the code is UID: the anonymous auth identity is not persisting inside the blob iframes on that phone → next step would be re-binding the session for the new uid (needs a design that does not store the password hash long-term).

### r20.4 (2026-12-13) — owner: «لم يظهر أي رموز» — he lands on the HOME screen (portal not reopened), no code shown
- Suspected: stale index.html (GitHub Pages sends max-age=600 and the SW's network-first fetch used the HTTP cache) and/or the restore condition not met. Changes:
  - firebase-messaging-sw.js: navigation requests fetched with `{cache:'no-cache'}` (revalidate → every deploy reaches the phone immediately); CACHE_NAME → proton-egypt-shell-v2. (Note: `new Request(navigateReq, init)` throws — use `fetch(url, init)`.)
  - Home footer shows the build `<span id="app-ver">r20.4</span>` (bump it every release) so the owner can confirm the live version without admin.
  - Home diagnostic `#sess-diag` (20 s): when the last open portal was not restored → «مرّت X دقيقة بلا نشاط» or «رمز NOSAVE» (portal never saved its timestamp → storage in the blob iframe not shared/persisted), «رمز LS» (localStorage error).

### r20.5 (2026-12-13) — owner test of r20.4: member & vendor sessions now survive (login screen shows briefly, then auto-login after a few seconds); admin does NOT keep its session
- Cause (admin, most likely): after Android reloads the shell, `window._adminSessionActive` (memory) is false, so tapping the logo asks for the 5-tap + password flow even though the admin session is still saved. Fix: `onLogoTap` treats a saved admin session (`pe_admin:admin_logged_in` + `pe_admin_last` < 15 min) as active → one tap reopens admin, and the admin page restores itself.
- Admin restore rewritten: `_adminRestoreSecure()` and `_loadAdminAccounts()` run in parallel (max 8 s) instead of sequentially (up to 14 s); explicit failure codes DATA / 8H / ROLE / SEC / ERR shown on screen.
- `window._PSOverlay.show(text)/done(errText)` (in the `_PS` head shim): full-screen «⏳ جارٍ استعادة جلستك…» shown immediately when a live saved session exists (member/vendor/admin) so the login form no longer flashes; on failure it shows the code for 3.5 s; safety auto-hide 25 s.
- Home footer version r20.5.

## r21 (2026-12-13): Phase 3 — Proton car market, stage 3A (ads: post, review, browse) — built HIDDEN behind `features.market`
- Owner sent the Firebase screenshot «Spark — No-cost ($0/month)» (23:36) = precondition for Phase 3. Design = approved roadmap (Phase 3 section above). Stage 3A built; stage 3B = amount-only negotiation (3 attempts, accept / «غير مناسب» / close, contact exchange visible only to the other party, multiple buyers + «قيد البيع», min 50% offer, max 5 negotiations/day) + mutual rating; then paid extra/featured ads.
- NOT pushed to GitHub: the push of r21 was blocked by an automatic safety check in the session (deploying a new phase to the live site). Files were sent to the owner instead; the owner decides whether to upload/ask for the push.
- Data (4 docs per ad, id `{memberDocId}_{slot}` — slot 1..adSlots+adExtra caps CONCURRENT ads, enforced by rules `adSlotOk(id)`): `market_ads` public card {mdoc, seller first name, model, year, gov, price int, thumb ≤80 KB, status pending|active|hidden|sold|rejected, featured, adminHidden, rejectReason, createdAt, updatedAt, approvedAt, expiresAt}; `market_details` (members only); `market_photos` {photos[1..5] ≤170 KB each} (members only); `market_private` {licence photo, chassis 4–6} (admin/staff only); `app_config/market` {adSlots 2, adDays 30}; `members.adExtra` (admin, after paid extra-ad fee).
- Member rules: create batch needs isMember + mSubOk + marketOn + free slot + strict shape; member may change price, active→sold/hidden, hidden→active (not adminHidden/expired), renewal → pending (≤3 days before expiry or after); delete own. Reports targetKind 'ad'.
- Member UI (apply: m_ui.js + `window._mktApi`): public button «🚗 سوق سيارات بروتون» (cards only + login/apply prompt); dashboard tab «🚗 السوق» (browse/filters/featured first, detail sheet with gallery/specs/warning/report, negotiation disabled «يُتاح في المرحلة القادمة»), «📋 إعلاناتي» (slots, statuses, actions), post form (1–5 photos, licence + chassis for admin, pledge). `_mdashFix()` sizes the settings tab.
- Admin page «🚗 السوق» (a_market.js): KPIs, review / all / settings; review modal (photos, specs, private licence + chassis, member info) → approve (expiresAt = now + adDays, notify) / reject (reason, notify); hide/unhide (adminHidden), extend, ⭐ feature, ➕ extra ad, delete. notifNavigate 'market_ad'. Reports modal handles ad reports (open / hide → 'hide_ad' / close). Factory reset + backup include market collections.
- Rules r21 (585 lines): marketOn(), adPriceOk(), adSlotOk(); market_* matches; reports 'ad'; app_config read list + 'market'. Home version r21.
- Tests: browser tests with mocked APIs (public cards, locked public detail, member tab, slot cap, form validation, admin review + approve → notify); no page errors; store tests 77/77. Rules NOT emulator-tested.

### r21.1 (2026-12-14) — owner: selected photos do not appear in the car-ad form
- Cause: m_ui.js (classic script) called `compressImage`, which in apply.html is defined INSIDE the `<script type="module">` → not global → ReferenceError swallowed by try/catch → no photo added. Fix: local `loadImg/shrink/fit` in m_ui.js (canvas, white background, JPEG quality 0.72→0.50, widths 1000→560 for photos ≤170 KB, 1100→700 for the licence ≤300 KB, thumb 360→240 ≤60 KB) + a toast when a picture can't be read. Lesson: anything in apply's module is not reachable from classic scripts unless exported on `window`.
- Browser test with real 3000×2000 JPG/PNG files: 2 photos shown, licence shown, ad posted (thumb ~1.7 KB for a flat test image). Home version r21.1.

### r21.2 (2026-12-14) — owner: photos OK now, but posting fails «⛔ لا يمكن النشر…» (permission denied) on the test member
- Most likely cause: `adSlotOk` did `get(app_config/market).data` — that doc does not exist until the admin presses «حفظ إعدادات السوق» (the owner enabled the market elsewhere) → rule error → deny. Secondary risk: member doc IDs with '_' or '-' broke `id.split('_')[0]` / the `^[A-Za-z0-9]+_` regex.
- Rules r21.2: `mktCfg()` (exists ? data : {}), `adSlotNo(id)` (last '_' part), `adOwnId(id)` (id == docId + '_' + slot, slot 1–9) used for market_ads create and details/photos/private read/create/delete; ad report targetId `^[A-Za-z0-9_-]{6,60}_[1-9]$`. 596 lines.
- Admin market page auto-creates `app_config/market {adSlots:2, adDays:30}` when missing (admin). Member form error now shows a code: «PERM-n» (n = slot), «SIZE», or the raw error text.

### r21.3 (2026-12-14) — owner: member B (PEG-121824) saw member A's (PEG-00001) ad under «إعلاناتي» after switching accounts on the same phone
- Cause: stale UI state, not data access. The market/store IIFE state (M.mine, rendered #mkt-root, store S.cart/S.orders) and the active dashboard section survived logout → login in the same page; the market section stayed visible with A's last render (openMemberDashboard did not reset the active tab). Firestore rules still block B from changing A's ad (update/delete require mdoc == B's session docId).
- Fix: `window._mktReset()` (market) and `window._mstReset()` (store: cart emptied incl. localStorage, orders cleared) called in `doMemberLogout`, and in `openMemberDashboard` whenever the member differs from `window._mdashOwner` (also switches to «العروض»). Store source file re-synced from the embedded block (it carries the `_mdashFix` call).
- Test: reset clears the market DOM; member B then loads with 0 own ads and the browse view. Home version r21.3.

### r21.4 (2026-12-14) — admin header redesign (owner: «الجزء العلوي عشوائي وضعيف»)
- `<nav class="adm-nav">` now = `.adm-top` bar (logo + title on one line | role chip `#user-info` + 🔔 + ⚙️ as 40 px square buttons) and a `.nav-center` GRID of uniform tiles: 12 cols ≥1100 px, 6 cols ≥700 px, 4 cols on phones (3 rows). Each `.nav-tab` = `.nt-ic` emoji + `.nt-tx` label (+ red `.notif-badge` in the corner), `data-page="<page>"`; active tile gold. Order: لوحة التحكم, الأعضاء, التجار, العروض, الاشتراكات, المتجر, السوق, التقييمات*, الإحصائيات*, السجل, البطاقة, تسجيل (*admin-only). Vendors label shortened to «التجار». data-t kept for dashboard/members/card/register (labels only, icons separate). Nav is no longer sticky (tile grid is tall).
- Fixed index-based activations (`.nav-tab')[n]`) → `.nav-tab[data-page="…"]` (the old [2] for card-preview pointed at the vendors tab).
- Negotiation button is intentionally disabled until stage 3B. Home version r21.4.

### r22 (2026-12-14) — Market stage 3B: price negotiation (owner: «أكمل ما تبقي»)
- **Rules (build r22)** — firestore.rules == FIRESTORE_RULES_TEMPLATE in admin.html. New helpers dayNo(), adDoc(), negOfferOk(adId,amt) (int, ≥ ceil(price/2), ≤ price, ad active & not expired), dailyBumped(), phoneOk() (^01[0-9]{9}$), rateOk() (1–5), negAfter(nid), trustOk(md).
  - `market_negs/{adId}__{buyerDoc}` keys [adId,buyerDoc,sellerDoc,buyerName,adTitle,askPrice,amt,n,hist,st,createdAt,updatedAt] (+ buyerPhone, sellerPhone, rateByBuyer, rateBySeller). st: pending → unsuitable (n<3) | ended (n≥3) | closed | accepted (same batch sets ad reserved + reservedNeg==nid); unsuitable → pending (buyer re-offer, n+1, hist concat, max 3) | closed; pending → cancelled (buyer); accepted → released (seller, same batch ad active, reservedNeg ''). Phones only after accepted, each side writes own; rating once each, only when both phones exist.
  - `market_daily/{mdoc}` {d: dayNo, c ≤ 5} — max 5 NEW negotiations/day/member (bumped in the create batch).
  - `market_trust/{mdoc}` {sum, n, lastNeg} — readable by signedIn; written in the rate batch (lastNeg prevents double counting).
  - market_ads public read + details/photos read = status in ['active','reserved']; sold allowed from reserved.
- **m_api.js**: list() includes reserved; new dayNo, negsBuy, negsSell, trust, daily, offer, setNeg, accept, release, phone, rate, listen(cb) (2 onSnapshot queries → cb('buy'|'sell', list)).
- **m_ui.js**: 3rd segment «💬 تفاوضاتي»; ad detail → negBox (offer form / status + history / cancel / closed msg / «تم الاتفاق مع مشترٍ آخر» when reserved) + seller trust stars; «إعلاناتي» → «💬 عروض الشراء (n · x جديد)» sheet `_mktOffers(adId)` with موافقة / غير مناسب (3rd attempt → ended) / إغلاق التفاوض, release «🔓 إعادة فتح», «تم البيع» from reserved; contactBlock (own phone input, other side's tel + wa.me link, 1–5 rating, safety warning). Live listener `_mktListen()` started in `_mktInitTab` when a member session exists; toasts on change; red `.mkt-bdg` on the dashboard market tab. `_mktReset` stops the listener and clears negB/negS/trust.
- **Admin**: `_MK_ST.reserved`, filter «قيد البيع» + KPI, review modal shows the negotiation log (`_fsQuery('market_negs',[['adId',id]],50)` — offers, status, ratings, phones). Factory reset + backup include market_negs / market_daily / market_trust.
- Tests: /tmp/vt/neg.py (full buyer↔seller flow with mocked API, 0 page errors), mka.py, test_store 77/77, check.py 0. Rules NOT emulator-tested — owner must publish the r22 rules before testing.
- Next: paid extra/featured ads flow (structure exists: members.adExtra, featured).

### r22.1 (2026-12-14) — «تم البيع» now reaches the negotiation (owner: some places still showed «تم الاتفاق»)
- Cause: marking the ad sold changed only `market_ads.status`; the winning `market_negs` doc stayed `accepted`, so the buyer's «تفاوضاتي» and the seller's offers sheet still said «تم الاتفاق».
- New neg state **`sold`**. `_mktApi.sold(ad, negs)` = batch (ad → sold + reservedNeg neg → sold), then `tidy(adId, negs)`: accepted → sold, pending/unsuitable → closed (best-effort, one by one). `_mktSt(id,'sold')` uses it.
- Self-repair: `reloadNegs()` runs `tidy` for every seller ad already `sold`, which fixes negotiations sold before r22.1 the next time the seller opens the market.
- Rules (build r22.1): seller may set neg accepted → sold only when getAfter(ad).status == 'sold'; phones and ratings allowed in st ['accepted','sold'].
- UI: NST.sold «🤝 تم البيع», buyer sees «🤝 تم البيع لك بمبلغ…» + contact/rating block, badge counts sold; admin log label sold. Test /tmp/vt/neg2.py.

### r22.2 (2026-12-14) — buyer still saw «تم الاتفاق» + slow session restore
- Buyer side: r22.1 fixed the neg only when the SELLER opened the market (tidy). Now the buyer derives it too: `fixBuy(list)` reads `market_ads/{adId}` (`_mktApi.adState`) for every `accepted` neg whose ad is not in the live list; `sold` → shows «🤝 تم البيع» (local only, the doc is fixed later by the seller's tidy). Used in reloadNegs and the live listener ('buy').
- Rules (build r22.2): market_ads read adds `isMember() && status == 'sold' && exists(market_negs/{id}__{myDoc})` (only a buyer who negotiated can read a sold ad).
- Member restore speed: `_bioApplyCompleteLogin` ran 5 serial Firestore reads (probe V2 = session, session again, probe V3, session again, member). Now `_rulesV2()` keeps its snapshot in `window._mSessSnap`, both probes run in parallel and the snapshot is reused (re-read only if pid mismatch) → 2 round trips (parallel probes, then member doc). The overlay still hides when the dashboard opens; 25 s safety timeout unchanged.

### r23 (2026-12-14) — Paid packages: extra ad + featured ad (week / 15 days / month)
- Owner decisions: featured ad is PAID and NOT counted in the member's available ads; feature length 7 / 15 / 30 days by price plan. Prices are admin-set (0 = package hidden). Payment = manual InstaPay / Vodafone Cash receipt reviewed by admin (Spark-only, no payment gateway).
- `app_config/market` now {adSlots, adDays, pExtra, pF7, pF15, pF30, payInfo}. `_mkSaveSettings` writes all of them (it overwrites the doc).
- Collections: `market_pay/{auto}` {mdoc, pid, name, item: extra|f7|f15|f30, amount, method: instapay|vodafone, ref, status, createdAt} (+ admin: reason, reviewer, reviewedAt) · `market_pay_img/{same id}` {image}. Kept separate from payment_proofs (subscriptions) on purpose.
- Members: `adExtra` (+1 on approved «extra», max 7) · `featQ` = list of paid feature-days not used yet (approved f7/f15/f30 append 7/15/30).
- Featured ad lives in its own slot `{mdoc}_9`. Regular slots are 1..min(8, adSlots+adExtra). Rules adSlotOk: slot ≤ 8 and within the limit, OR slot '9' when members.featQ.size() > 0. The member UI only lets slot 9 be posted when slot 9 is free (missing or finished); a finished/sold old slot-9 ad is deleted first.
- Admin approving `_9`: consumes featQ[0] → featured true, featUntil = now + d, featDays d, expiresAt = now + max(adDays, d), members.featQ = rest. No credit → approved as a normal ad. `isFeat(a)` = featured && (!featUntil || featUntil > now), used for sorting and the badge (manual «⭐ تمييز» without featUntil still works).
- Rules (build r23): mktPrice(item) maps to the config price; market_pay create requires amount == configured price, isMember + mSubOk + marketOn; market_pay_img create via getAfter (same batch, own mdoc, status pending); update/delete admin only.
- Member UI: «إعلاناتي» → credit box «⭐ لديك رصيد…» + «انشر إعلانك المميز الآن», packages grid «💎 الباقات المدفوعة», buy sheet (`_mktBuy`, `_mktPickPay`, `_mktPaySend`), last 4 requests with status; one pending request at a time. `_mktApi.me()` refreshes adExtra/featQ from members on each load.
- Admin: new tab «💎 الباقات» (`_mkRenderPays`, `_mkPayImg` reuses #pp-img-modal, `_mkPayOk`, `_mkPayNo`, notifications type market_pay), settings price inputs + payInfo, nav market badge = pending ads + pending payments. Backup/reset include market_pay (+ market_pay_img in reset).
- Tests: /tmp/vt/pk.py (member), /tmp/vt/mka2.py (admin), 0 page errors; store 77/77; check.py 0.

### r24 (2026-12-14) — Final review: sessions, notifications, speed, hidden bugs (owner: «مراجعة نهائية»)
- **Sessions**
  - Member: r22.2 path kept (2 round trips).
  - Vendor restore: was reading the WHOLE vendors collection; now `getDoc(vendors/docId)` in parallel with `_vendorSessionMatches(docId, true)`. The probe snapshot (`window._vSessSnap`) is reused ONLY when `fromRestore` (in a normal login it may hold an old proof). Vendor biometric login + reset request now query `where('id','==',vid)` instead of reading all vendors.
  - Admin: restore already parallel (r20.5).
- **Admin speed**: `loadAll` no longer downloads every `member_private` licence image (up to ~900 KB each). `window._lazyLic(m, redo)` fetches one member's licence when viewRequest / viewMemberDetails / setCardData opens it, then re-renders.
- **Member speed**: `submitOfferRequest` read ALL offers twice to find one → single `getDoc(offers/id)` + double-submit guard (`window._reqSending`). The dashboard offers list queries `status == 'active'` only.
- **Notifications**
  - Market negotiation events now create saved notifications with target `'d:' + docId` (the other party's pid is not readable). Wrappers live at the end of m_api.js: offer / re-offer → seller · unsuitable / ended / closed → buyer · cancelled → seller · accept / release → buyer · phone / rate → the other side · sold → winner · tidy-closed → other buyers (only when the update succeeds, so no duplicates).
  - Member: second listener `window._mNegListen(found)` on `target == 'd:'+docId` (started next to the pid listener, stopped on logout as `_mNegUnsub`). Rules: notifications read adds `isMember() && target == 'd:' + mSess().docId`.
  - `_markSectionDot`: types `market*` → red dot `.mkt-ndot` on the market tab, cleared by `_mktLoad`.
  - Member cancelling a merchant request now notifies the merchant (type `offer_request_cancel`).
  - Admin-created notifications now use a real timestamp (`new Date()`) instead of an ISO string, because the vendor list orders by createdAt and showed no time for string dates.
- **Audit**: /home/claude/scripts/audit/refs.py (inline handlers + getElementById ids) is clean. The 2 apply hits (ratings-*-box) are legacy and guarded. Tests: neg3, pk, mka2, notif_test.js (notification targets), store 77/77, check.py 0.
- Rules stamp build r24.

### r25 (2026-12-14) — Weekly automatic market cleanup (owner request; Spark only, no paid plan)
- No Cloud Functions → `window._mkSweep(manual)` runs from the ADMIN panel. It auto-starts 6 s after `loadAll` (admin role, once per page load: `_mkSweepTried`). It does nothing if `app_config/market.lastSweep` is less than 7 days old. Button «🧹 تنظيف الآن» = `_mkSweepNow()` (manual, ignores the week).
- `_mkEndAt(a)`: sold / rejected → updatedAt · active / hidden with expiresAt ≤ now → expiresAt · pending / reserved → 0 (never touched).
- After end + delDays (default 7, setting `mk-delDays` 3–30): delete market_details / photos / private, the ad's market_negs and the ad. market_trust (ratings) is kept.
- Before that (once, flag `delWarn`): notification to the seller (pid) and to every non-cancelled buyer ('d:'+buyerDoc) with the deletion date. `_mkApprove` resets `delWarn: false` (a renewed ad can be warned again).
- market_pay_img of reviewed requests older than 30 days are deleted (`imgDel: true`; the record stays).
- Config keeps `lastSweep` and `lastSweepDel`. `_mkSaveSettings` now writes delDays and carries lastSweep over (it uses _fsSet, which overwrites the doc).
- Member UI: `delNote(a)` on ended cards in «إعلاناتي», a note in the slots box, and a note at the top of «تفاوضاتي».
- No rules change (admin already may delete / patch these). Test: /tmp/vt/sweep_test.js.

### r25.1 (2026-12-14) — Factory reset audit (owner plans to reset before launch)
- `openFactoryReset` → admin + secure login only. Phrase `Reset Proton Egypt@2026` → 10 s countdown (cancel) → `executeFactoryReset`.
- It deletes every app collection (all collections used in the code are covered, checked by script). It keeps admins, staff, app_config, settings, plus the store catalog (store_items / images / costs) only if «الإبقاء على منتجات المتجر» is ticked. It switches off features (subscriptions / store / market) and logs the reset. `_fsGetCollection` pages through everything (pageSize 300 + nextPageToken).
- **Bug fixed**: the admin could not LIST `market_daily` (rule was member-only) → the reset would end «اكتمل جزئياً». Rules build r25: market_daily read = `isAdmin() || (isMember() && md == mSess().docId)`. Every other reset collection is readable and deletable by the admin (vendors / offers / ratings / market_trust via signedIn).
- Reset modal text now lists the car market.
- `doBackup` covers data collections but not images (store_item_images, market_photos, payment_proof_images, market_pay_img), by design for size.
- Firebase Authentication users (admin email login) are not touched.
- Test: /tmp/vt/reset_test.js (full / keep-store / no-read cases).

### r26 (2026-12-14) — Store «under preparation» mode + policy notice (owner: launch without the parts store for now)
- New switch `app_config/features.storeOpen` (missing = open, for backward compatibility). Store is LIVE only when `store == true && storeOpen != false`.
  - Admin: «🛒 المتجر ← الإعدادات» has a new switch `#st-open` (`_stSaveOpen`, confirm + log) with a status line `#st-open-state` (hidden / browse-only / working). Mirror `#ft-storeOpen` in «مفاتيح التشغيل».
  - EVERY features write is now a merge (`_fsPatch`): saveFeatures, `_stSaveToggle`, `_mkSaveSettings` (also in scripts/market/a_market.js), so no switch wipes another. Factory reset sets `storeOpen: false`.
- Member store (apply): `_mstInitTab` / `_mstLoad` read features → `S.open`. When closed: a professional banner `.mst-closed` «🛠️ المتجر قيد التجهيز» above the products (browse only); the cart sheet shows the notice instead of checkout (cart kept); `_mstSubmit` is guarded. Both write `localStorage pe_store_live` ('1' / '0').
- Policy page (terms.html §5): the old `.note` is replaced by a `.soon#store-soon` notice «المتجر قيد الإعداد حالياً…». A script hides it when live. It shows the cached `pe_store_live` instantly, then fetches `app_config/features` via public REST (API key, no auth) and updates the cache. Offline or unknown → the notice stays (safe default).
- Rules (build r26): `app_config` adds `allow get: if docId == 'features';` (booleans only, needed by the policy page for guests). New `storeOpenOk()` = features.storeOpen != false, required in store_orders create (`storeOn() && storeOpenOk()`), so closed means no orders server-side too.
- Marketing (no parts store for now):
  - Design canvas f20a9951… (https://claude.ai/artifact/WtXFonyGUhbAjQro6fapCd): Store artboard removed; the main post's store card is now «تذكير بمواعيد الصيانة»; Market at x=1160, Install at x=2320.
  - Guide doc 8bfdf6ee… (https://claude.ai/artifact/JHdr4Htn8ATDmdy5SDFwdU): store section, store tab row and store mentions removed.
  - Announcement post rewritten without the store (in chat).
- Tests: /tmp/vt/terms_t.py (5 states), store_closed.py, store3.py (regression), adm_open.py; store 77/77; check.py 0; refs audit clean.

### r26.1 (2026-12-14) — wording
- Owner: the store sells several kinds of Proton parts, not only original. Removed «الأصلية» from «متجر قطع الغيار الأصلية» (terms.html store notice + the apply «قيد التجهيز» banner). «بحالته الأصلية» (return condition) stays.

### Marketing assets (2026-12-14) — no app-code change
- Promo canvas (Design artifact WtXFonyGUhbAjQro6fapCd) now uses the official logo (asset extracted from index.html PAGES image, 1079×1079) on all 3 boards: Main / Market / Install. The store board was removed.
- UI screenshots are made offline with Playwright, using mocked data and the fallback font because Cairo is blocked offline. Scripts: /tmp/vt/shot_member.py and /tmp/vt/shot_vendor.py.
- The portals get their header logo only from the parent: index posts `SET_LOGO` → `#hero-logo`. Opened standalone, the logo shows as broken; this is expected and not a bug.

### r27 (2026-12-14) — دخول الزائر لسوق السيارات
- Switch `app_config/features.marketVisitors`, off by default. It is set in the admin market settings (`#mk-vis`) and saved with `_fsPatch`.
- **Visitor:** uses the existing public market mode in apply.html (`#mkt-pub-btn` → `_mktLoad(true)`); `M.vis = pub && marketVisitors && !member`.
  - Sees ad details and photos. No seller name and no seller rating are shown.
  - Has one button, «طلب تواصل مع البائع» (name + phone).
- **Data:**
  - `market_visitors/{uid}` {name, phone, d, c≤3/day, blocked (admin only)}.
  - `market_vlink/{sellerDoc}__{uid}` {uid, sellerDoc, name, phone, adId, adTitle, st: pending|approved|rejected}. Only one request per seller; a rejected visitor cannot ask that seller again.
- **After the seller approves:** the visitor can filter that seller's ads (`M.flt.seller`) and negotiate.
  - The negotiation uses `market_negs/{adId}__v_{uid}` with buyerDoc `'v_'+uid` and `vis:true`.
  - The daily limit is tracked in `market_daily/v_{uid}`.
  - There are no ratings either way: rules block rateByBuyer/rateBySeller when `vis`.
- **API:**
  - `_mktApi.bid()` returns member docId or 'v_'+uid. `vMe/vLinks/vRequest/vReqs/vDecide`.
  - `listen()` covers both sides: the visitor gets 'buy' + 'vl', the member gets 'buy' + 'sell' + 'vreq'.
  - `nt()` skips 'v_' targets, because visitors have no notifications. A visitor sees seller decisions live through a toast, or in «طلباتي وتفاوضاتي».
- **Seller:** «إعلاناتي ← 👥 طلبات تواصل الزوار» lets him approve, decline, or revoke approval. The badge count includes pending requests, and the seller gets a notification on 'd:'+sellerDoc.
- **Admin:** market tab «👥 الزوار» (`_mkRenderVis`) lists visitors with their requests, and `_mkVisBlock` blocks or unblocks a visitor.
  - The weekly sweep deletes pending/rejected vlinks older than 30 days.
  - Factory reset also clears market_vlink and market_visitors.
- **Rules:** helper functions visOn/isVis/vLinked/visNameOk; `dailyBumped(md)` now takes a parameter.
  - details/photos can be read by signedIn users when market and visitors are on.
  - The negs create/update buyer branch was generalized to cover visitors.
- terms.html §4 has a new visitor clause. Tests: /tmp/vt/vis.py, vis_seller.py, adm_vis.py. Rules are still not emulator-tested (no emulator offline).

### r27.1 (2026-12-14) — the seller's «تفاوضاتي» tab
- Owner report: the seller found «تفاوضاتي» empty after a visitor started negotiating. That tab showed only the member's own offers as a buyer; incoming offers were only under «إعلاناتي ← عروض الشراء».
- Fix: «تفاوضاتي» is now `allNegsHtml()`:
  - 📥 Incoming offers, grouped per ad. A row opens `_mktOffers`, is highlighted `.mkt-hot` when pending, and shows the «(زائر)» label for visitors.
  - The visitor-requests button.
  - 🛒 The member's own buyer offers.
- The seg count = buyer negs + seller negs, plus a red «n جديد» pill (`sellNew()`).
- `#mkt-pub-btn` is hidden while a member is logged in. `_mktReset` re-runs `_mktInitTab` after 400 ms.
- Push: on Spark there is no server push between users. Market notifications are stored and appear as an in-app banner (live when the app is open, or on the next login), plus a dot and badge on the market tab.

### r27.2 (2026-12-15) — deleting finished negotiations + live-only offer counts
- Final states (`FINAL`, rules `negFinal`): closed, ended, released, cancelled, sold. Live states: pending, unsuitable, accepted.
- The «عروض الشراء (n)» button on an ad counts live offers only, not hidden ones. If none are live, the button is not shown.
- «تفاوضاتي» has:
  - A select bar: «☑️ تحديد كل المنتهية» and «🗑️ حذف المحدد».
  - The seller's finished offers listed per negotiation in «📁 منتهية أو مغلقة», each with a checkbox.
  - The buyer's finished negotiations with a checkbox, sorted last. The visitor view has the same.
- `_mktApi.hideNeg(neg, role)` sets `hidS`/`hidB`. If the other side has already hidden it, the document is deleted for real. Rules allow the hide flag and the delete for finished states only.
- Rejected visitor requests can be hidden by the seller (`vlink.hidS`, `hideVReq`). This does not let the visitor ask again.
- Lifecycle fixes:
  - Deleting an ad first closes its pending/unsuitable offers, and the buyers are notified.
  - `reloadNegs` closes orphan pending offers whose ad was deleted.
  - When the ad is gone, the buyer can still cancel a pending offer from `_mktOpenNeg`.
- The badge ignores hidden items. Test: /tmp/vt/fin.py.

### r28 (2026-12-16) — maintenance calculator v3 + professional landing UI
- **Bug fixed:** the calculator stored everything in shared device localStorage (`calc_*`), so every member on the same phone saw the same car and data was lost across devices.
- **Now:**
  - Data lives in Firestore `member_maint/{memberDocId}` {model, trans, oilType, sparkType, odo, last{oil,air,spark,trans,belt}, hist[≤25 {t,o}], svc[≤35 {t,p,o}], updatedAt}.
  - Rules: only that member, plus admin.
  - Local cache key: `pe_maint_{docId}`.
  - Legacy `calc_*` data is only *suggested* in the form, never saved automatically, and is cleared after the first save.
- **Code:**
  - `window._maintApi` (module: get/save). Calculator IIFE in apply; source in /home/claude/scripts/maint/ (calc.js, calc.html, m_api.js).
  - Kept hooks: calcInitV2 (tab open, reloads per docId), calcCheckNotif, calcRun, calcSwitchView, calcUpdateTransmission. New: calcOdo, calcDone(part), calcEdit, `_calcReset` (called beside `_mktReset` on logout/account switch).
- **UI:**
  - Hero card: car, health ring %, odometer, status counts.
  - «تحديث العداد» box.
  - Tabs: الحالة / السجل / فحص دوري.
  - Each part shows a progress bar, a status chip and «✅ تم التغيير عند X كم».
- **Admin:** factory reset, backup list and member data deletion now include member_maint.
- **Landing UI (CSS only; logic untouched):** one shared style block, /home/claude/scripts/ui28.css, injected before </head> in apply, vendor and verify.
  - Compact hero with logo and a pill subtitle; apply gets `#hero-logo` through SET_LOGO.
  - Segmented tab bar, refined welcome card with an icon tile and `.ui-feats` chips.
  - `#mkt-pub-btn` becomes a card (pb-ic / pb-tx / pb-go), set in `_mktInitTab`.
  - Verify card uses mc-ico, mc-title, mc-desc and mc-hint.
- Tests: /tmp/vt/calc.py, ui28.py, pub.py.

### r29 (2026-12-16) — plate boxes, license picker, payment methods, pricing mode, couriers (no rules change)
- **Plate (apply):**
  - `window._plateInit(id)` turns `#reg-plate` and `#msettings-newplate` into hidden inputs plus a plate widget: 4 letter boxes on the right and 4 digit boxes on the left, with a blue مصر/EGYPT band.
  - Boxes are optional up to 4+4. Supports auto-advance, backspace-back and paste-parse.
  - Stored format is unchanged: «أ ب ج 1234» (Western digits). `_plateOk` requires at least 1 letter and 1 digit; `_plateClear`.
- **License picker:**
  - The file input no longer overlays the area; the old «حذف» button inside it had been opening the picker.
  - Hidden `#lic-file` and `#lic-cam` (capture) are opened by `_licPick(cam)`, with buttons «📷 تصوير الرخصة» / «🖼️ اختيار من المعرض».
  - Instant preview via objectURL, then canvas downscale to 1400 px JPEG 0.8, with `#lic-status` wait/ok/bad. Submit blocks while processing.
  - Accepts files up to 25 MB. Submit compresses to 1100 px (falls back to 800 if over 850 KB; it was 400 px before).
- **Payment methods:**
  - `plans.payMethods` = [{t: instapay|vodafone|etisalat|orange|we|bank|other, v, n}] (max 8). The `plans.payInfo` text is still derived for compatibility.
  - Admin widget `_pmRender/_pmAdd/_pmGet` (ids `pl-pm`, `mk-pm`). Legacy `payInfo` lines migrate to type 'other'.
  - Member and vendor show cards with per-number copy: `_pmCardsHtml`, `_planPriceHtml`, `_pmFillMethods` (plain script in apply; head script in vendor). Store awaiting_payment and market packages use the cards too.
  - The market select still uses instapay/vodafone only, because the rules restrict `market_pay.method`.
- **Pricing mode:**
  - `plans.{member,vendor}Mode` 'total'|'month' and `{k}Monthly`. `{k}Price` is ALWAYS stored as the total for `{k}Months`, so existing consumers are unchanged.
  - Admin toggle `_plSetMode` converts the value; summary via `_plCalc`/`_plPriceText`.
  - **Bug fixed:** `approvePaymentProof` used to grant the full plan months whatever was paid. It now suggests months = floor(paid / monthly) capped at plan months, in a prompt the admin can edit (1–36).
- **Couriers:** `#st-cour-in` + «➕ إضافة» (Enter also adds) + chips with ✕. Hidden `#st-si-couriers` keeps the newline storage. `_courRender`/`_courAdd`/`_courDel`; duplicates and a max of 15 are blocked.
- Tests: /tmp/vt/plate.py, adm29.py, paydisp.py.

### r30 (2026-12-16) — admin market settings redesign + mobile alignment
- Market settings (`#mk-pane-settings`) are rebuilt as grouped cards `.sg` (التشغيل / الإعلانات / الباقات المدفوعة / طرق الدفع / التنظيف التلقائي).
  - Each row `.srow` has the title and hint on the right and a compact `.sin` input with its unit on the left.
  - The checkboxes are now iOS-style switches `.sw`.
  - All ids are unchanged (mk-toggle, mk-vis, mk-slots, mk-days, mk-pExtra/F7/F15/F30, mk-pm, mk-delDays, mk-sweep-info), so `_mkSaveSettings` and the market loader are untouched.
- Global admin CSS: `.plc-row{align-items:end}` keeps paired inputs aligned when a label wraps to two lines; `.pl-pay` is at least 46 px high and 14.5 px text.
- The `.sg/.srow/.sin/.sw` pattern can be reused for other settings pages.

### r30.1 (2026-12-16) — portal logo shows instantly
- Cause: the apply and vendor hero logo got its `src` only from the parent's SET_LOGO postMessage after the iframe loaded, so it was hidden for a moment.
- Fix:
  - index stores its `.logo` data URL (~64 KB) in `localStorage.pe_logo` at boot; the store is shared with the blob portals.
  - apply and vendor run an inline script right after `<img id="hero-logo">` that sets `src` from `pe_logo` synchronously. SET_LOGO still updates it.
  - Empty `src` now uses `visibility:hidden` instead of `display:none`, so the layout no longer jumps.

### r30.2 (2026-12-16) — vendor offer items always visible + price required
- Owner report: «إضافة عرض» in the vendor portal showed no item row (name/price) until «إضافة صنف» was pressed, so a vendor could save an offer without a price.
- Fix (vendor.html):
  - `_ensureItemRow()` runs on DOMContentLoaded, on `openDashboard`, and in edit (also for an offer with no items), so one row is always visible.
  - Rows are numbered «الصنف 1…» (`_numberItemRows`). The button now reads «＋ إضافة صنف آخر».
  - `_removeItemRow` clears the last row instead of removing it.
- Validation `_collectOfferItems()` is used by both add and edit:
  - A fully empty row is ignored.
  - A name without a price → «اكتب السعر الأصلي للصنف …»; a price without a name → error.
  - At least one complete item is required. The cursor jumps to the missing field.

### r30.3 (2026-12-16) — feature toggles as glowing switches
- CSS only, in admin. Every `.ft-row` checkbox (features ft-*, st-toggle, st-open, st-ed-active) is now a pill switch.
  - Green glow = on, red glow = off; the knob is on the left in RTL.
  - The title gets a «نشط / غير نشط» badge via `b::after` plus `:has(input:checked)`, and the row border is tinted to match.
- No ids or handlers changed.

### r30.4 (2026-12-16) — factory reset / backup / restore audit
- **Factory reset:** verified against all 43 rule collections. It deletes everything except admins, staff, app_config and settings, and keeps store_items/images/costs only if «الإبقاء على منتجات المتجر» is ticked.
  - Market (all 11 market_*), visitors, vlinks and member_maint are included.
  - The modal text now lists the market photos, visitor requests and the maintenance calculator.
- **Backup v2:** `window._BK_COLS` lists 39 collections, every rule collection except admins, staff, sessions and fcm_tokens.
  - Images are included: store_item_images, market_photos, payment_proof_images, market_pay_img.
  - Format: { version: 2, date, counts, errors, data: { col: [{ _id, f }] } }.
- **Old bug:** `_fsParseDoc` lets a field named `docId` (payment_proofs.docId = account doc) overwrite the document id. v1 backups therefore restored payment proofs under the account id and dropped the account link. v2 keeps `_id` separate and is read with `_bkFetchAll`.
- **Restore:** admin only, confirm dialog, creates missing documents only, progress toast every 25 documents. Activity is logged and failures are counted separately. Still reads legacy v1 files.
- **Rules:** new `match /{coll}/{docId} { allow create: if isAdmin() && coll in [the backup collections] }`.
  - Before this, admin restore could not create docs in member_maint, market_*, store_orders, payment_proofs, reports, ban_appeals or counters (n≠1), and those failures were silently counted as «موجود مسبقاً».
- Test: /tmp/vt/bk.py (round-trip with a mock REST).

### r31 (2026-12-16) — unified image limits (protect Spark free quota)
Owner decision: all current data is TEST data, so new limits apply strictly (old oversized test images may fail rules on edit — acceptable).
- Input: original photos accepted up to **10MB** (anything bigger is rejected with «الصورة أكبر من 10MB»). Compression happens in-browser; only the compressed base64 is stored.
- Helper (quality steps 0.78→0.44, then smaller longest-side): apply `window._peFit(src, sides, maxChars)` + `window._peImgBig(file)` + `window.PE_IMG` (plain script before `</head>`); vendor `_vFit`; admin `_aFit` + `_IMG_MAX_IN`. Market IIFE keeps its own `fit()` (width-based) with new caps.
- Stored caps (base64 chars, code → rules):
  - car photo 120000 → rules 130000 each, max 5 (`carPhotosOk`/`carPhotoOk` in rules check every element); picker toasts if files >5 or >10MB are skipped.
  - market thumb 25000 → rules 30000 (market_ads.thumb, was 80000).
  - member licence 250000 (sides 1200…600) → member_private.licenseData < 260000 (was 900000). Admin manual registration licence also via `_aFit(…,250000)`.
  - market licence 250000 → market_private.licence < 260000 (was 400000).
  - receipts (member `_compressProof`, vendor, market pay) 200000 → payment_proof_images / market_pay_img image < 210000 (was 700000).
  - store product full 150000 → store_item_images.image < 160000 (admin create/update); thumb 30000 → store_items `storeThumbOk()` < 35000.
- Market fragment `/home/claude/scripts/market/m_ui.js` synced. Tests: /tmp/vt/img.py (4000×3000 noisy image → all caps met). mk2.py mock now includes `trust`.
- Estimate: 1000 members' licences ≈ 250MB; 500 active ads (5 photos + thumb) ≈ 300MB → under the 1 GiB Spark storage.

### r32 (2026-12-16) — admin panel split out of index.html
- `PAGES.admin` is now `""`. Index loads `admin.html?v=<ver>` on demand via `_REMOTE = { admin: { file, ver:'r32', mark:'FIRESTORE_RULES_TEMPLATE' } }`, `_fetchRemote` (tries `cache:'no-cache'` then `'reload'`; rejects non-OK or content without the mark; a different `build rXX ` stamp triggers the reload attempt but is still accepted so the panel never gets blocked), bytes kept in `_remoteBytes` for the session, concurrent opens queued in `_remoteWait`. Then the SAME blob-iframe path as before (same origin, localStorage, postMessage, AUTO_LOGIN, logout, terms via parent.PAGES).
- Failure → loading hidden, goHome(), message in `#sess-diag` with a code (HTTP 404 / BADFILE / Failed to fetch).
- index.html 2.50MB → 1.32MB. Every release that changes admin: bump `_REMOTE.admin.ver` in index AND the admin `build-stamp` to the same value, and upload BOTH files (admin.html first). Do NOT re-embed admin into PAGES (pages.py now prints `admin MISSING` — expected).
- Tests: /tmp/vt/split.py (local http server, r31 vs r32 side by side): 25/25 pass — same 83 global functions, single fetch, double-tap, logout/reopen from memory, #admin link, session restore, onReady/AUTO_LOGIN timing identical (callback ~40ms, panel ready before the 300ms AUTO_LOGIN), 404/bad-content/stale-version handling, other 4 portals unaffected. Service-worker offline cache NOT verifiable in the sandbox (SW importScripts from gstatic blocked); SW is network-first for same-origin GETs, so admin.html?v=… should be cached after one online open.

### r33 (2026-12-16) — plans & store settings redesign + all payment methods for market packages
- Admin «الخطط والأسعار» (subscriptions → settings) and store «⚙️ الإعدادات» pane rebuilt in the r30 `.sg/.srow/.sin` style. ALL element ids kept (pl-*, st-si-*, st-cour-*, st-toggle, st-open, sub-counters) plus `.pl-mode[data-k]` buttons and `.plc-quick[data-for]` (JS depends on them). New CSS: `.sg-sub`, `.sin-w`, `.sf` (label above full-width field), `.sf2` (2 columns, 1 under 400px); `.sg label.sf` overrides the old `.st-ed label` margins.
- Market packages: `#mkb-method` options now come from the market settings payMethods types (dedup, unknown → other, fallback instapay+vodafone) via `mktMethodOpts`/`MK_PM` in the market IIFE (apply + m_ui.js). Rules market_pay.method in ['instapay','vodafone','etisalat','orange','we','bank','other']. Admin `_MK_PAY` labels extended (also a_market.js).
- Index `_REMOTE.admin.ver` = 'r33' and admin build-stamp r33 (keep them equal).
- Tests: /tmp/vt/adm33.py (r32 vs r33 side by side: loaded values, mode switch, quick buttons, founder counters, preview, couriers add/remove, savePlans + store payloads IDENTICAL, no horizontal overflow at 390px) 14/14; /tmp/vt/mkpay.py PASS; split.py 24/25 (only the intentional rules-text length change vs r31); adm29, adm_mk, mk2, items, paydisp, neg3, vis, calc clean.

### r34 (2026-12-16) — search & filters on every growing admin list (no extra Firestore reads)
- Core (plain `<script>` + CSS before `</head>` in admin; source /home/claude/scripts/flt/f_core.js + f_css.css): `_fDig` (Arabic/Persian digits → Latin), `_fNorm` (digits + lowercase + strip harakat/tatweel + أإآٱ→ا, ة→ه, ى→ي), `_fMatch(q, texts, nums, exactNums)` (all tokens must match; pure-digit query ≥3 matches IDs/phones in any format: +20/0020/leading 0/spaces/last digits; exactNums = assistant sees masked phones → only a full number matches).
- State per bar `_fSt(k)` {q,f,c,lim,render,chips,dom}; `_fBar(k, ph, chips, sel)` builds `<div class="fbar" id="fb-k">`; `_fQ/_fClear/_fChip/_fSel/_fMore`; `_fUI` (chip counts + «النتائج: x من y»); `_fMoreRow` (100 rows per page, «عرض المزيد»).
- Data-driven: members (`renderMembersTable`: chips all/active/frozen/banned/exp/req via `_memKind`; fields id,name,model,year,plate,email + phone), vendors (`renderActiveVendors`: chips + category select from data), activity log (`applyLogFilters` + text search). Select-all checks only rendered rows → bulk freeze/delete only touch visible results.
- DOM filter (`_fBindDom(k, ['id' | 'id|selector'])` + MutationObserver childList → re-applied after every re-render): dashboard pending members/vendors (rows carry `data-s` = plate/reqRef; vendor phone only for admin), vendors-page request tables (vreq), offers, market pays/visitors, reports & bans modal (rpt), payment proofs review + history, ratings (`ratings-report-container|:scope > div > div`). Empty-state items (.st-empty/.rpt-empty/.sx-empty/.loading-spinner, single-colspan rows, childless divs) are not counted and hide while searching.
- PITFALL: admin render functions live in `<script type="module">` → not reachable by name from plain scripts. Exposed `window.renderMembersTable = renderMembersTable;` (direct assignment — a wrapper `function(){ return renderMembersTable(); }` recurses when tests inject the code as a classic script).
- Existing searches upgraded to Arabic digits/normalization: sx-search (also phone), st-q, st-items-q, mk-q, card-search-input.
- Tests: /tmp/vt/flt.py 36/36 (250 members/30 vendors: id, digits, Arabic-digit phone, +20 phone, last digits, alef names, plate, chips & counts, chip+search, pagination, select-all visible only, assistant phone privacy, category filter, observer persistence, offers/log/ratings/proofs). Regressions OK (split 23 + 2 expected diffs vs r31; adm33 14/14; adm29, adm_mk, bk, store, paydisp clean). adm_vis.py is outdated since r29 (fails identically on r33 — needs `_pmFromText` slice).
- Index `_REMOTE.admin.ver` = 'r34' = admin build stamp. No rules change in r34.

### r35 (2026-12-16) — WhatsApp templates audit + Arabic digits in phone fields
- Audited every WhatsApp path with real code + sample data (/tmp/wa/run.js, run2.js): admin sendWelcomeWA (member approval creds), sendVendorWA (approval/reset), member reset text, shareCardWhatsApp, _stInspWa (return inspection), ban-appeal link; apply showSuccess share, ban openWa, shareMemberCard, vendor directory link, market contact links; vendor order accept/reject + ban openWa; emergency fmtPhone. normalizePhone OK for 01…/+20…/0020…/20…/spaces/no-zero/966….
- Fixed: welcome msg printed `undefined` for a missing year (model/year/date now optional) + added a «احفظ كلمة المرور / غيّرها من الإعدادات» line; vendor welcome «مرحباً» empty when no manager → falls back to storeName; vendor order msg: empty «نوع الطلب» line hidden, rejection reworded «🙏 نعتذر، تعذّر قبول طلبك هذه المرة» + next step (no maps line on rejection); _stInspWa and the appeal link now use `window._waNum` (admin core: Arabic digits, +20, 0020, leading 0, spaces → 2010…; '' if invalid, with a toast).
- BUG fixed (pre-launch critical): member registration validated `reg-phone` with `.replace(/\D/g,'')`, so Arabic-Indic digits (٠١٠…) became '' → «يجب أن يكون 11 رقم» for a valid number; vendor `v-phone` same. Now: `_arDig` (plain global in apply head & vendor head) + a capture `input` listener converting Arabic/Persian digits while typing in tel/numeric inputs and ids matching phone|tel|mobile|ref|amount|price|plate|km|odo (admin: phone|tel|mobile|whats|plate|ban-id|amount|price, via `_fDig`). Names untouched. Member phone now stored digits-only (`20` + digits without leading 0; no spaces).
- Tests: /tmp/vt/ardig3.py PASS (input events), flt 36/36, adm33 14/14, mk2/items/neg3/calc/vis/paydisp clean, split = expected diffs only (+_waNum). Playwright keyboard.type into apply/vendor fields reverses text even on r34 (test artifact: welcome card overlays the form) — use InputEvent dispatch for such tests.
- Index `_REMOTE.admin.ver` = 'r35' = admin build stamp. No rules change.

### r36 (2026-12-16) — manual subscription plan change (admin only)
- Why: 3 members were approved before the subscriptions switch was on → no subEnd → shown «🧪 تجريبي». Admin can now set any member/vendor to تجريبي / مؤسس / مدفوع / بانتظار الدفع.
- Entry points (admin role only): «🎫» button in the members table and the vendors table actions; tapping a person card in «الاشتراكات ← المشتركون». Modal `#subplan-modal` (`_spOpen(kind 'm'|'v', docId)`, `_spPick`, `_spSetM`, `_spCalc`, `_spSave`; state `window._spCtx`). Months default from plans (founder*Months / member|vendorMonths), start date default = current subStart or today, end = `_addMonths(start, months)` (1–120), summary + past-date warning.
- Writes: founder → {plan:'founder', founder:true, subStart, subEnd, rem14:false, rem3:false} (+ `seq` from `_bumpCounter(col)` only if the account has no seq yet, so the founders quota stays accurate); paid → plan 'paid', founder false; unpaid → plan 'unpaid', subStart=subEnd=now; trial → `_fsPatchDel(col,id,{},['plan','founder','subStart','subEnd','rem14','rem3'])` = fields in updateMask but not in body → DELETED. PITFALL: `_fsPatch` turns undefined into nullValue, and rules `!('subEnd' in m) || m.subEnd > …` would then fail (null) and lock the account — always delete, never null.
- Optional reason → activity log «تغيير خطة الاشتراك»; optional notification (default on) to target = member/vendor id. No rules change (admin may update members/vendors).
- Tests: /tmp/vt/subplan.py 18/18 (payloads, masks, seq logic, vendor path, validation, notify toggle, assistant blocked). Index `_REMOTE.admin.ver` = 'r36' = admin build stamp.

### r37 (2026-12-16) — admin read reduction (incremental refresh + public-sync mirror)
- Measured on 16 Dec: 12K reads/24h after ~18 real approvals. Cause: every `loadAll()` (37 call sites + every admin notification snapshot) re-read members+vendors+offers in full AND `_syncPublicData` re-read public_cards+request_status+phone_index+card_tokens in full → ~5×N reads per approval.
- Touch tracking: `_fsWrite` parses its URL (`/documents/<col>/<id>`) and `_fsDeleteFields` calls `window._ltTouch(col,id)`; only members/vendors/offers tracked; a write without id (POST create) marks the collection dirty.
- `loadAll(mode)`: FULL when mode==='full', first load, any array missing, >10 min since last full (`_LT.at`), a dirty collection, or >40 touched docs; else `_loadQuick()` = re-read touched docs (`_fsGetDocRaw`, 404 → removed) + 7 single-field queries `_LT_Q` (members status pending / passwordResetRequest true / changeStatus pending / deletionRequest true; vendors status pending / resetRequest true; offers status pending) + re-read of local docs that matched a query locally but not on the server (e.g. approved from another device; >20 → full). Any error → falls back to full. Then `_loadRender()` + background sync. Factory reset and restore call `loadAll('full')` and clear `window._syncMirror`.
- Not seen until the next full load (≤10 min): changes made outside the admin that don't flag a pending state (e.g. vendor deletes an active offer, member edits privacy/terms).
- `_syncPublicData`: `window._syncMirror` {at, cards, reqs, phones, toks} = server state after the last error-free run (maps updated on every set/delete); reused for 10 min from its last real read (report mode always reads fresh); any error → mirror cleared.
- Tests: /tmp/lt/test.js 27/27 (fake Firestore counting reads like billing: approval 17 reads vs full, state == server after every scenario, mirror == server, warm sync 0 reads). Admin regressions OK. No rules change, apply/vendor untouched.
- Index `_REMOTE.admin.ver` = 'r37' = admin build stamp.

### DEPLOYMENT FACT (learned 2026-12-16) — pushing to main IS publishing
- `git push origin main` on /home/claude/proton-egypt (remote ProtonEgypt/proton-egypt = ProtonEgypt/Proton-Egypt, GitHub names are case-insensitive) deploys the live GitHub Pages site within ~1 minute. Every earlier "push to GitHub" of this project went live immediately.
- When the owner wants to choose the release time: push to a branch (e.g. `r37-pending`) and NOT to main; publish later with `git checkout main && git merge --ff-only r37-pending` (or cherry-pick) + push.
- r37 was pushed to main by mistake while the owner wanted to wait for a quiet period (members registering); it was reverted on main within minutes (commit ac9af36, site back to r36). r37 is kept on branch `r37-pending` (commit dbfd362) — on main the live files are r36 until the owner says publish. → Owner said publish at 19:27 Cairo: r37 re-applied on main (commit 8491be7) and live.

### r38 (2026-12-16) — tables scroll alone on mobile
- Bug (owner screenshot): `.section{overflow-x:auto}` made the WHOLE section (search bar, chips, bulk buttons, table) slide sideways on phones. Fix: the 7 static `<table class="members-table">` (dashboard pending members/vendors, members, vendors, vendor reset requests, member reset requests, member data changes) are wrapped in `<div class="tbl-scroll">` (overflow-x:auto, overscroll-behavior-x:contain); `.tbl-scroll .members-table{min-width:680px}` so names/IDs don't break into 4 lines; `.member-id` and the date cell nowrap. `.section` keeps overflow-x:auto only as a fallback (no longer overflows).
- Test: /tmp/vt/hscroll.py 6/6 at 390px touch (section overflow 0, table frame scrolls 368px, search bar/bulk buttons don't move, ID on one line).
- Published only on the owner's request: pushed to branch `r38-pending`; owner said publish at 19:59 Cairo → main fast-forwarded to r38 (dd125c8) and live.

### r39 (2026-12-16) — vendor approval WhatsApp: security line
- `sendVendorWA` (approval, not reset) now ends with «🔒 احتفظ بكلمة المرور في مكان آمن، ويمكنك تغييرها من «الإعدادات» بعد الدخول.» (owner's exact wording; only when a password is present). Verified the vendor portal has «⚙️ إعدادات الحساب ← 🔐 كلمة السر». Vendor reset message unchanged.
- Published together with r40 (main fast-forwarded to 26b553f on 2026-12-16 21:07 Cairo).

### r40 (2026-12-16) — licence viewer + licence change request + optional photo per offer item (builds on r39)
- Admin licence viewer (plain script before the last `</body>` of admin, source /home/claude/scripts/r40_admin_view.js): `window._imgView(items|src, title)` full-screen viewer (tap = 2× zoom with scroll, ↻ rotate, ✕/Escape). `window._licShow(imgId, m)` used by viewMemberDetails (`detail-license`) and viewRequest (`req-license`): shows «⏳ جارٍ تحميل الرخصة…» / «⚠️ لم تُرفع رخصة لهذا العضو» (`m._licNone`) / load error (`m._licErr`), tap image → viewer. `_lazyLic` now calls redo() also when missing/failed. Module exposes `window._fsGetDocRaw`, `window._fsDelete`.
- Licence change (member): edit form «تعديل البيانات» has «صورة الرخصة الجديدة (اختياري)» (camera/gallery, `#ml-cam/#ml-file`, `_mlPick` → `_peFit(...,250000)`, `_mlLic`, `_mlBusy`, `_mlClear`). `requestMemberDataChange`: licence alone is a valid request; writes `member_lic_req/{memberDocId}` {licenseData, createdAt} FIRST, then `pendingChanges.license = true`; upload failure → nothing flagged. Notification says «🪪 صورة رخصة جديدة».
- Licence change (admin): data-changes table + notification modal show «🖼️ … قارن» → `window._licCompare(docId)` (new vs current). Approve: copies member_lic_req → `member_private` (`_fsSet`), deletes the request, strips `license` from the fields patched onto members; if the request image is missing → error toast, nothing written. Reject deletes the request. Member data deletion also deletes member_lic_req.
- Offer item photos (vendor): each `.item-row` has `.item-img-box` (thumb / «📷 صورة للصنف (اختياري)» / ✕). Row props `_img` (dataURL ≤85000 via `_vFit(url,[720,600,500,420],85000)`), `_imgBusy`, `dataset.ik` (async target), `dataset.oix` (edit load). `_collectOfferItems` → {items (item.img=true when photo), imgs (aligned), err (blocks while busy)}. Docs: `offer_images/{offerId}_{idx}` {offerId, vendorId(=_vendor.id), idx(int), image}. `_saveOfferImgs(offerId, items, imgs, oldMap)` writes only changed, deletes removed/trailing; failed upload → offer items rewritten without that img flag + warning. `editOffer` → `_loadEditImgs` fills rows (`window._editImgs`). `setDiscountMode` rebuild keeps images. Delete (single/bulk) → `_delOfferImgs` (query by offerId).
- Members: offer card items with a photo show 📷 (tap → that item's photo) + «📷 عرض صور الأصناف (n)»; `window._mOfferImgs(offerId, ix|-1)` queries offer_images once per offer (cache `_mOfferImgCache`), `_mOfferMap` filled in loadMemberDashOffers. Photos are never loaded with the offer list (egress stays low).
- Admin offers: pending-offer items show 📷 + «📷 صور الأصناف (n)» → `window._offerImgs(offerId)`; `rejectOffer` and `deleteVendorOffers` delete images via `_delOfferImgs` (only when an item has img).
- Rules (template in admin = source; /home/claude/scripts/rules_out.py writes out/firestore.rules + firestore.nocomment.rules): new `member_lic_req` (read admin/staff; create/update admin or isMember with mSess().docId == id, keys licenseData/createdAt, <260000; delete admin) and `offer_images` (read signedIn; create/update admin or isVendor with keys offerId/vendorId/idx/image, vendorId == vSess().pid, idx int 0–19, id == offerId_idx, image <90000, offers/{offerId}.vendorId == vSess().pid; delete admin/staff/owner). Both added to `_BK_COLS`, factory reset list, and the restore admin-create list. RULES MUST BE PUBLISHED with r40.
- Tests: /tmp/vt/r40.py 45/45 (admin licence states/viewer/compare/approve/reject/offer-image cleanup; member picker+request+offer photos; vendor photo, mode switch, save diff, failure, edit load, delete). Syntax 0 errors.
- Owner published the new rules himself, then said publish at 21:07 Cairo → main fast-forwarded to r40 (26b553f, includes r39) and live.

### r40.1 (2026-12-16) — false «رفض Firebase (HTTP 403)» banner when an ASSISTANT logs in
- Owner created an assistant account; on login the red diag showed «مستند الأدمن: غير موجود ❌» (uid of the assistant). Cause: `_loadAdminAccounts` (run on AUTO_LOGIN from index and on session restore) falls back to `_fsGetDocRaw('app_config','adminAccounts')`, which the rules allow for admins only → 403 → `_adminAuthDiag`. Data itself loaded fine (assistants don't need that doc).
- Fix: `_fsGetDocRaw(col, id, quiet)`; that fallback read is quiet. `_adminAuthDiag(status, url)` is role-aware (checks `staff/{uid}` for assistants, labels «مستند المساعد») and shows the rejected path («المرفوض: col/id») so any real denial is identifiable.
- Test /tmp/vt/r401.py 2/2. No rules change. Index `_REMOTE.admin.ver` = 'r40.1'.
- Owner said publish at 22:13 Cairo → main fast-forwarded to r40.1 and live.

### r41 (2026-12-17) — one plate per account (plate_index)
- Key: `window._plateKey(s)` (apply + admin, identical): letters normalized (أإآٱ→ا, ىئ→ي, ة→ه, ؤ→و), Arabic/Persian digits → Latin, everything else dropped, leading zeros stripped → `letters_digits` (e.g. «ابج_1234»); '' if no letter or no digit (not indexed). Doc ids are Arabic → admin REST uses encodeURIComponent(key); `_pkDec` on read.
- Collection `plate_index/{key}` {kind:'member', uid, mdoc, at}. Rules: get signedIn; list/write admin|staff; create by signedIn only with mdoc=='' + uid==auth.uid + at==request.time + key regex `^[^_/]+_[1-9][0-9]{0,5}$` (an existing doc cannot be created again → race-safe); update by the creator only mdoc ''→ pending member docId; delete by creator while mdoc==''. Added to `_BK_COLS`, reset list, restore admin-create list.
- Registration (apply submitApplication, v3 branch): after vendor-phone + ban checks → getDoc(plate_index/key): exists → `window._plateTakenBox(plate,{name,phone})` (modal «رقم اللوحة مسجل من قبل» + WhatsApp to `_getAdminWhats`) and stop; create index (perm error → same modal); then phone_index (fail → `_plateRelease` deletes held index); addDoc member (fail → release); then updateDoc index mdoc=member id (2 tries). If the plate_index get itself is denied (rules not published) → registration continues without indexing.
- Member data change (`requestMemberDataChange`): new plate whose index belongs to another mdoc → blocked with message + modal.
- Notes under both plate widgets (`reg-plate-pnote`, `msettings-newplate-pnote`) explain one-account rule.
- Admin (module, source /home/claude/scripts/r41_admin_plate.js, inserted before rejectMember): `_plateGet/_plateHold/_plateDrop/_plateFree(m)` (not for banned), `_plateCheckFor(plate, docId)`; `window._plateSync(force)` (admin only; auto after full loadAll at most every 6h via localStorage `pe_plate_sync`; button «🔒 مزامنة اللوحات» in members bulk bar): holds missing plates for existing members (oldest createdAt wins), relinks wrong/unlinked, deletes orphans (mdoc not a member, or unlinked >1h), skips members with `plateFree`, records `window._plateDups` → red banner `#plate-dups` at top of members page. `window._plateDetail(m)` (called in viewMemberDetails) shows status under the plate + «🔓 تحرير اللوحة» (`window._plateRelease`: patch member plateFree:true + delete index — ownership transfer). Approve data change with plate: blocked if owned by another; holds new key, sets plateFree:false, drops old key if it pointed to this member. rejectMember / bulkDelete / deleteMemberOnRequest call `_plateFree`. Manual add member checks + holds.
- Tests /tmp/vt/r41.py 29/29. Rules MUST be published (new plate_index block).
- Owner said publish at 01:38 Cairo 2026-12-17 → main fast-forwarded to r41 and live.

### r42 (2026-12-17) — self-service approval (no mandatory WhatsApp) + forced password change
- Registration success screen: keep REQ ref (copy button) → check within 24h from «استعلام طلب» with REQ ref + registered mobile.
- Key: SHA-256 hex of `REF.toUpperCase() + '|' + last 9 digits of phone` (Arabic digits converted). apply `window._credKey`, admin `_credKeyA` (identical; tested equal for 01…, ٠١…, 20… forms).
- Collection `req_creds/{key}` {pid, tmp (plain temp password), mdoc, name, exp (+7d), createdAt}. Rules: get signedIn && exp > now (key needs ref+phone, so only the applicant can reach it); list/create/update admin|staff; delete admin|staff or the member himself (mdoc == mSess().docId). In reset list (not in backup: holds temp passwords). Restore list includes it.
- Admin approveMember: if member has reqRef+phone → writes req_creds FIRST; only if that succeeds → members patch adds `mustChange:true`, request_status set active+id immediately, notification says data in «استعلام طلب», and `_approvedBox` (✅ + optional «💬 إرسال البيانات على واتساب (اختياري)»). If req_creds write fails (rules not published) or no reqRef (admin-added) → old flow (auto `sendWelcomeWA`, no mustChange). Patch failure deletes the creds doc. deleteMemberOnRequest deletes req_creds.
- Inquiry tab: inputs `inquiry-ref` + `inquiry-phone`; `checkStatus` tries req_creds when REQ + ≥9 digits (works even before the request_status mirror flips to active); `window._renderInqCreds` shows 🎉 PEG + temp password with copy buttons + «🔑 الدخول إلى حسابي» (`_inqGoLogin` fills `mlogin-peg`), or explanations (need phone / creds unavailable-expired-changed / rejected / pending 24h).
- Members: `openMemberDashboard` → if `m.mustChange` → `window._forcePassBox()` (blocking; ≥8 chars, not PRO-…, confirm; logout link). `window._setMemberPass(newPass)` shared with settings `updateMemberPassword`: updates member_secrets + rebinds session + removes legacy password, sets members.mustChange=false, deletes own req_creds.
- Rules: member self-update list + `mustChange` (may only stay unchanged or become false — so the terms-accept update still works while mustChange is true); staff pending→active list + `mustChange`; new `req_creds` block.
- Tests /tmp/vt/r42.py 21/21. Owner authorised publishing immediately (quiet time) → published to main.

### r42.1 (2026-12-17) — inquiry privacy + foreign (8-digit) mobiles
- Bug (owner test, Tunisian member): REQ ref alone showed «تم قبولك! رقم عضويتك: PEG-…» (status text from request_status.id) and an 8-digit Tunisian number without 216 could not reach the credentials (key used last 9 digits; ≥9 required).
- Fix: credential key now uses the LAST 8 DIGITS (`_credKey(ref, phone, n=8)` / `_credKeyA(ref, phone, n=8)`); inquiry accepts ≥8 digits and tries n=8 then n=9 (docs written by r42 before this fix). `_setMemberPass` and deleteMemberOnRequest delete both keys.
- PEG never shown from the REQ ref alone: status text «✅ تم قبول طلبك» unless creds verified (PEG lookups still show it). request_status no longer stores the PEG: approve writes id:'' and the mirror (`_syncPublicData`) writes id:'' (existing docs get cleared on the next admin sync). Incomplete phone → «رقم الموبايل غير مكتمل…».
- No rules change. Tests /tmp/vt/r421.py 21/21.
- Owner said publish at 03:38 Cairo → main fast-forwarded to r42.1 and live.

### r43 (2026-12-17) — refresh button on every admin page header
- Plain `<style>`+`<script>` before the last `</body>` of admin (source /home/claude/scripts/r43_refresh.js). Injects `.pe-rf-wrap` (absolute, left/top of each `.page > .page-header`, 12 pages): round 58px button + label «آخر تحديث: منذ …» (`.pe-rf-t`, refreshed every 30s).
- Tap (release before 3s) = SMART refresh: `window._adminLoadAll()` (r37 quick path: touched docs + 7 pending queries ≈ 10–20 reads; falls back to full when r37's rules say so). Hold 3 s (green ring fills; vibrate) = FULL refresh `_adminLoadAll('full')` (≈ all members+vendors+offers). Owner chose 3 s so full is never the easy/accidental option.
- 30 s cooldown for both (toast «تم التحديث للتو — بعد N ثانية»). Then the active page's own loader: activity-log, subscriptions, store, market, offers-admin, ratings-admin, statistics, dashboard vendors.
- `window._peRefresh(full)` exposed. Tests /tmp/vt/r43.py (8/9; the failing check was a naive geometry test — visually verified the button sits left of the title) + ring screenshot.
- Owner said publish at 04:01 Cairo → main fast-forwarded to r43 and live.

### r44 (2026-12-17) — portals load on demand (index 1.38MB → ~220KB) + vendor self-service credentials
- index `PAGES.apply/vendor/verify` are now "" (emergency, terms stay embedded). `_REMOTE` = admin, apply (mark `submitApplication`), vendor (`addItemRow`), verify (`checkVerifyRate`), each `{file, ver, mark, label}`; `_fetchRemote` checks the mark and `build <ver> ` (portal files carry `<!-- build rNN · pe-portal -->` on line 2; admin keeps its build-stamp). Error message names the portal (`label`). `_prefetchRemote('apply')` ~2.5 s after window load (idle) so the member portal opens instantly; others fetch on first open. SW is network-first, so portals also get an offline cache copy.
- RELEASE RULE from now on: bump `_REMOTE.*.ver` AND the stamp in every changed portal file (apply/vendor/verify comment, admin build-stamp). No more base64 re-embedding of apply/vendor/verify.
- Tests /tmp/vt/r44.py 9/9 (local http server: size, prefetch, lazy vendor/verify/admin, blob frames, single fetch, failure message), r44q.py (QR ?id deep link → verify#PEG).
- Vendors: registration creates random `VRQ-XXXXXXXX` (`_vRandCode`); vendor doc gets `cuid` (registering anon uid); `vendor_req/{vendorDocId}` {k: SHA-256(CODE|last 8 digits of phone), createdAt} — the code itself is NEVER stored (vendors collection is public). `_vRegDone` shows the code (copy) → tab «استلام البيانات» (`ntab-inquiry`, `inquiry-section`, `vInquiry()` reads `req_creds/{key}` → 🎉 SRV + temp pass + «الدخول إلى حسابي»). If the vendor_req create fails (rules not published) → old flow (switch to login).
- Admin approveVendor: reads vendor_req (quiet) → if k: req_creds/{k} {pid, tmp, vdoc, name, exp +7d} first, then patch adds mustChange:true; `_approvedBox(v,'vendor')` (optional sendVendorWA). No k → old WhatsApp flow. `_vReqClean(docId)` in rejectVendor + bulkDeleteVendors.
- Vendor first login: openDashboard → after terms gate, `_vendor.mustChange` → `_vForcePassBox()` → `_vSetPass` (vendor_secrets hash, rebind, mustChange false, delete req_creds/k via own vendor_req, delete vendor_req).
- Rules: vendors self-update list + mustChange (unchanged or false); staff pending→active + mustChange; req_creds delete also by vendor (`vdoc == vSess().docId`), member check uses get('mdoc',''); new `vendor_req` (read/delete admin|staff|own vendor; create signedIn, keys k/createdAt, k 64 chars, vendor pending and cuid == auth.uid). vendor_req in reset + restore lists (not backup).
- Tests /tmp/vt/r44v.py 19/19. Owner said publish at 05:00 Cairo → main fast-forwarded to r44 and live (owner publishes the rules).

### r44.1 (2026-12-17) — «✅ أوافق وأتابع» (terms gate) responds instantly
- Owner: accept button felt slow (it awaited the Firestore update; rules with several get() take 1–3 s on mobile). Now vendor `_vendorTermsGate` and member `_memberTermsGate` onAccept close the box and continue immediately (termsV set locally, `_vTermsOkFor` set), then save in the background with one retry after 2 s; if both fail → one toast «لم تُحفظ الموافقة… ستظهر لك مرة أخرى». Portal stamps + `_REMOTE.apply/vendor.ver` = r44.1. Test /tmp/vt/r441.py 3/3.
- Pushed to `r44.1-pending` until the owner says publish.

### r44.2 (2026-12-17) — vendor tab renamed «استعلام طلب» + result unified with the member inquiry
- Tab `ntab-inquiry` label «استعلام طلب»; section head «🔍 استعلام عن حالة طلب الانضمام»; success box / admin approved box say «استعلام طلب».
- Registration now also stores `qk` = SHA-256('Q|'+CODE+'|'+last 8 digits) in the (public) vendor doc — a lookup hash that is NOT the creds key and does not reveal the code (no rules change: vendor create rule has no key whitelist).
- `vInquiry()` reads req_creds/{credKey} and vendors where qk == … in parallel → same layout as members: coloured status line («⏳ طلبك قيد المراجعة» / «✅ تم قبول طلبك» / with creds «✅ تم قبولك! رقم التاجر: SRV-…», frozen/banned), rows اسم المتجر / تاريخ الطلب / النشاط, then the 🎉 creds card or the explanation notes; nothing found → «لم يتم العثور على طلب بهذه البيانات…». Vendors registered in r44 (no qk) still get creds-only results.
- Versions: `_REMOTE.vendor` r44.2, admin r44.2 (stamps updated), apply r44.1. Test /tmp/vt/r442.py 8/8.
- Owner asked to publish right after these edits → r44.1 + r44.2 published to main together.

### r45 (2026-12-17) — 24 h countdowns: review window + temporary password
- Shared plain script (source /home/claude/scripts/r45_cd.js, appended to apply.html and vendor.html): `_peCD(id,endMs,onDone)` local 1 s ticker (zero Firestore cost), `_peDeadline`, `_peRevBox(startMs,kind)` («⏳ تتم مراجعة طلبك خلال 24 ساعة» + HH:MM:SS), `_peOverdueBox()` (after 24 h still pending: apology + WhatsApp `_peAdminWa`), `_peTmpBox(endMs,kind)` («⏰ تنبيه مهم: كلمة السر المؤقتة صالحة لمدة 24 ساعة فقط» + countdown + deadline + instructions), `_peTmpExpiredBox()`.
- Members: request_status gets `at` (ms) at registration (rules allow key `at` int; admin mirror writes `at` from members.createdAt, '' when unknown to avoid endless rewrites; RK includes 'at'). Success screen shows the review countdown (`succ-rev`); inquiry pending uses `found.at`. Creds card: first view writes `req_creds.seen = serverTimestamp()` (`window._inqKey`), countdown = seen + 24 h.
- Vendors: `_vRegDone` shows the review countdown; inquiry pending uses `vendors.createdAt`; creds first view writes `seen` (`window._vInqKey`).
- Rules: req_creds get also requires `!('seen' in data) || seen + 24h > request.time`; update by signedIn only to add `seen == request.time` once (before exp). Creds stay retrievable up to 7 days from approval, but only 24 h from first display.
- Login with a temp password (mustChange): members `openMemberDashboard` / vendors `_vTmpCheck()` read req_creds (members via reqRef+phone keys 8/9, vendors via own vendor_req.k); permission-denied/missing → expired → logout + toast «انتهت صلاحية كلمة السر المؤقتة — اضغط «نسيت كلمة المرور»». Admin password resets (member reset, vendor reset/approveReset) now also set mustChange:false so a new admin-issued password is not blocked.
- Versions: all `_REMOTE` ver r45, all portal stamps + admin stamp r45. Tests /tmp/vt/r45.py 13/13. Owner said implement + publish → published to main.

## r46 (2026-12-17) — تصميم احترافي لبطاقات التسجيل والانتظار وكلمة السر المؤقتة
- استُبدل بلوك r45_cd في apply.html و vendor.html بـ /home/claude/scripts/r46_ui.js (يحقن <style id="pe-ui-css"> بفئات pe-*).
- الدوال: _peCD(id,endMs,onDone) يحدّث .pe-h/.pe-m/.pe-s + [data-pe-ring=id] + [data-pe-bar=id]؛ _peRevBox (id الجذر pe-box-rev)، _peOverdueBox، _peTmpBox (pe-box-tmp)، _peTmpExpiredBox، _peCredsCard({kind,pid,tmp,endMs,copyFn,loginFn}) (id pe-creds)، _peRegCard({kind,name,ref,copyFn,startMs}).
- apply: success-section أصبح #succ-card (+ success-name/success-ref مخفيان)، showSuccess يستخدم _peRegCard. vendor: _vRegDone يستخدم _peRegCard، و onDone يستبدل pe-box-rev / pe-creds بالمعرّف (لا parentNode).
- بلا أي قراءات/كتابات إضافية ولا تغيير قواعد. _REMOTE.apply/vendor = r46، app-ver r46.

## r47 (2026-12-17) — تقليل القراءات في لوحة التحكم (admin.html فقط)
- سجل النشاط: window._fsLogPage(after,lim) = runQuery orderBy timestamp DESC limit 100 (+ startAt للمزيد)، زر «تحميل 100 سجل أقدم» (_loadMoreLogs، _logMore). كل الكتّاب يكتبون timestamp كنص ISO.
- window._logSweep(): أدمن فقط، كل 7 أيام (localStorage pe_log_sweep) يحذف السجلات timestamp < الآن-60 يوماً (حتى 300 في المرة). خيار الفترة 90 → 60.
- _syncPublicData: بصمة _sig لحقول الأعضاء؛ تتخطى (return {skipped:true}) إن لم يتغير شيء والنسخة < 6 ساعات. مهلة النسخة 10 دقائق → 6 ساعات. report=true يعمل دائماً.
- مرجع Query Insights (يوم 16-17/12، ~24 عضو): members كاملة 189×/يوم، activity_log 36×122، المجموعات الأربع للمزامنة ~115×22، plate_index 20×41. لم يُعالَج بعد: قراءة members كاملة (عند ~150-200 عضو)، و plate sync عند التغيير فقط.
- مفاتيح request_status/phone_index/public_cards/card_tokens/plate_index هي الأرقام نفسها بالفعل — لا حاجة لنقل مستندات.
- _REMOTE.admin = r47، app-ver r47.

## r48 (2026-12-17) — أسباب الرفض + تنبيه الرخصة + تنبيه ضمان ساجا الحديثة
- admin: _REJ_REASONS {member,vendor}، window._rejectAsk(kind,docId) نافذة اختيار (سبب واحد على الأقل أو توضيح)، rejectMember/rejectVendor(docId, why={reasons,note}).
- _rejStatus(key, base, why): _fsSet('request_status', key, {...status:'rejected', reasons[], note, at}) ويحدّث window._syncMirror.reqs. العضو: key=reqRef. التاجر: key=v.qk (SHA-256 'Q|CODE|last8') و kind:'vendor'.
- r46_ui.js: window._peRejBox(reasons,note,kind) (+ تعليمات الرخصة إن ذُكرت)، _peAdminWa(kind) ('rej' نص مختلف). vendor: window._peNewVendorReq. vInquiry يقرأ request_status/<qk> عند عدم وجود طلب.
- apply: تنبيه برتقالي فوق رفع الرخصة (رخصة السيارة لا القيادة، غير مقلوبة)؛ صيانة: sagaNote(model) حسب _memberSession.year (≥2024، ونص 2027)، يظهر في الحالة والنموذج (#mx-saga-note).
- بحث الصيانة: لم يُعثر على جدول رسمي منشور لعز العرب السويدي؛ ساجا مصر 2024-2026 = 1.3 CamPro + 4AT؛ ماليزيا MC3 2026 = 1.5L Geely بجنزير. الحاسبة لم تتغير مواعيدها.
- لا تغيير قواعد. _REMOTE admin/apply/vendor = r48، app-ver r48.

## r48.1 / r49 (2026-12-17) — ساجا: سنة الموديل + وضع الضمان + الاستثناء
- r48.1: (استُبدل في r49) كان التنبيه يعتمد سنة السيارة المسجّلة فقط إن كانت ساجا.
- r49 apply (حاسبة الصيانة): member_maint يحمل year (int، لساجا فقط) و exc (bool، فقط إن year≥2024). WY=2024.
  - النموذج: #mx-year-box → yearBox(d) (قائمة 2027..2008 + warText للسنوات ≥2024)، window._mxYear(). السنة إلزامية لساجا.
  - isWar(d)= saga && year≥2024. إن war && !exc: لا مواعيد/تنبيهات/نسبة؛ الحالة = warHtml (نص الضمان + «تسجيل صيانة» بأزرار calcDone + زر calcExc(true)).
  - calcExc(on): تأكيد «على مسؤوليتي الشخصية»؛ شريط أحمر «وضع الاستثناء» مع إلغاء calcExc(false).
  - _maintApi.save: عند permission-denied يعيد الحفظ بدون year/exc (قواعد قديمة)؛ calcInitV2 يدمج year/exc من نسخة الجهاز إن غابت من الخادم.
- القواعد: member_maint hasOnly + 'year','exc' مع تحقق النوع. (لازم نشرها).
- _REMOTE admin/apply = r49، vendor r48، app-ver r49.

## r50 / r50.1 (2026-12-17) — جدول التوكيل الرسمي لساجا 2024–2026
- المصدر: صورة جدول التوكيل من المستخدم (كم/شهور أيهما أسبق): زيت+فلتر+وردة 10k/6م؛ فلتر بنزين+هواء 20k/12م؛ بوجيهات 20k/12م؛ باور+تبريد+فرامل 40k/24م؛ زيت فتيس 60k/36م؛ سير إدارة+طقم كاتينة 100k/60م؛ فلتر تكييف غير مذكور.
- apply: OFF(d)= saga && 2024≤year≤2026 → PARTS.life/mo الرسمية (oil 10000/6, air 20000/12, spark 20000/12, trans 60000/36, belt 100000/60). باقي الموديلات/السنوات كما كانت.
- calc(): المدة الزمنية من آخر svc للقطعة (svc.o === last) → due؛ أحمر إن تجاوز، أصفر قبل 30 يوماً أو 15%. partsHtml يعرض «أو قبل <تاريخ>».
- sagaPlan(d): بطاقة «📘 جدول الصيانات المعتمد من التوكيل» + الصيانة القادمة (مضاعف 10k التالي) ومحتوياتها sagaItems(m).
- isWar(d)= saga && year≥2027 → وضع الضمان بلا مواعيد + استثناء (منطق r49). warText(y) نصّان: 2027+ و 2024–2026.
- _REMOTE.apply = r50.1، app-ver r50.1. لا تغيير قواعد.

## r51 (2026-12-17) — زر «📘 الجدول المرجعي» في صفحة الصيانة (لكل الأعضاء)
- apply (وحدة الصيانة): REF_ROWS (14 صفاً: [EN, AR, خطوة بالألف كم]؛ 0 = بلا علامات (فلتر التكييف)، -1 = مربعات فارغة (ADDS-ON)). window.calcRef() يفتح #mx-ref (طبقة كاملة) بجدول HTML حقيقي 20 عموداً (10k..200k / 6..120 شهر)، عمود الأسماء ثابت sticky، تمرير أفقي، تظليل عمود الصيانة القادمة (.nx) لساجا 2024–2026 مع تمرير تلقائي إليه.
- refBtn() يظهر أعلى حالة الصيانة وأعلى نموذج البيانات. CSS: .mx-refbtn و #mx-ref …
- تم التحقق: عدد العلامات لكل صف مطابق لصورة جدول التوكيل.
- _REMOTE.apply = r51، app-ver r51.

## r52 (2026-12-17) — بنود إضافية لساجا 2024–2026 في حاسبة الصيانة
- PARTS + ps (زيت الباور 40k/24م)، cool (سائل التبريد 40k/24م)، brake (سائل الفرامل 40k/24م)، drive (سير الإدارة 100k/60م)، كلها only:OFF → vis(d) يرشّح. calc/warHtml/calcRun تستخدم vis(d). صفوف النموذج .mx-only تُظهر/تُخفى في _mxYear().
- save fallback يحذف last.{ps,cool,brake,drive} عند رفض القواعد القديمة؛ calcInitV2 يدمجها من نسخة الجهاز.
- القواعد: member_maint last.keys().hasOnly + 'ps','cool','brake','drive'.
- _REMOTE admin/apply = r52، app-ver r52.

## r53 (2026-12-17) — ساجا 2024–2026: جدول التوكيل إجباري من قراءة العداد
- النموذج لـ OFF(d): يُخفى #mx-types (نوع الزيت/البوجيهات) ويظهر #mx-off-note بمدد ثابتة (زيت 10,000 كم/6 شهور، بوجيهات 20,000 كم/12 شهراً) + نص «إجباري حسب جدول التوكيل»؛ يُخفى #mx-lastcard (آخر تغيير). _mxYear يبدّل الإظهار.
- calcRun لـ OFF: oilType=full, sparkType=normal، last = المسجّل سابقاً فقط (لا يقرأ الخانات).
- calc: لـ OFF بلا last → sched=true، last = floor((odo-1)/life)*life → الموعد التالي حسب الجدول؛ لا 'unk'. partsHtml: «الموعد القادم حسب الجدول: X كم — متبقٍ Y كم» + سطر برتقالي «كل … كم أو … شهور — أيهما أسبق» + تحذير الزيت (6 شهور).
- sagaPlan: «صيانتك القادمة» = max(10000, floor((odo-1)/10000)*10000+10000) + «متبقٍ» + تحذير المدة. calcRef nx بنفس المعادلة. شارة البطل «📘 جدول التوكيل».
- _REMOTE.apply = r53، app-ver r53. لا تغيير قواعد.

## r54 (2026-12-17) — نوافذ تأكيد احترافية في حاسبة الصيانة
- apply (وحدة الصيانة): mxAsk({tone:'amber|green|red|blue', icon, title, body, html, ok, cancel}) → Promise<boolean>، نافذة #mx-ask بأنماط pe-card (r46). mxCmp(a,b,la,lb) بطاقتا مقارنة.
- استُبدلت كل confirm(): calcOdo (عداد أقل → «✏️ تصحيح العداد» + الفرق؛ زيادة >100k)، calcDone (تذكرة العداد الحالي)، calcExc (استثناء 2027)، calcDropLegacy.
- ملاحظة اختبار: لا تستخدم await في page.evaluate لدوال تنتظر النافذة (استعمل void).
- _REMOTE.apply = r54، app-ver r54.

## r55 / r55.1 (2026-12-17) — القسم الترفيهي (فعاليات + مسابقات بالعجلة + حضور بالـ QR)
- Firestore: fun/{id} {kind:'event'|'contest', title, desc, active, openedAt, createdAt, by; event: at(ms int), place, map(https); contest: mode 'reg'|'all', prize, draws:[{at,pid(مقنّع),name(مقنّع),n,names[≤12],idx,by}]}
  fun_reg/{funId}__{mdoc} {fun,mdoc,pid,name,at; att,attAt,attBy,walk}. مفاتيح الأقسام: app_config/fun {funEvents, funContests} — يكتبها الأدمن والمساعد.
- القواعد: app_config read/get يشمل 'fun'، write: isAdmin() || (isStaff() && docId=='fun'). fun: read للأدمن/المساعد أو active==true؛ كتابة admin/staff. fun_reg: get للعضو بمفتاحه (rid.split('__')[1]==mSess().docId)، create للعضو مع funOpen(fid) (نشط + فعالية أو مسابقة reg بلا سحب)، delete للعضو إن لم يُؤكد حضوره. catch-all يضم fun, fun_reg.
- admin.html: كود داخل module قبل «كشف الدوال الداخلية» (_FN, loadFunPage, _fnRender, _fnFeat, _fnActive, _fnEdit/_fnSave/_fnDel, _fnList, _fnDraw/_fnDrawGo بـ crypto.getRandomValues، الحفظ قبل الدوران، _fnScan/_fnMark: BarcodeDetector ثم jsQR من jsdelivr ثم إدخال يدوي؛ يتحقق من URL ?id=PEG&t=qrToken مقابل window._members). صفحة page-fun + تبويب nav «🎉 الترفيه». showPage يوقف الكاميرا. CSS بلوك «/* r55.1 ».
- apply.html: window._funApi (module) features(app_config/fun)/list(active==true)/myReg/reg/unreg/watch(onSnapshot). سكربت r55 قبل </body>: _funInit (بعد فتح اللوحة)، _funReset (خروج/تبديل)، _funOpen (عند التبويب)، بانر #fun-banner + نقطة #mdash-fun-dot (localStorage pe_fun_seen_<mdoc> بمفتاح id:openedAt)، عجلة حية: سحب جديد خلال 120 ثانية → دوران 7 ث + احتفال.
- العجلة المشتركة __fnWheel (ملف scripts/wheel_shared.js) في الملفين. الشريحة 0 تبدأ أعلى، الدوران النهائي 2520-(idx*a+a/2)±jitter.
- _REMOTE admin/apply = r55، app-ver r55. الملفات المصدرية: /home/claude/scripts/r55_admin.js, r55_admin.css, r55_member.js.

## r55.2 — fix: admin fun section unstyled (2026-12-17)
- BUG: r55.1 CSS block was inserted before the FIRST `</head>` in admin.html, which lives inside a JS template string (member card print window ~line 2654). On live, page-fun rendered unstyled (raw buttons, concatenated text).
- FIX: moved the `/* r55.1: القسم الترفيهي — لوحة التحكم */` block before the REAL `</head>` (the one followed by `<body>\n<div class="glow-circle`).
- LESSON: admin.html has 2 `</head>` and 2 `</body>`. Never insert by first occurrence; anchor on `</head>\n<body>\n<div class="glow-circle` / the last `</body>`. Tests must load the REAL admin.html (tfix.py: /tmp/vt/stub/tfix.py checks getComputedStyle('.fn-sws').display=='grid'), not a separate harness that inlines CSS.
- Versions: admin r55.2 (build-stamp), _REMOTE.admin.ver 'r55.2', app-ver r55.2. Rules unchanged.

## r56 — الحفاظ على مرحلة ما قبل الدخول بعد إعادة تحميل أندرويد (2026-12-17)
- المشكلة: عند الذهاب لتطبيق آخر (نسخ رقم مرجعي من Notes) يعيد أندرويد تحميل الـPWA. الجلسة بعد الدخول كانت تُستعاد (r20.2 _MPS/_VPS)، لكن الاستعلام/الدخول/نتيجة بيانات الدخول/رقم الطلب بعد التسجيل وخطوات تفعيل العضو (القواعد + تغيير كلمة السر المؤقتة) كانت تضيع والتطبيق يرجع للرئيسية.
- الحل:
  - سكربت مشترك `window.__peDraft(cfg)` (المصدر /home/claude/scripts/r56_draft.js) يُحقن قبل `</body>` في apply وvendor + config: `_peDraftA` (key pe_draft_apply: inquiry-ref, inquiry-phone, mlogin-peg) و`_peDraftV` (key pe_draft_vendor: vinq-code, vinq-phone, login-vid, reset-vid).
  - يحفظ في localStorage لمدة 30 دقيقة: التبويب + الحقول + هل النتيجة ظاهرة (إن ظهرت يُعاد الاستعلام تلقائياً عند العودة). لا يحفظ أي كلمة مرور. يحفظ عند input/click/visibilitychange hidden/pagehide.
  - بعد التسجيل: `reg(ref, phone)` من showSuccess (عضو) و_vRegDone (تاجر) → عند العودة يفتح «استعلام طلب» بالرقم والموبايل. علامة d.reg تمنع الكتابة فوق الرقم حتى يُفتح الاستعلام، وتُحذف بعد الاستعادة.
  - يُمسح عند openMemberDashboard / openDashboard. لا يعمل إن كانت هناك استعادة جلسة جارية (_MPS pid / _VPS vendor_logged_in).
  - apply: `_MPS.set('pid'/'uid')` نُقل لبداية openMemberDashboard (قبل بوابة القواعد وmustChange) → خطوات التفعيل تُستعاد. التاجر كان يحفظ الجلسة قبل openDashboard أصلاً.
  - index: إعادة فتح البوابة الأخيرة (pe_shell_last) إذا وُجدت مسودة pe_draft_<name> أحدث من 30 دقيقة.
- اختبار: /tmp/vt/e2e/t56.py (14 فحص — إعادة تحميل حقيقية للتطبيق عبر index) + e2e.py الترفيه 21/21.
- الإصدارات: apply r56، vendor r56 (كان r48)، _REMOTE.apply/vendor 'r56'، app-ver r56. admin بدون تغيير (r55.2). القواعد بدون تغيير.

## r57 — لون مميز لكل تاجر في قائمة عروض العضو (2026-12-17)
- apply.html `loadMemberDashOffers`: العروض تُرتب وتُجمّع حسب التاجر (مفتاح vendorId ثم storeName، ترتيب أبجدي عربي باسم المتجر).
- لكل تاجر لون من `_VPAL` (10 ألوان) بهاش ثابت لمعرّف التاجر، ومع تصادم يُنقل لأول لون غير مستخدم في نفس القائمة → لا يتكرر لونان لتاجرين معروضين.
- عنوان مجموعة بلون التاجر (نقطة مضيئة + «🏪 اسم المتجر» + شارة العدد: عرض واحد/عرضان/N عروض). البطاقة: شريط يمين 4px + إطار وخلفية خفيفة بنفس اللون + شارة اسم المتجر ملوّنة.
- شكل فقط — لا قراءات إضافية ولا تغيير في الاستفسار/البيانات. اختبار: /tmp/vt/e2e/toff.py (صورة r57-offers-colors.png).
- الإصدارات: apply r57، _REMOTE.apply 'r57'، app-ver r57. vendor r56، admin r55.2، القواعد بدون تغيير.

## r58 — صفحة الطوارئ: كل مراكز الصيانة ومرتبة صحيحاً (2026-12-17)
- emergency.html مُضمّنة base64 داخل index.html (PAGES.emergency) — أي تعديل عليها يتطلب إعادة تضمينها في index (re.sub على `emergency:"..."`). ليست ضمن _REMOTE.
- الأخطاء القديمة: (1) lat/lng تُقرأ doubleValue/integerValue فقط، بينما بوابة التجار تحفظها نصاً (toFixed(6)) → أغلب التجار يُستبعدون. (2) slice(0,5). (3) قبل الموقع pageSize=10. (4) سباق: تحميل بدون موقع قد يكتب فوق الترتيب بالموقع. (5) تكرار نفس التاجر.
- الحل: `_emVendors()` يقرأ كل التجار النشطين مرة واحدة (pageSize 300 + nextPageToken حتى 10 صفحات، مخزّن في _emVendorsP ويُصفّر عند «تحديث»)، `_emNum` يقبل رقماً أو نصاً، إزالة التكرار (نفس الاسم + نفس الإحداثيات لـ4 خانات، يُدمج area/phone). `loadRepair(lat,lng)` واحدة: بالموقع = ترتيب بالمسافة، بدونه = أبجدي، ثم قسم «مراكز لم تحدد موقعها» في الآخر. `_emHadLoc` يمنع الكتابة فوق الترتيب. عنوان «مرتبة من الأقرب إليك · N مراكز».
- اختبار /tmp/vt/e2e/tem.py (12 تاجر على صفحتين: نص/رقم، موقوف، pending، مكرر، بدون موقع).
- الإصدارات: index فقط (app-ver r58). apply r57، vendor r56، admin r55.2. القواعد بدون تغيير.
- r58.1: في بطاقات مراكز الصيانة استُبدل 🔧 بأيقونة واتساب (SVG أبيض على مربع أخضر .place-icon.wa) + سطر «اضغط للتواصل عبر واتساب» (.wa-tag) عندما يوجد رقم هاتف. بدون هاتف: أيقونة 📍 (.place-icon.pin) و«اضغط لفتح الموقع على الخريطة» إن كان له موقع. app-ver r58.1 (index فقط، emergency مُضمّنة base64).
- r58.2: بطاقة مركز الصيانة لم تعد كلها قابلة للضغط (.place-card.pc2). زران منفصلان: يمين = أيقونة واتساب + «واتساب» (.pc-wa → wa.me)، يسار = صندوق المسافة + «📍 الموقع» (.pc-loc → openMap). بدون هاتف: 🔧 باهت + «لا يوجد رقم». بدون موقع: «بدون موقع» باهت غير قابل للضغط. app-ver r58.2.

## r59 — تحديد موقع التاجر (التسجيل + الملف الشخصي) (2026-12-17)
- المشاكل القديمة: getCurrentPosition بلا مهلة (يعلق على «جارٍ التحديد»)، كل خطأ = «لم يتم السماح» ويظهر أسفل النموذج، دقة عالية فقط (تفشل داخل المحلات)، متصفح فيسبوك/ماسنجر الداخلي يمنع الموقع، ولا بديل رغم أن الموقع إجباري.
- الحل (المصدر /home/claude/scripts/r59_loc.js مُدرج مكان getVendorLocation في vendor.html):
  - `_vGeo(ok, fail)`: محاولة 1 دقة عالية (12s, maximumAge 60s) ← إن فشلت لغير الرفض: محاولة 2 موقع الشبكة (enableHighAccuracy:false, 15s, maximumAge 5m) + حارس 30s. أسباب: denied/unavailable/timeout/inapp/unsupported (`_vInApp` يكشف FBAN/FBAV/FB_IAB/Instagram/Messenger…).
  - `_vLocHelp(anchorId, reason, retry, map)`: صندوق رسالة حسب السبب بعد العنصر (id = anchorId+'-help') + «🔄 حاول مجدداً» + «🗺️ حدد على الخريطة» (+ «نسخ رابط التسجيل» لمتصفح التطبيقات).
  - `_vMapPick(onPick, lat, lng)`: نافذة كاملة Leaflet 1.9.4 من cdnjs + بلاطات tile.openstreetmap.org (مجاني) + بحث Nominatim (countrycodes=eg) + ضغط/سحب علامة + «موقعي الحالي» + «تأكيد» معطل حتى الاختيار + رسالة إن تعذّر تحميل المكتبة.
  - تسجيل: `_vSetRegLoc(lat,lng)` (مشترك بين GPS والخريطة) + زر دائم «🗺️ أو حدد موقع المحل على الخريطة» (#loc-map-btn) + بعد النجاح زر «✏️ تعديل الموقع على الخريطة» (#loc-edit-btn). رسالة الإرسال بدون موقع تذكر البديلين.
  - الملف الشخصي: `_vSetProfileLoc(lat,lng)` (نفس كود العنوان العكسي القديم) + getProfileLocation عبر _vGeo + زر «🗺️ أو حدد الموقع على الخريطة».
- index: iframe البوابات `allow="geolocation; camera; clipboard-write"` صراحة.
- اختبار /tmp/vt/e2e/t59.py (17 فحص، Leaflet مُحاكى لأن cdnjs محجوب في بيئة الاختبار — عرض الخريطة الحقيقي لم يُختبر هنا).
- الإصدارات: vendor r59، _REMOTE.vendor 'r59'، app-ver r59. apply r57، admin r55.2. القواعد بدون تغيير.

## r59.1 — رسائل الخطأ في بوابة التجار لم تكن تظهر إطلاقاً (2026-12-17)
- خطأ قديم (موجود منذ r28 على الأقل): `.err-box{display:none}` بدون قاعدة `.err-box.show` في vendor.html → showErr يضع النص ولا يظهر شيء (reg-error, reset-error, offer-error, settings-error). أي تاجر ينسى خانة يضغط «إرسال طلب الانضمام» فلا يحدث شيء ظاهر (ظهر في فيديو آيفون).
- الإصلاح: `.err-box.show{display:block}` + حركة ظهور، showErr يمرر للرسالة (scrollIntoView center) ومدة 7 ثوانٍ.
- submitVendorReg: رسالة بأسماء الخانات الناقصة (اسم المتجر/اسم المسؤول/رقم التواصل/الفئة/المحافظة/المنطقة إن ظهرت) — المحافظة صارت تُتحقق (كانت إجبارية شكلاً فقط)؛ الهاتف يمر عبر _arDig قبل حذف غير الأرقام.
- apply.html فيها `.err-box.show` أصلاً؛ admin يستخدم style.display — غير متأثرين.
- اختبار /tmp/vt/e2e/terr.py (لمس على شاشة موبايل): الرسالة تظهر، ثم الإرسال ينجح ويظهر رقم VRQ.
- الإصدارات: vendor r59.1، _REMOTE.vendor 'r59.1'، app-ver r59.1. القواعد بدون تغيير.
- r59.2: بعد نجاح تسجيل تاجر تُعاد خانة الموقع لحالتها الأولى (إظهار loc-before-gps، إخفاء loc-success، حذف loc-edit-btn) — كانت تبقى «تم تحديد الموقع» رغم مسح الإحداثيات. مراجعة شاملة 23:41: لا عناصر رسائل أخرى بلا قاعدة .show في أي صفحة؛ كل الاختبارات (e2e 21، t56 14، t59 17، tem، terr، toff) ناجحة بلا أخطاء. vendor r59.2، app-ver r59.2.

## r60 — الراعي الرسمي للمسابقات والفعاليات + تسليم الجائزة (2026-12-18)
- fun doc: `sp` = {k:'grp'|'v'|'other', name, (v: vdoc, vpid, phone, lat, lng)} + `spV` (docId التاجر أو ''). اسم الجروب الثابت 'Proton Egypt Official Group'؛ صفحة التواصل للفائز عند رعاية الجروب: https://www.facebook.com/share/1EwFfVkQj3/ (رابط الجروب للنشر يبقى share/g/183Q1jdcmw).
- لوحة التحكم: `_fnEdit` صار wrapper async يحمّل `_FN.vend` (vendors status==active، مرتبة) ثم `_fnEdit0`. مسابقة: select #fn-f-sp (الجروب أولاً، مقفول بعد أول سحب). فعالية: راديو fn-f-spk (grp افتراضي / other + #fn-f-spn يدوي). عند اختيار تاجر جديد: إشعار type fun_sponsor للتاجر.
- السحب: draw.wk = أول 16 hex من SHA-256('pe-fun|'+PID) (الرقم الكامل لا يُكتب في fun). `fun_win/{fid}` (يُستبدل عند إعادة السحب): {fun,title,prize,spV,spName,pid,name,at,n,dlv:false}. إشعار للفائز (fun_win) وللتاجر الراعي (fun_win_v). الكارت يعرض الفائز الكامل + حالة التسليم + زر `_fnDlv` (أدمن/مساعد). حذف المسابقة يحذف fun_win.
- العضو (apply): «الجائزة مقدمة من …» / «برعاية …» في الفعالية؛ `myWin()` بطاقة تهنئة للفائز فقط (F.myWk محسوب بـ needWk) برقم العضوية + واتساب/موقع الراعي أو زر صفحة الجروب؛ تظهر بعد انتهاء الدوران. ملاحظة: كود القسم في apply.html هو المصدر الآن (r55_member.js قديم).
- التاجر (vendor): `#vfun-box` فوق التبويبات، `_vFunLoad()` من openDashboard: fun where spV==me && active==true + fun_win where spV==me. «تم تسليم الجائزة» → updateDoc fun_win {dlv:true, dlvAt:serverTimestamp, dlvBy:'vendor'}. `_vFunLive(id)` نافذة عجلة + onSnapshot على fun (يُلغى عند الإغلاق). __fnWheel منسوخة داخل vendor.
- القواعد (تحتاج نشر): match /fun_win/{fid}: read admin/staff أو isVendor() && resource.data.spV == vSess().docId؛ create/delete admin/staff؛ update admin/staff أو الراعي إذا dlv==false و onlyChanged([dlv,dlvAt,dlvBy]) و dlv==true و dlvAt==request.time و dlvBy=='vendor'. + 'fun_win' في catch-all.
- اختبار /tmp/vt/e2e/t60.py (21 فحص: أدمن + عضو + تاجر معاً، قواعد التاجر محاكاة) + e2e 21، t56 14، t59 17.
- الإصدارات: admin r60 (stamp + rules header)، apply r60، vendor r60، _REMOTE الثلاثة 'r60'، app-ver r60.
- r60 (إضافة قبل النشر) — تأكيد الحضور الفعلي في المسابقات (لا يؤثر على السحب):
  - العضو: زر «🙋 أنا حاضر» → أخضر «✅ حاضر». batch: `fun_att/{fid}__{mdoc}` {fun,mdoc,at} + `fun_cnt/{fid}` n+1 (أو إنشاؤه n:1). إعادة محاولة 3 مرات عند التزاحم. `_funApi.cnt/myAtt/att`، `attBox()` بلاطتان (الحاضرون / الراعي)، `needAtt()` قراءة واحدة لكل مسابقة عند الفتح + 🔄 تحديث يدوي + تحديث عند وصول سحب (بدون onSnapshot لتوفير القراءات). الزر يختفي بعد السحب إن لم يُضغط.
  - التاجر الراعي: «🙋 أنا حاضر (الراعي)» → fun_cnt {sp:true, spAt}. العضو يرى «🤝 الراعي حاضر ✅».
  - الأدمن: KPI «حاضر فعلياً» + شارة «✅ الراعي حاضر»، نافذة السحب بلاطتان (المشاركون / الحاضرون)، الحذف يحذف fun_att و fun_cnt. pool السحب لم يتغير.
  - القواعد: funAttOpen(fid) (active && contest && بلا سحوبات)؛ fun_att: get لصاحبه/الإدارة فقط، list للإدارة، create عضو مع getAfter(fun_cnt).n == n+1؛ fun_cnt: get لأي مسجّل، create/update عضو بـ !exists(fun_att قبل) && existsAfter، أو الراعي onlyChanged([sp,spAt]). catch-all + fun_att, fun_cnt.
  - اختبار t60.py صار 28 فحص.
- r60: صياغة سطر نوع السحب عند العضو: «🎯 يُجرى السحب بين جميع الأعضاء المشتركين في المسابقة.» / «👥 يُجرى السحب بين جميع الأعضاء النشطين دون الحاجة إلى الاشتراك.» + سطر أخضر صغير «تأكيد الحضور لأغراض التنظيم فقط، ولا يؤثر على نتيجة السحب.» وتلميح الزر «اضغط عند وصولك إلى مكان السحب».

## r61 — الوضع التجريبي للمسابقات (2026-12-18)
- fun: `test` (bool) + `testers` [PEG-/SRV- أرقام، تُنظّف وتُكبّر وتُحوّل الأرقام العربية]. مربع «🧪 مسابقة تجريبية» في نموذج المسابقة (#fn-f-test, #fn-f-testers).
- `_fnSyncTesters()` يكتب app_config/fun.testers = اتحاد testers للمسابقات التجريبية النشطة (بعد الحفظ/التنشيط/الحذف) — العضو يقرأ هذا المستند أصلاً، فلا قراءات إضافية لباقي الأعضاء.
- العضو: `isTester()` يُظهر تبويب الترفيه حتى لو القسمان متوقفان؛ `visible()`: التجريبية تظهر لمن رقمه في x.testers فقط. evOn/ctOn في render تعتبر وجود تجريبية.
- السحب التجريبي: حد أدنى مشارك واحد، العجلة تُكمَّل حتى 6 خانات بـ _FN_FILL (🍀🎁⭐🏆🎉) والفائز في idx الصحيح؛ في الوضع الجماعي التجريبي الـpool = حسابات التجربة فقط. المسابقات الحقيقية تبقى بحد أدنى 2.
- شارة «🧪 تجريبية» بنفسجية (لوحة/عضو/تاجر) + إطار متقطع للكارت في اللوحة.
- القواعد بدون تغيير (المساعد يكتب app_config/fun أصلاً).
- اختبار /tmp/vt/e2e/t61.py (12 فحص) + t60 28 + e2e 21 + t56 14 + t59 17.
- الإصدارات: admin/apply/vendor r61 (+ rules header r61)، _REMOTE الثلاثة 'r61'، app-ver r61.

---
## r62 (2026-12-18) — ترشيد استهلاك لوحة التحكم + عدّاد القراءات + تقسيم اللوحة (السوق أولاً)
**Status:** branch `r62-pending` — NOT published until the user says «نشر».

### Consumption (#1) — measured with /tmp/vt/perf/measure.py (205 members, 30 vendors…)
| Scenario | r61 | r62 |
|---|---|---|
| Panel open | 321 | 322 |
| Idle 10 min | 90 | 26 |
| statistics page | 467 | 32 |
| ratings page | 115 | 82 |
| 2nd open of market / store (<3 min) | 72 / 83 | 0 / 0 |

- Notifications poll every 30 s: `_fsCount` (runAggregationQuery COUNT, 1 read) first; full unread read only when the count changes or every 10th tick (`_nTick`, `_nLastCnt`).
- Full `loadAll` refresh interval: 10 → 30 min.
- `_pgFresh(name)` gives 3-min freshness to subscriptions / store / market / ratings-admin. The 🔄 button (`pageLoader`) bypasses it. Notification and report links set `window._pgAt.<page>=0` to force a fresh read.
- `window._uniqueId6(prefix,col,cached)` replaces full-collection reads in approveMember / approveVendor. Manual-add phone duplicate check uses the cached `_members` / `_vendors`.
- Ratings page reuses `window._vendors`.
- Daily meter: wraps `window.fetch`, counts Firestore reads into localStorage `pe_reads_YYYY-MM-DD` (Cairo date). Card `#pe-reads` on the dashboard, bar vs 50,000. Per device only (counts this browser).
- Window wrappers: `_fsCount`, `_fsSetX`, `_fsPatchX`, `_fsCreateX`, `_logActivityX`, `_renderReportsX`, `_stMoneyX`.

### Lazy split (#2)
- Market JS (r21 block, ~35 KB) moved to **`admin-market.js`**: an IIFE with local aliases, marker `/* PE-LAZY:market build r62 */`, ends with `window.__peLazy_market='r62'`.
- `window._peLazy(name)` in admin.html:
  - Fetches `admin-<name>.js?v=r62` from the parent (index) base URL; fallback `https://protonegypt.github.io/Proton-Egypt/`.
  - Verifies the marker, injects a `<script>`, checks the flag.
  - Caches the promise; a failure clears the cache so a retry works.
- `loadMarketPage` stub awaits `_peLazy('market')`. On failure it shows an error in `#mk-list` and a toast.
- The `_mkSweep` at login and the report→market link both await `_peLazy`.
- **RELEASE RULE:** whenever admin's build changes, bump the `VER` in `_peLazy` AND the marker + `__peLazy_market` in admin-market.js to the same value, then upload BOTH files. A mismatch means the market page shows «نسخة القسم غير متطابقة».
- Next candidates to split: store (r17), reports/ban (r15), fun.
- Rules: unchanged (COUNT uses the existing list permission on notifications).
- Tests:
  - All suites pass: e2e, t56, t59, t60, t61, tem, terr, toff, treg.
  - `/tmp/vt/perf/mkcmp.py`: market tabs are text-identical between r61 and r62.

### r62 pre-publish review fixes (same build r62)
- `_peLazy` now retries like index's `_fetchRemote`: `cache:'no-cache'`, then `'reload'`. A marker mismatch (stale CDN copy) also retries, and the stale code is never executed.
- Meter day = Firebase quota day: midnight Pacific (≈10:00 Cairo), via `Intl` `America/Los_Angeles`. Only the last 3 `pe_reads_*` keys are kept.
- `doLogout` resets `window._pgAt = {}`, so a different user logging in never sees cached page HTML. Inside index the frame is destroyed on logout anyway.
- Known trade-off: if one notification is read and another arrives within the same 30 s, the count is unchanged. The new toast then shows on the 10th tick (≤5 min); the badge stays correct.
- Extra tests, both reusable:
  - `/tmp/vt/perf/lazyprod.py` covers:
    - (A) the production path index → blob iframe → `admin-market.js` from the index base URL;
    - (B) a 404 shows the error and a retry recovers;
    - (C) a stale CDN copy triggers a reload with no stale execution;
    - (D) logout resets freshness;
    - (E) the meter.
  - `/tmp/vt/perf/mkact.py`: 11 market actions give identical DB results in r61 and r62 (timestamps only differ).

---
## r63 (2026-12-18) — إضافة موديل ساجا 2027 بنفس مزايا 2026 (بما فيها جدول صيانات التوكيل)
**Status:** branch `r63-pending` — NOT published until the user says «نشر».
- Before r63: SAGA years ran to 2026 in the registration forms. The maintenance calculator already offered 2027 but treated it as «no official table → no automatic reminders» (`isWar` ≥ 2027).
- Now the official dealer table covers **2024–2027**:
  - apply.html `OFF(d)`: `y>=2024 && y<=2027`.
  - `isWar`: `>= 2028` (dormant; the UI only offers up to 2027).
  - The `warText` fallback branch is now `y>=2028`.
  - All visible text «2024 – 2026» → «2024 – 2027» (reference-table header and footer, the warranty text).
- SAGA `data-end` 2026→2027 in 3 places: apply.html ×2 (member registration + the settings add-car form) and admin.html ×1 (manual add member).
- The market `MODELS` array (SAGA) has its end year 2027, so ads can be posted for a 2027 SAGA.
- Firestore rules: unchanged (member_maint / market_ads already allow year ≤ 2030; the member `year` is not range-checked).
- Versions: admin/apply/app-ver r63 (vendor and verify unchanged). `admin-market.js` marker + `VER` in `_peLazy` bumped to r63 per the RELEASE RULE.
- **Next year (2028):** raise `OFF` to `<=2028`, `isWar` to `>=2029`, `yearOpts` start, the three `data-end` values, the market `MODELS`, and the texts. Search for the string `2027` in apply.html and admin.html.
- Test: `/tmp/vt/e2e/t63.py` + `t63b.py` (18 checks). The 2027 calculator screen is text-identical to the 2026 screen; 2028 still falls into the «no table» mode.

---
## r64 (2026-12-18) — إصلاح: إشعار الطلب يبقى معلقاً عند الأدمن بعد قبول المساعد
**Status:** branch `r64-pending` — NOT published until the user says «نشر».
- **Root cause:** `deleteNotifByRef` looked only in the local `window._notifItems` of the approving device. An assistant who never opened the bell, or received the notification after the last load, never deleted it, so it stayed on the admin's bell. The admin's pending list also stayed stale: `loadAll` was triggered only by a NEW notification, never by a request disappearing, and the full refresh is now 30 min since r62.
- **Fix 1:** `deleteNotifByRef` falls back to a Firestore query (`data.reqRef` / `data.vendorServiceId` / `data.pegId` = ref) and deletes the matching `target:'admin'` notifications of that type. Rules are unchanged: staff may list and delete notifications.
- **Fix 2:** `notifNavigate` on an already-processed or missing request deletes the clicked notification via `window._dropNotif(notifId)`.
- **Fix 3:** the poll keeps `_nTypes` (id→type). When a request-type notification (`_REQ_T`) disappears from the unread set, it runs `loadAll()` (the quick path: small pending queries plus a recheck of items no longer pending). This fixes the stale pending list on the admin's device.
- Versions: admin + `admin-market.js` + `_peLazy` VER + app-ver → r64. apply and vendor are unchanged.
- Test: `/tmp/vt/perf/notif64.py`, 11 checks (the mock now supports dotted query paths). All older suites pass.

---
## r65 (2026-12-20) — المسابقات: عدة فائزين + موعد سحب وعدّاد + حضور جلسة السحب + عجلة جديدة
**Status:** PUBLISHED 2026-12-20 14:25 Cairo (main fast-forwarded to 0673785); owner published the r65 rules first. New owner of the chat continues the project (GitHub connected via Claude GitHub App on ProtonEgypt). Plan stays Firebase **Spark** only.
- **Owner decisions:** draw stays MANUAL (admin decides, any time; grace after drawAt); attendance = "following the live draw session" (not physical); attendance opens drawAt − 5 min until the first draw; reg mode WITH drawAt → only registered + attended enter; all mode → attendance info only; excluded from every draw: frozen/banned (status ≠ active), unpaid, expired INCLUDING the 7-day grace (member sees «لا يمكنك المشاركة…» but keeps other services); multi-winner reveal from last rank up to 1st; redraw is PER RANK; pool smaller than ranks → admin confirms drawing available top ranks only.
- **Shared wheel `window.PEW`** (source /home/claude/scripts/r65/pe_wheel.js, identical copy before the last `</body>` of admin/apply/vendor; injects `<style id="pew-css">`): `PEW.html(names,id,E)` (metal rim, 28 chase bulbs, pegs, flapper pointer, glass, winner glow), `PEW.spin` (rAF, speed profile accel→fast→long crawl, deterministic rest via seed = ses+rank, motion blur filter when fast, peg ticks kick the pointer), WebAudio ticks + chime (no files; 🔇/🔊 toggle `PEW.sndBtn`, pref `localStorage pe_snd`), `PEW.play(el,x,ses,start,E,onDone,wid)` runs a whole session (caption per rank, result pop, `PEW.board` ranking), `PEW.cdHtml/cdInner` countdown (1 s ticker, after zero «⏳ جارٍ الاستعداد للسحب وانتظار باقي الحضور…»), `PEW.attOpen(x)`, `PEW.norm/standing/lastSession/sesLen/winners/prize`, `PEW.GAP` 4500.
- **Data (fun contest):** `winners` 1–10, `prizes[]` per rank (`prize` = prizes[0] kept for compatibility), `drawAt` (ms int). Draw entries gain `rank, ses, off, dur, re` (old entries = rank 1, dur 7000). One draw click appends all ranks in reveal order (ranks W→1), `ses = now+3s`, `dur` 20 s for rank 1 / 12 s others, `off` cumulative (+GAP). Current winner of a rank = latest entry with that rank (`PEW.standing`).
- **fun_win:** rank 1 keeps id `{fid}` (r60 records stay valid), ranks ≥2 = `{fid}_r{n}`; docs carry `rank`. Admin `_fnWinId`, `_FN.winR[fid][rank]`, `_fnDlv(id, rank)`, `_fnWinList(x)` (delivery + «🔄 إعادة سحب هذا المركز» / «سحب هذا المركز» for empty ranks). Vendor `_VF.items[fid].ws[rank] = {doc, w}`, `_vFunDlv(id, rank)`. Delete removes `_r2.._rN`.
- **Admin draw (`_fnDraw(id, rank?)`):** re-reads members `status == active` (REST query) at click time + `_fnSubOk` (`_subState` not unpaid/expired) + fun_reg + fun_att (reg with drawAt) and excludes everyone who ever won this contest (by `wk`). Modal lists exclusions and warns when early / too few. `_fnReplay(id)` replays the last session.
- **Member (apply r55 IIFE):** `funBlocked()` (unpaid or subEnd < now, no grace) → message + `_goMemberSub`; `ctCard` rewritten; `attBox` locked/active/registered-only; live: `liveCheck(x, fresh)` (fresh snapshot uses arrival time when clock skew > 15 s), `startPlay`, `F.live` guards `render()` so the spinning stage is not wiped; results hidden until the session ends; opening the page mid-session joins at the right moment; `render` schedules a re-render when the attendance window opens. `myWin` shows rank + rank prize.
- **Vendor:** sponsor box shows per-rank prizes, countdown, attendance lock/unlock, winners per rank, live modal via `PEW.play`.
- **Rules (template in admin = source; out/firestore.rules + firestore.nocomment.rules regenerated):** `funAttOpen` adds `!('drawAt' in f) || request.time.toMillis() >= f.drawAt - 300000`; new `mFunSubOk()` (plan ≠ unpaid and no subEnd or subEnd > now) on member fun_att create and contest fun_reg create; new `funAttRegOk(fid)` (reg mode with drawAt → fun_reg must exist). **Must be published with r65.**
- Versions: admin/apply/vendor r65, `_REMOTE` admin/apply/vendor 'r65', app-ver r65, `_peLazy` VER + admin-market.js marker r65.
- Tests (harness pages built from the real files with an in-memory Firestore, /tmp/t65): admin 41/41 (legacy r60 contest: winner + delivery on fun_win/{id} unchanged; form; pool rules; 3-rank draw order/offsets/durations; fun_win per rank; notifications; per-rank redraw ×2 excludes replaced winner; partial pool; delete), member 27/27, vendor 12/12, real files load without errors.

- **Owner work rules (2026-12-20, permanent):** before ANY push to GitHub (any branch) send the owner a copy of every changed file + the fully updated agent-memory.md; when Firestore rules must be published by the owner, send the rules file with the GitHub files AND paste the complete rules text in chat as a copyable block (he can't open .rules files on mobile).

---
## r66 (2026-12-20) — تسجيل العضوية: إثبات بالرخصة أو بصورة أمامية للسيارة
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 14:40 Cairo; main fast-forwarded to r66-pending). No rules change.
- Owner request: registration keeps all existing fields; the mandatory photo can be EITHER the car licence (رخصة التسيير) OR a front photo of the car showing the plate number, chosen with a two-button switch.
- apply.html: section «إثبات ملكية السيارة» with `#pk-seg` (buttons data-k license|front, default license) → `window._proofKind(k)` (asks before discarding an already chosen photo, clears it, swaps tips `#pk-tip-license/#pk-tip-front`, placeholders `#pk-ph-license/#pk-ph-front`, camera button `#pk-cam-btn` text). State `window._pKind`. Same picker/compression path (`_licPick`, `previewLicense`, `_licenseBase64`), image still stored in `member_private.licenseData`. Member doc gets `proofKind: 'license'|'front'` (allowed by the existing members create rule — no rules change). Status/validation texts follow the kind. `_peRejBox` (member) adds the alternative hint and a front-photo tip when a reason mentions «أمامية» / «اللوحة غير ظاهر».
- admin.html: `window._proofLbl(imgId, m)` relabels the image in the request modal (`req-license`) and member details (`detail-license`): «🪪 صورة رخصة السيارة» or «🚗 صورة أمامية للسيارة (طابق رقم اللوحة: …)». New member reject reason «صورة السيارة الأمامية غير واضحة أو رقم اللوحة غير ظاهر». Members without proofKind (all existing) show as licence.
- Not changed: licence change request in member settings (r40) is still licence-only.
- **Plate uniqueness audit (owner: «تأكد من عدم تكرار رقم اللوحات»):** r41 already blocks duplicates at registration (`plate_index` get + create; rules refuse creating an existing key → race-safe), member data change, admin manual add and approve-data-change; `_plateSync` flags old duplicates. GAP found: registration continues without indexing when the plate_index read fails (e.g. network), and `approveMember` never re-checked. FIX: `window._plateApproveOk(m)` runs at the start of `approveMember` (admin + assistant): blocks (alert with the owner's PEG/name and the «🔓 تحرير اللوحة» hint) when the index points to another member OR a loaded non-pending member without `plateFree` has the same key (banned/frozen included); refuses on index read error; otherwise holds the plate for this request (`_plateHold`). `_plateKey` (apply + admin, identical) also maps Persian ی→ي and ک→ك. Test /tmp/t65/t_plate.js 11/11.
- Versions: admin r66 (stamp, `_peLazy` VER, admin-market.js marker), apply r66, `_REMOTE.admin/apply` 'r66', app-ver r66. vendor stays r65. No rules change.
- Tests: /tmp/t65/t_reg.py 6/6 (default licence, switch to front, texts, photo prepared, cancel keeps photo, confirm clears), screenshots of both modes at 390 px; syntax check 0 errors.

---
## r67 (2026-12-20) — صياغة واضحة: طريقة إثبات واحدة فقط
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 14:47 Cairo; main fast-forwarded to r67-pending).
- Owner: some members could think BOTH photos are required. apply.html only: section head «إثبات ملكية السيارة * صورة واحدة فقط»; new blue line `.pk-lead` above the switch: «📌 اختر طريقة واحدة فقط لإثبات ملكية سيارتك، وتكفي صورة واحدة: إما صورة رخصة السيارة، أو صورة أمامية للسيارة يظهر بها رقم اللوحة بوضوح.»; an «أو» circle (`.pk-or`) between the two buttons (`.pk-seg` grid 1fr auto 1fr). No logic change.
- Versions: apply r67, `_REMOTE.apply` 'r67', app-ver r67. admin stays r66, vendor r65. No rules change. Tests: t_reg.py 6/6 + screenshots.

---
## r68 (2026-12-20) — تقليل القراءات (تقرير الاستهلاك)
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 20:54 Cairo; main fast-forwarded to r68-pending). Check Usage after ~24 h to measure the saving.
- Owner shared Firestore Usage (24 h, Dec 19–20): reads 13K / 50K (26 %), writes 282, deletes 18; peaks = admin opens. Query Insights top readers: members 1,728 (15 loads × ~115), plate_index 1,496, phone_index 1,038, card_tokens 1,020, activity_log 903 (3 × 301). Cause: the r47 sync mirror (`window._syncMirror`) and the plate-sync throttle lived only in page memory, so every fresh app open re-read public_cards + request_status + phone_index + card_tokens and plate_index in full. Projection: ~500 members at the same open rate ≈ 55K reads/day (> Spark).
- `window._peHash(str)` (cyrb53 + length) — short fingerprint for localStorage.
- `_syncPublicData(report)`: after the in-memory check, if there is no mirror and `localStorage pe_sync_sig` == hash(members signature) and `pe_sync_at` < 24 h → `{skipped:true, cached:true}` (0 reads). Success stores sig+time; errors remove the sig; factory reset and backup restore clear `pe_sync_sig` and `pe_plate_sig`. Report/forced runs never skip.
- `_plateSync(force)`: duplicates (`_plateDups` + banner) are now computed from the loaded members first (no reads); the full plate_index read + repair runs only when the plate signature (`pe_plate_sig`: keys → docIds) changed or 24 h passed (`pe_plate_sync`), or from the «🔒 مزامنة اللوحات» button (force).
- `loadSecurityReport`: last 100 log entries via `_fsLogPage(null, 100)` instead of the whole activity_log.
- Not changed: members/vendors/offers full load (needed for the dashboard; 30-min partial-refresh logic from r62 untouched).
- Versions: admin r68 (stamp, `_peLazy` VER, admin-market.js marker), `_REMOTE.admin` 'r68', app-ver r68. apply r67, vendor r65. No rules change.
- Tests: /tmp/t65/t_sync.js 12/12 (plate: first read, reopen no read, change → read, cached dups kept, 24 h → read, button → read; public sync: first run stores sig, reopen same members → 0 reads, member change → runs + writes card, forced never skipped, 24 h → runs). Syntax check 0 errors.

---
## r69 (2026-12-20) — لوحة التحكم: تنسيق الإجراءات الجماعية + ترتيب الأعضاء والتجار
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 21:19 Cairo; main fast-forwarded to r69-pending).
- Owner (screenshot of the Members page): the bulk buttons were a loose, uneven row (white «مزامنة اللوحات» mixed in). Now `.bk` card (members `#bk-mem`, vendors `#bk-ven`, still `admin-only`): header «الإجراءات الجماعية:» + live selected counter (`#bk-mem-n` / `#bk-ven-n`, `window._bkCount()` on checkbox change, after select-all and after each render), a 3-column grid (`.bk-g`): ☑️ تحديد الكل · ❄️ تجميد / تفعيل · 🗑️ حذف (vendors: حذف نهائي); «🔒 مزامنة اللوحات» moved to its own dashed tool row (`.bk-t .bk-tool`) since it is not a bulk action. Old `.bulk-actions` CSS kept (used elsewhere).
- Sorting by registration date: `window._fRegMs(x)` (createdAt via `_tsDate`, else `date`), `_fSortDir(k)` (default 'new', saved per list in `localStorage pe_sort_mem` / `pe_sort_ven`), `_fSortList(k, list)` (tie → id), `_fSortToggle(k)`, `_fSortBtn(k)` injects a `.fbar-sort` pill («⬇️ الأحدث أولاً» / «⬆️ الأقدم أولاً») at the start of the filter bar row. Applied in `renderMembersTable` and `renderActiveVendors` before paging (`F.lim`). Before r69 the lists had no explicit order (Firestore doc-id order).
- Versions: admin r69 (stamp, `_peLazy` VER, admin-market.js marker), `_REMOTE.admin` 'r69', app-ver r69. No rules change.
- Test: real admin.html in the browser with stubbed Firebase modules (/tmp/t65/t_sort.py): newest first by default, toggle → oldest first + label + saved, vendors independent, select-all counter «محدد: 3», screenshot at 540 px.

---
## r70 (2026-12-20) — تصميم احترافي (المرحلة 1): الأعضاء والتجار + رسائل القبول والرفض
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 21:50 Cairo; main fast-forwarded to r70-pending).
- Owner: r69 formatting "not the best" (bulk buttons' text overflowed on a phone with large fonts; tall table rows with cut columns). Asked for world-class professional design across all pages and the approve/reject messages. Agreed plan in 3 phases, each published separately: (1) members & vendors + approve/reject messages [this build], (2) other admin pages, (3) member & vendor portals. Owner chose «بطاقات (مثل التطبيقات)» for lists.
- New UI kit `window._ui` (inline `<script>` in `<head>` after `<style id="pe-r70">`, source /home/claude/scripts/r70/ui_kit.js): `_ui.ic(name,size)` line SVG icons (check, x, eye, card, ticket, key, trash, snow, selectAll, lock, sortDown/Up, phone, calendar, car, store, user, alert, info, ok, ban, copy, wa, tag, pin, send, refresh); `_ui.dialog({tone,icon,title,text|html,input,ok,cancel,okTone,wide})` → Promise; shortcuts `window._peConfirm(text,opts)` (true/false), `window._pePrompt(text,def,opts)` (string/null), `window._peAlert(text,opts)`; `_ui.copy(value, btn)`. Dialog = centred card on desktop, bottom sheet ≤560 px; Esc/backdrop = cancel, Enter = ok. Buttons `.pe-b` (pri gold, danger, ok, wa, ghost, soft).
- Members & vendors lists are now cards: containers `#all-members-table` / `#all-vendors-table` changed from `<tbody>` to `<div class="pc-list">` (grid auto-fill 330 px; 1 column ≤720 px). Helpers before `renderMembersTable`: `_pcCard(o)`, `_pcB(ic,lbl,onclick,cls,title)`, `_pcFlag(ic,txt,btn,onclick,red)`, `_pcEmpty`, `_pcMore` (replaces `_fMoreRow` here; `_fMoreRow` still used by other tables). Card: checkbox (admin only now — bulk bar is admin-only; classes `.member-cb` / `.vendor-cb` kept so `getSelected`/select-all work), avatar (first letter / store icon), name (+ manager), ID + status pill (emoji stripped from `t(status)`), meta row (car model·year / category, masked phone, date), `_subBadge`, request flags (member: password reset → «تنفيذ», deletion request → red «تنفيذ الحذف»), action buttons icon-over-label (members: التفاصيل، البطاقة، الخطة[admin]; vendors: pending → single gold «مراجعة الطلب والقبول», else التفاصيل، تجميد/تفعيل، كلمة السر، الخطة[admin]). Coloured status stripe; `.pc.sel` highlight (set in `_bkCount`). Container queries (`container:pc`) shrink/hide the avatar on very narrow cards.
- Bulk bar: SVG icon above label, text wraps (no overflow), colour-coded freeze/delete; «حذف» → «حذف نهائي». Filter bar: SVG search icon, chip row edge fade, sort pill with SVG icon.
- Toast (`showToast`): icon by type, leading emoji stripped, text wraps (max 460 px), duration by length (3.5–9 s), `role=status`.
- Approval result: `_approvedBox(m, kind, selfServe)` rewritten (also `window._approvedBox`): green success sheet, ID + temporary password rows each with «نسخ», info note; selfServe → note «سيستلم بنفسه من استعلام طلب» + optional WhatsApp; not selfServe (old path) → primary green «إرسال البيانات على واتساب» (WhatsApp now opens from a tap — before it was opened automatically after async work and could be blocked). `approveMember`/`approveVendor` always show the sheet; toast no longer shows the password.
- Reject dialog `_rejectAsk` restyled (same ids `#rej-go #rej-x .rej-r #rej-note #rej-err`, same logic).
- Native dialogs replaced with `_peConfirm/_peAlert` in: approve member/vendor banned-phone check, `_plateApproveOk` duplicate plate (alert), `_plateRelease`, `bulkDelete`, `bulkDeleteVendors`, `resetVendorPassword`, `_spSave` (plan change), `deleteMemberOnRequest`, notification → member password reset. NEW: `freezeVendor` now asks first. Remaining native confirm/prompt in other pages → Phase 2.
- Versions: admin r70 (stamp, `_peLazy` VER, admin-market.js marker), `_REMOTE.admin` 'r70', app-ver r70. apply r67, vendor r65. No rules change.
- Tests: real admin.html with stubbed Firebase (/tmp/t70/t.py) 23/23 — cards, order, flags, plan button admin only, no overflow at 390 px and at 360 px with 130 % text, card select + counter, search + empty state, styled delete dialog (cancel deletes nothing), vendor pending/frozen actions, freeze confirm, toast fits, approval sheet + copy rows + WhatsApp once, reject requires a reason, assistant has no checkboxes. Screenshots 390 px, 360 px large text, desktop 1280. Syntax check 0 errors.

---
## r71 (2026-12-20) — «تحديد الكل» يشمل كل النتائج (أسلوب Gmail)
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 22:05 Cairo; main fast-forwarded to r71-pending).
- Owner (screenshot, 122 members): «تحديد الكل» selected only the 100 loaded cards; the rest appear after «عرض المزيد». Agreed: Gmail-style.
- `window._SEL = {mem|ven: {all, ids}}`, `window._fLast[k]` = full sorted+filtered docIds (set in `renderMembersTable`/`renderActiveVendors` via `window._selSet`; if the list changes — search, filter, new data — «all» mode resets automatically). `_selAfterRender(k)` re-checks visible boxes in «all» mode (also after «عرض المزيد»). `_selIds(k)` = all ids in «all» mode, else checked boxes. `_selAllResults(k)`, `_selClear(k)`, `_selToggle(k)`. `getSelected()` / `getSelectedVendors()` / `toggleSelectAll()` / `toggleSelectAllVendors()` now use them. Unchecking any card leaves «all» mode.
- Banner `.bk-all` (`#bk-mem-all` / `#bk-ven-all`, created by `_bkCount` under `.bk-h`): «تم تحديد 100 الظاهرين فقط — [تحديد كل الـ N]» when every visible card is checked and more results exist; in «all» mode «تم تحديد كل النتائج: N (منها X غير ظاهرين) — [إلغاء التحديد]». Counter «محدد: N (الكل)».
- Safety: bulk freeze (members + vendors) now asks first with the real count; bulk delete text shows the real count and the button «حذف N نهائياً»; selection is cleared after each bulk action. Reads: none extra (data already loaded); writes = 1 per selected account.
- Versions: admin r71 (stamp, `_peLazy` VER, admin-market.js marker), `_REMOTE.admin` 'r71', app-ver r71. No rules change.
- Tests: /tmp/t70/t71.py 11/11 (125 members incl. 3 pending → 100 shown of 122, banner, all-mode 122, show-more keeps checks, delete dialog shows 122, uncheck one → 121, filter change resets, frozen filter selects 2 without banner, toggle clears) + r70 suite 23/23.

---
## r72 (2026-12-20) — المرحلة 2: مراجعة أمنية + تصميم باقي صفحات لوحة التحكم
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 22:30 Cairo; main fast-forwarded to r72-pending). RULES CHANGED — owner asked to publish firestore-r72.rules (rules first, then GitHub).
Owner: «ابدأ الآن، بالمراجعة إذا وجدت أي ثغرات تؤثر على الخصوصية والأمان وسرية البيانات قم بإصلاحها».
### Security fixes
1. **Admin XSS via notification id (critical):** any visitor could create `notifications/{id}` via REST with a chosen document id containing quotes; `renderNotifPanel` put `n2.id` raw into `data-nid='…'` and `safeId` only stripped `"` inside a single-quoted attribute → script in the admin session. Fixed: both use `esc()`. Verified with a node unit test (original code injected, fixed code safe). Rules also now require 20-char auto ids (`autoId(id)`) for public creates in members, vendors, notifications, activity_log, reports.
2. **Vendor temporary password takeover (high):** the public vendor directory (`vendors` readable by any signed-in visitor) stored `qk = SHA-256('Q|'+code+'|'+phone8)`; code = 8 chars of 32 (40 bits) → offline GPU brute force in minutes → compute `_vCredKey` → read `req_creds` (temp password, 7 days) → log in as the newly approved vendor. Fixed: vendor.html no longer writes `qk`; registration writes `request_status/{qk}` = {kind:'vendor', vdoc, name, category, date, status:'pending', id:'', at} (rules: vendor branch, `ref` 64-hex, vendor pending + `cuid == auth.uid`). Inquiry: `req_creds/{k}` + `request_status/{qk}` → `vendors/{vdoc}` (live status); legacy query by `qk` only when nothing found. Admin `window._vQkMigrate()` (admin only, 2.5 s after load): for vendors still carrying `qk` → writes `request_status/{qk}` then deletes the field (`_fsPatchDel`). `rejectVendor` finds the key from legacy `qk` or `request_status where vdoc == docId`. Vendor create still accepts `qk` (old cached clients) — migration cleans it.
3. **Fake notifications to members/vendors (medium):** `notifications` create was `signedIn()` (any anonymous visitor could phish any member/vendor). Now: admin/staff any; others only with `notifShapeOk()` (keys target,title≤150,body≤1000,data,read=false,type,createdAt) and target 'admin' (anyone), member → `SRV-…` or `d:<docId>`, vendor → `PEG-…`, verified market visitor → `d:<docId>`. Mark-as-read only by staff or the recipient (was anyone).
4. **Activity log spam (low):** public create limited to fixed keys and sizes (action ≤80, details ≤300, …).
- Reviewed, no change needed: inline handlers use `jsq`, template literals escaped (scan), member/vendor notification display uses textContent/esc, req_creds keys not public, public_cards/card_tokens fields, FCM config (VAPID public key only), sessions model.
- **DEFERRED by owner (2026-12-20 22:45 Cairo: «قم بالتأجيل ولكن ضعها في الذاكرة»):** `app_config/adminAuth` (admin + staff emails, uids, labels) is readable by any signed-in visitor because index.html needs the emails for password-only sign-in. Planned fix when the owner asks: each admin/assistant types their email once per device (remembered locally), index.html signs in with that email, and `adminAuth` is removed from the public read list in the rules. Do not implement until the owner asks.
### Design
- All remaining native `confirm()`/`prompt()` in admin.html (38) and admin-market.js (10) → `_peConfirm` / `_pePrompt` (automatic conversion /home/claude/scripts/r72/dialogs.py; tone/title by wording: حذف→danger, حظر→danger ban, رفض/إغلاق→warn, تجميد→info, قبول/تأكيد/نشر…→gold). Contest flows re-tested (stub now defines `_peConfirm/_pePrompt/_peAlert`).
- Remaining `.members-table` tables (dashboard pending members/vendors, vendor reset requests, member resets, data changes) become cards on phones (≤720 px): thead hidden, each cell shows its column label (`data-label` set automatically by `window._tblLabel` + MutationObserver), actions full-width row. Desktop keeps tables. Dashboard vendor button «🔍 مراجعة الطلب».
- `.page-header` gets left padding so long titles/subtitles no longer run under the refresh button (fun page overlapped).
- Versions: admin r72 (stamp, `_peLazy` VER, admin-market.js marker), vendor r72 (build comment), `_REMOTE.admin/vendor` 'r72', app-ver r72. apply stays r67.
- Rules: /home/claude/out/firestore.rules (with comments) and firestore-r72.rules (no comments, identical to template minus comment/blank lines). Bracket balance + every called function defined (checked).
- Tests: /tmp/t70/t72.py 3/3 (crafted notification id not injected, table labels, thead hidden), notification panel node unit test (before fix injected / after safe), r70 suite 23/23, r71 11/11, contest admin 41/41, vendor 12/12, member 27/27; syntax 0 errors in admin/vendor/index/admin-market.

---
## DEFERRED ITEMS (owner decisions — do not implement until asked)
- **Hide admin/staff emails** (`app_config/adminAuth` publicly readable). Owner deferred on 2026-12-20 after r72. Plan: email typed once per device + password; then drop 'adminAuth' from the public `app_config` read list. Risk now: medium (emails exposed → phishing / password guessing; Firebase Auth rate-limits guessing).
- ~~Phase 3~~ done in r73 (see below). Possible follow-up: full visual pass of the logged-in member dashboard tabs (could not be rendered in the stub harness).
- After ~24 h from r68: compare Firestore Usage screenshot to measure read savings.

---
## r73 (2026-12-20) — المرحلة 3: بوابة الأعضاء وبوابة التجار
**Status:** PUBLISHED 2026-12-20 (owner said «نشر» at 23:10 Cairo; main fast-forwarded to r73-pending). No rules change.
- Owner: «قم بتنفيذ المرحلة الثالثة» (member + vendor portals design review; security review continues).
- apply.html and vendor.html now include the r70 UI kit (`<style id="pe-r73">` dialog CSS subset + `<script>` `window._ui` before `</head>`). Native dialogs converted with /home/claude/scripts/r72/dialogs.py: apply 20 (cancel order, deletion request, store cart/orders, market ads/negotiations incl. price prompt, proof-kind switch, contest unregister), vendor 4 (prize delivery, delete requests/offers). `window._proofKind` and `window._mstClearCart` became async (callers ignore return values).
- UI kit (all three files): danger dialogs start focused on «إلغاء» and Enter does not confirm a deletion.
- Vendor portal: nav tabs 4 equal columns (the 4th «نسيت كلمة المرور» was alone on a 2nd row); «⚙️ إعدادات» header button gold instead of red (red kept for «خروج»).
- Security (portals): offer card data attributes (`data-oid/vid/sname/otitle/odisc`) now `esc()` — before only `"` was stripped (single quotes / `&` passed; `discount` was not sanitized at all). Scan of template/concat HTML in both portals otherwise clean (titles/bodies of notifications rendered via textContent/esc).
- Logged-in dashboards could not be rendered in the stub harness (member waits for `_authReady`); visual review limited to the public screens + vendor dashboard header.
- Versions: apply r73, vendor r73 (build comments), admin r73 (dialog focus change), `_REMOTE.admin/apply/vendor` 'r73', app-ver r73.
- Tests: t_reg.py updated for styled dialogs 6/6, member contest 27/27, vendor contest 12/12 (stubs now define `_peConfirm/_pePrompt/_peAlert`), admin r70 23/23, r71 11/11, r72 3/3, contest admin 41/41; syntax 0 errors.

---
## r73b (2026-12-21) — إصلاح عاجل: زر «إرسال طلب العضوية»
**Status:** PUBLISHED 2026-12-21 (owner said «نشر» at 13:50 Cairo; main fast-forwarded to r73b-hotfix). r74-pending (admin split) is separate and still waiting; it must be rebased/merged on top of this hotfix before publishing.
- Owner (13:46, screenshot of the bottom of the registration form): «الزرار لا يعمل لإرسال الطلبات».
- Diagnosis: full simulation of `submitApplication` with stubbed Firestore completes every step (plate_index → phone_index → image fit → members → member_private → request_status → admin notification); the client code did not change in r72/r73 for this flow. Root problem found: every validation/server error is written to `#form-error`, which sits at the TOP of the form, and disappeared after 5 s — the user presses the button at the bottom and sees nothing.
- Fix (apply.html): `showError` scrolls the message into view, keeps it 9 s, and also shows the toast. The generic catch now names the failing step and Firestore code: «حدث خطأ… (رمز: <step> · <code>)» with steps start/check/phone/image/member (+ console.error). This tells us immediately if a server rule rejects a write (e.g. `member · permission-denied`).
- Versions: apply r73b (build comment), `_REMOTE.apply` 'r73b', app-ver r73b. No rules change.
## r74 (2026-12-21) — تقسيم لوحة التحكم (المرحلة الأولى من التقسيم)
**Status:** PUBLISHED inside r75 on 2026-12-21 17:48 Cairo (not published on its own).
- Owner: «قم بتقسيم لوحة التحكم، مع مراعاة عدم حدوث أي خطأ يسبب مشاكل تعطل العمل الحالي».
- Method (no logic changes — code moved verbatim by /home/claude/scripts/r74/split.py, dependencies checked with an acorn scope analysis /home/claude/scripts/r74/scope.js; acorn at /opt/npm-tools/node_modules/acorn):
  - **admin-store.js** (`PE-LAZY:store build r74`, sets `window.__peLazy_store`): the whole «متجر قطع الغيار» section of the module script (r17/r20, ~99 KB) inside an IIFE + the classic «المستندات المسلسلة» block (`_invOpen`, `_invHtml`, `_retCalc`, `_stockHtml`…, ~42 KB). Module bindings come from `window.__peM` (esc, jsq, logActivity, _fsCreate/_fsDelete/_fsGetCollection/_fsGetDocRaw/_fsPatch/_fsSet, _bumpCounter, _aFit, _IMG_MAX_IN, _stMoney) — all function declarations / consts never reassigned.
  - In admin.html at the old position: `_stMoney` stays (fun section + `_stMoneyX`), `window.__peM = Object.assign(...)`, and stubs (`__peStub = true`) for every `window._st*` / `_inv*` function: first call loads admin-store.js via `window._peLazy('store')` then calls the real function (errors → console). `loadStorePage` stub shows «تعذّر تحميل قسم المتجر» + toast on failure (same pattern as market). `_stRefreshBadge` (6 s after load) and `_stOnNotif` therefore load the store file in the background.
  - **admin-rules.js** (`PE-LAZY:rules build r74`): `window.FIRESTORE_RULES_TEMPLATE = \`…\`` (72 KB). Statistics page loads it on demand (`st-rules-display`), `copyFirestoreRules` (now async) loads it before copying. admin.html keeps the text `FIRESTORE_RULES_TEMPLATE` (comment + window refs) because index.html `_REMOTE.admin.mark` checks for it — do not remove.
  - **Rules source of truth is now admin-rules.js** (not admin.html). Generate rules files from it.
- Result: admin.html 1,105 KB → 897 KB (−19%); store/rules code only downloaded when used (store also prefetched by the badge 6 s after login).
- `_peLazy` VER r74; ALL lazy files must carry `PE-LAZY:<name> build <VER> ` and set `window.__peLazy_<name> = VER` — bump them together (market, store, rules).
- Not split (on purpose): fun/contest section (live contest), reports/bans section (entangled with admin session code — analysis showed 30 module deps), members/vendors core.
- Versions: admin r74 (stamp, VER), admin-market.js/admin-store.js/admin-rules.js r74, `_REMOTE.admin` 'r74', app-ver r74. apply/vendor stay r73.
- Tests: /tmp/t70/t74.py 6/6 (store not loaded at start, index marker kept, lazy store installs real functions, serial document renders, rules lazy for copy, market r74), smoke test of all 13 admin pages with no page errors, r70 23/23, r71 11/11, r72 3/3, contest admin 41/41; node --check on all lazy files.

---
## r75 (2026-12-21) — تعديل بيانات العضو: الهاتف واللوحة فقط (+ يتضمن تقسيم r74)
**Status:** PUBLISHED 2026-12-21 (owner said «نشر» at 17:48 Cairo; main fast-forwarded to r74-pending = r75). RULES CHANGED — owner asked to publish firestore-r75.rules.
- Owner (17:38, screenshot of «تعديل البيانات الشخصية»): «لا يمكن تعديل الإسم المسجل برقم عضويه، نهاية ما يمكن تعديله رقم الهاتف أو رقم اللوحات بعد مراجعة الإدمن أو المساعدين» + «الاسم مربوط برقم العضويه المسجل به».
- apply.html: edit form now has only new phone (Egyptian 11 digits 010/011/012/015, Arabic digits accepted, stored like registration `20` + number without 0, rejects the current number), new plate, optional new licence photo (proof). Name / model / year fields removed. Notice: «🔒 الاسم وبيانات السيارة مرتبطة برقم عضويتك ولا يمكن تغييرها… الهاتف أو اللوحة فقط… بعد مراجعة الإدارة».
- admin.html: `window._dcAllowed(k)` (phone, plate, license). Review table + modal show any other requested field struck through «غير مسموح — يُتجاهل». `approveMemberDataChange` applies a WHITELIST only (before: `{...pendingChanges}` was written as-is — a member could put any field such as status/subEnd/plan into pendingChanges and get it applied on approval). Phone: normalized, must be `201[0125]xxxxxxxx`, refused if used by another member/vendor (local lists) or in banned_phones; on success phone_index new key set and old key deleted. Approval notification shows the phone as 0xxxxxxxxxx and no longer lists `plateFree`.
- Rules (admin-rules.js → firestore-r75.rules): members — staff may apply/reject a pending change (onlyChanged phone/plate/plateFree/changeStatus/pendingChanges, changeStatus approved|rejected, pendingChanges = {}, phone unchanged or `^201[0125][0-9]{8}$`); member self-update: a new pendingChanges may contain only phone/plate/license. member_private — staff create/update licenseData while the member's changeStatus is pending. member_lic_req — staff may delete.
- Versions: admin r75 (stamp + lazy VER), admin-market/store/rules r75, apply r75, `_REMOTE.admin/apply` 'r75', app-ver r75. vendor stays r73.
- Tests: /tmp/t70/t75.py 5/5 (review marks ignored fields, member patch only phone+plate, phone_index written, duplicate phone refused, name-only request not applied), /tmp/t70/tedit.py (form has only phone/plate; short number refused; current number refused; valid → pendingChanges {phone:'2011…'}), t74 6/6, r70 23/23, r71 11/11, r72 3/3, contest admin 41/41, member 27/27, vendor 12/12, reg 6/6.

---
## r76 (2026-12-21) — تقسيم لوحة التحكم (المرحلة الثانية): البلاغات والحظر + إزالة الشعار المكرر
**Status:** PUBLISHED 2026-12-21 (owner said «نشر» at 18:36 Cairo; main fast-forwarded to r76-pending). No rules change.
- Owner (18:00): «قم بنقطة التقسيم، مع مراعاة المراجعة والتدقيق حتى لا يتسبب في حدوث أي مشكلة جديدة حيث إنني لن أستطيع اختبارها فعلياً».
- Script: /home/claude/scripts/r76/split_reports.py (same method as r74: verbatim move + acorn scope check + stubs).
- **admin-reports.js** (`PE-LAZY:reports build r76`, `window.__peLazy_reports`): the reports/bans UI — `_findAcc`, `_accName`, `_stLbl`, `openReportsAdmin`, `_rptSetTab`, `_renderReports`, `_rptClose/_rptDismiss/_rptFreeze/_rptBan`, `banAccount`, `unbanAccount`, `_appealDecide`, `_appealDelete`, `_manualBan` (~15 KB). Bridge deps via `window.__peM`: _banKeys, _rDate, _setRptBadge, _tsMs, _fsDelete, _fsPatch, _fsSet, esc, jsq, loadAll, logActivity. The file sets `window._renderReportsX = _renderReports` (used by admin-market.js); in admin.html it is a no-op until then (the reports panel can only be open after the file loaded).
- **Kept in admin.html on purpose** (needed at startup / synchronously): `window._bannedSet`, `_banKeys`, `window._isBannedPhone` (used by approveMember/approveVendor), `_tsMs`, `_rDate`, `_setRptBadge`, `window._loadReportsMeta` (badge + banned list at login).
- Stubs: every window function of the file loads it first (failure → toast «تعذّر تحميل قسم البلاغات»). `admin-market.js` → `window._rptClose` works through the stub.
- **Logo**: the same 64 KB base64 JPEG was embedded 3 times (login screen, nav bar, membership card preview). Now only the login copy holds it; nav + card `<img data-pe-logo>` get the same `src` from a tiny inline script placed right after the card image (card print reads `.card-logo-img` src — unchanged behaviour).
- Result: admin.html 899 KB → 756 KB in this step (1,105 KB before r74; −32% total).
- Versions: admin r76 (stamp, lazy VER), admin-market/store/rules/reports r76, `_REMOTE.admin` 'r76', app-ver r76. apply r75, vendor r73 unchanged.
- Tests: /tmp/t70/t76.py 9/9 (not loaded at start, banned-phone check still synchronous in main, lazy load installs real functions, panel visible, logos copied + decode, manual ban → styled confirm → members patch + banned_phones keys, market path `_rptClose` loads the file and closes the report), t74 6/6, t75 5/5, r70 23/23, r71 11/11, r72 3/3, contest admin 41/41, member 27/27, vendor 12/12, reg 6/6, smoke test of all admin pages (no page errors). All lazy files `node --check`; free identifiers of admin-reports.js are only globals (showToast, showLoading, closeSettings).
- Remaining big parts NOT split (by design): fun/contest section (live contest), members/vendors core, notification centre, login/session code.

## r77 (2026-12-21) — «مركز التواصل»: تذاكر الدعم + الرسائل المباشرة + التعميمات
**Status:** PUBLISHED 2026-12-21 (owner published firestore-r77.rules, then said «نشر» at 21:16 Cairo; main fast-forwarded to r77-pending).
- Owner idea (20:30): message box between admin and members/vendors (individual or group instructions; support/complaint/inquiry from members/vendors; individual or group notifications). Discussed names; owner answers: assistants reply to tickets = YES; member can reply to a DM = YES; image attachment = YES (phase 1); groups: pick one or combine several. Design mockup (Design canvas «مركز التواصل — Proton Egypt», 5 phone screens) approved: «مقبول، قم بالتنفيذ دون أي أخطاء».
- **Data model (Spark-friendly):**
  - `support/{autoId}` — one doc per conversation. `type` 'ticket' (member/vendor opens) | 'dm' (admin starts). Fields: kind 'm'|'v', owner (PEG-/SRV- pid), odoc (account docId), oname, cat (tech|complaint|question|suggestion|billing; 'dm' for DMs), subject, status open|prog|wait|done|closed, msgs[] {f:'u'|'a', n, t, i (support_img id or ''), at}, assignee, uUnread, aUnread, rate (1-5, member after done/closed), createdAt, updatedAt. Ticket no. shown = 'T-' + first 6 chars of id (uppercase). Max 60 msgs, 1500 chars per msg, 3 open tickets per account (client-side limit only — rules cannot count).
  - `support_img/{autoId}` {owner, img ≤210 KB base64 JPEG} — separate doc so the conversation doc stays small; read by owner (get) + staff.
  - `inbox/{autoId}` {target pid, title, body, by, grp (announcements id), read, createdAt} — one copy per recipient (fan-out), recipient can mark read / delete own copy.
  - `announcements/{autoId}` (staff only) — log of sent announcements {title, body, aud (summary text), count, sent, by, createdAt}; deleting one deletes all inbox copies (query grp) + their notifications (query data.grp).
  - Alerts reuse `notifications`: admin→member types comm_dm / comm_reply / comm_status / comm_ann (comm_ann carries data.grp); member/vendor→admin target 'admin' with data.type 'support'.
- **Rules (admin-rules.js template, r77):** supMsgOk / supOwnerOk / supMine / supCreateOk / supReplyOk + match support, support_img, inbox, announcements; restore list += support, support_img, inbox, announcements. Member reply = exactly one appended msg (size n+1, hasAll(prev), new msg not in prev, f=='u'), only fields msgs/status/uUnread/aUnread/updatedAt, status may only go wait|done → open, never on closed. Owner can also set uUnread=false, or rate once. Staff full access. Files: /home/claude/out/firestore.rules (comments) + firestore-r77.rules (no comments, pasted to owner).
- **Admin (admin-comm.js, lazy `PE-LAZY:comm build r77`, `window.__peLazy_comm`):** nav tab «💬 التواصل» (`data-page="comm"`, badge `comm-badge`), page `#page-comm` → `#cm-root`. Tabs: «تذاكر الدعم» (KPIs open/prog/wait/avg first response, filter chips, cards) · «الرسائل» (DMs) · «إرسال تعميم» (person search by name/pid/phone incl. Arabic digits → DM; or group: audience m/v/all + AND-conditions exp14 / expired (mutually exclusive) / unpaid + member model select + vendor category select; live «سيصل إلى N» + recipients preview; previous announcements list with delete). Thread = bottom sheet: messages, images (lazy get support_img), reply «إرسال الرد» (→wait) / «إرسال + تم الحل» (→done), status select, delete (images + doc). Admin append uses REST `documents:commit` with `appendMissingElements` (never overwrites member replies). First reply sets assignee = «الأدمن/مساعد — label». Sender name shown to members: «الإدارة» (admin) / «فريق الدعم» (assistant). Fan-out uses pool of 6 parallel writes with progress on the button. Weekly sweep (admin only, localStorage pe_comm_sweep): deletes READ comm_* notifications older than 14 days (content stays in inbox/support).
  - admin.html: bridge `__peM` += _FS_BASE, _FS_KEY, _fsFields, _fsVal, _fsQuery, _fsGetCollection, _fsGetDocRaw…; stub `window.loadCommPage`; `window._commBadge()` (1 aggregation read, 6.5 s after login); `window._commOnNotif()` called from the admin notification tick when a notification with type 'support' arrives (does NOT trigger loadAll — saves reads); showPage('comm') loads it; factory-reset + backup lists += the 4 collections.
- **Portals:** shared component `window.PEComm` (source /home/claude/scripts/r77/comm_portal.js, embedded verbatim at the end of apply.html and vendor.html — re-embed both when changed) + per-portal adapter `window._mCommApi` (apply module scope; imports arrayUnion, getCountFromServer) / `window._vCommApi` (vendor; `_fbArrayUnion`, `_fbCountQ` from initFirebase). Member tab «💬 الدعم» (`mdash-tab-comm-btn`, dot `mdash-comm-dot`, section `mdash-comm` → `mcomm-root`; `_mdashFix` keeps the grid even). Vendor 4th dash tab «💬 الدعم» (`dtab-comm`, badge `comm-badge`, `dc-comm` → `vcomm-root`; grid now 4 columns). Views: «صندوق الوارد» (announcements expand + mark read + delete; DMs) · «تذاكري» (new ticket button with x/3 counter, list) · new ticket (type chips, subject, details, one optional image compressed <200 KB) · thread (bubbles, images, reply + image, reopen on reply after wait/done, 5-star rating after done/closed). Badge on dashboard open = 2 aggregation reads; comm notifications set the dot and refresh the open section. Logout resets the component.
- Versions: admin r77 (stamp + lazy VER; admin-market/store/rules/reports bumped to r77 markers only), apply r77, vendor r77, `_REMOTE` admin/apply/vendor 'r77', app-ver r77.
- Tests: /home/claude/t77/portal_test.py (inbox read/delete, DM reply, ticket thread with image + XSS escape, reopen, rating, new-ticket validation + image) PASS, no page errors; /home/claude/t77/admin_test.py (load, open + XSS escape, reply via commit body check, status, group counts with conditions, announcement fan-out + log + delete, person search with Arabic digits, DM create, delete ticket + images, sweep) PASS; smoke.py (apply/vendor load offline, tabs present, vendor grid 4 cols); /tmp/chk.py all inline scripts OK; node --check all lazy files.

## r77b (2026-12-21) — مسودات «التواصل» لا تضيع عند إعادة فتح الصفحة
**Status:** PUBLISHED 2026-12-21 (owner said «نشر» at 21:46 Cairo; main fast-forwarded to r77b-pending). No rules change.
- Process slip: the r77b branch was pushed BEFORE the files were sent to the owner (told the owner). Always send files first.
- Owner (21:39): copied the announcement title, went back to the chat to copy the body → mobile reloaded the admin page and wiped what was typed. Owner approved the fix: «نفذ».
- admin-comm.js: drafts saved to localStorage `pe_comm_draft` (debounced 250 ms): compose state (mode, audience, conditions, model, category, chosen person, search text, title, body), current tab, open thread id, and per-thread reply drafts (`C.reps`). Restored on first `loadCommPage` (re-opens the same thread, toast «📝 تم استرجاع ما كتبته…»). Cleared after a successful send (compose) / reply (that thread) / thread delete. Kept max 7 days.
- admin.html: `window._commDraftResume()` 1.8 s after login: draft < 30 min old and the user is still on the dashboard → opens «التواصل» automatically; otherwise a toast reminds that a draft exists.
- Versions: admin r77b (stamp + lazy VER; all admin-*.js markers r77b, content of market/store/reports/rules unchanged), `_REMOTE.admin` 'r77b', app-ver r77b. apply/vendor stay r77.
- Tests: /home/claude/t77/draft_test.py (type title/body/audience + reply draft → reload → all restored, thread re-opened, toast; cleared after send) PASS; admin_test.py PASS; chk.py OK.

## r77c (2026-12-21) — «فتح تذكرة جديدة» كمعالج من 3 خطوات (بوابة الأعضاء، والمكوّن نفسه في بوابة التجار)
**Status:** PUBLISHED 2026-12-21 (owner said «نشر» at 22:03 Cairo; main fast-forwarded to r77c-pending). No rules change; admin unchanged (r77b).
- Owner (21:55, screenshot of the member new-ticket page): «قم بتنسيق هذه الصفحة». A first redesign (3 numbered cards on one page) was prepared on this branch but not published; owner then asked «هل يوجد تنسيق أكثر احترافية عالمي» → offered (1) 3-step wizard, (2) one page with world-class touches, + optional «حلول سريعة» per category; owner chose «نفذ رقم 1» (wizard only — quick-solutions NOT implemented).
- comm_portal.js `renderNew` = wizard (state `S.step` 1..3): header (back = previous step, «تذكرة دعم جديدة», «الخطوة n من 3 · …») + 3-segment progress bar.
  - Step 1 «بماذا نساعدك؟»: full-width option cards (icon, name, one-line description `CAT_D`); tap = select and go to step 2.
  - Step 2 «اكتب تفاصيل طلبك»: chosen-type pill («تغيير» → step 1), العنوان, الوصف (+ x/1500 counter, `unicode-bidi:isolate`), optional image (dashed drop area → thumbnail + تغيير/إزالة); inline field errors (`_fe`, red border + message, focus first bad field); sticky bottom button «التالي: مراجعة الطلب» (`.pcm-bar`, position:sticky inside the iframe — the shell nav bar is outside the iframe).
  - Step 3 «راجع طلبك قبل الإرسال»: summary rows (type, title, description, image) each with «تعديل»; sticky «إرسال التذكرة». `_create` re-validates and jumps back to the failing step.
- Same component re-embedded in apply.html and vendor.html.
- Versions: apply r77c, vendor r77c, `_REMOTE` apply/vendor 'r77c', app-ver r77c; admin stays r77b.
- Tests: portal_test.py (wizard: select → inline errors → fill + image → review → edit keeps data → back to step 1 → send) PASS, no page errors; screenshots of the 3 steps checked.

## r78 (2026-12-22) — اختبار التسجيل وزر الإرسال على آيفون وأندرويد + إصلاحات
**Status:** PUBLISHED 2026-12-22 (owner said «نشر» at 15:25 Cairo; main fast-forwarded to r78-pending). No rules change; admin unchanged (r77b).
- Owner (15:08): «قم باختبار التسجيل وزرار إضافة طلب علي أجهزة الآيفون و الأندرويد ، إذا وجد مشكلة قم باصلاحها».
- **How tested (no real devices here; WebKit/Firefox not installed and no network to install):** /home/claude/t78 — local http.server on :8765 serving the repo, the real index.html shell → blob-iframe portals, Firebase CDN modules replaced by an in-memory fake (/home/claude/t78/fake/firebase-*.js: app, auth, app-check, firestore with get/set/add/update/delete/query/where/onSnapshot/count/batch/arrayUnion/serverTimestamp). Chromium with Playwright device profiles iPhone 13, iPhone SE, Pixel 7, Galaxy S9+ (touch, UA, viewport, DPR).
  - reg_test.py (member): empty submit → error shown; fill name, Arabic-digit phone, model/year, plate boxes by typing; «📷 تصوير الرخصة» and «🖼️ اختيار من المعرض» both open the file chooser (camera with capture); 4032×3024 photo → «✓ تم تجهيز صورة الرخصة»; nothing covers the submit button (elementFromPoint); tap «📨 إرسال طلب العضوية» → success card + REQ ref; writes plate_index, phone_index, members, member_private, request_status, notifications; «تقديم طلب جديد» (location.reload in the blob frame) brings the form back. PASS on all 4 profiles.
  - vreg_test.py (vendor): empty submit → named missing fields; fill + category/gov/area; GPS «تحديد موقعي» with permission (and without → help + map option); tap «📨 إرسال طلب الانضمام» → «كود الطلب» box; writes vendors, vendor_req, request_status, notifications. PASS on all 4 + iPhone without location permission.
  - Static scan for JS features that break older iPhones (regex lookbehind, .at(), ??=, structuredClone, Object.hasOwn, findLast, toSorted, replaceAll, randomUUID, requestIdleCallback…): none unguarded in index/apply/vendor.
- **Found + fixed:**
  1. **iPhone auto-zoom:** every form field in apply/vendor was 13–15 px (fs_test.py lists them). iOS Safari zooms the page in when a field under 16 px is tapped and stays zoomed → the form looks cut and the submit button can end up off-screen. Fix: `<style id="pe-ios-zoom">` before `</head>` in apply.html + vendor.html: `@supports (-webkit-touch-callout: none) { input:not(checkbox/radio/range/file/hidden/.plate-c), select, textarea, #member-auth-wrap .fi { font-size:16px !important } }` — Apple devices only; Android/desktop unchanged (ios_sim.py injects the rule in Chromium to verify: 0 fields under 16 px, plate boxes stay 21 px). Note: on the narrowest iPhone (SE, 320 px) long select labels/placeholders get clipped a little (the native iOS picker still shows full names).
  2. **Stale error message:** after a failed attempt, the old red error stayed visible (up to 9 s member / 7 s vendor) while the corrected form was being sent. Now hidden at the start of a valid submit (apply `submitApplication`, vendor `submitVendorReg`).
- Versions: apply r78, vendor r78, `_REMOTE` apply/vendor 'r78', app-ver r78; admin stays r77b.
- Not testable here: real Safari/WebKit engine, real camera, App Check reCAPTCHA, real Firestore rules — owner should do one real submit from an iPhone after publishing.

## r79 (2026-12-22) — «حماية الحساب واستعادته»: سؤال أمان + كود استرداد (أعضاء وتجار)
**Status:** PUBLISHED 2026-12-22 (owner said «نشر» at 19:13 Cairo and confirmed firestore-r79.rules published; main fast-forwarded to r79-pending).
- Owner request (18:2x): self-service password recovery with no admin step. Decisions: both factors (question + recovery code); code shown once and «التالي» disabled until «نسخ الكود» pressed; question/answer/code never shown to admin (admin sees status only); mandatory setup screen on first login after update; old admin reset path kept for now (owner accepted that accounts locked out before enrolling still need manual approval); applies to vendors; Spark only. Owner approved mockups (Design artifact EAQsgNAh9QDJT9Jeid23XV) with «ابدأ».
- **Data (no Cloud Functions):**
  - `recovery/{m_<docId>|v_<docId>}` {kind, doc, pid, ah, ch, at}: ah = SHA-256('PE_REC_A|'+norm(answer)+'|'+docId), ch = SHA-256('PE_REC_C|'+code+'|'+docId). **No client read at all** (not even admin) → hashes can't be brute-forced offline.
  - `recovery_pub/{key}` {kind, doc, pid, q, cat, at}: question text + code date; `get` by any signed-in user (needed before login); admin/staff list/delete. Existence = «حماية الحساب مفعّلة».
  - `recovery_cnt/{key}` {n, d=dayNo}: 5 attempts per UTC day per account. `recovery_att/{key}` {kind, doc, pid, ph(last 7–9 phone digits), g(guess hash), m('a'|'c'), v, at}: no read.
  - Flow: guess is **written first** together with the counter (+1, ≤5, same batch, rules cross-check with getAfter) and the phone tail must match members/vendors.phone → then client tries `update {v:true}` which rules allow only if g == ah/ch and at < 10 min (this is the right/wrong check) → new password batch: `*_secrets/{doc}` {hash, updatedAt:serverTimestamp} allowed by `recReset()` (correct recent guess + att.g cleared in same batch + if code used, recovery.ch must change), att {g:''}, and for code mode recovery {ch:new, at} + recovery_pub {cat}. Hash change revokes all other sessions automatically (session rule compares proof to secrets hash).
  - Enrollment/changes: only the logged-in owner (`recOwner`: isMember/isVendor + docId + pid). Settings changes ask current password, verified server-side by re-binding the session doc with the typed hash (rules reject a wrong proof; existing session untouched).
- **Client:** shared component `window.PERec` (source /home/claude/scripts/r79/rec_portal.js) embedded in apply.html and vendor.html in its own `<script>` right before the r77 PEComm script. Adapters `window._mRecApi` (apply, before `_mCommApi`) / `window._vRecApi` (vendor, before `_vCommApi`): get, commit(batch with TS sentinel), hash=hashPass, lookup (public_cards / vendors query), verifyPass, fallback (old admin request, auto-sent), afterReset (fills login form + logs in; `window._recJustReset` skips an old pending temp password / mustChange), log (activity_log), notifyAdmin (notification «🔐 استعادة ذاتية لكلمة المرور»).
  - Gate: `PERec.gate(api)` 1.2 s after the dashboard is shown (member openMemberDashboard after terms + mustChange; vendor openDashboard). Cached per device in localStorage `pe_rec_ok_<kind>_<docId>`. Mandatory overlay (no close).
  - Answer matching `norm()`: lower-case, drop tashkeel/tatweel, أإآٱ→ا, ؤ→و, ئ→ي, ء removed, ة→ه, ى→ي, Arabic digits→Latin, drop spaces/punctuation. Code: 10 chars from ABCDEFGHJKLMNPQRSTUVWXYZ23456789 shown XXXX-XXXX-XX; input ignores case/dashes/spaces.
  - Entry points: member login link «نسيت كلمة المرور؟» → `window._mForgotStart()`; old member forgot panel + vendor reset section now start with «🛡️ استعادة فورية بسؤال الأمان أو الكود» (`_vForgotStart()`); no-protection accounts get «لم تُفعَّل حماية الحساب بعد» → one tap sends the old admin request.
  - Settings: member `#mrec-box` at top of «الإعدادات» (rendered in switchMemberDash); vendor `#vrec-box` at top of settings «كلمة السر» tab (openVendorSettings). Shows status, question, code date; «تغيير سؤال الأمان», «إنشاء كود جديد».
- **Admin:** member/vendor details modals show «حماية الحساب: ✅ مفعّلة / ⚪ غير مفعّلة بعد» via `window._recStatus()` (reads recovery_pub only; question not shown). Factory reset list += 'recovery_pub'. Backup does NOT include recovery_* (admin can't read hashes) → after a restore, users simply re-enroll.
- **Extra fix:** vendor toast (`#toast-msg`) kept intercepting taps after fading (opacity 0) → added `pointer-events:none` (found by the test: it covered the overlay's main button on iPhone SE).
- Rules: helper functions (recKey…recReset) placed right before `match /sessions` (defined before first use in *_secrets); match blocks recovery/recovery_pub/recovery_cnt/recovery_att before the catch-all in admin-rules.js; member_secrets/vendor_secrets create+update gained `|| recReset('m'|'v', id)`. Path ternaries avoided (explicit kind branches in recPhoneOk/recSecNow). Generated /home/claude/out/firestore.rules + firestore-r79.rules (1242 lines).
- **Tests** (/home/claude/t79): fake Firestore now applies writes as atomic batches with one request.time and calls a JS port of the r79 rules (rules.js: sessions, *_secrets, recovery*); recovery/recovery_att reads throw permission-denied.
  - m_test.py (iPhone 13, iPhone SE, Pixel 7, Galaxy S9+): login → mandatory gate (no close) → loose answer match → «التالي» disabled until copy → docs written → settings card → wrong/right current password → change question → forgot: wrong phone (no attempt used), wrong answer («متبقٍ 4»), correct answer with tashkeel/spaces → 8-char rule → secrets updated, att cleared → auto login → log + admin notification → code path: new code differs + copy gate → login → old code rejected → lock after 5/day → unprotected account → admin fallback request sent. PASS all.
  - v_test.py (iPhone 13, iPhone SE, Pixel 7): enroll, new code from settings, old code rejected, reset with new code, auto login, notification. PASS.
  - atk_test.py: reset without guess, guess without counter, counter reset, wrong-guess reset/verify, clearing guess alone, anonymous overwrite of hashes/question, reading recovery, code reset without replacing the code, replay → all denied; legit paths allowed.
  - Regression: t78 reg_test/vreg_test PASS on 4 profiles, t77 smoke + admin_test PASS.
  - Not testable here: real Firestore rules engine (logic mirrored by hand), real Safari clipboard. Known limits: successful verifications also count toward the 5/day; the shell's bottom nav (parent frame) stays visible above the overlay.
- Versions: apply r79, vendor r79, admin r79 (VER + build-stamp + all 5 lazy files), `_REMOTE` all 'r79', app-ver r79.

## r79b (2026-12-22) — إصلاح عاجل: إشعار «طلب استعادة كلمة المرور» عند الأدمن
**Status:** PUBLISHED 2026-12-22 (owner said «نشر» at 21:52 Cairo; main fast-forwarded to r79b-pending). No rules change; admin-only fix (apply/vendor stay r79).
- Owner (21:06, screenshot): tapped «فتح الطلب» on «🔑 طلب Reset كلمة المرور» (محمود PEG-334664, 18:49) → no confirm/credentials appeared; tapping again → «ℹ️ تم تنفيذ هذا الطلب بالفعل» → dead end while the member waits for a temp password. Exact cause not reproducible here (no access to live data); the old path relied on the cached member list and could end with only a toast and no way to issue a password.
- Fix (admin.html):
  1. `notifNavigate` member_reset_request: reads the member doc fresh from the server (`_fsGetDocRaw`); if the request is pending → confirm «تنفيذ وإرسال»; if not → confirm «لا يوجد طلب معلّق… هل تريد إنشاء كلمة مرور مؤقتة جديدة؟». Never a dead end.
  2. `resetMemberPassword`: refreshes data and deletes the notification FIRST, hides the loading overlay, THEN shows the credentials window (`window._lastCreds` kept); if the window can't open → `_peAlert` with the password (last resort `alert`).
  3. Member details modal: new admin-only button «🔑 كلمة مرور جديدة» (`#detail-reset-btn`, active members) → confirm → resetMemberPassword — issue a temp password any time without a request.
- Versions: admin r79b (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r79b', app-ver r79b; apply/vendor r79.
- Owner told to check «سجل النشاط» for «Reset باسورد» on PEG-334664 (if present, the first tap did change the password but the window was lost → just issue a new one).

## r79c (2026-12-22) — مراجعة إشعارات لوحة التحكم: لا إشعار بلا وجهة ولا تأخير
**Status:** PUBLISHED 2026-12-22 (owner said «نشر» at 22:42 Cairo; main fast-forwarded to r79c-pending). No rules change; admin-only (apply/vendor stay r79).
- Owner (22:24): «قم بمراجعة الاشعارات أنه لا يؤخر اي اشعار من الاشعارات التى تصل لوحة التحكم».
- Audit: every `target:'admin'` sender in apply/vendor/admin-store vs `notifNavigate` branches. Found:
  1. `market_pay` (طلب باقة سوق السيارات), `support` (تذكرة/رد دعم), `self_reset` (r79) had the «فتح الطلب» button but no branch → tap did nothing. Now: market_pay → market page tab «pays»; support → «مركز التواصل» tickets/active; self_reset → سجل النشاط + toast «لا يلزم إجراء». Any future unknown type → toast «للعلم فقط» (never silent).
  2. Vendor `reset_request`: only scrolled to a row if the vendor was in the cached list (stale cache → nothing). Now `_findFresh` + fresh `_fsGetDocRaw` → confirm «تنفيذ وإرسال» or «إنشاء كلمة مرور جديدة» → `approveReset` (same pattern as r79b members).
  3. `resetVendorPassword` / `approveReset`: credentials window now opens after the refresh (loadAll wrapped in try) with `_peAlert` fallback — same as r79b.
  4. Polling blind spot: the 30 s tick skipped re-reading when the unread COUNT was unchanged (full re-read only every 10th tick = 5 min). If the admin read/deleted one notification and a new one arrived meanwhile, the new one could be shown up to 5 min late. Now `window._notifDirty()` (resets `_nLastCnt`) is called after every local read/delete in the panel, `_dropNotif`, `deleteNotifByRef` → next tick re-reads. Polling interval unchanged (30 s, visible page only; instant re-check on returning to the tab).
- Versions: admin r79c (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r79c', app-ver r79c.

## r80 (2026-12-22) — «القواعد والتعليمات» الإصدار 2 (إعادة صياغة شاملة)
**Status:** PUBLISHED 2026-12-22 (owner said «نشر» at 23:22 Cairo; main fast-forwarded to r80-pending). No rules change. Only index.html (embedded `PAGES.terms` base64) + terms.html.
- Owner (23:14–23:18): had already pressed «نشر نسخة جديدة» in admin (terms version 2, 0/129 members, 0/9 vendors agreed) while the text was still the r66 text («الإصدار 1»). Asked for a professional, comprehensive rewrite covering everything in the app for members and vendors.
- New text (source /home/claude/scripts/r80/terms_body.html, same CSS/classes/scripts as before; `#store-soon` box and the hash `#v=N` version label kept): intro note + 14 sections — 1 التعريفات (التطبيق مستقل عن المصنّع، الإدارة، العضو PEG، التاجر SRV، الزائر) · 2 السلوك · 3 الحساب والأمان واستعادة كلمة المرور (8 أحرف، سؤال الأمان + كود الاسترداد مشفّران ولا تراهما الإدارة، الكود يظهر مرة ويُستبدل عند الاستخدام، 5 محاولات يومياً، إغلاق الجلسات الأخرى، الاستعادة عن طريق الإدارة لمن لم يفعّل الحماية، الإعدادات ← أمان الحساب، البصمة) + تحذير «الإدارة لا تطلب أبداً…» · 4 العضوية والاشتراكات (إثبات بالرخصة أو صورة أمامية باللوحة، البطاقة وصفحة التحقق، تعديل الهاتف/اللوحة بموافقة، المؤسسون، عدم الاسترداد) · 5 التجار (بيانات المتجر والموقع، العروض وصورها، تنفيذ الطلبات، الرعاية وتسليم الجوائز، مسؤولية الجودة) · 6 طلبات العروض والتقييمات · 7 سوق السيارات (باقات الزيادة والتمييز، صورة الرخصة والشاسيه للمراجعة فقط، التفاوض 3 محاولات، الزوار 3 طلبات يومياً) · 8 المتجر (كما هو) · 9 الفعاليات والمسابقات (الاشتراك الساري، تأكيد الحضور قبل السحب بـ5 دقائق، السحب العشوائي المباشر، الجائزة شخصية، الاستبعاد وإعادة السحب) · 10 حاسبة الصيانة وصفحة الطوارئ (تقديرية، أرقام 123/122/128) · 11 الدعم والرسائل والإشعارات · 12 الخصوصية (التشفير، الموقع الجغرافي بإذن، الجهات الرسمية وفق القانون، الحذف) · 13 المخالفات والاعتراض (تجميد/حظر، اعتراض مرة لكل قرار) · 14 حدود المسؤولية والقانون المصري.
- Versions: app-ver r80 (index.html only); portals/admin unchanged (apply/vendor r79, admin r79c).
- Note to owner: anyone who agreed to version 2 between 23:14 and the r80 deploy agreed to the old text → if the admin counter shows >0 after deploy, press «نشر نسخة جديدة» once more (version 3).

## r80b (2026-12-23) — خفض قراءات لوحة التحكم + توزيع القراءات حسب المجموعة
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 04:54 Cairo; main fast-forwarded to r80b-pending). No rules change; admin-only.
- Owner (04:49, screenshot): admin reads counter 10,901 «هذا الجهاز» (21.8% of 50K) — «العداد يزيد زيادة سريعة».
- Found: every `loadAll` (quick or full — triggered by new request notifications, every approve/reset action, page reloads) calls `updateStats` → `_refreshSubsBadge` which read **all payment_proofs ever** (grows forever) just to show the pending badge, and `_loadReportsMeta` which re-read banned_phones + reports + ban_appeals in full every time.
- Fix: `_refreshSubsBadge` → one aggregation count (`window._fsCount('payment_proofs', status==pending)`); the subscriptions page still loads the full list itself when opened. `_loadReportsMeta(force)` → at most once per 10 min (`window._rptMetaAt`); opening «البلاغات» (admin-reports.js) calls it with `true`.
- Diagnostics: the fetch wrapper now also stores reads per collection per quota-day in localStorage `pe_rbc_pe_reads_<day>` (count queries labelled «<col> (عدّ)»); the dashboard counter shows «🔎 أكثر الاستهلاك اليوم: …» (top 6). Old days pruned (keep 3).
- Owner then sent Firebase console screenshots (04:51): whole project 10K reads / 24 h (≈ all from the admin device), peaks ~2.6K at 19:00 and ~3.4K at 00:00 (release reloads). Query Insights: `members` full collection 34 executions = 4,104 reads (largest), request_status 572, phone_index 512, public_cards 507 (4 public syncs each), vendors 385, offers 204; reports/banned_phones 48 executions (empty), notifications count 79.
- So the main cost = full `loadAll` (all members) 34×/day: every admin open + any refresh after the 30-min stale window. Fix: stale window 30 min → **3 hours** (`loadAll` `_full` condition). Pending items are still tracked by the quick refresh (`_LT_Q` queries + touched docs); long-press (3 s) on the refresh button still forces a full reload; writes that create docs still mark the collection dirty → full.
- Unchanged by design: notification poll = 1 count read / 30 s while visible (~120/h).
- Versions: admin r80b (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r80b', app-ver r80b.

## r81 (2026-12-23) — دليل قطع غيار Gen2 + استيراد منتجات المتجر من ملف
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 07:55 Cairo; main fast-forwarded to r81-pending). No rules change (store_items create/update rules already allow any fields for the admin; `quality` is a new optional field).
- Parts guide (Claude Sheet «دليل قطع غيار Gen2», https://claude.ai/artifact/9a8FWtFPgehadiGaDZBZ8X): sheet «الدليل النهائي» = 92 verified parts (status ✅/🟢/⚠️/🟡/⏳ + store decision); «ملخص التدقيق» = PDF numbers corrected (crank PW810614, thermostat PW911212, top hose PW827210, fuel pump PW823172, rear engine mount PW820071/MB691238, front arm bushes MB808909/10) and wrong community numbers (MR131420, PNB492, Bosch BP339, MD185215); «بيانات المتجر» = 160 store products (67 أصلي = Proton/Mitsubishi number for Gen2, 93 After Market = other brands or parts from other cars), price/qty empty, «ظاهر للأعضاء»=لا. Owner rules: Gen2 = Campro Persona (4G92 parts don't count), radiator 2 fans in Egypt, ABS brake master = Lancer 7/8, engine oil 10W-40 / 5W-40 only (no 30 viscosity), tyre 195/60 R15.
- admin-store.js: `window._stImport()` (file picker .csv/.xlsx) → `window._stImportRun(file)`. CSV parsed locally (`_stCsvParse`, quotes, `,`/`;`/tab, BOM); .xlsx via SheetJS 0.18.5 from cdnjs loaded on demand (sheet «بيانات المتجر» else first). Header row found by «اسم المنتج» + «رقم القطعة»; columns matched by contains: النوع, القسم (must be one of `_ST_CATS` else «أخرى»), الموديلات (maps Gen-2/Persona/برسونا… to `_ST_MODELS`), الوصف, ملاحظة, السعر, الكمية, ظاهر (نعم/لا). Arabic digits accepted. desc = «النوع: …» + الوصف + الملاحظة; `quality` field = النوع.
- Match existing product by normalized name + partNo → patch (price/stock only if given; stock change logged `adjust` «استيراد من ملف»); else create (stock = qty or 0, opening move). Visible only if price > 0 and ظاهر=نعم (existing: keeps current visibility if the cell is empty). Duplicate rows in the file ignored. Max 500 rows, 3 MB. Confirm dialog shows counts first; one activity-log entry.
- Button «📥 استيراد من ملف» in the products filter bar (admin only, next to «🧾 جرد المخزون»); `_stImport`/`_stImportRun` added to the lazy stub list in admin.html.
- Versions: admin r81 (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r81', app-ver r81.
- **r81 update (same day, before «نشر") — owner: "الملف ممل في القراءة من الموبايل" + "فقط اسم الجزء والبارت نمبر الأصلي كمرجع" + "لماذا لا توحد المسمى للصنف ويمكنك التفرع أسفل منه":**
  - Guide data unified: one entry per part (source /home/claude/scripts/guide2/data.py — 91 parts, 79 showable, 158 options; O أصلي / A After Market / M After Market مجرب). Mobile guide page (HTML artifact «دليل قطع غيار Gen2», https://claude.ai/artifact/QKwYHKfnLyQ2utu57r4uwQ): one card per part = name + original number (copy button) + status + options listed under it; search by name/any number, section chips, filters أصلي / After Market / لم تتأكد.
  - Sheet «بيانات المتجر» replaced by the GROUPED format (158 rows, 79 parts): القطعة | الرقم الأصلي | النوع | الماركة / رقم البديل | القسم | الموديلات | السعر | الكمية | ظاهر | ملاحظات. Part name/ref/section/models only on the first option row; the next rows leave them blank (= same part). Banded per part, dropdowns for النوع and ظاهر.
  - Store data model: new optional fields on `store_items`: `grp` (part name), `ref` (original number), `vtype` (أصلي / After Market / After Market (مجرب)), `brand`. `name` = `grp – أصلي` or `grp – <brand>` (`_stComposeName`) so carts, orders, invoices and reports keep working unchanged; `partNo` = brand number (or ref for أصلي). Items without `grp` behave exactly as before.
  - Import (`_stImpRows`): detects the grouped header («القطعة» exact + «الماركة») and fills down part/ref/section/models from the row above; default models Gen-2 + Persona; old flat format («اسم المنتج» + «رقم القطعة») still accepted. Match key = composed name + partNo (= part + type + brand).
  - Admin editor: new fields الصنف / الرقم الأصلي / النوع / الماركة (`st-ed-grp/ref/vt/brand`); when الصنف is filled the product name is composed automatically and read-only (`window._stCompose`, added to the lazy stub list). Product list sorted by part, أصلي first; search covers grp/ref/brand.
  - Member store (apply.html): products with the same `grp`+`ref` show as ONE card: part name, «الرقم الأصلي», أصلي/After Market tags, «من X ج.م», «اختر من N خيارات». Tap → sheet `window._mstOpenGroup(key)` listing each option (badge, brand/number, note, price, stock, «+ أضف»). Search covers part, ref, brand, partNo. Tested in headless Chrome with 158 sample items (80 cards, add-to-cart OK, no overflow at 390 px).
  - Versions: apply r81 (build comment + `_REMOTE.apply.ver` 'r81'); admin stays r81.

## r81b (2026-12-23) — إصلاح زر «استيراد من ملف»
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 08:05 Cairo; main fast-forwarded to r81b-pending). No rules change.
- Owner (08:03, screenshot): pressing «📥 استيراد من ملف» → «تعذّر قراءة الملف: _ST_CATS is not defined».
- Cause: in r81 the import code was appended at the END of admin-store.js, after the closing `})();` of the store IIFE (and after the documents IIFE), so it ran in global scope and could not see the section's private constants/helpers (`_ST_CATS`, `_ST_MODELS`, `_fsSet`, `_fsPatch`, `_stMove`…). The r81 node test had defined those names itself, so it missed this.
- Fix: the whole import block moved inside the store IIFE (just before its `})();`, after `_stPrintStock`). Nothing else changed. Nothing was written by the failed attempt (it failed while reading the file, before the confirm).
- New check used: run the REAL admin-store.js in a node `vm` sandbox with `window.__peM` stubs, then call `window._stImportRun` with the grouped CSV → confirm shows 158 new / 0 visible, 158 `store_items` writes, toast «✅ تم استيراد 158 منتج». Lesson: test lazy-file code through its real file scope, not by extracting functions.
- Versions: admin r81b (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r81b', app-ver r81b. apply stays r81.

## r81c (2026-12-23) — إشعار «طلب Reset كلمة المرور» للعضو يفتح التنفيذ من جديد
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 08:17 Cairo; main fast-forwarded to r81c-pending). No rules change. admin only.
- Owner (08:13, screenshots): member وليد PEG-170324 sent a password reset request; tapping the notification «🔑 طلب Reset كلمة المرور» only showed «ℹ️ هذا الإشعار للعلم فقط» and opened the members page.
- Cause: in `window._openNotif` (admin.html) the r79c catch-all branch «known types list → else للعلم فقط» sits BEFORE the `member_reset_request` branch, and its list of known types did not include `member_reset_request` → that type always hit «للعلم فقط» (since r79c, 2026-12-22). Checked every other `type === …` branch in the handler: all are in the list; only this one was missing.
- Fix: `member_reset_request` added to the list, so the r79b flow runs again (fresh read of the member → confirm «تنفيذ وإرسال» → `resetMemberPassword`).
- Workaround until published: الأعضاء → search the member → open him → reset password button.
- Versions: admin r81c (VER + build-stamp + 5 lazy files), `_REMOTE` admin 'r81c', app-ver r81c.

## r82 (2026-12-23) — نسخة تجريبية مجانية + قائمة فحص بعد النشر + أول تقسيم (الإحصائيات)
**Status:** PUBLISHED 2026-12-23 (tested by the owner on staging 13:07–13:18: admin login, statistics, log, member sign-up → notification → approve → member login → protection → card; owner said «قم بالنشر» at 13:22 Cairo).
- Owner (08:36–08:39) asked for an app assessment, then: «قم بتنفيذ الخطوات الثلاثة، ولكن قم بأخذ الحيطة أن التطبيق مجاني بلا اشتراك».
- **1. Staging (free):** second Firebase project on Spark (owner creates it: `proton-egypt-staging`; Firestore production mode; Auth: Anonymous + Email/Password; admin user in Auth + `admins/{uid}` {role:'admin', label} + `app_config/adminAuth` {email}; rules = same production rules via admin «الإحصائيات ← 📋 نسخ القواعد»; web app config sent back to me). Never Blaze/Upgrade.
  - `tools/make_staging.py` builds `staging/` (served at https://protonegypt.github.io/Proton-Egypt/staging/) from the repo files: swaps the 6 Firebase config values (from `tools/staging_config.json`, not committed until the owner sends them), site URL → /staging/, App Check off (provider constructor throws inside the existing try), every localStorage/sessionStorage key namespaced `stg:` through a Proxy injected first in <head> (same origin as production → real sessions untouched; tested: Object.keys/length/clear/removeItem all work on the namespace only), red bar «🧪 نسخة تجريبية», noindex, 🧪 in titles, manifest name «Proton Egypt — تجريبي». The base64 pages in index.html (emergency, terms) get the same treatment. Fails if any production identifier survives.
  - Limits of staging: no FCM push (no VAPID in the staging project) — fine for testing; composite-index queries may ask once for an index link in the console.
  - Workflow from now: rNN-pending → build staging → push (staging/ folder only changes on main, production files untouched) → owner tests with the checklist → «نشر» → production.
- **2. Checklist:** Doc «قائمة فحص بعد النشر — Proton Egypt» (https://claude.ai/artifact/2cV33XmafsdxnjNhoYF1LE): when (staging before «نشر», production right after), admin 4 checks (build stamp + login, open newest notification, members/vendors/store, entertainment contest intact), member 3, vendor 1, «جرّب هذا تحديداً» line in every release message, failure → «رجوع» (roll back to the last good release in ~2 min).
- **3. First split:** «الإحصائيات» page (`loadStatistics`) + security report (`loadSecurityReport`) moved verbatim (top level, same global scope as before) from admin.html to new lazy file `admin-stats.js`; admin.html keeps stubs (`__peStub`) that call `_peLazy('stats')`. `copyFirestoreRules` stays in admin.html. admin.html 8654 → 8513 lines. Tested: vm run of the real file (counts filled), browser run with the real `_peLazy` + stubs (loads r82 file, replaces stubs, security report renders), all admin.html script blocks pass `node --check`.
  - Next candidates (each through staging): subscriptions page (intertwined with approve flow — careful), entertainment section only after the running contest is closed, member portal (apply.html) parts later.
- Versions: admin r82 (VER + build-stamp + now 6 lazy files incl. stats), `_REMOTE` admin 'r82', app-ver r82. apply stays r81.

- **Staging project created by the owner (12:23–13:01):** `proton-egypt-staging`, Spark (no Analytics, Gemini irrelevant), Firestore (default) in Europe, production mode, no backups (Blaze-only — skipped). Auth: Anonymous + Email/Password (email link off). Admin user `admin@staging.test`, UID `aHULneIF5HNvVAmucVK3iKzRSZn1` → `admins/{uid}` {role:'admin', label:'أدمن', email} + `app_config/adminAuth` {email}. Rules = production rules pasted from admin «📋 نسخ القواعد». Web app «staging» registered; its config is in `tools/staging_config.json` (public web config, same kind as the production one in the code).
- Staging built from r82 (`python3 tools/make_staging.py` → 19 files, no production identifier left) and pushed to `main` as the `staging/` folder only — production files on main untouched (still r81c).
- **r82 addition (13:20, before «نشر") — owner: «تصميم احترافي جميل عالمي لصفحة تم تفعيل التحقق»:** the account-protection success screen (`doneStep` in the shared recovery module, apply.html + vendor.html) redesigned: animated gold SVG shield with a green check drawn in, pulsing rings + sparkles (off under prefers-reduced-motion), «حماية مفعّلة» pill, title, two layer cards (🔐 سؤال الأمان = the member's own question · 🔑 كود الاسترداد — محفوظ لديك) with ✓, a numbered «إذا نسيت كلمة المرور يوماً» 3-step box, footer «الإعدادات ← أمان الحساب», same single button behaviour (close → o.next). The other success screens (question changed / new code / password changed) get the same shield header automatically. Tested in headless Chrome at 390 px (no overflow, no errors); both files pass node --check.
  - Versions: apply r82 + vendor r82 (build comments + `_REMOTE` ver).

## r83 (2026-12-23) — تقسيم صفحة «الاشتراكات» من لوحة التحكم
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 13:47 Cairo; staging had r83 from ~13:40).
- Owner (13:30): «قم بذلك الآن» (next split = subscriptions page).
- Moved verbatim to new lazy file `admin-subs.js` (IIFE, 'use strict' as in the module; module-local helpers come from the `window.__peM` bridge: _FS_BASE, _FS_KEY, _PLAN_DEFAULTS, _bumpCounter, _fsAuthHeaders, _fsCreate, _fsGetDocRaw, _fsParseDoc, _fsPatch, _fsPatchDel, _fsSet, esc, jsq, loadAll, logActivity):
  - plan-change modal `_spOpen/_spPick/_spSetM/_spCalc/_spSave`
  - page: `loadSubscriptionsPage, saveFeatures, savePlans, loadPaymentProofs`
  - `_plSet, _plPreview, _subsTab, _subsFilter, _subsAccounts, _renderSubsKpis, _renderSubsPeople`
  - payment proofs: `viewPaymentImage, approvePaymentProof, rejectPaymentProof`
- STAYS in admin.html (used by approve flows, lists, badges, market/store): `_PLAN_DEFAULTS, _PM_T, _pm*, _plMode, _plSetMode, _plCalc, _plPriceText, _cour*, _getFeatures, _getPlans, _addMonths, _tsDate, _bumpCounter, _subFieldsOnApprove, _subNote, _subBadge, _vQkMigrate, _fsPatchDel, _subState, _plCounts init, _setNavBadge, _refreshSectionBadges, _refreshSubsBadge`.
- admin.html keeps `__peStub` stubs for the 18 moved window functions → `_peLazy('subs')`. admin.html 8513 → 8207 lines.
- Checks: dependency scan (every moved name's callers; every free identifier bridged or global), vm run of the real file calling 11 functions with stubs (no ReferenceError), all admin.html blocks `node --check`.
- Versions: admin r83 (VER + build-stamp + 7 lazy files incl. subs), `_REMOTE` admin 'r83', app-ver r83.
- Staging test asked: الاشتراكات page (tabs, plans, payment proofs), «تغيير الخطة» from a member card, approve a member (uses core _subFieldsOnApprove).

## r84 (2026-12-23) — المتجر في لوحة التحكم: تقسيم حسب القسم والقطعة
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 15:01 Cairo; staging had r84 from ~14:42). Also 14:56: guide data renamed «سير الدينامو / المروحة» → «سير مجموعة الإدارة» and «شداد سير المروحة» → «شداد سير مجموعة الإدارة» (owner: no "fan belt" name in Proton); app items must be renamed by hand (import matches by name).
- Owner (14:39, screenshot of the flat list of 178 items): «لماذا لم تقوم بتقسيم الأجزاء حسب النوع داخل المتجر لوحة التحكم الادمن لتسهيل الأمور».
- `admin-store.js` `_stRenderItems` rewritten (display only — no data, rules or member-store change):
  - New chip bar of sections (`_ST_CATS`, with counts) above the list → `window._stSetCat(c)`; `window._stCatFlt` (default 'all').
  - List grouped by section header (`.st-cat-h`), then one card per part (key grp+ref) showing: name, original ref, option count, total stock, visible x/y, first option image. Tap → open/close (`window._stToggleGrp`, state in `window._stOpenGrp`); search auto-opens all.
  - Options inside: badge أصلي / After Market (· مجرب), title = brand (or part number for original / «ماركة غير ثابتة»), price, stock, cost, hidden. Tap → existing editor.
  - «＋ خيار» on each part opens the editor pre-filled (grp, ref, cat, models, vtype After Market): `_stEdit(id, pre)`; `v()` falls back to `pre` only for a new item.
  - Items without grp are shown as single cards as before. Stock filters (الكل/منخفض/نفد), جرد, استيراد unchanged.
- admin.html: CSS `.st-cats .st-cat-h .st-grp .st-grp-h .st-grp-add .st-grp-b .st-sub .st-vt`; stub list += `_stSetCat, _stToggleGrp`.
- Test: real admin-store.js in Chrome with 168 rows from store_grouped.csv → 82 parts in 8 sections, section filter, open/close, search, no page errors, no horizontal overflow at 390 px.
- Versions: admin r84 (VER + build-stamp + all 7 lazy files), `_REMOTE` admin 'r84', app-ver r84.

## r85 (2026-12-23) — الاستيراد يتعرّف على الخيار بعد تغيير اسم القطعة + تنظيف المكرر
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 15:15 Cairo; staging had r85 from ~15:10).
- Owner (15:03, staging screenshot): after importing the new file both «سير الدينامو / المروحة» and «سير مجموعة الإدارة» (and both tensioner names) appear. Cause: import matched existing items by name + part number only, so a renamed part became new items.
- `admin-store.js` `_stImportRun`:
  - Always reloads items before matching (old `if (!window._stItems)` never ran because `_stItems` starts as `[]`).
  - New stable key `_stImpSKey(o)` = section | original ref | original/aftermarket | brand | partNo (only for grouped items with a real ref, not «—»). If the name key misses, the row updates the single existing item with the same stable key (rename in place). Unique on both sides, never claims an item twice.
  - After import: items with the same stable key as a file row but another name, not updated, stock ≤ 0 → second confirm «🧹 أسماء قديمة مكررة» lists them → delete (store_items + images + costs), logged.
- Test (node vm, real file, 167-row CSV): DB with old names only → 167 updated, 4 renamed, 0 new; DB with old+new (the owner's state) → 0 new, 4 old duplicates offered and deleted; same file again → no changes, no cleanup prompt.
- Versions: admin r85 (VER + build-stamp + 7 lazy files), `_REMOTE` admin 'r85', app-ver r85.

## r86 (2026-12-23) — تنظيف الخيارات القديمة بعد الاستيراد (أوسع)
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 15:32 Cairo; staging had r86 from ~15:25). Lesson noted with the owner: test data-changing features against the real production state (178 items vs 167 in file was visible), not only a clean file.
- Owner (15:24, production screenshot after importing with r85): «سير مجموعة الإدارة» 3 options and tensioner renamed OK, but «سير الدينامو / المروحة» still shows 1 option. Cause: production had items from earlier imports (before the brand unification, e.g. «RIBPOWER 6PK1675» now a generic option; production had 178 items vs 167 in the file), whose stable key matches nothing in the new file, so r85 neither renamed nor offered them.
- `_stImportRun` cleanup list now = grouped items, not updated by this import, stock ≤ 0, AND (same stable key as a file row, OR same part name as a file part, OR same section + real original ref as a file part). Confirm title «🧹 خيارات قديمة», lists up to 25 names; delete only on «حذف». Parts not in the file at all (added by hand) and anything with stock are never offered.
- Test (node vm, real file): previous 3 cases unchanged; production-like DB (old RIBPOWER belt option, old RHINO clutch option, a manual part, an old option with stock 3) → only the RIBPOWER and RHINO items offered/deleted.
- Versions: admin r86 (VER + build-stamp + 7 lazy files), `_REMOTE` admin 'r86', app-ver r86.

## r87 (2026-12-23) — لوحة الفيوزات في بوابة الأعضاء (للمشتركين)
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 17:35 Cairo; tested on staging: Gen-2 engine boxes 1 & 2, interior, Saga «قيد التجهيز»).
- Owner: build a full fuse-box section in the member portal, same style as StartMyCar's interactive diagrams (realistic box, every fuse/relay in its real place, tap → highlight + line + card with number, type, amp badge, icon, function), Arabic + English, 3D look, **subscribers only**, **linked to the member's registered car model/year**. Owner approved the prototype at 17:04 («هذا النموذج ممتاز… أكمل الباقي»). Satria is never needed (not sold in Egypt). Saga: only generations sold in Egypt.
- Egypt model years lag Malaysia ≈2 years — StartMyCar's 2004/2006 Gen-2 engine-box numbering does NOT match the Egyptian manual; the Egyptian Arabic owner's-manual pages (owner photos) are the primary source.
- New lazy file `fuse.js` (marker `PE-LAZY:fuse build r87 `, sets `window.__peLazy_fuse='r87'`, exposes `window.PEFuse.mount(root, member)`); data + own SVG drawing (not copied images): gradients, drop shadows, extruded relays, glossy fuses, J-case/cartridge fuses, B+, fuse puller, fullscreen, search (Arabic-normalised), AR/EN toggle, list under the drawing, safety note.
  - Boxes: `gen2_e1` engine box 2006–early 2008 (33 fuses incl. spare 30–33, 12 relays; Egyptian manual only), `gen2_e2` engine box 2009–2016 (31 fuses, R1–R14; manual = StartMyCar 2013, 31/31), `gen2_in` interior (14 fuses; manual = StartMyCar).
  - Car mapping from `member.model`/`member.year`: Gen-2 ≤2008 → e1 (2008 shows a warning to compare), ≥2009 → e2; both versions selectable by chips. Persona ≤2016 (CM) → e2 + interior (StartMyCar Persona 2008 & 2013 identical to Gen-2 2013). Persona ≥2017 (BH), Saga, others → «قيد التجهيز» card asking for photos via «الدعم».
  - Source data / review table: sheet «فيوزات Gen-2» in the parts workbook (artifact 45691f2f…); build scripts in /home/claude/fuse (gen2.py, build_data.py, fuse_src.js).
- `apply.html`: new tab «🔌 الفيوزات» (`mdash-tab-fuse-btn`) + section `mdash-fuse/#fuse-root`; `switchMemberDash` calls `window._fuseOpen()`; `_fuseOpen` blocks when `_memberSubExpired()` (shows `_memberSubBlockMsg()` + button to settings), else fetches `fuse.js?v=r87` (no-cache then reload, marker check, same base logic as admin `_peLazy`) and mounts.
- No Firestore reads/writes, no rules change. Free (Spark) — static file.
- Pending data: Saga BLM (Egypt 2018–2020) and Saga VVT (Egypt 2021+) engine boxes (printed on box cover only) and BLM interior; Saga VVT interior is in the official 2023 manual (19 fuses). Persona BH (2017+). Owner will get photos from members.
- Versions: apply r87 (line-2 build + `_REMOTE.apply.ver`), app-ver r87. Admin unchanged (r86).
- r87 fixes on staging (17:20–17:35):
  - Staging 404 for fuse.js: the staging push restored only tracked files from the stash (`git checkout stash@{0} -- staging/` skips NEW untracked files). Fixed by adding staging/fuse.js. **Lesson:** when a release adds a new file, check `git ls-tree origin/main staging/` for it after pushing staging.
  - Owner: interior-box Arabic names had mistakes → Arabic now follows the Egyptian manual wording exactly (1 الإنذار الاحتياطي، 2 وحدة التحكم في الإنذار، 3 الوسادة الهوائية، 4 مثبّت السرعة، 5 ECU، 6 الإشارات، 7 مزيل الضباب، 8 الولاعة/مقبس، 9 الراديو، 10 مساحات وغسالة أمامي، 11 خلفي، 12 فاضي (no amp in the manual), 13–14 الإنذار). Sheet «فيوزات Gen-2» updated. Saga member sees «قيد التجهيز» (works).

## r88 (2026-12-23) — رسالة «جاري العمل» للموديلات اللي لسه ماخلصتش
**Status:** PUBLISHED 2026-12-23 (owner said «نشر» at 17:55 Cairo). Owner also asked to drop the "data from the owner's manual" paragraph from the post (done in chat).
- Owner (17:52): the «قيد التجهيز» card looked like an error → replace with a warm «جاري العمل على لوحة فيوزات <الموديل السنة>» card (spinning gear, gold title, text that the team is preparing it with the same accuracy as Gen-2/Persona and it will appear automatically, plus a help box asking for a photo of the inside of the fuse-box cover via «الدعم»). Also wrote the announcement post (Gen-2 2006–2016 both engine-box versions, Persona 2008–2016, interior box; Saga and others in progress; subscribers only; "family" tone) — post text is in the chat only.
- Files: `fuse.js` (r88, only the not-ready card + CSS), `apply.html` (`_fuseOpen` expects r88; line-2 build r88), `index.html` (`_REMOTE.apply` r88, app-ver r88). No new files, no rules change.

## r89 (2026-12-23) — العلبة الداخلية للساجا
**Status:** PUBLISHED 2026-12-23 (owner said «قم بالنشر» at 19:56 Cairo without a staging test — his test members are registered on other models).
- Owner (19:51) sent a member photo (support ticket «صندوق فيوزات ساجا 2020 flx») of the yellow label on the interior fuse-box cover, Saga 2020 (Egypt). Its 19 fuses match Proton's official Saga owner's manual (Feb 2023, driver-side box table 1–19) one by one: left column 1–10, right column 11–17, an empty slot, then 18–19. **Only difference:** fuse 6 Audio = **15A on the car label**, 10A in the manual → app uses the label (15A).
- `fuse.js` r89: new box `saga_in` (own drawing, 2 columns), 5A mini colour (#c9a06a) + legend; CARS.saga = Saga **2018 → now** (Egypt imports since 2018 per paultan; owner to confirm 2018–2019) with `engine:null` → the engine tab shows «جاري العمل على علبة فيوزات الموتور» inside the stage; default tab = interior when no engine box; list/legend hidden when no box; Saga < 2018 → full «جاري العمل» card. Removed the source sentence (manual/StartMyCar) from the in-app note (owner removed the same idea from the post).
- `apply.html` `_fuseOpen` expects r89; line-2 build r89; `index.html` `_REMOTE.apply` r89, app-ver r89. No new files, no rules change.
- Still needed: Saga engine box (printed on the inside of the engine-box cover), Persona BH (2017+).

## r90 (2026-12-23) — نسخ واضح + قفل الإغلاق/الدخول حتى النسخ + الشاشات تفضل مفتوحة
**Status:** PUBLISHED 2026-12-23 (owner 20:13: «قم بالمراجعة واكتشاف الأخطاء ثم قم بالنشر إن لم تجد أي خطأ»).
- Review before publish found and fixed 2 issues: (1) copy now runs the synchronous textarea/execCommand copy first (inside the tap) and then the Clipboard API — the API alone can be refused inside the app frame; (2) the member success-screen restore now skips when a member session is being restored (`_MPS.get('pid')`), like the vendor one (`_VPS`). Checked: all inline scripts parse (node --check), the shared UI block is byte-identical in apply/vendor, buttons lock/unlock correctly, clipboard receives the value, marks survive reload.
- Owner (20:06): people don't focus during registration. On the «تم إرسال الطلب» screen (reference number) and the accepted-credentials card from «استعلام طلب» (member number + temporary password): a clear «نسخ» button **next to each field**, clear instructions, **no moving on until copied**, and the screens must **not close when the person switches to another app and comes back** — only by a clear close button. Registration steps themselves unchanged.
- Shared UI block (identical in apply.html and vendor.html):
  - `window._peCopyText` (clipboard + textarea/execCommand fallback), `window._peCp(btn, value, key)` marks `localStorage.pe_cp_marks[key]` (3 days) and toasts; `window._peGate()` updates `[data-pe-cpk]` buttons (📋 نسخ → ✅ تم النسخ, gold pulse → green) and enables `[data-pe-need="k1,k2"]` buttons (hint `data-pe-hint` hidden when unlocked); a MutationObserver runs the gate when such nodes are inserted. Keys: `ref:<REQ/VRQ>`, `pid:<PEG/…>`, `tmp:<pid>` (the password itself is never stored).
  - `_peRegCard`: ref in a big dashed row with the copy button beside it, orange «مهم جداً» box, 3 steps (نسخ → احفظه في الملاحظات/واتساب/صورة → «استعلام طلب»), close button `o.closeFn` («✅ نسخته — إغلاق» / vendor «… متابعة إلى «استعلام طلب»») locked until copied. The old big copy button and the member «← تقديم طلب جديد» link were removed.
  - `_peCredsCard`: «✕ إغلاق» row at the top (`o.closeFn`) + orange instruction box + both values with copy buttons; login button and close locked until both copied.
  - `__peDraft` (r56) load: `if (cfg.hold && cfg.hold()) return;` so a held screen wins over the inquiry restore.
- apply.html: `window._peRegHold` (`localStorage.pe_reg_hold` {ref,name,start}, 48 h); `showSuccess(name, ref, startMs)` saves it and is now `window.showSuccess`; on load (650 ms) re-shows the success screen; `window._peRegClose` clears + `location.reload()` (r56 then opens «استعلام طلب» with the ref). `_inqCopy` uses `_peCopyText`. `window._inqCloseCreds` hides the inquiry result.
- vendor.html: `window._peVRegHold` (`pe_vreg_hold`), `_vRegDone(code, startMs)` saves/re-shows; `_vRegClose` clears + opens inquiry; `_vCloseCreds`; `_vCopy` uses `_peCopyText`.
- Versions: apply r90, vendor r90 (line-2 build + `_REMOTE`), app-ver r90. fuse.js stays r89. No new files, no rules change.
- Also sent the owner a picture of the Saga interior box as rendered in the app.

## r91 (2026-12-23) — «وضع التجربة»: تغيير موديل السيارة لحسابات التجربة (نسخة التجربة فقط)
**Status:** PUBLISHED 2026-12-23 (owner 20:40: «افعل ما هو صح دون التسبب في أي مشاكل» — merged so the staging build keeps the feature; inactive in production because `__PE_STG` is false there). Owner keeps only the latest copy of each file — every file sent is the complete latest version.
- Owner (20:21–20:24): test accounts must be able to change the car model from «تعديل البيانات» to explore every model-dependent screen — **only in the staging copy, never in the main app or for real members**.
- Members cannot write `model`/`year` under the current rules, so no rules change and no database write: a device-only override.
  - `window.__PE_STG` = `firebaseConfig.projectId === "proton-egypt-staging"` AND `localStorage.__stg === true` (the staging storage guard) → always false in production.
  - Settings tab: `#test-car-box` (top of `mdash-settings`), rendered by `window._testCarRender()` on opening settings: model select (same list/years as registration), year select, «✅ تطبيق للتجربة», «↩️ رجوع لموديلي الأصلي»; shows the registered model and the one in use.
  - Stored in `localStorage['pe_test_car_<docId>']`; `window._testCarApply()` (also called at the start of `openMemberDashboard`) keeps `_realModel/_realYear` on the session and swaps `model/year`. After apply/reset: `renderMemberCard()` and `#fuse-root` cleared so the fuse box re-mounts. Only the member card and the fuse section read `_memberSession.model` today.
- Versions: apply r91, app-ver r91.

## r92 (2026-12-23) — فصل أجيال الساجا في لوحة الفيوزات
**Status:** HELD — NOT published (owner 20:51: no app changes until confirmed). Lives on branch r92-pending + staging. If published later, renumber (≥ r95) because r93/r94 are used. NOTE owner 21:14: do NOT merge Saga generations — keep every model separate until confirmed (r92's 2010–2014 range and the facelift 10A box must not ship as is).
- Owner (20:47) — Saga in Egypt, do not mix generations: 2nd gen BLM 2010–2011 / FLX 2011–2014 (1300, MT / CVT); not sold ≈2015–2018; 3rd gen pre-facelift 2019–2020 (1300 VVT, MT / CVT); 3rd gen facelift 2021–2024 (imported, 4-speed AT replaces CVT); 2025–2026 local CKD (Ezz Elarab–El Sewedy), Premium only, 1300 + 4AT.
- `fuse.js` r92: Saga < 2019 (incl. BLM/FLX and no year) → «جاري العمل»; 2019–2020 → `saga_in` (member photo of a 2020 car: fuse 6 Audio **15A**); 2021+ → `saga_in_fl` (official Proton Saga manual Feb 2023, facelift: fuse 6 Audio **10A**, all else identical). Only the matching generation is shown (no switch chips) + a hint line «ساجا <الجيل> — كل جيل له علبة خاصة بيه». (r89 had wrongly mapped all Saga ≥2018 to the 2020 label.)
- Still needed: Saga engine boxes (each generation), Saga BLM/FLX interior, a facelift (2021+) cover photo to confirm fuse 6.
- `apply.html` `_fuseOpen` expects r92, build r92; `index.html` apply r92, app-ver r92.
- Owner 20:51: «لا تعدل شئ في الاصدار الخاص بالتطبيق حاليا حتى أحصل على نتيجة أكيدة» → r92 NOT published until owner confirms.
- Owner 21:00: a Saga ENGINE box cover photo (Facebook image, model unknown; text-only labels, no fuse numbers: relays FUEL PUMP, COMPRESSOR, HEAD LAMP, ILLUMINATION, ●FRT FOG, ENGINE CONTROL 1/2, DEFOG, *AT, STARTER; fuses FUEL 15, COMP 15, RAD FAN 30, COND FAN/4 PWR WDW ●30, SPARE 10/15/20, H/LP RH/LH 15, ILL LH/RH 10, ENG-2 20, ECU 15, DFOG 20, ENG-1 15, *AT 30, TCM 10, FOG LP 15, BLOWER 30, PASS BOX 30, STOP LP 10, ROOM LP 15, DR LOCK 15, IGN SW 30; one empty X slot). Research: StartMyCar has NO Saga diagrams; same naming family as Proton Savvy; sellers list engine box PW950647 for Saga BLM/FL/FLX AND Saga VVT 2016 → generation not provable from the label. Owner decision: «ضعها تحت موديل BLM حتى التأكيد» + a warning at the top.
- → `saga_blm_e` (vb 1060×560, `lab:1` = names printed inside each fuse like the cover; big 30A blocks type `BLOCK`, MINI colours; relays show multi-line `d` text; card kind «Fuse» for blocks). Version `blm` «الجيل الثاني BLM 2010 – 2011», engine only (interior → WIP card worded for the interior box), `warn:1` → orange `.pf-warn` box at the top: confirm the model and send the cover photo + model/year to the admin via «💬 الدعم».
- Saga mapping now: 2010–2011 → BLM (warning); 2012–2018 → WIP; 2019–2020 → saga_in; 2021+ → saga_in_fl.
- To confirm later: engine cover CAMPRO (2nd gen) vs VVT (3rd gen); if it turns out 3rd gen, move `saga_blm_e` to s3/s3f and drop the warning.
- Owner 21:04: CONFIRMED — the same cover photo appears on StartMyCar labelled «Proton Saga 2012» (owner screenshot; the public StartMyCar diagram page for Saga still shows no diagram). 2012 = 2nd gen (BLM FL/FLX) in both markets → `saga_blm_e` is the 2nd-gen engine box: version `blm` renamed «الجيل الثاني BLM / FLX 2010 – 2014», warning (`warn`) removed, Saga 2010–2014 → this box; 2015–2018 → WIP. Interior box for 2nd gen still WIP (need its cover photo).

## r93 (2026-12-23) — ساجا 2012: علبة فيوزات الموتور (إنتاج)
**Status:** PUBLISHED (owner 21:06: «قم بنشر هذه العلبة لموديل 2012 ولكن تأكد من باقي الموديلات التى لم تنفذ أنه يظهر له جاري العمل عليها»).
- Branch r93-pending from main (r91). Only the confirmed Saga 2012 engine box goes to production; the held r92 items (generation split, facelift fuse 6 = 10A, 2010–2014 range, hint line) are NOT included.
- `fuse.js` r93 = r92 renderer (lab mode, multi-line relay text, X empty slot, WIP text per box) + data incl. `saga_blm_e`; Saga mapping: year 2012 → `s2` «ساجا 2012» (engine `saga_blm_e`, interior → «جاري العمل على العلبة الداخلية»); 2018+ → `saga_in` exactly as r89 (fuse 6 = 15A); every other Saga year / no year → full «جاري العمل» card. Gen-2 / Persona unchanged (Persona 2017+ and other models → «جاري العمل»).
- Source kept in /home/claude/fuse/fuse_src_prod.js (production variant) vs fuse_src.js (r92 staging variant).
- Tested: Saga none/2009–2011/2013–2017 → WIP; 2012 → 34 items; 2018–2026 → 19 items, f6 15A; Gen-2 2007/2008/2012 & Persona 2012 → 45; Persona 2018 & Iriz → WIP; 0 page errors; apply.html inline scripts node --check OK.
- Versions: fuse r93, apply r93 (`_fuseOpen` expects r93), index apply r93 + app-ver r93. vendor r90, admin r86.
- Staging still shows the held r92 variant (not rebuilt from r93).

## r94 (2026-12-23) — ساجا: كل موديل منفصل
**Status:** PUBLISHED (owner 21:14: «العربية تغير شكلها بعد 2021 وتم تعديل في الفتيس قد تكون موديل اخر لذلك لا تدمج الموديلات اجعل الموديلات منفصلة حتى نتأكد ما أرسلته لك نفذه حاليا وهى الصورة»).
- Also owner 21:11: Gen-2 and Persona production ended 2016 — there is no 2017 model (Persona BH is not in Egypt; dropped from the waiting list).
- `fuse.js` r94 (source /home/claude/fuse/fuse_src_prod.js): Saga 2012 → engine `saga_blm_e` (interior WIP); Saga 2019–2020 → interior `saga_in` from the 2020 cover photo (fuse 6 = 15A), label «2019 – 2020»; every other Saga year (2010–2011, 2013–2018, 2021+ facelift/CKD, none) → «جاري العمل». Previously (r89–r93) 2018+ incl. facelift got the 2020 box.
- Tested: all Saga years above, Gen-2 2007/2016 & Persona 2012 = 45 items, 0 errors.
- Versions: fuse r94, apply r94, index apply r94 + app-ver r94. Staging still holds the held r92 variant.
- Waiting: Saga 2nd-gen interior; 3rd-gen + facelift engine boxes; facelift (2021+) interior cover photo; confirmation for 2010–2011 / 2013–2014 engine box.
- Owner 21:18: «قم بالنشر والتحديث علي التطبيق الأساسي و التجريبي» → staging rebuilt from main r94 (replaces the held r92 variant on staging). r92 stays only on branch r92-pending.

## r95 (2026-12-23) — لوحة التحكم: قسم «🔧 الصيانة» (مرجع للأدمن والمساعدين)
**Status:** PUBLISHED 2026-12-23 (owner «نشر» 23:33).
- Owner 23:04–23:22 (discussed first, then «نفذ»): new admin section «الصيانة» with two pages — (1) حاسبة الصيانة: choose model/year/transmission + odometer → required maintenance, NOTHING saved (no Firestore, no localStorage; every open starts empty); (2) الفيوزات: the same member fuse panel, free switching between all models/years. Visible to admin AND the shared assistant account. Used to answer personal inquiries.
- `admin-maint.js` (new lazy file, `PE-LAZY:maint build r87`, `window.__peLazy_maint`): 0 Firestore reads/writes. Calculator data COPIED from apply.html maintenance calculator (PARTS, CHECKS, sagaItems, REF_ROWS, OFF = Saga 2024–2027 official schedule, isWar 2028+) → **any change to maintenance intervals in apply.html must be mirrored in admin-maint.js**. Without a service history the calc is km-only: per part next due = ceil(odo/life)*life; shows «الصيانة القادمة» (smallest due km) + «اللي بعدها» + per-part table + Gen-2 AT internal filter note at 80,000 multiples + visual checks + reference table for Saga 2024–2026; disclaimer that the member's own calculator is more accurate.
- Models in the section: Gen-2 2006–2016, Persona 2008–2016, Saga 2019–2026 + 2010–2014 (Egypt years only), Preve/Exora (no year; fuse → WIP). Fuse tab loads `fuse.js` from the same site (`?t=` no-cache, marker `PE-LAZY:fuse build `) and calls `PEFuse.mount(root, {model, year})` → no admin release needed when a new fuse box is added.
- `admin.html`: nav tab «🔧 الصيانة» (data-page `maint`, not admin-only), `#page-maint` + `#mt-root`, `showPage` → `loadMaintPage`, stub `window.loadMaintPage` (`__peStub`) loading `_peLazy('maint')`.
- Versions: admin r87 (VER, build-stamp, all 8 lazy files incl. maint, `_REMOTE.admin`), index app-ver r95. apply r94, fuse r94, vendor r90 unchanged.
- Tested (local server): Gen-2 2010 @37,000 → 40,000 (oil, air+fuel, trans) / 50,000; Gen-2 AT 79,000 → 80,000 filter note; Saga 2025 @37,000 → official plan 40,000 + 50,000 + reference table; Saga 2012 semi oil @5,000 → «حان موعدها الآن»; fuse tab Saga 2012=34, 2020=19, 2022 WIP, Gen-2 2007=45, Persona 2014=45, Preve WIP; localStorage keys 0; no page errors; no overflow at 390 px; all admin scripts node --check OK.

## r96 (2026-12-24) — المسابقات: الفائز يأكد «تم استلام الهدية»
**Status:** PUBLISHED 2026-12-24 (owner tested on staging, then «تم التجربه ، نشر الآن» 13:39). Rules firestore-r96.rules must be published by the owner on production too (additive).
- Owner 13:16: «حينما يتم ظهور الفائز يظهر له زرار تم استلام الهدية… ثلاث أطراف يمكن لهم تأكيد الاستلام اي منهم يضغط استلام تنتهى المسابقة (الأدمن أو التاجر أو العضو الفائز)». Owner 13:19: «الإدمن يغلق المسابقات» → NO auto-close; «ending» = the prize is marked delivered for everyone; admin still closes contests manually.
- Rules (admin-rules.js `match /fun_win/{fid}`): + `allow get: if isMember() && resource.data.pid == mSess().pid;` + update branch for the winner only: dlv false→true, onlyChanged(['dlv','dlvAt','dlvBy']), dlvAt == request.time, dlvBy == 'member'. Admin/staff/vendor rules unchanged.
- `apply.html` r96: `_funApi.win(fid, rank)` (getDoc fun_win/{fid} or {fid}_r{rank}) + `_funApi.got(fid, rank)` (updateDoc dlv/dlvAt/dlvBy 'member'). `myWin()` loads the record once per contest+rank into `F.wins` (cleared in `_funReset`); pid compared case-insensitively; not delivered → green «✅ تم استلام الهدية» + hint; delivered → «✅ تم استلام الجائزة» (+ «— أكّدها الراعي» / «— أكّدتها الإدارة»), WhatsApp/location buttons hidden. If the read fails (rules not yet published / not the winner) nothing extra is shown. `_funGot` → `_peConfirm` (irreversible) → write → toast; on error the record is reloaded.
- `admin.html`: delivered label adds «— أكّدها الفائز» when dlvBy == 'member'. `vendor.html` r91: «✅ تم تسليم الجائزة (أكّدها الفائز)».
- Versions: apply r96, vendor r91, admin r88 (VER, build-stamp, all 8 lazy files), index _REMOTE admin r88 / apply r96 / vendor r91, app-ver r96. fuse r94.
- Checks: node --check on all inline scripts (apply, vendor, admin, index) + all admin-*.js; rules braces balanced (223/223). Not testable here: real rules engine; owner should test on staging with a test contest (draw → winner presses the button → admin & vendor show «أكّدها الفائز»).
- Owner 13:41: firestore-r96.rules published on BOTH production and staging.

## r97 (2026-12-24) — لوحة الفيوزات: علبة موتور بريفي وإكسورا
**Status:** PUBLISHED 2026-12-24 (owner «نشر» 15:50).
- Owner 15:25: cover photo (Delphi) + real box photo: «هذه علبة فيوزات بروتون بريفي و اكسورا تطبق علي جميع موديلاتهم، علبة فيوزات الموتور، قم بالتنفيذ الان».
- `preve_e` (vb 1200×990, lab mode — names printed inside like the cover): MINI EF1 25 ABS SOL, EF2 30 ST SOL, EF3 15 AC COMP, EF4 15 FUEL PUMP, EF5 10 INTER COOL, EF6 15 FRT FOG, EF7 10 RH HI, EF8 10 LH HI, EF9 15 LH LO, EF10 15 RH LO, EF11 10 LH POS, EF12 10 RH POS, EF13 10 ECU, EF14 15 IGN COIL, EF15 15 INJECTOR, EF16 15 SENSOR, EF17 10 BACKUP, EF18 10 TCU, EF19 10 ECU, EF24 15 DRL; spares 25/15/30/10; J-CASE JEF1 40 IEC BATT, JEF2 40 ABS PUMP, JEF3 20 EVP, JEF5 40 FAN HI, JEF6 40 FAN LO, JEF7 30 BLOWER; M-CASE MEF1 30 IGN SW, MEF2 30 PWR WDO; relays K1 fan hi, K2 fan lo, K3 blower (ISO mini), K4 starter, K8 main (280 H/C micro), K5 fuel pump, K9 backup (280 ultra micro), K6 fog, K7 low beam, K10 DRL (280 micro); 8 empty X slots.
- Uncertain from the photo: JEF1's label on the cover is faded — placed in the only unlabeled J-case-size slot (bottom, left of the big X) by elimination (the real box shows 4×40A J-case); right column order read as EF9 / X / EF18 / EF10 / EF8; the slot by K5 read as EF6 (front fog next to K6 fog relay); bottom spare read as SPARE-30A (real box has a green 30 mini).
- `fuse.js` r97 (prod source fuse_src_prod.js; staging-variant fuse_src.js updated the same): `carKey` /preve|exora/ → `preve`; `CARS.preve` one version «كل الموديلات» (engine `preve_e`, interior WIP); lab mode: any non-MINI fuse drawn as a block; card kind «Fuse M-CASE»; lab legend built from the box's own items (e.g. 10A … 40A J, 30A M). Saga mapping unchanged (r94: 2012 engine, 2019–2020 interior, rest WIP).
- Admin «🔧 الصيانة» shows it automatically (Preve / Exora option, loads fuse.js live).
- Versions: fuse r97, apply r97 (`_fuseOpen` expects r97), index apply r97 + app-ver r97. admin r88, vendor r91 unchanged.
- Tested: Preve 2014 / Exora 2020 / Preve no year → 42 items, card shows J-CASE 20A EVP; interior → «جاري العمل على العلبة الداخلية»; Saga 2012=34, 2020=19, 2022 WIP; Gen-2 2007 & Persona 2012 = 45; no errors; no overflow at 390 px.
- Owner 15:33: «لماذا لا تستعين بالموقع وتقوم بالمراجعة وإصلاح وإكمال ما ينقصك» → checked StartMyCar (cloud browser, interactive diagrams):
  - Preve 2014 «Engine Fuse Panel» = same box (same amps/functions as the cover; site numbers 1–39). Confirmed: right column top = LH HI BEAM 10A (EF8), bottom = LH LO BEAM 15A (EF9) → FIXED (r97 first draft had them swapped); EF6 next to K5 ✓; JEF1 IEC BATT 40A at the bottom slot ✓ (site #37); the 4th right-column slot (EF10 on the cover) is empty on the site's car — kept per the cover legend.
  - NEW `preve_in` (Preve interior, StartMyCar Preve 2014 «Internal compartment fuse box»): left column top→bottom F4–F15, middle F29→F22, right F21→F16, top F32 10A (IGN1 OFF) + F33 15A (ACC), relays K1 power window, K2 power socket, K3 gearshift solenoid (under K1), fuse puller, 5 empty slots. Positions verified by clicking F29 / K3 / F28 on the site.
  - Exora: StartMyCar Exora 2010 engine box is DIFFERENT (CPS: 50A main, 100A alternator, R1–R17) → `exora` split from `preve`: Exora 2012+ → `preve_e` engine (owner's statement; site has no engine box for Exora 2012+), Exora < 2012 / no year → «جاري العمل»; Exora interior (site has 27 fuses, irregular layout) NOT done yet → WIP.
  - `carKey`: /preve/ → preve, /exora/ → exora (admin «Preve / Exora» option still maps to preve).
  - Lab render: small horizontal fuses (h < 34, wide) print «ID · amp» on one line.
- Tested: Preve engine 42 / interior 31; Exora 2015 engine 42, interior WIP; Exora 2010 WIP; Saga 2012=34, 2020=19; Gen-2 2007=45; no errors.
- Owner 15:40: «في مصر البريفي و الاكسورا نفس علبة الفيوزات» → Exora: ALL years use `preve_e` (the Exora <2012 WIP rule removed; StartMyCar's different Exora 2010 box is the Malaysian CPS car, not Egypt). Exora interior still WIP (asked the owner whether the Preve interior box is also the same in Egypt). Tested: Exora 2010 / 2015 / no year = 42, no errors.
- Owner 15:44 (screenshot of staging + real box + StartMyCar Preve 2018): «تحتاج إلى تحسين التصميم لتبدو أكثر احترافية… كن محترفاً في التنفيذ» → NEW professional renderer `pro()` for all cover-drawn (`lab`) boxes (Preve/Exora engine, Preve interior, Saga 2012 engine): realistic MINI blade fuses (full colour body, window band, gloss, big amp number, rotated on vertical fuses); J-CASE / M-CASE / BLOCK cartridges with a translucent window + fuse element curve, amp at the bottom, white icon badge in the corner; relays = black blocks with a big white function icon + small K-number (text when no icon); empty slots = real empty sockets (terminal slots) instead of X boxes. New toggle row (lab boxes only): «🖼️ أيقونات» (default) / «🔢 الأرقام (زي الغطاء)» (st.lbl) — numbers mode prints EF/JEF/K ids on every part. icon_for: + high/low beam, position lamp, backup/reverse, DRL, injector, intercooler, cooling fan, washer, diagnosis (OBD), gearshift, cluster, vacuum (EVP), sensor, BCM; TXT + OBD/BCM/EVP. Gen-2 / Persona / Saga 2020 boxes keep their original look. Tested desktop + 390 px phone (card on JEF3 OK, no overflow, no errors).

## r98 (2026-12-24) — مراجعة تفاصيل علبة موتور البريفي/الإكسورا
**Status:** PUBLISHED 2026-12-24 (owner «نشر» 16:02).
- Owner 15:55 (StartMyCar Preve 2018 diagram + real box photo): «مراجعة العلبة جيدا والتركيز علي التفاصيل حتى اماكن ربط الكابلات… نسخة مميزة احترافية بلا أي أخطأ أو سهو».
- Cross-check cover ↔ StartMyCar ↔ real box: every fuse/relay position, type and amp re-checked; all match except: StartMyCar's car has no fuse in the 4th right-column slot (EF10) and no fuses in the bottom spare slots — kept as printed on the cover legend (EF10 RH LO 15A, SPARE 30A, SPARE 10A); StartMyCar lists only part of the box.
- Added: the 2 battery cable studs on the left edge (metal bracket + hex nut + bolt + cable, positions as on StartMyCar), extra `k:'stud'` with gradient `pfStud`; the white fuse puller (seen in the real box next to EF11/EF1/EF12 and JEF3) placed left of EF11, below JEF3.
- Icons aligned with StartMyCar: K3 + JEF7 (blower) = fan icon, K8 main relay shows «K8», K10 DRL = headlamp icon. Numbers mode: J/M-case ids printed inside the window.
- Versions: fuse r98, apply r98 (`_fuseOpen` expects r98), index apply r98 + app-ver r98.
- Tested: Preve/Exora 42, Saga 2012=34, Saga 2020=19, Gen-2/Persona 45; 390 px no overflow; no errors.

## r99 (2026-12-24) — الإكسورا: نفس العلبة الداخلية للبريفي
**Status:** PUBLISHED 2026-12-24 (owner «نشر» 16:07 — will review it on the main app).
- Owner 16:05: «قم بتطبيق نفس المبدأ علي موديل الاكسورا و البريفي حتى يظهر أي معلومة جديدة» → `CARS.exora` inside = `preve_in` (engine already `preve_e`). If new info shows the Exora interior differs (StartMyCar Exora 2014 lists a different 27-fuse junction box, numbered 1–32 with R1–R6), split it then.
- Versions: fuse r99, apply r99 (`_fuseOpen` expects r99), index apply r99 + app-ver r99.
- Tested: Exora 2010 / 2020 engine 42 + interior 31; Preve interior 31; Saga 2012=34; Gen-2 45; no errors.

## r100 (2026-12-24) — شعار الجروب داخل لوحة الفيوزات (A + B)
**Status:** PUBLISHED 2026-12-24 (owner «ممتاز جدا ، نشر» 17:08).
- **Standing rule (owner 17:08):** every NEW fuse box must get the same logo treatment (watermark B + moving emblem A). It is automatic in the renderer (svg() → pf-wm + spots()/embMove for any box in DATA); for each new box just verify a free spot exists and the emblem never covers a part.
- Owner 16:52 idea → mockup (A corner emblem / B watermark / C header) → 17:00 «قم بتنفيذ A+B معا… على جميع العلب المتاحه… بلا أخطأ».
- Logo = the app's official login logo (admin.html `login-logo`), black background removed → transparent PNG 220×192, 48 colours (~5 KB) embedded in fuse.js as `LOGO` (`__LOGO__` placeholder replaced at build from /home/claude/fuse/logo_b64.txt; build cmd now also `.replace('__LOGO__', logo)`).
- (B) `pf-wm`: centred watermark, 62% of min(W,H), opacity .085, drawn right after the box body → under every part.
- (A) `pf-emb`: emblem (opacity .9) placed automatically in free space: `obst(B)` = every item/empty slot/extra (+10 margin; non-lab MINI labels/icons and J-case labels included, studs incl. cable), `spots(B)` scans the box for the largest size (15% → 7.5% of min(W,H)) that has ≥2 separated free spots; default = free spot nearest a corner; `embMove(item, cardRect)` on pick moves it (CSS transition .5s) to the free spot farthest from the picked part and outside the card; back to default on close. Works on all 7 boxes: Gen-2 e1 / e2 / interior, Persona (e2 + interior), Saga 2012 engine, Saga 2020 interior, Preve/Exora engine + interior. Also in admin «🔧 الصيانة» (loads fuse.js live).
- Tested: every box screenshot (no overlap with parts/labels), picks on 6+ parts per box (emblem uses 2–6 positions, never under the card), 390/430 px, no errors.
- Versions: fuse r100, apply r100 (`_fuseOpen` expects r100), index apply r100 + app-ver r100.

## r101 (2026-12-25) — إشعارات لوحة التحكم: ما تفضلش محفوظة بعد ما تتشاف
**Status:** PUBLISHED 2026-12-25 (r101 + r101b + r101c merged to main).
- Owner 06:05: notifications of the comm section stay in the admin bell after being read/clicked; he deletes them by hand → audit + fix all admin notifications.
- Findings: (1) support notifications (portals send `data.type:'support'`, no ticket id) were never deleted — not by opening the comm center, replying, or clicking «فتح الطلب»; the comm sweep only cleans member-side comm_* types. (2) Opening the bell marks everything read but nothing ever removes read items, so store_order / market_ad / market_pay / offer_request / payment_proof / self_reset / store_stock / report / ban_appeal / info notifications pile up forever. (3) Only the «🔗 فتح الطلب» button navigated; tapping the notification itself did nothing. Request types (member/vendor request, resets, data change, deletion) were already removed when handled (deleteNotifByRef / _dropNotif) — unchanged.
- Fixes (admin side only, no rules change, no portal change):
  - `window._dropNotifsByType(type)` (admin.html): server query notifications target=admin AND data.type=type → delete all, update list/badge/panel.
  - `admin-comm.js` loadCommPage: after a successful load → `_dropNotifsByType('support')` (each unread ticket keeps its own dot inside the comm center).
  - `notifNavigate`: navigate-once types (support, store_order, market_ad, market_pay, offer_request, payment_proof, self_reset, store_stock, report, ban_appeal) → the clicked notification is deleted on open (admin-only types are not deleted when the assistant account opens them); support → also clears all support notifications.
  - `openNotificationsPanel`: auto-clean — read notifications older than 3 days are deleted, except pending-request types (member_request, vendor_request, reset_request, member_reset_request, member_data_change, member_deletion_request).
  - Tapping the notification text/card now opens it (same as «فتح الطلب»); the checkbox still only selects.
- Tests (node stubs + playwright on the generated panel HTML): _dropNotifsByType query/delete/badge; auto-clean deletes only old read non-request items and still marks unread ones read; card tap / button → notifNavigate once; checkbox does not navigate; all admin scripts node --check OK.
- Versions: admin r89 (VER, build-stamp, all 8 lazy files, _REMOTE.admin), index app-ver r101. apply r100, vendor r91, fuse r100.
- **r101b (same release, after owner test 06:31):** owner saw a red dot on «التواصل» but nothing in the bell during back-and-forth replies. Cause: the r101 first cut deleted ALL support notifications whenever the comm page (re)loaded — and the poller reloads the comm page on every new reply, so a reply that arrived while the admin was on the comm page vanished from the bell while its ticket stayed unread. Also: a reply arriving while the thread was open was not shown/marked read (dot stayed on a ticket the admin was looking at).
  - Replaced with `syncBell()` (admin-comm.js): support notifications belong to the thread owner (portals end the body with «(من PID)»); a notification is deleted only when that owner has no unread thread (legacy ones without an owner: only when no thread is unread). Runs after every comm load, on `_cmOpen` and after a reply → the bell and the «التواصل» dot always agree.
  - Open thread + new reply arrives → thread redrawn with the new message (draft and focus kept), marked read (aUnread false), bell cleared.
  - Clicking a support notification in the bell → opens that exact conversation (ticket number in title, else the owner's latest unread / latest thread) via `window._cmPendingOpen` + `_cmOpenPending()`; it is no longer a "delete on click" type. `_dropNotifsByType(type, pick)` got an optional filter. Support is excluded from the 3-day auto-clean (syncBell handles it).
  - Member portal (apply.html r101): live notifications shown while logged in are now marked read right away (both login listeners) — before, they stayed unread and popped up again as an old toast/dot at the next login.
  - Tests: node stubs for syncBell (unread owner kept, others dropped, legacy kept while any unread) and _cmOpenPending (by ticket number and by owner for DMs); all scripts node --check OK.
  - Versions: apply r101 (build stamp + _REMOTE.apply); admin r89; index app-ver r101.
- **r101c (staging only):** owner found the red full-width staging bar at the top annoying and covering the header/bell. `tools/make_staging.py` BAR is now a small diagonal ribbon «🧪 تجريبي» in the bottom-left corner (fixed, rotate 45°, pointer-events:none, aria-hidden). Production files unaffected (the bar exists only in /staging/).

## v2.0 (2026-12-25) — new version numbering (replaces rNN)
**Status:** PUBLISHED 2026-12-25 (owner confirmed v2.0 shows on staging, then «نشر»).
- Owner asked to restart the numbering instead of r101. Old numbers must NEVER be reused (loaders match the exact version string: `file?v=VER` + `build VER ` stamp check; reusing an old string could serve a stale cached file). Chosen scheme (owner picked option 1): **major.minor with a "v" prefix — `v2.0`, then `v2.1`, `v2.2`… ; bigger changes `v3.0`**. One version for the whole release (all files carry the same string) — simpler than the old per-file numbers.
- Changed in this release (no logic change, strings only): index `_REMOTE` admin/apply/vendor/verify ver `'v2.0'` + footer `app-ver">v2.0<`; apply/vendor/verify line-2 `<!-- build v2.0 · pe-portal -->`; admin `const VER = 'v2.0'` + `build v2.0 · date`; all 8 `admin-*.js` headers `PE-LAZY:x build v2.0 ` + `window.__peLazy_x = 'v2.0'`; fuse.js rebuilt with `__VER__`=v2.0 (header + `__peLazy_fuse`), apply `_fuseOpen` 4 refs → v2.0. admin-maint loads fuse.js with `?t=` + only checks `PE-LAZY:fuse build ` (unaffected).
- Checked: no code compares versions numerically (only string equality / indexOf); service worker is network-first (cache only offline fallback). All scripts node --check OK; each page has `build v2.0 ` + its mark; every lazy file sets 'v2.0'; rebuilt fuse_prod.js identical to repo fuse.js.
- **Release workflow from now on:** next release = v2.1 (branch `v2.1-pending`), bump EVERY file that changes to the same new string (index `_REMOTE` entries of changed pages + footer; changed pages' build stamps; for admin: VER + stamp + all 8 lazy files; for fuse: rebuild with the new __VER__ and update the 4 refs in apply `_fuseOpen`). Pages not changed may keep their older vX.Y (their _REMOTE entry stays matching their stamp).
- **Delivery rule (owner, 2026-12-25):** from now on send ONE zip of ALL project files (whole repo as on GitHub, incl. agent-memory.md) instead of separate files — before every push (it replaces the per-file copies) and after publishing.

## v2.1 (2026-12-25) — النسخة الاحتياطية: استكمال + تذكير
**Status:** PUBLISHED 2026-12-25 (owner tested a backup on staging: «✅ آخر نسخة: اليوم», then «نشر»).
- Owner asked for a backup button. Found it ALREADY exists since r30.4 (⚙️ developer menu → «💾 النسخ الاحتياطي» → «🗄️ حفظ نسخة» / «📥 استعادة نسخة»; JSON v2 {_id,f}; restore adds only missing docs, never overwrites). I wrongly told the owner earlier that no backup existed — corrected.
- Audit (all collections used in code vs `_BK_COLS`): missing = contests `fun, fun_cnt, fun_reg, fun_win, fun_att` → added. `fun_att` is backup-only (`window._BK_NORESTORE`): rules let only the member create it during a contest, so a restore would fail. Intentionally not backed up: `recovery, recovery_att` (rules: read false), `recovery_pub` (restore impossible: recOwner), `sessions`, `fcm_tokens`, `admins`, `staff` (device/accounts).
- New: last-backup line in the backup box (`#bk-last`, localStorage `pe_last_bk`, per device) shown when the dev menu opens / after a backup; weekly reminder toast for the admin role (`_bkRemind` from loadAll, max once a day via `pe_bk_nag`) when no backup or >7 days. Note text: keep the file outside the phone (Drive/email).
- Tests: node stubs — 53 collections fetched incl. all fun_*, file built, last-backup text/chip, reminder once a day and silent after a backup, restore list excludes fun_att. All scripts node --check OK.
- Versions: admin v2.1 (VER, stamp, 8 lazy files, _REMOTE.admin), index footer v2.1. apply/vendor/verify/fuse stay v2.0.

## v2.2 / v2.3 (2026-12-25) — دخول الأدمن على نت ضعيف
**Status:** PUBLISHED 2026-12-26 as v2.3 (owner tested on staging from the weak-network location, then «نشر»).
- Owner 22:04 (weak mobile network): admin login «didn't respond» many times; then the app opened with the banner «رفض Firebase قراءة البيانات (HTTP 403) — الدخول الآمن غير مفعّل · anonymous · مستند الأدمن غير موجود · members».
- Cause: Firebase Auth sign-in (`identitytoolkit signInWithPassword`, needs the App Check header too) failed/timed out on the weak network; `_fbSignIn` returned null exactly like a wrong password, `_adminSecureSignIn` → false, then the legacy hash list (adminAccounts) matched → the app opened as admin WITHOUT a Firebase session (anonymous token) → every read denied (403). The button also had no busy state, so repeated taps fired parallel attempts; network failures were also counted as wrong-password attempts (brute-force lock). Session restore (8 s race) had the same hole: restore failed → opened without secure session.
- Fixes (admin.html only):
  - `_fbSignIn`: 3 tries (backoff 1.5 s/3 s), 15 s timeout each (AbortController), App Check header capped at 8 s; returns null ONLY for real credential errors (INVALID_LOGIN_CREDENTIALS / INVALID_PASSWORD / EMAIL_NOT_FOUND / USER_DISABLED / INVALID_EMAIL / MISSING_PASSWORD); TOO_MANY_ATTEMPTS → Error('MANY'); anything else → Error('NET').
  - `_adminSecureSignIn` returns 'net' (also when reading app_config/adminAuth fails) or 'many'.
  - `doLogin` → busy guard (`_loginBusy`, button «⏳ جارٍ الدخول…» disabled) + `_doLoginInner`; 'net' → «📶 الاتصال ضعيف…» (no brute-force count, app not opened); 'many' → wait message.
  - Session restore: secure restore race 15 s; if no secure session → ask to log in again (code NET → «📶 الاتصال ضعيف — تعذّرت استعادة جلسة الإدارة…») instead of opening a 403 app.
- Tests (node stubs): ok→true (1 call), bad→false (1 call), TOO_MANY→'many', 503/network→'net' after 3 calls (~4.5 s), adminAuth read failure→'net'; doLogin: second tap ignored while busy, net message shown, BF count stays 0, button restored. All scripts node --check OK.
- Versions: admin v2.2 (VER, stamp, 8 lazy files, _REMOTE.admin), index footer v2.2. apply/vendor/verify/fuse stay v2.0.
- **v2.3 (same release, after owner test 22:12 on staging):** owner still got the 403 «anonymous» app twice, then it worked. Remaining holes closed: (1) after a successful Firebase sign-in, reading the role doc (admins/staff) could fail on the weak network and was treated as «no role» → false → legacy hash fallback opened the app without a session; now the role read retries once and a read failure returns 'net'. (2) doLogin: if secure login is configured but did not succeed (`_secOk === false`) while the legacy hash list matches, the app is NOT opened any more («⚠️ تعذّر تفعيل الدخول الآمن — حاول مرة أخرى»), no brute-force count. Version bumped to v2.3 (not reusing v2.2 so the phone cannot serve the cached v2.2 file). Tests: role read failure → 'net' (2 tries), role missing → false, secOk false + hash match → message, app not opened, BF 0.

## v2.4 (2026-12-26) — علبة فيوزات موتور ساجا 2019–2020
**Status:** PUBLISHED 2026-12-26 (owner reviewed on staging, then «نشر»).
- Owner sent (from a member ticket «صندوق فيوزات ساجا 2020 flx») the box photo + cover label of the Saga 2020 engine box → new box `saga3_e`, wired to Saga version s3 (2019–2020): `engine:'saga3_e', inside:'saga_in'` (both prod and staging sources). Other Saga years unchanged (2012 = saga_blm_e only; 2010–11, 2013–14, 2021+ → «جاري العمل»).
- StartMyCar has NO Saga diagrams (international and /my pages say none published) → built from the Proton cover label, cross-checked slot by slot with the box photo (every installed fuse colour/rating and every empty holder matched the label; the only difference: ENG-1 is labelled 15A but this car has a 20A fitted — kept 15A per the label).
- Same family as the 2012 box, drawn in the same cover-reading orientation (vb 1060×570, lab:1, display names exactly as on the cover). Differences vs 2012: CONDENSER RELAY ● instead of AT relay; CONDENSER 30A ● + TCM; PWR WDW 30A ● separate; AT is a 20A mini; no ROOM LP; 3 spares (10/15/20); 1 empty (X) slot; fuse puller; B+ stud. 30A = pink J-CASE (as in the photo). 34 parts: 10 relays, 24 fuses.
- Logo watermark + moving emblem applied automatically (4 positions seen while picking parts, never under the card). Tests: Playwright 390 px — 34 items, icons + numbers modes, card on pick, no overflow, no page errors; Saga 2012 still 34 items, Saga 2022 still WIP.
- Versions: fuse.js v2.4 (rebuilt), apply v2.4 (stamp + 4 _fuseOpen refs; no other change in apply), index _REMOTE.apply v2.4 + footer v2.4. admin v2.3, vendor/verify v2.0.
