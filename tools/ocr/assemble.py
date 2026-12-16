"""Ricompone il testo OCR (Vision) del n. 675 in articoli -> paragrafi.
Uso: python3 assemble.py > articles.json
"""
import json, re, statistics as st, sys

PAGE_IMG = {p: f'IMG_{8673 + p}' for p in range(1, 25)}

# Zone escluse (x0, y0, x1, y1) normalizzate, origine in alto a sinistra
EXCLUDE = {
    1:  [(0.76, 0.40, 1.0, 1.0)],                       # sommario
    2:  [(0.0, 0.72, 0.195, 1.0)],                      # pubblicità libro
    6:  [(0.64, 0.05, 1.0, 0.35), (0.0, 0.76, 0.205, 1.0)],  # cartina, pubblicità
    8:  [(0.0, 0.76, 0.37, 1.0)],                       # novità editoriale
    10: [(0.0, 0.79, 0.21, 1.0)],                       # pubblicità libro
    13: [(0.78, 0.0, 1.0, 0.17)],                       # copertina libro
    14: [(0.575, 0.13, 1.0, 0.71)],                     # tabella midterm
    15: [(0.79, 0.76, 1.0, 1.0)],                       # pubblicità libro
    16: [(0.47, 0.03, 1.0, 0.43), (0.0, 0.76, 0.2, 1.0), (0.79, 0.94, 1.0, 1.0)],  # cartina, libro, colophon
    17: [(0.52, 0.06, 1.0, 0.21)],                      # tabella consorzio
    19: [(0.37, 0.0, 1.0, 1.0)],                        # tabella 100 gruppi
    20: [(0.0, 0.76, 0.26, 1.0)],                       # pubblicità libro
}
# Riquadri letti a parte e messi in testa all'articolo
LEAD_BOX = {24: (0.0, 0.14, 1.0, 0.462)}
# Riquadri letti a parte e messi in coda (box di approfondimento)
SIDE_BOX = {6: ('Imperi, dittatori e transizioni', (0.40, 0.15, 0.97, 0.765))}

ARTICLES = [
    # (pagine, occhiello, titolo)
    ([1], None, 'Armi cyber e negoziato'),
    ([2], 'Lenin – "Opere"', "Le premesse dell'Ottobre 1917"),
    ([3], None, 'Sovranisti cooptati nel direttorio europeo'),
    ([4], 'Osservatorio da Parigi', "La questione dell'istruzione nell'inverno demografico"),
    ([5], 'Cronache europee', 'Esito incerto della vittoria degli studenti in Serbia'),
    ([6], None, 'Paraguay: una crisi del Mercosur'),
    ([7], None, 'Intese sovrapposte tra Europa e Golfo'),
    ([8], "L'antica Roma dalla repubblica all'impero", 'Il tribunato di Gaio Gracco (I)'),
    ([9], 'Pagine di storia del movimento operaio', 'Il trattato di Rapallo'),
    ([10], 'Atomo e industrializzazione della scienza', 'Strumenti e teorie dello sviluppo scientifico'),
    ([11], 'Le culture politiche in Italia', 'Molteplici facce nel Novantotto di Milano'),
    ([12, 13], None, "Crisi dell'ordine, riarmo e intelligenza artificiale"),
    ([14], 'Le elezioni in USA', 'Le midterm avviano la corsa presidenziale'),
    ([15], 'Cronache del nuovo nazionalismo americano', 'Onda blu al Senato'),
    ([16], "La battaglia mondiale dell'energia", 'La rete elettrica cinese'),
    ([17], 'Militarizzazione dello spazio', 'Rincorsa europea su satelliti e lanciatori'),
    ([18, 19], 'Profitti, dividendi e interessi nel 2025', "Crisi dell'ordine e Cina catalizzano la ristrutturazione europea in Italia"),
    ([20], None, 'Deng Xiaoping a rovescio tra Europa e Cina'),
    ([21], 'Bolla AI, bolla finanziaria e bolla del debito pubblico', 'Enigma delle tre bolle'),
    ([22, 23], None, 'Riequilibrio americano e iniziativa tedesca'),
    ([24], None, 'Guerra nel banco frigo'),
]


def inside(l, r):
    cx, cy = l['x'] + l['w'] / 2, l['y'] + l['h'] / 2
    return r[0] <= cx <= r[2] and r[1] <= cy <= r[3]


def title_bottom(lines, med):
    big = [l for l in lines if l['h'] > 2.0 * med and l['y'] < 0.3]
    return max((l['y'] + l['h'] for l in big), default=0.03) + 0.005


