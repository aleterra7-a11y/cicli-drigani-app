#!/usr/bin/env node
/**
 * Migrazione dal vecchio progetto Firebase (app 3.0) al nuovo (app 4.0 su Cloudflare).
 *
 * Copia:  pratiche, storico, inventario, fornitori, montaggi, preventivi, utenti
 *         (con la loro password, se indichi i parametri hash) e imposta i ruoli.
 *         Foto e documenti vanno su Cloudflare R2 tramite l'app nuova (--app-url + --import-token).
 * Non copia: i token delle notifiche (si riattivano dall'app nuova, dispositivo per dispositivo).
 *
 * Si può rilanciare quante volte serve (es. il giorno del passaggio): scrive solo i documenti
 * cambiati e salta i file già copiati, così resta dentro i limiti gratuiti di Firestore.
 * Il vecchio progetto viene solo LETTO.
 *
 * Servono due file chiave (Console Firebase → ⚙️ Impostazioni progetto → Account di servizio →
 * "Genera nuova chiave privata"), uno per il VECCHIO progetto e uno per il NUOVO.
 *
 * Uso:
 *   node scripts/migrate.mjs --from-key vecchio.json --to-key nuovo.json \
 *        --app-url https://cicli-drigani.xxx.workers.dev \
 *        --admins garanzieciclidrigani@gmail.com --default-role magazzino [--hash-key ...] [--dry-run]
 *
 * Password: con --hash-key (vecchio progetto → Authentication → Utenti → menu ⋮ →
 * "Parametri hash della password": copia base64_signer_key) gli utenti tengono la password.
 * Se il pannello mostra valori diversi, passa anche --salt-separator, --rounds, --mem-cost.
 * Senza --hash-key lo script stampa un link per utente per impostarne una nuova.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    'from-key': { type: 'string' },
    'to-key': { type: 'string' },
    'from-bucket': { type: 'string' },
    'app-url': { type: 'string' },
    'import-token': { type: 'string' },
    admins: { type: 'string', default: '' },
    'default-role': { type: 'string', default: 'magazzino' },
    'hash-key': { type: 'string' },
    'salt-separator': { type: 'string', default: 'Bw==' },
    rounds: { type: 'string', default: '8' },
    'mem-cost': { type: 'string', default: '14' },
    'skip-files': { type: 'boolean', default: false },
    'log-months': { type: 'string', default: '24' },
    'dry-run': { type: 'boolean', default: false },
  },
});

const readKey = (p, label) => {
  if (!p || !existsSync(p)) {
    console.error(`Manca il file chiave del ${label} progetto (--${label === 'vecchio' ? 'from' : 'to'}-key). Vedi le istruzioni in cima al file.`);
    process.exit(1);
  }
  const j = JSON.parse(readFileSync(p, 'utf8'));
  if (j.type !== 'service_account' || !j.project_id) {
    console.error(`${p} non è una chiave "account di servizio" di Firebase.`);
    process.exit(1);
  }
  return j;
};
const fromKey = readKey(args['from-key'], 'vecchio');
const toKey = readKey(args['to-key'], 'nuovo');
args.from = fromKey.project_id;
args.to = toKey.project_id;
if (args.from === args.to) {
  console.error('Le due chiavi sono dello stesso progetto: serve una chiave del vecchio e una del nuovo.');
  process.exit(1);
}

const DRY = args['dry-run'];
const fromBucket = args['from-bucket'] || `${args.from}.firebasestorage.app`;
const appUrl = (args['app-url'] || '').replace(/\/+$/, '');
if (!args['skip-files'] && !appUrl) {
  console.error("Per copiare foto e documenti serve --app-url (indirizzo della nuova app).");
  process.exit(1);
}
const admins = new Set(args.admins.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const defaultRole = args['default-role'];
if (!['admin', 'magazzino', 'banco'].includes(defaultRole)) throw new Error('--default-role deve essere admin, magazzino o banco');

const src = initializeApp({ credential: cert(fromKey), projectId: args.from, storageBucket: fromBucket }, 'src');
const dst = initializeApp({ credential: cert(toKey), projectId: args.to }, 'dst');
const srcDb = getFirestore(src);
const dstDb = getFirestore(dst);
const log = (...a) => console.log(DRY ? '[prova]' : '', ...a);

// Gli URL di Firebase Storage diventano indirizzi della nuova app (/files/percorso).
// Le date salvate come Timestamp diventano testo ISO, come nel resto dell'app.
const STORAGE_URL = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/;
export const fileUrl = (path) => `/files/${path.split('/').map(encodeURIComponent).join('/')}`;
const rewrite = (v) => {
  if (typeof v === 'string') {
    const m = v.match(STORAGE_URL);
    return m ? fileUrl(decodeURIComponent(m[1])) : v;
  }
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(rewrite);
  if (v && typeof v === 'object' && v.constructor === Object) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x)]));
  }
  return v;
};

// Campo data usato dalla sincronizzazione a delta dell'app (vedi src/lib/sync.ts)
const SYNC_FIELD = { goods: 'updatedAt', inventory: 'lastUpdated', assemblies: 'updatedAt', quotes: 'updatedAt', customers: 'updatedAt', historyLogs: 'timestamp' };
const lastStatusDate = (d) => Array.isArray(d.statusHistory) && d.statusHistory.length ? d.statusHistory[d.statusHistory.length - 1].updatedAt : undefined;
const stable = (o) => JSON.stringify(o, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

/**
 * Copia una collezione scrivendo solo i documenti nuovi o cambiati
 * (e togliendo quelli eliminati nel frattempo dalla 3.0).
 */
