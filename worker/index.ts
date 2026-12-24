/**
 * Backend Cicli Drigani su Cloudflare Workers (piano gratuito).
 *
 *  /api/ai            → funzioni Gemini (riassunto, ricerca inventario, prezzi, etichette, DDT)
 *  /api/notify        → notifica push dopo ogni nuova riga di storico
 *  /api/test-push     → notifica di prova ai dispositivi di chi la chiede
 *  /api/admin/*       → gestione utenti e ruoli (solo admin)
 *  /api/claim-admin   → solo al primo avvio: rende admin gli indirizzi in ADMIN_EMAILS
 *  /api/files         → caricamento / eliminazione foto e documenti (R2)
 *  /files/<chiave>    → lettura dei file
 *  /api/import-file   → solo per la migrazione dalla 3.0 (protetto da MIGRATION_TOKEN)
 *
 * Tutto il resto è l'app (cartella dist), servita come sito statico.
 */
import { AuthAdmin, Firestore, accessToken, parseServiceAccount, sendPush, verifyIdToken, type Caller } from './google';

export interface Env {
  ASSETS: Fetcher;
  FILES: R2Bucket;
  FIREBASE_PROJECT_ID: string;
  ADMIN_EMAILS: string;
  GEMINI_MODEL: string;
  GOOGLE_SERVICE_ACCOUNT: string;
  GEMINI_API_KEY?: string;
  MIGRATION_TOKEN?: string;
}

type Role = 'admin' | 'magazzino' | 'banco';
const ROLES: Role[] = ['admin', 'magazzino', 'banco'];
const FILE_FOLDERS = ['goods', 'documents', 'assembly_docs'];
const MAX_FILE = 25 * 1024 * 1024;
/** Chiave di file accettabile (anche cartelle della 3.0 diverse da quelle nuove), senza risalire di cartella. */
const safeKey = (key: string) => !!key && key.length < 1024 && !key.startsWith('/') && !key.split('/').includes('..');

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const authenticate = async (req: Request, env: Env): Promise<Caller> => {
  const h = req.headers.get('authorization') || '';
  if (!h.startsWith('Bearer ')) throw new HttpError(401, 'Accesso richiesto.');
  try {
    return await verifyIdToken(h.slice(7), env.FIREBASE_PROJECT_ID);
  } catch {
    throw new HttpError(401, 'Sessione scaduta: esci e rientra.');
  }
};

const requireActive = (c: Caller) => {
  if (!c.role || !ROLES.includes(c.role as Role)) throw new HttpError(403, 'Account non abilitato.');
};
const requireAdmin = (c: Caller) => {
  requireActive(c);
  if (c.role !== 'admin') throw new HttpError(403, 'Solo gli amministratori.');
};

// ---------------------------------------------------------------------------
// AI (Gemini, via REST)
// ---------------------------------------------------------------------------

const localSummary = (p: number, i: number, a: number) => {
  if (p > 0 && i > 0) return `Ci sono ${p} carichi in attesa e ${i} ordini in preparazione. Tutto operativo.`;
  if (p > 0) return `${p} merci in entrata da scaricare. Area logistica attiva.`;
  if (i > 0) return `${i} spedizioni in fase di preparazione. Flusso spedizioni regolare.`;
  if (a > 0) return `${a} montaggi registrati. Reparto officina operativo.`;
  return 'Magazzino Cicli Drigani: flusso regolare, pronti per nuove attività e spedizioni.';
};

