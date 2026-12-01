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

## Installazione (una volta sola)

Dal Terminale del Mac, nella cartella del progetto:

```bash
bash installa.sh
```

Lo script fa tutto da solo e si ferma solo dove serve te:
1. installa i componenti e ti fa accedere con il tuo account Google;
2. crea il progetto Firebase e l'app web, scrive la configurazione (`.env`);
3. ti dà i link della Console per piano Blaze, accesso email/password, database, spazio file e chiave notifiche;
4. ti chiede la chiave Gemini (o "nessuna") e gli amministratori;
5. pubblica sito, database e regole;
6. copia i dati dalla vecchia app (servono i due file chiave "account di servizio"; con il
   `base64_signer_key` del vecchio progetto gli utenti mantengono la password);
7. pubblica notifiche e funzioni AI.

Se si interrompe, rilancialo: riparte dal punto in cui si era fermato.
La cartella `.installazione/` tiene traccia dei passaggi fatti.

Aggiornamenti successivi: `npm run deploy`.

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
