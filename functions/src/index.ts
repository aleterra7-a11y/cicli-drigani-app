/**
 * Backend Cicli Drigani (Cloud Functions, regione europe-west1)
 *
 *  ai                     → funzioni Gemini (riassunto, ricerca inventario, prezzi, etichette, DDT)
 *  sendNotificationOnNewActivity → notifica push a ogni nuova riga di storico
 *  sendTestPush           → notifica di prova ai dispositivi di chi la chiede
 *  adminCreateUser / adminUpdateUser / adminResetLink → gestione utenti e ruoli
 *  claimFirstAdmin        → solo al primo avvio: rende admin gli indirizzi in ADMIN_EMAILS
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { defineSecret, defineString } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { GoogleGenAI, Type } from '@google/genai';

initializeApp();
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

const db = getFirestore();
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const GEMINI_MODEL = defineString('GEMINI_MODEL', { default: 'gemini-3.8-flash' });
const ADMIN_EMAILS = defineString('ADMIN_EMAILS', { default: '', description: 'Email (separate da virgola) che possono diventare admin al primo avvio' });

type Role = 'admin' | 'magazzino' | 'banco';
const ROLES: Role[] = ['admin', 'magazzino', 'banco'];

const roleOf = (req: CallableRequest) => (req.auth?.token?.role as Role | undefined) || null;

const requireActive = (req: CallableRequest) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Accesso richiesto.');
  if (!roleOf(req)) throw new HttpsError('permission-denied', 'Account non abilitato.');
};

const requireAdmin = (req: CallableRequest) => {
  requireActive(req);
  if (roleOf(req) !== 'admin') throw new HttpsError('permission-denied', 'Solo gli amministratori.');
};

// ---------------------------------------------------------------------------
// AI (Gemini)
// ---------------------------------------------------------------------------

const localSummary = (p: number, i: number, a: number) => {
  if (p > 0 && i > 0) return `Ci sono ${p} carichi in attesa e ${i} ordini in preparazione. Tutto operativo.`;
  if (p > 0) return `${p} merci in entrata da scaricare. Area logistica attiva.`;
  if (i > 0) return `${i} spedizioni in fase di preparazione. Flusso spedizioni regolare.`;
  if (a > 0) return `${a} montaggi registrati. Reparto officina operativo.`;
  return 'Magazzino Cicli Drigani: flusso regolare, pronti per nuove attività e spedizioni.';
};

export const ai = onCall({ secrets: [GEMINI_API_KEY], timeoutSeconds: 60, memory: '512MiB' }, async (req) => {
  requireActive(req);
  const data = req.data || {};
  // "nessuna" = installazione senza chiave Gemini: le funzioni AI usano le risposte di riserva
  const key = (GEMINI_API_KEY.value() || '').trim();
  const client = key && key.toLowerCase() !== 'nessuna' ? new GoogleGenAI({ apiKey: key }) : null;
  const model = GEMINI_MODEL.value();

  switch (data.task) {
    case 'summary': {
      const p = Number(data.pendingLoadCount) || 0;
      const i = Number(data.inPreparationCount) || 0;
      const a = Number(data.assembliesCount) || 0;
      if (!client) return { summary: localSummary(p, i, a) };
      try {
        const r = await client.models.generateContent({
          model,
          contents: `Sei l'assistente logistico di Cicli Drigani. Fornisci un riepilogo brevissimo (massimo 15 parole), naturale e professionale:
- Merci in entrata da scaricare: ${p}
- Merci in uscita in preparazione: ${i}
- Nuovi montaggi: ${a}`,
        });
        return { summary: r.text?.trim() || localSummary(p, i, a) };
      } catch (e) {
        logger.warn('AI summary fallback', e);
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
      if (!client) return { ids: local() };
      try {
        const r = await client.models.generateContent({
          model,
          contents: `Sei un esperto di magazzino ciclismo. Restituisci SOLO un array JSON con gli ID degli articoli che corrispondono alla richiesta.
Richiesta: "${query}"
Articoli: ${JSON.stringify(items)}`,
          config: { responseMimeType: 'application/json', responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } } },
        });
        const ids = JSON.parse(r.text || '[]');
        return { ids: Array.isArray(ids) ? ids.map(String) : local() };
      } catch (e) {
        logger.warn('AI filter fallback', e);
        return { ids: local() };
      }
    }

    case 'estimatePrice': {
      if (!client) throw new HttpsError('failed-precondition', 'Gemini non configurato.');
      const r = await client.models.generateContent({
        model,
        contents: `Sei un analista di mercato nel settore biciclette. Stima il prezzo di mercato attuale (street price in Italia, IVA inclusa).
Ricerca: "${String(data.query || '')}"${data.productCode ? `\nCodice articolo: "${String(data.productCode)}"` : ''}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: { price: { type: Type.NUMBER }, confidence: { type: Type.STRING }, source: { type: Type.STRING } },
            required: ['price', 'confidence'],
          },
        },
      });
      const parsed = JSON.parse(r.text || '{}');
      return { price: Number(parsed.price) || 0, confidence: parsed.confidence || 'medium', source: parsed.source || 'Stima di mercato' };
    }

    case 'analyzeLabel': {
      if (!client) throw new HttpsError('failed-precondition', 'Gemini non configurato.');
      const r = await client.models.generateContent({
        model,
        contents: { parts: [
          { text: 'Analizza questa foto di etichetta o componente bici. Estrai codice a barre o codice produttore (MPN/SKU), descrizione e produttore.' },
          { inlineData: { data: String(data.base64Data || ''), mimeType: String(data.mimeType || 'image/jpeg') } },
        ] },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: { code: { type: Type.STRING }, description: { type: Type.STRING }, supplier: { type: Type.STRING } },
            required: ['code', 'description', 'supplier'],
          },
        },
      });
      return JSON.parse(r.text || '{}');
    }

    case 'extractDocument': {
      if (!client) throw new HttpsError('failed-precondition', 'Gemini non configurato.');
      const r = await client.models.generateContent({
        model,
        contents: { parts: [
          { text: "Analizza questo documento di trasporto (DDT). Estrai l'elenco degli articoli con codici, descrizioni e quantità. Formatta come elenco puntato leggibile." },
          { inlineData: { data: String(data.base64Data || ''), mimeType: String(data.mimeType || 'image/jpeg') } },
        ] },
      });
      return { text: r.text?.trim() || '' };
    }

    default:
      throw new HttpsError('invalid-argument', 'Operazione AI sconosciuta.');
  }
});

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

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

interface Target { uid: string; token: string }

/** Invia a una lista di token e rimuove quelli scaduti. */
const sendToTargets = async (targets: Target[], title: string, body: string, link: string, tag: string) => {
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < targets.length; i += 500) {
    const chunk = targets.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk.map((t) => t.token),
      notification: { title, body },
      data: { link },
      webpush: {
        headers: { Urgency: 'high', TTL: String(24 * 3600) },
        notification: { icon: '/manifest-icon-192.png', badge: '/badge-72.png', tag, renotify: true } as any,
        fcmOptions: { link },
      },
    });
    sent += res.successCount;
    failed += res.failureCount;
    const bad = new Map<string, string[]>();
    res.responses.forEach((r, k) => {
      if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) {
        const t = chunk[k];
        bad.set(t.uid, [...(bad.get(t.uid) || []), t.token]);
      }
    });
    await Promise.all(Array.from(bad.entries()).map(([uid, tokens]) =>
      db.collection('fcmTokens').doc(uid).update({ tokens: FieldValue.arrayRemove(...tokens) }).catch(() => undefined)));
  }
  return { sent, failed };
};