def columns(lines):
    xs = sorted(l['x'] for l in lines)
    groups, cur = [], [xs[0]]
    for x in xs[1:]:
        if x - cur[-1] > 0.035:
            groups.append(cur); cur = [x]
        else:
            cur.append(x)
    groups.append(cur)
    # tieni solo gruppi consistenti (inizio colonna reale)
    lefts = [min(g) for g in groups if len(g) >= 6]
    return lefts or [0.0]


def join_lines(a, b):
    a = a.rstrip()
    if re.search(r'[A-Za-zàèéìòù][-‐‑]$', a) and re.match(r'[a-zàèéìòù]', b):
        return a[:-1] + b
    return a + ' ' + b


def to_paragraphs(lines, med):
    """lines già ordinate in lettura, ognuna con 'col_left'."""
    paras, cur, prev, by_gap, nlines = [], '', None, False, 0
    for l in lines:
        t = l['t'].strip()
        if not t:
            continue
        new = False; reason_gap = False
        if prev is None:
            new = True
        else:
            gap = l['y'] - (prev['y'] + prev['h'])
            indent = l['x'] - l['base']
            col_change = l['col_left'] != prev['col_left'] or l['page'] != prev['page']
            sentence_end = re.search(r'[.!?»”"):;]\s*$', cur.strip()) is not None
            heading = by_gap and nlines <= 2 and len(cur) < 70 and not sentence_end
            if not col_change and gap > 1.1 * med:
                new = True; reason_gap = True               # stacco verticale (titoletti, paragrafi)
            elif not col_change and sentence_end and prev['w'] < 0.82 * prev.get('colw', 1):
                new = True; reason_gap = False              # riga precedente corta = fine capoverso
            elif indent > 0.007 and (sentence_end or heading):
                new = True; reason_gap = False              # rientro di capoverso (o dopo un titoletto)
            else:
                reason_gap = False
            if prev is not None and prev.get('box') != l.get('box'):
                new = True
        if new and cur:
            paras.append(cur.strip())
            cur = ''
        if new:
            by_gap = prev is not None and reason_gap
            nlines = 0
        cur = join_lines(cur, t) if cur else t
        nlines += 1
        prev = l
    if cur:
        paras.append(cur.strip())
    # unisci frammenti minuscoli che continuano (errori di rientro)
    out = []
    for p in paras:
        if out and re.match(r'[a-zàèéìòù,;]', p):
            out[-1] = join_lines(out[-1], p)
        else:
            out.append(p)
    return out


def read_region(lines, med, page, box=None):
    if not lines:
        return []
    lefts = columns(lines)
    for l in lines:
        l['col_left'] = max([c for c in lefts if c <= l['x'] + 0.02] or [lefts[0]])
        l['page'] = page
        l['box'] = box
    # baseline locale: le foto non sono perfettamente dritte, la colonna "pende"
    for l in lines:
        near = sorted(o['x'] for o in lines if o['col_left'] == l['col_left'] and abs(o['y'] - l['y']) < 0.05)
        l['base'] = near[len(near) // 4] if near else l['x']
    for c in set(l['col_left'] for l in lines):
        ws = sorted(o['w'] for o in lines if o['col_left'] == c)
        for l in lines:
            if l['col_left'] == c:
                l['colw'] = ws[len(ws) // 2]
    lines.sort(key=lambda l: (l['col_left'], l['y']))
    return lines


import os, subprocess
from PIL import Image
SCANS = '/Volumes/SSD GAL/Lotta_Comunista_Numero_675'
_img_cache = {}


def ocr_crop(p, box, tag):
    """OCR di un ritaglio (coordinate normalizzate) con cache; righe rimappate sulla pagina."""
    os.makedirs('tiles', exist_ok=True)
    out = f'tiles/{p:02d}_{tag}.json'
    if not os.path.exists(out):
        if p not in _img_cache:
            _img_cache.clear()
            _img_cache[p] = Image.open(f'{SCANS}/{PAGE_IMG[p]}.png')
        im = _img_cache[p]; W, H = im.size
        x0, y0, x1, y1 = box
        im.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H))).save('tiles/_tmp.png')
        subprocess.run(['./ocr', 'tiles/_tmp.png', out], check=True, capture_output=True)
    x0, y0, x1, y1 = box
    res = []
    for l in json.load(open(out)):
        res.append({'t': l['t'], 'x': x0 + l['x'] * (x1 - x0), 'y': y0 + l['y'] * (y1 - y0),
                    'w': l['w'] * (x1 - x0), 'h': l['h'] * (y1 - y0), 'c': l['c']})
    return res


