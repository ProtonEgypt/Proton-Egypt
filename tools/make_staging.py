#!/usr/bin/env python3
"""Build the STAGING copy of the site into ./staging/ (r82).

The staging copy = the same files, pointed at a separate FREE (Spark) Firebase project,
so testing never touches real members, vendors, orders or the running contest.

What it changes in each copied file (production files are never modified):
  1. Firebase config  -> the staging project's values (tools/staging_config.json)
  2. Site address     -> https://protonegypt.github.io/Proton-Egypt/staging/
  3. App Check        -> switched off (the reCAPTCHA key belongs to the real project)
  4. Browser storage  -> every localStorage/sessionStorage key gets the prefix 'stg:'
                         (same origin as production, so the real sessions stay untouched)
  5. A small diagonal «🧪 تجريبي» ribbon in the bottom-left corner of every page + noindex
The two pages embedded as base64 in index.html (emergency, terms) get the same treatment.

Usage:  python3 tools/make_staging.py            (from the repo root)
"""
import base64, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'staging')
CFG = json.load(open(os.path.join(ROOT, 'tools', 'staging_config.json'), encoding='utf-8'))
PROD = {
    'apiKey': 'AIzaSyAxc-i2-VmE14fhFCdf-vGi2GaRzg1VqoQ',
    'authDomain': 'proton-egypt-official.firebaseapp.com',
    'projectId': 'proton-egypt-official',
    'storageBucket': 'proton-egypt-official.firebasestorage.app',
    'messagingSenderId': '1067061157926',
    'appId': '1:1067061157926:web:e2e913b738c717ab6686e7',
}
SITE_P = 'protonegypt.github.io/Proton-Egypt/'
SITE_S = 'protonegypt.github.io/Proton-Egypt/staging/'
RECAPTCHA = '6Ld1CqIsAAAAALxg554hle-iT6mYelmeVGc9iue3'

# runs first in <head>: separate storage namespace for staging (same origin as production)
GUARD = r'''<script>/* STAGING: storage namespace */(function(){try{var P='stg:';function wrap(name){var real=window[name];if(!real||real.__stg)return;function keys(){var o=[];for(var i=0;i<real.length;i++){var n=real.key(i);if(n&&n.indexOf(P)===0)o.push(n.slice(P.length));}return o;}var api={getItem:function(k){return real.getItem(P+k);},setItem:function(k,v){real.setItem(P+k,String(v));},removeItem:function(k){real.removeItem(P+k);},clear:function(){keys().forEach(function(k){real.removeItem(P+k);});},key:function(i){var k=keys()[i];return k===undefined?null:k;}};var px=new Proxy({},{get:function(t,p){if(p==='__stg')return true;if(p==='length')return keys().length;if(Object.prototype.hasOwnProperty.call(api,p))return api[p];if(typeof p!=='string')return undefined;var v=real.getItem(P+p);return v===null?undefined:v;},set:function(t,p,v){real.setItem(P+p,String(v));return true;},deleteProperty:function(t,p){real.removeItem(P+p);return true;},has:function(t,p){return Object.prototype.hasOwnProperty.call(api,p)||real.getItem(P+p)!==null;},ownKeys:function(){return keys();},getOwnPropertyDescriptor:function(t,p){var v=real.getItem(P+p);return v===null?undefined:{value:v,enumerable:true,configurable:true,writable:true};}});Object.defineProperty(window,name,{configurable:true,get:function(){return px;}});}wrap('localStorage');wrap('sessionStorage');}catch(e){}})();</script>'''
# r101: شريط مائل صغير في الركن السفلي الأيسر بدل الشريط الأحمر العلوي (كان بيغطي الجرس والإشعارات) — لا يستقبل لمسات
BAR = ('<div id="stg-bar" aria-hidden="true" style="position:fixed;left:-30px;bottom:24px;width:124px;z-index:2147483647;'
       'transform:rotate(45deg);background:rgba(198,40,40,.88);color:#fff;font:800 10.5px/1.7 Cairo,Tahoma,sans-serif;'
       'text-align:center;letter-spacing:.3px;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.45);direction:rtl">'
       '🧪 تجريبي</div>')

def transform(text, html):
    for k in ('apiKey', 'authDomain', 'storageBucket', 'messagingSenderId', 'appId'):
        text = text.replace(PROD[k], CFG[k])
    text = text.replace(PROD['projectId'], CFG['projectId'])
    text = text.replace(SITE_P, SITE_S).replace('"id": "/Proton-Egypt/"', '"id": "/Proton-Egypt/staging/"')
    # App Check off: the provider constructor throws inside the existing try{}
    text = text.replace("new ReCaptchaV3Provider('" + RECAPTCHA + "')", "(function(){throw new Error('staging: no App Check')})()")
    if html:
        text = re.sub(r'(<head[^>]*>)', lambda m: m.group(1) + '\n<meta name="robots" content="noindex,nofollow">\n' + GUARD, text, count=1)
        text = re.sub(r'(<body[^>]*>)', lambda m: m.group(1) + BAR, text, count=1)
        text = re.sub(r'<title>([^<]*)</title>', lambda m: '<title>🧪 ' + m.group(1) + '</title>', text, count=1)
    return text

def main():
    for k in PROD:
        if not CFG.get(k) or CFG[k] == PROD[k]:
            sys.exit('staging_config.json: missing or production value for ' + k)
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    n = 0
    for f in sorted(os.listdir(ROOT)):
        p = os.path.join(ROOT, f)
        if not os.path.isfile(p) or f.startswith('.') or f in ('agent-memory.md',):
            continue
        if f.endswith(('.png', '.jpg', '.ico')):
            shutil.copy(p, os.path.join(OUT, f)); n += 1; continue
        if not f.endswith(('.html', '.js', '.json')):
            continue
        t = open(p, encoding='utf-8').read()
        t = transform(t, f.endswith('.html'))
        if f == 'index.html':
            def rep(m):
                raw = base64.b64decode(m.group(2)).decode('utf-8')
                return m.group(1) + base64.b64encode(transform(raw, True).encode('utf-8')).decode('ascii') + '"'
            t = re.sub(r'(\n  (?:emergency|terms):")([A-Za-z0-9+/=]+)"', rep, t)
        if f == 'manifest.json':
            j = json.loads(t); j['name'] = 'Proton Egypt — تجريبي'; j['short_name'] = 'PE تجريبي'
            t = json.dumps(j, ensure_ascii=False, indent=2)
        open(os.path.join(OUT, f), 'w', encoding='utf-8').write(t); n += 1
    # safety: no production identifier may survive in the staging copy
    bad = []
    for f in os.listdir(OUT):
        if f.endswith(('.html', '.js', '.json')):
            t = open(os.path.join(OUT, f), encoding='utf-8').read()
            for k, v in PROD.items():
                if v in t: bad.append((f, k))
            if RECAPTCHA in t and 'ReCaptchaV3Provider(\'' + RECAPTCHA in t: bad.append((f, 'appcheck'))
    if bad:
        sys.exit('production values left in staging: ' + repr(bad))
    print('staging built:', n, 'files ->', OUT)

if __name__ == '__main__':
    main()