export const sendNotificationOnNewActivity = onDocumentCreated('historyLogs/{logId}', async (event) => {
  const log = event.data?.data();
  if (!log) return;
  const category = String(log.itemType || '');
  if (!TITLES[category]) return; // es. anagrafica clienti: niente push

  const [usersSnap, tokensSnap] = await Promise.all([db.collection('users').get(), db.collection('fcmTokens').get()]);
  const recipients = new Set<string>();
  usersSnap.forEach((u) => {
    const d = u.data();
    if (!d.active) return;
    if (d.email && log.user && String(d.email).toLowerCase() === String(log.user).toLowerCase()) return; // non a chi ha fatto l'azione
    if (Array.isArray(d.notifyMuted) && d.notifyMuted.includes(category)) return;
    recipients.add(u.id);
  });

  const targets: Target[] = [];
  tokensSnap.forEach((t) => {
    if (!recipients.has(t.id)) return;
    const tokens = t.data().tokens;
    if (Array.isArray(tokens)) Array.from(new Set(tokens)).filter(Boolean).forEach((token) => targets.push({ uid: t.id, token: String(token) }));
  });
  if (!targets.length) return;

  const who = log.userName || String(log.user || '').split('@')[0] || 'Un operatore';
  const body = `${who} ${ACTION_VERBS[log.action] || 'ha aggiornato'} ${log.itemParty || 'un elemento'}`;
  const r = await sendToTargets(targets, TITLES[category], body, linkFor(category, String(log.itemId || '')), String(log.itemId || event.params.logId));
  logger.info(`Push "${body}": inviate ${r.sent}, fallite ${r.failed}`);
});

