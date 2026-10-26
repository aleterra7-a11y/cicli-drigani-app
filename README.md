# Cicli Drigani – Gestionale 4.0

Web app installabile (iPhone, Android, computer) per magazzino, spedizioni, montaggi, preventivi e clienti.
Tutto gira su **un solo progetto Firebase**: sito, database, file, notifiche push e funzioni AI.
Si pubblica con un comando, senza Google AI Studio.

## Cosa c'è

| Sezione | Novità rispetto alla 3.0 |
|---|---|
| Entrate / Uscite | Pagine con indirizzo proprio (i link delle notifiche aprono la pratica giusta), numerazione senza doppioni, i file eliminati vengono rimossi anche dallo storage |
| Preventivi | Cliente da anagrafica, PDF, email, conversione in uscita con scarico giacenze |
| **Clienti** (nuovo) | Anagrafica con ricerca, storico preventivi e spedizioni del cliente, "Nuovo preventivo" dal cliente |
| **Utenti e ruoli** (nuovo) | Admin / Magazzino / Banco, con permessi applicati anche dal database. Niente più registrazione libera |
| Notifiche push | Un solo service worker, niente doppioni, mai a chi ha fatto l'azione, preferenze per sezione, notifica di prova, guida per iPhone |
| Ricerca | Unica su spedizioni, preventivi, clienti, montaggi e inventario |
| App | Barra in basso su telefono, funziona offline, avviso "nuova versione disponibile", scorciatoie dall'icona |

### Ruoli

| | Admin | Magazzino | Banco |
|---|:-:|:-:|:-:|
| Consultare tutto | ✓ | ✓ | ✓ |
| Entrate / uscite, inventario | ✓ | ✓ | – |
| Preventivi e clienti | ✓ | ✓ | ✓ |
| Trasformare preventivo in uscita | ✓ | ✓ | – |
| Montaggi | ✓ | ✓ | ✓ |
| Utenti, manutenzione | ✓ | – | – |

## Prima installazione

Servono Node 22 e un account Google.

1. **Crea il progetto Firebase** su console.firebase.google.com → *Aggiungi progetto*. Poi:
   - *Utilizzo e fatturazione* → piano **Blaze** (serve per le notifiche; per un negozio il costo è praticamente zero)
   - *Authentication* → Inizia → abilita **Email/Password**
   - *Firestore Database* → Crea → regione **europe-west** (es. `eur3` o `europe-west8` Milano)
   - *Storage* → Inizia (stessa regione)
   - *Impostazioni progetto* → *Le tue app* → aggiungi **App web** → copia la configurazione
   - *Impostazioni progetto* → *Cloud Messaging* → *Certificati push web* → **Genera coppia di chiavi**
2. **Configura**:
   ```bash
   cp .env.example .env              # incolla i valori del punto 1
   cp .firebaserc.example .firebaserc  # scrivi l'ID del nuovo progetto
   npm install
   npm --prefix functions install
   npm install -g firebase-tools
   firebase login
   firebase functions:secrets:set GEMINI_API_KEY   # chiave da aistudio.google.com/apikey
   ```
3. **Pubblica tutto**:
   ```bash
   npm run deploy
   ```
   Al primo deploy ti chiede `ADMIN_EMAILS`: scrivi la tua email (es. `aleterra7@gmail.com`).
4. **Primo accesso**: se migri i dati (sotto) gli utenti sono già pronti. Altrimenti crea il tuo account
   da *Authentication → Aggiungi utente*, accedi all'app e tocca **"Primo avvio? Attiva come amministratore"**.
   Gli altri operatori li crei da *Altro → Utenti e ruoli*.

## Migrazione dalla 3.0

```bash
gcloud auth application-default login     # account con accesso a entrambi i progetti
firebase auth:export utenti.json --format=json --project magazzino-ciclii-drigani

# prova (non scrive nulla)
node scripts/migrate.mjs --from magazzino-ciclii-drigani --to NUOVO-PROGETTO \
  --admins aleterra7@gmail.com --default-role magazzino --users utenti.json --dry-run

# migrazione vera
node scripts/migrate.mjs --from magazzino-ciclii-drigani --to NUOVO-PROGETTO \
  --admins aleterra7@gmail.com --default-role magazzino --users utenti.json
```

- Copia pratiche, storico, inventario, fornitori, montaggi, preventivi, foto, documenti e utenti, con la numerazione che riparte dall'ultimo numero.
- **Password**: per mantenerle aggiungi `--hash-key <chiave>` (vecchio progetto → Authentication → Utenti → menu ⋮ → *Parametri hash della password*). Senza, lo script stampa un link per utente con cui impostarne una nuova.
- Dopo la migrazione ognuno riattiva le notifiche sul proprio telefono dalla nuova app.
- La vecchia app resta com'è finché non la spegni: puoi provare la nuova in parallelo.

## Notifiche su iPhone

Funzionano solo dall'app installata (iOS 16.4 o successivo):
Safari → apri l'indirizzo dell'app → **Condividi → Aggiungi alla schermata Home** → apri l'icona *Drigani* → tocca **Attiva notifiche**.
Da *Altro → Profilo e notifiche* puoi inviarti una notifica di prova e scegliere le sezioni.

## Lavorare sul codice

```bash
npm run dev          # sviluppo
npm run anteprima    # interfaccia con dati finti, senza Firebase
npm run emulators    # Firebase in locale (serve Java)
npm run test:rules   # test dei permessi per ruolo (serve Java)
npm run deploy:hosting  # pubblica solo il sito
```

Struttura: `src/pages` pagine · `src/components` interfaccia · `src/lib/ops.ts` tutte le scritture sul database ·
`src/lib/permissions.ts` cosa può fare ogni ruolo · `functions/src` backend · `firestore.rules`/`storage.rules` sicurezza.

**Verso l'app da store**: il codice è già una SPA pronta per Capacitor (`npx cap add ios`). Le notifiche native
si collegano con `@capacitor-firebase/messaging` alla stessa funzione di invio.
