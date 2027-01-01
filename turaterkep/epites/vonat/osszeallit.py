"""A kiértékelt vonatokból megállónkénti indulások: vonat.json"""
import collections, json, math, pickle, re, sys
from kiertekel import KEZD, NAPOK, VEG
tab, v = pickle.load(open('/tmp/v.pkl', 'rb'))
VISZ = {'ŏ':'S10','ſ':'Z30','Ş':'S12','Ɔ':'G43','ơ':'Z72','ť':'S36','ȝ':'IR85','Ȟ':'IR87','Ů':'S80','ȟ':'S74','ȍ':'Z42','Ū':'S60','ƾ':'S76','ū':'S70','Ũ':'S50','Ŧ':'S40','ƀ':'Z50','ȁ':'S225','Ÿ':'S750','Ɓ':'Z60','Š':'S21','Ų':'S220','ɝ':'S447','Ż':'S820','š':'S25','ŭ':'S72','Ƃ':'Z70','ƃ':'G10','Ź':'S780','Ŵ':'S431','ƈ':'G70','Ŭ':'S71','Ƒ':'G44','Ǽ':'S77','Ɖ':'G71','Ƈ':'G60','Ə':'G40','ű':'S210','ŧ':'S42','Ɛ':'G30','Ţ':'S30','Ɯ':'G80','ƛ':'G50','ǁ':'1','ǎ':'1A','Ű':'S150','Ŷ':'S440','ʥ':'S889'}
NEM = {'Ǥ':'Sz','ǚ':'IC','ǝ':'IR','Ǣ':'S','ǘ':'Ex','Ǘ':'ER','Ǔ':'EC','ǡ':'rjx','ǖ':'EN','Ǚ':'Gy','Ǡ':'rj'}
n = lambda s: re.sub(r'[^a-záéíóöőúüű0-9]', '', re.sub(r'/.*', '', re.sub(r'^[ABC] (?=[A-ZÁÉÓ])', '', s)).lower())
hely = {}
for l in open('vasut.txt'):
    f = json.loads(l.rstrip().rstrip(',')); 
    if f['properties'].get('nev'): hely.setdefault(n(f['properties']['nev']), f['geometry']['coordinates'])
osm = len(hely); R = '/home/claude/termekfejlesztes/'
for f in ('menetrend-animacio.json', 'menetrend-animacio-0726.json'):
    for a, x, y in json.load(open(R + f))['st']: hely.setdefault(n(a), [x, y])
for a, b in {'szegedvasútállomás':'szeged','szegedrókusvasútállomás':'szegedrókus','hódmezővásárhelyinépkertvasútállomás':'hódmezővásárhelyinépkert','hódmezővásárhelyvasútállomás':'hódmezővásárhely'}.items():
    if b in hely: hely.setdefault(a, hely[b])
# a vonatszám összes sora, éjfélt figyelembe véve
szer = collections.defaultdict(list)
for x in v:
    el = 0; e = None; x['bus'] = 'Ș' in x['fej']
    for s in x['sor']:
        if e is not None and s['p'] + el < e - 300: el += 1440
        s['t'] = s['p'] + el; e = s['t']
    for sz in x['szam']: szer[sz].append(x)
for sz, l in szer.items():
    t = [s['t'] for x in l for s in x['sor']]
    if min(t) < 300 and max(t) > 1200 and max(t) < 1440:      # a folytatás külön táblában, éjfél után
        for x in l:
            if max(s['t'] for s in x['sor']) < 300 and not x.get('told'):
                x['told'] = 1
                for s in x['sor']: s['t'] += 1440
nevek = {n(s['a']): re.sub(r'^[ABC] (?=[A-ZÁÉÓ])', '', re.sub(r'/.*', '', s['a'])) for x in v for s in x['sor']}
# Azonos számot két különböző vonat is viselhet. Folytatás az a táblaoszlop, ahová a vonat reálisan odaérhet:
# közös állomás közel egy időben, vagy legfeljebb 120 percen belül, 100 km/h-val elérhető másik állomás
def tavol(a, b):
    a, b = hely.get(n(a)), hely.get(n(b))
    return math.hypot((a[0] - b[0]) * 75, (a[1] - b[1]) * 111.2) if a and b else None
