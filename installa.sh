#!/bin/bash
# Installazione guidata di Cicli Drigani 4.0 — gratis su Cloudflare + Firebase (piano Spark).
#
# Uso, dal Terminale del Mac:
#   cd ~/Downloads/cicli-drigani-app && bash installa.sh            → installazione completa
#   bash installa.sh ricopia                                         → ricopia i dati dalla 3.0 (solo ciò che è cambiato)
#   bash installa.sh aggiorna                                        → pubblica una nuova versione dell'app
#
# Si può rilanciare quando vuoi: i passaggi già fatti vengono saltati.
# La 3.0 non viene mai modificata: dal vecchio progetto si LEGGE soltanto.

cd "$(dirname "$0")" || exit 1
STATE=".installazione-cloudflare"
mkdir -p "$STATE"
NEW_PROJECT="cicli-drigani-gestionale"
OLD_PROJECT="magazzino-ciclii-drigani"
WR="npx --no-install wrangler"
[ -f "$STATE/cf-token" ] && export CLOUDFLARE_API_TOKEN="$(cat "$STATE/cf-token")"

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

APP_URL=$(cat "$STATE/app-url" 2>/dev/null)

pubblica() {
  blu "Pubblicazione dell'app su Cloudflare"
  npm run build || errore "Compilazione non riuscita."
  local out
  out=$($WR deploy 2>&1 | tee /dev/stderr) || errore "Pubblicazione non riuscita."
  local url
  url=$(echo "$out" | grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' | head -1)
  [ -n "$url" ] && APP_URL="$url" && echo "$APP_URL" > "$STATE/app-url"
  ok "App online: $APP_URL"
}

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
    --app-url "$APP_URL" --import-token "$(cat "$STATE/import-token")" \
    --admins "$(cat "$STATE/admins")" --default-role magazzino "${HASH_ARGS[@]}" \
    || errore "Copia interrotta: rilancia \"bash installa.sh ricopia\", riprende da dove era."
  segna migrazione
  ok "Dati copiati"
}

case "$1" in
  aggiorna) pubblica; exit 0 ;;
  ricopia) [ -n "$APP_URL" ] || errore "Prima fai l'installazione completa (bash installa.sh)."; ricopia; exit 0 ;;
esac

# ---------------------------------------------------------------------------
blu "1/7 · Controllo e installazione dei componenti"
command -v node >/dev/null || errore "Node.js non è installato. Scaricalo da https://nodejs.org (versione LTS) e rilancia."
NODE_MAJ=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJ" -ge 20 ] || errore "Serve Node.js 20 o successivo (hai la $(node -v)). Aggiorna da https://nodejs.org e rilancia."
if ! fatto npm; then
  npm install --no-audit --no-fund || errore "Installazione dei componenti non riuscita."
  segna npm
fi
ok "Componenti pronti"

# ---------------------------------------------------------------------------
blu "2/7 · Chiave del nuovo progetto Firebase"
if [ -f "$STATE/new-key" ] && [ -f "$(cat "$STATE/new-key")" ]; then
  NEW_KEY=$(cat "$STATE/new-key")
else
  NEW_KEY=$(trova_chiave "$NEW_PROJECT" "NUOVO")
  echo "$NEW_KEY" > "$STATE/new-key"
fi
ok "Chiave: $(basename "$NEW_KEY")"

# ---------------------------------------------------------------------------
blu "3/7 · Accesso a Cloudflare"
until $WR whoami 2>/dev/null | grep -q "You are logged in"; do
  unset CLOUDFLARE_API_TOKEN
  echo ""
  echo "   Serve un codice di accesso a Cloudflare (si crea una volta sola):"
  echo "   1. Apri https://dash.cloudflare.com/profile/api-tokens  (con aleterra7@gmail.com)"
  echo "   2. \"Create Token\" → accanto a \"Edit Cloudflare Workers\" premi \"Use template\""
  echo "   3. In fondo \"Continue to summary\" → \"Create Token\" → premi \"Copy\""
  read -r -s -p "   Incolla qui il codice (non si vede mentre incolli) e premi Invio: " CFT; echo ""
  CFT=$(echo "$CFT" | tr -d '[:space:]')
  [ -z "$CFT" ] && continue
  export CLOUDFLARE_API_TOKEN="$CFT"
  if $WR whoami 2>/dev/null | grep -q "You are logged in"; then
    printf %s "$CFT" > "$STATE/cf-token"; chmod 600 "$STATE/cf-token"
  else
    avviso "Codice non valido, riprova."
  fi
done
ok "Collegato a Cloudflare"

# ---------------------------------------------------------------------------
blu "4/7 · Pubblicazione dell'app"
if ! fatto deploy || [ -z "$APP_URL" ]; then pubblica; segna deploy; else ok "Già online: $APP_URL"; fi

# ---------------------------------------------------------------------------
blu "5/7 · Chiavi segrete del server"
if ! fatto secret-sa; then
  $WR secret put GOOGLE_SERVICE_ACCOUNT < "$NEW_KEY" || errore "Chiave di servizio non salvata."
  segna secret-sa
fi
if ! fatto secret-token; then
  [ -f "$STATE/import-token" ] || { openssl rand -hex 24 > "$STATE/import-token"; chmod 600 "$STATE/import-token"; }
  printf %s "$(cat "$STATE/import-token")" | $WR secret put MIGRATION_TOKEN || errore "Codice di migrazione non salvato."
  segna secret-token
fi
if ! fatto secret-gemini; then
  echo ""
  echo "   Funzioni AI (riepilogo, lettura etichette e DDT, stima prezzi): serve una chiave Gemini gratuita."
  echo "   Creala su https://aistudio.google.com/apikey (con garanzieciclidrigani@gmail.com) → \"Create API key\"."
  read -r -s -p "   Incollala qui (non si vede mentre scrivi) oppure scrivi nessuna: " GK; echo ""
  GK=${GK:-nessuna}
  printf %s "$GK" | $WR secret put GEMINI_API_KEY || errore "Chiave Gemini non salvata."
  segna secret-gemini
fi
ok "Chiavi salvate su Cloudflare (non sono nel codice)"

# ---------------------------------------------------------------------------
blu "6/7 · Configurazione del progetto Firebase"
if ! fatto firebase-config; then
  node scripts/configura-firebase.mjs --key "$NEW_KEY" --app-url "$APP_URL"
  case $? in
    0) segna firebase-config ;;
    2) avviso "Sistema i punti segnalati qui sopra, poi rilancia lo script."; exit 1 ;;
    *) errore "Configurazione non riuscita." ;;
  esac
fi
ok "Firebase configurato"

# ---------------------------------------------------------------------------
blu "7/7 · Copia dei dati dalla 3.0"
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
