#!/bin/bash
# Installazione guidata di Cicli Drigani 4.0 su un nuovo progetto Firebase.
# Uso, dal Terminale del Mac:   cd ~/Downloads/cicli-drigani-app && bash installa.sh
# Si può rilanciare quando vuoi: i passaggi già fatti vengono saltati.

cd "$(dirname "$0")" || exit 1
FB="npx --no-install firebase"
STATE=".installazione"
mkdir -p "$STATE"

blu()   { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
ok()    { printf "\033[0;32m✔ %s\033[0m\n" "$1"; }
avviso(){ printf "\033[0;33m! %s\033[0m\n" "$1"; }
errore(){ printf "\033[0;31m✖ %s\033[0m\n" "$1"; exit 1; }
fatto() { [ -f "$STATE/$1" ]; }
segna() { touch "$STATE/$1"; }
pausa() { printf "\n"; read -r -p "   Quando hai fatto, premi Invio per continuare… " _; }
pulisci_percorso() { local p="$1"; p="${p%\"}"; p="${p#\"}"; p="${p%\'}"; p="${p#\'}"; p="${p//\\ / }"; p="${p%"${p##*[![:space:]]}"}"; echo "$p"; }

# ---------------------------------------------------------------------------
blu "1/9 · Controllo e installazione dei componenti"
command -v node >/dev/null || errore "Node.js non è installato. Scaricalo da https://nodejs.org (versione LTS) e rilancia."
NODE_MAJ=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJ" -ge 20 ] || errore "Serve Node.js 20 o successivo (hai la $(node -v)). Aggiorna da https://nodejs.org e rilancia."
if ! fatto npm; then
  npm install --no-audit --no-fund || errore "Installazione dei componenti non riuscita."
  npm --prefix functions install --no-audit --no-fund || errore "Installazione dei componenti del backend non riuscita."
  segna npm
fi
ok "Componenti pronti"

# ---------------------------------------------------------------------------
blu "2/9 · Account Google"
DEFAULT_EMAIL="aleterra7@gmail.com"
if [ -f "$STATE/account" ]; then
  EMAIL=$(cat "$STATE/account")
else
  read -r -p "   Con quale account Google creo il progetto? [$DEFAULT_EMAIL] " EMAIL
  EMAIL=${EMAIL:-$DEFAULT_EMAIL}
fi
if ! $FB login:list 2>/dev/null | grep -qi "$EMAIL"; then
  echo "   Si apre il browser: accedi con $EMAIL e consenti l'accesso a Firebase."
  if $FB login:list 2>/dev/null | grep -qi "@"; then $FB login:add "$EMAIL"; else $FB login; fi
fi
$FB login:list 2>/dev/null | grep -qi "$EMAIL" || errore "Accesso con $EMAIL non riuscito. Rilancia lo script."
echo "$EMAIL" > "$STATE/account"
FB="$FB --account $EMAIL"
ok "Collegato come $EMAIL"

# ---------------------------------------------------------------------------
blu "3/9 · Progetto Firebase"
if [ -f .firebaserc ]; then
  PROJECT=$(node -p "require('./.firebaserc').projects.default")
else
  while true; do
    read -r -p "   Nome (ID) del nuovo progetto [cicli-drigani-gestionale]: " PROJECT
    PROJECT=${PROJECT:-cicli-drigani-gestionale}
    echo "   Creo il progetto $PROJECT (circa un minuto)…"
    if $FB projects:create "$PROJECT" --display-name "Cicli Drigani"; then break; fi
    avviso "Non è stato possibile crearlo: spesso l'ID è già usato da qualcun altro. Provane un altro (es. cicli-drigani-2026)."
  done
  printf '{\n  "projects": {\n    "default": "%s"\n  }\n}\n' "$PROJECT" > .firebaserc
fi
$FB login:use "$EMAIL" >/dev/null 2>&1   # da ora questa cartella usa sempre questo account
FB="$FB --project $PROJECT"
CONSOLE="https://console.firebase.google.com/project/$PROJECT"
ok "Progetto: $PROJECT"

# ---------------------------------------------------------------------------
blu "4/9 · Passaggi da fare nella Console Firebase (una volta sola)"
if ! fatto console; then
  cat <<EOF
   Apri questi link con l'account $EMAIL:

   a) Piano Blaze (serve per notifiche e file)
      $CONSOLE/usage/details  →  "Esegui l'upgrade" / "Modify plan" → Blaze

   b) Accesso con email e password
      $CONSOLE/authentication/providers  →  Inizia → "Email/password" → Attiva → Salva

   c) Database
      $CONSOLE/firestore  →  Crea database → posizione "eur3 (Europe)" → modalità produzione

   d) Spazio per foto e documenti
      $CONSOLE/storage  →  Inizia → stessa posizione (Europa) → modalità produzione

   e) Chiave per le notifiche
      $CONSOLE/settings/cloudmessaging  →  in fondo "Certificati push web" → "Genera coppia di chiavi"
      Copia la chiave che compare (inizia con B…): te la chiedo tra poco.
EOF
  pausa
  segna console
fi
ok "Console configurata"

