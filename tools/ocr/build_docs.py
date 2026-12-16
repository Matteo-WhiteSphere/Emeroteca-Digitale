"""articles.json (OCR ricomposto) -> data/documents.json dell'Emeroteca."""
import json, re, sys, unicodedata

OUT = sys.argv[1]
A = json.load(open('articles.json'))

META = {
    1:  (['intelligenza artificiale', 'cyberguerra', 'Kissinger', 'Stati Uniti', 'Cina', 'nucleare', 'negoziato'], ['intelligenza artificiale', 'guerra e riarmo']),
    2:  (['Lenin', 'rivoluzione russa', 'bolscevichi', 'fascismo', 'Cervetto', 'democrazia'], ['teoria marxista', 'storia']),
    3:  (['Unione Europea', 'sovranisti', 'riarmo', 'Italia', 'Germania', 'Ucraina'], ['Europa', 'guerra e riarmo']),
    4:  (['Francia', 'istruzione', 'demografia', 'bilancio', 'gerontocrazia'], ['Europa']),
    5:  (['Serbia', 'Vučić', 'studenti', 'nazionalismo', 'Balcani'], ['Europa']),
    6:  (['Paraguay', 'Mercosur', 'Brasile', 'America Latina', 'banca', 'Stroessner'], ['America Latina']),
    7:  (['Golfo', 'Arabia Saudita', 'Turchia', 'Israele', 'Unione Europea', 'Egitto'], ['Medio Oriente', 'Europa']),
    8:  (['antica Roma', 'Gaio Gracco', 'tribunato', 'riforma agraria'], ['storia']),
    9:  (['Rapallo', 'Germania', 'Radek', 'nazionalbolscevismo', 'KPD', 'Russia sovietica'], ['storia', 'teoria marxista']),
    10: (['scienza', 'atomo', 'fisica', 'Rutherford', 'Planck', 'spettroscopia'], ['scienza e tecnologia', 'storia']),
    11: (['1898', 'Milano', 'Bava Beccaris', 'Rudinì', 'socialisti', 'cattolici'], ['storia', 'Italia']),
    12: (['intelligenza artificiale', 'riarmo', "crisi dell'ordine", 'Lenin', 'Cina', 'Stati Uniti', 'imperialismo'], ['intelligenza artificiale', 'guerra e riarmo', 'teoria marxista']),
    13: (['Stati Uniti', 'midterm', 'elezioni', 'Trump', 'democratici', 'repubblicani'], ['Stati Uniti']),
    14: (['Stati Uniti', 'Senato', 'midterm', 'democratici', 'Texas', 'Georgia', 'Michigan'], ['Stati Uniti']),
    15: (['Cina', 'energia', 'rete elettrica', 'UHV', 'carbone'], ['Cina', 'energia']),
    16: (['spazio', 'satelliti', 'IRIS2', 'Starlink', 'lanciatori', 'Unione Europea'], ['Europa', 'guerra e riarmo', 'scienza e tecnologia']),
    17: (['Italia', 'profitti', 'dividendi', 'banche', 'Stellantis', 'Cina'], ['Italia', 'economia', 'Cina']),
    18: (['Cina', 'Unione Europea', 'Deng Xiaoping', 'joint venture', 'investimenti'], ['Cina', 'Europa']),
    19: (['bolla AI', 'finanza', 'debito pubblico', 'Nvidia', 'OpenAI'], ['economia', 'intelligenza artificiale']),
    20: (['Germania', 'Stati Uniti', 'Merz', 'Trump', 'NATO'], ['Europa', 'Stati Uniti']),
    21: (['salari', 'inflazione', 'Germania', 'Italia', 'metalmeccanici', 'immigrazione', 'cyberguerra'], ['lavoro e salari', 'Europa']),
}
# collegamenti manuali (n -> [(n, tipo)])
LINKS = {
    1:  [(12, 'argomento'), (19, 'argomento')],
    12: [(19, 'argomento'), (16, 'argomento')],
    13: [(14, 'riferimento')],
    17: [(18, 'argomento')],
    3:  [(20, 'argomento'), (16, 'argomento')],
    2:  [(9, 'relazione')],
    21: [(1, 'relazione')],
}

SIG = re.compile(r'(?:^|\s)(?:(?:ie-|i)\s+)?((?:[A-Z]\.\s?){1,3}|[A-ZÀ-Ý]{2,}(?:\s[A-ZÀ-Ý]{2,}){1,3})\s*$')


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:48].rstrip('-')


AUTHOR = {6: 'P. R.', 12: 'GUIDO LA BARBERA'}
ids = {a['n']: f"lc675-{a['n']:02d}-{slug(a['title'])}" for a in A}
docs = []
for a in A:
    content = [dict(c) for c in a['content']]
    author = None
    m = SIG.search(content[-1]['text'])
    if m:
        author = m.group(1).strip()
        rest = content[-1]['text'][:m.start()].strip()
        if rest:
            content[-1]['text'] = rest
        else:
            content.pop()
    if a['n'] in AUTHOR:
        author = AUTHOR[a['n']]
        content = [c for c in content if c['text'].strip().upper() != author.upper()]
    if author and author.isupper() and ' ' in author and '.' not in author:
        author = author.title()
    for k, c in enumerate(content, 1):
        c['id'] = f'p-{k}'
    tags, topics = META[a['n']]
    full = ' '.join(c['text'] for c in content).lower()
    missing = [t for t in tags if t.lower().split()[0][:6] not in full]
    if missing:
        print(f"  #{a['n']} tag non trovati nel testo: {missing}", file=sys.stderr)
    doc = {
        'id': ids[a['n']],
        'type': 'giornale',
        'title': a['title'],
        'kicker': a['kicker'],
        'date': '2026-11-01',
        'dateLabel': 'Novembre 2026',
        'source': 'Lotta Comunista n. 675',
        'author': author,
        'pages': a['pages'],
        'scans': a['scans'],
        'tags': tags,
        'topics': topics,
        'content': [{'id': c['id'], 'page': c['page'], 'text': c['text']} for c in content],
        'links': [{'target': ids[t], 'type': ty} for t, ty in LINKS.get(a['n'], [])],
    }
    docs.append({k: v for k, v in doc.items() if v not in (None, [])})

json.dump({'documents': docs}, open(OUT, 'w'), ensure_ascii=False, indent=2)
print(f'{len(docs)} documenti -> {OUT}', file=sys.stderr)
for d in docs:
    print(f"  {d['id']:55} pp{d['pages']} §{len(d['content']):2} firma={d.get('author')}", file=sys.stderr)
