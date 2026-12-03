import sys, re
src = sys.argv[1]
p = src + '/ui.html'; s = open(p, encoding='utf8').read()
m = src + '/main.ts'; ms = open(m, encoding='utf8').read()
def rep(t, a, b, n=1):
    assert t.count(a) == n, (a[:90], t.count(a)); return t.replace(a, b)

ms = rep(ms, 'for (const k of ["compact", "triedPal", "modeSet", "gsHide"]) if (typeof u[k] === "boolean") n[k] = u[k];',
         'for (const k of ["compact", "triedPal", "modeSet", "gsHide"]) if (typeof u[k] === "boolean") n[k] = u[k];\n      if (u.theme === "dark" || u.theme === "light") n.theme = u.theme; // 12-03 어둡게가 기본')
open(m, 'w', encoding='utf8').write(ms)

st0 = s.index('<style>') + 7; st1 = s.index('</style>')
css = s[st0:st1]
css_nokf = re.sub(r'@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}', '', css)

def h(x): return x.lower()
SURF = ['#fff', '#ffffff', '#fcfcfc', '#fafaf9']
OUTER = ['#ededed', '#f6f6f5']
SOFT = ['#f3f3f2', '#f1f1f0', '#efefed', '#efefee', '#e9e9e7', '#f4f4f3', '#e0e0de', '#d4d4d6']
AMB = ['#fffbeb', '#fffdf5', '#fef3c7', '#fde68a']
RED = ['#fef2f2', '#fee2e2', '#fffafa', '#fecaca']
GRN = ['#f0fdf4', '#bbf7d0', '#dcfce7']
BLU = ['#eff6ff', '#bfdbfe', '#dbeafe']
PUR = ['#faf5ff', '#f3e8ff', '#e9d5ff']
bgmap = {}
for k in SURF: bgmap[k] = 'var(--pane)'
for k in OUTER: bgmap[k] = 'var(--bg)'
for k in SOFT: bgmap[k] = 'rgba(255,255,255,.06)'
for k in AMB: bgmap[k] = 'rgba(245,158,11,.13)'
for k in RED: bgmap[k] = 'rgba(239,68,68,.13)'
for k in GRN: bgmap[k] = 'rgba(34,197,94,.13)'
for k in BLU: bgmap[k] = 'rgba(59,130,246,.15)'
for k in PUR: bgmap[k] = 'rgba(168,85,247,.14)'
bdmap = {}
for k in SURF + SOFT: bdmap[k] = 'rgba(255,255,255,.1)'
for k in AMB: bdmap[k] = 'rgba(251,191,36,.3)'
for k in RED: bdmap[k] = 'rgba(248,113,113,.35)'
for k in GRN: bdmap[k] = 'rgba(74,222,128,.3)'
for k in BLU: bdmap[k] = 'rgba(96,165,250,.35)'
for k in PUR: bdmap[k] = 'rgba(196,181,253,.35)'
txmap = {'#191919': 'var(--ink)', '#1d1d1f': 'var(--ink)', '#3a3a3c': 'var(--ink)', '#111': 'var(--ink)', '#111111': 'var(--ink)',
         '#92400e': '#fbbf24', '#b91c1c': '#fca5a5', '#15803d': '#86efac', '#1d4ed8': '#93c5fd', '#b45309': '#f0a43a',
         '#7c3aed': '#c4b5fd', '#0d85b9': '#5cc8f0', '#166534': '#86efac', '#991b1b': '#fca5a5', '#1e40af': '#93c5fd', '#6b21a8': '#d8b4fe'}
HEX = re.compile(r'#[0-9a-fA-F]{3,6}\b')
BLK = re.compile(r'rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)')
def mapv(v, mp, blk):
    o = HEX.sub(lambda x: mp.get(h(x.group(0)), x.group(0)), v)
    if blk: o = BLK.sub(lambda x: 'rgba(255,255,255,%s)' % blk(float(x.group(1))), o)
    return o
