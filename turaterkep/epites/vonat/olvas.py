"""A menetrendkönyv táblázatainak beolvasása: vonatonként megállók, idők és a hozzájuk tartozó jelek."""
import pdfplumber,re,json,collections,sys
p=pdfplumber.open('konyv.pdf')
NAPJEL=set("»½¼Ņ³ª´µμ¶·¸¹º'%$9;c\\aRZYA?B>F@CDEG:&XW{|}~¡¢£¤bOPQSTUVHIJKLMN")
ki=[];lab={}
for i in range(1,709):
    pg=p.pages[i]; ch=[c for c in pg.chars if c['upright']]
    mn=[c for c in ch if 'MNR2007' in c['fontname']]; sz=pdfplumber.utils.extract_words([c for c in ch if 'MNR2007' not in c['fontname']],x_tolerance=1.2,y_tolerance=2,keep_blank_chars=False)
    ki.append({'o':i+1,'cim':' '.join(w['text'] for w in sz if w['bottom']-w['top']>9),'szo':[(round(w['x0'],1),round(w['top'],1),round(w['x1'],1),w['text']) for w in sz],'jel':[(round(c['x0'],1),round(c['top'],1),c['text']) for c in mn]})
    pg.close()
json.dump(ki,open('nyers.json','w'),ensure_ascii=False)
