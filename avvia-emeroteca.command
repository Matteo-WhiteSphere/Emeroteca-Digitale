#!/bin/bash
# ============================================================
# Avvia Emeroteca Digitale — Doppio click per lanciare
# ============================================================

# Percorso della cartella del progetto (si adatta se sposti la cartella)
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "📂 Cartella progetto: $DIR"
cd "$DIR" || { echo "❌ Impossibile entrare in $DIR"; read -p "Premi Invio per chiudere..."; exit 1; }

# Controlla se npx/serve è disponibile
if ! command -v npx &> /dev/null; then
    echo "❌ npx non trovato. Installa Node.js da https://nodejs.org"
    read -p "Premi Invio per chiudere..."
    exit 1
fi

echo "🚀 Avvio server su http://localhost:8765 ..."
echo "   (Premi Ctrl+C per fermare)"
echo ""

# Avvia serve (mantiene il terminale aperto)
npx serve -l 8765

# Se serve si ferma, aspetta input prima di chiudere
echo ""
echo "🛑 Server fermato."
read -p "Premi Invio per chiudere questa finestra..."