DARKBG = re.compile(r'var\(--ink\)|var\(--acc\)|#1d1d1f|#191919|#1f1f1f|rgb\(31,\s*31,\s*31\)|#111\b', re.I)

last = {}; order = []; prim = {}
for i, mt in enumerate(re.finditer(r'([^{}]+)\{([^{}]*)\}', css_nokf)):
    sel = mt.group(1).strip(); body = mt.group(2)
    if sel.startswith('@') or ':root' in sel or not sel: continue
    decl = {}
    for d in body.split(';'):
        if ':' not in d: continue
        k, v = d.split(':', 1); decl[k.strip().lower()] = v.strip()
    for sl in [x.strip() for x in sel.split(',')]:
        if not sl or sl.startswith('html'): continue
        for k, v in decl.items():
            last[(sl, k)] = (i, v)
        if decl.get('color', '').lower() in ('#fff', '#ffffff') and DARKBG.search(decl.get('background', '') + decl.get('background-color', '')):
            prim[sl] = i
        elif sl in prim and ('background' in decl or 'background-color' in decl):
            prim.pop(sl)

out = {}
for (sl, k), (i, v) in last.items():
    nv = None
    if k in ('background', 'background-color'):
        nv = mapv(v, bgmap, lambda a: '%.3g' % min(a * 1.2 + .01, .22))
    elif k == 'color':
        nv = re.sub(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+))?\s*\)', lambda x: ('rgba(236,236,237,%s)' % (x.group(4) or '1')) if max(int(x.group(1)),int(x.group(2)),int(x.group(3)))<70 else x.group(0), mapv(v, txmap, None))
    elif k.startswith('border') or k == 'outline':
        nv = mapv(v, bdmap, lambda a: '%.3g' % min(a + .03, .2))
    if nv is not None and nv != v:
        out.setdefault(sl, (i, []))[1].append('%s:%s' % (k, nv))
def pre(sl):
    if sl.startswith('body'): return 'body:where(:not(.light))' + sl[4:]
    return ':where(body:not(.light)) ' + sl
rules = sorted(out.items(), key=lambda x: x[1][0])
gen = ''.join('%s{%s}' % (pre(sl), ';'.join(ds)) for sl, (i, ds) in rules)
PRIM = 'background:linear-gradient(145deg,#ffffff 0%,#d4d6db 100%);color:#121316;border-color:transparent;box-shadow:inset 0 1px 2px rgba(255,255,255,1),inset 0 -3px 5px rgba(0,0,0,.3),0 4px 14px rgba(0,0,0,.35)'
prims = sorted(prim.items(), key=lambda x: x[1])
gen += ''.join('%s{%s}' % (pre(sl), PRIM) for sl, i in prims)
print('어둡게 바꾼 규칙', len(rules), '· 밝은 단추', [x for x, _ in prims])

