#!/usr/bin/env python3
"""Vasúti indulások a hivatalos menetrendkönyv PDF-jéből. Kimenet: vonat.json (epites/menetrend.py olvassa).
Használat: vonat.py nyers.json allomasok.json vonat.json   (nyers.json: a PDF szavai és jelei helyükkel)"""
import collections, datetime as dt, json, re, sys
# A könyv I. 9-től érvényes, de a 150-es vonalon kívül az év elejétől ez a rend (Zsolt közlése)
KEZD, VEG = dt.date(2027, 1, 1), dt.date(2027, 12, 11)
NAPOK = [KEZD + dt.timedelta(i) for i in range((VEG - KEZD).days + 1)]
# --- Közlekedési naptár: M munkanap, P pénteki, S szombati, V vasárnapi, U ünnepnapi rend ---
ELT = {(1,1):'S',(1,2):'U',(3,14):'U',(3,15):'V',(3,25):'P',(3,26):'S',(3,27):'U',(3,28):'U',(3,29):'V',(5,16):'U',(5,17):'V',(8,19):'P',(8,20):'S',(8,21):'U',(10,31):'U',(11,1):'V'}
REND = {d: ELT.get((d.month, d.day), 'MMMMPSV'[d.weekday()]) for d in NAPOK}
MIND = frozenset(NAPOK)
r = lambda s: frozenset(d for d in NAPOK if REND[d] in s)
idoszak = lambda a, b: frozenset(d for d in NAPOK if a <= (d.month, d.day) <= b)
NYAR, TANEV = idoszak((6,19),(8,29)), idoszak((1,3),(6,18)) | idoszak((9,1),(12,11))
het = lambda i: frozenset(d for d in NAPOK if d.weekday() == i)
NAPJEL = {'»':r('MP'),'¼':r('MPV'),'½':r('SVU'),'Ņ':r('SU'),'ª':r('MPS'),'³':r('VU'),'$':r('M'),'%':r('P'),'&':r('S'),"'":r('V'),
  '9':MIND-r('P'),':':MIND-r('S'),';':MIND-r('V'),'R':NYAR,'W':NYAR&r('P'),'X':NYAR&r('S'),'Y':NYAR&r('V'),'Z':NYAR&r('SVU'),
  '\\':TANEV&r('MP'),'a':TANEV&r('P'),'b':TANEV&r('S'),'c':TANEV&r('V'),'´':het(0),'µ':het(1),'μ':het(1),'¶':het(2),'·':het(3),'¸':het(4),'¹':het(5),'º':het(6)}
EVVEG = set('>?@ABCDEFG')                 # év végi korlátozás; ebből csak @ és D szól I. 1-jéről
UJEV = idoszak((1,1),(1,1))
LABJEL = '{|}~¡¢£¤¥'
ROM = {'I':1,'II':2,'III':3,'IV':4,'V':5,'VI':6,'VII':7,'VIII':8,'IX':9,'X':10,'XI':11,'XII':12}
DAT = r'(?:202[67]\.\s*)?(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\.\s?(\d{1,2})'
class Nemertem(Exception): pass

