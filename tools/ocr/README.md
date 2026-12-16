# OCR dei giornali (solo in locale, macOS)

Testo estratto con il riconoscimento testo integrato di macOS (framework Vision), senza servizi esterni.

1. `swiftc -O ocr.swift -o ocr` → compila l'OCR (`./ocr <immagine> <out.json>`: righe + posizioni).
2. `./ocr` su ogni foto di pagina → `json/IMG_xxxx.json`.
3. `assemble.py` → ricompone colonne e paragrafi, rilegge ogni colonna ritagliata per non perdere righe,
   esclude pubblicità/tabelle/cartine (zone `EXCLUDE`, da adattare a ogni numero) e divide gli articoli (`ARTICLES`, dal sommario).
4. `build_docs.py <out.json>` → aggiunge tag, argomenti, firme, collegamenti e scrive il formato di `data/documents.json`.

Le zone, gli articoli e i tag sono quelli di *Lotta Comunista* n. 675 (novembre 2026): per un nuovo numero vanno aggiornati.
L'OCR può contenere refusi: la posizione (pagina, §) resta comunque affidabile per tornare alla foto originale (`scans`).