const gemini = async (env: Env, parts: any[], config?: Record<string, unknown>): Promise<string> => {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': String(env.GEMINI_API_KEY) },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], ...(config ? { generationConfig: config } : {}) }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json() as any;
  return (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('').trim();
};

const handleAi = async (env: Env, data: any) => {
  const key = (env.GEMINI_API_KEY || '').trim();
  const hasAi = !!key && key.toLowerCase() !== 'nessuna';

  switch (data.task) {
    case 'summary': {
      const p = Number(data.pendingLoadCount) || 0;
      const i = Number(data.inPreparationCount) || 0;
      const a = Number(data.assembliesCount) || 0;
      if (!hasAi) return { summary: localSummary(p, i, a) };
      try {
        const text = await gemini(env, [{ text: `Sei l'assistente logistico di Cicli Drigani. Fornisci un riepilogo brevissimo (massimo 15 parole), naturale e professionale:
- Merci in entrata da scaricare: ${p}
- Merci in uscita in preparazione: ${i}
- Nuovi montaggi: ${a}` }]);
        return { summary: text || localSummary(p, i, a) };
      } catch (e) {
        console.warn('AI summary fallback', e);
        return { summary: localSummary(p, i, a) };
      }
    }

    case 'filterInventory': {
      const query = String(data.query || '').trim();
      const items: { id: string; desc: string; code: string; supplier: string }[] = Array.isArray(data.items) ? data.items.slice(0, 300) : [];
      const local = () => {
        const tokens = query.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
        return items.filter((it) => tokens.some((t) => `${it.desc} ${it.code} ${it.supplier}`.toLowerCase().includes(t))).map((it) => String(it.id));
      };
      if (!query) return { ids: items.map((i) => String(i.id)) };
      if (!hasAi) return { ids: local() };
      try {
        const text = await gemini(env, [{ text: `Sei un esperto di magazzino ciclismo. Restituisci SOLO un array JSON con gli ID degli articoli che corrispondono alla richiesta.
Richiesta: "${query}"
Articoli: ${JSON.stringify(items)}` }], { responseMimeType: 'application/json', responseSchema: { type: 'ARRAY', items: { type: 'STRING' } } });
        const ids = JSON.parse(text || '[]');
        return { ids: Array.isArray(ids) ? ids.map(String) : local() };
      } catch (e) {
        console.warn('AI filter fallback', e);
        return { ids: local() };
      }
    }

    case 'estimatePrice': {
      if (!hasAi) throw new HttpError(412, 'Gemini non configurato.');
      const text = await gemini(env, [{ text: `Sei un analista di mercato nel settore biciclette. Stima il prezzo di mercato attuale (street price in Italia, IVA inclusa).
Ricerca: "${String(data.query || '')}"${data.productCode ? `\nCodice articolo: "${String(data.productCode)}"` : ''}` }], {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { price: { type: 'NUMBER' }, confidence: { type: 'STRING' }, source: { type: 'STRING' } },
          required: ['price', 'confidence'],
        },
      });
      const parsed = JSON.parse(text || '{}');
      return { price: Number(parsed.price) || 0, confidence: parsed.confidence || 'medium', source: parsed.source || 'Stima di mercato' };
    }

    case 'analyzeLabel': {
      if (!hasAi) throw new HttpError(412, 'Gemini non configurato.');
      const text = await gemini(env, [
        { text: 'Analizza questa foto di etichetta o componente bici. Estrai codice a barre o codice produttore (MPN/SKU), descrizione e produttore.' },
        { inlineData: { data: String(data.base64Data || ''), mimeType: String(data.mimeType || 'image/jpeg') } },
      ], {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { code: { type: 'STRING' }, description: { type: 'STRING' }, supplier: { type: 'STRING' } },
          required: ['code', 'description', 'supplier'],
        },
      });
      return JSON.parse(text || '{}');
    }

    case 'extractDocument': {
      if (!hasAi) throw new HttpError(412, 'Gemini non configurato.');
      const text = await gemini(env, [
        { text: "Analizza questo documento di trasporto (DDT). Estrai l'elenco degli articoli con codici, descrizioni e quantità. Formatta come elenco puntato leggibile." },
        { inlineData: { data: String(data.base64Data || ''), mimeType: String(data.mimeType || 'image/jpeg') } },
      ]);
      return { text };
    }

    default:
      throw new HttpError(400, 'Operazione AI sconosciuta.');
  }
};

// ---------------------------------------------------------------------------
// Notifiche push
// ---------------------------------------------------------------------------

const ACTION_VERBS: Record<string, string> = {
  CREATED: 'ha registrato',
  STATUS_UPDATED: 'ha aggiornato lo stato di',
  PHOTOS_EDITED: 'ha modificato',
  PHOTO_NOTES_UPDATED: 'ha aggiunto una nota a',
  ITEM_DELETED: 'ha eliminato',
  INVENTORY_UPDATED: 'ha aggiornato la giacenza di',
  ASSEMBLY_CREATED: 'ha creato il montaggio per',
  ASSEMBLY_UPDATED: 'ha modificato il montaggio di',
  ASSEMBLY_DELETED: 'ha eliminato il montaggio di',
  QUOTE_CREATED: 'ha creato un preventivo per',
  QUOTE_UPDATED: 'ha modificato il preventivo di',
  QUOTE_DELETED: 'ha eliminato il preventivo di',
  QUOTE_CONVERTED: 'ha trasformato in uscita il preventivo di',
};