def napkif(t):
    """Napok halmaza egy közlekedési kifejezésből; ha bármit nem ért, Nemertem."""
    m = re.split(r',?\s*(?:de|kivéve)\s*nem\s+közlekedik:?', t, maxsplit=1)
    if len(m) == 2: return napkif(m[0]) - napkif(m[1])
    t = re.sub(r'[—–]', '-', t); t = re.sub(r'(?<=\d)\.(?=[\s,;]|$)', '', t)
    i, el, per, egy, utana = 0, set(), [], set(), False
    minta = [('tart', re.compile(DAT+r'\.?(?:-?t[őóĘĞ]l)?\s*-\s*(?:'+DAT+r'|(\d{1,2}))\.?-?ig')), ('ig', re.compile(DAT+r'\.?-?ig')), ('tol', re.compile(DAT+r'\.?-?\s?t[őóĘĞ]l')),
             ('nap', re.compile(DAT+r'(?![\d/])\.?((?:,\s*\d{1,2}(?![\d/.]))*)')), ('mind', re.compile('naponta')), ('jel', re.compile('['+re.escape(''.join(NAPJEL))+']')), ('tolt', re.compile(r'(?:\s+|,|;|\.|és\b|valamint\b|napokon\b|napon\b|minden\b|-án|-én|-jén|-i\b)+'))]
    while i < len(t):
        for n, p in minta:
            m = p.match(t, i)
            if m: break
        else: raise Nemertem(t[i:i+30])
        i = m.end()
        if n == 'tolt': continue
        if n in ('tart', 'ig', 'tol'):
            if utana: per, utana = [], False
            a = (ROM[m[1]], int(m[2]))
            if n == 'tart':
                b = (ROM[m[3]], int(m[4])) if m[3] else (a[0], int(m[5])); per.append(idoszak(a, b) if a <= b else idoszak((1,1), b) | idoszak(a, (12,31)))
            else: per.append(idoszak((1,1), a) if n == 'ig' else idoszak(a, (12,31)))
            if 'fugg' not in el: el.add('fugg')
        elif n == 'nap':
            for n_ in [m[2]] + re.findall(r'\d+', m[3] or ''): egy |= idoszak((ROM[m[1]], int(n_)), (ROM[m[1]], int(n_)))
        else:
            h = MIND if n == 'mind' else NAPJEL[m[0]]
            egy |= (frozenset().union(*per) & h) if per else h
            utana = True
    if per and not utana: egy |= frozenset().union(*per)
    return frozenset(egy)

def labjegyzet(t):
    """-> (napok vagy None, bizonytalan)"""
    t = re.sub(r'\s+', ' ', t).strip()
    if not re.search('özlekedik', t): return None, False
    jo, van = MIND, False
    for m in re.finditer(r'(Nem k|K)özlekedik:?\s*(.*?)(?=(?:\.\s*)?(?:Nem k|K)özlekedik:|\.\s+(?=[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]{2})|\.\s+(?=A kij)|\.\s*[ÓÈƱ¿ñ]|\.\s+[IVX]+\.\d+-t[^.]*[^½»%]*Õ|$)', t):
        if re.search(r'-[áéj]?[nj]?[éá]?n is\b', m[2]): continue      # „XII.24-én is”: csak év végi kiegészítés
        try: h = napkif(m[2])
        except Nemertem: return None, True
        jo = jo - h if m[1].startswith('N') else jo & h; van = True
    return (jo, False) if van else (None, not re.search(r'\bis\b', t))

def sorokra(szo, tur=2.2):
    ki = []
    for w in sorted(szo, key=lambda w: w[1]):
        if ki and w[1] - ki[-1][0] < tur: ki[-1][1].append(w)
        else: ki.append([w[1], [w]])
    return [(y, sorted(l)) for y, l in ki]

def nevtiszt(l, jobb):
    l = [w for w in l if w[0] < jobb]
    if l and re.fullmatch(r'\d{1,3}', l[0][3]) and l[0][0] < 40: l = l[1:]
    s = ' '.join(w[3] for w in l); s = re.sub(r'\.{3,}.*$', '', s); s = re.sub(r'^(Szolnok) .*', r'\1', s); s = re.sub(r'\s*\(KEI\)', '', s)
    s = re.sub(r'(?:[\s,]+|-)(?:\d{1,3}[a-zA-Z]{0,2})(?=(?:[\s,.\-]+\d{1,3}[a-zA-Z]{0,2})*[\s,.]*$)', '', s)
    return s.strip(' .,')

