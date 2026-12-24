#!/bin/bash
# Installazione guidata di Cicli Drigani 4.0 — gratis su Cloudflare + Firebase (piano Spark).
#
# Uso, dal Terminale del Mac:
#   cd ~/Downloads/cicli-drigani-app && bash installa.sh            → installazione completa
#   bash installa.sh ricopia                                         → ricopia i dati dalla 3.0 (solo ciò che è cambiato)
#
# L'app viene pubblicata da Cloudflare in automatico a ogni aggiornamento del codice su GitHub
# (aleterra7-a11y/cicli-drigani-app): questo script non deve accedere a Cloudflare.
#
# Si può rilanciare quando vuoi: i passaggi già fatti vengono saltati.
# La 3.0 non viene mai modificata: dal vecchio progetto si LEGGE soltanto.

cd "$(dirname "$0")" || exit 1
STATE=".installazione-cloudflare"
mkdir -p "$STATE"
NEW_PROJECT="cicli-drigani-gestionale"
OLD_PROJECT="magazzino-ciclii-drigani"
APP_URL="https://cicli-drigani.aleterra7.workers.dev"
CF_SETTINGS="https://dash.cloudflare.com/2d309093a35cb32e03dea2d8b6119599/workers/services/view/cicli-drigani/production/settings"