const TITLES: Record<string, string> = {
  INCOMING: '📥 Entrata merce',
  OUTGOING: '📦 Uscita merce',
  INVENTORY: '🗃️ Inventario',
  ASSEMBLY: '🔧 Montaggi',
  QUOTE: '🧾 Preventivi',
};

const linkFor = (itemType: string, itemId: string) => {
  if (itemType === 'INCOMING') return `/entrate?item=${encodeURIComponent(itemId)}`;
  if (itemType === 'OUTGOING') return `/uscite?item=${encodeURIComponent(itemId)}`;
  if (itemType === 'QUOTE') return '/preventivi';
  if (itemType === 'ASSEMBLY') return '/montaggi';
  if (itemType === 'INVENTORY') return '/inventario';
  return '/';
};

interface Target { uid: string; token: string }

const sendToTargets = async (env: Env, targets: Target[], msg: { title: string; body: string; link: string; tag: string }) => {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const fs = new Firestore(sa, env.FIREBASE_PROJECT_ID);
  const results = await Promise.all(targets.slice(0, 40).map((t) => sendPush(sa, env.FIREBASE_PROJECT_ID, t.token, msg)));
  const bad = new Map<string, string[]>();
  results.forEach((r, k) => {
    if (r === 'invalid') bad.set(targets[k].uid, [...(bad.get(targets[k].uid) || []), targets[k].token]);
  });
  await Promise.all(Array.from(bad.entries()).map(([uid, tokens]) => fs.arrayRemove(`fcmTokens/${uid}`, 'tokens', tokens).catch(() => undefined)));
  return { sent: results.filter((r) => r === 'ok').length, failed: results.filter((r) => r !== 'ok').length };
};

const handleNotify = async (env: Env, caller: Caller, logId: string) => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(logId)) throw new HttpError(400, 'Riga di storico non valida.');
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const fs = new Firestore(sa, env.FIREBASE_PROJECT_ID);
  const log = await fs.get(`historyLogs/${logId}`);
  if (!log) throw new HttpError(404, 'Riga di storico non trovata.');
  // Solo chi ha creato la riga può farla notificare, e solo subito dopo
  if (String(log.user || '').toLowerCase() !== String(caller.email || '').toLowerCase()) throw new HttpError(403, 'Non autorizzato.');
  if (Date.now() - new Date(String(log.timestamp)).getTime() > 10 * 60 * 1000) return { sent: 0, failed: 0, skipped: 'vecchia' };
  if (log.notified) return { sent: 0, failed: 0, skipped: 'già inviata' };

  const category = String(log.itemType || '');
  if (!TITLES[category]) return { sent: 0, failed: 0 };

  const [users, tokens] = await Promise.all([fs.list('users'), fs.list('fcmTokens')]);
  const recipients = new Set<string>();
  users.forEach(({ id, data }) => {
    if (!data.active) return;
    if (data.email && String(data.email).toLowerCase() === String(log.user).toLowerCase()) return; // non a chi ha fatto l'azione
    if (Array.isArray(data.notifyMuted) && data.notifyMuted.includes(category)) return;
    recipients.add(id);
  });
  const targets: Target[] = [];
  tokens.forEach(({ id, data }) => {
    if (!recipients.has(id) || !Array.isArray(data.tokens)) return;
    // Solo l'ultimo dispositivo registrato per utente evita doppioni sullo stesso telefono
    Array.from(new Set(data.tokens as string[])).filter(Boolean).slice(-3).forEach((token) => targets.push({ uid: id, token }));
  });
  await fs.merge(`historyLogs/${logId}`, { notified: true });
  if (!targets.length) return { sent: 0, failed: 0 };

  const who = log.userName || String(log.user || '').split('@')[0] || 'Un operatore';
  const body = `${who} ${ACTION_VERBS[String(log.action)] || 'ha aggiornato'} ${log.itemParty || 'un elemento'}`;
  return sendToTargets(env, targets, { title: TITLES[category], body, link: linkFor(category, String(log.itemId || '')), tag: String(log.itemId || logId) });
};

const handleTestPush = async (env: Env, caller: Caller) => {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const fs = new Firestore(sa, env.FIREBASE_PROJECT_ID);
  const doc = await fs.get(`fcmTokens/${caller.uid}`);
  const tokens = Array.from(new Set((doc?.tokens || []) as string[])).filter(Boolean);
  if (!tokens.length) return { sent: 0, failed: 0 };
  return sendToTargets(env, tokens.map((token) => ({ uid: caller.uid, token })),
    { title: '✅ Notifiche attive', body: 'Questo dispositivo riceverà gli aggiornamenti del gestionale.', link: '/profilo', tag: 'test' });
};

