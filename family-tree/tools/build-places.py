#!/usr/bin/env python3
"""Builds static-data/places.json.gz from GeoNames dumps (https://download.geonames.org/export/dump/, CC BY 4.0).
Usage: python3 tools/build-places.py <dir with cities5000.txt ER.txt admin1CodesASCII.txt countryInfo.txt>
Keeps every GeoNames place with 5,000+ people worldwide, plus every populated place in Eritrea."""
import sys, json, gzip, re, os
d = sys.argv[1]
countries = {}
for l in open(os.path.join(d, 'countryInfo.txt'), encoding='utf8'):
    if l.startswith('#') or not l.strip(): continue
    f = l.rstrip('\n').split('\t'); countries[f[0]] = f[4]
admin1 = {}
for l in open(os.path.join(d, 'admin1CodesASCII.txt'), encoding='utf8'):
    f = l.rstrip('\n').split('\t'); admin1[f[0]] = f[1]
cc_list = sorted(countries); cc_idx = {c: i for i, c in enumerate(cc_list)}
ar = re.compile('[\u0600-\u06FF]'); et = re.compile('[\u1200-\u137F]')
rows, seen = [], set()
def add(f, only_populated):
    gid, name, ascii_, alts, lat, lon, fc, fcode, cc = f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8]
    if gid in seen or cc not in cc_idx: return
    if fc != 'P' and not (cc == 'ER' and fc == 'A' and fcode in ('ADM1', 'ADM2')): return
    pop = int(f[14] or 0)
    a1 = admin1.get(cc + '.' + f[10], '') if f[10] else ''
    names = [x for x in alts.split(',') if x]
    nat = [x for x in names if ar.search(x) or et.search(x)][:4]
    lat_alt = [x for x in names if not (ar.search(x) or et.search(x)) and x not in (name, ascii_) and len(x) < 40][:3]
    seen.add(gid)
    rows.append([name, ascii_ if ascii_ != name else '', cc_idx[cc], a1, pop, '|'.join(nat + lat_alt), 1 if fc == 'A' else 0])
for fn in ('cities5000.txt', 'ER.txt'):
    for l in open(os.path.join(d, fn), encoding='utf8'):
        add(l.rstrip('\n').split('\t'), fn == 'ER.txt')

# Well-known Eritrean towns with their common spellings and Tigrinya / Arabic names (curated; the GeoNames spellings differ or miss some).
CURATED = [  # name, zoba, alternates
 ("Asmara", "Maekel", "Asmera|ኣስመራ|أسمرة"), ("Keren", "Anseba", "Cheren|ከረን|كرن"), ("Mendefera", "Debub", "Adi Ugri|Adi Ugrì|መንደፈራ|مندفرا"),
 ("Adi Keih", "Debub", "Adi Keyh|Adi Keyih|Adi Qeyh|ዓዲ ቐይሕ|عدي قيح"), ("Adi Quala", "Debub", "Adi Kwala|Adi Kuala|ዓዲ ኳላ|عدي كوالا"),
 ("Dekemhare", "Debub", "Decamerè|Dekemhare|ደቀምሓረ|دقمحري"), ("Senafe", "Debub", "Senafè|ሰንዓፈ|سنافي"), ("Debarwa", "Debub", "Debaroa|Dubarwa|ደባርዋ|دباروا"),
 ("Segeneiti", "Debub", "Segheneyti|Segeneyti|ሰገነይቲ|سيجنيتي"), ("Tsorona", "Debub", "Zorona|ጽሮና|صورونا"), ("Areza", "Debub", "Aresa|ኣረዛ|أريزا"),
 ("Adi Teklezan", "Anseba", "Adi Tekelezan|Adi Teklesan|ዓዲ ተክለዛን|عدي تكلزان"), ("Hagaz", "Anseba", "Hagaz|ሃጋዝ|هاجاز"), ("Elabered", "Anseba", "Elaberet|ኤላበረድ"),
 ("Halhal", "Anseba", "Halhal|ሓልሓል"), ("Hamelmalo", "Anseba", "Hamelmalo|ሓመልማሎ"), ("Asmat", "Anseba", "Asmat|ኣስማት"),
 ("Akordat", "Gash-Barka", "Agordat|Ak'ordat|ኣኮርዳት|ዓቆርዳት|أكورداط"), ("Barentu", "Gash-Barka", "Barentù|ባረንቱ|بارنتو"), ("Teseney", "Gash-Barka", "Tessenei|Tesenei|ተሰነይ|تسني"),
 ("Haykota", "Gash-Barka", "Aykota|Haykota|ሓይኾታ|هيكوتا"), ("Mogolo", "Gash-Barka", "Mogolo|ሞጎሎ"), ("Molki", "Gash-Barka", "Molki|ሞልቂ"), ("Shambuko", "Gash-Barka", "Shambuko|ሻምቡኮ"),
 ("Massawa", "Northern Red Sea", "Mitsiwa|Massaua|Mits'iwa|ምጽዋ|مصوع"), ("Afabet", "Northern Red Sea", "Afabet|ዓፋበት|عفابت"), ("Nakfa", "Northern Red Sea", "Nacfa|Nakfa|ናቕፋ|نقفة"),
 ("Ghinda", "Northern Red Sea", "Ghinda'e|Ginda|ጊንዳዕ|جندع"), ("Foro", "Northern Red Sea", "Foro|ፎሮ"), ("Dahlak Kebir", "Northern Red Sea", "Dahlak|ዳህላክ|دهلك"),
 ("Assab", "Southern Red Sea", "Aseb|Asab|ዓሰብ|عصب"), ("Edd", "Southern Red Sea", "Edd|ዔድ|عيدي"), ("Tio", "Southern Red Sea", "Thio|Tio|ጥዮ|تيو"),
 ("Embatkala", "Maekel", "Embatkalla|ኣምባትካላ"), ("Himbirti", "Maekel", "Hembirti|ሕምብርቲ"), ("Gala Nefhi", "Maekel", "Gala Nefhi|ጋላ ነፍሒ"), ("Serejeka", "Maekel", "SereJeka|ሰረጀቃ"), ("Berik", "Maekel", "Berik|በሪክ"),
]
for n, z, alts in CURATED:
    rows.append([n, '', cc_idx['ER'], z, 1, alts, 2])
# de-duplicate identical (name, country, admin1) entries; keep the most populated
best = {}
for r in rows:
    k = (r[0], r[2], r[3], r[6])
    if k not in best or r[4] > best[k][4]: best[k] = r
rows = sorted(best.values(), key=lambda r: -r[4])
out = {'countries': [[c, countries[c]] for c in cc_list], 'rows': rows}
os.makedirs(os.path.join(os.path.dirname(__file__), '..', 'static-data'), exist_ok=True)
p = os.path.join(os.path.dirname(__file__), '..', 'static-data', 'places.json.gz')
with gzip.open(p, 'wt', encoding='utf8', compresslevel=9) as f: json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'places,', len(cc_list), 'countries,', os.path.getsize(p) // 1024, 'KB; Eritrea:', sum(1 for r in rows if cc_list[r[2]] == 'ER'))
