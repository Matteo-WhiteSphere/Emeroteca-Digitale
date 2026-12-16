# Schema Documento — Emeroteca Digitale

## Struttura JSON (`data/documents.json`)

```json
{
  "documents": [
    { ...oggetto documento... }
  ]
}
```

## Oggetto Documento

| Campo | Tipo | Obbligatorio | Descrizione |
|-------|------|--------------|-------------|
| `id` | string | Sì* | Identificativo univoco (es. `giornale-001`). Se omesso, generato auto. |
| `type` | string | Sì | `"giornale" \| "libro" \| "appunti" \| "altro"` |
| `title` | string | Sì | Titolo visualizzato |
| `date` | string | Sì | Data ISO `YYYY-MM-DD` (usata per filtri e ordinamento) |
| `source` | string | No | Fonte/testata/editore |
| `tags` | string[] | No | Array di tag/argomenti (usati per grafo, filtri, similarità) |
| `content` | Paragraph[] | No | Array di paragrafi (testo ricercabile) |
| `links` | Link[] | No | Collegamenti manuali ad altri documenti |
| `topics` | string[] | No | Argomenti per i cluster del grafo (default: uguali ai `tags`) |
| `kicker` | string | No | Occhiello / rubrica sopra il titolo (es. `Cronache europee`) |
| `author` | string | No | Firma dell'articolo |
| `dateLabel` | string | No | Data da mostrare se quella esatta non c'è (es. `Novembre 2026`); `date` resta per ordinare e filtrare |
| `pages` | number[] | No | Pagine fisiche occupate (es. `[12, 13]`) |
| `scans` | string[] | No | Nomi dei file foto originali da cui viene il testo |

* `id` viene generato automaticamente se mancante (`doc-{index}`).

### Paragraph

```json
{
  "id": "p-1",           // string, obbligatorio* — anchor per link diretti
  "page": 1,             // number, default 1 — pagina fisica
  "text": "Testo..."     // string — contenuto ricercabile
}
```

* `id` generato auto se mancante (`p-{index}`).

### Link

```json
{
  "target": "doc-id",           // string — id documento destinazione
  "type": "riferimento"         // "riferimento" | "argomento" | "relazione"
}
```

## Esempio minimo

```json
{
  "id": "mio-appunto-1",
  "type": "appunti",
  "title": "Riunione progetto X",
  "date": "2024-12-14",
  "tags": ["lavoro", "progetto-x"],
  "content": [
    { "id": "p-1", "page": 1, "text": "Deciso di usare React per il frontend..." },
    { "id": "p-2", "page": 1, "text": "Deadline MVP: 31 gennaio." }
  ],
  "links": [
    { "target": "libro-react", "type": "riferimento" }
  ]
}
```

## Note per l'import

1. **Encoding**: UTF-8
2. **Date**: Sempre `YYYY-MM-DD` (mese/giorno con zero padding)
3. **Tag**: Minuscoli, senza accenti preferibilmente (`economia` non `economía`)
4. **Content**: Ogni paragrafo = blocco logico (non necessariamente pagina fisica). Il campo `page` serve per riferimento citazione.
5. **Links**: Solo riferimenti espliciti. Le similarità per tag sono calcolate automaticamente (Jaccard ≥ 0.3).

## Aggiungere documenti

Opzione A — Modifica diretta `data/documents.json` (array `documents`)
Opzione B — File separati per tipo + script merge (vedi `scripts/merge.js` se creato)
Opzione C — Interfaccia admin futura (non prevista v1)

## Convenzione giornali

Un documento per articolo. `id` = `<testata><numero>-<nn>-<slug-titolo>` (es. `lc675-03-sovranisti-cooptati-nel-direttorio-europeo`),
`source` = `<Testata> n. <numero>`, `page` di ogni paragrafo = pagina fisica del giornale.
Link diretto a un paragrafo: `#doc:<id>:<paraId>` (es. `#doc:lc675-12-crisi-dell-ordine-riarmo-e-intelligenza-artifici:p-7`).