def csatlakozik(x, y):
    for s in x['sor']:
        for r in y['sor']:
            d = abs(s['t'] - r['t'])
            if d > 120: continue
            if n(s['a']) == n(r['a']): return True
            km = tavol(s['a'], r['a'])
            if km is not None and km <= 150 and km <= 3 + d * 1.7: return True
    return not any(n(s['a']) in hely for s in y['sor'])       # külföldi szakasz koordináta nélkül
def folyt(x):
    jelolt = {id(y): y for q in x['szam'] for y in szer[q]}; volt = {id(x): x}; sor = [x]
    while sor:
        akt = sor.pop()
        for i, y in jelolt.items():
            if i not in volt and csatlakozik(akt, y): volt[i] = y; sor.append(y)
    return volt.values()
KULF = 0; ki = {}; hianyzo = collections.Counter(); ossz = 0
for x in v:
    for sz in x['szam'][:1]:
        mind = [(s['t'], s['a'], s['n']) for y in folyt(x) for s in y['sor']]
    jel = next((VISZ[j] for j in x['fej'] if j in VISZ), None); nem = next((NEM[j] for j in x['fej'] if j in NEM), None)
    cimke = 'pótlóbusz' if x['bus'] else jel or ' '.join(filter(None, [nem, x['szam'][0]]))
    veg = x['veg'].replace('- ', '-'); vn = n(veg.replace('-', ''))
    kulf = veg if veg and not any(k == vn for k in nevek) and not any(vn == k.replace('-', '') for k in nevek) else None
    for s in x['sor']:
        if s['erk'] or s['csak_le'] or not s['n']: continue
        kes = [(t, a) for t, a, nn in mind if t > s['t'] and nn & s['n']]
        if not kes and not kulf: continue                      # itt végállomásozik
        cel = kulf or re.sub(r'^[ABC] (?=[A-ZÁÉÓ])', '', re.sub(r'/.*', '', max(kes)[1]))
        k = n(s['a']); ossz += 1
        if k not in hely: hianyzo[s['a']] += 1; continue
        kk = (k, x['szam'][0], s['t']); e = ki.get(kk)
        if e: e['n'] |= s['n']; e['b'] = e['b'] and s['b']
        else: ki[kk] = {'n': set(s['n']), 'b': s['b'], 'c': cimke, 'cel': cel}
allomas, maszk, index, ind = [], {}, {}, []
bit = {d: i for i, d in enumerate(NAPOK)}
for (k, sz, t), e in sorted(ki.items()):
    if k not in index: index[k] = len(allomas); allomas.append([nevek[k], round(hely[k][0], 5), round(hely[k][1], 5)])
    m = 0
    for d in e['n']: m |= 1 << bit[d]
    ind.append([index[k], e['c'] + ('*' if e['b'] else ''), e['cel'], maszk.setdefault(m, len(maszk)), t])
# Vonalak, amelyeknek a könyv csak egy időszakra ad táblát: a többi napon a hiányt jelezni kell
hiany = []
for vonal, nev, tol, ig in (('150 ', 'Budapest–Kelebia (150)', '2027-01-09', '2027-02-19'),):
    al = sorted({index[n(s['a'])] for x in v if x['cim'].startswith(vonal) and x['napok_szukek'] for s in x['sor'] if n(s['a']) in index})
    hiany.append([nev, tol, ig, al]); print(nev, len(al), 'állomás')
json.dump({'hiany': hiany, 'nev': 'Vonat', 'kezd': KEZD.isoformat(), 'veg': VEG.isoformat(), 'allomas': allomas, 'maszk': [f'{m:x}' for m in maszk], 'ind': ind}, open(sys.argv[1], 'w'), ensure_ascii=False, separators=(',', ':'))
print('OSM-állomás', osm, 'indulás', len(ind), '/', ossz, 'állomás', len(allomas), 'maszk', len(maszk), 'bizonytalan', sum(i[1].endswith('*') for i in ind)); print('koordináta nélkül', sum(hianyzo.values()), hianyzo.most_common(40))
