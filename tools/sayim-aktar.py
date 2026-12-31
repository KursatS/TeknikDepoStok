#!/usr/bin/env python3
"""DEPO_SAYIM.xlsx -> TeknikDepo: sayımdaki raf konumlarına göre parçaları yerlere koyar.

Yalnızca Python standart kütüphanesi kullanılır. TeknikDepo sunucusu çalışıyor olmalıdır
(işi sunucunun kendi API'si yapar, böylece raf/göz kuralları aynen uygulanır).

  python tools/sayim-aktar.py                         # deneme: ne yapılacağını raporlar, hiçbir şey değiştirmez
  python tools/sayim-aktar.py --apply                 # gerçekten uygular
  python tools/sayim-aktar.py --api http://127.0.0.1:5094 --apply   # başka bir sunucuya / test kopyasına

Konum kuralları (Excel "Konum" sütunu):
  A/4          -> A rafının 4 numaralı gözü (göz içinde hangi çekmece olduğu önemsizdir; çekmecelere dağıtılır)
  A/ÜST        -> A rafının üstü
  G SIRASI     -> G rafının üstü (göz numarası yok, geçici)
  B-C/ARA ÜST, C/ARA, D/ARA, F/YAN ... -> ilk rafın dibi (zemin bölümü), geçici
  ARKA DEPO, KÜÇÜK DEPO, ONLINE ... -> bu aralıkta çıkarsa atlanır
Raf düzeni (--apply ile, importtan önce): her raf 6 sütun x 3 kat = 18 göz olur. Raf boyu aynı kalır, sütunlar daralır.
Göz içeriği göz NUMARASINA bağlı taşınır; açık raf olan gözler dahil bütün gözler çekmece (3 sıra x 4) olur, kutu gözler kutu kalır
(--keep-open ile açık raflar olduğu gibi bırakılır).
--cekmece-yap: yalnız mevcut açık raf gözlerini çekmeceye çevirir ve içlerindeki parçaları çekmecelere dağıtır (raf düzenine/Excel'e dokunmaz).
Numaralama yönü: --rev ile verilen raflarda 1 numara önden bakınca SAĞ üsttedir (pencere tarafından başlar), diğerlerinde sol üsttedir.
"""
import argparse, json, re, sys, urllib.request, zipfile
import xml.etree.ElementTree as ET
from collections import OrderedDict, defaultdict

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', 'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
NO_NAME = '(Ad girilmemiş)'


def col2n(c):
    n = 0
    for ch in c:
        n = n * 26 + ord(ch) - 64
    return n


def read_sheet(path, sheet_index=0):
    z = zipfile.ZipFile(path)
    ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            ss.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sh = list(wb.find('m:sheets', NS))[sheet_index]
    t = rels[sh.get('{%s}id' % NS['r'])].lstrip('/')
    t = t if t.startswith('xl/') else 'xl/' + t
    rows = {}
    for row in ET.fromstring(z.read(t)).iter('{%s}row' % NS['m']):
        d = {}
        for c in row.findall('m:c', NS):
            col = col2n(re.match(r'[A-Z]+', c.get('r')).group())
            v, ty = c.find('m:v', NS), c.get('t')
            if ty == 's' and v is not None:
                d[col] = ss[int(v.text)]
            elif ty == 'inlineStr':
                d[col] = ''.join(x.text or '' for x in c.iter('{%s}t' % NS['m']))
            elif v is not None:
                d[col] = v.text
        if d:
            rows[int(row.get('r'))] = d
    return rows


def norm_pn(s):
    s = (s or '').strip()
    m = re.fullmatch(r'(\d{1,2})\.(\d{2})\.(\d{4})', s)  # depo biçimi 9.01.3509; eski 09.01.3509 yazımı da çevrilir
    return '%d.%s.%s' % (int(m[1]), m[2], m[3]) if m else s