# ---------------------------------------------------------------------------
blu "5/9 · Configurazione dell'app"
if ! fatto env; then
  APP_ID=$($FB apps:list WEB --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const r=JSON.parse(s).result||[];console.log((r[0]||{}).appId||'')}catch{console.log('')}})")
  if [ -z "$APP_ID" ]; then
    $FB apps:create WEB "Cicli Drigani" >/dev/null || errore "Creazione dell'app web non riuscita."
    APP_ID=$($FB apps:list WEB --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s).result||[];console.log((r[0]||{}).appId||'')})")
  fi
  read -r -p "   Incolla la chiave delle notifiche (punto e) e premi Invio: " VAPID
  VAPID=$(echo "$VAPID" | tr -d '[:space:]"')
  $FB apps:sdkconfig WEB "$APP_ID" --json | node scripts/scrivi-env.mjs "$VAPID" || errore "Configurazione non riuscita."
  segna env
fi
grep -q "^VITE_FIREBASE_VAPID_KEY=B" .env || avviso "Manca la chiave delle notifiche in .env: le notifiche non funzioneranno finché non la aggiungi."
ok "File .env pronto"

# ---------------------------------------------------------------------------
blu "6/9 · Amministratori e chiave Gemini"
if ! fatto params; then
  read -r -p "   Email degli amministratori, separate da virgola [$EMAIL]: " ADMINS
  ADMINS=${ADMINS:-$EMAIL}
  printf 'ADMIN_EMAILS=%s\n' "$ADMINS" > functions/.env
  echo "$ADMINS" > "$STATE/admins"
  echo
  echo "   Ora serve la chiave Gemini per le funzioni AI (riepilogo, lettura etichette e DDT)."
  echo "   La trovi su https://aistudio.google.com/apikey (puoi usare la stessa dell'app attuale)."
  echo "   Se non ce l'hai, scrivi: nessuna  (l'app funziona lo stesso, senza AI)."
  $FB functions:secrets:set GEMINI_API_KEY || errore "Salvataggio della chiave non riuscito. Rilancia lo script."
  segna params
fi
ok "Parametri salvati"

# ---------------------------------------------------------------------------
blu "7/9 · Pubblicazione di sito, database e regole di sicurezza"
npm run build || errore "La compilazione dell'app non è riuscita."
$FB hosting:sites:list 2>/dev/null | grep -q "$PROJECT" || $FB hosting:sites:create "$PROJECT" >/dev/null 2>&1
$FB deploy --only firestore,storage,hosting || errore "Pubblicazione non riuscita: se l'errore parla di Storage o Firestore, controlla i punti c) e d) del passo 4 e rilancia."
segna sito
ok "Sito online: https://$PROJECT.web.app"

# ---------------------------------------------------------------------------
blu "8/9 · Copia dei dati dalla vecchia app"
if ! fatto migrazione; then
  read -r -p "   Copio adesso pratiche, inventario, foto e utenti dalla app attuale? (s/n) [s] " RISP
  if [ "${RISP:-s}" = "s" ] || [ "${RISP:-s}" = "S" ]; then
    cat <<EOF
   Servono due file chiave (Impostazioni progetto → Account di servizio → "Genera nuova chiave privata"):
   - VECCHIO progetto (account garanzieciclidrigani@gmail.com):
     https://console.firebase.google.com/project/magazzino-ciclii-drigani/settings/serviceaccounts/adminsdk
   - NUOVO progetto:
     $CONSOLE/settings/serviceaccounts/adminsdk
   Puoi trascinare ogni file qui nel Terminale invece di scriverne il percorso.
EOF
    read -r -p "   File chiave del VECCHIO progetto: " FROM_KEY; FROM_KEY=$(pulisci_percorso "$FROM_KEY")
    read -r -p "   File chiave del NUOVO progetto:   " TO_KEY;   TO_KEY=$(pulisci_percorso "$TO_KEY")
    echo
    echo "   Per far tenere a tutti la loro password: vecchio progetto → Authentication → Utenti →"
    echo "   menu ⋮ in alto a destra → \"Parametri hash della password\" → copia base64_signer_key."
    echo "   (Invio per saltare: allora ti do un link per utente per impostare una password nuova.)"
    read -r -p "   base64_signer_key: " HASH_KEY
    HASH_KEY=$(echo "$HASH_KEY" | tr -d '[:space:]"')
    ADMINS=$(cat "$STATE/admins" 2>/dev/null || echo "$EMAIL")
    ARGS=(--from-key "$FROM_KEY" --to-key "$TO_KEY" --admins "$ADMINS" --default-role magazzino)
    [ -n "$HASH_KEY" ] && ARGS+=(--hash-key "$HASH_KEY")
    node scripts/migrate.mjs "${ARGS[@]}" || errore "Copia dei dati non riuscita (vedi il messaggio sopra). Rilancia lo script per riprovare."
    segna migrazione
    echo
    avviso "Ora puoi cancellare i due file chiave: non servono più."
  else
    avviso "Copia saltata. Al primo accesso tocca \"Primo avvio? Attiva come amministratore\"."
  fi
fi

# ---------------------------------------------------------------------------
blu "9/9 · Notifiche e funzioni AI"
if ! $FB deploy --only functions; then
  avviso "Al primo utilizzo Google impiega qualche minuto ad attivare i permessi. Riprovo tra 3 minuti…"
  sleep 180
  $FB deploy --only functions || errore "Pubblicazione delle funzioni non riuscita. Aspetta 5 minuti e rilancia: bash installa.sh"
fi
segna funzioni

printf "\n\033[1;32m✔ Fatto! L'app è online su https://%s.web.app\033[0m\n\n" "$PROJECT"
cat <<EOF
   Su iPhone: apri il link con Safari → Condividi → "Aggiungi alla schermata Home",
   apri l'app dall'icona, accedi e tocca "Attiva notifiche".
   Aggiornamenti futuri: npm run deploy
EOF
