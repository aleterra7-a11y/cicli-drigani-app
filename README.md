# Cicli Drigani – Gestionale 4.0

Web app installabile (iPhone, Android, computer) per magazzino, spedizioni, montaggi, preventivi e clienti.
**Costo: zero.** Sito, server, foto/documenti (R2) su **Cloudflare** piano gratuito; login e database su
**Firebase piano Spark** (gratuito, senza carta). Si pubblica con un comando, senza Google AI Studio.

| Cosa | Dove | Limite gratuito |
|---|---|---|
| App + server (AI, notifiche, utenti) | Cloudflare Workers | 100.000 richieste/giorno |
| Foto e documenti | Cloudflare R2 | 10 GB |
| Login | Firebase Authentication | illimitato (email/password) |
| Database | Firestore | 50.000 letture e 20.000 scritture/giorno |
| Notifiche push | Firebase Cloud Messaging | illimitato |

Per stare larghi nei limiti del database, ogni dispositivo tiene i dati in memoria e all'apertura
scarica solo ciò che è cambiato (`src/lib/sync.ts`); le foto nuove vengono ridotte a 2000 px.

## Cosa c'è

| Sezione | Novità rispetto alla 3.0 |
|---|---|
| Entrate / Uscite | Pagine con indirizzo proprio (i link delle notifiche aprono la pratica giusta), numerazione senza doppioni, avanti/indietro tra le pratiche nella modifica, i file eliminati vengono rimossi anche dallo spazio file |
| Dashboard | Pratiche in sospeso, statistiche per anno e per mese, riepilogo AI |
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

Lo script si ferma solo dove serve te:
1. installa i componenti;
2. trova in Download la chiave "account di servizio" del nuovo progetto (o ti dice dove scaricarla);
3. ti fa accedere a Cloudflare (si apre il browser);
4. pubblica l'app su `https://cicli-drigani.<account>.workers.dev`;
5. salva sul server le chiavi segrete (account di servizio, Gemini, codice di migrazione);
6. pubblica le regole del database e autorizza l'indirizzo dell'app;
7. copia dati, utenti e foto dalla 3.0 (che viene solo letta). Con il `base64_signer_key` del vecchio
   progetto gli utenti mantengono la password.

Se si interrompe, rilancialo: riparte dal punto in cui si era fermato (`.installazione-cloudflare/` tiene traccia; il codice Cloudflare è salvato lì).

- `bash installa.sh ricopia` → ricopia dalla 3.0 solo ciò che è cambiato (es. il giorno del passaggio)
- Aggiornamenti: ogni push su `main` viene pubblicato da Cloudflare in automatico (Workers Builds)

## Notifiche su iPhone

Funzionano solo dall'app installata (iOS 16.4 o successivo):
Safari → apri l'indirizzo dell'app → **Condividi → Aggiungi alla schermata Home** → apri l'icona *Drigani* → tocca **Attiva notifiche**.
Da *Altro → Profilo e notifiche* puoi inviarti una notifica di prova e scegliere le sezioni.

## Lavorare sul codice

```bash
npm run dev          # sviluppo
npm run anteprima    # interfaccia con dati finti, senza Firebase
npm run dev:worker   # app + server in locale (wrangler dev)
npm run emulators    # database in locale (serve Java)
npm run test:rules   # test dei permessi per ruolo (serve Java)
npm run deploy       # compila e pubblica su Cloudflare
npm run deploy:regole   # pubblica solo le regole del database
```

Struttura: `src/pages` pagine · `src/components` interfaccia · `src/lib/ops.ts` tutte le scritture sul database ·
`src/lib/permissions.ts` cosa può fare ogni ruolo · `src/lib/sync.ts` sincronizzazione · `worker/` server Cloudflare · `firestore.rules` sicurezza.

**Verso l'app da store**: il codice è già una SPA pronta per Capacitor (`npx cap add ios`). Le notifiche native
si collegano con `@capacitor-firebase/messaging` allo stesso invio del server (`/api/notify`).
