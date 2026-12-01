#!/usr/bin/env node
/**
 * Migrazione dal vecchio progetto Firebase (app 3.0) al nuovo (app 4.0).
 *
 * Copia:  pratiche, storico, inventario, fornitori, montaggi, preventivi, foto e documenti, utenti
 *         (con la loro password, se indichi i parametri hash), e imposta i ruoli.
 * Non copia: i token delle notifiche (si riattivano dall'app nuova, dispositivo per dispositivo).
 *
 * Servono due file chiave (Console Firebase → ⚙️ Impostazioni progetto → Account di servizio →
 * "Genera nuova chiave privata"), uno per il VECCHIO progetto e uno per il NUOVO.
 *
 * Uso:
 *   node scripts/migrate.mjs --from-key vecchio.json --to-key nuovo.json \
 *        --admins aleterra7@gmail.com --default-role magazzino [--hash-key ...] [--dry-run]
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
import { readFileSync, existsSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    'from-key': { type: 'string' },
    'to-key': { type: 'string' },
    'from-bucket': { type: 'string' },
    'to-bucket': { type: 'string' },
    admins: { type: 'string', default: '' },
    'default-role': { type: 'string', default: 'magazzino' },
    'hash-key': { type: 'string' },
    'salt-separator': { type: 'string', default: 'Bw==' },
    rounds: { type: 'string', default: '8' },
    'mem-cost': { type: 'string', default: '14' },
    'skip-files': { type: 'boolean', default: false },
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
const toBucket = args['to-bucket'] || `${args.to}.firebasestorage.app`;
const admins = new Set(args.admins.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const defaultRole = args['default-role'];
if (!['admin', 'magazzino', 'banco'].includes(defaultRole)) throw new Error('--default-role deve essere admin, magazzino o banco');

const src = initializeApp({ credential: cert(fromKey), projectId: args.from, storageBucket: fromBucket }, 'src');
const dst = initializeApp({ credential: cert(toKey), projectId: args.to, storageBucket: toBucket }, 'dst');
const srcDb = getFirestore(src);
const dstDb = getFirestore(dst);
const log = (...a) => console.log(DRY ? '[prova]' : '', ...a);

// Gli URL dei file contengono il nome del bucket: li riscriviamo verso il nuovo
const OLD_BUCKET_ENC = encodeURIComponent(fromBucket);
const rewrite = (v) => {
  if (typeof v === 'string') {
    return v.includes(fromBucket) || v.includes(OLD_BUCKET_ENC)
      ? v.split(fromBucket).join(toBucket).split(OLD_BUCKET_ENC).join(encodeURIComponent(toBucket))
      : v;
  }
  if (Array.isArray(v)) return v.map(rewrite);
  if (v && typeof v === 'object' && v.constructor === Object) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x)]));
  }
  return v; // Timestamp, GeoPoint, ecc.
};

const copyCollection = async (name, transform = (d) => d) => {
  const snap = await srcDb.collection(name).get();
  let writer = dstDb.batch();
  let n = 0;
  for (const d of snap.docs) {
    const data = transform(rewrite(d.data()), d.id);
    if (!data) continue;
    if (!DRY) writer.set(dstDb.collection(name).doc(d.id), data);
    n++;
    if (n % 400 === 0 && !DRY) { await writer.commit(); writer = dstDb.batch(); }
  }
  if (!DRY) await writer.commit();
  log(`✓ ${name}: ${n} documenti`);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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

  if (!DRY) {
    for (let i = 0; i < records.length; i += 1000) {
      const res = await getAuth(dst).importUsers(records.slice(i, i + 1000), withHash ? {
        hash: {
          algorithm: 'SCRYPT',
          key: Buffer.from(args['hash-key'], 'base64'),
          saltSeparator: Buffer.from(args['salt-separator'], 'base64'),
          rounds: Number(args.rounds),
          memoryCost: Number(args['mem-cost']),
        },
      } : undefined);
      res.errors.forEach((e) => console.warn(`  ! utente ${records[i + e.index].email}: ${e.error.message}`));
    }
  }

  const now = new Date().toISOString();
  for (const r of records) {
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
    for (const r of records) {
      const link = await getAuth(dst).generatePasswordResetLink(r.email);
      console.log(`  ${r.email}\n    ${link}`);
    }
  }
};

// ---------------------------------------------------------------------------
// 2) File (foto e documenti) – il token di download resta lo stesso
// ---------------------------------------------------------------------------
const migrateFiles = async () => {
  const from = getStorage(src).bucket();
  const to = getStorage(dst).bucket();
  const [files] = await from.getFiles();
  let n = 0;
  for (const f of files) {
    if (!DRY) {
      // Scarico e ricarico: ogni chiave vede solo il suo progetto. Il token di download
      // (firebaseStorageDownloadTokens) resta uguale, così i link salvati continuano a funzionare.
      const [buf] = await f.download();
      const [meta] = await f.getMetadata();
      await to.file(f.name).save(buf, {
        resumable: false,
        metadata: { contentType: meta.contentType, cacheControl: meta.cacheControl, metadata: meta.metadata || {} },
      });
    }
    n++;
    if (n % 50 === 0) log(`  …${n}/${files.length} file`);
  }
  log(`✓ file copiati: ${n}`);
};

// ---------------------------------------------------------------------------
// 3) Dati
// ---------------------------------------------------------------------------
const main = async () => {
  console.log(`Migrazione ${args.from} → ${args.to}${DRY ? ' (PROVA: non scrive nulla)' : ''}\n`);

  await migrateUsers();
  if (!args['skip-files']) await migrateFiles();

  const goods = await copyCollection('goods');
  await copyCollection('historyLogs');
  await copyCollection('inventory');
  await copyCollection('suppliers');
  await copyCollection('assemblies');
  await copyCollection('system_settings', (d, id) => (id === 'maintenance' ? { ...d, isSuspended: false } : d));

  // Preventivi (se presenti) + clienti ricavati dai preventivi
  const quotes = await copyCollection('quotes');
  const customers = new Map();
  for (const q of quotes) {
    const key = String(q.customerName || '').trim().toLowerCase();
    if (!key || customers.has(key)) continue;
    customers.set(key, { quoteIds: [], data: {
      name: q.customerName.trim(), email: q.customerEmail || '', phone: q.customerPhone || '', address: q.customerAddress || '',
      taxId: q.customerTaxId || '', country: 'Italia',
      searchKey: [q.customerName, q.customerEmail, q.customerPhone, q.customerTaxId].filter(Boolean).join(' ').toLowerCase(),
      createdAt: q.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: q.createdBy || '',
    } });
  }
  for (const q of quotes) customers.get(String(q.customerName || '').trim().toLowerCase())?.quoteIds.push(q.id);
  for (const { data, quoteIds } of customers.values()) {
    if (DRY) continue;
    const ref = dstDb.collection('customers').doc();
    await ref.set(data);
    await Promise.all(quoteIds.map((id) => dstDb.collection('quotes').doc(id).update({ customerId: ref.id })));
  }
  log(`✓ clienti creati dai preventivi: ${customers.size}`);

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
};

main().catch((e) => { console.error('\nMigrazione interrotta:', e.message); process.exit(1); });