def szetvag(o):
    """Egymás melletti és középen feliratos, kétirányú táblák átrendezése szokásos alakúra."""
    km = sorted((w for w in o['szo'] if w[3] == 'km'), key=lambda w: w[0])
    if len(km) != 2 or abs(km[0][1] - km[1][1]) > 3: return [o]
    a, b = km[0][0], km[1][0]; ky = km[0][1]
    cim = [w for w in o['szo'] if w[1] < ky - 30 and w[3] not in ('km',)]
    if b - a > 200:                                         # két külön tábla egymás mellett
        v = b - 8
        return [{'o': o['o'], 'szo': [w for w in o['szo'] if w[0] < v], 'jel': [j for j in o['jel'] if j[0] < v]},
                {'o': o['o'], 'szo': [(w[0]-v+12, w[1], w[2]-v+12, w[3]) for w in o['szo'] if w[0] >= v], 'jel': [(j[0]-v+12, j[1], j[2]) for j in o['jel'] if j[0] >= v]}]
    veg = [w[1] for w in o['szo'] if 'égállomás' in w[3] or w[3].startswith('Kiindul')]; y0, y1 = min(veg), max(veg)
    lab = lambda y: y > y1 + 6
    ki = []
    for le in (True, False):
        oszl = (lambda x: x < a - 3) if le else (lambda x: x > b + 9)
        dx = 330 if le else 300 - b
        fy = (lambda y: y) if le else (lambda y: y0 + y1 - y if y0 + 3 < y < y1 - 3 else y)
        szo = [(w[0], w[1], w[2], w[3]) for w in o['szo'] if lab(w[1])] + [(20, ky, 26, 'km'), (100, y0, 120, 'Kiindulási'), (100, y1, 120, 'Végállomás')] + cim
        jel = [j for j in o['jel'] if lab(j[1])]
        for w in o['szo']:
            if lab(w[1]) or w[1] < ky - 30 or w[3] == 'km': continue
            if oszl(w[0]): szo.append((w[0]+dx, fy(w[1]), w[2]+dx, w[3]))
            elif a + 8 < w[0] < b - 4 and y0 + 3 < w[1] < y1 - 3: szo.append((w[0]-a+40, fy(w[1]), w[2]-a+40, w[3]))
        for x, y, j in o['jel']:
            if lab(y): continue
            if oszl(x): jel.append((x+dx, fy(y), j))
            elif j == 'ó' and ((x - a < (b - a) / 2) == le): jel.append((170, fy(y), j))
        ki.append({'o': o['o'], 'szo': szo, 'jel': jel, 'ketir': 1})
    return ki