const copyCollection = async (name, transform = (d) => d) => {
  const [snap, existing] = await Promise.all([srcDb.collection(name).get(), dstDb.collection(name).get()]);
  const before = new Map(existing.docs.map((d) => [d.id, d.data()]));
  const field = SYNC_FIELD[name];
  const now = new Date().toISOString();
  let writer = dstDb.batch();
  let ops = 0, created = 0, updated = 0, same = 0;
  const flush = async () => { if (!DRY && ops) await writer.commit(); writer = dstDb.batch(); ops = 0; };

  for (const d of snap.docs) {
    let data = transform(rewrite(d.data()), d.id);
    if (!data) continue;
    if (field && typeof data[field] !== 'string') {
      data = { ...data, [field]: (name === 'goods' && lastStatusDate(data)) || data.createdAt || now };
    }
    const prev = before.get(d.id);
    before.delete(d.id);
    if (prev) {
      const { [field]: _a, notified: _n, ...p } = prev;
      const { [field]: _b, ...c } = data;
      if (stable(p) === stable(c)) { same++; continue; }
      // Cambiato nella 3.0 dopo la copia precedente: data nuova, così i dispositivi lo riscaricano
      if (field) data = { ...data, [field]: now };
      updated++;
    } else created++;
    writer.set(dstDb.collection(name).doc(d.id), data);
    if (++ops >= 400) await flush();
  }
  await flush();

  // Eliminati nella 3.0 dopo la copia precedente
  const gone = Array.from(before.keys());
  if (gone.length && name !== 'system_settings') {
    for (let i = 0; i < gone.length; i += 400) {
      const chunk = gone.slice(i, i + 400);
      chunk.forEach((id) => writer.delete(dstDb.collection(name).doc(id)));
      if (field) writer.set(dstDb.collection('deletions').doc(), { col: name, ids: chunk, at: now });
      ops += chunk.length;
      await flush();
    }
  }
  log(`✓ ${name}: ${created} nuovi, ${updated} aggiornati, ${same} invariati, ${name === 'system_settings' ? 0 : gone.length} eliminati`);
  return snap.docs.map((d) => ({ id: d.id, ...rewrite(d.data()) }));
};