dark = r'''
/* ── v12 (12-03) 어둡게가 기본 — 밝게는 설정에서(body.light). 아래 색 바꿈은 위 규칙에서 기계로 뽑았다(dark.py) ── */
body:not(.light){color-scheme:dark;--bg:#0e0f12;--pane:#16181c;--card:#1b1d22;--card2:#202227;--hov:rgba(255,255,255,.05);--sel:rgba(255,255,255,.08);--line:rgba(255,255,255,.07);--line2:rgba(255,255,255,.11);--ink:#ececed;--dim:rgba(236,236,237,.6);--faint:rgba(236,236,237,.38);--acc:#ececed;--blue:#5b9bff;--ok:#3fcf73;--bad:#ff6b6b;--warn:#f0a43a}
''' + gen + r'''
/* 은은한 내부 반사광 — 대각선 면(왼쪽 위 밝게) + 안쪽 위 하이라이트 + 안쪽 아래 음영 + 위 가운데 원형 광원 */
:where(body:not(.light)) :is(.cmd,.qs,.rvc,.donec,.card,.scard,.gs,.wsc){background:radial-gradient(120% 70% at 50% -15%,rgba(255,255,255,.16),rgba(255,255,255,0) 62%),linear-gradient(145deg,rgba(58,62,71,.85) 0%,rgba(20,22,26,.92) 100%);border:1px solid rgba(255,255,255,.09);box-shadow:inset 0 1px 4px rgba(255,255,255,.32),inset 0 -2px 8px rgba(0,0,0,.5),0 10px 25px rgba(0,0,0,.3)}
:where(body:not(.light)) :is(.pop,.ddm){background:radial-gradient(120% 70% at 50% -15%,rgba(255,255,255,.12),rgba(255,255,255,0) 60%),linear-gradient(145deg,rgba(56,60,69,.97) 0%,rgba(26,28,33,.98) 100%);border:1px solid rgba(255,255,255,.1);box-shadow:inset 0 1px 3px rgba(255,255,255,.28),inset 0 -2px 6px rgba(0,0,0,.35),0 16px 40px rgba(0,0,0,.5);backdrop-filter:blur(12px)}
:where(body:not(.light)) .me{background:linear-gradient(145deg,rgba(255,255,255,.14) 0%,rgba(255,255,255,.04) 100%);box-shadow:inset 0 1px 3px rgba(255,255,255,.25),inset 0 -1px 4px rgba(0,0,0,.3)}
:where(body:not(.light)) .wsc .tabs,:where(body:not(.light)) .wsb{background:transparent}
:where(body:not(.light)) .term{background:#0b0c0f;box-shadow:inset 0 1px 3px rgba(255,255,255,.05),inset 0 -2px 6px rgba(0,0,0,.5)}
:where(body:not(.light)) .fcode{background:rgba(0,0,0,.25)}
:where(body:not(.light)) .stimg,:where(body:not(.light)) .shots img{border-color:rgba(255,255,255,.1)}
:where(body:not(.light)) .ext{color:#7fb0ff;background:rgba(91,155,255,.14)}:where(body:not(.light)) .ext.e-js,:where(body:not(.light)) .ext.e-mjs{color:#f5c84b;background:rgba(245,200,75,.13)}:where(body:not(.light)) .ext.e-html{color:#ff9d5c;background:rgba(255,157,92,.13)}:where(body:not(.light)) .ext.e-css{color:#c4a7ff;background:rgba(196,167,255,.14)}:where(body:not(.light)) .ext.e-json,:where(body:not(.light)) .ext.e-md{color:#bdbdc2;background:rgba(255,255,255,.08)}
'''
s = s[:st1] + dark + s[st1:]

# 설정: 테마
s = rep(s, 'if(k==="pref")body=칸(t("prefLook"),줄(t("langL")', 'if(k==="pref")body=칸(t("prefLook"),줄(t("themeL"),t("themeD"),sel("sTheme",[["dark",t("themeDark")],["light",t("themeLight")]],U().theme||"dark"))+줄(t("langL")')
s = rep(s, 'const l=$("#sLang");if(l)l.onchange=', 'const th=$("#sTheme");if(th)th.onchange=()=>uiSet({theme:th.value});const l=$("#sLang");if(l)l.onchange=')
s = rep(s, 'function paint(){\n  document.body.classList.toggle("home",!view);', 'function paint(){\n  document.body.classList.toggle("light",U().theme==="light");document.body.classList.toggle("home",!view);')
s = rep(s, 'prefLook:"화면",', 'prefLook:"화면",themeL:"테마",themeD:"어둡게가 기본이에요",themeDark:"어둡게",themeLight:"밝게",')
s = rep(s, 'prefLook:"Display",', 'prefLook:"Display",themeL:"Theme",themeD:"Dark is the default",themeDark:"Dark",themeLight:"Light",')
open(p, 'w', encoding='utf8').write(s); print('ok', len(s))