// ---------------------------------------------------------------------------
// Utenti e ruoli
// ---------------------------------------------------------------------------

const admins = (env: Env) => {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  return { auth: new AuthAdmin(sa, env.FIREBASE_PROJECT_ID), fs: new Firestore(sa, env.FIREBASE_PROJECT_ID) };
};

const handleAdmin = async (env: Env, caller: Caller, action: string, data: any, origin: string) => {
  requireAdmin(caller);
  const { auth, fs } = admins(env);
  const now = new Date().toISOString();

  if (action === 'create-user') {
    const email = String(data?.email || '').trim().toLowerCase();
    const displayName = String(data?.displayName || '').trim() || email.split('@')[0];
    const role = data?.role as Role;
    if (!email.includes('@')) throw new HttpError(400, 'Email non valida.');
    if (!ROLES.includes(role)) throw new HttpError(400, 'Ruolo non valido.');
    const existing = await auth.getByEmail(email);
    const uid = existing?.localId || await auth.create(email, displayName);
    await auth.setClaims(uid, { role });
    await auth.setDisabled(uid, false);
    const prev = await fs.get(`users/${uid}`);
    await fs.merge(`users/${uid}`, { email, displayName, role, active: true, updatedAt: now, ...(prev?.createdAt ? {} : { createdAt: now }) });
    return { uid, resetLink: await auth.resetLink(email, `${origin}/`) };
  }

  if (action === 'update-user') {
    const uid = String(data?.uid || '');
    if (!uid) throw new HttpError(400, 'Utente mancante.');
    if (uid === caller.uid && (data.role !== undefined || data.active !== undefined)) {
      throw new HttpError(412, 'Non puoi cambiare ruolo o disattivare il tuo stesso account.');
    }
    const current = await fs.get(`users/${uid}`);
    if (!current) throw new HttpError(404, 'Utente non trovato.');
    const role: Role = data.role !== undefined ? data.role : current.role;
    const active: boolean = data.active !== undefined ? !!data.active : !!current.active;
    if (!ROLES.includes(role)) throw new HttpError(400, 'Ruolo non valido.');
    await auth.setClaims(uid, active ? { role } : {});
    await auth.setDisabled(uid, !active);
    await fs.merge(`users/${uid}`, {
      role, active, updatedAt: now,
      ...(data.displayName ? { displayName: String(data.displayName).trim() } : {}),
    });
    return { ok: true };
  }

  if (action === 'reset-link') {
    const user = await auth.getByUid(String(data?.uid || ''));
    if (!user?.email) throw new HttpError(412, 'Utente senza email.');
    return { resetLink: await auth.resetLink(user.email, `${origin}/`) };
  }

  throw new HttpError(404, 'Operazione sconosciuta.');
};

const handleClaimAdmin = async (env: Env, caller: Caller) => {
  if (!caller.email) throw new HttpError(401, 'Accesso richiesto.');
  const allowed = (env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const email = caller.email.toLowerCase();
  if (!allowed.includes(email)) throw new HttpError(403, 'Email non autorizzata.');
  const { auth, fs } = admins(env);
  const existing = await fs.query('users', [['role', 'EQUAL', 'admin'], ['active', 'EQUAL', true]], 1);
  if (existing.length && existing[0].id !== caller.uid) throw new HttpError(412, 'Esiste già un amministratore.');
  await auth.setClaims(caller.uid, { role: 'admin' });
  const now = new Date().toISOString();
  const prev = await fs.get(`users/${caller.uid}`);
  await fs.merge(`users/${caller.uid}`, {
    email, displayName: caller.name || email.split('@')[0], role: 'admin', active: true, updatedAt: now,
    ...(prev?.createdAt ? {} : { createdAt: now }),
  });
  return { ok: true };
};

// ---------------------------------------------------------------------------
// File su R2
// ---------------------------------------------------------------------------

const allowedType = (t: string) => /^(image|application|text)\//.test(t);
const safeName = (n: string) => (n || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);

const handleUpload = async (req: Request, env: Env, url: URL) => {
  const folder = (url.searchParams.get('folder') || '').replace(/^\/+|\/+$/g, '');
  const [root, ...rest] = folder.split('/');
  if (!FILE_FOLDERS.includes(root) || rest.some((p) => !/^[\w-]+$/.test(p))) throw new HttpError(400, 'Cartella non valida.');
  const type = req.headers.get('content-type') || 'application/octet-stream';
  if (!allowedType(type)) throw new HttpError(415, 'Tipo di file non ammesso.');
  const size = Number(req.headers.get('content-length') || 0);
  if (size > MAX_FILE) throw new HttpError(413, 'File troppo grande (max 25 MB).');
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_FILE) throw new HttpError(413, 'File troppo grande (max 25 MB).');
  const key = `${folder}/${Date.now()}_${crypto.randomUUID()}_${safeName(url.searchParams.get('name') || 'file')}`;
  await env.FILES.put(key, body, { httpMetadata: { contentType: type, cacheControl: 'private, max-age=31536000, immutable' } });
  return { url: `/files/${key}`, key };
};