def parse_konum(k):
    """-> ('cell', rack, no) | ('top', rack) | ('floor', rack) | None"""
    k = re.sub(r'\s+', ' ', (k or '').strip().upper().replace('İ', 'I').replace('Ü', 'U'))
    m = re.fullmatch(r'([A-Z])/(\d+)', k)
    if m:
        return ('cell', m[1], int(m[2]))
    m = re.fullmatch(r'([A-Z])/UST', k)
    if m:
        return ('top', m[1])
    m = re.fullmatch(r'([A-Z]) SIRASI', k)
    if m:
        return ('top', m[1])
    m = re.fullmatch(r'([A-Z])(?:-[A-Z])*/(ARA|ARA ORTA|ARA UST|YAN)', k)
    if m:
        return ('floor', m[1])
    return None


class Api:
    def __init__(self, base):
        self.base = base.rstrip('/')

    def call(self, method, path, body=None):
        req = urllib.request.Request(self.base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            raise SystemExit('API hatası %s %s: %s' % (method, path, e.read().decode('utf-8', 'replace')))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--xlsx', default='DEPO_SAYIM.xlsx')
    ap.add_argument('--from', dest='lo', type=int, default=317)
    ap.add_argument('--to', dest='hi', type=int, default=1236)
    ap.add_argument('--room', default=None, help='depo adı (varsayılan: ilk depo)')
    ap.add_argument('--api', default='http://127.0.0.1:5056')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--cols', type=int, default=6, help='her rafın sütun sayısı (kat sayısı 3 kalır)')
    ap.add_argument('--rev', default='B,D,F,G,I', help='numaralaması sağdan başlayan raflar')
    ap.add_argument('--keep-open', action='store_true', help='açık raf gözlerini çekmeceye çevirme')
    ap.add_argument('--cekmece-yap', action='store_true', help='yalnız açık raf gözlerini çekmeceye çevir ve parçaları dağıt')
    ap.add_argument('--no-layout', action='store_true', help='raf düzenine (sütun sayısı, numaralama yönü) dokunma, yalnız parça yerleştir')
    ap.add_argument('--report', default='DEPO_SAYIM_RAPOR.txt')
    a = ap.parse_args()
    api = Api(a.api)

    st = api.call('GET', '/api/state')
    room = next((r for r in st['rooms'] if r['name'] == a.room), None) if a.room else st['rooms'][0]
    if not room:
        raise SystemExit('Depo bulunamadı: %s' % a.room)
    racks = {r['name']: r for r in st['racks'] if r['room_id'] == room['id']}
    part_by_pn = {p['pn']: p for p in st['parts']}
    if a.cekmece_yap:
        return open_to_drawers(api, st, racks, a)
    sheet = read_sheet(a.xlsx)

    # 1) satırları oku ve konumlandır
    want = OrderedDict()          # (rack, kind, no) -> [pn,...]  (sıra korunur, tekrar yok)
    new_parts = OrderedDict()     # pn -> ad
    skipped, bad_pn, bad_loc, nrows = [], [], [], 0
    for rn in range(a.lo, a.hi + 1):
        r = sheet.get(rn)
        if not r:
            continue
        nrows += 1
        raw_pn, name, konum = r.get(2, ''), (r.get(3) or '').strip(), r.get(4, '')
        loc = parse_konum(konum)
        if not loc:
            bad_loc.append((rn, raw_pn, konum)); continue
        if loc[1] not in racks:
            bad_loc.append((rn, raw_pn, konum + ' (planda bu raf yok)')); continue
        pn = norm_pn(raw_pn)
        if not re.fullmatch(r'\d\.\d{2}\.\d{4}', pn):
            bad_pn.append((rn, raw_pn, name, konum)); continue
        if pn not in part_by_pn and pn not in new_parts:
            new_parts[pn] = name or NO_NAME
        key = (loc[1], loc[0], loc[2] if loc[0] == 'cell' else 0)
        lst = want.setdefault(key, [])
        if pn in lst:
            skipped.append((rn, pn, konum)); continue
        lst.append(pn)

    # 2) hedef raf düzeni: her raf --cols sütun x mevcut kat; numaralama yönü --rev'e göre
    rev_set = {x.strip().upper() for x in a.rev.split(',') if x.strip()}
    target = {n: ((r['ncols'], bool(r['rev'])) if a.no_layout else (a.cols, n in rev_set)) for n, r in racks.items()}
    for key in [k for k in want if k[1] == 'cell' and k[2] > target[k[0]][0] * racks[k[0]]['nrows']]:
        for pn in want.pop(key):
            bad_loc.append(('-', pn, '%s/%d (rafta bu numara yok)' % (key[0], key[2])))

    total_place = sum(len(v) for v in want.values())
    out = []
    out.append('Depo: %s | satır %d–%d | %d satır işlendi' % (room['name'], a.lo, a.hi, nrows))
    out.append('Yerleştirilecek (parça, yer) çifti: %d | yeni eklenecek parça: %d' % (total_place, len(new_parts)))
    out.append('Raf düzeni: ' + ('değişmeyecek' if a.no_layout else '%d göz/raf; numarası sağdan başlayanlar: %s' % (a.cols * 3, ', '.join(sorted(rev_set)))))
    out.append('Aynı gözde tekrar eden satır (tek sayıldı): %d' % len(skipped))
    out.append('Konumu tanınmayan / planda olmayan satır: %d' % len(bad_loc))
    out.append('PN biçimi uygun olmayan (eklenemeyen) satır: %d' % len(bad_pn))
    out.append('')
    per = defaultdict(int)
    for (rk, kind, no), v in want.items():
        per[(rk, kind)] += len(v)
    for (rk, kind), n in sorted(per.items()):
        out.append('  %s %-5s %d parça' % (rk, {'cell': 'gözler', 'top': 'üst', 'floor': 'dip'}[kind], n))
    if new_parts:
        out.append('\nKatalogda olmadığı için YENİ eklenecek parçalar:')
        out += ['  %s  %s' % kv for kv in new_parts.items()]
    if bad_loc:
        out.append('\nKonumu tanınmayan satırlar (Excel satırı, PN, konum):')
        out += ['  %s  %s  %s' % x for x in bad_loc]
    if bad_pn:
        out.append('\nPN biçimi uygun olmadığı için ATLANAN satırlar (Excel satırı, PN, ad, konum):')
        out += ['  %s  %s  %s  %s' % x for x in bad_pn]
    if skipped:
        out.append('\nAynı gözde birden fazla yazılmış (tek sayıldı):')
        out += ['  satır %s  %s  %s' % x for x in skipped]

    if not a.apply:
        out.insert(0, '*** DENEME: hiçbir şey değiştirilmedi. Uygulamak için --apply ***')
        report(a, out); return

    # 3) uygula
    if not a.no_layout:
        old = {}   # raf adı -> {göz numarası: (kind, layout, label)}  (gözün içeriği numaraya bağlı taşınır)
        for n, r in racks.items():
            old[n] = {}
            for c in st['cells']:
                if c['rack_id'] == r['id'] and c['zone'] == 'grid':
                    old[n][((r['ncols'] - 1 - c['c']) if r['rev'] else c['c']) * r['nrows'] + c['r'] + 1] = (c['kind'], c['layout'], c['label'])
        for n, r in racks.items():
            cols, rev = target[n]
            if cols == r['ncols'] and bool(r['rev']) == rev:
                continue
            tot = sum(r['col_w']); cw = [tot // cols + (1 if i < tot % cols else 0) for i in range(cols)]
            api.call('PUT', '/api/racks/%d' % r['id'], {'cols': cols, 'col_w': cw, 'rev': 1 if rev else 0})
        st = api.call('GET', '/api/state')
        racks = {x['name']: x for x in st['racks'] if x['room_id'] == room['id']}
        for c in st['cells']:
            rk = next((x for x in racks.values() if x['id'] == c['rack_id']), None)
            if not rk or c['zone'] != 'grid':
                continue
            no = ((rk['ncols'] - 1 - c['c']) if rk['rev'] else c['c']) * rk['nrows'] + c['r'] + 1
            kind, layout, label = old[rk['name']].get(no, ('open', [], ''))
            if kind == 'open' and not a.keep_open:
                kind, layout = 'drawer', [4, 4, 4]
            if (c['kind'], c['layout'], c['label']) != (kind, layout, label):
                api.call('PUT', '/api/cells/%d' % c['id'], {'kind': kind, 'layout': layout, 'label': label})
        st = api.call('GET', '/api/state')
    racks = {x['name']: x for x in st['racks'] if x['room_id'] == room['id']}
    cells = defaultdict(dict)  # rack_id -> {(zone,r,c): cell}
    for c in st['cells']:
        cells[c['rack_id']][(c['zone'], c['r'], c['c'])] = c
    places_of = defaultdict(list)
    for p in st['places']:
        if p['cell_id'] is not None and p['r'] >= 0:  # çekmeceli gözdeki ayrı koliler (r = -1) hariç
            places_of[p['cell_id']].append(p)
    for lst in places_of.values():
        lst.sort(key=lambda p: (p['r'], p['c']))

    for pn, name in new_parts.items():
        part_by_pn[pn] = {'id': api.call('POST', '/api/parts', {'pn': pn, 'name': name})['id'], 'pn': pn}
    placed = 0
    for (rk, kind, no), pns in want.items():
        r = racks[rk]
        if kind == 'cell':
            col = (no - 1) // r['nrows']
            cell = cells[r['id']].get(('grid', (no - 1) % r['nrows'], (r['ncols'] - 1 - col) if r['rev'] else col))
        else:
            cell = cells[r['id']].get((kind, 0, 0))
        pls = places_of.get(cell['id']) if cell else None
        if not pls:
            print('UYARI: %s %s %s için yer bulunamadı' % (rk, kind, no)); continue
        for i, pn in enumerate(pns):  # çekmecelere sırayla dağıt (hangi çekmece olduğu şimdilik önemsiz)
            api.call('POST', '/api/places/%d/parts' % pls[i % len(pls)]['id'], {'part_id': part_by_pn[pn]['id']})
            placed += 1
    out.insert(0, '*** UYGULANDI: %d yerleştirme yapıldı, %d yeni parça eklendi ***' % (placed, len(new_parts)))
    report(a, out)


def open_to_drawers(api, st, racks, a):
    ids = {r['id'] for r in racks.values()}
    open_cells = [c for c in st['cells'] if c['rack_id'] in ids and c['zone'] == 'grid' and c['kind'] == 'open']
    print('Açık raf gözü: %d' % len(open_cells))
    if not a.apply:
        print('*** DENEME: değişiklik yapılmadı. Uygulamak için --apply ***'); return
    for c in open_cells:
        api.call('PUT', '/api/cells/%d' % c['id'], {'kind': 'drawer', 'layout': [4, 4, 4], 'label': c['label']})
    st = api.call('GET', '/api/state')
    cell_ids = {c['id'] for c in open_cells}
    places = defaultdict(list)
    for p in st['places']:
        if p['cell_id'] in cell_ids:
            places[p['cell_id']].append(p)
    parts_at = defaultdict(list)
    for pp in st['placeParts']:
        parts_at[pp['place_id']].append(pp['part_id'])
    moved = 0
    for cid, pls in places.items():
        pls.sort(key=lambda p: (p['r'], p['c']))
        first = pls[0]
        for i, part in enumerate(parts_at.get(first['id'], [])):   # önce hepsi ilk çekmecedeydi; sırayla dağıt
            tgt = pls[i % len(pls)]
            if tgt['id'] != first['id']:
                api.call('DELETE', '/api/places/%d/parts/%d' % (first['id'], part))
                api.call('POST', '/api/places/%d/parts' % tgt['id'], {'part_id': part})
                moved += 1
    print('*** UYGULANDI: %d göz çekmeceye çevrildi, %d parça çekmecelere dağıtıldı ***' % (len(open_cells), moved))


def report(a, lines):
    text = '\n'.join(lines)
    with open(a.report, 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    head = lines[:lines.index('') if '' in lines else len(lines)]
    print('\n'.join(head))
    print('\nAyrıntılı rapor: ' + a.report)


if __name__ == '__main__':
    main()