export const sendTestPush = onCall(async (req) => {
  requireActive(req);
  const snap = await db.collection('fcmTokens').doc(req.auth!.uid).get();
  const tokens: string[] = Array.from(new Set((snap.data()?.tokens || []) as string[])).filter(Boolean);
  if (!tokens.length) return { sent: 0, failed: 0 };
  return sendToTargets(tokens.map((token) => ({ uid: req.auth!.uid, token })),
    '✅ Notifiche attive', 'Questo dispositivo riceverà gli aggiornamenti del gestionale.', '/profilo', 'test');
});

// ---------------------------------------------------------------------------
// Utenti e ruoli
// ---------------------------------------------------------------------------

const setRole = async (uid: string, role: Role | null) => {
  await getAuth().setCustomUserClaims(uid, role ? { role } : {});
};

const actionSettings = () => ({ url: `https://${process.env.GCLOUD_PROJECT}.web.app/`, handleCodeInApp: false });

export const adminCreateUser = onCall(async (req) => {
  requireAdmin(req);
  const email = String(req.data?.email || '').trim().toLowerCase();
  const displayName = String(req.data?.displayName || '').trim() || email.split('@')[0];
  const role = req.data?.role as Role;
  if (!email.includes('@')) throw new HttpsError('invalid-argument', 'Email non valida.');
  if (!ROLES.includes(role)) throw new HttpsError('invalid-argument', 'Ruolo non valido.');

  let user;
  try {
    user = await getAuth().getUserByEmail(email);
  } catch {
    user = await getAuth().createUser({ email, displayName, emailVerified: false });
  }
  await setRole(user.uid, role);
  const now = new Date().toISOString();
  await db.collection('users').doc(user.uid).set({ email, displayName, role, active: true, createdAt: now, updatedAt: now }, { merge: true });
  const resetLink = await getAuth().generatePasswordResetLink(email, actionSettings());
  logger.info(`Utente ${email} creato/abilitato come ${role} da ${req.auth!.token.email}`);
  return { uid: user.uid, resetLink };
});

export const adminUpdateUser = onCall(async (req) => {
  requireAdmin(req);
  const uid = String(req.data?.uid || '');
  if (!uid) throw new HttpsError('invalid-argument', 'Utente mancante.');
  if (uid === req.auth!.uid && (req.data.role !== undefined || req.data.active !== undefined)) {
    throw new HttpsError('failed-precondition', 'Non puoi cambiare ruolo o disattivare il tuo stesso account.');
  }
  const ref = db.collection('users').doc(uid);
  const current = (await ref.get()).data();
  if (!current) throw new HttpsError('not-found', 'Utente non trovato.');

  const role: Role = req.data.role !== undefined ? req.data.role : current.role;
  const active: boolean = req.data.active !== undefined ? !!req.data.active : !!current.active;
  if (!ROLES.includes(role)) throw new HttpsError('invalid-argument', 'Ruolo non valido.');

  await setRole(uid, active ? role : null);
  await getAuth().updateUser(uid, { disabled: !active });
  if (!active) await getAuth().revokeRefreshTokens(uid);
  await ref.update({
    role, active, updatedAt: new Date().toISOString(),
    ...(req.data.displayName ? { displayName: String(req.data.displayName).trim() } : {}),
  });
  return { ok: true };
});

export const adminResetLink = onCall(async (req) => {
  requireAdmin(req);
  const user = await getAuth().getUser(String(req.data?.uid || ''));
  if (!user.email) throw new HttpsError('failed-precondition', 'Utente senza email.');
  return { resetLink: await getAuth().generatePasswordResetLink(user.email, actionSettings()) };
});

/** Primo avvio: se non esiste ancora nessun admin, chi è in ADMIN_EMAILS lo diventa. */
export const claimFirstAdmin = onCall(async (req) => {
  if (!req.auth?.token.email) throw new HttpsError('unauthenticated', 'Accesso richiesto.');
  const allowed = ADMIN_EMAILS.value().split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const email = String(req.auth.token.email).toLowerCase();
  if (!allowed.includes(email)) throw new HttpsError('permission-denied', 'Email non autorizzata.');
  const admins = await db.collection('users').where('role', '==', 'admin').where('active', '==', true).limit(1).get();
  if (!admins.empty && admins.docs[0].id !== req.auth.uid) throw new HttpsError('failed-precondition', 'Esiste già un amministratore.');
  await setRole(req.auth.uid, 'admin');
  const now = new Date().toISOString();
  await db.collection('users').doc(req.auth.uid).set({
    email, displayName: req.auth.token.name || email.split('@')[0], role: 'admin', active: true, createdAt: now, updatedAt: now,
  }, { merge: true });
  return { ok: true };
});