// ---------------------------------------------------------------------------
// 1) Utenti
// ---------------------------------------------------------------------------
const migrateUsers = async () => {
  const profiles = new Map((await srcDb.collection('profiles').get()).docs.map((d) => [d.id, d.data()]));
  // L'SDK restituisce anche l'hash della password: così gli utenti la mantengono
  const exported = [];
  let page;
  do {
    page = await getAuth(src).listUsers(1000, page?.pageToken);
    exported.push(...page.users.map((u) => ({
      localId: u.uid, email: u.email, displayName: u.displayName, emailVerified: u.emailVerified,
      passwordHash: u.passwordHash, salt: u.passwordSalt,
    })));
  } while (page.pageToken);

  const withHash = !!args['hash-key'] && exported.some((u) => u.passwordHash);
  const records = exported.filter((u) => u.email).map((u) => ({
    uid: u.localId,
    email: u.email,
    displayName: u.displayName || profiles.get(u.localId)?.displayName,
    emailVerified: !!u.emailVerified,
    ...(withHash && u.passwordHash ? {
      passwordHash: Buffer.from(u.passwordHash, 'base64'),
      passwordSalt: u.salt ? Buffer.from(u.salt, 'base64') : undefined,
    } : {}),
  }));

  const known = new Set((await dstDb.collection('users').get()).docs.map((d) => d.id));
  const toImport = records.filter((r) => !known.has(r.uid));
  if (!DRY) {
    for (let i = 0; i < toImport.length; i += 1000) {
      const res = await getAuth(dst).importUsers(toImport.slice(i, i + 1000), withHash ? {
        hash: {
          algorithm: 'SCRYPT',
          key: Buffer.from(args['hash-key'], 'base64'),
          saltSeparator: Buffer.from(args['salt-separator'], 'base64'),
          rounds: Number(args.rounds),
          memoryCost: Number(args['mem-cost']),
        },
      } : undefined);
      res.errors.forEach((e) => console.warn(`  ! utente ${toImport[i + e.index].email}: ${e.error.message}`));
    }
  }

  const now = new Date().toISOString();
  const existingUsers = new Set((await dstDb.collection('users').get()).docs.map((d) => d.id));
  const fresh = records.filter((r) => !existingUsers.has(r.uid));
  if (records.length !== fresh.length) log(`  ${records.length - fresh.length} utenti già presenti: ruoli lasciati come sono`);
  for (const r of fresh) {
    const role = admins.has(r.email.toLowerCase()) ? 'admin' : defaultRole;
    const displayName = profiles.get(r.uid)?.displayName || r.displayName || r.email.split('@')[0];
    if (!DRY) {
      await getAuth(dst).setCustomUserClaims(r.uid, { role });
      await dstDb.collection('users').doc(r.uid).set({ email: r.email.toLowerCase(), displayName, role, active: true, createdAt: now, updatedAt: now });
    }
    log(`✓ utente ${r.email} → ${role}`);
  }

  if (!withHash && !DRY) {
    console.log('\nPassword non trasferite: invia a ciascuno il suo link per impostarla:');
    for (const r of fresh) {
      const link = await getAuth(dst).generatePasswordResetLink(r.email);
      console.log(`  ${r.email}\n    ${link}`);
    }
  }
};

// ---------------------------------------------------------------------------
// 2) File (foto e documenti) → Cloudflare R2, tramite la nuova app
// ---------------------------------------------------------------------------
// Accesso al caricamento file: token dell'account di servizio del nuovo progetto (o --import-token)
let cachedImport = { token: '', exp: 0 };
const importToken = async () => {
  if (args['import-token']) return args['import-token'];
  if (cachedImport.exp > Date.now() + 60_000) return cachedImport.token;
  const t = await dst.options.credential.getAccessToken();
  cachedImport = { token: t.access_token, exp: Date.now() + (t.expires_in || 3000) * 1000 };
  return cachedImport.token;
};