blu()   { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
ok()    { printf "\033[0;32m✔ %s\033[0m\n" "$1"; }
avviso(){ printf "\033[0;33m! %s\033[0m\n" "$1"; }
errore(){ printf "\033[0;31m✖ %s\033[0m\n" "$1"; exit 1; }
fatto() { [ -f "$STATE/$1" ]; }
segna() { touch "$STATE/$1"; }
pausa() { printf "\n"; read -r -p "   Quando hai fatto, premi Invio per continuare… " _; }
pulisci_percorso() { local p="$1"; p="${p%\"}"; p="${p#\"}"; p="${p%\'}"; p="${p#\'}"; p="${p//\\ / }"; p="${p%"${p##*[![:space:]]}"}"; echo "$p"; }

# Cerca la chiave di servizio di un progetto in Download, altrimenti la chiede
trova_chiave() {
  local project="$1" label="$2" file
  file=$(ls -t "$HOME/Downloads/$project"-firebase-adminsdk-*.json 2>/dev/null | head -1)
  if [ -n "$file" ]; then echo "$file"; return; fi
  {
    echo ""
    echo "   Serve la chiave di servizio del progetto $label ($project):"
    echo "   1. Apri (con garanzieciclidrigani@gmail.com):"
    echo "      https://console.firebase.google.com/project/$project/settings/serviceaccounts/adminsdk"
    echo "   2. Premi \"Genera nuova chiave privata\" → Genera chiave: il file finisce in Download."
    echo "   La chiave resta solo sul tuo Mac: non inviarla a nessuno."
  } >&2
  while true; do
    read -r -p "   Quando è scaricata premi Invio (oppure trascina qui il file e premi Invio): " file
    file=$(pulisci_percorso "$file")
    [ -z "$file" ] && file=$(ls -t "$HOME/Downloads/$project"-firebase-adminsdk-*.json 2>/dev/null | head -1)
    if [ -n "$file" ] && [ -f "$file" ] && grep -q "\"project_id\": *\"$project\"" "$file"; then echo "$file"; return; fi
    avviso "Non trovo una chiave valida del progetto $project, riprova." >&2
  done
}

salute() { curl -s "$APP_URL/api/health" 2>/dev/null; }

ricopia() {
  blu "Copia dei dati dalla 3.0 (la 3.0 viene solo letta)"
  OLD_KEY=$(trova_chiave "$OLD_PROJECT" "VECCHIO (la 3.0)")
  NEW_KEY=$(cat "$STATE/new-key")
  [ -f "$NEW_KEY" ] || NEW_KEY=$(trova_chiave "$NEW_PROJECT" "NUOVO")
  HASH_ARGS=()
  if [ -f "$STATE/hash-key" ]; then
    HASH_ARGS=(--hash-key "$(cat "$STATE/hash-key")")
  else
    echo ""
    echo "   Facoltativo: per far tenere a tutti la PASSWORD attuale serve un codice della 3.0."
    echo "   Apri https://console.firebase.google.com/project/$OLD_PROJECT/authentication/users"
    echo "   → menu ⋮ in alto a destra nella tabella utenti → \"Parametri hash della password\""
    echo "   → copia il valore di base64_signer_key."
    read -r -p "   Incollalo qui (o premi Invio per saltare: ognuno reimposterà la password con un link): " HK
    if [ -n "$HK" ]; then echo "$HK" > "$STATE/hash-key"; chmod 600 "$STATE/hash-key"; HASH_ARGS=(--hash-key "$HK"); fi
  fi
  node scripts/migrate.mjs --from-key "$OLD_KEY" --to-key "$NEW_KEY" \
    --app-url "$APP_URL" \
    --admins "$(cat "$STATE/admins")" --default-role magazzino "${HASH_ARGS[@]}" \
    || errore "Copia interrotta: rilancia \"bash installa.sh ricopia\", riprende da dove era."
  segna migrazione
  ok "Dati copiati"
}

case "$1" in
  ricopia) fatto firebase-config || errore "Prima fai l'installazione completa (bash installa.sh)."; ricopia; exit 0 ;;
esac

# ---------------------------------------------------------------------------
blu "1/6 · Controllo e installazione dei componenti"
command -v node >/dev/null || errore "Node.js non è installato. Scaricalo da https://nodejs.org (versione LTS) e rilancia."
NODE_MAJ=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJ" -ge 20 ] || errore "Serve Node.js 20 o successivo (hai la $(node -v)). Aggiorna da https://nodejs.org e rilancia."
if ! fatto npm; then
  npm install --no-audit --no-fund || errore "Installazione dei componenti non riuscita."
  segna npm
fi
ok "Componenti pronti"

# ---------------------------------------------------------------------------
blu "2/6 · Chiave del nuovo progetto Firebase"
if [ -f "$STATE/new-key" ] && [ -f "$(cat "$STATE/new-key")" ]; then
  NEW_KEY=$(cat "$STATE/new-key")
else
  NEW_KEY=$(trova_chiave "$NEW_PROJECT" "NUOVO")
  echo "$NEW_KEY" > "$STATE/new-key"
fi
ok "Chiave: $(basename "$NEW_KEY")"

# ---------------------------------------------------------------------------
blu "3/6 · App online"
until salute | grep -q '"ok":true'; do
  avviso "L'app non risponde ancora su $APP_URL (la pubblicazione automatica può richiedere 2-3 minuti)."
  sleep 20
done
ok "App online: $APP_URL"

# ---------------------------------------------------------------------------
blu "4/6 · Chiave di servizio sul server Cloudflare"
until salute | grep -q '"serviceAccount":true'; do
  pbcopy < "$NEW_KEY"
  echo ""
  echo "   Ho COPIATO la chiave negli appunti (Cmd+V per incollarla). Ora:"
  echo "   1. Apri $CF_SETTINGS"
  echo "   2. Sezione \"Variables and Secrets\" → \"+ Add\""
  echo "   3. Type: Secret · Variable name: GOOGLE_SERVICE_ACCOUNT · Value: Cmd+V"
  echo "   4. Premi \"Deploy\" (o \"Save\")"
  pausa
  sleep 5
done
pbcopy < /dev/null
ok "Chiave di servizio attiva sul server"

# ---------------------------------------------------------------------------
blu "5/6 · Funzioni AI (facoltativo)"
if salute | grep -q '"ai":true'; then
  ok "Gemini attivo"
elif fatto no-ai; then
  ok "Saltato (puoi aggiungerlo quando vuoi: GEMINI_API_KEY in $CF_SETTINGS)"
else
  echo "   Riepilogo, lettura etichette e DDT, stima prezzi: servono una chiave Gemini gratuita."
  echo "   1. Crea la chiave su https://aistudio.google.com/apikey → \"Create API key\" → copia"
  echo "   2. Apri $CF_SETTINGS → \"Variables and Secrets\" → \"+ Add\""
  echo "      Type: Secret · Variable name: GEMINI_API_KEY · Value: incolla → \"Deploy\""
  read -r -p "   Premi Invio quando hai fatto, oppure scrivi salta: " R
  if [ "$R" = "salta" ]; then segna no-ai; ok "Saltato"
  else sleep 5; salute | grep -q '"ai":true' && ok "Gemini attivo" || avviso "Gemini non ancora attivo: rilancia lo script dopo averlo aggiunto."; fi
fi

# ---------------------------------------------------------------------------
blu "6/6 · Configurazione del progetto Firebase e copia dei dati"
if ! fatto firebase-config; then
  node scripts/configura-firebase.mjs --key "$NEW_KEY" --app-url "$APP_URL"
  case $? in
    0) segna firebase-config ;;
    2) avviso "Sistema i punti segnalati qui sopra, poi rilancia lo script."; exit 1 ;;
    *) errore "Configurazione non riuscita." ;;
  esac
fi
ok "Firebase configurato"

if [ ! -f "$STATE/admins" ]; then
  read -r -p "   Chi sarà amministratore? (email separate da virgola) [garanzieciclidrigani@gmail.com]: " ADM
  echo "${ADM:-garanzieciclidrigani@gmail.com}" > "$STATE/admins"
fi
if fatto migrazione; then
  ok "Già copiati. Per aggiornarli: bash installa.sh ricopia"
else
  ricopia
fi

printf "\n\033[1;32m🎉 Fatto! La nuova app è qui:  %s\033[0m\n\n" "$APP_URL"
cat <<EOF
   Su iPhone:  apri il link in Safari → Condividi → "Aggiungi alla schermata Home"
               → apri l'app dall'icona → accedi → Profilo → Attiva notifiche.
   Sul Mac:    apri il link in Chrome o Safari e accedi.

   La 3.0 continua a funzionare come prima. Quando vuoi passare definitivamente:
     bash installa.sh ricopia    (ricopia solo ciò che è cambiato nel frattempo)
EOF
