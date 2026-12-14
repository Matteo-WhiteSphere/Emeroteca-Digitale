# Emeroteca Digitale

Archivio personale consultabile via web: giornali, libri, appunti, documenti vari.  
Ricerca full-text, grafo delle connessioni (Cytoscape.js), visualizzazione documento con scroll alla posizione esatta.

## 🚀 Avvio rapido (locale)

```bash
cd /percorso/Emeroteca-Digitale
python3 -m http.server 8765 --bind 0.0.0.0
# Apri http://localhost:8765
```

> **Perché un server HTTP?** Il caricamento `fetch('data/documents.json')` richiede HTTP(S), non funziona su `file://`.

## 🌐 Deploy su Netlify (da repo GitHub)

1. Push su GitHub: `git push origin main`
2. Su Netlify: **Add new site → Import from Git → Seleziona repo**
3. Build command: *vuoto* (sito statico)
4. Publish directory: `.` (root del repo)
5. Deploy → HTTPS automatico, CDN globale

## 📁 Struttura progetto

```
Emeroteca-Digitale/
├── index.html          # HTML principale
├── styles.css          # CSS con dual theme (CSS variables)
├── app.js              # Logica: ricerca, grafo, viewer
├── data/
│   ├── documents.json  # Tutti i documenti (array)
│   └── schema.md       # Documentazione schema dati
└── README.md
```

## 🎨 Temi (switchabile)

| Palette 1 (Default) | Palette 2 (Red) |
|---------------------|-----------------|
| `#0D0A0B` deep bg   | `#0D0A0B` deep bg |
| `#1D1D1D` base      | `#1D1D1D` base |
| `#2D2D2D` elevated  | `#2D2D2D` elevated |
| `#3D3D3D` hover     | `#3D3D3D` hover |
| `#4D4D4D` border    | `#4D4D4D` border |
| `#F3F3F3` fg/accent | `#D2042D` accent red |

Toggle: pulsante 🌙/☀️ in alto a destra — persiste in `localStorage`. Shortcut: **Ctrl+T**.

## ⌨️ Shortcut

| Tasto | Azione |
|-------|--------|
| `Ctrl+T` | Cambia tema |
| `Esc` (in ricerca) | Pulisce query |
| `Invio` (in ricerca) | Esegue ricerca |
| `Click nodo grafo` | Apre documento / filtra tag |
| `Click risultato` | Apre documento al paragrafo matchato |

## 🔍 Funzionalità

### Ricerca (Fuse.js)
- Full-text su titolo, fonte, tag, contenuto paragrafi
- Pesi: titolo 3×, tag 2×, fonte 1×, contenuto 1×
- Snippet con evidenziazione termini (`<mark>`)
- Paginazione (10 per pagina)

### Filtri facettati
- Tipo: Giornale / Libro / Appunti / Altro
- Tag: multi-select (popolato da dati)
- Data: range from/to

### Grafo (Cytoscape.js + CoSE-Bilkent)
**Nodi:**
- 🟦 Tipi documento (4 nodi fissi, size = conteggio)
- 🟨 Tag (≥2 documenti)
- 🟩 Documenti (colorati per tipo)

**Archi:**
- Grigio: documento → tipo
- Punteggiato: documento → tag
- **Colorati** (manuali): riferimento 🔴 / argomento 🟢 / relazione 🟡
- **Tratteggiati** (auto): similarità Jaccard ≥ 0.3 sui tag

Controlli: etichette on/off, cluster per tipo, scelta layout.

### Visualizzazione documento
- Paragrafi con numero pagina (`p. 3 §5`)
- Evidenziazione termine cercato
- Navigazione ← → + dropdown salto paragrafo
- URL hash per deep linking: `#doc:giornale-001:p-3:query`

## 📥 Aggiungere documenti

Modifica `data/documents.json` → array `documents[]`.

### Schema minimo

```json
{
  "id": "giornale-001",
  "type": "giornale",
  "title": "La Repubblica - 15 marzo 2024",
  "date": "2024-03-15",
  "source": "La Repubblica",
  "tags": ["politica", "economia"],
  "content": [
    { "id": "p-1", "page": 1, "text": "Testo paragrafo..." },
    { "id": "p-2", "page": 2, "text": "Altro paragrafo..." }
  ],
  "links": [
    { "target": "appunto-042", "type": "riferimento" }
  ]
}
```

| Campo | Note |
|-------|------|
| `type` | `giornale \| libro \| appunti \| altro` |
| `date` | ISO `YYYY-MM-DD` (obbligatorio per filtri) |
| `content[].page` | Pagina fisica (per citazione) |
| `content[].id` | Anchor per link diretti (`#p-5`) |
| `links[].type` | `riferimento \| argomento \| relazione` |

### Best practice tag
- Minuscoli, singolari: `economia` non `Economia`/`economiche`
- Coerenza: stessi tag = archi nel grafo + similarità auto

## 🛠️ Librerie (CDN jsDelivr)

| Libreria | Versione | Uso |
|----------|----------|-----|
| jQuery | 3.7.1 | DOM, eventi, AJAX |
| Fuse.js | 7.0.0 | Ricerca fuzzy |
| Cytoscape.js | 3.30.0 | Grafo |
| cose-bilkent | 4.1.0 | Layout clusterizzato |

Funzionano offline se salvate in `lib/` e referenziate localmente.

## 📦 Scala prevista

- **Qualche centinaio** documenti → JSON statico + ricerca client-side OK
- **Migliaia** → migrare a IndexedDB (stesso `app.js`, cambia solo `loadDocuments()`)
- **Decine di migliaia** → backend search (MeiliSearch, Typesense) + API

## 🔧 Personalizzazione

### Colori tipo documento (CSS variables in `:root`)

```css
--type-giornale: #4A90D9;
--type-libro:    #6BCB77;
--type-appunti:  #FFD93D;
--type-altro:    #A87DFF;
```

### Soglia similarità auto (in `app.js`)

```javascript
if (jaccard >= 0.3) { ... }  // cambia 0.3 → 0.4 per meno archi
```

### Layout grafo default

```javascript
layout: 'cose-bilkent'  // opzioni: 'cose', 'concentric', 'grid'
```

## 🐛 Troubleshooting

| Problema | Soluzione |
|----------|-----------|
| Grafo vuoto | Controlla console: `fetch` fallito → serve server HTTP |
| Ricerca non trova | Verifica `documents.json` valido (JSON lint) |
| Tema non persiste | `localStorage` bloccato? (privacy mode) |
| Scroll paragrafo non funziona | `id` paragrafo duplicato? Deve essere univoco per documento |

## 📄 Licenza

MIT — uso personale libero.

---

**Prossimi step possibili** (dimmi se servono):
- Import da CSV/Excel → JSON
- OCR integrato (Tesseract.js) per immagini
- Annotazioni personali su paragrafi (salvate in IndexedDB)
- Esportazione PDF/EPUB selezione
- Full-text search server-side (MeiliSearch su Fly.io/Render)