const migrateFiles = async () => {
  // Prova d'accesso prima di copiare 15.000 file
  const probe = await fetch(`${appUrl}/api/import-file?key=goods/_prova/accesso.txt`, {
    method: 'PUT', headers: { authorization: `Bearer ${await importToken()}`, 'content-type': 'text/plain' }, body: 'ok',
  }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
  if (!probe.ok) throw new Error(`l'app nuova rifiuta il caricamento dei file (${probe.status} ${await probe.text()}). La chiave GOOGLE_SERVICE_ACCOUNT su Cloudflare è quella del nuovo progetto?`);
  const from = getStorage(src).bucket();
  const [files] = await from.getFiles();
  let copied = 0, skipped = 0, failed = 0, consecutive = 0;
  for (const f of files) {
    if (f.name.endsWith('/')) continue;
    const url = `${appUrl}${fileUrl(f.name)}`;
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (head?.ok) { skipped++; continue; }
    if (!DRY) {
      // Fino a 5 tentativi: se la connessione salta (Mac in stop, Wi-Fi) aspetta e riprova
      let ok = false;
      for (let attempt = 1; attempt <= 5 && !ok; attempt++) {
        try {
          const [buf] = await f.download();
          const [meta] = await f.getMetadata();
          const res = await fetch(`${appUrl}/api/import-file?key=${encodeURIComponent(f.name)}`, {
            method: 'PUT',
            headers: { authorization: `Bearer ${await importToken()}`, 'content-type': meta.contentType || 'application/octet-stream' },
            body: buf,
          });
          if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
          ok = true;
        } catch (e) {
          if (attempt === 5) { failed++; consecutive++; console.warn(`  ! ${f.name}: ${e.message}`); }
          else { cachedImport = { token: '', exp: 0 }; await new Promise((r) => setTimeout(r, attempt * 10_000)); }
        }
      }
      if (!ok) {
        if (consecutive >= 10) {
          throw new Error('troppi file non riusciti di fila: probabilmente è saltata la connessione. Controlla internet e rilancia "bash installa.sh ricopia" (riprende da dove era).');
        }
        continue;
      }
      consecutive = 0;
    }
    copied++;
    if ((copied + skipped) % 50 === 0) log(`  …${copied + skipped}/${files.length} file`);
  }
  log(`✓ file: ${copied} copiati, ${skipped} già presenti${failed ? `, ${failed} NON riusciti (rilancia lo script)` : ''}`);
};

// ---------------------------------------------------------------------------
// 3) Dati
// ---------------------------------------------------------------------------
const main = async () => {
  console.log(`Migrazione ${args.from} → ${args.to}${DRY ? ' (PROVA: non scrive nulla)' : ''}\n`);

  await migrateUsers();
  if (!args['skip-files']) await migrateFiles();

  const goods = await copyCollection('goods');
  // Storico: ultimi N mesi (default 24) per restare nei limiti gratuiti; il resto rimane nella 3.0
  const logCutoff = new Date(Date.now() - Number(args['log-months']) * 30 * 864e5).toISOString();
  await copyCollection('historyLogs', (d) => (typeof d.timestamp === 'string' && d.timestamp < logCutoff ? null : d));
  await copyCollection('inventory');
  await copyCollection('suppliers');
  await copyCollection('assemblies');
  await copyCollection('system_settings', (d, id) => (id === 'maintenance' ? { ...d, isSuspended: false } : d));

  // Preventivi (se presenti) + clienti ricavati dai preventivi (id fisso: niente doppioni se rilanci)
  const customerKey = (name) => String(name || '').trim().toLowerCase();
  const customerId = (name) => `da-preventivo-${createHash('sha1').update(customerKey(name)).digest('hex').slice(0, 16)}`;
  const rawQuotes = (await srcDb.collection('quotes').get()).docs.map((d) => ({ id: d.id, ...rewrite(d.data()) }));
  const customers = new Map();
  for (const q of rawQuotes) {
    const key = customerKey(q.customerName);
    if (!key || customers.has(key)) continue;
    customers.set(key, {
      name: q.customerName.trim(), email: q.customerEmail || '', phone: q.customerPhone || '', address: q.customerAddress || '',
      taxId: q.customerTaxId || '', country: 'Italia',
      searchKey: [q.customerName, q.customerEmail, q.customerPhone, q.customerTaxId].filter(Boolean).join(' ').toLowerCase(),
      createdAt: q.createdAt || new Date().toISOString(), updatedAt: q.createdAt || new Date().toISOString(), createdBy: q.createdBy || '',
    });
  }
  let newCustomers = 0;
  for (const [key, data] of customers) {
    const ref = dstDb.collection('customers').doc(customerId(key));
    if ((await ref.get()).exists) continue;
    if (!DRY) await ref.set(data);
    newCustomers++;
  }
  log(`✓ clienti ricavati dai preventivi: ${newCustomers} nuovi`);
  const quotes = await copyCollection('quotes', (d) => (customerKey(d.customerName) ? { ...d, customerId: customerId(d.customerName) } : d));

  // Contatori per la numerazione progressiva
  const maxReg = goods.reduce((m, g) => Math.max(m, Number(g.registrationNumber) || 0), 0);
  const quoteMax = {};
  quotes.forEach((q) => { quoteMax[q.year] = Math.max(quoteMax[q.year] || 0, Number(q.number) || 0); });
  if (!DRY) {
    await dstDb.doc('counters/goods').set({ next: maxReg + 1 });
    await Promise.all(Object.entries(quoteMax).map(([y, n]) => dstDb.doc(`counters/quotes-${y}`).set({ next: n + 1 })));
  }
  log(`✓ prossima registrazione: N° ${maxReg + 1}`);

  console.log('\nFatto. Ogni operatore deve riattivare le notifiche sul proprio telefono dalla nuova app.');
  console.log('Puoi rilanciare lo script quando vuoi: copia solo ciò che è cambiato nella 3.0.');
};

main().catch((e) => { console.error('\nMigrazione interrotta:', e.message); process.exit(1); });