const keyFromUrl = (u: string) => {
  const m = String(u || '').match(/\/files\/(.+)$/);
  return m ? decodeURIComponent(m[1].split('?')[0]) : null;
};

const serveFile = async (env: Env, key: string, req: Request) => {
  const obj = await env.FILES.get(key, { onlyIf: req.headers, range: req.headers });
  if (!obj) return new Response('File non trovato', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', 'private, max-age=31536000, immutable');
  headers.set('x-content-type-options', 'nosniff');
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { status: req.headers.has('range') && obj.range ? 206 : 200, headers });
};

// ---------------------------------------------------------------------------
// Spazio foto/documenti (R2): controllo giornaliero e avviso agli amministratori
// ---------------------------------------------------------------------------

const GB = 1024 ** 3;
const FREE_BYTES = 10 * GB;       // limite gratuito di Cloudflare R2
const ALERT_BYTES = 8 * GB;       // da qui avvisiamo gli admin

const computeStorage = async (env: Env) => {
  let bytes = 0;
  let objects = 0;
  let cursor: string | undefined;
  do {
    const page = await env.FILES.list({ cursor, limit: 1000 });
    page.objects.forEach((o) => { bytes += o.size; objects++; });
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
  const fs = new Firestore(sa, env.FIREBASE_PROJECT_ID);
  const prev = await fs.get('system_settings/storage');
  const now = new Date().toISOString();
  const stats: Record<string, unknown> = { bytes, objects, checkedAt: now, freeBytes: FREE_BYTES, alertBytes: ALERT_BYTES };

  // Avviso push agli admin, al massimo una volta a settimana
  const lastAlert = prev?.lastAlertAt ? new Date(String(prev.lastAlertAt)).getTime() : 0;
  if (bytes >= ALERT_BYTES && Date.now() - lastAlert > 7 * 24 * 3600 * 1000) {
    const [users, tokens] = await Promise.all([fs.list('users'), fs.list('fcmTokens')]);
    const adminIds = new Set(users.filter((u) => u.data.active && u.data.role === 'admin').map((u) => u.id));
    const targets: Target[] = [];
    tokens.forEach(({ id, data }) => {
      if (adminIds.has(id) && Array.isArray(data.tokens)) (data.tokens as string[]).slice(-3).forEach((token) => targets.push({ uid: id, token }));
    });
    if (targets.length) {
      await sendToTargets(env, targets, {
        title: '⚠️ Spazio foto quasi pieno',
        body: `Usati ${(bytes / GB).toFixed(1)} GB su 10 GB gratuiti. Apri "Spazio e pulizia" per liberarne.`,
        link: '/spazio', tag: 'spazio',
      });
    }
    stats.lastAlertAt = now;
  }
  await fs.merge('system_settings/storage', stats);
  return stats;
};

// ---------------------------------------------------------------------------
// Accesso per la migrazione
// ---------------------------------------------------------------------------

const verifiedMigrationTokens = new Map<string, number>();

const isMigrationCaller = async (req: Request, env: Env) => {
  const h = req.headers.get('authorization') || '';
  if (!h.startsWith('Bearer ')) return false;
  const token = h.slice(7);
  if (env.MIGRATION_TOKEN && token === env.MIGRATION_TOKEN) return true;
  const cached = verifiedMigrationTokens.get(token);
  if (cached && cached > Date.now()) return true;
  let sa;
  try { sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT) as any; } catch { return false; }
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
  if (!res.ok) return false;
  const info = await res.json() as { azp?: string; aud?: string; email?: string; expires_in?: string };
  const same = (sa.client_id && (info.azp === sa.client_id || info.aud === sa.client_id)) || info.email === sa.client_email;
  if (!same) return false;
  verifiedMigrationTokens.set(token, Date.now() + Math.min(Number(info.expires_in) || 300, 3000) * 1000);
  return true;
};

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path.startsWith('/files/') && (req.method === 'GET' || req.method === 'HEAD')) {
        const key = decodeURIComponent(path.slice('/files/'.length));
        if (!safeKey(key)) return new Response('Non trovato', { status: 404 });
        return serveFile(env, key, req);
      }

      if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);

      // Migrazione dalla 3.0: carica un file con la chiave indicata.
      // Accesso: token OAuth dello stesso account di servizio salvato sul server (lo genera lo script
      // di migrazione con la chiave del nuovo progetto), oppure MIGRATION_TOKEN se impostato.
      if (path === '/api/import-file' && req.method === 'PUT') {
        if (!(await isMigrationCaller(req, env))) throw new HttpError(403, 'Non autorizzato.');
        const key = url.searchParams.get('key') || '';
        if (!safeKey(key)) throw new HttpError(400, 'Chiave non valida.');
        await env.FILES.put(key, req.body, { httpMetadata: { contentType: req.headers.get('content-type') || 'application/octet-stream' } });
        return json({ url: `/files/${key}` });
      }

      if (path === '/api/health') {
        let sa = false;
        try { sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT).project_id === env.FIREBASE_PROJECT_ID; } catch { /* non configurato */ }
        const key = (env.GEMINI_API_KEY || '').trim();
        // Diagnostica temporanea: solo il numero di documenti per collezione (nessun dato)
        let counts: Record<string, number | string> | undefined;
        if (sa && url.searchParams.get('conta') === '1') {
          counts = {};
          const sacc = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT);
          const tok = await accessToken(sacc);
          for (const c of ['goods', 'historyLogs', 'users', 'counters', 'deletions']) {
            const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents:runAggregationQuery`, {
              method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
              body: JSON.stringify({ structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: c }] }, aggregations: [{ alias: 'n', count: {} }] } }),
            });
            const j = await r.json() as any;
            counts[c] = r.ok ? Number(j?.[0]?.result?.aggregateFields?.n?.integerValue ?? 0) : `errore ${r.status}`;
          }
        }
        return json({ ok: true, project: env.FIREBASE_PROJECT_ID, serviceAccount: sa, ai: !!key && key.toLowerCase() !== 'nessuna', counts });
      }

      const caller = await authenticate(req, env);
      const body = req.method === 'POST' && (req.headers.get('content-type') || '').includes('application/json')
        ? await req.json().catch(() => ({})) as any : {};

      // Indirizzo dell'app tra i domini autorizzati di Firebase (serve ai link per la password)
      if (env.GOOGLE_SERVICE_ACCOUNT) {
        ctx.waitUntil(admins(env).auth.ensureAuthorizedDomain(url.host).catch((e) => console.warn('domini autorizzati', e)));
      }

      if (path === '/api/claim-admin' && req.method === 'POST') return json(await handleClaimAdmin(env, caller));

      requireActive(caller);

      if (path === '/api/ai' && req.method === 'POST') return json(await handleAi(env, body));
      if (path === '/api/test-push' && req.method === 'POST') return json(await handleTestPush(env, caller));
      if (path === '/api/notify' && req.method === 'POST') {
        // Risponde subito, l'invio continua in background
        ctx.waitUntil(handleNotify(env, caller, String(body.logId || '')).catch((e) => console.error('notify', e)));
        return json({ queued: true }, 202);
      }
      if (path === '/api/admin/storage-refresh' && req.method === 'POST') {
        requireAdmin(caller);
        return json(await computeStorage(env));
      }
      if (path.startsWith('/api/admin/') && req.method === 'POST') {
        return json(await handleAdmin(env, caller, path.slice('/api/admin/'.length), body, url.origin));
      }
      if (path === '/api/files' && req.method === 'POST') return json(await handleUpload(req, env, url));
      if (path === '/api/files' && req.method === 'DELETE') {
        const key = keyFromUrl(url.searchParams.get('url') || '');
        if (!key || !safeKey(key)) throw new HttpError(400, 'File non valido.');
        await env.FILES.delete(key);
        return json({ ok: true });
      }

      throw new HttpError(404, 'Percorso sconosciuto.');
    } catch (e: any) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Errore del server. Riprova tra poco.' }, 500);
    }
  },

  // Controllo giornaliero dello spazio (Cron Trigger, gratuito)
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(computeStorage(env).then((s) => console.log('spazio', s)).catch((e) => console.error('spazio', e)));
  },
} satisfies ExportedHandler<Env>;