def feldolgoz(oldalak):
    oldalak = [x for o in oldalak for x in szetvag(o)]
    tablak, akt, naplo = [], None, collections.Counter()
    for o in oldalak:
        szo = o['szo']; fejek = sorted(w[1] for w in szo if w[3] == 'km' or w[3].startswith('Vasút-villamos'))
        if not fejek:
            if akt is None: continue
            blokk = [(akt, -1, 1e9, None)]
        else:
            blokk = []
            kiind = sorted(w[1] for w in szo if w[3].startswith('Kiindul'))
            for n, y in enumerate(fejek):
                felso = -1 if n == 0 else (veg_y[n-1] if False else None)
                blokk.append(y)
            # a táblák határa: a következő cím (nagy betű) felett
            hat = [-1]
            for y in fejek[1:]:
                cim = [w[1] for w in szo if w[1] < y - 20 and w[1] > y - 75 and re.match(r'\d{1,3}[A-Za-z]?$', w[3]) and any(abs(v[1]-w[1]) < 1.5 and v[3] in '—–' for v in szo)]
                hat.append((min(cim) if cim else y - 50) - 3)
            hat.append(1e9); blokk = [('uj', hat[n], hat[n+1], y) for n, y in enumerate(fejek)]
        for tip, fel, le, ky in blokk:
            sz = [w for w in szo if fel <= w[1] < le]; je = [j for j in o['jel'] if fel <= j[1] < le]
            uj = tip == 'uj'
            if uj:
                szamok = [w for w in sz if re.fullmatch(r'\d{3,6}', w[3]) and ky - 16 < w[1] < ky + 14 and w[0] > 100]
                if szamok:      # kétjegyű nemzetközi vonatszámok a többivel egy sorban
                    sy = sorted(w[1] for w in szamok)[len(szamok)//2]; szamok += [w for w in sz if re.fullmatch(r'\d{2}', w[3]) and abs(w[1] - sy) < 2 and w[0] > min(q[0] for q in szamok) - 200 and w[0] > 120]
                sork = sorokra([w for w in sz if w[1] < ky], 1.5)
                cim = next((' '.join(x[3] for x in l) for y, l in sork if any(x[3] in '—–' for x in l)), '')
                erv = next((' '.join(x[3] for x in l) for y, l in sork if any(x[3].startswith('Érvényes') for x in l)), None)
                akt = {'o': o['o'], 'cim': cim, 'erv': erv, 'osz': [], 'sor': [], 'lab': {}, 'labszov': ''}
                tablak.append(akt)
                for w in sorted(szamok):
                    kp = (w[0] + w[2]) / 2
                    c = next((c for c in akt['osz'] if abs(c['x'] - kp) < 6), None)
                    if c: c['szam'].append(w[3])
                    else: akt['osz'].append({'x': kp, 'szam': [w[3]], 'fej': '', 'ido': []})
                if not akt['osz']: naplo['tábla vonatszám nélkül'] += 1; continue
                akt['bal'] = min(c['x'] for c in akt['osz']) - 11
                ido0 = [w for w in sz if w[1] > ky + 8 and re.fullmatch(r'\d\d', w[3]) and w[0] > akt['bal']]
            kozep = [c['x'] for c in akt['osz']]
            if not kozep: continue
            oszt = lambda x: min(akt['osz'], key=lambda c: abs(c['x'] - x))
            # fejléc jelei
            if uj:
                kiy = next((w[1] for w in sz if w[3].startswith('Kiindul') and w[1] > ky), None)
                elso = min((y for y, l in sorokra([w for w in sz if w[1] > ky + 8]) if sum(w[3] == '...' or re.fullmatch(r'\d\d', w[3]) is not None for w in l if w[0] > akt['bal']) >= 1 and any(re.search(r'\.{3}|[a-z]{3}', w[3]) for w in l if w[0] < akt['bal'])), default=None)
                hy = kiy if kiy else (elso - 2 if elso else ky + 40)
                for x, y, j in je:
                    if ky - 30 < y < hy and x > akt['bal'] - 3:
                        c = oszt(x + 3)
                        if abs(c['x'] - x - 3) < 11: c['fej'] += j
                torzs0 = hy
            else: torzs0 = -1
            vegy = max((w[1] for w in sz if 'égállomás' in w[3]), default=None)
            torzs1 = vegy - 1 if vegy else 1e9
            test = [w for w in sz if torzs0 < w[1] < torzs1]
            sorok = []
            for y, l in sorokra(test):
                bal = [w for w in l if w[2] < akt['bal'] + 4]
                nev = nevtiszt(bal, akt['bal'] + 4)
                jobb = [w for w in l if w[0] >= akt['bal'] - 2]
                if not nev or not re.search('[A-Za-zÁ-ű]{2}', nev): continue
                sj = [(x, j) for x, yy, j in je if abs(yy - y) < 4.2]
                erk = any(j == 'ó' and x < akt['bal'] + 6 for x, j in sj)
                ido = {}
                for a, b in zip(jobb, jobb[1:]):
                    if re.fullmatch(r'\d{1,2}', a[3]) and re.fullmatch(r'\d\d', b[3]) and 0 <= b[0] - a[2] < 5 and int(a[3]) < 25 and int(b[3]) < 60:
                        ido[a[0]] = (b[2], int(a[3]) * 60 + int(b[3]))
                sorok.append((y, nev, erk, ido, [(x, j) for x, j in sj if x > akt['bal'] - 6]))
            for y, nev, erk, ido, sj in sorok:
                ri = len(akt['sor']); akt['sor'].append((nev, erk))
                for x0, (x1, p) in ido.items():
                    c = oszt(x1 - 9.5)
                    if abs(c['x'] - (x1 - 9.5)) > 8: naplo['oszlop nélküli idő'] += 1; naplo[('oldal', o['o'])] += 1; continue
                    c['ido'].append([ri, p, ''.join(j for x, j in sj if x0 - 14 < x < x0)])
                for x, j in sj:          # áthaladás és hullámvonal idő nélkül
                    c = oszt(x + 3)
                    if j in 'ĉď' and abs(c['x'] - x - 3) < 13 and not any(t[0] == ri for t in c['ido']): c['ido'].append([ri, None, j])
            # végállomás felirat
            if vegy:
                for w in sz:
                    if abs(w[1] - vegy) < 7 and w[0] > akt['bal'] and not o.get('ketir') and re.search('[A-Za-z]', w[3]): oszt((w[0]+w[2])/2).setdefault('veg', []).append((round(w[1]), w[0], w[3]))
            # lábjegyzet
            lab = [(w[0], w[1], w[3], 0) for w in sz if vegy and w[1] > vegy + 7 and w[1] < 480 and w[0] < 470] + [(x, y, j, 1) for x, y, j in je if vegy and y > vegy + 7 and x < 470]
            sorb = []
            for e in sorted(lab, key=lambda e: e[1]):
                if sorb and e[1] - sorb[-1][0] < 4: sorb[-1][1].append(e)
                else: sorb.append([e[1], [e]])
            for y, l in sorb:
                for x, _, t, mj in sorted(l): akt['labszov'] += ('\x01' + t + '\x02' if mj and t in LABJEL else ' ' + t)
    for t in tablak:
        for m in re.finditer('\x01(.)\x02([^\x01]*)', t['labszov']): t['lab'][m[1]] = (t['lab'].get(m[1], '') + ' ' + m[2]).strip()
    return tablak, naplo

def kiertekel(tablak, naplo):
    ki, rossz = [], collections.Counter()
    for t in tablak:
        try: erv = napkif(re.sub(r'.*?Érvényes:?', '', t['erv'])) if t['erv'] else MIND
        except Nemertem as e: naplo['érvényesség? ' + t['erv']] += 1; erv = MIND; t['biz'] = True
        lj = {k: labjegyzet(v) for k, v in t['lab'].items()}
        for c in t['osz']:
            biz0 = t.get('biz', False); napok = erv
            for j in c['fej']:
                if j in NAPJEL: napok &= NAPJEL[j]
                elif j in '@D': napok -= UJEV
                elif j in LABJEL:
                    if j not in lj: naplo['hiányzó lábjegyzet'] += 1; biz0 = True
                    else:
                        h, b = lj[j]
                        if b: biz0 = True; rossz[t['lab'][j][:150]] += 1
                        if h is not None: napok &= h
            idok = sorted(c['ido'], key=lambda e: e[0]); nyitott = None; rj = []
            for ri, p, j in idok:
                kod = next((x for x in j if x in NAPJEL or x in LABJEL), None); hull = 'ĉ' in j; kozomb = bool(set(j) & set('©¨ñõôď')) or p is None
                if kod:
                    if nyitott == kod: k = kod; nyitott = None
                    else: k = nyitott = kod
                elif nyitott and (hull or kozomb): k = nyitott
                else:
                    if nyitott: nyitott = None
                    k = None
                rj.append((ri, p, k, hull, j))
            allo = [x for x in rj if x[1] is not None]
            if not allo: continue
            fejnap = any(j in NAPJEL or j in LABJEL for j in c['fej']) or t['erv']
            sor = []
            for ri, p, k, hull, j in allo:
                n, b = napok, biz0
                if k in NAPJEL: n &= NAPJEL[k]
                elif k:
                    if k in lj and lj[k][0] is not None: n &= lj[k][0]
                    if k not in lj or lj[k][1]: b = True
                elif hull and not fejnap: b = True; naplo['hullámvonal jel nélkül'] += 1
                if 'ñ' in j: b = True
                nev, erk = t['sor'][ri]; sor.append({'a': nev, 'erk': erk, 'p': p, 'n': n, 'b': b, 'csak_le': 'ô' in j, 'f': '©' in j})
            veg = ' '.join(x[2] for x in sorted(c.get('veg', [])))
            ki.append({'napok_szukek': bool(t['erv']), 'szam': c['szam'], 'o': t['o'], 'cim': t['cim'], 'fej': c['fej'], 'veg': veg, 'sor': sor})
    return ki, rossz

if __name__ == '__main__':
    tab, nap = feldolgoz(json.load(open(sys.argv[1]))); v, rossz = kiertekel(tab, nap)
    import pickle; pickle.dump((tab, v), open('/tmp/v.pkl', 'wb'))
    idok = sum(len(x['sor']) for x in v); b = sum(s['b'] for x in v for s in x['sor'])
    print('tábla', len(tab), 'vonatoszlop', len(v), 'idő', idok, 'bizonytalan', b, f'{b/idok:.1%}'); print(nap.most_common(15))
    for k, n in rossz.most_common(60): print(n, k)