def refine(p, body, med, tb):
    """Rilegge ogni colonna ritagliata (due metà sovrapposte): recupera le righe perse."""
    if len(body) < 20:
        return body
    lines = read_region([dict(l) for l in body], med, p)
    cols = sorted(set(l['col_left'] for l in lines))
    new = []
    for i, c in enumerate(cols):
        cl = [l for l in lines if l['col_left'] == c]
        if len(cl) < 8:
            new += cl
            continue
        rights = sorted(l['x'] + l['w'] for l in cl)
        x0 = max(0.0, min(l['x'] for l in cl) - 0.008)
        x1 = min(1.0, rights[int(len(rights) * 0.9)] + 0.008)
        if i + 1 < len(cols):
            x1 = min(x1, cols[i + 1] - 0.002)
        y0 = max(tb, min(l['y'] for l in cl) - 0.01)
        y1 = min(1.0, max(l['y'] + l['h'] for l in cl) + 0.05)
        mid = (y0 + y1) / 2
        got = ocr_crop(p, (x0, y0, x1, mid + 0.02), f'c{i}a') + ocr_crop(p, (x0, mid - 0.02, x1, y1), f'c{i}b')
        got.sort(key=lambda l: l['y'])
        dedup = []
        for l in got:
            if dedup and abs((l['y'] + l['h'] / 2) - (dedup[-1]['y'] + dedup[-1]['h'] / 2)) < 0.5 * med:
                if len(l['t']) > len(dedup[-1]['t']):
                    dedup[-1] = l
                continue
            dedup.append(l)
        dedup = [l for l in dedup if l['h'] < 1.9 * med]
        # tieni la lettura più completa tra pagina intera e colonna ritagliata
        if sum(len(l['t']) for l in dedup) >= 0.98 * sum(len(l['t']) for l in cl):
            new += dedup
        else:
            new += cl
    return new


def page_lines(p):
    L = json.load(open(f'json/{PAGE_IMG[p]}.json'))
    med = st.median(l['h'] for l in L)
    tb = title_bottom(L, med)
    excl = EXCLUDE.get(p, [])
    body = [l for l in L if l['y'] >= tb and l['h'] < 1.9 * med
            and not any(inside(l, r) for r in excl)
            and not (p in LEAD_BOX and inside(l, LEAD_BOX[p]))
            and not (p in SIDE_BOX and inside(l, SIDE_BOX[p][1]))]
    body = [l for l in refine(p, body, med, tb)
            if not any(inside(l, r) for r in excl)
            and not (p in LEAD_BOX and inside(l, LEAD_BOX[p]))
            and not (p in SIDE_BOX and inside(l, SIDE_BOX[p][1]))]
    lead = [l for l in L if p in LEAD_BOX and inside(l, LEAD_BOX[p])]
    side = [l for l in L if p in SIDE_BOX and inside(l, SIDE_BOX[p][1]) and l['h'] < 1.9 * med
            and not (l['x'] > 0.6 and l['y'] < 0.43 and l['w'] < 0.14)          # etichette cartina
            and not re.match(r'(IMPERI, DITTATORI|E TRANSIZIONI|In bianco i membri)', l['t'])]
    return med, body, lead, side


def build():
    docs = []
    for i, (pages, kicker, title) in enumerate(ARTICLES, 1):
        content = []
        side_paras = []
        for p in pages:
            med, body, lead, side = page_lines(p)
            if lead:
                lead.sort(key=lambda l: (l['y'], l['x']))
                text = ''
                for l in lead:
                    text = join_lines(text, l['t']) if text else l['t']
                content.append({'page': p, 'text': text.strip()})
            ordered = read_region(body, med, p)
            for t in to_paragraphs(ordered, med):
                content.append({'page': p, 'text': t})
            if side:
                ordered = read_region(side, med, p, box='side')
                for t in to_paragraphs(ordered, med):
                    for piece in re.split(r'\s(?=(?:X{1,2}(?:IX|IV|V?I{0,3})|V?I{1,3}) secolo\.)', t):
                        side_paras.append({'page': p, 'text': piece.strip()})
        if side_paras:
            content.append({'page': side_paras[0]['page'], 'text': f'[Riquadro] {SIDE_BOX[pages[0]][0]}'})
            content += side_paras
        for k, c in enumerate(content, 1):
            c['id'] = f'p-{k}'
        docs.append({'n': i, 'pages': pages, 'kicker': kicker, 'title': title,
                     'scans': [PAGE_IMG[p] + '.png' for p in pages], 'content': content})
    return docs


if __name__ == '__main__':
    json.dump(build(), sys.stdout, ensure_ascii=False, indent=1)
